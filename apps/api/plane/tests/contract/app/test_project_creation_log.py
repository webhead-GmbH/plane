# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Who made which project, when and how: written by every way of making one, read by the workspace's administrators.

The log keeps what the project was called when it was made and who made it, so the answer survives a rename, a
deletion and the person leaving. A project the CRM made is made as a Plane user who did not make it; its row says CRM.
"""

# Python imports
from unittest import mock
from uuid import uuid4

# Third-party imports
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

# Module imports
from plane.db.models import Project, ProjectCreationLog, User, Workspace, WorkspaceMember

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture(autouse=True)
def _no_deferred_tasks():
    """The project views hand work to Celery and ask for the app's address: neither is what is tested."""
    with (
        mock.patch("plane.app.views.project.base.model_activity"),
        mock.patch("plane.app.views.project.base.base_host", return_value="http://testserver"),
    ):
        yield


def url(workspace):
    return f"/api/workspaces/{workspace.slug}/project-creation-log/"


def member_of(workspace, role=15, name="Mia"):
    unique = uuid4().hex[:8]
    person = User.objects.create(
        email=f"{name.lower()}-{unique}@example.test", username=f"{name}_{unique}", first_name=name
    )
    WorkspaceMember.objects.create(workspace=workspace, member=person, role=role)
    client = APIClient()
    client.force_authenticate(user=person)
    return person, client


class TestEveryWayOfMakingAProject:
    def test_the_web_app_logs_who_made_it_and_how(self, session_client, workspace, create_user):
        before = timezone.now()

        response = session_client.post(
            f"/api/workspaces/{workspace.slug}/projects/", {"name": "Relaunch", "identifier": "REL"}, format="json"
        )

        assert response.status_code == 201, response.content
        (row,) = ProjectCreationLog.objects.filter(workspace=workspace)
        assert str(row.project_id) == response.json()["id"]
        assert (row.project_name, row.project_identifier) == ("Relaunch", "REL")
        assert row.created_by == create_user and row.created_by_name == (create_user.display_name or create_user.email)
        assert row.source == "web"
        assert before <= row.created_at <= timezone.now()

    def test_the_public_api_says_api(self, api_key_client, workspace, create_user):
        response = api_key_client.post(
            f"/api/v1/workspaces/{workspace.slug}/projects/",
            {"name": "From a script", "identifier": "SCR"},
            format="json",
        )

        assert response.status_code == 201, response.content
        row = ProjectCreationLog.objects.get(workspace=workspace)
        assert row.source == "api" and row.created_by == create_user and row.project_name == "From a script"

    def test_a_project_made_by_the_system_says_system_and_nobody_made_it(self, workspace):
        Project.objects.create(name="Seeded", identifier="SEED", workspace=workspace)

        row = ProjectCreationLog.objects.get(workspace=workspace)
        assert row.source == "system" and row.created_by is None and row.created_by_name == ""

    def test_saving_a_project_again_does_not_log_it_again(self, workspace):
        project = Project.objects.create(name="Once", identifier="ONC", workspace=workspace)
        project.name = "Renamed"
        project.save()

        assert ProjectCreationLog.objects.filter(workspace=workspace).count() == 1

    def test_a_failure_to_write_the_log_does_not_stop_the_project(self, workspace):
        with mock.patch(
            "plane.db.signals.project_log.ProjectCreationLog.objects.create", side_effect=RuntimeError("no")
        ):
            project = Project.objects.create(name="Still made", identifier="STL", workspace=workspace)

        assert Project.objects.filter(pk=project.pk).exists()
        assert not ProjectCreationLog.objects.filter(workspace=workspace).exists()


class TestTheAnswerOutlivesTheProject:
    def test_a_renamed_project_keeps_the_name_it_was_made_with(self, session_client, workspace):
        project = Project.objects.create(name="Old name", identifier="OLD", workspace=workspace)
        project.name = "New name"
        project.save()

        (row,) = session_client.get(url(workspace)).json()["results"]

        assert row["project_name"] == "Old name" and row["project_id"] == str(project.id)

    def test_a_deleted_project_is_still_there_without_a_link(self, session_client, workspace):
        project = Project.objects.create(name="Gone", identifier="GON", workspace=workspace)
        project.delete()

        (row,) = session_client.get(url(workspace)).json()["results"]

        assert row["project_name"] == "Gone" and row["project_id"] is None

    def test_a_person_who_has_left_is_still_named(self, session_client, workspace):
        person, _ = member_of(workspace, name="Lena")
        project = Project.objects.create(name="Lena's", identifier="LEN", workspace=workspace)
        ProjectCreationLog.objects.filter(project=project).update(created_by=person, created_by_name="Lena")
        person.delete()

        (row,) = session_client.get(url(workspace)).json()["results"]

        assert row["created_by"] is None and row["created_by_name"] == "Lena"


class TestReadingIt:
    def test_newest_first_with_a_count_and_paging(self, session_client, workspace):
        for number in range(3):
            Project.objects.create(name=f"P{number}", identifier=f"P{number}", workspace=workspace)

        first = session_client.get(url(workspace) + "?limit=2").json()
        rest = session_client.get(url(workspace) + "?limit=2&offset=2").json()

        assert first["count"] == 3 and [r["project_name"] for r in first["results"]] == ["P2", "P1"]
        assert first["next_offset"] == 2
        assert [r["project_name"] for r in rest["results"]] == ["P0"] and rest["next_offset"] is None

    def test_a_silly_page_size_is_a_page_not_an_error(self, session_client, workspace):
        assert session_client.get(url(workspace) + "?limit=banana&offset=-4").status_code == 200

    def test_only_the_workspaces_administrators_may_read_it(self, workspace):
        _, client = member_of(workspace, role=15)

        assert client.get(url(workspace)).status_code == 403

    def test_a_guest_and_a_stranger_may_not_either(self, workspace):
        _, guest = member_of(workspace, role=5)
        stranger = APIClient()
        stranger.force_authenticate(user=User.objects.create(email="s@example.test", username=f"s_{uuid4().hex[:6]}"))

        assert guest.get(url(workspace)).status_code == 403
        assert stranger.get(url(workspace)).status_code == 403

    def test_another_workspaces_projects_are_not_in_it(self, session_client, workspace, create_user):
        other = Workspace.objects.create(name="Other", owner=create_user, slug="other-place")
        Project.objects.create(name="Elsewhere", identifier="ELS", workspace=other)
        Project.objects.create(name="Here", identifier="HER", workspace=workspace)

        names = [r["project_name"] for r in session_client.get(url(workspace)).json()["results"]]

        assert names == ["Here"]
