# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Write down who made each project, in every way one can be made."""

# Python imports
import logging

# Django imports
from django.db.models.signals import post_save
from django.dispatch import receiver

# Third party imports
from crum import get_current_user

# Module imports
from plane.db.models import Project, ProjectCreationLog
from plane.utils.project_origin import project_source

logger = logging.getLogger("plane.audit")


@receiver(post_save, sender=Project)
def project_made(sender, instance, created, raw=False, **kwargs):
    """A project saved for the first time gets a row in the log, in the same transaction.

    Same transaction on purpose: a project whose creation is rolled back must not be in a log that says it was
    made. A failure to write the row is not allowed to stop the project being made, so it is logged and the
    project goes on.
    """
    if not created or raw:
        return
    user = get_current_user()
    user = user if user is not None and getattr(user, "is_authenticated", False) else None
    source = project_source()
    name = (getattr(user, "display_name", "") or getattr(user, "email", "") or "") if user else ""
    try:
        ProjectCreationLog.objects.create(
            workspace_id=instance.workspace_id,
            project=instance,
            project_name=instance.name,
            project_identifier=instance.identifier or "",
            created_by=user,
            created_by_name=name,
            source=source,
        )
    except Exception:
        logger.exception("Could not record the creation of project %s", instance.pk)
        return
    logger.info(
        "project created id=%s name=%r identifier=%s workspace=%s by=%s source=%s",
        instance.pk,
        instance.name,
        instance.identifier,
        instance.workspace_id,
        user.pk if user else None,
        source,
    )
