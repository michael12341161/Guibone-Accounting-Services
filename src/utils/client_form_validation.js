/**
 * Validation schema shared by every client add/edit form (admin and secretary),
 * so the same bad input is rejected with the same wording everywhere.
 */
import {
  validateDateOfBirth,
  validateEmail,
  validatePersonNameField,
  validatePhoneNumberField,
  validatePostalCode,
  validateStreetAddress,
  validateTinNumber,
  validateTradeName,
  validateWithSchema,
} from "./field_validation";

export const CLIENT_FIELD_SCHEMA = {
  first_name: (value) => validatePersonNameField(value, { required: true, label: "First name" }),
  middle_name: (value) => validatePersonNameField(value, { label: "Middle name" }),
  last_name: (value) => validatePersonNameField(value, { required: true, label: "Last name" }),
  email: (value) => validateEmail(value, { required: true, label: "Email" }),
  phone: (value) => validatePhoneNumberField(value, { label: "Phone" }),
  date_of_birth: (value) => validateDateOfBirth(value, { label: "Birthday", subject: "A client" }),
  tin_no: (value) => validateTinNumber(value, { label: "TIN" }),
  street_address: (value) => validateStreetAddress(value, { label: "Street address" }),
  postal_code: (value) => validatePostalCode(value, { label: "Postal code" }),
  trade_name: (value) => validateTradeName(value, { label: "Trade name" }),
  email_address: (value) => validateEmail(value, { label: "Business email" }),
  tin_number: (value) => validateTinNumber(value, { label: "Business TIN" }),
  contact_number: (value) => validatePhoneNumberField(value, { label: "Contact number" }),
};

export const CLIENT_FIELD_ORDER = Object.keys(CLIENT_FIELD_SCHEMA);

/** Flattens the nested client form into the flat shape the schema expects. */
export function toClientValidationValues(values) {
  const business = values?.business || {};
  return {
    first_name: values?.first_name,
    middle_name: values?.middle_name,
    last_name: values?.last_name,
    email: values?.email,
    phone: values?.phone,
    date_of_birth: values?.date_of_birth,
    tin_no: values?.tin_no,
    street_address: values?.street_address,
    postal_code: values?.postal_code,
    trade_name: business.trade_name,
    email_address: business.email_address,
    tin_number: business.tin_number,
    contact_number: business.contact_number,
  };
}

export function validateClientValues(values) {
  return validateWithSchema(CLIENT_FIELD_SCHEMA, toClientValidationValues(values));
}

export const CLIENT_TIN_DUPLICATE_MESSAGE =
  "This TIN is already registered to another client. Please double-check the number.";

/* Field styling shared by both client forms. */
export const ADD_FIELD_BASE_CLASS =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30";
export const ADD_FIELD_ERROR_CLASS =
  "w-full rounded-lg border border-rose-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500/30";
export const EDIT_FIELD_BASE_CLASS =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30";
export const EDIT_FIELD_ERROR_CLASS =
  "w-full rounded-lg border border-rose-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500/30";
