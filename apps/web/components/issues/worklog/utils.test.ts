/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { formatDuration, stopDescription, stopNoteFor } from "./utils";

describe("stopNoteFor", () => {
  const draft = { timerId: "timer-1", text: "Fixed the form", initial: "" };

  it("gives the note typed for the running timer", () => {
    expect(stopNoteFor(draft, "timer-1")).toBe("Fixed the form");
  });

  it("asks for nothing before Stop is pressed", () => {
    expect(stopNoteFor(null, "timer-1")).toBeNull();
  });

  it("keeps an empty note apart from no note, so the field stays open", () => {
    expect(stopNoteFor({ timerId: "timer-1", text: "", initial: "" }, "timer-1")).toBe("");
  });

  it("never carries a note over to another timer", () => {
    expect(stopNoteFor(draft, "timer-2")).toBeNull();
    expect(stopNoteFor(draft, undefined)).toBeNull();
  });
});

const draftOf = (text: string, initial = "") => ({ timerId: "timer-1", text, initial });

describe("stopDescription", () => {
  it("sends the typed note, trimmed", () => {
    expect(stopDescription(draftOf("  Fixed the form \n"), "timer-1")).toBe("Fixed the form");
  });

  it("sends nothing when no note was typed", () => {
    expect(stopDescription(draftOf(""), "timer-1")).toBeUndefined();
    expect(stopDescription(draftOf("   "), "timer-1")).toBeUndefined();
  });

  it("leaves a shown note alone when it was not changed, so a newer one survives", () => {
    expect(stopDescription(draftOf("From the CRM", "From the CRM"), "timer-1")).toBeUndefined();
  });

  it("sends an addition to a shown note", () => {
    expect(stopDescription(draftOf("From the CRM, done", "From the CRM"), "timer-1")).toBe("From the CRM, done");
  });

  it("clears a note that was shown and then erased", () => {
    expect(stopDescription(draftOf("", "From the CRM"), "timer-1")).toBe("");
  });

  it("sends nothing from a draft left by another timer", () => {
    expect(stopDescription(draftOf("Fixed the form"), "timer-2")).toBeUndefined();
  });
});

// The figure in the bar under a work item's title and in its properties.
describe("formatDuration", () => {
  it("reads 0m when nothing is logged, which the bar shows instead of hiding the cell", () => {
    expect(formatDuration(0)).toBe("0m");
  });

  it("treats a negative total as nothing logged", () => {
    expect(formatDuration(-60)).toBe("0m");
  });

  it("drops seconds: under a minute is still 0m", () => {
    expect(formatDuration(59)).toBe("0m");
  });

  it("gives minutes alone below an hour", () => {
    expect(formatDuration(45 * 60)).toBe("45m");
  });

  it("gives whole hours without a minutes part", () => {
    expect(formatDuration(2 * 3600)).toBe("2h");
  });

  it("gives hours and minutes, seconds dropped", () => {
    expect(formatDuration(3 * 3600 + 30 * 60 + 15)).toBe("3h 30m");
  });

  it("does not roll hours up into days", () => {
    expect(formatDuration(30 * 3600 + 5 * 60)).toBe("30h 5m");
  });
});
