/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { addDays, formatDayRange, formatMonthLabel } from "./utils";

/** How much is shown at a time. A custom stretch is any two days the reader picks. */
export type TDetailSpan = "day" | "week" | "month" | "custom";

/** The days on screen, both ends included, as `YYYY-MM-DD`. */
export type TDetailRange = { span: TDetailSpan; start: string; end: string };

export const SPANS: TDetailSpan[] = ["day", "week", "month", "custom"];

/**
 * The longest stretch the server reads in one go, in days. Anything longer comes
 * back cut to this many from its first day, and the screen says so.
 */
export const MAX_RANGE_DAYS = 366;

/** The day, the week (Monday first, as the week grouping counts it) or the month that holds a day. */
export const rangeAround = (span: Exclude<TDetailSpan, "custom">, day: string): TDetailRange => {
  if (span === "day") return { span, start: day, end: day };
  if (span === "week") {
    const sinceMonday = (new Date(`${day}T00:00:00`).getDay() + 6) % 7;
    const start = addDays(day, -sinceMonday);
    return { span, start, end: addDays(start, 6) };
  }
  const [year, month] = day.split("-").map(Number);
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return {
    span,
    start: `${prefix}-01`,
    end: `${prefix}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`,
  };
};

/** The day, week or month before or after the one on screen. */
export const stepRange = (range: TDetailRange, direction: -1 | 1): TDetailRange => {
  if (range.span === "custom") return range;
  if (range.span === "month") return rangeAround("month", addDays(direction < 0 ? range.start : range.end, direction));
  return rangeAround(range.span, addDays(range.start, direction * (range.span === "week" ? 7 : 1)));
};

/** What the stepper says: a month by name, a day with its weekday, anything else as first to last. */
export const rangeLabel = (range: TDetailRange, locale?: string) =>
  range.span === "month" ? formatMonthLabel(range.start, locale) : formatDayRange(range.start, range.end, locale);
