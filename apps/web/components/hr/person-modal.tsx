/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import { Dialog, DialogContent, DialogTitle } from "@makeplane/propel/components/dialog";
import { cn } from "@plane/utils";
// services
import {
  EHrArrangement,
  type THrContract,
  type THrEmploymentProfile,
  type THrWorkSchedule,
} from "@/services/hr.service";
// local imports
import { formatMinutes, parseDuration } from "./utils";

const WEEKDAYS = [
  { key: "monday_minutes", label: "hr.people.weekday.monday" },
  { key: "tuesday_minutes", label: "hr.people.weekday.tuesday" },
  { key: "wednesday_minutes", label: "hr.people.weekday.wednesday" },
  { key: "thursday_minutes", label: "hr.people.weekday.thursday" },
  { key: "friday_minutes", label: "hr.people.weekday.friday" },
  { key: "saturday_minutes", label: "hr.people.weekday.saturday" },
  { key: "sunday_minutes", label: "hr.people.weekday.sunday" },
] as const;

const ARRANGEMENTS = [
  EHrArrangement.ONSITE_FULL_TIME,
  EHrArrangement.ONSITE_PART_TIME,
  EHrArrangement.REMOTE_FULL_TIME_INVOICING,
  EHrArrangement.REMOTE_PART_TIME_INVOICING,
];

/**
 * Somebody who invoices their own hours is not owed a length of day: nothing is
 * short when they work less and nothing is over when they work more, and a
 * public holiday credits them nothing because there was no day to lose.
 */
const owesHoursByTheDay = (arrangement: EHrArrangement) =>
  arrangement !== EHrArrangement.REMOTE_FULL_TIME_INVOICING &&
  arrangement !== EHrArrangement.REMOTE_PART_TIME_INVOICING;

export type TPersonDraft = {
  profile: Partial<THrEmploymentProfile>;
  contract: Partial<THrContract>;
  schedule: Partial<THrWorkSchedule>;
};

/** Whether the person's terms and week, which the form is seeded from, have arrived. */
export type TTermsState = "loading" | "ready" | "failed";

type TProps = {
  isOpen: boolean;
  termsState: TTermsState;
  person: THrEmploymentProfile | null;
  contract: THrContract | null;
  schedule: THrWorkSchedule | null;
  isBusy: boolean;
  onClose: () => void;
  onSave: (draft: TPersonDraft) => void;
};

/**
 * Everything that decides what a person's month comes to.
 *
 * The three records are edited together rather than on separate screens because
 * they are only meaningful together: terms without a schedule owe hours on no
 * particular day, and a schedule without terms is a pattern nobody is held to.
 * Someone setting a person up half way would produce months that compute, and
 * compute wrongly.
 */
export const HrPersonModal = ({ isOpen, termsState, person, contract, schedule, isBusy, onClose, onSave }: TProps) => {
  const { t } = useTranslation();

  // Seeded once, when this dialog is built. The caller keys it on the person,
  // the terms and the schedule together, so any of those arriving or changing
  // builds a new dialog — and a revalidation that hands back the same three
  // records leaves whoever is typing alone.
  const [hireDate, setHireDate] = useState(person?.hire_date ?? "");
  const [timezone, setTimezone] = useState(person?.timezone || "Europe/Vienna");
  const [isManager, setIsManager] = useState(person?.is_hr_manager ?? false);
  const [canApproveOwn, setCanApproveOwn] = useState(person?.can_approve_own_month ?? false);
  const [crmStaffId, setCrmStaffId] = useState(person?.crm_staff_id ? String(person.crm_staff_id) : "");
  const [arrangement, setArrangement] = useState<EHrArrangement>(
    (contract?.arrangement as EHrArrangement) ?? EHrArrangement.ONSITE_FULL_TIME
  );
  const [recordsTarget, setRecordsTarget] = useState(contract?.records_target_hours ?? true);
  const [validFrom, setValidFrom] = useState(contract?.valid_from ?? person?.hire_date ?? "");
  const [days, setDays] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      WEEKDAYS.map(({ key }) => {
        const minutes = schedule?.[key] ?? 0;
        return [key, minutes ? formatMinutes(minutes) : ""];
      })
    )
  );
  const [problem, setProblem] = useState<string | null>(null);

  const weekMinutes = WEEKDAYS.reduce((total, { key }) => total + (parseDuration(days[key] ?? "") ?? 0), 0);

  const handleSave = () => {
    // A day typed but unreadable must not quietly become a day off.
    const unreadable = WEEKDAYS.find(({ key }) => {
      const raw = (days[key] ?? "").trim();
      return raw !== "" && parseDuration(raw) === null;
    });
    if (unreadable) {
      setProblem(t("hr.people.errors.bad_duration"));
      return;
    }
    if (!hireDate) {
      setProblem(t("hr.people.errors.hire_date_required"));
      return;
    }
    if (weekMinutes === 0) {
      setProblem(t("hr.people.errors.week_required"));
      return;
    }
    // A typo here reads as a whole number and comes out as NaN, which becomes
    // null on the way to the server — and null is how the field is deliberately
    // cleared. So a mistyped id did not fail: it silently put the person back on
    // the email match, and nothing on any screen said their hours had stopped
    // reaching the CRM under the id somebody had chosen for them.
    const staffId = crmStaffId.trim();
    if (staffId !== "" && !/^[1-9][0-9]*$/.test(staffId)) {
      setProblem(t("hr.people.errors.bad_crm_staff_id"));
      return;
    }

    onSave({
      profile: {
        hire_date: hireDate,
        timezone,
        is_hr_manager: isManager,
        // Only meaningful for somebody who looks after the team, so taking that away
        // takes this with it.
        can_approve_own_month: isManager && canApproveOwn,
        // Empty clears it, which puts them back on the email match. Anything
        // else has been checked above, so it is a number by the time it is sent.
        crm_staff_id: staffId === "" ? null : Number(staffId),
      },
      contract: {
        valid_from: validFrom || hireDate,
        arrangement,
        records_target_hours: recordsTarget,
        // Kept in step with the target, because they answer the same question.
        // Where a day owes hours, a day of leave has to credit them and come off
        // the entitlement; off, an approved week away reads as a week short and
        // the leave nobody spent sits there for ever.
        records_leave_account: recordsTarget,
        weekly_minutes: weekMinutes || null,
      },
      schedule: {
        valid_from: validFrom || hireDate,
        ...Object.fromEntries(WEEKDAYS.map(({ key }) => [key, parseDuration(days[key] ?? "") ?? 0])),
      },
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="lg">
        <div className="flex max-h-[80vh] flex-col gap-5 overflow-y-auto p-5">
          <div>
            <DialogTitle>{person?.member_display_name || person?.member_email}</DialogTitle>
            <p className="text-13 text-tertiary">{t("hr.people.modal_hint")}</p>
          </div>

          <section className="flex flex-col gap-3">
            <h4 className="text-13 font-medium text-secondary">{t("hr.people.section_person")}</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("hr.people.hire_date")}>
                <input
                  type="date"
                  value={hireDate}
                  onChange={(e) => setHireDate(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t("hr.people.timezone")}>
                <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputClass} />
              </Field>
            </div>
            <Field label={t("hr.people.crm_staff_id")}>
              <input
                value={crmStaffId}
                inputMode="numeric"
                placeholder={t("hr.people.crm_staff_id_placeholder")}
                onChange={(e) => setCrmStaffId(e.target.value)}
                className={inputClass}
              />
              <p className="mt-1 text-13 text-tertiary">
                {person?.crm_link === "set"
                  ? t("hr.people.crm_link.set")
                  : person?.crm_link === "email"
                    ? t("hr.people.crm_link.email")
                    : t("hr.people.crm_link.none")}
              </p>
            </Field>

            <label className="flex items-center gap-2 text-13 text-secondary">
              <input type="checkbox" checked={isManager} onChange={(e) => setIsManager(e.target.checked)} />
              {t("hr.people.is_manager")}
            </label>
            {/* Agreeing to your own month is not a second pair of eyes, so by default nobody
                does. For a team of one it would leave the month with nobody to agree to it,
                so it can be allowed — by somebody else, which the server enforces. */}
            {isManager ? (
              <div className="ml-6 flex flex-col gap-1">
                <label className="flex items-center gap-2 text-13 text-secondary">
                  <input type="checkbox" checked={canApproveOwn} onChange={(e) => setCanApproveOwn(e.target.checked)} />
                  {t("hr.people.can_approve_own")}
                </label>
                <p className="text-13 text-tertiary">{t("hr.people.can_approve_own_hint")}</p>
              </div>
            ) : null}
          </section>

          <section className="flex flex-col gap-3">
            <h4 className="text-13 font-medium text-secondary">{t("hr.people.section_terms")}</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("hr.people.arrangement")}>
                <select
                  value={arrangement}
                  onChange={(e) => {
                    const next = e.target.value as EHrArrangement;
                    setArrangement(next);
                    // What the hint under the box says, done rather than said. The
                    // box stays free afterwards, for the arrangement that is an
                    // exception to its own rule.
                    setRecordsTarget(owesHoursByTheDay(next));
                  }}
                  className={inputClass}
                >
                  {ARRANGEMENTS.map((value) => (
                    <option key={value} value={value}>
                      {t(`hr.arrangement.${value}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("hr.people.valid_from")}>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <label className="flex items-start gap-2 text-13 text-secondary">
              <input
                type="checkbox"
                checked={recordsTarget}
                onChange={(e) => setRecordsTarget(e.target.checked)}
                className="mt-1"
              />
              <span>
                {t("hr.people.records_target")}
                <span className="block text-13 text-tertiary">{t("hr.people.records_target_hint")}</span>
              </span>
            </label>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h4 className="text-13 font-medium text-secondary">{t("hr.people.section_schedule")}</h4>
              <span className="text-13 text-tertiary">
                {t("hr.people.week_total", { duration: formatMinutes(weekMinutes) })}
              </span>
            </div>
            <p className="text-13 text-tertiary">{t("hr.people.schedule_hint")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {WEEKDAYS.map(({ key, label }) => (
                <WeekdayField
                  key={key}
                  label={t(label)}
                  value={days[key] ?? ""}
                  onChange={(value) => setDays((prev) => ({ ...prev, [key]: value }))}
                />
              ))}
            </div>
          </section>

          {/* Spoken as well as shown: this sits at the foot of a body that
            scrolls, so somebody who pressed Save has no reason to think anything
            happened at all. */}
          {problem ? (
            <p role="alert" className="text-13 text-danger-primary">
              {problem}
            </p>
          ) : null}
          {/* Until the terms and week arrive the form shows defaults, and saving it
              would write those defaults over what is really agreed. */}
          <TermsLoadNote state={termsState} />

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" size="md" stretch="auto" label={t("hr.people.cancel")} onClick={onClose} />
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={t("hr.people.save")}
              loading={isBusy}
              disabled={termsState !== "ready"}
              onClick={handleSave}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** Why Save is off, while it is: the terms are still loading, or could not be. */
const TermsLoadNote = ({ state }: { state: TTermsState }) => {
  const { t } = useTranslation();
  if (state === "failed") {
    return (
      <p role="alert" className="text-13 text-danger-primary">
        {t("hr.people.terms_load_failed")}
      </p>
    );
  }
  if (state === "loading") {
    return (
      <p role="status" className="text-13 text-tertiary">
        {t("hr.people.terms_loading")}
      </p>
    );
  }
  return null;
};

const inputClass =
  "border-subtle bg-layer-1 text-primary focus:border-accent-strong w-full rounded-md border px-3 py-1.5 text-13 outline-none";

const Field = ({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1" htmlFor={htmlFor}>
    <span className="text-13 font-medium text-tertiary">{label}</span>
    {children}
  </label>
);

/** One day of the week's hours, as a duration somebody types the way they say it: 7:30. */
const WeekdayField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0:00"
        className={cn(inputClass, "text-right tabular-nums")}
      />
    </Field>
  );
};
