/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * What saving the person dialog writes to somebody's dated records: their terms
 * and their working week, each a series of slices that must not overlap.
 *
 * Worked out here, as plain data, rather than inside the save. The save used to
 * update a slice only when one started on exactly the dialog's date and create one
 * otherwise, and the server refuses a slice that overlaps another — so changing
 * "in force from" to a later day, or saving at all for somebody whose week started
 * on a different day from their terms, could only ever end in "This overlaps a
 * contract already recorded", and nothing on any screen can end the old one.
 */

import { addDays } from "./utils";

/** The part of a dated record this plan reads. */
export type TSlice = { id: string; valid_from: string; valid_to: string | null };

/** One write. An update carries what it changed from, so a later failure can put it back. */
export type TSliceWrite<T extends TSlice> =
  | { kind: "update"; id: string; payload: Partial<T>; previous: Partial<T> }
  | { kind: "create"; payload: Partial<T> };

/** The day before an ISO date: "2026-12-01" gives "2026-11-30". */
export function dayBefore(isoDate: string): string {
  return addDays(isoDate, -1);
}

/**
 * The writes that make `wanted` hold from `from` on, and nothing else.
 *
 * - The slice in force on `from` already says it: nothing is written. Ticking a
 *   box about the person must not touch their terms.
 * - It starts on `from`: it is amended.
 * - It started earlier: it ends the day before, and a new slice carries on from
 *   `from` until the old one would have ended, keeping what the dialog does not
 *   show (`carried`).
 * - Nothing is in force on `from`: a slice is created up to the day before the
 *   next one, if any. Where the next one already says the same, it starts earlier
 *   instead, so the same terms are not recorded twice.
 */
export function planSlice<T extends TSlice>(
  rows: T[],
  from: string,
  wanted: Partial<T>,
  sameAs: (row: T) => boolean,
  carried: (row: T) => Partial<T>
): TSliceWrite<T>[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy; toSorted is not in this app's ES2022 lib
  const ordered = [...rows].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  // The latest that has started by `from` and not ended before it.
  const covering = ordered.reduce<T | undefined>(
    (found, row) => (row.valid_from <= from && (row.valid_to === null || row.valid_to >= from) ? row : found),
    undefined
  );

  if (covering) {
    if (sameAs(covering)) return [];
    if (covering.valid_from === from) {
      return [{ kind: "update", id: covering.id, payload: wanted, previous: pick(covering, Object.keys(wanted)) }];
    }
    return [
      {
        kind: "update",
        id: covering.id,
        payload: { valid_to: dayBefore(from) } as Partial<T>,
        previous: { valid_to: covering.valid_to } as Partial<T>,
      },
      {
        kind: "create",
        payload: { ...carried(covering), ...wanted, valid_from: from, valid_to: covering.valid_to } as Partial<T>,
      },
    ];
  }

  const next = ordered.find((row) => row.valid_from > from);
  if (next && sameAs(next)) {
    return [
      {
        kind: "update",
        id: next.id,
        payload: { valid_from: from } as Partial<T>,
        previous: { valid_from: next.valid_from } as Partial<T>,
      },
    ];
  }
  return [
    {
      kind: "create",
      payload: { ...wanted, valid_from: from, valid_to: next ? dayBefore(next.valid_from) : null } as Partial<T>,
    },
  ];
}

/** How one kind of dated record is written, and taken back. */
export type TSliceWriters<T extends TSlice> = {
  update: (id: string, payload: Partial<T>) => Promise<unknown>;
  create: (payload: Partial<T>) => Promise<{ id: string } | null | undefined>;
  remove: (id: string) => Promise<unknown>;
};

/**
 * Run the writes in order, and hand back what undoes them.
 *
 * If one is refused, what was already written is put back, newest first, before
 * the refusal is passed on — so a month closed halfway through does not leave the
 * old terms ended and no new ones begun. The undo is also handed back so that a
 * refusal of something saved after these (the week, the person's own fields) can
 * take them back too: the toast says nothing went through, and then nothing has.
 */
export async function applySliceWrites<T extends TSlice>(
  writes: TSliceWrite<T>[],
  writers: TSliceWriters<T>
): Promise<() => Promise<void>> {
  const undo: (() => Promise<unknown>)[] = [];
  const rollback = async () => {
    // Newest first: the last write taken back first.
    for (let step = undo.pop(); step; step = undo.pop()) {
      // oxlint-disable-next-line no-await-in-loop -- each undo must land before the one written before it
      await step().catch(() => undefined);
    }
  };
  try {
    for (const write of writes) {
      if (write.kind === "update") {
        // oxlint-disable-next-line no-await-in-loop -- in order: the old slice ends before the new one may start
        await writers.update(write.id, write.payload);
        undo.push(() => writers.update(write.id, write.previous));
      } else {
        // oxlint-disable-next-line no-await-in-loop -- in order, as above
        const created = await writers.create(write.payload);
        if (created?.id) undo.push(() => writers.remove(created.id));
      }
    }
  } catch (failure) {
    await rollback();
    throw failure;
  }
  return rollback;
}

function pick<T extends object>(row: T, keys: string[]): Partial<T> {
  return Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key as keyof T]])) as Partial<T>;
}
