/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "react-router";
import useSWR from "swr";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { Loader } from "@plane/blocks/skeleton";
// services
import {
  EHrAbsenceState,
  HrService,
  type THrLeaveEntry,
  type THrLeaveMonth,
  type THrLeavePage,
  type THrWorkSchedule,
} from "@/services/hr.service";
// local imports
import { HrFigure } from "./figure";
import { formatDayWithYear, formatMinutes, formatMonthLabel, inDays, localName } from "./utils";

const hrService = new HrService();

const STATE_KEY: Record<number, string> = {
  [EHrAbsenceState.REQUESTED]: "requested",
  [EHrAbsenceState.APPROVED]: "approved",
  [EHrAbsenceState.REJECTED]: "rejected",
};

const STATE_TONE: Record<number, string> = {
  [EHrAbsenceState.REQUESTED]: "bg-warning-subtle text-warning-primary",
  [EHrAbsenceState.APPROVED]: "bg-success-subtle text-success-primary",
  [EHrAbsenceState.REJECTED]: "bg-danger-subtle text-danger-primary",
};

/** What narrows the list of absences. Empty text means "all". */
type TFilters = { month: string; reason: string; state: string };

const NO_FILTERS: TFilters = { month: "", reason: "", state: "" };

const SELECT_CLASS = "rounded-md border border-subtle bg-layer-1 px-3 py-1.5 text-13 text-secondary";

/** "2026-03", the way the server keys a month, so a row and a filter name the same one. */
const monthKey = (month: THrLeaveMonth) => `${month.year}-${String(month.month).padStart(2, "0")}`;

/** Whether an absence touches the month at all, whatever it came to there: a day off on a weekend counts as recorded. */
const touches = (entry: THrLeaveEntry, key: string) =>
  entry.start_date.slice(0, 7) <= key && entry.end_date.slice(0, 7) >= key;

/**
 * How much of an absence falls where the page is looking: in the month chosen, or else in the leave year.
 * The absence itself can be longer than either, and then the row says so.
 */
const partOf = (entry: THrLeaveEntry, key: string) =>
  key ? (entry.by_month[key] ?? 0) : Object.values(entry.by_month).reduce((sum, minutes) => sum + minutes, 0);

/**
 * Leave on a page of its own: how much of the leave year is gone, month by month, and each absence behind it.
 *
 * It used to open over the month. What was granted, what is waiting and when each absence fell is a second
 * thing to read, wanted now and then, and a dialog gave it no room for the question people actually ask,
 * which is how much leave was recorded in which month. A page can hold that, and filters to narrow it.
 *
 * The months come from the server and add up to what is taken, because both are the same arithmetic run
 * over different slices of the year; the absences below are listed as recorded, whole and unrounded.
 */
export const HrLeaveRoot = observer(function HrLeaveRoot() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  // Whose leave it is: somebody else's only when whoever looks after the team opened it from their month.
  const profileId = searchParams.get("profile") ?? "";
  const [start, setStart] = useState("");
  const [filters, setFilters] = useState<TFilters>(NO_FILTERS);

  const { data, isLoading, error, mutate } = useSWR(
    `HR_LEAVE_${profileId}_${start}`,
    () => hrService.leave(profileId, start),
    // Changing the year keeps the one on screen until the next arrives, rather than emptying the page
    // and unmounting the very control that was used.
    { keepPreviousData: true }
  );

  if (isLoading && !data)
    return (
      <Loader className="flex w-full flex-col gap-3">
        <Loader.Item height="72px" />
        <Loader.Item height="320px" />
      </Loader>
    );

  if (!data) return <LeaveUnavailable status={(error as { status?: number })?.status} onRetry={() => void mutate()} />;

  if (!data.year)
    return (
      <EmptyStateCompact
        title={t("hr.leave_page.no_account")}
        assetKey="unknown"
        assetClassName="size-20"
        rootClassName="py-16"
      />
    );

  return (
    <div className="flex w-full flex-col gap-7">
      <LeaveHeading
        data={data}
        showWhose={Boolean(profileId)}
        onYear={(next) => {
          setStart(next);
          // Another year has other months, so a month chosen in this one would show nothing there.
          setFilters(NO_FILTERS);
        }}
      />
      <LeaveFigures year={data.year} schedule={data.schedule} />
      <MonthsTable
        months={data.months}
        schedule={data.schedule}
        chosen={filters.month}
        onChoose={(key) => setFilters((current) => ({ ...current, month: current.month === key ? "" : key }))}
      />
      <AbsencesList data={data} filters={filters} onFilters={setFilters} />
    </div>
  );
});

/** Whose leave, which leave year, and the way to another one. */
const LeaveHeading = ({
  data,
  showWhose,
  onYear,
}: {
  data: THrLeavePage;
  /** Whether to say whose leave it is: only where it is somebody else's. */
  showWhose: boolean;
  onYear: (start: string) => void;
}) => {
  const { t, currentLocale } = useTranslation();
  const { year, years, profile } = data;
  if (!year) return null;

  const span = (from: string, to: string) =>
    `${formatDayWithYear(from, currentLocale)} – ${formatDayWithYear(to, currentLocale)}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-1">
        {showWhose && profile ? <p className="text-13 text-tertiary">{profile.member_display_name}</p> : null}
        <h1 className="text-18 font-medium text-primary">
          {t("hr.leave_panel.title", {
            from: formatDayWithYear(year.leave_year_start, currentLocale),
            to: formatDayWithYear(year.leave_year_end, currentLocale),
          })}
        </h1>
      </div>

      {years.length > 1 ? (
        <select
          value={year.leave_year_start}
          onChange={(event) => onYear(event.target.value)}
          aria-label={t("hr.leave_page.leave_year")}
          className={SELECT_CLASS}
        >
          {years.map((item) => (
            <option key={item.start} value={item.start}>
              {span(item.start, item.end)}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
};

/** What was granted, what is gone, what is waiting and what is left, in hours with the days beside them. */
const LeaveFigures = ({
  year,
  schedule,
}: {
  year: NonNullable<THrLeavePage["year"]>;
  schedule: THrWorkSchedule | null;
}) => {
  const { t } = useTranslation();

  const daysNote = (minutes: number) => {
    const days = inDays(minutes, schedule);
    return days === null ? undefined : t("hr.leave_panel.days", { days: Number(days) });
  };

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <HrFigure
        label={t("hr.leave_panel.granted")}
        value={formatMinutes(year.granted_minutes)}
        hint={daysNote(year.granted_minutes)}
      />
      <HrFigure
        label={t("hr.leave_panel.taken")}
        value={formatMinutes(year.taken_minutes)}
        hint={daysNote(year.taken_minutes)}
      />
      {year.pending_minutes > 0 ? (
        <HrFigure
          label={t("hr.leave_panel.waiting")}
          value={formatMinutes(year.pending_minutes)}
          hint={[daysNote(year.pending_minutes), t("hr.leave_panel.waiting_hint")].filter(Boolean).join(" · ")}
          tone="text-warning-primary"
        />
      ) : null}
      <HrFigure
        label={t("hr.leave_panel.left")}
        value={formatMinutes(year.remaining_minutes)}
        hint={daysNote(year.remaining_minutes)}
        tone={year.remaining_minutes < 0 ? "text-danger-primary" : undefined}
      />
    </div>
  );
};

/** An amount of time in hours with its days under it, or a dash where there is none. */
const Amount = ({ minutes, schedule, tone }: { minutes: number; schedule: THrWorkSchedule | null; tone?: string }) => {
  const { t } = useTranslation();
  if (!minutes) return <span className="text-placeholder">—</span>;

  const days = inDays(minutes, schedule);
  return (
    <span className={tone}>
      {formatMinutes(minutes)}
      {days !== null ? (
        <span className="block text-11 text-tertiary">{t("hr.leave_panel.days", { days: Number(days) })}</span>
      ) : null}
    </span>
  );
};

/**
 * How much leave was recorded in each month of the leave year.
 *
 * Choosing a month here narrows the list underneath to it. That is the reason the month is a button and
 * not only a label: the figure says how much, and the list is where somebody checks what it was.
 */
const MonthsTable = ({
  months,
  schedule,
  chosen,
  onChoose,
}: {
  months: THrLeaveMonth[];
  schedule: THrWorkSchedule | null;
  chosen: string;
  onChoose: (key: string) => void;
}) => {
  const { t, currentLocale } = useTranslation();
  const sum = (pick: (month: THrLeaveMonth) => number) => months.reduce((total, month) => total + pick(month), 0);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-16 font-medium text-primary">{t("hr.leave_page.by_month")}</h2>
      <div className="overflow-x-auto rounded-md border border-subtle">
        <table className="w-full min-w-[34rem] text-13">
          <thead className="border-b border-subtle text-13 text-placeholder">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">{t("hr.leave_page.column_month")}</th>
              <th className="px-4 py-2.5 text-right font-medium">{t("hr.leave_panel.taken")}</th>
              <th className="px-4 py-2.5 text-right font-medium">{t("hr.leave_panel.waiting")}</th>
              <th className="px-4 py-2.5 text-right font-medium">{t("hr.leave_page.other_away")}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => {
              const key = monthKey(month);
              return (
                <tr
                  key={key}
                  className={cn("border-t border-subtle first:border-t-0", chosen === key ? "bg-layer-1" : undefined)}
                >
                  <th scope="row" className="font-normal px-4 py-2 text-left">
                    <button
                      type="button"
                      aria-pressed={chosen === key}
                      onClick={() => onChoose(key)}
                      className="rounded text-primary hover:text-accent-primary focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none"
                    >
                      {formatMonthLabel(`${key}-01`, currentLocale)}
                    </button>
                  </th>
                  <td className="px-4 py-2 text-right text-primary tabular-nums">
                    <Amount minutes={month.leave_minutes} schedule={schedule} />
                  </td>
                  <td className="px-4 py-2 text-right text-warning-primary tabular-nums">
                    <Amount minutes={month.waiting_minutes} schedule={schedule} />
                  </td>
                  <td className="px-4 py-2 text-right text-secondary tabular-nums">
                    <Amount minutes={month.other_minutes} schedule={schedule} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-subtle font-medium">
              <th scope="row" className="px-4 py-2 text-left font-medium text-primary">
                {t("hr.leave_page.total")}
              </th>
              <td className="px-4 py-2 text-right text-primary tabular-nums">
                <Amount minutes={sum((month) => month.leave_minutes)} schedule={schedule} />
              </td>
              <td className="px-4 py-2 text-right text-warning-primary tabular-nums">
                <Amount minutes={sum((month) => month.waiting_minutes)} schedule={schedule} />
              </td>
              <td className="px-4 py-2 text-right text-secondary tabular-nums">
                <Amount minutes={sum((month) => month.other_minutes)} schedule={schedule} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* Under the months, where a month that comes to less than the absences below it is read. */}
      <p className="text-13 text-tertiary">{t("hr.leave_page.working_days_note")}</p>
    </section>
  );
};

/** Every absence of the leave year with what narrows it: a month, a reason, how it stands. */
const AbsencesList = ({
  data,
  filters,
  onFilters,
}: {
  data: THrLeavePage;
  filters: TFilters;
  onFilters: (next: TFilters) => void;
}) => {
  const { t, currentLocale } = useTranslation();
  const { entries, months, schedule } = data;

  const shown = entries.filter(
    (entry) =>
      (!filters.month || touches(entry, filters.month)) &&
      (!filters.reason || entry.absence_type_id === filters.reason) &&
      (!filters.state || String(entry.state) === filters.state)
  );
  const isNarrowed = Boolean(filters.month || filters.reason || filters.state);

  // The reasons that were actually used this year, not every reason the company has.
  const reasons = new Map<string, string>();
  for (const entry of entries)
    reasons.set(
      entry.absence_type_id,
      localName({ name_de: entry.absence_type_name, name_en: entry.absence_type_name_en }, currentLocale)
    );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-16 font-medium text-primary">{t("hr.leave_page.time_away")}</h2>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filters.month}
            onChange={(event) => onFilters({ ...filters, month: event.target.value })}
            aria-label={t("hr.leave_page.column_month")}
            className={SELECT_CLASS}
          >
            <option value="">{t("hr.leave_page.all_months")}</option>
            {months.map((month) => (
              <option key={monthKey(month)} value={monthKey(month)}>
                {formatMonthLabel(`${monthKey(month)}-01`, currentLocale)}
              </option>
            ))}
          </select>

          <select
            value={filters.reason}
            onChange={(event) => onFilters({ ...filters, reason: event.target.value })}
            aria-label={t("hr.leave_panel.column_what")}
            className={SELECT_CLASS}
          >
            <option value="">{t("hr.leave_page.all_reasons")}</option>
            {[...reasons].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={filters.state}
            onChange={(event) => onFilters({ ...filters, state: event.target.value })}
            aria-label={t("hr.leave_panel.column_state")}
            className={SELECT_CLASS}
          >
            <option value="">{t("hr.leave_page.all_states")}</option>
            {Object.entries(STATE_KEY).map(([value, key]) => (
              <option key={value} value={value}>
                {t(`hr.absences.state.${key}`)}
              </option>
            ))}
          </select>

          {isNarrowed ? (
            <Button
              variant="ghost"
              size="sm"
              stretch="auto"
              onClick={() => onFilters(NO_FILTERS)}
              label={t("hr.leave_page.clear_filters")}
            />
          ) : null}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-md border border-subtle bg-layer-1 px-4 py-4 text-13 text-tertiary">
          {t("hr.leave_panel.none_yet")}
        </p>
      ) : shown.length === 0 ? (
        <p className="rounded-md border border-subtle bg-layer-1 px-4 py-4 text-13 text-tertiary">
          {t("hr.leave_page.nothing_matches")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-subtle">
          <table className="w-full min-w-[40rem] text-13">
            <thead className="border-b border-subtle text-13 text-placeholder">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">{t("hr.leave_panel.column_when")}</th>
                <th className="px-4 py-2.5 text-left font-medium">{t("hr.leave_panel.column_what")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("hr.leave_panel.column_length")}</th>
                <th className="px-4 py-2.5 text-left font-medium">{t("hr.leave_panel.column_state")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  length={partOf(entry, filters.month)}
                  schedule={schedule}
                  locale={currentLocale}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const EntryRow = ({
  entry,
  length,
  schedule,
  locale,
}: {
  entry: THrLeaveEntry;
  /** What of the absence falls where the list is looking, which may be less than all of it. */
  length: number;
  schedule: THrWorkSchedule | null;
  locale: string;
}) => {
  const { t } = useTranslation();
  const days = inDays(length, schedule);
  const isRefused = entry.state === EHrAbsenceState.REJECTED;
  const when =
    entry.start_date === entry.end_date
      ? formatDayWithYear(entry.start_date, locale)
      : `${formatDayWithYear(entry.start_date, locale)} – ${formatDayWithYear(entry.end_date, locale)}`;

  return (
    <tr className="border-t border-subtle hover:bg-layer-1/60">
      <td className="px-4 py-2 text-primary">{when}</td>
      <td className="px-4 py-2">
        <div className="text-primary">
          {localName({ name_de: entry.absence_type_name, name_en: entry.absence_type_name_en }, locale)}
        </div>
        {!entry.draws_on_leave ? <div className="text-11 text-tertiary">{t("hr.leave_panel.not_counted")}</div> : null}
        {isRefused && entry.rejection_reason ? (
          <div className="text-11 text-tertiary">
            {t("hr.leave_panel.refused_because", { reason: entry.rejection_reason })}
          </div>
        ) : null}
      </td>
      <td className={cn("px-4 py-2 text-right tabular-nums", isRefused ? "text-tertiary" : "text-primary")}>
        {formatMinutes(length)}
        {days !== null ? (
          <span className="block text-11 text-tertiary">{t("hr.leave_panel.days", { days: Number(days) })}</span>
        ) : null}
        {length < entry.total_minutes ? (
          <span className="block text-11 text-tertiary">
            {t("hr.leave_page.of_total", { total: formatMinutes(entry.total_minutes) })}
          </span>
        ) : null}
      </td>
      <td className="px-4 py-2">
        <span className={cn("inline-flex rounded px-2 py-0.5 font-medium whitespace-nowrap", STATE_TONE[entry.state])}>
          {t(`hr.absences.state.${STATE_KEY[entry.state] ?? "requested"}`)}
        </span>
      </td>
    </tr>
  );
};

/** The page could not be had: refused, no such person, or something went wrong on the way. */
const LeaveUnavailable = ({ status, onRetry }: { status: number | undefined; onRetry: () => void }) => {
  const { t } = useTranslation();

  if (status === 403 || status === 404)
    return (
      <EmptyStateCompact
        title={status === 403 ? t("hr.team_time.not_permitted") : t("hr.person_month.not_found")}
        description={
          status === 403 ? t("hr.team_time.not_permitted_detail", { page: t("hr.my_time.title") }) : undefined
        }
        assetKey="members"
        assetClassName="size-20"
        rootClassName="py-16"
      />
    );

  return (
    <EmptyStateCompact
      title={t("hr.shared.load_failed")}
      description={t("hr.shared.load_failed_detail")}
      assetKey="unknown"
      assetClassName="size-20"
      rootClassName="py-16"
      actions={[{ label: t("hr.shared.retry"), variant: "secondary", onClick: onRetry }]}
    />
  );
};
