# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Where a month's hours went, and the ways a detail screen disagrees with them.

A detail that does not add up to the total it sits under is worse than no
detail: it turns one number somebody trusted into two numbers nobody can. So
almost every case here is the same assertion in a different disguise — the rows
reconcile to the figure the month already reports.

The three ways that goes wrong are all invisible from the outside. Rounding is
applied once per person, per day, per project, so summing per-row minutes drifts
upward. The day an hour lands on is decided in the *subject's* zone, so a
`__date` lookup answers differently for a manager than for the person. And hours
are counted wherever they were logged, so any workspace filter quietly shows
less than the total it explains.
"""

# Python imports
from datetime import date, datetime, timezone as utc
from uuid import uuid4

# Third-party imports
import pytest
from rest_framework.test import APIClient

# Module imports
from plane.app.permissions import ROLE
from plane.db.models import Issue, IssueWorkLog, State
from plane.hr.models import (
    HrContract,
    HrEmploymentProfile,
    HrPeriod,
    HrPeriodDay,
    HrTimeEntry,
    HrWorkSchedule,
)
from plane.hr.services.ledger import rebuild_period
from plane.tests.factories import (
    ProjectFactory,
    ProjectMemberFactory,
    UserFactory,
    WorkspaceFactory,
    WorkspaceMemberFactory,
)

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

FULL = 462
MARCH = (2026, 3)
VIENNA = "Europe/Vienna"
URL = "/api/hr/worklogs/"


def new_user():
    return UserFactory(username=uuid4().hex)


def client_for(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def employ(workspace, user, is_hr_manager=False):
    WorkspaceMemberFactory(workspace=workspace, member=user, role=ROLE.ADMIN.value)
    profile = HrEmploymentProfile.objects.create(
        workspace=workspace,
        member=user,
        timezone=VIENNA,
        hire_date=date(2024, 1, 1),
        is_hr_manager=is_hr_manager,
    )
    HrContract.objects.create(
        workspace=workspace,
        profile=profile,
        valid_from=date(2024, 1, 1),
        arrangement=HrContract.Arrangement.ONSITE_FULL_TIME,
        records_target_hours=True,
        weekly_minutes=2310,
    )
    HrWorkSchedule.objects.create(
        workspace=workspace,
        profile=profile,
        valid_from=date(2024, 1, 1),
        monday_minutes=FULL,
        tuesday_minutes=FULL,
        wednesday_minutes=FULL,
        thursday_minutes=FULL,
        friday_minutes=FULL,
    )
    return profile


@pytest.fixture
def person():
    user = new_user()
    workspace = WorkspaceFactory(owner=user)
    return user, employ(workspace, user, is_hr_manager=True)


def somewhere_to_work(user, workspace, name="Something"):
    # A distinct project per call: ProjectFactory does get_or_create on
    # (name, workspace), so reusing the default name hands back the same project
    # and the second membership collides on its unique constraint.
    project = ProjectFactory(
        workspace=workspace,
        created_by=user,
        name=f"{name} project",
        # The factory leaves the identifier blank, and a workspace may hold only
        # one blank one. It is also what a detail row shows as the work item's
        # key, so a test without it would not be exercising the column.
        identifier=uuid4().hex[:6].upper(),
    )
    ProjectMemberFactory(project=project, member=user, role=ROLE.ADMIN.value)
    state = State.objects.create(workspace=workspace, project=project, name="Doing", group="started")
    issue = Issue.objects.create(workspace=workspace, project=project, name=name, state=state)
    return project, issue


def log(profile, issue, when, seconds):
    return IssueWorkLog.objects.create(
        workspace_id=issue.workspace_id,
        project_id=issue.project_id,
        issue=issue,
        logged_by_id=profile.member_id,
        started_at=when,
        logged_at=when,
        duration=seconds,
    )


def utc_at(year, month, day, hour, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=utc.utc)


def ask(user, profile, group_by="day", year=2026, month=3):
    return client_for(user).get(f"{URL}?profile_id={profile.id}&year={year}&month={month}&group_by={group_by}")


def close(profile):
    """Freeze the month. The figures are supplied because the database refuses a
    closed month without the ones it was closed on."""
    HrPeriod.objects.filter(profile_id=profile.id).update(
        state=HrPeriod.State.LOCKED,
        target_minutes=9240,
        actual_minutes=month_minutes(profile),
        balance_minutes=0,
    )


def month_minutes(profile):
    """What the month itself says the work-item hours came to."""
    return sum(
        HrPeriodDay.objects.filter(profile_id=profile.id, work_date__month=3, work_date__year=2026).values_list(
            "project_minutes", flat=True
        )
    )


class TestTheRowsAddUpToTheMonth:
    def test_the_total_is_the_month_s_own_figure(self, person):
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        log(profile, issue, utc_at(2026, 3, 3, 9), 1800)
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        assert body["work_item_minutes"] == month_minutes(profile)
        assert body["work_item_minutes"] == 90

    def test_short_entries_do_not_drift_upward(self, person):
        """Four 40-second entries are four minutes rounded singly and three here.

        The ledger rounds once on the summed seconds of a day and project. The
        numbers matter: each entry rounds UP on its own and the four of them
        round DOWN together, so this fails if the rounding ever moves to the row.
        Ten 59-second entries would not — they come to ten either way, which is
        why the first version of this test could not have caught the drift it
        was written to catch.
        """
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        for index in range(4):
            log(profile, issue, utc_at(2026, 3, 2, 8, index), 40)
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        # 160 seconds together: (160 + 30) // 60 = 3. Singly: 1 + 1 + 1 + 1 = 4.
        assert body["work_item_minutes"] == month_minutes(profile)
        assert body["work_item_minutes"] == 3
        # And the rows themselves carry raw seconds, so nothing downstream can
        # round them one at a time.
        rows = body["groups"][0]["rows"]
        assert [row["seconds"] for row in rows] == [40] * 4

    def test_grouping_by_day_or_project_still_adds_up(self, person):
        user, profile = person
        _, first = somewhere_to_work(user, profile.workspace, name="One")
        second_project, second = somewhere_to_work(user, profile.workspace, name="Two")
        assert second_project is not None
        log(profile, first, utc_at(2026, 3, 2, 8), 59)
        log(profile, first, utc_at(2026, 3, 2, 9), 59)
        log(profile, second, utc_at(2026, 3, 3, 8), 1800)
        rebuild_period(profile, *MARCH)

        for grouping in ("day", "project"):
            body = ask(user, profile, grouping).json()
            assert body["totals_reconcile"] is True
            assert sum(group["minutes"] for group in body["groups"]) == body["work_item_minutes"]
            assert body["work_item_minutes"] == month_minutes(profile)

    def test_a_grouping_that_splits_a_rounding_bucket_says_so(self, person):
        """By work item the subtotals need not close, and the screen is told."""
        user, profile = person
        body = ask(user, profile, "work_item").json()
        assert body["totals_reconcile"] is False


class TestTheDayIsTheSubjectsDay:
    def test_a_late_evening_hour_lands_on_the_next_day_in_vienna(self, person):
        """23:30 UTC on the 2nd is 00:30 on the 3rd where this person works.

        A `__date` lookup would answer with the *reader's* zone, so a manager in
        another country would see the same hour on a different day from the
        person whose month it is — and from the month's own day row.
        """
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 23, 30), 3600)
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        assert [row["day"] for group in body["groups"] for row in group["rows"]] == ["2026-03-03"]

    def test_an_hour_at_the_month_boundary_belongs_to_one_month_only(self, person):
        """23:30 UTC on 31 March is already April in Vienna."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 31, 23, 30), 3600)

        march = ask(user, profile, year=2026, month=3).json()
        april = ask(user, profile, year=2026, month=4).json()

        assert march["work_item_minutes"] == 0
        assert april["work_item_minutes"] == 60

    def test_an_entry_with_no_start_time_falls_on_the_day_it_was_worked(self, person):
        """A backdated entry sorts and groups by when it counts, not when it was typed."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        entry = log(profile, issue, utc_at(2026, 3, 4, 10), 3600)
        entry.started_at = None
        entry.logged_at = utc_at(2026, 3, 4, 10)
        entry.save(update_fields=["started_at", "logged_at"])
        rebuild_period(profile, *MARCH)

        row = ask(user, profile).json()["groups"][0]["rows"][0]

        assert row["day"] == "2026-03-04"
        assert row["entered_by_hand"] is True


class TestEveryWorkspaceCounts:
    def test_hours_logged_elsewhere_are_in_the_same_month(self, person):
        """The ledger has no workspace filter on purpose; nor may the detail.

        Filtering by workspace — or by the projects the reader belongs to — makes
        the rows come to less than the figure above them, with nothing on screen
        to say why.
        """
        user, profile = person
        _, here = somewhere_to_work(user, profile.workspace, name="Here")

        elsewhere = WorkspaceFactory(owner=user)
        WorkspaceMemberFactory(workspace=elsewhere, member=user, role=ROLE.ADMIN.value)
        _, there = somewhere_to_work(user, elsewhere, name="There")

        log(profile, here, utc_at(2026, 3, 2, 8), 3600)
        log(profile, there, utc_at(2026, 3, 3, 8), 3600)
        rebuild_period(profile, *MARCH)

        body = ask(user, profile, "workspace").json()

        assert body["work_item_minutes"] == month_minutes(profile)
        assert body["work_item_minutes"] == 120
        assert len(body["groups"]) == 2


class TestWhatIsNotAnHourYet:
    def test_a_running_timer_is_shown_and_counts_nothing(self, person):
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        running = log(profile, issue, utc_at(2026, 3, 2, 14), None)
        running.duration = None
        running.save(update_fields=["duration"])
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        assert body["running"] == 1
        assert body["work_item_minutes"] == month_minutes(profile)
        assert body["work_item_minutes"] == 60
        assert any(row["is_running"] for group in body["groups"] for row in group["rows"])

    def test_non_project_hours_are_their_own_lane(self, person):
        """They have no work item, so mixing them in would name a figure nothing."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        HrTimeEntry.objects.create(
            workspace=profile.workspace, profile=profile, entry_date=date(2026, 3, 2), minutes=90
        )
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        assert body["work_item_minutes"] == 60
        assert body["other_minutes"] == 90
        assert len(body["other"]) == 1


class TestASettledMonthShowsWhatItCounted:
    def test_hours_added_after_closing_are_not_in_the_detail(self, person):
        """The figures stopped moving, so the rows explaining them must too."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        rebuild_period(profile, *MARCH)
        close(profile)

        log(profile, issue, utc_at(2026, 3, 3, 8), 3600)
        body = ask(user, profile).json()

        assert body["is_settled"] is True
        assert body["work_item_minutes"] == 60

    def test_an_entry_the_month_counted_and_lost_is_named(self, person):
        """Deleting a work item takes its hours with it. The month still counted them."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        entry = log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        rebuild_period(profile, *MARCH)
        close(profile)
        entry.delete()

        body = ask(user, profile).json()

        # Soft-deleted, so it still comes back and can say it is gone.
        assert body["withdrawn"] == 1
        assert any(row["gone"] for group in body["groups"] for row in group["rows"])

    def test_moving_the_person_afterwards_does_not_move_the_frozen_rows(self, person):
        """A closed month is explained by the day it filed each entry under.

        The zone that decided those days is editable and is not guarded against
        a settled month, so deriving the day again today can move rows between
        days, re-form the rounding buckets, and drop anything that had crossed
        the month boundary — reporting an entry that is sitting there untouched
        as one that has gone missing.
        """
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        # 23:30 UTC on 28 February is 00:30 on 1 March in Vienna, so the month
        # counts it. Read back as UTC it would fall outside March entirely.
        log(profile, issue, utc_at(2026, 2, 28, 23, 30), 3600)
        rebuild_period(profile, *MARCH)
        frozen = month_minutes(profile)
        assert frozen == 60
        close(profile)

        profile.timezone = "UTC"
        profile.save(update_fields=["timezone"])

        body = ask(user, profile).json()

        assert body["work_item_minutes"] == frozen
        assert body["missing"] == 0
        assert [row["day"] for group in body["groups"] for row in group["rows"]] == ["2026-03-01"]

    def test_an_entry_erased_outright_is_counted_as_missing(self, person):
        """Only the identifier was ever kept, so there is nothing left to render."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        entry = log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        rebuild_period(profile, *MARCH)
        close(profile)
        IssueWorkLog.all_objects.filter(pk=entry.id).delete()

        body = ask(user, profile).json()

        assert body["missing"] == 1


class TestReadingDoesNotChangeAnything:
    def test_a_get_does_not_rebuild_the_month(self, person):
        """A screen that recomputed on being looked at would rewrite read figures."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        rebuild_period(profile, *MARCH)
        before = list(
            HrPeriodDay.objects.filter(profile_id=profile.id)
            .order_by("work_date")
            .values_list("last_rebuilt_at", flat=True)
        )

        ask(user, profile)

        after = list(
            HrPeriodDay.objects.filter(profile_id=profile.id)
            .order_by("work_date")
            .values_list("last_rebuilt_at", flat=True)
        )
        assert before == after


class TestWhoMayRead:
    def test_a_colleague_is_not_found(self, person):
        user, profile = person
        colleague = new_user()
        theirs = employ(profile.workspace, colleague)

        assert client_for(colleague).get(f"{URL}?profile_id={profile.id}").status_code == 404
        # And their own is fine.
        assert client_for(colleague).get(f"{URL}?profile_id={theirs.id}").status_code == 200

    def test_a_manager_may_read_anyone(self, person):
        user, profile = person
        colleague = new_user()
        theirs = employ(profile.workspace, colleague)

        assert client_for(user).get(f"{URL}?profile_id={theirs.id}").status_code == 200

    def test_somebody_with_no_employment_record_is_refused(self, person):
        _, profile = person
        outsider = new_user()
        WorkspaceMemberFactory(workspace=profile.workspace, member=outsider, role=ROLE.MEMBER.value)

        assert client_for(outsider).get(f"{URL}?profile_id={profile.id}").status_code in (403, 404)

    def test_no_profile_id_means_your_own(self, person):
        user, profile = person
        assert client_for(user).get(URL).status_code == 200


class TestBadParametersDoNotBreakIt:
    @pytest.mark.parametrize(
        "query",
        ["month=13", "month=0", "month=-1", "year=0", "year=99999999", "month=abc", "year=", "group_by=nonsense"],
    )
    def test_a_typo_still_answers(self, person, query):
        user, profile = person
        response = client_for(user).get(f"{URL}?profile_id={profile.id}&{query}")
        assert response.status_code == 200

    def test_an_unknown_grouping_falls_back_rather_than_reaching_the_query(self, person):
        user, profile = person
        assert ask(user, profile, "'; drop table --").json()["grouping"] == "day"

    def test_a_profile_id_that_is_not_a_uuid_does_not_500(self, person):
        user, _ = person
        assert client_for(user).get(f"{URL}?profile_id=not-a-uuid").status_code in (400, 404)


class TestWhatTheRowsSay:
    def test_a_row_names_its_work_item_and_project(self, person):
        user, profile = person
        project, issue = somewhere_to_work(user, profile.workspace, name="Fix the thing")
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)

        row = ask(user, profile).json()["groups"][0]["rows"][0]

        assert row["issue_name"] == "Fix the thing"
        assert row["issue_sequence_id"] == issue.sequence_id
        assert row["project_identifier"] == project.identifier
        assert row["project_name"] == project.name

    def test_a_row_says_where_its_work_item_can_be_opened(self, person):
        """The screen links each entry to its work item, and the detail spans workspaces.

        So the row has to carry the slug of the workspace the hour was logged in, together with the
        ids the link is built from: the workspace of the page it is shown on is not necessarily its own.
        """
        user, profile = person
        project_here, here = somewhere_to_work(user, profile.workspace, name="Here")
        elsewhere = WorkspaceFactory(owner=user)
        WorkspaceMemberFactory(workspace=elsewhere, member=user, role=ROLE.ADMIN.value)
        project_there, there = somewhere_to_work(user, elsewhere, name="There")
        log(profile, here, utc_at(2026, 3, 2, 8), 3600)
        log(profile, there, utc_at(2026, 3, 3, 8), 3600)
        rebuild_period(profile, *MARCH)

        rows = {row["issue_id"]: row for group in ask(user, profile).json()["groups"] for row in group["rows"]}

        assert rows[str(here.id)]["workspace_slug"] == profile.workspace.slug
        assert rows[str(there.id)]["workspace_slug"] == elsewhere.slug
        assert profile.workspace.slug != elsewhere.slug
        assert rows[str(here.id)]["project_id"] == str(project_here.id)
        assert rows[str(there.id)]["project_id"] == str(project_there.id)

    def test_a_timer_the_sweeper_closed_says_it_was_not_measured(self, person):
        """The duration beside it is a ceiling, not a measurement."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        entry = log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        entry.description = "[automatically stopped] whatever it was"
        entry.save(update_fields=["description"])

        row = ask(user, profile).json()["groups"][0]["rows"][0]

        assert row["auto_stopped"] is True

    def test_rows_come_back_newest_first(self, person):
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        for day in (2, 4, 3):
            log(profile, issue, utc_at(2026, 3, day, 8), 3600)

        days = [row["day"] for group in ask(user, profile, "project").json()["groups"] for row in group["rows"]]

        assert days == sorted(days, reverse=True)


class TestGroupingShapes:
    def test_a_week_group_is_named_by_the_monday_it_starts_on(self, person):
        """The Monday, not the first day that happens to hold hours.

        A header reading "week of" a Thursday names the wrong seven days, and
        two adjacent weeks then carry labels that are not a week apart.
        """
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        # Nothing on Monday 2 or Tuesday 3 March; the week still began on the 2nd.
        log(profile, issue, utc_at(2026, 3, 4, 8), 3600)
        log(profile, issue, utc_at(2026, 3, 5, 8), 3600)
        log(profile, issue, utc_at(2026, 3, 9, 8), 3600)

        groups = ask(user, profile, "week").json()["groups"]

        assert len(groups) == 2
        assert [group["first_day"] for group in groups] == ["2026-03-09", "2026-03-02"]
        assert {group["entries"] for group in groups} == {1, 2}

    def test_week_and_workspace_subtotals_are_not_warned_about(self, person):
        """Neither can split a (day, project) bucket, so their sums always close.

        A week is a whole number of days and a project belongs to one workspace.
        Warning about arithmetic that closes to the minute teaches somebody to
        distrust a figure that is right.
        """
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 40)
        log(profile, issue, utc_at(2026, 3, 2, 9), 40)
        log(profile, issue, utc_at(2026, 3, 3, 8), 1800)
        rebuild_period(profile, *MARCH)

        for grouping in ("week", "workspace"):
            body = ask(user, profile, grouping).json()
            assert body["totals_reconcile"] is True
            assert sum(group["minutes"] for group in body["groups"]) == body["work_item_minutes"]
            assert body["work_item_minutes"] == month_minutes(profile)

    def test_work_item_groups_are_biggest_first(self, person):
        user, profile = person
        _, small = somewhere_to_work(user, profile.workspace, name="Small")
        _, large = somewhere_to_work(user, profile.workspace, name="Large")
        log(profile, small, utc_at(2026, 3, 2, 8), 600)
        log(profile, large, utc_at(2026, 3, 3, 8), 7200)

        groups = ask(user, profile, "work_item").json()["groups"]

        assert [group["minutes"] for group in groups] == sorted([group["minutes"] for group in groups], reverse=True)
        assert "Large" in groups[0]["label"]


def ask_for(user, profile, **params):
    query = "&".join(f"{key}={value}" for key, value in params.items())
    return client_for(user).get(f"{URL}?profile_id={profile.id}&year=2026&month=3&{query}")


def hours_in(body):
    return [row for group in body["groups"] for row in group["rows"]]


class TestNarrowingWhatIsListed:
    """A project and a search narrow the list; the figures then describe what is listed."""

    @pytest.fixture
    def two_projects(self, person):
        user, profile = person
        project_a, issue_a = somewhere_to_work(user, profile.workspace, name="Fix the login")
        project_b, issue_b = somewhere_to_work(user, profile.workspace, name="Plan the launch")
        log(profile, issue_a, utc_at(2026, 3, 2, 8), 3600)
        log(profile, issue_b, utc_at(2026, 3, 3, 8), 7200)
        rebuild_period(profile, *MARCH)
        return user, profile, (project_a, issue_a), (project_b, issue_b)

    def test_a_project_keeps_only_its_own_hours_and_the_figure_follows(self, two_projects):
        user, profile, (project_a, _), (project_b, _) = two_projects

        body = ask_for(user, profile, project=project_b.id).json()

        assert [row["issue_name"] for row in hours_in(body)] == ["Plan the launch"]
        assert body["work_item_minutes"] == 120
        assert body["filtered"] is True
        # It cuts along the rounding buckets, so the subtotals still close.
        assert body["totals_reconcile"] is True

    def test_the_list_of_projects_stays_about_the_whole_month(self, two_projects):
        user, profile, (project_a, _), (project_b, _) = two_projects

        body = ask_for(user, profile, project=project_b.id).json()

        assert {item["id"]: item["minutes"] for item in body["projects"]} == {
            str(project_a.id): 60,
            str(project_b.id): 120,
        }

    def test_something_that_is_not_a_project_shows_everything(self, two_projects):
        user, profile, *_ = two_projects

        for junk in ("not-a-uuid", "", "00000000-0000-0000-0000-000000000000x"):
            body = ask_for(user, profile, project=junk).json()
            assert len(hours_in(body)) == 2 and body["filtered"] is False

    def test_a_search_finds_the_name_the_key_and_the_note_whatever_the_case(self, two_projects):
        user, profile, (project_a, issue_a), (project_b, issue_b) = two_projects
        IssueWorkLog.objects.filter(issue=issue_b).update(description="Called the Hartmann office")
        key_a = f"{project_a.identifier}-{issue_a.sequence_id}"

        def found(text):
            return sorted(row["issue_name"] for row in hours_in(ask_for(user, profile, q=text).json()))

        assert found("LOGIN") == ["Fix the login"]
        assert found(key_a.lower()) == ["Fix the login"]
        assert found("hartmann") == ["Plan the launch"]
        assert found("nothing%20like%20it") == []
        assert found("%20%20%20") == ["Fix the login", "Plan the launch"]

    def test_a_search_can_cut_through_a_rounding_bucket_and_says_the_totals_may_not_close(self, two_projects):
        user, profile, *_ = two_projects

        searched = ask_for(user, profile, q="login").json()
        everything = ask_for(user, profile).json()

        assert searched["filtered"] is True and searched["totals_reconcile"] is False
        assert everything["filtered"] is False and everything["totals_reconcile"] is True

    def test_the_other_hours_follow_the_project_and_the_search_too(self, person):
        user, profile = person
        project, issue = somewhere_to_work(user, profile.workspace, name="Something")
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        HrTimeEntry.objects.create(
            workspace=profile.workspace, profile=profile, entry_date=date(2026, 3, 2), minutes=90, note="Team meeting"
        )
        HrTimeEntry.objects.create(
            workspace=profile.workspace,
            profile=profile,
            project=project,
            entry_date=date(2026, 3, 3),
            minutes=30,
            note="Planning",
        )
        rebuild_period(profile, *MARCH)

        assert ask_for(user, profile, q="meeting").json()["other_minutes"] == 90
        assert ask_for(user, profile, project=project.id).json()["other_minutes"] == 30
        assert ask_for(user, profile).json()["other_minutes"] == 120


class TestWhatAWorkItemHasTakenInAll:
    """The question a month cannot answer: this entry is two hours, but what has the work item cost?"""

    @pytest.fixture
    def shared(self, person):
        user, profile = person
        colleague = new_user()
        theirs = employ(profile.workspace, colleague)
        _, issue = somewhere_to_work(user, profile.workspace, name="Shared work")
        ProjectMemberFactory(project=issue.project, member=colleague, role=ROLE.MEMBER.value)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        log(profile, issue, utc_at(2026, 2, 10, 8), 7200)  # another month, the same person
        log(theirs, issue, utc_at(2026, 3, 5, 8), 1800)  # a colleague, this month
        rebuild_period(profile, *MARCH)
        return user, profile, colleague, theirs, issue

    def test_a_manager_sees_this_person_and_everybody_in_all_months(self, shared):
        user, profile, _, _, issue = shared

        totals = ask_for(user, profile, group_by="work_item").json()["work_item_totals"]

        assert totals[str(issue.id)] == {"person_seconds": 3600 + 7200, "everyone_seconds": 3600 + 7200 + 1800}

    def test_the_month_still_only_counts_the_month(self, shared):
        user, profile, *_ = shared

        body = ask_for(user, profile, group_by="work_item").json()

        assert body["work_item_minutes"] == 60

    def test_somebody_reading_their_own_month_gets_their_own_total_and_not_their_colleagues(self, shared):
        _, profile, colleague, theirs, issue = shared
        log(theirs, issue, utc_at(2026, 3, 9, 8), 600)
        rebuild_period(theirs, *MARCH)

        totals = ask_for(colleague, theirs, group_by="work_item").json()["work_item_totals"]

        assert totals[str(issue.id)] == {"person_seconds": 1800 + 600, "everyone_seconds": None}

    def test_a_timer_still_running_counts_nothing_yet(self, shared):
        user, profile, _, _, issue = shared
        running = log(profile, issue, utc_at(2026, 3, 6, 8), 5000)
        IssueWorkLog.objects.filter(pk=running.pk).update(duration=None)

        totals = ask_for(user, profile, group_by="work_item").json()["work_item_totals"]

        assert totals[str(issue.id)]["person_seconds"] == 3600 + 7200

    def test_only_the_work_items_that_are_listed_are_totalled(self, shared):
        user, profile, *_ = shared
        _, other = somewhere_to_work(user, profile.workspace, name="Not this month")
        log(profile, other, utc_at(2026, 1, 5, 8), 600)

        totals = ask_for(user, profile, group_by="work_item").json()["work_item_totals"]

        assert str(other.id) not in totals

    def test_a_listing_without_work_items_has_no_totals(self, person):
        user, profile = person
        assert ask_for(user, profile).json()["work_item_totals"] == {}


def ask_between(user, profile, start, end, group_by="day", **params):
    query = "".join(f"&{key}={value}" for key, value in params.items())
    return client_for(user).get(f"{URL}?profile_id={profile.id}&start={start}&end={end}&group_by={group_by}{query}")


def close_month(profile, year, month):
    """Freeze one month only, on the figures it was rebuilt to."""
    first = date(year, month, 1)
    actual = sum(
        HrPeriodDay.objects.filter(profile_id=profile.id, work_date__year=year, work_date__month=month).values_list(
            "project_minutes", flat=True
        )
    )
    HrPeriod.objects.filter(profile_id=profile.id, period_start=first).update(
        state=HrPeriod.State.LOCKED, target_minutes=9240, actual_minutes=actual, balance_minutes=0
    )


class TestAnyStretchOfDays:
    """Today, a week, a fortnight across two months: the same rows, cut to the days asked for.

    A month is still read the way it always was — a closed one from what it counted, an open one
    from what is there now — and only then cut. So a stretch that runs across a closed and an open
    month reads each half its own way, and nothing it shows disagrees with the month it came from.
    """

    def test_a_single_day_shows_that_day_only(self, person):
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        log(profile, issue, utc_at(2026, 3, 3, 8), 1800)
        rebuild_period(profile, *MARCH)

        body = ask_between(user, profile, "2026-03-03", "2026-03-03").json()

        assert [row["day"] for row in hours_in(body)] == ["2026-03-03"]
        assert body["work_item_minutes"] == 30
        assert (body["start"], body["end"]) == ("2026-03-03", "2026-03-03")
        assert [(month["year"], month["month"]) for month in body["months"]] == [(2026, 3)]

    def test_the_day_is_still_the_subject_s_day(self, person):
        """23:30 UTC on the 2nd is the 3rd in Vienna, so it is the 3rd's hour and not the 2nd's."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 23, 30), 3600)

        assert ask_between(user, profile, "2026-03-02", "2026-03-02").json()["work_item_minutes"] == 0
        assert ask_between(user, profile, "2026-03-03", "2026-03-03").json()["work_item_minutes"] == 60

    def test_a_stretch_across_a_closed_and_an_open_month_reads_each_its_own_way(self, person):
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 2, 27, 8), 3600)
        log(profile, issue, utc_at(2026, 3, 2, 8), 1800)
        rebuild_period(profile, 2026, 2)
        rebuild_period(profile, *MARCH)
        close_month(profile, 2026, 2)
        # Written into February after it closed: February never counted it, so neither may this.
        log(profile, issue, utc_at(2026, 2, 26, 8), 7200)

        body = ask_between(user, profile, "2026-02-20", "2026-03-05").json()

        assert [row["day"] for row in hours_in(body)] == ["2026-03-02", "2026-02-27"]
        assert body["work_item_minutes"] == 90
        assert body["months"] == [
            {"year": 2026, "month": 2, "period_state": HrPeriod.State.LOCKED, "is_settled": True},
            {"year": 2026, "month": 3, "period_state": HrPeriod.State.OPEN, "is_settled": False},
        ]
        # Not every month in it is closed, and no one month's state speaks for the stretch.
        assert body["is_settled"] is False
        assert body["period_state"] is None

    def test_a_week_across_the_month_boundary_is_one_week(self, person):
        """Monday 30 March to Sunday 5 April: two months, one week, and the subtotals still close."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        for when in (utc_at(2026, 3, 30, 8), utc_at(2026, 3, 31, 8), utc_at(2026, 4, 1, 8)):
            log(profile, issue, when, 40)
        rebuild_period(profile, *MARCH)
        rebuild_period(profile, 2026, 4)

        body = ask_between(user, profile, "2026-03-30", "2026-04-05", group_by="week").json()

        assert [(group["first_day"], group["entries"]) for group in body["groups"]] == [("2026-03-30", 3)]
        assert body["totals_reconcile"] is True
        # Rounded per day, as each month rounds it: 40 seconds is a minute three times over.
        assert body["work_item_minutes"] == 3
        assert sum(group["minutes"] for group in body["groups"]) == body["work_item_minutes"]

    def test_only_what_the_stretch_counted_and_lost_is_missing(self, person):
        """An entry erased from a closed month is missing from the days it was filed under, not from every day."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        erased = log(profile, issue, utc_at(2026, 3, 20, 8), 3600)
        rebuild_period(profile, *MARCH)
        close(profile)
        IssueWorkLog.all_objects.filter(pk=erased.id).delete()

        assert ask_between(user, profile, "2026-03-01", "2026-03-10").json()["missing"] == 0
        assert ask_between(user, profile, "2026-03-15", "2026-03-31").json()["missing"] == 1
        assert ask(user, profile).json()["missing"] == 1

    def test_the_other_hours_are_cut_to_the_same_days(self, person):
        user, profile = person
        for day, minutes in ((2, 90), (10, 30)):
            HrTimeEntry.objects.create(
                workspace=profile.workspace, profile=profile, entry_date=date(2026, 3, day), minutes=minutes
            )

        body = ask_between(user, profile, "2026-03-09", "2026-03-15").json()

        assert body["other_minutes"] == 30
        assert [entry["day"] for entry in body["other"]] == ["2026-03-10"]

    def test_a_project_and_a_search_still_narrow_a_stretch(self, person):
        user, profile = person
        project_a, issue_a = somewhere_to_work(user, profile.workspace, name="Fix the login")
        _, issue_b = somewhere_to_work(user, profile.workspace, name="Plan the launch")
        log(profile, issue_a, utc_at(2026, 3, 2, 8), 3600)
        log(profile, issue_b, utc_at(2026, 3, 2, 9), 1800)

        by_project = ask_between(user, profile, "2026-03-02", "2026-03-02", project=project_a.id).json()
        by_search = ask_between(user, profile, "2026-03-02", "2026-03-02", q="launch").json()

        assert [row["issue_name"] for row in hours_in(by_project)] == ["Fix the login"]
        assert [row["issue_name"] for row in hours_in(by_search)] == ["Plan the launch"]

    def test_a_month_still_says_which_days_it_covered(self, person):
        """Asked by year and month, the answer names the month's days and its own state, as before."""
        user, profile = person
        _, issue = somewhere_to_work(user, profile.workspace)
        log(profile, issue, utc_at(2026, 3, 2, 8), 3600)
        rebuild_period(profile, *MARCH)

        body = ask(user, profile).json()

        assert (body["start"], body["end"]) == ("2026-03-01", "2026-03-31")
        assert (body["year"], body["month"]) == MARCH
        assert body["period_state"] == HrPeriod.State.OPEN
        assert len(body["months"]) == 1

    def test_a_colleague_cannot_read_somebody_else_s_stretch(self, person):
        _, profile = person
        colleague = new_user()
        employ(profile.workspace, colleague)

        assert ask_between(colleague, profile, "2026-03-01", "2026-03-02").status_code == 404


class TestABadStretchDoesNotBreakIt:
    def test_a_stretch_given_backwards_is_turned_round(self, person):
        user, profile = person
        body = ask_between(user, profile, "2026-03-10", "2026-03-01").json()
        assert (body["start"], body["end"]) == ("2026-03-01", "2026-03-10")

    def test_a_stretch_longer_than_a_year_is_cut_to_one(self, person):
        user, profile = person
        body = ask_between(user, profile, "2024-01-01", "2026-12-31").json()
        assert (body["start"], body["end"]) == ("2024-01-01", "2024-12-31")
        assert len(body["months"]) == 12

    @pytest.mark.parametrize(
        ("start", "end"),
        [
            ("2026-03-03", "garbage"),
            ("2026-03-03", ""),
            ("2026-02-30", "2026-03-03"),
            ("0001-01-01", "2026-03-03"),
            ("2026-03-03", "9999-12-31"),
            ("';%20drop%20table%20--", "2026-03-03"),
        ],
    )
    def test_an_end_that_is_not_a_date_falls_back_to_the_month(self, person, start, end):
        """A typo in either end shows the month asked about rather than nothing, or an error."""
        user, profile = person
        response = client_for(user).get(f"{URL}?profile_id={profile.id}&year=2026&month=3&start={start}&end={end}")

        assert response.status_code == 200
        assert (response.json()["start"], response.json()["end"]) == ("2026-03-01", "2026-03-31")
