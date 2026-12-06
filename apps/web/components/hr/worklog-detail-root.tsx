/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { AlertTriangle, ChevronDown, ChevronRight, Timer } from "lucide-react";
import useSWR from "swr";
// plane imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { useTranslation } from "@plane/i18n";
import { cn, generateWorkItemLink } from "@plane/utils";
import { Card } from "@plane/blocks/card";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { Loader } from "@plane/blocks/skeleton";
// services
import {
  EHrPeriodState,
  HrService,
  type THrEmploymentProfile,
  type THrWorklogDetail,
  type THrWorklogDetailMonth,
  type THrWorkItemTotals,
  type THrWorklogGroup,
  type THrWorklogGrouping,
  type THrWorklogOtherRow,
  type THrWorklogRow,
} from "@/services/hr.service";
// local imports
import { HrFigure } from "./figure";
import { useTickingNow } from "./running-timer";
import { DetailPeriodPicker, rangeAround, type TDetailRange } from "./worklog-detail-period";
import { DetailFilters, ExportButton, FilteredNote, GroupingTabs } from "./worklog-detail-tools";
import { CATEGORY_KEY } from "./worklog-detail-export";
import { formatDayLabel, formatDayWithYear, formatMinutes, isoDay, periodStateKey } from "./utils";

const hrService = new HrService();

/** The text columns of the work-item table, in reading order. */
const DETAIL_COLUMNS = ["hr.detail.column_what", "hr.detail.column_when", "hr.detail.column_note"];

/** The text columns of the other-hours table: the day leads, since there is no work item to name. */
const OTHER_COLUMNS = ["hr.detail.column_when", "hr.detail.column_what", "hr.detail.column_note"];

/**
 * Raw seconds for one row, so a single entry never claims a rounded figure.
 *
 * Under a minute is said in words rather than shown as `0:00`. The seconds are
 * real — they are summed with the rest of the day before anything is rounded —
 * and a zero beside a non-zero subtotal reads as a bug rather than as a short
 * entry.
 */
const useRowDuration = () => {
  const { t } = useTranslation();
  return (seconds: number | null) => {
    if (seconds === null) return "—";
    if (seconds > 0 && seconds < 30) return t("hr.detail.under_a_minute");
    return formatMinutes(Math.round(seconds / 60));
  };
};

/**
 * How long a timer still running has run so far, in seconds; 0 for anything else.
 *
 * The server sends a running timer with no length, because until it stops it has
 * none and the month does not count it. Counting it here, as it goes, is what My
 * time does too: nobody should have to stop the clock to see where the day stands.
 */
const liveSeconds = (row: THrWorklogRow, now: number) =>
  row.is_running && row.started_at ? Math.max(0, Math.floor((now - Date.parse(row.started_at)) / 1000)) : 0;

/** The whole minutes the running timers among these rows have added so far, rounded down as My time does. */
const liveMinutes = (rows: THrWorklogRow[], now: number) =>
  rows.reduce((total, row) => total + Math.floor(liveSeconds(row, now) / 60), 0);

/**
 * Who is reading, and whose months they are allowed to open.
 *
 * A manager can look at anybody, so the list of people is worth fetching only
 * for one; everybody else only ever sees themselves.
 */
const useHrViewer = (personId: string) => {
  const { data: me, isLoading, error } = useSWR("HR_ME_ROLE", () => hrService.me());
  const isManager = Boolean(me?.is_hr_manager);
  const { data: people } = useSWR(isManager ? "HR_EMPLOYEES" : null, () => hrService.employees());

  return {
    isManager,
    people: people ?? [],
    // Whoever is being looked at: the person picked, or the reader themselves.
    subjectId: personId || me?.profile?.id || "",
    // Reading their own hours, where "this person" is the reader and is better called "you".
    isSelf: !personId || personId === me?.profile?.id,
    isLoading,
    error,
  };
};

/**
 * One person's month, once it is settled who that person is.
 *
 * Whether the screen is still waiting, and whether it has been left with
 * nothing, are both decided here rather than in the layout, because both turn
 * on the same thing: a month already on the table outranks a request that is
 * still in the air or has just come back empty-handed.
 */
const useWorklogDetail = (
  personId: string,
  start: string,
  end: string,
  grouping: THrWorklogGrouping,
  project: string,
  query: string
) => {
  const viewer = useHrViewer(personId);
  const { subjectId } = viewer;

  const question = subjectId ? `HR_WORKLOG_DETAIL_${subjectId}_${start}_${end}_${grouping}_${project}_${query}` : null;

  const { data, isLoading, error, mutate } = useSWR(
    question,
    // Each answer is kept alongside the question it answers, because the answer
    // itself cannot say whose hours it is.
    async () => ({
      question,
      detail: await hrService.worklogDetail(subjectId, start, end, grouping, project, query),
    }),
    // The days, the person and the grouping are all in the key, so changing any
    // of them would otherwise empty the table and unmount the very control that
    // was just used — taking the keyboard focus, or the button under the cursor,
    // with it.
    //
    // Asked again every minute while a timer runs, as My time is, so a timer
    // stopped somewhere else stops counting here too.
    { keepPreviousData: true, refreshInterval: (latest) => (latest?.detail.running ? 60_000 : 0) }
  );

  const refusal = (error ?? viewer.error) as { status?: number } | undefined;
  const notAllowed = refusal?.status === 403;
  const isAnswer = data?.question === question;

  return {
    isManager: viewer.isManager,
    people: viewer.people,
    subjectId,
    isSelf: viewer.isSelf,
    detail: data?.detail ?? null,
    notAllowed,
    isLoading: (isLoading || viewer.isLoading) && !data,
    // Failed only when there is nothing good to show — a failed revalidation of
    // the month on screen must not wipe a table somebody is reading. A month
    // that was asked for and never arrived is a different matter: leaving the
    // one before it under the new month's label, or under somebody else's name,
    // would have it read as an answer it is not.
    hasFailed: Boolean(error || viewer.error) && (notAllowed || !isAnswer),
    retry: () => void mutate(),
  };
};

/**
 * Where a month's hours went, entry by entry.
 *
 * The month has only ever shown one number a day. That answers "how much" and
 * leaves the question it invites — on what — with nowhere to be asked, so the
 * only way to check a figure was to open every work item in turn.
 *
 * Grouping is the whole point rather than a decoration: the same hours read as
 * a week's shape, as a list of work items, or as which project took the month,
 * and which of those a person needs depends entirely on why they are looking.
 *
 * What is on screen is a handful of separate things — the controls that choose
 * what to show, the figures that summarise it, and the rows themselves — so
 * each of them is its own component. Only this one holds what was chosen, and
 * fetching what was chosen belongs to the hook above.
 */
export const HrWorklogDetailRoot = observer(function HrWorklogDetailRoot() {
  const { currentLocale } = useTranslation();
  // This month, as the screen has always opened on.
  const [range, setRange] = useState<TDetailRange>(() => rangeAround("month", isoDay(new Date())));
  const [grouping, setGrouping] = useState<THrWorklogGrouping>("day");
  const [personId, setPersonId] = useState("");
  const [project, setProject] = useState("");
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  const { isManager, people, subjectId, isSelf, detail, notAllowed, isLoading, hasFailed, retry } = useWorklogDetail(
    personId,
    range.start,
    range.end,
    grouping,
    project,
    query
  );
  const now = useTickingNow(Boolean(detail && detail.running > 0));

  // A month keeps the name its file always had; any other stretch is named by its days.
  let fileName = `hours-${range.start}_${range.end}.csv`;
  if (range.span === "month") fileName = `hours-${range.start.slice(0, 7)}.csv`;
  else if (range.start === range.end) fileName = `hours-${range.start}.csv`;

  if (isLoading)
    return (
      <Loader className="flex w-full flex-col gap-3">
        <Loader.Item height="72px" />
        <Loader.Item height="320px" />
      </Loader>
    );

  // Somebody can be a member of the workspace without being employed through it.
  // For them there is nothing here at all and nothing to choose from, where a
  // manager with no hours of their own has everybody else's to look at.
  if (!subjectId && !isManager) return <NoEmploymentRecord />;

  if (hasFailed) return <DetailUnavailable notAllowed={notAllowed} onRetry={retry} />;

  return (
    <div className="flex w-full flex-col gap-7">
      <DetailControls
        range={range}
        onRangeChange={setRange}
        isManager={isManager}
        people={people}
        personId={personId}
        // Somebody else's month has other projects, so the one chosen for the last person would show nothing.
        onPersonChange={(value) => {
          setPersonId(value);
          setProject("");
        }}
        grouping={grouping}
        onGroupingChange={setGrouping}
        detail={detail}
        project={project}
        onProject={setProject}
        query={query}
        onQuery={setQuery}
        fileName={fileName}
      />

      {subjectId ? (
        <>
          <DetailSummary detail={detail} now={now} />

          <FilteredNote
            detail={detail}
            onClear={() => {
              setProject("");
              setQuery("");
            }}
          />

          <DetailTable
            detail={detail}
            grouping={grouping}
            scope={`${subjectId}_${range.start}_${range.end}_${grouping}`}
            opened={opened}
            onToggle={(seat, nextOpen) => setOpened((current) => ({ ...current, [seat]: nextOpen }))}
            locale={currentLocale}
            now={now}
            isSelf={isSelf}
          />

          <OtherHours detail={detail} locale={currentLocale} />

          <DetailFootnote detail={detail} />
        </>
      ) : (
        <NobodyChosen />
      )}
    </div>
  );
});

/** Whose hours, which days, and how they are gathered. */
const DetailControls = ({
  range,
  onRangeChange,
  isManager,
  people,
  personId,
  onPersonChange,
  grouping,
  onGroupingChange,
  detail,
  project,
  onProject,
  query,
  onQuery,
  fileName,
}: {
  range: TDetailRange;
  onRangeChange: (range: TDetailRange) => void;
  isManager: boolean;
  people: THrEmploymentProfile[];
  personId: string;
  onPersonChange: (value: string) => void;
  grouping: THrWorklogGrouping;
  onGroupingChange: (value: THrWorklogGrouping) => void;
  detail: THrWorklogDetail | null;
  project: string;
  onProject: (id: string) => void;
  query: string;
  onQuery: (text: string) => void;
  fileName: string;
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <DetailPeriodPicker range={range} onChange={onRangeChange} />

        <div className="flex flex-wrap items-center gap-3">
          {isManager ? (
            <select
              value={personId}
              onChange={(event) => onPersonChange(event.target.value)}
              aria-label={t("hr.detail.whose")}
              className="rounded-md border border-subtle bg-layer-1 px-3 py-1.5 text-13 text-secondary"
            >
              <option value="">{t("hr.detail.mine")}</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.member_display_name || person.member_email}
                </option>
              ))}
            </select>
          ) : null}

          <ExportButton detail={detail} fileName={fileName} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <GroupingTabs value={grouping} onChange={onGroupingChange} />
        <DetailFilters
          projects={detail?.projects ?? []}
          project={project}
          onProject={onProject}
          query={query}
          onQuery={onQuery}
        />
      </div>
    </div>
  );
};

/**
 * What the days come to, and the two things those figures cannot say alone:
 * a timer still running is counted only so far, and an entry the month counted
 * may no longer be there to show.
 */
const DetailSummary = ({ detail, now }: { detail: THrWorklogDetail | null; now: number }) => {
  const { t } = useTranslation();
  // What a running timer has added so far, counted in as it goes.
  const running = (detail?.groups ?? []).reduce((total, group) => total + liveMinutes(group.rows, now), 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <HrFigure
          label={t("hr.detail.on_work_items")}
          value={formatMinutes((detail?.work_item_minutes ?? 0) + running)}
        />
        <HrFigure label={t("hr.detail.other_hours")} value={formatMinutes(detail?.other_minutes ?? 0)} />
        <HrFigure
          label={t("hr.detail.entries")}
          value={String((detail?.groups ?? []).reduce((total, row) => total + row.entries, 0))}
        />
        {/*
         * The month's own word, not a word of this screen's invention: a month
         * that has merely been handed in is not the same thing as one payroll
         * has closed, and somebody who spots a mistake the next day needs to
         * know which of the two they are looking at. A month nobody has ever
         * opened has not been handed in, so that is what it says. The hint
         * still answers the other question — whether these hours can change.
         *
         * Days that run across several months give every month's own word.
         */}
        {detail && detail.months.length > 1 ? (
          <MonthsStateFigure months={detail.months} />
        ) : (
          <HrFigure
            label={t("hr.detail.month_state")}
            value={t(periodStateKey(detail?.period_state ?? EHrPeriodState.OPEN))}
            hint={detail?.is_settled ? t("hr.detail.frozen_hint") : t("hr.detail.live_hint")}
          />
        )}
      </div>

      {detail && detail.running > 0 ? (
        <p className="inline-flex items-center gap-1.5 text-13 text-tertiary">
          <Timer className="size-3.5" />
          {t("hr.detail.running_note")}
        </p>
      ) : null}

      {detail && detail.missing > 0 ? (
        <p className="inline-flex items-center gap-1.5 text-13 text-warning-primary">
          <AlertTriangle className="size-3.5" />
          {t("hr.detail.missing_note", { count: detail.missing })}
        </p>
      ) : null}
    </>
  );
};

/** Months next to each other that stand the same way, oldest first: "Jan – Oct 2026, closed". */
const monthRuns = (months: THrWorklogDetailMonth[]) => {
  const runs: { first: THrWorklogDetailMonth; last: THrWorklogDetailMonth; state: EHrPeriodState }[] = [];
  for (const month of months) {
    // A month nobody has opened yet has not been handed in, as the single-month card says too.
    const state = month.period_state ?? EHrPeriodState.OPEN;
    const previous = runs.at(-1);
    if (previous && previous.state === state) previous.last = month;
    else runs.push({ first: month, last: month, state });
  }
  return runs;
};

/** One month, or a run of them, by name: "Nov 2026", "Oct – Dec 2026". */
const runLabel = (first: THrWorklogDetailMonth, last: THrWorklogDetailMonth, locale?: string) => {
  const from = new Date(first.year, first.month - 1, 1);
  if (first === last) return from.toLocaleDateString(locale, { month: "short", year: "numeric" });
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }).formatRange(
    from,
    new Date(last.year, last.month - 1, 1)
  );
};

/**
 * Where each month the days touch stands: handed in, agreed, closed, or not yet.
 *
 * Each month is handed in and closed on its own, so a stretch across several of
 * them has no single state — but each of its months has one, and that is what
 * somebody checking the hours needs. Months in a row that stand the same way
 * are said once, so a year reads as two or three lines rather than twelve; when
 * every month stands the same way it is one word, like the single-month card.
 */
const MonthsStateFigure = ({ months }: { months: THrWorklogDetailMonth[] }) => {
  const { t, currentLocale } = useTranslation();
  const runs = monthRuns(months);

  if (runs.length === 1)
    return (
      <HrFigure
        label={t("hr.detail.months_state")}
        value={t(periodStateKey(runs[0].state))}
        hint={runLabel(runs[0].first, runs[0].last, currentLocale)}
      />
    );

  return (
    <Card direction="column" spacing="sm" className="gap-1 space-y-0">
      <span className="text-13 text-placeholder">{t("hr.detail.months_state")}</span>
      <ul className="flex flex-col gap-0.5">
        {runs.map((run) => (
          <li
            key={`${run.first.year}-${run.first.month}`}
            className="flex items-baseline justify-between gap-3 text-13"
          >
            <span className="text-tertiary">{runLabel(run.first, run.last, currentLocale)}</span>
            <span className="font-medium text-primary">{t(periodStateKey(run.state))}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
};

/**
 * The heading row the two detail tables share: their text columns in the order
 * given, then how long, which always closes the row on the right.
 */
const DetailTableHead = ({ columns }: { columns: string[] }) => {
  const { t } = useTranslation();

  return (
    <thead className="border-b border-subtle text-13 text-placeholder">
      <tr>
        {columns.map((column) => (
          <th key={column} className="px-4 py-2.5 text-left font-medium">
            {t(column)}
          </th>
        ))}
        <th className="px-4 py-2.5 text-right font-medium">{t("hr.detail.column_long")}</th>
      </tr>
    </thead>
  );
};

/** The month's work-item hours, gathered the way the reader asked for them. */
const DetailTable = ({
  detail,
  grouping,
  scope,
  opened,
  onToggle,
  locale,
  now,
  isSelf,
}: {
  detail: THrWorklogDetail | null;
  grouping: THrWorklogGrouping;
  /**
   * Which person, days and grouping these rows belong to. A day's key is only
   * its date — the same string for every person and every month — so without
   * this, collapsing one person's Monday collapsed everybody's.
   */
  scope: string;
  opened: Record<string, boolean>;
  onToggle: (seat: string, nextOpen: boolean) => void;
  locale?: string;
  /** The time now, for counting a running timer as it goes. */
  now: number;
  /** Whether the reader is looking at their own hours. */
  isSelf: boolean;
}) => {
  const { t } = useTranslation();
  const groups = detail?.groups ?? [];
  const total = (detail?.work_item_minutes ?? 0) + groups.reduce((sum, group) => sum + liveMinutes(group.rows, now), 0);

  const groupLabel = (row: THrWorklogGroup) => {
    if (grouping === "day") return formatDayLabel(row.first_day, locale);
    if (grouping === "week") return t("hr.detail.week_of", { date: formatDayWithYear(row.first_day, locale) });
    return row.label || t("hr.detail.unnamed");
  };

  if (groups.length === 0)
    return (
      <div className="rounded-md border border-subtle bg-layer-1 px-4 py-6 text-13 text-tertiary">
        {detail?.filtered ? t("hr.detail.nothing_matches") : t("hr.detail.nothing_logged")}
      </div>
    );

  return (
    <div className="overflow-x-auto rounded-md border border-subtle">
      <table className="w-full min-w-[52rem] text-13">
        <DetailTableHead columns={DETAIL_COLUMNS} />
        <tbody>
          {groups.map((row) => {
            // Days open by default, because that is the shape people read a
            // month in; the other groupings are a list to scan first.
            const seat = `${scope}_${row.key}`;
            const isOpen = opened[seat] ?? grouping === "day";
            return (
              <GroupRows
                key={row.key}
                group={row}
                label={groupLabel(row)}
                isOpen={isOpen}
                onToggle={() => onToggle(seat, !isOpen)}
                locale={locale}
                showDay={grouping !== "day"}
                // A day is a sliver of a month and the share says nothing there; for the rest it says which
                // work item, project or week took the month.
                shareOf={grouping === "day" ? 0 : total}
                itemTotals={grouping === "work_item" ? detail?.work_item_totals?.[row.key] : undefined}
                now={now}
                isSelf={isSelf}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

/**
 * Hours with no work item behind them — the other half of the day.
 *
 * Its own table rather than rows mixed into the one above: these have no work
 * item at all and their project is optional, so several columns would be
 * structurally empty, and presenting them as work-item time would tell the
 * story wrong.
 */
const OtherHours = ({ detail, locale }: { detail: THrWorklogDetail | null; locale?: string }) => {
  const { t } = useTranslation();
  const rows: THrWorklogOtherRow[] = detail?.other ?? [];
  if (rows.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-16 font-medium text-primary">{t("hr.detail.other_title")}</h3>
      <p className="text-13 text-tertiary">{t("hr.detail.other_subtitle")}</p>
      <div className="overflow-x-auto rounded-md border border-subtle">
        <table className="w-full min-w-[36rem] text-13">
          <DetailTableHead columns={OTHER_COLUMNS} />
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-subtle hover:bg-layer-1/60">
                <td className="px-4 py-2 text-tertiary">{formatDayLabel(row.day, locale)}</td>
                <td className="px-4 py-2 text-primary">
                  {t(`hr.entries.category.${CATEGORY_KEY[row.category] ?? "admin"}`)}
                </td>
                <td className="px-4 py-2 text-tertiary">{row.note}</td>
                <td className="px-4 py-2 text-right text-primary tabular-nums">{formatMinutes(row.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

/** A total of seconds as hours and minutes, rounded once, at the end. */
const allTime = (seconds: number) => formatMinutes(Math.round(seconds / 60));

/** One group's header row, and its entries when it is open. */
const GroupRows = ({
  group,
  label,
  isOpen,
  onToggle,
  locale,
  showDay,
  shareOf,
  itemTotals,
  now,
  isSelf,
}: {
  group: THrWorklogGroup;
  label: string;
  isOpen: boolean;
  onToggle: () => void;
  locale?: string;
  /** False when the group header already names the day these rows fall on. */
  showDay: boolean;
  /** The minutes of everything listed, to say what share of it this group is. Zero says nothing. */
  shareOf: number;
  /** What the work item has taken in all, whatever month and whoever logged it. */
  itemTotals?: THrWorkItemTotals;
  now: number;
  isSelf: boolean;
}) => {
  const { t } = useTranslation();
  const isRunning = group.rows.some((row) => row.is_running);
  const minutes = group.minutes + liveMinutes(group.rows, now);
  // The running timer belongs to this person, so its time so far is theirs and everybody's.
  const runningSeconds = group.rows.reduce((total, row) => total + liveSeconds(row, now), 0);

  const allTimeText = () => {
    if (!itemTotals) return "";
    const person = allTime(itemTotals.person_seconds + runningSeconds);
    if (itemTotals.everyone_seconds === null)
      return isSelf ? t("hr.detail.item_all_time_yours", { person }) : t("hr.detail.item_all_time_person", { person });
    const everyone = allTime(itemTotals.everyone_seconds + runningSeconds);
    return isSelf
      ? t("hr.detail.item_all_time_you", { person, everyone })
      : t("hr.detail.item_all_time", { person, everyone });
  };

  return (
    <>
      <tr className="border-t border-subtle bg-layer-1/40">
        <td colSpan={3} className="px-4 py-2">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isOpen}
            className="inline-flex items-center gap-1.5 rounded-md text-13 font-medium text-primary focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none"
          >
            {isOpen ? (
              <ChevronDown className="size-3.5 text-tertiary" />
            ) : (
              <ChevronRight className="size-3.5 text-tertiary" />
            )}
            {label}
            <span className="font-normal text-13 text-tertiary">
              {t("hr.detail.entry_count", { count: group.entries })}
            </span>
          </button>
          {/* Said on the group, not only on its row: by work item or project the group starts closed. */}
          {isRunning ? (
            <span className="ml-2 inline-flex items-center gap-1 text-13 text-success-primary">
              <Timer className="size-3.5" aria-hidden />
              {t("hr.detail.timer_on")}
            </span>
          ) : null}
          {shareOf > 0 ? (
            <span className="ml-2 text-13 text-tertiary">
              {t("hr.detail.share", { percent: Math.round((minutes / shareOf) * 100) })}
            </span>
          ) : null}
          {itemTotals ? <div className="font-normal mt-0.5 pl-5 text-13 text-tertiary">{allTimeText()}</div> : null}
        </td>
        <td className="px-4 py-2 text-right font-medium text-primary tabular-nums">{formatMinutes(minutes)}</td>
      </tr>
      {isOpen
        ? group.rows.map((row) => <EntryRow key={row.id} row={row} locale={locale} showDay={showDay} now={now} />)
        : null}
    </>
  );
};

/**
 * Where the work item behind an entry can be opened, if it can.
 *
 * Built from the workspace the hour was logged in, not the one on screen: the month counts hours
 * wherever they were logged, so a row may belong to another workspace. A work item that has since
 * been deleted has nowhere to go, and neither has an entry whose key is incomplete.
 */
const workItemLink = (row: THrWorklogRow) =>
  !row.gone && row.issue_id && row.project_id && row.workspace_slug && row.project_identifier && row.issue_sequence_id
    ? generateWorkItemLink({
        workspaceSlug: row.workspace_slug,
        projectId: row.project_id,
        issueId: row.issue_id,
        projectIdentifier: row.project_identifier,
        sequenceId: row.issue_sequence_id,
      })
    : null;

/** One logged entry. */
const EntryRow = ({
  row,
  locale,
  showDay,
  now,
}: {
  row: THrWorklogRow;
  locale?: string;
  showDay: boolean;
  now: number;
}) => {
  const { t } = useTranslation();
  const duration = useRowDuration();
  const key =
    row.project_identifier && row.issue_sequence_id ? `${row.project_identifier}-${row.issue_sequence_id}` : "";
  const href = workItemLink(row);
  const title = (
    <>
      {key ? <span className="text-13 tracking-wide text-tertiary tabular-nums">{key}</span> : null}
      <span className="text-primary">{row.issue_name || t("hr.detail.unnamed")}</span>
    </>
  );

  return (
    <tr className={cn("border-t border-subtle hover:bg-layer-1/60", row.gone && "text-tertiary line-through")}>
      <td className="px-4 py-2">
        <div className="flex items-center gap-2">
          {/*
           * A new tab, like the rows of every work item list: this table's month, person and grouping
           * are held on the screen, not in the address, so leaving it in place would lose them.
           */}
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-2 rounded-sm hover:underline focus-visible:ring-1 focus-visible:ring-accent-strong focus-visible:outline-none"
            >
              {title}
            </a>
          ) : (
            title
          )}
          {row.is_running ? (
            <Tooltip label={t("hr.detail.still_running")} side="top">
              <Timer className="size-3.5 text-success-primary" aria-label={t("hr.detail.still_running")} />
            </Tooltip>
          ) : null}
          {row.gone ? (
            <Tooltip label={t("hr.detail.gone")} side="top">
              <AlertTriangle className="size-3.5 text-warning-primary" aria-label={t("hr.detail.gone")} />
            </Tooltip>
          ) : null}
        </div>
        <div className="text-13 text-tertiary">{row.project_name}</div>
      </td>
      <td className="px-4 py-2 text-tertiary">
        {showDay ? formatDayLabel(row.day, locale) : null}
        {row.entered_by_hand ? <span className={showDay ? "ml-2" : undefined}>{t("hr.detail.by_hand")}</span> : null}
        {row.auto_stopped ? (
          <Tooltip label={t("hr.detail.auto_stopped_hint")} side="top">
            <span className="ml-2 text-warning-primary">{t("hr.detail.auto_stopped")}</span>
          </Tooltip>
        ) : null}
      </td>
      <td className="px-4 py-2 text-tertiary">{row.note}</td>
      <td className="px-4 py-2 text-right text-primary tabular-nums">
        {/* A running timer has no length yet; what it shows is how long it has run so far, and it keeps going. */}
        {row.is_running ? (
          <span className="text-success-primary">{formatMinutes(Math.floor(liveSeconds(row, now) / 60))}</span>
        ) : (
          duration(row.seconds)
        )}
      </td>
    </tr>
  );
};

/** The small print, plus the warning the months that do not add up have earned. */
const DetailFootnote = ({ detail }: { detail: THrWorklogDetail | null }) => {
  const { t } = useTranslation();

  return (
    <p className="text-13 text-tertiary">
      {detail && !detail.totals_reconcile ? `${t("hr.detail.rounding_note")} ` : ""}
      {t("hr.detail.footnote")}
    </p>
  );
};

/**
 * Somebody who looks after the team but has no hours of their own — typically
 * whoever administers the installation.
 *
 * There is nobody to ask about until they choose, so nothing was fetched, and a
 * screen that filled the gap with its own defaults would state four confident
 * figures — no hours, no entries, a month still open — about a month it never
 * asked for. The reasonable conclusion from that is that hours have been lost.
 */
const NobodyChosen = () => {
  const { t } = useTranslation();

  return (
    <div className="rounded-md border border-subtle bg-layer-1 px-4 py-6 text-13 text-tertiary">
      {t("hr.people.pick_somebody_first")}
    </div>
  );
};

/** Somebody the workspace knows, but the employer does not. */
const NoEmploymentRecord = () => {
  const { t } = useTranslation();

  return (
    <div className="w-full">
      <EmptyStateCompact
        title={t("hr.my_time.no_record")}
        description={t("hr.my_time.no_record_detail")}
        assetKey="unknown"
        assetClassName="size-20"
        rootClassName="py-16"
      />
    </div>
  );
};

/**
 * Why there is no month on screen. Either it was never this reader's to see, in
 * which case asking again would only be refused again, or it simply did not
 * arrive — and that one is worth another try.
 */
const DetailUnavailable = ({ notAllowed, onRetry }: { notAllowed: boolean; onRetry: () => void }) => {
  const { t } = useTranslation();

  return (
    <div className="w-full">
      <EmptyStateCompact
        title={notAllowed ? t("hr.team_time.not_permitted") : t("hr.shared.load_failed")}
        description={
          notAllowed
            ? t("hr.team_time.not_permitted_detail", { page: t("hr.my_time.title") })
            : t("hr.shared.load_failed_detail")
        }
        assetKey={notAllowed ? "members" : "unknown"}
        assetClassName="size-20"
        rootClassName="py-16"
        actions={notAllowed ? [] : [{ label: t("hr.shared.retry"), variant: "secondary", onClick: onRetry }]}
      />
    </div>
  );
};
