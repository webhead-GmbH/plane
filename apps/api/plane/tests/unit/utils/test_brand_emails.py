# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The emails this instance sends carry webhead's name, logo and legal line, and nobody else's addresses.

Rendered with a context that has only what each template asks for by name, so a template that breaks (a tag
that is not registered, a variable it cannot do without) fails here and not in somebody's inbox.
"""

# Python imports
import re
from pathlib import Path

# Third-party imports
import pytest

# Django imports
from django.template.loader import render_to_string

# apps/api/templates, found from this file: the working directory is not always the API's
TEMPLATE_ROOT = Path(__file__).resolve().parents[4] / "templates"
TEMPLATES = sorted(path.relative_to(TEMPLATE_ROOT).as_posix() for path in (TEMPLATE_ROOT / "emails").rglob("*.html"))

CONTEXT = {
    "first_name": "Ada",
    "inviter_first_name": "Ada",
    "project_name": "Website",
    "workspace_name": "Studio",
    "invitation_url": "https://app.example.test/invite/1",
    "forgot_password_url": "https://app.example.test/reset/1",
    "profile_url": "https://app.example.test/profile",
    "login_url": "https://app.example.test/",
    "webhook_url": "https://app.example.test/webhooks/1",
    "message": "The webhook was deactivated.",
    "email": "ada@example.test",
    "code": "abc-def-ghi",
}

# Addresses that belong to the Plane project, which an instance run by somebody else must not send people to.
UPSTREAM_ADDRESSES = ("plane.so", "planepowers", "makeplane", "plane.sh", "forum.plane")


@pytest.fixture(autouse=True)
def the_apps_address(monkeypatch):
    monkeypatch.setenv("WEB_URL", "https://app.example.test")


@pytest.mark.unit
class TestEmailsAreWebheads:
    def test_there_are_templates_to_check(self):
        assert len(TEMPLATES) >= 12

    @pytest.mark.parametrize("template", TEMPLATES)
    def test_it_renders_with_the_logo_of_the_instance_and_no_upstream_addresses(self, template):
        html = render_to_string(template, CONTEXT)

        assert not [name for name in UPSTREAM_ADDRESSES if name in html], template
        # The word as a name: addresses and the digest's icon files (hosted by the upstream project) are not the name.
        prose = re.sub(r"https?://\S+", "", html)
        assert not re.search(r"\bPlane\b", prose), template

    @pytest.mark.parametrize("template", [t for t in TEMPLATES if t != "emails/test_email.html"])
    def test_it_shows_the_instance_logo_from_the_apps_own_address_and_says_who_sends_it(self, template):
        html = render_to_string(template, CONTEXT)

        assert re.search(r'src="https://app\.example\.test/brand/webhead-logo-on-(dark|light)\.png"', html) or (
            template == "emails/notifications/issue-updates.html"
        ), template
        assert "webhead GmbH" in html, template

    def test_the_digest_shows_the_light_logo_and_the_dark_header_ones_the_white_lettering(self):
        assert "webhead-logo-on-light.png" in render_to_string("emails/notifications/issue-updates.html", CONTEXT)
        assert "webhead-logo-on-dark.png" in render_to_string("emails/auth/magic_signin.html", CONTEXT)

    def test_the_variables_the_tasks_pass_reach_the_page(self):
        html = render_to_string("emails/invitations/project_invitation.html", CONTEXT)
        assert "Ada has invited you to join the" in html and "Website" in html
        assert html.count("https://app.example.test/invite/1") >= 2

        assert "abc-def-ghi" in render_to_string("emails/auth/magic_signin.html", CONTEXT)
        assert "The webhook was deactivated." in render_to_string(
            "emails/notifications/webhook-deactivate.html", CONTEXT
        )
        assert "https://app.example.test/profile" in render_to_string("emails/user/user_activation.html", CONTEXT)
        assert "https://app.example.test/" in render_to_string("emails/user/user_deactivation.html", CONTEXT)
        assert "ada@example.test" in render_to_string("emails/user/email_updated.html", CONTEXT)

    def test_a_missing_address_does_not_break_the_page(self, monkeypatch):
        monkeypatch.delenv("WEB_URL", raising=False)
        monkeypatch.delenv("APP_BASE_URL", raising=False)

        assert "/brand/webhead-logo-on-dark.png" in render_to_string("emails/auth/magic_signin.html", CONTEXT)
