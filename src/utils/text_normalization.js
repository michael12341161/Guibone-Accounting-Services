const UTF8_MOJIBAKE_PATTERN = /(?:\u00c3.|\u00c2.|\u00e2.|\u00c3|\u00c2|\u00e2)/;

// Escapes text destined for an innerHTML/SweetAlert template.
export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function repairUtf8Mojibake(value) {
  const text = String(value ?? "");

  if (!text || !UTF8_MOJIBAKE_PATTERN.test(text)) {
    return text;
  }

  try {
    if (typeof TextDecoder === "function") {
      const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
  } catch (_) {
    // Fall back to percent-decoding below when utf-8 decoding fails.
  }

  try {
    return decodeURIComponent(
      text
        .split("")
        .map((char) => `%${(char.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")}`)
        .join("")
    );
  } catch (_) {
    return text;
  }
}
