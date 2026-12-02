/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

/** How a project came to be made. `unknown` is a project that was already there when the log was started. */
export type TProjectCreationSource = "web" | "api" | "crm" | "system" | "unknown";

export type TProjectCreationLogEntry = {
  id: string;
  created_at: string;
  source: TProjectCreationSource;
  /** What the project was called when it was made: it may have been renamed since. */
  project_name: string;
  project_identifier: string;
  /** Null once the project has been deleted. */
  project_id: string | null;
  /** Null when nobody made it (the system), or when the person has been deleted. */
  created_by: string | null;
  /** What the person was called when they made it, which stays when they are gone. */
  created_by_name: string;
};

export type TProjectCreationLog = {
  count: number;
  limit: number;
  offset: number;
  next_offset: number | null;
  results: TProjectCreationLogEntry[];
};

export class ProjectCreationLogService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  /** The newest `limit` projects made in the workspace. For its administrators. */
  async list(workspaceSlug: string, limit: number): Promise<TProjectCreationLog> {
    return this.get(`/api/workspaces/${workspaceSlug}/project-creation-log/`, { params: { limit } })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
