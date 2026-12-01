/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { useTranslation } from "@plane/i18n";
// services
import type { THrLeaveStanding, THrWorkSchedule } from "@/services/hr.service";
// local imports
import { HrLeavePanel } from "./leave-panel";
import { formatDayWithYear } from "./utils";

type TProps = {
  isOpen: boolean;
  leave: THrLeaveStanding | null | undefined;
  schedule?: THrWorkSchedule | null;
  onClose: () => void;
};

/**
 * The leave account on its own, over the page it was opened from.
 *
 * Kept off the month itself on purpose: the month is already figures, notes and a table
 * of days, and what is granted, what is waiting and when each absence was is a second
 * thing to read, wanted now and then rather than every time the page is opened.
 */
export const HrLeaveAccountModal = ({ isOpen, leave, schedule, onClose }: TProps) => {
  const { t, currentLocale } = useTranslation();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="xl">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>
                {leave
                  ? t("hr.leave_panel.title", {
                      from: formatDayWithYear(leave.leave_year_start, currentLocale),
                      to: formatDayWithYear(leave.leave_year_end, currentLocale),
                    })
                  : ""}
              </DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <HrLeavePanel leave={leave} schedule={schedule} />
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" onClick={onClose} label={t("hr.leave.close")} />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
};
