/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";
// local imports
import { HrPeriodStepper } from "./period-stepper";
import { addDays, daysBetween, formatDayWithYear, formatMonthLabel, isoDay } from "./utils";

/** How much is shown at a time. A custom stretch is any two days the reader picks. */
export type TDetailSpan = "day" | "week" | "month" | "custom";

/** The days on screen, both ends included, as `YYYY-MM-DD`. */
export type TDetailRange = { span: TDetailSpan; start: string; end: string };

const SPANS: TDetailSpan[] = ["day", "week", "month", "custom"];

/**
 * The longest stretch the server reads in one go, in days. Anything longer comes
 * back cut to this many from its first day, and the screen says so.
 */
const MAX_RANGE_DAYS = 366;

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
const stepRange = (range: TDetailRange, direction: -1 | 1): TDetailRange => {
  if (range.span === "custom") return range;
  if (range.span === "month") return rangeAround("month", addDays(direction < 0 ? range.start : range.end, direction));
  return rangeAround(range.span, addDays(range.start, direction * (range.span === "week" ? 7 : 1)));
};

/** What the stepper says: a month by name, a day with its weekday, anything else as first to last. */
const rangeLabel = (range: TDetailRange, locale?: string) => {
  if (range.span === "month") return formatMonthLabel(range.start, locale);
  const start = new Date(`${range.start}T00:00:00`);
  if (range.start === range.end)
    return start.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).formatRange(
    start,
    new Date(`${range.end}T00:00:00`)
  );
};

type TProps = {
  range: TDetailRange;
  onChange: (range: TDetailRange) => void;
};

/**
 * Which days the hours are for: today, a week, a month, or any two days.
 *
 * A month was the only choice, and the question people actually came with was
 * often smaller — what went on today, what this week went on. Day, week and
 * month step back and forward like every other period in the module; a custom
 * stretch is picked with two dates instead, because there is no obvious "next"
 * for a stretch somebody drew by hand.
 */
export const DetailPeriodPicker = ({ range, onChange }: TProps) => {
  const { t, currentLocale } = useTranslation();
  const today = isoDay(new Date());
  const holdsToday = range.start <= today && today <= range.end;

  const changeSpan = (span: TDetailSpan) => {
    if (span === "custom") return onChange({ ...range, span });
    // Today's day, week or month when today is on screen; otherwise the same
    // stretch of the calendar the reader was already looking at.
    onChange(rangeAround(span, holdsToday ? today : range.start));
  };

  // Each end held to the other, so the stretch can never be given backwards.
  const changeStart = (start: string) => {
    if (start) onChange({ span: "custom", start, end: start > range.end ? start : range.end });
  };
  const changeEnd = (end: string) => {
    if (end) onChange({ span: "custom", start: end < range.start ? end : range.start, end });
  };

  const isTooLong = daysBetween(range.start, range.end) >= MAX_RANGE_DAYS;
  const dateField =
    "rounded-md border border-subtle bg-layer-1 px-2 py-1 text-13 text-primary focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={range.span}
          onChange={(event) => changeSpan(event.target.value as TDetailSpan)}
          aria-label={t("hr.detail.period")}
          className="rounded-md border border-subtle bg-layer-1 px-3 py-1.5 text-13 text-secondary"
        >
          {SPANS.map((span) => (
            <option key={span} value={span}>
              {t(`hr.detail.span.${span}`)}
            </option>
          ))}
        </select>

        {range.span === "custom" ? (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-13 text-tertiary">
              {t("hr.detail.from")}
              <input
                type="date"
                required
                value={range.start}
                max={range.end}
                onChange={(event) => changeStart(event.target.value)}
                className={dateField}
              />
            </label>
            <label className="flex items-center gap-2 text-13 text-tertiary">
              {t("hr.detail.to")}
              <input
                type="date"
                required
                value={range.end}
                min={range.start}
                onChange={(event) => changeEnd(event.target.value)}
                className={dateField}
              />
            </label>
          </div>
        ) : (
          <>
            <HrPeriodStepper
              label={rangeLabel(range, currentLocale)}
              onPrevious={() => onChange(stepRange(range, -1))}
              onNext={() => onChange(stepRange(range, 1))}
              // A month keeps the stepper's own words; a day or a week is not a month.
              previousLabel={range.span === "month" ? undefined : t("hr.detail.earlier")}
              nextLabel={range.span === "month" ? undefined : t("hr.detail.later")}
            />
            <Button
              variant="secondary"
              size="sm"
              stretch="auto"
              label={t("common.today")}
              disabled={holdsToday}
              onClick={() => onChange(rangeAround(range.span as Exclude<TDetailSpan, "custom">, today))}
            />
          </>
        )}
      </div>

      {isTooLong ? (
        <p className="text-13 text-warning-primary">
          {t("hr.detail.range_clipped", {
            start: formatDayWithYear(range.start, currentLocale),
            end: formatDayWithYear(addDays(range.start, MAX_RANGE_DAYS - 1), currentLocale),
          })}
        </p>
      ) : null}
    </div>
  );
};
