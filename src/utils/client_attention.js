function normalizeStatus(value) {
  return String(value || "").trim().toLowerCase();
}

function resolveClientKey(client) {
  return String(client?.id ?? client?.Client_ID ?? client?.client_id ?? "").trim();
}

function resolveApprovalStatus(client) {
  const approvalStatus = normalizeStatus(client?.approval_status);
  if (approvalStatus === "approved" || approvalStatus === "active") return "approved";
  if (approvalStatus === "rejected" || approvalStatus === "declined" || approvalStatus === "inactive") return "rejected";
  if (approvalStatus === "pending" || approvalStatus === "not started") return "pending";

  const statusText = normalizeStatus(client?.status);
  if (statusText === "active" || statusText === "approved") return "approved";
  if (statusText === "inactive" || statusText === "rejected" || statusText === "declined") return "rejected";
  if (statusText === "pending" || statusText === "not started") return "pending";

  const statusId = Number(client?.status_id ?? client?.statusId ?? 0);
  if (statusId === 1) return "approved";
  if (statusId === 2) return "rejected";

  return "pending";
}

function isPendingBusinessClient(client) {
  const documentStatus = normalizeStatus(client?.document_status);
  const businessStatus = normalizeStatus(client?.business_status || client?.business_status_name);
  const hasBusinessPermit = client?.has_business_permit;

  return (
    documentStatus === "pending" ||
    documentStatus === "unregistered" ||
    businessStatus === "pending" ||
    businessStatus === "unregistered" ||
    hasBusinessPermit === false ||
    hasBusinessPermit === 0 ||
    normalizeStatus(hasBusinessPermit) === "false" ||
    normalizeStatus(hasBusinessPermit) === "0"
  );
}

function countUniqueClients(list, predicate) {
  const seen = new Set();
  let total = 0;

  (Array.isArray(list) ? list : []).forEach((client) => {
    if (!client || !predicate(client)) return;

    const key = resolveClientKey(client);
    if (!key || seen.has(key)) return;
    seen.add(key);

    total += 1;
  });

  return total;
}

export function countPendingNewClientRegistrations(list) {
  return countUniqueClients(list, (client) => resolveApprovalStatus(client) === "pending");
}

export function countPendingClientProfiles(list) {
  return countUniqueClients(
    list,
    (client) => resolveApprovalStatus(client) === "approved" && isPendingBusinessClient(client)
  );
}

export function buildPendingNewClientRegistrationMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const clientLabel = normalizedCount === 1 ? "new registration" : "new registrations";
  return `You have ${normalizedCount} pending ${clientLabel} to review.`;
}

export function buildPendingClientProfileMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const clientLabel = normalizedCount === 1 ? "client profile" : "client profiles";
  return `You have ${normalizedCount} active ${clientLabel} still pending business completion.`;
}

export function buildClientManagementAttentionMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const itemLabel = normalizedCount === 1 ? "client item" : "client items";
  return `You have ${normalizedCount} pending ${itemLabel} across Client Management.`;
}
