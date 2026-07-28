import React, { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/utils";

function RequirementIcon({ met, compact = false }) {
  return (
    <span
      className={cn(
        `${compact ? "h-4 w-4" : "h-5 w-5"} flex shrink-0 items-center justify-center rounded-full border transition-colors duration-200`,
        met ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-300"
      )}
    >
      {met ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className={compact ? "h-2.5 w-2.5" : "h-3 w-3"}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 10 3 3 7-7" />
        </svg>
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
    </span>
  );
}

function RequirementRow({ label, met, delay, compact = false }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <li
      className={cn(
        `${compact ? "gap-2" : "gap-2.5"} flex items-center transition-all duration-300 ease-out`,
        visible ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
        met ? "text-slate-700" : "text-slate-500"
      )}
      style={{ transitionDelay: `${delay}ms` }}
    >
      <RequirementIcon met={met} compact={compact} />
      <span className={compact ? "text-[11px] leading-4" : "text-[13px] leading-5"}>{label}</span>
      {/* The met/unmet state is otherwise carried by colour and icon shape alone. */}
      <span className="sr-only">{met ? "requirement met" : "requirement not met"}</span>
    </li>
  );
}

export default function PasswordRequirementsCard({
  title = "Your password must satisfy:",
  requirements = [],
  active = false,
  compact = false,
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const completedCount = useMemo(
    () => requirements.filter((requirement) => requirement.met).length,
    [requirements]
  );
  const progressPercent = requirements.length ? (completedCount / requirements.length) * 100 : 0;
  const allMet = requirements.length > 0 && completedCount === requirements.length;

  return (
    <div
      className={cn(
        `${compact ? "rounded-lg px-3 py-3" : "rounded-xl px-4 py-4"} overflow-hidden border bg-slate-50 transition-all duration-300 ease-out`,
        visible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
        active ? "border-emerald-200 ring-1 ring-emerald-100" : "border-slate-200"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={compact ? "text-[11px] font-semibold text-slate-900" : "text-[13px] font-semibold text-slate-900"}>
            {title}
          </p>
          <p className={compact ? "mt-0.5 text-[10px] text-slate-500" : "mt-1 text-xs text-slate-500"}>
            {completedCount} of {requirements.length} requirements met
          </p>
        </div>

        <span
          className={cn(
            `${compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[10px]"} rounded-full border font-semibold uppercase tracking-[0.14em] transition-colors duration-200`,
            allMet
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-white text-slate-500"
          )}
        >
          {allMet ? "Ready" : "Checking"}
        </span>
      </div>

      <div
        className={compact ? "mt-2.5 h-1 overflow-hidden rounded-full bg-slate-200" : "mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200"}
        role="progressbar"
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={requirements.length}
        aria-label="Password requirements met"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300 ease-out",
            allMet ? "bg-emerald-600" : "bg-emerald-500"
          )}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <ul className={compact ? "mt-2.5 space-y-1.5" : "mt-3.5 space-y-2"}>
        {requirements.map((requirement, index) => (
          <RequirementRow
            key={requirement.id}
            label={requirement.label}
            met={requirement.met}
            delay={index * 40}
            compact={compact}
          />
        ))}
      </ul>
    </div>
  );
}
