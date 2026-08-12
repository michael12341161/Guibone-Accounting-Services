/**
 * What the browser can honestly report about itself: device, browser, OS.
 *
 * The IP address and the location that goes with it are deliberately absent.
 * They used to be fetched here from a public geolocation API, which is a
 * cross-origin request and so worked only for as long as that provider felt
 * like answering with an Access-Control-Allow-Origin header - through a dev
 * tunnel or any origin it throttles, the browser blocks the response and the
 * login page logs a wall of CORS errors. The backend resolves both from the
 * connection it can actually see (backend/api/audit_logs_helper.php), which is
 * also the only version of those two fields a client cannot make up.
 */
import { UAParser } from "ua-parser-js";

function normalizeAuditText(value, maxLength) {
  const normalized = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

function toTitleCase(value) {
  const normalized = normalizeAuditText(value, 32);
  if (!normalized) {
    return null;
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function buildBrowserLabel(browser) {
  return normalizeAuditText([browser?.name, browser?.version].filter(Boolean).join(" "), 100);
}

function buildOsLabel(os) {
  return normalizeAuditText([os?.name, os?.version].filter(Boolean).join(" "), 100);
}

function buildDeviceLabel(device) {
  const descriptor = normalizeAuditText([device?.vendor, device?.model].filter(Boolean).join(" "), 100);
  const deviceType = toTitleCase(device?.type);

  if (descriptor && deviceType && !descriptor.toLowerCase().includes(deviceType.toLowerCase())) {
    return normalizeAuditText(`${descriptor} (${deviceType})`, 100);
  }
  if (descriptor) {
    return descriptor;
  }
  if (deviceType) {
    return deviceType;
  }

  return "Desktop";
}

function normalizeAuditContext(context) {
  return {
    device: normalizeAuditText(context?.device, 100),
    browser: normalizeAuditText(context?.browser, 100),
    os: normalizeAuditText(context?.os, 100),
  };
}

function isPromiseLike(value) {
  return !!value && typeof value.then === "function";
}

async function detectWindowsClientHintsOs() {
  try {
    const uaData =
      typeof navigator !== "undefined" && navigator && navigator.userAgentData ? navigator.userAgentData : null;
    if (!uaData || typeof uaData.getHighEntropyValues !== "function") {
      return null;
    }

    if (String(uaData.platform || "").toLowerCase() !== "windows") {
      return null;
    }

    const values = await uaData.getHighEntropyValues(["platformVersion"]);
    const majorPlatformVersion = Number.parseInt(String(values?.platformVersion || "").split(".")[0], 10);

    if (!Number.isFinite(majorPlatformVersion)) {
      return "Windows";
    }
    if (majorPlatformVersion >= 13) {
      return "Windows 11";
    }
    if (majorPlatformVersion > 0) {
      return "Windows 10";
    }

    return "Windows";
  } catch (_) {
    return null;
  }
}

async function resolveOsLabel(parser, result) {
  let osResult = result?.os;

  try {
    const parserOs = parser.getOS();
    if (parserOs && typeof parserOs.withClientHints === "function") {
      const hintedOs = parserOs.withClientHints();
      osResult = isPromiseLike(hintedOs) ? await hintedOs : hintedOs || osResult;
    }
  } catch (_) {}

  const hintedWindowsOs = await detectWindowsClientHintsOs();
  if (hintedWindowsOs) {
    return hintedWindowsOs;
  }

  return buildOsLabel(osResult);
}

/**
 * Resolving the OS goes through the client-hints API, which is asynchronous, so
 * the login page starts this on mount and awaits it again on submit. Memoising
 * the promise is what makes the second call free: none of these three values
 * change while the page is open.
 */
let pendingAuditContext = null;

async function buildAuditContext() {
  try {
    const parser = new UAParser();
    const result = parser.getResult();
    const osLabel = await resolveOsLabel(parser, result);

    return normalizeAuditContext({
      device: buildDeviceLabel(result?.device),
      browser: buildBrowserLabel(result?.browser),
      os: osLabel,
    });
  } catch (_) {
    // Never rejects. The login page starts this on mount without awaiting it,
    // so a rejection here would be an unhandled one - and an audit entry that
    // cannot name the browser is not a reason to interfere with signing in.
    return normalizeAuditContext({});
  }
}

export async function captureAuditContext() {
  if (!pendingAuditContext) {
    pendingAuditContext = buildAuditContext();
  }

  return pendingAuditContext;
}
