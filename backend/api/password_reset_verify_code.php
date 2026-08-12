<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
monitoring_bootstrap_api(['POST', 'OPTIONS']);

require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/account_status_helpers.php';
require_once __DIR__ . '/password_reset_throttle.php';

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) $data = $_POST;

$email = isset($data['email']) ? trim((string)$data['email']) : '';
$code  = isset($data['code']) ? trim((string)$data['code']) : '';

if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
  monitoring_respond(400, ['success' => false, 'message' => 'Valid email is required.']);
}

try {
  // The code is six digits, so an unlimited number of guesses is a brute force
  // away from the account - and a cheap one, because the guesser sets the pace.
  // The budget is counted against the address in the database rather than in the
  // session, or signing out would hand back a fresh one. See
  // password_reset_throttle.php.
  $blockSecondsRemaining = monitoring_password_reset_block_seconds($conn, $email);
  if ($blockSecondsRemaining > 0) {
    monitoring_respond(429, [
      'success' => false,
      'message' => 'Too many incorrect verification codes. Please request a new code in '
        . monitoring_format_lockout_wait($blockSecondsRemaining) . '.',
      'code_attempts_exhausted' => true,
      'code_attempts_remaining' => 0,
      // Not named retry_after: the API client reads that one as a global
      // rate-limit backoff and would stall unrelated requests behind it.
      'retry_after_seconds' => $blockSecondsRemaining,
    ]);
  }

  if ($code === '' || !preg_match('/^\d{6}$/', $code)) {
    monitoring_respond(400, ['success' => false, 'message' => 'Valid 6-digit code is required.']);
  }

  $securitySettings = monitoring_get_security_settings($conn);
  // The same two knobs the sign-in lockout uses (Settings > Security), so an
  // administrator tightens guessing in one place. Here they are the number of
  // wrong codes an address may spend and how long it waits once they are gone.
  $maxCodeAttempts = max(1, (int)$securitySettings['lockoutAttempts']);
  $cooldownSeconds = max(1, (int)$securitySettings['lockoutDurationMinutes']) * 60;

  /**
   * Counts one rejected verification and answers with what is left.
   *
   * Every failure path goes through here, including the ones where no code was
   * ever issued, so that the reply cannot be used to tell a registered address
   * from an unregistered one.
   */
  $rejectVerification = static function () use ($conn, $email, $maxCodeAttempts, $cooldownSeconds): void {
    $attempt = monitoring_password_reset_register_failed_code(
      $conn,
      $email,
      $maxCodeAttempts,
      $cooldownSeconds
    );

    if ($attempt['attempts_remaining'] > 0) {
      monitoring_respond(400, [
        'success' => false,
        'message' => monitoring_password_reset_code_attempts_message($attempt['attempts_remaining']),
        'code_attempts_remaining' => $attempt['attempts_remaining'],
        'code_max_attempts' => $maxCodeAttempts,
      ]);
    }

    // The challenge goes with the last attempt: a code that has been guessed at
    // this hard must not stay usable, or the cooldown would only be a pause in
    // the same run of guesses.
    unset($_SESSION['pw_reset']);

    monitoring_respond(429, [
      'success' => false,
      'message' => monitoring_password_reset_code_lockout_message(
        $maxCodeAttempts,
        $attempt['blocked_seconds']
      ),
      'code_attempts_exhausted' => true,
      'code_attempts_remaining' => 0,
      'code_max_attempts' => $maxCodeAttempts,
      'retry_after_seconds' => $attempt['blocked_seconds'],
    ]);
  };

  monitoring_ensure_user_employment_status_column($conn);
  $accountAccess = monitoring_fetch_account_access_status_by_email($conn, $email);
  if (!empty($accountAccess['is_inactive'])) {
    unset($_SESSION['pw_reset']);
    monitoring_respond(403, [
      'success' => false,
      'message' => monitoring_get_inactive_account_message(),
      'inactive_account' => true,
    ]);
  }

  $sess = isset($_SESSION['pw_reset']) && is_array($_SESSION['pw_reset']) ? $_SESSION['pw_reset'] : null;
  if (!$sess || !isset($sess['email'], $sess['code_hash'], $sess['expires_at'])) {
    $rejectVerification();
  }
  if (!hash_equals((string)$sess['email'], $email)) {
    $rejectVerification();
  }
  if (time() > (int)$sess['expires_at']) {
    unset($_SESSION['pw_reset']);
    $rejectVerification();
  }
  if (!password_verify($code, (string)$sess['code_hash'])) {
    $rejectVerification();
  }

  // The mailbox has been proved, so nothing counted on the way here should
  // still be held against this address.
  monitoring_password_reset_clear_throttle($conn, $email);

  // Create a short-lived reset token (returned to client) to authorize password change.
  $token = bin2hex(random_bytes(16));
  $resetTokenExpiresInSeconds = 15 * 60;
  $resetTokenExpiresInMinutes = (int)max(1, ceil($resetTokenExpiresInSeconds / 60));
  $_SESSION['pw_reset']['verified'] = true;
  $_SESSION['pw_reset']['reset_token_hash'] = hash('sha256', $token);
  $_SESSION['pw_reset']['reset_token_expires_at'] = time() + $resetTokenExpiresInSeconds;

  monitoring_respond(200, [
    'success' => true,
    'reset_token' => $token,
    'reset_token_expires_in_minutes' => $resetTokenExpiresInMinutes,
  ]);
} catch (Throwable $e) {
  monitoring_respond(500, ['success' => false, 'message' => 'Server error.']);
}
