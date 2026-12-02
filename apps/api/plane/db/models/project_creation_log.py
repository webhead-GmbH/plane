# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import uuid

# Django imports
from django.conf import settings
from django.db import models
from django.utils import timezone


class ProjectCreationLog(models.Model):
    """Who made which project, when, and how.

    A project row says when it was made and, as `created_by`, who by, but only for as long as the project and the
    person exist and only as what they are called now. This keeps what it was called when it was made and who made
    it, whether the project is later renamed, deleted or archived and whether the person later leaves, so that
    "who created that project?" still has an answer.

    One row per project, written by a signal when the project is first saved, so every way of making one (the web
    app, the public API, the CRM, a seed) is in it. `source` says which: a project the CRM made is made *as* a
    person Plane acts as for it, and that person did not make it.
    """

    class Source(models.TextChoices):
        WEB = "web", "Web app"
        API = "api", "API"
        CRM = "crm", "CRM"
        SYSTEM = "system", "System"
        # The projects that were already there when the log was started: who made them is known, how is not.
        UNKNOWN = "unknown", "Before the log"

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="project_creation_logs")
    # Kept as a reference too, but null once the project is gone for good; the name and identifier below remain.
    project = models.ForeignKey("db.Project", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    project_name = models.CharField(max_length=255)
    project_identifier = models.CharField(max_length=255, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # What the person was called at the time, for when they have since been deleted.
    created_by_name = models.CharField(max_length=255, blank=True, default="")
    source = models.CharField(max_length=16, choices=Source.choices, default=Source.WEB)

    class Meta:
        db_table = "project_creation_logs"
        verbose_name = "Project creation log"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["workspace", "-created_at"], name="project_log_workspace_when")]

    def __str__(self):
        return f"{self.project_name} ({self.source}) {self.created_at:%Y-%m-%d %H:%M}"
