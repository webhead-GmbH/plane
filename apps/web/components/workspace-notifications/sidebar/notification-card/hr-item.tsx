/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { useTranslation } from "@plane/i18n";
import { Row } from "@plane/blocks/layout";
import { cn, calculateTimeAgo, getFileURL } from "@plane/utils";
// components
import { formatMonthLabel } from "@/components/hr/utils";
// hooks
import { useWorkspaceNotifications } from "@/hooks/store/notifications";
import { useNotification } from "@/hooks/store/notifications/use-notification";
// local imports
import { NotificationOption } from "./options";

type Props = {
  workspaceSlug: string;
  notificationId: string;
};

/**
 * A notification about somebody's month, not about a work item: it was sent back for
 * correction, or reopened. It says which month and why, and opens that month on My time.
 *
 * Kept apart from the work item card because that one is built around an issue and its
 * activity, and has nothing to show for a month.
 */
export const HrNotificationItem = observer(function HrNotificationItem(props: Props) {
  const { workspaceSlug, notificationId } = props;
  const { t, currentLocale } = useTranslation();
  const navigate = useNavigate();
  const { currentSelectedNotificationId, setCurrentSelectedNotificationId } = useWorkspaceNotifications();
  const { asJson: notification, markNotificationAsRead } = useNotification(notificationId);
  const [isSnoozeStateModalOpen, setIsSnoozeStateModalOpen] = useState(false);
  const [customSnoozeModal, setCustomSnoozeModal] = useState(false);

  const month = notification?.data?.hr_period;
  if (!workspaceSlug || !notification?.id || !month) return null;

  const isUnread = notification.read_at === null;
  const key = `${month.year}-${String(month.month).padStart(2, "0")}`;
  const monthLabel = formatMonthLabel(`${key}-01`, currentLocale);
  const triggeredBy = notification.triggered_by_details;

  const handleOpen = async () => {
    if (isSnoozeStateModalOpen || customSnoozeModal) return;
    setCurrentSelectedNotificationId(notificationId);
    if (notification.read_at === null) {
      try {
        await markNotificationAsRead(workspaceSlug);
      } catch (error) {
        console.error(error);
      }
    }
    void navigate(`/${workspaceSlug}/my-time/?month=${key}`);
  };

  return (
    <Row
      className={cn(
        "group relative flex cursor-pointer items-center gap-2 border-b border-subtle py-4 transition-all",
        { "bg-layer-1/30": currentSelectedNotificationId === notification.id }
      )}
      onClick={() => void handleOpen()}
    >
      {isUnread && (
        <div className="absolute top-[50%] left-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-primary" />
      )}

      <div className="relative flex w-full gap-2">
        <div className="relative flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-layer-1">
          {triggeredBy ? (
            <Avatar
              alt={triggeredBy.display_name || triggeredBy.first_name}
              fallback={(triggeredBy.display_name || triggeredBy.first_name)?.[0]?.toUpperCase()}
              src={getFileURL(triggeredBy.avatar_url)}
              size="xl"
            />
          ) : null}
        </div>

        <div className="w-full space-y-1">
          <div className="relative flex h-8 items-center gap-3">
            <div
              className={cn(
                "-mt-2 line-clamp-1 w-full truncate overflow-hidden break-all whitespace-normal",
                isUnread ? "text-body-xs-semibold text-primary" : "text-body-xs-regular text-secondary"
              )}
            >
              {t(month.kind === "reopened" ? "hr.my_time.reopened_title" : "hr.my_time.sent_back_title", {
                month: monthLabel,
              })}
            </div>
            <NotificationOption
              workspaceSlug={workspaceSlug}
              notificationId={notification.id}
              isSnoozeStateModalOpen={isSnoozeStateModalOpen}
              setIsSnoozeStateModalOpen={setIsSnoozeStateModalOpen}
              customSnoozeModal={customSnoozeModal}
              setCustomSnoozeModal={setCustomSnoozeModal}
            />
          </div>

          <div className="relative flex items-center gap-3 text-caption-sm-regular text-secondary">
            <div className="line-clamp-1 w-full truncate overflow-hidden break-words whitespace-normal">
              {month.reason}
            </div>
            <div className="flex-shrink-0">
              <p className="mt-auto flex-shrink-0 text-tertiary">
                {notification.created_at && calculateTimeAgo(notification.created_at)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Row>
  );
});
