/**
 * Shared, field-level validation rules for every text field in the system.
 *
 * Each validator returns an empty string when the value is acceptable, or a
 * human-readable message that is rendered directly beneath the field (Gmail
 * style) instead of being pushed into a toast.
 *
 * Convention: a blank value is treated as valid unless `required` is passed,
 * so the same validator works for both optional and mandatory fields.
 */

export const DUPLICATE_EMAIL_MESSAGE =
  "This email already has an account. Please use a different email or login instead.";

export const MIN_AGE_YEARS = 18;
export const MAX_AGE_YEARS = 100;

function text(value) {
  return String(value ?? "").trim();
}

function digitsOnly(value) {
  return text(value).replace(/\D/g, "");
}

function requiredError(value, label) {
  return text(value) ? "" : `${label} is required.`;
}

/* -------------------------------------------------------------------------- */
/* Normalizers — strip formatting so values compare and store consistently.    */
/* -------------------------------------------------------------------------- */

export function normalizeEmailValue(value) {
  return text(value).toLowerCase();
}

export function normalizeDigits(value) {
  return digitsOnly(value);
}

/** `341234567 8` -> `34-1234567-8` */
export function formatSssNumber(value) {
  const digits = digitsOnly(value).slice(0, 10);
  if (digits.length <= 2) return digits;
  if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 9)}-${digits.slice(9)}`;
}

/** `123456789012` -> `1234-5678-9012` */
export function formatPagibigNumber(value) {
  const digits = digitsOnly(value).slice(0, 12);
  if (digits.length <= 4) return digits;
  if (digits.length <= 8) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

/** `123456789012` -> `12-345678901-2` */
export function formatPhilhealthNumber(value) {
  const digits = digitsOnly(value).slice(0, 12);
  if (digits.length <= 2) return digits;
  if (digits.length <= 11) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 11)}-${digits.slice(11)}`;
}

/** `123456789000` -> `123-456-789-000` */
export function formatTinNumber(value) {
  const digits = digitsOnly(value).slice(0, 12);
  const groups = [];
  for (let index = 0; index < digits.length; index += 3) {
    groups.push(digits.slice(index, index + 3));
  }
  return groups.join("-");
}

/** Accepts 09xx / +639xx / 639xx and returns the 11-digit local form. */
export function normalizePhoneNumber(value) {
  const raw = text(value).replace(/[^\d+]/g, "");
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.length === 12 && digits.startsWith("63")) return `0${digits.slice(2)}`;
  if (digits.length === 10 && digits.startsWith("9")) return `0${digits}`;
  return digits;
}

/* -------------------------------------------------------------------------- */
/* Dates and age                                                              */
/* -------------------------------------------------------------------------- */

export function parseCalendarDate(value) {
  const raw = text(value);
  if (!raw) return null;

  const isoParts = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoParts) {
    const year = Number(isoParts[1]);
    const monthIndex = Number(isoParts[2]) - 1;
    const day = Number(isoParts[3]);
    const date = new Date(year, monthIndex, day);
    const isRealDate =
      date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day;
    return isRealDate ? date : null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function calculateAge(value, referenceDate = new Date()) {
  const birthDate = parseCalendarDate(value);
  if (!birthDate) return null;

  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const monthDelta = referenceDate.getMonth() - birthDate.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && referenceDate.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age;
}

/** ISO date string for the latest birth date that still satisfies `minAge`. */
export function getMaxBirthDateValue(minAge = MIN_AGE_YEARS) {
  const today = new Date();
  const limit = new Date(today.getFullYear() - minAge, today.getMonth(), today.getDate());
  const month = String(limit.getMonth() + 1).padStart(2, "0");
  const day = String(limit.getDate()).padStart(2, "0");
  return `${limit.getFullYear()}-${month}-${day}`;
}

/** ISO date string for the earliest birth date that still satisfies `maxAge`. */
export function getMinBirthDateValue(maxAge = MAX_AGE_YEARS) {
  const today = new Date();
  const limit = new Date(today.getFullYear() - maxAge, today.getMonth(), today.getDate());
  const month = String(limit.getMonth() + 1).padStart(2, "0");
  const day = String(limit.getDate()).padStart(2, "0");
  return `${limit.getFullYear()}-${month}-${day}`;
}

/* -------------------------------------------------------------------------- */
/* Validators                                                                 */
/* -------------------------------------------------------------------------- */

export function validateEmail(value, { required = false, label = "Email" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/\s/.test(raw)) return `${label} cannot contain spaces.`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) {
    return `Enter a valid ${label.toLowerCase()} address (e.g. juan@example.com).`;
  }
  if (raw.length > 254) return `${label} is too long.`;
  if (/\.\./.test(raw) || raw.startsWith(".") || raw.includes("@.") || raw.includes(".@")) {
    return `Enter a valid ${label.toLowerCase()} address (e.g. juan@example.com).`;
  }
  return "";
}

export function validatePersonNameField(value, { required = false, label = "Name" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (raw.length < 2) return `${label} must be at least 2 characters.`;
  if (raw.length > 50) return `${label} must be 50 characters or fewer.`;
  if (!/^[A-Za-zÀ-ÿÑñ.'\- ]+$/.test(raw)) {
    return `${label} can only contain letters, spaces, hyphens, apostrophes, and periods.`;
  }
  if (!/[A-Za-zÀ-ÿÑñ]/.test(raw)) return `${label} must contain letters.`;
  return "";
}

export function validateUsername(value, { required = false, label = "Username" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (raw.length < 4) return `${label} must be at least 4 characters.`;
  if (raw.length > 30) return `${label} must be 30 characters or fewer.`;
  if (!/^[A-Za-z0-9._]+$/.test(raw)) {
    return `${label} can only contain letters, numbers, dots, and underscores.`;
  }
  if (!/^[A-Za-z]/.test(raw)) return `${label} must start with a letter.`;
  return "";
}

export function validatePhoneNumberField(value, { required = false, label = "Phone number" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/[^\d+()\-\s]/.test(raw)) {
    return `${label} can only contain digits, spaces, and + ( ) - characters.`;
  }

  const normalized = normalizePhoneNumber(raw);
  if (/^09\d{9}$/.test(normalized)) return "";
  if (/^0[2-8]\d{7,8}$/.test(normalized)) return "";

  return `Enter a valid ${label.toLowerCase()} (e.g. 09171234567 or +639171234567).`;
}

export function validateSssNumber(value, { required = false, label = "SSS number" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/[^\d\-\s]/.test(raw)) return `${label} can only contain digits and hyphens.`;

  const digits = digitsOnly(raw);
  if (digits.length !== 10) {
    return `Enter a valid ${label} — it must be 10 digits (e.g. 34-1234567-8).`;
  }
  if (/^0+$/.test(digits)) return `Enter a valid ${label}.`;
  return "";
}

export function validatePagibigNumber(value, { required = false, label = "Pag-IBIG number" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/[^\d\-\s]/.test(raw)) return `${label} can only contain digits and hyphens.`;

  const digits = digitsOnly(raw);
  if (digits.length !== 12) {
    return `Enter a valid ${label} — it must be 12 digits (e.g. 1234-5678-9012).`;
  }
  if (/^0+$/.test(digits)) return `Enter a valid ${label}.`;
  return "";
}

export function validatePhilhealthNumber(value, { required = false, label = "PhilHealth number" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/[^\d\-\s]/.test(raw)) return `${label} can only contain digits and hyphens.`;

  const digits = digitsOnly(raw);
  if (digits.length !== 12) {
    return `Enter a valid ${label} — it must be 12 digits (e.g. 12-345678901-2).`;
  }
  if (/^0+$/.test(digits)) return `Enter a valid ${label}.`;
  return "";
}

export function validateTinNumber(value, { required = false, label = "TIN" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (/[^\d\-\s]/.test(raw)) return `${label} can only contain digits and hyphens.`;

  const digits = digitsOnly(raw);
  if (digits.length !== 9 && digits.length !== 12) {
    return `Enter a valid ${label} — it must be 9 digits, or 12 with the branch code (e.g. 123-456-789-000).`;
  }
  if (/^0+$/.test(digits)) return `Enter a valid ${label}.`;
  return "";
}

export function validateDateOfBirth(
  value,
  {
    required = false,
    label = "Date of birth",
    minAge = MIN_AGE_YEARS,
    maxAge = MAX_AGE_YEARS,
    subject = "This person",
  } = {}
) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";

  const birthDate = parseCalendarDate(raw);
  if (!birthDate) return `Enter a valid ${label.toLowerCase()} (YYYY-MM-DD).`;

  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (birthDate > today) return `${label} cannot be in the future.`;

  const age = calculateAge(birthDate);
  if (age === null) return `Enter a valid ${label.toLowerCase()}.`;
  if (age < minAge) return `${subject} must be at least ${minAge} years old.`;
  if (age > maxAge) return `Enter a ${label.toLowerCase()} within the last ${maxAge} years.`;
  return "";
}

export function validateAge(
  value,
  { required = false, label = "Age", minAge = MIN_AGE_YEARS, maxAge = MAX_AGE_YEARS } = {}
) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (!/^\d{1,3}$/.test(raw)) return `${label} must be a whole number.`;

  const parsed = Number(raw);
  if (parsed < minAge || parsed > maxAge) {
    return `${label} must be between ${minAge} and ${maxAge}.`;
  }
  return "";
}

export function validatePostalCode(value, { required = false, label = "Postal code" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (!/^\d{4}$/.test(raw)) return `Enter a valid 4-digit ${label.toLowerCase()} (e.g. 1000).`;
  return "";
}

export function validateStreetAddress(value, { required = false, label = "Street address" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (raw.length < 3) return `${label} must be at least 3 characters.`;
  if (raw.length > 255) return `${label} must be 255 characters or fewer.`;
  return "";
}

export function validateTradeName(value, { required = false, label = "Trade name" } = {}) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (raw.length < 2) return `${label} must be at least 2 characters.`;
  if (raw.length > 150) return `${label} must be 150 characters or fewer.`;
  if (!/^[A-Za-z0-9À-ÿÑñ.,'&()\-+/ ]+$/.test(raw)) {
    return `${label} contains characters that are not allowed.`;
  }
  return "";
}

export function validateAmount(
  value,
  { required = false, label = "Amount", min = 0, max = 999999999.99, allowZero = false } = {}
) {
  const raw = text(value).replace(/,/g, "");
  if (!raw) return required ? requiredError(raw, label) : "";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return `${label} must be a number with up to 2 decimal places.`;
  }

  const parsed = Number(raw);
  if (!allowZero && parsed === 0) return `${label} must be greater than zero.`;
  if (parsed < min) return `${label} must be at least ${min}.`;
  if (parsed > max) return `${label} is too large.`;
  return "";
}

export function validateFreeText(
  value,
  { required = false, label = "This field", minLength = 0, maxLength = 1000 } = {}
) {
  const raw = text(value);
  if (!raw) return required ? requiredError(raw, label) : "";
  if (minLength && raw.length < minLength) return `${label} must be at least ${minLength} characters.`;
  if (raw.length > maxLength) return `${label} must be ${maxLength} characters or fewer.`;
  return "";
}

/* -------------------------------------------------------------------------- */
/* Duplicate helpers — the "already has an account" class of errors.           */
/* -------------------------------------------------------------------------- */

export function findDuplicateError(value, existingValues, message, normalize = normalizeEmailValue) {
  const target = normalize(value);
  if (!target) return "";
  const list = Array.isArray(existingValues) ? existingValues : [];
  return list.some((entry) => normalize(entry) === target) ? message : "";
}

export function validateUniqueEmail(value, existingEmails, options = {}) {
  const formatError = validateEmail(value, options);
  if (formatError) return formatError;
  return findDuplicateError(value, existingEmails, DUPLICATE_EMAIL_MESSAGE);
}

export function validateUniqueTin(value, existingTins, options = {}) {
  const formatError = validateTinNumber(value, options);
  if (formatError) return formatError;
  return findDuplicateError(
    value,
    existingTins,
    "This TIN is already registered to another record. Please double-check the number.",
    digitsOnly
  );
}

/* -------------------------------------------------------------------------- */
/* Form-level orchestration                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Runs a map of `{ fieldName: () => errorMessage }` and returns only the
 * entries that produced a message.
 */
export function collectFieldErrors(rules) {
  const errors = {};
  Object.entries(rules || {}).forEach(([field, rule]) => {
    const message = typeof rule === "function" ? rule() : rule;
    if (message) {
      errors[field] = message;
    }
  });
  return errors;
}

/**
 * Runs a `{ fieldName: (value, values) => errorMessage }` schema against a flat
 * value map and returns only the fields that failed.
 */
export function validateWithSchema(schema, values) {
  const errors = {};
  Object.entries(schema || {}).forEach(([field, validator]) => {
    if (typeof validator !== "function") return;
    const message = validator(values?.[field], values);
    if (message) {
      errors[field] = message;
    }
  });
  return errors;
}

/** Validates a single field against a schema — used by `onBlur` handlers. */
export function validateSchemaField(schema, field, value, values) {
  const validator = schema?.[field];
  if (typeof validator !== "function") return "";
  return validator(value, values) || "";
}

export function hasFieldErrors(errors) {
  return Boolean(errors && Object.keys(errors).length > 0);
}

export function getFirstFieldError(errors, fieldOrder = []) {
  if (!hasFieldErrors(errors)) return "";
  for (const field of fieldOrder) {
    if (errors[field]) return errors[field];
  }
  return Object.values(errors)[0] || "";
}
