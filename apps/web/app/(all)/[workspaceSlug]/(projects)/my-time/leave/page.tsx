/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { useTranslation } from "@plane/i18n";
import { ContentWrapper } from "@plane/blocks/layout";
import { PageHead } from "@/components/core/page-title";
import { HrLeaveRoot } from "@/components/hr";

export default function MyTimeLeavePage() {
  const { t } = useTranslation();

  return (
    <>
      <PageHead title={t("hr.my_time.leave_account")} />
      <ContentWrapper className="gap-7">
        <HrLeaveRoot />
      </ContentWrapper>
    </>
  );
}
