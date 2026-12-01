# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Rebuilding one person's month, day by day.

The rebuild is idempotent: it reads the sources, works out every day from
scratch, and writes the result over whatever was there. Nothing is merged, so it
does not matter how many times it runs or in what order, and a day that has gone
wrong is repaired simply by running it again.

It also does one thing that reading the sources on demand could never do. Each day
remembers the identifiers of the entries it counted, so the next rebuild can see
that something it counted before is no longer there. That happens more easily than
it sounds: deleting a work item takes every timer on it, including other people's,
and the rows disappear from view with nothing recorded anywhere. Rather than let
the month quietly shrink, the day is flagged and the discrepancy written down,
because whether those hours were withdrawn on purpose or lost by accident is not a
question the remaining data can answer.

A month that has been closed is left alone entirely. That is the whole of what
closing means here — the rebuild stops touching it — which is why the same table
serves both the live view and the frozen record.
"""

# Python imports
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import date

# Django imports
from django.db import transaction
from django.db.models import F
from django.db.models.functions import Coalesce
from django.utils import timezone

# Module imports
from plane.db.models import IssueWorkLog
from plane.hr.models import (
    HrAbsence,
    HrAttendanceDay,
    HrAuditLog,
    HrContract,
    HrHoliday,
    HrHolidayCalendar,
    HrPeriod,
    HrPeriodDay,
    HrTimeEntry,
    HrWorkSchedule,
)
from plane.hr.services.refusal import Refused
from plane.hr.services.computation import (
    FULL_DAY,
    HALF_DAY,
    HOURS,
    AbsenceSlice,
    DayInput,
    compute_day,
    minutes_from_seconds,
)
from plane.hr.utils.calendar import (
    counted_through,
    hr_local_date,
    hr_month_bounds_utc,
    iter_days,
    month_range,
)
from plane.hr.utils.resolve import (
    AbsenceLookup,
    HolidayLookup,
    credited_day_minutes,
    effective,
    effective_schedule,
    scheduled_minutes,
)


def profile_timezone(profile):
    """The zone this person's days are measured in."""
    return profile.timezone or getattr(profile.workspace, "timezone", "") or None


_profile_timezone = profile_timezone


def _slice_for_day(absence, day, absence_type, records_leave_account=True):
    """How one absence applies to one particular day of its range."""
    granularity = absence.granularity
    half = None
    if granularity == HALF_DAY:
        # Half days only mean anything at the ends of a range; the days in between
        # are whole ones. A one-day absence is both ends at once, and the opening
        # half is the one that describes it.
        if day == absence.start_date:
            half = absence.start_half
        elif day == absence.end_date:
            half = absence.end_half
        else:
            granularity = FULL_DAY

    # Somebody with no leave account cannot spend leave they do not have, so an
    # absence that would draw on one credits nothing for them. Absences that draw
    # on neither account — sickness, for instance — are unaffected.
    consumes_leave = absence_type.consumes_leave_entitlement
    credits_actual = absence_type.credits_actual
    if consumes_leave and not records_leave_account:
        credits_actual = False

    return AbsenceSlice(
        credits_actual=credits_actual,
        granularity=granularity,
        half=half,
        minutes=absence.minutes_per_day if granularity == HOURS else None,
        consumes_leave=consumes_leave and records_leave_account,
        consumes_balance=absence_type.consumes_balance,
        precedence=absence_type.precedence,
    )


def _keeps_a_leave_account(contract):
    """Whether leave is drawn down for this person on this day.

    Switching it off is a decision somebody takes, recorded on the contract for
    the self-invoicing arrangements. No contract covering the day is not that
    decision — nobody has said anything — and reading silence as "no leave
    account" charges nothing against an entitlement that was granted, so the
    balance shows the whole year still available however much has been taken.
    That is the direction that lets somebody book leave they do not have.

    Deliberately unlike the target, which stays off without a contract: a target
    is an obligation and inventing one manufactures a shortfall against somebody,
    whereas leave here is only spent against a figure already granted to them.
    """
    return contract.records_leave_account if contract else True


def leave_charged_by_day(profile, first, last, state=HrAbsence.State.APPROVED):
    """Leave drawn down on each day between two days, inclusive, by the month's own arithmetic.

    Of agreed absences, unless another `state` is asked for: asking for the requested ones answers
    what would come off if they were all agreed, with the holiday and sickness rules applied, which
    is what a request that is still waiting should be shown as.

    Only the days that cost something are in it. Kept as days, rather than as their
    sum, so the same answer can be cut along months for the leave page and still add
    up to the account: a total worked out separately from its parts is two answers.

    The same question the ledger answers when it builds a day, asked over a window
    that need not be a month and need not have been built. It reads no stored day:
    a leave year runs from a hire anniversary and reaches back across months nobody
    has had reason to open, and a balance that counted only the built ones would
    overstate what is left — the direction that lets somebody book leave they do
    not have.

    Kept here rather than worked out again from the absences alone, because two
    answers to how much leave a week off cost is worse than either answer. A public
    holiday inside the range costs no leave, and a sickness recorded over booked
    leave takes the day instead of it; counting the range day by day without
    knowing that charges for both.
    """
    contracts = list(HrContract.objects.filter(profile_id=profile.id))
    personal_schedules = list(HrWorkSchedule.objects.filter(profile_id=profile.id))
    default_schedules = list(HrWorkSchedule.objects.filter(profile__isnull=True))
    holidays = _holiday_lookup(profile, first, last)
    absences = _absence_lookup(profile, first, last, state)

    charged = {}
    for day in iter_days(first, last):
        covering = absences.covering(day)
        if not covering:
            continue

        contract = effective(contracts, day)
        records_target = contract.records_target_hours if contract else False
        records_leave = _keeps_a_leave_account(contract)
        schedule = effective_schedule(personal_schedules, default_schedules, day)
        holiday = holidays.get(day)

        minutes = compute_day(
            DayInput(
                day=day,
                records_target=records_target,
                scheduled_minutes=scheduled_minutes(schedule, day) if records_target else 0,
                credited_day_minutes=credited_day_minutes(schedule, day),
                holiday_fraction=holiday.day_fraction if (holiday and records_target) else None,
                absences=[
                    _slice_for_day(absence, day, absence.absence_type, records_leave_account=records_leave)
                    for absence in covering
                ],
            )
        ).leave_minutes
        if minutes:
            charged[day] = minutes
    return charged


def leave_charged_between(profile, first, last):
    """Leave drawn down between two days, inclusive: `leave_charged_by_day`, added up."""
    return sum(leave_charged_by_day(profile, first, last).values())


@dataclass(frozen=True)
class DayOutlook:
    """What one day asks of one person, before anything has been worked on it."""

    day: date
    # One of the computation module's KIND_* values.
    kind: int
    # What the schedule says for this weekday, whatever else falls on the day.
    scheduled_minutes: int
    # What is still expected after a public holiday and approved absence have taken their share.
    expected_minutes: int
    holiday: object = None
    # (absence row, how it applies to this day: the whole of it, a half, or some hours).
    absences: tuple = ()
    # Whether any schedule covers the day. Without one nothing is expected of the
    # person, which is a gap in the records rather than a day off.
    has_schedule: bool = True


def day_outlook(profile, first, last):
    """For every day from `first` to `last`: working day, public holiday, or away.

    Reads and computes; writes nothing and builds no month. That is the point of it
    being separate from the rebuild: somebody asking "is today a working day?" must
    not cause a month to be recalculated, and may ask about days months ahead that
    no month exists for yet.

    The arithmetic is the ledger's own (`compute_day`), so this answers the question
    the same way the month will once it is built. Two differences, both deliberate:
    the schedule counts whether or not a daily target is recorded for the person,
    because the question is what the days *are*, not what is owed; and every approved
    absence counts as being away, paid or not, because unpaid leave is no more a
    working day than annual leave is. Only approved absences are looked at: one still
    waiting to be decided has not changed anybody's plans yet.
    """
    personal_schedules = list(HrWorkSchedule.objects.filter(profile_id=profile.id))
    default_schedules = list(HrWorkSchedule.objects.filter(profile__isnull=True))
    holidays = _holiday_lookup(profile, first, last)
    absences = _absence_lookup(profile, first, last)

    outlook = []
    for day in iter_days(first, last):
        schedule = effective_schedule(personal_schedules, default_schedules, day)
        scheduled = scheduled_minutes(schedule, day)
        holiday = holidays.get(day)
        covering = absences.covering(day)
        # An absence draws down the day however it is paid for. Everything about the
        # entitlement it uses is left out: this is about the day, not the account.
        slices = [
            replace(_slice_for_day(absence, day, absence.absence_type, records_leave_account=True), credits_actual=True)
            for absence in covering
        ]
        result = compute_day(
            DayInput(
                day=day,
                records_target=True,
                scheduled_minutes=scheduled,
                credited_day_minutes=credited_day_minutes(schedule, day),
                holiday_fraction=holiday.day_fraction if holiday else None,
                absences=slices,
            )
        )
        outlook.append(
            DayOutlook(
                day=day,
                kind=result.day_kind,
                scheduled_minutes=scheduled,
                expected_minutes=max(scheduled - result.holiday_minutes - result.absence_minutes, 0),
                holiday=holiday,
                absences=tuple(zip(covering, slices)),
                has_schedule=schedule is not None,
            )
        )
    return outlook


def _worklog_minutes_by_day(profile, first, last, tz):
    """Hours logged against work items, bucketed by day and rounded once each.

    Rounding is applied per day and per project rather than per entry, because a
    truncated entry loses up to a minute and a month of short entries loses a
    great deal more than that.
    """
    lo, hi = hr_month_bounds_utc(first.year, first.month, tz)
    rows = (
        IssueWorkLog.objects.filter(
            logged_by_id=profile.member_id,
            # Not narrowed to one workspace. An hour somebody worked is an hour
            # they worked, wherever they logged it — the company is one company
            # however many workspaces it keeps, and a month that counted only some
            # of them would understate what the person did and manufacture a
            # shortfall against them.
            #
            # A running timer has no length yet, so it is not counted. It is
            # surfaced separately rather than guessed at.
            duration__isnull=False,
        )
        .annotate(occurred=Coalesce("started_at", "logged_at"))
        .filter(occurred__gte=lo, occurred__lt=hi)
        .values("id", "occurred", "duration", "project_id")
    )

    seconds_by_bucket = defaultdict(int)
    ids_by_day = defaultdict(list)
    for row in rows:
        day = hr_local_date(row["occurred"], tz)
        if day is None or day < first or day > last:
            continue
        seconds_by_bucket[(day, row["project_id"])] += row["duration"] or 0
        ids_by_day[day].append(row["id"])

    minutes_by_day = defaultdict(int)
    for (day, _project_id), seconds in seconds_by_bucket.items():
        minutes_by_day[day] += minutes_from_seconds(seconds)
    return minutes_by_day, ids_by_day


def _time_entry_minutes_by_day(profile, first, last):
    rows = HrTimeEntry.objects.filter(
        profile_id=profile.id,
        entry_date__gte=first,
        entry_date__lte=last,
    ).values("id", "entry_date", "minutes")

    minutes_by_day = defaultdict(int)
    ids_by_day = defaultdict(list)
    for row in rows:
        minutes_by_day[row["entry_date"]] += row["minutes"]
        ids_by_day[row["entry_date"]].append(row["id"])
    return minutes_by_day, ids_by_day


def _attendance_by_day(profile, first, last):
    rows = HrAttendanceDay.objects.filter(
        profile_id=profile.id,
        work_date__gte=first,
        work_date__lte=last,
    ).values("work_date", "net_minutes")
    return {row["work_date"]: row["net_minutes"] for row in rows}


def _holiday_lookup(profile, first, last):
    calendar_id = profile.holiday_calendar_id
    if calendar_id is None:
        default = HrHolidayCalendar.objects.filter(is_default=True).values_list("id", flat=True).first()
        calendar_id = default
    if calendar_id is None:
        return HolidayLookup([])
    holidays = HrHoliday.objects.filter(
        calendar_id=calendar_id,
        date__gte=first,
        date__lte=last,
    )
    return HolidayLookup(list(holidays))


def _absence_lookup(profile, first, last, state=HrAbsence.State.APPROVED):
    absences = (
        HrAbsence.objects.filter(
            profile_id=profile.id,
            state=state,
            start_date__lte=last,
            end_date__gte=first,
        )
        .select_related("absence_type")
        .order_by("start_date")
    )
    return AbsenceLookup(list(absences))


def _records_disappeared(previous_ids, current_ids):
    """Identifiers counted last time that are nowhere in the month now.

    Compared across the whole month rather than day by day, because moving an
    entry to a different date within the same month is a correction, not a loss —
    a per-day comparison would report it as hours having vanished from the day it
    left and flag a month that is entirely intact.
    """
    if not previous_ids:
        return []
    current = {str(identifier) for identifier in current_ids}
    return [identifier for identifier in previous_ids if str(identifier) not in current]


@transaction.atomic
def rebuild_period(profile, year, month, actor=None, settling=False):
    """Recompute one person's month. Returns the period, or None if it is closed.

    `settling` is for the one caller that is itself deciding the month: closing it.
    The gate below exists to stop a passing GET rewriting figures somebody has
    already read, which is exactly right for every other caller — but it also
    silently skipped the final rebuild inside lock(), so a month was frozen on
    whatever was computed the last time it happened to be open.
    """
    first, last = month_range(year, month)
    HrPeriod.objects.get_or_create(
        profile_id=profile.id,
        period_start=first,
        defaults={"workspace_id": profile.workspace_id, "period_end": last},
    )
    # Re-read under a row lock. Two rebuilds of the same month can otherwise both
    # find no days and both try to create them, and the second loses on the unique
    # constraint — which at this size is unlikely but produces a 500 in a request
    # that had nothing wrong with it.
    period = HrPeriod.objects.select_for_update().get(profile_id=profile.id, period_start=first)

    # Only a month still in play is rebuilt. A closed one is closed, and a
    # submitted or approved one has figures somebody has already looked at —
    # rewriting those underneath them, on a passing GET, would mean approving one
    # set of numbers and locking another.
    if not settling and period.state not in (HrPeriod.State.OPEN, HrPeriod.State.REOPENED):
        return None

    tz = _profile_timezone(profile)

    contracts = list(HrContract.objects.filter(profile_id=profile.id))
    personal_schedules = list(HrWorkSchedule.objects.filter(profile_id=profile.id))
    default_schedules = list(HrWorkSchedule.objects.filter(profile__isnull=True))
    holidays = _holiday_lookup(profile, first, last)
    absences = _absence_lookup(profile, first, last)

    project_minutes, worklog_ids = _worklog_minutes_by_day(profile, first, last, tz)
    entry_minutes, entry_ids = _time_entry_minutes_by_day(profile, first, last)
    attendance = _attendance_by_day(profile, first, last)

    existing = {row.work_date: row for row in HrPeriodDay.objects.filter(period_id=period.id)}

    # Compared across the month as a whole: an entry moved to another date is a
    # correction, not a loss.
    seen_before = {str(identifier) for row in existing.values() for identifier in (row.worklog_ids or [])}
    seen_now = {str(identifier) for ids in worklog_ids.values() for identifier in ids}
    vanished = seen_before - seen_now

    to_create = []
    to_update = []
    disappearances = []

    for day in iter_days(first, last):
        contract = effective(contracts, day)
        # Whether a daily obligation is recorded, and whether the person has a
        # leave account at all, are separate per-contract decisions. For the
        # self-invoicing arrangements the first is deliberately off, which must not
        # silently switch off the second.
        records_target = contract.records_target_hours if contract else False
        records_leave = _keeps_a_leave_account(contract)
        schedule = effective_schedule(personal_schedules, default_schedules, day)

        holiday = holidays.get(day)
        slices = [
            _slice_for_day(absence, day, absence.absence_type, records_leave_account=records_leave)
            for absence in absences.covering(day)
        ]

        day_input = DayInput(
            day=day,
            records_target=records_target,
            scheduled_minutes=scheduled_minutes(schedule, day) if records_target else 0,
            # The notional day stays available as the base for crediting an
            # absence even where no target is recorded, so a person with a leave
            # account still has their leave measured against a real day.
            credited_day_minutes=credited_day_minutes(schedule, day),
            # Holiday pay belongs with a recorded working obligation. Somebody
            # invoicing their own hours is not owed a public holiday.
            holiday_fraction=holiday.day_fraction if (holiday and records_target) else None,
            absences=slices,
            project_minutes=project_minutes.get(day, 0),
            non_project_minutes=entry_minutes.get(day, 0),
            attendance_minutes=attendance.get(day),
        )
        result = compute_day(day_input)

        current_worklog_ids = worklog_ids.get(day, [])
        row = existing.get(day)
        gone = [identifier for identifier in (row.worklog_ids or [] if row else []) if str(identifier) in vanished]
        if gone:
            disappearances.append((day, gone))

        values = {
            "workspace_id": profile.workspace_id,
            "profile_id": profile.id,
            "target_minutes": result.target_minutes,
            "project_minutes": result.project_minutes,
            "non_project_minutes": result.non_project_minutes,
            "attendance_minutes": result.attendance_minutes,
            "absence_minutes": result.absence_minutes,
            "holiday_minutes": result.holiday_minutes,
            "actual_minutes": result.actual_minutes,
            "balance_minutes": result.balance_minutes,
            "leave_minutes": result.leave_minutes,
            "balance_consumed_minutes": result.balance_consumed_minutes,
            "day_kind": result.day_kind,
            "worklog_ids": current_worklog_ids,
            "time_entry_ids": entry_ids.get(day, []),
            "last_rebuilt_at": timezone.now(),
            # Once raised the flag stays until somebody settles it. Clearing it on
            # the next rebuild would be worse than leaving it: the discrepancy
            # would come and go before anyone had a chance to look, and the point
            # of raising it is that a person has to decide what it meant.
            "needs_review": bool(gone) or bool(row.needs_review if row else False),
        }

        if row is None:
            to_create.append(HrPeriodDay(period_id=period.id, work_date=day, **values))
        else:
            for name, value in values.items():
                setattr(row, name, value)
            to_update.append(row)

    if to_create:
        HrPeriodDay.objects.bulk_create(to_create, batch_size=100)
    if to_update:
        HrPeriodDay.objects.bulk_update(
            to_update,
            [
                "target_minutes",
                "project_minutes",
                "non_project_minutes",
                "attendance_minutes",
                "absence_minutes",
                "holiday_minutes",
                "actual_minutes",
                "balance_minutes",
                "leave_minutes",
                "balance_consumed_minutes",
                "day_kind",
                "worklog_ids",
                "time_entry_ids",
                "last_rebuilt_at",
                "needs_review",
                "updated_at",
            ],
            batch_size=100,
        )

    _record_disappearances(profile, period, disappearances, actor)
    return period


def _record_disappearances(profile, period, disappearances, actor):
    """Write down hours that were counted before and are not there now."""
    if not disappearances:
        return
    entries = [
        HrAuditLog(
            workspace_id=profile.workspace_id,
            profile_id=profile.id,
            actor=actor if actor and not actor.is_anonymous else None,
            actor_email=getattr(actor, "email", "") or "",
            object_type="hr_period_day",
            action="counted_hours_disappeared",
            changes={
                "date": day.isoformat(),
                "period": str(period.id),
                "missing_worklog_ids": [str(identifier) for identifier in gone],
            },
            reason=(
                "Entries counted by a previous rebuild are no longer present. "
                "They may have been withdrawn deliberately or removed along with "
                "a work item; the day has been marked for review."
            ),
        )
        for day, gone in disappearances
    ]
    HrAuditLog.objects.bulk_create(entries, batch_size=100)


def settle_day(day, actor, note):
    """Record that somebody has looked at a flagged day and decided what it meant.

    The flag exists because hours counted earlier are no longer there, and only a
    person can say whether they were withdrawn on purpose or lost by accident.
    Settling does not change any figure — it records that the question was asked
    and answered, which is what lets the month be closed.
    """
    if not (note or "").strip():
        raise Refused("Say what was decided about this day.")

    day.needs_review = False
    day.note = note
    day.save()

    HrAuditLog.objects.create(
        workspace_id=day.workspace_id,
        profile_id=day.profile_id,
        actor=actor if actor is not None and not actor.is_anonymous else None,
        actor_email=getattr(actor, "email", "") or "",
        object_type="hr_period_day",
        object_id=day.id,
        action="review_settled",
        changes={"date": day.work_date.isoformat()},
        reason=note,
    )
    return day


# The columns a month is summed over. Named once so the whole-month total and the
# so-far total cannot drift apart into two answers to the same question.
_TOTAL_FIELDS = {
    "target_minutes": "target_minutes",
    "actual_minutes": "actual_minutes",
    "balance_minutes": "balance_minutes",
    "project_minutes": "project_minutes",
    "non_project_minutes": "non_project_minutes",
    "absence_minutes": "absence_minutes",
    "holiday_minutes": "holiday_minutes",
    "attendance_minutes": "attendance_minutes",
    "leave_consumed_minutes": "leave_minutes",
    "balance_consumed_minutes": "balance_consumed_minutes",
}


def _totals(queryset):
    from django.db.models import Sum

    return queryset.aggregate(**{key: Sum(column) for key, column in _TOTAL_FIELDS.items()})


def period_totals(period):
    """Totals for a month, summed from its days.

    Kept out of the period row while the month is open so there is only ever one
    place a figure comes from. They are frozen onto the row when it is closed.

    Always the whole month, including days that have not happened yet. That is
    what a month is worth under the contract, and it is what gets frozen on
    closing, so it must not move with the clock.
    """
    return _totals(HrPeriodDay.objects.filter(period_id=period.id))


def period_totals_to_date(period, through):
    """The same totals, but only as far as a given day.

    How somebody stands so far, which is a different question from what the month
    is worth and has to be asked separately rather than by narrowing the month.
    """
    if through is None:
        return {key: 0 for key in _TOTAL_FIELDS}
    totals = _totals(HrPeriodDay.objects.filter(period_id=period.id, work_date__lte=through))
    # A month whose counted days are all still empty aggregates to None rather
    # than to zero, and a None reaching the screen renders as "no figure" where
    # the honest answer is "nothing yet".
    return {key: (value or 0) for key, value in totals.items()}


def local_today(profile):
    """Today's date where this person actually is."""
    return hr_local_date(timezone.now(), _profile_timezone(profile))


def counted_through_for(period, today=None):
    """How far into this month there is anything to report yet.

    The date is resolved in the subject's zone, never the caller's: on a manager's
    screen the boundary belongs to the person whose month it is.
    """
    profile = period.profile
    if today is None:
        today = local_today(profile)
    return counted_through(period.period_start, period.period_end, today)


def has_running_timer(profile, year, month):
    """Whether a timer is still going in this month.

    A month cannot be submitted while one is, because the entry has no length yet
    and any figure including it would be out of date the moment it was read.
    """
    tz = _profile_timezone(profile)
    lo, hi = hr_month_bounds_utc(year, month, tz)
    return (
        IssueWorkLog.objects.filter(
            logged_by_id=profile.member_id,
            # Any workspace: a timer left running somewhere else is still running.
            duration__isnull=True,
        )
        .annotate(occurred=Coalesce("started_at", F("logged_at")))
        .filter(occurred__gte=lo, occurred__lt=hi)
        .exists()
    )


def running_timer_in(profile, year, month):
    """The timer still going in this month: when it started, and the day it will count on.

    Its minutes are not in any figure until it stops, and then they all count on
    the day it started. A screen adds them as they go, so somebody can see how the
    day stands without stopping the clock to find out. None when nothing is running.
    """
    tz = _profile_timezone(profile)
    lo, hi = hr_month_bounds_utc(year, month, tz)
    timer = (
        IssueWorkLog.objects.filter(logged_by_id=profile.member_id, duration__isnull=True)
        .annotate(occurred=Coalesce("started_at", F("logged_at")))
        .filter(occurred__gte=lo, occurred__lt=hi)
        .order_by("-occurred")
        .values("occurred")
        .first()
    )
    if timer is None:
        return None
    day = hr_local_date(timer["occurred"], tz)
    return {"started_at": timer["occurred"].isoformat(), "day": day.isoformat() if day else None}
