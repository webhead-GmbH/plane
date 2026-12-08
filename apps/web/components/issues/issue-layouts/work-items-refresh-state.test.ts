/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { isWorkItemsReloadBusy } from "./work-items-refresh-state";

describe("isWorkItemsReloadBusy", () => {
  it("can be pressed once the list has loaded", () => {
    expect(isWorkItemsReloadBusy("loaded", false)).toBe(false);
  });

  it("can be pressed after a failed load, as a retry", () => {
    expect(isWorkItemsReloadBusy(undefined, false)).toBe(false);
  });

  it("can be pressed while the next page loads on scroll", () => {
    expect(isWorkItemsReloadBusy("pagination", false)).toBe(false);
  });

  it("waits while its own reload runs", () => {
    expect(isWorkItemsReloadBusy("loaded", true)).toBe(true);
  });

  it.each(["init-loader", "mutation"] as const)("waits while the whole list is fetched anyway (%s)", (loader) => {
    expect(isWorkItemsReloadBusy(loader, false)).toBe(true);
  });
});
