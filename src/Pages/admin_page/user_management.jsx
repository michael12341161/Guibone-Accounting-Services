import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { UserX, Users } from "lucide-react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import PasswordRequirementsPanel from "../../components/auth/PasswordRequirementsPanel";
import { Button, IconButton } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import { DataTable } from "../../components/UI/table";
import { Modal } from "../../components/UI/modal";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { useAuth } from "../../hooks/useAuth";
import {
  api,
  checkRegistrationEmailAvailability,
  DEFAULT_SECURITY_SETTINGS,
  fetchRoles,
  fetchSecuritySettings,
  fetchSpecializationTypes,
} from "../../services/api";
import { hasFeatureActionAccess } from "../../utils/module_permissions";
import { formatDate } from "../../utils/helpers";
import { validatePasswordValue } from "../../utils/passwordValidation";
import {
  collectFieldErrors,
  formatPagibigNumber,
  formatPhilhealthNumber,
  formatSssNumber,
  getFirstFieldError,
  getMaxBirthDateValue,
  getMinBirthDateValue,
  hasFieldErrors,
  validateDateOfBirth,
  validateEmail,
  validatePagibigNumber,
  validatePersonNameField,
  validatePhilhealthNumber,
  validatePhoneNumberField,
  validateSssNumber,
  validateUsername,
} from "../../utils/field_validation";
import {
  showConfirmDialog,
  showDangerConfirmDialog,
  showErrorToast,
  showSuccessToast,
} from "../../utils/feedback";
import {
  normalizeMiddleName,
  normalizeMiddleNameOrNull,
  normalizePersonName,
} from "../../utils/person_name";

const PAGE_SIZE = 10;
const TABLE_SEARCH_DEBOUNCE_MS = 250;
const EMAIL_CHECK_DEBOUNCE_MS = 400;
const ACCOUNT_TYPE_SSS = 1;
const ACCOUNT_TYPE_PAGIBIG = 2;
const ACCOUNT_TYPE_PHILHEALTH = 3;
const USER_MANAGEMENT_ERROR_TOAST_ID = "user-management-error";
const DEFAULT_SPECIALIZATION_TYPES = [
  { id: 1, name: "Tax Filing Operations" },
  { id: 2, name: "Auditing Operations" },
  { id: 3, name: "Book Keeping Operations" },
  { id: 4, name: "Accounting Operations" },
];

function isValidEmailCandidate(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? "").trim());
}

function normalizeSelectValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "";
  }

  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? String(parsed) : "";
}

function normalizeComparisonValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeRoleName(value) {
  return normalizeComparisonValue(value);
}

function resolveSpecializationName(user, specializationTypes = []) {
  const directNames = Array.isArray(user?.employee_specialization_type_names)
    ? user.employee_specialization_type_names.map((value) => String(value || "").trim()).filter(Boolean)
    : [];
  if (directNames.length > 0) {
    return directNames.join(", ");
  }

  const directName = String(user?.employee_specialization_type_name || "").trim();
  if (directName) return directName;

  const specializationIds = Array.isArray(user?.employee_specialization_type_ids)
    ? user.employee_specialization_type_ids.map(normalizeSelectValue).filter(Boolean)
    : [];
  const resolvedNames = specializationIds
    .map((specializationId) => {
      const matchedSpecialization = specializationTypes.find(
        (specialization) => String(specialization?.id ?? "") === specializationId
      );
      return String(matchedSpecialization?.name || "").trim();
    })
    .filter(Boolean);
  if (resolvedNames.length > 0) {
    return resolvedNames.join(", ");
  }

  const specializationId = normalizeSelectValue(user?.employee_specialization_type_id);
  if (!specializationId) return "";
  const matchedSpecialization = specializationTypes.find((specialization) => String(specialization?.id ?? "") === specializationId);
  return String(matchedSpecialization?.name || "").trim();
}

function resolveUserStatus(user) {
  const directStatus = String(user?.employee_status || user?.status || "").trim();
  if (directStatus) {
    return directStatus;
  }

  const statusId = Number(user?.employee_status_id ?? user?.status_id ?? 0);
  if (statusId === 1 || statusId === 3) {
    return "Active";
  }
  if (statusId === 2 || statusId === 4) {
    return "Inactive";
  }
  if (statusId === 5) {
    return "Resigned";
  }

  return user?.id ? "Active" : "-";
}

function getUserStatusPageLabel(statusValue) {
  return String(statusValue || "").trim().toLowerCase() === "inactive"
    ? "Inactive User"
    : "User Management";
}

function getStatusPillClass(status) {
  const statusText = String(status || "-").trim().toLowerCase();
  if (statusText === "active") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (statusText === "inactive") {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (statusText === "-") {
    return "border-slate-200 bg-slate-50 text-slate-600";
  }

  return "border-amber-200 bg-amber-50 text-amber-700";
}

function createInitialForm() {
  return {
    username: "",
    email: "",
    password: "",
    confirm_password: "",
    role: "",
    employee: {
      first_name: "",
      middle_name: "",
      last_name: "",
      date_of_birth: "",
      phone_number: "",
      sss_account_number: "",
      pagibig_account_number: "",
      philhealth_account_number: "",
      specialization_type_id: "",
      specialization_type_ids: [],
    },
  };
}

function normalizeSpecializationSelections(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .map((entry) => normalizeSelectValue(entry))
        .filter(Boolean)
    )
  );
}

function isClientRoleName(value) {
  return normalizeRoleName(value) === "client";
}

function findRoleChoiceByName(role, roleChoices = []) {
  const normalizedRole = normalizeRoleName(role);
  if (!normalizedRole) {
    return null;
  }

  return (Array.isArray(roleChoices) ? roleChoices : []).find(
    (roleChoice) => normalizeRoleName(roleChoice?.name) === normalizedRole
  ) || null;
}

function getRoleScopedSpecializationTypes(role, roleChoices = [], specializationTypes = []) {
  const matchedRole = findRoleChoiceByName(role, roleChoices);
  const allowedIds = normalizeSpecializationSelections(matchedRole?.specialization_type_ids);
  if (!allowedIds.length) {
    return [];
  }

  const allowedIdSet = new Set(allowedIds);
  return (Array.isArray(specializationTypes) ? specializationTypes : []).filter((specialization) =>
    allowedIdSet.has(normalizeSelectValue(specialization?.id))
  );
}

function syncEmployeeSpecializationForRole(employee, role, roleChoices = [], specializationTypes = []) {
  const currentEmployee = employee && typeof employee === "object" ? employee : {};
  const storedIds = normalizeSpecializationSelections(currentEmployee.specialization_type_ids);
  const currentPrimaryId = normalizeSelectValue(currentEmployee.specialization_type_id);
  const currentIds =
    currentPrimaryId && !storedIds.includes(currentPrimaryId) ? [...storedIds, currentPrimaryId] : storedIds;
  const allowedIds = getRoleScopedSpecializationTypes(role, roleChoices, specializationTypes)
    .map((specialization) => normalizeSelectValue(specialization?.id))
    .filter(Boolean);

  const nextIds = currentIds.filter((specializationId) => allowedIds.includes(specializationId));
  const nextPrimaryId = nextIds[0] || "";
  const idsChanged =
    nextIds.length !== storedIds.length || nextIds.some((specializationId, index) => specializationId !== storedIds[index]);

  if (!idsChanged && currentPrimaryId === nextPrimaryId) {
    return currentEmployee;
  }

  return {
    ...currentEmployee,
    specialization_type_ids: nextIds,
    specialization_type_id: nextPrimaryId,
  };
}

const USER_FIELD_ORDER = [
  "username",
  "email",
  "password",
  "confirm_password",
  "role",
  "first_name",
  "middle_name",
  "last_name",
  "date_of_birth",
  "phone_number",
  "sss_account_number",
  "pagibig_account_number",
  "philhealth_account_number",
];

/**
 * Field-level rules for the whole user form. Returns `{ field: message }` so
 * each message can be rendered under its own input instead of in a toast.
 */
function validateUserForm(form, { isCreateMode = true, maxPasswordLength } = {}) {
  const employee = form?.employee || {};

  return collectFieldErrors({
    username: () => validateUsername(form?.username, { required: true, label: "Username" }),
    email: () => validateEmail(form?.email, { required: true, label: "Email" }),
    role: () => (String(form?.role || "").trim() ? "" : "Select a role for this user."),
    password: () =>
      isCreateMode
        ? ""
        : validatePasswordValue(form?.password, { maxPasswordLength, required: false }),
    // Only meaningful once a new password has been typed: leaving both blank
    // keeps the current password, which is the documented default here.
    confirm_password: () => {
      if (isCreateMode) return "";
      const password = String(form?.password || "");
      if (!password) return "";
      const confirmation = String(form?.confirm_password || "");
      if (!confirmation) return "Re-enter the new password to confirm it.";
      return password === confirmation ? "" : "Passwords do not match.";
    },
    first_name: () =>
      validatePersonNameField(employee.first_name, { required: true, label: "First name" }),
    middle_name: () => validatePersonNameField(employee.middle_name, { label: "Middle name" }),
    last_name: () =>
      validatePersonNameField(employee.last_name, { required: true, label: "Last name" }),
    date_of_birth: () =>
      validateDateOfBirth(employee.date_of_birth, {
        label: "Date of birth",
        subject: "An employee",
      }),
    phone_number: () =>
      validatePhoneNumberField(employee.phone_number, { label: "Phone number" }),
    sss_account_number: () => validateSssNumber(employee.sss_account_number),
    pagibig_account_number: () => validatePagibigNumber(employee.pagibig_account_number),
    philhealth_account_number: () => validatePhilhealthNumber(employee.philhealth_account_number),
  });
}

function isAdminRoleName(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "admin" || normalized === "administrator";
}

function parseAccountNumberFromDetail(detail) {
  const directValue = String(detail?.account_name || "").trim();
  if (directValue) {
    return directValue;
  }

  const label = String(detail?.label || "").trim();
  if (!label) {
    return "";
  }

  const separatorIndex = label.indexOf(":");
  if (separatorIndex > -1) {
    const parsedValue = label.slice(separatorIndex + 1).trim();
    if (parsedValue) {
      return parsedValue;
    }
  }

  return "";
}

function extractAccountNumberByType(user, { id, payloadKey, aliases }) {
  const directValue = String(user?.[payloadKey] || "").trim();
  if (directValue) {
    return directValue;
  }

  if (!Array.isArray(user?.employee_financial_details)) {
    return "";
  }

  for (const detail of user.employee_financial_details) {
    const detailId = Number(detail?.id || 0);
    const detailName = String(detail?.name || detail?.label || "").toLowerCase();
    const matchedById = detailId === id;
    const matchedByName = aliases.some((alias) => detailName.includes(alias));
    if (!matchedById && !matchedByName) {
      continue;
    }

    const accountNumber = parseAccountNumberFromDetail(detail);
    if (accountNumber) {
      return accountNumber;
    }
  }

  return "";
}

function extractGovernmentAccountNumbers(user) {
  return {
    sss_account_number: extractAccountNumberByType(user, {
      id: ACCOUNT_TYPE_SSS,
      payloadKey: "employee_sss_account_number",
      aliases: ["sss"],
    }),
    pagibig_account_number: extractAccountNumberByType(user, {
      id: ACCOUNT_TYPE_PAGIBIG,
      payloadKey: "employee_pagibig_account_number",
      aliases: ["pag-ibig", "pagibig"],
    }),
    philhealth_account_number: extractAccountNumberByType(user, {
      id: ACCOUNT_TYPE_PHILHEALTH,
      payloadKey: "employee_philhealth_account_number",
      aliases: ["philhealth", "phil health"],
    }),
  };
}

function mapEmployeeFromUser(user) {
  const governmentAccounts = extractGovernmentAccountNumbers(user);

  return {
    first_name: normalizePersonName(user?.employee_first_name),
    middle_name: normalizeMiddleName(user?.employee_middle_name),
    last_name: normalizePersonName(user?.employee_last_name),
    date_of_birth: user?.employee_date_of_birth || "",
    phone_number: user?.employee_phone_number || "",
    sss_account_number: governmentAccounts.sss_account_number,
    pagibig_account_number: governmentAccounts.pagibig_account_number,
    philhealth_account_number: governmentAccounts.philhealth_account_number,
    specialization_type_id: normalizeSelectValue(user?.employee_specialization_type_id),
    specialization_type_ids: normalizeSpecializationSelections(user?.employee_specialization_type_ids),
  };
}

function prepareUserFormState(source, roleChoices = [], specializationTypes = []) {
  const baseForm = createInitialForm();
  const sourceEmployee = source?.employee && typeof source.employee === "object" ? source.employee : {};
  const sourceSpecializationIds = Array.isArray(sourceEmployee.specialization_type_ids)
    ? sourceEmployee.specialization_type_ids
    : sourceEmployee.specialization_type_id
      ? [sourceEmployee.specialization_type_id]
      : [];
  const role = String(source?.role || "");
  const nextEmployee = {
    ...baseForm.employee,
    ...sourceEmployee,
    first_name: String(sourceEmployee.first_name || ""),
    middle_name: String(sourceEmployee.middle_name || ""),
    last_name: String(sourceEmployee.last_name || ""),
    date_of_birth: String(sourceEmployee.date_of_birth || ""),
    phone_number: String(sourceEmployee.phone_number || ""),
    sss_account_number: String(sourceEmployee.sss_account_number || ""),
    pagibig_account_number: String(sourceEmployee.pagibig_account_number || ""),
    philhealth_account_number: String(sourceEmployee.philhealth_account_number || ""),
    specialization_type_id: normalizeSelectValue(sourceEmployee.specialization_type_id),
    specialization_type_ids: normalizeSpecializationSelections(sourceSpecializationIds),
  };

  return {
    ...baseForm,
    ...source,
    username: String(source?.username || ""),
    email: String(source?.email || ""),
    password: String(source?.password || ""),
    confirm_password: String(source?.confirm_password || ""),
    role,
    employee: syncEmployeeSpecializationForRole(nextEmployee, role, roleChoices, specializationTypes),
  };
}

const UserFormModal = React.memo(function UserFormModal({
  open,
  onClose,
  title,
  description,
  formId,
  submitLabel,
  loadingLabel,
  loading,
  initialForm,
  roleChoices,
  specializationTypes,
  maxPasswordLength,
  onSubmit,
  mode = "create",
}) {
  const [form, setForm] = useState(() => prepareUserFormState(initialForm, roleChoices, specializationTypes));
  const [emailCheckError, setEmailCheckError] = useState("");
  const [emailChecking, setEmailChecking] = useState(false);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const emailCheckRequestRef = useRef(0);
  const previousOpenRef = useRef(open);
  const previousInitialFormRef = useRef(initialForm);
  const isCreateMode = mode === "create";
  const fieldClassName = isCreateMode
    ? "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/30"
    : "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/30";
  const checkboxClassName = isCreateMode
    ? "h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
    : "h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500";
  const normalizedFormRole = normalizeRoleName(form.role);
  const selectedRoleChoice = useMemo(() => findRoleChoiceByName(form.role, roleChoices), [form.role, roleChoices]);
  const roleScopedSpecializationTypes = useMemo(
    () => getRoleScopedSpecializationTypes(form.role, roleChoices, specializationTypes),
    [form.role, roleChoices, specializationTypes]
  );
  const selectedSpecializationIds = useMemo(
    () => normalizeSpecializationSelections(form.employee?.specialization_type_ids),
    [form.employee?.specialization_type_ids]
  );
  const hasSelectedRole = Boolean(normalizedFormRole);

  const fieldErrors = useMemo(
    () => validateUserForm(form, { isCreateMode, maxPasswordLength }),
    [form, isCreateMode, maxPasswordLength]
  );

  // Show a message only once the user has left the field, or once they have
  // tried to submit — the same moment Gmail reveals its inline errors.
  const errorFor = useCallback(
    (field) => {
      if (!submitAttempted && !touched[field]) return "";
      return fieldErrors[field] || "";
    },
    [fieldErrors, submitAttempted, touched]
  );

  const markTouched = useCallback((event) => {
    const field = event?.target?.name;
    if (!field) return;
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  }, []);

  const inputClassFor = useCallback(
    (field) =>
      errorFor(field)
        ? fieldClassName.replace("border-slate-300", "border-rose-300")
        : fieldClassName,
    [errorFor, fieldClassName]
  );

  useEffect(() => {
    const isOpening = open && !previousOpenRef.current;
    const initialFormChanged = open && previousInitialFormRef.current !== initialForm;

    if (isOpening || initialFormChanged) {
      setForm(prepareUserFormState(initialForm, roleChoices, specializationTypes));
      setEmailCheckError("");
      setEmailChecking(false);
      setTouched({});
      setSubmitAttempted(false);
    }

    previousOpenRef.current = open;
    previousInitialFormRef.current = initialForm;
  }, [initialForm, open, roleChoices, specializationTypes]);

  useEffect(() => {
    if (!open) return;

    setForm((prev) => {
      const nextEmployee = syncEmployeeSpecializationForRole(prev.employee, prev.role, roleChoices, specializationTypes);
      if (nextEmployee === prev.employee) {
        return prev;
      }

      return {
        ...prev,
        employee: nextEmployee,
      };
    });
  }, [open, roleChoices, specializationTypes]);

  useEffect(() => {
    if (!open || !isCreateMode) {
      setEmailCheckError("");
      setEmailChecking(false);
      return undefined;
    }

    const email = String(form.email || "").trim().toLowerCase();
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
      } catch (error) {
        if (controller.signal.aborted || emailCheckRequestRef.current !== requestId) {
          return;
        }

        const status = error?.response?.status;
        const message = error?.response?.data?.message || "";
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
  }, [form.email, isCreateMode, open]);

  const handleChange = useCallback(
    (event) => {
      const { name, value } = event.target;
      setForm((prev) => {
        if (name === "role") {
          return {
            ...prev,
            role: value,
            employee: syncEmployeeSpecializationForRole(prev.employee, value, roleChoices, specializationTypes),
          };
        }

        // Clearing the password backs out of the change entirely, so a stale
        // confirmation must not linger in the now-disabled field.
        if (name === "password" && !value) {
          return { ...prev, password: "", confirm_password: "" };
        }

        return { ...prev, [name]: value };
      });
    },
    [roleChoices, specializationTypes]
  );

  const handleEmployeeChange = useCallback((event) => {
    const { name, value, options, multiple } = event.target;
    let nextValue =
      multiple && options
        ? Array.from(options)
            .filter((option) => option.selected)
            .map((option) => option.value)
        : value;

    // Keep government IDs in their canonical grouping while the user types.
    if (name === "sss_account_number") nextValue = formatSssNumber(nextValue);
    if (name === "pagibig_account_number") nextValue = formatPagibigNumber(nextValue);
    if (name === "philhealth_account_number") nextValue = formatPhilhealthNumber(nextValue);

    setForm((prev) => ({
      ...prev,
      employee: {
        ...(prev.employee || {}),
        [name]: nextValue,
      },
    }));
  }, []);

  const handleSpecializationCheckboxChange = useCallback((specializationId) => {
    setForm((prev) => {
      const currentIds = new Set(normalizeSpecializationSelections(prev.employee?.specialization_type_ids));
      const normalizedId = normalizeSelectValue(specializationId);
      if (!normalizedId) {
        return prev;
      }

      if (currentIds.has(normalizedId)) {
        currentIds.delete(normalizedId);
      } else {
        currentIds.add(normalizedId);
      }

      const nextIds = Array.from(currentIds);
      return {
        ...prev,
        employee: {
          ...(prev.employee || {}),
          specialization_type_ids: nextIds,
          specialization_type_id: nextIds[0] || "",
        },
      };
    });
  }, []);

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();
      setSubmitAttempted(true);
      if (isCreateMode && (emailCheckError || emailChecking)) {
        return;
      }
      if (hasFieldErrors(fieldErrors)) {
        return;
      }
      void onSubmit(form);
    },
    [emailCheckError, emailChecking, fieldErrors, form, isCreateMode, onSubmit]
  );

  const emailFieldClassName =
    emailCheckError || errorFor("email")
      ? fieldClassName.replace("border-slate-300", "border-rose-300")
      : fieldClassName;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="success" disabled={loading || (isCreateMode && (emailChecking || Boolean(emailCheckError)))}>
            {loading ? loadingLabel : submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-5">
        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">Account Details</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Username</label>
              <input
                type="text"
                name="username"
                value={form.username}
                onChange={handleChange}
                onBlur={markTouched}
                aria-invalid={errorFor("username") ? "true" : "false"}
                className={inputClassFor("username")}
                placeholder="e.g., johndoe"
              />
              {errorFor("username") ? <p className="mt-1 text-xs text-rose-600">{errorFor("username")}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                onBlur={markTouched}
                aria-invalid={emailCheckError || errorFor("email") ? "true" : "false"}
                className={emailFieldClassName}
                placeholder="e.g., john@example.com"
              />
              {emailChecking ? <p className="mt-1 text-xs text-slate-500">Checking email...</p> : null}
              {errorFor("email") ? <p className="mt-1 text-xs text-rose-600">{errorFor("email")}</p> : null}
              {emailCheckError && !errorFor("email") ? (
                <p className="mt-1 text-xs text-rose-600">{emailCheckError}</p>
              ) : null}
            </div>

            {!isCreateMode ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">New Password (optional)</label>
                <input
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  onBlur={markTouched}
                  maxLength={maxPasswordLength}
                  autoComplete="new-password"
                  aria-invalid={errorFor("password") ? "true" : "false"}
                  className={inputClassFor("password")}
                  placeholder="Leave blank to keep current password"
                />
                {errorFor("password") ? <p className="mt-1 text-xs text-rose-600">{errorFor("password")}</p> : null}
              </div>
            ) : null}

            {!isCreateMode ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Confirm New Password</label>
                <input
                  type="password"
                  name="confirm_password"
                  value={form.confirm_password}
                  onChange={handleChange}
                  onBlur={markTouched}
                  maxLength={maxPasswordLength}
                  autoComplete="new-password"
                  disabled={!form.password}
                  aria-invalid={errorFor("confirm_password") ? "true" : "false"}
                  className={`${inputClassFor("confirm_password")} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400`}
                  placeholder={form.password ? "Re-enter the new password" : "Enter a new password first"}
                />
                {errorFor("confirm_password") ? (
                  <p className="mt-1 text-xs text-rose-600">{errorFor("confirm_password")}</p>
                ) : null}
              </div>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Role</label>
              <select
                name="role"
                value={form.role}
                onChange={handleChange}
                onBlur={markTouched}
                aria-invalid={errorFor("role") ? "true" : "false"}
                className={inputClassFor("role")}
              >
                <option value="">Select Role</option>
                {roleChoices.map((role) => (
                  <option key={role.id} value={role.name}>
                    {role.name}
                  </option>
                ))}
              </select>
              {errorFor("role") ? <p className="mt-1 text-xs text-rose-600">{errorFor("role")}</p> : null}
            </div>

            {!isCreateMode ? (
              <div className="sm:col-span-2">
                <PasswordRequirementsPanel
                  password={form.password}
                  confirmPassword={form.confirm_password}
                  maxPasswordLength={maxPasswordLength}
                  showConfirmation
                  active={Boolean(form.password)}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4" />

        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">Employee Details</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">First Name</label>
              <input
                type="text"
                name="first_name"
                value={form.employee?.first_name || ""}
                onChange={handleEmployeeChange}
                onBlur={markTouched}
                maxLength={50}
                aria-invalid={errorFor("first_name") ? "true" : "false"}
                className={inputClassFor("first_name")}
                placeholder="e.g., John"
              />
              {errorFor("first_name") ? <p className="mt-1 text-xs text-rose-600">{errorFor("first_name")}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Middle Name</label>
              <input
                type="text"
                name="middle_name"
                value={form.employee?.middle_name || ""}
                onChange={handleEmployeeChange}
                onBlur={markTouched}
                maxLength={50}
                aria-invalid={errorFor("middle_name") ? "true" : "false"}
                className={inputClassFor("middle_name")}
                placeholder="e.g., A."
              />
              {errorFor("middle_name") ? <p className="mt-1 text-xs text-rose-600">{errorFor("middle_name")}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Last Name</label>
              <input
                type="text"
                name="last_name"
                value={form.employee?.last_name || ""}
                onChange={handleEmployeeChange}
                onBlur={markTouched}
                maxLength={50}
                aria-invalid={errorFor("last_name") ? "true" : "false"}
                className={inputClassFor("last_name")}
                placeholder="e.g., Doe"
              />
              {errorFor("last_name") ? <p className="mt-1 text-xs text-rose-600">{errorFor("last_name")}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Date of Birth</label>
              <input
                type="date"
                name="date_of_birth"
                value={form.employee?.date_of_birth || ""}
                onChange={handleEmployeeChange}
                onBlur={markTouched}
                min={getMinBirthDateValue()}
                max={getMaxBirthDateValue()}
                aria-invalid={errorFor("date_of_birth") ? "true" : "false"}
                className={inputClassFor("date_of_birth")}
              />
              {errorFor("date_of_birth") ? (
                <p className="mt-1 text-xs text-rose-600">{errorFor("date_of_birth")}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Employee must be 18 to 100 years old.</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Phone Number</label>
              <input
                type="text"
                name="phone_number"
                value={form.employee?.phone_number || ""}
                onChange={handleEmployeeChange}
                onBlur={markTouched}
                inputMode="tel"
                maxLength={20}
                aria-invalid={errorFor("phone_number") ? "true" : "false"}
                className={inputClassFor("phone_number")}
                placeholder="e.g., 09171234567"
              />
              {errorFor("phone_number") ? (
                <p className="mt-1 text-xs text-rose-600">{errorFor("phone_number")}</p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Specialization</label>
              <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-slate-300 px-3 py-2">
                {!hasSelectedRole ? (
                  <div className="text-sm text-slate-500">Select a role to view specialization options.</div>
                ) : roleScopedSpecializationTypes.length === 0 ? (
                  <div className="text-sm text-slate-500">
                    {selectedRoleChoice?.name
                      ? `No specializations are assigned to ${selectedRoleChoice.name} yet.`
                      : "No specializations are assigned to this role yet."}
                  </div>
                ) : (
                  roleScopedSpecializationTypes.map((specialization) => {
                    const specializationId = String(specialization.id);
                    const checked = selectedSpecializationIds.includes(specializationId);
                    return (
                      <label key={specialization.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleSpecializationCheckboxChange(specializationId)}
                          className={checkboxClassName}
                        />
                        <span>{specialization.name}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">Financial Details</label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">SSS</label>
                  <input
                    type="text"
                    name="sss_account_number"
                    value={form.employee?.sss_account_number || ""}
                    onChange={handleEmployeeChange}
                    onBlur={markTouched}
                    inputMode="numeric"
                    maxLength={12}
                    aria-invalid={errorFor("sss_account_number") ? "true" : "false"}
                    className={inputClassFor("sss_account_number")}
                    placeholder="34-1234567-8"
                  />
                  {errorFor("sss_account_number") ? (
                    <p className="mt-1 text-xs text-rose-600">{errorFor("sss_account_number")}</p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Pag-IBIG</label>
                  <input
                    type="text"
                    name="pagibig_account_number"
                    value={form.employee?.pagibig_account_number || ""}
                    onChange={handleEmployeeChange}
                    onBlur={markTouched}
                    inputMode="numeric"
                    maxLength={14}
                    aria-invalid={errorFor("pagibig_account_number") ? "true" : "false"}
                    className={inputClassFor("pagibig_account_number")}
                    placeholder="1234-5678-9012"
                  />
                  {errorFor("pagibig_account_number") ? (
                    <p className="mt-1 text-xs text-rose-600">{errorFor("pagibig_account_number")}</p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">PhilHealth</label>
                  <input
                    type="text"
                    name="philhealth_account_number"
                    value={form.employee?.philhealth_account_number || ""}
                    onChange={handleEmployeeChange}
                    onBlur={markTouched}
                    inputMode="numeric"
                    maxLength={14}
                    aria-invalid={errorFor("philhealth_account_number") ? "true" : "false"}
                    className={inputClassFor("philhealth_account_number")}
                    placeholder="12-345678901-2"
                  />
                  {errorFor("philhealth_account_number") ? (
                    <p className="mt-1 text-xs text-rose-600">{errorFor("philhealth_account_number")}</p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
});

export default function UserManagement({
  userStatusFilter = "active",
  pageTitle = "User Management",
  pageDescription,
  emptyMessage = "No active users found.",
  showAddUserButton = true,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { permissions } = useModulePermissions();
  const canViewUsers = hasFeatureActionAccess(user, "user-management", "view", permissions);
  const canEditUsers = hasFeatureActionAccess(user, "user-management", "edit", permissions);
  const canSetUserAccountStatus = hasFeatureActionAccess(user, "user-management", "account-status", permissions);
  const canAddUsers = hasFeatureActionAccess(user, "user-management", "add-user", permissions);
  const canManageUsers = canEditUsers || canAddUsers;
  const isInactiveUserView = String(userStatusFilter || "").trim().toLowerCase() === "inactive";
  const routePrefix = useMemo(() => {
    const firstSegment = String(pathname || "").split("/").filter(Boolean)[0];
    return firstSegment ? `/${firstSegment}` : "/admin";
  }, [pathname]);
  const canUseInactiveUserRoute = !["/secretary", "/accountant"].includes(routePrefix);
  const defaultPageDescription = canManageUsers
    ? `Manage ${isInactiveUserView ? "inactive" : "active"} staff accounts from the admin dashboard.`
    : `View ${isInactiveUserView ? "inactive" : "active"} staff accounts in read-only mode.`;
  const userManagementDescription = pageDescription || defaultPageDescription;
  const [users, setUsers] = useState([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableMeta, setTableMeta] = useState({
    total: 0,
    page: 1,
    pageSize: PAGE_SIZE,
    totalPages: 1,
  });
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewUser, setViewUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [editingUser, setEditingUser] = useState(null);
  const [specializationTypes, setSpecializationTypes] = useState(DEFAULT_SPECIALIZATION_TYPES);
  const [roleChoices, setRoleChoices] = useState([]);
  const [securitySettings, setSecuritySettings] = useState(DEFAULT_SECURITY_SETTINGS);
  const [statusActionUserId, setStatusActionUserId] = useState(null);
  const deferredSearch = useDeferredValue(search);
  const [searchQuery, setSearchQuery] = useState("");
  const addInitialForm = useMemo(() => createInitialForm(), []);
  const editInitialForm = useMemo(() => {
    if (!editingUser) {
      return addInitialForm;
    }

    return {
      ...createInitialForm(),
      username: editingUser?.username || "",
      email: editingUser?.email || "",
      password: "",
      role: editingUser?.role || "Secretary",
      employee: mapEmployeeFromUser(editingUser),
    };
  }, [addInitialForm, editingUser]);
  const viewGovernmentAccounts = useMemo(() => extractGovernmentAccountNumbers(viewUser), [viewUser]);
  const viewSpecializationName = useMemo(() => {
    return resolveSpecializationName(viewUser, specializationTypes) || "-";
  }, [specializationTypes, viewUser]);

  const reportError = useCallback((message) => {
    const normalizedMessage = String(message || "").trim();
    if (normalizedMessage) {
      showErrorToast({
        title: normalizedMessage,
        id: USER_MANAGEMENT_ERROR_TOAST_ID,
      });
    }
  }, []);

  // Called when a new action starts. It used to clear an error state that was
  // never rendered, so it did nothing visible; now it dismisses the error toast
  // so a stale message does not sit over a fresh attempt.
  const clearFeedback = useCallback(() => {
    toast.dismiss(USER_MANAGEMENT_ERROR_TOAST_ID);
  }, []);

  useEffect(() => {
    let mounted = true;

    const loadSelectionOptions = async () => {
      try {
        const [specializationRes, rolesRes] = await Promise.allSettled([
          fetchSpecializationTypes({
            params: {
              include_disabled: 0,
            },
          }),
          fetchRoles({
            params: {
              include_disabled: 0,
            },
          }),
        ]);

        if (mounted && specializationRes.status === "fulfilled") {
          const nextOptions = Array.isArray(specializationRes.value.data?.specialization_types)
            ? specializationRes.value.data.specialization_types
            : [];
          if (nextOptions.length > 0) {
            setSpecializationTypes(nextOptions);
          } else {
            setSpecializationTypes([]);
          }
        }

        if (mounted && rolesRes.status === "fulfilled") {
          const nextRoles = Array.isArray(rolesRes.value.data?.roles)
            ? rolesRes.value.data.roles.filter((role) => !isAdminRoleName(role?.name) && !isClientRoleName(role?.name))
            : [];
          setRoleChoices(nextRoles);
        }
      } catch (_) {
        // Keep the view usable even when the endpoints are unavailable.
      }
    };

    void loadSelectionOptions();
    const intervalId = startAutoRefresh(() => {
      void loadSelectionOptions();
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSearchQuery(String(deferredSearch || "").trim());
    }, TABLE_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [deferredSearch]);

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

  const applyUserList = useCallback(
    (payload) => {
      const nextUsers = Array.isArray(payload?.users) ? payload.users : [];
      const responseMeta = payload?.meta || {};
      const nextPage = Math.max(1, Number(responseMeta.page || currentPage || 1));
      const nextPageSize = Math.max(1, Number(responseMeta.page_size || PAGE_SIZE));
      const nextTotal = Math.max(0, Number(responseMeta.total || 0));
      const nextTotalPages = Math.max(1, Number(responseMeta.total_pages || 1));

      setUsers(nextUsers);
      setTableMeta({
        total: nextTotal,
        page: nextPage,
        pageSize: nextPageSize,
        totalPages: nextTotalPages,
      });
      if (nextPage !== currentPage) {
        setCurrentPage(nextPage);
      }
    },
    [currentPage]
  );

  const loadUsers = useCallback(
    async ({ signal, silent = false } = {}) => {
      if (!silent) {
        setTableLoading(true);
      }
      try {
        const response = await api.get("user_list.php", {
          signal,
          params: {
            page: currentPage,
            page_size: PAGE_SIZE,
            search: searchQuery || undefined,
            role: roleFilter !== "All" ? roleFilter : undefined,
            status: userStatusFilter,
            staff_only: 1,
          },
          // Shows the page/filter combination this tab already loaded while the
          // request runs, so paging back to a visited page is instant. Dropping
          // the spinner here too keeps it from flashing over rows already shown.
          monitoringStale: (cachedData) => {
            if (signal?.aborted) {
              return;
            }
            applyUserList(cachedData);
            setTableLoading(false);
          },
        });

        if (signal?.aborted) {
          return;
        }

        applyUserList(response?.data);
      } catch (requestError) {
        if (requestError?.code === "ERR_CANCELED" || signal?.aborted) {
          return;
        }

        if (!silent) {
          setUsers([]);
          setTableMeta({
            total: 0,
            page: 1,
            pageSize: PAGE_SIZE,
            totalPages: 1,
          });
        }
        // Was setError(...), which wrote to state nothing rendered, so a failed
        // user_list.php left an empty table with no explanation. reportError
        // toasts under a fixed id, so a repeated failure refreshes one toast
        // rather than stacking one per refresh.
        reportError(requestError?.response?.data?.message || requestError?.message || "Failed to load users.");
      } finally {
        if (!signal?.aborted && !silent) {
          setTableLoading(false);
        }
      }
    },
    [applyUserList, currentPage, reportError, roleFilter, searchQuery, userStatusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();

    void loadUsers({ signal: controller.signal, silent: false });
    const intervalId = startAutoRefresh(() => {
      void loadUsers({ silent: true });
    }, AUTO_REFRESH_INTERVAL_MS, ["users"]);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [loadUsers]);

  const openAddModal = useCallback(() => {
    if (!canAddUsers) {
      return;
    }

    clearFeedback();
    setEditingUser(null);
    setAddOpen(true);
  }, [canAddUsers, clearFeedback]);

  const openEditModal = useCallback(
    (selectedUser) => {
      if (!canEditUsers) {
        return;
      }

      clearFeedback();
      setEditingUser(selectedUser);
      setEditOpen(true);
    },
    [canEditUsers, clearFeedback]
  );

  const openViewModal = useCallback(
    (selectedUser) => {
      if (!canViewUsers) {
        return;
      }

      setViewUser(selectedUser);
      setViewOpen(true);
    },
    [canViewUsers]
  );

  const closeAddModal = useCallback(() => {
    setAddOpen(false);
    setEditingUser(null);
    clearFeedback();
  }, [clearFeedback]);

  const closeEditModal = useCallback(() => {
    setEditOpen(false);
    setEditingUser(null);
    clearFeedback();
  }, [clearFeedback]);

  const closeViewModal = useCallback(() => {
    setViewOpen(false);
    setViewUser(null);
  }, []);

  const handleCreate = useCallback(async (submittedForm) => {
    clearFeedback();

    if (!canAddUsers) {
      reportError("You do not have permission to create users.");
      return;
    }

    const validationErrors = validateUserForm(submittedForm, { isCreateMode: true });
    if (hasFieldErrors(validationErrors)) {
      reportError(getFirstFieldError(validationErrors, USER_FIELD_ORDER));
      return;
    }

    try {
      setLoading(true);

      const res = await api.post("user_create.php", {
        username: submittedForm.username,
        email: submittedForm.email,
        role: submittedForm.role,
        employee_details: {
          first_name: normalizePersonName(submittedForm.employee?.first_name),
          middle_name: normalizeMiddleNameOrNull(submittedForm.employee?.middle_name),
          last_name: normalizePersonName(submittedForm.employee?.last_name),
          date_of_birth: submittedForm.employee?.date_of_birth || null,
          phone_number: String(submittedForm.employee?.phone_number || "").trim() || null,
          sss_account_number: String(submittedForm.employee?.sss_account_number || "").trim() || null,
          pagibig_account_number: String(submittedForm.employee?.pagibig_account_number || "").trim() || null,
          philhealth_account_number: String(submittedForm.employee?.philhealth_account_number || "").trim() || null,
          specialization_type_id: normalizeSelectValue(submittedForm.employee?.specialization_type_id) || null,
          specialization_type_ids: normalizeSpecializationSelections(submittedForm.employee?.specialization_type_ids),
        },
      });

      if (!res.data?.success) {
        reportError(res.data?.message || "Failed to create user.");
        return;
      }

      setAddOpen(false);
      setEditingUser(null);
      await loadUsers();

      // The temporary password only reaches the new user by email, so when that
      // email does not go out the admin has to be told: the account exists but
      // nobody can sign in to it yet. Hold that case on screen longer.
      // No trailing period: buildToastMessage joins title and description with
      // ": ", so a period here would render as ".:".
      const emailNotice = String(res.data?.email_notification?.message || "").trim();
      const emailFailed = emailNotice !== "" && !res.data?.email_notification?.sent;
      showSuccessToast({
        title: `${submittedForm.username} was created as ${submittedForm.role}`,
        description: emailNotice || "Login details were emailed to the new user.",
        duration: emailFailed ? 6000 : undefined,
      });
    } catch (err) {
      reportError(err?.response?.data?.message || err?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  }, [canAddUsers, clearFeedback, loadUsers, reportError]);

  const handleUpdate = useCallback(async (submittedForm) => {
    clearFeedback();

    if (!canEditUsers) {
      reportError("You do not have permission to edit users.");
      return;
    }

    if (!editingUser?.id) {
      reportError("No user is selected for editing.");
      return;
    }

    const validationErrors = validateUserForm(submittedForm, {
      isCreateMode: false,
      maxPasswordLength: securitySettings.maxPasswordLength,
    });
    if (hasFieldErrors(validationErrors)) {
      reportError(getFirstFieldError(validationErrors, USER_FIELD_ORDER));
      return;
    }

    try {
      setLoading(true);

      const payload = {
        id: editingUser.id,
        username: submittedForm.username,
        email: submittedForm.email,
        role: submittedForm.role,
        employee_details: {
          first_name: normalizePersonName(submittedForm.employee?.first_name),
          middle_name: normalizeMiddleNameOrNull(submittedForm.employee?.middle_name),
          last_name: normalizePersonName(submittedForm.employee?.last_name),
          date_of_birth: submittedForm.employee?.date_of_birth || null,
          phone_number: String(submittedForm.employee?.phone_number || "").trim() || null,
          sss_account_number: String(submittedForm.employee?.sss_account_number || "").trim() || null,
          pagibig_account_number: String(submittedForm.employee?.pagibig_account_number || "").trim() || null,
          philhealth_account_number: String(submittedForm.employee?.philhealth_account_number || "").trim() || null,
          specialization_type_id: normalizeSelectValue(submittedForm.employee?.specialization_type_id) || null,
          specialization_type_ids: normalizeSpecializationSelections(submittedForm.employee?.specialization_type_ids),
        },
      };
      if (submittedForm.password) {
        payload.password = submittedForm.password;
      }

      const res = await api.post("user_update.php", payload);
      if (!res?.data?.success) {
        reportError(res?.data?.message || "Failed to update user.");
        return;
      }

      setEditOpen(false);
      setEditingUser(null);
      await loadUsers();
      showSuccessToast({
        title: `${submittedForm.username} was updated`,
        description: submittedForm.password
          ? "Profile details and password were saved."
          : "Profile details were saved.",
      });
    } catch (err) {
      reportError(err?.response?.data?.message || err?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  }, [canEditUsers, clearFeedback, editingUser, loadUsers, reportError, securitySettings.maxPasswordLength]);

  const roleOptions = useMemo(
    () => ["All", ...roleChoices.map((role) => String(role?.name || "").trim()).filter(Boolean)],
    [roleChoices]
  );

  const toggleUserStatus = useCallback(async (targetUser) => {
    if (!targetUser?.id) return;
    if (!canSetUserAccountStatus) {
      reportError("You do not have permission to change user account status.");
      return;
    }

    const currentStatus = resolveUserStatus(targetUser);
    const nextStatus = String(currentStatus).trim().toLowerCase() === "inactive" ? "Active" : "Inactive";

    if (nextStatus === "Inactive") {
      const confirmation = await showDangerConfirmDialog({
        title: "Set account to inactive?",
        text: "This user will no longer be able to log in or use forgot password until the account is reactivated.",
        confirmButtonText: "Set Inactive",
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    } else {
      const confirmation = await showConfirmDialog({
        title: "Set account to active?",
        text: "This user will be able to log in and use forgot password again.",
        confirmButtonText: "Set Active",
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    }

    setStatusActionUserId(targetUser.id);

    try {
      const response = await api.post("user_update.php", {
        action: "update_status",
        id: targetUser.id,
        employment_status: nextStatus,
      });

      if (!response?.data?.success) {
        throw new Error(response?.data?.message || "Failed to update user status.");
      }

      await loadUsers();
      showSuccessToast({
        title: nextStatus === "Active" ? "User account activated." : "User account set to inactive.",
        description:
          nextStatus === "Active"
            ? `The user can log in and use forgot password again. This user now appears on the ${getUserStatusPageLabel(nextStatus)} page.`
            : `The user can no longer log in until the account is reactivated. This user now appears on the ${getUserStatusPageLabel(nextStatus)} page.`,
      });
    } catch (requestError) {
      reportError(requestError?.response?.data?.message || requestError?.message || "Failed to update user status.");
    } finally {
      setStatusActionUserId(null);
    }
  }, [canSetUserAccountStatus, loadUsers, reportError]);

  useEffect(() => {
    setCurrentPage(1);
  }, [roleFilter, search, userStatusFilter]);

  const totalPages = Math.max(1, Number(tableMeta.totalPages || 1));
  const activePage = Math.max(1, Number(tableMeta.page || currentPage || 1));
  const pageSize = Math.max(1, Number(tableMeta.pageSize || PAGE_SIZE));
  const startIndex = tableMeta.total > 0 ? (activePage - 1) * pageSize : 0;
  const canPrev = activePage > 1;
  const canNext = activePage < totalPages;
  const visibleRowActionCount = [canViewUsers, canEditUsers].filter(Boolean).length;
  const hasRowActions = visibleRowActionCount > 0;
  const actionColumnWidth = visibleRowActionCount >= 2 ? "12%" : visibleRowActionCount === 1 ? "8%" : "0%";

  const tableRows = useMemo(
    () =>
      users.map((user, idx) => ({
        key: user.id ?? `${user.username}-${startIndex + idx}`,
        index: startIndex + idx + 1,
        specialization: resolveSpecializationName(user, specializationTypes) || "-",
        username: user.username || "-",
        email: user.email || "-",
        role: user.role || "-",
        status: resolveUserStatus(user),
        raw: user,
      })),
    [specializationTypes, startIndex, users]
  );

  const columns = useMemo(
    () => [
      { key: "index", header: "#", width: "8%" },
      { key: "username", header: "Username", width: "18%" },
      { key: "email", header: "Email", width: "24%" },
      { key: "specialization", header: "Specialization", width: "18%" },
      {
        key: "role",
        header: "Role",
        width: "10%",
        render: (value) => (
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 capitalize">
            {value || "-"}
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        width: "10%",
        render: (value, row) =>
          canSetUserAccountStatus ? (
            <button
              type="button"
              onClick={() => {
                void toggleUserStatus(row.raw);
              }}
              disabled={statusActionUserId === row.raw?.id}
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
                getStatusPillClass(value)
              } ${statusActionUserId === row.raw?.id ? "cursor-wait opacity-70" : ""}`}
              title="Click to change status"
            >
              {value || "-"}
            </button>
          ) : (
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getStatusPillClass(value)}`}>
              {value || "-"}
            </span>
          ),
      },
      ...(hasRowActions
        ? [
            {
              key: "actions",
              header: "Actions",
              align: "right",
              width: actionColumnWidth,
              render: (_, row) => (
                <div className="flex items-center justify-end gap-1">
                  {canViewUsers ? (
                    <IconButton
                      size="sm"
                      variant="secondary"
                      aria-label={`View ${row.username}`}
                      onClick={() => openViewModal(row.raw)}
                      title="View employee details"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z" />
                      </svg>
                    </IconButton>
                  ) : null}
                  {canEditUsers ? (
                    <IconButton
                      size="sm"
                      variant="secondary"
                      aria-label={`Edit ${row.username}`}
                      onClick={() => openEditModal(row.raw)}
                      title="Edit user"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm14.71-10.21a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                      </svg>
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]
        : []),
    ],
    [
      actionColumnWidth,
      canEditUsers,
      canSetUserAccountStatus,
      canViewUsers,
      hasRowActions,
      openEditModal,
      openViewModal,
      statusActionUserId,
      toggleUserStatus,
    ]
  );

  const userStatusNavLabel = isInactiveUserView ? "Active Users" : "Inactive Users";
  const userStatusNavPath = isInactiveUserView ? `${routePrefix}/users` : `${routePrefix}/users/inactive-users`;
  const showUserStatusNavButton = canViewUsers && canUseInactiveUserRoute;
  const showUserAddButton = canManageUsers && showAddUserButton;
  const showFilteredViewBadge = !showUserStatusNavButton && canManageUsers && !showAddUserButton;
  const showReadOnlyBadge = !showUserStatusNavButton && !canManageUsers;
  const showUserHeaderActions = showUserStatusNavButton || showUserAddButton || showFilteredViewBadge || showReadOnlyBadge;

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader
          action={
            showUserHeaderActions ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {showUserStatusNavButton ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(userStatusNavPath)}
                    title={userStatusNavLabel}
                  >
                    {isInactiveUserView ? <Users className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                    {userStatusNavLabel}
                  </Button>
                ) : null}
                {showUserAddButton ? (
                  <Button variant="success" size="sm" onClick={openAddModal} disabled={!canAddUsers}>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 6a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 12 6z" />
                    </svg>
                    Add User
                  </Button>
                ) : null}
                {showFilteredViewBadge ? (
                  <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-500">
                    Filtered view
                  </span>
                ) : null}
                {showReadOnlyBadge ? (
                  <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-500">
                    Read-only view
                  </span>
                ) : null}
              </div>
            ) : null
          }
        >
          <CardTitle>{pageTitle}</CardTitle>
          <CardDescription>{userManagementDescription}</CardDescription>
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
                placeholder="Search users..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="w-full sm:w-56">
              <select
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
                aria-label="Filter by role"
              >
                {roleOptions.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            columns={columns}
            rows={tableRows}
            keyField="key"
            loading={tableLoading}
            compact
            striped={false}
            emptyMessage={emptyMessage}
            className="shadow-none"
          />

          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <div className="text-xs text-slate-600">
              Showing <span className="font-medium">{tableMeta.total === 0 ? 0 : startIndex + 1}</span>-
              <span className="font-medium">{Math.min(startIndex + pageSize, tableMeta.total)}</span> of{" "}
              <span className="font-medium">{tableMeta.total}</span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (canPrev) setCurrentPage((prev) => prev - 1);
                }}
                disabled={!canPrev || tableLoading}
              >
                Previous
              </Button>

              <div className="text-xs text-slate-600">
                Page <span className="font-medium">{activePage}</span> of <span className="font-medium">{totalPages}</span>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (canNext) setCurrentPage((prev) => prev + 1);
                }}
                disabled={!canNext || tableLoading}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <UserFormModal
        open={addOpen}
        onClose={closeAddModal}
        title="Add New User"
        description="Create a new Secretary or Accountant account."
        formId="admin-add-user-form"
        submitLabel="Create User"
        loadingLabel="Creating..."
        loading={loading}
        initialForm={addInitialForm}
        roleChoices={roleChoices}
        specializationTypes={specializationTypes}
        maxPasswordLength={securitySettings.maxPasswordLength}
        onSubmit={handleCreate}
        mode="create"
      />

      <UserFormModal
        open={editOpen}
        onClose={closeEditModal}
        title="Edit User"
        description="Update account and employee details."
        formId="admin-edit-user-form"
        submitLabel="Save Changes"
        loadingLabel="Saving..."
        loading={loading}
        initialForm={editInitialForm}
        roleChoices={roleChoices}
        specializationTypes={specializationTypes}
        maxPasswordLength={securitySettings.maxPasswordLength}
        onSubmit={handleUpdate}
        mode="edit"
      />

      <Modal
        open={viewOpen}
        onClose={closeViewModal}
        title="Employee Details"
        description="View account and employee information."
        size="lg"
        footer={
          <Button variant="secondary" onClick={closeViewModal}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Account Details</h4>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500">Username</div>
                <div className="font-medium text-slate-800">{viewUser?.username || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Email</div>
                <div className="font-medium text-slate-800 break-words">{viewUser?.email || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Role</div>
                <div className="font-medium text-slate-800">{viewUser?.role || "-"}</div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3" />

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Employee Details</h4>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500">First Name</div>
                <div className="font-medium text-slate-800">{normalizePersonName(viewUser?.employee_first_name) || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Middle Name</div>
                <div className="font-medium text-slate-800">{normalizeMiddleName(viewUser?.employee_middle_name) || "None"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Last Name</div>
                <div className="font-medium text-slate-800">{normalizePersonName(viewUser?.employee_last_name) || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Date of Birth</div>
                <div className="font-medium text-slate-800">{formatDate(viewUser?.employee_date_of_birth, undefined, "-")}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Phone Number</div>
                <div className="font-medium text-slate-800">{viewUser?.employee_phone_number || "-"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Specialization</div>
                <div className="font-medium text-slate-800">{viewSpecializationName}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">SSS Account Number</div>
                <div className="font-medium text-slate-800">{viewGovernmentAccounts.sss_account_number || "None"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Pag-IBIG Account Number</div>
                <div className="font-medium text-slate-800">{viewGovernmentAccounts.pagibig_account_number || "None"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">PhilHealth Account Number</div>
                <div className="font-medium text-slate-800">{viewGovernmentAccounts.philhealth_account_number || "None"}</div>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
