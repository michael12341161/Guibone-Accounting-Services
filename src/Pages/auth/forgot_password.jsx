import React, { useEffect, useMemo, useState } from "react";
import ForgotPasswordForm from "../../components/auth/ForgotPasswordForm";
import { Modal } from "../../components/UI/modal";
import {
  api,
  apiSession,
  DEFAULT_SECURITY_SETTINGS,
  fetchSecuritySettings,
  normalizeSecuritySettings,
} from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import { showSuccessToast, useErrorToastState } from "../../utils/feedback";
import {
  validatePasswordValue,
} from "../../utils/passwordValidation";

const DEFAULT_CODE_EXPIRY_MINUTES = 5;
const DEFAULT_RESET_WINDOW_MINUTES = 15;
const FORGOT_PASSWORD_STEPS = [
  { id: "email", label: "Email" },
  { id: "code", label: "Code" },
  { id: "reset", label: "Password" },
  { id: "done", label: "Done" },
];

function normalizePositiveMinutes(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeNonNegativeInt(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizeNonNegativeDays(value, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function resolvePasswordExpiryDays(overrideValue, securitySettings) {
  if (overrideValue !== null && overrideValue !== undefined && overrideValue !== "") {
    return normalizeNonNegativeDays(overrideValue, 0);
  }

  return normalizeNonNegativeDays(securitySettings?.passwordExpiryDays);
}

function formatMinutesLabel(minutes) {
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function formatDaysLabel(days) {
  return `${days} day${days === 1 ? "" : "s"}`;
}

function formatCountdownLabel(totalSeconds) {
  const seconds = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ForgotPasswordModal({
  open,
  onClose,
  defaultEmail = "",
  passwordExpiryDaysOverride = null,
  securitySettingsOverride = null,
  required = false,
}) {
  const { login } = useAuth();
  const [step, setStep] = useState("email"); // email | code | reset | done
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [securitySettings, setSecuritySettings] = useState(() =>
    securitySettingsOverride && typeof securitySettingsOverride === "object"
      ? normalizeSecuritySettings(securitySettingsOverride)
      : DEFAULT_SECURITY_SETTINGS
  );
  const [codeExpiryMinutes, setCodeExpiryMinutes] = useState(DEFAULT_CODE_EXPIRY_MINUTES);
  const [resetWindowMinutes, setResetWindowMinutes] = useState(DEFAULT_RESET_WINDOW_MINUTES);
  // How many wrong codes are still allowed, and the wait the server imposes once
  // they run out. Both are reported by the backend, which is what enforces them.
  const [codeAttemptsRemaining, setCodeAttemptsRemaining] = useState(null);
  const [codeMaxAttempts, setCodeMaxAttempts] = useState(null);
  const [codeCooldownSeconds, setCodeCooldownSeconds] = useState(0);

  const [loading, setLoading] = useState(false);
  const [, setError] = useErrorToastState("");

  const codeCooldownActive = codeCooldownSeconds > 0;
  // A required reset normally holds the card open until it is done. A cooldown
  // is the one case where there is nothing left to hold it open for - the server
  // will not issue a code for minutes - and this card sits on the login page, so
  // letting it go leads back to the sign-in form rather than past it.
  const canClose = !loading && (!required || step === "done" || codeCooldownActive);
  const activeStepIndex = Math.max(
    0,
    FORGOT_PASSWORD_STEPS.findIndex((item) => item.id === step)
  );
  const progressPercent = Math.round(((activeStepIndex + 1) / FORGOT_PASSWORD_STEPS.length) * 100);

  useEffect(() => {
    if (!open) return;
    setEmail(String(defaultEmail || "").trim());
  }, [defaultEmail, open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    if (securitySettingsOverride && typeof securitySettingsOverride === "object") {
      setSecuritySettings(normalizeSecuritySettings(securitySettingsOverride));
      return undefined;
    }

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
  }, [open, securitySettingsOverride]);

  // Counts the lockout down in place so the disabled buttons say when they come
  // back rather than leaving the user to guess.
  useEffect(() => {
    if (!codeCooldownActive) {
      return undefined;
    }

    const timer = setInterval(() => {
      setCodeCooldownSeconds((seconds) => (seconds <= 1 ? 0 : seconds - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [codeCooldownActive]);

  const close = (force = false) => {
    if (!force && !canClose) return;

    setStep("email");
    setEmail("");
    setCode("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setCodeExpiryMinutes(DEFAULT_CODE_EXPIRY_MINUTES);
    setResetWindowMinutes(DEFAULT_RESET_WINDOW_MINUTES);
    setCodeAttemptsRemaining(null);
    setCodeMaxAttempts(null);
    setCodeCooldownSeconds(0);
    onClose?.();
  };

  /**
   * Reads the attempt budget out of any password-reset reply and returns whether
   * the budget is now spent. The server has already thrown the code away at that
   * point, so the caller sends the user back to ask for a new one.
   */
  const applyCodeAttemptState = (payload) => {
    if (!payload || typeof payload !== "object") {
      return false;
    }

    const remaining = normalizeNonNegativeInt(payload.code_attempts_remaining);
    if (remaining !== null) {
      setCodeAttemptsRemaining(remaining);
    }

    const maxAttempts = normalizeNonNegativeInt(payload.code_max_attempts);
    if (maxAttempts !== null) {
      setCodeMaxAttempts(maxAttempts);
    }

    // Any wait the server reports drives the countdown, whether it came from
    // spent guesses or from asking for too many codes. The server counts both
    // against the address, so a reopened card is told about a wait it did not
    // start itself.
    const retryAfterSeconds = normalizeNonNegativeInt(payload.retry_after_seconds);
    if (retryAfterSeconds !== null) {
      setCodeCooldownSeconds(retryAfterSeconds);
    }

    if (!payload.code_attempts_exhausted) {
      return false;
    }

    setCode("");
    setCodeAttemptsRemaining(0);
    return true;
  };

  const title = useMemo(() => {
    if (required && step === "email") return "Password reset required";
    if (step === "email") return "Forgot password";
    if (step === "code") return "Verify code";
    if (step === "done") return "Password updated";
    return "Reset password";
  }, [required, step]);

  const description = useMemo(() => {
    const passwordExpiryDays = resolvePasswordExpiryDays(
      passwordExpiryDaysOverride,
      securitySettings
    );
    const passwordLifetimeText =
      passwordExpiryDays > 0
        ? ` Your new password will expire again in ${formatDaysLabel(passwordExpiryDays)}.`
        : " Password expiry is currently disabled.";

    if (step === "email") {
      return `We'll send a verification code to your email. The code stays valid for ${formatMinutesLabel(codeExpiryMinutes)}.${passwordLifetimeText}`;
    }
    if (step === "code") {
      return `Enter the code we sent to your email. It expires in ${formatMinutesLabel(codeExpiryMinutes)}.${passwordLifetimeText}`;
    }
    if (step === "done") {
      return "Your password reset is complete. This card will close automatically.";
    }
    return `Create a new password for your account. Complete the change within ${formatMinutesLabel(resetWindowMinutes)}.${passwordLifetimeText}`;
  }, [codeExpiryMinutes, passwordExpiryDaysOverride, resetWindowMinutes, securitySettings, step]);

  const sendCode = async () => {
    setError("");

    if (!email.trim()) {
      setError("Please enter your registered email.");
      return;
    }

    if (codeCooldownActive) {
      setError(`You can request a new code in ${formatCountdownLabel(codeCooldownSeconds)}.`);
      return;
    }

    setLoading(true);

    try {
      const res = await apiSession.post("password_reset_send_code.php", {
        email: email.trim(),
      });

      if (res.data?.success) {
        const nextCodeExpiryMinutes = normalizePositiveMinutes(
          res.data?.code_expires_in_minutes,
          DEFAULT_CODE_EXPIRY_MINUTES
        );
        setCodeExpiryMinutes(nextCodeExpiryMinutes);
        // A new code comes with a fresh budget of attempts.
        setCodeAttemptsRemaining(null);
        setCodeMaxAttempts(normalizeNonNegativeInt(res.data?.code_max_attempts));
        setCodeCooldownSeconds(0);
        showSuccessToast(
          `${res.data?.message || "Verification code sent."} The code expires in ${formatMinutesLabel(nextCodeExpiryMinutes)}.`
        );
        setStep("code");
      } else {
        applyCodeAttemptState(res.data);
        setError(res.data?.message || "Failed to send code.");
      }
    } catch (e) {
      applyCodeAttemptState(e?.response?.data);
      setError(e?.response?.data?.message || e?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    setError("");

    // No cooldown guard here on purpose: the wait is on sending codes, and
    // somebody holding a code that still works must be able to use it. A code
    // the server has thrown away takes the user back to the email step anyway.
    if (!/^[0-9]{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code sent to your email.");
      return;
    }

    setLoading(true);

    try {
      const res = await apiSession.post("password_reset_verify_code.php", {
        email: email.trim(),
        code: code.trim(),
      });

      if (res.data?.success && res.data?.reset_token) {
        const nextResetWindowMinutes = normalizePositiveMinutes(
          res.data?.reset_token_expires_in_minutes,
          DEFAULT_RESET_WINDOW_MINUTES
        );
        const passwordExpiryDays = resolvePasswordExpiryDays(
          passwordExpiryDaysOverride,
          securitySettings
        );
        setResetToken(res.data.reset_token);
        setResetWindowMinutes(nextResetWindowMinutes);
        setCodeAttemptsRemaining(null);
        setStep("reset");
        showSuccessToast(
          passwordExpiryDays > 0
            ? `Code verified. You have ${formatMinutesLabel(nextResetWindowMinutes)} to reset your password. Your new password will expire again in ${formatDaysLabel(passwordExpiryDays)}.`
            : `Code verified. You have ${formatMinutesLabel(nextResetWindowMinutes)} to reset your password. Password expiry is currently disabled.`
        );
      } else {
        if (applyCodeAttemptState(res.data)) {
          setStep("email");
        }
        setError(res.data?.message || "Invalid or expired code.");
      }
    } catch (e) {
      // A spent budget takes the code with it, so the only way forward is back
      // to the first step to request another one.
      if (applyCodeAttemptState(e?.response?.data)) {
        setStep("email");
      }
      setError(e?.response?.data?.message || e?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    setError("");

    const passwordValidationError = validatePasswordValue(newPassword, {
      maxPasswordLength: securitySettings.maxPasswordLength,
    });
    if (passwordValidationError) {
      setError(passwordValidationError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const res = await apiSession.post("password_reset_update.php", {
        email: email.trim(),
        reset_token: resetToken,
        new_password: newPassword,
      });

      if (res.data?.success) {
        const passwordExpiryDays = resolvePasswordExpiryDays(
          passwordExpiryDaysOverride,
          securitySettings
        );
        const resetUser = res.data?.user && typeof res.data.user === "object" ? res.data.user : null;
        if (resetUser) {
          login(resetUser);
        } else {
          try {
            const sessionResponse = await api.get("session_status.php");
            const nextUser = sessionResponse?.data?.authenticated ? sessionResponse.data.user : null;
            if (nextUser) {
              login(nextUser);
            }
          } catch (_) {}
        }
        setStep("done");
        showSuccessToast(
          passwordExpiryDays > 0
            ? `${res.data?.message || "Password updated successfully."} Your new password will expire again in ${formatDaysLabel(passwordExpiryDays)}.`
            : `${res.data?.message || "Password updated successfully."} Password expiry is currently disabled.`
        );
        setTimeout(() => close(true), 1200);
      } else {
        setError(res.data?.message || "Failed to update password.");
      }
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={canClose ? () => close() : undefined}
      title={title}
      description={description}
      size="sm"
      densityPreserve
      closeOnOverlayClick={canClose}
      headerClassName="px-4 py-3.5"
      headerContentClassName="space-y-0.5"
      titleClassName="text-sm"
      descriptionClassName="text-xs leading-5"
      closeButtonClassName="h-8 w-8"
      bodyClassName="px-4 py-4 text-xs"
    >
      <ForgotPasswordForm
        step={step}
        steps={FORGOT_PASSWORD_STEPS}
        activeStepIndex={activeStepIndex}
        progressPercent={progressPercent}
        email={email}
        code={code}
        newPassword={newPassword}
        confirmPassword={confirmPassword}
        maxPasswordLength={securitySettings.maxPasswordLength}
        passwordExpiryDays={resolvePasswordExpiryDays(passwordExpiryDaysOverride, securitySettings)}
        codeExpiryMinutes={codeExpiryMinutes}
        resetWindowMinutes={resetWindowMinutes}
        codeAttemptsRemaining={codeAttemptsRemaining}
        codeMaxAttempts={codeMaxAttempts}
        codeCooldownSeconds={codeCooldownSeconds}
        loading={loading}
        onEmailChange={(event) => setEmail(event.target.value)}
        onCodeChange={(event) =>
          setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
        }
        onNewPasswordChange={(event) => setNewPassword(event.target.value)}
        onConfirmPasswordChange={(event) => setConfirmPassword(event.target.value)}
        onSendCode={sendCode}
        onVerifyCode={verifyCode}
        onResetPassword={resetPassword}
      />
    </Modal>
  );
}

