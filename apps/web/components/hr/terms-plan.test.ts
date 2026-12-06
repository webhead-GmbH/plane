/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it, vi } from "vitest";
import { applySliceWrites, dayBefore, planSlice, type TSlice } from "./terms-plan";

type TRow = TSlice & { arrangement: string; note?: string };

const row = (id: string, valid_from: string, valid_to: string | null, arrangement = "onsite", note = ""): TRow => ({
  id,
  valid_from,
  valid_to,
  arrangement,
  note,
});

const plan = (rows: TRow[], from: string, arrangement: string) =>
  planSlice<TRow>(
    rows,
    from,
    { arrangement },
    (existing) => existing.arrangement === arrangement,
    (existing) => ({ note: existing.note })
  );

describe("dayBefore", () => {
  it("steps back across a month and a year", () => {
    expect(dayBefore("2026-12-01")).toBe("2026-11-30");
    expect(dayBefore("2026-03-01")).toBe("2026-02-28");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
  });
});

describe("planSlice", () => {
  it("writes nothing when the terms in force already say it", () => {
    // Ticking a box about the person used to re-save their terms, and could fail doing it.
    expect(plan([row("a", "2026-11-01", null)], "2026-11-01", "onsite")).toEqual([]);
  });

  it("writes nothing when only the date moved inside the same terms", () => {
    expect(plan([row("a", "2026-10-01", null)], "2026-11-01", "onsite")).toEqual([]);
  });

  it("amends the terms that start on that day", () => {
    expect(plan([row("a", "2026-11-01", null)], "2026-11-01", "remote")).toEqual([
      { kind: "update", id: "a", payload: { arrangement: "remote" }, previous: { arrangement: "onsite" } },
    ]);
  });

  it("ends the old terms the day before new ones from a later day, keeping what the dialog does not show", () => {
    expect(plan([row("a", "2026-10-01", null, "onsite", "agreed in writing")], "2026-12-01", "remote")).toEqual([
      { kind: "update", id: "a", payload: { valid_to: "2026-11-30" }, previous: { valid_to: null } },
      {
        kind: "create",
        payload: { note: "agreed in writing", arrangement: "remote", valid_from: "2026-12-01", valid_to: null },
      },
    ]);
  });

  it("keeps a slice that was already going to end ending on the same day", () => {
    const writes = plan([row("a", "2026-01-01", "2026-06-30"), row("b", "2026-07-01", null)], "2026-03-01", "remote");
    expect(writes[1]).toEqual({
      kind: "create",
      payload: { note: "", arrangement: "remote", valid_from: "2026-03-01", valid_to: "2026-06-30" },
    });
  });

  it("picks the terms in force on the day, not merely the latest", () => {
    const writes = plan([row("a", "2026-01-01", "2026-06-30"), row("b", "2026-07-01", null)], "2026-03-01", "remote");
    expect(writes[0]).toMatchObject({ kind: "update", id: "a" });
  });

  it("creates terms up to the next ones when nothing is in force yet", () => {
    expect(plan([row("b", "2026-11-01", null)], "2026-09-01", "remote")).toEqual([
      { kind: "create", payload: { arrangement: "remote", valid_from: "2026-09-01", valid_to: "2026-10-31" } },
    ]);
  });

  it("starts the next terms earlier rather than recording the same ones twice", () => {
    expect(plan([row("b", "2026-11-01", null)], "2026-09-01", "onsite")).toEqual([
      { kind: "update", id: "b", payload: { valid_from: "2026-09-01" }, previous: { valid_from: "2026-11-01" } },
    ]);
  });

  it("creates open-ended terms for somebody who has none", () => {
    expect(plan([], "2026-11-01", "onsite")).toEqual([
      { kind: "create", payload: { arrangement: "onsite", valid_from: "2026-11-01", valid_to: null } },
    ]);
  });
});

describe("applySliceWrites", () => {
  it("puts the ended terms back when the new ones are refused", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn().mockRejectedValue(new Error("closed month"));
    const remove = vi.fn();
    const writes = plan([row("a", "2026-10-01", null)], "2026-12-01", "remote");

    await expect(applySliceWrites(writes, { update, create, remove })).rejects.toThrow("closed month");
    expect(update.mock.calls).toEqual([
      ["a", { valid_to: "2026-11-30" }],
      ["a", { valid_to: null }],
    ]);
    expect(remove).not.toHaveBeenCalled();
  });

  it("hands back an undo that removes what it created and restores what it ended", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn().mockResolvedValue({ id: "new" });
    const remove = vi.fn().mockResolvedValue(undefined);
    const writes = plan([row("a", "2026-10-01", null)], "2026-12-01", "remote");

    const undo = await applySliceWrites(writes, { update, create, remove });
    await undo();
    expect(remove).toHaveBeenCalledWith("new");
    expect(update).toHaveBeenLastCalledWith("a", { valid_to: null });
    // Removed before the old terms are reopened, or the two would overlap and the reopening be refused.
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[1]);
  });
});
