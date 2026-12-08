/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TLoader } from "@plane/types";

/** Loaders during which the whole list is being fetched again: the first load and a filter change. */
const RELOADING: ReadonlySet<TLoader> = new Set<TLoader>(["init-loader", "mutation"]);

/**
 * Whether the refresh button shows its spinner and waits: while its own reload runs, and while the
 * whole list is fetched anyway. The next page loading on scroll does not count: pressing then
 * starts again from the first page, which is what was asked for. Once loaded, or after a failed
 * load, it can be pressed, the second case being a retry.
 */
export function isWorkItemsReloadBusy(loader: TLoader, isReloading: boolean): boolean {
  return isReloading || RELOADING.has(loader);
}
