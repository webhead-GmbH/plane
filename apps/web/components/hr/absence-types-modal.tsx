/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Dialog, DialogContent, DialogTitle } from "@makeplane/propel/components/dialog";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
// services
import { HrService, type THrAbsenceType } from "@/services/hr.service";

import { localName, refusalMessage } from "./utils";

const hrService = new HrService();

type TProps = {
  isOpen: boolean;
  types: THrAbsenceType[];
  onClose: () => void;
  onChanged: () => Promise<unknown>;
};

/** A blank type, set up as ordinary paid leave — much the commonest thing to add. */
const BLANK = {
  code: "",
  name_de: "",
  credits_actual: true,
  consumes_leave_entitlement: false,
  is_paid: true,
};

/** What can be changed about a reason once it exists. */
type TEditDraft = Pick<
  THrAbsenceType,
  "code" | "name_en" | "name_de" | "credits_actual" | "consumes_leave_entitlement"
>;

const draftOf = (type: THrAbsenceType): TEditDraft => ({
  code: type.code,
  name_en: type.name_en,
  name_de: type.name_de,
  credits_actual: type.credits_actual,
  consumes_leave_entitlement: type.consumes_leave_entitlement,
});

const FIELD = "border-subtle bg-layer-1 text-primary w-full rounded-md border px-3 py-1.5 text-13";

type TEditorProps = {
  type: THrAbsenceType;
  draft: TEditDraft;
  isBusy: boolean;
  onChange: (draft: TEditDraft) => void;
  onCancel: () => void;
  onSave: () => void;
};

/**
 * One reason, changed in place. Whatever is saved applies to every absence
 * already filed under it, so when one of the two switches is turned and the
 * reason is in use, the note says how many absences that reaches and what it
 * does to the months they fall in, before anything is saved.
 */
const HrAbsenceTypeEditor = ({ type, draft, isBusy, onChange, onCancel, onSave }: TEditorProps) => {
  const { t, currentLocale } = useTranslation();
  const switched =
    draft.credits_actual !== type.credits_actual ||
    draft.consumes_leave_entitlement !== type.consumes_leave_entitlement;
  const inUse = type.in_use ?? 0;
  const canSave = !isBusy && draft.code.trim() !== "" && (draft.name_en.trim() !== "" || draft.name_de.trim() !== "");

  return (
    <form
      className="flex flex-col gap-3 rounded-md border border-subtle p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSave();
      }}
    >
      <p className="text-13 font-medium text-secondary">
        {t("hr.absences.types.edit_title", { kind: localName(type, currentLocale) })}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-13 text-tertiary">
          {t("hr.absences.types.code_label")}
          <input
            className={FIELD}
            value={draft.code}
            onChange={(event) => onChange({ ...draft, code: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-13 text-tertiary">
          {t("hr.absences.types.name_en_label")}
          <input
            className={FIELD}
            value={draft.name_en}
            onChange={(event) => onChange({ ...draft, name_en: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-13 text-tertiary">
          {t("hr.absences.types.name_de_label")}
          <input
            className={FIELD}
            value={draft.name_de}
            onChange={(event) => onChange({ ...draft, name_de: event.target.value })}
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-13 text-tertiary">
        <input
          type="checkbox"
          checked={draft.credits_actual}
          onChange={(event) => onChange({ ...draft, credits_actual: event.target.checked })}
        />
        {t("hr.absences.types.counts_as_worked")}
      </label>
      <label className="flex items-center gap-2 text-13 text-tertiary">
        <input
          type="checkbox"
          checked={draft.consumes_leave_entitlement}
          onChange={(event) => onChange({ ...draft, consumes_leave_entitlement: event.target.checked })}
        />
        {t("hr.absences.types.draws_on_leave")}
      </label>
      {switched && inUse > 0 && (
        <p role="status" className="rounded-md bg-layer-1 px-3 py-2 text-13 text-secondary">
          {t("hr.absences.types.in_use_note", { count: inUse })}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("hr.absences.types.cancel")}
          disabled={isBusy}
          onClick={onCancel}
        />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          type="submit"
          label={t("hr.absences.types.save")}
          loading={isBusy}
          disabled={!canSave}
        />
      </div>
    </form>
  );
};

/**
 * The reasons for being away this company recognises.
 *
 * The two switches are the whole point of a type and decide the arithmetic, so
 * they are shown as plain questions rather than as flags. Whether the day still
 * counts as worked separates paid leave and sickness from unpaid leave; whether
 * it comes off the leave account separates annual leave from everything else.
 *
 * A type in use is never deleted — the absences filed under it would lose their
 * meaning — so it is retired instead and stops being offered for anything new.
 *
 * It can be edited in place, switches included. Retiring a reason and adding a
 * corrected one would leave every absence already filed under the old one to be
 * entered again by hand; editing it reaches them all, which is what the note under
 * the switches says before anything is saved.
 */
export const HrAbsenceTypesModal = ({ isOpen, types, onClose, onChanged }: TProps) => {
  const { t, currentLocale } = useTranslation();
  const [draft, setDraft] = useState(BLANK);
  const [isBusy, setIsBusy] = useState(false);
  // Removing a kind of absence is asked about first, like every other deletion
  // here. The server refuses it outright once anything has been recorded as
  // that kind, so the ones that do go through are exactly the ones nobody would
  // notice were gone until they went looking for them.
  const [removing, setRemoving] = useState<THrAbsenceType | null>(null);
  const [editing, setEditing] = useState<{ type: THrAbsenceType; draft: TEditDraft } | null>(null);

  const complain = (failure: unknown) =>
    setToast({
      type: "error",
      title: t("hr.absences.types.refused"),
      message: refusalMessage(failure, t, currentLocale) ?? t("hr.absences.types.try_again"),
    });

  const handleAdd = async () => {
    if (!draft.code.trim() || !draft.name_de.trim()) return;

    setIsBusy(true);
    try {
      await hrService.createAbsenceType({
        ...draft,
        code: draft.code.trim().toUpperCase(),
        name_de: draft.name_de.trim(),
        // The same name in both. A kind of absence somebody adds by hand has
        // one name — the one they typed — and putting it only in the German
        // field hides it from every screen that is not in German.
        name_en: draft.name_de.trim(),
      });
      await onChanged();
      setDraft(BLANK);
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddStandard = async () => {
    setIsBusy(true);
    try {
      await hrService.addStandardAbsenceTypes();
      await onChanged();
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleActive = async (type: THrAbsenceType) => {
    setIsBusy(true);
    try {
      await hrService.updateAbsenceType(type.id, { is_active: !type.is_active });
      await onChanged();
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    const { type, draft: changed } = editing;
    const code = changed.code.trim();
    const nameEn = changed.name_en.trim();
    const nameDe = changed.name_de.trim();
    if (!code || (!nameEn && !nameDe)) return;

    setIsBusy(true);
    try {
      await hrService.updateAbsenceType(type.id, {
        // Sent only when it changed: the server checks a code against every other
        // reason, and an untouched one has nothing to check.
        ...(code === type.code ? {} : { code }),
        // One name stands in for the other where only one is given, as when adding.
        name_en: nameEn || nameDe,
        name_de: nameDe || nameEn,
        credits_actual: changed.credits_actual,
        consumes_leave_entitlement: changed.consumes_leave_entitlement,
      });
      await onChanged();
      setEditing(null);
      setToast({ type: "success", title: t("hr.absences.types.saved") });
    } catch (failure) {
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!removing) return;
    setIsBusy(true);
    try {
      await hrService.removeAbsenceType(removing.id);
      if (editing?.type.id === removing.id) setEditing(null);
      setRemoving(null);
      await onChanged();
    } catch (failure) {
      // The server refuses to delete a type that absences still point at, which
      // is the right answer — those records would otherwise lose their reason.
      complain(failure);
    } finally {
      setIsBusy(false);
    }
  };

  // A half-made edit is dropped with the dialog rather than waiting for the next time it opens.
  const close = () => {
    setEditing(null);
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent size="md">
        <div className="flex flex-col gap-4 p-5">
          <div>
            <DialogTitle>{t("hr.absences.types.title")}</DialogTitle>
            <p className="text-13 text-tertiary">{t("hr.absences.types.subtitle")}</p>
          </div>

          <div className="overflow-x-auto rounded-md border border-subtle">
            <table className="w-full min-w-[40rem] text-13">
              <thead className="border-b border-subtle text-13 text-placeholder">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{t("hr.absences.types.column_code")}</th>
                  <th className="px-3 py-2 text-left font-medium">{t("hr.absences.types.column_name")}</th>
                  <th className="px-3 py-2 text-center font-medium">{t("hr.absences.types.column_counts")}</th>
                  <th className="px-3 py-2 text-center font-medium">{t("hr.absences.types.column_leave")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("hr.absences.types.column_action")}</th>
                </tr>
              </thead>
              <tbody>
                {/* Nobody can ask for leave until there is a reason to ask under,
                    and the usual ones were only ever made by a setup step that
                    has no button anywhere. */}
                {types.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-tertiary">
                      <div className="flex flex-col items-center gap-3">
                        <span>{t("hr.absences.types.none_yet")}</span>
                        <span className="max-w-md text-13">{t("hr.absences.types.standard_detail")}</span>
                        <Button
                          variant="secondary"
                          size="md"
                          stretch="auto"
                          label={t("hr.absences.types.add_standard")}
                          onClick={() => void handleAddStandard()}
                          disabled={isBusy}
                        />
                      </div>
                    </td>
                  </tr>
                )}
                {types.map((type) => (
                  <tr
                    key={type.id}
                    className={cn("border-t border-subtle", editing?.type.id === type.id && "bg-layer-1")}
                  >
                    <td className="px-3 py-2 text-13 tracking-wide text-secondary tabular-nums">{type.code}</td>
                    <td className="px-3 py-2">
                      <span className={type.is_active ? "text-primary" : "text-tertiary line-through"}>
                        {localName(type, currentLocale)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center text-tertiary">
                      {type.credits_actual ? t("common.yes") : t("common.no")}
                    </td>
                    <td className="px-3 py-2 text-center text-tertiary">
                      {type.consumes_leave_entitlement ? t("common.yes") : t("common.no")}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          className="text-tertiary hover:text-primary"
                          aria-label={t("hr.absences.types.edit")}
                          title={t("hr.absences.types.edit")}
                          disabled={isBusy}
                          onClick={() => setEditing({ type, draft: draftOf(type) })}
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          className="text-13 text-tertiary hover:text-primary"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(type)}
                        >
                          {type.is_active ? t("hr.absences.types.retire") : t("hr.absences.types.bring_back")}
                        </button>
                        <button
                          type="button"
                          className="text-tertiary hover:text-danger-primary"
                          aria-label={t("hr.absences.types.delete")}
                          disabled={isBusy}
                          onClick={() => setRemoving(type)}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editing ? (
            <HrAbsenceTypeEditor
              type={editing.type}
              draft={editing.draft}
              isBusy={isBusy}
              onChange={(changed) => setEditing({ type: editing.type, draft: changed })}
              onCancel={() => setEditing(null)}
              onSave={() => void handleSaveEdit()}
            />
          ) : (
            <div className="flex flex-col gap-3 rounded-md border border-subtle p-3">
              <p className="text-13 font-medium text-secondary">{t("hr.absences.types.add")}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className={FIELD}
                  value={draft.code}
                  placeholder={t("hr.absences.types.code_placeholder")}
                  onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                />
                <input
                  className={FIELD}
                  value={draft.name_de}
                  placeholder={t("hr.absences.types.name_placeholder")}
                  onChange={(event) => setDraft({ ...draft, name_de: event.target.value })}
                />
              </div>
              <label className="flex items-center gap-2 text-13 text-tertiary">
                <input
                  type="checkbox"
                  checked={draft.credits_actual}
                  onChange={(event) => setDraft({ ...draft, credits_actual: event.target.checked })}
                />
                {t("hr.absences.types.counts_as_worked")}
              </label>
              <label className="flex items-center gap-2 text-13 text-tertiary">
                <input
                  type="checkbox"
                  checked={draft.consumes_leave_entitlement}
                  onChange={(event) => setDraft({ ...draft, consumes_leave_entitlement: event.target.checked })}
                />
                {t("hr.absences.types.draws_on_leave")}
              </label>
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={t("hr.absences.types.add_button")}
                  icon={<Icon icon={Plus} />}
                  disabled={isBusy || !draft.code.trim() || !draft.name_de.trim()}
                  onClick={() => void handleAdd()}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end">
            <Button variant="secondary" size="md" stretch="auto" label={t("close")} onClick={close} />
          </div>
        </div>
        <ConfirmDialog
          isOpen={removing !== null}
          handleClose={() => setRemoving(null)}
          handleSubmit={() => void handleRemove()}
          isSubmitting={isBusy}
          variant="danger"
          title={t("hr.absences.types.confirm_remove_title")}
          content={t("hr.absences.types.confirm_remove_body", {
            kind: removing ? localName(removing, currentLocale) : "",
          })}
          primaryButtonText={{
            default: t("hr.absences.types.delete"),
            loading: t("hr.absences.types.deleting"),
          }}
          secondaryButtonText={t("common.cancel")}
        />
      </DialogContent>
    </Dialog>
  );
};
