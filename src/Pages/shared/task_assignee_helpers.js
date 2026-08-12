// Who may be assigned a task.
//
// The admin "Accountant Task" and secretary "Task Management" pages used to
// answer this with two different functions that returned different answers for
// the same input - 11 of 30 realistic combinations disagreed. They differed on
// three axes:
//
//   1. Disabled specializations. The admin function cross-referenced the
//      specialization catalogue (fetched with include_disabled=1) and dropped a
//      user whose only specialization was disabled. The secretary function had
//      no notion of "disabled" at all - it read the service names denormalised
//      onto the user row - so disabling a specialization did nothing there.
//
//   2. Secretaries. The secretary function returned true for any secretary
//      before looking at anything else. The admin one had no such bypass.
//
//   3. No service selected yet. With a blank service the secretary function
//      returned true for everyone; the admin one still required at least one
//      enabled specialization.
//
// Resolved deliberately, not by picking a file: axis 1 was a missed update (the
// catalogue fetch and the disabled filter are recent work and the secretary page
// was never revisited), so the catalogue-aware answer now applies everywhere.
// Axis 2 was intentional, so it survives as an explicit `allowSecretaries` flag
// rather than as an implicit property of whichever page you happen to be on.
// Axis 3 follows from axis 1 - requiring an enabled specialization is what makes
// the blank-service case restrictive.
//
// task_assignee_matching.test.js pins all of it, including what the secretary
// page used to answer, so the change is visible rather than folklore.

import { normalizeServiceNameKey } from "../../utils/service_bundles";
import { isSecretaryUser } from "./task_helpers";

export function normalizeServiceMatchKey(value) {
  return normalizeServiceNameKey(value);
}

/**
 * "Processing" is the catch-all service: every partner is eligible for it, so
 * both pages skip specialization matching entirely when it is selected.
 */
export function isProcessingService(value) {
  return normalizeServiceMatchKey(value) === "processing";
}

/**
 * Whether a secretary can be assigned this service without a partner accountant.
 *
 * Processing is the counter work a secretary can finish alone - permits and
 * renewals that need no accountant specialization, which is the same reason
 * every accountant qualifies as a partner for it. So there the partner is an
 * option: solo, or with a partner. Every other service still requires one,
 * because the secretary cannot sign off on specialized work.
 *
 * Mirrored server-side by monitoring_secretary_may_work_solo() - the rule has to
 * hold in both places or the form and the API disagree about the same task.
 */
export function isPartnerAccountantOptional(serviceName) {
  return isProcessingService(serviceName);
}

export function getUserSpecializationIds(user) {
  const values = Array.isArray(user?.employee_specialization_type_ids)
    ? user.employee_specialization_type_ids
    : [user?.employee_specialization_type_id];

  return values
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);
}

export function getUserSpecializationNames(user) {
  const values = Array.isArray(user?.employee_specialization_type_names)
    ? user.employee_specialization_type_names
    : [user?.employee_specialization_type_name];

  return values
    .map((value) => normalizeServiceMatchKey(value))
    .filter(Boolean);
}

/**
 * Index the specialization catalogue, dropping the disabled entries.
 *
 * Two maps because a user row carries specialization ids *and* names, and
 * historical rows may carry only one of the two. Both maps point at the same
 * value objects, so a hit through either route is the same specialization.
 *
 * Was two useMemo blocks inside the admin page; the memoisation stays at the
 * call site, this is just the pure part.
 */
export function buildActiveSpecializationMaps(specializations) {
  const byId = new Map();
  (Array.isArray(specializations) ? specializations : []).forEach((specialization) => {
    if (specialization?.disabled) return;
    const specializationId = Number(specialization?.id);
    if (!Number.isFinite(specializationId) || specializationId <= 0) return;
    byId.set(specializationId, {
      name: String(specialization?.name || "").trim(),
      serviceKeys: (Array.isArray(specialization?.service_names) ? specialization.service_names : [])
        .map((value) => normalizeServiceMatchKey(value))
        .filter(Boolean),
    });
  });

  const byName = new Map();
  byId.forEach((value) => {
    const nameKey = normalizeServiceMatchKey(value?.name);
    if (nameKey) {
      byName.set(nameKey, value);
    }
  });

  return { byId, byName };
}

/**
 * Does this user hold an enabled specialization covering the service?
 *
 * The core rule, and the one both pages now use. A user with no enabled
 * specialization is not eligible for anything - including when no service has
 * been chosen yet, which is what keeps an unfiltered picker from listing staff
 * who cannot take the work.
 */
export function userMatchesEnabledService(user, serviceName, activeSpecializationById, activeSpecializationByName) {
  const serviceKey = normalizeServiceMatchKey(serviceName);
  const enabledSpecializations = [];

  getUserSpecializationIds(user).forEach((specializationId) => {
    const match = activeSpecializationById.get(specializationId);
    if (match) {
      enabledSpecializations.push(match);
    }
  });

  getUserSpecializationNames(user).forEach((specializationName) => {
    const match = activeSpecializationByName.get(specializationName);
    if (match) {
      enabledSpecializations.push(match);
    }
  });

  if (enabledSpecializations.length === 0) {
    return false;
  }

  if (!serviceKey) {
    return true;
  }

  return enabledSpecializations.some((specialization) => {
    // The configured mapping is authoritative. `specialization_type_list.php`
    // resolves `service_ids` from the specialization settings into the service
    // *labels*, so "Tax Filing Operations" arrives already carrying both
    // "Tax Filing - Non-VAT" and "Tax Filing - VAT" - the VAT split is handled
    // by configuration, not by string cleverness here.
    const serviceKeys = Array.isArray(specialization?.serviceKeys) ? specialization.serviceKeys : [];
    if (serviceKeys.length > 0) {
      return serviceKeys.includes(serviceKey);
    }

    // Reached only when a specialization is mapped to no services at all. Kept
    // exact on purpose: an administrator who mapped nothing should not have a
    // mapping guessed for them by name similarity.
    return normalizeServiceMatchKey(specialization?.name) === serviceKey;
  });
}

/**
 * The one entry point both task pages use.
 *
 * `allowSecretaries` is the single surviving role difference. The secretary
 * board lets a secretary take any task without holding a matching
 * specialization; the admin board does not. It is a flag rather than a second
 * function so that the exception is visible at the call site and cannot drift
 * into meaning something else.
 *
 * @param {object}  user
 * @param {string}  serviceName
 * @param {{byId: Map, byName: Map}} maps  from buildActiveSpecializationMaps
 */
export function canUserBeAssignedService(user, serviceName, maps, { allowSecretaries = false } = {}) {
  if (allowSecretaries && isSecretaryUser(user)) {
    return true;
  }

  return userMatchesEnabledService(user, serviceName, maps?.byId ?? new Map(), maps?.byName ?? new Map());
}
