# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""How a project came to be made: from the web app, the public API, the CRM, or by the system itself.

Nothing on a project row says so, and the person it is made as is not always the person who made it (the CRM
makes projects as a Plane user it acts for). The code that makes one for somebody else says so explicitly with
`creating_project_from`; everything else is told apart by the request it happens in.
"""

# Python imports
from contextlib import contextmanager
from contextvars import ContextVar

# Third party imports
from crum import get_current_request

_explicit_source = ContextVar("project_creation_source", default=None)


@contextmanager
def creating_project_from(source):
    """Projects saved inside this block were made from `source` ("crm", say), whatever request they are in."""
    token = _explicit_source.set(source)
    try:
        yield
    finally:
        _explicit_source.reset(token)


def project_source():
    """ "crm", "api", "web" or "system" for a project being made now."""
    explicit = _explicit_source.get()
    if explicit:
        return explicit
    request = get_current_request()
    if request is None:
        # A task, a command, a seed: nobody asked for it through the app.
        return "system"
    return "api" if request.path.startswith("/api/v1/") else "web"
