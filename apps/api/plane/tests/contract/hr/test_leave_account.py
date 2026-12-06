# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The leave page: what is left, what is waiting, how much was taken in each month, and when.

The arithmetic was always right: leave recorded by whoever looks after the team comes off the
account at once, to the minute. What people could not see is why a figure had not moved (a request
waits until it is agreed; sick leave never comes off the account) or in which month their leave had
been taken, so the page carries the account month by month and the time away behind it.

The clock is held at 1 December 2026, so the leave year the page opens on does not depend on the
day the tests are run.
"""

# Python imports
from datetime import date
from importlib import import_module
from uuid import uuid4

# Third-party imports
import pytest
from freezegun import freeze_time
from rest_framework.test import APIClient

# Module imports
from plane.app.permissions import ROLE
from plane.hr.models import (
    HrAbsence,
    HrAbsenceType,
    HrContract,
    HrEmploymentProfile,
    HrHoliday,
    HrHolidayCalendar,
    HrLeaveEntitlement,
    HrWorkSchedule,
)
from plane.tests.factories import UserFactory, WorkspaceFactory, WorkspaceMemberFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

DAY = 480
FULL_DAY, HOURS = 10, 30


@pytest.fixture(autouse=True)
def the_first_of_december():
    # The URL configuration is imported on the first request, and part of what it pulls in cannot be imported
    # while time is frozen, so it is imported first.
    import_module("plane.urls")
    with freeze_time("2026-12-01 09:00:00"):
        yield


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


def employ(workspace, is_hr_manager=False, records_leave_account=True):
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
        records_leave_account=records_leave_account,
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


def page_of(user, query=""):
    response = client_for(user).get(f"/api/hr/leave/{query}")
    assert response.status_code == 200, response.content
    return response.json()


def standing_of(user):
    """What the month page carries of the account: the figures, and nothing the page above adds."""
    return client_for(user).get("/api/hr/me/?year=2026&month=12").json()["leave"]


def month_of(page, key):
    (month,) = [m for m in page["months"] if f"{m['year']}-{m['month']:02d}" == key]
    return month


class TestWhatIsLeft:
    def test_two_hours_come_off_to_the_minute(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        assert page_of(user)["year"]["remaining_minutes"] == 24 * DAY

        record(manager[0], profile, annual, "2026-12-01", granularity=HOURS, minutes_per_day=120)

        year = page_of(user)["year"]
        assert year["taken_minutes"] == 120
        assert year["remaining_minutes"] == 24 * DAY - 120
        # The month page reads the same account.
        assert standing_of(user)["remaining_minutes"] == 24 * DAY - 120

    def test_a_request_waits_and_is_shown_as_waiting(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)

        asked = record(user, profile, annual, "2026-12-02", as_self=True)

        year = page_of(user)["year"]
        assert asked["state"] == HrAbsence.State.REQUESTED
        # Not taken yet, so the balance has not moved: that is the case that looked like a fixed number.
        assert year["taken_minutes"] == 0 and year["remaining_minutes"] == 24 * DAY
        assert year["pending_minutes"] == DAY

    def test_agreeing_moves_it_from_waiting_to_taken(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)

        response = client_for(manager[0]).post(f"/api/hr/absences/{asked['id']}/approve/", {}, format="json")
        assert response.status_code == 200

        year = page_of(user)["year"]
        assert year["pending_minutes"] == 0
        assert year["taken_minutes"] == DAY and year["remaining_minutes"] == 23 * DAY

    def test_a_request_for_something_that_costs_no_leave_is_not_waiting_leave(self, workspace, person):
        user, profile = person
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")

        record(user, profile, sick, "2026-12-02", as_self=True)

        assert page_of(user)["year"]["pending_minutes"] == 0

    def test_the_month_page_carries_the_figures_and_not_the_list(self, workspace, manager, person):
        """The month is opened far more often than the leave page, and should not weigh what only that page reads."""
        user, profile = person
        record(manager[0], profile, a_reason(workspace, draws_on_leave=True), "2026-03-02")

        assert set(standing_of(user)) == {
            "leave_year_start",
            "leave_year_end",
            "granted_minutes",
            "taken_minutes",
            "remaining_minutes",
            "is_final",
        }


class TestMonthByMonth:
    def test_every_month_of_the_leave_year_is_there_and_they_add_up_to_what_is_taken(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], profile, annual, "2026-03-02", "2026-03-04")
        record(manager[0], profile, annual, "2026-04-14", "2026-04-15")
        record(manager[0], profile, annual, "2026-08-10", granularity=HOURS, minutes_per_day=120)

        page = page_of(user)

        assert [(m["year"], m["month"]) for m in page["months"]] == [(2026, month) for month in range(1, 13)]
        assert month_of(page, "2026-03")["leave_minutes"] == 3 * DAY
        assert month_of(page, "2026-04")["leave_minutes"] == 2 * DAY
        assert month_of(page, "2026-08")["leave_minutes"] == 120
        assert month_of(page, "2026-05")["leave_minutes"] == 0
        assert sum(m["leave_minutes"] for m in page["months"]) == page["year"]["taken_minutes"] == 5 * DAY + 120

    def test_leave_over_a_month_end_is_cut_where_the_month_ends(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        # Monday 30 March to Thursday 2 April.
        record(manager[0], profile, annual, "2026-03-30", "2026-04-02")

        page = page_of(user)

        assert month_of(page, "2026-03")["leave_minutes"] == 2 * DAY
        assert month_of(page, "2026-04")["leave_minutes"] == 2 * DAY
        (entry,) = page["entries"]
        assert entry["by_month"] == {"2026-03": 2 * DAY, "2026-04": 2 * DAY}
        assert entry["total_minutes"] == 4 * DAY

    def test_a_public_holiday_inside_leave_costs_the_month_nothing(self, workspace, manager, person):
        user, profile = person
        calendar = HrHolidayCalendar.objects.create(
            workspace=workspace, name="Austria", country_code="AT", is_default=True
        )
        HrHoliday.objects.create(workspace=workspace, calendar=calendar, date=date(2026, 3, 3), name_de="Feiertag")
        annual = a_reason(workspace, draws_on_leave=True)
        # Monday to Wednesday, with the Tuesday a public holiday.
        record(manager[0], profile, annual, "2026-03-02", "2026-03-04")

        page = page_of(user)

        assert month_of(page, "2026-03")["leave_minutes"] == 2 * DAY
        assert page["year"]["taken_minutes"] == 2 * DAY

    def test_a_request_is_waiting_in_its_month_and_not_taken_in_it(self, workspace, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(user, profile, annual, "2026-12-02", "2026-12-03", as_self=True)

        page = page_of(user)

        december = month_of(page, "2026-12")
        assert december["waiting_minutes"] == 2 * DAY
        assert december["leave_minutes"] == 0
        assert page["year"]["pending_minutes"] == sum(m["waiting_minutes"] for m in page["months"]) == 2 * DAY

    def test_a_request_over_a_public_holiday_waits_for_what_would_come_off_not_its_length(self, workspace, person):
        user, profile = person
        calendar = HrHolidayCalendar.objects.create(
            workspace=workspace, name="Austria", country_code="AT", is_default=True
        )
        HrHoliday.objects.create(workspace=workspace, calendar=calendar, date=date(2026, 3, 3), name_de="Feiertag")
        annual = a_reason(workspace, draws_on_leave=True)
        # Monday to Wednesday, with the Tuesday a public holiday: three days long, two of them leave.
        record(user, profile, annual, "2026-03-02", "2026-03-04", as_self=True)

        page = page_of(user)

        assert month_of(page, "2026-03")["waiting_minutes"] == 2 * DAY
        assert page["year"]["pending_minutes"] == 2 * DAY
        # The list still shows the request as asked for.
        assert page["entries"][0]["total_minutes"] == 3 * DAY

    def test_time_away_that_costs_the_account_nothing_is_a_column_of_its_own(self, workspace, manager, person):
        user, profile = person
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")
        record(manager[0], profile, sick, "2026-05-11", "2026-05-12")

        page = page_of(user)

        assert month_of(page, "2026-05")["other_minutes"] == 2 * DAY
        assert month_of(page, "2026-05")["leave_minutes"] == 0
        assert page["year"]["taken_minutes"] == 0

    def test_a_refusal_is_in_no_column(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)
        client_for(manager[0]).post(f"/api/hr/absences/{asked['id']}/reject/", {"reason": "No."}, format="json")

        december = month_of(page_of(user), "2026-12")

        assert december["leave_minutes"] == december["waiting_minutes"] == december["other_minutes"] == 0

    def test_leave_across_the_end_of_the_year_counts_in_each_year_for_its_part(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        # Monday 29 December 2025 to Friday 2 January 2026: three working days in 2025, two in 2026.
        record(manager[0], profile, annual, "2025-12-29", "2026-01-02")

        page = page_of(user)

        assert month_of(page, "2026-01")["leave_minutes"] == 2 * DAY
        assert page["year"]["taken_minutes"] == 2 * DAY
        (entry,) = page["entries"]
        assert entry["by_month"] == {"2026-01": 2 * DAY}
        assert entry["total_minutes"] == 5 * DAY


class TestWhichYear:
    def test_it_opens_on_the_leave_year_today_is_in_and_lists_the_others(self, workspace, person):
        user, profile = person
        HrLeaveEntitlement.objects.create(
            workspace=workspace,
            profile=profile,
            leave_year_start=date(2025, 1, 1),
            leave_year_end=date(2025, 12, 31),
            entitlement_minutes=20 * DAY,
        )

        page = page_of(user)

        assert page["year"]["leave_year_start"] == "2026-01-01"
        assert [y["start"] for y in page["years"]] == ["2026-01-01", "2025-01-01"]

    def test_another_year_can_be_asked_for_by_where_it_starts(self, workspace, manager, person):
        user, profile = person
        HrLeaveEntitlement.objects.create(
            workspace=workspace,
            profile=profile,
            leave_year_start=date(2025, 1, 1),
            leave_year_end=date(2025, 12, 31),
            entitlement_minutes=20 * DAY,
        )
        record(manager[0], profile, a_reason(workspace, draws_on_leave=True), "2025-06-02")

        earlier = page_of(user, "?start=2025-01-01")

        assert earlier["year"]["granted_minutes"] == 20 * DAY
        assert earlier["year"]["taken_minutes"] == DAY
        assert month_of(earlier, "2025-06")["leave_minutes"] == DAY
        assert page_of(user)["year"]["taken_minutes"] == 0

    @pytest.mark.parametrize("start", ["nonsense", "2031-01-01", "2026-13-45", ""])
    def test_a_start_that_is_not_a_leave_year_is_ignored(self, person, start):
        user, _ = person

        assert page_of(user, f"?start={start}")["year"]["leave_year_start"] == "2026-01-01"

    def test_somebody_with_no_leave_year_on_record_gets_no_year_and_not_a_year_of_zeros(self, workspace):
        user, profile = employ(workspace)
        HrLeaveEntitlement.objects.filter(profile=profile).delete()

        page = page_of(user)

        assert page["year"] is None and page["years"] == [] and page["months"] == []

    def test_somebody_who_keeps_no_leave_account_gets_no_year(self, workspace):
        user, _ = employ(workspace, records_leave_account=False)

        assert page_of(user)["year"] is None


class TestWhenItWasTaken:
    def test_every_absence_of_the_year_is_listed_newest_first_with_what_it_cost(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")
        record(manager[0], profile, annual, "2026-03-02", "2026-03-04")
        record(manager[0], profile, sick, "2026-05-11")
        record(user, profile, annual, "2026-12-03", as_self=True)

        entries = page_of(user)["entries"]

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
        # What the list can be filtered by without asking again.
        assert by_start["2026-03-02"]["absence_type_id"] == str(annual.id)
        assert by_start["2026-05-11"]["absence_type_id"] == str(sick.id)

    def test_sick_leave_is_listed_and_costs_the_account_nothing(self, workspace, manager, person):
        user, profile = person
        sick = a_reason(workspace, draws_on_leave=False, name="Krankenstand")

        record(manager[0], profile, sick, "2026-05-11")

        page = page_of(user)
        assert len(page["entries"]) == 1
        assert page["year"]["taken_minutes"] == 0 and page["year"]["remaining_minutes"] == 24 * DAY

    def test_a_refused_request_is_listed_with_why_and_costs_nothing(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)
        client_for(manager[0]).post(
            f"/api/hr/absences/{asked['id']}/reject/", {"reason": "Two people are away that week."}, format="json"
        )

        page = page_of(user)

        (entry,) = page["entries"]
        assert entry["state"] == HrAbsence.State.REJECTED
        assert entry["rejection_reason"] == "Two people are away that week."
        assert page["year"]["taken_minutes"] == 0 and page["year"]["pending_minutes"] == 0

    def test_a_withdrawn_request_is_not_listed(self, workspace, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        asked = record(user, profile, annual, "2026-12-02", as_self=True)
        client_for(user).post(f"/api/hr/absences/{asked['id']}/cancel/", {}, format="json")

        assert page_of(user)["entries"] == []

    def test_time_away_outside_the_leave_year_is_not_listed(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], profile, annual, "2025-12-10")

        assert page_of(user)["entries"] == []

    def test_somebody_elses_time_away_is_not_in_it(self, workspace, manager, person):
        user, profile = person
        other_user, other_profile = employ(workspace)
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], other_profile, annual, "2026-03-02")

        assert page_of(user)["entries"] == []


class TestWhoMayRead:
    def test_a_manager_reading_the_persons_page_sees_the_same_account(self, workspace, manager, person):
        user, profile = person
        record(manager[0], profile, a_reason(workspace, draws_on_leave=True), "2026-03-02")

        theirs = page_of(manager[0], f"?profile_id={profile.id}")

        assert theirs["year"] == page_of(user)["year"]
        assert theirs["months"] == page_of(user)["months"]
        assert len(theirs["entries"]) == 1
        assert theirs["profile"]["id"] == str(profile.id)

    def test_somebody_cannot_read_a_colleagues_page(self, workspace, person):
        _, other_profile = employ(workspace)

        response = client_for(person[0]).get(f"/api/hr/leave/?profile_id={other_profile.id}")

        assert response.status_code == 404

    def test_a_manager_asking_for_nobody_gets_their_own(self, workspace, manager, person):
        page = page_of(manager[0])

        assert page["profile"]["id"] == str(manager[1].id)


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


class TestEditingAReason:
    """A reason is corrected in place, and the correction reaches what is already filed under it.

    Retiring a wrong reason and adding a right one would leave every absence filed under the old one
    to be entered again by hand. Nothing about a reason is copied onto its absences, so editing it is
    enough: the account is worked out from the absences every time it is read.
    """

    def edit(self, actor, reason, **changes):
        return client_for(actor).patch(f"/api/hr/absence-types/{reason.id}/", changes, format="json")

    def test_turning_on_draws_on_leave_takes_hours_already_recorded_off_the_account(self, workspace, manager, person):
        user, profile = person
        # Three hours away under a paid reason that was set up not to come off the account.
        paid_other = a_reason(workspace, draws_on_leave=False, name="Other (paid)")
        record(manager[0], profile, paid_other, "2026-12-03", granularity=HOURS, minutes_per_day=180)
        assert page_of(user)["year"]["taken_minutes"] == 0

        response = self.edit(manager[0], paid_other, consumes_leave_entitlement=True)

        assert response.status_code == 200, response.content
        year = page_of(user)["year"]
        assert year["taken_minutes"] == 180
        assert year["remaining_minutes"] == 24 * DAY - 180
        assert standing_of(user)["remaining_minutes"] == 24 * DAY - 180

    def test_turning_it_off_gives_the_leave_back(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        record(manager[0], profile, annual, "2026-12-02")
        assert page_of(user)["year"]["taken_minutes"] == DAY

        self.edit(manager[0], annual, consumes_leave_entitlement=False)

        assert page_of(user)["year"]["taken_minutes"] == 0

    def test_names_and_code_change_with_the_absences_kept(self, workspace, manager, person):
        _, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        recorded = record(manager[0], profile, annual, "2026-12-02")

        response = self.edit(manager[0], annual, code="LEAVE", name_en="Annual leave", name_de="Urlaub")

        assert response.status_code == 200, response.content
        annual.refresh_from_db()
        assert (annual.code, annual.name_en, annual.name_de) == ("LEAVE", "Annual leave", "Urlaub")
        absence = HrAbsence.objects.get(pk=recorded["id"])
        assert absence.absence_type_id == annual.id

    def test_the_list_says_how_many_absences_each_reason_reaches(self, workspace, manager, person):
        user, profile = person
        annual = a_reason(workspace, draws_on_leave=True)
        unused = a_reason(workspace, draws_on_leave=False, name="Unused")
        record(manager[0], profile, annual, "2026-12-02")
        record(user, profile, annual, "2026-12-03", as_self=True)
        refused = record(user, profile, annual, "2026-12-04", as_self=True)
        # A refused request reaches nothing: it never counted.
        HrAbsence.objects.filter(pk=refused["id"]).update(state=HrAbsence.State.REJECTED)

        rows = client_for(manager[0]).get("/api/hr/absence-types/").json()

        in_use = {row["id"]: row["in_use"] for row in rows}
        assert in_use[str(annual.id)] == 2
        assert in_use[str(unused.id)] == 0

    def test_a_code_another_reason_has_is_refused_whatever_its_case(self, workspace, manager):
        first = a_reason(workspace, draws_on_leave=True)
        second = a_reason(workspace, draws_on_leave=False, name="Other")

        response = self.edit(manager[0], second, code=f"  {first.code.upper()} ")

        assert response.status_code == 400
        assert "code" in response.json()
        second.refresh_from_db()
        assert second.code != first.code.upper()

    def test_keeping_its_own_code_is_not_a_clash(self, workspace, manager):
        reason = a_reason(workspace, draws_on_leave=True)

        response = self.edit(manager[0], reason, code=reason.code, name_en="Holiday")

        assert response.status_code == 200, response.content

    def test_an_empty_code_is_refused(self, workspace, manager):
        reason = a_reason(workspace, draws_on_leave=True)

        response = self.edit(manager[0], reason, code="   ")

        assert response.status_code == 400
        assert "code" in response.json()

    def test_somebody_who_does_not_look_after_the_team_cannot_edit_one(self, workspace, person):
        user, _ = person
        reason = a_reason(workspace, draws_on_leave=False)

        response = self.edit(user, reason, consumes_leave_entitlement=True)

        assert response.status_code == 403
        reason.refresh_from_db()
        assert reason.consumes_leave_entitlement is False
