# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""How much leave somebody has left.

The entitlement says what was agreed for a leave year; the absences say what has
been taken out of it. Until the two are put together neither answers the only
question anybody actually asks before booking a week off, and the figure people
would fall back on is the spreadsheet this module exists to replace.

Worked out from the absences themselves rather than read off the month ledger.
An absence is a record whether or not anybody has opened the month it falls in,
whereas the ledger's stored days appear only once a month has been built — and a
leave year runs from a hire anniversary, so it reaches back across months nobody
has had reason to open. Reading the stored days would quietly overstate what is
left, which is the direction that lets somebody book leave they do not have.

The arithmetic, though, is the ledger's own, run over the window rather than over
a month. A public holiday inside a booked week costs no leave, and sickness
recorded over booked leave takes the day instead of it — so counting the range
day by day here, in ignorance of both, would tell somebody they had spent leave
the month they can also see says they still have.
"""

# Module imports
from plane.hr.models import HrAbsence, HrLeaveEntitlement
from plane.hr.services.absences import resolve_total_minutes
from plane.hr.services.ledger import leave_charged_between


def entitlement_covering(profile, day):
    """The leave year that day falls in, or None where none is on record.

    None rather than an empty year: nobody has said what this person's leave is,
    and a zero would read as the different and much more alarming statement that
    they have none.
    """
    return (
        HrLeaveEntitlement.objects.filter(
            profile_id=profile.id,
            leave_year_start__lte=day,
            leave_year_end__gte=day,
        )
        .order_by("-leave_year_start")
        .first()
    )


def taken_between(profile, first, last):
    """Leave counted against the entitlement between two days, inclusive.

    Only what has actually been agreed to — the ledger counts approved absences
    and nothing else, and a request still waiting on somebody is not yet leave
    taken. Counting it here would show a balance that a refusal silently puts
    back, and would disagree with the month besides.
    """
    return leave_charged_between(profile, first, last)


def standing(profile, day):
    """What this person's leave account comes to on a given day, or None.

    Held and returned in minutes. Turning it into days is a display decision that
    depends on the schedule in force at the moment of display, so it is made where
    the schedule is known and never stored.
    """
    entitlement = entitlement_covering(profile, day)
    if entitlement is None:
        return None

    granted = entitlement.granted_minutes
    taken = taken_between(profile, entitlement.leave_year_start, entitlement.leave_year_end)

    return {
        "leave_year_start": entitlement.leave_year_start,
        "leave_year_end": entitlement.leave_year_end,
        "granted_minutes": granted,
        "taken_minutes": taken,
        # Signed: somebody can be over, having been allowed leave in advance, and
        # showing that as zero would hide the thing worth knowing.
        "remaining_minutes": granted - taken,
        "is_final": entitlement.is_final,
    }


def history(profile, first, last):
    """The time away recorded for somebody between two days, newest first.

    What lets a person see *when* they took their leave, not just how much is left of
    it: a balance that moves with nothing to explain the move is a number to be
    suspicious of. Requests still waiting and refusals are included, each with its
    state, because "my leave did not come off" is most often "it has not been agreed
    yet", and the list is where that can be seen.

    Whether the reason comes off the leave account is carried per row. Sick leave and
    unpaid leave are recorded here too and cost the account nothing, which is exactly
    the thing somebody looking for the missing hours needs to be able to read off.
    """
    rows = (
        HrAbsence.objects.filter(
            profile_id=profile.id,
            start_date__lte=last,
            end_date__gte=first,
            state__in=(HrAbsence.State.REQUESTED, HrAbsence.State.APPROVED, HrAbsence.State.REJECTED),
        )
        .select_related("absence_type")
        .order_by("-start_date", "-created_at")
    )
    return [
        {
            "id": str(absence.id),
            "absence_type_name": absence.absence_type.name_de,
            "absence_type_name_en": absence.absence_type.name_en,
            "start_date": absence.start_date,
            "end_date": absence.end_date,
            "granularity": absence.granularity,
            "minutes_per_day": absence.minutes_per_day,
            "total_minutes": absence.total_minutes,
            "state": absence.state,
            "draws_on_leave": absence.absence_type.consumes_leave_entitlement,
            "rejection_reason": absence.rejection_reason,
        }
        for absence in rows
    ]


def waiting_between(profile, first, last):
    """Leave asked for and not yet agreed, which will come off the account if it is.

    Worked out against the same window as everything else here, so a request lying
    across the end of a leave year is counted for the part inside it. Not part of
    `taken`, and deliberately so: a request that is refused must not have to be put
    back, and the month would disagree with the account. It is shown beside it.
    """
    requests = HrAbsence.objects.filter(
        profile_id=profile.id,
        start_date__lte=last,
        end_date__gte=first,
        state=HrAbsence.State.REQUESTED,
        absence_type__consumes_leave_entitlement=True,
    ).select_related("profile", "absence_type")
    return sum(resolve_total_minutes(absence, first, last) for absence in requests)


def account(profile, day):
    """The standing, with what is waiting and the time away that explains it, or None.

    Kept apart from `standing` because that is also what the connected-app API reads,
    and what it returns is a documented shape that should not grow because a screen
    wants more.
    """
    base = standing(profile, day)
    if base is None:
        return None
    first, last = base["leave_year_start"], base["leave_year_end"]
    return {
        **base,
        "pending_minutes": waiting_between(profile, first, last),
        "entries": history(profile, first, last),
    }
