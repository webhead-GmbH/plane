/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Download, Search, X } from "lucide-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// services
import { EHrTimeCategory, type THrWorklogDetail, type THrWorklogGrouping } from "@/services/hr.service";
// local imports
import { formatMinutes } from "./utils";

/** How the rows may be gathered. The server offers exactly these. */
export const GROUPINGS: THrWorklogGrouping[] = ["day", "work_item", "project", "week", "workspace"];

export const CATEGORY_KEY: Record<number, string> = {
  [EHrTimeCategory.MEETING]: "meeting",
  [EHrTimeCategory.TRAINING]: "training",
  [EHrTimeCategory.ADMIN]: "admin",
  [EHrTimeCategory.TRAVEL]: "travel",
  [EHrTimeCategory.ON_CALL]: "on_call",
  [EHrTimeCategory.CORRECTION]: "correction",
  [EHrTimeCategory.IMPORTED]: "imported",
};

/**
 * How the hours are gathered, as buttons that are always in view.
 *
 * It was a drop-down, and a drop-down hides what it can do: somebody looking for the time a work
 * item had taken did not find "Work item" behind a box that said "Day". Five choices fit in a row.
 */
export const GroupingTabs = ({
  value,
  onChange,
}: {
  value: THrWorklogGrouping;
  onChange: (value: THrWorklogGrouping) => void;
}) => {
  const { t } = useTranslation();

  // The words after "Group by" are the ones the drop-down had, and in some languages they only read
  // right after it, so it stays in front of them.
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-13 text-tertiary">{t("hr.detail.group_by")}</span>
      <div
        role="group"
        aria-label={t("hr.detail.group_by")}
        className="inline-flex flex-wrap rounded-md border border-subtle bg-layer-1 p-0.5"
      >
        {GROUPINGS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={cn(
              "rounded px-3 py-1 text-13 font-medium focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none",
              value === option ? "bg-accent-primary/10 text-accent-primary" : "text-secondary hover:text-primary"
            )}
          >
            {t(`hr.detail.grouping.${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
};

type TFilterProps = {
  projects: { id: string; name: string }[];
  project: string;
  onProject: (id: string) => void;
  query: string;
  onQuery: (text: string) => void;
};

/** A project to look at and something to search for, applied by the server so the figures follow. */
export const DetailFilters = ({ projects, project, onProject, query, onQuery }: TFilterProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Rebuilt when the search is cleared from outside, so the box is empty with it. */}
      <SearchBox key={query} query={query} onQuery={onQuery} />

      {projects.length > 1 || project ? (
        <select
          value={project}
          onChange={(event) => onProject(event.target.value)}
          aria-label={t("hr.detail.column_project")}
          className="rounded-md border border-subtle bg-layer-1 px-3 py-1.5 text-13 text-secondary"
        >
          <option value="">{t("hr.detail.all_projects")}</option>
          {projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
};

/** Searched on Enter, not on every key: each search asks the server, and the month is not small. */
const SearchBox = ({ query, onQuery }: { query: string; onQuery: (text: string) => void }) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(query);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onQuery(draft.trim());
      }}
      className="relative"
    >
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-placeholder" />
      <input
        type="text"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={t("hr.detail.search_placeholder")}
        aria-label={t("hr.detail.search_placeholder")}
        maxLength={100}
        className="w-64 rounded-md border border-subtle bg-layer-1 py-1.5 pr-8 pl-8 text-13 text-primary placeholder:text-placeholder"
      />
      {draft ? (
        <button
          type="button"
          onClick={() => {
            setDraft("");
            onQuery("");
          }}
          aria-label={t("hr.detail.clear_filters")}
          className="absolute top-1/2 right-2 -translate-y-1/2 text-placeholder hover:text-primary"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
};

/** What is narrowing the list, and the way back to all of it. */
export const FilteredNote = ({ detail, onClear }: { detail: THrWorklogDetail | null; onClear: () => void }) => {
  const { t } = useTranslation();
  if (!detail?.filtered) return null;

  return (
    <p className="flex flex-wrap items-center gap-2 text-13 text-tertiary">
      {t("hr.detail.filtered_note")}
      <Button variant="ghost" size="sm" stretch="auto" onClick={onClear} label={t("hr.detail.clear_filters")} />
    </p>
  );
};

/** A cell that a spreadsheet would read as a formula is written as text, so a note cannot run anything. */
const text = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

const cell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** The rows on screen, flat, in the order they are listed — what a person copies into a spreadsheet. */
export const detailToCsv = (detail: THrWorklogDetail, t: (key: string) => string) => {
  const lines = [
    [
      t("hr.detail.column_when"),
      t("hr.detail.column_what"),
      t("hr.detail.column_project"),
      t("hr.detail.column_workspace"),
      t("hr.detail.column_note"),
      t("hr.detail.column_long"),
    ],
  ];

  for (const group of detail.groups) {
    for (const row of group.rows) {
      const key =
        row.project_identifier && row.issue_sequence_id ? `${row.project_identifier}-${row.issue_sequence_id} ` : "";
      lines.push([
        row.day,
        text(`${key}${row.issue_name}`.trim()),
        text(row.project_name),
        text(row.workspace_name),
        text(row.note),
        row.seconds === null ? "" : formatMinutes(Math.round(row.seconds / 60)),
      ]);
    }
  }
  // The hours with no work item, under the name of what they were.
  for (const entry of detail.other) {
    lines.push([
      entry.day,
      t(`hr.entries.category.${CATEGORY_KEY[entry.category] ?? "admin"}`),
      text(entry.project_name),
      "",
      text(entry.note),
      `${entry.minutes < 0 ? "-" : ""}${formatMinutes(Math.abs(entry.minutes))}`,
    ]);
  }
  // A byte order mark, so a spreadsheet reads the accents and the dashes as what they are.
  return `﻿${lines.map((line) => line.map(cell).join(",")).join("\r\n")}`;
};

export const downloadCsv = (fileName: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export const ExportButton = ({ detail, fileName }: { detail: THrWorklogDetail | null; fileName: string }) => {
  const { t } = useTranslation();
  const isEmpty = !detail || (detail.groups.length === 0 && detail.other.length === 0);

  return (
    <Button
      variant="secondary"
      size="md"
      stretch="auto"
      disabled={isEmpty}
      icon={<Icon icon={Download} />}
      label={t("hr.detail.export_csv")}
      onClick={() => detail && downloadCsv(fileName, detailToCsv(detail, t))}
    />
  );
};
