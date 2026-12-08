/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Which project a work item belongs to, wherever that is not already obvious.
 *
 * Project identifiers here are often numbers (a CRM project id), so "288-2" alone says nothing about
 * the project. Lists that mix projects (Your work, workspace views) and an opened work item both name
 * the project in words, with its logo.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ProjectsOutline } from "@makeplane/propel/icons";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// components
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { isWorkspaceLevel } from "@/components/issues/issue-layouts/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";

type TWorkItemProjectLinkProps = {
  workspaceSlug: string;
  projectId: string | null | undefined;
};

const projectWorkItemsHref = (workspaceSlug: string, projectId: string) =>
  `/${workspaceSlug}/projects/${projectId}/issues/`;

/**
 * Above the title in the peek: "<logo> Project /", before the parent and the identifier. The peek has no
 * breadcrumb of its own; the full page already names the project in its header, so it is not used there.
 */
export const WorkItemProjectCrumb = observer(function WorkItemProjectCrumb(props: TWorkItemProjectLinkProps) {
  const { workspaceSlug, projectId } = props;
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);
  if (!project) return null;

  return (
    <>
      <Tooltip label={project.name}>
        <Link
          href={projectWorkItemsHref(workspaceSlug, project.id)}
          className="flex max-w-60 min-w-0 shrink items-center gap-1.5 rounded-sm text-secondary hover:text-primary focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none"
        >
          <span className="grid size-4 shrink-0 place-items-center">
            <Logo logo={project.logo_props} size={14} />
          </span>
          <span className="truncate">{project.name}</span>
        </Link>
      </Tooltip>
      <span className="shrink-0 text-tertiary" aria-hidden>
        /
      </span>
    </>
  );
});

/** The "Project" row at the top of a work item's properties. */
export const WorkItemProjectField = observer(function WorkItemProjectField(props: TWorkItemProjectLinkProps) {
  const { workspaceSlug, projectId } = props;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);
  if (!project) return null;

  return (
    <SidebarPropertyListItem icon={ProjectsOutline} label={t("common.project")}>
      <Link
        href={projectWorkItemsHref(workspaceSlug, project.id)}
        className="flex h-7.5 max-w-full min-w-0 items-center gap-1.5 rounded-sm px-1.5 text-body-xs-regular text-secondary hover:bg-layer-transparent-hover hover:text-primary focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none"
      >
        <span className="grid size-4 shrink-0 place-items-center">
          <Logo logo={project.logo_props} size={14} />
        </span>
        <span className="truncate">{project.name}</span>
      </Link>
    </SidebarPropertyListItem>
  );
});

type TWorkItemProjectLabelProps = {
  projectId: string | null | undefined;
  /** `list`: a fixed-width column, so titles line up; `card`: as wide as the name needs. */
  variant: "list" | "card";
};

/**
 * The project of a row in a list or board that mixes projects. Plain text: the row is already a link.
 * Inside a single project's lists it would only repeat the page, so it renders nothing there.
 */
export const WorkItemProjectLabel = observer(function WorkItemProjectLabel(props: TWorkItemProjectLabelProps) {
  const { projectId, variant } = props;
  const storeType = useIssueStoreType();
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);
  if (!project || !isWorkspaceLevel(storeType)) return null;

  return (
    <Tooltip label={project.name}>
      <span
        className={cn("flex min-w-0 items-center gap-1 text-caption-md-regular text-tertiary", {
          "w-40 shrink-0 pr-2": variant === "list",
          "max-w-full": variant === "card",
        })}
      >
        <span className="grid size-4 shrink-0 place-items-center">
          <Logo logo={project.logo_props} size={12} />
        </span>
        <span className="truncate">{project.name}</span>
      </span>
    </Tooltip>
  );
});
