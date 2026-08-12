# Database Reference

**Database:** `dbmonitoring` · **Engine:** InnoDB (all tables) · **Charset:** utf8mb4
**Source of truth:** [`database/monitoring.sql`](../database/monitoring.sql)
**Shape:** 27 tables · 52 foreign keys · 0 views · 0 triggers · 0 stored procedures

Generated from the schema on 2026-07-31. Regenerate this file if you change the SQL dump.

---

## Entity Relationship Diagram

```mermaid
erDiagram
    role ||--o{ user : "Role_id"
    role ||--o{ role_permissions : "Role_id"
    permissions ||--o{ role_permissions : "permission_id"
    status ||--o{ role : "Permission_page_status_id"

    user ||--o{ client : "User_id"
    user ||--o{ user_specialization : "User_id"
    user ||--o{ client_services : "User_ID (assignee)"
    user ||--o{ messages : "sender_id / receiver_id"
    user ||--o{ notifications : "user_id / sender_id"
    user ||--o{ audit_logs : "user_id"
    user ||--o{ announcements : "created_by"
    specialization_type ||--o{ user_specialization : "specialization_type_ID"
    specialization_type ||--o{ user : "specialization_type_ID"

    client ||--o{ business : "Client_ID"
    client ||--o{ appointment : "Client_ID"
    client ||--o{ consultation : "Client_ID"
    client ||--o{ payment : "Client_ID"
    client ||--o{ documents : "Client_ID"
    client ||--o{ client_reports : "Client_ID"
    client ||--o{ certificates : "Client_ID"
    client ||--o{ client_services : "Client_ID"
    civil_status_type ||--o{ client : "civil_status_type_ID"

    business_type ||--o{ business : "Business_type_ID"
    document_type ||--o{ documents : "Document_type_ID"
    payment_type ||--o{ payment : "payment_type_ID"

    services_type ||--o{ bundle_tasks : "Services_type_Id"
    services_type ||--o{ client_services : "Services_type_Id"
    services_type ||--o{ appointment : "Services_type_Id"
    services_type ||--o{ consultation : "Services_type_Id"
    services_type ||--o{ certificates : "Services_type_Id"
    services_type ||--o{ edit_certificate : "Services_type_Id"

    appointment ||--o{ documents : "appointment_id"
    appointment ||--o{ payment : "appointment_ID"
    client_services ||--o{ certificates : "Client_services_ID"
    edit_certificate ||--o{ certificates : "Edit_certificate_ID"

    status ||--o{ appointment : "Status_ID"
    status ||--o{ consultation : "Status_ID"
    status ||--o{ payment : "Status_ID"
    status ||--o{ client_services : "Status_ID"
    status ||--o{ business : "Status_id"
    status ||--o{ documents : "Status_id"
    status ||--o{ client : "Status_id"
    status ||--o{ user : "Employment_status_id"
```

---

## Table Index

| Table | Cols | Primary Key | Purpose |
|---|---:|---|---|
| `announcements` | 7 | `announcement_ID` | Calendar announcements posted by staff |
| `appointment` | 9 | `Appointment_ID` | Client appointment requests and their approval state |
| `audit_logs` | 9 | `audit_logs_ID` | Immutable trail of security-relevant actions |
| `bundle_tasks` | 5 | `Bundle_Tasks_ID` | Canonical task-step template per service type |
| `business` | 14 | `Business_id` | Client business records and permit status |
| `business_type` | 2 | `Business_type_ID` | Lookup: sole proprietorship, partnership, … |
| `certificates` | 17 | `certificates_ID` | Issued certificates linked to a client and service |
| `civil_status_type` | 2 | `civil_status_type_ID` | Lookup: single, married, … |
| `client` | 20 | `Client_ID` | Client profile, 1:1 with a `user` login |
| `client_reports` | 13 | `Client_report_ID` | Audit and tax report PDFs uploaded for a client |
| `client_services` | 9 | `Client_services_ID` | **The task table** — a service engaged by a client |
| `consultation` | 7 | `Consultation_ID` | Consultation slot bookings |
| `documents` | 10 | `Documents_ID` | Uploaded client and appointment files |
| `document_type` | 2 | `Document_type_ID` | Lookup: BIR, DTI, SEC, Business Permit, … |
| `edit_certificate` | 17 | `Edit_certificate_ID` | Certificate template designs |
| `messages` | 6 | `Message_ID` | Direct messages between users |
| `notifications` | 7 | `notifications_ID` | In-app notification feed |
| `payment` | 9 | `payment_ID` | Payment records and receipts |
| `payment_type` | 4 | `payment_type_ID` | Configured payment methods |
| `permissions` | 5 | `permission_id` | RBAC catalogue: module + action |
| `role` | 3 | `Role_id` | Roles, including custom ones |
| `role_permissions` | 4 | `role_permissions_ID` | RBAC grant matrix (role × permission) |
| `services_type` | 3 | `Services_type_Id` | Services offered |
| `settings` | 3 | `Settings_ID` | Key/value system configuration |
| `specialization_type` | 2 | `specialization_type_ID` | Accountant specializations |
| `status` | 3 | `Status_id` | **Polymorphic status lookup** for 8 tables |
| `user` | 22 | `User_id` | All login accounts, every role |
| `user_specialization` | 4 | `user_specialization_ID` | M:N user ↔ specialization |

---

## Core Tables

### `user` — every login account

Holds all four roles. A client's profile lives in `client`, joined on `client.User_id`.

| Column | Notes |
|---|---|
| `User_id` | PK |
| `Username`, `Email` | Login identifiers |
| `Password` | **bcrypt** (`varchar(64)`). Legacy 64-char SHA-256 hashes are detected and re-hashed to bcrypt on next successful login. |
| `Role_id` | → `role`, `ON DELETE SET NULL` |
| `Employment_status_id` | → `status` (group `EMPLOYMENT`) |
| `specialization_type_ID` | → `specialization_type` — **redundant**, see Normalization Notes |
| `Created_at`, `updated_at` | The employee report windows on `Created_at` |

> ⚠️ `Password` is `varchar(64)`. bcrypt fits at 60 chars, but if `PASSWORD_DEFAULT` ever becomes Argon2id (~96 chars) hashes will be silently truncated. Widen to `varchar(255)`.

### `status` — polymorphic lookup

One table serves eight others, partitioned by `Status_group`:

| Group | Ids | Values |
|---|---|---|
| `CLIENT` | 1–2 | Active, Inactive |
| `EMPLOYMENT` | 3–5 | Active, Inactive, Resigned |
| `APPOINTMENT` | 6–9 | Pending, Approved, Reject, Reschedule |
| `TASK` | 10–13, 20–21 | Not Started, In Progress, Completed, Cancelled, Incomplete, Overdue |
| `CONSULTATION` | 14–16 | Approved, Pending, Reject |
| `BUSINESS` | 17–19 | Pending, Registered, Unregistered |
| `DOCUMENTS` | 22–23 | Renewed, Expired |
| `PERMISSION_PAGE` | 24–25 | Unlocked, Locked |
| `PAYMENT` | 26–29, 31–33 | Pending, Paid, Reject, Processing, Due Today, Penalty, Last Day Extension |

> ⚠️ Nothing constrains a column to its own group — `appointment.Status_ID` could legally point at a `PAYMENT` row. The grouping is convention enforced in PHP, not by the schema.

### `client_services` — the task table

Despite the name, this is what the UI calls a **task**: one service engaged by one client, assigned to one staff member.

| Column | Notes |
|---|---|
| `Client_services_ID` | PK |
| `Client_ID` → `client` | Owner |
| `Services_type_Id` → `services_type` | What work |
| `User_ID` → `user` | Assignee |
| `created_by` → `user` | Who created it |
| `Status_ID` → `status` (group `TASK`) | Progress |
| `Steps` | **Text snapshot** of the task steps |
| `Date` | Deadline; the task reports window on this |

> ⚠️ `Steps` duplicates `bundle_tasks`, which the schema comment names as the canonical source. Edits to a template do not propagate to in-flight tasks, and vice versa. The comment itself flags this as a *"candidate for future junction table normalization."*

### `permissions` + `role_permissions` — RBAC storage

```
permissions        (module_key, action_key, permission_name)   -- the catalogue
role_permissions   (Role_id, permission_id, is_allowed)        -- the grant matrix
```

A module-level permission has `action_key = ''`. Rows missing from `permissions` are auto-seeded from the frontend catalogue in [`src/utils/module_permissions.js`](../src/utils/module_permissions.js). See [RBAC.md](RBAC.md).

> ⚠️ `permissions.User_ID` is vestigial. Its own column comment reads *"Admin who created this permission (not part of permission logic)."* Safe to drop.

---

## Foreign Key Map

All 52 constraints, grouped by child table.

| Child | Column | → Parent | On delete |
|---|---|---|---|
| `announcements` | `created_by` | `user` | SET NULL |
| `appointment` | `Client_ID` | `client` | CASCADE |
| `appointment` | `Services_type_Id` | `services_type` | CASCADE |
| `appointment` | `Status_ID` | `status` | RESTRICT |
| `appointment` | `action_by` | `user` | SET NULL |
| `audit_logs` | `user_id` | `user` | SET NULL |
| `bundle_tasks` | `Services_type_Id` | `services_type` | CASCADE |
| `business` | `Client_ID` | `client` | CASCADE |
| `business` | `Business_type_ID` | `business_type` | RESTRICT |
| `business` | `Status_id` | `status` | SET NULL |
| `certificates` | `Client_ID` | `client` | CASCADE |
| `certificates` | `Services_type_Id` | `services_type` | SET NULL |
| `certificates` | `Client_services_ID` | `client_services` | SET NULL |
| `certificates` | `Edit_certificate_ID` | `edit_certificate` | SET NULL |
| `client` | `Status_id` | `status` | SET NULL |
| `client` | `civil_status_type_ID` | `civil_status_type` | SET NULL |
| `client` | `User_id` | `user` | SET NULL |
| `client` | `action_by` | `user` | SET NULL |
| `client_reports` | `Client_ID` | `client` | CASCADE |
| `client_reports` | `uploaded_by` | `user` | SET NULL |
| `client_services` | `Client_ID` | `client` | SET NULL |
| `client_services` | `Services_type_Id` | `services_type` | SET NULL |
| `client_services` | `User_ID` | `user` | SET NULL |
| `client_services` | `Status_ID` | `status` | SET NULL |
| `client_services` | `created_by` | `user` | SET NULL |
| `consultation` | `Status_ID` | `status` | SET NULL |
| `consultation` | `Services_type_Id` | `services_type` | SET NULL |
| `consultation` | `Client_ID` | `client` | CASCADE |
| `consultation` | `action_by` | `user` | SET NULL |
| `documents` | `appointment_id` | `appointment` | CASCADE |
| `documents` | `Document_type_ID` | `document_type` | RESTRICT |
| `documents` | `Client_ID` | `client` | CASCADE |
| `documents` | `Status_id` | `status` | SET NULL |
| `edit_certificate` | `Services_type_Id` | `services_type` | SET NULL |
| `edit_certificate` | `Services_type_Id` | `services_type` | SET NULL ⚠️ **duplicate** |
| `edit_certificate` | `User_id` | `user` | SET NULL |
| `messages` | `receiver_id` | `user` | CASCADE |
| `messages` | `sender_id` | `user` | CASCADE |
| `notifications` | `user_id` | `user` | CASCADE |
| `notifications` | `sender_id` | `user` | SET NULL |
| `payment` | `Client_ID` | `client` | CASCADE |
| `payment` | `appointment_ID` | `appointment` | SET NULL |
| `payment` | `payment_type_ID` | `payment_type` | RESTRICT |
| `payment` | `Status_ID` | `status` | RESTRICT |
| `payment` | `action_by` | `user` | SET NULL |
| `permissions` | `User_ID` | `user` | SET NULL |
| `role` | `Permission_page_status_id` | `status` | SET NULL |
| `role_permissions` | `Role_id` | `role` | CASCADE |
| `role_permissions` | `permission_id` | `permissions` | CASCADE |
| `user` | `Role_id` | `role` | SET NULL |
| `user` | `specialization_type_ID` | `specialization_type` | SET NULL |
| `user` | `Employment_status_id` | `status` | SET NULL |
| `user_specialization` | `specialization_type_ID` | `specialization_type` | CASCADE |
| `user_specialization` | `User_id` | `user` | CASCADE |

---

## Normalization Notes

1. **Dual specialization modeling.** `user.specialization_type_ID` (1:1) coexists with `user_specialization` (M:N). Two sources of truth for one fact; they can disagree. Consolidating on the junction table would resolve it.

2. **`client_services.Steps` denormalizes `bundle_tasks`.** Acknowledged in the schema comment. Deliberate for snapshot semantics, but it means step edits can drift from the template.

3. **`settings` is EAV.** `(setting_key, setting_value TEXT)` — flexible, but untyped and unvalidated at the schema level.

4. **Duplicate FK on `edit_certificate`.** `edit_certificate_ibfk_1` and `edit_certificate_ibfk_service` are identical (`Services_type_Id` → `services_type`). One is redundant index overhead. Safe to drop either.

5. **Inconsistent column casing.** `Client_ID` / `client_id`, `User_id` / `User_ID` / `user_id`, `Status_id` / `Status_ID`. This is *why* the frontend needs `firstNonEmptyString()` fallback resolvers throughout ([`report_helpers.js`](../src/Pages/reports/report_helpers.js)). Normalizing would let a large amount of defensive code disappear.

---

## Indexing

`client_services` — the hottest table — is already thoroughly indexed. Verified against both the live schema and the shipped dump:

| Index | Columns |
|---|---|
| `PRIMARY` | `Client_services_ID` |
| `Client_ID` | `Client_ID` |
| `Services_type_Id` | `Services_type_Id` |
| `created_by` | `created_by` |
| `User_ID` | `User_ID` |
| `Status_ID` | `Status_ID` |
| `idx_client_services_client_status` | `Client_ID`, `Status_ID` |
| `idx_client_services_status_user` | `Status_ID`, `User_ID`, `Client_services_ID` |
| `idx_client_services_user_status` | `User_ID`, `Status_ID` |
| `idx_client_services_user_service` | `User_ID`, `Services_type_Id`, `Client_services_ID` |
| `idx_client_services_service_user` | `Services_type_Id`, `User_ID`, `Client_services_ID` |
| `idx_client_services_date` | `Date`, `Client_services_ID` |

The composite indexes lead with the columns the task lists filter on and carry the primary key as a trailing column, which lets them cover the common queries outright. **No index work is needed here** — an earlier revision of this document suggested adding `Status_ID` and `User_ID` indexes; both already existed.

---

## Removability

**No table is unused.** All 27 are referenced by backend code.

Safe to remove without breaking anything:

| Object | Reason |
|---|---|
| FK `edit_certificate_ibfk_1` | Exact duplicate of `edit_certificate_ibfk_service` |
| Column `permissions.User_ID` | Documented as outside permission logic |
