import { buildBusinessAddress } from "../../utils/business_location";

// The permit checks live in their own module because the task-management pages
// use them too. Re-exported here so the client-management pages keep a single
// import.
export { hasMissingBusinessPermit, hasUploadedBusinessPermit } from "./business_permit_helpers";

// Helpers shared by the admin and secretary client management pages. Both pages
// render the same client directory with different permissions, and these
// functions were byte-identical copies in each. Extracted verbatim - no
// behaviour was changed - so the two pages cannot drift apart in this layer.

export function isValidEmailCandidate(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? "").trim());
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function normalizeTin(value) {
  return String(value || "").trim();
}

export function normalizeIdValue(value) {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function createEmptyForm() {
  return {
    first_name: "",
    middle_name: "",
    last_name: "",
    email: "",
    phone: "",
    date_of_birth: "",
    civil_status_type_id: "",
    province: "",
    municipality: "",
    postal_code: "",
    barangay: "",
    street_address: "",
    tin_no: "",
    status_id: "1",
    user_password: "",
    business: {
      trade_name: "",
      business_name: "",
      business_type_id: "",
      business_province: "",
      business_municipality: "",
      business_postal_code: "",
      business_barangay: "",
      business_street_address: "",
      email_address: "",
      tin_number: "",
      contact_number: "",
      type_of_business: "",
    },
  };
}

export function createEmptyBusinessAddress() {
  return {
    street: "",
    barangay: "",
    city: "",
    province: "",
    postalCode: "",
    country: "Philippines",
  };
}

export function getStatusPillClass(status) {
  const statusText = String(status || "-").toLowerCase();
  if (statusText === "active") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (statusText === "-") return "bg-slate-50 text-slate-600 border-slate-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export function getTradeName(client) {
  return String(client?.business_trade_name || client?.business_brand || client?.business?.trade_name || "").trim();
}

export function getBusinessLocation(client) {
  return buildBusinessAddress(client);
}

export function hasBusinessDetails(business) {
  return [
    business?.trade_name,
    business?.business_street_address,
    business?.business_barangay,
    business?.business_municipality,
    business?.business_province,
    business?.business_postal_code,
    business?.email_address,
    business?.tin_number,
    business?.contact_number,
    business?.business_type_id,
  ].some((value) => String(value ?? "").trim() !== "");
}

// There used to be a second, page-local implementation of this here. It was
// dropped in favour of the canonical one: `getDocumentSortKey` in
// document_management.js resolves every alias the local copy knew ("pagibig")
// plus two it did not ("validid", "psa_birth_certificate"), and normalises
// punctuation and spacing before matching. For the only values that reach this
// function - the ten rows of `document_type` and the FALLBACK_DOCUMENT_TYPES
// list below - the two produced identical output, which document_label_parity.test.js
// pins. Re-exported so the client-management pages keep a single import.
export { formatDocumentTypeLabel } from "../../utils/document_management";

export function buildBusinessTypeOptions(businessTypes, clients) {
  const ordered = [];
  const seen = new Set();
  const extras = [];
  const addOrdered = (value) => {
    const normalized = String(value || "").trim();
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) return;
    seen.add(key);
    ordered.push(normalized);
  };
  const addExtra = (value) => {
    const normalized = String(value || "").trim();
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) return;
    seen.add(key);
    extras.push(normalized);
  };

  businessTypes.forEach((option) => addOrdered(option?.name));
  clients.forEach((client) => addExtra(client?.business_type || client?.business?.business_name || ""));

  return ["All", ...ordered, ...extras.sort((a, b) => a.localeCompare(b))];
}

// Shared constants for the admin and secretary client-management pages. These
// were byte-identical copies in both files. PAGE_SIZE is scoped to this pair on
// purpose: the appointment pages happen to use the same value, but they are an
// unrelated screen and must stay free to change it independently.

export const PAGE_SIZE = 10;

export const EMAIL_CHECK_DEBOUNCE_MS = 400;

export const FALLBACK_BUSINESS_TYPES = [
  { id: 1, name: "Sole Proprietor" },
  { id: 2, name: "Partnership" },
  { id: 3, name: "Corporation" },
];

export const FALLBACK_CIVIL_STATUS_TYPES = [
  { id: 1, name: "Single" },
  { id: 2, name: "Married" },
  { id: 3, name: "Widowed" },
  { id: 4, name: "Separated" },
  { id: 5, name: "Divorced" },
  { id: 6, name: "Annulled" },
];

export const FALLBACK_DOCUMENT_TYPES = [
  { id: 1, name: "valid_id" },
  { id: 2, name: "birth_certificate" },
  { id: 3, name: "marriage_contract" },
  { id: 4, name: "business_permit" },
  { id: 5, name: "dti" },
  { id: 6, name: "sec" },
  { id: 7, name: "bir" },
  { id: 9, name: "philhealth" },
  { id: 10, name: "pag_ibig" },
  { id: 8, name: "sss" },
];

export const CLIENT_LIST_PARAMS = { exclude_unapproved_self_signup: 1 };
