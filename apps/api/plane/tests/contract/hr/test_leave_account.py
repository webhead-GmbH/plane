# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What the person sees of their leave: what is left, what is waiting, and when it was taken.

The arithmetic was always right: leave recorded by whoever looks after the team comes off the
account at once, to the minute. What people could not see is why a figure had not moved (a request
waits until it is agreed; sick leave never comes off the account) or when their leave had been taken,
so the account now carries the time away behind it and what is still waiting.
"""

# Python imports
from datetime import date
from uuid import uuid4

# Third-party imports
import pytest
from rest_framework.test import APIClient

# Module imports
from plane.app.permissions import ROLE
from plane.hr.models import (
    HrAbsence,
    HrAbsenceType,
    HrContract,
    HrEmploymentProfile,
    HrLeaveEntitlement,
    HrWorkSchedule,
)
from plane.tests.factories import UserFactory, WorkspaceFactory, WorkspaceMemberFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

DAY = 480
FULL_DAY, HOURS = 10, 30


def new_user():
    return UserFactory(username=uuid4().hex)


def client_for(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def workspace():
    owner = new_user()
    workspace = WorkspaceFactory(owner=owner)
    WorkspaceMemberFactory(workspace=workspace, member=owner, role=ROLE.ADMIN.value)
    return workspace


def employ(workspace, is_hr_manager=False):
    user = new_user()
    WorkspaceMemberFactory(workspace=workspace, member=user, role=ROLE.MEMBER.value)
    profile = HrEmploymentProfile.objects.create(
        workspace=workspace,
        member=user,
        timezone="Europe/Vienna",
        hire_date=date(2024, 1, 1),
        is_hr_manager=is_hr_manager,
    )
    HrContract.objects.create(
        workspace=workspace,
        profile=profile,
        valid_from=date(2024, 1, 1),
        arrangement=HrContract.Arrangement.ONSITE_FULL_TIME,
        records_target_hours=True,
        records_leave_account=True,
        weekly_minutes=5 * DAY,
    )
    HrWorkSchedule.objects.create(
        workspace=workspace,
        profile=profile,
        valid_from=date(2024, 1, 1),
        monday_minutes=DAY,
        tuesday_minutes=DAY,
        wednesday_minutes=DAY,
        thursday_minutes=DAY,
        friday_minutes=DAY,
    )
    HrLeaveEntitlement.objects.create(
        workspace=workspace,
        profile=profile,
        leave_year_start=date(2026, 1, 1),
        leave_year_end=date(2026, 12, 31),
        entitlement_minutes=24 * DAY,
    )
    return user, profile


@pytest.fixture
def manager(workspace):
    return employ(workspace, is_hr_manager=True)


@pytest.fixture
def person(workspace):
    return employ(workspace)


def a_reason(workspace, *, draws_on_leave, name="Urlaub"):
    return HrAbsenceType.objects.create(
        workspace=workspace,
        code=uuid4().hex[:8],
        name_de=name,
        name_en=name,
        credits_actual=True,
        consumes_leave_entitlement=draws_on_leave,
    )


def record(actor, profile, reason, start, end=None, granularity=FULL_DAY, minutes_per_day=None, as_self=False):
    body = {
        "absence_type": str(reason.id),
        "start_date": start,
        "end_date": end or start,
        "granularity": granularity,
    }
    if not as_self:
        body["profile_id"] = str(profile.id)
    if minutes_per_day:
        body["minutes_per_day"] = minutes_per_day
    response = client_for(actor).post("/api/hr/absences/", body, format="json")
    assert response.status_code == 201, response.content
    return response.json()


def leave_of(user, year=2026, month=12):
    return client_for(user).get(f"/api/hr/me/?year={year}&month={month}").json()["leave"]


class TestWhatIsLeft:
    def test_two_hours_come_off_to_the_minute(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        before = leave_of(user)
        assert before["remaining_minutes"] == 24 * DAY

        record(manager[0], profile, annual, "2026-12-01", granularity=HOURS, minutes_per_day=120)

        after = leave_of(user)
        assert after["taken_minutes"] == 120
        assert after["remaining_minutes"] == 24 * DAY - 120

    def test_a_request_waits_and_is_shown_as_waiting(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)

        asked = record(user, profile, annual, "2026-12-02", as_self=True)

        account = leave_of(user)
        assert asked["state"] == HrAbsence.State.REQUESTED
        # Not taken yet, so the balance has not moved: that is the case that looked like a fixed number.
        assert account["taken_minutes"] == 0 and account["remaining_minutes"] == 24 * DAY
        assert account["pending_minutes"] == DAY

    def test_agreeing_moves_it_from_waiting_to_taken(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)

        response = client_for(manager[0]).post(f"/api/hr/absences/{asked['id']}/approve/", {}, format="json")
        assert response.status_code == 200

        account = leave_of(user)
        assert account["pending_minutes"] == 0
        assert account["taken_minutes"] == DAY and account["remaining_minutes"] == 23 * DAY

    def test_a_request_for_something_that_costs_no_leave_is_not_waiting_leave(self, workspace, person):
        user, profile = person
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")

        record(user, profile, sick, "2026-12-02", as_self=True)

        assert leave_of(user)["pending_minutes"] == 0


class TestWhenItWasTaken:
    def test_every_absence_of_the_year_is_listed_newest_first_with_what_it_cost(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")
        record(manager[0], profile, annual, "2026-03-02", "2026-03-04")
        record(manager[0], profile, sick, "2026-05-11")
        record(user, profile, annual, "2026-12-03", as_self=True)

        entries = leave_of(user)["entries"]

        assert [(e["start_date"], e["end_date"]) for e in entries] == [
            ("2026-12-03", "2026-12-03"),
            ("2026-05-11", "2026-05-11"),
            ("2026-03-02", "2026-03-04"),
        ]
        by_start = {e["start_date"]: e for e in entries}
        assert by_start["2026-03-02"]["total_minutes"] == 3 * DAY
        assert by_start["2026-03-02"]["draws_on_leave"] is True
        assert by_start["2026-03-02"]["state"] == HrAbsence.State.APPROVED
        assert by_start["2026-05-11"]["draws_on_leave"] is False
        assert by_start["2026-12-03"]["state"] == HrAbsence.State.REQUESTED

    def test_sick_leave_is_listed_and_costs_the_account_nothing(self, workspace, manager, person):
        user, profile = person
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")

        record(manager[0], profile, sick, "2026-05-11")

        account = leave_of(user)
        assert len(account["entries"]) == 1
        assert account["taken_minutes"] == 0 and account["remaining_minutes"] == 24 * DAY

    def test_a_refused_request_is_listed_with_why_and_costs_nothing(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)
        client_for(manager[0]).post(
            f"/api/hr/absences/{asked['id']}/reject/", {"reason": "Two people are away that week."}, format="json"
        )

        account = leave_of(user)

        (entry,) = account["entries"]
        assert entry["state"] == HrAbsence.State.REJECTED
        assert entry["rejection_reason"] == "Two people are away that week."
        assert account["taken_minutes"] == 0 and account["pending_minutes"] == 0

    def test_a_withdrawn_request_is_not_listed(self, workspace, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)
        client_for(user).post(f"/api/hr/absences/{asked['id']}/cancel/", {}, format="json")

        assert leave_of(user)["entries"] == []

    def test_time_away_outside_the_leave_year_is_not_listed(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], profile, annual, "2025-12-10")

        assert leave_of(user)["entries"] == []

    def test_somebody_elses_time_away_is_not_in_it(self, workspace, manager, person):
        user, profile = person
        other_user, other_profile = employ(workspace)
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], other_profile, annual, "2026-03-02")

        assert leave_of(user)["entries"] == []

    def test_a_manager_reading_the_persons_month_sees_the_same_account(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], profile, annual, "2026-03-02")

        theirs = client_for(manager[0]).get(f"/api/hr/me/?year=2026&month=12&profile_id={profile.id}").json()["leave"]

        assert theirs == leave_of(user)
        assert len(theirs["entries"]) == 1


class TestWhatTheAppSees:
    def test_the_standing_the_connected_apps_read_has_not_grown(self, person):
        """The agent API reads `standing`, whose shape is documented; the screen's extras live elsewhere."""
        from plane.hr.services.leave import standing

        _, profile = person
        assert set(standing(profile, date(2026, 12, 1))) == {
            "leave_year_start",
            "leave_year_end",
            "granted_minutes",
            "taken_minutes",
            "remaining_minutes",
            "is_final",
        }
