// Shared shaping for the notification panel.
//
// The panel collapses several business-permit rows into one aggregate row, so the bell
// badge has to count the same shaped list. Counting raw rows made the badge read (say)
// "6" while the panel showed a single item.

import { isNotificationRead } from "./notifications";

const BUSINESS_PERMIT_NOTIFICATION_PREFIX = "business_permit_expired:";

function resolveNotificationId(notification) {
  const raw = notification?.notifications_ID ?? notification?.id ?? null;
  if (raw === null || raw === undefined || raw === "") return "";
  return String(raw).trim();
}

function resolveNotificationType(notification) {
  return String(notification?.type ?? notification?.kind ?? "").trim().toLowerCase();
}

export function isBusinessPermitExpiryNotification(notification) {
  return resolveNotificationType(notification).startsWith(BUSINESS_PERMIT_NOTIFICATION_PREFIX);
}

function resolveBusinessPermitClientKey(notification) {
  const type = resolveNotificationType(notification);
  if (!type.startsWith(BUSINESS_PERMIT_NOTIFICATION_PREFIX)) return "";

  const [, clientId = ""] = type.split(":");
  return String(clientId || "").trim();
}

function buildAggregateBusinessPermitNotification(notifications, affectedClientCount) {
  const items = Array.isArray(notifications) ? notifications : [];
  if (!items.length || affectedClientCount < 2) return null;

  const referenceNotification = items[0];
  const notificationIds = Array.from(
    new Set(items.map(resolveNotificationId).filter(Boolean))
  );
  const hasUnread = items.some((notification) => !isNotificationRead(notification));
  const message = `⚠️ There are ${affectedClientCount} clients with expired business permits. Affected services are currently suspended until the permits are renewed.`;

  return {
    ...referenceNotification,
    id: `business_permit_aggregate:${notificationIds.join(",")}`,
    notifications_ID: notificationIds[0] || referenceNotification?.notifications_ID || referenceNotification?.id,
    notificationIds,
    message,
    type: "business_permit_expired:aggregate",
    kind: "business_permit_expired:aggregate",
    is_read: hasUnread ? 0 : 1,
    isRead: !hasUnread,
  };
}

export function buildDisplayNotifications(notifications) {
  const items = Array.isArray(notifications) ? notifications : [];
  const businessPermitNotifications = items.filter(isBusinessPermitExpiryNotification);
  const affectedClientCount = new Set(
    businessPermitNotifications.map(resolveBusinessPermitClientKey).filter(Boolean)
  ).size;

  if (affectedClientCount < 2) {
    return items;
  }

  const aggregateNotification = buildAggregateBusinessPermitNotification(
    businessPermitNotifications,
    affectedClientCount
  );
  if (!aggregateNotification) {
    return items;
  }

  let aggregateInserted = false;
  return items.flatMap((notification) => {
    if (!isBusinessPermitExpiryNotification(notification)) {
      return [notification];
    }

    if (aggregateInserted) {
      return [];
    }

    aggregateInserted = true;
    return [aggregateNotification];
  });
}

/** Unread count for the bell badge, over the same rows the panel renders. */
export function countUnreadDisplayNotifications(notifications) {
  return buildDisplayNotifications(notifications).reduce(
    (total, notification) => total + (isNotificationRead(notification) ? 0 : 1),
    0
  );
}
