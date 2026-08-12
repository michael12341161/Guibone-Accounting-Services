import { getUserRole, ROLE_IDS } from "./helpers";

export const MODULE_PERMISSION_CHANGE_STORAGE_KEY = "monitoring:permissions-changed-at";
export const MODULE_PERMISSION_CHANGE_EVENT = "monitoring:permissions-changed";
export const MODULE_ACCESS_DENIED_MESSAGE = "You do not have permission to access this page.";

const ROLE_KEY_BY_ID = Object.freeze({
  [ROLE_IDS.ADMIN]: "admin",
  [ROLE_IDS.SECRETARY]: "secretary",
  [ROLE_IDS.ACCOUNTANT]: "accountant",
  [ROLE_IDS.CLIENT]: "client",
});
const BUILTIN_ROLE_KEYS = Object.freeze(Object.values(ROLE_KEY_BY_ID));
const FEATURES_WITH_INDEPENDENT_ACTION_ACCESS = new Set(["certificate", "edit-certificate"]);

function getRoleLabelFromKey(roleKey) {
  const normalized = String(roleKey || "").trim().toLowerCase();
  if (normalized === "admin") return "Admin";
  if (normalized === "secretary") return "Secretary";
  if (normalized === "accountant") return "Accountant";
  if (normalized === "client") return "Client";

  return humanizePermissionKey(normalized);
}

export function getMessagingTargetActionKey(roleKey) {
  const normalizedRoleKey = String(roleKey || "").trim();
  return normalizedRoleKey ? `contact-${normalizedRoleKey}` : "";
}

export function getMessagingTargetRoleKey(actionKey) {
  const normalizedActionKey = String(actionKey || "").trim();
  const matchedRoleKey = normalizedActionKey.match(/^contact-(.+)$/);
  return matchedRoleKey ? String(matchedRoleKey[1] || "").trim() : "";
}

function getMessagingActionDefaultAccess(targetRoleKey, roleKeys = BUILTIN_ROLE_KEYS) {
  const normalizedTargetRoleKey = String(targetRoleKey || "").trim().toLowerCase();

  return mergeRoleKeys(roleKeys).reduce((accumulator, roleKey) => {
    const normalizedRoleKey = String(roleKey || "").trim().toLowerCase();

    if (normalizedRoleKey === "admin") {
      accumulator[roleKey] = normalizedTargetRoleKey !== "";
      return accumulator;
    }

    if (normalizedRoleKey === "secretary" || normalizedRoleKey === "accountant") {
      accumulator[roleKey] = ["admin", "secretary", "accountant", "client"].includes(normalizedTargetRoleKey);
      return accumulator;
    }

    if (normalizedRoleKey === "client") {
      accumulator[roleKey] = ["admin", "secretary", "accountant"].includes(normalizedTargetRoleKey);
      return accumulator;
    }

    accumulator[roleKey] = false;
    return accumulator;
  }, {});
}

function getMessagingFeatureActions(roleKeys = BUILTIN_ROLE_KEYS) {
  return mergeRoleKeys(roleKeys).map((roleKey) => {
    const roleLabel = getRoleLabelFromKey(roleKey);

    return {
      key: getMessagingTargetActionKey(roleKey),
      label: `Can Message ${roleLabel}`,
      description: `Allow the role to start and continue conversations with ${roleLabel} users.`,
      targetRoleKey: roleKey,
      defaultAccess: getMessagingActionDefaultAccess(roleKey, roleKeys),
    };
  });
}

function resolveFeatureDefinition(feature, roleKeys = BUILTIN_ROLE_KEYS) {
  if (!feature || typeof feature !== "object") {
    return feature;
  }

  if (feature.key === "messaging") {
    return {
      ...feature,
      actions: getMessagingFeatureActions(roleKeys),
    };
  }

  return feature;
}

function normalizeRoleKey(value) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized === "actions") {
    return "";
  }

  return normalized;
}

function mergeRoleKeys(...groups) {
  const roleKeys = new Set(BUILTIN_ROLE_KEYS);

  groups.forEach((group) => {
    if (Array.isArray(group)) {
      group.forEach((value) => {
        const normalized = normalizeRoleKey(value);
        if (normalized) {
          roleKeys.add(normalized);
        }
      });
      return;
    }

    if (group && typeof group === "object") {
      Object.keys(group).forEach((key) => {
        const normalized = normalizeRoleKey(key);
        if (normalized) {
          roleKeys.add(normalized);
        }
      });
      return;
    }

    const normalized = normalizeRoleKey(group);
    if (normalized) {
      roleKeys.add(normalized);
    }
  });

  return Array.from(roleKeys);
}

function collectRoleKeysFromPermissions(permissions) {
  const roleKeys = new Set(BUILTIN_ROLE_KEYS);

  if (!permissions || typeof permissions !== "object") {
    return Array.from(roleKeys);
  }

  Object.values(permissions).forEach((featurePermissions) => {
    if (!featurePermissions || typeof featurePermissions !== "object") {
      return;
    }

    Object.keys(featurePermissions).forEach((key) => {
      const normalized = normalizeRoleKey(key);
      if (normalized) {
        roleKeys.add(normalized);
      }
    });

    if (!featurePermissions.actions || typeof featurePermissions.actions !== "object") {
      return;
    }

    Object.values(featurePermissions.actions).forEach((actionPermissions) => {
      if (!actionPermissions || typeof actionPermissions !== "object") {
        return;
      }

      Object.keys(actionPermissions).forEach((key) => {
        const normalized = normalizeRoleKey(key);
        if (normalized) {
          roleKeys.add(normalized);
        }
      });
    });
  });

  return Array.from(roleKeys);
}

function humanizePermissionKey(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function featureUsesIndependentAccess(featureKey) {
  return FEATURES_WITH_INDEPENDENT_ACTION_ACCESS.has(String(featureKey || "").trim());
}

export const FEATURE_SECTIONS = [
  {
    label: "Core Access",
    features: [
      {
        key: "dashboard",
        label: "Dashboard Access",
        description: "Open the role home page.",
        defaultAccess: { admin: true, secretary: true, accountant: true, client: true },
      },
      {
        key: "user-management",
        label: "User Management",
        description: "View and manage system users.",
        defaultAccess: { admin: true, secretary: false, accountant: true, client: false },
        actions: [
          {
            key: "view",
            label: "Can View",
            description: "Allow the role to open and review user accounts.",
            defaultAccess: { admin: true, secretary: false, accountant: true, client: false },
          },
          {
            key: "edit",
            label: "Can Edit",
            description: "Allow the role to update existing user accounts.",
            defaultAccess: { admin: true, secretary: false, accountant: true, client: false },
          },
          {
            key: "add-user",
            label: "Add User",
            description: "Allow the role to create new user accounts.",
            defaultAccess: { admin: true, secretary: false, accountant: true, client: false },
          },
          {
            key: "account-status",
            label: "Set Active / Inactive",
            description:
              "Allow the role to change a user account between Active and Inactive from the User Management list (login and password recovery follow account status).",
            defaultAccess: { admin: true, secretary: false, accountant: true, client: false },
          },
        ],
      },
      {
        key: "permissions",
        label: "Permissions",
        description: "Configure access rules for each role.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
      },
      {
        key: "settings",
        label: "Settings",
        description: "Update system settings and preferences.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
      },
    ],
  },
  {
    label: "Client Work 1",
    features: [
      {
        key: "client-management",
        label: "Client Management",
        description: "Open client records and manage client details.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
        actions: [
          {
            key: "view",
            label: "Can View",
            description: "Allow the role to open and review client records.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "edit",
            label: "Can Edit",
            description: "Allow the role to update existing client details.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "add-new-client",
            label: "Add New Client",
            description: "Allow the role to create new client records.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "location",
            label: "Location Access",
            description: "Allow the role to open saved business locations for clients.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "file-upload",
            label: "File Upload",
            description: "Allow the role to upload files in Required Documents.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "account-status",
            label: "Set Active / Inactive",
            description:
              "Allow the role to change a client account between Active and Inactive from the Client Management list (login and password recovery follow account status).",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
      {
        key: "new-client-management",
        label: "New Client Management",
        description: "Handle newly created client records.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
      },
      {
        key: "documents",
        label: "Documents",
        description: "Manage Business Permit, DTI, SEC, BIR, PhilHealth, Pag-IBIG, and SSS files for client businesses.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
        actions: [
          {
            key: "upload",
            label: "Can Upload",
            description: "Allow the role to upload or replace Business Permit, DTI, SEC, BIR, PhilHealth, Pag-IBIG, and SSS files.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "view-only",
            label: "View Only",
            description: "Allow the role to open the Documents page and review uploaded files without uploading changes.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
      {
        key: "client-reports",
        label: "Client Reports",
        description: "Upload audit and tax report PDFs for a client, and review what was already sent.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
        actions: [
          {
            key: "upload",
            label: "Can Upload",
            description:
              "Allow the role to upload an audit or tax report for a client, which notifies and emails the client.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "view-only",
            label: "View Only",
            description:
              "Allow the role to open the Client Reports page and review uploaded reports without uploading new ones.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
      {
        key: "certificate",
        label: "Certificate",
        description: "Allow the role to open and review certificate templates.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
        actions: [
          {
            key: "edit",
            label: "Edit",
            description: "Allow the role to use the Edit button from the Certificate page.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            key: "remove",
            label: "Remove",
            description: "Allow the role to remove saved certificate templates from the Certificate page.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            key: "remove-auto-send",
            label: "Remove Auto-send",
            description: "Allow the role to assign or remove templates for automatic certificate delivery.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
        ],
      },
    ],
  },
  {
    label: "Client Work 2",
    features: [
      {
        key: "edit-certificate",
        label: "Edit Certificate",
        description: "Allow the role to create or update certificate templates.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
        actions: [
          {
            key: "header-tools-properties",
            label: "Can Access Header Tools and Properties",
            description: "Allow the role to use the Header Tools and Properties controls in the Edit Certificate page.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
        ],
      },
      {
        key: "business-status",
        label: "Business Status",
        description: "Review which client businesses are registered and which still need a Business Permit.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
      },
      {
        key: "appointments",
        label: "Appointments",
        description: "View and manage scheduled appointments.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
        actions: [
          {
            key: "approve",
            label: "Approve",
            description: "Allow the role to approve appointment requests.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "decline",
            label: "Decline",
            description: "Allow the role to decline appointment requests.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "view-files",
            label: "View Files",
            description: "Allow the role to open and review uploaded appointment files.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
      {
        key: "scheduling",
        label: "Consultation",
        description: "Manage consultation schedules and slots.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
        actions: [
          {
            key: "approve",
            label: "Approve",
            description: "Allow the role to approve consultation requests.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            // The stored key stays "decline" so existing role settings keep working.
            key: "decline",
            label: "Reject",
            description: "Allow the role to reject consultation requests.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            key: "reschedule",
            label: "Reschedule",
            description: "Allow the role to reschedule consultation requests.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            key: "configure-times",
            label: "Configure Times",
            description: "Allow the role to manage consultation time slots.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
        ],
      },
    ],
  },
  {
    label: "Billing",
    features: [
      {
        key: "payment",
        label: "Payment",
        description: "Review client payment receipts.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
      },
      {
        key: "payment-methods",
        label: "Payment Methods",
        description: "Manage the payment methods clients can choose.",
        defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
      },
    ],
  },
  {
    label: "Work Management",
    features: [
      {
        key: "tasks",
        label: "Task Management",
        description: "Create, assign, and track tasks.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
        actions: [
          {
            key: "create-task",
            label: "Create Task",
            description: "Allow the role to create tasks from task management.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "client-appointments",
            label: "Client Appointments",
            description: "Allow the role to open approved client appointments from Task Management.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "task-limit",
            label: "Task Limit",
            description: "Allow the role to view and update the active task limit from Task Management.",
            defaultAccess: { admin: true, secretary: false, accountant: false, client: false },
          },
          {
            key: "edit-step",
            label: "Can Edit Tasks To-Do",
            description: "Allow the role to edit task to-do items, add new steps, and update step assignees from Task Management.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "remove-step",
            label: "Remove Step",
            description: "Allow the role to remove task steps.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
      {
        key: "calendar",
        label: "Calendar",
        description: "Open the shared calendar view.",
        defaultAccess: { admin: true, secretary: true, accountant: true, client: true },
      },
      {
        key: "work-update",
        label: "My tasks",
        description: "Review and update task progress.",
        defaultAccess: { admin: true, secretary: true, accountant: true, client: false },
        actions: [
          {
            key: "check-steps",
            label: "Can Check Steps",
            description: "Allow the role to mark assigned task steps as completed.",
            defaultAccess: { admin: true, secretary: true, accountant: true, client: false },
          },
          {
            key: "approve",
            label: "Can Approve",
            description: "Allow the role to approve submitted task steps that are pending review.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "history",
            label: "Can View History",
            description: "Allow the role to open task update history and view saved task update logs.",
            defaultAccess: { admin: true, secretary: true, accountant: true, client: false },
          },
          {
            key: "edit",
            label: "Can Edit",
            description: "Allow the role to edit task update details.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "mark-done",
            label: "Can Mark Done",
            description: "Allow the role to mark task updates as done.",
            defaultAccess: { admin: true, secretary: true, accountant: true, client: false },
          },
          {
            key: "decline",
            label: "Can Decline",
            description: "Allow the role to decline task updates.",
            defaultAccess: { admin: true, secretary: true, accountant: true, client: false },
          },
          {
            key: "remarks",
            label: "Can Add Remarks",
            description: "Allow the role to add or edit emergency remarks on task steps in My tasks.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "archive",
            label: "Can Archive",
            description: "Allow the role to archive completed task updates from history.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
          {
            key: "restore",
            label: "Can Restore",
            description: "Allow the role to restore archived task updates back into history.",
            defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
          },
        ],
      },
    ],
  },
  {
    label: "Communication",
    features: [
      {
        key: "messaging",
        label: "Messaging",
        description: "Open team and client conversations.",
        defaultAccess: { admin: true, secretary: true, accountant: true, client: true },
      },
    ],
  },
  {
    label: "Insights",
    features: [
      {
        key: "reports",
        label: "Reports",
        description: "Open reports and summaries.",
        defaultAccess: { admin: true, secretary: true, accountant: false, client: false },
      },
    ],
  },
];

export function getRoleKeyFromId(roleId) {
  const normalizedRoleId = Number(roleId);
  if (!Number.isInteger(normalizedRoleId) || normalizedRoleId <= 0) {
    return null;
  }

  return ROLE_KEY_BY_ID[normalizedRoleId] || `role_${normalizedRoleId}`;
}

export function getModuleLabelByKey(moduleKey) {
  const normalizedKey = String(moduleKey || "").trim();
  if (!normalizedKey) {
    return "this page";
  }

  for (const section of FEATURE_SECTIONS) {
    const feature = section.features.find((item) => item.key === normalizedKey);
    if (feature) {
      return feature.label || normalizedKey;
    }
  }

  return humanizePermissionKey(normalizedKey);
}

export function getFeatureDefinition(featureKey, roleKeys = BUILTIN_ROLE_KEYS) {
  const normalizedKey = String(featureKey || "").trim();
  if (!normalizedKey) {
    return null;
  }

  for (const section of FEATURE_SECTIONS) {
    const feature = section.features.find((item) => item.key === normalizedKey);
    if (feature) {
      const resolvedFeature = resolveFeatureDefinition(feature, roleKeys);
      return resolvedFeature || feature;
    }
  }

  return null;
}

export function getFeatureActionDefinition(featureKey, actionKey, roleKeys = BUILTIN_ROLE_KEYS) {
  const feature = getFeatureDefinition(featureKey, roleKeys);
  if (!feature || !Array.isArray(feature.actions)) {
    return null;
  }

  return feature.actions.find((action) => action.key === String(actionKey || "").trim()) || null;
}

export function getFeatureActionLabel(featureKey, actionKey) {
  const action = getFeatureActionDefinition(featureKey, actionKey);
  if (action?.label) {
    return action.label;
  }

  return humanizePermissionKey(actionKey);
}

function createRolePermissions(defaultAccess = {}, roleKeys = BUILTIN_ROLE_KEYS) {
  return mergeRoleKeys(roleKeys, defaultAccess).reduce((accumulator, roleKey) => {
    accumulator[roleKey] = Boolean(defaultAccess?.[roleKey]);
    return accumulator;
  }, {});
}

function createActionPermissions(actions = [], roleKeys = BUILTIN_ROLE_KEYS) {
  return actions.reduce((accumulator, action) => {
    accumulator[action.key] = createRolePermissions(action?.defaultAccess, roleKeys);
    return accumulator;
  }, {});
}

export function createFeaturePermissions(feature, roleKeys = BUILTIN_ROLE_KEYS) {
  const resolvedFeature = resolveFeatureDefinition(feature, roleKeys);
  const permissions = createRolePermissions(resolvedFeature?.defaultAccess, roleKeys);

  if (Array.isArray(resolvedFeature?.actions) && resolvedFeature.actions.length > 0) {
    permissions.actions = createActionPermissions(resolvedFeature.actions, roleKeys);
  }

  return permissions;
}

export function createDefaultPermissions(roleKeys = BUILTIN_ROLE_KEYS) {
  return FEATURE_SECTIONS.reduce((accumulator, section) => {
    section.features.forEach((feature) => {
      accumulator[feature.key] = createFeaturePermissions(resolveFeatureDefinition(feature, roleKeys), roleKeys);
    });
    return accumulator;
  }, {});
}

function resolveStoredFeaturePermissions(storedPermissions, featureKey, roleKeys = BUILTIN_ROLE_KEYS) {
  const directPermissions = storedPermissions?.[featureKey];

  if (featureKey === "certificate" && directPermissions && typeof directPermissions === "object") {
    const storedActions = directPermissions.actions && typeof directPermissions.actions === "object" ? directPermissions.actions : null;
    if (!storedActions) {
      return directPermissions;
    }

    const hasCurrentActionKeys = ["edit", "remove", "remove-auto-send"].some(
      (actionKey) => storedActions[actionKey] && typeof storedActions[actionKey] === "object"
    );
    if (hasCurrentActionKeys) {
      return directPermissions;
    }

    const migratedActions = {};
    if (storedActions.edit && typeof storedActions.edit === "object") {
      migratedActions.edit = storedActions.edit;
    }

    return {
      ...directPermissions,
      actions: migratedActions,
    };
  }

  if (featureKey === "edit-certificate") {
    if (directPermissions && typeof directPermissions === "object") {
      return directPermissions;
    }

    const legacyEditPermissions = storedPermissions?.certificate?.actions?.edit;
    if (legacyEditPermissions && typeof legacyEditPermissions === "object") {
      return legacyEditPermissions;
    }
  }

  // DB may still expose a top-level `my-tasks` row; the app uses feature key `work-update`
  // (Permissions UI label "My tasks") for routes, nav, and gates — same as secretary.
  if (featureKey === "work-update") {
    const legacyMyTasks = storedPermissions?.["my-tasks"];
    if (!legacyMyTasks || typeof legacyMyTasks !== "object") {
      return directPermissions;
    }

    const availableRoleKeys = mergeRoleKeys(roleKeys, legacyMyTasks, directPermissions);
    const base =
      directPermissions && typeof directPermissions === "object"
        ? {
            ...directPermissions,
            actions:
              directPermissions.actions && typeof directPermissions.actions === "object"
                ? Object.fromEntries(
                    Object.entries(directPermissions.actions).map(([actionKey, value]) => [
                      actionKey,
                      value && typeof value === "object" ? { ...value } : value,
                    ])
                  )
                : {},
          }
        : { actions: {} };

    const actionsObj = base.actions && typeof base.actions === "object" ? base.actions : {};
    base.actions = actionsObj;

    for (const roleKey of availableRoleKeys) {
      if (!legacyMyTasks[roleKey]) {
        continue;
      }
      base[roleKey] = true;
      const anyActionForRole = Object.values(actionsObj).some(
        (actionPerm) => actionPerm && typeof actionPerm === "object" && Boolean(actionPerm[roleKey])
      );
      if (!anyActionForRole) {
        const existing = actionsObj["check-steps"] && typeof actionsObj["check-steps"] === "object" ? actionsObj["check-steps"] : {};
        actionsObj["check-steps"] = {
          ...createRolePermissions({}, availableRoleKeys),
          ...existing,
          [roleKey]: true,
        };
      }
    }

    return base;
  }

  return directPermissions;
}

export function mergePermissions(storedPermissions, roleKeys = []) {
  const availableRoleKeys = mergeRoleKeys(roleKeys, collectRoleKeysFromPermissions(storedPermissions));
  const defaults = createDefaultPermissions(availableRoleKeys);

  if (!storedPermissions || typeof storedPermissions !== "object") {
    return defaults;
  }

  return FEATURE_SECTIONS.reduce((accumulator, section) => {
    section.features.forEach((feature) => {
      const resolvedFeature = resolveFeatureDefinition(feature, availableRoleKeys);
      const storedFeature = resolveStoredFeaturePermissions(storedPermissions, feature.key, availableRoleKeys);
      const mergedFeature = availableRoleKeys.reduce((featureAccumulator, roleKey) => {
        featureAccumulator[roleKey] = Boolean(storedFeature?.[roleKey] ?? defaults[resolvedFeature.key]?.[roleKey]);
        return featureAccumulator;
      }, {});

      if (Array.isArray(resolvedFeature.actions) && resolvedFeature.actions.length > 0) {
        const storedActions = storedFeature?.actions && typeof storedFeature.actions === "object" ? storedFeature.actions : {};
        const hasStoredActions = Object.keys(storedActions).length > 0;
        mergedFeature.actions = resolvedFeature.actions.reduce((actionAccumulator, action) => {
          const defaultActionPermissions =
            defaults[resolvedFeature.key]?.actions?.[action.key] || createRolePermissions(action?.defaultAccess, availableRoleKeys);
          const isLegacyMessagingFeature = resolvedFeature.key === "messaging" && !hasStoredActions;
          const storedActionPermissions =
            storedActions?.[action.key] ||
            (resolvedFeature.key === "tasks" && storedActions?.["show-actions"] ? storedActions["show-actions"] : null) ||
            (!hasStoredActions && !isLegacyMessagingFeature && storedFeature && typeof storedFeature === "object" ? storedFeature : null);

          actionAccumulator[action.key] = availableRoleKeys.reduce((permissionAccumulator, roleKey) => {
            if (isLegacyMessagingFeature && storedFeature && typeof storedFeature === "object") {
              permissionAccumulator[roleKey] = Boolean(
                Boolean(storedFeature?.[roleKey]) && Boolean(defaultActionPermissions?.[roleKey])
              );
              return permissionAccumulator;
            }

            permissionAccumulator[roleKey] = Boolean(storedActionPermissions?.[roleKey] ?? defaultActionPermissions?.[roleKey]);
            return permissionAccumulator;
          }, {});
          return actionAccumulator;
        }, {});

        if (!featureUsesIndependentAccess(resolvedFeature.key)) {
          const mergedActionValues = Object.values(mergedFeature.actions);
          availableRoleKeys.forEach((roleKey) => {
            mergedFeature[roleKey] = mergedActionValues.some((actionPermission) => Boolean(actionPermission?.[roleKey]));
          });
        }
      }

      accumulator[resolvedFeature.key] = mergedFeature;
    });
    return accumulator;
  }, {});
}

function countEnabledRoleValues(permissionValue, roleKey) {
  let count = 0;

  if (Boolean(permissionValue?.[roleKey])) {
    count += 1;
  }

  if (permissionValue?.actions && typeof permissionValue.actions === "object") {
    count += Object.values(permissionValue.actions).filter((actionValue) => Boolean(actionValue?.[roleKey])).length;
  }

  return count;
}

export function countEnabledPermissions(permissions, roleKey) {
  return FEATURE_SECTIONS.reduce(
    (count, section) =>
      count +
      section.features.reduce((sectionCount, feature) => sectionCount + countEnabledRoleValues(permissions?.[feature.key], roleKey), 0),
    0
  );
}

export function hasFeatureActionAccess(user, featureKey, actionKey, permissions = null) {
  if (!featureKey || !actionKey) {
    return false;
  }

  const roleId = getUserRole(user);
  if (!Number.isInteger(roleId)) {
    return true;
  }

  if (roleId === ROLE_IDS.ADMIN) {
    return true;
  }

  const roleKey = getRoleKeyFromId(roleId);
  if (!roleKey) {
    return false;
  }

  const mergedPermissions = mergePermissions(permissions ?? null);
  const featurePermissions = mergedPermissions?.[featureKey];
  const actionPermissions = featurePermissions?.actions?.[actionKey];
  if (!actionPermissions || typeof actionPermissions !== "object") {
    return hasModuleAccess(user, featureKey, mergedPermissions);
  }

  return Boolean(actionPermissions[roleKey]);
}

export function hasModuleAccess(user, moduleKey, permissions = null) {
  if (!moduleKey) {
    return true;
  }

  const roleId = getUserRole(user);
  if (!Number.isInteger(roleId)) {
    return true;
  }

  if (roleId === ROLE_IDS.ADMIN) {
    return true;
  }

  const roleKey = getRoleKeyFromId(roleId);
  if (!roleKey) {
    return false;
  }

  const nextPermissions = mergePermissions(permissions ?? null);
  const modulePermissions = nextPermissions?.[moduleKey];

  if (!modulePermissions || typeof modulePermissions !== "object") {
    return false;
  }

  const featureDefinition = getFeatureDefinition(moduleKey);
  if (
    Array.isArray(featureDefinition?.actions) &&
    featureDefinition.actions.length > 0 &&
    !featureUsesIndependentAccess(moduleKey)
  ) {
    const actionPermissions = modulePermissions.actions;
    if (actionPermissions && typeof actionPermissions === "object") {
      return Object.values(actionPermissions).some((actionPermission) => Boolean(actionPermission?.[roleKey]));
    }
  }

  return Boolean(modulePermissions[roleKey]);
}

export const MODULE_ACCESS_VIEW = Object.freeze({
  LOADING: "loading",
  LOGIN: "login",
  ERROR: "error",
  GRANTED: "granted",
  DENIED: "denied",
});

/**
 * Which screen should `ModuleAccessGate` render?
 *
 * Permissions reach the gate from two places: a localStorage cache written by
 * the previous session, and the server. The cache is read synchronously on
 * mount so an allowed page paints without a spinner - that part is worth
 * keeping. What it must not do is *deny* on the cached copy, because a cache
 * that disagrees with the server leaves the user staring at "Access restricted"
 * until the background refresh lands and the page swaps itself out.
 *
 * Hence the asymmetry below: grant on any evidence, deny only on evidence the
 * server confirmed this session (`isPermissionsConfirmed`). Everything short of
 * that resolves to the loading panel, and a failed refresh resolves to the
 * retry panel rather than to a denial nobody can act on.
 *
 * Every input is a boolean so the decision table stays testable on its own.
 */
export function resolveModuleAccessView({
  isAuthReady = false,
  hasResolvedUser = false,
  hasUser = false,
  hasPermissions = false,
  isPermissionsLoading = false,
  isPermissionsConfirmed = false,
  hasError = false,
  hasAccess = false,
} = {}) {
  // No restored session and no stored user: nothing is known yet.
  if (!isAuthReady && !hasResolvedUser) {
    return MODULE_ACCESS_VIEW.LOADING;
  }

  // A user is on file, but no permissions have arrived and nothing has failed.
  if (hasResolvedUser && !hasPermissions && !hasError) {
    return MODULE_ACCESS_VIEW.LOADING;
  }

  if (!hasUser) {
    return MODULE_ACCESS_VIEW.LOGIN;
  }

  if (isPermissionsLoading && !hasPermissions) {
    return MODULE_ACCESS_VIEW.LOADING;
  }

  if (hasAccess) {
    return MODULE_ACCESS_VIEW.GRANTED;
  }

  // The answer from here is "no". Show it only if the server actually said so.
  if (hasError && !hasPermissions) {
    return MODULE_ACCESS_VIEW.ERROR;
  }

  if (!isPermissionsConfirmed) {
    return hasError ? MODULE_ACCESS_VIEW.ERROR : MODULE_ACCESS_VIEW.LOADING;
  }

  return MODULE_ACCESS_VIEW.DENIED;
}

export function filterNavItemsByAccess(user, navItems, permissions = null) {
  return (navItems || []).reduce((accumulator, item) => {
    if (!item || typeof item !== "object") {
      return accumulator;
    }

    const nextChildren = Array.isArray(item.children)
      ? filterNavItemsByAccess(user, item.children, permissions)
      : [];
    const accessKey = item.accessKey || null;
    const actionKey = item.actionKey || null;
    const canAccessSelf = accessKey
      ? actionKey
        ? hasFeatureActionAccess(user, accessKey, actionKey, permissions)
        : hasModuleAccess(user, accessKey, permissions)
      : true;
    const shouldKeep = canAccessSelf || nextChildren.length > 0;

    if (!shouldKeep) {
      return accumulator;
    }

    accumulator.push({
      ...item,
      ...(Array.isArray(item.children) ? { children: nextChildren } : {}),
    });

    return accumulator;
  }, []);
}
