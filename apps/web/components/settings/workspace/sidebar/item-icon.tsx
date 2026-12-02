/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { LucideIcon } from "lucide-react";
import { HardDrive, LayoutList, RefreshCw, ScrollText, SlidersHorizontal } from "lucide-react";
import type { IconGlyph } from "@makeplane/propel/components/icon";
import {
  BillingsOutline,
  BuildingOutline,
  ExportOutline,
  MembersOutline,
  WebhooksOutline,
} from "@makeplane/propel/icons";
// plane imports
import type { ISvgIcons } from "@plane/blocks/icons";
import type { TWorkspaceSettingsTabs } from "@plane/types";

export const WORKSPACE_SETTINGS_ICONS: Record<TWorkspaceSettingsTabs, IconGlyph | LucideIcon | React.FC<ISvgIcons>> = {
  general: BuildingOutline,
  members: MembersOutline,
  export: ExportOutline,
  "billing-and-plans": BillingsOutline,
  webhooks: WebhooksOutline,
  // Ours, and still on lucide: propel ships no icon for these yet.
  "custom-fields-projects": SlidersHorizontal,
  "custom-fields-work-items": LayoutList,
  "crm-sync": RefreshCw,
  "project-log": ScrollText,
  "google-drive": HardDrive,
};
