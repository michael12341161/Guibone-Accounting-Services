// The read flag arrives from the backend as a boolean, a 0/1 number, or the
// string form of either, under one of three column spellings. Anything else
// (including a missing flag) counts as unread so the alert still surfaces.
export function isNotificationRead(notification) {
  const raw = notification?.is_read ?? notification?.isRead ?? notification?.read;
  if (raw === true || raw === 1 || raw === "1" || raw === "true") return true;
  if (raw === false || raw === 0 || raw === "0" || raw === "false") return false;
  return false;
}
