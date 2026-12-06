# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""How HR records are presented over the API.

Two things run through all of these. Scope fields — the workspace, and the person
a record belongs to — are always read-only and supplied by the view, so a payload
can never move a record to somebody else. And durations go out as minutes exactly
as they are stored, with formatting left to whatever is displaying them; a
serializer that helpfully converted to hours would be the second place the
conversion lives, and the two would eventually disagree.
"""

# Third-party imports
from rest_framework import serializers

# Module imports
from plane.hr.models import (
    HrAbsence,
    HrAbsenceType,
    HrAttendanceDay,
    HrContract,
    HrEmploymentProfile,
    HrHoliday,
    HrHolidayCalendar,
    HrLeaveAdjustment,
    HrLeaveEntitlement,
    HrPeriod,
    HrPeriodDay,
    HrTimeEntry,
    HrWorkSchedule,
)
from plane.hr.api.serializers.base import HrBaseSerializer
from plane.hr.services.leave import taken_between
from plane.hr.utils.crm_link import crm_link_for


class HrEmploymentProfileSerializer(HrBaseSerializer):
    member_display_name = serializers.CharField(source="member.display_name", read_only=True)
    member_email = serializers.EmailField(source="member.email", read_only=True)
    member_avatar_url = serializers.CharField(source="member.avatar_url", read_only=True)

    # Which CRM staff account this person's hours are pushed to, and how that was
    # arrived at. The id lives on the workspace membership rather than here, so it
    # is read through rather than stored twice.
    crm_staff_id = serializers.SerializerMethodField()
    crm_link = serializers.SerializerMethodField()

    def validate(self, data):
        # Agreeing to months is something only somebody who looks after the team does,
        # so the right to agree to one's own cannot exist without that. Taking the
        # manager flag away takes it with it, rather than leaving it to come back to
        # life the next time the flag is given.
        is_manager = data.get("is_hr_manager", self.instance.is_hr_manager if self.instance else False)
        if not is_manager:
            if data.get("can_approve_own_month"):
                raise serializers.ValidationError(
                    {"can_approve_own_month": ["Only somebody who looks after the team can agree to months."]}
                )
            if "is_hr_manager" in data:
                data["can_approve_own_month"] = False
        return data

    def get_crm_staff_id(self, profile):
        return crm_link_for(profile).get("staff_id")

    def get_crm_link(self, profile):
        """How the person reaches the CRM: "set", "email", or "none".

        Worth saying out loud because the three behave differently when something
        changes. A set id keeps working; a match by email breaks the day somebody
        changes their address in one system and not the other; and none means the
        hours never become a CRM timer at all. Only the first is a decision anyone
        made.
        """
        return crm_link_for(profile).get("origin")

    class Meta:
        model = HrEmploymentProfile
        fields = [
            "id",
            "member",
            "member_display_name",
            "member_email",
            "member_avatar_url",
            "timezone",
            "holiday_calendar",
            "hire_date",
            "exit_date",
            "is_hr_manager",
            "can_approve_own_month",
            "is_active",
            "crm_staff_id",
            "crm_link",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["workspace", "created_at", "updated_at"]


class HrContractSerializer(HrBaseSerializer):
    class Meta:
        model = HrContract
        fields = [
            "id",
            "profile",
            "valid_from",
            "valid_to",
            "arrangement",
            "legal_form",
            "records_target_hours",
            "records_attendance",
            "records_leave_account",
            "weekly_minutes",
            "agreed_scope_minutes",
            "shortfall_handling",
            "note",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["workspace", "profile", "created_at", "updated_at"]

    def validate(self, data):
        valid_from = data.get("valid_from", getattr(self.instance, "valid_from", None))
        valid_to = data.get("valid_to", getattr(self.instance, "valid_to", None))
        if valid_to and valid_from and valid_to < valid_from:
            raise serializers.ValidationError({"valid_to": "The end cannot fall before the start."})

        profile = self.context.get("profile") or getattr(self.instance, "profile", None)
        if profile is not None and valid_from is not None:
            overlapping = HrContract.objects.filter(profile=profile).exclude(pk=getattr(self.instance, "pk", None))
            for other in overlapping:
                if other.valid_to is not None and other.valid_to < valid_from:
                    continue
                if valid_to is not None and valid_to < other.valid_from:
                    continue
                raise serializers.ValidationError(
                    {
                        "valid_from": (
                            "This overlaps a contract already recorded for this person. "
                            "End the previous one first, so each day has exactly one set of terms."
                        )
                    }
                )
        return data


class HrWorkScheduleSerializer(HrBaseSerializer):
    weekly_minutes = serializers.IntegerField(read_only=True)

    class Meta:
        model = HrWorkSchedule
        fields = [
            "id",
            "profile",
            "name",
            "valid_from",
            "valid_to",
            "monday_minutes",
            "tuesday_minutes",
            "wednesday_minutes",
            "thursday_minutes",
            "friday_minutes",
            "saturday_minutes",
            "sunday_minutes",
            "is_flexible",
            "notional_daily_minutes",
            "weekly_minutes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["workspace", "created_at", "updated_at"]


class HrHolidayCalendarSerializer(HrBaseSerializer):
    class Meta:
        model = HrHolidayCalendar
        fields = [
            "id",
            "name",
            "country_code",
            "region_code",
            "is_default",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["workspace", "created_at", "updated_at"]


class HrHolidaySerializer(HrBaseSerializer):
    class Meta:
        model = HrHoliday
        fields = [
            "id",
            "calendar",
            "date",
            "name_de",
            "name_en",
            "day_fraction",
            "is_statutory",
        ]
        read_only_fields = ["workspace"]


class HrAbsenceTypeSerializer(HrBaseSerializer):
    # How many absences, agreed or waiting, are filed under this reason: what a change
    # to its arithmetic reaches, said before it is made. Only where the list counted
    # them (the reasons endpoint does); None elsewhere rather than a guess.
    in_use = serializers.SerializerMethodField()

    def get_in_use(self, row):
        return getattr(row, "in_use", None)

    def validate_code(self, value):
        """A code nobody else has, ignoring case: imports match reasons by code that way."""
        code = (value or "").strip()
        if not code:
            raise serializers.ValidationError("A reason needs a code.")
        clash = HrAbsenceType.objects.filter(code__iexact=code)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("Another reason already has this code.")
        return code

    class Meta:
        model = HrAbsenceType
        fields = [
            "id",
            "code",
            "name_de",
            "name_en",
            "credits_actual",
            "consumes_leave_entitlement",
            "consumes_balance",
            "is_paid",
            "requires_approval",
            "requires_document",
            "max_consecutive_days",
            "colour",
            "is_active",
            "in_use",
        ]
        read_only_fields = ["workspace"]


class HrAbsenceSerializer(HrBaseSerializer):
    absence_type_code = serializers.CharField(source="absence_type.code", read_only=True)
    # Both names, so the screen can show the reader's. Flattening only the German
    # one here is why an English list said "Urlaub": the choice of language was
    # being made in the serializer, where nothing knows who is reading.
    absence_type_name = serializers.CharField(source="absence_type.name_de", read_only=True)
    absence_type_name_en = serializers.CharField(source="absence_type.name_en", read_only=True)

    class Meta:
        model = HrAbsence
        fields = [
            "id",
            "profile",
            "absence_type",
            "absence_type_code",
            "absence_type_name",
            "absence_type_name_en",
            "start_date",
            "end_date",
            "granularity",
            "start_half",
            "end_half",
            "minutes_per_day",
            "total_minutes",
            "state",
            "approved_by",
            "approved_at",
            "reason",
            "rejection_reason",
            "locked_period",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "workspace",
            "profile",
            "total_minutes",
            # Whether an absence has been agreed to is not a field on a form. It is
            # settled by the decision endpoint, which refuses to let anybody decide
            # on their own — including a manager. Leaving it writable here made
            # that refusal avoidable by editing the row instead of deciding on it,
            # and an absence could reach "approved" with nobody named as having
            # approved it.
            "state",
            "approved_by",
            "approved_at",
            "rejection_reason",
            "locked_period",
            "created_at",
            "updated_at",
        ]

    def validate(self, data):
        start = data.get("start_date", getattr(self.instance, "start_date", None))
        end = data.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "The end cannot fall before the start."})
        granularity = data.get("granularity", getattr(self.instance, "granularity", None))
        minutes = data.get("minutes_per_day", getattr(self.instance, "minutes_per_day", None))
        if granularity == HrAbsence.Granularity.HOURS and not minutes:
            raise serializers.ValidationError({"minutes_per_day": "Say how many minutes a day this absence covers."})
        return data


class HrTeamAbsenceSerializer(serializers.ModelSerializer):
    """What colleagues may see of each other's absence: that it happened, not why.

    Deliberately its own serializer rather than a filtered version of the full one.
    An absence type can imply a medical reason, so this carries the dates and the
    person and nothing else — and being a separate class means a field added to the
    full serializer later cannot silently appear here.
    """

    member_display_name = serializers.CharField(source="profile.member.display_name", read_only=True)

    class Meta:
        model = HrAbsence
        fields = ["id", "profile", "member_display_name", "start_date", "end_date", "granularity"]
        read_only_fields = fields


class HrTimeEntrySerializer(HrBaseSerializer):
    class Meta:
        model = HrTimeEntry
        fields = [
            "id",
            "profile",
            "entry_date",
            "minutes",
            "category",
            "source",
            "project",
            "import_batch",
            "locked_period",
            "note",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "workspace",
            "profile",
            "source",
            "import_batch",
            "locked_period",
            "created_at",
            "updated_at",
        ]

    def validate_minutes(self, value):
        if value == 0:
            raise serializers.ValidationError("An entry of no time is not a record of anything.")
        if abs(value) > 1440:
            raise serializers.ValidationError("A single day cannot hold more than 24 hours.")
        return value


class HrAttendanceDaySerializer(HrBaseSerializer):
    # Whoever is recording their own day does not state their own zone — the view
    # takes it from them. It stays writable because an import may need to say a day
    # was worked somewhere else, and that cannot be inferred afterwards.
    local_timezone = serializers.CharField(max_length=64, required=False)

    class Meta:
        model = HrAttendanceDay
        fields = [
            "id",
            "profile",
            "work_date",
            "started_at_local",
            "ended_at_local",
            "local_timezone",
            "break_minutes",
            "crosses_midnight",
            "work_location",
            "net_minutes",
            "recording_method",
            "note",
            "locked_period",
        ]
        read_only_fields = ["workspace", "profile", "net_minutes", "locked_period"]


class HrLeaveAdjustmentSerializer(HrBaseSerializer):
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = HrLeaveAdjustment
        fields = ["id", "minutes", "reason", "created_at", "created_by_name"]
        read_only_fields = fields

    def get_created_by_name(self, obj):
        user = obj.created_by
        return (user.display_name or user.email) if user else ""


class HrLeaveEntitlementSerializer(HrBaseSerializer):
    """A leave year, with what has been taken out of it and what is left.

    Pass the person as ``context["profile"]`` when writing, so a year laid over
    another one is refused here rather than charging leave to the wrong year.
    """

    granted_minutes = serializers.IntegerField(read_only=True)
    taken_minutes = serializers.SerializerMethodField()
    remaining_minutes = serializers.SerializerMethodField()
    adjustments = HrLeaveAdjustmentSerializer(many=True, read_only=True)

    class Meta:
        model = HrLeaveEntitlement
        fields = [
            "id",
            "profile",
            "leave_year_start",
            "leave_year_end",
            "entitlement_minutes",
            "carryover_minutes",
            "adjustment_minutes",
            "granted_minutes",
            "taken_minutes",
            "remaining_minutes",
            "adjustments",
            "expires_on",
            "basis_note",
            "is_final",
        ]
        # The adjustments add up to adjustment_minutes; it moves only with them.
        read_only_fields = ["workspace", "profile", "adjustment_minutes"]

    def _taken(self, obj):
        # Asked twice per row (taken, then remaining), and each asking reads a year of absences.
        taken = self.context.setdefault("_leave_taken", {})
        if obj.pk not in taken:
            taken[obj.pk] = taken_between(obj.profile, obj.leave_year_start, obj.leave_year_end)
        return taken[obj.pk]

    def get_taken_minutes(self, obj):
        return self._taken(obj)

    def get_remaining_minutes(self, obj):
        # Signed: somebody allowed leave in advance is over, and that is worth seeing.
        return obj.granted_minutes - self._taken(obj)

    def validate(self, data):
        start = data.get("leave_year_start", getattr(self.instance, "leave_year_start", None))
        end = data.get("leave_year_end", getattr(self.instance, "leave_year_end", None))
        if start and end and end <= start:
            raise serializers.ValidationError({"leave_year_end": "The leave year must end after it starts."})
        profile = self.context.get("profile")
        if profile is not None and start and end:
            # Any overlap, not just the same first day: the later year would win where
            # they overlap and charge leave to a year nobody meant to open.
            overlapping = HrLeaveEntitlement.objects.filter(
                profile_id=profile.id, leave_year_start__lte=end, leave_year_end__gte=start
            )
            if self.instance is not None:
                overlapping = overlapping.exclude(pk=self.instance.pk)
            if overlapping.exists():
                raise serializers.ValidationError(
                    {"leave_year_start": "There is already a leave year covering these dates."}
                )
        return data


class HrPeriodDaySerializer(HrBaseSerializer):
    class Meta:
        model = HrPeriodDay
        fields = [
            "id",
            "work_date",
            "target_minutes",
            "project_minutes",
            "non_project_minutes",
            "attendance_minutes",
            "absence_minutes",
            "holiday_minutes",
            "actual_minutes",
            "balance_minutes",
            "day_kind",
            "needs_review",
            "note",
            "last_rebuilt_at",
        ]
        read_only_fields = fields


class HrPeriodSerializer(HrBaseSerializer):
    member_display_name = serializers.CharField(source="profile.member.display_name", read_only=True)
    returned_by_name = serializers.CharField(source="returned_by.display_name", read_only=True, default="")

    class Meta:
        model = HrPeriod
        fields = [
            "id",
            "profile",
            "member_display_name",
            "period_start",
            "period_end",
            "state",
            "target_minutes",
            "actual_minutes",
            "balance_minutes",
            "opening_balance_minutes",
            "closing_balance_minutes",
            "project_minutes",
            "non_project_minutes",
            "attendance_minutes",
            "absence_minutes",
            "holiday_minutes",
            "leave_consumed_minutes",
            "balance_consumed_minutes",
            "overtime_minutes",
            "computation_version",
            "submitted_at",
            "approved_at",
            "locked_at",
            "reopened_at",
            "reopen_reason",
            "returned_at",
            "returned_by_name",
            "return_reason",
        ]
        read_only_fields = fields
