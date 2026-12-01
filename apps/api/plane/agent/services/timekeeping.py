# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What a person's days look like and how they have spent them, for a connected app.

The working-day facts come from the HR ledger's own arithmetic (see
`day_outlook`), so an app is never told something the month will later contradict.
Hours are summed the way the ledger sums them: per day and per project on the raw
seconds, rounded once, because rounding every entry on its own loses most of a
minute apiece.

A running timer counts, up to this moment, on the day it started: that is the day the
ledger will count it on once it stops, so a total read now and the same total read
after the timer is stopped differ only by the seconds that went by in between. An app
that is asked "how much have I worked" must not answer with the hours of the last
finished timer and leave the one the person is in the middle of out. How much of a
total is the timer's is said apart (`running_minutes`), for an app that wants to say so.
"""

# Python imports
from collections import defaultdict

# Django imports
from django.db.models.functions import Coalesce
from django.utils import timezone

# Module imports
from plane.agent.services import work_items
from plane.db.models import IssueWorkLog
from plane.hr.models import HrAbsence, HrTimeEntry
from plane.hr.services import computation
from plane.hr.services.computation import minutes_from_seconds
from plane.hr.utils.calendar import hr_day_bounds_utc, hr_local_date

WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")

KIND_NAMES = {
    computation.KIND_WORKDAY: "workday",
    computation.KIND_NON_WORKING: "non_working_day",
    computation.KIND_HOLIDAY: "public_holiday",
    computation.KIND_HALF_HOLIDAY: "half_public_holiday",
    computation.KIND_ABSENCE: "absence",
    computation.KIND_PARTIAL_ABSENCE: "partial_absence",
}
GRANULARITY_NAMES = {
    computation.FULL_DAY: "full_day",
    computation.HALF_DAY: "half_day",
    computation.HOURS: "hours",
}
HALF_NAMES = {computation.MORNING: "morning", computation.AFTERNOON: "afternoon"}


def absence_type_name(absence_type):
    return absence_type.name_en or absence_type.name_de


def day_payload(outlook, *, with_leave_detail):
    """One day as an app is told about it.

    That a day is an absence is working-day information, and an app needs it to know
    not to ask for a report. *What kind* of absence is the person's business, and is
    given only when they allowed it: it may be sickness, and the reason for a sick day
    is health information. The free-text reason on the absence is never given.
    """
    holiday = None
    if outlook.holiday is not None:
        holiday = {
            "name": outlook.holiday.name_en or outlook.holiday.name_de,
            "fraction": float(outlook.holiday.day_fraction),
        }
    absences = []
    for absence, applies in outlook.absences:
        entry = {
            "granularity": GRANULARITY_NAMES.get(applies.granularity, "full_day"),
            "half": HALF_NAMES.get(applies.half),
            "minutes": applies.minutes,
        }
        if with_leave_detail:
            entry["type"] = {"code": absence.absence_type.code, "name": absence_type_name(absence.absence_type)}
        absences.append(entry)
    return {
        "date": outlook.day.isoformat(),
        "weekday": WEEKDAYS[outlook.day.weekday()],
        "kind": KIND_NAMES.get(outlook.kind, "workday"),
        "expects_work": outlook.expected_minutes > 0,
        "scheduled_minutes": outlook.scheduled_minutes,
        "expected_minutes": outlook.expected_minutes,
        "has_schedule": outlook.has_schedule,
        "holiday": holiday,
        "absences": absences,
    }


def approved_absences(profile, first, last):
    return (
        HrAbsence.objects.filter(
            profile_id=profile.id,
            state=HrAbsence.State.APPROVED,
            start_date__lte=last,
            end_date__gte=first,
        )
        .select_related("absence_type")
        .order_by("start_date")
    )


def _bounds(first, last, zone):
    return hr_day_bounds_utc(first, zone)[0], hr_day_bounds_utc(last, zone)[1]


def worked_rows(user, first, last, zone):
    """Finished hours on work items between two local days, as plain rows."""
    lo, hi = _bounds(first, last, zone)
    rows = (
        IssueWorkLog.objects.filter(logged_by=user, duration__isnull=False)
        .annotate(occurred=Coalesce("started_at", "logged_at"))
        .filter(occurred__gte=lo, occurred__lt=hi)
        .values("occurred", "duration", "project_id", "issue_id")
    )
    result = []
    for row in rows:
        day = hr_local_date(row["occurred"], zone)
        if day is not None and first <= day <= last:
            result.append({**row, "day": day})
    return result


def _running_log(user):
    """The person's running timer as a row, or None. One at a time, across every workspace."""
    return (
        IssueWorkLog.objects.filter(logged_by=user, duration__isnull=True)
        .select_related("issue", "project", "workspace")
        .order_by("-started_at", "-logged_at")
        .first()
    )


def running_row(user, first, last, zone):
    """The running timer as an hours row, up to this moment, if it started within the span.

    It counts on the day it started in the person's own day, the way a finished timer does,
    and not on every day it has been running across: stopped, that is where the ledger puts it.
    """
    log = _running_log(user)
    if log is None:
        return None
    started = log.started_at or log.logged_at
    day = hr_local_date(started, zone)
    if day is None or not first <= day <= last:
        return None
    return {
        "occurred": started,
        "duration": max(int((timezone.now() - started).total_seconds()), 0),
        "project_id": log.project_id,
        "issue_id": log.issue_id,
        "day": day,
    }


def _work_item_minutes_by_day(rows):
    """Minutes on work items per day: seconds per day and project, rounded once."""
    by_bucket = defaultdict(int)
    for row in rows:
        by_bucket[(row["day"], row["project_id"])] += row["duration"] or 0
    by_day = defaultdict(int)
    for (day, _project), seconds in by_bucket.items():
        by_day[day] += minutes_from_seconds(seconds)
    return by_day


def summarize(user, profile, first, last, zone, *, with_work_items):
    """Hours between two local days: per day, and per work item when allowed.

    The running timer is in the totals; `running_minutes` says how much of them it is.
    """
    finished = worked_rows(user, first, last, zone)
    running = running_row(user, first, last, zone)
    rows = finished + ([running] if running is not None else [])

    work_item_by_day = _work_item_minutes_by_day(rows)
    # What the same days came to without it: the difference is the timer's share, to the minute,
    # whichever way the rounding of the day and project fell.
    settled_by_day = _work_item_minutes_by_day(finished) if running is not None else work_item_by_day
    running_by_day = {
        day: work_item_by_day[day] - settled_by_day.get(day, 0)
        for day in work_item_by_day
        if work_item_by_day[day] != settled_by_day.get(day, 0)
    }

    other_by_day = defaultdict(int)
    if profile is not None:
        for entry in HrTimeEntry.objects.filter(profile_id=profile.id, entry_date__gte=first, entry_date__lte=last):
            other_by_day[entry.entry_date] += entry.minutes

    days = []
    for day in sorted(set(work_item_by_day) | set(other_by_day)):
        in_work_items, other = work_item_by_day.get(day, 0), other_by_day.get(day, 0)
        days.append(
            {
                "date": day.isoformat(),
                "minutes": in_work_items + other,
                "work_item_minutes": in_work_items,
                "other_minutes": other,
                "running_minutes": running_by_day.get(day, 0),
            }
        )

    summary = {
        "from": first.isoformat(),
        "to": last.isoformat(),
        "timezone": zone,
        "total_minutes": sum(item["minutes"] for item in days),
        "work_item_minutes": sum(work_item_by_day.values()),
        "other_minutes": sum(other_by_day.values()),
        "running_minutes": sum(running_by_day.values()),
        "days": days,
        "work_items": None,
    }

    if with_work_items:
        seconds_by_issue = defaultdict(int)
        entries_by_issue = defaultdict(int)
        for row in rows:
            seconds_by_issue[row["issue_id"]] += row["duration"] or 0
            entries_by_issue[row["issue_id"]] += 1
        visible = {
            issue.id: issue
            for issue in work_items.with_relations(
                work_items.with_my_time(
                    work_items.visible_issues(user).filter(id__in=list(seconds_by_issue)), user, running=True
                )
            )
        }
        items = []
        for issue_id, seconds in seconds_by_issue.items():
            issue = visible.get(issue_id)
            items.append(
                {
                    "minutes": minutes_from_seconds(seconds),
                    "entries": entries_by_issue[issue_id],
                    "includes_running_timer": running is not None and running["issue_id"] == issue_id,
                    # Time on something the person can no longer see is still time they
                    # worked, so it is counted, but nothing is said about what it was.
                    "work_item": work_items.compact(issue) if issue is not None else None,
                }
            )
        items.sort(key=lambda item: -item["minutes"])
        summary["work_items"] = items[:50]
    return summary


def running_timer(user, *, with_work_item):
    """The timer the person has running, wherever it is, or None."""
    log = _running_log(user)
    if log is None:
        return None
    started = log.started_at or log.logged_at
    payload = {
        "started_at": started.isoformat(),
        "elapsed_minutes": max(int((timezone.now() - started).total_seconds() // 60), 0),
        "note": log.description or "",
        "work_item": None,
    }
    if with_work_item:
        issue = work_items.with_relations(
            work_items.with_my_time(work_items.visible_issues(user).filter(id=log.issue_id), user, running=True)
        ).first()
        payload["work_item"] = work_items.compact(issue) if issue is not None else None
    return payload
