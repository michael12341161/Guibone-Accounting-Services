import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { appLogo } from "../../assets/branding";
import { loginBackgroundImage } from "../../utils/login_background_preload";
import { api, DEFAULT_SECURITY_SETTINGS, fetchSecuritySettings } from "../../services/api";
import { consumeAuthNotice, getHomePathForRole } from "../../context/AuthContext";
import { useAuth } from "../../hooks/useAuth";
import ForgotPasswordModal from "./forgot_password";
import SignUpModal from "../../components/auth/SignUpModal";
import LoginForm from "../../components/login_UI/login_form";
import { loginAnimStyles } from "../../components/login_UI/login_styles";
import LoginVisualPanel from "../../components/login_UI/login_visual_panel";
import { useTheme } from "../../context/ThemeContext";
import { captureAuditContext } from "../../utils/audit";
import { createCaptcha } from "../../utils/captcha";
import { validateEmail } from "../../utils/field_validation";
import { showInfoToast, showSuccessToast, useErrorToastState } from "../../utils/feedback";
import { clearRememberedEmail, readRememberedEmail, saveRememberedEmail } from "../../utils/remembered_login";

function isExpiredPasswordResponse(responseData) {
  if (responseData?.password_expired) {
    return true;
  }

  const message = String(responseData?.message || "").trim().toLowerCase();
  return message.includes("password has expired");
}

function isPasswordResetRequiredResponse(responseData) {
  return Boolean(responseData?.password_reset_required);
}

/**
 * Seconds left on a temporary lockout, or 0 when the refusal was something else.
 * A permanent block never counts down, so it deliberately returns 0.
 */
function readLockoutSeconds(responseData) {
  if (responseData?.account_blocked) {
    return 0;
  }

  const seconds = Number(responseData?.lockout_seconds_remaining);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

function formatLockoutCountdown(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function LoginPage() {
  const [username, setUsername] = useState(() => readRememberedEmail());
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Checked whenever a remembered email was found, so the box reflects the
  // stored state instead of resetting itself on every visit.
  const [rememberMe, setRememberMe] = useState(() => Boolean(readRememberedEmail()));
  const [captcha, setCaptcha] = useState(() => createCaptcha());
  const [sum, setSum] = useState("");
  const [loginError, setLoginError] = useErrorToastState("");
  const [captchaError, setCaptchaError] = useErrorToastState("");
  // Field-level, so it renders under the Email box rather than as a toast: it is
  // a typo to fix in place, not an outcome of a login attempt.
  const [usernameError, setUsernameError] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotRequired, setForgotRequired] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  const [forgotDefaultEmail, setForgotDefaultEmail] = useState("");
  const [forgotPasswordExpiryDaysOverride, setForgotPasswordExpiryDaysOverride] = useState(null);
  const [securitySettings, setSecuritySettings] = useState(DEFAULT_SECURITY_SETTINGS);
  // Seconds left on a temporary lockout. Driven by the server's own count
  // rather than the returned timestamp, because the lock is written and judged
  // by the server clock and this browser's may not agree with it.
  const [lockoutSecondsLeft, setLockoutSecondsLeft] = useState(0);

  const clearErrorTimerRef = useRef(null);
  const usernameRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, login, isAuthReady } = useAuth();
  const { isDarkMode } = useTheme();
  const isAuthenticated = !!(user && (user.username || user.id));
  const isLoginVerificationEnabled = !!securitySettings.loginVerificationEnabled;
  const isLockedOut = lockoutSecondsLeft > 0;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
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

    void loadSecuritySettings();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    void captureAuditContext();
  }, []);

  useEffect(() => {
    if (!isLockedOut) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setLockoutSecondsLeft((current) => (current > 1 ? current - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isLockedOut]);

  useEffect(() => {
    if (!isAuthReady) {
      return;
    }

    if (!isAuthenticated && usernameRef.current) {
      usernameRef.current.focus();
      return;
    }

    if (isAuthenticated) {
      navigate(getHomePathForRole(user || role), { replace: true });
    }
  }, [isAuthReady, isAuthenticated, navigate, role, user]);

  useEffect(() => {
    return () => {
      if (clearErrorTimerRef.current) {
        clearTimeout(clearErrorTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isLoginVerificationEnabled) {
      return;
    }

    setCaptchaError("");
    setSum("");
  }, [isLoginVerificationEnabled, setCaptchaError]);

  useEffect(() => {
    const pendingAuthNotice = consumeAuthNotice();
    const flashMessage = String(location.state?.flashMessage || pendingAuthNotice?.message || "").trim();
    if (!flashMessage) {
      return undefined;
    }

    const flashType = location.state?.flashType || pendingAuthNotice?.type || "success";
    if (flashType === "warning") {
      showInfoToast({
        title: "Notice",
        description: flashMessage,
        id: "login-flash-message",
        duration: 3200,
      });
    } else {
      showSuccessToast({
        title: "Ready to sign in",
        description: flashMessage,
        id: "login-flash-message",
        duration: 3200,
      });
    }

    navigate(
      {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      },
      {
        replace: true,
        state: null,
      }
    );
  }, [location.hash, location.pathname, location.search, location.state?.flashMessage, location.state?.flashType, navigate]);

  const clearLoginErrorSoon = ({ persist = false } = {}) => {
    if (clearErrorTimerRef.current) {
      clearTimeout(clearErrorTimerRef.current);
      clearErrorTimerRef.current = null;
    }

    // A blocked account is not something the user can retry past, and the
    // message tells them who to contact - it has to stay on screen long enough
    // to read and act on.
    if (persist) {
      return;
    }

    clearErrorTimerRef.current = setTimeout(() => {
      setLoginError("");
      clearErrorTimerRef.current = null;
    }, 3500);
  };

  const regenerateCaptcha = () => {
    setCaptcha(createCaptcha());
    setSum("");
    setCaptchaError("");
  };

  const handleUsernameChange = (event) => {
    setUsername(event.target.value);
    // Clears while typing and comes back on blur, so the message is not sitting
    // there complaining about an address halfway through being typed.
    if (usernameError) {
      setUsernameError("");
    }
    if (loginError) {
      setLoginError("");
    }
  };

  // Fires when focus moves on - tabbing or clicking into the password box - so
  // "michael" is caught there rather than after a round trip that can only say
  // the credentials were wrong.
  const handleUsernameBlur = () => {
    setUsernameError(validateEmail(username, { required: false, label: "Email" }));
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    if (loginError) {
      setLoginError("");
    }
  };

  const handleRememberMeChange = (event) => {
    const nextRememberMe = event.target.checked;
    setRememberMe(nextRememberMe);

    // Drop the stored address as soon as the box is cleared instead of waiting
    // for a successful login that may never happen on this device.
    if (!nextRememberMe) {
      clearRememberedEmail();
    }
  };

  const handleSumChange = (event) => {
    setSum(event.target.value.replace(/\D/g, ""));
    if (captchaError) {
      setCaptchaError("");
    }
  };

  const openForgotPasswordModal = (responseData = {}, { required = false } = {}) => {
    setForgotDefaultEmail(String(responseData?.email || username || "").trim());
    setForgotPasswordExpiryDaysOverride(
      responseData?.password_expiry_days ?? securitySettings?.passwordExpiryDays ?? null
    );
    setForgotRequired(Boolean(required));
    setForgotOpen(true);
  };

  const handleFailedLoginResponse = (responseData, fallbackMessage) => {
    const secondsLeft = readLockoutSeconds(responseData);
    setLockoutSecondsLeft(secondsLeft);

    // While a lockout is counting down the banner already carries the message,
    // so repeating it as an error would only duplicate what is on screen.
    setLoginError(secondsLeft > 0 ? "" : responseData?.message || fallbackMessage);

    if (isPasswordResetRequiredResponse(responseData)) {
      openForgotPasswordModal(responseData, { required: true });
    } else if (isExpiredPasswordResponse(responseData)) {
      openForgotPasswordModal(responseData);
    }

    setPassword("");
    if (isLoginVerificationEnabled) {
      regenerateCaptcha();
    }
    clearLoginErrorSoon({ persist: Boolean(responseData?.account_locked) });
  };

  const onSubmit = async (event) => {
    event.preventDefault();

    if (isLockedOut) {
      return;
    }

    // Checked again here, because blur never fires if the form is submitted
    // straight from the password field with Enter.
    const emailError = validateEmail(username, { required: true, label: "Email" });
    if (emailError) {
      setUsernameError(emailError);
      usernameRef.current?.focus();
      return;
    }
    setUsernameError("");

    if (isLoginVerificationEnabled && parseInt(sum, 10) !== captcha.a + captcha.b) {
      setCaptchaError("Incorrect answer to the math question.");
      setPassword("");
      setCaptcha(createCaptcha());
      setSum("");
      return;
    }

    setCaptchaError("");
    setLoginError("");
    setLoading(true);

    try {
      const auditContext = await captureAuditContext().catch(() => null);
      const res = await api.post("login.php", {
        email: username,
        username,
        password,
        audit_context: auditContext,
      });

      if (res.data?.success) {
        const nextUser = res.data.user;
        if (rememberMe) {
          saveRememberedEmail(username);
        } else {
          clearRememberedEmail();
        }

        showSuccessToast({
          title: "Login successful",
          description: "Redirecting to your dashboard...",
          id: "login-submit-status",
          duration: 2000,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        login(nextUser);
        navigate(getHomePathForRole(nextUser), { replace: true });
      } else {
        const responseData = res.data || {};
        handleFailedLoginResponse(responseData, "Incorrect email or password");
      }
    } catch (err) {
      handleFailedLoginResponse(err?.response?.data || {}, "Login failed");
    } finally {
      setLoading(false);
    }
  };

  // Rendered in both the waiting and ready states so the background paints on the
  // first frame instead of appearing after a placeholder.
  const backgroundLayers = (
    <>
      <img
        src={loginBackgroundImage}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div
        className={`absolute inset-0 ${
          isDarkMode ? "bg-slate-950/80" : "bg-slate-900/45"
        }`}
      />
    </>
  );

  if (!isAuthReady) {
    return (
      <div className="relative min-h-screen bg-slate-950 transition-colors duration-300">
        {backgroundLayers}
        <div className="relative z-10 flex min-h-screen items-center justify-center">
          <div
            className="h-10 w-10 rounded-full border-2 border-white/40 border-t-white animate-spin"
            aria-label="Loading"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-slate-950 transition-colors duration-300">
      {backgroundLayers}
      <style>{loginAnimStyles}</style>

      <div className="relative z-10 grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
        <LoginVisualPanel />

        <div className="flex items-center justify-center bg-white/72 p-4 backdrop-blur-[2px] sm:p-6 lg:bg-white/58 lg:p-8 lg:backdrop-blur-sm">
          <div className="login-fade-up w-full max-w-sm">
            <div className="mb-4 flex items-center justify-start">
              <Link
                to="/"
                className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700"
              >
                Back to Home
              </Link>
            </div>

            <div className="mb-5 flex items-center justify-center gap-2 lg:hidden">
              <img src={appLogo} alt="Guibone Accounting Services" className="h-9 w-9 rounded-lg object-contain" />
              <div className="text-sm font-semibold text-slate-800">Guibone Accounting Services</div>
            </div>

            <LoginForm
              username={username}
              password={password}
              showPassword={showPassword}
              rememberMe={rememberMe}
              sum={sum}
              captcha={captcha}
              showVerification={isLoginVerificationEnabled}
              loginError={loginError}
              captchaError={captchaError}
              lockoutCountdown={isLockedOut ? formatLockoutCountdown(lockoutSecondsLeft) : ""}
              loading={loading}
              usernameRef={usernameRef}
              usernameError={usernameError}
              onSubmit={onSubmit}
              onUsernameChange={handleUsernameChange}
              onUsernameBlur={handleUsernameBlur}
              onPasswordChange={handlePasswordChange}
              onTogglePassword={() => setShowPassword((value) => !value)}
              onRememberMeChange={handleRememberMeChange}
              onSumChange={handleSumChange}
              onRefreshCaptcha={regenerateCaptcha}
              onOpenForgotPassword={() => {
                setForgotDefaultEmail(String(username || "").trim());
                setForgotPasswordExpiryDaysOverride(securitySettings?.passwordExpiryDays ?? null);
                setForgotRequired(false);
                setForgotOpen(true);
              }}
              onCreateAccount={() => setSignupOpen(true)}
            />

            <ForgotPasswordModal
              open={forgotOpen}
              onClose={() => {
                setForgotOpen(false);
                setForgotRequired(false);
                setForgotPasswordExpiryDaysOverride(null);
              }}
              defaultEmail={forgotDefaultEmail}
              passwordExpiryDaysOverride={forgotPasswordExpiryDaysOverride}
              securitySettingsOverride={securitySettings}
              required={forgotRequired}
            />
            <SignUpModal open={signupOpen} onClose={() => setSignupOpen(false)} />

            {/* Slate rather than white: this panel is a light translucent surface,
                so white body text here renders at near-zero contrast. */}
            <p className="mt-4 text-center text-[11px] text-slate-600">
              By continuing, you agree to our <span className="font-medium text-slate-700">Terms</span> and{" "}
              <span className="font-medium text-slate-700">Privacy Policy</span>.
            </p>

            <p className="mt-2 text-center text-[11px] text-slate-600">
              Client accounts sign in using the email address submitted during registration.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
