import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { appLogo } from "../../assets/branding";
import {
  isLoginBackgroundImagePreloaded,
  loginBackgroundImage,
  preloadLoginBackgroundImage,
} from "../../utils/login_background_preload";
import { api, DEFAULT_SECURITY_SETTINGS, fetchSecuritySettings } from "../../services/api";
import { consumeAuthNotice, getHomePathForRole } from "../../context/AuthContext";
import { useAuth } from "../../hooks/useAuth";
import ForgotPasswordModal from "./forgot_password";
import SignUpModal from "../../components/auth/SignUpModal";
import LoginForm from "../../components/login_UI/login_form";
import { loginAnimStyles } from "../../components/login_UI/login_styles";
import LoginVisualPanel from "../../components/login_UI/login_visual_panel";
import { RouteLoadingPanel } from "../../components/layout/route_loading_panel";
import { useTheme } from "../../context/ThemeContext";
import { captureAuditContext } from "../../utils/audit";
import { showInfoToast, showSuccessToast, useErrorToastState } from "../../utils/feedback";

function createCaptcha() {
  return {
    a: Math.floor(Math.random() * 90) + 10,
    b: Math.floor(Math.random() * 9) + 1,
  };
}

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

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [captcha, setCaptcha] = useState(() => createCaptcha());
  const [sum, setSum] = useState("");
  const [loginError, setLoginError] = useErrorToastState("");
  const [captchaError, setCaptchaError] = useErrorToastState("");
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotRequired, setForgotRequired] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  const [forgotDefaultEmail, setForgotDefaultEmail] = useState("");
  const [forgotPasswordExpiryDaysOverride, setForgotPasswordExpiryDaysOverride] = useState(null);
  const [securitySettings, setSecuritySettings] = useState(DEFAULT_SECURITY_SETTINGS);
  const [backgroundReady, setBackgroundReady] = useState(() => isLoginBackgroundImagePreloaded());

  const clearErrorTimerRef = useRef(null);
  const usernameRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, login, isAuthReady } = useAuth();
  const { isDarkMode } = useTheme();
  const isAuthenticated = !!(user && (user.username || user.id));
  const isLoginVerificationEnabled = !!securitySettings.loginVerificationEnabled;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    if (backgroundReady) {
      return undefined;
    }

    let active = true;
    preloadLoginBackgroundImage().then(() => {
      if (active) {
        setBackgroundReady(true);
      }
    });

    return () => {
      active = false;
    };
  }, [backgroundReady]);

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
    if (!isAuthReady || !backgroundReady) {
      return;
    }

    if (!isAuthenticated && usernameRef.current) {
      usernameRef.current.focus();
      return;
    }

    if (isAuthenticated) {
      navigate(getHomePathForRole(user || role), { replace: true });
    }
  }, [backgroundReady, isAuthReady, isAuthenticated, navigate, role, user]);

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
  }, [isLoginVerificationEnabled]);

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

  const clearLoginErrorSoon = () => {
    if (clearErrorTimerRef.current) {
      clearTimeout(clearErrorTimerRef.current);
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
    if (loginError) {
      setLoginError("");
    }
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    if (loginError) {
      setLoginError("");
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

  const onSubmit = async (event) => {
    event.preventDefault();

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
        setLoginError(responseData?.message || "Incorrect email or password");

        if (isPasswordResetRequiredResponse(responseData)) {
          openForgotPasswordModal(responseData, { required: true });
        } else if (isExpiredPasswordResponse(responseData)) {
          openForgotPasswordModal(responseData);
        }

        setPassword("");
        if (isLoginVerificationEnabled) {
          regenerateCaptcha();
        }
        clearLoginErrorSoon();
      }
    } catch (err) {
      const responseData = err?.response?.data || {};
      setLoginError(responseData?.message || "Login failed");

      if (isPasswordResetRequiredResponse(responseData)) {
        openForgotPasswordModal(responseData, { required: true });
      } else if (isExpiredPasswordResponse(responseData)) {
        openForgotPasswordModal(responseData);
      }

      setPassword("");
      if (isLoginVerificationEnabled) {
        regenerateCaptcha();
      }
      clearLoginErrorSoon();
    } finally {
      setLoading(false);
    }
  };

  if (!isAuthReady || !backgroundReady) {
    return (
      <div className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <RouteLoadingPanel />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-slate-950 transition-colors duration-300">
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
          isDarkMode
            ? "bg-[linear-gradient(90deg,_rgba(2,6,23,0.86)_0%,_rgba(2,6,23,0.52)_48%,_rgba(2,6,23,0.74)_100%)]"
            : "bg-[linear-gradient(90deg,_rgba(15,23,42,0.62)_0%,_rgba(15,23,42,0.18)_48%,_rgba(248,250,252,0.72)_100%)]"
        }`}
      />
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
              sum={sum}
              captcha={captcha}
              showVerification={isLoginVerificationEnabled}
              loginError={loginError}
              captchaError={captchaError}
              loading={loading}
              usernameRef={usernameRef}
              onSubmit={onSubmit}
              onUsernameChange={handleUsernameChange}
              onPasswordChange={handlePasswordChange}
              onTogglePassword={() => setShowPassword((value) => !value)}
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

            <p className="mt-4 text-center text-[11px] text-white">
              By continuing, you agree to our <span className="text-white">Terms</span> and{" "}
              <span className="text-white">Privacy Policy</span>.
            </p>

            <p className="mt-2 text-center text-[11px] text-white">
              Client accounts sign in using the email address submitted during registration.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
