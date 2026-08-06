import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { cn } from "../../lib/utils";

// Flat two-state switch: a neutral track with both icons, and a solid knob that
// carries the active one. Styling is driven by `dark:` variants rather than the
// theme value so it always matches the `html.dark` class the provider sets.
export default function DarkModeToggle({ className = "", showLabel = false, ariaLabel }) {
  const { theme, toggleTheme } = useTheme();
  const isDarkMode = theme === "dark";
  const currentModeLabel = isDarkMode ? "Dark mode" : "Light mode";
  const nextModeLabel = isDarkMode ? "Switch to light mode" : "Switch to dark mode";

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <button
        type="button"
        onClick={toggleTheme}
        role="switch"
        aria-checked={isDarkMode}
        aria-label={ariaLabel || nextModeLabel}
        title={nextModeLabel}
        className={cn(
          "group relative inline-flex h-9 w-[4.25rem] shrink-0 items-center rounded-full border p-[3px]",
          "transition duration-200 ease-out active:scale-[0.97]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
          "focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "border-slate-300 bg-slate-200 hover:border-slate-400 hover:bg-slate-300",
          "dark:border-slate-600 dark:bg-slate-700 dark:hover:border-slate-500 dark:hover:bg-slate-600"
        )}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[0.65rem] top-1/2 -translate-y-1/2 text-slate-600 transition-colors duration-200 dark:text-slate-300"
        >
          <Sun className="h-[0.85rem] w-[0.85rem]" strokeWidth={2.4} />
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[0.65rem] top-1/2 -translate-y-1/2 text-slate-600 transition-colors duration-200 dark:text-slate-300"
        >
          <Moon className="h-[0.85rem] w-[0.85rem]" strokeWidth={2.4} />
        </span>

        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-[3px] top-[3px] flex h-7 w-7 items-center justify-center rounded-full",
            "shadow-sm ring-1 transition-transform duration-300 ease-out",
            "translate-x-0 bg-white ring-slate-900/10",
            "dark:translate-x-[2.125rem] dark:bg-slate-950 dark:ring-white/20"
          )}
        >
          {isDarkMode ? (
            <Moon className="h-[0.9rem] w-[0.9rem] text-sky-300" strokeWidth={2.2} />
          ) : (
            <Sun className="h-[0.9rem] w-[0.9rem] text-amber-600" strokeWidth={2.4} />
          )}
        </span>

        <span className="sr-only">{currentModeLabel}</span>
      </button>

      {showLabel ? (
        <span className="text-sm font-semibold text-slate-700 transition-colors duration-200 dark:text-slate-200">
          {currentModeLabel}
        </span>
      ) : null}
    </div>
  );
}
