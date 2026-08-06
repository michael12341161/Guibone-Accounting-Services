import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { cn } from "../../lib/utils";

// One surface for every menu that drops out of the app header. The profile menu
// and the notification panel each used to carry their own radius, shadow and
// padding - and the notification panel had no dark palette at all - so the two
// read as unrelated components that happened to sit next to each other.

export const DROPDOWN_SURFACE_CLASS = cn(
  "overflow-hidden rounded-xl border bg-white",
  "border-slate-200 shadow-[0_18px_45px_-20px_rgba(15,23,42,0.35)]",
  "dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_22px_55px_-24px_rgba(0,0,0,0.85)]"
);

export const DROPDOWN_HEADER_CLASS = cn(
  "flex items-center justify-between gap-3 border-b px-4 py-3",
  "border-slate-200 dark:border-slate-700"
);

export const DROPDOWN_DIVIDER_CLASS = "border-t border-slate-200 dark:border-slate-700";

const DROPDOWN_ITEM_BASE_CLASS = cn(
  "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium transition-colors",
  "focus-visible:outline-none"
);

export const DROPDOWN_ITEM_CLASS = cn(
  DROPDOWN_ITEM_BASE_CLASS,
  "text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:bg-slate-50 focus-visible:text-slate-900",
  "dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100",
  "dark:focus-visible:bg-slate-800 dark:focus-visible:text-slate-100"
);

export const DROPDOWN_ITEM_DANGER_CLASS = cn(
  DROPDOWN_ITEM_BASE_CLASS,
  "text-rose-600 hover:bg-rose-50 hover:text-rose-700 focus-visible:bg-rose-50 focus-visible:text-rose-700",
  "dark:text-rose-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-300",
  "dark:focus-visible:bg-rose-950/40 dark:focus-visible:text-rose-300"
);

/**
 * Shared open/close and placement behaviour for a menu anchored to a header
 * control. Returns the viewport coordinates to hand to `DropdownPanel`.
 *
 * The panel is placed in viewport space rather than relative to its trigger
 * because the header is itself `position: fixed` and the rows inside it clip
 * their overflow on narrow screens - an absolutely positioned panel gets cut off
 * there.
 */
export function useHeaderDropdown({ open, onClose, anchorRef, rootRef }) {
  const [position, setPosition] = useState({ top: 0, right: 0 });

  const updatePosition = useCallback(() => {
    const anchor = anchorRef?.current;
    if (!anchor || typeof window === "undefined") return;

    const rect = anchor.getBoundingClientRect();
    const viewportPadding = 12;

    setPosition({
      top: Math.max(viewportPadding, rect.bottom + 10),
      right: Math.max(viewportPadding, window.innerWidth - rect.right),
    });
  }, [anchorRef]);

  // Measured before paint, so the panel never appears for a frame at whatever
  // offset the previous opening left behind.
  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (rootRef?.current && !rootRef.current.contains(event.target)) {
        onClose?.();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    // Capture phase: the panel follows its trigger when any scroll container
    // between the two moves, not only when the window itself scrolls.
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, onClose, rootRef, updatePosition]);

  return position;
}

export function DropdownPanel({ position, width = "16rem", className = "", children, ...props }) {
  return (
    <div
      className={cn("fixed z-[70] max-w-[calc(100vw-1.5rem)]", DROPDOWN_SURFACE_CLASS, className)}
      style={{
        top: `${position?.top ?? 0}px`,
        right: `${position?.right ?? 0}px`,
        width,
      }}
      {...props}
    >
      {children}
    </div>
  );
}
