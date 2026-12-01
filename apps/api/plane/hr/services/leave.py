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

# Python imports
import calendar
from datetime import date

# Module imports
from plane.hr.models import HrAbsence, HrLeaveEntitlement
from plane.hr.services.absences import resolve_total_minutes, schedules_of
from plane.hr.services.ledger import leave_charged_between, leave_charged_by_day

# How many months of one leave year the page will cut it into. A leave year is twelve; the
# rest is room for a longer first or last one, and a bound against a typed-in year of a century.
MAX_MONTHS = 24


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


def _standing_of(entitlement, taken):
    granted = entitlement.granted_minutes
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


def standing(profile, day):
    """What this person's leave account comes to on a given day, or None.

    Held and returned in minutes. Turning it into days is a display decision that
    depends on the schedule in force at the moment of display, so it is made where
    the schedule is known and never stored.
    """
    entitlement = entitlement_covering(profile, day)
    if entitlement is None:
        return None
    return _standing_of(entitlement, taken_between(profile, entitlement.leave_year_start, entitlement.leave_year_end))


def months_of(first, last):
    """Every month a window touches, as (key, year, month, first day, last day), each clipped to the window.

    The key is the one the page filters by, "2026-03". The first and last day are the part of the
    month that is inside the window, which for the edge months of a leave year that starts on a
    hire anniversary is less than the month.
    """
    year, month = first.year, first.month
    months = []
    while (year, month) <= (last.year, last.month) and len(months) < MAX_MONTHS:
        month_first = date(year, month, 1)
        month_last = date(year, month, calendar.monthrange(year, month)[1])
        months.append((f"{year}-{month:02d}", year, month, max(first, month_first), min(last, month_last)))
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return months


def history(profile, first, last, months=None):
    """The time away recorded for somebody between two days, newest first.

    What lets a person see *when* they took their leave, not just how much is left of
    it: a balance that moves with nothing to explain the move is a number to be
    suspicious of. Requests still waiting and refusals are included, each with its
    state, because "my leave did not come off" is most often "it has not been agreed
    yet", and the list is where that can be seen.

    Whether the reason comes off the leave account is carried per row. Sick leave and
    unpaid leave are recorded here too and cost the account nothing, which is exactly
    the thing somebody looking for the missing hours needs to be able to read off.

    `by_month` says how much of each absence falls in each month of the window, so a page
    that shows one month can show just that part of an absence lying across two. It is the
    absence's own length (days not worked are not counted), not what the account was charged.
    """
    months = months if months is not None else months_of(first, last)
    schedules = schedules_of(profile)
    rows = (
        HrAbsence.objects.filter(
            profile_id=profile.id,
            start_date__lte=last,
            end_date__gte=first,
            state__in=(HrAbsence.State.REQUESTED, HrAbsence.State.APPROVED, HrAbsence.State.REJECTED),
        )
        .select_related("absence_type", "profile")
        .order_by("-start_date", "-created_at")
    )

    entries = []
    for absence in rows:
        by_month = {}
        for key, _year, _month, month_first, month_last in months:
            if absence.start_date <= month_last and absence.end_date >= month_first:
                by_month[key] = resolve_total_minutes(absence, month_first, month_last, schedules=schedules)
        entries.append(
            {
                "id": str(absence.id),
                "absence_type_id": str(absence.absence_type_id),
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
                "by_month": by_month,
            }
        )
    return entries


def year_view(profile, today, start=None):
    """One leave year as the leave page shows it: the account, month by month, and the absences behind it.

    Which year is the one starting on `start` if the person has such a year; otherwise the one
    that today falls in; otherwise the latest on record. `year` is None where no entitlement
    is on record at all, which is a different thing from a year with none of it left.

    Every month is the ledger's own arithmetic over that month, cut from the same days the
    account is summed from, so the months add up to what is taken. Waiting requests, by the
    same arithmetic as if they were agreed (a public holiday inside one costs nothing), and time
    away that costs the account nothing (sickness, say) are shown beside them per month, and
    not in them: a refusal must not have to put anything back, and the month would disagree
    with the account.
    """
    entitlements = list(HrLeaveEntitlement.objects.filter(profile_id=profile.id).order_by("-leave_year_start"))
    if not entitlements:
        return {"years": [], "year": None, "months": [], "entries": []}

    chosen = (
        next((item for item in entitlements if start is not None and item.leave_year_start == start), None)
        or next((item for item in entitlements if item.leave_year_start <= today <= item.leave_year_end), None)
        or entitlements[0]
    )
    first, last = chosen.leave_year_start, chosen.leave_year_end

    slices = months_of(first, last)
    charged = leave_charged_by_day(profile, first, last)
    waiting = leave_charged_by_day(profile, first, last, state=HrAbsence.State.REQUESTED)
    entries = history(profile, first, last, slices)

    months = []
    for key, year, month, month_first, month_last in slices:
        months.append(
            {
                "year": year,
                "month": month,
                "leave_minutes": sum(minutes for day, minutes in charged.items() if month_first <= day <= month_last),
                # Asked for and not yet agreed, for a reason that would come off the account if it is: as
                # much as would come off, so a request over a public holiday does not wait for more.
                "waiting_minutes": sum(minutes for day, minutes in waiting.items() if month_first <= day <= month_last),
                # Agreed, and costing the account nothing: sickness, unpaid leave, and the like.
                "other_minutes": sum(
                    entry["by_month"].get(key, 0)
                    for entry in entries
                    if entry["state"] == HrAbsence.State.APPROVED and not entry["draws_on_leave"]
                ),
            }
        )

    return {
        "years": [{"start": item.leave_year_start, "end": item.leave_year_end} for item in entitlements],
        "year": {
            **_standing_of(chosen, sum(charged.values())),
            "pending_minutes": sum(month["waiting_minutes"] for month in months),
        },
        "months": months,
        "entries": entries,
    }
