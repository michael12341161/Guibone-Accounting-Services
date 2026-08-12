# API Reference

**Base path:** `backend/api/` · configurable via `REACT_APP_API_BASE_URL`
**Style:** one PHP script per endpoint. No router, no framework.
**Client:** all calls go through [`src/services/api.js`](../src/services/api.js).

| | Count |
|---|---:|
| Files in `backend/api/` | 95 |
| **Live endpoints** (exist and are called) | **64** |
| Shared helper libraries (`require`d, never reached by URL) | 31 |
| Called by the frontend but missing on disk | 0 |

Generated on 2026-07-31.

---

## Request Pipeline

Every endpoint runs the same bootstrap, in this order:

```
1. rate_limit.php        429 if over budget  (redis or file counters)
2. auth.php              CORS preflight, session start, JWT verify
3. connection-pdo.php    PDO handle + runtime schema introspection
4. monitoring_require_*  authorization gate for this endpoint
5. handler               business logic
6. JSON response
```

### Authentication

Dual-mode, both checked on every request:

- **Session** — PHP session cookie, the primary mechanism.
- **JWT** — `Authorization: Bearer <token>`; secret in `backend/data/jwt_secret.php` (gitignored). Refreshed tokens are returned in a response header and picked up automatically by the axios client.

Account status is revalidated from the database **on every request**, so deactivating a user takes effect immediately rather than at token expiry.

### Authorization gates

| Gate | Meaning |
|---|---|
| `monitoring_require_auth` | Any signed-in user |
| `monitoring_require_roles` | One of an explicit role id list |
| `monitoring_require_role_or_module_access` | Role list **or** a specific RBAC module grant |
| `monitoring_require_role_or_any_module_access` | Role list **or** any of several module grants |
| `monitoring_require_client_access` | Caller owns the client record, or is staff |
| `monitoring_require_user_access` | Caller is the target user, or is staff |
| `monitoring_require_schema_table` / `_columns` | Schema self-check; returns "import monitoring.sql" instead of a fatal error |

> ⚠️ **Fail-open risk.** Authorization is by convention — each endpoint must remember to call a gate. A missed call means no check runs. There is no front controller enforcing this. Consider a CI check that asserts every non-helper file in `backend/api/` calls a `monitoring_require_*` function.

### Standard responses

| Code | Meaning |
|---|---|
| 200 | Success — `{ "success": true, ... }` |
| 400 | Validation failure |
| 401 | Not authenticated |
| 403 | Authenticated but not authorized |
| 429 | Rate limited — client retries with backoff |
| 500 | Server error |

---

## ⚠️ Missing Endpoints

One endpoint is referenced by the frontend but **does not exist** in `backend/api/`.

| Endpoint | Called from | Impact |
|---|---|---|
| `account_switch.php` | [`api.js:1641`](../src/services/api.js#L1641), [`api.js:1654`](../src/services/api.js#L1654) | 🟡 **Dormant.** The two wrappers (`switchToClientAccount`, `restoreOriginalAccount`) are exported but never imported, so the call never fires. Either build the feature or delete the dead wrappers. |

---

## Endpoints by Domain

Method column reflects what the script actually branches on; `GET` means no method check is performed.

### Authentication & Session

| Endpoint | Method | Gate |
|---|---|---|
| `login.php` | POST | none (public) — tighter rate limit applies |
| `logout.php` | POST | none |
| `session_status.php` | GET | none |
| `password_reset_send_code.php` | POST | none (public) |
| `password_reset_verify_code.php` | POST | none (public) |
| `password_reset_update.php` | POST | none (public) |

### Users & Roles

| Endpoint | Method | Gate |
|---|---|---|
| `user_list.php` | GET | `auth` |
| `user_create.php` | POST | `roles` |
| `user_update.php` | POST | `auth`, `roles`, `user_access` |
| `role_list.php` | GET | `role_or_any_module_access` |
| `role_create.php` | POST | `roles` |
| `role_update.php` | POST | `roles` |
| `specialization_type_list.php` | GET | `role_or_module_access` |
| `specialization_type_create.php` | POST | `roles` |
| `specialization_type_update.php` | POST | `roles` |

### Permissions (RBAC)

| Endpoint | Method | Gate |
|---|---|---|
| `module_permissions.php` | GET/POST | `auth`, `roles` |
| `module_access_request.php` | POST | `auth` |

### Clients

| Endpoint | Method | Gate |
|---|---|---|
| `client_list.php` | GET | `auth` |
| `client_create.php` | POST | `roles`, `client_access` |
| `client_business.php` | GET/POST | `client_access` |
| `client_documents.php` | GET | `client_access` |
| `client_upload_document.php` | POST | `roles` |
| `client_document_watchlist.php` | GET | `roles` |
| `client_form_options.php` | GET | schema check only |
| `client_report_list.php` | GET | `auth`, `role_or_module_access` |
| `client_report_upload.php` | POST | `auth`, `role_or_module_access` |

### Appointments

| Endpoint | Method | Gate |
|---|---|---|
| `appointment_list.php` | GET | `auth` |
| `appointment_create.php` | POST | `auth` |
| `appointment_update.php` | POST | `auth`, `client_access` |
| `appointment_update_status.php` | POST | `auth`, `client_access` |
| `appointment_reschedule.php` | POST | `auth`, `client_access` |
| `appointment_upload_file.php` | POST | `auth`, `client_access` |
| `appointment_file.php` | GET | `auth`, `roles`, `client_access` |

### Consultations (Scheduling)

| Endpoint | Method | Gate |
|---|---|---|
| `scheduling_list.php` | GET | `auth` |
| `scheduling_create.php` | POST | `auth` |
| `scheduling_reschedule.php` | POST | `auth` |
| `scheduling_update_status.php` | POST | `auth`, `client_access` |
| `consultation_slot_settings.php` | GET/POST | `auth`, `roles` |

### Tasks

| Endpoint | Method | Gate |
|---|---|---|
| `task_list.php` | GET | `auth` |
| `task_create.php` | POST | `roles` |
| `task_update_status.php` | POST | `auth` |
| `task_step_activity.php` | GET/POST | `auth` |
| `task_workload_settings.php` | GET/POST | `auth`, `role_or_module_access` |

### Services

| Endpoint | Method | Gate |
|---|---|---|
| `services_list.php` | GET | **none** ⚠️ |
| `services_create.php` | POST | `roles` |
| `services_update.php` | POST | `roles` |

> ⚠️ `services_list.php` runs no authorization gate. It exposes only the service catalogue (no client data), so exposure is limited — but it is the clearest instance of the fail-open pattern above.

### Payments

| Endpoint | Method | Gate |
|---|---|---|
| `payment_methods.php` | GET | `auth` |
| `payment_create.php` | POST | `roles` |
| `payment_update_status.php` | POST | `auth` |
| `payment_method_create.php` | POST | `auth`, `role_or_module_access` |
| `payment_method_update.php` | POST | `auth`, `role_or_module_access` |

### Certificates

| Endpoint | Method | Gate |
|---|---|---|
| `certificate_templates.php` | GET/POST | `auth`, `role_or_any_module_access` |
| `certificate_view.php` | GET | `auth` |

### Messaging & Notifications

| Endpoint | Method | Gate |
|---|---|---|
| `chat.php` | GET/POST | `auth` |
| `notification_list.php` | GET | `auth` |
| `notification_mark_read.php` | POST | `auth` |

### Calendar & Announcements

| Endpoint | Method | Gate |
|---|---|---|
| `announcement_list.php` | GET | `auth` |
| `announcement_create.php` | POST | `roles` |
| `announcement_update.php` | POST | `roles` |
| `announcement_delete.php` | POST | `roles` |

Announcements carry an **audience** (`announcements.audience`): `all`, `staff`
(every role that is not Client) or `clients`. `announcement_list.php` filters on
it server-side, so a client is never sent a staff-only announcement rather than
being trusted to hide one. Admin and Secretary receive every announcement
regardless — they are the only roles that can edit or delete one, and hiding a
clients-only announcement from them would strand it. The rules live in
`announcement_audience_helpers.php`, mirrored for labels only in
`src/utils/announcement_audience.js`. Rows written before the column default to
`all`, and the endpoints fall back to that behaviour if the column is absent.

### Files

| Endpoint | Method | Gate |
|---|---|---|
| `file_view.php` | GET | `auth`, `roles`, `client_access` |

`backend/uploads/` is blocked by `.htaccess`. `file_view.php` is the **only** read path: the file must be registered in the database *and* the caller must be authorized for the owning record. This is the right design.

### Admin & System

| Endpoint | Method | Gate |
|---|---|---|
| `audit_logs.php` | GET | `roles` |
| `backup_data.php` | GET/POST | `auth`, `roles` |
| `temp_mail_blocker.php` | GET/POST | `roles` |
| `contact_form.php` | POST | none (public) |
| `system_changes.php` | GET | `auth` |

`system_changes.php` is the change-probe the axios cache keys off — clients poll it cheaply and only refetch real data when its token changes.

---

## Helper Libraries

These 31 files are `require`d by endpoints and are never reachable over HTTP. They hold the business logic.

| File | Role |
|---|---|
| `auth.php` | CORS, session, JWT, and every `monitoring_require_*` gate |
| `auth_jwt.php` | JWT encode/decode/refresh |
| `connection-pdo.php` | PDO handle + `monitoring_require_schema_*` |
| `module_permission_store.php` | RBAC resolution and catalogue auto-seeding |
| `certificate_helpers.php` | Certificate rendering and delivery (2,349 lines) |
| `appointment_email_helpers.php` | Appointment email templates via PHPMailer |
| `notification_query.php` | Notification fetch and staleness filters |
| `audit_logs_helper.php` | Audit trail writer |
| `account_status_helpers.php` | Active/inactive transitions |
| `status_helpers.php` | `status` table group lookups |
| `document_helpers.php` | Upload validation and storage |
| `field_validation_helpers.php` | Shared input validation |
| `disposable_email_helpers.php` | Temp-mail detection (mailchecker) |
| `client_service_access.php` | Task ownership checks |
| `client_service_steps_schema.php` | Task step shape |
| `consultation_slot_helpers.php` | Slot generation |
| `service_type_helpers.php` | Service lookups |
| `service_bundle_settings_helper.php` | Bundle configuration |
| `management_catalog_settings_helper.php` | Catalogue settings |
| `task_workload_settings_helper.php` | Task limit resolution |
| `employee_specialization.php` | Specialization resolution |
| `task_deadline_monitor.php` | Background: overdue tasks |
| `payment_deadline_monitor.php` | Background: payment deadlines |
| `business_permit_expiry_monitor.php` | Background: permit expiry |

**Shared declarations**, extracted from endpoints that each carried a byte-identical copy. Every function was moved verbatim; see [`system_analysis.md` finding 5](../system_analysis.md#-5-backend-function-duplication--resolved).

| File | Role |
|---|---|
| `person_name_helpers.php` | Name assembly, username inference, government account numbers |
| `payment_status_helpers.php` | Free-form payment status → `status` table PAYMENT row |
| `appointment_status_helpers.php` | Appointment status aliases, processing-document catalogue |
| `task_record_helpers.php` | Assignable-user lookup, `[Progress]` meta parsing |
| `client_record_helpers.php` | `business` trade-column probe, upload path normalization |
| `notification_helpers.php` | In-app notification insert |
| `consultation_action_helpers.php` | `consultation` acting-user column probe |

Outside `backend/api/`:

| File | Role |
|---|---|
| `backend/rate_limit.php` | Redis/file rate limiting, runs first on every script |
| `backend/change_signal.php` | Emits the change token `system_changes.php` serves |
| `backend/monitor_throttle.php` | Stops monitors re-running on every poll |
| `backend/data/jwt_secret.php` | JWT signing secret (**gitignored**) |

The three monitors are triggered by ordinary requests rather than cron, throttled by `MONITOR_THROTTLE_SECONDS` (default 60).

---

## Client Conventions

[`src/services/api.js`](../src/services/api.js) adds behavior every caller inherits:

- **JWT refresh** — a refreshed token on any response header is stored transparently.
- **Activity signalling** — calls are marked active or passive. Background polls do not extend the session and are billed at `1/RATE_LIMIT_PASSIVE_MULTIPLIER` of the rate budget.
- **429 handling** — automatic retry with backoff and a cooldown.
- **Change-aware caching** — responses are cached against the `system_changes.php` token and reused until it moves.

Because of this, call endpoints through the exported wrappers rather than issuing raw axios calls.
