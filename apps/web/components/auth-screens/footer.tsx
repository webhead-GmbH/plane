/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { BRAND_IMPRINT_URL, BRAND_NAME, BRAND_WEBSITE_URL, SOURCE_CODE_URL } from "@plane/constants";
import { useTranslation } from "@plane/i18n";

const LINK_CLASS = "underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:text-primary";

/**
 * Who runs this instance, where its legal notice is, and where the source is. The software is licensed under the
 * GNU AGPL v3, which asks of a modified version used over a network that its users can get the source and that it
 * says what it is built on; this is where somebody who has not signed in yet can see both.
 */
export function AuthFooter() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-2 text-body-xs-regular text-tertiary">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <a href={BRAND_WEBSITE_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {BRAND_NAME}
        </a>
        <a href={BRAND_IMPRINT_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          Imprint
        </a>
        <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {t("source_code")}
        </a>
      </div>
      <span>{t("built_on_plane")}</span>
    </div>
  );
}
