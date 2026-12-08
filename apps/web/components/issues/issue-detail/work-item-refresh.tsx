/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { action, observable } from "mobx";
import { observer } from "mobx-react";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { RefreshOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import {
  msUntilTypingSaved,
  normalizeDescription,
  pickRefreshedDescription,
  shouldReloadOnReturn,
  shouldShowRefreshedDescription,
} from "./work-item-refresh-state";

/** The description a reload found changed, per work item, for the editor to show. Absent: the editor keeps its own. */
const refreshedDescriptions = observable.map<string, string>();
const setRefreshedDescription = action((workItemId: string, html: string | null) => {
  if (html === null) refreshedDescriptions.delete(workItemId);
  else refreshedDescriptions.set(workItemId, html);
});

/**
 * For the description editor's `swrDescription`: the text a reload found changed, while the work item still has it, or
 * null so the editor keeps what it shows. The editor takes text from outside only through that prop.
 */
export function getRefreshedDescription(workItemId: string, currentDescription: string | null | undefined) {
  return pickRefreshedDescription(refreshedDescriptions.get(workItemId), currentDescription);
}

/** Whether this element takes typing: a text field or an editor. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']") !== null;
}

/** When someone last typed on the page (ms); a reload leaves the description alone for a while after. */
let lastTypedAt = 0;
function noteTyping(event: Event) {
  if (isTextEntry(event.target)) lastTypedAt = Date.now();
}

/** Resolves once nobody has typed for the quiet time, by when what was typed has been saved. */
async function waitUntilTypingSaved(): Promise<void> {
  const wait = msUntilTypingSaved(lastTypedAt, Date.now());
  if (wait === 0) return;
  await new Promise((resolve) => setTimeout(resolve, wait));
  return waitUntilTypingSaved();
}

type Props = {
  workspaceSlug: string;
  projectId: string;
  workItemId: string;
  /** Also reload on coming back to the tab or window. The full page does that already, through its own fetch. */
  reloadOnReturn?: boolean;
};

/**
 * Loads the open work item again: properties, description, comments, activity, sub-work items, relations, tracked
 * time and the timer. Other people's changes did not show until the page was reloaded.
 */
export const WorkItemRefreshButton = observer(function WorkItemRefreshButton(props: Props) {
  const { workspaceSlug, projectId, workItemId, reloadOnReturn = false } = props;
  const { t } = useTranslation();
  const {
    fetchIssue,
    fetchWorklogs,
    fetchActiveTimer,
    issue: { getIssueById },
  } = useIssueDetail();
  const [isReloading, setIsReloading] = useState(false);
  const inFlight = useRef(false);
  const lastLoadedAt = useRef(0);
  // the store this button reloads through holds work items, not epics
  const isEpic = !!getIssueById(workItemId)?.is_epic;

  // opening a work item counts as its first load
  useEffect(() => {
    lastLoadedAt.current = Date.now();
  }, [workItemId]);

  const reload = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsReloading(true);
    try {
      // what was just typed is saved first: a reload landing before that would leave the last words unsaved
      await waitUntilTypingSaved();
      lastLoadedAt.current = Date.now();
      // cleared first, so the same text found changed again later still reaches the editor
      setRefreshedDescription(workItemId, null);
      const before = getIssueById(workItemId)?.description_html;
      const [loaded] = await Promise.allSettled([
        fetchIssue(workspaceSlug, projectId, workItemId),
        fetchWorklogs(workspaceSlug, projectId, workItemId),
        fetchActiveTimer(workspaceSlug, projectId, workItemId),
      ]);
      if (loaded.status === "rejected") throw loaded.reason;
      const after = getIssueById(workItemId)?.description_html ?? undefined;
      const isEditing = isTextEntry(document.activeElement);
      if (shouldShowRefreshedDescription({ before, after, lastTypedAt, now: Date.now(), isEditing })) {
        setRefreshedDescription(workItemId, normalizeDescription(after));
      }
    } finally {
      inFlight.current = false;
      setIsReloading(false);
    }
  }, [workspaceSlug, projectId, workItemId, fetchIssue, fetchWorklogs, fetchActiveTimer, getIssueById]);

  // typing anywhere on the page holds the description back for a moment
  useEffect(() => {
    document.addEventListener("input", noteTyping, true);
    return () => document.removeEventListener("input", noteTyping, true);
  }, []);

  const handleReturn = useEffectEvent(() => {
    if (document.visibilityState !== "visible") return;
    const canReload = shouldReloadOnReturn({
      lastLoadedAt: lastLoadedAt.current,
      now: Date.now(),
      isEditing: isTextEntry(document.activeElement),
      isReloading: inFlight.current,
    });
    // a background reload that fails leaves the work item as it was, with no message
    if (canReload) reload().catch(() => undefined);
  });

  useEffect(() => {
    if (!reloadOnReturn || isEpic) return;
    const onReturn = () => handleReturn();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [reloadOnReturn, isEpic]);

  const handlePress = () => {
    reload().catch(() => {
      setToast({
        type: "error",
        title: t("common.errors.default.title"),
        message: t("common.errors.default.message"),
      });
    });
  };

  if (isEpic) return null;

  return (
    <IconButton
      variant="secondary"
      size="md"
      icon={<Icon icon={RefreshOutline} />}
      aria-label={t("refresh")}
      loading={isReloading}
      onClick={handlePress}
    />
  );
});
