# System Analysis — Monitoring (Guibone Accounting Services)

**Analysis date:** 2026-07-31
**Scope:** Full project — frontend, backend, database, configuration, assets, API
**Method:** Complete file inventory and structural scan of all 370 source files (imports, exports, API call sites, SQL touchpoints, cross-references), with full reads of the architecturally significant files.

---

## Overall System Health

# 🟡 7.4 / 10 — Healthy core, maintainability debt

The engineering *inside* each file is well above average for a project this size. The security model in particular is more careful than most systems at this scale. The score is held down almost entirely by two fixable things: **copy-paste page duplication** and **absent automated tests**.

### Health Scorecard

| Dimension | Score | Status | Rationale |
|---|---:|:---:|---|
| **Security** | 8.5 | 🟢 | Bcrypt with automatic legacy-hash migration, dual JWT + session auth, per-request account revalidation, rate limiting on every endpoint, gated file uploads with ownership checks, full audit logging. Loses points for authorization-by-convention (fail-open if a gate call is forgotten) and a permissive CORS development fallback. |
| **Database design** | 8.0 | 🟢 | 27 tables, 52 foreign keys, all InnoDB, zero unused tables, runtime schema self-checks. Loses points for dual specialization modeling, EAV settings table, and inconsistent column casing. |
| **Code cleanliness** | 8.5 | 🟢 | Zero `TODO`/`FIXME`/`HACK` markers and zero `console.log` statements across 116,000 lines. Comments explain *why*, not *what*. Rare at this scale. |
| **Architecture** | 7.5 | 🟢 | Clean layering, sophisticated API client, strong two-layer RBAC enforced on both ends. No formal backend middleware layer. |
| **Maintainability** | 4.5 | 🔴 | ~9,300 duplicated lines (≈11% of the frontend), four files over 2,000 lines, mixed CRLF/LF line endings. **The single biggest liability.** |
| **Testing** | 1.0 | 🔴 | Zero test files. `@testing-library/*` and `jest` are installed but unused. |
| **Documentation** | 3.0 | 🟠 | Good inline comments, essentially no external documentation. |

> **Fixing the six duplicate page pairs alone** would raise Maintainability to ~7.0 and the overall score to **≈8.2**.

---

## Project Scale

| Layer | Files | Lines |
|---|---:|---:|
| Frontend (`src`, js/jsx) | 200 | ~82,000 |
| Backend (`backend`, php) | 89 | ~34,300 |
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
   ├─ HTTP ─► backend/api/*.php  (62 endpoints + 22 shared helper libraries)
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

### 🔴 1. Broken API reference — live 404

`src/calendar/calendary.jsx:555` calls `api.post("announcement_delete.php")`. **That file does not exist** in `backend/api/`. Deleting a calendar announcement fails. `announcement_update.php` contains no delete branch, so the endpoint was either never written or removed without updating the caller.

**Action:** create `backend/api/announcement_delete.php`, or add a delete branch to `announcement_update.php` and repoint the caller.

### 🔴 2. Page duplication — ~9,300 lines

Order-independent line comparison (CRLF normalized):

| Pair | Shared lines | Overlap |
|---|---:|---:|
| `admin/client_appointment.jsx` ↔ `secretary/appointment_management.jsx` | 1,655 | **98%** |
| `admin/archive_tasks_completed.jsx` ↔ `secretary/…_secretary.jsx` | 107 | **98%** |
| `admin/accountant_work_update.jsx` ↔ `secretary/work_update.jsx` | 2,034 | **97%** |
| `accountant/my_tasks.jsx` ↔ `secretary/work_update.jsx` | 1,367 | **93%** |
| `admin/accountant_task.jsx` ↔ `secretary/task_management_secretary.jsx` | 2,285 | **92%** |
| `admin/client_management.jsx` ↔ `secretary/client_management_secretary.jsx` | 1,817 | **81%** |

Every bug fix in these flows must be applied two or three times. The `no-useless-escape` lint warnings appear once per copy — a direct symptom.

**Action:** collapse each pair behind a shared component with a role prop. `src/Pages/reports/ReportShell.jsx` already proves this pattern works in this codebase.

### 🔴 3. Zero automated tests

The highest-risk untested code is the RBAC merge logic in `src/utils/module_permissions.js` — legacy key migrations (`my-tasks` → `work-update`, `certificate.actions.edit` → `edit-certificate`) and the module/action rollup rules. A silent regression there grants or denies access incorrectly.

### 🟠 4. Mixed line endings

65 of 288 source files use CRLF, the rest LF. This produces phantom whole-file diffs in git and defeats naive diff comparison.

**Action:** normalize to LF and add `.gitattributes`.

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

- **Catalogue:** `src/utils/module_permissions.js` defines 7 sections, **19 modules**, ~**50 granular actions**, each with a per-role `defaultAccess` map.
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
4. Widen `user.Password` from `varchar(64)` to `varchar(255)` — bcrypt fits at 60, but Argon2id needs ~96 if `PASSWORD_DEFAULT` ever changes.

### Performance
5. Add indexes on `client_services.Status_ID` and `client_services.User_ID` — the task lists filter on these constantly.
6. Consolidate per-page `startAutoRefresh` intervals onto the single `system_changes.php` change-probe subscription.
7. Code-split the four 2,000–3,700 line pages; each is currently one large lazy chunk.

### Code Structure *(highest ROI)*
8. **Collapse the six duplicate page pairs** behind shared components with a role prop.
9. Split `certificate_helpers.php` (2,349), `client_create.php` (2,045), and `Edit_certificate.jsx` (3,516) into feature modules.
10. Consolidate the five near-identical `src/logout/*.jsx` handlers into one parameterized by role.

### Maintainability
11. Normalize line endings to LF; add `.gitattributes`.
12. Move PHPMailer into `composer.json` instead of the vendored `PHPMailer-master/` directory.
13. Add tests, starting with the RBAC merge logic.
14. Fix the ~40 `react-hooks/exhaustive-deps` warnings — the repeated `setError` omission is one mechanical fix across ~20 files.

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

## Missing Documentation

- No API reference for the 62 endpoints (no OpenAPI spec or Postman collection)
- No ERD — the schema is only readable from the raw SQL dump
- No RBAC matrix document — 19 modules × ~50 actions × N roles exist only as code
- No setup guide beyond the terse `README.md`; `TODO.md` is 417 bytes and stale
- No `.env.example` despite 6+ consumed environment variables (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `ALLOWED_ORIGINS`, `REACT_APP_API_BASE_URL`)

---

## Priority Action List

| # | Action | Impact | Effort |
|---:|---|:---:|:---:|
| 1 | Create the missing `announcement_delete.php` | 🔴 Fixes live bug | Low |
| 2 | Collapse the six duplicate page pairs | 🔴 −9,300 lines | High |
| 3 | Add tests for RBAC merge logic | 🔴 Risk reduction | Medium |
| 4 | Normalize line endings + `.gitattributes` | 🟠 Git hygiene | Low |
| 5 | Harden CORS + PDO connection settings | 🟠 Security | Low |
| 6 | Add `client_services` indexes | 🟡 Performance | Low |
| 7 | Fix `exhaustive-deps` warnings | 🟡 Correctness | Medium |
| 8 | Write API reference + ERD | 🟡 Onboarding | Medium |
