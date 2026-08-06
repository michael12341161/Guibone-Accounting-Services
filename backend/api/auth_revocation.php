<?php

/**
 * Server-side kill switch for auth tokens that have already been handed out.
 *
 * The JWT in the monitoring_auth_jwt cookie is self-contained, and auth.php tries
 * it *before* the PHP session and rebuilds $_SESSION from it. Destroying the
 * session therefore does not end a login on its own, and two things routinely
 * bring a logged-out browser back:
 *
 *  - A request that was already in flight when logout ran answers later carrying
 *    the Set-Cookie header it queued at its start. system_changes.php holds one
 *    for up to 25 seconds, so its response re-plants the cookie logout just
 *    cleared - with the token's original expiry still on it.
 *  - The cookie outlives the tab. It is a browser-session cookie, while every
 *    client-side trace of the login lives in tab-scoped sessionStorage, so a new
 *    tab starts blank, asks session_status.php, and is told it is signed in.
 *
 * Every token minted for one login carries the same `sid`, so revoking that id
 * ends the login itself rather than one copy of its token - including copies
 * re-planted after the fact.
 *
 * Failure policy: a missing store means "not revoked", which is exactly how the
 * system behaved before this file existed. A file that exists but cannot be
 * parsed keeps its revocation, because its presence is already proof the session
 * was killed; only a well-formed, expired record is dropped. Nothing here may
 * lock out a user whose token was never revoked.
 *
 * No database on purpose: logout has to work when the database is down, and a
 * schema migration is a worse failure mode than a directory that cannot be
 * created.
 */

/** Sweep expired records on roughly one write in this many. */
const MONITORING_AUTH_REVOCATION_GC_DIVISOR = 50;
/** Held a little past the token's own expiry so clock skew cannot resurrect it. */
const MONITORING_AUTH_REVOCATION_GRACE_SECONDS = 300;

function monitoring_generate_auth_session_id(): string
{
    return bin2hex(random_bytes(16));
}

/**
 * Where revocations live, most preferred first.
 *
 * The temp-directory fallback mirrors rate_limit.php: on a locked-down install the
 * bundled data directory is not always writable, and losing revocation entirely is
 * worse than storing it somewhere less tidy. Reads check every directory, so a
 * record written to the fallback is still found later.
 */
function monitoring_auth_revocation_directories(): array
{
    $configured = getenv('MONITORING_AUTH_REVOCATION_DIR');
    $primary = is_string($configured) && trim($configured) !== ''
        ? trim($configured)
        : __DIR__ . '/../data/auth_revocations';

    return array_values(array_unique([
        rtrim($primary, "\\/"),
        rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'monitoring_auth_revocations',
    ]));
}

/** Hashed so the store never holds a usable session id at rest. */
function monitoring_auth_revocation_filename(string $sessionId): string
{
    return hash('sha256', $sessionId) . '.json';
}

function monitoring_auth_revocation_writable_directory(): ?string
{
    foreach (monitoring_auth_revocation_directories() as $directory) {
        if (!is_dir($directory) && !@mkdir($directory, 0775, true) && !is_dir($directory)) {
            continue;
        }

        if (is_writable($directory)) {
            return $directory;
        }
    }

    return null;
}

/**
 * Marks every token issued under $sessionId as dead until $expiresAt.
 *
 * $expiresAt should be the expiry of the longest-lived token that could still be
 * presented under this id. Past that point the token fails its own `exp` check, so
 * the record is only dead weight.
 */
function monitoring_revoke_auth_session(string $sessionId, int $expiresAt): bool
{
    $sessionId = trim($sessionId);
    if ($sessionId === '') {
        return false;
    }

    $keepUntil = ($expiresAt > 0 ? $expiresAt : time()) + MONITORING_AUTH_REVOCATION_GRACE_SECONDS;
    if ($keepUntil <= time()) {
        // Nothing to store: the token cannot pass its own expiry check anyway.
        return true;
    }

    $directory = monitoring_auth_revocation_writable_directory();
    if ($directory === null) {
        error_log('Auth revocation store is unwritable; a logged-out token stays valid until it expires.');
        return false;
    }

    $payload = json_encode(['expires_at' => $keepUntil]);
    if (!is_string($payload)) {
        return false;
    }

    $path = $directory . DIRECTORY_SEPARATOR . monitoring_auth_revocation_filename($sessionId);
    $written = @file_put_contents($path, $payload, LOCK_EX);
    monitoring_maybe_gc_auth_revocations();

    return $written !== false;
}

function monitoring_is_auth_session_revoked(string $sessionId): bool
{
    $sessionId = trim($sessionId);
    if ($sessionId === '') {
        return false;
    }

    $filename = monitoring_auth_revocation_filename($sessionId);

    foreach (monitoring_auth_revocation_directories() as $directory) {
        $path = $directory . DIRECTORY_SEPARATOR . $filename;
        if (!is_file($path)) {
            continue;
        }

        $state = json_decode((string)@file_get_contents($path), true);
        $expiresAt = is_array($state) ? (int)($state['expires_at'] ?? 0) : 0;

        // Only a record that is readable *and* past its keep-until is dropped. An
        // unreadable one still proves the session was revoked.
        if ($expiresAt > 0 && $expiresAt <= time()) {
            @unlink($path);
            continue;
        }

        return true;
    }

    return false;
}

/**
 * Sampled rather than run on every write: the sweep lists whole directories, and
 * revocations are written once per logout, so an occasional pass keeps the store
 * bounded without putting a scan on the logout path.
 */
function monitoring_maybe_gc_auth_revocations(): void
{
    try {
        if (random_int(1, MONITORING_AUTH_REVOCATION_GC_DIVISOR) !== 1) {
            return;
        }
    } catch (Throwable $__) {
        return;
    }

    monitoring_gc_auth_revocations();
}

function monitoring_gc_auth_revocations(): int
{
    $now = time();
    $removed = 0;

    foreach (monitoring_auth_revocation_directories() as $directory) {
        if (!is_dir($directory)) {
            continue;
        }

        foreach (glob($directory . DIRECTORY_SEPARATOR . '*.json') ?: [] as $path) {
            $state = json_decode((string)@file_get_contents($path), true);
            $expiresAt = is_array($state) ? (int)($state['expires_at'] ?? 0) : 0;
            if ($expiresAt > 0 && $expiresAt <= $now && @unlink($path)) {
                $removed++;
            }
        }
    }

    return $removed;
}
