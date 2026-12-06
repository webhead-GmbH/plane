/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";
// local imports
import { HrPeriodStepper } from "./period-stepper";
import { addDays, daysBetween, formatDayWithYear, isoDay } from "./utils";
import {
  MAX_RANGE_DAYS,
  SPANS,
  rangeAround,
  rangeLabel,
  stepRange,
  type TDetailRange,
  type TDetailSpan,
} from "./worklog-detail-range";

type TProps = {
  range: TDetailRange;
  onChange: (range: TDetailRange) => void;
};

/** A whole date in the years the server reads (1970 to 2200), as `YYYY-MM-DD`. */
const isPlausibleDay = (value: string) => {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
  return Boolean(match) && Number(match?.[1]) >= 1970 && Number(match?.[1]) <= 2200;
};

/**
 * A date box that only passes on whole, plausible dates.
 *
 * Typing a year by hand goes through 0002, 0020 and 0202 on the way to 2026, and
 * the browser reports each of them as a valid date. Passed on, every one would
 * ask the server about the year 2 — and on the "to" box would drag the "from"
 * date back with it, since the two are held in order. So what is typed is kept
 * here, and only a date in the years the server reads is passed on.
 */
const DateField = ({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onCommit: (value: string) => void;
}) => {
  const [draft, setDraft] = useState(value);
  // The other box, or a change of period, can move this date from outside.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setDraft(value);
  }

  return (
    <label className="flex items-center gap-2 text-13 text-tertiary">
      {label}
      <input
        type="date"
        required
        value={draft}
        min={min}
        max={max}
        onChange={(event) => {
          setDraft(event.target.value);
          if (isPlausibleDay(event.target.value)) onCommit(event.target.value);
        }}
        className="rounded-md border border-subtle bg-layer-1 px-2 py-1 text-13 text-primary focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none"
      />
    </label>
  );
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
  const changeStart = (start: string) =>
    onChange({ span: "custom", start, end: start > range.end ? start : range.end });
  const changeEnd = (end: string) => onChange({ span: "custom", start: end < range.start ? end : range.start, end });

  const isTooLong = daysBetween(range.start, range.end) >= MAX_RANGE_DAYS;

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
            <DateField label={t("hr.detail.from")} value={range.start} max={range.end} onCommit={changeStart} />
            <DateField label={t("hr.detail.to")} value={range.end} min={range.start} onCommit={changeEnd} />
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
