# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The leave page: one leave year of somebody's account, month by month, with the absences behind it."""

# Python imports
from datetime import date

# Django imports
from django.utils import timezone

# Third-party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.views.base import BaseAPIView
from plane.hr.api.serializers.records import HrEmploymentProfileSerializer, HrWorkScheduleSerializer
from plane.hr.models import HrContract, HrWorkSchedule
from plane.hr.permissions import SELF, hr_permission, readable_profile_or_none
from plane.hr.services.leave import year_view
from plane.hr.utils.calendar import hr_local_date
from plane.hr.utils.resolve import effective, effective_schedule


def _date_param(request, name):
    """A date from the query string, or None where it is missing or not one: a typo is not a server error."""
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


class HrLeaveEndpoint(BaseAPIView):
    """What the leave page shows.

    Open to whoever may read the person's month, and to nobody else: it is the same figures the
    month already shows, only cut finer. `year` is null where no leave account is kept for the
    person, or where one is kept but nobody has said yet what the year's entitlement is, and
    the page says so rather than showing a year of zeros.
    """

    @hr_permission(SELF)
    def get(self, request):
        requested = request.query_params.get("profile_id") or None
        profile = readable_profile_or_none(request, requested)
        if profile is None:
            if requested:
                return Response({"error": "No such person, or not yours to read."}, status=status.HTTP_404_NOT_FOUND)
            return Response(
                {"profile": None, "schedule": None, "years": [], "year": None, "months": [], "entries": []},
                status=status.HTTP_200_OK,
            )

        today = hr_local_date(timezone.now(), profile.timezone or getattr(profile.workspace, "timezone", "") or None)
        contract = effective(list(HrContract.objects.filter(profile_id=profile.id)), today)
        schedule = effective_schedule(
            list(HrWorkSchedule.objects.filter(profile_id=profile.id)),
            list(HrWorkSchedule.objects.filter(profile__isnull=True)),
            today,
        )

        # No contract is not a decision to keep no account (see the ledger), so only a contract that says no does.
        keeps_account = contract is None or contract.records_leave_account
        body = (
            year_view(profile, today, _date_param(request, "start"))
            if keeps_account
            else {"years": [], "year": None, "months": [], "entries": []}
        )

        return Response(
            {
                "profile": HrEmploymentProfileSerializer(profile).data,
                "schedule": HrWorkScheduleSerializer(schedule).data if schedule else None,
                **body,
            },
            status=status.HTTP_200_OK,
        )
