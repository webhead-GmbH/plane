/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
  CalendarDays,
  CalendarOff,
  Download,
  ListTree,
  MoreHorizontal,
  Palmtree,
  Plus,
  RefreshCw,
  Scale,
  Send,
  TriangleAlert,
  Users,
} from "lucide-react";
import useSWR from "swr";
// plane imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { useTranslation } from "@plane/i18n";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { Loader } from "@plane/blocks/skeleton";
import { setToast } from "@plane/blocks/toast";
// local imports
import { EHrPeriodState, HrService, type THrMe, type THrPeriod } from "@/services/hr.service";
import { HrDayEntriesModal } from "./day-entries-modal";
import { HrLeaveAccountModal } from "./leave-account-modal";
import { HrMonthFigures } from "./month-figures";
import { HrOpeningBalanceModal } from "./opening-balance-modal";
import { HrPeriodStepper } from "./period-stepper";
import {
  formatDayWithYear,
  formatMonthLabel,
  isPeriodEditable,
  nextMonth,
  previousMonth,
  refusalMessage,
} from "./utils";

const hrService = new HrService();

type TTranslate = (key: string, values?: Record<string, unknown>) => string;

/**
 * Why the server refused, said in the reader's language where it named a reason.
 * Often it names none, and then asking again is the only honest advice.
 */
const refusalOrRetry = (failure: unknown, t: TTranslate, locale: string) =>
  refusalMessage(failure, t, locale) ?? t("hr.my_time.toasts.try_again");

/**
 * Only a day this month's period can answer for. Whether a day may be edited is
 * the period's answer, and the period on hand is the one being viewed — so a day
 * from any other month would be judged by the wrong month's state.
 */
const dayWithinMonth = (day: string | null, viewedMonth: string) => (day && day.startsWith(viewedMonth) ? day : null);

const statusOf = (failure: unknown) => (failure as { status?: number } | undefined)?.status;

/**
 * Only a failure that might go away is worth asking again. A refusal is an
 * answer: asking again gets the same one, and every retry used to put the page
 * back to its skeleton for a moment — which reads as a page that keeps reloading.
 */
const isWorthRetrying = (failure: unknown) => {
  const status = statusOf(failure);
  return status === undefined || status >= 500;
};

export const MyTimeRoot = observer(function MyTimeRoot() {
  const now = new Date();
  // Recording time is about today, so the button opens today rather than asking.
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  // A link can name the month, as the notification about a month sent back does.
  const [searchParams] = useSearchParams();
  const [[year, month], setMonth] = useState<[number, number]>(() => {
    const asked = searchParams.get("month");
    return asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked)
      ? [Number(asked.slice(0, 4)), Number(asked.slice(5, 7))]
      : [now.getFullYear(), now.getMonth() + 1];
  });
  const [isBusy, setIsBusy] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [showOpening, setShowOpening] = useState(false);
  const [showLeave, setShowLeave] = useState(false);

  const { t, currentLocale } = useTranslation();
  const { data, isLoading, error, mutate } = useSWR(`HR_ME_${year}_${month}`, () => hrService.me(year, month), {
    shouldRetryOnError: isWorthRetrying,
    // While a timer runs, asked again every minute: one stopped elsewhere stops counting here too.
    refreshInterval: (latest) => (latest?.running_timer ? 60_000 : 0),
  });
  // The server refuses somebody who has no employment record here, rather than
  // sending them an empty month: only whoever looks after the team may open a
  // record that is not their own. For the person asking, that refusal means
  // exactly what an empty record means — nobody has set them up yet — and it is
  // the normal state of everybody on the day the module is switched on.
  const isNotEmployed = statusOf(error) === 403;

  // Checking again after a failure (a retry, or the window coming back into
  // focus) keeps what is on screen instead of flashing the skeleton over it.
  if (isLoading && !error)
    return (
      <Loader className="flex w-full flex-col gap-3">
        <Loader.Item height="96px" />
        <Loader.Item height="40px" />
        <Loader.Item height="320px" />
      </Loader>
    );

  // A failed request is not the same as having no employment record, and telling
  // somebody their hours are not being tracked when the network merely dropped
  // sends them to ask for something they already have. Only when there is nothing
  // else to show, though: the month refetches itself whenever the window comes
  // back into focus, and a laptop waking must not replace a month somebody is
  // reading — nor take the day form open over it, and whatever is typed in it.
  if (error && !data && !isNotEmployed)
    return (
      <div className="w-full">
        <EmptyStateCompact
          title={t("hr.shared.load_failed")}
          description={t("hr.shared.load_failed_detail")}
          assetKey="unknown"
          assetClassName="size-20"
          rootClassName="py-16"
          actions={[{ label: t("hr.shared.retry"), variant: "secondary", onClick: () => void mutate() }]}
        />
      </div>
    );

  // Somebody can be a member of the workspace without being employed through it —
  // an administrator, or a guest on one project. There is nothing to show them,
  // and saying so is better than an empty table.
  if (isNotEmployed || !data?.profile) return <NoRecord runsHr={!isNotEmployed && Boolean(data?.is_hr_manager)} />;

  const viewedMonth = `${year}-${String(month).padStart(2, "0")}`;
  const monthLabel = formatMonthLabel(`${viewedMonth}-01`, currentLocale);

  // Recording time is about today, so the month comes with it. Opening today's
  // form while the page still showed March asked the March period whether the
  // day was editable — so a closed March made today's form read-only, and a
  // closed today would have let March be edited.
  const openToday = () => {
    setMonth([now.getFullYear(), now.getMonth() + 1]);
    setOpenDay(todayIso);
  };

  return (
    <div className="flex w-full flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HrPeriodStepper
          label={monthLabel}
          onPrevious={() => setMonth(previousMonth(year, month))}
          onNext={() => setMonth(nextMonth(year, month))}
        />

        <MonthActions
          me={data}
          monthLabel={monthLabel}
          isBusy={isBusy}
          onBusyChange={setIsBusy}
          onRecordToday={openToday}
          onOpeningBalance={() => setShowOpening(true)}
          onShowLeave={() => setShowLeave(true)}
          onRefresh={mutate}
        />
      </div>

      <MonthBody
        me={data}
        viewedMonth={viewedMonth}
        onPickDay={setOpenDay}
        onShowMonth={setMonth}
        onShowLeave={() => setShowLeave(true)}
      />

      <HrLeaveAccountModal
        isOpen={showLeave}
        leave={data.leave}
        schedule={data.schedule}
        onClose={() => setShowLeave(false)}
      />

      <MonthDialogs
        me={data}
        openDay={openDay}
        viewedMonth={viewedMonth}
        showOpening={showOpening}
        onCloseDay={() => setOpenDay(null)}
        onCloseOpening={() => setShowOpening(false)}
        onChanged={() => void mutate()}
      />
    </div>
  );
});

/**
 * Somebody with no employment record here. Whoever runs HR without a record of
 * their own — the instance admin on the day the module goes live — is shown the
 * way to set everybody up instead, since this page has no menu to offer.
 */
const NoRecord = ({ runsHr }: { runsHr: boolean }) => {
  const { t } = useTranslation();
  const { workspaceSlug } = useParams();
  const navigate = useNavigate();

  return (
    <div className="w-full">
      <EmptyStateCompact
        title={t("hr.my_time.no_record")}
        description={t(runsHr ? "hr.my_time.no_record_manager_detail" : "hr.my_time.no_record_detail")}
        assetKey="unknown"
        assetClassName="size-20"
        rootClassName="py-16"
        actions={
          runsHr
            ? [
                {
                  label: t("hr.people.title"),
                  variant: "primary",
                  onClick: () => void navigate(`/${workspaceSlug}/team-time/people`),
                },
                {
                  label: t("hr.team_time.title"),
                  variant: "secondary",
                  onClick: () => void navigate(`/${workspaceSlug}/team-time`),
                },
              ]
            : undefined
        }
      />
    </div>
  );
};

type TMonthBodyProps = {
  me: THrMe;
  viewedMonth: string;
  onPickDay: (workDate: string) => void;
  onShowMonth: (month: [number, number]) => void;
  onShowLeave: () => void;
};

/** The month itself, or why there is nothing in it to count. */
const MonthBody = ({ me, viewedMonth, onPickDay, onShowMonth, onShowLeave }: TMonthBodyProps) => {
  const { t, currentLocale } = useTranslation();
  const hireDate = me.profile?.hire_date ?? "";
  const hireMonth = hireDate.slice(0, 7);

  // A month before the record starts has nothing in it to count.
  if (hireMonth !== "" && hireMonth > viewedMonth)
    return (
      <EmptyStateCompact
        title={t("hr.my_time.starts_later", { date: formatDayWithYear(hireDate, currentLocale) })}
        description={t("hr.my_time.starts_later_detail")}
        assetKey="unknown"
        assetClassName="size-20"
        rootClassName="py-16"
        actions={[
          {
            label: t("hr.my_time.show_first_month"),
            variant: "secondary",
            onClick: () => onShowMonth([Number(hireMonth.slice(0, 4)), Number(hireMonth.slice(5, 7))]),
          },
        ]}
      />
    );

  // Somebody added without their week filled in: their terms expect hours, but no
  // day says how many, so the month reads as nothing but zeros — which looks like a
  // broken page rather than a missing setting.
  const noWorkingWeek =
    (!me.schedule || me.schedule.weekly_minutes === 0) && me.contract?.records_target_hours !== false;

  return (
    <>
      <CorrectionNote period={me.period} monthLabel={formatMonthLabel(`${viewedMonth}-01`, currentLocale)} />
      {noWorkingWeek ? (
        <p className="flex items-center gap-1.5 rounded-md border border-subtle px-4 py-3 text-13 text-warning-primary">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {t(me.is_hr_manager ? "hr.my_time.no_working_week_manager" : "hr.my_time.no_working_week")}
        </p>
      ) : null}
      <HrMonthFigures me={me} onPickDay={onPickDay} onShowLeave={me.leave ? onShowLeave : undefined} />
    </>
  );
};

/**
 * Why a month is back with its person, where it is.
 *
 * Shown on the month itself as well as in the bell: the notification is read once
 * and dismissed, and this is what is still there when the person comes back to put
 * it right. It goes when the month is handed in again.
 */
const CorrectionNote = ({ period, monthLabel }: { period: THrPeriod | null; monthLabel: string }) => {
  const { t, currentLocale } = useTranslation();
  if (!period) return null;

  const isReopened = period.state === EHrPeriodState.REOPENED;
  const isReturned = period.state === EHrPeriodState.OPEN && Boolean(period.return_reason);
  if (!isReopened && !isReturned) return null;

  const reason = isReopened ? period.reopen_reason : period.return_reason;
  const at = isReopened ? period.reopened_at : period.returned_at;

  return (
    <div role="status" className="flex flex-col gap-1.5 rounded-md border border-subtle bg-warning-subtle px-4 py-3">
      <p className="flex items-center gap-1.5 text-13 font-medium text-warning-primary">
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        {t(isReopened ? "hr.my_time.reopened_title" : "hr.my_time.sent_back_title", { month: monthLabel })}
      </p>
      {reason ? <p className="text-13 whitespace-pre-line text-primary">{reason}</p> : null}
      <p className="text-13 text-tertiary">
        {!isReopened && period.returned_by_name && at
          ? t("hr.my_time.sent_back_by", {
              name: period.returned_by_name,
              date: formatDayWithYear(at.slice(0, 10), currentLocale),
            })
          : null}{" "}
        {t("hr.my_time.sent_back_hint")}
      </p>
    </div>
  );
};

/** Everything somebody can do about the month they are looking at. */
const MonthActions = ({
  me,
  monthLabel,
  isBusy,
  onBusyChange,
  onRecordToday,
  onOpeningBalance,
  onShowLeave,
  onRefresh,
}: {
  me: THrMe;
  monthLabel: string;
  isBusy: boolean;
  onBusyChange: (value: boolean) => void;
  onRecordToday: () => void;
  onOpeningBalance: () => void;
  onShowLeave: () => void;
  onRefresh: () => Promise<unknown>;
}) => {
  const { t, currentLocale } = useTranslation();
  // Only used to navigate, as in the month's menu below.
  const { workspaceSlug } = useParams();
  const navigate = useNavigate();
  const period = me.period;
  const keepsLeaveAccount = Boolean(me.contract?.records_leave_account);
  const [confirming, setConfirming] = useState(false);

  const handleRecompute = async () => {
    if (!period) return;
    onBusyChange(true);
    try {
      await hrService.recompute(period.id);
      await onRefresh();
      setToast({ type: "success", title: t("hr.my_time.toasts.recomputed") });
    } catch (failure) {
      setToast({
        type: "error",
        title: t("hr.my_time.toasts.not_recomputed"),
        message: refusalOrRetry(failure, t, currentLocale),
      });
    } finally {
      onBusyChange(false);
    }
  };

  const handleSubmit = async () => {
    if (!period) return;
    onBusyChange(true);
    try {
      await hrService.submit(period.id);
      await onRefresh();
      setToast({
        type: "success",
        title: t("hr.my_time.toasts.handed_in"),
        message: t("hr.my_time.toasts.handed_in_message", { month: monthLabel }),
      });
    } catch (failure) {
      setToast({
        type: "error",
        title: t("hr.my_time.toasts.not_handed_in"),
        message: refusalOrRetry(failure, t, currentLocale),
      });
    } finally {
      onBusyChange(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {/* One thing to do, and it is the thing somebody opened this page for.
            Everything else — the exports, the starting balance, the rebuild —
            is occasional and lives behind the menu, because six buttons of
            equal weight is a wall rather than a choice. */}
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("hr.my_time.record_time")}
          onClick={onRecordToday}
          icon={<Icon icon={Plus} />}
        />

        {/* The only way in for somebody who does not look after the team. Without
            a leave account there is no leave to ask for. */}
        {keepsLeaveAccount ? (
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={t("hr.absences.request")}
            onClick={() => void navigate(`/${workspaceSlug}/team-time/absences`)}
            icon={<Icon icon={CalendarOff} />}
          />
        ) : null}

        <HandInButton
          period={period}
          hasRunningTimer={me.has_running_timer}
          isBusy={isBusy}
          onHandIn={() => setConfirming(true)}
        />

        <MonthMenu
          period={period}
          isHrManager={me.is_hr_manager}
          keepsLeaveAccount={keepsLeaveAccount}
          hasLeave={Boolean(me.leave)}
          onOpeningBalance={onOpeningBalance}
          onShowLeave={onShowLeave}
          onRecompute={handleRecompute}
        />
      </div>

      {/* The one press on this screen that cannot be taken back by the person
          making it: the month stops being theirs to change, and only whoever
          looks after the team can give it back. Worth asking first. */}
      <ConfirmDialog
        variant="primary"
        isOpen={confirming}
        handleClose={() => setConfirming(false)}
        handleSubmit={() => void handleSubmit()}
        isSubmitting={isBusy}
        title={t("hr.my_time.hand_in")}
        content={t("hr.my_time.confirm_hand_in", { month: monthLabel })}
        primaryButtonText={{ default: t("hr.my_time.hand_in"), loading: t("hr.my_time.hand_in") }}
        secondaryButtonText={t("common.cancel")}
      />
    </>
  );
};

/**
 * The one press that ends a month. Only a month that can still be changed has
 * anything left to hand in, so once it has gone the button goes with it: a grey
 * one left standing after the month was handed in says nothing the state badge
 * beside the figures does not already say, and the only reason it could give for
 * being disabled would be a timer that stopped long ago.
 */
const HandInButton = ({
  period,
  hasRunningTimer,
  isBusy,
  onHandIn,
}: {
  period: THrPeriod | null;
  hasRunningTimer: boolean;
  isBusy: boolean;
  onHandIn: () => void;
}) => {
  const { t } = useTranslation();

  if (!period || !isPeriodEditable(period.state)) return null;

  // A month still running cannot be handed in — the server refuses it, because a
  // submitted month stops being rebuilt and hours logged afterwards would never
  // be counted. Saying so on the button beats letting it fail on every press.
  const monthIsRunning = !!period.to_date;
  const canHandIn = !hasRunningTimer && !monthIsRunning;

  return (
    <Tooltip
      label={
        monthIsRunning ? t("hr.my_time.cannot_hand_in.month_running") : t("hr.my_time.cannot_hand_in.timer_running")
      }
      disabled={canHandIn}
      side="bottom"
    >
      {/* A wrapper, because a disabled button receives no pointer events
          of its own and would leave somebody staring at a grey control
          with no way to find out why. */}
      <span>
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          label={t("hr.my_time.hand_in")}
          onClick={onHandIn}
          disabled={!canHandIn}
          loading={isBusy}
          icon={<Icon icon={Send} />}
        />
      </span>
    </Tooltip>
  );
};

/** The occasional things: the starting balance, the exports, a rebuild, and the ways out of one's own month. */
const MonthMenu = ({
  period,
  isHrManager,
  keepsLeaveAccount,
  hasLeave,
  onOpeningBalance,
  onShowLeave,
  onRecompute,
}: {
  period: THrPeriod | null;
  isHrManager: boolean;
  keepsLeaveAccount: boolean;
  /** Whether a leave year is on record, so there is an account to open. */
  hasLeave: boolean;
  onOpeningBalance: () => void;
  onShowLeave: () => void;
  onRecompute: () => void;
}) => {
  const { t } = useTranslation();
  // Only used to navigate, never to decide what the figures are: the month comes
  // from the server against the signed-in person, not from the address bar.
  const { workspaceSlug } = useParams();
  const navigate = useNavigate();

  return (
    <Menu>
      <MenuTrigger
        render={
          <IconButton
            variant="ghost"
            size="md"
            icon={<Icon icon={MoreHorizontal} />}
            aria-label={t("common.options")}
          />
        }
      />
      <MenuContent side="bottom" align="end">
        {hasLeave ? (
          <MenuItem icon={<Icon icon={Palmtree} />} label={t("hr.my_time.leave_account")} onClick={onShowLeave} />
        ) : null}
        <MenuItem icon={<Icon icon={Scale} />} label={t("hr.my_time.opening")} onClick={onOpeningBalance} />
        {period ? (
          <>
            <MenuItem
              icon={<Icon icon={Download} />}
              label={t("hr.my_time.export_csv")}
              onClick={() => window.open(hrService.periodExportUrl(period.id, "csv"), "_self")}
            />
            <MenuItem
              icon={<Icon icon={Download} />}
              label={t("hr.my_time.export_excel")}
              onClick={() => window.open(hrService.periodExportUrl(period.id, "xlsx"), "_self")}
            />
          </>
        ) : null}
        {period && isPeriodEditable(period.state) ? (
          <MenuItem icon={<Icon icon={RefreshCw} />} label={t("hr.my_time.bring_up_to_date")} onClick={onRecompute} />
        ) : null}
        {/* Everybody's own hours, not just a manager's view of somebody's.
          The month has only ever shown a figure a day, and the question it
          invites — on what — belongs to the person being asked about it
          first. */}
        <MenuItem
          icon={<Icon icon={ListTree} />}
          label={t("hr.detail.title")}
          onClick={() => navigate(`/${workspaceSlug}/team-time/detail`)}
        />
        {/* A public holiday credits nothing to somebody who invoices their own hours. */}
        {isHrManager || keepsLeaveAccount ? (
          <MenuItem
            icon={<Icon icon={CalendarDays} />}
            label={t("hr.holidays.title")}
            onClick={() => navigate(`/${workspaceSlug}/team-time/holidays`)}
          />
        ) : null}
        {isHrManager ? (
          <MenuItem
            icon={<Icon icon={Users} />}
            label={t("hr.my_time.everyone")}
            onClick={() => navigate(`/${workspaceSlug}/team-time`)}
          />
        ) : null}
      </MenuContent>
    </Menu>
  );
};

const MonthDialogs = ({
  me,
  openDay,
  viewedMonth,
  showOpening,
  onCloseDay,
  onCloseOpening,
  onChanged,
}: {
  me: THrMe;
  openDay: string | null;
  viewedMonth: string;
  showOpening: boolean;
  onCloseDay: () => void;
  onCloseOpening: () => void;
  onChanged: () => void;
}) => {
  const period = me.period;

  return (
    <>
      {/* Keyed by the day: opening a different one is a different form, and the
          key is what empties it rather than an effect that fires after a render
          with the previous day's entry still in the boxes. */}
      <HrDayEntriesModal
        key={openDay ?? "none"}
        workDate={dayWithinMonth(openDay, viewedMonth)}
        profileId={me.profile?.id ?? null}
        isLocked={!period || !isPeriodEditable(period.state)}
        recordsAttendance={!!me.contract?.records_attendance}
        onClose={onCloseDay}
        onChanged={onChanged}
      />

      {/* Keyed on the opening rather than reset by an effect: the profile comes
          from the fetched month, so it is a new object on every revalidation and
          an effect watching it emptied the form under whoever was using it. */}
      <HrOpeningBalanceModal
        key={showOpening ? (me.profile?.id ?? "own") : "closed"}
        person={showOpening ? me.profile : null}
        isOwn
        canRecord={false}
        onClose={onCloseOpening}
      />
    </>
  );
};
