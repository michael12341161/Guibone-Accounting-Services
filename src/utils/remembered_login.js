/**
 * Backs the "Remember me" checkbox on the login screen.
 *
 * Only the email address is kept, and only in localStorage so it survives a
 * browser restart. The password and the session itself are deliberately not
 * stored: signed-in state lives in sessionStorage and is bounded by the
 * server-side idle timeout from the security settings.
 */
const REMEMBERED_EMAIL_KEY = "monitoring:remembered-email";

export function readRememberedEmail() {
  try {
    return String(localStorage.getItem(REMEMBERED_EMAIL_KEY) || "").trim();
  } catch (_) {
    return "";
  }
}

export function saveRememberedEmail(email) {
  const normalizedEmail = String(email || "").trim();
  if (!normalizedEmail) {
    clearRememberedEmail();
    return;
  }

  try {
    localStorage.setItem(REMEMBERED_EMAIL_KEY, normalizedEmail);
  } catch (_) {}
}

export function clearRememberedEmail() {
  try {
    localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch (_) {}
}
