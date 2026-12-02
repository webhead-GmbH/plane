/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { BRAND_NAME, BRAND_WEBSITE_URL } from "@plane/constants";
// assets
import { WebheadLogo } from "@plane/blocks/icons";

type TPoweredBy = {
  disabled?: boolean;
};

export function PoweredBy(props: TPoweredBy) {
  // props
  const { disabled = false } = props;

  if (disabled || !BRAND_WEBSITE_URL) return null;

  return (
    <a
      href={BRAND_WEBSITE_URL}
      className="fixed right-5 bottom-2.5 !z-[999999] flex items-center gap-1 rounded-sm border border-subtle bg-layer-3 px-2 py-1 shadow-raised-100"
      target="_blank"
      rel="noreferrer noopener"
    >
      <WebheadLogo className="h-3.5 w-auto" />
      <div className="text-caption-sm-regular">
        Powered by <span className="font-semibold">{BRAND_NAME}</span>
      </div>
    </a>
  );
}
