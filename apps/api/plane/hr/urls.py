# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""No workspace appears in any of these paths, deliberately.

Employment, hours and the monthly figures belong to the person and the company,
not to whichever workspace somebody was looking at when they opened the page.
Putting a workspace in the path would make it possible — and eventually likely —
for the answer to depend on which one, and the answer must never depend on which
one.
"""

from django.urls import path

from plane.hr.api.views import (
    HrAbsenceCalendarEndpoint,
    HrAbsenceDecisionEndpoint,
    HrAbsenceEndpoint,
    HrAbsenceTypeEndpoint,
    HrAttendanceDayEndpoint,
    HrCandidateEndpoint,
    HrContractEndpoint,
    HrEmploymentProfileEndpoint,
    HrEmployeeCrmResyncEndpoint,
    HrHolidayCalendarEndpoint,
    HrHolidayEndpoint,
    HrImportCommitEndpoint,
    HrImportEndpoint,
    HrImportUndoEndpoint,
    HrInvoiceAcceptVarianceEndpoint,
    HrInvoiceEndpoint,
    HrInvoiceReconcileEndpoint,
    HrLeaveAdjustmentEndpoint,
    HrLeaveEndpoint,
    HrLeaveEntitlementEndpoint,
    HrAccessEndpoint,
    HrMeEndpoint,
    HrMonthExportEndpoint,
    HrOpeningBalanceAcknowledgeEndpoint,
    HrOpeningBalanceEndpoint,
    HrOverviewEndpoint,
    HrPeriodApproveEndpoint,
    HrPeriodDaySettleEndpoint,
    HrPeriodDaysEndpoint,
    HrPeriodDetailEndpoint,
    HrPeriodExportEndpoint,
    HrPeriodListEndpoint,
    HrPeriodLockEndpoint,
    HrPeriodRecomputeEndpoint,
    HrPeriodReopenEndpoint,
    HrPeriodReturnEndpoint,
    HrPeriodSubmitEndpoint,
    HrRateCardEndpoint,
    HrSetupEndpoint,
    HrDefaultHolidayCalendarEndpoint,
    HrStandardAbsenceTypesEndpoint,
    HrHolidayExportEndpoint,
    HrStatementEndpoint,
    HrTimeEntryEndpoint,
    HrWorklogDetailEndpoint,
    HrWorkScheduleEndpoint,
)

urlpatterns = [
    # The person's own view, and the manager's month
    path("access/", HrAccessEndpoint.as_view(), name="hr-access"),
    path("me/", HrMeEndpoint.as_view(), name="hr-me"),
    path("overview/", HrOverviewEndpoint.as_view(), name="hr-overview"),
    path("setup/", HrSetupEndpoint.as_view(), name="hr-setup"),
    # Months
    path("periods/", HrPeriodListEndpoint.as_view(), name="hr-periods"),
    path("periods/<uuid:pk>/", HrPeriodDetailEndpoint.as_view(), name="hr-period-detail"),
    path("periods/<uuid:pk>/days/", HrPeriodDaysEndpoint.as_view(), name="hr-period-days"),
    path(
        "periods/<uuid:pk>/days/<uuid:day_id>/settle/",
        HrPeriodDaySettleEndpoint.as_view(),
        name="hr-period-day-settle",
    ),
    path("periods/<uuid:pk>/recompute/", HrPeriodRecomputeEndpoint.as_view(), name="hr-period-recompute"),
    path("periods/<uuid:pk>/submit/", HrPeriodSubmitEndpoint.as_view(), name="hr-period-submit"),
    path("periods/<uuid:pk>/approve/", HrPeriodApproveEndpoint.as_view(), name="hr-period-approve"),
    path("periods/<uuid:pk>/lock/", HrPeriodLockEndpoint.as_view(), name="hr-period-lock"),
    path("periods/<uuid:pk>/reopen/", HrPeriodReopenEndpoint.as_view(), name="hr-period-reopen"),
    path("periods/<uuid:pk>/return/", HrPeriodReturnEndpoint.as_view(), name="hr-period-return"),
    path("periods/<uuid:pk>/export/", HrPeriodExportEndpoint.as_view(), name="hr-period-export"),
    path("periods/<uuid:pk>/statement/", HrStatementEndpoint.as_view(), name="hr-period-statement"),
    # Old data in, finished months out
    path("export/", HrMonthExportEndpoint.as_view(), name="hr-month-export"),
    path("imports/", HrImportEndpoint.as_view(), name="hr-imports"),
    path("imports/<uuid:pk>/", HrImportEndpoint.as_view(), name="hr-import-detail"),
    path("imports/<uuid:pk>/commit/", HrImportCommitEndpoint.as_view(), name="hr-import-commit"),
    path("imports/<uuid:pk>/undo/", HrImportUndoEndpoint.as_view(), name="hr-import-undo"),
    # People and their terms
    path("candidates/", HrCandidateEndpoint.as_view(), name="hr-candidates"),
    path("employees/", HrEmploymentProfileEndpoint.as_view(), name="hr-employees"),
    path("employees/<uuid:pk>/", HrEmploymentProfileEndpoint.as_view(), name="hr-employee-detail"),
    path(
        "employees/<uuid:pk>/crm-resync/",
        HrEmployeeCrmResyncEndpoint.as_view(),
        name="hr-employee-crm-resync",
    ),
    path("employees/<uuid:profile_id>/contracts/", HrContractEndpoint.as_view(), name="hr-contracts"),
    path(
        "employees/<uuid:profile_id>/contracts/<uuid:pk>/",
        HrContractEndpoint.as_view(),
        name="hr-contract-detail",
    ),
    path("employees/<uuid:profile_id>/leave/", HrLeaveEntitlementEndpoint.as_view(), name="hr-leave"),
    path(
        "employees/<uuid:profile_id>/leave/<uuid:pk>/",
        HrLeaveEntitlementEndpoint.as_view(),
        name="hr-leave-detail",
    ),
    path(
        "employees/<uuid:profile_id>/leave/<uuid:pk>/adjustments/",
        HrLeaveAdjustmentEndpoint.as_view(),
        name="hr-leave-adjustments",
    ),
    path(
        "employees/<uuid:profile_id>/opening-balances/",
        HrOpeningBalanceEndpoint.as_view(),
        name="hr-opening-balances",
    ),
    path(
        "employees/<uuid:profile_id>/opening-balances/<uuid:pk>/",
        HrOpeningBalanceEndpoint.as_view(),
        name="hr-opening-balance-detail",
    ),
    path(
        "employees/<uuid:profile_id>/opening-balances/<uuid:pk>/agree/",
        HrOpeningBalanceAcknowledgeEndpoint.as_view(),
        name="hr-opening-balance-agree",
    ),
    # When people are expected to work, and when nobody does
    path("schedules/", HrWorkScheduleEndpoint.as_view(), name="hr-schedules"),
    path("schedules/<uuid:pk>/", HrWorkScheduleEndpoint.as_view(), name="hr-schedule-detail"),
    path("holiday-calendars/", HrHolidayCalendarEndpoint.as_view(), name="hr-holiday-calendars"),
    path(
        "holiday-calendars/default/",
        HrDefaultHolidayCalendarEndpoint.as_view(),
        name="hr-holiday-calendar-default",
    ),
    path(
        "holiday-calendars/<uuid:pk>/",
        HrHolidayCalendarEndpoint.as_view(),
        name="hr-holiday-calendar-detail",
    ),
    path("holidays/", HrHolidayEndpoint.as_view(), name="hr-holidays"),
    path("holidays/export/", HrHolidayExportEndpoint.as_view(), name="hr-holiday-export"),
    path("holidays/<uuid:pk>/", HrHolidayEndpoint.as_view(), name="hr-holiday-detail"),
    # Absence
    path("absence-types/", HrAbsenceTypeEndpoint.as_view(), name="hr-absence-types"),
    path(
        "absence-types/standard/",
        HrStandardAbsenceTypesEndpoint.as_view(),
        name="hr-absence-types-standard",
    ),
    path("absence-types/<uuid:pk>/", HrAbsenceTypeEndpoint.as_view(), name="hr-absence-type-detail"),
    path("absences/", HrAbsenceEndpoint.as_view(), name="hr-absences"),
    path("absences/calendar/", HrAbsenceCalendarEndpoint.as_view(), name="hr-absence-calendar"),
    path("absences/<uuid:pk>/", HrAbsenceEndpoint.as_view(), name="hr-absence-detail"),
    path(
        "absences/<uuid:pk>/<str:decision>/",
        HrAbsenceDecisionEndpoint.as_view(),
        name="hr-absence-decision",
    ),
    # Hours with no work item behind them
    path("attendance/", HrAttendanceDayEndpoint.as_view(), name="hr-attendance"),
    path("attendance/<uuid:pk>/", HrAttendanceDayEndpoint.as_view(), name="hr-attendance-detail"),
    # What the hours in a month were spent on, entry by entry. Alongside the
    # other person-scoped reads rather than under a month, because it is asked
    # by year and month like the rest of them and a month row need not exist yet.
    path("worklogs/", HrWorklogDetailEndpoint.as_view(), name="hr-worklogs"),
    # One leave year of somebody's account, month by month, with the absences behind it
    path("leave/", HrLeaveEndpoint.as_view(), name="hr-leave"),
    path("time-entries/", HrTimeEntryEndpoint.as_view(), name="hr-time-entries"),
    path("time-entries/<uuid:pk>/", HrTimeEntryEndpoint.as_view(), name="hr-time-entry-detail"),
    # Rates and invoices
    path("rate-cards/", HrRateCardEndpoint.as_view(), name="hr-rate-cards"),
    path("rate-cards/<uuid:pk>/", HrRateCardEndpoint.as_view(), name="hr-rate-card-detail"),
    path("invoices/", HrInvoiceEndpoint.as_view(), name="hr-invoices"),
    path("invoices/<uuid:pk>/", HrInvoiceEndpoint.as_view(), name="hr-invoice-detail"),
    path("invoices/<uuid:pk>/reconcile/", HrInvoiceReconcileEndpoint.as_view(), name="hr-invoice-reconcile"),
    path(
        "invoices/<uuid:pk>/accept-variance/",
        HrInvoiceAcceptVarianceEndpoint.as_view(),
        name="hr-invoice-accept-variance",
    ),
]
