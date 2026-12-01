/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
// ui
import { DialogActions, DialogInfo } from "@makeplane/propel/components/dialog";
import { BRAND_SUPPORT_EMAIL } from "@plane/constants";

export function ProductUpdatesFooter() {
  const { t } = useTranslation();
  return (
    <DialogActions>
      <DialogInfo>
        <div className="flex items-center gap-2">
          <a
            href="https://go.plane.so/p-docs"
            target="_blank"
            className="text-body-xs-regular text-secondary underline-offset-1 outline-none hover:text-primary hover:underline"
            rel="noreferrer"
          >
            {t("docs")}
          </a>
          <svg viewBox="0 0 2 2" className="h-0.5 w-0.5 fill-current">
            <circle cx={1} cy={1} r={1} />
          </svg>
          <a
            href="https://go.plane.so/p-changelog"
            target="_blank"
            className="text-body-xs-regular text-secondary underline-offset-1 outline-none hover:text-primary hover:underline"
            rel="noreferrer"
          >
            {t("full_changelog")}
          </a>
          <svg viewBox="0 0 2 2" className="h-0.5 w-0.5 fill-current">
            <circle cx={1} cy={1} r={1} />
          </svg>
          <a
            href={`mailto:${BRAND_SUPPORT_EMAIL}`}
            target="_blank"
            className="text-body-xs-regular text-secondary underline-offset-1 outline-none hover:text-primary hover:underline"
            rel="noreferrer"
          >
            {t("support")}
          </a>
        </div>
      </DialogInfo>
    </DialogActions>
  );
}
