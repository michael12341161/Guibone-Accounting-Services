export function normalizeDashboardStatus(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function firstStatusValue(record, keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      return value;
    }
  }
  return "";
}

export function isDoneLikeStatus(value) {
  const status = normalizeDashboardStatus(value);
  return [
    "completed",
    "done",
    "declined",
    "reject",
    "rejected",
    "cancelled",
    "canceled",
  ].includes(status);
}

export function isActiveEmployeeRecord(user) {
  const statusId = Number(
    user?.employee_status_id ??
      user?.employment_status_id ??
      user?.Employment_status_id ??
      user?.status_id ??
      0
  );
  if (statusId === 3) return true;
  if (statusId === 4 || statusId === 5) return false;

  const status = normalizeDashboardStatus(
    firstStatusValue(user, [
      "employee_status",
      "employment_status_name",
      "employment_status",
      "status",
      "Status",
    ])
  );

  if (status === "active") return true;
  if (status === "inactive" || status === "resigned") return false;

  return true;
}

export function isActiveClientRecord(client) {
  const statusId = Number(client?.status_id ?? client?.Status_id ?? client?.client_status_id ?? 0);
  if (statusId === 1) return true;
  if (statusId === 2) return false;

  const approval = normalizeDashboardStatus(
    firstStatusValue(client, ["approval_status", "client_activity_status", "status", "Status"])
  );

  if (approval === "approved" || approval === "active") return true;
  if (
    approval === "inactive" ||
    approval === "rejected" ||
    approval === "reject" ||
    approval === "declined" ||
    approval === "cancelled" ||
    approval === "canceled"
  ) {
    return false;
  }

  return approval === "";
}

export function isOpenTaskRecord(task) {
  const status = firstStatusValue(task, ["status", "Status", "status_name", "Status_name"]);
  return !isDoneLikeStatus(status);
}

export function isOpenAppointmentRecord(appointment) {
  const status = firstStatusValue(appointment, [
    "status",
    "Status",
    "appointment_status",
    "Status_name",
    "status_name",
  ]);
  return !isDoneLikeStatus(status);
}

export function isSameDashboardDate(value, date = new Date()) {
  if (!value) return false;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getFullYear() === date.getFullYear() &&
    parsed.getMonth() === date.getMonth() &&
    parsed.getDate() === date.getDate()
  );
}
