# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import ProjectCreationLog

DEFAULT_LIMIT = 100
MAX_LIMIT = 500


class ProjectCreationLogEndpoint(BaseAPIView):
    """Who made which project in this workspace, newest first. For the workspace's administrators."""

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        try:
            limit = min(max(int(request.query_params.get("limit", DEFAULT_LIMIT)), 1), MAX_LIMIT)
            offset = max(int(request.query_params.get("offset", 0)), 0)
        except (TypeError, ValueError):
            limit, offset = DEFAULT_LIMIT, 0

        rows = ProjectCreationLog.objects.filter(workspace__slug=slug).select_related("project", "created_by")
        total = rows.count()
        page = rows[offset : offset + limit]

        results = []
        for row in page:
            project = row.project
            person = row.created_by
            results.append(
                {
                    "id": str(row.id),
                    "created_at": row.created_at,
                    "source": row.source,
                    # What it was called when it was made, because the project may have been renamed or deleted since.
                    "project_name": row.project_name,
                    "project_identifier": row.project_identifier,
                    "project_id": str(project.id) if project is not None and project.deleted_at is None else None,
                    "created_by": str(person.id) if person is not None else None,
                    "created_by_name": (person.display_name if person is not None else "") or row.created_by_name,
                }
            )
        return Response(
            {
                "count": total,
                "limit": limit,
                "offset": offset,
                "next_offset": offset + limit if offset + limit < total else None,
                "results": results,
            },
            status=status.HTTP_200_OK,
        )
