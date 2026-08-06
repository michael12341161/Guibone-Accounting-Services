import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Info, Lock, Pencil, ShieldCheck, Unlock } from "lucide-react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { RouteLoadingPanel } from "../../components/layout/route_loading_panel";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { cn } from "../../lib/utils";
import { fetchRoles, updateRole } from "../../services/api";
import { showErrorToast, showSuccessToast } from "../../utils/feedback";
import {
  FEATURE_SECTIONS,
  getRoleKeyFromId,
  getFeatureDefinition,
  getMessagingTargetRoleKey,
  createFeaturePermissions,
  featureUsesIndependentAccess,
} from "../../utils/module_permissions";
const ROLE_EDITING_STORAGE_KEY = "monitoring:permission-role-editing-states";
const ROLE_CATALOG_STORAGE_KEY = "monitoring:permission-role-catalog";

// Role columns are narrow, so their controls share one compact button footprint.
const HEADER_BUTTON_BASE_CLASS = cn(
  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 py-1",
  "text-[11px] font-medium normal-case tracking-normal transition-colors",
  "disabled:cursor-not-allowed disabled:opacity-50"
);
const SECONDARY_HEADER_BUTTON_CLASS = cn(
  HEADER_BUTTON_BASE_CLASS,
  "border-slate-200 bg-white text-slate-700 hover:bg-slate-100",
  "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
);
const STATE_CHIP_CLASS =
  "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal";
const INACTIVE_BODY_EDGE_CLASS = "border-l border-l-slate-100 dark:border-l-slate-800";
// The header and the body are separate tables so the horizontal scrollbar can sit directly
// under the header instead of at the foot of the grid. They only stay aligned because both
// use the same fixed layout and the same column widths.
const MATRIX_TABLE_CLASS = "w-full table-fixed border-separate border-spacing-0 text-left";
const MODULE_COLUMN_WIDTH_REM = 19;
const ROLE_COLUMN_WIDTH_REM = 12;

// Draws the indigo rule on both sides of the column being edited, so the highlight reads as a
// bracket around it rather than a single stray line.
function getColumnEdgeClass(index, activeRoleIndex, inactiveEdgeClass = INACTIVE_BODY_EDGE_CLASS) {
  if (activeRoleIndex < 0) {
    return inactiveEdgeClass;
  }

  return index === activeRoleIndex || index === activeRoleIndex + 1
    ? "border-l-2 border-l-indigo-400"
    : inactiveEdgeClass;
}

const ROLE_DESCRIPTIONS = Object.freeze({
  admin: "Full access across the system.",
  secretary: "Office workflow and scheduling access.",
  accountant: "Task and finance access.",
  client: "Client portal access.",
});

// hasModuleAccess / hasFeatureActionAccess (frontend) and monitoring_user_has_module_access
// (backend) both allow admin before any stored value is read, so these roles always have
// every module regardless of what the store says. Their cards are shown as fully enabled
// and read-only instead of offering toggles that cannot take effect.
const IMPLICIT_FULL_ACCESS_ROLE_KEYS = Object.freeze(["admin"]);

function roleHasImplicitFullAccess(roleKey) {
  return IMPLICIT_FULL_ACCESS_ROLE_KEYS.includes(String(roleKey || "").trim().toLowerCase());
}

function normalizeRoleLabel(roleKey) {
  if (roleKey === "admin") return "Admin";
  if (roleKey === "secretary") return "Secretary";
  if (roleKey === "accountant") return "Accountant";
  if (roleKey === "client") return "Client";

  if (/^role_\d+$/.test(roleKey)) {
    return `Role ${roleKey.replace("role_", "")}`;
  }

  return String(roleKey || "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function getRoleSortId(roleKey, fallbackId = null) {
  const normalizedRoleKey = String(roleKey || "").trim().toLowerCase();
  if (normalizedRoleKey === "admin") return 1;
  if (normalizedRoleKey === "secretary") return 2;
  if (normalizedRoleKey === "accountant") return 3;
  if (normalizedRoleKey === "client") return 4;

  const matchedRoleId = normalizedRoleKey.match(/^role_(\d+)$/);
  if (matchedRoleId) {
    return Number(matchedRoleId[1]);
  }

  const parsedFallbackId = Number(fallbackId);
  return Number.isInteger(parsedFallbackId) && parsedFallbackId > 0 ? parsedFallbackId : -1;
}

function normalizeRoleCatalog(rows) {
  if (!Array.isArray(rows)) {
    return [];
  }

  const seen = new Set();

  return rows
    .map((role) => {
      const id = Number(role?.id);
      const roleKey = getRoleKeyFromId(id);
      const label = String(role?.name || "").trim();
      if (!roleKey || !label) {
        return null;
      }

      return {
        id,
        key: roleKey,
        name: label,
        disabled: Boolean(role?.disabled),
        editingLocked: Boolean(role?.editingLocked ?? role?.editing_locked),
      };
    })
    .filter((role) => {
      if (!role || seen.has(role.key)) {
        return false;
      }

      seen.add(role.key);
      return true;
    })
    .sort((left, right) => {
      const sortDifference = getRoleSortId(right.key, right.id) - getRoleSortId(left.key, left.id);
      if (sortDifference !== 0) {
        return sortDifference;
      }

      return String(left.name || "").localeCompare(String(right.name || ""));
    });
}

function normalizeRoleCatalogPatch(changes) {
  if (!changes || typeof changes !== "object") {
    return {};
  }

  const nextChanges = { ...changes };
  if (
    Object.prototype.hasOwnProperty.call(nextChanges, "editingLocked") ||
    Object.prototype.hasOwnProperty.call(nextChanges, "editing_locked")
  ) {
    const nextEditingLocked = Boolean(nextChanges.editingLocked ?? nextChanges.editing_locked);
    nextChanges.editingLocked = nextEditingLocked;
    nextChanges.editing_locked = nextEditingLocked;
  }

  return nextChanges;
}

function readCachedRoleCatalog() {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    return normalizeRoleCatalog(JSON.parse(window.localStorage.getItem(ROLE_CATALOG_STORAGE_KEY) || "[]"));
  } catch (_) {
    return [];
  }
}

function writeCachedRoleCatalog(roles) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(ROLE_CATALOG_STORAGE_KEY, JSON.stringify(normalizeRoleCatalog(roles)));
  } catch (_) {}
}

function collectPermissionRoleKeys(permissions) {
  const roleKeys = new Set(["admin", "secretary", "accountant", "client"]);

  if (!permissions || typeof permissions !== "object") {
    return Array.from(roleKeys);
  }

  Object.values(permissions).forEach((featurePermissions) => {
    if (!featurePermissions || typeof featurePermissions !== "object") {
      return;
    }

    Object.keys(featurePermissions).forEach((key) => {
      if (key && key !== "actions") {
        roleKeys.add(key);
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
        if (key && key !== "actions") {
          roleKeys.add(key);
        }
      });
    });
  });

  return Array.from(roleKeys);
}

function buildRoleColumns(roles, permissions) {
  const columns = [];
  const seen = new Set();

  normalizeRoleCatalog(roles).forEach((role) => {
    const roleKey = getRoleKeyFromId(role?.id);
    if (!roleKey || seen.has(roleKey)) {
      return;
    }

    seen.add(roleKey);
    columns.push({
      id: role?.id,
      key: roleKey,
      label: String(role?.name || "").trim() || normalizeRoleLabel(roleKey),
      description: ROLE_DESCRIPTIONS[roleKey] || "Custom role access.",
      disabled: Boolean(role?.disabled),
      editingLocked: Boolean(role?.editingLocked),
      sortId: getRoleSortId(roleKey, role?.id),
    });
  });

  collectPermissionRoleKeys(permissions).forEach((roleKey) => {
    if (!roleKey || seen.has(roleKey)) {
      return;
    }

    seen.add(roleKey);
    columns.push({
      id: null,
      key: roleKey,
      label: normalizeRoleLabel(roleKey),
      description: ROLE_DESCRIPTIONS[roleKey] || "Custom role access.",
      disabled: false,
      editingLocked: undefined,
      sortId: getRoleSortId(roleKey),
    });
  });

  return columns
    .sort((left, right) => {
      const sortDifference = right.sortId - left.sortId;
      if (sortDifference !== 0) {
        return sortDifference;
      }

      return String(left.label || "").localeCompare(String(right.label || ""));
    })
    .map(({ sortId, ...role }) => role);
}

function createRoleEditingStates(roleColumns) {
  return roleColumns.reduce((states, role) => {
    states[role.key] = role.editingLocked !== true;
    return states;
  }, {});
}

function normalizeRoleEditingStates(storedStates, roleColumns) {
  const defaults = createRoleEditingStates(roleColumns);

  if (!storedStates || typeof storedStates !== "object") {
    return defaults;
  }

  return roleColumns.reduce((states, role) => {
    if (typeof role.editingLocked === "boolean") {
      states[role.key] = !role.editingLocked;
      return states;
    }

    states[role.key] = storedStates[role.key] !== false;
    return states;
  }, defaults);
}

function loadRoleEditingStates(roleColumns) {
  if (typeof window === "undefined") {
    return createRoleEditingStates(roleColumns);
  }

  try {
    const storedValue = window.localStorage.getItem(ROLE_EDITING_STORAGE_KEY);
    if (!storedValue) {
      return createRoleEditingStates(roleColumns);
    }

    return normalizeRoleEditingStates(JSON.parse(storedValue), roleColumns);
  } catch (_) {
    return createRoleEditingStates(roleColumns);
  }
}

// Walks `shape` (always a stored/merged permissions tree, so it holds every feature,
// action, and role key the store knows about) and rebuilds it leaf by leaf. Because every
// derived tree is produced from the same walk, two results are always key-for-key
// comparable with JSON.stringify.
function mapPermissionLeaves(shape, resolveLeaf) {
  const next = {};

  Object.entries(shape || {}).forEach(([featureKey, featurePermissions]) => {
    if (!featurePermissions || typeof featurePermissions !== "object") {
      return;
    }

    const nextFeaturePermissions = {};
    Object.entries(featurePermissions).forEach(([roleKey, value]) => {
      if (roleKey === "actions") {
        return;
      }

      nextFeaturePermissions[roleKey] = resolveLeaf(featureKey, "", roleKey, Boolean(value));
    });

    if (featurePermissions.actions && typeof featurePermissions.actions === "object") {
      const nextActions = {};
      Object.entries(featurePermissions.actions).forEach(([actionKey, actionPermissions]) => {
        if (!actionPermissions || typeof actionPermissions !== "object") {
          return;
        }

        const nextActionPermissions = {};
        Object.entries(actionPermissions).forEach(([roleKey, value]) => {
          nextActionPermissions[roleKey] = resolveLeaf(featureKey, actionKey, roleKey, Boolean(value));
        });
        nextActions[actionKey] = nextActionPermissions;
      });
      nextFeaturePermissions.actions = nextActions;
    }

    next[featureKey] = nextFeaturePermissions;
  });

  return next;
}

function readPermissionLeaf(permissions, featureKey, actionKey, roleKey) {
  const featurePermissions = permissions?.[featureKey];
  if (!featurePermissions || typeof featurePermissions !== "object") {
    return undefined;
  }

  if (actionKey) {
    const actionPermissions = featurePermissions.actions?.[actionKey];
    if (!actionPermissions || typeof actionPermissions !== "object") {
      return undefined;
    }

    return roleKey in actionPermissions ? Boolean(actionPermissions[roleKey]) : undefined;
  }

  return roleKey in featurePermissions ? Boolean(featurePermissions[roleKey]) : undefined;
}

// Takes `basePermissions` and swaps in the draft's value only for the roles that
// `shouldUseDraftForRole` accepts. Used both to build a payload that carries one card's
// role, and to keep the other cards' pending edits after that payload is stored.
function overlayDraftRoles(basePermissions, draftPermissions, shouldUseDraftForRole) {
  return mapPermissionLeaves(basePermissions, (featureKey, actionKey, roleKey, baseValue) => {
    if (!shouldUseDraftForRole(roleKey)) {
      return baseValue;
    }

    const draftValue = readPermissionLeaf(draftPermissions, featureKey, actionKey, roleKey);
    return draftValue === undefined ? baseValue : draftValue;
  });
}

// Three-way merge against a background refresh: a leaf the admin actually changed since
// the last load keeps the pending value, everything else adopts what the store now holds.
// Without this the draft never sees another admin's changes and would save over them.
function reconcileDraftPermissions(baselinePermissions, draftPermissions, savedPermissions) {
  return mapPermissionLeaves(savedPermissions, (featureKey, actionKey, roleKey, savedValue) => {
    const draftValue = readPermissionLeaf(draftPermissions, featureKey, actionKey, roleKey);
    if (draftValue === undefined) {
      return savedValue;
    }

    const baselineValue = readPermissionLeaf(baselinePermissions, featureKey, actionKey, roleKey);
    return baselineValue !== undefined && draftValue !== baselineValue ? draftValue : savedValue;
  });
}

function roleHasUnsavedChanges(currentPermissions, savedPermissions, roleKey) {
  if (!currentPermissions || !savedPermissions || !roleKey) {
    return false;
  }

  return (
    JSON.stringify(overlayDraftRoles(savedPermissions, currentPermissions, (key) => key === roleKey)) !==
    JSON.stringify(overlayDraftRoles(savedPermissions, null, () => false))
  );
}

function buildVisibleFeatureSections(roleKeys) {
  return FEATURE_SECTIONS.map((section) => ({
    ...section,
    features: section.features.map((feature) => getFeatureDefinition(feature.key, roleKeys) || feature),
  }));
}

function buildRoleLabelMap(roleColumns) {
  return roleColumns.reduce((map, role) => {
    const roleKey = String(role?.key || "").trim();
    if (roleKey) {
      map[roleKey] = String(role?.label || "").trim() || normalizeRoleLabel(roleKey);
    }
    return map;
  }, {});
}

function getActionDisplayCopy(featureKey, action, roleLabelMap) {
  if (featureKey !== "messaging") {
    return {
      label: action?.label || "Action",
      description: action?.description || "",
    };
  }

  const targetRoleKey = String(action?.targetRoleKey || getMessagingTargetRoleKey(action?.key) || "").trim();
  const targetRoleLabel = targetRoleKey ? roleLabelMap[targetRoleKey] || normalizeRoleLabel(targetRoleKey) : "";
  if (!targetRoleLabel) {
    return {
      label: action?.label || "Action",
      description: action?.description || "",
    };
  }

  return {
    label: `Can Message ${targetRoleLabel}`,
    description: `Allow the role to start and continue conversations with ${targetRoleLabel} users.`,
  };
}

function applyBulkRoleAccess(base, roleKey, enabled, roleKeys, featureSections) {
  const next = { ...base };

  for (const section of featureSections) {
    for (const feature of section.features) {
      const defaultFeaturePermissions = createFeaturePermissions(feature, roleKeys);
      const featurePermissions = next[feature.key] || defaultFeaturePermissions;
      const merged = {
        ...featurePermissions,
        [roleKey]: enabled,
      };

      if (Array.isArray(feature.actions) && feature.actions.length > 0) {
        merged.actions = { ...(featurePermissions.actions || {}) };
        for (const action of feature.actions) {
          merged.actions[action.key] = {
            ...(merged.actions[action.key] || defaultFeaturePermissions.actions?.[action.key]),
            [roleKey]: enabled,
          };
        }
      }

      next[feature.key] = merged;
    }
  }

  return next;
}

function countAllPermissionSlots(featureSections) {
  return featureSections.reduce((count, section) => {
    return (
      count +
      section.features.reduce((sectionCount, feature) => {
        return sectionCount + 1 + (Array.isArray(feature.actions) ? feature.actions.length : 0);
      }, 0)
    );
  }, 0);
}

function countEnabledPermissionsForRole(permissions, roleKey, featureSections) {
  return featureSections.reduce((count, section) => {
    return (
      count +
      section.features.reduce((sectionCount, feature) => {
        const featurePermissions = permissions?.[feature.key];
        const actionCount = Array.isArray(feature.actions)
          ? feature.actions.filter((action) => Boolean(featurePermissions?.actions?.[action.key]?.[roleKey])).length
          : 0;

        return sectionCount + Number(Boolean(featurePermissions?.[roleKey])) + actionCount;
      }, 0)
    );
  }, 0);
}

export default function PermissionsPage() {
  const { permissions, isLoading, error, savePermissions } = useModulePermissions();
  const [draftPermissions, setDraftPermissions] = useState(null);
  const [savingRole, setSavingRole] = useState("");
  const [expandedFeatureDetails, setExpandedFeatureDetails] = useState(() => new Set());
  const [availableRoles, setAvailableRoles] = useState(() => readCachedRoleCatalog());
  const [rolesLoaded, setRolesLoaded] = useState(() => readCachedRoleCatalog().length > 0);
  const [roleEditingStates, setRoleEditingStates] = useState({});
  // The one role column whose boxes accept clicks. Picked by clicking a role name so a tick
  // can never land in a neighbouring column by accident.
  const [activeRoleKey, setActiveRoleKey] = useState("");
  // Stored permissions the current draft was built from, so a background refresh can tell
  // a pending edit apart from a value the admin never touched.
  const savedBaselineRef = useRef(null);
  const headerScrollRef = useRef(null);
  const columnScrollRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const isSyncingScrollRef = useRef(false);
  // The body reserves a vertical scrollbar; the header and the scrollbar strip pad by the same
  // amount so all three panes have an identical inner width and the columns stay lined up.
  const [verticalScrollbarWidth, setVerticalScrollbarWidth] = useState(0);

  const roleColumns = useMemo(
    () => buildRoleColumns(availableRoles, draftPermissions || permissions),
    [availableRoles, draftPermissions, permissions]
  );
  const roleKeys = useMemo(() => roleColumns.map((role) => role.key), [roleColumns]);
  const visibleFeatureSections = useMemo(() => buildVisibleFeatureSections(roleKeys), [roleKeys]);
  const roleLabelMap = useMemo(() => buildRoleLabelMap(roleColumns), [roleColumns]);
  // Roles carrying edits that have not been stored yet, so their column can be flagged.
  const pendingRoleKeys = useMemo(() => {
    const baseline = savedBaselineRef.current || permissions;
    const pending = new Set();

    roleColumns.forEach((role) => {
      if (roleHasUnsavedChanges(draftPermissions, baseline, role.key)) {
        pending.add(role.key);
      }
    });

    return pending;
  }, [draftPermissions, permissions, roleColumns]);

  useEffect(() => {
    if (!permissions) {
      return;
    }

    if (!draftPermissions) {
      savedBaselineRef.current = permissions;
      setDraftPermissions(permissions);
      return;
    }

    const reconciled = reconcileDraftPermissions(savedBaselineRef.current, draftPermissions, permissions);
    savedBaselineRef.current = permissions;

    // Keep the same draft object when the refresh changed nothing, so an unattended page
    // does not re-render every poll.
    if (JSON.stringify(reconciled) === JSON.stringify(draftPermissions)) {
      return;
    }

    setDraftPermissions(reconciled);
    // Runs only when refreshed permissions arrive; the draft is read as its latest value
    // on purpose so pending edits survive the merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissions]);

  useEffect(() => {
    let isMounted = true;

    const loadRoles = async () => {
      try {
        const response = await fetchRoles({
          params: {
            include_disabled: 1,
          },
        });

        if (!isMounted) {
          return;
        }

        const nextRoles = normalizeRoleCatalog(response?.data?.roles);
        if (nextRoles.length > 0) {
          setAvailableRoles(nextRoles);
        }
      } catch (_) {
        if (!isMounted) {
          return;
        }
      } finally {
        if (isMounted) {
          setRolesLoaded(true);
        }
      }
    };

    void loadRoles();
    const intervalId = startAutoRefresh(() => {
      void loadRoles();
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (availableRoles.length === 0) {
      return;
    }

    writeCachedRoleCatalog(availableRoles);
  }, [availableRoles]);

  useEffect(() => {
    if (roleColumns.length === 0) {
      return;
    }

    setRoleEditingStates((current) => {
      if (current && Object.keys(current).length > 0) {
        return normalizeRoleEditingStates(current, roleColumns);
      }

      return loadRoleEditingStates(roleColumns);
    });
  }, [roleColumns]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.setItem(
        ROLE_EDITING_STORAGE_KEY,
        JSON.stringify(normalizeRoleEditingStates(roleEditingStates, roleColumns))
      );
    } catch (_) {}
  }, [roleColumns, roleEditingStates]);

  const togglePermission = (featureKey, roleKey) => {
    const featureDefinition = getFeatureDefinition(featureKey, roleKeys);
    if (!featureDefinition) {
      return;
    }

    setDraftPermissions((current) => {
      if (!current) {
        return current;
      }

      const defaultFeaturePermissions = createFeaturePermissions(featureDefinition, roleKeys);
      const featurePermissions = current[featureKey] || defaultFeaturePermissions;
      const nextEnabled = !Boolean(featurePermissions[roleKey]);
      const currentActions = featurePermissions.actions || defaultFeaturePermissions.actions || {};
      // Certificate and Edit Certificate gate their actions separately from page access, so
      // opening the page must not silently hand over Remove or Remove Auto-send as well.
      const shouldCascadeToActions =
        Array.isArray(featureDefinition.actions) &&
        featureDefinition.actions.length > 0 &&
        !featureUsesIndependentAccess(featureKey);
      const nextActions = shouldCascadeToActions
        ? Object.entries(currentActions).reduce((accumulator, [actionKey, actionPermissions]) => {
            accumulator[actionKey] = {
              ...actionPermissions,
              [roleKey]: nextEnabled,
            };
            return accumulator;
          }, {})
        : undefined;

      const nextFeaturePermissions = {
        ...featurePermissions,
        [roleKey]: nextEnabled,
      };

      if (nextActions) {
        nextFeaturePermissions.actions = nextActions;
      }

      return {
        ...current,
        [featureKey]: nextFeaturePermissions,
      };
    });
  };

  useEffect(() => {
    const measureScrollbar = () => {
      const body = bodyScrollRef.current;
      if (!body) {
        return;
      }

      setVerticalScrollbarWidth(Math.max(0, body.offsetWidth - body.clientWidth));
    };

    measureScrollbar();
    window.addEventListener("resize", measureScrollbar);

    return () => window.removeEventListener("resize", measureScrollbar);
  }, [roleColumns.length]);

  // Keeps the header, the scrollbar strip, and the grid body on the same horizontal offset.
  const syncHorizontalScroll = (source, scrollLeft) => {
    if (isSyncingScrollRef.current) {
      return;
    }

    isSyncingScrollRef.current = true;

    [
      ["header", headerScrollRef],
      ["columns", columnScrollRef],
      ["body", bodyScrollRef],
    ].forEach(([key, ref]) => {
      const element = ref.current;
      if (key !== source && element && element.scrollLeft !== scrollLeft) {
        element.scrollLeft = scrollLeft;
      }
    });

    window.requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  };

  // The body clips its own horizontal bar, so trackpad panning is forwarded by hand.
  const handleBodyWheel = (event) => {
    if (!event.deltaX) {
      return;
    }

    const body = bodyScrollRef.current;
    if (!body) {
      return;
    }

    syncHorizontalScroll("", body.scrollLeft + event.deltaX);
  };

  // A feature owns one row across every role column, so its actions expand for all roles at once.
  const toggleFeatureDetails = (featureKey) => {
    setExpandedFeatureDetails((current) => {
      const next = new Set(current);
      if (next.has(featureKey)) {
        next.delete(featureKey);
      } else {
        next.add(featureKey);
      }
      return next;
    });
  };

  const setAllFeatureDetails = (expanded) => {
    setExpandedFeatureDetails(() => {
      if (!expanded) {
        return new Set();
      }

      const next = new Set();
      visibleFeatureSections.forEach((section) => {
        section.features.forEach((feature) => {
          if (Array.isArray(feature.actions) && feature.actions.length > 0) {
            next.add(feature.key);
          }
        });
      });
      return next;
    });
  };

  const setAllPermissionsForRole = (roleKey, enabled) => {
    setDraftPermissions((current) => {
      if (!current) {
        return current;
      }
      return applyBulkRoleAccess(current, roleKey, enabled, roleKeys, visibleFeatureSections);
    });
  };

  const toggleActionPermission = (featureKey, actionKey, roleKey) => {
    const featureDefinition = getFeatureDefinition(featureKey, roleKeys);
    const actionDefinition = featureDefinition?.actions?.find((action) => action.key === actionKey);

    if (!featureDefinition || !actionDefinition) {
      return;
    }

    setDraftPermissions((current) => {
      if (!current) {
        return current;
      }

      const defaultFeaturePermissions = createFeaturePermissions(featureDefinition, roleKeys);
      const featurePermissions = current[featureKey] || defaultFeaturePermissions;
      const actionPermissions = featurePermissions.actions?.[actionKey] || defaultFeaturePermissions.actions?.[actionKey];
      if (!actionPermissions) {
        return current;
      }

      const nextEnabled = !Boolean(actionPermissions[roleKey]);
      const nextActions = {
        ...(featurePermissions.actions || defaultFeaturePermissions.actions || {}),
        [actionKey]: {
          ...actionPermissions,
          [roleKey]: nextEnabled,
        },
      };
      const nextRoleEnabled = featureUsesIndependentAccess(featureKey)
        ? Boolean(featurePermissions[roleKey])
        : Object.values(nextActions).some((value) => Boolean(value?.[roleKey]));

      return {
        ...current,
        [featureKey]: {
          ...featurePermissions,
          [roleKey]: nextRoleEnabled,
          actions: nextActions,
        },
      };
    });
  };

  const updateCachedRole = (roleId, changes) => {
    const normalizedRoleId = Number(roleId);
    if (!Number.isInteger(normalizedRoleId) || normalizedRoleId <= 0) {
      return;
    }

    const normalizedChanges = normalizeRoleCatalogPatch(changes);

    setAvailableRoles((current) =>
      normalizeRoleCatalog(
        current.map((role) =>
          Number(role?.id) === normalizedRoleId
            ? {
                ...role,
                ...normalizedChanges,
              }
            : role
        )
      )
    );
  };

  const handleSavePermissions = async (
    role,
    { showSuccessOnSave = true, successTitle = "" } = {},
    manageSavingState = true
  ) => {
    if (!draftPermissions) {
      return false;
    }

    const roleKey = String(role?.key || "").trim();
    const roleLabel = String(role?.label || "Role").trim() || "Role";
    if (!roleKey) {
      return false;
    }

    if (manageSavingState) {
      setSavingRole(roleKey);
    }

    try {
      // Carry only this card's role. Every other role keeps its stored value, so saving one
      // card can never persist another card's pending edits.
      const basePermissions = savedBaselineRef.current || permissions || draftPermissions;
      const savedPermissions = await savePermissions(
        overlayDraftRoles(basePermissions, draftPermissions, (key) => key === roleKey)
      );
      savedBaselineRef.current = savedPermissions;
      // This role now matches the store; the other roles keep whatever is still pending.
      setDraftPermissions(overlayDraftRoles(savedPermissions, draftPermissions, (key) => key !== roleKey));
      if (showSuccessOnSave) {
        showSuccessToast({
          title: successTitle || `${roleLabel} permissions saved`,
          duration: 1800,
        });
      }
      return true;
    } catch (saveError) {
      showErrorToast({
        title: saveError?.response?.data?.message || "Unable to save permissions",
        duration: 2200,
      });
      return false;
    } finally {
      if (manageSavingState) {
        setSavingRole("");
      }
    }
  };

  const toggleRoleEditing = async (role) => {
    const roleKey = String(role?.key || "").trim();
    const roleLabel = String(role?.label || "Role").trim() || "Role";
    const roleId = Number(role?.id);
    if (!roleKey) {
      return;
    }

    const isRoleEditingEnabled = roleEditingStates[roleKey] !== false;
    const nextEditingEnabled = !isRoleEditingEnabled;
    const nextEditingLocked = !nextEditingEnabled;

    setSavingRole(roleKey);

    try {
      if (
        isRoleEditingEnabled &&
        draftPermissions &&
        roleHasUnsavedChanges(draftPermissions, savedBaselineRef.current || permissions, roleKey)
      ) {
        const saved = await handleSavePermissions(role, { showSuccessOnSave: false }, false);
        if (!saved) {
          return;
        }
      }

      let finalEditingLocked = nextEditingLocked;
      if (Number.isInteger(roleId) && roleId > 0) {
        const response = await updateRole({
          role_id: roleId,
          editing_locked: nextEditingLocked,
        });
        finalEditingLocked = Boolean(response?.data?.role?.editing_locked ?? nextEditingLocked);
        updateCachedRole(roleId, response?.data?.role || { editing_locked: finalEditingLocked });
      }

      const finalEditingEnabled = !finalEditingLocked;

      setRoleEditingStates((current) => ({
        ...current,
        [roleKey]: finalEditingEnabled,
      }));

      showSuccessToast({
        title: finalEditingEnabled ? `${roleLabel} unlocked` : `${roleLabel} saved and locked`,
        duration: 1800,
      });
    } catch (saveError) {
      showErrorToast({
        title: saveError?.response?.data?.message || "Unable to update edit lock",
        duration: 2200,
      });
    } finally {
      setSavingRole("");
    }
  };

  if (isLoading && !draftPermissions) {
    return <RouteLoadingPanel />;
  }

  if (!rolesLoaded && availableRoles.length === 0) {
    return <RouteLoadingPanel />;
  }

  if (error && !draftPermissions) {
    return <RouteLoadingPanel />;
  }

  const currentPermissions = draftPermissions || permissions;

  const totalPermissionSlots = countAllPermissionSlots(visibleFeatureSections);
  const hasExpandedFeatures = expandedFeatureDetails.size > 0;

  // Everything a role column needs, resolved once instead of per checkbox cell.
  const roleStates = roleColumns.map((role) => {
    const hasImplicitFullAccess = roleHasImplicitFullAccess(role.key);
    const isRoleEditingEnabled = roleEditingStates[role.key] !== false;
    const canEdit = isRoleEditingEnabled && !hasImplicitFullAccess;

    return {
      role,
      hasImplicitFullAccess,
      isRoleEditingEnabled,
      isRoleSaving: savingRole === role.key,
      canEdit,
      // A locked or full-access column can never become the active one.
      isActive: canEdit && activeRoleKey === role.key,
      hasPendingChanges: pendingRoleKeys.has(role.key),
      enabledCount: hasImplicitFullAccess
        ? totalPermissionSlots
        : countEnabledPermissionsForRole(currentPermissions, role.key, visibleFeatureSections),
    };
  });
  const activeRoleIndex = roleStates.findIndex((state) => state.isActive);
  const activeRoleState = activeRoleIndex === -1 ? null : roleStates[activeRoleIndex];
  const tableMinWidth = `${MODULE_COLUMN_WIDTH_REM + roleStates.length * ROLE_COLUMN_WIDTH_REM}rem`;
  // Shared by the header table and the body table; identical widths are what keeps them aligned.
  const columnWidths = (
    <colgroup>
      <col style={{ width: `${MODULE_COLUMN_WIDTH_REM}rem` }} />
      {roleStates.map(({ role }) => (
        <col key={role.key} style={{ width: `${ROLE_COLUMN_WIDTH_REM}rem` }} />
      ))}
    </colgroup>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          Modules are rows, roles are columns. A ticked box is what that role can open in the app, including its sidebar
          links. Expand a module to set the individual actions inside it, then save that role's column.
        </p>

        {roleColumns.length > 0 ? (
          <button
            type="button"
            onClick={() => setAllFeatureDetails(!hasExpandedFeatures)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5",
              "text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50",
              "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            )}
          >
            <ChevronRight
              aria-hidden="true"
              className={cn("h-3.5 w-3.5 transition-transform", hasExpandedFeatures && "rotate-90")}
            />
            {hasExpandedFeatures ? "Collapse all actions" : "Expand all actions"}
          </button>
        ) : null}
      </div>

      {roleColumns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No roles to configure yet.</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create a role first and it will appear here as a column.
          </p>
        </div>
      ) : (
        <div
          className={cn(
            "overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm",
            "dark:border-slate-700 dark:bg-slate-900"
          )}
        >
          {activeRoleState ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-100">
              <Pencil aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Editing <span className="font-semibold">{activeRoleState.role.label}</span>. Only this column accepts
                changes.
              </span>
              <button
                type="button"
                onClick={() => setActiveRoleKey("")}
                className="ml-auto rounded-md border border-indigo-300 bg-white px-2 py-0.5 font-medium text-indigo-800 transition-colors hover:bg-indigo-100 dark:border-indigo-400/40 dark:bg-transparent dark:text-indigo-100 dark:hover:bg-indigo-500/20"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Click a role name in the header to edit that column. Every other column stays read-only.
            </div>
          )}

          <div
            ref={headerScrollRef}
            onScroll={(event) => syncHorizontalScroll("header", event.currentTarget.scrollLeft)}
            className="overflow-hidden"
            style={{ paddingRight: verticalScrollbarWidth || undefined }}
          >
            <table className={MATRIX_TABLE_CLASS} style={{ minWidth: tableMinWidth }}>
              {columnWidths}

              <thead>
                <tr>
                  <th
                    scope="col"
                    className={cn(
                      "sticky left-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 align-bottom",
                      "dark:border-slate-700 dark:bg-slate-800"
                    )}
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Module
                    </span>
                  </th>

                  {roleStates.map(
                    (
                      {
                        role,
                        hasImplicitFullAccess,
                        isRoleEditingEnabled,
                        isRoleSaving,
                        canEdit,
                        isActive,
                        hasPendingChanges,
                        enabledCount,
                      },
                      index
                    ) => (
                      <th
                        key={role.key}
                        scope="col"
                        className={cn(
                          "border-b border-b-slate-200 px-3 py-3 align-top",
                          "dark:border-b-slate-700",
                          getColumnEdgeClass(index, activeRoleIndex, "border-l border-l-slate-200 dark:border-l-slate-700"),
                          isActive
                            ? "bg-indigo-50 shadow-[inset_0_3px_0_0_#6366f1] dark:bg-indigo-500/15"
                            : canEdit
                              ? "bg-slate-50 dark:bg-slate-800"
                              : "bg-slate-100 dark:bg-slate-800/80"
                        )}
                      >
                        <div className="flex flex-col gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {canEdit ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveRoleKey((current) => (current === role.key ? "" : role.key))
                                  }
                                  aria-pressed={isActive}
                                  title={
                                    isActive
                                      ? `Stop editing ${role.label}`
                                      : `Click to edit ${role.label}'s permissions`
                                  }
                                  className={cn(
                                    "min-w-0 truncate rounded text-left text-sm font-semibold underline-offset-2",
                                    isActive
                                      ? "text-indigo-800 underline dark:text-indigo-200"
                                      : "text-slate-900 hover:underline dark:text-slate-100"
                                  )}
                                >
                                  {role.label}
                                </button>
                              ) : (
                                <span
                                  className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
                                  title={role.description}
                                >
                                  {role.label}
                                </span>
                              )}

                              {hasImplicitFullAccess ? (
                                <span
                                  className={cn(STATE_CHIP_CLASS, "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300")}
                                  title={`${role.label} always has every module.`}
                                >
                                  <ShieldCheck aria-hidden="true" className="h-3 w-3" />
                                  Full
                                </span>
                              ) : !isRoleEditingEnabled ? (
                                <span className={cn(STATE_CHIP_CLASS, "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300")}>
                                  <Lock aria-hidden="true" className="h-3 w-3" />
                                  Locked
                                </span>
                              ) : isActive ? (
                                <span className={cn(STATE_CHIP_CLASS, "bg-indigo-600 text-white dark:bg-indigo-500")}>
                                  <Pencil aria-hidden="true" className="h-3 w-3" />
                                  Editing
                                </span>
                              ) : null}

                              {hasPendingChanges ? (
                                <span
                                  className={cn(STATE_CHIP_CLASS, "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200")}
                                  title={`${role.label} has changes that are not saved yet.`}
                                >
                                  Unsaved
                                </span>
                              ) : null}
                            </div>

                            <p className="mt-0.5 text-[11px] font-normal normal-case tracking-normal text-slate-500 dark:text-slate-400">
                              {hasImplicitFullAccess
                                ? "Always full access — read only"
                                : `${enabledCount} of ${totalPermissionSlots} enabled`}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              disabled={!isActive || isRoleSaving}
                              onClick={() => setAllPermissionsForRole(role.key, true)}
                              title={`Enable every module for ${role.label}`}
                              className={cn(SECONDARY_HEADER_BUTTON_CLASS, "flex-1")}
                            >
                              Enable all
                            </button>
                            <button
                              type="button"
                              disabled={!isActive || isRoleSaving}
                              onClick={() => setAllPermissionsForRole(role.key, false)}
                              title={`Clear every module for ${role.label}`}
                              className={cn(SECONDARY_HEADER_BUTTON_CLASS, "flex-1")}
                            >
                              Clear all
                            </button>
                            <button
                              type="button"
                              disabled={isRoleSaving}
                              onClick={() => {
                                void toggleRoleEditing(role);
                              }}
                              title={
                                isRoleEditingEnabled
                                  ? `Save and lock ${role.label} against further edits`
                                  : `Allow ${role.label} to be edited again`
                              }
                              className={cn(
                                HEADER_BUTTON_BASE_CLASS,
                                "flex-1",
                                isRoleEditingEnabled
                                  ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                              )}
                            >
                              {isRoleEditingEnabled ? (
                                <Lock aria-hidden="true" className="h-3 w-3" />
                              ) : (
                                <Unlock aria-hidden="true" className="h-3 w-3" />
                              )}
                              {isRoleSaving ? "Saving" : isRoleEditingEnabled ? "Lock" : "Unlock"}
                            </button>
                            <button
                              type="button"
                              disabled={!canEdit || isRoleSaving}
                              onClick={() => {
                                void handleSavePermissions(role);
                              }}
                              title={`Save ${role.label}'s column`}
                              className={cn(
                                HEADER_BUTTON_BASE_CLASS,
                                "flex-1 border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700",
                                "dark:border-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                              )}
                            >
                              {isRoleSaving ? "Saving" : "Save"}
                            </button>
                          </div>
                        </div>
                      </th>
                    )
                  )}
                </tr>
              </thead>
            </table>
          </div>

          {/* The grid's horizontal scrollbar, lifted out of the body so it sits under the header. */}
          <div
            ref={columnScrollRef}
            onScroll={(event) => syncHorizontalScroll("columns", event.currentTarget.scrollLeft)}
            aria-hidden="true"
            className="overflow-x-auto overflow-y-hidden border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
            style={{ paddingRight: verticalScrollbarWidth || undefined }}
          >
            <div style={{ width: "100%", minWidth: tableMinWidth, height: 1 }} />
          </div>

          <div
            ref={bodyScrollRef}
            onScroll={(event) => syncHorizontalScroll("body", event.currentTarget.scrollLeft)}
            onWheel={handleBodyWheel}
            className="max-h-[calc(100vh-19rem)] min-h-[20rem] overflow-x-hidden overflow-y-scroll"
          >
            <table className={MATRIX_TABLE_CLASS} style={{ minWidth: tableMinWidth }}>
              <caption className="sr-only">
                Module permissions for every role. Each row is a module or one of its actions, and each column is a
                role.
              </caption>

              {columnWidths}

              <tbody>
                {visibleFeatureSections.map((section) => (
                  <Fragment key={section.label}>
                    <tr>
                      {/* Pinned to the top of the grid so the section you are inside stays named
                          while its modules scroll past. Must sit above the sticky module column,
                          and must be fully opaque so rows cannot show through it. */}
                      <td
                        colSpan={roleStates.length + 1}
                        className={cn(
                          "sticky top-0 z-20 border-b border-slate-200 bg-slate-100 p-0",
                          "dark:border-slate-700 dark:bg-slate-800"
                        )}
                      >
                        {/* Kept at the left edge as the role columns scroll sideways. */}
                        <div className="sticky left-0 w-fit px-4 py-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            {section.label}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {section.features.map((feature) => {
                      const hasActions = Array.isArray(feature.actions) && feature.actions.length > 0;
                      const isExpanded = hasActions && expandedFeatureDetails.has(feature.key);

                      return (
                        <Fragment key={feature.key}>
                          <tr className="group">
                            <th
                              scope="row"
                              className={cn(
                                "sticky left-0 z-10 border-b border-slate-100 px-4 py-2.5 text-left font-normal transition-colors",
                                "dark:border-slate-800",
                                isExpanded
                                  ? "bg-indigo-50/50 group-hover:bg-indigo-50 dark:bg-indigo-500/10 dark:group-hover:bg-indigo-500/15"
                                  : "bg-white group-hover:bg-slate-50 dark:bg-slate-900 dark:group-hover:bg-slate-800/60"
                              )}
                            >
                              <div className="flex items-start gap-2">
                                {hasActions ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleFeatureDetails(feature.key)}
                                    aria-expanded={isExpanded}
                                    title={isExpanded ? "Hide actions" : "Show actions"}
                                    className={cn(
                                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400",
                                      "transition-colors hover:bg-slate-200 hover:text-slate-700",
                                      "dark:hover:bg-slate-700 dark:hover:text-slate-200"
                                    )}
                                  >
                                    <ChevronRight
                                      aria-hidden="true"
                                      className={cn("h-4 w-4 transition-transform", isExpanded && "rotate-90")}
                                    />
                                    <span className="sr-only">
                                      {isExpanded ? `Hide ${feature.label} actions` : `Show ${feature.label} actions`}
                                    </span>
                                  </button>
                                ) : (
                                  <span aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
                                )}

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                      {feature.label}
                                    </span>
                                    {hasActions ? (
                                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                        {feature.actions.length} actions
                                      </span>
                                    ) : null}
                                  </div>

                                  <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                                    {feature.description}
                                  </p>

                                  {isExpanded ? (
                                    <p className="mt-1 text-[11px] leading-4 text-indigo-700 dark:text-indigo-300">
                                      {featureUsesIndependentAccess(feature.key)
                                        ? `These actions are controlled separately from ${feature.label} access.`
                                        : `Turning on an action also enables access to ${feature.label}.`}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                            </th>

                            {roleStates.map(({ role, hasImplicitFullAccess, canEdit, isActive, isRoleSaving }, index) => {
                              const checked =
                                hasImplicitFullAccess || Boolean(currentPermissions?.[feature.key]?.[role.key]);
                              const isDisabled = !isActive || isRoleSaving;

                              return (
                                <td
                                  key={role.key}
                                  className={cn(
                                    "border-b px-3 py-2.5 text-center transition-colors dark:border-b-slate-800",
                                    getColumnEdgeClass(index, activeRoleIndex),
                                    isActive
                                      ? "bg-indigo-50/60 dark:bg-indigo-500/10"
                                      : canEdit
                                        ? "group-hover:bg-slate-50 dark:group-hover:bg-slate-800/60"
                                        : "bg-slate-50/70 dark:bg-slate-800/40"
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={isDisabled}
                                    onChange={() => togglePermission(feature.key, role.key)}
                                    aria-label={`${feature.label} for ${role.label}`}
                                    className={cn(
                                      "h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500",
                                      "dark:border-slate-600 dark:bg-slate-900",
                                      isDisabled && "cursor-not-allowed opacity-60"
                                    )}
                                  />
                                </td>
                              );
                            })}
                          </tr>

                          {isExpanded
                            ? feature.actions.map((action) => {
                                const actionCopy = getActionDisplayCopy(feature.key, action, roleLabelMap);

                                return (
                                  <tr key={`${feature.key}:${action.key}`} className="group">
                                    <th
                                      scope="row"
                                      className={cn(
                                        "sticky left-0 z-10 border-b border-slate-100 py-2 pl-11 pr-4 text-left font-normal transition-colors",
                                        "bg-slate-50/80 group-hover:bg-slate-100",
                                        "dark:border-slate-800 dark:bg-slate-800/40 dark:group-hover:bg-slate-800/70"
                                      )}
                                    >
                                      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-200">
                                        {actionCopy.label}
                                      </span>
                                      {actionCopy.description ? (
                                        <span className="mt-0.5 block text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                                          {actionCopy.description}
                                        </span>
                                      ) : null}
                                    </th>

                                    {roleStates.map(
                                      ({ role, hasImplicitFullAccess, canEdit, isActive, isRoleSaving }, index) => {
                                      const actionChecked =
                                        hasImplicitFullAccess ||
                                        Boolean(currentPermissions?.[feature.key]?.actions?.[action.key]?.[role.key]);
                                      const isDisabled = !isActive || isRoleSaving;

                                      return (
                                        <td
                                          key={role.key}
                                          className={cn(
                                            "border-b px-3 py-2 text-center transition-colors dark:border-b-slate-800",
                                            getColumnEdgeClass(index, activeRoleIndex),
                                            isActive
                                              ? "bg-indigo-100/50 dark:bg-indigo-500/15"
                                              : canEdit
                                                ? "bg-slate-50/80 group-hover:bg-slate-100 dark:bg-slate-800/40 dark:group-hover:bg-slate-800/70"
                                                : "bg-slate-100/70 dark:bg-slate-800/60"
                                          )}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={actionChecked}
                                            disabled={isDisabled}
                                            onChange={() => toggleActionPermission(feature.key, action.key, role.key)}
                                            aria-label={`${actionCopy.label} — ${feature.label} for ${role.label}`}
                                            className={cn(
                                              "h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500",
                                              "dark:border-slate-600 dark:bg-slate-900",
                                              isDisabled && "cursor-not-allowed opacity-60"
                                            )}
                                          />
                                        </td>
                                      );
                                      }
                                    )}
                                  </tr>
                                );
                              })
                            : null}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Save stores one role's column for every session.</span>
        <span className="inline-flex items-center gap-1.5">
          <Lock aria-hidden="true" className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          Locked columns are read-only until unlocked.
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          Full access roles always have every module.
        </span>
      </div>
    </div>
  );
}
