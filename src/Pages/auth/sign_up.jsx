import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { appLogo } from "../../assets/branding";
import PasswordRequirementsPanel from "../../components/auth/PasswordRequirementsPanel";
import AddressFields from "../../components/SignUpForm/AddressFields";
import InputField from "../../components/UI/InputField";
import {
  api,
  checkRegistrationEmailAvailability,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_SYSTEM_CONFIGURATION,
  fetchPublicSystemConfiguration,
  fetchSecuritySettings,
} from "../../services/api";
import { useAddress } from "../../hooks/useAddress";
import { validatePasswordValue } from "../../utils/passwordValidation";
import { isValidEmail } from "../../utils/helpers";
import {
  getFirstFieldError,
  getMaxBirthDateValue,
  getMinBirthDateValue,
  hasFieldErrors,
  validateDateOfBirth,
  validateEmail,
  validatePersonNameField,
  validatePhoneNumberField,
  validateSchemaField,
  validateStreetAddress,
  validateTinNumber,
  validateTradeName,
  validateWithSchema,
} from "../../utils/field_validation";
import { normalizeMiddleNameOrNull, normalizePersonName } from "../../utils/person_name";
import { useTheme } from "../../context/ThemeContext";
import { showInfoToast, useErrorToastState } from "../../utils/feedback";

import { EyeIcon, EyeOffIcon } from "../../components/UI/icons";

const FALLBACK_BUSINESS_TYPES = [
  { id: 1, name: "Sole Proprietor" },
  { id: 2, name: "Partnership" },
  { id: 3, name: "Corporation" },
];

const FALLBACK_CIVIL_STATUS_TYPES = [
  { id: 1, name: "Single" },
  { id: 2, name: "Married" },
  { id: 3, name: "Widowed" },
  { id: 4, name: "Separated" },
  { id: 5, name: "Divorced" },
  { id: 6, name: "Annulled" },
];

const FALLBACK_DOCUMENT_TYPES = [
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
const SIGNUP_DOCUMENT_ORDER = [
  "valid_id",
  "birth_certificate",
  "psa_birth_certificate",
  "marriage_contract",
  "business_permit",
  "dti",
  "sec",
  "bir",
  "philhealth",
  "pag_ibig",
  "sss",
];
const SIGNUP_DOCUMENT_ORDER_INDEX = new Map(
  SIGNUP_DOCUMENT_ORDER.map((key, index) => [key, index])
);

const REQUIRED_SIGNUP_DOCUMENT_KEYS = new Set([
  "valid_id",
  "validid",
  "birth_certificate",
  "psa_birth_certificate",
  "psa_birthcert",
  "psa_birth_cert",
  "birth_cert",
  "birthcert",
  "birth_certificate_psa",
]);

const DUPLICATE_EMAIL_MESSAGE =
  "This email already has an account. Please use a different email or login instead.";
const EMAIL_CHECK_DEBOUNCE_MS = 400;

/**
 * Per-field rules for the sign-up form. Keys match the input `name`
 * attributes so a single `onBlur` handler can look up the right rule.
 */
const SIGNUP_FIELD_SCHEMA = {
  first_name: (value) => validatePersonNameField(value, { required: true, label: "First name" }),
  middle_name: (value) => validatePersonNameField(value, { label: "Middle name" }),
  last_name: (value) => validatePersonNameField(value, { required: true, label: "Last name" }),
  email: (value) => validateEmail(value, { required: true, label: "Email" }),
  phone: (value) => validatePhoneNumberField(value, { label: "Phone number" }),
  date_of_birth: (value) => validateDateOfBirth(value, { label: "Date of birth", subject: "You" }),
  tin_no: (value) => validateTinNumber(value, { label: "TIN" }),
  street: (value) => validateStreetAddress(value, { required: true, label: "Street address" }),
  trade_name: (value) => validateTradeName(value, { label: "Trade name" }),
  email_address: (value) => validateEmail(value, { label: "Business email" }),
  tin_number: (value) => validateTinNumber(value, { label: "Business TIN" }),
  contact_number: (value) => validatePhoneNumberField(value, { label: "Business contact number" }),
};

const SIGNUP_FIELD_ORDER = Object.keys(SIGNUP_FIELD_SCHEMA);

function toSignupValidationValues(form) {
  return {
    first_name: form?.first_name,
    middle_name: form?.middle_name,
    last_name: form?.last_name,
    email: form?.email,
    phone: form?.phone,
    date_of_birth: form?.date_of_birth,
    tin_no: form?.tin_no,
    street: form?.address?.street,
    trade_name: form?.business?.trade_name,
    email_address: form?.business?.email_address,
    tin_number: form?.business?.tin_number,
    contact_number: form?.business?.contact_number,
  };
}
const STEP_CHANGE_SUBMIT_GUARD_MS = 900;

const SIGNUP_STEPS = [
  {
    title: "Personal",
    heading: "Personal Information",
    description: "Provide your basic client details and account credentials.",
  },
  {
    title: "Business",
    heading: "Business Details",
    description: "Add the business information you want tracked in the system. This section is optional.",
  },
  {
    title: "Documents",
    heading: "Document Upload",
    description:
      "Upload the required documents to complete your registration. Marriage Contract, Business Permit, DTI, SEC, BIR, PhilHealth, Pag-IBIG, and SSS files can also be attached here when available, but they are optional.",
  },
];

function createEmptyForm() {
  return {
    first_name: "",
    middle_name: "",
    last_name: "",
    email: "",
    phone: "",
    date_of_birth: "",
    civil_status_type_id: "",
    address: {
      street: "",
      barangay: "",
      city: "",
      province: "",
      postalCode: "",
      country: "Philippines",
    },
    tin_no: "",
    user_password: "",
    confirm_password: "",
    agreement: false,
    business: {
      trade_name: "",
      business_type_id: "",
      business_address: "",
      business_province: "",
      business_city: "",
      business_barangay: "",
      business_postal_code: "",
      business_country: "Philippines",
      email_address: "",
      tin_number: "",
      contact_number: "",
      type_of_business: "",
    },
  };
}

function normalizeIdValue(value) {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function hasBusinessDetails(business) {
  return [
    business?.trade_name,
    business?.business_address,
    business?.business_barangay,
    business?.business_city,
    business?.business_province,
    business?.business_postal_code,
    business?.email_address,
    business?.tin_number,
    business?.contact_number,
    business?.business_type_id,
  ].some((value) => String(value ?? "").trim() !== "");
}

function formatDocumentTypeLabel(value) {
  const raw = normalizeDocumentKey(value);
  if (raw === "valid_id") return "Valid ID";
  if (raw === "birth_certificate" || raw === "psa_birth_certificate") return "PSA Birth Certificate";
  if (raw === "marriage_contract") return "Marriage Contract (if applicable)";
  if (raw === "business_permit") return "Business Permit";
  if (raw === "dti") return "DTI";
  if (raw === "sec") return "SEC";
  if (raw === "bir") return "BIR";
  if (raw === "philhealth") return "PhilHealth";
  if (raw === "pag_ibig") return "Pag-IBIG";
  if (raw === "sss") return "SSS";

  return raw
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function normalizeDocumentKey(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (raw === "psa_birthcertificate") return "psa_birth_certificate";
  if (raw === "pagibig") return "pag_ibig";
  return raw;
}

function compareSignupDocumentTypes(left, right) {
  const leftKey = normalizeDocumentKey(left?.name);
  const rightKey = normalizeDocumentKey(right?.name);
  const leftRank = SIGNUP_DOCUMENT_ORDER_INDEX.get(leftKey);
  const rightRank = SIGNUP_DOCUMENT_ORDER_INDEX.get(rightKey);

  if (leftRank !== undefined || rightRank !== undefined) {
    if (leftRank === undefined) return 1;
    if (rightRank === undefined) return -1;
    if (leftRank !== rightRank) return leftRank - rightRank;
  }

  const leftId = normalizeIdValue(left?.id) ?? Number.MAX_SAFE_INTEGER;
  const rightId = normalizeIdValue(right?.id) ?? Number.MAX_SAFE_INTEGER;
  if (leftId !== rightId) {
    return leftId - rightId;
  }

  return formatDocumentTypeLabel(left?.name || "").localeCompare(formatDocumentTypeLabel(right?.name || ""));
}

function isRequiredSignupDocument(documentType) {
  const key = normalizeDocumentKey(documentType?.name);
  if (!key) return false;
  if (REQUIRED_SIGNUP_DOCUMENT_KEYS.has(key)) return true;

  return key.includes("birth") && key.includes("cert");
}

function SectionPanel({ title, description, children, compact = false }) {
  return (
    <section className={`${compact ? "rounded-md p-3 sm:p-4" : "rounded-lg p-4 sm:p-5"} border border-slate-200 bg-white shadow-sm`}>
      <div className={`${compact ? "mb-3 gap-2 pb-3" : "mb-5 gap-3 pb-4"} flex flex-wrap items-start justify-between border-b border-slate-100`}>
        <div>
          <h2 className={compact ? "text-sm font-semibold text-slate-900" : "text-lg font-semibold text-slate-900"}>{title}</h2>
          <p className={compact ? "mt-0.5 text-[11px] leading-4 text-slate-600" : "mt-1 text-sm leading-6 text-slate-600"}>{description}</p>
        </div>
        <div className={`${compact ? "h-7 w-7" : "h-9 w-9"} hidden items-center justify-center rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100 sm:flex`}>
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={compact ? "h-4 w-4" : "h-5 w-5"}>
            <path d="M9 12l2 2 4-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.35" />
          </svg>
        </div>
      </div>
      {children}
    </section>
  );
}

function SelectField({ label, name, value, onChange, options, placeholder, required = false, compact = false }) {
  return (
    <div>
      <label htmlFor={name} className={compact ? "mb-1 block text-[11px] font-medium text-slate-700" : "mb-2 block text-sm font-medium text-slate-700"}>
        {label}
        {required ? <span className="ml-1 text-rose-500">*</span> : null}
      </label>
      <select
        id={name}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        className={`${compact ? "px-3 py-2 text-[11px]" : "px-4 py-3.5 text-sm"} w-full rounded-md border border-slate-300 bg-white text-slate-900 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15`}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.id} value={String(option.id)}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function DocumentUploadField({ document, selectedFile, onFileChange, required = false, compact = false }) {
  const inputRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const label = formatDocumentTypeLabel(document.name);

  /**
   * The step panels unmount when the user walks back to Personal or Business,
   * and a remounted `<input type="file">` always comes back empty - a file
   * input's `value` cannot be restored from markup. The File itself survives in
   * `documentFiles`, so push it back into the control through a DataTransfer
   * list. Without this the field reads "No file chosen" on return and, worse,
   * `required` blocks submit on a document that was already attached, so the
   * user has to pick the same photo again.
   */
  const syncNativeInput = useCallback((file) => {
    const input = inputRef.current;
    if (!input) return;

    if (!file) {
      input.value = "";
      return;
    }

    if (input.files?.[0] === file) return;
    if (typeof DataTransfer === "undefined") return;

    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
    } catch (_) {
      // Browsers that refuse an assignable `files` still keep the attachment in
      // state, and the summary below reports it.
    }
  }, []);

  useEffect(() => {
    syncNativeInput(selectedFile || null);
  }, [selectedFile, syncNativeInput]);

  useEffect(() => {
    if (
      !selectedFile ||
      !String(selectedFile.type || "").startsWith("image/") ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      setPreviewUrl("");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const handleInputChange = (event) => {
    const file = event.target.files?.[0] || null;

    // A dismissed picker must not drop what is already attached - "Remove" is
    // the only way to clear a field.
    if (!file && selectedFile) {
      syncNativeInput(selectedFile);
      return;
    }

    onFileChange(document.id, file);
  };

  return (
    <div className={`${compact ? "rounded-md p-3" : "rounded-lg p-4"} flex h-full min-w-0 flex-col border border-slate-200 bg-white shadow-sm`}>
      <label className={compact ? "mb-1 block text-[11px] font-medium text-slate-700" : "mb-2 block text-sm font-medium text-slate-700"} htmlFor={`document-${document.id}`}>
        {label}
        {required ? <span className="ml-1 text-rose-500">*</span> : <span className={compact ? "ml-2 text-[10px] font-medium text-slate-400" : "ml-2 text-xs font-medium text-slate-400"}>Optional</span>}
      </label>
      <input
        ref={inputRef}
        id={`document-${document.id}`}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.webp"
        onChange={handleInputChange}
        required={required && !selectedFile}
        className={`${compact ? "px-2.5 py-2 text-[11px] file:px-2.5 file:py-1.5 file:text-[10px]" : "px-3 py-2.5 text-sm file:px-3 file:py-2 file:text-xs"} block w-full min-w-0 rounded-md border border-slate-300 bg-white text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-100 file:font-semibold file:text-emerald-700`}
      />
      {selectedFile ? (
        <div className={`${compact ? "mt-2 gap-2" : "mt-3 gap-3"} flex items-center`}>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${label} preview`}
              className={`${compact ? "h-9 w-9" : "h-11 w-11"} shrink-0 rounded-md border border-slate-200 object-cover`}
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className={`${compact ? "text-[11px]" : "text-xs"} truncate font-medium text-slate-700`}>{selectedFile.name}</p>
            <p className={compact ? "text-[10px] text-emerald-600" : "text-[11px] text-emerald-600"}>Attached — kept when you switch steps</p>
          </div>
          <button
            type="button"
            onClick={() => onFileChange(document.id, null)}
            className={`${compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1 text-[11px]"} shrink-0 rounded-md border border-slate-300 bg-white font-semibold text-slate-600 transition hover:border-rose-300 hover:text-rose-600`}
          >
            Remove
          </button>
        </div>
      ) : (
        <p className={`${compact ? "mt-2 text-[11px]" : "mt-3 text-xs"} truncate text-slate-500`}>No file selected</p>
      )}
    </div>
  );
}

function SignUpStepper({ steps, activeIndex, onStepChange, compact = false }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3" aria-label="Registration steps">
      {steps.map((step, index) => {
        const active = index === activeIndex;
        const complete = index < activeIndex;

        return (
          <button
            key={step.title}
            type="button"
            onClick={() => onStepChange(index)}
            className={`${compact ? "gap-2 px-2.5 py-2" : "gap-3 px-3 py-3"} flex min-w-0 items-center rounded-md border text-left transition ${
              active
                ? "border-emerald-300 bg-emerald-50 text-emerald-900 shadow-sm"
                : complete
                  ? "border-emerald-200 bg-white text-slate-700 hover:bg-emerald-50"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span
              className={`${compact ? "h-6 w-6 text-[11px]" : "h-7 w-7 text-xs"} flex shrink-0 items-center justify-center rounded-md font-semibold ${
                active || complete ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {index + 1}
            </span>
            <span className="min-w-0">
              <span className={compact ? "block truncate text-[11px] font-semibold" : "block truncate text-sm font-semibold"}>{step.title}</span>
              {!compact ? <span className="block truncate text-xs text-slate-500">{step.description}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function buildPayload(form, businessTypes, addressParts, businessAddressParts) {
  const businessTypeId = normalizeIdValue(form.business.business_type_id);
  const civilStatusTypeId = normalizeIdValue(form.civil_status_type_id);
  const selectedBusinessType = businessTypes.find((option) => String(option.id) === String(businessTypeId ?? ""));
  const includesBusinessDetails = hasBusinessDetails(form.business);
  const provinceName = String(addressParts?.province || "").trim();
  const municipalityName = String(addressParts?.municipality || "").trim();
  const barangayName = String(addressParts?.barangay || "").trim();
  const postalCode = String(addressParts?.postalCode || "").trim();
  const businessProvinceName = String(businessAddressParts?.province || "").trim();
  const businessMunicipalityName = String(businessAddressParts?.municipality || "").trim();
  const businessBarangayName = String(businessAddressParts?.barangay || "").trim();
  const businessPostalCode = String(businessAddressParts?.postalCode || "").trim();

  return {
    first_name: normalizePersonName(form.first_name),
    middle_name: normalizeMiddleNameOrNull(form.middle_name),
    last_name: normalizePersonName(form.last_name),
    email: form.email.trim().toLowerCase(),
    phone: form.phone.trim() || null,
    date_of_birth: form.date_of_birth || null,
    civil_status_type_id: civilStatusTypeId,
    province: provinceName || null,
    municipality: municipalityName || null,
    barangay: barangayName || null,
    postal_code: postalCode || null,
    street_address: form.address.street.trim() || null,
    tin_no: form.tin_no.trim() || null,
    registration_source: "self_signup",
    approval_status: "Pending",
    user_password: form.user_password,
    business_details: includesBusinessDetails
      ? {
          trade_name: form.business.trade_name.trim(),
          business_type_id: businessTypeId,
          type_of_business: selectedBusinessType?.name || "",
          street_address: form.business.business_address.trim(),
          business_address: form.business.business_address.trim(),
          barangay: businessBarangayName || null,
          municipality: businessMunicipalityName || null,
          province: businessProvinceName || null,
          postal_code: businessPostalCode || null,
          email_address: form.business.email_address.trim() || null,
          tin_number: form.business.tin_number.trim() || null,
          contact_number: form.business.contact_number.trim() || null,
        }
      : undefined,
  };
}

export default function SignUpPage({ embedded = false, onClose }) {
  const navigate = useNavigate();
  const { isDarkMode } = useTheme();
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [form, setForm] = useState(createEmptyForm);
  const [securitySettings, setSecuritySettings] = useState(DEFAULT_SECURITY_SETTINGS);
  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIGURATION);
  const [businessTypes, setBusinessTypes] = useState(FALLBACK_BUSINESS_TYPES);
  const [civilStatusTypes, setCivilStatusTypes] = useState(FALLBACK_CIVIL_STATUS_TYPES);
  const [documentTypes, setDocumentTypes] = useState(FALLBACK_DOCUMENT_TYPES);
  const [documentFiles, setDocumentFiles] = useState({});
  const [createdClientId, setCreatedClientId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [, setError] = useErrorToastState("");
  const [emailError, setEmailError] = useErrorToastState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [checkingEmail, setCheckingEmail] = useState(false);
  const emailCheckRequestRef = useRef(0);
  const lastStepChangeAtRef = useRef(0);
  const finalSubmitRequestedRef = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const signupDocumentTypes = useMemo(
    () => (Array.isArray(documentTypes) ? [...documentTypes].sort(compareSignupDocumentTypes) : []),
    [documentTypes]
  );
  const requiredDocumentTypes = useMemo(
    () => signupDocumentTypes.filter(isRequiredSignupDocument),
    [signupDocumentTypes]
  );
  const requiredDocumentIds = useMemo(
    () => requiredDocumentTypes.map((document) => String(document.id)),
    [requiredDocumentTypes]
  );
  const requiredDocumentLabels = useMemo(
    () => requiredDocumentTypes.map((document) => formatDocumentTypeLabel(document.name)),
    [requiredDocumentTypes]
  );
  const handleAddressSelectionChange = useCallback((nextAddress) => {
    setForm((prev) => ({
      ...prev,
      address: nextAddress,
    }));
  }, []);

  const {
    provinceOptions,
    cityOptions,
    barangayOptions,
    selectedProvince,
    selectedCity,
    selectedBarangay,
    postalCode,
    handleProvinceChange,
    handleCityChange,
    handleBarangayChange,
    isCityDisabled,
    isBarangayDisabled,
  } = useAddress({
    value: form.address,
    onChange: handleAddressSelectionChange,
  });
  const provinceName = useMemo(
    () => selectedProvince?.name || selectedProvince?.province_name || form.address.province || "",
    [form.address.province, selectedProvince]
  );
  const municipalityName = useMemo(
    () => selectedCity?.name || selectedCity?.city_name || form.address.city || "",
    [form.address.city, selectedCity]
  );
  const barangayName = useMemo(
    () => selectedBarangay?.name || selectedBarangay?.brgy_name || form.address.barangay || "",
    [form.address.barangay, selectedBarangay]
  );
  const postalHelperText = form.address.city
    ? postalCode
      ? "Auto-filled based on your selected province and city."
      : "Postal code unavailable for the selected city."
    : "Auto-filled once a province and city are selected.";
  const companyName = String(systemConfig.companyName || DEFAULT_SYSTEM_CONFIGURATION.companyName).trim();
  const supportEmail = String(systemConfig.supportEmail || "").trim();
  const signupDisabledMessage = systemConfig.allowClientSelfSignup
    ? ""
    : `Client sign-up is currently unavailable.${supportEmail ? ` Please contact ${supportEmail}.` : ""}`;
  const activeStep = SIGNUP_STEPS[activeStepIndex] || SIGNUP_STEPS[0];
  const isFirstStep = activeStepIndex === 0;
  const isLastStep = activeStepIndex === SIGNUP_STEPS.length - 1;
  const gridClassName = embedded ? "grid gap-3 md:grid-cols-2" : "grid gap-5 md:grid-cols-2";
  const nestedSectionClassName = embedded ? "md:col-span-2 space-y-3" : "md:col-span-2 space-y-4";
  const passwordToggleClassName = embedded
    ? "rounded-md px-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
    : "rounded-lg px-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600";

  const goToStep = useCallback((index) => {
    finalSubmitRequestedRef.current = false;
    lastStepChangeAtRef.current = Date.now();
    setActiveStepIndex(Math.max(0, Math.min(SIGNUP_STEPS.length - 1, index)));
  }, []);

  const requestFinalSubmit = useCallback(() => {
    finalSubmitRequestedRef.current = true;
  }, []);

  useEffect(() => {
    let active = true;

    const fetchOptions = async () => {
      try {
        const res = await api.get("client_form_options.php");
        if (!active) return;

        setBusinessTypes(
          Array.isArray(res?.data?.business_types) && res.data.business_types.length
            ? res.data.business_types
            : FALLBACK_BUSINESS_TYPES
        );
        setCivilStatusTypes(
          Array.isArray(res?.data?.civil_status_types) && res.data.civil_status_types.length
            ? res.data.civil_status_types
            : FALLBACK_CIVIL_STATUS_TYPES
        );
        setDocumentTypes(
          Array.isArray(res?.data?.document_types) && res.data.document_types.length
            ? res.data.document_types
            : FALLBACK_DOCUMENT_TYPES
        );
      } catch (_) {
        if (!active) return;
        setBusinessTypes(FALLBACK_BUSINESS_TYPES);
        setCivilStatusTypes(FALLBACK_CIVIL_STATUS_TYPES);
        setDocumentTypes(FALLBACK_DOCUMENT_TYPES);
        showInfoToast("Live form options are unavailable right now. Default dropdown and document choices are being used.");
      }
    };

    fetchOptions();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadSecuritySettings = async () => {
      try {
        const response = await fetchSecuritySettings({ signal: controller.signal });
        if (!active) return;
        setSecuritySettings(response?.data?.settings || DEFAULT_SECURITY_SETTINGS);
      } catch (_) {
        if (!active) return;
        setSecuritySettings(DEFAULT_SECURITY_SETTINGS);
      }
    };

    loadSecuritySettings();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadSystemConfiguration = async () => {
      try {
        const response = await fetchPublicSystemConfiguration({ signal: controller.signal });
        if (!active) return;
        setSystemConfig(response?.data?.settings || DEFAULT_SYSTEM_CONFIGURATION);
      } catch (_) {
        if (!active) return;
        setSystemConfig(DEFAULT_SYSTEM_CONFIGURATION);
      }
    };

    loadSystemConfiguration();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const businessAddressValue = useMemo(
    () => ({
      street: form.business.business_address,
      barangay: form.business.business_barangay,
      city: form.business.business_city,
      province: form.business.business_province,
      postalCode: form.business.business_postal_code,
      country: form.business.business_country,
    }),
    [
      form.business.business_address,
      form.business.business_barangay,
      form.business.business_city,
      form.business.business_country,
      form.business.business_postal_code,
      form.business.business_province,
    ]
  );

  // Errors clear as soon as the user edits the field again, then re-appear on
  // blur if the value is still wrong.
  const clearFieldError = useCallback((name) => {
    setFieldErrors((prev) => (prev[name] ? { ...prev, [name]: "" } : prev));
  }, []);

  const handleFieldBlur = useCallback((event) => {
    const { name, value } = event.target;
    if (!name || !SIGNUP_FIELD_SCHEMA[name]) return;
    const message = validateSchemaField(SIGNUP_FIELD_SCHEMA, name, value);
    setFieldErrors((prev) => ({ ...prev, [name]: message }));
  }, []);

  const handleChange = useCallback((event) => {
    const { name, value, type, checked } = event.target;

    if (name === "email") {
      setEmailError("");
      setError((prev) => (prev === DUPLICATE_EMAIL_MESSAGE ? "" : prev));
    }

    clearFieldError(name);
    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  }, [clearFieldError, setEmailError, setError]);

  const handleBusinessChange = useCallback((event) => {
    const { name, value } = event.target;
    clearFieldError(name);
    setForm((prev) => ({
      ...prev,
      business: {
        ...prev.business,
        [name]: value,
      },
    }));
  }, [clearFieldError]);

  const handleBusinessLocationChange = useCallback((nextAddress) => {
    setForm((prev) => ({
      ...prev,
      business: {
        ...prev.business,
        business_address: nextAddress.street || "",
        business_barangay: nextAddress.barangay || "",
        business_city: nextAddress.city || "",
        business_province: nextAddress.province || "",
        business_postal_code: nextAddress.postalCode || "",
        business_country: nextAddress.country || prev.business.business_country || "Philippines",
      },
    }));
  }, []);

  // Second instance of the same hook that drives step 1, so the business address
  // is picked from the same dataset and stores the same province/city/barangay
  // codes. The names are resolved back out at submit time, below.
  const {
    provinceOptions: businessProvinceOptions,
    cityOptions: businessCityOptions,
    barangayOptions: businessBarangayOptions,
    selectedProvince: selectedBusinessProvince,
    selectedCity: selectedBusinessCity,
    selectedBarangay: selectedBusinessBarangay,
    postalCode: businessPostalCode,
    handleProvinceChange: handleBusinessProvinceChange,
    handleCityChange: handleBusinessCityChange,
    handleBarangayChange: handleBusinessBarangayChange,
    isCityDisabled: isBusinessCityDisabled,
    isBarangayDisabled: isBusinessBarangayDisabled,
  } = useAddress({
    value: businessAddressValue,
    onChange: handleBusinessLocationChange,
  });
  const businessProvinceName = useMemo(
    () =>
      selectedBusinessProvince?.name ||
      selectedBusinessProvince?.province_name ||
      form.business.business_province ||
      "",
    [form.business.business_province, selectedBusinessProvince]
  );
  const businessMunicipalityName = useMemo(
    () =>
      selectedBusinessCity?.name || selectedBusinessCity?.city_name || form.business.business_city || "",
    [form.business.business_city, selectedBusinessCity]
  );
  const businessBarangayName = useMemo(
    () =>
      selectedBusinessBarangay?.name ||
      selectedBusinessBarangay?.brgy_name ||
      form.business.business_barangay ||
      "",
    [form.business.business_barangay, selectedBusinessBarangay]
  );
  const businessPostalHelperText = form.business.business_city
    ? businessPostalCode
      ? "Auto-filled based on the selected province and city."
      : "Postal code unavailable for the selected city."
    : "Auto-filled once a province and city are selected.";

  const handleAddressChange = useCallback((event) => {
    const { name, value } = event.target;
    clearFieldError(name);
    setForm((prev) => ({
      ...prev,
      address: {
        ...prev.address,
        [name]: value,
      },
    }));
  }, [clearFieldError]);

  const handleDocumentFileChange = useCallback((documentId, file) => {
    setDocumentFiles((prev) => ({
      ...prev,
      [String(documentId)]: file || null,
    }));
  }, []);

  useEffect(() => {
    if (!systemConfig.allowClientSelfSignup) {
      emailCheckRequestRef.current += 1;
      setEmailError("");
      setCheckingEmail(false);
      return undefined;
    }

    const email = String(form.email || "").trim().toLowerCase();
    if (!email || !isValidEmail(email)) {
      emailCheckRequestRef.current += 1;
      setEmailError("");
      setCheckingEmail(false);
      return undefined;
    }

    const requestId = emailCheckRequestRef.current + 1;
    emailCheckRequestRef.current = requestId;
    const controller = new AbortController();
    setCheckingEmail(true);

    const timer = window.setTimeout(async () => {
      try {
        await checkRegistrationEmailAvailability(email, { signal: controller.signal });
        if (emailCheckRequestRef.current === requestId) {
          setEmailError("");
        }
      } catch (requestError) {
        if (controller.signal.aborted || emailCheckRequestRef.current !== requestId) {
          return;
        }

        const status = requestError?.response?.status;
        const message = requestError?.response?.data?.message || "";
        if (status === 409) {
          setEmailError(message || DUPLICATE_EMAIL_MESSAGE);
        } else {
          setEmailError(status === 422 && message ? message : "");
        }
      } finally {
        if (!controller.signal.aborted && emailCheckRequestRef.current === requestId) {
          setCheckingEmail(false);
        }
      }
    }, EMAIL_CHECK_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [form.email, setEmailError, systemConfig.allowClientSelfSignup]);

  const uploadClientDocuments = async (clientId) => {
    const uploads = signupDocumentTypes
      .map((document) => ({
        documentTypeId: document.id,
        label: formatDocumentTypeLabel(document.name),
        file: documentFiles[String(document.id)] || null,
      }))
      .filter((entry) => entry.file);

    if (!uploads.length) {
      return { failed: [], failedIds: [] };
    }

    const failed = [];
    const failedIds = [];

    for (const entry of uploads) {
      const formData = new FormData();
      formData.append("client_id", String(clientId));
      formData.append("document_type_id", String(entry.documentTypeId));
      formData.append("file", entry.file);

      try {
        const res = await api.post("client_upload_document.php", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        if (!res?.data?.success) {
          failed.push(`${entry.label}: ${res?.data?.message || "Upload failed."}`);
          failedIds.push(String(entry.documentTypeId));
        }
      } catch (uploadError) {
        failed.push(`${entry.label}: ${uploadError?.response?.data?.message || uploadError?.message || "Upload failed."}`);
        failedIds.push(String(entry.documentTypeId));
      }
    }

    return { failed, failedIds };
  };

  const checkEmailAvailability = async (rawEmail) => {
    const normalizedEmail = String(rawEmail || "").trim().toLowerCase();

    if (!normalizedEmail) {
      setEmailError("");
      return true;
    }

    if (!isValidEmail(normalizedEmail)) {
      return true;
    }

    try {
      setCheckingEmail(true);
      await checkRegistrationEmailAvailability(normalizedEmail);
      setEmailError("");
      return true;
    } catch (requestError) {
      const message = requestError?.response?.data?.message || "";
      if (requestError?.response?.status === 409) {
        setEmailError(message || DUPLICATE_EMAIL_MESSAGE);
        return false;
      }

      if (requestError?.response?.status === 422 && message) {
        setEmailError(message);
        throw requestError;
      }

      setEmailError("");
      throw requestError;
    } finally {
      setCheckingEmail(false);
    }
  };

  const validateForm = () => {
    const businessTypeId = normalizeIdValue(form.business.business_type_id);
    const hasSelectedBusinessType = businessTypes.some((option) => String(option.id) === String(businessTypeId ?? ""));

    // Field-level rules first, so the message the user sees below the input is
    // the same one that blocks submission.
    const schemaErrors = validateWithSchema(SIGNUP_FIELD_SCHEMA, toSignupValidationValues(form));
    setFieldErrors(schemaErrors);
    if (hasFieldErrors(schemaErrors)) {
      return getFirstFieldError(schemaErrors, SIGNUP_FIELD_ORDER);
    }

    if (checkingEmail) {
      return "Checking email availability. Please wait.";
    }

    if (emailError) {
      return emailError;
    }

    if (!form.user_password) {
      return "Password is required.";
    }

    const passwordValidationError = validatePasswordValue(form.user_password, {
      maxPasswordLength: securitySettings.maxPasswordLength,
    });
    if (passwordValidationError) {
      return passwordValidationError;
    }

    if (form.user_password !== form.confirm_password) {
      return "Password confirmation does not match.";
    }

    if (!form.address.province) {
      return "Select a province.";
    }

    if (!form.address.city) {
      return "Select a city or municipality.";
    }

    if (!form.address.barangay) {
      return "Select a barangay.";
    }

    if (!form.address.country.trim()) {
      return "Country is required.";
    }

    if (hasBusinessDetails(form.business) && !hasSelectedBusinessType) {
      return "Select a valid type of business.";
    }

    if (!requiredDocumentTypes.length) {
      return "Required document types are not configured. Please contact the administrator.";
    }

    const missingRequiredDocs = requiredDocumentTypes.filter(
      (document) => !documentFiles[String(document.id)]
    );
    if (missingRequiredDocs.length) {
      const labels = missingRequiredDocs.map((document) => formatDocumentTypeLabel(document.name));
      return `Please upload the required documents: ${labels.join(", ")}.`;
    }

    if (!form.agreement) {
      return "You must confirm the agreement before creating an account.";
    }

    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!isLastStep) {
      finalSubmitRequestedRef.current = false;
      goToStep(activeStepIndex + 1);
      return;
    }

    if (!finalSubmitRequestedRef.current || Date.now() - lastStepChangeAtRef.current < STEP_CHANGE_SUBMIT_GUARD_MS) {
      finalSubmitRequestedRef.current = false;
      return;
    }
    finalSubmitRequestedRef.current = false;

    if (!systemConfig.allowClientSelfSignup) {
      setError(signupDisabledMessage || "Client sign-up is currently unavailable.");
      return;
    }

    const validationMessage = validateForm();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    try {
      setSubmitting(true);

      if (createdClientId) {
        const uploadResult = await uploadClientDocuments(createdClientId);
        const failedRequiredLabels = requiredDocumentTypes
          .filter((document) => uploadResult.failedIds.includes(String(document.id)))
          .map((document) => formatDocumentTypeLabel(document.name));

        if (failedRequiredLabels.length) {
          setError(
            `Required documents failed to upload: ${failedRequiredLabels.join(", ")}. Please try again.`
          );
          return;
        }

        const flashMessage = uploadResult.failed.length
          ? `Documents uploaded. Some optional documents could not be uploaded: ${uploadResult.failed.join(" | ")}`
          : "Documents uploaded successfully. Your account is pending admin approval. Use your email address as your username once your registration is approved. After approval, only Processing will be available until your Business Permit is uploaded.";

        navigate("/login", {
          replace: true,
          state: {
            flashMessage,
            flashType: uploadResult.failed.length ? "warning" : "success",
          },
        });
        return;
      }

      const emailAvailable = await checkEmailAvailability(form.email);
      if (!emailAvailable) {
        setError(DUPLICATE_EMAIL_MESSAGE);
        return;
      }

      const payload = buildPayload(form, businessTypes, {
        province: provinceName,
        municipality: municipalityName,
        barangay: barangayName,
        postalCode,
      }, {
        province: businessProvinceName,
        municipality: businessMunicipalityName,
        barangay: businessBarangayName,
        postalCode: businessPostalCode,
      });
      const res = await api.post("client_create.php", payload);

      if (!res?.data?.success) {
        setError(res?.data?.message || "Unable to create account.");
        return;
      }

      const clientId = normalizeIdValue(res?.data?.client?.id);
      if (!clientId) {
        setError("Account created, but client reference was missing. Please contact the administrator.");
        return;
      }

      setCreatedClientId(clientId);
      const uploadResult = await uploadClientDocuments(clientId);
      const failedRequiredLabels = requiredDocumentTypes
        .filter((document) => uploadResult.failedIds.includes(String(document.id)))
        .map((document) => formatDocumentTypeLabel(document.name));

      if (failedRequiredLabels.length) {
        setError(
          `Account created, but required documents failed to upload: ${failedRequiredLabels.join(", ")}. Please try again.`
        );
        return;
      }

      const flashMessage = uploadResult.failed.length
        ? `Account created successfully. Your account is pending admin approval. Some optional documents could not be uploaded: ${uploadResult.failed.join(" | ")}`
        : "Account created successfully. Your account is pending admin approval. Use your email address as your username once your registration is approved. After approval, only Processing will be available until your Business Permit is uploaded.";

      if (embedded) {
        onClose?.();
      }

      navigate("/login", {
        replace: true,
        state: {
          flashMessage,
          flashType: uploadResult.failed.length ? "warning" : "success",
        },
      });
    } catch (requestError) {
      const message = requestError?.response?.data?.message || requestError?.message || "Request failed.";
      if (requestError?.response?.status === 409 && message === DUPLICATE_EMAIL_MESSAGE) {
        setEmailError(message);
      }
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? "h-full bg-transparent"
          : `min-h-screen transition-colors duration-300 ${
              isDarkMode ? "bg-slate-950" : "bg-slate-50"
            }`
      }
    >
      <div
        className={
          embedded
            ? "flex h-full min-h-0 w-full"
            : "mx-auto flex min-h-screen max-w-6xl items-center justify-center px-4 py-8 sm:px-6 lg:px-8 lg:py-12"
        }
      >
        <div className={embedded ? "flex h-full min-h-0 w-full" : "w-full max-w-5xl"}>
          <div
            className={
              embedded
                ? "relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg bg-white"
                : "relative overflow-hidden rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:p-10"
            }
          >
            <div className={embedded ? "relative flex h-full min-h-0 w-full flex-col" : "relative mx-auto max-w-4xl"}>
              <div className={embedded ? "shrink-0 border-b border-slate-200/70 px-4 py-3 sm:px-5" : "border-b border-slate-200/70 pb-6"}>
                <div className={embedded ? "flex items-start justify-between gap-4" : "flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between"}>
                  <div className={embedded ? "min-w-0 flex-1" : "max-w-2xl"}>
                    <div className={embedded ? "flex items-center gap-2.5" : "flex items-center gap-3"}>
                      <img
                        src={appLogo}
                        alt={companyName}
                        className={embedded ? "h-9 w-9 rounded-md border border-emerald-100 bg-emerald-50 object-contain p-1" : "h-11 w-11 rounded-2xl border border-emerald-100 bg-emerald-50 object-contain p-1.5"}
                      />
                      <div>
                        <p className={embedded ? "text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-700" : "text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700"}>
                          Client Sign Up
                        </p>
                        <p className={embedded ? "truncate text-[11px] font-semibold text-slate-900" : "text-sm font-semibold text-slate-900"}>{companyName}</p>
                      </div>
                    </div>

                    <h1
                      id={embedded ? "signup-modal-title" : undefined}
                      className={embedded ? "mt-2.5 text-base font-semibold tracking-tight text-slate-900 sm:text-lg" : "mt-5 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl"}
                    >
                      Create your client account
                    </h1>
                    <p className={embedded ? "mt-1 max-w-2xl text-[11px] leading-4 text-slate-600" : "mt-3 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base"}>
                      {embedded
                        ? "Enter client details, optional business info, and required documents."
                        : "Fill in your personal information, add optional business details, and upload requirements so your requests can be tracked clearly."}
                    </p>

                    <div className={embedded ? "mt-2 flex flex-wrap gap-1.5 text-[10px] font-medium" : "mt-5 flex flex-wrap gap-2 text-xs font-medium"}>
                      <span className={embedded ? "rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700" : "rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700"}>Email becomes your username</span>
                      <span className={embedded ? "rounded-full bg-sky-50 px-2.5 py-1 text-sky-700" : "rounded-full bg-sky-50 px-3 py-1.5 text-sky-700"}>Business details optional</span>
                      {!embedded ? <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-600">Submit everything in one form</span> : null}
                    </div>
                  </div>

                  <div className={embedded ? "flex shrink-0" : "flex w-full flex-col gap-3 sm:max-w-xs lg:pt-1"}>
                    {embedded ? (
                      <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                      >
                        Close
                      </button>
                    ) : null}
                    {!embedded ? (
                      <Link
                        to="/"
                        className="inline-flex w-full items-center justify-center rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                      >
                        Back to Landing Page
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className={embedded ? "flex min-h-0 w-full flex-1 flex-col" : "mt-8 space-y-6"}>
                <div className={embedded ? "shrink-0 space-y-2 border-b border-slate-200/70 px-4 py-3 sm:px-5" : "space-y-3"}>
                  <SignUpStepper steps={SIGNUP_STEPS} activeIndex={activeStepIndex} onStepChange={goToStep} compact={embedded} />
                </div>

                <div className={embedded ? "min-h-0 w-full flex-1 overflow-y-scroll px-4 py-3 [scrollbar-gutter:stable] sm:px-5" : "space-y-6"}>
                  <AnimatePresence initial={false} mode="wait">
                    {activeStepIndex === 0 ? (
                      <motion.div
                        key="signup-personal"
                        className="w-full"
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -16 }}
                        transition={{ duration: 0.2 }}
                      >
              <SectionPanel
                title="Personal Information"
                description={embedded ? "Basic client and account details." : "Provide your basic client details and account credentials."}
                compact={embedded}
              >
                <div className={gridClassName}>
                  <InputField
                    label="First Name"
                    name="first_name"
                    value={form.first_name}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    required
                    maxLength={50}
                    autoComplete="given-name"
                    error={fieldErrors.first_name}
                    compact={embedded}
                  />
                  <InputField
                    label="Middle Name"
                    name="middle_name"
                    value={form.middle_name}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    maxLength={50}
                    autoComplete="additional-name"
                    error={fieldErrors.middle_name}
                    compact={embedded}
                  />
                  <InputField
                    label="Last Name"
                    name="last_name"
                    value={form.last_name}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    required
                    maxLength={50}
                    autoComplete="family-name"
                    error={fieldErrors.last_name}
                    compact={embedded}
                  />
                  <InputField
                    label="Email Address"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    error={fieldErrors.email || emailError}
                    helperText={checkingEmail ? "Checking email..." : ""}
                    compact={embedded}
                  />
                  <InputField
                    label="Password"
                    name="user_password"
                    type={showPassword ? "text" : "password"}
                    value={form.user_password}
                    onChange={handleChange}
                    required
                    autoComplete="new-password"
                    maxLength={securitySettings.maxPasswordLength}
                    compact={embedded}
                    rightAdornment={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className={passwordToggleClassName}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
                      </button>
                    }
                  />
                  <InputField
                    label="Confirm Password"
                    name="confirm_password"
                    type={showConfirmPassword ? "text" : "password"}
                    value={form.confirm_password}
                    onChange={handleChange}
                    required
                    autoComplete="new-password"
                    maxLength={securitySettings.maxPasswordLength}
                    compact={embedded}
                    rightAdornment={
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className={passwordToggleClassName}
                        aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      >
                        {showConfirmPassword ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
                      </button>
                    }
                  />
                  <div className="md:col-span-2 -mt-1">
                    <PasswordRequirementsPanel
                      password={form.user_password}
                      confirmPassword={form.confirm_password}
                      maxPasswordLength={securitySettings.maxPasswordLength}
                      showConfirmation
                      active={Boolean(form.user_password) || Boolean(form.confirm_password)}
                      compact={embedded}
                    />
                  </div>
                  <InputField
                    label="Phone Number"
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    inputMode="tel"
                    maxLength={20}
                    autoComplete="tel"
                    placeholder="09171234567"
                    error={fieldErrors.phone}
                    compact={embedded}
                  />
                  <InputField
                    label="Date of Birth"
                    name="date_of_birth"
                    type="date"
                    value={form.date_of_birth}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    min={getMinBirthDateValue()}
                    max={getMaxBirthDateValue()}
                    error={fieldErrors.date_of_birth}
                    helperText={fieldErrors.date_of_birth ? "" : "You must be at least 18 years old."}
                    compact={embedded}
                  />
                  <SelectField
                    label="Civil Status"
                    name="civil_status_type_id"
                    value={form.civil_status_type_id}
                    onChange={handleChange}
                    options={civilStatusTypes}
                    placeholder="Select civil status"
                    compact={embedded}
                  />
                  <InputField
                    label="TIN Number"
                    name="tin_no"
                    value={form.tin_no}
                    onChange={handleChange}
                    onBlur={handleFieldBlur}
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="Optional — e.g. 123-456-789-000"
                    error={fieldErrors.tin_no}
                    compact={embedded}
                  />
                  <div className={nestedSectionClassName}>
                    <div>
                      <h3 className={embedded ? "text-[11px] font-semibold text-slate-800" : "text-sm font-semibold text-slate-800"}>Address Details</h3>
                      <p className={embedded ? "mt-0.5 text-[10px] text-slate-500" : "mt-1 text-xs text-slate-500"}>
                        Select from the dropdowns.
                      </p>
                    </div>
                    <div className={gridClassName}>
                      <InputField
                        label="Street Address / House No."
                        name="street"
                        value={form.address.street}
                        onChange={handleAddressChange}
                        onBlur={handleFieldBlur}
                        maxLength={255}
                        placeholder="House no., street, subdivision"
                        autoComplete="address-line1"
                        required
                        error={fieldErrors.street}
                        containerClassName="md:col-span-2"
                        compact={embedded}
                      />
                      <AddressFields
                        provinceValue={form.address.province}
                        cityValue={form.address.city}
                        barangayValue={form.address.barangay}
                        provinces={provinceOptions}
                        cities={cityOptions}
                        barangays={barangayOptions}
                        onProvinceChange={handleProvinceChange}
                        onCityChange={handleCityChange}
                        onBarangayChange={handleBarangayChange}
                        cityDisabled={isCityDisabled}
                        barangayDisabled={isBarangayDisabled}
                        required
                        compact={embedded}
                      />
                      <InputField
                        label="Postal Code / ZIP Code"
                        name="postalCode"
                        value={postalCode}
                        readOnly
                        helperText={postalHelperText}
                        autoComplete="postal-code"
                        containerClassName="md:col-span-1"
                        compact={embedded}
                      />
                      <InputField
                        label="Country"
                        name="country"
                        value={form.address.country}
                        readOnly
                        helperText="Currently limited to Philippine addresses."
                        autoComplete="country-name"
                        containerClassName="md:col-span-2"
                        compact={embedded}
                      />
                    </div>
                  </div>
                </div>
              </SectionPanel>
                      </motion.div>
                    ) : null}

                    {activeStepIndex === 1 ? (
                      <motion.div
                        key="signup-business"
                        className="w-full"
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -16 }}
                        transition={{ duration: 0.2 }}
                      >
              <SectionPanel
                title="Business Details"
                description={embedded ? "Optional business information." : "Add the business information you want tracked in the system. This section is optional."}
                compact={embedded}
              >
                <div className={gridClassName}>
                  <InputField
                    label="Trade Name"
                    name="trade_name"
                    value={form.business.trade_name}
                    onChange={handleBusinessChange}
                    onBlur={handleFieldBlur}
                    maxLength={150}
                    error={fieldErrors.trade_name}
                    compact={embedded}
                  />
                  <SelectField
                    label="Type of Business"
                    name="business_type_id"
                    value={form.business.business_type_id}
                    onChange={handleBusinessChange}
                    options={businessTypes}
                    placeholder="Select business type"
                    compact={embedded}
                  />
                  <InputField
                    label="Business Email"
                    name="email_address"
                    type="email"
                    value={form.business.email_address}
                    onChange={handleBusinessChange}
                    onBlur={handleFieldBlur}
                    placeholder="business@example.com"
                    error={fieldErrors.email_address}
                    compact={embedded}
                  />
                  <InputField
                    label="Business TIN"
                    name="tin_number"
                    value={form.business.tin_number}
                    onChange={handleBusinessChange}
                    onBlur={handleFieldBlur}
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="123-456-789-000"
                    error={fieldErrors.tin_number}
                    compact={embedded}
                  />
                  <InputField
                    label="Business Contact Number"
                    name="contact_number"
                    value={form.business.contact_number}
                    onChange={handleBusinessChange}
                    onBlur={handleFieldBlur}
                    inputMode="tel"
                    maxLength={20}
                    placeholder="09171234567"
                    error={fieldErrors.contact_number}
                    compact={embedded}
                  />
                  <div className={nestedSectionClassName}>
                    <div>
                      <h3 className={embedded ? "text-[11px] font-semibold text-slate-800" : "text-sm font-semibold text-slate-800"}>Business Address Details</h3>
                      <p className={embedded ? "mt-0.5 text-[10px] text-slate-500" : "mt-1 text-xs text-slate-500"}>
                        Select from the dropdowns.
                      </p>
                    </div>
                    <div className={gridClassName}>
                      <InputField
                        label="Business Street Address / House No."
                        name="business_address"
                        value={form.business.business_address}
                        onChange={handleBusinessChange}
                        maxLength={255}
                        placeholder="House no., street, subdivision"
                        containerClassName="md:col-span-2"
                        compact={embedded}
                      />
                      <AddressFields
                        provinceValue={form.business.business_province}
                        cityValue={form.business.business_city}
                        barangayValue={form.business.business_barangay}
                        provinces={businessProvinceOptions}
                        cities={businessCityOptions}
                        barangays={businessBarangayOptions}
                        onProvinceChange={handleBusinessProvinceChange}
                        onCityChange={handleBusinessCityChange}
                        onBarangayChange={handleBusinessBarangayChange}
                        cityDisabled={isBusinessCityDisabled}
                        barangayDisabled={isBusinessBarangayDisabled}
                        compact={embedded}
                      />
                      <InputField
                        label="Postal Code / ZIP Code"
                        name="business_postal_code"
                        value={businessPostalCode}
                        readOnly
                        helperText={businessPostalHelperText}
                        containerClassName="md:col-span-1"
                        compact={embedded}
                      />
                      <InputField
                        label="Country"
                        name="business_country"
                        value={form.business.business_country}
                        readOnly
                        helperText="Currently limited to Philippine addresses."
                        containerClassName="md:col-span-2"
                        compact={embedded}
                      />
                    </div>
                  </div>
                </div>
              </SectionPanel>
                      </motion.div>
                    ) : null}

                    {activeStepIndex === 2 ? (
                      <motion.div
                        key="signup-documents"
                        className="w-full"
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -16 }}
                        transition={{ duration: 0.2 }}
                      >
              <SectionPanel
                title="Document Upload"
                description={embedded ? "Required files and optional attachments." : "Upload the required documents to complete your registration. Marriage Contract, Business Permit, DTI, SEC, BIR, PhilHealth, Pag-IBIG, and SSS files can also be attached here when available, but they are optional."}
                compact={embedded}
              >
                <div className={gridClassName}>
                  {signupDocumentTypes.map((document) => (
                    <DocumentUploadField
                      key={document.id}
                      document={document}
                      selectedFile={documentFiles[String(document.id)]}
                      onFileChange={handleDocumentFileChange}
                      required={requiredDocumentIds.includes(String(document.id))}
                      compact={embedded}
                    />
                  ))}
                </div>

                <p className={embedded ? "mt-3 text-[10px] leading-4 text-slate-500" : "mt-4 text-xs leading-5 text-slate-500"}>
                  Accepted file types: PDF, DOC, DOCX, XLS, XLSX, CSV, JPG, JPEG, PNG, GIF, and WEBP. Maximum file
                  size is 10MB per upload.
                </p>
                <p className={embedded ? "mt-1 text-[10px] leading-4 text-slate-500" : "mt-2 text-xs leading-5 text-slate-500"}>
                  Required: {requiredDocumentLabels.length ? requiredDocumentLabels.join(", ") : "PSA Birth Certificate, Valid ID"}.
                </p>
                <p className={embedded ? "mt-1 text-[10px] leading-4 text-slate-500" : "mt-2 text-xs leading-5 text-slate-500"}>
                  Optional: Marriage Contract (if applicable), Business Permit, DTI, SEC, BIR, PhilHealth, Pag-IBIG, and SSS.
                </p>
                <p className={embedded ? "mt-1 text-[10px] leading-4 text-slate-500" : "mt-2 text-xs leading-5 text-slate-500"}>
                  If you sign up without a Business Permit, Create Appointment will show only Processing until the admin uploads your permit and your business becomes registered.
                </p>

                <label className={`${embedded ? "mt-4 gap-2 rounded-md px-3 py-3 text-[11px]" : "mt-6 gap-3 rounded-2xl px-4 py-4 text-sm"} flex items-start border border-slate-200 bg-emerald-50/70 text-slate-700`}>
                  <input
                    type="checkbox"
                    name="agreement"
                    checked={form.agreement}
                    onChange={handleChange}
                    required
                    className={`${embedded ? "h-3.5 w-3.5" : "h-4 w-4"} mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500`}
                  />
                  <span>I confirm that all the information I have provided is accurate and complete.</span>
                </label>
              </SectionPanel>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>

                <div
                  className={
                    embedded
                      ? "shrink-0 border-t border-slate-200/70 px-4 py-3 sm:px-5"
                      : "mx-auto max-w-2xl space-y-4 pt-1"
                  }
                >
                  {!embedded ? (
                    <p className="text-center text-sm leading-6 text-slate-500">
                      By creating an account, you allow the system to track your client records, appointments, and service
                      requests.
                    </p>
                  ) : null}
                  <div className={embedded ? "flex items-center justify-between gap-3" : "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
                    <div className="min-w-0 text-center sm:text-left">
                      <p className={embedded ? "text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400" : "text-xs font-semibold uppercase tracking-[0.18em] text-slate-400"}>
                        Step {activeStepIndex + 1} of {SIGNUP_STEPS.length}
                      </p>
                      <p className={embedded ? "truncate text-[11px] font-semibold text-slate-700" : "truncate text-sm font-semibold text-slate-700"}>{activeStep.title}</p>
                    </div>
                    <div className={embedded ? "flex shrink-0 gap-2" : "flex flex-col gap-3 sm:flex-row"}>
                      <button
                        type="button"
                        onClick={() => goToStep(activeStepIndex - 1)}
                        disabled={isFirstStep || submitting || checkingEmail}
                        className={`${embedded ? "px-4 py-2 text-[11px]" : "px-5 py-3 text-sm"} inline-flex items-center justify-center rounded-md border border-slate-300 bg-white font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        Previous
                      </button>
                      {!isLastStep ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            goToStep(activeStepIndex + 1);
                          }}
                          disabled={submitting || checkingEmail || Boolean(emailError)}
                          className={`${embedded ? "px-5 py-2 text-[11px]" : "px-6 py-3 text-sm"} inline-flex items-center justify-center rounded-md bg-emerald-600 font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70`}
                        >
                          Next
                        </button>
                      ) : (
                        <button
                          type="submit"
                          onClick={requestFinalSubmit}
                          disabled={submitting || checkingEmail || Boolean(emailError) || !systemConfig.allowClientSelfSignup}
                          className={`${embedded ? "px-5 py-2 text-[11px]" : "px-6 py-3 text-sm"} inline-flex items-center justify-center rounded-md bg-emerald-600 font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70`}
                        >
                          {submitting
                            ? "Creating account..."
                            : checkingEmail
                              ? "Checking email..."
                              : systemConfig.allowClientSelfSignup
                                ? "Sign Up"
                                : "Sign-up Paused"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
            </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

