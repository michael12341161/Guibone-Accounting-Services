// Business permit checks shared by the admin and secretary client-management
// and task-management pages. These were four byte-identical copies; this is now
// the single definition. Extracted verbatim - no behaviour was changed.

export function hasUploadedBusinessPermit(client) {
  const value = client?.has_business_permit;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;

  const normalized = String(value ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "y"].includes(normalized);
}

export function hasMissingBusinessPermit(client) {
  return !hasUploadedBusinessPermit(client);
}
