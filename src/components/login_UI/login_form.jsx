import React from "react";
import { Link } from "react-router-dom";
import AuthButton from "./auth_button";
import AuthInput from "./auth_input";
import LoginCaptcha from "./login_captcha";

import { EyeIcon, EyeOffIcon } from "../UI/icons";
function UserIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
      <path d="M12 12c2.761 0 5-2.239 5-5s-2.239-5-5-5-5 2.239-5 5 2.239 5 5 5Zm0 2c-4.418 0-8 2.239-8 5v1h16v-1c0-2.761-3.582-5-8-5Z" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className="h-3.5 w-3.5">
      <path d="M10 17a1 1 0 0 1-.707-1.707L12.586 12 9.293 8.707a1 1 0 0 1 1.414-1.414l4 4a1 1 0 0 1 0 1.414l-4 4A.997.997 0 0 1 10 17Z" />
      <path d="M4 12a1 1 0 0 1 1-1h7a1 1 0 1 1 0 2H5a1 1 0 0 1-1-1Z" />
      <path d="M14 3h2a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5h-2a1 1 0 1 1 0-2h2a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3h-2a1 1 0 1 1 0-2Z" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="mt-0.5 h-3.5 w-3.5 flex-none">
      <path
        fillRule="evenodd"
        d="M2.25 12C2.25 6.615 6.615 2.25 12 2.25S21.75 6.615 21.75 12 17.385 21.75 12 21.75 2.25 17.385 2.25 12Zm9-4.5a.75.75 0 0 1 1.5 0v5.25a.75.75 0 0 1-1.5 0V7.5Zm.75 9a.938.938 0 1 0 0-1.876.938.938 0 0 0 0 1.876Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="mt-0.5 h-3.5 w-3.5 flex-none">
      <path
        fillRule="evenodd"
        d="M12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5Zm.75 4.5a.75.75 0 0 0-1.5 0V12c0 .284.16.543.415.67l3.25 1.625a.75.75 0 0 0 .67-1.342l-2.835-1.417V6.75Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function LoginForm({
  username,
  password,
  showPassword,
  rememberMe = false,
  sum,
  captcha,
  showVerification = true,
  loginError,
  captchaError,
  lockoutCountdown = "",
  loading,
  usernameRef,
  usernameError = "",
  onSubmit,
  onUsernameChange,
  onUsernameBlur,
  onPasswordChange,
  onTogglePassword,
  onRememberMeChange,
  onSumChange,
  onRefreshCaptcha,
  onOpenForgotPassword,
  onCreateAccount,
  createAccountHref = "/sign-up",
}) {
  const createAccountClassName =
    "inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700";

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_22px_70px_-54px_rgba(15,23,42,0.65)]">
      <div className="relative border-b border-slate-200 p-4 sm:p-5">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900">Welcome back</h1>
        <p className="mt-0.5 text-[11px] text-slate-500">Sign in to continue to your account.</p>
      </div>

      {/* noValidate keeps submit handling in JS: the account identifier is an
          email, but the browser's own bubble would pre-empt the server message. */}
      <form className="relative space-y-3.5 p-4 sm:p-5" onSubmit={onSubmit} noValidate>
        <AuthInput
          id="username"
          inputRef={usernameRef}
          label="Email"
          type="email"
          value={username}
          onChange={onUsernameChange}
          onBlur={onUsernameBlur}
          error={usernameError}
          placeholder="Enter your email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          rightAdornment={
            <span className="pointer-events-none text-slate-400">
              <UserIcon />
            </span>
          }
        />

        <AuthInput
          id="password"
          type={showPassword ? "text" : "password"}
          label="Password"
          value={password}
          onChange={onPasswordChange}
          placeholder="Enter your password"
          autoComplete="current-password"
          rightAdornment={
            <button
              type="button"
              onClick={onTogglePassword}
              className="rounded-lg px-1.5 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeIcon /> : <EyeOffIcon />}
            </button>
          }
        />

        <div className="-mt-1 flex items-center justify-between gap-3">
          <label htmlFor="remember-me" className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <input
              id="remember-me"
              type="checkbox"
              checked={rememberMe}
              onChange={onRememberMeChange}
              className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-emerald-600 accent-emerald-600 focus:ring-2 focus:ring-emerald-500/30"
            />
            Remember me
          </label>

          <button
            type="button"
            onClick={onOpenForgotPassword}
            className="text-[11px] font-semibold text-emerald-700 transition hover:text-emerald-800 hover:underline"
          >
            Forgot password?
          </button>
        </div>

        {showVerification ? (
          <LoginCaptcha
            a={captcha.a}
            b={captcha.b}
            sum={sum}
            error={captchaError}
            onChange={onSumChange}
            onRefresh={onRefreshCaptcha}
          />
        ) : null}

        {loginError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            <ErrorIcon />
            <p>{loginError}</p>
          </div>
        ) : null}

        {/* A lockout clears on its own, so it gets a running clock instead of a
            plain error - the user can see exactly how long the wait is. */}
        {lockoutCountdown ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          >
            <ClockIcon />
            <p>
              Too many failed attempts. Try again in{" "}
              <span className="font-semibold tabular-nums">{lockoutCountdown}</span>.
            </p>
          </div>
        ) : null}

        <AuthButton
          type="submit"
          fullWidth
          loading={loading}
          disabled={Boolean(lockoutCountdown)}
          loadingText="Signing in..."
          className="py-2.5"
        >
          <span>{lockoutCountdown ? `Locked - ${lockoutCountdown}` : "Login"}</span>
          {lockoutCountdown ? null : <ArrowRightIcon />}
        </AuthButton>

        <div className="flex items-center gap-2">
          <div className="h-px flex-1 bg-slate-200" />
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">New here?</p>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        {onCreateAccount ? (
          <button type="button" onClick={onCreateAccount} className={createAccountClassName}>
            Create Account
          </button>
        ) : (
          <Link to={createAccountHref} className={createAccountClassName}>
            Create Account
          </Link>
        )}
      </form>
    </div>
  );
}
