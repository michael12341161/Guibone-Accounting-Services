import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "../UI/buttons";
import {
  DROPDOWN_HEADER_CLASS,
  DropdownPanel,
  useHeaderDropdown,
} from "../UI/dropdown";
import { useNotification } from "../../hooks/useNotification";
import NotificationList from "./NotificationList";
import { getTaskDeadlineNotificationKind } from "../../utils/task_deadline";
import { countUnreadDisplayNotifications } from "../../utils/notification_display";

function pluralizeTask(count) {
  return count === 1 ? "task" : "tasks";
}

function buildOverdueSummaryMessage(count) {
  const taskLabel = pluralizeTask(count);
  const pronoun = count === 1 ? "it" : "them";
  return `\u26A0\uFE0F You have ${count} overdue ${taskLabel}. Please complete ${pronoun} as soon as possible.`;
}

export default function NotificationBell({ buttonClass = "", panelClass = "" }) {
  const { notifications, refreshNotifications, markNotificationRead } = useNotification();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);

  const closePanel = useCallback(() => setOpen(false), []);
  // Shared with the profile menu so both header dropdowns place themselves,
  // dismiss and handle Escape identically.
  const panelPosition = useHeaderDropdown({
    open,
    onClose: closePanel,
    anchorRef: triggerRef,
    rootRef,
  });
  // Count the rows the panel actually renders, not the raw rows. The panel collapses
  // multiple business-permit notifications into one, so raw counts disagreed with it.
  const count = countUnreadDisplayNotifications(notifications);
  const badgeText = count > 99 ? "99+" : String(count);
  const overdueCount = (Array.isArray(notifications) ? notifications : []).reduce((totalCount, notification) => {
    return totalCount + (getTaskDeadlineNotificationKind(notification?.type ?? notification?.kind) === "overdue" ? 1 : 0);
  }, 0);

  async function handleMarkRead(value) {
    if (typeof markNotificationRead !== "function") return;

    const ids = Array.from(
      new Set(
        (Array.isArray(value) ? value : [value])
          .map((item) => String(item || "").trim())
          .filter(Boolean)
      )
    );
    if (!ids.length) return;

    await markNotificationRead(ids.length > 1 ? ids : ids[0]);

    if (typeof refreshNotifications === "function") {
      await refreshNotifications();
    }
  }

  useEffect(() => {
    if (!open) return;
    if (typeof refreshNotifications === "function") {
      refreshNotifications();
    }
  }, [open, refreshNotifications]);

  return (
    <div ref={rootRef} className="relative">
      <span ref={triggerRef} className="inline-flex">
        <IconButton
          variant="secondary"
          type="button"
          aria-label="Notifications"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className={`relative ${buttonClass}`}
        >
          <BellIcon className="h-5 w-5" />
          {count > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex min-w-[1.25rem] items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-rose-400/70 animate-ping" />
              <span className="relative inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {badgeText}
              </span>
            </span>
          ) : null}
        </IconButton>
      </span>

      {open ? (
        <DropdownPanel
          position={panelPosition}
          width="22rem"
          className={panelClass}
          role="dialog"
          aria-label="Notifications"
        >
          <div className={DROPDOWN_HEADER_CLASS}>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">Notifications</div>
            <div className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {count}
            </div>
          </div>
          {overdueCount > 0 ? (
            <div className="border-b border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-900/60 dark:bg-rose-950/40">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-rose-700 dark:text-rose-300">
                Overdue Task Alert
              </div>
              <p className="mt-1 text-sm leading-relaxed text-rose-800 dark:text-rose-200">
                {buildOverdueSummaryMessage(overdueCount)}
              </p>
            </div>
          ) : null}
          <div className="max-h-80 overflow-auto">
            <NotificationList notifications={notifications} onMarkRead={handleMarkRead} />
          </div>
        </DropdownPanel>
      ) : null}
    </div>
  );
}

function BellIcon({ className = "h-5 w-5" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 7 3 7H3s3 0 3-7" />
      <path d="M10.3 18a2 2 0 0 0 3.4 0" />
    </svg>
  );
}
