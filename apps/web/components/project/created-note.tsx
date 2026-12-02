/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { IProject } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";

/**
 * When the project was made and by whom, or by the CRM when the CRM made it.
 *
 * A project the CRM makes is made as a Plane user the CRM acts as, who did not make it, so the project's own
 * `external_source` says so and the CRM is named instead of that user. A person who is no longer in the workspace
 * cannot be named from here, and then only the date is shown.
 */
export const ProjectCreatedNote = observer(function ProjectCreatedNote({ project }: { project: IProject }) {
  const { t } = useTranslation();
  const { getUserDetails } = useMember();

  const creator =
    project.external_source === "crm"
      ? "CRM"
      : project.created_by
        ? getUserDetails(project.created_by)?.display_name
        : undefined;

  return (
    <span className="text-body-xs-regular text-placeholder italic">
      {t("common.created_on")} {renderFormattedDate(project.created_at)}
      {creator ? ` · ${t("common.created_by")} ${creator}` : null}
    </span>
  );
});
