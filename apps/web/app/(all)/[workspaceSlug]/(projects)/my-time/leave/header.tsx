/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Link, useSearchParams } from "react-router";
import { Clock, Palmtree } from "lucide-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { HrParentCrumb } from "@/components/hr/parent-crumb";

export const MyTimeLeaveHeader = observer(function MyTimeLeaveHeader({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  // Opened from somebody's month in Team time, the way back is Team time; otherwise it is the reader's own month.
  const isSomebodyElses = Boolean(searchParams.get("profile"));

  return (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2">
          <Breadcrumbs>
            <Breadcrumbs.Item
              component={
                isSomebodyElses ? (
                  <HrParentCrumb workspaceSlug={workspaceSlug} />
                ) : (
                  <Link to={`/${workspaceSlug}/my-time`}>
                    <BreadcrumbLink label={t("hr.my_time.title")} icon={<Clock className="size-4 text-tertiary" />} />
                  </Link>
                )
              }
            />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={t("hr.my_time.leave_account")}
                  icon={<Palmtree className="size-4 text-tertiary" />}
                />
              }
            />
          </Breadcrumbs>
        </div>
      </Header.LeftItem>
    </Header>
  );
});
