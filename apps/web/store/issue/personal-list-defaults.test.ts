/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileIssuesFilter } from "./profile/filter.store";
import { WorkspaceIssuesFilter } from "./workspace/filter.store";
import type { IIssueRootStore } from "./root.store";

const saved = new Map<string, string>();

beforeEach(() => {
  saved.clear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    },
  });
});

const rootStore = {} as IIssueRootStore;

// "Your work" and the workspace views list what belongs to a person. A sub-work item that is theirs
// used to show only under its parent, so it vanished once the parent stopped being theirs.
describe("sub-work items in a person's own lists", () => {
  it("lists them in Your work until the person says otherwise", async () => {
    const store = new ProfileIssuesFilter(rootStore);
    await store.fetchFilters("acme", "user-1");

    expect(store.filters["user-1"].displayFilters?.sub_issue).toBe(true);
  });

  it("lists them in the workspace's Assigned view until the person says otherwise", async () => {
    const store = new WorkspaceIssuesFilter(rootStore);
    await store.fetchFilters("acme", "assigned");

    expect(store.filters.assigned.displayFilters?.sub_issue).toBe(true);
  });

  it("keeps a saved choice to hide them", async () => {
    saved.set(
      "issue_local_filters",
      JSON.stringify([
        {
          key: "PROFILE",
          workspaceSlug: "acme",
          viewId: "user-1",
          filters: { display_filters: { layout: "list", sub_issue: false } },
        },
      ])
    );
    const store = new ProfileIssuesFilter(rootStore);
    await store.fetchFilters("acme", "user-1");

    expect(store.filters["user-1"].displayFilters?.sub_issue).toBe(false);
  });
});
