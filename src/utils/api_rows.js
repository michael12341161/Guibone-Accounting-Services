// List endpoints return their rows under a resource-specific key, but some also
// fall back to a generic `rows` wrapper or a bare array. These readers keep that
// tolerance in one place so callers never re-implement the same lookups.

function pickArray(...candidates) {
  return candidates.find(Array.isArray) ?? [];
}

export function getAppointmentRows(response) {
  return pickArray(response?.data?.appointments, response?.data?.rows, response?.data);
}

export function getClientRows(response) {
  return pickArray(response?.data?.clients, response?.data?.rows, response?.data);
}

export function getTaskRows(response) {
  return pickArray(response?.data?.tasks, response?.data?.rows, response?.data);
}

export function getSchedulingRows(response) {
  return pickArray(response?.data?.rows, response?.data?.scheduling, response?.data);
}
