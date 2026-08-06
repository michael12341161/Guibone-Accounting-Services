// Who an announcement is published to.
//
// Mirrors backend/api/announcement_audience_helpers.php. The server is what
// actually enforces this - announcement_list.php drops announcements the viewer
// is not part of, so a client never receives an employees-only one. What lives
// here is the vocabulary the editor needs, plus the same rule expressed once so
// a label never disagrees with what the server sent.

export const ANNOUNCEMENT_AUDIENCE = Object.freeze({
  ALL: "all",
  STAFF: "staff",
  CLIENTS: "clients",
});

// "Employees" means every role that is not Client, so a role created later
// through New Role counts as staff without this list needing an edit.
export const ANNOUNCEMENT_AUDIENCE_OPTIONS = Object.freeze([
  {
    value: ANNOUNCEMENT_AUDIENCE.ALL,
    label: "Everyone",
    hint: "Employees and clients both see this announcement.",
  },
  {
    value: ANNOUNCEMENT_AUDIENCE.STAFF,
    label: "Employees only",
    hint: "Admin, secretary and accountant see it. Clients do not.",
  },
  {
    value: ANNOUNCEMENT_AUDIENCE.CLIENTS,
    label: "Clients only",
    hint: "Clients see it. Employees still see it here so it stays editable.",
  },
]);

const CLIENT_ROLE_ID = 4;

export function normalizeAnnouncementAudience(value) {
  const normalized = String(value ?? "").trim().toLowerCase();

  // Anything unrecognised falls back to "Everyone". An audience nobody can read
  // must never be the result of a typo or an older row.
  return ANNOUNCEMENT_AUDIENCE_OPTIONS.some((option) => option.value === normalized)
    ? normalized
    : ANNOUNCEMENT_AUDIENCE.ALL;
}

export function getAnnouncementAudienceLabel(value) {
  const normalized = normalizeAnnouncementAudience(value);

  return (
    ANNOUNCEMENT_AUDIENCE_OPTIONS.find((option) => option.value === normalized)?.label || "Everyone"
  );
}

/**
 * Would this announcement reach a viewer with `roleId`?
 *
 * Admin and secretary receive every announcement from the server so they can
 * still edit one addressed to clients; this answers who it is *for*, which is
 * what the editor and the audience chip need to say.
 */
export function isAnnouncementForRole(audience, roleId) {
  const normalized = normalizeAnnouncementAudience(audience);
  if (normalized === ANNOUNCEMENT_AUDIENCE.ALL) {
    return true;
  }

  const role = Number(roleId);
  if (!Number.isInteger(role) || role <= 0) {
    return false;
  }

  return normalized === ANNOUNCEMENT_AUDIENCE.CLIENTS
    ? role === CLIENT_ROLE_ID
    : role !== CLIENT_ROLE_ID;
}
