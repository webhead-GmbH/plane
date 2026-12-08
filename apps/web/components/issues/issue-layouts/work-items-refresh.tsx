/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { RefreshOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { EIssuesStoreType } from "@plane/types";
import { useIssues } from "@/hooks/store/use-issues";
import { isWorkItemsReloadBusy } from "./work-items-refresh-state";

type Props = {
  storeType: EIssuesStoreType.PROJECT | EIssuesStoreType.PROFILE;
};

/**
 * Loads the work items on screen again, with the filters and layout already set. The list does not
 * follow other people's changes by itself, so before this the only way to see them was reloading
 * the browser tab and setting the filters again.
 */
export const WorkItemsRefreshButton = observer(function WorkItemsRefreshButton({ storeType }: Props) {
  const { t } = useTranslation();
  const { workspaceSlug, projectId, userId } = useParams();
  // both stores always, so the hooks run in the same order whichever page this is on
  const { issues: projectIssues } = useIssues(EIssuesStoreType.PROJECT);
  const { issues: profileIssues } = useIssues(EIssuesStoreType.PROFILE);
  const [isReloading, setIsReloading] = useState(false);

  const isProject = storeType === EIssuesStoreType.PROJECT;
  const entityId = (isProject ? projectId : userId)?.toString();
  const isBusy = isWorkItemsReloadBusy((isProject ? projectIssues : profileIssues).getIssueLoader(), isReloading);

  const handleReload = async () => {
    if (!workspaceSlug || !entityId || isBusy) return;
    setIsReloading(true);
    try {
      if (isProject) {
        await projectIssues.fetchIssuesWithExistingPagination(workspaceSlug.toString(), entityId, "mutation");
      } else {
        await profileIssues.fetchIssuesWithExistingPagination(workspaceSlug.toString(), entityId, "mutation");
      }
    } catch {
      setToast({
        type: "error",
        title: t("common.errors.default.title"),
        message: t("common.errors.default.message"),
      });
    } finally {
      setIsReloading(false);
    }
  };

  return (
    <IconButton
      variant="secondary"
      size="md"
      icon={<Icon icon={RefreshOutline} />}
      aria-label={t("refresh")}
      loading={isBusy}
      onClick={() => void handleReload()}
    />
  );
});
