# Setup Guide

Local development setup for the Monitoring system on XAMPP (Windows).

---

## Requirements

| Component | Version | Notes |
|---|---|---|
| PHP | 8.2+ | Ships with XAMPP; verified against 8.2.12 |
| MySQL / MariaDB | 10.4+ | Ships with XAMPP |
| Node.js | 18+ | React 19 + `react-scripts` 5 |
| Composer | 2.x | For the two PHP dependencies |
| Redis | optional | Rate limiting falls back to file counters without it |

**Stack:** React 19.2 · react-router 7 · Tailwind 3.4 · axios 1.13 · recharts 3.8 · PHP 8 (PDO/MySQL)

---

## 1. Place the project

The API base URL assumes the project sits under the XAMPP web root:

```
c:\xampp\htdocs\Monitoring\monitoring
```

If you put it elsewhere, update `REACT_APP_API_BASE_URL` in step 4.

## 2. Import the database

Start **Apache** and **MySQL** in the XAMPP control panel, then:

```bash
# From the project root
mysql -u root -e "CREATE DATABASE IF NOT EXISTS dbmonitoring CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
mysql -u root dbmonitoring < database/monitoring.sql
```

Or import `database/monitoring.sql` through phpMyAdmin at <http://localhost/phpmyadmin>.

This creates 27 tables and seeds the lookup tables (`status`, `role`, `permissions`, …). See [DATABASE.md](DATABASE.md).

> If the app later reports *"import monitoring.sql"*, the schema is out of date — the backend self-checks its columns at runtime and says so rather than throwing a fatal error.

### Demo data

The file ends with a **`-- DEMO DATA`** block so the management pages and Reports
have something to show on a fresh install:

| Dataset | Total | Split |
|---|---|---|
| Clients | 200 | Active 100 · Inactive 100 |
| Employees | 35 | Active 12 · Inactive 12 · Resigned 11 |
| Tasks | 90 | 15 each across the six task statuses |
| Registrations | 45 | Approved 23 · Rejected 22 |
| Appointments | 50 | Pending 13 · Approved 13 · Reject 12 · Reschedule 12 |
| Consultations | 30 | Approved 10 · Pending 10 · Reject 10 |
| Businesses | 200 | Pending 67 · Registered 67 · Unregistered 66 |

Every demo login is `Password123!`. Rows use ids ≥ 1000 and the block clears that
range before inserting, so it is safe to re-run and can be removed by deleting
the block (or by running just its `DELETE` statements).

The four date-windowed reports default to the **last 30 days with an open end**,
so those rows are dated relative to `CURDATE()` at import time — the totals hold
whenever the file is imported, not just on the day it was written. Tasks,
appointments and consultations are counted over that window; clients and
employees are all-time.

Two counts are worth knowing about. The Employees report excludes Admin
(`selectTeamMembers`), so the 35 are secretaries and accountants. And the
Registrations report only ever sees approved and rejected registrations —
`useReportDataset` always sends `exclude_unapproved_self_signup=1`, so the
report's "Pending" filter cannot match anything. The 15 pending and 10 rejected
self-signups the block also creates show up in **New Client Management** instead,
and are deliberately outside the 200.

## 3. Install dependencies

```bash
composer install   # phpmailer/phpmailer, predis/predis, fgribreau/mailchecker
npm install
```

> ⚠️ **`composer install` is not optional.** `vendor/` is gitignored and every dependency is restored from `composer.lock`. Skipping this step breaks all outbound email, because PHPMailer is loaded through the Composer autoloader. Disposable-email blocking and Redis rate limiting degrade silently rather than failing loudly, so a missing `vendor/` is easy to overlook — run `composer install` on every clone and every deploy.

Check it took:

```bash
php -r "require 'vendor/autoload.php';
  var_dump(class_exists('PHPMailer\\PHPMailer\\PHPMailer'),
           class_exists('Fgribreau\\MailChecker'),
           class_exists('Predis\\Client'));"
```

All three must print `true`.

## 4. Configure the environment

```bash
cp .env.example .env
```

Only the `REACT_APP_*` entries are read from `.env` — Create React App inlines them at **build** time, so restart the dev server after changing one.

The PHP backend does **not** read `.env`; there is no dotenv loader. Its variables must be real environment variables, set in `httpd.conf` or a `backend/.htaccess`:

```apache
SetEnv DB_NAME dbmonitoring
SetEnv ALLOWED_ORIGINS http://localhost:3000
```

Every backend variable has a working default, so a stock XAMPP install runs with none of them set. See [`.env.example`](../.env.example) for the full list.

## 5. Configure email (optional)

SMTP credentials are **not** environment variables. In order of precedence:

1. **The `settings` table** — set through System Configuration in the admin UI. This is the supported path: no file editing, no redeploy.
2. **`backend/api/smtp_config.php`** — a gitignored fallback used only when the database has no credentials:

   ```php
   <?php
   return [
       'SMTP_HOST' => 'smtp.gmail.com',
       'SMTP_PORT' => 587,
       'SMTP_USER' => 'you@example.com',
       'SMTP_PASS' => 'app-password-here',
   ];
   ```

Without SMTP the app runs fine; password reset and notification emails simply do not send.

## 6. Run

```bash
npm start
```

- Frontend: <http://localhost:3000>
- API: <http://localhost:3000/backend/api> → proxied to Apache at `/Monitoring/monitoring/backend/api`

Apache serves the PHP API; the CRA dev server serves the React app. Both must be running.

The dev server mounts `/backend` and forwards it to Apache
([`src/setupProxy.js`](../src/setupProxy.js)), so the API answers on the **same
origin as the page**. Nothing changes for local development — but it is what
makes step 7 possible.

## 7. Share the app over a forwarded port

This works with VS Code **Port Forwarding**, `code tunnel`, ngrok, Cloudflare
Tunnel or a plain LAN address, and needs no code changes.

1. Start Apache and MySQL, then `npm start`.
2. Forward **port 3000 only**. In VS Code: **Ports** panel → *Forward a Port* → `3000`.
3. Set the port's **Visibility** to **Public** (right-click the port). A private
   port demands a GitHub login from anyone who opens the link.
4. Share the generated `https://…-3000.…devtunnels.ms` URL.

Do **not** forward port 80 as well. One port is enough, and a second tunnel
actively breaks things: dev-tunnel hosts serve an anti-phishing interstitial on
first visit, so background API calls to a separate tunnel come back as HTML
instead of JSON.

### Why the API must not be an absolute localhost URL

`REACT_APP_API_BASE_URL` ships as the root-relative `/backend/api/`. Keep it
that way. An absolute `http://localhost/Monitoring/...` is resolved by **each
visitor's browser against their own machine**, and a visitor has no XAMPP on
theirs — so the UI loads, every request fails, and the app reports the backend
and database as unreachable while both are running perfectly on your PC.

Set an absolute value only when the API genuinely lives on a different host,
and set `ALLOWED_ORIGINS` on that host to match.

### Notes

- The session cookie becomes a first-party cookie on the tunnel host, so logins
  and RBAC behave exactly as they do locally. Requests are same-origin, so CORS
  and preflight are not involved and `ALLOWED_ORIGINS` stays unset.
- Anonymous traffic reaches PHP from the proxy, so every logged-out visitor
  shares one IP bucket in the rate limiter — the login endpoint's 10 attempts
  per minute is a total across them. Raise it for a busy demo with
  `SetEnv RATE_LIMIT_LOGIN_MAX_REQUESTS 30`. Signed-in traffic is already scoped
  per user and is unaffected.
- Apache on a port other than 80, or the project outside
  `c:\xampp\htdocs\Monitoring\monitoring`, needs `MONITORING_BACKEND_TARGET` /
  `MONITORING_BACKEND_PATH` in `.env`.
- This covers `npm start`. A `npm run build` deployment is served by Apache,
  which already sits in front of `backend/`, so no proxy is involved there.

---

## Testing

**582 tests across the two suites.** Neither needs a database server, credentials
or fixture data, so both run on a clean checkout.

### Frontend — 366 tests (Jest)

```bash
npm test                  # watch mode
CI=true npm test          # single run
CI=true npm test -- --coverage
```

Covers the RBAC merge logic, the report range/status utilities, the report field
resolvers, and every module under `src/Pages/shared/` — including
`ArchiveTasksCompleted.test.jsx`, the pattern for merging a duplicated page pair:
write the behavioural tests first, then assert that both role variants render
identical markup apart from the one string that is meant to differ.

Three of those modules exist to keep a screen from contradicting itself while it
loads: `module_access_view.test.js` pins the rule that access may be *granted*
from the cached permissions copy but never *denied* from it,
`nav_active_path.test.js` pins the rule that the sidebar highlights the clicked
destination rather than the location React has committed, and
`steps_panel_lifecycle.test.js` pins the rule that a floating card closes as
soon as the task it was opened for leaves the active list.

> Both loading-state rules trace to the same root cause: React Router 7 commits
> navigations inside `startTransition`, and every page is `React.lazy`. A route
> whose chunk is not cached yet suspends, and React answers a suspended
> transition by holding the previous tree on screen — so `useLocation()` keeps
> returning the old path until the download lands. Anything deriving UI from the
> committed location is stale for that whole window.

`src/setupTests.js` registers the jest-dom matchers and polyfills
`TextEncoder`/`TextDecoder`, which jsdom does not provide and `jspdf` reads at
import time.

### Backend — 216 tests (PHPUnit)

```bash
composer test              # all three suites
composer test:unit         # 192 — pure functions, no I/O
composer test:integration  #  16 — database helpers against in-memory SQLite
composer test:static       #   8 — whole-backend guards, no code executed
```

| Suite | What it covers |
|---|---|
| **Unit** | The 17 field validators, the shared helper modules, status normalizers, disposable-email rules |
| **Integration** | Notification inserts, assignable-user lookups, payment-status resolution. SQLite rather than MySQL so the suite needs no server; the SQL under test is portable, and the two MySQL-only constructs (`SHOW COLUMNS`, `INSERT IGNORE`) are asserted through their documented fallback paths |
| **Static** | Every endpoint calls an authorization gate or is a declared public exception; no SQL reuses a named placeholder; the rate limiter runs before the database is opened; statement emulation stays on while `SHOW … LIKE :param` probes exist |

The backend is procedural, so there is nothing to autoload — each test case pulls
in the helper it exercises via `monitoring_test_require()` from
`tests/bootstrap.php`. Only files free of load-time side effects can be loaded
this way; `module_permission_store.php` cannot, because `connection-pdo.php`
opens a MySQL connection at file scope.

> `monitoring_enforce_rate_limit()` returns immediately when `PHP_SAPI === 'cli'`.
> That escape hatch is what lets helper files be required in a test process at all.

## Production build

```bash
npm run build
```

Outputs to `build/`. Point Apache at it, or copy the contents to your web root. Set `ALLOWED_ORIGINS` to the real origin before deploying — see the security note below.

---

## Deploying to a live server

The app is a static React build plus a PHP/MySQL API, so it needs no Node
runtime in production — ordinary **shared cPanel hosting with PHP 8.2+ and
MySQL 10.4+** runs it. Confirm the host allows `AllowOverride All`:
`backend/uploads/.htaccess` is the only thing preventing direct download of
client identity documents, and a host that ignores `.htaccess` silently exposes
every uploaded file.

### What goes where

```
public_html/            ← everything inside build/ (index.html, static/, .htaccess)
public_html/backend/    ← the backend/ directory, unbuilt
public_html/vendor/     ← composer install output
```

The web root's `.htaccess` comes from [`public/.htaccess`](../public/.htaccess),
which `npm run build` copies into `build/`. It does three things: hands unknown
paths to `index.html` so React Router's deep links survive a refresh, leaves
`/backend/` alone so the API still answers, and caches fingerprinted assets
forever while never caching `index.html`.

> Without that rewrite, the site works until someone refreshes on
> `/admin/client-reports` or opens a shared link — then Apache looks for a folder
> of that name and returns **404**. The dev server hides this, so it only appears
> after deploying.

### Steps

1. **Build with the right API path.** `REACT_APP_API_BASE_URL=/backend/api/` is
   inlined at build time, so set it *before* `npm run build`, not after.
   Deploying into a subfolder rather than the domain root also needs `homepage`
   in `package.json` and `RewriteBase` in the `.htaccess` changed to match.
2. **Upload** `build/` contents, `backend/`, `composer.json`, `composer.lock`.
3. **`composer install --no-dev`** on the server. `vendor/` is gitignored, and
   skipping this **silently kills every outbound email** — PHPMailer loads
   through the Composer autoloader.
4. **Import the database** through phpMyAdmin: `database/monitoring.sql`.
5. **Set the backend environment.** Copy
   [`backend/.htaccess.example`](../backend/.htaccess.example) to
   `backend/.htaccess` and fill in `DB_*` and `ALLOWED_ORIGINS`. Keeping it in
   `backend/` rather than the web root matters: every `npm run build` overwrites
   the web-root `.htaccess`, which would wipe credentials placed there.
   *Verify `getenv()` actually sees them* — the file explains the PHP-FPM trap,
   where `SetEnv` reaches `$_SERVER` but not `getenv()`, and the app quietly
   falls back to `root` with no password.
6. **Permissions:** `backend/uploads/` and `backend/data/` must be writable.
   Confirm `backend/data/jwt_secret.php` persists — it signs every login, and
   losing it logs everyone out.
7. **Install the SSL certificate**, confirm `https://` loads, *then* uncomment
   the HTTPS redirect block at the top of the web-root `.htaccess`. Enabling it
   first makes the site unreachable.
8. **Email:** set SMTP through System Configuration in the admin UI. Gmail needs
   an **App Password**, not the account password. Many shared hosts block
   outbound port 587 — if report and reset emails stop, that is usually why, and
   the fix is the host's own relay or a provider such as Brevo or Mailgun.

### Verifying the deploy

```bash
curl -I https://yourdomain.com/admin/client-reports     # 200, not 404
curl -i  https://yourdomain.com/backend/api/client_list.php   # 401 JSON, not HTML
curl -I  https://yourdomain.com/backend/uploads/        # 403
```

The second is the one that catches a broken rewrite: if the API returns HTML
instead of JSON, `/backend/` is being swallowed by the SPA fallback and the app
will report the backend and database as unreachable while both are fine.

---

## Security checklist before deploying

| Item | Why |
|---|---|
| Deploy the web-root `.htaccess` from `build/` | Without its rewrite, every deep link and refresh returns 404. Confirm `Options -Indexes` and the rewrite both took by requesting a client-side route directly. |
| Create `backend/.htaccess` from the `.example` | Holds `DB_*` and `ALLOWED_ORIGINS`. Kept out of the web root so a rebuild cannot overwrite it, and gitignored so credentials are never committed. |
| Set `ALLOWED_ORIGINS` | Unset, the API allows **any** localhost/127.0.0.1 origin. Fine locally, not in production. |
| Set `DB_PASS` | The XAMPP default is an empty root password. |
| Confirm `backend/data/jwt_secret.php` exists and is gitignored | It signs every JWT. |
| Confirm `backend/uploads/.htaccess` is being honoured | It is the only thing preventing direct file access; `file_view.php` is the sole authorized read path. |
| Never commit `backend/api/smtp_config.php` | Already in `.gitignore`. |
| ~~Widen `user.Password`~~ — already `varchar(255)` | Done. bcrypt fits at 60; the extra room means a future Argon2id default cannot be truncated. |

---

## Troubleshooting

**"import monitoring.sql" message** — the schema is missing columns the code expects. Re-import `database/monitoring.sql`.

**CORS errors in the browser console** — `ALLOWED_ORIGINS` is set but does not include your dev origin. Either add `http://localhost:3000` or unset it locally to use the localhost fallback.

**429 responses** — the rate limiter is doing its job. Defaults are 100 requests/60s general, 10/60s on login. Raise via `RATE_LIMIT_MAX_REQUESTS`, or set `RATE_LIMIT_STORAGE=file` if a stale Redis connection is the cause.

**An announcement is not showing for some users** — check its **Post to** setting. "Employees only" is hidden from clients and "Clients only" from accountants; admin and secretary always see every announcement so they can still edit it. If every announcement reads as "Everyone" and the dropdown has no effect, `announcements.audience` is missing — re-import `database/monitoring.sql`, or add it with
`ALTER TABLE announcements ADD COLUMN audience VARCHAR(16) NOT NULL DEFAULT 'all' AFTER description;`

**Blank page after build** — check the `homepage` field in `package.json` against where you deployed; CRA needs it for non-root paths.

---

## Further reading

| Document | Contents |
|---|---|
| [API.md](API.md) | 63 endpoints, auth gates, request pipeline |
| [DATABASE.md](DATABASE.md) | 27 tables, ERD, 52 foreign keys, normalization notes |
| [RBAC.md](RBAC.md) | 19 modules, 41 actions, full permission matrix |
| [../system_analysis.md](../system_analysis.md) | Whole-system health assessment |
