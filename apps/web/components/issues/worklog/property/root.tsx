/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ClockOutline } from "@makeplane/propel/icons";
import { Clock } from "lucide-react";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { formatDuration } from "../utils";

type TIssueTrackedTimeCell = {
  issueId: string;
};

/**
 * The time logged on a work item, as the last cell of the bar under its title (after the due date).
 * It brings its own divider, because the bar puts one between every two cells. Unlike the other
 * cells it is only as wide as its figure, so a sixth cell does not squeeze the state and dates in
 * the narrow peek; "0m" in the placeholder colour when nothing is logged.
 */
export const IssueTrackedTimeCell = observer(function IssueTrackedTimeCell(props: TIssueTrackedTimeCell) {
  const { issueId } = props;
  const { t } = useTranslation();
  const { worklog } = useIssueDetail();

  const totalSeconds = worklog.getTotalDurationByIssueId(issueId);
  const label = t("common.tracked_time");

  return (
    <>
      <div data-divider aria-hidden className="h-7 shrink-0 border-l border-subtle" />
      {/* The bar gives every cell `flex-1 min-w-24`; this one opts out. */}
      <div className="flex min-w-0! flex-none! items-center px-1">
        <Tooltip label={label}>
          <span
            data-testid="work-item-tracked-time"
            className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-body-sm-medium whitespace-nowrap", {
              "text-primary": totalSeconds > 0,
              "text-placeholder": !totalSeconds,
            })}
          >
            <ClockOutline className="size-4 shrink-0" />
            <span>
              <span className="sr-only">{label}: </span>
              {formatDuration(totalSeconds)}
            </span>
          </span>
        </Tooltip>
      </div>
    </>
  );
});

type TIssueWorklogProperty = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

/** The same total as a row of the work item's properties, shown once some time is logged. */
export const IssueWorklogProperty = observer(function IssueWorklogProperty(props: TIssueWorklogProperty) {
  const { issueId } = props;
  const { t } = useTranslation();
  const { worklog } = useIssueDetail();

  const totalSeconds = worklog.getTotalDurationByIssueId(issueId);
  if (!totalSeconds) return null;

  return (
    <SidebarPropertyListItem icon={Clock} label={t("common.tracked_time")} childrenClassName="h-7.5">
      <span className="pl-1.5 text-body-xs-regular text-secondary">{formatDuration(totalSeconds)}</span>
    </SidebarPropertyListItem>
  );
});
