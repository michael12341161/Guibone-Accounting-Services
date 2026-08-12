import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MapPin, UserX, Users } from "lucide-react";
import Swal from "sweetalert2";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import BusinessAddressMapSelector from "../../components/business/BusinessAddressMapSelector";
import AddressFields from "../../components/SignUpForm/AddressFields";
import BusinessLocationModal from "../../components/business/BusinessLocationModal";
import { Button, IconButton } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import { DataTable } from "../../components/UI/table";
import { Modal } from "../../components/UI/modal";
import DocumentPreviewModal from "../../components/documents/DocumentPreviewModal";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { useAuth } from "../../hooks/useAuth";
import { useAddress } from "../../hooks/useAddress";
import {
  api,
  checkRegistrationEmailAvailability,
  requestModuleAccess,
} from "../../services/api";
import {
  getClientFullName as fullName,
  normalizeMiddleName,
  normalizeMiddleNameOrNull,
  normalizePersonName,
} from "../../utils/person_name";
import { showConfirmDialog, showDangerConfirmDialog, showErrorToast, showSuccessToast, useErrorToastState } from "../../utils/feedback";
import { hasFeatureActionAccess } from "../../utils/module_permissions";
import { formatDate } from "../../utils/helpers";
import {
  DUPLICATE_EMAIL_MESSAGE,
  getFirstFieldError,
  getMaxBirthDateValue,
  getMinBirthDateValue,
  hasFieldErrors,
  validateSchemaField,
  validateWithSchema,
} from "../../utils/field_validation";
import {
  ADD_FIELD_BASE_CLASS,
  ADD_FIELD_ERROR_CLASS,
  CLIENT_FIELD_ORDER,
  CLIENT_FIELD_SCHEMA,
  CLIENT_TIN_DUPLICATE_MESSAGE,
  EDIT_FIELD_BASE_CLASS,
  EDIT_FIELD_ERROR_CLASS,
  validateClientValues,
} from "../../utils/client_form_validation";
import {
  isValidEmailCandidate,
  normalizeEmail,
  normalizeTin,
  normalizeIdValue,
  createEmptyForm,
  createEmptyBusinessAddress,
  getStatusPillClass,
  getTradeName,
  getBusinessLocation,
  hasMissingBusinessPermit,
  hasBusinessDetails,
  formatDocumentTypeLabel,
  buildBusinessTypeOptions,
  getClientStatusPageLabel,
  matchesClientStatusFilter,
  createEmptyAddressSelection,
  createAddressSelectionFromRecord,
} from "../shared/client_management_helpers";
import {
  CLIENT_LIST_PARAMS,
  EMAIL_CHECK_DEBOUNCE_MS,
  FALLBACK_BUSINESS_TYPES,
  FALLBACK_CIVIL_STATUS_TYPES,
  FALLBACK_DOCUMENT_TYPES,
  PAGE_SIZE,
} from "../shared/client_management_helpers";

function createEmptyAddAddress() {
  return {
    province: "",
    city: "",
    barangay: "",
    postalCode: "",
    country: "Philippines",
  };
}

function buildClientPayload(values, businessTypes, overrides = {}) {
  const businessTypeId = normalizeIdValue(values?.business?.business_type_id);
  const civilStatusTypeId = normalizeIdValue(values?.civil_status_type_id);
  const selectedBusinessType = businessTypes.find((option) => String(option.id) === String(businessTypeId ?? ""));
  const includesBusinessDetails = overrides.includeBusinessDetails ?? hasBusinessDetails(values?.business);
  const province = String(overrides.province ?? values?.province ?? "").trim();
  const municipality = String(overrides.municipality ?? values?.municipality ?? "").trim();
  const postalCode = String(overrides.postalCode ?? values?.postal_code ?? "").trim();
  const barangay = String(overrides.barangay ?? values?.barangay ?? "").trim();
  const businessProvince = String(overrides.businessProvince ?? values?.business?.business_province ?? "").trim();
  const businessMunicipality = String(overrides.businessMunicipality ?? values?.business?.business_municipality ?? "").trim();
  const businessPostalCode = String(overrides.businessPostalCode ?? values?.business?.business_postal_code ?? "").trim();
  const businessBarangay = String(overrides.businessBarangay ?? values?.business?.business_barangay ?? "").trim();

  return {
    first_name: normalizePersonName(values?.first_name),
    middle_name: normalizeMiddleNameOrNull(values?.middle_name),
    last_name: normalizePersonName(values?.last_name),
    email: values?.email || null,
    phone: values?.phone || null,
    date_of_birth: values?.date_of_birth || null,
    civil_status_type_id: civilStatusTypeId,
    province: province || null,
    municipality: municipality || null,
    postal_code: postalCode || null,
    barangay: barangay || null,
    street_address: values?.street_address || null,
    tin_no: values?.tin_no || null,
    status_id: normalizeIdValue(values?.status_id) || 1,
    user_password: values?.user_password || null,
    business_details:
      includesBusinessDetails
        ? {
            trade_name: values?.business?.trade_name || values?.business?.business_name || "",
            business_type_id: businessTypeId,
            type_of_business: selectedBusinessType?.name || "",
            street_address: values?.business?.business_street_address || "",
            barangay: businessBarangay || null,
            municipality: businessMunicipality || null,
            province: businessProvince || null,
            postal_code: businessPostalCode || null,
            email_address: values?.business?.email_address || null,
            tin_number: values?.business?.tin_number || null,
            contact_number: values?.business?.contact_number || null,
          }
        : undefined,
  };
}

function AddClientModal({
  open,
  onClose,
  onSubmit,
  loading,
  canUploadRequiredDocuments,
  documentTypes,
  businessTypes,
  civilStatusTypes,
}) {
  const [documentFiles, setDocumentFiles] = useState({});
  const [addAddress, setAddAddress] = useState(createEmptyAddAddress);
  const [businessAddress, setBusinessAddress] = useState(createEmptyBusinessAddress);
  const [emailValue, setEmailValue] = useState("");
  const [emailCheckError, setEmailCheckError] = useState("");
  const [emailChecking, setEmailChecking] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const emailCheckRequestRef = useRef(0);
  const {
    provinceOptions,
    cityOptions,
    barangayOptions,
    selectedProvince: addSelectedProvince,
    selectedCity: addSelectedCity,
    selectedBarangay: addSelectedBarangay,
    postalCode: addPostalCode,
    handleProvinceChange: handleAddProvinceChange,
    handleCityChange: handleAddCityChange,
    handleBarangayChange: handleAddBarangayChange,
    isCityDisabled: isAddCityDisabled,
    isBarangayDisabled: isAddBarangayDisabled,
  } = useAddress({
    value: addAddress,
    onChange: setAddAddress,
  });

  const addProvinceName = useMemo(
    () => addSelectedProvince?.name || addSelectedProvince?.province_name || "",
    [addSelectedProvince]
  );
  const addMunicipalityName = useMemo(
    () => addSelectedCity?.name || addSelectedCity?.city_name || "",
    [addSelectedCity]
  );
  const addBarangayName = useMemo(
    () => addSelectedBarangay?.name || addSelectedBarangay?.brgy_name || "",
    [addSelectedBarangay]
  );
  const addPostalHelperText = useMemo(
    () =>
      addAddress.city
        ? addPostalCode
          ? "Auto-filled based on the selected province and city."
          : "Postal code unavailable for the selected city."
        : "Auto-filled once a province and city are selected.",
    [addAddress.city, addPostalCode]
  );

  // The business address runs through the same hook as the client address above,
  // so both store province/city/barangay codes and both resolve to names on
  // submit. `businessAddress` keeps its own street and country untouched - the
  // hook only ever writes back the three codes and the postal code.
  const {
    provinceOptions: businessProvinceOptions,
    cityOptions: businessCityOptions,
    barangayOptions: businessBarangayOptions,
    selectedProvince: businessSelectedProvince,
    selectedCity: businessSelectedCity,
    selectedBarangay: businessSelectedBarangay,
    postalCode: businessPostalCode,
    handleProvinceChange: handleBusinessProvinceChange,
    handleCityChange: handleBusinessCityChange,
    handleBarangayChange: handleBusinessBarangayChange,
    isCityDisabled: isBusinessCityDisabled,
    isBarangayDisabled: isBusinessBarangayDisabled,
  } = useAddress({
    value: businessAddress,
    onChange: setBusinessAddress,
  });

  const businessProvinceName = useMemo(
    () => businessSelectedProvince?.name || businessSelectedProvince?.province_name || "",
    [businessSelectedProvince]
  );
  const businessMunicipalityName = useMemo(
    () => businessSelectedCity?.name || businessSelectedCity?.city_name || "",
    [businessSelectedCity]
  );
  const businessBarangayName = useMemo(
    () => businessSelectedBarangay?.name || businessSelectedBarangay?.brgy_name || "",
    [businessSelectedBarangay]
  );
  const businessPostalHelperText = useMemo(
    () =>
      businessAddress.city
        ? businessPostalCode
          ? "Auto-filled based on the selected province and city."
          : "Postal code unavailable for the selected city."
        : "Auto-filled once a province and city are selected.",
    [businessAddress.city, businessPostalCode]
  );

  const handleBusinessStreetChange = useCallback((event) => {
    const { value } = event.target;
    setBusinessAddress((prev) => ({ ...prev, street: value }));
  }, []);

  useEffect(() => {
    if (open) {
      return;
    }

    setDocumentFiles({});
    setAddAddress(createEmptyAddAddress());
    setBusinessAddress(createEmptyBusinessAddress());
    setEmailValue("");
    setEmailCheckError("");
    setEmailChecking(false);
    setFieldErrors({});
  }, [open]);

  useEffect(() => {
    if (!open) {
      setEmailCheckError("");
      setEmailChecking(false);
      return undefined;
    }

    const email = String(emailValue || "").trim().toLowerCase();
    if (!email || !isValidEmailCandidate(email)) {
      setEmailCheckError("");
      setEmailChecking(false);
      return undefined;
    }

    const requestId = emailCheckRequestRef.current + 1;
    emailCheckRequestRef.current = requestId;
    const controller = new AbortController();
    setEmailChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        await checkRegistrationEmailAvailability(email, { signal: controller.signal });
        if (emailCheckRequestRef.current === requestId) {
          setEmailCheckError("");
        }
      } catch (checkError) {
        if (controller.signal.aborted || emailCheckRequestRef.current !== requestId) {
          return;
        }

        const status = checkError?.response?.status;
        const message = checkError?.response?.data?.message || "";
        setEmailCheckError(status === 422 || status === 409 ? message : "");
      } finally {
        if (!controller.signal.aborted && emailCheckRequestRef.current === requestId) {
          setEmailChecking(false);
        }
      }
    }, EMAIL_CHECK_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [emailValue, open]);

  const handleDocumentFileChange = useCallback((documentId, file) => {
    setDocumentFiles((prev) => ({
      ...prev,
      [documentId]: file || null,
    }));
  }, []);

  const handleEmailChange = useCallback((event) => {
    setEmailValue(event.target.value);
    setFieldErrors((prev) => (prev.email ? { ...prev, email: "" } : prev));
  }, []);

  const handleFieldBlur = useCallback((event) => {
    const { name, value } = event.target;
    if (!name || !CLIENT_FIELD_SCHEMA[name]) return;
    const message = validateSchemaField(CLIENT_FIELD_SCHEMA, name, value);
    setFieldErrors((prev) => ({ ...prev, [name]: message }));
  }, []);

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();
      if (emailCheckError || emailChecking) {
        return;
      }
      const formData = new FormData(event.currentTarget);

      const nextErrors = validateWithSchema(CLIENT_FIELD_SCHEMA, {
        first_name: formData.get("first_name"),
        middle_name: formData.get("middle_name"),
        last_name: formData.get("last_name"),
        email: emailValue,
        phone: formData.get("phone"),
        date_of_birth: formData.get("date_of_birth"),
        tin_no: formData.get("tin_no"),
        street_address: formData.get("street_address"),
        trade_name: formData.get("trade_name"),
        email_address: formData.get("email_address"),
        tin_number: formData.get("tin_number"),
        contact_number: formData.get("contact_number"),
      });
      setFieldErrors(nextErrors);
      if (hasFieldErrors(nextErrors)) {
        return;
      }

      onSubmit({
        values: {
          first_name: String(formData.get("first_name") ?? ""),
          middle_name: String(formData.get("middle_name") ?? ""),
          last_name: String(formData.get("last_name") ?? ""),
          email: String(formData.get("email") ?? ""),
          phone: String(formData.get("phone") ?? ""),
          date_of_birth: String(formData.get("date_of_birth") ?? ""),
          civil_status_type_id: String(formData.get("civil_status_type_id") ?? ""),
          province: "",
          municipality: "",
          postal_code: "",
          barangay: "",
          street_address: String(formData.get("street_address") ?? ""),
          tin_no: String(formData.get("tin_no") ?? ""),
          status_id: "1",
          business: {
            trade_name: String(formData.get("trade_name") ?? ""),
            business_name: "",
            business_type_id: String(formData.get("business_type_id") ?? ""),
            business_province: businessProvinceName,
            business_municipality: businessMunicipalityName,
            business_postal_code: businessPostalCode,
            business_barangay: businessBarangayName,
            business_street_address: businessAddress.street || "",
            email_address: String(formData.get("email_address") ?? ""),
            tin_number: String(formData.get("tin_number") ?? ""),
            contact_number: String(formData.get("contact_number") ?? ""),
            type_of_business: "",
          },
        },
        address: {
          province: addProvinceName,
          municipality: addMunicipalityName,
          barangay: addBarangayName,
          postalCode: addPostalCode,
        },
        documentFiles,
      });
    },
    [
      addBarangayName,
      addMunicipalityName,
      addPostalCode,
      addProvinceName,
      businessAddress,
      businessBarangayName,
      businessMunicipalityName,
      businessPostalCode,
      businessProvinceName,
      documentFiles,
      emailCheckError,
      emailChecking,
      emailValue,
      onSubmit,
    ]
  );

  const inputClassFor = useCallback(
    (field) => (fieldErrors[field] ? ADD_FIELD_ERROR_CLASS : ADD_FIELD_BASE_CLASS),
    [fieldErrors]
  );
  const emailInputClassName =
    emailCheckError || fieldErrors.email ? ADD_FIELD_ERROR_CLASS : ADD_FIELD_BASE_CLASS;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add New Client"
      description="Create a client profile and optional business details. The temporary password uses the client's last name."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="admin-add-client-form" variant="success" disabled={loading || emailChecking || Boolean(emailCheckError)}>
            {loading ? "Saving..." : "Create Client"}
          </Button>
        </>
      }
    >
      <form id="admin-add-client-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">First Name</label>
            <input type="text" name="first_name" defaultValue="" onBlur={handleFieldBlur} maxLength={50} placeholder="e.g., John" aria-invalid={fieldErrors.first_name ? "true" : "false"} className={inputClassFor("first_name")} />
            {fieldErrors.first_name ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.first_name}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Middle Name</label>
            <input type="text" name="middle_name" defaultValue="" onBlur={handleFieldBlur} maxLength={50} placeholder="e.g., A." aria-invalid={fieldErrors.middle_name ? "true" : "false"} className={inputClassFor("middle_name")} />
            {fieldErrors.middle_name ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.middle_name}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Last Name</label>
            <input type="text" name="last_name" defaultValue="" onBlur={handleFieldBlur} maxLength={50} placeholder="e.g., Doe" aria-invalid={fieldErrors.last_name ? "true" : "false"} className={inputClassFor("last_name")} />
            {fieldErrors.last_name ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.last_name}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
            <input type="email" name="email" value={emailValue} onChange={handleEmailChange} onBlur={handleFieldBlur} placeholder="e.g., john@example.com" aria-invalid={emailCheckError || fieldErrors.email ? "true" : "false"} className={emailInputClassName} required />
            {emailChecking ? <p className="mt-1 text-xs text-slate-500">Checking email...</p> : null}
            {fieldErrors.email ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p> : null}
            {emailCheckError && !fieldErrors.email ? <p className="mt-1 text-xs text-rose-600">{emailCheckError}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Phone</label>
            <input type="text" name="phone" defaultValue="" onBlur={handleFieldBlur} inputMode="tel" maxLength={20} placeholder="e.g., 09171234567" aria-invalid={fieldErrors.phone ? "true" : "false"} className={inputClassFor("phone")} />
            {fieldErrors.phone ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Birthday</label>
            <input type="date" name="date_of_birth" defaultValue="" onBlur={handleFieldBlur} min={getMinBirthDateValue()} max={getMaxBirthDateValue()} aria-invalid={fieldErrors.date_of_birth ? "true" : "false"} className={inputClassFor("date_of_birth")} />
            {fieldErrors.date_of_birth ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.date_of_birth}</p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">Client must be 18 to 100 years old.</p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Civil Status</label>
            <select
              name="civil_status_type_id"
              defaultValue=""
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="">Select civil status</option>
              {civilStatusTypes.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">TIN No.</label>
            <input type="text" name="tin_no" defaultValue="" onBlur={handleFieldBlur} inputMode="numeric" maxLength={15} placeholder="e.g., 123-456-789-000" aria-invalid={fieldErrors.tin_no ? "true" : "false"} className={inputClassFor("tin_no")} />
            {fieldErrors.tin_no ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.tin_no}</p> : null}
          </div>
          <div className="sm:col-span-2">
            <div>
              <div>
                <h4 className="text-sm font-semibold text-slate-800">Address Details</h4>
                <p className="mt-1 text-xs text-slate-500">Select from the dropdowns to prevent typing errors.</p>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-slate-700">Street Address / House No.</label>
                  <input
                    type="text"
                    name="street_address"
                    defaultValue=""
                    onBlur={handleFieldBlur}
                    maxLength={255}
                    placeholder="House no., street, subdivision"
                    aria-invalid={fieldErrors.street_address ? "true" : "false"}
                    className={`w-full rounded-2xl border bg-white px-4 py-3.5 text-sm text-slate-900 shadow-sm outline-none transition ${
                      fieldErrors.street_address
                        ? "border-rose-300 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/15"
                        : "border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                    }`}
                  />
                  {fieldErrors.street_address ? (
                    <p className="mt-2 text-xs text-rose-600">{fieldErrors.street_address}</p>
                  ) : null}
                </div>
                <AddressFields
                  provinceValue={addAddress.province}
                  cityValue={addAddress.city}
                  barangayValue={addAddress.barangay}
                  provinces={provinceOptions}
                  cities={cityOptions}
                  barangays={barangayOptions}
                  onProvinceChange={handleAddProvinceChange}
                  onCityChange={handleAddCityChange}
                  onBarangayChange={handleAddBarangayChange}
                  cityDisabled={isAddCityDisabled}
                  barangayDisabled={isAddBarangayDisabled}
                />
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Postal Code / ZIP Code</label>
                  <input
                    type="text"
                    value={addPostalCode}
                    readOnly
                    className="w-full rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3.5 text-sm text-slate-500 shadow-sm outline-none"
                  />
                  <p className="mt-2 text-xs text-slate-500">{addPostalHelperText}</p>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-slate-700">Country</label>
                  <input
                    type="text"
                    value={addAddress.country}
                    readOnly
                    className="w-full rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3.5 text-sm text-slate-500 shadow-sm outline-none"
                  />
                  <p className="mt-2 text-xs text-slate-500">Currently limited to Philippine addresses.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4" />

        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">Business Details</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Trade Name</label>
              <input type="text" name="trade_name" defaultValue="" onBlur={handleFieldBlur} maxLength={150} placeholder="e.g., ABC Corp" aria-invalid={fieldErrors.trade_name ? "true" : "false"} className={inputClassFor("trade_name")} />
              {fieldErrors.trade_name ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.trade_name}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Type of Business</label>
              <select
                name="business_type_id"
                defaultValue=""
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="">Select type of business</option>
                {businessTypes.map((option) => (
                  <option key={option.id} value={String(option.id)}>
                    {option.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Business Email</label>
              <input type="email" name="email_address" defaultValue="" onBlur={handleFieldBlur} placeholder="e.g., biz@example.com" aria-invalid={fieldErrors.email_address ? "true" : "false"} className={inputClassFor("email_address")} />
              {fieldErrors.email_address ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.email_address}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Business TIN</label>
              <input type="text" name="tin_number" defaultValue="" onBlur={handleFieldBlur} inputMode="numeric" maxLength={15} placeholder="e.g., 123-456-789-000" aria-invalid={fieldErrors.tin_number ? "true" : "false"} className={inputClassFor("tin_number")} />
              {fieldErrors.tin_number ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.tin_number}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Contact Number</label>
              <input type="text" name="contact_number" defaultValue="" onBlur={handleFieldBlur} inputMode="tel" maxLength={20} placeholder="e.g., 09171234567" aria-invalid={fieldErrors.contact_number ? "true" : "false"} className={inputClassFor("contact_number")} />
              {fieldErrors.contact_number ? <p className="mt-1 text-xs text-rose-600">{fieldErrors.contact_number}</p> : null}
            </div>
            <div className="sm:col-span-2">
              <div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-800">Business Address Details</h4>
                  <p className="mt-1 text-xs text-slate-500">Select from the dropdowns to prevent typing errors.</p>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">Business Street Address / House No.</label>
                    <input
                      type="text"
                      value={businessAddress.street}
                      onChange={handleBusinessStreetChange}
                      maxLength={255}
                      placeholder="House no., street, subdivision"
                      className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                    />
                  </div>
                  <AddressFields
                    provinceValue={businessAddress.province}
                    cityValue={businessAddress.city}
                    barangayValue={businessAddress.barangay}
                    provinces={businessProvinceOptions}
                    cities={businessCityOptions}
                    barangays={businessBarangayOptions}
                    onProvinceChange={handleBusinessProvinceChange}
                    onCityChange={handleBusinessCityChange}
                    onBarangayChange={handleBusinessBarangayChange}
                    cityDisabled={isBusinessCityDisabled}
                    barangayDisabled={isBusinessBarangayDisabled}
                  />
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Postal Code / ZIP Code</label>
                    <input
                      type="text"
                      value={businessPostalCode}
                      readOnly
                      className="w-full rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3.5 text-sm text-slate-500 shadow-sm outline-none"
                    />
                    <p className="mt-2 text-xs text-slate-500">{businessPostalHelperText}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">Country</label>
                    <input
                      type="text"
                      value={businessAddress.country}
                      readOnly
                      className="w-full rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3.5 text-sm text-slate-500 shadow-sm outline-none"
                    />
                    <p className="mt-2 text-xs text-slate-500">Currently limited to Philippine addresses.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4" />

        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">Required Documents</h4>
          {canUploadRequiredDocuments ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {documentTypes.map((document) => (
                <div
                  key={document.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700"
                >
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    {formatDocumentTypeLabel(document.name)}
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.webp"
                    onChange={(event) => handleDocumentFileChange(document.id, event.target.files?.[0] || null)}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-emerald-700"
                  />
                  <div className="mt-2 text-xs text-slate-500">
                    {documentFiles[document.id]?.name || "No file selected"}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              You do not have permission to upload files in Required Documents.
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

export default function ClientManagement({
  clientStatusFilter = "active",
  pageTitle = "Client Management",
  pageDescription = "Manage active client profiles and business information from the admin dashboard.",
  emptyMessage = "No active clients found.",
  showAddClientButton = true,
  // The secretary board owns no Inactive Users route, so it hides the link.
  showClientStatusNav = true,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { permissions } = useModulePermissions();
  const [clients, setClients] = useState([]);
  const [businessTypes, setBusinessTypes] = useState([]);
  const [civilStatusTypes, setCivilStatusTypes] = useState([]);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [documentFiles, setDocumentFiles] = useState({});
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState(null);

  const [loading, setLoading] = useState(false);
  const [, setError] = useErrorToastState("");
  const [, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [businessTypeFilter, setBusinessTypeFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);

  const [viewClient, setViewClient] = useState(null);
  const [viewBusiness, setViewBusiness] = useState(null);
  const [viewDocuments, setViewDocuments] = useState([]);
  const [locationClientName, setLocationClientName] = useState("");
  const [locationBusiness, setLocationBusiness] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useErrorToastState("");
  const [editDocuments, setEditDocuments] = useState([]);
  const [form, setForm] = useState(createEmptyForm);
  const [editFieldErrors, setEditFieldErrors] = useState({});
  // The edit modal picks its address from the same dropdowns the add modal
  // uses. It used to be four free-text inputs, which meant a client created
  // with a validated address could be edited into one that resolves against
  // nothing - the only path in the system that could do that.
  const [editAddressSelection, setEditAddressSelection] = useState(createEmptyAddressSelection);
  const [editingClient, setEditingClient] = useState(null);
  const [requestingAccess, setRequestingAccess] = useState(false);
  const [statusActionClientId, setStatusActionClientId] = useState(null);
  const locationRequestIdRef = useRef(0);

  const isInactiveClientView = String(clientStatusFilter || "").trim().toLowerCase() === "inactive";
  const routePrefix = useMemo(() => {
    const firstSegment = String(pathname || "").split("/").filter(Boolean)[0];
    return firstSegment ? `/${firstSegment}` : "/admin";
  }, [pathname]);

  const canViewClientManagement = hasFeatureActionAccess(user, "client-management", "view", permissions);
  const canEditClientManagement = hasFeatureActionAccess(user, "client-management", "edit", permissions);
  const canSetClientAccountStatus = hasFeatureActionAccess(user, "client-management", "account-status", permissions);
  const canAddNewClient = hasFeatureActionAccess(user, "client-management", "add-new-client", permissions);
  const canViewClientLocation = hasFeatureActionAccess(user, "client-management", "location", permissions);
  const canUploadRequiredDocuments = hasFeatureActionAccess(user, "client-management", "file-upload", permissions);
  const {
    provinceOptions: editProvinceOptions,
    cityOptions: editCityOptions,
    barangayOptions: editBarangayOptions,
    selectedProvince: editSelectedProvince,
    selectedCity: editSelectedCity,
    selectedBarangay: editSelectedBarangay,
    postalCode: editPostalCode,
    handleProvinceChange: handleEditProvinceChange,
    handleCityChange: handleEditCityChange,
    handleBarangayChange: handleEditBarangayChange,
    isCityDisabled: isEditCityDisabled,
    isBarangayDisabled: isEditBarangayDisabled,
  } = useAddress({
    value: editAddressSelection,
    onChange: setEditAddressSelection,
  });
  const editProvinceName = useMemo(
    () => editSelectedProvince?.name || editSelectedProvince?.province_name || "",
    [editSelectedProvince]
  );
  const editMunicipalityName = useMemo(
    () => editSelectedCity?.name || editSelectedCity?.city_name || "",
    [editSelectedCity]
  );
  const editBarangayName = useMemo(
    () => editSelectedBarangay?.name || editSelectedBarangay?.brgy_name || "",
    [editSelectedBarangay]
  );
  const editPostalHelperText = editAddressSelection.city
    ? editPostalCode
      ? "Auto-filled based on the selected province and city."
      : "Postal code unavailable for the selected city."
    : "Auto-filled once a province and city are selected.";

  // Mirror the derived postal code into the form.
  //
  // The field is read-only now, but validateClientValues still reads
  // `form.postal_code` - so without this a record holding a malformed code
  // (validatePostalCode wants exactly 4 digits) could never be saved again:
  // the value fails validation and there is no longer a text box to correct it
  // in. Selecting a city now repairs it.
  //
  // Only ever writes a non-empty value, so an address that did not resolve into
  // the pickers keeps whatever it had rather than being blanked.
  useEffect(() => {
    if (!editPostalCode) return;
    setForm((current) =>
      current.postal_code === editPostalCode ? current : { ...current, postal_code: editPostalCode }
    );
  }, [editPostalCode]);

  const promptClientManagementAccess = useCallback(async () => {
    if (requestingAccess) {
      return;
    }

    setRequestingAccess(true);
    try {
      const result = await Swal.fire({
        icon: "question",
        title: "Request access?",
        text: "This action is disabled for your role. Do you want to request access to Client Management?",
        showCancelButton: true,
        confirmButtonText: "Request Access",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#2563eb",
        cancelButtonColor: "#64748b",
        reverseButtons: true,
      });

      if (!result.isConfirmed) {
        return;
      }

      const response = await requestModuleAccess("client-management", "Client Management");
      if (response?.data?.success === false) {
        throw new Error(response?.data?.message || "Unable to send access request.");
      }

      showSuccessToast({
        title: response?.data?.message || "Access request sent to Admin.",
        duration: 2200,
      });
    } catch (requestError) {
      showErrorToast({
        title: requestError?.response?.data?.message || "Unable to send access request.",
        duration: 2400,
      });
    } finally {
      setRequestingAccess(false);
    }
  }, [requestingAccess]);

  const applyClientList = useCallback((payload) => {
    if (payload?.success && Array.isArray(payload.clients)) {
      setClients(payload.clients);
    }
  }, []);

  const fetchClients = useCallback(async () => {
    try {
      // monitoringStale paints the rows this tab already has while the request
      // is in flight, so reopening the page shows the table immediately instead
      // of an empty one. The awaited response below still overwrites with fresh
      // data, so the cached rows are only ever what is on screen first.
      const res = await api.get("client_list.php", {
        params: CLIENT_LIST_PARAMS,
        monitoringStale: applyClientList,
      });
      applyClientList(res?.data);
    } catch (_) {
      // keep current state when endpoint is unavailable
    }
  }, [applyClientList]);

  const fetchFormOptions = useCallback(async () => {
    try {
      const res = await api.get("client_form_options.php");
      const businessRows = Array.isArray(res?.data?.business_types) && res.data.business_types.length
        ? res.data.business_types
        : FALLBACK_BUSINESS_TYPES;
      const civilRows = Array.isArray(res?.data?.civil_status_types) && res.data.civil_status_types.length
        ? res.data.civil_status_types
        : FALLBACK_CIVIL_STATUS_TYPES;
      const documentRows = Array.isArray(res?.data?.document_types) && res.data.document_types.length
        ? res.data.document_types
        : FALLBACK_DOCUMENT_TYPES;

      setBusinessTypes(businessRows);
      setCivilStatusTypes(civilRows);
      setDocumentTypes(documentRows);
    } catch (_) {
      setBusinessTypes(FALLBACK_BUSINESS_TYPES);
      setCivilStatusTypes(FALLBACK_CIVIL_STATUS_TYPES);
      setDocumentTypes(FALLBACK_DOCUMENT_TYPES);
    }
  }, []);

  useEffect(() => {
    if (addOpen || editOpen) {
      return undefined;
    }

    void fetchClients();
    // Skip a tick while the previous refresh is still running: two
    // overlapping polls can resolve out of order and overwrite fresh
    // data with stale.
    let refreshInFlight = false;
    const interval = startAutoRefresh(() => {
      if (refreshInFlight) return;
      refreshInFlight = true;
      void (async () => {
        try {
          await fetchClients();
        } finally {
          refreshInFlight = false;
        }
      })();
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
    };
  }, [addOpen, editOpen, fetchClients]);

  useEffect(() => {
    fetchFormOptions();
  }, [fetchFormOptions]);

  const resetForm = useCallback(() => {
    setForm(createEmptyForm());
    setDocumentFiles({});
    setEditDocuments([]);
    setEditingClient(null);
    setEditFieldErrors({});
    // Without this the previous client's province/city/barangay stay selected
    // and would be written onto the next record opened.
    setEditAddressSelection(createEmptyAddressSelection());
    setError("");
    setSuccess("");
  }, [setError]);

  useEffect(() => {
    if (canAddNewClient || !addOpen) {
      return;
    }

    setAddOpen(false);
    setForm(createEmptyForm());
    setDocumentFiles({});
    setEditDocuments([]);
    setEditingClient(null);
    setEditAddressSelection(createEmptyAddressSelection());
    setError("");
    setSuccess("");
  }, [addOpen, canAddNewClient, setError]);

  const closeAddModal = useCallback(() => {
    setAddOpen(false);
    resetForm();
  }, [resetForm]);

  const closeEditModal = useCallback(() => {
    setEditOpen(false);
    setPreviewDocument(null);
    resetForm();
  }, [resetForm]);

  const closeViewModal = () => {
    setViewOpen(false);
    setViewClient(null);
    setViewBusiness(null);
    setViewDocuments([]);
    setPreviewDocument(null);
  };

  const closeLocationModal = () => {
    locationRequestIdRef.current += 1;
    setLocationOpen(false);
    setLocationClientName("");
    setLocationBusiness(null);
    setLocationLoading(false);
    setLocationError("");
  };

  const handleChange = useCallback((event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setEditFieldErrors((prev) => (prev[name] ? { ...prev, [name]: "" } : prev));
  }, []);

  const handleBizChange = useCallback((event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, business: { ...prev.business, [name]: value } }));
    setEditFieldErrors((prev) => (prev[name] ? { ...prev, [name]: "" } : prev));
  }, []);

  // Personal and business inputs share one flat error map because their field
  // names do not collide.
  const handleEditFieldBlur = useCallback((event) => {
    const { name, value } = event.target;
    if (!name || !CLIENT_FIELD_SCHEMA[name]) return;
    const message = validateSchemaField(CLIENT_FIELD_SCHEMA, name, value);
    setEditFieldErrors((prev) => ({ ...prev, [name]: message }));
  }, []);

  const editInputClassFor = useCallback(
    (field) => (editFieldErrors[field] ? EDIT_FIELD_ERROR_CLASS : EDIT_FIELD_BASE_CLASS),
    [editFieldErrors]
  );

  const handleBusinessAddressChange = useCallback((nextAddress) => {
    setForm((prev) => ({
      ...prev,
      business: {
        ...prev.business,
        business_street_address: nextAddress.street || "",
        business_barangay: nextAddress.barangay || "",
        business_municipality: nextAddress.city || "",
        business_province: nextAddress.province || "",
        business_postal_code: nextAddress.postalCode || "",
      },
    }));
  }, []);

  const handleDocumentFileChange = useCallback((documentId, file) => {
    setDocumentFiles((prev) => ({
      ...prev,
      [documentId]: file || null,
    }));
  }, []);

  const buildPayload = useCallback(
    (overrides = {}) => buildClientPayload(form, businessTypes, overrides),
    [businessTypes, form]
  );

  const uploadClientDocuments = useCallback(async (clientId, filesByDocumentId = {}) => {
    if (!canUploadRequiredDocuments) {
      return { uploaded: [], failed: [] };
    }

    const uploads = documentTypes
      .map((document) => ({
        documentTypeId: document.id,
        label: formatDocumentTypeLabel(document.name),
        file: filesByDocumentId[document.id] || null,
      }))
      .filter((entry) => entry.file);

    if (!uploads.length) {
      return { uploaded: [], failed: [] };
    }

    // One request for all of them, not one each. The endpoint stores a batch in
    // a single transaction and sends the new client one notification and one
    // email covering the lot - a loop here would greet them with an inbox full
    // of near-identical messages from the same minute.
    const formData = new FormData();
    formData.append("client_id", String(clientId));
    uploads.forEach((entry) => {
      formData.append("files[]", entry.file);
      formData.append("document_type_ids[]", String(entry.documentTypeId));
      // Paired up by position on the server, so every file needs an entry even
      // when the document type has no term to set.
      formData.append("duration_days[]", "");
    });

    const labels = uploads.map((entry) => entry.label);

    try {
      const res = await api.post("client_upload_document.php", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (res?.data?.success) {
        return { uploaded: labels, failed: [] };
      }

      // A batch is all-or-nothing, so a failure is reported against every
      // document in it rather than guessing which one the server rejected.
      return { uploaded: [], failed: [res?.data?.message || "Upload failed."] };
    } catch (err) {
      return {
        uploaded: [],
        failed: [err?.response?.data?.message || err?.message || "Upload failed."],
      };
    }
  }, [canUploadRequiredDocuments, documentTypes]);

  const onOpenAdd = useCallback(() => {
    if (!canAddNewClient) {
      return;
    }

    setError("");
    setSuccess("");
    if (!businessTypes.length || !civilStatusTypes.length || !documentTypes.length) {
      fetchFormOptions();
    }
    setAddOpen(true);
  }, [
    businessTypes.length,
    canAddNewClient,
    civilStatusTypes.length,
    documentTypes.length,
    fetchFormOptions,
    setError,
  ]);

  const onOpenEdit = useCallback(async (client) => {
    if (!canEditClientManagement) {
      return;
    }

    setError("");
    setSuccess("");
    setEditingClient(client);
    setDocumentFiles({});
    setEditDocuments([]);
    if (!businessTypes.length || !civilStatusTypes.length || !documentTypes.length) {
      fetchFormOptions();
    }

    let business = null;
    try {
      const [businessRes, documentsRes] = await Promise.all([
        api.get("client_business.php", { params: { client_id: client.id } }).catch(() => null),
        api.get("client_documents.php", { params: { client_id: client.id } }).catch(() => null),
      ]);

      if (businessRes?.data?.success) business = businessRes.data.business || null;
      if (documentsRes?.data?.success && Array.isArray(documentsRes.data.documents)) {
        setEditDocuments(documentsRes.data.documents);
      }
    } catch (_) {}

    setForm({
      first_name: normalizePersonName(client.first_name),
      middle_name: normalizeMiddleName(client.middle_name),
      last_name: normalizePersonName(client.last_name),
      email: client.email || "",
      phone: client.phone || "",
      date_of_birth: client.date_of_birth || "",
      civil_status_type_id: client.civil_status_type_id ? String(client.civil_status_type_id) : "",
      province: client.province || "",
      municipality: client.municipality || "",
      postal_code: client.postal_code || "",
      barangay: client.barangay || "",
      street_address: client.street_address || client.address || "",
      tin_no: client.tin_no || "",
      status_id: String(client.status_id || "1"),
      user_password: "",
      business: {
        trade_name: business?.business_trade_name || business?.business_brand || "",
        business_name: business?.business_type || "",
        business_type_id: business?.business_type_id ? String(business.business_type_id) : "",
        business_province: business?.business_province || "",
        business_municipality: business?.business_municipality || "",
        business_postal_code: business?.business_postal_code || "",
        business_barangay: business?.business_barangay || "",
        business_street_address: business?.business_street_address || business?.business_address || "",
        email_address: business?.business_email || "",
        tin_number: business?.business_tin || "",
        contact_number: business?.business_contact || "",
        type_of_business: business?.business_type || "",
      },
    });
    // Resolve the stored names back into picker codes. A record whose address
    // predates the dropdowns may not resolve; that leaves the field unselected
    // rather than guessing, and `form` still holds the original text.
    setEditAddressSelection(
      createAddressSelectionFromRecord({
        province: client.province || "",
        municipality: client.municipality || "",
        barangay: client.barangay || "",
      })
    );

    setEditOpen(true);
  }, [
    businessTypes.length,
    canEditClientManagement,
    civilStatusTypes.length,
    documentTypes.length,
    fetchFormOptions,
    setError,
  ]);

  const onViewInfo = useCallback(async (client) => {
    if (!canViewClientManagement) {
      return;
    }

    setViewClient(client);
    setViewBusiness(null);
    setViewDocuments([]);
    setViewOpen(true);
    try {
      const [businessRes, documentsRes] = await Promise.all([
        api.get("client_business.php", { params: { client_id: client.id } }).catch(() => null),
        api.get("client_documents.php", { params: { client_id: client.id } }).catch(() => null),
      ]);

      if (businessRes?.data?.success) {
        setViewBusiness(businessRes.data.business || null);
      }
      if (documentsRes?.data?.success && Array.isArray(documentsRes.data.documents)) {
        setViewDocuments(documentsRes.data.documents);
      }
    } catch (_) {}
  }, [canViewClientManagement]);

  const onOpenLocation = useCallback(async (client) => {
    if (!canViewClientLocation) {
      return;
    }

    const requestId = locationRequestIdRef.current + 1;
    locationRequestIdRef.current = requestId;
    setLocationClientName(fullName(client) || getTradeName(client) || "Selected Client");
    setLocationBusiness(null);
    setLocationError("");
    setLocationLoading(true);
    setLocationOpen(true);

    try {
      const businessRes = await api.get("client_business.php", {
        params: { client_id: client.id },
      });
      const nextBusiness = businessRes?.data?.success ? businessRes.data.business || null : null;
      if (locationRequestIdRef.current !== requestId) {
        return;
      }

      if (!nextBusiness) {
        setLocationError("No business location is saved for this client yet.");
        return;
      }

      setLocationBusiness(nextBusiness);
    } catch (locationLoadError) {
      if (locationRequestIdRef.current !== requestId) {
        return;
      }
      setLocationError(
        locationLoadError?.response?.data?.message ||
          locationLoadError?.message ||
          "Failed to load this client's business location."
      );
    } finally {
      if (locationRequestIdRef.current === requestId) {
        setLocationLoading(false);
      }
    }
  }, [canViewClientLocation, setLocationError]);

  const locationBusinessName = useMemo(() => {
    return getTradeName(locationBusiness) || locationClientName || "Selected Client";
  }, [locationBusiness, locationClientName]);

  const viewDocumentMap = useMemo(() => {
    const map = new Map();
    viewDocuments.forEach((document) => {
      const key = String(document?.document_type_id || "");
      if (!key || map.has(key)) return;
      map.set(key, document);
    });
    return map;
  }, [viewDocuments]);

  const editDocumentMap = useMemo(() => {
    const map = new Map();
    editDocuments.forEach((document) => {
      const key = String(document?.document_type_id || "");
      if (!key || map.has(key)) return;
      map.set(key, document);
    });
    return map;
  }, [editDocuments]);

  const closeDocumentPreview = () => setPreviewDocument(null);

  const handleCreate = useCallback(async ({ values, address, documentFiles: addDocumentFiles }) => {
    if (!canAddNewClient) {
      setError("You do not have permission to add a new client.");
      return;
    }

    setError("");
    setSuccess("");

    const validationErrors = validateClientValues(values);
    if (hasFieldErrors(validationErrors)) {
      setError(getFirstFieldError(validationErrors, CLIENT_FIELD_ORDER));
      return;
    }

    const email = normalizeEmail(values.email);
    if (email && clients.some((client) => normalizeEmail(client?.email) === email)) {
      showErrorToast(DUPLICATE_EMAIL_MESSAGE);
      return;
    }

    const tin = normalizeTin(values.tin_no);
    if (tin && clients.some((client) => normalizeTin(client?.tin_no) === tin)) {
      setError(CLIENT_TIN_DUPLICATE_MESSAGE);
      return;
    }

    const businessTypeId = normalizeIdValue(values.business?.business_type_id);
    const hasSelectedBusinessType = businessTypes.some((option) => String(option.id) === String(businessTypeId ?? ""));
    const includesBusinessDetails = hasBusinessDetails(values.business);
    if (includesBusinessDetails && !hasSelectedBusinessType) {
      setError("Select a valid type of business.");
      return;
    }

    try {
      setLoading(true);
      const payload = {
        ...buildClientPayload(values, businessTypes, {
          province: address?.province,
          municipality: address?.municipality,
          postalCode: address?.postalCode,
          barangay: address?.barangay,
          includeBusinessDetails: includesBusinessDetails,
        }),
        registration_source: "admin",
        approval_status: "Approved",
      };
      const res = await api.post("client_create.php", payload);

      if (res?.data?.success) {
        const createdClientId = normalizeIdValue(res?.data?.client?.id);
        let uploadSummary = { uploaded: [], failed: [] };
        if (createdClientId) {
          uploadSummary = await uploadClientDocuments(createdClientId, addDocumentFiles);
        }

        setAddOpen(false);
        await fetchClients();

        // The upload is all-or-nothing, so this reports that none of them
        // landed rather than leaving it ambiguous which ones did.
        if (uploadSummary.failed.length) {
          showErrorToast(`Client created, but the documents were not uploaded: ${uploadSummary.failed.join(" | ")}`);
        }

        const successMessage = res?.data?.message || "Client created successfully.";
        if (uploadSummary.uploaded.length) {
          showSuccessToast(`${successMessage} Uploaded: ${uploadSummary.uploaded.join(", ")}`);
        } else {
          showSuccessToast(successMessage);
        }
      } else {
        setError(res?.data?.message || "Failed to create client.");
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  }, [
    businessTypes,
    canAddNewClient,
    clients,
    fetchClients,
    uploadClientDocuments,
    setError,
  ]);

  const handleUpdate = async (event) => {
    event.preventDefault();
    if (!editingClient?.id) return;
    if (!canEditClientManagement) {
      setError("You do not have permission to edit client records.");
      return;
    }

    setError("");
    setSuccess("");

    const validationErrors = validateClientValues(form);
    setEditFieldErrors(validationErrors);
    if (hasFieldErrors(validationErrors)) {
      setError(getFirstFieldError(validationErrors, CLIENT_FIELD_ORDER));
      return;
    }

    const email = normalizeEmail(form.email);
    if (email && clients.some((client) => client.id !== editingClient.id && normalizeEmail(client?.email) === email)) {
      setEditFieldErrors((prev) => ({ ...prev, email: DUPLICATE_EMAIL_MESSAGE }));
      showErrorToast(DUPLICATE_EMAIL_MESSAGE);
      return;
    }

    const tin = normalizeTin(form.tin_no);
    if (tin && clients.some((client) => client.id !== editingClient.id && normalizeTin(client?.tin_no) === tin)) {
      setEditFieldErrors((prev) => ({ ...prev, tin_no: CLIENT_TIN_DUPLICATE_MESSAGE }));
      setError(CLIENT_TIN_DUPLICATE_MESSAGE);
      return;
    }

    const businessTypeId = normalizeIdValue(form.business?.business_type_id);
    const hasSelectedBusinessType = businessTypes.some((option) => String(option.id) === String(businessTypeId ?? ""));
    if (hasBusinessDetails(form.business) && !hasSelectedBusinessType) {
      setError("Select a valid type of business.");
      return;
    }

    try {
      setLoading(true);
      const payload = {
        action: "update",
        client_id: editingClient.id,
        // The dropdowns are the source of truth for these four. Each falls back
        // to the stored value when nothing is selected, so a record whose
        // address did not resolve into the pickers keeps what it had instead of
        // being blanked on save.
        ...buildPayload({
          province: editProvinceName || undefined,
          municipality: editMunicipalityName || undefined,
          postalCode: editPostalCode || undefined,
          barangay: editBarangayName || undefined,
        }),
      };

      const res = await api.post("client_create.php", payload);
      if (res?.data?.success) {
        const updatedClientId = normalizeIdValue(editingClient.id);
        const updatedStatusId = normalizeIdValue(form.status_id) || 1;
        const movedToAnotherPage = !matchesClientStatusFilter(
          { status_id: updatedStatusId, status: updatedStatusId === 1 ? "Active" : "Inactive" },
          clientStatusFilter
        );
        const successMessage = movedToAnotherPage
          ? `Client updated successfully and moved to ${getClientStatusPageLabel(updatedStatusId)}.`
          : "Client updated successfully.";
        let uploadSummary = { uploaded: [], failed: [] };
        if (updatedClientId) {
          uploadSummary = await uploadClientDocuments(updatedClientId, documentFiles);
        }

        setEditOpen(false);
        resetForm();
        await fetchClients();

        if (uploadSummary.failed.length) {
          setError(`Client updated, but the documents were not uploaded: ${uploadSummary.failed.join(" | ")}`);
        }

        if (uploadSummary.uploaded.length) {
          setSuccess(`${successMessage} Uploaded: ${uploadSummary.uploaded.join(", ")}`);
        } else {
          setSuccess(successMessage);
        }
      } else {
        setError(res?.data?.message || "Failed to update client.");
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  const toggleClientStatus = useCallback(async (client) => {
    if (!client?.id) return;
    if (!canSetClientAccountStatus) {
      setError("You do not have permission to change client account status.");
      return;
    }

    setError("");
    setSuccess("");

    const currentId = Number(client.status_id);
    const nextId = currentId === 1 ? 2 : 1;
    const nextStatusLabel = nextId === 1 ? "Active" : "Inactive";
    // Only say where the record went on a board that actually filters by
    // status. An unfiltered board keeps the client in view, so telling the user
    // it "now appears on the Client Management page" would be nonsense.
    const movedPageSuffix = clientStatusFilter
      ? ` This client now appears on the ${getClientStatusPageLabel(nextId)} page.`
      : "";

    if (nextStatusLabel === "Inactive") {
      const confirmation = await showDangerConfirmDialog({
        title: "Set client account to inactive?",
        text: "This client will no longer be able to log in or use forgot password until the account is reactivated.",
        confirmButtonText: "Set Inactive",
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    } else {
      const confirmation = await showConfirmDialog({
        title: "Set client account to active?",
        text: "This client will be able to log in and use forgot password again.",
        confirmButtonText: "Set Active",
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    }

    setStatusActionClientId(client.id);

    setClients((prev) =>
      prev.map((c) =>
        c.id === client.id
          ? {
              ...c,
              status_id: nextId,
              status: nextStatusLabel,
            }
          : c
      )
    );

    try {
      const res = await api.post("client_create.php", {
        action: "update",
        client_id: client.id,
        first_name: normalizePersonName(client.first_name),
        middle_name: normalizeMiddleNameOrNull(client.middle_name),
        last_name: normalizePersonName(client.last_name),
        email: client.email || null,
        phone: client.phone || null,
        date_of_birth: client.date_of_birth || null,
        province: client.province || null,
        municipality: client.municipality || null,
        barangay: client.barangay || null,
        postal_code: client.postal_code || null,
        street_address: client.street_address || client.address || null,
        tin_no: client.tin_no || null,
        status_id: nextId,
      });

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Failed to update status");
      }

      const updated = res?.data?.client;
      if (updated?.id) {
        setClients((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      }
      showSuccessToast({
        title: nextStatusLabel === "Active" ? "Client account activated." : "Client account set to inactive.",
        description:
          nextStatusLabel === "Active"
            ? `The client can log in and use forgot password again.${movedPageSuffix}`
            : `The client can no longer log in until the account is reactivated.${movedPageSuffix}`,
      });
    } catch (err) {
      setClients((prev) =>
        prev.map((c) => (c.id === client.id ? { ...c, status_id: currentId, status: client.status } : c))
      );
      setError(err?.response?.data?.message || err?.message || "Failed to update status.");
    } finally {
      setStatusActionClientId(null);
    }
  }, [canSetClientAccountStatus, clientStatusFilter, setError]);

  const statusFilteredClients = useMemo(() => {
    const list = Array.isArray(clients) ? clients : [];
    return list.filter((client) => matchesClientStatusFilter(client, clientStatusFilter));
  }, [clientStatusFilter, clients]);

  const businessTypeOptions = useMemo(() => {
    return buildBusinessTypeOptions(businessTypes, statusFilteredClients);
  }, [businessTypes, statusFilteredClients]);

  const businessAddressValue = useMemo(
    () => ({
      street: form.business.business_street_address,
      barangay: form.business.business_barangay,
      city: form.business.business_municipality,
      province: form.business.business_province,
      postalCode: form.business.business_postal_code,
      country: "Philippines",
    }),
    [
      form.business.business_barangay,
      form.business.business_municipality,
      form.business.business_postal_code,
      form.business.business_province,
      form.business.business_street_address,
    ]
  );

  const rows = useMemo(() => {
    const list = statusFilteredClients;
    const q = String(search || "").trim().toLowerCase();
    const selected = String(businessTypeFilter || "All").trim().toLowerCase();

    return list.filter((client) => {
      const bizRaw = String(client.business_type || client.business?.business_name || "").trim();
      const biz = bizRaw.toLowerCase();
      const tradeName = getTradeName(client).toLowerCase();
      const businessLocation = getBusinessLocation(client).toLowerCase();
      if (selected !== "all" && biz !== selected) return false;

      if (!q) return true;
      const name = fullName(client).toLowerCase();
      const email = String(client.email || "").toLowerCase();
      const phone = String(client.phone || "").toLowerCase();
      const status = String(client.status || "").toLowerCase();
      const tin = String(client.tin_no || "").toLowerCase();
      const address = String(client.address || "").toLowerCase();

      return (
        name.includes(q) ||
        tradeName.includes(q) ||
        biz.includes(q) ||
        businessLocation.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        status.includes(q) ||
        tin.includes(q) ||
        address.includes(q)
      );
    });
  }, [businessTypeFilter, search, statusFilteredClients]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [search, businessTypeFilter]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(1, page), totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedRows = rows.slice(startIndex, startIndex + PAGE_SIZE);
  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  const tableRows = useMemo(
    () =>
      pagedRows.map((client, idx) => ({
        key: client.id ?? `${fullName(client)}-${startIndex + idx}`,
        index: startIndex + idx + 1,
        clientName: fullName(client) || "-",
        missingBusinessPermit: hasMissingBusinessPermit(client),
        tradeName: getTradeName(client) || "-",
        businessType: client.business_type || "-",
        businessLocation: getBusinessLocation(client),
        status: client.status || "-",
        raw: client,
      })),
    [pagedRows, startIndex]
  );

  const columns = useMemo(
    () => [
      { key: "index", header: "#", width: "8%" },
      {
        key: "clientName",
        header: "Client Name",
        width: "16%",
        render: (value, row) => (
          <div className="min-w-0">
            <div className="break-words font-medium text-slate-800">{value}</div>
            {row.missingBusinessPermit ? (
              <div className="mt-0.5 text-xs text-slate-500">No business permit</div>
            ) : null}
          </div>
        ),
      },
      { key: "tradeName", header: "Trade Name", width: "15%" },
      { key: "businessType", header: "Type of Business", width: "15%" },
      {
        key: "businessLocation",
        header: "Business Location",
        width: "16%",
        render: (_, row) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (canViewClientLocation) {
                void onOpenLocation(row.raw);
                return;
              }
              void promptClientManagementAccess();
            }}
            aria-disabled={!canViewClientLocation}
            className={!canViewClientLocation ? "cursor-not-allowed opacity-60" : ""}
            aria-label={`View ${row.clientName} location`}
            title={canViewClientLocation ? "Location" : "Request access"}
          >
            <MapPin className="h-3.5 w-3.5" strokeWidth={1.8} />
            Location
          </Button>
        ),
      },
      {
        key: "status",
        header: "Status",
        width: "10%",
        render: (value, row) => (
          <button
            type="button"
            onClick={() => {
              if (canSetClientAccountStatus) {
                void toggleClientStatus(row.raw);
                return;
              }
              void promptClientManagementAccess();
            }}
            disabled={canSetClientAccountStatus && statusActionClientId === row.raw?.id}
            aria-disabled={!canSetClientAccountStatus}
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getStatusPillClass(
              value
            )} hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
              canSetClientAccountStatus
                ? statusActionClientId === row.raw?.id
                  ? "cursor-wait opacity-70"
                  : ""
                : "cursor-not-allowed opacity-60"
            }`}
            title={canSetClientAccountStatus ? "Click to change status" : "Request access"}
          >
            {value}
          </button>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        align: "right",
        width: "26%",
        render: (_, row) => (
          <div className="flex min-w-max flex-nowrap items-center justify-end gap-1">
            <IconButton
              size="sm"
              variant="secondary"
              className={`shrink-0${!canViewClientManagement ? " cursor-not-allowed opacity-60" : ""}`}
              onClick={() => {
                if (canViewClientManagement) {
                  void onViewInfo(row.raw);
                  return;
                }
                void promptClientManagementAccess();
              }}
              aria-disabled={!canViewClientManagement}
              aria-label={`View ${row.clientName}`}
              title={canViewClientManagement ? "View Info" : "Request access"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z" />
              </svg>
            </IconButton>
            <IconButton
              size="sm"
              variant="secondary"
              className={`shrink-0${!canEditClientManagement ? " cursor-not-allowed opacity-60" : ""}`}
              onClick={() => {
                if (canEditClientManagement) {
                  void onOpenEdit(row.raw);
                  return;
                }
                void promptClientManagementAccess();
              }}
              aria-disabled={!canEditClientManagement}
              aria-label={`Edit ${row.clientName}`}
              title={canEditClientManagement ? "Edit" : "Request access"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm14.71-10.21a1 1 0 0 0 0-1.42l-2.34-2.34a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z" />
              </svg>
            </IconButton>
          </div>
        ),
      },
    ],
    [
      canEditClientManagement,
      canSetClientAccountStatus,
      canViewClientLocation,
      canViewClientManagement,
      onOpenEdit,
      onOpenLocation,
      onViewInfo,
      promptClientManagementAccess,
      statusActionClientId,
      toggleClientStatus,
    ]
  );

  const clientStatusNavLabel = isInactiveClientView ? "Active Clients" : "Inactive Clients";
  const clientStatusNavPath = isInactiveClientView
    ? `${routePrefix}/client-management`
    : `${routePrefix}/client-management/inactive-users`;
  // The secretary board has no Inactive Users page to navigate to, so it opts
  // out entirely rather than rendering a link to a route it does not own.
  const showClientStatusNavButton = canViewClientManagement && showClientStatusNav;
  const showClientAddButton = canAddNewClient && showAddClientButton;
  const showClientHeaderActions = showClientStatusNavButton || showClientAddButton;

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader
          action={
            showClientHeaderActions ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {showClientStatusNavButton ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(clientStatusNavPath)}
                    title={clientStatusNavLabel}
                  >
                    {isInactiveClientView ? <Users className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                    {clientStatusNavLabel}
                  </Button>
                ) : null}
                {showClientAddButton ? (
                  <Button
                    variant="success"
                    size="sm"
                    onClick={onOpenAdd}
                    title="Add Client"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 6a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 12 6z" />
                    </svg>
                    Add Client
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        >
          <CardTitle>{pageTitle}</CardTitle>
          <CardDescription>{pageDescription}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative w-full sm:w-80">
              <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search clients..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="w-full sm:w-64">
              <select
                value={businessTypeFilter}
                onChange={(event) => setBusinessTypeFilter(event.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
                aria-label="Filter by type of business"
              >
                {businessTypeOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            columns={columns}
            rows={tableRows}
            keyField="key"
            compact
            striped={false}
            emptyMessage={emptyMessage}
            className="shadow-none"
          />

          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <div className="text-xs text-slate-600">
              Showing <span className="font-medium">{rows.length === 0 ? 0 : startIndex + 1}</span>-
              <span className="font-medium">{Math.min(startIndex + PAGE_SIZE, rows.length)}</span> of{" "}
              <span className="font-medium">{rows.length}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (canPrev) setCurrentPage((page) => page - 1);
                }}
                disabled={!canPrev}
              >
                Previous
              </Button>
              <div className="text-xs text-slate-600">
                Page <span className="font-medium">{currentPage}</span> of <span className="font-medium">{totalPages}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (canNext) setCurrentPage((page) => page + 1);
                }}
                disabled={!canNext}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AddClientModal
        open={addOpen}
        onClose={closeAddModal}
        onSubmit={handleCreate}
        loading={loading}
        canUploadRequiredDocuments={canUploadRequiredDocuments}
        documentTypes={documentTypes}
        businessTypes={businessTypes}
        civilStatusTypes={civilStatusTypes}
      />

      <Modal
        open={editOpen}
        // Both modals listen for Escape on `window`, so while the preview is up
        // this key press has to close only the preview - not the record behind it.
        onClose={previewDocument ? closeDocumentPreview : closeEditModal}
        title="Edit Client"
        description="Update client and business details."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={closeEditModal}>
              Cancel
            </Button>
            <Button type="submit" form="admin-edit-client-form" variant="success" disabled={loading}>
              {loading ? "Saving..." : "Save Changes"}
            </Button>
          </>
        }
      >
        <form id="admin-edit-client-form" onSubmit={handleUpdate} className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">First Name</label>
              <input type="text" name="first_name" value={form.first_name} onChange={handleChange} onBlur={handleEditFieldBlur} maxLength={50} aria-invalid={editFieldErrors.first_name ? "true" : "false"} className={editInputClassFor("first_name")} />
              {editFieldErrors.first_name ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.first_name}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Middle Name</label>
              <input type="text" name="middle_name" value={form.middle_name} onChange={handleChange} onBlur={handleEditFieldBlur} maxLength={50} aria-invalid={editFieldErrors.middle_name ? "true" : "false"} className={editInputClassFor("middle_name")} />
              {editFieldErrors.middle_name ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.middle_name}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Last Name</label>
              <input type="text" name="last_name" value={form.last_name} onChange={handleChange} onBlur={handleEditFieldBlur} maxLength={50} aria-invalid={editFieldErrors.last_name ? "true" : "false"} className={editInputClassFor("last_name")} />
              {editFieldErrors.last_name ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.last_name}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
              <input type="email" name="email" value={form.email} onChange={handleChange} onBlur={handleEditFieldBlur} aria-invalid={editFieldErrors.email ? "true" : "false"} className={editInputClassFor("email")} />
              {editFieldErrors.email ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.email}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Phone</label>
              <input type="text" name="phone" value={form.phone} onChange={handleChange} onBlur={handleEditFieldBlur} inputMode="tel" maxLength={20} placeholder="09171234567" aria-invalid={editFieldErrors.phone ? "true" : "false"} className={editInputClassFor("phone")} />
              {editFieldErrors.phone ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.phone}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Civil Status</label>
              <select
                name="civil_status_type_id"
                value={form.civil_status_type_id}
                onChange={handleChange}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="">Select civil status</option>
                {civilStatusTypes.map((option) => (
                  <option key={option.id} value={String(option.id)}>
                    {option.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">Street Address</label>
              <input type="text" name="street_address" value={form.street_address} onChange={handleChange} onBlur={handleEditFieldBlur} maxLength={255} aria-invalid={editFieldErrors.street_address ? "true" : "false"} className={editInputClassFor("street_address")} />
              {editFieldErrors.street_address ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.street_address}</p> : null}
            </div>
            <AddressFields
              provinceValue={editAddressSelection.province}
              cityValue={editAddressSelection.city}
              barangayValue={editAddressSelection.barangay}
              provinces={editProvinceOptions}
              cities={editCityOptions}
              barangays={editBarangayOptions}
              onProvinceChange={handleEditProvinceChange}
              onCityChange={handleEditCityChange}
              onBarangayChange={handleEditBarangayChange}
              cityDisabled={isEditCityDisabled}
              barangayDisabled={isEditBarangayDisabled}
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Postal Code</label>
              {/* Derived from the selected city, so it is read-only here. Falls
                  back to the stored value while nothing is selected. */}
              <input type="text" value={editPostalCode || form.postal_code} readOnly className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-500 outline-none" />
              <p className="mt-1 text-xs text-slate-500">{editPostalHelperText}</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">TIN No.</label>
              <input type="text" name="tin_no" value={form.tin_no} onChange={handleChange} onBlur={handleEditFieldBlur} inputMode="numeric" maxLength={15} placeholder="123-456-789-000" aria-invalid={editFieldErrors.tin_no ? "true" : "false"} className={editInputClassFor("tin_no")} />
              {editFieldErrors.tin_no ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.tin_no}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
              <select name="status_id" value={form.status_id} onChange={handleChange} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30">
                <option value="1">Active</option>
                <option value="2">Inactive</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4" />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Business Details (optional)</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Trade Name</label>
                <input type="text" name="trade_name" value={form.business.trade_name} onChange={handleBizChange} onBlur={handleEditFieldBlur} maxLength={150} aria-invalid={editFieldErrors.trade_name ? "true" : "false"} className={editInputClassFor("trade_name")} />
                {editFieldErrors.trade_name ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.trade_name}</p> : null}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Type of Business</label>
                <select
                  name="business_type_id"
                  value={form.business.business_type_id}
                  onChange={handleBizChange}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="">Select type of business</option>
                  {businessTypes.map((option) => (
                    <option key={option.id} value={String(option.id)}>
                    {option.name}
                  </option>
                ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Business Email</label>
                <input type="email" name="email_address" value={form.business.email_address} onChange={handleBizChange} onBlur={handleEditFieldBlur} aria-invalid={editFieldErrors.email_address ? "true" : "false"} className={editInputClassFor("email_address")} />
                {editFieldErrors.email_address ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.email_address}</p> : null}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Business TIN</label>
                <input type="text" name="tin_number" value={form.business.tin_number} onChange={handleBizChange} onBlur={handleEditFieldBlur} inputMode="numeric" maxLength={15} placeholder="123-456-789-000" aria-invalid={editFieldErrors.tin_number ? "true" : "false"} className={editInputClassFor("tin_number")} />
                {editFieldErrors.tin_number ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.tin_number}</p> : null}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Contact Number</label>
                <input type="text" name="contact_number" value={form.business.contact_number} onChange={handleBizChange} onBlur={handleEditFieldBlur} inputMode="tel" maxLength={20} placeholder="09171234567" aria-invalid={editFieldErrors.contact_number ? "true" : "false"} className={editInputClassFor("contact_number")} />
                {editFieldErrors.contact_number ? <p className="mt-1 text-xs text-rose-600">{editFieldErrors.contact_number}</p> : null}
              </div>
              <div className="sm:col-span-2">
                <BusinessAddressMapSelector
                  value={businessAddressValue}
                  onChange={handleBusinessAddressChange}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4" />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Required Documents</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {documentTypes.map((documentType) => {
                const currentDocument = editDocumentMap.get(String(documentType.id));

                return (
                  <div
                    key={documentType.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700"
                  >
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {formatDocumentTypeLabel(documentType.name)}
                    </label>
                    {currentDocument?.filepath ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDocument({
                            title: formatDocumentTypeLabel(documentType.name),
                            filename: currentDocument.filename || "",
                            filepath: currentDocument.filepath,
                          })
                        }
                        className="mb-2 block break-all text-left text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                        title={currentDocument.filename || formatDocumentTypeLabel(documentType.name)}
                      >
                        Current: {currentDocument.filename || formatDocumentTypeLabel(documentType.name)}
                      </button>
                    ) : (
                      <div className="mb-2 text-xs font-medium text-slate-500">Current: Not uploaded</div>
                    )}
                    {canUploadRequiredDocuments ? (
                      <>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.webp"
                          onChange={(event) => handleDocumentFileChange(documentType.id, event.target.files?.[0] || null)}
                          className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-indigo-700"
                        />
                        <div className="mt-2 text-xs text-slate-500">
                          {documentFiles[documentType.id]?.name || "No new file selected"}
                        </div>
                      </>
                    ) : (
                      <div className="mt-2 text-xs text-amber-700">
                        Upload permission is disabled.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={viewOpen}
        onClose={previewDocument ? closeDocumentPreview : closeViewModal}
        title="Client Information"
        description="Client profile and business details."
        size="lg"
        footer={
          <Button variant="secondary" onClick={closeViewModal}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          <div>
            <div className="text-xs text-slate-500">Full Name</div>
            <div className="text-lg font-semibold text-slate-900">{fullName(viewClient) || "-"}</div>
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <div className="text-xs text-slate-500">First Name</div>
              <div className="font-medium text-slate-800">{normalizePersonName(viewClient?.first_name) || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Middle Name</div>
              <div className="font-medium text-slate-800">{normalizeMiddleName(viewClient?.middle_name) || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Last Name</div>
              <div className="font-medium text-slate-800">{normalizePersonName(viewClient?.last_name) || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Email</div>
              <div className="break-words font-medium text-slate-800">{viewClient?.email || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Phone</div>
              <div className="font-medium text-slate-800">{viewClient?.phone || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Date of Birth</div>
              <div className="font-medium text-slate-800">{formatDate(viewClient?.date_of_birth, undefined, "-")}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Civil Status</div>
              <div className="font-medium text-slate-800">{viewClient?.civil_status_type || "-"}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-xs text-slate-500">Address</div>
              <div className="break-words font-medium text-slate-800">{viewClient?.address || "-"}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">TIN No.</div>
              <div className="font-medium text-slate-800">{viewClient?.tin_no || "-"}</div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3" />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Business Details</h4>
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500">Trade Name</div>
                <div className="font-medium text-slate-800">{viewBusiness?.business_trade_name || viewBusiness?.business_brand || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Business Type</div>
                <div className="font-medium text-slate-800">{viewBusiness?.business_type || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Business Address</div>
                <div className="break-words font-medium text-slate-800">{viewBusiness?.business_address || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Business Email</div>
                <div className="break-words font-medium text-slate-800">{viewBusiness?.business_email || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Business TIN</div>
                <div className="font-medium text-slate-800">{viewBusiness?.business_tin || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Contact Number</div>
                <div className="font-medium text-slate-800">{viewBusiness?.business_contact || "-"}</div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3" />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Required Documents</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {documentTypes.map((documentType) => {
                const uploadedDocument = viewDocumentMap.get(String(documentType.id));

                return (
                  <div
                    key={documentType.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700"
                  >
                    <div className="mb-1 text-xs font-medium text-slate-600">
                      {formatDocumentTypeLabel(documentType.name)}
                    </div>
                    {uploadedDocument?.filepath ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDocument({
                            title: formatDocumentTypeLabel(documentType.name),
                            filename: uploadedDocument.filename || "",
                            filepath: uploadedDocument.filepath,
                          })
                        }
                        className="block break-all text-left font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                        title={uploadedDocument.filename || formatDocumentTypeLabel(documentType.name)}
                      >
                        {uploadedDocument.filename || formatDocumentTypeLabel(documentType.name)}
                      </button>
                    ) : (
                      <div className="font-medium text-slate-500">Not uploaded</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      <BusinessLocationModal
        open={locationOpen}
        onClose={closeLocationModal}
        business={locationBusiness}
        businessName={locationBusinessName}
        loading={locationLoading}
        error={locationError}
        description={`Map location for ${locationBusinessName}.`}
        loadingMessage={`Loading ${locationBusinessName}'s business address...`}
        emptyMessage="No business details are available for this client yet."
      />

      <DocumentPreviewModal
        open={Boolean(previewDocument)}
        onClose={closeDocumentPreview}
        title={previewDocument?.title || "Document"}
        filename={previewDocument?.filename || ""}
        path={previewDocument?.filepath || ""}
      />
    </div>
  );
}

