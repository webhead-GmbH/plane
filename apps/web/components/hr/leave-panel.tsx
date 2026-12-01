/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// services
import {
  EHrAbsenceState,
  type THrLeaveEntry,
  type THrLeaveStanding,
  type THrWorkSchedule,
} from "@/services/hr.service";
// local imports
import { HrFigure } from "./figure";
import { formatDayWithYear, formatMinutes, inDays, localName } from "./utils";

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

type TProps = {
  leave: THrLeaveStanding | null | undefined;
  schedule?: THrWorkSchedule | null;
};

/**
 * The leave account, and the time away behind it.
 *
 * Both halves matter. A balance on its own is a number to take on trust, and the first
 * time it fails to move — because a request is still waiting, or because the reason
 * does not come off the account — it looks broken. So what is granted, taken and still
 * waiting is shown in hours (exact) with the days beside it (approximate, by the
 * person's usual working day), and under it every absence of the leave year with its
 * dates, its length, whether it came off the account, and where it stands.
 */
export const HrLeavePanel = ({ leave, schedule }: TProps) => {
  const { t, currentLocale } = useTranslation();

  if (!leave) return null;

  const daysNote = (minutes: number) => {
    const days = inDays(minutes, schedule);
    return days === null ? undefined : t("hr.leave_panel.days", { days: Number(days) });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <HrFigure
          label={t("hr.leave_panel.granted")}
          value={formatMinutes(leave.granted_minutes)}
          hint={daysNote(leave.granted_minutes)}
        />
        <HrFigure
          label={t("hr.leave_panel.taken")}
          value={formatMinutes(leave.taken_minutes)}
          hint={daysNote(leave.taken_minutes)}
        />
        {leave.pending_minutes > 0 ? (
          <HrFigure
            label={t("hr.leave_panel.waiting")}
            value={formatMinutes(leave.pending_minutes)}
            hint={[daysNote(leave.pending_minutes), t("hr.leave_panel.waiting_hint")].filter(Boolean).join(" · ")}
            tone="text-warning-primary"
          />
        ) : null}
        <HrFigure
          label={t("hr.leave_panel.left")}
          value={formatMinutes(leave.remaining_minutes)}
          hint={daysNote(leave.remaining_minutes)}
          tone={leave.remaining_minutes < 0 ? "text-danger-primary" : undefined}
        />
      </div>

      {leave.entries.length === 0 ? (
        <p className="rounded-md border border-subtle bg-layer-1 px-4 py-4 text-13 text-tertiary">
          {t("hr.leave_panel.none_yet")}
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
              {leave.entries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} schedule={schedule} locale={currentLocale} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const EntryRow = ({
  entry,
  schedule,
  locale,
}: {
  entry: THrLeaveEntry;
  schedule?: THrWorkSchedule | null;
  locale: string;
}) => {
  const { t } = useTranslation();
  const days = inDays(entry.total_minutes, schedule);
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
        {formatMinutes(entry.total_minutes)}
        {days !== null ? (
          <span className="block text-11 text-tertiary">{t("hr.leave_panel.days", { days: Number(days) })}</span>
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
