# Guibone Accounting Services — Monitoring System

A role-based monitoring and workflow system for an accounting practice: client
onboarding, appointments and consultations, task assignment and progress
tracking, payments, certificate generation, and in-app messaging.

**Stack:** React 19 (Create React App 5) · react-router 7 · Tailwind 3 · axios ·
PHP 8 (procedural REST, PDO) · MariaDB · PHPMailer · Redis (optional)

---

## Quick start

Requires XAMPP (PHP 8.2+, MariaDB 10.4+), Node 18+, and Composer.

```bash
# 1. Import the database
mysql -u root -e "CREATE DATABASE IF NOT EXISTS dbmonitoring CHARACTER SET utf8mb4;"
mysql -u root dbmonitoring < database/monitoring.sql

# 2. Install dependencies
composer install
npm install

# 3. Configure
cp .env.example .env

# 4. Run (Apache and MySQL must be started in XAMPP)
npm start
```

- Frontend: <http://localhost:3000>
- API: <http://localhost/Monitoring/monitoring/backend/api>

Full instructions and troubleshooting: **[docs/SETUP.md](docs/SETUP.md)**
Putting it on a live domain: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**

---

## Documentation

| Document | Contents |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Install, configure, run, troubleshoot |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Going live: what it costs, step by step, how to verify |
| [docs/API.md](docs/API.md) | 64 endpoints, auth gates, request pipeline, helper libraries |
| [docs/DATABASE.md](docs/DATABASE.md) | 27 tables, ERD, all 52 foreign keys, normalization notes |
| [docs/RBAC.md](docs/RBAC.md) | 19 modules × 41 actions × 4 roles, permission matrix |
| [system_analysis.md](system_analysis.md) | Whole-system health assessment and action list |

---

## Project layout

```
src/
  Pages/          role dashboards (admin, secretary, accountant, client)
    shared/       declarations shared between role variants of the same page
    reports/      report pages built on a common ReportShell
  components/     UI, layout, navigation, notifications, charts
  context/        Auth, ModulePermissions, Notification, Theme
  hooks/          data-fetch and polling hooks
  services/       api.js — axios client (JWT refresh, rate-limit retry, caching)
  utils/          pure helpers: permissions, reports, validation, formatting
  routes/         AppRoutes.jsx — lazy routes behind ModuleAccessGate

backend/
  api/            one PHP script per endpoint, plus shared helper libraries
  rate_limit.php  runs first on every request (Redis or file counters)
  data/           runtime state and secrets — never web accessible

database/
  monitoring.sql  full schema and seed data
```

---

## Roles

| Id | Role | Scope |
|---:|---|---|
| 1 | Admin | Everything; bypasses permission checks |
| 2 | Secretary | Clients, appointments, tasks, documents |
| 3 | Accountant | Assigned task work and updates |
| 4 | Client | Own records, appointments, payments, messaging |

Custom roles can be created and granted per-module permissions. Access is
enforced on **both** ends — the sidebar and routes filter on the client, and every
endpoint re-resolves permissions from the database per request. See
[docs/RBAC.md](docs/RBAC.md).

---

## Scripts

```bash
npm start                  # dev server on :3000
npm run build              # production build to build/
npm test                   # watch mode
CI=true npm test           # single run — 301 tests
CI=true npm test -- --coverage

composer test              # backend — 199 tests
composer test:unit         # pure functions only
composer test:integration  # database helpers (in-memory SQLite)
composer test:static       # whole-backend guards
```

Both suites run on a clean checkout: no database server, credentials or fixture
data required.

---

## Contributing notes

- **Line endings are LF**, pinned by `.gitattributes`. Do not commit CRLF.
- **Shared page logic lives in `src/Pages/shared/`.** Before copying a helper
  between the admin and secretary version of a page, check whether it already
  belongs there — and note that byte-identical is not sufficient grounds to
  share something if its dependencies differ per page.
- **Every new endpoint must call a `monitoring_require_*` gate.** Authorization
  is by convention; a missing call fails open. `composer test:static` enforces
  this — an endpoint with no gate must be added to the allowlist in
  `tests/Static/EndpointAuthorizationTest.php` with a written reason, which is a
  security decision rather than a formality.
- **Give every SQL placeholder its own name.** `WHERE a = :id OR b = :id` works
  today only because PDO emulates prepared statements; native prepares reject
  it. `composer test:static` fails on a repeat.
- Secrets (`backend/api/smtp_config.php`, `backend/data/jwt_secret.php`) are
  gitignored and must never be committed.
