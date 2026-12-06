/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { BadgeEuro, MoreHorizontal, Palmtree, Pencil, Plus, RefreshCw, Scale, UserMinus, UserPlus } from "lucide-react";
import useSWR from "swr";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { cn } from "@plane/utils";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { Loader } from "@plane/blocks/skeleton";
import { setToast } from "@plane/blocks/toast";
// services
import {
  HrService,
  type THrCandidate,
  type THrContract,
  type THrEmploymentProfile,
  type THrWorkSchedule,
} from "@/services/hr.service";
// local imports
import { HrAddPersonModal } from "./add-person-modal";
import { HrRowAction } from "./row-action";
import { HrOpeningBalanceModal } from "./opening-balance-modal";
import { HrLeaveModal } from "./leave-modal";
import { HrRateCardModal } from "./rate-card-modal";
import { HrPersonModal, type TPersonDraft, type TTermsState } from "./person-modal";
import { applySliceWrites, planSlice } from "./terms-plan";
import { formatDayWithYear, formatMinutes, isoDay, refusalMessage } from "./utils";
import { HrManagerPage } from "./hr-manager-only";

const hrService = new HrService();

/**
 * The people the company employs, and the terms each of them works under.
 *
 * Reached from the team's month rather than from workspace settings. Looking
 * after the team is a property of the person here, deliberately not the same
 * thing as administering a workspace — filing this under workspace settings
 * would have let an administrator in and kept the actual manager out.
 */
/**
 * Who the company employs and on what terms. Everybody can read their own record,
 * so the list request alone would open this page to every employee.
 */
export function HrPeopleRoot() {
  return (
    <HrManagerPage refused={<PeopleLoadFailure notAllowed onRetry={() => undefined} />}>
      <PeopleManagement />
    </HrManagerPage>
  );
}

const PeopleManagement = observer(function PeopleManagement() {
  const { t, currentLocale } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<THrEmploymentProfile | null>(null);
  const [opening, setOpening] = useState<THrEmploymentProfile | null>(null);
  const [rating, setRating] = useState<THrEmploymentProfile | null>(null);
  const [leaving, setLeaving] = useState<THrEmploymentProfile | null>(null);
  const [removing, setRemoving] = useState<THrEmploymentProfile | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const { data: people, isLoading, error, mutate } = useSWR("HR_EMPLOYEES", () => hrService.employees());
  const { data: candidates, mutate: refreshCandidates } = useSWR("HR_CANDIDATES", () => hrService.candidates());
  const {
    data: schedules,
    error: schedulesError,
    mutate: refreshSchedules,
  } = useSWR("HR_SCHEDULES", () => hrService.schedules());
  const {
    data: contracts,
    error: contractsError,
    mutate: refreshContracts,
  } = useSWR(editing ? `HR_CONTRACTS_${editing.id}` : null, () => (editing ? hrService.contracts(editing.id) : null));
  // The dialog seeds itself from these two. Saving before they arrive saved the
  // blank form's defaults as if they were somebody's terms.
  const termsState = termsStateOf([contracts, schedules], [contractsError, schedulesError]);

  const complain = (failure: unknown) =>
    setToast({
      type: "error",
      title: t("hr.people.toasts.refused"),
      message: refusalMessage(failure, t, currentLocale) ?? t("hr.people.toasts.try_again"),
    });

  const handleAdd = async (memberId: string, hireDate: string) => {
    setIsBusy(true);
    try {
      const created = await hrService.createEmployee({
        member: memberId,
        hire_date: hireDate,
        timezone: "Europe/Vienna",
      });
      await Promise.all([mutate(), refreshCandidates()]);
      setAdding(false);
      setToast({ type: "success", title: t("hr.people.toasts.added") });
      // Straight on to their hours and terms. A person with no schedule of their
      // own has months computed against nothing, and the mistake only surfaces
      // weeks later as a balance nobody can explain.
      if (created) setEditing(created);
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSave = async (draft: TPersonDraft) => {
    if (!editing) return;
    setIsBusy(true);
    try {
      await savePerson(editing.id, draft);
      await Promise.all([mutate(), refreshSchedules(), refreshContracts()]);
      setEditing(null);
      setToast({ type: "success", title: t("hr.people.toasts.saved") });
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * Put somebody back on the books.
   *
   * Marking a person as having left is not a deletion — their closed months have
   * to stay readable — but it left them stranded: the list showed them greyed
   * out with no action, and the list of people who could be given a record
   * excludes anyone who already has one. Somebody coming back after a break, or
   * marked as left by mistake, could not be reached from either screen.
   *
   * The leaving date goes with it. A record that says somebody is employed and
   * also says the day they left is a contradiction, and it is the date the month
   * figures read.
   */
  const handleReturn = async (person: THrEmploymentProfile) => {
    setIsBusy(true);
    try {
      await hrService.updateEmployee(person.id, { is_active: true, exit_date: null });
      await Promise.all([mutate(), refreshCandidates()]);
      setToast({ type: "success", title: t("hr.people.toasts.brought_back") });
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  // For an id saved before saving one did this by itself, or anything else that
  // left somebody's hours waiting in the table on a CRM task.
  const handleCrmResync = async (person: THrEmploymentProfile) => {
    try {
      const { connected, work_items: workItems } = await hrService.resyncEmployeeToCrm(person.id);
      if (!connected) setToast({ type: "info", title: t("hr.people.toasts.crm_resync_not_connected") });
      else if (workItems === 0) setToast({ type: "info", title: t("hr.people.toasts.crm_resync_nothing") });
      else setToast({ type: "success", title: t("hr.people.toasts.crm_resync_started") });
    } catch (failure) {
      complain(failure);
    }
  };

  const handleRemove = async () => {
    if (!removing) return;
    setIsBusy(true);
    try {
      await hrService.removeEmployee(removing.id);
      await Promise.all([mutate(), refreshCandidates()]);
      setRemoving(null);
      setToast({ type: "success", title: t("hr.people.toasts.removed") });
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  if (isLoading)
    return (
      <Loader className="flex w-full flex-col gap-7">
        <Loader.Item height="48px" />
        <Loader.Item height="280px" />
      </Loader>
    );

  const notAllowed = (error as { status?: number } | undefined)?.status === 403;
  const hasData = Boolean(people);

  // Only when there is nothing to show: a revalidation that failed while the
  // screen already holds good data must not replace it with an error.
  if (error && (notAllowed || !hasData))
    return <PeopleLoadFailure notAllowed={notAllowed} onRetry={() => void mutate()} />;

  const rows = people ?? [];

  return (
    <div className="flex w-full flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-13 text-tertiary">{t("hr.people.subtitle")}</p>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={t("hr.people.add")}
            icon={<Icon icon={Plus} />}
            onClick={() => setAdding(true)}
          />
        </div>
      </div>

      <PeopleDialogs
        adding={adding}
        candidates={candidates ?? []}
        editing={editing}
        contracts={contracts ?? []}
        schedules={schedules ?? []}
        termsState={termsState}
        opening={opening}
        rating={rating}
        leaving={leaving}
        removing={removing}
        isBusy={isBusy}
        onCloseAdd={() => setAdding(false)}
        onAdd={(memberId, hireDate) => void handleAdd(memberId, hireDate)}
        onCloseEdit={() => setEditing(null)}
        onSave={(draft) => void handleSave(draft)}
        onCloseOpening={() => setOpening(null)}
        onCloseRates={() => setRating(null)}
        onCloseLeave={() => setLeaving(null)}
        onCloseRemove={() => setRemoving(null)}
        onRemove={() => void handleRemove()}
      />

      {rows.length === 0 ? (
        <EmptyStateCompact
          title={t("hr.people.nobody_yet")}
          assetKey="work-item"
          assetClassName="size-20"
          rootClassName="py-16"
        />
      ) : (
        <PeopleTable
          rows={rows}
          schedules={schedules ?? []}
          onEdit={setEditing}
          onOpening={setOpening}
          onRates={setRating}
          onLeave={setLeaving}
          onRemove={setRemoving}
          onReturn={(person) => void handleReturn(person)}
          onCrmResync={(person) => void handleCrmResync(person)}
        />
      )}

      <p className="text-13 text-tertiary">{t("hr.people.footnote")}</p>
    </div>
  );
});

/** Why the list is not there: either nobody may see it, or fetching it failed. */
const PeopleLoadFailure = ({ notAllowed, onRetry }: { notAllowed: boolean; onRetry: () => void }) => {
  const { t } = useTranslation();

  return (
    <div className="w-full">
      <EmptyStateCompact
        title={notAllowed ? t("hr.team_time.not_permitted") : t("hr.shared.load_failed")}
        description={notAllowed ? t("hr.people.not_permitted_detail") : t("hr.shared.load_failed_detail")}
        assetKey={notAllowed ? "members" : "unknown"}
        assetClassName="size-20"
        rootClassName="py-16"
        actions={notAllowed ? undefined : [{ label: t("hr.shared.retry"), variant: "secondary", onClick: onRetry }]}
      />
    </div>
  );
};

type TDialogsProps = {
  adding: boolean;
  candidates: THrCandidate[];
  editing: THrEmploymentProfile | null;
  contracts: THrContract[];
  schedules: THrWorkSchedule[];
  termsState: TTermsState;
  opening: THrEmploymentProfile | null;
  rating: THrEmploymentProfile | null;
  leaving: THrEmploymentProfile | null;
  removing: THrEmploymentProfile | null;
  isBusy: boolean;
  onCloseAdd: () => void;
  onAdd: (memberId: string, hireDate: string) => void;
  onCloseEdit: () => void;
  onSave: (draft: TPersonDraft) => void;
  onCloseOpening: () => void;
  onCloseRates: () => void;
  onCloseLeave: () => void;
  onCloseRemove: () => void;
  onRemove: () => void;
};

/** Everything the screen can open over itself, each built around one person. */
const PeopleDialogs = ({
  adding,
  candidates,
  editing,
  contracts,
  schedules,
  termsState,
  opening,
  rating,
  leaving,
  removing,
  isBusy,
  onCloseAdd,
  onAdd,
  onCloseEdit,
  onSave,
  onCloseOpening,
  onCloseRates,
  onCloseLeave,
  onCloseRemove,
  onRemove,
}: TDialogsProps) => {
  const { t } = useTranslation();

  // Named here rather than inline, because the dialog below is keyed on them.
  const terms = pickCurrent(contracts);
  const ownSchedule = editing ? scheduleFor(schedules, editing.id) : null;

  return (
    <>
      <HrAddPersonModal
        key={adding ? "open" : "closed"}
        isOpen={adding}
        candidates={candidates}
        isBusy={isBusy}
        onClose={onCloseAdd}
        onAdd={onAdd}
      />

      {/* Keyed on all three records, because the terms and the schedule are
          fetched after the dialog is asked for and each has to seed it when it
          lands. A revalidation returning the same three leaves the key alone,
          which is how typed input survives one. */}
      <HrPersonModal
        key={`${subjectKey(editing)}:${subjectKey(terms)}:${subjectKey(ownSchedule)}`}
        isOpen={editing !== null}
        person={editing}
        contract={terms}
        schedule={ownSchedule}
        termsState={termsState}
        isBusy={isBusy}
        onClose={onCloseEdit}
        onSave={onSave}
      />

      <HrOpeningBalanceModal
        key={`opening:${subjectKey(opening)}`}
        person={opening}
        isOwn={false}
        canRecord
        onClose={onCloseOpening}
      />

      <HrRateCardModal key={`rates:${subjectKey(rating)}`} person={rating} onClose={onCloseRates} />

      <HrLeaveModal
        key={`leave:${subjectKey(leaving)}`}
        person={leaving}
        schedule={leaving ? scheduleFor(schedules, leaving.id) : null}
        onClose={onCloseLeave}
      />

      {/* Marking somebody as having left is the one action here that changes what
          every future month says about them, and it used to happen on one click
          of the fifth identical link in a row. */}
      <ConfirmDialog
        isOpen={removing !== null}
        handleClose={onCloseRemove}
        handleSubmit={onRemove}
        isSubmitting={isBusy}
        variant="danger"
        title={t("hr.people.confirm_remove_title")}
        content={`${t("hr.people.confirm_remove_body", {
          person: personName(removing),
        })} ${t("hr.people.confirm_remove_permanent")}`}
        primaryButtonText={{
          default: t("hr.people.remove"),
          loading: t("hr.people.removing"),
        }}
        secondaryButtonText={t("common.cancel")}
      />
    </>
  );
};

type TPersonActions = {
  /** Sends their CRM work items again. */
  onCrmResync: (person: THrEmploymentProfile) => void;
  onEdit: (person: THrEmploymentProfile) => void;
  onOpening: (person: THrEmploymentProfile) => void;
  onRates: (person: THrEmploymentProfile) => void;
  onLeave: (person: THrEmploymentProfile) => void;
  onRemove: (person: THrEmploymentProfile) => void;
  onReturn: (person: THrEmploymentProfile) => void;
};

type TTableProps = TPersonActions & {
  rows: THrEmploymentProfile[];
  schedules: THrWorkSchedule[];
};

const PeopleTable = ({ rows, schedules, ...actions }: TTableProps) => {
  const { t } = useTranslation();

  return (
    <div className="overflow-x-auto rounded-md border border-subtle">
      <table className="w-full min-w-[46rem] text-13">
        <thead className="border-b border-subtle text-13 text-placeholder">
          <tr>
            <th className="px-4 py-2.5 text-left font-medium">{t("hr.people.column_person")}</th>
            <th className="px-4 py-2.5 text-left font-medium">{t("hr.people.column_since")}</th>
            <th className="px-4 py-2.5 text-right font-medium">{t("hr.people.column_week")}</th>
            <th className="px-4 py-2.5 text-left font-medium">{t("hr.people.column_role")}</th>
            <th className="px-4 py-2.5 text-right font-medium">{t("hr.people.column_action")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((person) => (
            <PersonRow key={person.id} person={person} schedule={scheduleFor(schedules, person.id)} {...actions} />
          ))}
        </tbody>
      </table>
    </div>
  );
};

type TRowProps = TPersonActions & {
  person: THrEmploymentProfile;
  schedule: THrWorkSchedule | null;
};

const PersonRow = ({ person, schedule, ...actions }: TRowProps) => {
  const { t, currentLocale } = useTranslation();

  return (
    <tr className={cn("border-t border-subtle hover:bg-layer-1/60", !person.is_active && "text-tertiary")}>
      <td className="px-4 py-2">
        <span className="block text-primary">{personName(person)}</span>
        <span className="text-13 text-tertiary">{person.member_email}</span>
        <CrmLinkNote person={person} />
      </td>
      <td className="px-4 py-2 text-tertiary">
        {/* Not the raw `2024-03-01` the API sends: this column is
            read alongside names and roles, and an ISO date in the
            middle of them reads as a serial number. */}
        {person.hire_date ? formatDayWithYear(person.hire_date, currentLocale) : "—"}
      </td>
      <td className="px-4 py-2 text-right text-secondary tabular-nums">
        {schedule ? (
          formatMinutes(schedule.weekly_minutes)
        ) : (
          <span className="text-warning-primary">{t("hr.people.no_hours_yet")}</span>
        )}
      </td>
      <td className="px-4 py-2">
        {person.is_hr_manager ? (
          <span className="rounded bg-accent-primary/10 px-2 py-0.5 text-13 font-medium text-accent-primary">
            {t("hr.people.manager")}
          </span>
        ) : (
          <span className="text-13 text-tertiary">{t("hr.people.employee")}</span>
        )}
        {!person.is_active ? <span className="ml-2 text-13 text-tertiary">{t("hr.people.left")}</span> : null}
      </td>
      <td className="px-4 py-2 text-right">
        <PersonRowActions person={person} {...actions} />
      </td>
    </tr>
  );
};

/**
 * Said here rather than only inside the edit dialog, because nobody opens the
 * dialog for somebody they have no reason to suspect — and a person whose hours
 * are not reaching the CRM looks exactly like everybody else until payroll is
 * short.
 */
const CrmLinkNote = ({ person }: { person: THrEmploymentProfile }) => {
  const { t } = useTranslation();

  if (!person.is_active || person.crm_link === "set") return null;

  return (
    <span className="block text-13 text-tertiary" title={t(`hr.people.crm_link.${person.crm_link}`)}>
      {person.crm_link === "none" ? t("hr.people.crm_missing") : t("hr.people.crm_guessed")}
    </span>
  );
};

/**
 * Icons rather than five underlined words per row: the words were a wall of
 * identical blue that had to be read to be told apart, and the last of them ends
 * somebody's employment. Each carries its own name for a screen reader and a
 * tooltip for everyone else, and the destructive one is set apart by a rule and
 * by colour rather than sitting fifth in a row of equals.
 */
const PersonRowActions = ({
  person,
  onCrmResync,
  onEdit,
  onOpening,
  onRates,
  onLeave,
  onRemove,
  onReturn,
}: TPersonActions & { person: THrEmploymentProfile }) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-end gap-0.5">
      <HrRowAction
        icon={<Pencil className="size-4" />}
        label={t("hr.people.edit")}
        subject={personName(person)}
        onClick={() => onEdit(person)}
      />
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
          <MenuItem icon={<Icon icon={Scale} />} label={t("hr.people.opening")} onClick={() => onOpening(person)} />
          <MenuItem icon={<Icon icon={BadgeEuro} />} label={t("hr.people.rates")} onClick={() => onRates(person)} />
          <MenuItem icon={<Icon icon={Palmtree} />} label={t("hr.people.leave")} onClick={() => onLeave(person)} />
          {/* Only where something joins them to the CRM: with nothing, none of
              their hours could become a timer however often they were sent. */}
          {person.crm_link === "none" ? null : (
            <MenuItem
              icon={<Icon icon={RefreshCw} />}
              label={t("hr.people.crm_resync")}
              onClick={() => onCrmResync(person)}
            />
          )}
          {person.is_active ? (
            <MenuItem
              variant="danger"
              icon={<Icon icon={UserMinus} />}
              label={t("hr.people.remove")}
              onClick={() => onRemove(person)}
            />
          ) : (
            <MenuItem
              icon={<Icon icon={UserPlus} />}
              label={t("hr.people.bring_back")}
              onClick={() => onReturn(person)}
            />
          )}
        </MenuContent>
      </Menu>
    </div>
  );
};

// What the dialog sets, and so what decides whether the terms or the week in force
// already say what it says.
const TERMS_FIELDS = ["arrangement", "records_target_hours", "records_leave_account", "weekly_minutes"] as const;
const WEEK_FIELDS = [
  "monday_minutes",
  "tuesday_minutes",
  "wednesday_minutes",
  "thursday_minutes",
  "friday_minutes",
  "saturday_minutes",
  "sunday_minutes",
] as const;

function only<T extends object>(source: Partial<T>, keys: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(keys.filter((key) => key in source).map((key) => [key, source[key]])) as Partial<T>;
}

function says<T extends object>(row: T, wanted: Partial<T>, keys: readonly (keyof T)[]): boolean {
  return keys.every((key) => !(key in wanted) || (row[key] ?? null) === (wanted[key] ?? null));
}

/**
 * One set of terms and one week per stretch of time, written as `planSlice`
 * works out: nothing where the dialog says what is already in force, an amendment
 * where something starts on its date, and otherwise the old slice ended the day
 * before the new one.
 *
 * Read fresh here rather than taken from what the screen fetched when the dialog
 * opened: a list that had not arrived yet looked like somebody with no terms, so
 * the save created a second set over the first and the server refused it.
 *
 * Hands back what undoes it, for when the person's own fields are refused after.
 */
async function recordTerms(profileId: string, draft: TPersonDraft): Promise<() => Promise<void>> {
  const from = draft.contract.valid_from ?? "";
  const [contracts, schedules] = await Promise.all([hrService.contracts(profileId), hrService.schedules()]);

  const terms = only<THrContract>(draft.contract, TERMS_FIELDS);
  const undoTerms = await applySliceWrites(
    planSlice<THrContract>(
      contracts ?? [],
      from,
      terms,
      (row) => says(row, terms, TERMS_FIELDS),
      (row) => ({
        legal_form: row.legal_form,
        records_attendance: row.records_attendance,
        agreed_scope_minutes: row.agreed_scope_minutes,
        shortfall_handling: row.shortfall_handling,
        note: row.note,
      })
    ),
    {
      update: (id, payload) => hrService.updateContract(profileId, id, payload),
      create: (payload) => hrService.createContract(profileId, payload),
      remove: (id) => hrService.deleteContract(profileId, id),
    }
  );

  const week = only<THrWorkSchedule>(draft.schedule, WEEK_FIELDS);
  try {
    const undoWeek = await applySliceWrites(
      planSlice<THrWorkSchedule>(
        (schedules ?? []).filter((row) => row.profile === profileId),
        from,
        week,
        (row) => says(row, week, WEEK_FIELDS),
        (row) => ({ name: row.name, is_flexible: row.is_flexible, notional_daily_minutes: row.notional_daily_minutes })
      ),
      {
        update: (id, payload) => hrService.updateSchedule(id, payload),
        create: (payload) => hrService.createSchedule({ ...payload, profile: profileId }),
        remove: (id) => hrService.deleteSchedule(id),
      }
    );
    return async () => {
      await undoWeek();
      await undoTerms();
    };
  } catch (failure) {
    await undoTerms();
    throw failure;
  }
}

/**
 * Everything the person dialog saves. Terms and week first, the person's own
 * fields after. The terms are what the server refuses — a closed month built on
 * the old schedule — and a refusal there used to leave the timezone, the CRM id
 * and the manager flag already written while the toast said nothing had gone
 * through. The other way round too: a refused manager flag takes the terms back
 * with it.
 */
async function savePerson(profileId: string, draft: TPersonDraft): Promise<void> {
  const undoTerms = await recordTerms(profileId, draft);
  try {
    await hrService.updateEmployee(profileId, draft.profile);
  } catch (failure) {
    await undoTerms();
    throw failure;
  }
}

/** Whether everything the person dialog is seeded from has arrived, is still coming, or failed. */
function termsStateOf(loaded: readonly unknown[], errors: readonly unknown[]): TTermsState {
  if (errors.some(Boolean)) return "failed";
  return loaded.every(Boolean) ? "ready" : "loading";
}

/**
 * The slice in force today: the latest that has started, or for somebody who has
 * not started yet the first to come. Saving can now leave a person with several,
 * so "the latest" would show terms agreed for next year as today's.
 */
function inForceNow<T extends { valid_from: string }>(rows: T[]): T | null {
  const today = isoDay(new Date());
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy; toSorted is not in this app's ES2022 lib
  const ordered = [...rows].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  const started = ordered.reduce<T | undefined>((found, row) => (row.valid_from <= today ? row : found), undefined);
  return started ?? ordered[0] ?? null;
}

/** The terms in force now. */
function pickCurrent(contracts: THrContract[]): THrContract | null {
  return inForceNow(contracts);
}

/** The hours somebody keeps to now, where they have been given some of their own. */
function scheduleFor(schedules: THrWorkSchedule[], profileId: string): THrWorkSchedule | null {
  return inForceNow(schedules.filter((row) => row.profile === profileId));
}

/** What to call somebody: their name, or the address they were invited under. */
function personName(person: THrEmploymentProfile | null): string {
  return person?.member_display_name || person?.member_email || "";
}

/**
 * A dialog belongs to one record, and is rebuilt when it belongs to another.
 *
 * Every closed dialog's record is null, so sibling dialogs keyed on this also put their
 * own name in the key: on its own, three of them shared the key "none".
 */
function subjectKey(record: { id: string } | null): string {
  return record?.id ?? "none";
}
