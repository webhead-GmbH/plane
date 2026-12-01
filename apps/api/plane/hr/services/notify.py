# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Telling somebody that their month was put back, in the notifications they already read.

A month sent back for correction is useless if the person it belongs to does not
find out: they handed it in, they are waiting, and nothing on their side has
changed. So it goes where they look for anything that concerns them, the bell.

The notification carries ids and the reason, not wording. The web app builds the
sentence in the reader's language from `data`; `title` and `message` are the English
fallback for anything that reads the table directly.

Never allowed to be the reason a month cannot be sent back: the correction is the
thing that matters, and a notification that failed to write is logged, not raised.
"""

# Python imports
from html import escape

# Module imports
from plane.db.models import Notification
from plane.utils.exception_logger import log_exception

ENTITY = "hr_period"
SENDER_RETURNED = "hr:month_returned"
SENDER_REOPENED = "hr:month_reopened"


def tell_month_returned(period, actor, reason, *, reopened=False):
    """Add a line to the person's notifications saying why their month came back.

    Nothing is written when the person did it themselves: an administrator who
    sends their own month back already knows.
    """
    try:
        profile = period.profile
        if actor is not None and not actor.is_anonymous and actor.pk == profile.member_id:
            return None
        reason = (reason or "").strip()
        month = period.period_start.strftime("%B %Y")
        title = f"Your {month} month was reopened" if reopened else f"Your {month} month was sent back"
        return Notification.objects.create(
            workspace_id=period.workspace_id,
            receiver_id=profile.member_id,
            triggered_by=actor if actor is not None and not actor.is_anonymous else None,
            entity_name=ENTITY,
            entity_identifier=period.id,
            title=title,
            message_html=f"<p>{escape(reason)}</p>" if reason else "<p></p>",
            message_stripped=reason,
            sender=SENDER_REOPENED if reopened else SENDER_RETURNED,
            data={
                "hr_period": {
                    "id": str(period.id),
                    "year": period.period_start.year,
                    "month": period.period_start.month,
                    "kind": "reopened" if reopened else "returned",
                    "reason": reason,
                }
            },
        )
    except Exception as error:  # noqa: BLE001 - see the module docstring
        log_exception(error)
        return None
