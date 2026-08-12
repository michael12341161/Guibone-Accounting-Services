import React, { useState } from "react";
import { formatDateTime, formatRelativeDateTime } from "../../utils/helpers";
import {
  formatTaskDeadlineNotificationMessage,
  getTaskDeadlineNotificationKind,
} from "../../utils/task_deadline";
import { Modal } from "../UI/modal";

const BUSINESS_PERMIT_NOTIFICATION_PREFIX = "business_permit_expired:";
// Lockouts, blocks, rate-limit bursts and sign-ins against unknown accounts.
// They share one prefix so the panel can tone them without tracking each type.
const SECURITY_NOTIFICATION_PREFIX = "security_";

function isReadNotification(notification) {
  const raw = notification?.is_read ?? notification?.isRead ?? notification?.read;
  if (raw === true || raw === 1 || raw === "1" || raw === "true") return true;
  if (raw === false || raw === 0 || raw === "0" || raw === "false") return false;
  return false;
}

function isBusinessPermitExpiryNotification(notification) {
  const type = String(notification?.type ?? notification?.kind ?? "").trim().toLowerCase();
  return type.startsWith(BUSINESS_PERMIT_NOTIFICATION_PREFIX);
}

function isSecurityNotification(notification) {
  const type = String(notification?.type ?? notification?.kind ?? "").trim().toLowerCase();
  return type.startsWith(SECURITY_NOTIFICATION_PREFIX);
}

function resolveNotificationIds(notification) {
  if (Array.isArray(notification?.notificationIds)) {
    return Array.from(
      new Set(
        notification.notificationIds
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      )
    );
  }

  const raw = notification?.notifications_ID ?? notification?.id ?? null;
  if (raw === null || raw === undefined || raw === "") return [];
  return [String(raw).trim()];
}

export default function NotificationItem({ notification, onMarkRead, now = Date.now() }) {
  const [open, setOpen] = useState(false);
  if (!notification) return null;

  const message = formatTaskDeadlineNotificationMessage(
    notification.message,
    notification?.type ?? notification?.kind
  );
  const createdAtValue = notification.createdAt ?? notification.created_at ?? notification.created;
  // The row carries the age, the detail modal and the hover title carry the
  // exact moment - so scanning the list is quick without losing the timestamp.
  const createdAt = createdAtValue ? formatDateTime(createdAtValue) : "";
  const createdAtRelative = createdAtValue ? formatRelativeDateTime(createdAtValue, now) : "";
  const isRead = isReadNotification(notification);
  const notificationIds = resolveNotificationIds(notification);
  const notificationId = notificationIds[0] ?? null;
  const canMarkRead = notificationIds.length > 0 && !isRead;
  const deadlineKind = getTaskDeadlineNotificationKind(notification?.type ?? notification?.kind);
  const isBusinessPermitNotification = isBusinessPermitExpiryNotification(notification);
  const isSecurityAlert = isSecurityNotification(notification);
  // Each tone carries its dark counterpart: the panel around these rows switches
  // palette, so a light-only card would sit as a bright block on a dark surface.
  const amberTone = {
    iconWrap: isRead
      ? "bg-amber-100 text-amber-500 dark:bg-amber-950/60 dark:text-amber-500/80"
      : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    cardWrap: isRead
      ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/20"
      : "border-amber-200 bg-white dark:border-amber-900/60 dark:bg-slate-800/60",
  };
  const roseTone = {
    iconWrap: isRead
      ? "bg-rose-100 text-rose-500 dark:bg-rose-950/60 dark:text-rose-500/80"
      : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    cardWrap: isRead
      ? "border-rose-200 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/20"
      : "border-rose-200 bg-white dark:border-rose-900/60 dark:bg-slate-800/60",
  };

  const tone =
    deadlineKind === "overdue"
      ? roseTone
      // Ahead of the deadline tones: a security alert carries no deadline kind,
      // but a locked account should not be able to read as a routine reminder.
      : isSecurityAlert
        ? roseTone
      : isBusinessPermitNotification
        ? amberTone
      : deadlineKind === "today" || deadlineKind === "soon"
        ? amberTone
        : {
            iconWrap: isRead
              ? "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
              : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300",
            cardWrap: isRead
              ? "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/40"
              : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/70",
          };

  return (
    <li
      className={`flex gap-3 rounded-lg border px-3 py-2 shadow-sm ${tone.cardWrap}`}
    >
      <div
        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone.iconWrap}`}
      >
        <BellIcon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm ${
            isRead
              ? "text-slate-500 dark:text-slate-400"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {message}
        </p>
        {createdAtRelative ? (
          <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500" title={createdAt}>
            {createdAtRelative}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            View
          </button>
          <button
            type="button"
            onClick={() => {
              if (!canMarkRead) return;
              onMarkRead?.(notificationIds.length > 1 ? notificationIds : notificationId);
            }}
            disabled={!canMarkRead}
            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold shadow-sm transition ${
              canMarkRead
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                : "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500"
            }`}
          >
            {isRead ? "Read" : "Mark as Read"}
          </button>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Notification"
        description={createdAt ? `Received ${createdAt}` : undefined}
        size="sm"
      >
        <div className="space-y-3">
          <p className="text-base leading-relaxed text-slate-800 whitespace-pre-line dark:text-slate-200">
            {message}
          </p>
        </div>
      </Modal>
    </li>
  );
}

function BellIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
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
