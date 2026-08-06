import { joinPersonName } from "../../utils/person_name";
import { getClientId } from "../../utils/client_identity";

// Helpers shared by the admin "Accountant Task" page and the secretary "Task
// Management" page. The two pages were 92% identical; these functions were
// byte-identical copies in both. Extracted verbatim - no behaviour was changed.
//
// NOTE: `isProcessingService` is deliberately NOT extracted. It calls
// `normalizeServiceMatchKey`, which is defined locally in each page, so moving
// it would require moving that too and the two copies have not been verified
// identical. The picker/row React components are likewise left in place - those
// are the JSX layer, which needs page-level tests before it can be merged.

export function getClientDisplayName(client) {
  const fullName = joinPersonName([client?.first_name, client?.middle_name, client?.last_name]);
  const clientId = getClientId(client);
  return fullName || client?.email || (clientId ? `Client #${clientId}` : "Client");
}

export function getClientSecondaryLabel(client) {
  const clientId = getClientId(client);
  return String(
    client?.business_trade_name ||
      client?.email ||
      (clientId ? `Client ID: ${clientId}` : "")
  ).trim();
}

export function isActiveClient(client) {
  const statusText = String(client?.status || "").trim().toLowerCase();
  const statusId = Number(client?.status_id || 0);
  return statusText === "active" || statusId === 1;
}

export function getAccountantSpecialization(accountant) {
  const names = Array.isArray(accountant?.employee_specialization_type_names)
    ? accountant.employee_specialization_type_names.map((value) => String(value || "").trim()).filter(Boolean)
    : [];
  if (names.length > 0) {
    return names.join(", ");
  }
  return String(accountant?.employee_specialization_type_name || "").trim();
}

export function getUserRoleLabel(user) {
  return String(user?.role || "").trim();
}

export function getReadableUserRole(user) {
  const role = getUserRoleLabel(user).toLowerCase();
  if (role === "accountant") return "Accountant";
  if (role === "secretary") return "Secretary";
  return getUserRoleLabel(user) || "User";
}

export function isSecretaryUser(user) {
  return getUserRoleLabel(user).toLowerCase() === "secretary";
}

export function isAccountantUser(user) {
  return getUserRoleLabel(user).toLowerCase() === "accountant";
}

// Shared by the admin "Accountant Task" and secretary "Task Management" pages
// only. `cleanDescription` is identical in these two files but DIFFERENT in the
// work-update trio, which strips a different set of meta lines - so it belongs
// here, scoped to this pair, and not in task_step_helpers.js.

export const cleanDescription = (desc) => {
  const d = String(desc || "");
  return d
    .split(/\r?\n/)
    .filter((line) => {
      const l = line.trim();
      if (!l) return false;
      if (/^\[Progress\]\s*\d{0,3}\s*$/i.test(l)) return false;
      if (/^\[Priority\]\s*/i.test(l)) return false;
      if (/^\[Deadline\]\s*/i.test(l)) return false;
      if (/^\[CreatedAt\]\s*/i.test(l)) return false;
      if (/^\[Appointment_ID\]\s*/i.test(l)) return false;
      if (/^\[Done\]\s*$/i.test(l)) return false;
      if (/^\[Declined reason\]\s*/i.test(l)) return false;
      if (/^\[(?:SecretaryArchived|Archived)\]\s*/i.test(l)) return false;
      if (/^\[StepDone\]\s*/i.test(l)) return false;
      if (/^\[StepPending\]\s*/i.test(l)) return false;
      if (/^\[(?:StepCompletedAt|StepRemark|StepRemarkAt|StepReadAt|StepContinueAt|StepActivity)\s+\d+\]\s*/i.test(l)) return false;
      if (/^Step\s+\d+(?:\s*\((?:Owner|Accountant|Secretary)\))?\s*:/i.test(l)) return false;
      return true;
    })
    .join(" ")
    .trim();
};
