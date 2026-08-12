import React, { useState } from "react";
import { Button } from "../UI/buttons";
import InputField from "../UI/InputField";
import PasswordRequirementsPanel from "./PasswordRequirementsPanel";

import { EyeIcon, EyeOffIcon } from "../UI/icons";
function SpinnerIcon() {
  return (
    <svg
      className="h-3.5 w-3.5 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10" />
    </svg>
  );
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

/** Wording for the wrong-code budget, before and after the first failure. */
function describeCodeAttempts(attemptsRemaining, maxAttempts) {
  if (attemptsRemaining === null || attemptsRemaining === undefined) {
    return maxAttempts
      ? `You can enter this code up to ${maxAttempts} times before you have to request a new one.`
      : "";
  }

  if (attemptsRemaining <= 0) {
    return "No attempts left for this code. Request a new one to continue.";
  }

  const attemptsLabel = `${attemptsRemaining} attempt${attemptsRemaining === 1 ? "" : "s"} left`;
  return maxAttempts
    ? `${attemptsLabel} of ${maxAttempts} before you have to request a new code.`
    : `${attemptsLabel} before you have to request a new code.`;
}

function ForgotPasswordProgress({ steps = [], activeStepIndex = 0, progressPercent = 25 }) {
  const safeSteps = Array.isArray(steps) && steps.length ? steps : [];
  const boundedIndex = Math.max(0, Math.min(activeStepIndex, safeSteps.length - 1));
  const boundedProgress = Math.max(0, Math.min(100, Number(progressPercent) || 0));

  if (!safeSteps.length) {
    return null;
  }

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2.5">
      <div className="flex items-center" aria-label="Password reset progress">
        {safeSteps.map((item, index) => {
          const complete = index < boundedIndex;
          const active = index === boundedIndex;
          const circleClassName = complete
            ? "border-emerald-600 bg-emerald-600 text-white"
            : active
              ? "border-emerald-500 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-white text-slate-500";
          const lineClassName = index < boundedIndex ? "bg-emerald-500" : "bg-slate-200";

          return (
            <React.Fragment key={item.id || item.label}>
              <div className="flex min-w-0 flex-col items-center gap-0.5">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-md border text-[10px] font-semibold transition ${circleClassName}`}
                  aria-current={active ? "step" : undefined}
                >
                  {index + 1}
                </span>
                <span className={active ? "text-[9px] font-semibold text-emerald-700" : "text-[9px] font-medium text-slate-500"}>
                  {item.label}
                </span>
              </div>
              {index < safeSteps.length - 1 ? <div className={`mx-1.5 h-0.5 flex-1 rounded-full ${lineClassName}`} /> : null}
            </React.Fragment>
          );
        })}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3 text-[10px] font-semibold text-slate-600">
        <span>
          Step {boundedIndex + 1} of {safeSteps.length}
        </span>
        <span className="text-emerald-700">{boundedProgress}%</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-600 transition-all duration-300"
          style={{ width: `${boundedProgress}%` }}
        />
      </div>
    </div>
  );
}

export default function ForgotPasswordForm({
  step,
  steps,
  activeStepIndex,
  progressPercent,
  email,
  code,
  newPassword,
  confirmPassword,
  maxPasswordLength,
  passwordExpiryDays,
  codeExpiryMinutes,
  resetWindowMinutes,
  codeAttemptsRemaining = null,
  codeMaxAttempts = null,
  codeCooldownSeconds = 0,
  loading,
  onEmailChange,
  onCodeChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onSendCode,
  onVerifyCode,
  onResetPassword,
}) {
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [confirmFocused, setConfirmFocused] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const shouldShowPasswordRequirements = newPassword.length > 0;
  const passwordCardActive =
    passwordFocused || confirmFocused || Boolean(newPassword) || Boolean(confirmPassword);
  const cooldownSeconds = Math.max(0, Number(codeCooldownSeconds) || 0);
  const cooldownActive = cooldownSeconds > 0;
  const attemptsMessage = describeCodeAttempts(codeAttemptsRemaining, codeMaxAttempts);
  const attemptsRunningOut =
    typeof codeAttemptsRemaining === "number" && codeAttemptsRemaining <= 1;

  const handleSubmit = (event) => {
    event.preventDefault();

    if (step === "done") {
      return;
    }

    if (step === "email") {
      onSendCode();
      return;
    }

    if (step === "code") {
      onVerifyCode();
      return;
    }

    onResetPassword();
  };

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <ForgotPasswordProgress
        steps={steps}
        activeStepIndex={activeStepIndex}
        progressPercent={progressPercent}
      />

      {step === "email" ? (
        <>
          <InputField
            id="forgot-password-email"
            type="email"
            label="Email"
            value={email}
            onChange={onEmailChange}
            placeholder="you@example.com"
            autoComplete="username"
            compact
            required
          />

          {cooldownActive ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-amber-700">
              Too many password reset attempts. You can request a new code in{" "}
              {formatCountdownLabel(cooldownSeconds)}.
            </p>
          ) : null}

          <Button type="submit" size="sm" fullWidth disabled={loading || cooldownActive}>
            {loading ? (
              <>
                <SpinnerIcon />
                <span>Sending...</span>
              </>
            ) : cooldownActive ? (
              `Try again in ${formatCountdownLabel(cooldownSeconds)}`
            ) : (
              "Send Code"
            )}
          </Button>
        </>
      ) : null}

      {step === "code" ? (
        <>
          <InputField
            id="forgot-password-code"
            label="Verification Code"
            value={code}
            onChange={onCodeChange}
            placeholder="6-digit code"
            inputMode="numeric"
            maxLength={6}
            compact
            required
          />

          {codeExpiryMinutes > 0 ? (
            <p className="text-[11px] text-slate-500">
              This verification code expires in {formatMinutesLabel(codeExpiryMinutes)}.
            </p>
          ) : null}

          {attemptsMessage ? (
            <p
              className={
                attemptsRunningOut
                  ? "text-[11px] font-semibold text-rose-600"
                  : "text-[11px] text-slate-500"
              }
              aria-live="polite"
            >
              {attemptsMessage}
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onSendCode}
              disabled={loading || cooldownActive}
            >
              {cooldownActive ? formatCountdownLabel(cooldownSeconds) : "Resend"}
            </Button>

            {/* Only Resend waits out the cooldown. The wait is on issuing codes,
                so a code already in the user's inbox stays usable. */}
            <Button type="submit" size="sm" disabled={loading}>
              {loading ? (
                <>
                  <SpinnerIcon />
                  <span>Verifying...</span>
                </>
              ) : (
                "Verify"
              )}
            </Button>
          </div>
        </>
      ) : null}

      {step === "reset" ? (
        <>
          <div className="space-y-1 text-[11px] text-slate-500">
            {resetWindowMinutes > 0 ? (
              <p>
                Complete the password change within {formatMinutesLabel(resetWindowMinutes)} after verification.
              </p>
            ) : null}
            {passwordExpiryDays > 0 ? (
              <p>Your new password will expire again in {formatDaysLabel(passwordExpiryDays)}.</p>
            ) : (
              <p>Password expiry is currently disabled.</p>
            )}
          </div>

          <InputField
            id="forgot-password-new"
            type={showNewPassword ? "text" : "password"}
            label="New Password"
            value={newPassword}
            onChange={onNewPasswordChange}
            onFocus={() => setPasswordFocused(true)}
            onBlur={() => setPasswordFocused(false)}
            placeholder="Enter new password"
            maxLength={maxPasswordLength}
            compact
            rightAdornment={
              <button
                type="button"
                onClick={() => setShowNewPassword((value) => !value)}
                className="rounded-md px-1.5 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label={showNewPassword ? "Hide password" : "Show password"}
              >
                {showNewPassword ? <EyeIcon /> : <EyeOffIcon />}
              </button>
            }
            autoComplete="new-password"
            required
          />

          <InputField
            id="forgot-password-confirm"
            type={showConfirmPassword ? "text" : "password"}
            label="Confirm Password"
            value={confirmPassword}
            onChange={onConfirmPasswordChange}
            onFocus={() => setConfirmFocused(true)}
            onBlur={() => setConfirmFocused(false)}
            placeholder="Re-enter new password"
            maxLength={maxPasswordLength}
            compact
            rightAdornment={
              <button
                type="button"
                onClick={() => setShowConfirmPassword((value) => !value)}
                className="rounded-md px-1.5 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeIcon /> : <EyeOffIcon />}
              </button>
            }
            autoComplete="new-password"
            required
          />

          {shouldShowPasswordRequirements ? (
            <PasswordRequirementsPanel
              password={newPassword}
              confirmPassword={confirmPassword}
              maxPasswordLength={maxPasswordLength}
              showConfirmation
              active={passwordCardActive}
              compact
            />
          ) : null}

          <Button type="submit" size="sm" fullWidth disabled={loading}>
            {loading ? (
              <>
                <SpinnerIcon />
                <span>Updating...</span>
              </>
            ) : (
              "Reset Password"
            )}
          </Button>
        </>
      ) : null}

    </form>
  );
}
