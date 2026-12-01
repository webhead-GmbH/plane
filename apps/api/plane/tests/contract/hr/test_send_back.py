# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Handing a month in, getting it back, and who may agree to it.

A month that was handed in can be sent back by whoever looks after the team, with
the reason; the person is told, sees the reason on their month, and hands it in again
once it is right. Whoever looks after the team can also record leave in a month that
was already handed in, which sends it back by itself. And somebody who is the only
one able to agree to months may be allowed to agree to their own — but only by
somebody else, never by themselves.
"""

# Python imports
from datetime import date
from uuid import uuid4

# Django imports
from django.utils import timezone

# Third-party imports
import pytest
from rest_framework.test import APIClient

# Module imports
from plane.app.permissions import ROLE
from plane.db.models import Notification
from plane.hr.models import HrAbsence, HrAbsenceType, HrAuditLog, HrEmploymentProfile, HrPeriod, HrWorkSchedule
from plane.license.models import Instance, InstanceAdmin
from plane.tests.factories import UserFactory, WorkspaceFactory, WorkspaceMemberFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

DAY = 480
MARCH = date(2026, 3, 1)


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


def employ(workspace, is_hr_manager=False, can_approve_own_month=False):
    user = new_user()
    WorkspaceMemberFactory(workspace=workspace, member=user, role=ROLE.MEMBER.value)
    profile = HrEmploymentProfile.objects.create(
        workspace=workspace,
        member=user,
        timezone="Europe/Vienna",
        hire_date=date(2024, 1, 1),
        is_hr_manager=is_hr_manager,
        can_approve_own_month=can_approve_own_month,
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
    return user, profile


@pytest.fixture
def manager(workspace):
    return employ(workspace, is_hr_manager=True)


@pytest.fixture
def person(workspace):
    return employ(workspace)


def month_of(profile, state, first=MARCH):
    # The figures are supplied because the database refuses a closed month without them.
    return HrPeriod.objects.create(
        workspace=profile.workspace,
        profile=profile,
        period_start=first,
        period_end=date(first.year, first.month, 31 if first.month == 3 else 28),
        state=state,
        target_minutes=9240,
        actual_minutes=9240,
        balance_minutes=0,
    )


def send_back(user, period, reason="A sick day is missing."):
    return client_for(user).post(f"/api/hr/periods/{period.id}/return/", {"reason": reason}, format="json")


class TestSendingAMonthBack:
    def test_a_handed_in_month_goes_back_with_the_reason(self, manager, person):
        boss, _ = manager
        _, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        response = send_back(boss, period, "The 5th was a sick day. Record it, then hand in again.")

        assert response.status_code == 200
        body = response.json()
        assert body["state"] == HrPeriod.State.OPEN
        assert body["return_reason"] == "The 5th was a sick day. Record it, then hand in again."
        assert body["returned_by_name"] == boss.display_name
        period.refresh_from_db()
        assert period.returned_by_id == boss.id and period.returned_at is not None
        line = HrAuditLog.objects.get(object_id=period.id, action="period_returned")
        assert line.reason == "The 5th was a sick day. Record it, then hand in again."

    def test_an_agreed_month_can_be_sent_back_too(self, manager, person):
        _, profile = person
        period = month_of(profile, HrPeriod.State.APPROVED)
        assert send_back(manager[0], period).status_code == 200
        period.refresh_from_db()
        assert period.state == HrPeriod.State.OPEN

    def test_the_person_sees_why_on_their_own_month(self, manager, person):
        user, profile = person
        send_back(manager[0], month_of(profile, HrPeriod.State.SUBMITTED), "Hours are missing on the 12th.")

        mine = client_for(user).get("/api/hr/me/?year=2026&month=3").json()["period"]

        assert mine["state"] == HrPeriod.State.OPEN
        assert mine["return_reason"] == "Hours are missing on the 12th."
        assert mine["returned_by_name"] == manager[0].display_name

    def test_the_person_is_notified_with_the_reason(self, manager, person):
        user, profile = person
        send_back(manager[0], month_of(profile, HrPeriod.State.SUBMITTED), "Hours are missing on the 12th.")

        (notice,) = Notification.objects.filter(receiver=user)

        assert notice.entity_name == "hr_period"
        assert notice.workspace_id == profile.workspace_id
        assert notice.triggered_by_id == manager[0].id
        assert notice.read_at is None
        assert notice.data["hr_period"] == {
            "id": str(HrPeriod.objects.get(profile=profile).id),
            "year": 2026,
            "month": 3,
            "kind": "returned",
            "reason": "Hours are missing on the 12th.",
        }
        assert "Hours are missing on the 12th." in notice.message_html

    def test_the_notification_reaches_the_inbox_and_the_unread_count(self, manager, person, workspace):
        """It has no work item, so the inbox list must be willing to return it all the same."""
        user, profile = person
        send_back(manager[0], month_of(profile, HrPeriod.State.SUBMITTED), "Hours are missing on the 12th.")
        browser = client_for(user)

        listed = browser.get(f"/api/workspaces/{workspace.slug}/users/notifications/").json()
        unread = browser.get(f"/api/workspaces/{workspace.slug}/users/notifications/unread/").json()

        (item,) = listed
        assert item["entity_name"] == "hr_period"
        assert item["data"]["hr_period"]["reason"] == "Hours are missing on the 12th."
        assert item["triggered_by_details"]["id"] == str(manager[0].id)
        assert unread["total_unread_notifications_count"] == 1

    def test_a_reason_is_needed_so_the_person_knows_what_to_put_right(self, manager, person):
        user, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        for blank in ("", "   "):
            response = send_back(manager[0], period, blank)
            assert response.status_code == 400
        period.refresh_from_db()
        assert period.state == HrPeriod.State.SUBMITTED
        assert not Notification.objects.filter(receiver=user).exists()

    @pytest.mark.parametrize("state", [HrPeriod.State.OPEN, HrPeriod.State.LOCKED, HrPeriod.State.REOPENED])
    def test_only_a_month_that_was_handed_in_or_agreed_can_be_sent_back(self, manager, person, state):
        _, profile = person
        period = month_of(profile, state)
        assert send_back(manager[0], period).status_code == 409
        period.refresh_from_db()
        assert period.state == state

    def test_the_person_cannot_send_their_own_month_back(self, person):
        user, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)
        assert send_back(user, period).status_code == 403
        period.refresh_from_db()
        assert period.state == HrPeriod.State.SUBMITTED

    def test_a_colleague_cannot_send_somebody_elses_month_back(self, workspace, person):
        colleague, _ = employ(workspace)
        period = month_of(person[1], HrPeriod.State.SUBMITTED)
        assert send_back(colleague, period).status_code == 403

    def test_a_manager_sending_their_own_month_back_tells_nobody(self, manager):
        boss, profile = manager
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        assert send_back(boss, period).status_code == 200

        assert not Notification.objects.filter(receiver=boss).exists()

    def test_handing_in_again_clears_what_was_asked_and_the_log_keeps_it(self, manager, person):
        user, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)
        send_back(manager[0], period, "The 5th is missing.")

        response = client_for(user).post(f"/api/hr/periods/{period.id}/submit/", {}, format="json")

        assert response.status_code == 200
        period.refresh_from_db()
        assert period.state == HrPeriod.State.SUBMITTED
        assert period.return_reason == "" and period.returned_at is None and period.returned_by_id is None
        assert HrAuditLog.objects.get(object_id=period.id, action="period_returned").reason == "The 5th is missing."

    def test_reopening_a_closed_month_tells_the_person_too(self, manager, person):
        user, profile = person
        period = month_of(profile, HrPeriod.State.LOCKED)

        response = client_for(manager[0]).post(
            f"/api/hr/periods/{period.id}/reopen/", {"reason": "The rate was wrong."}, format="json"
        )

        assert response.status_code == 200
        (notice,) = Notification.objects.filter(receiver=user)
        assert notice.data["hr_period"]["kind"] == "reopened"
        assert notice.data["hr_period"]["reason"] == "The rate was wrong."


class TestAgreeingToOwnMonth:
    def agree(self, user, period):
        return client_for(user).post(f"/api/hr/periods/{period.id}/approve/", {}, format="json")

    def test_somebody_who_looks_after_the_team_cannot_agree_to_their_own_month(self, manager):
        boss, profile = manager
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        response = self.agree(boss, period)

        assert response.status_code == 403
        assert response.json()["reason"] == "own_month"
        period.refresh_from_db()
        assert period.state == HrPeriod.State.SUBMITTED

    def test_with_the_right_given_they_can(self, workspace):
        boss, profile = employ(workspace, is_hr_manager=True, can_approve_own_month=True)
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        assert self.agree(boss, period).status_code == 200

        period.refresh_from_db()
        assert period.state == HrPeriod.State.APPROVED and period.approved_by_id == boss.id

    def test_the_right_does_not_open_anybody_elses_month_or_change_who_may_agree_to_theirs(self, workspace, person):
        boss, _ = employ(workspace, is_hr_manager=True, can_approve_own_month=True)
        assert self.agree(boss, month_of(person[1], HrPeriod.State.SUBMITTED)).status_code == 200

    def test_the_overview_says_which_months_the_reader_may_agree_to(self, workspace, person):
        boss, profile = employ(workspace, is_hr_manager=True)
        month_of(profile, HrPeriod.State.SUBMITTED)
        month_of(person[1], HrPeriod.State.SUBMITTED)

        rows = {
            row["profile"]: row for row in client_for(boss).get("/api/hr/overview/?year=2026&month=3").json()["rows"]
        }

        assert rows[str(profile.id)]["can_agree"] is False
        assert rows[str(person[1].id)]["can_agree"] is True

        HrEmploymentProfile.objects.filter(pk=profile.pk).update(can_approve_own_month=True)
        rows = {
            row["profile"]: row for row in client_for(boss).get("/api/hr/overview/?year=2026&month=3").json()["rows"]
        }
        assert rows[str(profile.id)]["can_agree"] is True


class TestGivingTheRight:
    def patch(self, actor, profile, **payload):
        return client_for(actor).patch(f"/api/hr/employees/{profile.id}/", payload, format="json")

    def test_somebody_else_who_looks_after_the_team_can_give_it(self, workspace):
        giver, _ = employ(workspace, is_hr_manager=True)
        boss, profile = employ(workspace, is_hr_manager=True)

        response = self.patch(giver, profile, can_approve_own_month=True)

        assert response.status_code == 200
        assert response.json()["can_approve_own_month"] is True
        profile.refresh_from_db()
        assert profile.can_approve_own_month is True
        line = HrAuditLog.objects.get(object_id=profile.id, action="hr_self_approval_granted")
        assert line.actor_id == giver.id

    def test_nobody_can_give_it_to_themselves(self, workspace):
        employ(workspace, is_hr_manager=True)
        boss, profile = employ(workspace, is_hr_manager=True)

        response = self.patch(boss, profile, can_approve_own_month=True)

        assert response.status_code == 403
        assert response.json()["reason"] == "own_approval"
        profile.refresh_from_db()
        assert profile.can_approve_own_month is False
        assert not HrAuditLog.objects.filter(action="hr_self_approval_granted").exists()

    def test_an_instance_administrator_can_set_it_up_for_themselves(self, workspace):
        admin, profile = employ(workspace, is_hr_manager=True)
        instance = Instance.objects.first() or Instance.objects.create(
            instance_name="test", instance_id=uuid4().hex, current_version="1.0.0", last_checked_at=timezone.now()
        )
        InstanceAdmin.objects.create(instance=instance, user=admin, role=20)

        assert self.patch(admin, profile, can_approve_own_month=True).status_code == 200

    def test_it_can_be_taken_back_by_the_person_who_holds_it_or_anybody_else(self, workspace):
        giver, _ = employ(workspace, is_hr_manager=True)
        boss, profile = employ(workspace, is_hr_manager=True, can_approve_own_month=True)

        assert self.patch(boss, profile, can_approve_own_month=False).status_code == 200

        assert HrAuditLog.objects.filter(object_id=profile.id, action="hr_self_approval_withdrawn").exists()

    def test_somebody_who_does_not_look_after_the_team_cannot_hold_it(self, workspace):
        giver, _ = employ(workspace, is_hr_manager=True)
        _, profile = employ(workspace)

        response = self.patch(giver, profile, can_approve_own_month=True)

        assert response.status_code == 400
        profile.refresh_from_db()
        assert profile.can_approve_own_month is False

    def test_taking_away_the_manager_flag_takes_the_right_with_it(self, workspace):
        giver, _ = employ(workspace, is_hr_manager=True)
        _, profile = employ(workspace, is_hr_manager=True, can_approve_own_month=True)

        assert self.patch(giver, profile, is_hr_manager=False).status_code == 200

        profile.refresh_from_db()
        assert profile.is_hr_manager is False and profile.can_approve_own_month is False

    def test_the_person_cannot_change_their_own_record(self, person):
        user, profile = person
        assert self.patch(user, profile, can_approve_own_month=True).status_code == 403


class TestRecordingLeaveInAHandedInMonth:
    @pytest.fixture
    def annual(self, workspace):
        return HrAbsenceType.objects.create(
            workspace=workspace,
            code=uuid4().hex[:8],
            name_de="Urlaub",
            credits_actual=True,
            consumes_leave_entitlement=True,
        )

    def record(self, actor, profile, annual, suffix=""):
        body = {
            "profile_id": str(profile.id),
            "absence_type": str(annual.id),
            "start_date": "2026-03-05",
            "end_date": "2026-03-05",
            "granularity": 10,
        }
        return client_for(actor).post(f"/api/hr/absences/{suffix}", body, format="json")

    def test_a_manager_is_told_the_month_can_be_sent_back_to_take_it(self, manager, person, annual):
        _, profile = person
        month_of(profile, HrPeriod.State.SUBMITTED)

        response = self.record(manager[0], profile, annual)

        assert response.status_code == 409
        body = response.json()
        assert body["reason"] == "month_settled"
        assert body["can_reopen"] is True
        assert body["months"] == ["2026-03-01"]
        assert not HrAbsence.objects.filter(profile=profile).exists()

    def test_with_the_month_sent_back_it_goes_in_and_the_person_is_told(self, manager, person, annual):
        user, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        response = self.record(manager[0], profile, annual, "?reopen=1")

        assert response.status_code == 201
        absence = HrAbsence.objects.get(profile=profile)
        assert absence.state == HrAbsence.State.APPROVED
        period.refresh_from_db()
        assert period.state == HrPeriod.State.OPEN
        assert "2026-03-05" in period.return_reason
        (notice,) = Notification.objects.filter(receiver=user)
        assert notice.data["hr_period"]["kind"] == "returned"
        # The month was counted again with the absence in it.
        day = period.days.get(work_date=date(2026, 3, 5))
        assert day.absence_minutes == DAY

    def test_a_closed_month_is_reopened_to_take_it(self, manager, person, annual):
        _, profile = person
        period = month_of(profile, HrPeriod.State.LOCKED)

        assert self.record(manager[0], profile, annual, "?reopen=1").status_code == 201

        period.refresh_from_db()
        assert period.state == HrPeriod.State.REOPENED

    def test_the_person_cannot_send_their_own_month_back_by_asking_for_leave(self, person, annual):
        user, profile = person
        period = month_of(profile, HrPeriod.State.SUBMITTED)

        for suffix in ("", "?reopen=1"):
            response = self.record(user, profile, annual, suffix)
            assert response.status_code == 409
            assert "can_reopen" not in response.json()

        period.refresh_from_db()
        assert period.state == HrPeriod.State.SUBMITTED
        assert not HrAbsence.objects.filter(profile=profile).exists()

    def test_an_open_month_takes_it_as_before(self, manager, person, annual):
        _, profile = person
        assert self.record(manager[0], profile, annual).status_code == 201
