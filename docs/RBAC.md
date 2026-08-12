# RBAC Reference

**Catalogue:** [`src/utils/module_permissions.js`](../src/utils/module_permissions.js) — the single source of truth
**Storage:** `permissions` (catalogue) × `role_permissions` (grant matrix)
**Tests:** [`src/utils/module_permissions.test.js`](../src/utils/module_permissions.test.js) — 45 tests pinning these rules

| | Count |
|---|---:|
| Sections | 7 |
| Modules | 19 |
| Static actions | 37 |
| Messaging actions | 1 per role (4 built-in) |
| **Total actions** | **41** with the built-in roles |

Messaging actions are generated per role, so the action count grows as custom roles are added.

---

## Roles

| Id | Key | Label |
|---:|---|---|
| 1 | `admin` | Admin |
| 2 | `secretary` | Secretary |
| 3 | `accountant` | Accountant |
| 4 | `client` | Client |

Custom roles created in the `role` table get the synthesised key `role_<id>` and default to **no access** everywhere — an admin must grant explicitly.

> **Admin bypass:** `hasModuleAccess` and `hasFeatureActionAccess` return `true` for role id 1 before consulting any stored permission. Admin access cannot be revoked through the Permissions UI.

---

## Permission Matrix

✓ granted by default · ✗ denied by default

### Core Access

| Module / Action | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Dashboard Access** `dashboard` | ✓ | ✓ | ✓ | ✓ |
| **User Management** `user-management` | ✓ | ✗ | ✓ | ✗ |
| └ Can View `view` | ✓ | ✗ | ✓ | ✗ |
| └ Can Edit `edit` | ✓ | ✗ | ✓ | ✗ |
| └ Add User `add-user` | ✓ | ✗ | ✓ | ✗ |
| └ Set Active/Inactive `account-status` | ✓ | ✗ | ✓ | ✗ |
| **Permissions** `permissions` | ✓ | ✗ | ✗ | ✗ |
| **Settings** `settings` | ✓ | ✗ | ✗ | ✗ |

### Client Work 1

| Module / Action | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Client Management** `client-management` | ✓ | ✓ | ✗ | ✗ |
| └ Can View `view` | ✓ | ✓ | ✗ | ✗ |
| └ Can Edit `edit` | ✓ | ✓ | ✗ | ✗ |
| └ Add New Client `add-new-client` | ✓ | ✓ | ✗ | ✗ |
| └ Location Access `location` | ✓ | ✓ | ✗ | ✗ |
| └ File Upload `file-upload` | ✓ | ✓ | ✗ | ✗ |
| └ Set Active/Inactive `account-status` | ✓ | ✓ | ✗ | ✗ |
| **New Client Management** `new-client-management` | ✓ | ✗ | ✗ | ✗ |
| **Documents** `documents` | ✓ | ✓ | ✗ | ✗ |
| └ Can Upload `upload` | ✓ | ✓ | ✗ | ✗ |
| └ View Only `view-only` | ✓ | ✓ | ✗ | ✗ |
| **Client Reports** `client-reports` | ✓ | ✓ | ✗ | ✗ |
| └ Can Upload `upload` | ✓ | ✓ | ✗ | ✗ |
| └ View Only `view-only` | ✓ | ✓ | ✗ | ✗ |
| **Certificate** `certificate` 🔓 | ✓ | ✗ | ✗ | ✗ |
| └ Edit `edit` | ✓ | ✗ | ✗ | ✗ |
| └ Remove `remove` | ✓ | ✗ | ✗ | ✗ |
| └ Remove Auto-send `remove-auto-send` | ✓ | ✗ | ✗ | ✗ |

### Client Work 2

| Module / Action | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Edit Certificate** `edit-certificate` 🔓 | ✓ | ✗ | ✗ | ✗ |
| └ Header Tools & Properties `header-tools-properties` | ✓ | ✗ | ✗ | ✗ |
| **Business Status** `business-status` | ✓ | ✓ | ✗ | ✗ |
| **Appointments** `appointments` | ✓ | ✓ | ✗ | ✗ |
| └ Approve `approve` | ✓ | ✓ | ✗ | ✗ |
| └ Decline `decline` | ✓ | ✓ | ✗ | ✗ |
| └ View Files `view-files` | ✓ | ✓ | ✗ | ✗ |
| **Consultation** `scheduling` | ✓ | ✗ | ✗ | ✗ |
| └ Approve `approve` | ✓ | ✗ | ✗ | ✗ |
| └ Reject `decline` * | ✓ | ✗ | ✗ | ✗ |
| └ Reschedule `reschedule` | ✓ | ✗ | ✗ | ✗ |
| └ Configure Times `configure-times` | ✓ | ✗ | ✗ | ✗ |

\* Labelled "Reject" in the UI; the stored key stays `decline` so existing role settings keep working.

### Billing

| Module | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Payment** `payment` | ✓ | ✗ | ✗ | ✗ |
| **Payment Methods** `payment-methods` | ✓ | ✗ | ✗ | ✗ |

### Work Management

| Module / Action | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Task Management** `tasks` | ✓ | ✓ | ✗ | ✗ |
| └ Create Task `create-task` | ✓ | ✓ | ✗ | ✗ |
| └ Client Appointments `client-appointments` | ✓ | ✓ | ✗ | ✗ |
| └ Task Limit `task-limit` | ✓ | ✗ | ✗ | ✗ |
| └ Can Edit Tasks To-Do `edit-step` | ✓ | ✓ | ✗ | ✗ |
| └ Remove Step `remove-step` | ✓ | ✓ | ✗ | ✗ |
| **Calendar** `calendar` | ✓ | ✓ | ✓ | ✓ |
| **My tasks** `work-update` | ✓ | ✓ | ✓ | ✗ |
| └ Can Check Steps `check-steps` | ✓ | ✓ | ✓ | ✗ |
| └ Can Approve `approve` | ✓ | ✓ | ✗ | ✗ |
| └ Can View History `history` | ✓ | ✓ | ✓ | ✗ |
| └ Can Edit `edit` | ✓ | ✓ | ✗ | ✗ |
| └ Can Mark Done `mark-done` | ✓ | ✓ | ✓ | ✗ |
| └ Can Decline `decline` | ✓ | ✓ | ✓ | ✗ |
| └ Can Add Remarks `remarks` | ✓ | ✓ | ✗ | ✗ |
| └ Can Archive `archive` | ✓ | ✓ | ✗ | ✗ |
| └ Can Restore `restore` | ✓ | ✓ | ✗ | ✗ |

### Communication

| Module / Action | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Messaging** `messaging` | ✓ | ✓ | ✓ | ✓ |
| └ Can Message Admin `contact-admin` | ✓ | ✓ | ✓ | ✓ |
| └ Can Message Secretary `contact-secretary` | ✓ | ✓ | ✓ | ✓ |
| └ Can Message Accountant `contact-accountant` | ✓ | ✓ | ✓ | ✓ |
| └ Can Message Client `contact-client` | ✓ | ✓ | ✓ | **✗** |

Messaging actions are generated, one per role. The rule: admin may message anyone; secretary and accountant may message all four roles; **a client may message staff but not another client**; custom roles get nothing by default.

### Insights

| Module | Admin | Secretary | Accountant | Client |
|---|:--:|:--:|:--:|:--:|
| **Reports** `reports` | ✓ | ✓ | ✗ | ✗ |

---

## The Two Rollup Modes

This is the subtlety most likely to surprise you.

### Standard modules — module access is derived from actions

For any module with actions **except** the two below, the module flag is recomputed as the OR of its action grants:

```js
mergedFeature[roleKey] = actions.some(action => action[roleKey]);
```

Granting a single action therefore **opens the page**, even if the module row says `false`. This is intentional — without it a granted action would be unreachable because the nav entry would be filtered out.

Conversely, revoking every action **closes the page**.

### 🔓 Independent modules — page and actions are separate

`certificate` and `edit-certificate` are listed in `FEATURES_WITH_INDEPENDENT_ACTION_ACCESS`. For these, no rollup happens: page access and action access are set independently, so a role can be granted "Edit" without being granted the page.

Check with `featureUsesIndependentAccess(moduleKey)`.

---

## Legacy Key Migrations

Handled in `resolveStoredFeaturePermissions`. All are covered by tests.

| Legacy key | Resolves to | Notes |
|---|---|---|
| `my-tasks` (module) | `work-update` | Grants the module and seeds `check-steps` if no action is granted |
| `certificate.actions.edit` | `edit-certificate` (module) | Used only when no `edit-certificate` row exists |
| `tasks.actions.show-actions` | every `tasks` action | One retired key fans out to all five |

> ⚠️ **Known precedence quirk.** When **both** a legacy `my-tasks` row and an explicit `work-update` row exist, the legacy row wins — so a revoke made in the Permissions UI would not stick. The shipped schema contains no `my-tasks` rows and no backend file writes that key, so this is **latent, not live**; it can only be reached by a database migrated from an older version. Pinned by the test `"lets the legacy my-tasks row win over an explicit work-update revoke"` so any change to the precedence is deliberate.

---

## Access Validation Flow

```
Login
  └─> session + JWT issued

ModulePermissionsContext
  └─> GET module_permissions.php
        └─> role_permissions × permissions  (rows auto-seeded if missing)

mergePermissions(stored, roleKeys)
  ├─ legacy key migration
  ├─ defaults fill any gap
  └─ rollup (except the two independent modules)

Frontend enforcement
  ├─ filterNavItemsByAccess()   -> sidebar entries disappear
  └─ <ModuleAccessGate>          -> route blocked, shows MODULE_ACCESS_DENIED_MESSAGE

Backend enforcement  (authoritative)
  └─ monitoring_require_role_or_any_module_access()
        └─> re-resolves from role_permissions on EVERY request
```

**The frontend layer is UX, not security.** The server never trusts the client's permission state — it re-resolves from `role_permissions` per request. Hiding a nav item only removes the affordance; the gate is what enforces it.

### Live propagation

Permission edits reach open sessions without a reload:

- `useModulePermissionRealtimeToasts` watches for changes
- a `localStorage` key (`monitoring:permissions-changed-at`) plus a window event fan the change out across tabs
- `ModulePermissionGrantAlertObserver` / `ModulePermissionRevokeAlertObserver` toast the change

---

## Adding a Module

1. Add the feature to `FEATURE_SECTIONS` in `module_permissions.js`, with a `defaultAccess` map covering all four built-in roles.
2. Add `accessKey` to the nav item and wrap the route in `<ModuleAccessGate accessKey="…">`.
3. **Add the server gate** — `monitoring_require_role_or_any_module_access()` in the endpoint. Skipping this leaves the module enforced only in the UI, which is not enforcement.
4. Catalogue rows seed themselves on next load; no migration needed.
5. Add a test asserting the default matrix for the new module.
