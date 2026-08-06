/**
 * Escape hatch appended to every purpose checklist: ticking it reveals a free
 * text field so a client can describe a purpose the list does not cover.
 */
export const OTHER_PURPOSE_VALUE = "other";
export const MAX_OTHER_PURPOSE_LENGTH = 200;

const OTHER_PURPOSE_OPTION = { value: OTHER_PURPOSE_VALUE, label: "Others" };

const CONSULTATION_PURPOSE_OPTIONS = [
  { value: "service_inquiry", label: "Initial inquiry about the service" },
  { value: "requirements", label: "Requirements and documents needed" },
  { value: "pricing", label: "Pricing and service fee inquiry" },
  { value: "timeline", label: "Timeline and processing duration" },
  { value: "compliance_review", label: "Compliance status review" },
  { value: "penalties", label: "Penalties or open case concern" },
  { value: "registration_guidance", label: "Business registration guidance" },
  { value: "engagement_follow_up", label: "Follow-up on an existing engagement" },
];

// Ordered from the most specific service name to the most generic so the
// first alias match wins (e.g. "Tax Filing - Non-VAT" before "Tax Filing").
const SERVICE_PURPOSE_ITEMS = [
  {
    aliases: ["tax filing non vat", "non vat"],
    purposes: [
      { value: "percentage_tax", label: "Quarterly percentage tax (2551Q)" },
      { value: "income_tax_quarterly", label: "Quarterly income tax return (1701Q / 1702Q)" },
      { value: "income_tax_annual", label: "Annual income tax return (1701 / 1702)" },
      { value: "withholding_tax", label: "Withholding tax return (1601-C / 0619-E / 1601-EQ)" },
      { value: "annual_registration", label: "Annual registration fee (0605)" },
      { value: "bir_open_case", label: "BIR notice or open case assistance" },
      { value: "tax_computation", label: "Tax computation and deadline checking" },
    ],
  },
  {
    aliases: ["tax filing vat"],
    purposes: [
      { value: "vat_return", label: "Monthly / Quarterly VAT return (2550M / 2550Q)" },
      { value: "income_tax_quarterly", label: "Quarterly income tax return (1701Q / 1702Q)" },
      { value: "income_tax_annual", label: "Annual income tax return (1701 / 1702)" },
      { value: "withholding_tax", label: "Withholding tax return (1601-C / 0619-E / 1601-EQ)" },
      { value: "slsp", label: "Summary List of Sales and Purchases (SLSP)" },
      { value: "annual_registration", label: "Annual registration fee (0605)" },
      { value: "bir_open_case", label: "BIR notice or open case assistance" },
    ],
  },
  {
    aliases: ["tax filing", "tax"],
    purposes: [
      { value: "income_tax_annual", label: "Annual income tax return (1701 / 1702)" },
      { value: "income_tax_quarterly", label: "Quarterly income tax return (1701Q / 1702Q)" },
      { value: "vat_or_percentage", label: "VAT or percentage tax return" },
      { value: "withholding_tax", label: "Withholding tax return (1601-C / 0619-E / 1601-EQ)" },
      { value: "annual_registration", label: "Annual registration fee (0605)" },
      { value: "bir_open_case", label: "BIR notice or open case assistance" },
      { value: "tax_computation", label: "Tax computation and deadline checking" },
    ],
  },
  {
    aliases: ["auditing", "audit"],
    purposes: [
      { value: "annual_fs_audit", label: "Annual financial statements audit" },
      { value: "audited_fs_bir", label: "Audited FS for BIR filing" },
      { value: "audited_fs_sec", label: "Audited FS for SEC submission" },
      { value: "audited_fs_bank", label: "Audited FS for bank or loan requirement" },
      { value: "catch_up_audit", label: "Prior year / catch-up audit" },
      { value: "internal_control", label: "Internal control review" },
      { value: "audit_findings", label: "Discussion of audit findings" },
    ],
  },
  {
    aliases: ["book keeping", "bookkeeping", "booking"],
    purposes: [
      { value: "monthly_bookkeeping", label: "Monthly recording of books" },
      { value: "catch_up_bookkeeping", label: "Catch-up / backlog bookkeeping" },
      { value: "bank_reconciliation", label: "Bank reconciliation" },
      { value: "books_setup", label: "Setup / registration of books of accounts" },
      { value: "financial_statements", label: "Preparation of financial statements" },
      { value: "payroll_recording", label: "Payroll recording" },
      { value: "sales_expense_summary", label: "Sales and expense summary report" },
    ],
  },
  {
    aliases: ["processing", "process"],
    purposes: [
      { value: "new_registration", label: "New registration / application" },
      { value: "renewal", label: "Renewal of permit or registration" },
      { value: "amendment", label: "Amendment or update of business details" },
      { value: "additional_branch", label: "Additional branch or line of business" },
      { value: "closure", label: "Closure or retirement of business" },
      { value: "replacement", label: "Replacement of lost or damaged document" },
      { value: "follow_up", label: "Follow-up on a pending application" },
    ],
  },
];

function normalizePurposeServiceValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function isConsultationPurposeService(value) {
  return normalizePurposeServiceValue(value).startsWith("consult");
}

/** "Others" always sits at the end, after the service-specific suggestions. */
function withOtherPurposeOption(purposes) {
  return [...purposes, OTHER_PURPOSE_OPTION];
}

/**
 * Recommended "Notes / Purpose" checklist for the selected service.
 * Consultation requests get consultation-specific reasons regardless of the
 * topic being consulted; every other service is matched by name.
 */
export function getAppointmentPurposeOptions(service, consultationService = "") {
  if (isConsultationPurposeService(service)) {
    return withOtherPurposeOption(CONSULTATION_PURPOSE_OPTIONS);
  }

  const normalized = normalizePurposeServiceValue(service);
  if (!normalized) return [];

  const match = SERVICE_PURPOSE_ITEMS.find(({ aliases }) =>
    aliases.some((alias) => normalized === alias || normalized.includes(alias))
  );

  return match ? withOtherPurposeOption(match.purposes) : [];
}

/** True when the free-text "Others" purpose is among the ticked values. */
export function isOtherPurposeSelected(values) {
  return (
    Array.isArray(values) &&
    values.some((value) => String(value || "").trim() === OTHER_PURPOSE_VALUE)
  );
}

/** Keeps only values that exist in `options`, in the order the options declare. */
export function normalizePurposeSelection(values, options) {
  if (!Array.isArray(values) || !Array.isArray(options)) return [];

  const selected = new Set(
    values.map((value) => String(value || "").trim()).filter(Boolean)
  );

  return options
    .map((option) => option.value)
    .filter((value) => selected.has(value));
}

/**
 * Human-readable summary of the ticked purposes, e.g. "A; B; C".
 * A ticked "Others" is rendered as the text the client typed, falling back to
 * the plain label so the selection never vanishes from the summary.
 */
export function formatSelectedPurposes(values, options, otherPurposeText = "") {
  if (!Array.isArray(values) || !Array.isArray(options)) return "";

  const labels = new Map(options.map((option) => [option.value, option.label]));
  const customPurpose = String(otherPurposeText || "").trim();

  return normalizePurposeSelection(values, options)
    .map((value) => {
      if (value !== OTHER_PURPOSE_VALUE) {
        return labels.get(value);
      }

      return customPurpose ? `Others: ${customPurpose}` : labels.get(value);
    })
    .filter(Boolean)
    .join("; ");
}
