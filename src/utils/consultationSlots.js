const DEFAULT_SLOT_START_MINUTES = 8 * 60;
const DEFAULT_SLOT_END_MINUTES = 17 * 60;
const DEFAULT_SLOT_INTERVAL_MINUTES = 30;

function normalizeDateValue(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return "";
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

function normalizeTimeValue(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const normalized = /^\d{2}:\d{2}:\d{2}$/.test(raw) ? raw.slice(0, 5) : raw;
  const parts = normalized.match(/^(\d{2}):(\d{2})$/);
  if (!parts) return "";

  return Number(parts[1]) <= 23 && Number(parts[2]) <= 59 ? normalized : "";
}

// An unavailable entry carries this instead of a calendar date when the admin
// blocked the time on every date. Mirrors the backend helper.
export const CONSULTATION_BLOCK_ALL_DATES = "*";

function normalizeBlockDateValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw === CONSULTATION_BLOCK_ALL_DATES || raw.toLowerCase() === "all") {
    return CONSULTATION_BLOCK_ALL_DATES;
  }
  return normalizeDateValue(raw);
}

export function normalizeBlockedConsultationSlot(entry) {
  if (typeof entry === "string") {
    // A bare time blocks every date.
    const time = normalizeTimeValue(entry);
    return time ? { date: CONSULTATION_BLOCK_ALL_DATES, time } : null;
  }

  if (!entry || typeof entry !== "object") return null;

  const date = normalizeBlockDateValue(
    entry.date ?? entry.Date ?? CONSULTATION_BLOCK_ALL_DATES
  );
  const time = normalizeTimeValue(entry.time ?? entry.Time ?? entry.value);
  if (!date || !time) return null;

  return { date, time };
}

export function normalizeBlockedConsultationSlots(input) {
  const source = Array.isArray(input) ? input : [];
  const seen = new Set();

  return source
    .map(normalizeBlockedConsultationSlot)
    .filter(Boolean)
    .filter((entry) => {
      const key = `${entry.date}|${entry.time}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) || left.time.localeCompare(right.time)
    );
}

// Times the admin marked unavailable on the given date, including the ones
// blocked on every date. Without a usable date only the every-date blocks
// apply, since those hold no matter which date is picked later.
export function getBlockedConsultationTimesForDate(input, dateValue) {
  const date = normalizeDateValue(dateValue);

  return new Set(
    normalizeBlockedConsultationSlots(input)
      .filter(
        (entry) =>
          entry.date === CONSULTATION_BLOCK_ALL_DATES ||
          (date !== "" && entry.date === date)
      )
      .map((entry) => entry.time)
  );
}

export function isConsultationSlotBlocked(input, dateValue, timeValue) {
  const time = normalizeTimeValue(timeValue);
  if (!time) return false;

  return getBlockedConsultationTimesForDate(input, dateValue).has(time);
}

export function buildConsultationSlotKey(_dateValue, timeValue) {
  const time = normalizeTimeValue(timeValue);
  return time || "";
}

export function compareConsultationSlots(left, right) {
  const leftKey = buildConsultationSlotKey("", left?.time ?? left);
  const rightKey = buildConsultationSlotKey("", right?.time ?? right);
  return leftKey.localeCompare(rightKey);
}

export function normalizeConsultationSlot(slot) {
  if (typeof slot === "string") {
    const time = normalizeTimeValue(slot);
    return time ? { time } : null;
  }

  if (!slot || typeof slot !== "object") return null;

  const time = normalizeTimeValue(slot.time ?? slot.Time ?? slot.value);
  if (!time) return null;

  return { time };
}

export function normalizeConsultationSlots(input) {
  const source = Array.isArray(input) ? input : [];
  const seen = new Set();

  return source
    .map(normalizeConsultationSlot)
    .filter(Boolean)
    .filter((slot) => {
      const key = buildConsultationSlotKey("", slot.time);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(compareConsultationSlots);
}

export function hasConfiguredConsultationSlots(input) {
  return normalizeConsultationSlots(input).length > 0;
}

export function getConfiguredConsultationTimesForDate(input, dateValue) {
  const date = normalizeDateValue(dateValue);
  if (!date) return [];

  return normalizeConsultationSlots(input).map((slot) => slot.time);
}

export function buildDefaultConsultationTimeSlots({
  startMinutes = DEFAULT_SLOT_START_MINUTES,
  endMinutes = DEFAULT_SLOT_END_MINUTES,
  intervalMinutes = DEFAULT_SLOT_INTERVAL_MINUTES,
} = {}) {
  const slots = [];

  for (
    let minutes = startMinutes;
    minutes < endMinutes;
    minutes += intervalMinutes
  ) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minute = String(minutes % 60).padStart(2, "0");
    slots.push(`${hour}:${minute}`);
  }

  return slots;
}

export const DEFAULT_CONSULTATION_TIME_SLOTS = Object.freeze(
  buildDefaultConsultationTimeSlots()
);

export function toConsultationTimeLabel(value) {
  const time = normalizeTimeValue(value);
  if (!time) return "";

  const [hourValue, minuteValue] = time.split(":");
  const hour = Number(hourValue);
  const suffix = hour >= 12 ? "pm" : "am";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minuteValue} ${suffix}`;
}
