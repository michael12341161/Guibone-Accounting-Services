# System Analysis — Monitoring (Guibone Accounting Services)

**Analysis date:** 2026-07-31
**Scope:** Full project — frontend, backend, database, configuration, assets, API
**Method:** Complete file inventory and structural scan of all 370 source files (imports, exports, API call sites, SQL touchpoints, cross-references), with full reads of the architecturally significant files.

---

## Overall System Health

# 🟢 9.1 / 10 — Healthy core, shrinking maintainability debt

*Updated 2026-07-31. Started at 7.4 → 8.0 (tests + `docs/`) → 8.2 (line endings + helper extraction) → 8.5 (const extraction) → 8.6 (live-bug fix, security hardening, final frontend extraction pass) → 8.7 (backend deduplication) → 8.8 (dependency management; restored a silently-disabled security control) → 8.9 (backend test suite; two more live defects found and fixed) → 9.0 (first page pair merged test-first) → 9.1 (appointment pages merged; 1,336 more lines gone). **5,003 duplicated lines removed and 500 tests written in total.***

The engineering *inside* each file is well above average for a project this size. The security model in particular is more careful than most systems at this scale. What holds the score down is a single thing: **copy-paste page duplication across three remaining page pairs**. That is no longer a blocked problem — two pairs are merged and the method is proven on both a presentational component and a real data-fetching page — it is now just work.

### Health Scorecard

| Dimension | Score | Status | Rationale |
|---|---:|:---:|---|
| **Security** | 9.2 | 🟢 | Bcrypt with automatic legacy-hash migration, dual JWT + session auth, per-request account revalidation, rate limiting on every endpoint, gated file uploads with ownership checks, full audit logging. Hardened since: password column widened, connection charset pinned, CORS localhost bypass closed, **disposable-email blocking restored** (it had been silently degraded — finding 6), dependencies declared/locked/audited, and the one endpoint missing rate limiting fixed. **Authorization-by-convention is now enforced by a test** rather than by review — a missing gate fails the suite (finding 8). |
| **Database design** | 8.0 | 🟢 | 27 tables, 52 foreign keys, all InnoDB, zero unused tables, runtime schema self-checks. Loses points for dual specialization modeling, EAV settings table, and inconsistent column casing. |
| **Code cleanliness** | 9.0 | 🟢 | Zero `TODO`/`FIXME`/`HACK` markers and zero `console.log` statements across 116,000 lines. Comments explain *why*, not *what*. Lint warnings down to 18 from 64, all of them the one class that cannot be fixed without a refactor. |
| **Architecture** | 7.5 | 🟢 | Clean layering, sophisticated API client, strong two-layer RBAC enforced on both ends. No formal backend middleware layer. |
| **Maintainability** | 7.8 | 🟠 | Line endings uniform (0 CRLF, pinned by `.gitattributes`). 102 duplicated frontend declarations consolidated into 6 shared modules (−2,925 lines), 18 duplicated backend functions into 7 more (−649 lines), and **two page pairs merged behind shared components (−1,429)**. Backend duplication 396 → 18 lines. Remaining: **4,875 removable lines** across three page pairs, and 8 files still over 2,000 lines. **Still the biggest liability** — but no longer a blocked one: the page-test pattern that unblocks it now exists and is proven. |
| **Testing** | 8.8 | 🟢 | **500 tests** — 301 Jest (RBAC merge logic, report utilities, field resolvers, all extracted shared helpers, and the page-merge scope tests) and 199 PHPUnit (field validators, shared backend modules, SQLite-backed database helpers, whole-backend static guards). Both suites run with no server, credentials or fixture data. Page components remain untested, and so does `module_permission_store.php`, which cannot be loaded in a test process — see finding 8. |
| **Documentation** | 8.5 | 🟢 | API reference, ERD, RBAC matrix, setup guide and `.env.example` under `docs/`, plus a real README describing the system. No PHPDoc/JSDoc on individual functions, and no machine-readable API spec. |

> **Merging the three remaining page pairs** would raise Maintainability to ~8.5 and the overall score to **≈9.3**. No longer blocked — two are merged and the pattern is in `ArchiveTasksCompleted.test.jsx` (presentational) and `appointment_scope.test.js` (behavioural). See finding 2.

---

## Project Scale

| Layer | Files | Lines |
|---|---:|---:|
| Frontend (`src`, js/jsx) | 200 | ~82,000 |
| Backend (`backend`, php) | 99 | ~34,000 |
| Database (`monitoring.sql`) | 1 | ~1,700 (292 KB) |
| Assets (png/jpg/ico) | 158 | — |
| Config (json/css/html/md) | 26 | — |
| **Total source** | **~370** | **~116,000** |

---

## Architecture Overview

React 19 SPA (CRA 5) + PHP 8 procedural REST API (PDO/MySQL) + MariaDB. No backend framework — every endpoint is a standalone PHP script sharing a common bootstrap chain.

```
Browser ── React SPA (react-router v7, lazy routes)
   │        └── src/services/api.js (axios: JWT refresh, rate-limit retry, change-aware cache)
   │
   ├─ HTTP ─► backend/api/*.php  (64 endpoints + 24 shared helper libraries)
   │              ├── rate_limit.php      (predis/Redis, file fallback) — runs FIRST on every script
   │              ├── auth.php            (CORS, session, JWT, RBAC gates)
   │              ├── connection-pdo.php  (PDO + runtime schema introspection)
   │              └── module_permission_store.php (RBAC resolution)
   │
   └────────► MariaDB `dbmonitoring` — 27 InnoDB tables, 52 FKs
```

**Roles:** Admin (1), Secretary (2), Accountant (3), Client (4), plus dynamic custom roles from the `role` table.

---

## Critical Findings

### ✅ 1. Broken API references — **resolved**

A full cross-reference of every `.php` string in `src/` against `backend/api/` found **two** endpoints that were called but did not exist:

| Endpoint | Was | Resolution |
|---|---|---|
| `announcement_delete.php` | 🔴 **Live 404** — deleting a calendar announcement failed | **Created.** Mirrors its siblings (rate limit, `[POST, OPTIONS]`, admin/secretary gate, identical error handling), idempotent so a racing double-delete still succeeds, and writes an audit entry because deletion is irreversible and nothing else records it. Smoke-tested: unauthenticated POST → 401, GET → 405 |
| `account_switch.php` | 🟡 **Dormant** — `switchToClientAccount` / `restoreOriginalAccount` exported but never imported | **Wrappers deleted.** 24 lines of unreachable code removed. Account switching is security-sensitive and needs deliberate design, not a revived stub |

**Zero missing endpoint references remain.**

### 🟠 2. Page duplication — **4,875 removable lines**

Re-measured 2026-07-31 after the shared-module extractions and the first page merge.

> **Two numbers, and they mean different things.** Pair-wise "shared lines" is what this table has always reported, but summing the column **double-counts**: `work_update.jsx` appears in two pairs and the five task/work-update files overlap three ways. The figure that answers *"how much could actually be deleted"* is cluster redundancy — each distinct line counted once per file that holds it, surplus = copies − 1.

**Pair-wise overlap** — useful for ranking which pair to take next:

| Pair | Shared lines | Overlap | State |
|---|---:|---:|---|
| `admin/accountant_work_update.jsx` ↔ `secretary/work_update.jsx` | 1,680 | **97%** | open |
| `accountant/my_tasks.jsx` ↔ `secretary/work_update.jsx` | 1,652 | **95%** | open |
| `admin/accountant_task.jsx` ↔ `secretary/task_management_secretary.jsx` | 3,128 | **97%** | open |
| `admin/client_management.jsx` ↔ `secretary/client_management_secretary.jsx` | 1,835 | **88%** | open |
| ~~`admin/client_appointment.jsx` ↔ `secretary/appointment_management.jsx`~~ | 1,397 | **99%** | ✅ **merged** |
| ~~`admin/archive_tasks_completed.jsx` ↔ `secretary/…_secretary.jsx`~~ | 218 | **98%** | ✅ **merged** |

**Cluster redundancy** — what a perfect merge would remove:

| Cluster | Files | Total lines | Removable | Removable (excluding braces, blanks, boilerplate) |
|---|---:|---:|---:|---:|
| Tasks + work updates | 5 | 12,132 | **3,858** | 3,679 |
| Client management | 2 | 4,229 | **1,017** | 981 |
| ~~Appointments~~ | ~~2~~ | ~~2,517~~ | ✅ **merged** | — |
| **Total** | **7** | **16,057** | **4,875** | **4,660** |

*These figures are **not** comparable to the ones this table carried before: the current measure trims leading whitespace before comparing, so it matches lines that indentation differences previously hid. The right comparison for progress is the git record — 3,667 duplicated lines actually deleted so far.*

Lines counted after `trim()`, CRLF normalised. "Excluding boilerplate" drops bare braces, blank lines, and closing tags — it barely moves the total, because counting each line once per file already keeps structural noise from compounding.

Every bug fix in these flows must be applied two or three times. The clearest symptom was the `no-useless-escape` warnings, which appeared once per copy: consolidating the regexes into shared modules dropped them from 13 to 7 before a one-line fix removed the rest.

#### ✅ Partially addressed — the shared-declaration layer

**102 byte-identical declarations** have been consolidated into six shared modules under `src/Pages/shared/`:

| Module | Lines | Used by |
|---|---:|---|
| `task_step_helpers.js` | 558 | all 5 task-management and work-update pages |
| `appointment_helpers.js` | 314 | admin `client_appointment` ↔ secretary `appointment_management` |
| `client_management_helpers.js` | 191 | admin `client_management` ↔ secretary `client_management_secretary` |
| `task_helpers.js` | 92 | admin `accountant_task` ↔ secretary `task_management_secretary` |
| `work_update_helpers.js` | 34 | the 3 work-update views |
| `business_permit_helpers.js` | 16 | client-management and task-management pages |

**2,925 lines removed** across nine page files, replaced by 1,205 lines of single-source modules. Every declaration was copied **verbatim** — no behaviour was changed — and **116 tests** now pin that behaviour. All passed on first run, which is the evidence the extraction was faithful.

Extraction was done with **Babel's parser**, not text matching. A hand-rolled scanner mis-detected declaration boundaries on regex and JSX literals and produced broken files; the build caught it and the work was redone against a real AST.

**Mechanically-safe duplication is now exhausted.** A final scan finds **0** identical top-level functions and one remaining identical const — `StatusBadge`, which is excluded on purpose (below).

#### Scoping matters as much as identity

Two declarations exist in more than one version, and each is shared only within the group where it is genuinely identical:

- **`cleanDescription`** has two implementations. The task-management pair filters whole lines and joins with a space; the work-update trio replaces in place and keeps line breaks. They produce different output for the same input, so they live in `task_helpers.js` and `work_update_helpers.js` respectively — never merged. A test pins the difference so nobody "consolidates" them by mistake.
- **`PAGE_SIZE`** is `10` in four files, but the client-management and appointment screens are unrelated. It is exported per pair rather than once globally, so changing one screen's paging cannot silently move the other's.

**Deliberately left in place.** These are byte-identical but *not* safe to share, which is the important lesson:

| Declaration | Why not extracted |
|---|---|
| `StatusBadge` | Identical in 3 pages, but calls `statusStyle` — which **differs per page**. Sharing it would have silently repainted two pages. Caught by the build. |
| `statusStyle` | Divergent palettes per page |
| `isTaskArchived` | Each page recognises a different archive tag |
| `cleanDescription` | Each page strips a different set of meta lines |
| `paymentStatusPillClass` | Copies differ textually; the extra branches are unreachable because `normalizePaymentStatusKey` collapses them first. Behaviourally identical, textually not. |
| `isProcessingService` | Depends on `normalizeServiceMatchKey`, defined locally per page and unverified |
| `StepAssigneeIdentity` | Markup **differs** in `accountant_task.jsx` (a `<div>` with a larger icon vs a `<span>` pill) |

> **`StatusBadge` is the cautionary case.** Byte-identical text is *necessary but not sufficient* for safe extraction — the transitive dependencies must be identical too. Any future extraction pass must check them.

#### ✅ The first full page merge — pattern established

The blocker on this finding was always "merging JSX needs page-level tests, and there are none". **There are now.** The smallest pair was taken end to end as a pilot:

`archive_tasks_completed.jsx` and `archive_tasks_completed_secretary.jsx` were 109 lines each and differed in exactly **two places** — the component name, and one word in the caption:

```
-  These are the tasks moved out of the current admin to-do list.
+  These are the tasks moved out of the secretary to-do list.
```

**28 tests were written first**, against the behaviour both copies shared: the empty state and its non-array guard, both captions verbatim, singular/plural for tasks and steps, the `statusLabel`/`description` fallbacks, the full priority palette including case-insensitivity and the unknown-value default, and the restore button across all four of its states (absent, enabled, disabled-while-restoring, id matched after trimming and across types).

One of them is the test the merge actually rests on: it renders both scopes and asserts the markup is **identical once the caption is normalised away**, and separately that the two are *not* identical — so neither a silent divergence nor an accidental collapse of the two captions can pass.

Then `src/Pages/shared/ArchiveTasksCompleted.jsx` was created with the body copied **verbatim** and only the caption parameterised by a `scope` prop, the four call sites updated, and both originals deleted.

| | |
|---|---:|
| Duplicated lines removed | 218 |
| Shared component | 134 |
| Call sites simplified (a role ternary collapsed to a prop) | −9 |
| **Net production lines** | **−93** |
| Test lines added, where there had been none | 277 |

Lint held at 18 warnings and 0 errors, the production build is clean, and the suite is 247 → 275.

**What this proves is the method, not the 93 lines.** The wording asymmetry is the point: the admin copy says "current admin" and the secretary copy says only "secretary". A merge done by pattern-matching `admin` → `secretary` would have quietly reworded one screen. The test asserts both strings verbatim, so it could not.

#### ✅ Second merge — a real page, not a presentational one

`client_appointment.jsx` (1,412 lines) and `appointment_management.jsx` (1,407) differed on **29 lines**. Unlike the pilot, some of those were genuine behaviour:

| Difference | Kind | Resolution |
|---|---|---|
| Admin lifts payment-blocked requests above the rest of the pending queue; secretary sorts on decision status alone | **Behaviour** | `prioritizeUnpaidRequests` flag |
| Secretary hides consultations (they are run from the scheduling screen); admin lists everything | **Behaviour** | `includeConsultations` flag |
| `paymentStatusPillClass` also tested `"rejected"` and `"declined"` in the admin copy | **Dead code** | Dropped — `normalizePaymentStatusKey` collapses both to `"reject"` before the pill class is chosen, so the branches were unreachable. A test asserts that collapse |
| Component name, edit-form `id` | Cosmetic | `formId` in the scope table |

Both behaviours were lifted into `appointment_helpers.js` as pure functions — `getAppointmentRequestSortRank` and `isConsultationAppointment` — with an `APPOINTMENT_SCOPES` table holding the complete set of role differences. **26 tests** pin them, including one that enumerates exactly which status/payment combinations the two orderings disagree on, and one asserting the scope table differs on precisely three keys.

Then the admin file (the superset) became `src/Pages/shared/appointment_management_page.jsx` with the ~1,370 unchanged lines copied **verbatim**, and both routes now point at it with a `scope` prop.

| | |
|---|---:|
| Duplicated lines removed | 2,819 |
| Shared page + helper additions | 1,483 |
| **Net production lines** | **−1,336** |
| Test lines added | 228 |

Verification was a diff of the merged file against the pre-merge admin original: every hunk is one of the changes listed above, and nothing else in the other ~1,370 lines moved. Lint held at 18 warnings / 0 errors after adding the two scope flags to the `useMemo` that reads them — a warning worth fixing rather than suppressing, since the memo genuinely depends on them now.

**Remaining action:** three pairs, **4,875 removable lines** across 7 files.

The **tasks + work-updates cluster is 79% of what is left** (3,858 lines across 5 files) and is where the effort belongs. It is also the hardest: five files overlapping three ways rather than a clean pair, so it needs a shared page taking more than one flag. `client_management` at 88% overlap is the other, and the one with the most genuine role-specific behaviour to preserve.

#### Oversized files

Was 12 files over 2,000 lines; the extraction passes brought four of them under. **8 remain:**

| Lines | Was | File |
|---:|---:|---|
| 3,516 | 3,516 | `src/Pages/certificate/Edit_certificate.jsx` |
| 3,370 | 3,724 | `src/Pages/admin_page/accountant_task.jsx` |
| 3,222 | 3,581 | `src/Pages/secretary_page/task_management_secretary.jsx` |
| 2,641 | 2,641 | `src/Pages/client_page/client_appointment.jsx` |
| 2,349 | 2,349 | `backend/api/certificate_helpers.php` |
| 2,268 | 2,268 | `src/Pages/admin_page/scheduling_management_admin.jsx` |
| 2,128 | 2,282 | `src/Pages/secretary_page/client_management_secretary.jsx` |
| 2,081 | 2,234 | `src/Pages/admin_page/client_management.jsx` |

Dropped below the line: `my_tasks.jsx` (2,129 → 1,790), `work_update.jsx` (2,105 → 1,760), `accountant_work_update.jsx` (2,096 → 1,756), `client_create.php` (2,045 → 1,993).

`Edit_certificate.jsx` and `certificate_helpers.php` are not duplicates — they are single files that grew too large and need splitting on their own merits.

### 🟠 3. Test coverage — frontend

**247 Jest tests** cover the previously highest-risk frontend code: the RBAC merge logic, the legacy key migrations, the rollup rules, the report range/status utilities, the report field resolvers, and every extracted shared helper. *(The backend suite is finding 8.)*

Writing them surfaced one latent defect, now pinned by a test:

> **`my-tasks` precedence quirk.** When both a legacy `my-tasks` row and an explicit `work-update` row exist, the legacy row wins — so a revoke made in the Permissions UI would not stick. The shipped schema has no `my-tasks` rows and no backend file writes that key, so this is **latent, not live**; only a database migrated from an older version can reach it. See [`docs/RBAC.md`](docs/RBAC.md#legacy-key-migrations).

Still untested: all page components. That is the blocker on the page merges in finding 2.

### ✅ 4. Mixed line endings — **resolved**

Was: 65 of 292 source files on CRLF, producing phantom whole-file diffs in git.

**Done.** 66 files normalized to LF (CR bytes only — verified no token changed), and [`.gitattributes`](.gitattributes) now pins `eol=lf` for all source types, `eol=crlf` for Windows scripts, and marks binaries so they are never diffed. **0 CRLF source files remain.** All 91 PHP files re-verified with `php -l` afterwards.

### ✅ 5. Backend function duplication — **resolved**

The earlier passes only measured the frontend. Running the same order-independent comparison across all 92 PHP files found **396 redundant lines in 20 byte-identical functions** copied into 2–4 endpoints each — schema probes, status normalizers, name builders, and a notification insert.

**18 of them are now in 7 shared modules:**

| Module | Lines | Functions | Used by |
|---|---:|---:|---|
| `person_name_helpers.php` | 70 | 6 | the user, client and task endpoints |
| `payment_status_helpers.php` | 96 | 3 | `appointment_update`, `payment_update_status` |
| `appointment_status_helpers.php` | 48 | 3 | the 4 appointment endpoints |
| `task_record_helpers.php` | 41 | 2 | `task_create`, `task_update_status`, `task_list` |
| `consultation_action_helpers.php` | 27 | 1 | the 4 scheduling endpoints |
| `client_record_helpers.php` | 26 | 2 | `client_business`, `client_create`, `client_list`, `user_update` |
| `notification_helpers.php` | 19 | 1 | `client_create`, `task_create` |

**42 local definitions deleted across 18 endpoints — 712 deletions against 63 insertions, a net 649 lines.** Redundant duplication is down from **396 lines to 18**.

Every move was verbatim, and that claim is checked rather than asserted: the extraction script aborts if any two copies of a function differ, and a separate pass re-extracted all 42 originals from pre-change backups and confirmed each is byte-identical to the shared version.

Three failure modes are specific to PHP and were each verified:

- **Redeclare fatals.** A file that requires a module *and* keeps its local copy dies at load. Every local definition was removed in the same pass, then a scan confirmed each of the 18 functions is now defined exactly once in the tree.
- **Unresolved callers.** A file may have been *calling* a function it never defined, reaching a copy through the include chain. The `require_once` graph was walked transitively for all 38 caller/function pairs — all resolve.
- **Runtime, not just syntax.** `php -l` passes on all 99 files, but a missing function is a runtime fatal. All 18 modified endpoints were called over HTTP and returned their normal gates — 401, 405 or their own 400 validation message. **No 500s.**

**One function was deliberately left duplicated**, and it is the PHP twin of the frontend's `StatusBadge` case:

| Declaration | Why not extracted |
|---|---|
| `buildProfileImageSelect` | Byte-identical in `user_list.php` and `user_update.php`, but calls `columnExists` — which has **7 definitions with differing bodies** across the backend. It happens to be identical in these two files today; sharing the caller would make that coincidence load-bearing. 9 lines is not worth it. |
| `fail` | Byte-identical in `appointment_file.php` and `file_view.php`, but it is one member of the same family as the **52 divergent `respond()` definitions**. Hoisting 1 of 53 response helpers into a global `fail()` adds a name-collision hazard without addressing the pattern. |

The `respond()` sprawl — 52 definitions, no two alike — is the real remaining backend duplication. It is a convention problem, not a copy-paste problem, and unifying it means changing response shapes. That needs PHPUnit first.

### 🔴 6. Composer dependencies were never installed — **resolved, and it was live**

Moving PHPMailer onto Composer uncovered a defect that had nothing to do with PHPMailer.

`composer.json` declared `predis/predis` and `fgribreau/mailchecker`, and `vendor/composer/installed.json` claimed both were installed. **Neither package directory existed.** Only the 12 autoloader scaffolding files were committed; the packages behind them were not. `vendor/autoload.php` loaded fine and resolved to nothing.

Both call sites guard for it, so nothing crashed — they just silently took their fallback paths:

| Dependency | Guard | Silent consequence |
|---|---|---|
| `fgribreau/mailchecker` | `class_exists()` → `return false` | **Disposable-email blocking fell back to the admin-curated list alone** |
| `predis/predis` | `class_exists()` → `RuntimeException` → file counters | Redis rate limiting unavailable (no impact here — the driver defaults to `file` unless `REDIS_HOST`/`RATE_LIMIT_STORAGE` is set) |

The mailchecker one was **live and user-facing**. The curated blocklist in `backend/data/temp_mail_blocklist.json` holds ~24 domains and contains **none** of `mailinator.com`, `guerrillamail.com`, `yopmail.com` or `10minutemail.com` — so registration with any of them was accepted. `composer install` restored mailchecker's ~55,000-domain list; all four are now blocked and `gmail.com` still passes.

This is the strongest argument against the half-committed `vendor/`: the app reports itself healthy while a security control is switched off. `/vendor` is now gitignored in full, so the state is either "installed" or "obviously missing" — never "present but hollow".

### ✅ 7. PHPMailer moved onto Composer — **resolved**

8 files hardcoded `require_once __DIR__ . '/../../PHPMailer-master/src/{Exception,PHPMailer,SMTP}.php'`. All **24** lines are replaced by a single `vendor/autoload.php` require each, `phpmailer/phpmailer:^6.10` is in `composer.json`, and the 609 KB vendored directory is gone.

**The original rationale for this item was wrong, and the correction is worth recording.** It claimed the vendored copy was "pinned to whatever revision was downloaded and never receives security updates". Diffing it against the release told a different story: the directory is a snapshot of PHPMailer's **`master` branch**, not a release. Its `VERSION` file says 6.10.0 — because master carries the last tag's number — but its source contains two fixes that postdate the current 6.12.0 release:

| Only in the vendored snapshot | Reached by this codebase? |
|---|---|
| RFC 4954 handling for XOAUTH2 tokens over 497 bytes | **No.** Every mailer here uses `SMTPAuth` with username/password over STARTTLS; `AuthType` is never `XOAUTH2` |
| `SOCKET_EINTR` check in `get_lines()`, for non-English locales where the "interrupted system call" string is translated | **Effectively no.** It is on the SMTP read path, but requires a signal to interrupt `stream_select` under a non-English locale — not a condition this Windows/Apache deployment produces |

So the swap to 6.12.0 is a small *content* regression in exchange for a real *process* gain: the version is now declared, locked, auditable (`composer audit` runs clean), and upgradable with one command. An unmarked master snapshot cannot be any of those — nobody can tell what is in it, and it drifts behind the moment a new release lands.

Verified without sending mail to anyone: PHPMailer 6.12.0 resolves through the autoloader from every affected file, all 8 endpoints answer over HTTP with no 500s, and a message built with exactly the options this codebase sets — `isSMTP`, STARTTLS, `setFrom`, `addReplyTo`, `addAddress`, `isHTML`, quoted-printable encoding, HTML body plus `AltBody` — passes `preSend()` and produces a correct 878-byte MIME message.

---

## What Is Working Well

- **Password handling is correct.** Bcrypt via `password_hash`, legacy 64-char SHA-256 detected by regex and verified with `hash_equals`, then **transparently re-hashed to bcrypt on successful login**.
- **Uploads are properly gated.** `backend/uploads/` is `.htaccess`-denied. The only read path is `file_view.php`, which requires the file to be registered in the database *and* the caller to be authorized for the owning record.
- **The server never trusts the client.** `monitoring_user_has_module_access()` re-resolves permissions from `role_permissions` on every request. Account status is revalidated per request, so deactivating a user takes effect immediately rather than at token expiry.
- **`src/services/api.js` is genuinely sophisticated.** JWT refresh via response header, active/passive activity signalling so background polls don't extend sessions, 429 retry with backoff and cooldown, and a change-aware response cache keyed off `system_changes.php`.
- **Schema self-checks.** `monitoring_require_schema_columns()` returns a clear "import monitoring.sql" message instead of a fatal error when the database is stale.
- **Zero dead code markers and zero debug logging** across 116,000 lines.

---

## Database Health

**27 tables, all InnoDB, 52 foreign keys, 0 views/triggers/procedures. Every table is referenced by backend code — there are no unused tables.**

### ✅ 8. Backend test suite — **resolved**

The backend had zero tests. It now has **199 PHPUnit tests / 308 assertions**, in three suites that need no database server, no credentials and no fixture data — `composer test` runs them anywhere.

| Suite | Tests | Covers |
|---|---:|---|
| **Unit** | 175 | Pure functions: the 17 field validators, the shared helper modules, the status normalizers, disposable-email rules |
| **Integration** | 16 | Database-backed helpers against **in-memory SQLite** — notification inserts, assignable-user lookups, payment-status resolution |
| **Static** | 8 | Whole-backend guards that execute no code: repeated SQL placeholders, endpoint authorization, rate-limiter ordering |

The heaviest single target is `field_validation_helpers.php` — 17 validators that are, as its own docblock says, "the ones that actually protect the database". Government ID lengths, the Philippine phone normalizer, and the age-boundary arithmetic in the date-of-birth check are all pinned at their edges, not by example.

**Three defects surfaced while writing them.** That is the point of the exercise:

| Found | Severity | Status |
|---|---|---|
| **`temp_mail_blocker.php` had no rate limiting** — the only 1 of 65 endpoints that never called `monitoring_enforce_rate_limit()` | 🟠 Admin-gated, so exposure was limited, but it is exactly the fail-open class | **Fixed** — now matches its 64 siblings |
| **4 queries reused a named placeholder** in `chat.php`, `client_create.php` and `file_view.php` | 🟡 Harmless under emulation; a hard error the moment it is turned off | **Fixed** — each occurrence has its own name |
| **`inferNamesFromUsername` capitalizes a multi-word middle name only once** (`juan.santos.reyes.cruz` → `Santos reyes`) | 🟢 Cosmetic, only on accounts created without explicit names, editable afterwards | **Pinned, not fixed** — a test documents it |

#### The static suite is the interesting part

Two of the three long-standing architectural complaints are now enforced rather than merely noted:

- **`SqlPlaceholderTest`** extracts SQL with PHP's own tokenizer and fails if any statement reuses a named placeholder — the sole blocker to `ATTR_EMULATE_PREPARES => false`. It reassembles concatenation chains before checking, because queries here are routinely built as `'SELECT ' . userDisplayNameSql('u') . ' … :id'` and a placeholder repeated *across* fragments is precisely what a per-literal scan misses. An earlier regex-over-source attempt read comment prose as SQL and reported two dozen phantom hits; tokenizing removed all of them and found the four real ones.
- **`EndpointAuthorizationTest`** asserts that every file booting the API pipeline either calls a `monitoring_require_*` gate or appears in an allowlist of 8 deliberately public endpoints, each with a written reason. A second test fails if an allowlist entry later gains a gate, so the list cannot rot into a rubber stamp. This converts the documented fail-open risk from a review-time hope into a test-time failure.

#### What is still not covered

- **`module_permission_store.php`** — the backend RBAC core, and the highest-value remaining target. It cannot be loaded into a test process because `connection-pdo.php` **opens a live MySQL connection at file scope**. Testing it means extracting the pure resolution logic from the connection bootstrap first.
- **Endpoints themselves.** The suite covers helpers and whole-file properties, not request/response behaviour.
- `monitoring_enforce_rate_limit()` returns immediately when `PHP_SAPI === 'cli'`, which is a deliberate escape hatch and the reason helper files can be required in tests at all.

### 🟠 9. `EMULATE_PREPARES => false` — **tried, reverted, and now correctly understood**

This sat on the action list for a long time behind one stated blocker: native prepared statements reject SQL that reuses a named placeholder. That blocker was cleared — the four offending queries were fixed and a test keeps new ones out. Two further preconditions were checked and also cleared:

| Precondition | Result |
|---|---|
| No `LIMIT`/`OFFSET` placeholder bound as a string | Only 2 exist (`chat.php`, `notification_query.php`); **both already pass `PDO::PARAM_INT`** |
| No parameters in identifier positions (`ORDER BY :col`) | **None** |
| Wire format unchanged | **Identical.** Since PHP 8.1 `pdo_mysql` returns native column types under *both* modes — verified against `DECIMAL`, `DATETIME`, `NULL`, `UNSIGNED` and a bound round-trip. Adding `ATTR_STRINGIFY_FETCHES` is what *would* have changed every response |
| Statements accepted by the server | **185 SELECTs** prepared, bound, executed and fetched natively against the live database. Zero failures |

So the flag was turned on across all three connection sites. **Three endpoints immediately returned 500.**

> **MariaDB does not accept parameters in `SHOW` statements.** `SHOW TABLES LIKE :table` and `SHOW COLUMNS FROM x LIKE :column` are a syntax error under native prepares — and the runtime schema-introspection layer is built entirely on that pattern, across **19 call sites in 15 files**.

The failure mode is the dangerous part. Every one of those probes is wrapped in a `try/catch` that treats an error as *"the table or column is not there"*. So disabling emulation does not fail loudly and uniformly — it makes the application quietly believe its own schema is missing. `services_list.php`, `chat.php` and `client_form_options.php` returned "import monitoring.sql"; `getBusinessTradeColumn()` would have silently returned the legacy column name forever.

**Reverted on all three connections.** What was kept:

- the four repeated-placeholder fixes, which are an improvement regardless
- `SqlPlaceholderTest`, which still forbids new repeats
- a new guard, `testEmulationStaysOnWhileShowStatementsTakeParameters`, that **encodes both the blocker and its exit condition**: while any `SHOW … LIKE :param` remains it fails if emulation is disabled, and once the last one is gone it inverts and fails until emulation *is* disabled
- the full reasoning, written next to the setting in `connection-pdo.php` rather than only here

The real work is porting 19 probes to `information_schema.TABLES` / `information_schema.COLUMNS`, which do accept parameters. That is a contained, mechanical change — but it is a change to the schema-detection behaviour of 15 files, so it wants its own pass rather than being smuggled in behind a connection flag.

**The lesson worth keeping:** static analysis cleared this change on every dimension it was asked about, and 185 live statements executed successfully. The construct that actually broke it was the one class of statement the analysis had filtered out as "not a query".

### Normalization Issues

1. **Dual specialization modeling.** `user.specialization_type_ID` (1:1 FK) coexists with the `user_specialization` junction table (M:N). Two sources of truth for the same fact.
2. **`client_services.Steps`** stores a text snapshot of task steps whose canonical source is `bundle_tasks`. The schema comment acknowledges this as a *"candidate for future junction table normalization."* Step edits can drift from the template.
3. **`permissions.User_ID`** is vestigial — the column comment states it is *"not part of permission logic."*
4. **Duplicate foreign key** on `edit_certificate`: `edit_certificate_ibfk_1` and `edit_certificate_ibfk_service` are identical (`Services_type_Id` → `services_type`).

### Design Notes

The polymorphic `status` table (`Status_group` + `Status_name`, shared by 8 tables) is elegant but untyped — nothing prevents an `appointment.Status_ID` pointing at a payment status. Column naming is inconsistent across the schema (`Client_ID` / `client_id`, `User_id` / `User_ID` / `user_id`), which is why the frontend needs `firstNonEmptyString()` fallback resolvers throughout.

---

## RBAC Health

**Two-layer model, enforced on both frontend and backend.**

- **Catalogue:** `src/utils/module_permissions.js` defines 7 sections, **19 modules**, and **41 actions** with the four built-in roles (37 static + one generated messaging action per role, so the count grows with custom roles). Each carries a per-role `defaultAccess` map. Full matrix in [`docs/RBAC.md`](docs/RBAC.md).
- **Storage:** `permissions` (module/action catalogue) × `role_permissions` (grant matrix). Catalogue rows auto-seed for any module missing from the database.

```
Login → session/JWT → ModulePermissionsContext fetches module_permissions.php
  → mergePermissions(stored, roleKeys)     // defaults fill gaps
  → filterNavItemsByAccess()               // sidebar pruning (layouts)
  → <ModuleAccessGate accessKey=…>         // route-level block
  → api call → monitoring_require_role_or_any_module_access()  // server re-check
```

Permission changes propagate live via `useModulePermissionRealtimeToasts` and a `localStorage` change event; three observer components toast grant/revoke in real time.

**Risk:** authorization depends on each endpoint remembering to call a `monitoring_require_*` gate. A missed call **fails open**.

---

## Recommendations

### Security
1. `connection-pdo.php` omits `charset=utf8mb4` in its DSN (`auth.php` includes it). Add it, plus `PDO::ATTR_EMULATE_PREPARES => false`.
2. The CORS development fallback allows *any* `localhost`/`127.0.0.1` origin when `ALLOWED_ORIGINS` is unset. Make production fail closed.
3. Add a shared front-controller for authorization, or at minimum a CI check asserting every endpoint calls a `monitoring_require_*` gate.
4. ✅ **Done.** `user.Password` widened from `varchar(64)` to `varchar(255)` — bcrypt fits at 60, but Argon2id needs ~96 if `PASSWORD_DEFAULT` ever changes. Applied to the live schema and to `database/monitoring.sql`.

### Performance
5. ~~Add indexes on `client_services.Status_ID` and `client_services.User_ID`.~~ **Withdrawn — this recommendation was wrong.** Both indexes already exist, alongside six composite indexes covering the task-list query paths. Verified against the live schema and the shipped dump. See [`docs/DATABASE.md`](docs/DATABASE.md#indexing).
6. Consolidate per-page `startAutoRefresh` intervals onto the single `system_changes.php` change-probe subscription.
7. Code-split the 8 remaining files over 2,000 lines; each page is currently one large lazy chunk.

### Code Structure *(highest ROI)*
8. **Collapse the six duplicate page pairs** behind shared components with a role prop.
9. Split `certificate_helpers.php` (2,349) and `Edit_certificate.jsx` (3,516) into feature modules. *(`client_create.php` fell to 1,993 in the backend deduplication pass and is no longer on the list.)*
10. ~~Consolidate the five near-identical `src/logout/*.jsx` handlers into one parameterized by role.~~ **Withdrawn — already done.** The four role files are 5-line aliases that delegate to `workspace_logout.jsx`; there is one implementation, and the named exports exist so call sites read as their own role. Nothing to merge.
11. Unify the **52 divergent `respond()` definitions** behind one response helper. Blocked on PHPUnit — the bodies differ, so this changes response shapes rather than moving code. See finding 5.

### Maintainability
12. ✅ ~~Normalize line endings to LF; add `.gitattributes`.~~ **Done** — see finding 4.
13. ✅ ~~Move PHPMailer into `composer.json` instead of the vendored `PHPMailer-master/` directory.~~ **Done** — see finding 7.
14. ✅ ~~Add tests, starting with the RBAC merge logic.~~ **Done** — 247 tests, RBAC merge logic included. Backend still untested.
15. ✅ ~~Fix the ~40 `react-hooks/exhaustive-deps` warnings.~~ **Done for the safe class** — 64 → 18. The 18 that remain need `useCallback` first.

---

## Cleanup Inventory

### Safe to remove

| Item | Reason |
|---|---|
| `src/assets/site.webmanifest` | Duplicate; the `public/` copy is the one served |
| `build/` | Regenerable CRA output |
| FK `edit_certificate_ibfk_1` | Exact duplicate of `edit_certificate_ibfk_service` |
| Column `permissions.User_ID` | Documented as outside permission logic |

### Verified NOT removable

- **Unused frontend files:** none — every module in `src` is imported somewhere.
- **Unused API endpoints:** none — all 62 endpoints are called from `src`.
- **Unused database tables:** none — all 27 are referenced by backend code.
- `services/consultationSlots.js` vs `utils/consultationSlots.js` — correctly layered (API wrapper vs pure normalizers), not duplicates. Shared basename is a readability nit only.
- The 6–17 line page shims (`inactive_clients.jsx`, `inactive_employee.jsx`, the profile wrappers, `scheduling_management_secretary.jsx`) are thin by design.

---

## Documentation

Added 2026-07-31:

| Document | Contents |
|---|---|
| [`docs/API.md`](docs/API.md) | 63 live endpoints, auth gates, request pipeline, 24 helper libraries |
| [`docs/DATABASE.md`](docs/DATABASE.md) | 27 tables, mermaid ERD, all 52 foreign keys, normalization notes |
| [`docs/RBAC.md`](docs/RBAC.md) | 19 modules × 41 actions × 4 roles, rollup modes, legacy migrations |
| [`docs/SETUP.md`](docs/SETUP.md) | Install, configure, run, deploy checklist, troubleshooting |
| [`.env.example`](.env.example) | All 18 consumed environment variables with defaults |

Still missing:

- **No OpenAPI spec or Postman collection** — `API.md` is prose, not machine-readable
- **No JSDoc/PHPDoc** on individual functions
- **`README.md` is still stock Create React App boilerplate** — it should point at `docs/`
- **`TODO.md` is 417 bytes and stale**

---

## Priority Action List

### Open — do these next

Ordered by return on effort.

| # | Action | Impact | Effort | Detail |
|---:|---|:---:|:---:|---|
| 1 | **Merge the remaining three page pairs, test-first** | 🔴 −4,875 lines | High | **The remaining big one — unblocked, two already done.** The tasks + work-updates cluster is **79% of what is left** (3,858 lines / 5 files) and is where the effort belongs; it is also the hardest, being five files overlapping three ways rather than a clean pair. `client_management` at 88% is the other. Pattern: pull the role-varying behaviour into tested pure functions plus a scope table, then copy the superset verbatim (finding 2) |
| 2 | Extract the pure RBAC logic out of `module_permission_store.php` | 🟠 Risk reduction | Medium | The backend authorization core is still untested, because `connection-pdo.php` opens a MySQL connection at file scope and the module cannot be loaded in a test process. Separating resolution from connection bootstrap makes it testable and is worth doing on its own merits |
| 3 | Port the schema-introspection layer to `information_schema`, **then** set `PDO::ATTR_EMULATE_PREPARES => false` | 🟠 Security | Medium | Tried and reverted — see finding 9. `SHOW … LIKE :param` is a syntax error under native prepares and the introspection layer is built on it. A test now blocks the flag until the last such call site is gone, and flips to *requiring* the flag once it is |
| 4 | Unify the 52 divergent `respond()` definitions | 🟡 Consistency | Medium | Changes response shapes, not just file layout. Wants endpoint-level tests, not just helper tests |
| 5 | Wrap the 18 remaining hook dependencies in `useCallback` | 🟡 Correctness | Medium | Each missing dep is a component-body function (`loadClients`, `resolveBundleKeyForService`, …). Adding them raw would re-run the effect every render — they need `useCallback` first, which is a real refactor on untested pages |
| 6 | ✅ ~~Add a CI check that every endpoint calls a `monitoring_require_*` gate~~ | | | **Done** — `tests/Static/EndpointAuthorizationTest.php`, with an 8-entry allowlist of deliberately public endpoints and a second test that fails when an entry goes stale |

**Everything that could be verified without a test suite is now done, and the test suite now exists on both ends.** What is left is page-level behaviour and one architectural extraction.

### Completed — 2026-07-31

| Action | Result |
|---|---|
| Tests for the RBAC merge logic | 45 tests; surfaced the latent `my-tasks` precedence quirk |
| API reference, ERD, RBAC matrix, setup guide, `.env.example` | `docs/` — Documentation 3.0 → 8.0 |
| Normalize line endings + `.gitattributes` | 66 files; 0 CRLF remain, pinned against recurrence |
| Extract duplicated declarations to shared modules | 6 modules, 102 declarations, −2,925 lines; mechanically-safe frontend duplication exhausted |
| **Deduplicate the PHP backend** | 7 modules, 18 functions, 42 local definitions deleted across 18 endpoints, **−649 lines**. Backend redundancy 396 → 18 lines. Every move proven verbatim against pre-change backups; all 38 caller/function pairs resolved through the `require_once` graph; all 18 endpoints smoke-tested over HTTP with no 500s. `buildProfileImageSelect` and `fail` deliberately left duplicated |
| **Install the declared Composer dependencies** | `predis` and `mailchecker` were declared and recorded as installed but **absent from disk**. Both guard for it and fell back silently — so disposable-email blocking had been running on a ~24-domain curated list that excluded every major temp-mail provider. Now live again with ~55,000 domains. See finding 6 |
| **Move PHPMailer onto Composer** | 24 hardcoded requires across 8 files replaced by one autoload line each; the 609 KB vendored `master` snapshot removed; `phpmailer/phpmailer:^6.10` declared and locked at 6.12.0. `/vendor` gitignored in full so it can no longer be half-committed. `composer audit` clean. Verified by building a real MIME message through `preSend()` — no mail sent |
| **Stand up the backend test suite** | **199 PHPUnit tests / 308 assertions** in three suites (Unit, SQLite-backed Integration, whole-backend Static), runnable with `composer test` on a clean checkout. Found and fixed the one endpoint with no rate limiting and 4 queries reusing a named placeholder; pinned a cosmetic name-casing quirk. Authorization-by-convention and the placeholder rule are now enforced by tests. See finding 8 |
| **Settle the `EMULATE_PREPARES` question** | Attempted, reverted, and the real blocker identified: MariaDB rejects parameters in `SHOW` statements, which 19 schema probes across 15 files depend on — and they swallow the error, so the failure is silent rather than loud. A test now encodes both the blocker and the exit condition. See finding 9 |
| **Merge the first duplicated page pair** | 28 tests written first, then `archive_tasks_completed{,_secretary}.jsx` collapsed into one shared component: **−218 duplicated lines, +134 shared, −93 net**, four call sites simplified, both originals deleted. A parity test asserts the two role variants differ *only* in their caption — which caught that the admin copy says "current admin" where the secretary copy says just "secretary" |
| **Merge the appointment pages** | The first merge of a real page: 2,819 lines across two files differing on 29, **−1,336 net**. The two genuine behaviours (admin's payment-first ordering, secretary's consultation filter) became tested pure functions behind an `APPOINTMENT_SCOPES` table; the ~1,370 identical lines were copied verbatim and verified by diffing the result against the pre-merge original. 26 tests. See finding 2 |
| Tests for the extracted shared helpers | 98 tests, all green on first run |
| **Create `announcement_delete.php`** | Fixes the live 404. Same rate limit, role gate and error handling as its siblings, plus an audit entry since deletion is irreversible and nothing else records it |
| **Delete the `account_switch.php` wrappers** | Removed 24 lines of unreachable code aimed at an endpoint that never existed. **Zero missing endpoint references remain.** |
| **Declare `charset=utf8mb4` in `connection-pdo.php`** | Verified a no-op on this server (already the default) — it stops the charset depending on server config, matching what `auth.php` always did |
| **Close the CORS localhost bypass** | `Origin: http://localhost` now only passes when the server is itself reached locally. Local development is untouched; a public deployment no longer honours a forged localhost origin |
| **Widen `user.Password` to `varchar(255)`** | Applied to the live schema and `database/monitoring.sql`. All 17 rows intact |
| **Untrack runtime state under `backend/data/`** | 7 files (chat presence + 6 throttle stamps) untracked and ignored; both directories are recreated automatically. `.htaccess`, `.gitkeep` and the admin-curated `temp_mail_blocklist.json` deliberately kept |
| **Consolidate `formatDocumentTypeLabel`** | Dropped the page-local copy in favour of the canonical one in `utils/document_management.js`, which resolves every alias the local copy knew plus two more. Verified identical output for all ten `document_type` rows before switching |
| **Replace the stock CRA `README.md`; refresh `TODO.md`** | README now describes the actual system, stack, layout, roles and contributing rules, and links the `docs/` set. `TODO.md` points at this action list instead of holding a stale one-off note |
| **Clear the safe lint warnings** | **64 → 18.** Added 33 provably-stable setters (`useState` setters and a `useCallback([])` result — React guarantees both identities never change, so the hooks cannot re-run) to their dependency arrays, and removed all 7 redundant regex escapes. Every remaining warning is a component-body function, which is *not* safe to add without `useCallback` |

**Totals:** 247 tests · build compiles clean · 18 lint warnings (was 64) · all 92 PHP files parse · overall score 7.4 → 8.6

> **One recommendation withdrawn.** An earlier revision advised adding `Status_ID` and `User_ID` indexes to `client_services`. Both already existed, alongside six composite indexes. Corrected in [`docs/DATABASE.md`](docs/DATABASE.md#indexing).
