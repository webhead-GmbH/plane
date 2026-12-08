/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { formatDuration } from "./utils";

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
