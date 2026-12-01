/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// services
import { EHrTimeCategory, type THrWorklogDetail } from "@/services/hr.service";
// local imports
import { formatMinutes } from "./utils";

export const CATEGORY_KEY: Record<number, string> = {
  [EHrTimeCategory.MEETING]: "meeting",
  [EHrTimeCategory.TRAINING]: "training",
  [EHrTimeCategory.ADMIN]: "admin",
  [EHrTimeCategory.TRAVEL]: "travel",
  [EHrTimeCategory.ON_CALL]: "on_call",
  [EHrTimeCategory.CORRECTION]: "correction",
  [EHrTimeCategory.IMPORTED]: "imported",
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
