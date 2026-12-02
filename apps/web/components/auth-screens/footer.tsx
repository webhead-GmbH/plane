/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { BRAND_IMPRINT_URL, BRAND_NAME, BRAND_WEBSITE_URL } from "@plane/constants";

const LINK_CLASS = "underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:text-primary";

/** Who runs this instance and where its legal notice is, for somebody who has not signed in. */
export function AuthFooter() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-body-xs-regular text-tertiary">
      <a href={BRAND_WEBSITE_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {BRAND_NAME}
      </a>
      <a href={BRAND_IMPRINT_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        Imprint
      </a>
    </div>
  );
}
