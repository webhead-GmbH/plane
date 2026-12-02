/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import useSWR from "swr";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Loader } from "@plane/blocks/skeleton";
import { useTranslation } from "@plane/i18n";
// services
import { ProjectCreationLogService } from "@/services/project-creation-log.service";
import type { TProjectCreationLogEntry, TProjectCreationSource } from "@/services/project-creation-log.service";

const logService = new ProjectCreationLogService();

const PAGE = 100;

const SOURCES = new Set<TProjectCreationSource>(["web", "api", "crm", "system", "unknown"]);

/**
 * Who made which project, when and how, newest first, for the workspace's administrators.
 *
 * The log keeps what the project was called when it was made and who made it, so a project that has since been
 * renamed or deleted, or a person who has since left, is still in it under the name it had.
 */
export const ProjectCreationLogRoot = observer(function ProjectCreationLogRoot({
  workspaceSlug,
}: {
  workspaceSlug: string;
}) {
  const { t, currentLocale } = useTranslation();
  const [limit, setLimit] = useState(PAGE);
  const when = useMemo(
    () => new Intl.DateTimeFormat(currentLocale, { dateStyle: "medium", timeStyle: "short" }),
    [currentLocale]
  );

  const { data, error, isLoading } = useSWR(
    `PROJECT_CREATION_LOG_${workspaceSlug}_${limit}`,
    () => logService.list(workspaceSlug, limit),
    // Asking for more keeps the rows already there on screen while the longer list comes.
    { keepPreviousData: true }
  );

  if (isLoading && !data)
    return (
      <Loader className="flex flex-col gap-2">
        <Loader.Item height="40px" />
        <Loader.Item height="240px" />
      </Loader>
    );

  if (error && !data)
    return <p className="py-6 text-body-sm-regular text-tertiary">{t("something_went_wrong_please_try_again")}</p>;

  const rows = data?.results ?? [];
  if (rows.length === 0)
    return (
      <p className="py-6 text-body-sm-regular text-tertiary">{t("workspace_settings.settings.project_log.empty")}</p>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-md border border-subtle">
        <table className="w-full min-w-[40rem] text-body-sm-regular">
          <thead className="border-b border-subtle text-left text-placeholder">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t("workspace_settings.settings.project_log.column_when")}</th>
              <th className="px-4 py-2.5 font-medium">{t("workspace_settings.settings.project_log.column_project")}</th>
              <th className="px-4 py-2.5 font-medium">
                {t("workspace_settings.settings.project_log.column_created_by")}
              </th>
              <th className="px-4 py-2.5 font-medium">{t("workspace_settings.settings.project_log.column_how")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <LogRow key={row.id} row={row} workspaceSlug={workspaceSlug} when={when} />
            ))}
          </tbody>
        </table>
      </div>

      {data?.next_offset !== null && data?.next_offset !== undefined ? (
        <div>
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={t("load_more")}
            onClick={() => setLimit(limit + PAGE)}
          />
        </div>
      ) : null}
    </div>
  );
});

const LogRow = ({
  row,
  workspaceSlug,
  when,
}: {
  row: TProjectCreationLogEntry;
  workspaceSlug: string;
  when: Intl.DateTimeFormat;
}) => {
  const { t } = useTranslation();
  const source = SOURCES.has(row.source) ? row.source : "unknown";
  const name = row.project_identifier ? `${row.project_name} (${row.project_identifier})` : row.project_name;
  // A project the CRM made is made as a Plane user who did not make it: the CRM is who made it.
  const madeBy =
    source === "crm" ? t("workspace_settings.settings.project_log.source.crm") : row.created_by_name || "—";

  return (
    <tr className="border-t border-subtle first:border-t-0">
      <td className="px-4 py-2 whitespace-nowrap text-secondary tabular-nums">
        {when.format(new Date(row.created_at))}
      </td>
      <td className="px-4 py-2 text-primary">
        {row.project_id ? (
          <Link to={`/${workspaceSlug}/projects/${row.project_id}/issues`} className="hover:underline">
            {name}
          </Link>
        ) : (
          <>
            {name}{" "}
            <span className="ml-1 rounded-sm bg-layer-2 px-1.5 py-0.5 text-caption-sm-regular text-tertiary">
              {t("workspace_settings.settings.project_log.deleted")}
            </span>
          </>
        )}
      </td>
      <td className="px-4 py-2 text-secondary">{madeBy}</td>
      <td className="px-4 py-2 text-secondary">{t(`workspace_settings.settings.project_log.source.${source}`)}</td>
    </tr>
  );
};
