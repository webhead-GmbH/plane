# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A project's work items open grouped by state: the new default, and migration 0134 for rows already saved."""

from importlib import import_module

import pytest
from django.apps import apps as django_apps

from plane.db.models import Project, ProjectMember, ProjectUserProperty

migration = import_module("plane.db.migrations.0134_project_lists_group_by_state")
group_project_lists_by_state = migration.group_project_lists_by_state
needs_state_grouping = migration.needs_state_grouping


def _project(workspace, user, identifier):
    return Project.objects.create(
        name=f"Project {identifier}", identifier=identifier, workspace=workspace, created_by=user
    )


def _saved(workspace, user, identifier, display_filters):
    """A person's saved display filters for a fresh project, as if saved before this change."""
    return ProjectUserProperty.objects.create(
        project=_project(workspace, user, identifier),
        user=user,
        workspace=workspace,
        display_filters=display_filters,
    )


@pytest.mark.unit
class TestNeedsStateGrouping:
    def test_ungrouped_with_a_null(self):
        assert needs_state_grouping({"layout": "list", "group_by": None}) is True

    def test_ungrouped_without_the_key(self):
        assert needs_state_grouping({"layout": "list"}) is True

    def test_a_grouping_of_its_own_is_kept(self):
        assert needs_state_grouping({"layout": "list", "group_by": "priority"}) is False

    def test_already_sub_grouped_by_state(self):
        assert needs_state_grouping({"layout": "kanban", "group_by": None, "sub_group_by": "state"}) is False

    def test_not_a_dict(self):
        assert needs_state_grouping(None) is False
        assert needs_state_grouping([]) is False


@pytest.mark.unit
@pytest.mark.django_db
class TestGroupedByStateByDefault:
    def test_a_new_member_sees_the_list_grouped_by_state(self, workspace, create_user):
        project = _project(workspace, create_user, "NEW")
        ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)

        saved = ProjectUserProperty.objects.get(project=project, user=create_user)
        assert saved.display_filters["group_by"] == "state"
        assert saved.display_filters["layout"] == "list"


@pytest.mark.unit
@pytest.mark.django_db
class TestMigrationGroupsSavedListsByState:
    def test_rows_that_never_chose_a_grouping(self, workspace, create_user):
        null = _saved(workspace, create_user, "NUL", {"layout": "list", "group_by": None, "order_by": "-created_at"})
        missing = _saved(workspace, create_user, "MIS", {"layout": "spreadsheet", "order_by": "sort_order"})

        group_project_lists_by_state(django_apps, None)

        null.refresh_from_db()
        missing.refresh_from_db()
        # grouped by state, everything else as it was
        assert null.display_filters == {"layout": "list", "group_by": "state", "order_by": "-created_at"}
        assert missing.display_filters == {"layout": "spreadsheet", "order_by": "sort_order", "group_by": "state"}

    def test_rows_with_a_grouping_of_their_own_are_left_alone(self, workspace, create_user):
        priority = _saved(workspace, create_user, "PRI", {"layout": "list", "group_by": "priority"})
        sub_state = _saved(
            workspace, create_user, "SUB", {"layout": "kanban", "group_by": None, "sub_group_by": "state"}
        )

        group_project_lists_by_state(django_apps, None)

        priority.refresh_from_db()
        sub_state.refresh_from_db()
        assert priority.display_filters == {"layout": "list", "group_by": "priority"}
        assert sub_state.display_filters == {"layout": "kanban", "group_by": None, "sub_group_by": "state"}

    def test_running_it_twice_changes_nothing_more(self, workspace, create_user):
        row = _saved(workspace, create_user, "TWI", {"layout": "list", "group_by": None})

        group_project_lists_by_state(django_apps, None)
        group_project_lists_by_state(django_apps, None)

        row.refresh_from_db()
        assert row.display_filters == {"layout": "list", "group_by": "state"}
