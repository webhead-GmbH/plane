/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import {
  RETURN_RELOAD_GAP_MS,
  TYPING_QUIET_MS,
  msUntilTypingSaved,
  normalizeDescription,
  pickRefreshedDescription,
  shouldReloadOnReturn,
  shouldShowRefreshedDescription,
} from "./work-item-refresh-state";

const NOW = 1_000_000;

describe("shouldShowRefreshedDescription", () => {
  const quiet = { lastTypedAt: NOW - TYPING_QUIET_MS, now: NOW, isEditing: false };

  it("shows a description someone else changed", () => {
    expect(shouldShowRefreshedDescription({ before: "<p>a</p>", after: "<p>b</p>", ...quiet })).toBe(true);
  });

  it("leaves the editor alone when nothing changed", () => {
    expect(shouldShowRefreshedDescription({ before: "<p>a</p>", after: "<p>a</p>", ...quiet })).toBe(false);
  });

  it("leaves the editor alone when the reload brought no description", () => {
    expect(shouldShowRefreshedDescription({ before: "<p>a</p>", after: undefined, ...quiet })).toBe(false);
  });

  it("leaves the editor alone while a field has the focus", () => {
    expect(shouldShowRefreshedDescription({ before: "<p>a</p>", after: "<p>b</p>", ...quiet, isEditing: true })).toBe(
      false
    );
  });

  it("leaves the editor alone just after typing, while the text may still be saving", () => {
    expect(
      shouldShowRefreshedDescription({ before: "<p>a</p>", after: "<p>b</p>", ...quiet, lastTypedAt: NOW - 1000 })
    ).toBe(false);
  });
});

describe("pickRefreshedDescription", () => {
  it("hands the text over while the work item still has it", () => {
    expect(pickRefreshedDescription("<p>b</p>", "<p>b</p>")).toBe("<p>b</p>");
  });

  it("drops it once the description has moved on, so reopening shows the newer text", () => {
    expect(pickRefreshedDescription("<p>b</p>", "<p>b, then my edit</p>")).toBeNull();
  });

  it("gives nothing when no reload handed text over", () => {
    expect(pickRefreshedDescription(undefined, "<p>b</p>")).toBeNull();
  });

  it("treats an emptied description as an empty paragraph", () => {
    expect(normalizeDescription("")).toBe("<p></p>");
    expect(normalizeDescription(null)).toBe("<p></p>");
    expect(pickRefreshedDescription("<p></p>", "")).toBe("<p></p>");
  });
});

describe("msUntilTypingSaved", () => {
  it("waits out the rest of the quiet time after a keystroke", () => {
    expect(msUntilTypingSaved(NOW - 1000, NOW)).toBe(TYPING_QUIET_MS - 1000);
  });

  it("goes at once when nobody typed lately", () => {
    expect(msUntilTypingSaved(NOW - TYPING_QUIET_MS, NOW)).toBe(0);
    expect(msUntilTypingSaved(0, NOW)).toBe(0);
  });
});

describe("shouldReloadOnReturn", () => {
  const idle = { now: NOW, isEditing: false, isReloading: false };

  it("reloads when the last load is old enough", () => {
    expect(shouldReloadOnReturn({ lastLoadedAt: NOW - RETURN_RELOAD_GAP_MS, ...idle })).toBe(true);
  });

  it("does not reload again so soon", () => {
    expect(shouldReloadOnReturn({ lastLoadedAt: NOW - 2000, ...idle })).toBe(false);
  });

  it("does not reload while a field has the focus", () => {
    expect(shouldReloadOnReturn({ lastLoadedAt: 0, ...idle, isEditing: true })).toBe(false);
  });

  it("does not reload during another reload", () => {
    expect(shouldReloadOnReturn({ lastLoadedAt: 0, ...idle, isReloading: true })).toBe(false);
  });
});
