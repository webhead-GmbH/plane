# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Template tags for the instance's own branding, available in every template without `{% load %}`.

Emails are rendered by Celery tasks, which have no request, so a template cannot ask where the app lives. The
logo they show is served by the web app (`apps/web/public/brand/`), so its address is the app's own URL from
the environment, the same one the links in these emails are built from.
"""

# Python imports
import os

# Django imports
from django import template

register = template.Library()

# What the emails call the instance, and who sends them.
BRAND_NAME = "webhead"
BRAND_LEGAL_LINE = "webhead GmbH · Kärntner Ring 10/13, 1010 Wien"

LOGOS = {
    # white lettering, for the black header most emails have
    "on_dark": "webhead-logo-on-dark.png",
    # dark lettering, for a light page
    "on_light": "webhead-logo-on-light.png",
}


def _app_url():
    return (os.environ.get("WEB_URL") or os.environ.get("APP_BASE_URL") or "").rstrip("/")


@register.simple_tag
def brand_logo(variant="on_dark"):
    """The address of the webhead logo for a dark or a light background."""
    return f"{_app_url()}/brand/{LOGOS.get(variant, LOGOS['on_dark'])}"


@register.simple_tag
def brand_name():
    return BRAND_NAME


@register.simple_tag
def brand_legal_line():
    return BRAND_LEGAL_LINE
