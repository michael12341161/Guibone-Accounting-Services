import React from "react";
import { appLogo } from "../../assets/branding";

export default function LoginVisualPanel() {
  return (
    <div className="relative hidden overflow-hidden lg:flex">
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950/70 via-emerald-950/30 to-transparent" />
      <div className="absolute inset-y-0 right-0 w-px bg-white/20" />

      <div className="relative z-10 flex w-full flex-col justify-between p-7">
        <div className="login-fade-up flex items-center gap-2.5">
          <img
            src={appLogo}
            alt="Guibone Accounting Services"
            className="h-10 w-10 rounded-lg bg-white/10 object-contain p-1.5"
          />
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">Guibone Accounting Services</div>
            <div className="text-[11px] text-white/80">Secure portal access</div>
          </div>
        </div>

        <div className="login-fade-up-2 max-w-sm">
          <h2 className="text-xl font-semibold leading-tight text-white">Access your role-based workspace.</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-white/80">
            Sign in to manage client records, appointments, schedules, and task updates from one organized dashboard.
          </p>
        </div>

        <div className="login-fade-up-3 text-[11px] text-white/70">&copy; {new Date().getFullYear()} Guibone Accounting Services</div>
      </div>
    </div>
  );
}
