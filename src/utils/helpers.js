export const ROLE_IDS = Object.freeze({
  ADMIN: 1,
  SECRETARY: 2,
  ACCOUNTANT: 3,
  CLIENT: 4,
});

const DISPLAY_LOCALE = "en-US";

const DEFAULT_DATE_OPTIONS = Object.freeze({
  year: "numeric",
  month: "short",
  day: "numeric",
});

const DEFAULT_DATE_TIME_OPTIONS = Object.freeze({
  ...DEFAULT_DATE_OPTIONS,
  hour: "numeric",
  minute: "2-digit",
});

function toTrimmedString(value) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).trim();
}

function normalizeRoleId(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const roleId = Number(value);
  return Number.isInteger(roleId) ? roleId : null;
}

function buildDate(year, monthIndex, day) {
  const date = new Date(year, monthIndex, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function hasExplicitTime(value) {
  if (value instanceof Date) {
    return true;
  }

  return /\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/i.test(toTrimmedString(value));
}

function buildDateTime(year, monthIndex, day, hour, minute, second = 0) {
  const date = buildDate(year, monthIndex, day);
  if (!date) {
    return null;
  }

  date.setHours(hour, minute, second, 0);
  return date;
}

function parseTimeDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const text = toTrimmedString(value);
  if (!text || text === "-") {
    return null;
  }

  const twelveHourParts = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (twelveHourParts) {
    let hour = Number(twelveHourParts[1]);
    const minute = Number(twelveHourParts[2]);
    const second = Number(twelveHourParts[3] || 0);
    const period = twelveHourParts[4].toLowerCase();

    if (hour < 1 || hour > 12 || minute > 59 || second > 59) {
      return null;
    }

    if (period === "pm" && hour < 12) hour += 12;
    if (period === "am" && hour === 12) hour = 0;

    return new Date(2000, 0, 1, hour, minute, second, 0);
  }

  const twentyFourHourParts = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (twentyFourHourParts) {
    const hour = Number(twentyFourHourParts[1]);
    const minute = Number(twentyFourHourParts[2]);
    const second = Number(twentyFourHourParts[3] || 0);

    if (hour > 23 || minute > 59 || second > 59) {
      return null;
    }

    return new Date(2000, 0, 1, hour, minute, second, 0);
  }

  return parseDate(text);
}

function formatDateLabel(date, options = DEFAULT_DATE_OPTIONS) {
  return date.toLocaleDateString(DISPLAY_LOCALE, options || DEFAULT_DATE_OPTIONS);
}

function formatTimeLabel(date) {
  return date
    .toLocaleTimeString(DISPLAY_LOCALE, {
      hour: "numeric",
      minute: "2-digit",
    })
    .toLowerCase();
}

export function isEmpty(value) {
  if (value === null || value === undefined) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.length === 0;
  }

  return toTrimmedString(value) === "";
}

export function isRequired(value) {
  return !isEmpty(value);
}

export function hasMinLength(value, minLength = 0) {
  return toTrimmedString(value).length >= minLength;
}

export function matchesPattern(value, pattern) {
  if (!(pattern instanceof RegExp)) {
    return false;
  }

  const text = toTrimmedString(value);
  if (!text) {
    return false;
  }

  const safePattern = new RegExp(pattern.source, pattern.flags.replace(/g/g, ""));
  return safePattern.test(text);
}

export function isValidEmail(value) {
  return matchesPattern(value, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
}

export function isValidPhoneNumber(value) {
  return matchesPattern(value, /^\+?[\d\s()-]{7,20}$/);
}

export function parseDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const text = toTrimmedString(value);
  if (!text || text === "-") {
    return null;
  }

  // Treat plain calendar dates as local dates so deadline-based features
  // stay aligned with the server date regardless of browser timezone.
  const isoDateParts = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateParts) {
    return buildDate(Number(isoDateParts[1]), Number(isoDateParts[2]) - 1, Number(isoDateParts[3]));
  }

  const slashDateParts = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashDateParts) {
    return buildDate(Number(slashDateParts[1]), Number(slashDateParts[2]) - 1, Number(slashDateParts[3]));
  }

  const isoDateTimeParts = text.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/
  );
  if (isoDateTimeParts) {
    return buildDateTime(
      Number(isoDateTimeParts[1]),
      Number(isoDateTimeParts[2]) - 1,
      Number(isoDateTimeParts[3]),
      Number(isoDateTimeParts[4]),
      Number(isoDateTimeParts[5]),
      Number(isoDateTimeParts[6] || 0)
    );
  }

  const normalizedDisplayText = text.replace(/\s+and\s+/i, " ");
  const nativeDate = new Date(normalizedDisplayText);
  if (!Number.isNaN(nativeDate.getTime())) {
    return nativeDate;
  }

  const parts = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!parts) {
    return null;
  }

  const first = Number(parts[1]);
  const second = Number(parts[2]);
  const year = Number(parts[3]);

  const candidates =
    first > 12
      ? [[year, second - 1, first]]
      : [
          [year, first - 1, second],
          [year, second - 1, first],
        ];

  for (const [candidateYear, monthIndex, day] of candidates) {
    const parsed = buildDate(candidateYear, monthIndex, day);
    if (parsed) {
      return parsed;
    }
  }

  return null;
}

export function isValidDate(value) {
  return !!parseDate(value);
}

export function formatDate(value, options = DEFAULT_DATE_OPTIONS, fallback = "-") {
  const date = parseDate(value);
  return date ? formatDateLabel(date, options) : fallback;
}

export function formatTime(value, fallback = "-") {
  const date = parseTimeDate(value);
  return date ? formatTimeLabel(date) : fallback;
}

export function formatDateTime(value, options = DEFAULT_DATE_TIME_OPTIONS, fallback = "-") {
  const date = parseDate(value);
  if (!date) {
    return fallback;
  }

  const dateLabel = formatDateLabel(date, DEFAULT_DATE_OPTIONS);
  return hasExplicitTime(value) ? `${dateLabel} and ${formatTimeLabel(date)}` : dateLabel;
}

const RELATIVE_MINUTE_MS = 60 * 1000;
const RELATIVE_HOUR_MS = 60 * RELATIVE_MINUTE_MS;
const RELATIVE_DAY_MS = 24 * RELATIVE_HOUR_MS;

const SHORT_DATE_OPTIONS = Object.freeze({
  month: "short",
  day: "numeric",
});

/**
 * An age for anything from the last day - "just now", "5 mins ago", "3 hrs ago"
 * - and the plain date ("Aug 6, 2026") for anything older. Recent entries are
 * read as "how long ago", while older ones only need to say which day.
 *
 * `now` is injectable so callers can tick it and tests can pin it.
 *
 * `omitCurrentYear` drops the year from same-year dates ("Aug 6"), for places
 * like chat where the year is noise. A different year still shows it, so an old
 * message can never be mistaken for a recent one.
 */
export function formatRelativeDateTime(
  value,
  now = Date.now(),
  fallback = "-",
  { omitCurrentYear = false } = {}
) {
  const date = parseDate(value);
  if (!date) {
    return fallback;
  }

  // Negative elapsed falls in here too: a browser clock a minute ahead of the
  // server must read as "just now", never as a time in the future.
  const elapsed = now - date.getTime();
  if (elapsed < RELATIVE_MINUTE_MS) {
    return "just now";
  }

  if (elapsed < RELATIVE_HOUR_MS) {
    const minutes = Math.floor(elapsed / RELATIVE_MINUTE_MS);
    return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
  }

  if (elapsed < RELATIVE_DAY_MS) {
    const hours = Math.floor(elapsed / RELATIVE_HOUR_MS);
    return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  }

  const isCurrentYear = date.getFullYear() === new Date(now).getFullYear();
  return formatDateLabel(
    date,
    omitCurrentYear && isCurrentYear ? SHORT_DATE_OPTIONS : DEFAULT_DATE_OPTIONS
  );
}

export function toIsoDate(value) {
  const date = parseDate(value);
  if (!date) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Today as `YYYY-MM-DD`, for the `min` of a date input.
 *
 * Local time via toIsoDate, not `toISOString`, which is UTC and hands a
 * Philippine user yesterday's date for most of the evening.
 */
export function getTodayDateValue() {
  return toIsoDate(new Date());
}

export function getUserRole(user) {
  return normalizeRoleId(user?.role_id ?? user?.role);
}

export function hasRole(user, expectedRoles) {
  const currentRole = getUserRole(user);
  if (currentRole === null) {
    return false;
  }

  const roles = Array.isArray(expectedRoles) ? expectedRoles : [expectedRoles];
  return roles
    .map(normalizeRoleId)
    .filter((roleId) => roleId !== null)
    .includes(currentRole);
}
