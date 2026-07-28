import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  CalendarDays,
  Camera,
  Clock3,
  Eye,
  FileText,
  Hash,
  Info,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Save,
  ShieldCheck,
  Tags,
  UserRound,
} from "lucide-react";
import { Button } from "../../components/UI/buttons";
import { Modal } from "../../components/UI/modal";
import LoginCaptcha from "../../components/login_UI/login_captcha";
import { api, resolveBackendAssetUrl } from "../../services/api";
import { createCaptcha } from "../../utils/captcha";
import {
  joinPersonName,
  normalizeMiddleName,
  normalizeMiddleNameOrNull,
  normalizePersonName,
} from "../../utils/person_name";
import { showSuccessToast, useErrorToastState } from "../../utils/feedback";
import {
  getFirstFieldError,
  hasFieldErrors,
  validatePersonNameField,
  validatePhoneNumberField,
  validateSchemaField,
  validateWithSchema,
} from "../../utils/field_validation";

const EMPTY_FORM = Object.freeze({
  first_name: "",
  middle_name: "",
  last_name: "",
  phone_number: "",
});

const PROFILE_FIELD_SCHEMA = {
  first_name: (value) => validatePersonNameField(value, { required: true, label: "First name" }),
  middle_name: (value) => validatePersonNameField(value, { label: "Middle name" }),
  last_name: (value) => validatePersonNameField(value, { required: true, label: "Last name" }),
  phone_number: (value) => validatePhoneNumberField(value, { label: "Contact number" }),
};

const PROFILE_FIELD_ORDER = Object.keys(PROFILE_FIELD_SCHEMA);

const ROLE_THEMES = Object.freeze({
  admin: {
    hero: "bg-sky-800",
    focus: "focus:border-sky-400 focus:ring-sky-100",
    notice: "border-sky-200 bg-sky-50 text-sky-800",
    iconTile: "border-sky-100 bg-sky-50 text-sky-700",
    button: "bg-sky-700 text-white hover:bg-sky-800",
  },
  secretary: {
    hero: "bg-amber-800",
    focus: "focus:border-amber-400 focus:ring-amber-100",
    notice: "border-amber-200 bg-amber-50 text-amber-800",
    iconTile: "border-amber-100 bg-amber-50 text-amber-700",
    button: "bg-amber-700 text-white hover:bg-amber-800",
  },
  accountant: {
    hero: "bg-emerald-800",
    focus: "focus:border-emerald-400 focus:ring-emerald-100",
    notice: "border-emerald-200 bg-emerald-50 text-emerald-800",
    iconTile: "border-emerald-100 bg-emerald-50 text-emerald-700",
    button: "bg-emerald-700 text-white hover:bg-emerald-800",
  },
  client: {
    hero: "bg-indigo-800",
    focus: "focus:border-indigo-400 focus:ring-indigo-100",
    notice: "border-indigo-200 bg-indigo-50 text-indigo-800",
    iconTile: "border-indigo-100 bg-indigo-50 text-indigo-700",
    button: "bg-indigo-700 text-white hover:bg-indigo-800",
  },
});

const ROLE_CONFIG = Object.freeze({
  admin: {
    kind: "employee",
    fallbackName: "Admin",
    fallbackInitials: "AD",
    defaultRoleLabel: "Admin",
    roleInfoLabel: "Admin Role",
    missingProfileMessage: "No linked admin profile was found for this account.",
    notFoundMessage: "Admin profile not found.",
    loadErrorMessage: "Unable to load your admin profile right now.",
    description: "View and manage your administrator account details.",
    lockedNotice: "Role and permissions are controlled by system configuration and cannot be edited here.",
  },
  secretary: {
    kind: "employee",
    fallbackName: "Secretary",
    fallbackInitials: "SC",
    defaultRoleLabel: "Secretary",
    roleInfoLabel: "Secretary Role",
    missingProfileMessage: "No linked secretary profile was found for this account.",
    notFoundMessage: "Secretary profile not found.",
    loadErrorMessage: "Unable to load your secretary profile right now.",
    description: "View and manage your secretary account details.",
    lockedNotice: "Position and specialization are managed by the admin and cannot be edited here.",
  },
  accountant: {
    kind: "employee",
    fallbackName: "Accountant",
    fallbackInitials: "AC",
    defaultRoleLabel: "Accountant",
    roleInfoLabel: "Accountant Role",
    missingProfileMessage: "No linked accountant profile was found for this account.",
    notFoundMessage: "Accountant profile not found.",
    loadErrorMessage: "Unable to load your accountant profile right now.",
    description: "View and manage your accountant account details.",
    lockedNotice: "Position and specialization are managed by the admin and cannot be edited here.",
  },
  client: {
    kind: "client",
    fallbackName: "Client",
    fallbackInitials: "CL",
    defaultRoleLabel: "Client",
    roleInfoLabel: "Client Role",
    missingProfileMessage: "No linked client profile was found for this account.",
    notFoundMessage: "Client profile not found.",
    loadErrorMessage: "Unable to load your client profile right now.",
    description: "View and manage your client account details.",
    lockedNotice: "Client status and registration details are managed through Client Management.",
  },
});

function createGmailFlowState() {
  return {
    step: "idle",
    newEmail: "",
    pendingEmail: "",
    confirmationCode: "",
    codeExpiresInMinutes: null,
    notice: "",
    captcha: createCaptcha(),
    captchaAnswer: "",
    captchaError: "",
    error: "",
    loading: false,
    loadingAction: "",
  };
}

function normalizeRoleLabel(profile, user, defaultRoleLabel) {
  const direct = String(profile?.role_name || profile?.role || user?.role_name || user?.role || "").trim();
  if (direct) return direct;

  const roleId = Number(profile?.role_id ?? user?.role_id ?? user?.role ?? 0);
  if (roleId === 1) return "Admin";
  if (roleId === 2) return "Secretary";
  if (roleId === 3) return "Accountant";
  if (roleId === 4) return "Client";
  return defaultRoleLabel;
}

function buildFullName(profile, fallbackName) {
  const name = joinPersonName([
    profile?.first_name ?? profile?.employee_first_name,
    profile?.middle_name ?? profile?.employee_middle_name,
    profile?.last_name ?? profile?.employee_last_name,
  ]);

  if (name) return name;
  return String(profile?.email || profile?.username || fallbackName).trim() || fallbackName;
}

function buildInitials(value, fallbackInitials) {
  return (
    String(value || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || fallbackInitials
  );
}

function createFormState(profile) {
  return {
    first_name: normalizePersonName(profile?.first_name ?? profile?.employee_first_name),
    middle_name: normalizeMiddleName(profile?.middle_name ?? profile?.employee_middle_name),
    last_name: normalizePersonName(profile?.last_name ?? profile?.employee_last_name),
    phone_number: String(profile?.employee_phone_number ?? profile?.phone_number ?? profile?.phone ?? "").trim(),
  };
}

function profileEmail(profile, user) {
  return String(profile?.email || profile?.user_email || user?.email || "").trim();
}

function isValidEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function profilePhone(profile) {
  return String(profile?.employee_phone_number || profile?.phone_number || profile?.phone || "").trim();
}

function specializationLabel(profile) {
  if (Array.isArray(profile?.employee_specialization_type_names) && profile.employee_specialization_type_names.length > 0) {
    return profile.employee_specialization_type_names.filter(Boolean).join(", ");
  }
  return String(profile?.employee_specialization_type_name || "").trim();
}

function formatProfileDateTime(value) {
  const raw = String(value || "").trim();
  if (!raw) return "-";

  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${dateLabel} · ${timeLabel}`;
}

function roleScopeLabel(roleKey) {
  if (roleKey === "admin") return "Full system administration";
  if (roleKey === "secretary") return "Client appointments and scheduling";
  if (roleKey === "accountant") return "Accounting tasks and work updates";
  return "Client account access";
}

function statusToneClasses(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return "";
  if (/(approved|active|verified|complete)/.test(normalized)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (/(pending|review|waiting|process)/.test(normalized)) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  if (/(reject|declin|inactive|suspend|block|archive)/.test(normalized)) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  return "border-slate-200 bg-white text-slate-700";
}

function buildDetailSections(roleKey, profile, displayName, roleLabel, roleInfoLabel) {
  if (roleKey === "client") {
    return [
      {
        key: "personal",
        title: "Personal Information",
        hint: "Your name and contact details on record",
        icon: UserRound,
        fields: [
          { label: "Full Name", value: displayName, icon: UserRound },
          { label: "Contact Number", value: profilePhone(profile), icon: Phone },
          { label: "Address", value: profile?.address, icon: MapPin, full: true },
        ],
      },
      {
        key: "account",
        title: "Account Records",
        hint: "Registration details managed by the office",
        icon: FileText,
        fields: [
          { label: roleInfoLabel, value: roleLabel, icon: ShieldCheck },
          {
            label: "Approval Status",
            value: profile?.approval_status || profile?.status,
            icon: BadgeCheck,
            asBadge: true,
          },
          { label: "TIN", value: profile?.tin_no, icon: Hash },
          { label: "Registered", value: formatProfileDateTime(profile?.registered_at), icon: CalendarDays },
        ],
      },
    ];
  }

  return [
    {
      key: "personal",
      title: "Personal Information",
      hint: "Your name and contact details on record",
      icon: UserRound,
      fields: [
        { label: "Full Name", value: displayName, icon: UserRound },
        { label: "Contact Number", value: profilePhone(profile), icon: Phone },
      ],
    },
    {
      key: "role",
      title: "Role & Access",
      hint: "Assigned by the administrator",
      icon: ShieldCheck,
      fields: [
        { label: "Position", value: profile?.employee_position, icon: Briefcase },
        { label: "Specialization", value: specializationLabel(profile), icon: Tags },
        { label: roleInfoLabel, value: roleLabel, icon: ShieldCheck },
        {
          label: roleKey === "admin" ? "Permissions" : "Work Scope",
          value: roleScopeLabel(roleKey),
          icon: KeyRound,
          full: true,
        },
      ],
    },
  ];
}

function SectionCard({ icon: Icon, title, hint, action, theme, children }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${theme.iconTile}`}>
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
            {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
          </div>
        </div>

        {action}
      </header>

      <div className="px-4 py-4">{children}</div>
    </section>
  );
}

function FieldGrid({ children }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>;
}

function InfoField({ label, value, icon: Icon, full = false, asBadge = false }) {
  const text = String(value ?? "").trim();
  const badgeTone = asBadge && text ? statusToneClasses(text) : "";

  return (
    <div
      className={`rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 ${full ? "sm:col-span-2" : ""}`}
    >
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" /> : null}
        <span className="truncate">{label}</span>
      </div>

      {badgeTone ? (
        <span className={`mt-1.5 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeTone}`}>
          {text}
        </span>
      ) : (
        <p className="mt-1 break-words text-sm font-medium text-slate-900">{text || "—"}</p>
      )}
    </div>
  );
}

function ProfileInput({ label, value, onChange, onBlur, placeholder, theme, hint, error, maxLength, inputMode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        {label}
      </span>
      <input
        type="text"
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        maxLength={maxLength}
        inputMode={inputMode}
        aria-invalid={error ? "true" : "false"}
        className={`w-full rounded-lg border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:ring-4 ${
          error ? "border-rose-400 focus:ring-rose-500/20" : `border-slate-300 ${theme.focus}`
        }`}
        placeholder={placeholder}
      />
      {error ? (
        <span className="mt-1 block text-xs text-rose-600">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      ) : null}
    </label>
  );
}

export default function SharedProfileModal({
  open,
  onClose,
  user,
  onProfileUpdated,
  readOnly = false,
  roleKey = "admin",
  copy = null,
}) {
  const baseConfig = ROLE_CONFIG[roleKey] || ROLE_CONFIG.admin;
  const profileCopy = useMemo(
    () => ({
      ...baseConfig,
      ...(copy && typeof copy === "object" ? copy : {}),
    }),
    [baseConfig, copy]
  );
  const theme = ROLE_THEMES[roleKey] || ROLE_THEMES.admin;
  const profileKind = baseConfig.kind;
  const sessionUserId = Number(user?.id ?? user?.User_ID ?? user?.user_id ?? 0);
  const sessionClientId = Number(
    user?.client_id ?? user?.Client_ID ?? user?.Client_id ?? user?.clientId ?? 0
  );

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useErrorToastState("");
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [, setSaveError] = useErrorToastState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [gmailFlow, setGmailFlow] = useState(() => createGmailFlowState());
  const fileInputRef = useRef(null);

  const activeUserId = Number(profile?.user_id ?? profile?.User_id ?? sessionUserId ?? 0);
  const activeClientId = Number(
    profile?.id ?? profile?.client_id ?? user?.client_id ?? user?.Client_ID ?? sessionClientId ?? 0
  );

  const loadProfile = useCallback(
    async ({ showLoading = true } = {}) => {
      try {
        if (showLoading) setLoading(true);
        setError("");

        if (profileKind === "client") {
          if (!(sessionClientId > 0)) {
            setProfile(null);
            setForm(EMPTY_FORM);
            setError(profileCopy.missingProfileMessage);
            return;
          }

          const clientRes = await api.get("client_list.php", {
            params: {
              client_id: sessionClientId,
              profile_only: 1,
            },
          });
          const clients = Array.isArray(clientRes?.data?.clients) ? clientRes.data.clients : [];
          const nextProfile = clients[0] || null;

          if (!nextProfile) {
            throw new Error(profileCopy.notFoundMessage);
          }

          setProfile(nextProfile);
          setForm(createFormState(nextProfile));
          return;
        }

        if (!(sessionUserId > 0)) {
          setProfile(null);
          setForm(EMPTY_FORM);
          setError(profileCopy.missingProfileMessage);
          return;
        }

        const usersRes = await api.get("user_list.php", {
          params: { user_id: sessionUserId },
        });
        const nextProfile =
          usersRes?.data?.user ||
          (Array.isArray(usersRes?.data?.users) ? usersRes.data.users[0] : null) ||
          null;

        if (!nextProfile) {
          throw new Error(profileCopy.notFoundMessage);
        }

        setProfile(nextProfile);
        setForm(createFormState(nextProfile));
      } catch (loadError) {
        setProfile(null);
        setForm(EMPTY_FORM);
        setError(
          loadError?.response?.data?.message ||
            loadError?.message ||
            profileCopy.loadErrorMessage
        );
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [
      profileCopy.loadErrorMessage,
      profileCopy.missingProfileMessage,
      profileCopy.notFoundMessage,
      profileKind,
      sessionClientId,
      sessionUserId,
      setError,
    ]
  );

  useEffect(() => {
    if (!open) {
      setIsEditing(false);
      setSaveError("");
      setGmailFlow(createGmailFlowState());
      return;
    }

    loadProfile();
  }, [open, loadProfile, setSaveError]);

  useEffect(() => {
    if (!readOnly) return;
    setIsEditing(false);
  }, [readOnly]);

  const displayName = useMemo(
    () => buildFullName(profile || user, profileCopy.fallbackName),
    [profile, profileCopy.fallbackName, user]
  );
  const initials = useMemo(
    () => buildInitials(displayName, profileCopy.fallbackInitials),
    [displayName, profileCopy.fallbackInitials]
  );
  const roleLabel = useMemo(
    () => normalizeRoleLabel(profile, user, profileCopy.defaultRoleLabel),
    [profile, profileCopy.defaultRoleLabel, user]
  );
  const profileImageUrl = useMemo(
    () => resolveBackendAssetUrl(profile?.profile_image || user?.profile_image),
    [profile, user]
  );
  const currentEmail = useMemo(() => profileEmail(profile, user), [profile, user]);
  const lastUpdatedLabel = useMemo(
    () => formatProfileDateTime(profile?.updated_at ?? user?.updated_at ?? profile?.registered_at),
    [profile, user]
  );
  const detailSections = useMemo(
    () => buildDetailSections(roleKey, profile || {}, displayName, roleLabel, profileCopy.roleInfoLabel),
    [displayName, profile, profileCopy.roleInfoLabel, roleKey, roleLabel]
  );
  const busy = saving || uploadingImage || gmailFlow.loading;
  const heroSpecialization = specializationLabel(profile);
  const canUploadImage = isEditing && !readOnly;

  const handleClose = () => {
    if (busy) return;
    setIsEditing(false);
    setSaveError("");
    setGmailFlow(createGmailFlowState());
    onClose?.();
  };

  const handleChange = (field) => (event) => {
    const value = event?.target?.value ?? "";
    setFieldErrors((current) => (current[field] ? { ...current, [field]: "" } : current));
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleFieldBlur = (field) => (event) => {
    const value = event?.target?.value ?? "";
    setFieldErrors((current) => ({
      ...current,
      [field]: validateSchemaField(PROFILE_FIELD_SCHEMA, field, value),
    }));
  };

  const handleStartEdit = () => {
    if (readOnly) return;
    setForm(createFormState(profile));
    setFieldErrors({});
    setSaveError("");
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setForm(createFormState(profile));
    setSaveError("");
    setIsEditing(false);
  };

  const handleChooseImage = () => {
    if (readOnly || uploadingImage || saving) return;
    fileInputRef.current?.click();
  };

  const mergeProfileUpdate = (nextProfile) => {
    if (!nextProfile || typeof nextProfile !== "object") return;

    setProfile((current) => ({
      ...(current || {}),
      ...nextProfile,
    }));
    onProfileUpdated?.(nextProfile);
  };

  const handleImageSelected = async (event) => {
    const file = event?.target?.files?.[0] || null;
    if (!file) return;

    const normalizedName = String(file.name || "").toLowerCase();
    const isAllowed = [".jpg", ".jpeg", ".png", ".gif", ".webp"].some((extension) =>
      normalizedName.endsWith(extension)
    );

    if (!isAllowed) {
      setSaveError("Please upload a JPG, PNG, GIF, or WEBP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setSaveError("Profile image must be 5MB or smaller.");
      event.target.value = "";
      return;
    }

    setUploadingImage(true);
    setSaveError("");

    try {
      const formData = new FormData();
      formData.append("action", "update_profile_image");
      formData.append("profile_image", file);

      let res;
      if (profileKind === "client") {
        formData.append("client_id", String(activeClientId));
        res = await api.post("client_create.php", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        formData.append("id", String(activeUserId));
        res = await api.post("user_update.php", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Unable to upload profile image.");
      }

      const nextProfile = profileKind === "client" ? res?.data?.client : res?.data?.user;
      mergeProfileUpdate(nextProfile || null);
      showSuccessToast(res?.data?.message || "Profile image uploaded successfully.");
    } catch (uploadError) {
      setSaveError(
        uploadError?.response?.data?.message ||
          uploadError?.message ||
          "Unable to upload profile image right now."
      );
    } finally {
      setUploadingImage(false);
      event.target.value = "";
    }
  };

  const handleSave = async () => {
    if (readOnly) return;

    const firstName = normalizePersonName(form.first_name);
    const middleName = normalizeMiddleName(form.middle_name);
    const lastName = normalizePersonName(form.last_name);
    const phoneNumber = String(form.phone_number || "").trim();

    const validationErrors = validateWithSchema(PROFILE_FIELD_SCHEMA, form);
    setFieldErrors(validationErrors);
    if (hasFieldErrors(validationErrors)) {
      setSaveError(getFirstFieldError(validationErrors, PROFILE_FIELD_ORDER));
      return;
    }

    if (!currentEmail) {
      setSaveError("Gmail is required. Use Change Gmail to update it securely.");
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const res =
        profileKind === "client"
          ? await api.post("client_create.php", {
              action: "update",
              client_id: activeClientId,
              first_name: firstName,
              middle_name: normalizeMiddleNameOrNull(middleName),
              last_name: lastName,
              email: currentEmail,
              phone: phoneNumber || null,
              tin_no: profile?.tin_no ?? null,
              status_id: profile?.status_id ?? 1,
            })
          : await api.post("user_update.php", {
              id: activeUserId,
              email: currentEmail,
              employee_details: {
                first_name: firstName,
                middle_name: normalizeMiddleNameOrNull(middleName),
                last_name: lastName,
                phone_number: phoneNumber || null,
              },
            });

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Unable to update profile.");
      }

      const nextProfile = profileKind === "client" ? res?.data?.client : res?.data?.user;
      if (nextProfile) {
        setProfile((current) => ({
          ...(current || {}),
          ...nextProfile,
        }));
        setForm(createFormState(nextProfile));
        onProfileUpdated?.(nextProfile);
      }

      setIsEditing(false);
      showSuccessToast(res?.data?.message || "Profile updated successfully.");
    } catch (saveProfileError) {
      setSaveError(
        saveProfileError?.response?.data?.message ||
          saveProfileError?.message ||
          "Unable to update profile right now."
      );
    } finally {
      setSaving(false);
    }
  };

  const setGmailBusy = (loading, loadingAction = "") => {
    setGmailFlow((current) => ({
      ...current,
      loading,
      loadingAction: loading ? loadingAction : "",
    }));
  };

  const updateGmailFlow = (patch) => {
    setGmailFlow((current) => ({
      ...current,
      ...patch,
    }));
  };

  const handleStartGmailChange = () => {
    if (readOnly || !(activeUserId > 0)) return;

    setGmailFlow((current) => ({
      ...createGmailFlowState(),
      newEmail: current.newEmail || "",
      step: "new-email",
    }));
  };

  const applyGmailChange = async (nextEmail, confirmationCode) => {
    const res = await api.post("user_update.php", {
      action: "verify_gmail_change_otp",
      id: activeUserId,
      new_email: nextEmail,
      code: confirmationCode,
    });

    if (!res?.data?.success) {
      throw new Error(res?.data?.message || "Unable to change Gmail.");
    }

    const nextUser = res?.data?.user || {};
    const updatedEmail = nextUser.email || nextEmail;
    const nextProfile = {
      email: updatedEmail,
      user_email: updatedEmail,
      username: nextUser.username ?? profile?.username ?? user?.username ?? null,
      updated_at: nextUser.updated_at ?? profile?.updated_at ?? null,
    };

    setProfile((current) => ({
      ...(current || {}),
      ...nextProfile,
    }));
    onProfileUpdated?.({
      ...nextUser,
      ...nextProfile,
    });
    setGmailFlow(createGmailFlowState());
    showSuccessToast(res?.data?.message || "Gmail address changed successfully.");
  };

  const handleConfirmGmailChange = async () => {
    const nextEmail = String(gmailFlow.newEmail || "").trim().toLowerCase();
    if (!nextEmail) {
      updateGmailFlow({ error: "Enter your new Gmail address." });
      return;
    }

    if (!isValidEmailAddress(nextEmail)) {
      updateGmailFlow({ error: "Enter a valid new Gmail address." });
      return;
    }

    if (nextEmail === String(currentEmail || "").trim().toLowerCase()) {
      updateGmailFlow({ error: "New Gmail must be different from your current Gmail." });
      return;
    }

    if (parseInt(gmailFlow.captchaAnswer, 10) !== gmailFlow.captcha.a + gmailFlow.captcha.b) {
      setGmailFlow((current) => ({
        ...current,
        captcha: createCaptcha(),
        captchaAnswer: "",
        captchaError: "Incorrect answer to the math question.",
      }));
      return;
    }

    setGmailBusy(true, "send-code");
    updateGmailFlow({ error: "", captchaError: "", notice: "" });

    try {
      const res = await api.post("user_update.php", {
        action: "request_gmail_change_otp",
        id: activeUserId,
        new_email: nextEmail,
      });

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Unable to send the confirmation code.");
      }

      setGmailFlow((current) => ({
        ...current,
        step: "code",
        pendingEmail: nextEmail,
        newEmail: nextEmail,
        confirmationCode: "",
        codeExpiresInMinutes: res?.data?.code_expires_in_minutes || null,
        notice: res?.data?.message || "Confirmation code sent to your current Gmail.",
        error: "",
        captchaError: "",
        loading: false,
        loadingAction: "",
      }));
      showSuccessToast(res?.data?.message || "Confirmation code sent to your current Gmail.");
    } catch (sendError) {
      setGmailFlow((current) => ({
        ...current,
        error:
          sendError?.response?.data?.message ||
          sendError?.message ||
          "Unable to send the confirmation code right now.",
        loading: false,
        loadingAction: "",
      }));
    }
  };

  const handleVerifyGmailChangeCode = async () => {
    const pendingEmail = String(gmailFlow.pendingEmail || gmailFlow.newEmail || "").trim().toLowerCase();
    const confirmationCode = String(gmailFlow.confirmationCode || "").trim();

    if (!pendingEmail || !isValidEmailAddress(pendingEmail)) {
      updateGmailFlow({ error: "Request a new Gmail confirmation code first." });
      return;
    }

    if (!/^\d{6}$/.test(confirmationCode)) {
      updateGmailFlow({ error: "Enter the 6-digit confirmation code." });
      return;
    }

    setGmailBusy(true, "verify-code");
    updateGmailFlow({ error: "" });

    try {
      await applyGmailChange(pendingEmail, confirmationCode);
    } catch (changeError) {
      setGmailFlow((current) => ({
        ...current,
        error:
          changeError?.response?.data?.message ||
          changeError?.message ||
          "Unable to change Gmail right now.",
        loading: false,
        loadingAction: "",
      }));
    }
  };

  const footer = readOnly ? (
    <Button variant="secondary" onClick={handleClose} disabled={busy}>
      Close
    </Button>
  ) : isEditing ? (
    <>
      <Button variant="secondary" onClick={handleCancelEdit} disabled={busy}>
        Cancel
      </Button>
      <Button onClick={handleSave} disabled={busy} className={theme.button}>
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : "Save Changes"}
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={handleClose} disabled={busy}>
        Close
      </Button>
      <Button onClick={handleStartEdit} disabled={loading || busy || !profile} className={theme.button}>
        <Pencil className="h-4 w-4" />
        Edit Profile
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="My Profile"
      description={readOnly ? "View this client account in read-only mode while signed in from a staff account." : profileCopy.description}
      size="lg"
      footer={footer}
      bodyClassName="bg-slate-50/70"
    >
      {loading ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-xl bg-slate-200/70" />
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="h-4 w-44 animate-pulse rounded bg-slate-200/70" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
            </div>
          </div>
          <div className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
        </div>
      ) : error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : (
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
            onChange={handleImageSelected}
            className="hidden"
          />

          <div className={`overflow-hidden rounded-xl px-5 py-5 text-white shadow-sm ring-1 ring-black/5 sm:px-6 ${theme.hero}`}>
            <div className="flex flex-col gap-5 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-5 md:flex-1">
                <div className="shrink-0">
                  <div className="relative">
                    {profileImageUrl ? (
                      <img
                        src={profileImageUrl}
                        alt={displayName}
                        className="h-20 w-20 rounded-xl object-cover ring-2 ring-white/25 sm:h-24 sm:w-24"
                      />
                    ) : (
                      <div className="grid h-20 w-20 place-items-center rounded-xl bg-white/10 text-xl font-bold tracking-wide ring-2 ring-white/25 sm:h-24 sm:w-24 sm:text-2xl">
                        {initials}
                      </div>
                    )}

                    {canUploadImage ? (
                      <button
                        type="button"
                        onClick={handleChooseImage}
                        disabled={uploadingImage || saving}
                        title="Change profile photo"
                        aria-label="Change profile photo"
                        className="absolute -bottom-2 -right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-700 shadow-md ring-1 ring-slate-200 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  {canUploadImage ? (
                    <p className="mt-3 text-center text-[10px] font-medium text-white/70">
                      {uploadingImage ? "Uploading..." : "JPG, PNG, GIF, WEBP"}
                    </p>
                  ) : null}
                </div>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white ring-1 ring-white/20">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {roleLabel}
                    </span>
                    {heroSpecialization ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/90 ring-1 ring-white/15">
                        <Tags className="h-3.5 w-3.5" />
                        {heroSpecialization}
                      </span>
                    ) : null}
                  </div>

                  <h3 className="mt-3 break-words text-xl font-semibold leading-tight text-white sm:text-2xl">
                    {displayName}
                  </h3>

                  <div className="mt-2 flex flex-col items-center gap-1.5 text-sm text-white/80 sm:items-start">
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span className="break-all">{currentEmail || "—"}</span>
                    </span>
                    {profilePhone(profile) ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        {profilePhone(profile)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="w-full shrink-0 border-t border-white/15 pt-4 md:w-auto md:max-w-[10.5rem] md:border-l md:border-t-0 md:pl-5 md:pt-0">
                <div className="flex items-center justify-center gap-2.5 md:flex-col md:items-start md:gap-1">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                    <Clock3 className="h-3.5 w-3.5" />
                    Last Updated
                  </span>
                  <span className="break-words text-xs font-semibold text-white">{lastUpdatedLabel}</span>
                </div>
              </div>
            </div>
          </div>

          {readOnly ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <Eye className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Staff access to client accounts is view-only. Editing and uploads are disabled.</span>
            </div>
          ) : null}

          {isEditing && !readOnly ? (
            <SectionCard
              icon={Pencil}
              title="Edit Personal Information"
              hint="Only the fields below can be changed"
              theme={theme}
            >
              <FieldGrid>
                <ProfileInput
                  label="First Name"
                  value={form.first_name}
                  onChange={handleChange("first_name")}
                  onBlur={handleFieldBlur("first_name")}
                  maxLength={50}
                  error={fieldErrors.first_name}
                  placeholder="Enter first name"
                  theme={theme}
                />
                <ProfileInput
                  label="Middle Name"
                  value={form.middle_name}
                  onChange={handleChange("middle_name")}
                  onBlur={handleFieldBlur("middle_name")}
                  maxLength={50}
                  error={fieldErrors.middle_name}
                  placeholder="Optional"
                  theme={theme}
                />
                <ProfileInput
                  label="Last Name"
                  value={form.last_name}
                  onChange={handleChange("last_name")}
                  onBlur={handleFieldBlur("last_name")}
                  maxLength={50}
                  error={fieldErrors.last_name}
                  placeholder="Enter last name"
                  theme={theme}
                />
                <ProfileInput
                  label="Contact Number"
                  value={form.phone_number}
                  onChange={handleChange("phone_number")}
                  onBlur={handleFieldBlur("phone_number")}
                  maxLength={20}
                  inputMode="tel"
                  error={fieldErrors.phone_number}
                  placeholder="09171234567"
                  theme={theme}
                />
              </FieldGrid>

              <div className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs ${theme.notice}`}>
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{profileCopy.lockedNotice}</span>
              </div>
            </SectionCard>
          ) : (
            detailSections.map((section) => (
              <SectionCard
                key={section.key}
                icon={section.icon}
                title={section.title}
                hint={section.hint}
                theme={theme}
              >
                <FieldGrid>
                  {section.fields.map((field) => (
                    <InfoField
                      key={field.label}
                      label={field.label}
                      value={field.value}
                      icon={field.icon}
                      full={field.full}
                      asBadge={field.asBadge}
                    />
                  ))}
                </FieldGrid>
              </SectionCard>
            ))
          )}

          <SectionCard
            icon={Lock}
            title="Account & Security"
            hint="Sign-in address used for notifications and recovery"
            theme={theme}
            action={
              !readOnly ? (
                <Button
                  size="sm"
                  onClick={handleStartGmailChange}
                  disabled={gmailFlow.loading || !(activeUserId > 0)}
                  className={theme.button}
                >
                  <ShieldCheck className="h-4 w-4" />
                  {gmailFlow.loadingAction === "send-code"
                    ? "Sending..."
                    : gmailFlow.loadingAction === "verify-code"
                      ? "Verifying..."
                      : "Change Gmail"}
                </Button>
              ) : null
            }
          >
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600">
                <Mail className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Gmail Address
                </div>
                <div className="break-all text-sm font-medium text-slate-900">{currentEmail || "—"}</div>
              </div>
            </div>

            {gmailFlow.step === "new-email" ? (
              <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Step 1 of 2 &middot; Request Code
                </div>

                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                    New Gmail
                  </span>
                  <input
                    type="email"
                    value={gmailFlow.newEmail}
                    onChange={(event) =>
                      updateGmailFlow({
                        newEmail: event.target.value,
                        pendingEmail: "",
                        confirmationCode: "",
                        codeExpiresInMinutes: null,
                        notice: "",
                        error: "",
                        captchaError: "",
                      })
                    }
                    className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:ring-4 ${theme.focus}`}
                    placeholder="name@gmail.com"
                  />
                  <span className="mt-1 block text-xs text-slate-500">
                    A confirmation code will be sent to your current Gmail.
                  </span>
                </label>

                <LoginCaptcha
                  a={gmailFlow.captcha.a}
                  b={gmailFlow.captcha.b}
                  sum={gmailFlow.captchaAnswer}
                  error={gmailFlow.captchaError}
                  onChange={(event) =>
                    updateGmailFlow({
                      captchaAnswer: event.target.value.replace(/\D/g, ""),
                      captchaError: "",
                    })
                  }
                  onRefresh={() =>
                    updateGmailFlow({
                      captcha: createCaptcha(),
                      captchaAnswer: "",
                      captchaError: "",
                    })
                  }
                />

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setGmailFlow(createGmailFlowState())}
                    disabled={gmailFlow.loading}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleConfirmGmailChange}
                    disabled={gmailFlow.loading}
                    className={theme.button}
                  >
                    <Mail className="h-4 w-4" />
                    {gmailFlow.loadingAction === "send-code" ? "Sending..." : "Send Code"}
                  </Button>
                </div>
              </div>
            ) : null}

            {gmailFlow.step === "code" ? (
              <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Step 2 of 2 &middot; Confirm Code
                </div>

                {gmailFlow.notice ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {gmailFlow.notice}
                    {gmailFlow.codeExpiresInMinutes ? ` Expires in ${gmailFlow.codeExpiresInMinutes} minutes.` : ""}
                  </div>
                ) : null}

                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Confirmation Code
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={gmailFlow.confirmationCode}
                    onChange={(event) =>
                      updateGmailFlow({
                        confirmationCode: event.target.value.replace(/\D/g, "").slice(0, 6),
                        error: "",
                      })
                    }
                    className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-center text-base font-semibold tracking-[0.4em] text-slate-900 outline-none transition focus:ring-4 ${theme.focus}`}
                    placeholder="000000"
                  />
                </label>

                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  Pending Gmail:
                  <span className="break-all font-semibold text-slate-700">
                    {gmailFlow.pendingEmail || gmailFlow.newEmail}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      updateGmailFlow({
                        step: "new-email",
                        pendingEmail: "",
                        confirmationCode: "",
                        codeExpiresInMinutes: null,
                        notice: "",
                        error: "",
                        captcha: createCaptcha(),
                        captchaAnswer: "",
                        captchaError: "",
                      })
                    }
                    disabled={gmailFlow.loading}
                  >
                    Back
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setGmailFlow(createGmailFlowState())}
                    disabled={gmailFlow.loading}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleVerifyGmailChangeCode}
                    disabled={gmailFlow.loading}
                    className={theme.button}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {gmailFlow.loadingAction === "verify-code" ? "Verifying..." : "Verify and Change"}
                  </Button>
                </div>
              </div>
            ) : null}

            {gmailFlow.error ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{gmailFlow.error}</span>
              </div>
            ) : null}
          </SectionCard>
        </div>
      )}
    </Modal>
  );
}
