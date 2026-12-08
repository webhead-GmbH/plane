/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * How long after the last keystroke on the page a reload waits. It covers the title's and the description's own saves
 * (each sent 1.5 s after typing stops) and their requests. A reload that landed sooner would reset the description
 * form, and the last words typed would not be saved.
 */
export const TYPING_QUIET_MS = 5000;

/** The least time between two reloads on coming back to the tab or window. */
export const RETURN_RELOAD_GAP_MS = 10_000;

/** How long a reload still has to wait after the last keystroke (ms); 0 when it can go. */
export function msUntilTypingSaved(lastTypedAt: number, now: number): number {
  return Math.max(0, TYPING_QUIET_MS - (now - lastTypedAt));
}

type TDescriptionCheck = {
  /** The description in the store before the reload. */
  before: string | undefined;
  /** The description the reload brought. */
  after: string | undefined;
  /** When someone last typed in a text field or editor on the page (ms). */
  lastTypedAt: number;
  now: number;
  /** Whether a text field or editor has the focus. */
  isEditing: boolean;
};

/**
 * Whether a reload puts the description it brought into the editor: only when someone else changed it, and nobody is
 * writing here. Otherwise the editor keeps what it shows, so text being typed is never replaced.
 */
export function shouldShowRefreshedDescription({
  before,
  after,
  lastTypedAt,
  now,
  isEditing,
}: TDescriptionCheck): boolean {
  if (after === undefined || after === before) return false;
  if (isEditing) return false;
  return msUntilTypingSaved(lastTypedAt, now) === 0;
}

type TReturnCheck = {
  /** When the work item was last loaded (ms), opening it included. */
  lastLoadedAt: number;
  now: number;
  isEditing: boolean;
  isReloading: boolean;
};

/**
 * Whether coming back to the tab or window reloads the work item: not while a field has the focus (a changed title
 * would replace the one being typed), not during another reload, and not more than once per gap.
 */
export function shouldReloadOnReturn({ lastLoadedAt, now, isEditing, isReloading }: TReturnCheck): boolean {
  if (isEditing || isReloading) return false;
  return now - lastLoadedAt >= RETURN_RELOAD_GAP_MS;
}
