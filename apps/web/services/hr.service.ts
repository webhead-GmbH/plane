/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

/**
 * Types live here rather than in the shared types package. Nothing outside this
 * feature uses them, and keeping them local means the package does not have to be
 * rebuilt every time a field is added.
 *
 * Every duration is minutes, exactly as the server holds it. Converting to hours
 * is a display decision and is made once, at the point of display.
 */

/** How a day turned out. Mirrors the day kinds the server reports. */
export enum EHrDayKind {
  WORKDAY = 10,
  NON_WORKING = 20,
  HOLIDAY = 30,
  HALF_HOLIDAY = 40,
  ABSENCE = 50,
  PARTIAL_ABSENCE = 60,
}

/** How far through closing a month is. */
export enum EHrPeriodState {
  OPEN = 10,
  SUBMITTED = 20,
  APPROVED = 30,
  LOCKED = 40,
  REOPENED = 50,
}

export type THrPeriodDay = {
  id: string;
  work_date: string;
  target_minutes: number;
  project_minutes: number;
  non_project_minutes: number;
  attendance_minutes: number | null;
  absence_minutes: number;
  holiday_minutes: number;
  actual_minutes: number;
  balance_minutes: number;
  day_kind: EHrDayKind;
  needs_review: boolean;
  note: string;
  last_rebuilt_at: string | null;
};

/**
 * Where somebody stands part-way through a month.
 *
 * Present only while a month is still running. Its absence means the month is
 * its own answer — which is why a screen must check for the block rather than
 * compare a date, or every finished month reads as one where nothing counted.
 */
export type THrPeriodToDate = {
  counted_through: string | null;
  target_minutes: number;
  actual_minutes: number;
  balance_minutes: number;
  project_minutes: number;
  non_project_minutes: number;
  absence_minutes: number;
  holiday_minutes: number;
};

export type THrPeriod = {
  id: string;
  profile: string;
  member_display_name?: string;
  period_start: string;
  period_end: string;
  state: EHrPeriodState;
  target_minutes: number | null;
  actual_minutes: number | null;
  balance_minutes: number | null;
  opening_balance_minutes: number | null;
  closing_balance_minutes: number | null;
  project_minutes: number | null;
  non_project_minutes: number | null;
  absence_minutes: number | null;
  holiday_minutes: number | null;
  leave_consumed_minutes: number | null;
  submitted_at: string | null;
  approved_at: string | null;
  locked_at: string | null;
  /** Set while a month that was closed is open again, with the reason it was reopened. */
  reopened_at?: string | null;
  reopen_reason?: string;
  /** Set while a month that was handed in is back with its person, and why. */
  returned_at?: string | null;
  returned_by_name?: string;
  return_reason?: string;
  days?: THrPeriodDay[];
  has_running_timer?: boolean;
  to_date?: THrPeriodToDate;
};

/** The four arrangements the company actually employs people under. */
export enum EHrArrangement {
  REMOTE_FULL_TIME_INVOICING = "remote_full_time_invoicing",
  REMOTE_PART_TIME_INVOICING = "remote_part_time_invoicing",
  ONSITE_PART_TIME = "onsite_part_time",
  ONSITE_FULL_TIME = "onsite_full_time",
}

export enum EHrLegalForm {
  EMPLOYEE = "employee",
  FREE_SERVICE = "free_service",
  CONTRACT_FOR_WORK = "contract_for_work",
}

/** Somebody who could be given an employment record but has none. */
export type THrCandidate = {
  id: string;
  display_name: string;
  email: string;
  avatar_url: string;
};

export type THrEmploymentProfile = {
  id: string;
  member: string;
  member_display_name: string;
  member_email: string;
  member_avatar_url: string;
  timezone: string;
  holiday_calendar: string | null;
  hire_date: string | null;
  exit_date: string | null;
  is_hr_manager: boolean;
  /** May agree to their own month. Only meaningful for somebody who looks after the team. */
  can_approve_own_month: boolean;
  is_active: boolean;
  /** The CRM staff account this person's hours are pushed to, where one is set. */
  crm_staff_id: number | null;
  /**
   * How they reach the CRM: "set" is an id somebody entered, "email" means the
   * address is the only thing joining the two systems, "none" that nothing does.
   */
  crm_link: "set" | "email" | "none";
};

export type THrContract = {
  id: string;
  profile: string;
  valid_from: string;
  valid_to: string | null;
  arrangement: EHrArrangement;
  legal_form: EHrLegalForm | null;
  records_target_hours: boolean;
  records_attendance: boolean;
  records_leave_account: boolean;
  weekly_minutes: number | null;
  agreed_scope_minutes: number | null;
  shortfall_handling?: string;
  note?: string;
};

export type THrWorkSchedule = {
  id: string;
  /** Null for the company default that applies to anyone without one of their own. */
  profile: string | null;
  name: string;
  valid_from: string;
  valid_to: string | null;
  monday_minutes: number;
  tuesday_minutes: number;
  wednesday_minutes: number;
  thursday_minutes: number;
  friday_minutes: number;
  saturday_minutes: number;
  sunday_minutes: number;
  weekly_minutes: number;
  is_flexible: boolean;
  notional_daily_minutes: number | null;
};

/**
 * What somebody's leave account comes to, for the leave year a day falls in.
 *
 * Minutes, like everything else. Days are worked out for display against the
 * schedule in force at the time, and never stored — a balance kept in days stops
 * meaning one thing the moment contracted hours change.
 */
export type THrLeaveStanding = {
  leave_year_start: string;
  leave_year_end: string;
  granted_minutes: number;
  taken_minutes: number;
  /** Signed: somebody allowed leave in advance is over, and that is worth seeing. */
  remaining_minutes: number;
  is_final: boolean;
};

/** One absence of a leave year, as the leave page lists it. */
export type THrLeaveEntry = {
  id: string;
  /** What the list can be narrowed to one reason by. */
  absence_type_id: string;
  absence_type_name: string;
  absence_type_name_en: string;
  start_date: string;
  end_date: string;
  granularity: number;
  minutes_per_day: number | null;
  total_minutes: number;
  state: EHrAbsenceState;
  /** Whether its reason comes off the leave account. Sick leave, for one, does not. */
  draws_on_leave: boolean;
  rejection_reason: string;
  /**
   * How much of the absence falls in each month of the leave year, by "2026-03". The absence itself can
   * be longer than the year, or than one month, and a month shows only its part.
   */
  by_month: Record<string, number>;
};

/** One month of a leave year: what came off the account, what is waiting to, and what cost it nothing. */
export type THrLeaveMonth = {
  year: number;
  month: number;
  /** Agreed leave that came off the account. Adds up, over the year, to what is taken. */
  leave_minutes: number;
  /** Leave asked for and not yet agreed. Not in `leave_minutes`: a refusal must not have to put it back. */
  waiting_minutes: number;
  /** Agreed time away whose reason costs the account nothing, sickness for one. */
  other_minutes: number;
};

/** One leave year of somebody's account, as the leave page shows it. */
export type THrLeavePage = {
  /** Whose it is. Null where the reader is not employed through the module. */
  profile: THrEmploymentProfile | null;
  /** Only to say what a day is worth, so the figures can be shown in days. */
  schedule: THrWorkSchedule | null;
  /** The leave years on record, newest first, for choosing another. */
  years: { start: string; end: string }[];
  /** Null where no leave account is kept for the person, or no year's entitlement is on record yet. */
  year:
    | (THrLeaveStanding & {
        /** Leave asked for and not yet agreed, in all. Not in `taken_minutes`. */
        pending_minutes: number;
      })
    | null;
  months: THrLeaveMonth[];
  /** The time away recorded in this leave year, newest first, whether or not it came off the account. */
  entries: THrLeaveEntry[];
};

/** Everything the personal view needs, in one response. */
/** Whether the module has anything for the person asking, and whether they run it. Never refused. */
export type THrAccess = {
  is_employed: boolean;
  is_hr_manager: boolean;
};

/** A timer still going in the month: when it started, and the day its minutes will count on. */
export type THrRunningTimer = { started_at: string; day: string | null };

export type THrMe = {
  profile: THrEmploymentProfile | null;
  is_hr_manager: boolean;
  contract: THrContract | null;
  schedule: THrWorkSchedule | null;
  period: THrPeriod | null;
  has_running_timer: boolean;
  /** Null when no timer is running in this month. */
  running_timer?: THrRunningTimer | null;
  /**
   * Days worked from home so far this calendar year. Null where attendance is
   * not kept for this person — there is no count, and zero would read as one.
   */
  telework_days_this_year: number | null;
  /**
   * Null where no leave account is kept for this person, and null again where one
   * is kept but nobody has yet said what the year's entitlement is — which is not
   * the same as having none.
   */
  leave: THrLeaveStanding | null;
};

/** How the detail rows may be gathered. The server offers exactly these. */
export type THrWorklogGrouping = "day" | "work_item" | "project" | "workspace" | "week";

/** What one work item has taken in all, whatever the month. The total of everybody is for whoever looks after the team. */
export type THrWorkItemTotals = {
  person_seconds: number;
  everyone_seconds: number | null;
};

/** One hour logged against a work item, as the month counts it. */
export type THrWorklogRow = {
  id: string;
  /** The day it counts on, in the subject's timezone — not the reader's. */
  day: string;
  /**
   * Raw seconds, deliberately. Minutes are rounded once per day and project on
   * the summed seconds, so a row that arrived pre-rounded could not be added up
   * to the figure it explains.
   */
  seconds: number | null;
  /** A timer with no length yet. Shown, but counts nothing. */
  is_running: boolean;
  /** Written down afterwards rather than timed — it has no start time. */
  entered_by_hand: boolean;
  /**
   * Closed by the sweeper at the cap because it was left running, so the figure
   * beside it is a ceiling awaiting correction rather than a measurement.
   */
  auto_stopped: boolean;
  started_at: string | null;
  logged_at: string;
  note: string;
  issue_id: string | null;
  issue_name: string;
  issue_sequence_id: number | null;
  project_id: string | null;
  project_name: string;
  project_identifier: string;
  workspace_id: string | null;
  workspace_name: string;
  /** The workspace the hour was logged in, which is not necessarily the one on screen. */
  workspace_slug: string;
  /** Counted by a settled month and since removed. */
  gone: boolean;
};

export type THrWorklogGroup = {
  key: string;
  label: string;
  minutes: number;
  entries: number;
  first_day: string;
  rows: THrWorklogRow[];
};

/** An hour with no work item behind it, kept as its own lane. */
export type THrWorklogOtherRow = {
  id: string;
  day: string;
  /** Already minutes, and signed: a correction subtracts. */
  minutes: number;
  category: EHrTimeCategory;
  source: EHrTimeSource;
  note: string;
  project_id: string | null;
  project_name: string;
};

/** One month a stretch of days touches, and how that month stands. */
export type THrWorklogDetailMonth = {
  year: number;
  month: number;
  period_state: EHrPeriodState | null;
  is_settled: boolean;
};

export type THrWorklogDetail = {
  /** The month the days start in. */
  year: number;
  month: number;
  /** The days actually read, as `YYYY-MM-DD`: a stretch longer than a year comes back cut to one. */
  start: string;
  end: string;
  /** Every month the days touch, oldest first. */
  months: THrWorklogDetailMonth[];
  grouping: THrWorklogGrouping;
  /** Whether these are the months' own record or today's answer to them: true only when every month is closed. */
  is_settled: boolean;
  /** The month's state when the days lie inside one month, otherwise null. */
  period_state: EHrPeriodState | null;
  work_item_minutes: number;
  other_minutes: number;
  running: number;
  /** Rows the month counted that are no longer there. */
  missing: number;
  /** Whether the group subtotals add up to the figure above them. */
  totals_reconcile: boolean;
  /** A project or a search is narrowing what is listed, and the figures describe only that. */
  filtered: boolean;
  /** The projects the month's hours were logged on, whatever is being listed. */
  projects: { id: string; name: string; minutes: number }[];
  /** By work item id, for the work items that are listed. */
  work_item_totals: Record<string, THrWorkItemTotals>;
  groups: THrWorklogGroup[];
  other: THrWorklogOtherRow[];
};

/** One person's row in the manager's month. */
export type THrOverviewRow = THrPeriod & {
  member_display_name: string;
  needs_review: boolean;
  has_running_timer: boolean;
  /** Whether the reader may agree to this month: not their own, unless they have been allowed to. */
  can_agree: boolean;
};

export type THrOverview = {
  year: number;
  month: number;
  rows: THrOverviewRow[];
};

export type THrStatement = {
  period_id: string;
  period_start: string;
  period_end: string;
  state: EHrPeriodState;
  is_final: boolean;
  minutes: number;
  hours: string;
  currency: string;
  /** Null when nobody has set a rate, which is what has_rate says too. */
  rate_basis: EHrRateBasis | null;
  hourly_rate: string | null;
  expected_amount: string | null;
  has_rate: boolean;
};

/** What an hour with no work item behind it was spent on. */
export enum EHrTimeCategory {
  MEETING = 10,
  TRAINING = 20,
  ADMIN = 30,
  TRAVEL = 40,
  ON_CALL = 50,
  CORRECTION = 60,
  IMPORTED = 70,
}

/** Where a record came from, which is what tells hand-entered from imported. */
export enum EHrTimeSource {
  MANUAL = 10,
  IMPORT = 20,
  SYSTEM = 30,
}

export type THrTimeEntry = {
  id: string;
  profile: string;
  entry_date: string;
  minutes: number;
  category: number;
  source: number;
  note: string;
  locked_period: string | null;
};

/** What a file being brought in holds. */
export enum EHrImportKind {
  TIME_ENTRIES = 10,
  ABSENCES = 20,
  OPENING_BALANCES = 30,
  HOLIDAYS = 40,
}

export enum EHrImportState {
  UPLOADED = 10,
  VALIDATING = 20,
  PREVIEW_READY = 30,
  COMMITTING = 40,
  COMMITTED = 50,
  FAILED = 60,
  ROLLED_BACK = 70,
}

export type THrImportRow = {
  /**
   * A stable name for why this row was refused or skipped, and the values that
   * name mentions. Empty on a preview stored before rows carried one, which is
   * why `message` — the server's English sentence — is still sent and still used
   * when nothing better is available.
   */
  reason?: string;
  detail?: Record<string, string>;
  row: number;
  verdict: "ok" | "error" | "skip";
  message: string;
  data: Record<string, unknown>;
};

export type THrImportBatch = {
  id: string;
  kind: EHrImportKind;
  state: EHrImportState;
  filename: string;
  row_count: number;
  valid_count: number;
  error_count: number;
  skipped_count: number;
  preview: THrImportRow[];
  committed_at: string | null;
  rolled_back_at: string | null;
  rollback_reason: string | null;
};

/** What a starting figure covers. */
export enum EHrBalanceKind {
  TIME_BALANCE = 10,
  LEAVE = 20,
  OVERTIME_BANK = 30,
}

/** How much anybody can stand behind the number. */
export enum EHrConfidence {
  EXACT = 10,
  RECONSTRUCTED = 20,
  ESTIMATED = 30,
  AGREED = 40,
}

/**
 * A named set of non-working days, so people in different places can differ.
 *
 * Austria's statutory holidays are federal and identical in every Bundesland, so
 * the region only carries weight for Germany and for days granted by agreement.
 */
export type THrHolidayCalendar = {
  id: string;
  name: string;
  country_code: string;
  region_code: string;
  is_default: boolean;
};

/** One non-working day, possibly only half of one. */
export type THrHoliday = {
  id: string;
  calendar: string;
  date: string;
  name_de: string;
  name_en: string;
  /** 1 for a whole day. 24 and 31 December are commonly half days by agreement. */
  day_fraction: string;
  /** A statutory holiday carries a pay entitlement; a granted day does not. */
  is_statutory: boolean;
};

/** Where a day was worked. Coarse on purpose — not a record of where somebody was. */
export enum EHrWorkLocation {
  OFFICE = 10,
  /** Telearbeit. Counted per person per year, and required as payroll input. */
  HOME = 20,
  ELSEWHERE = 30,
}

export enum EHrRecordingMethod {
  MANUAL = 10,
  CORRECTED = 20,
  IMPORTED = 30,
}

/**
 * When somebody was at work on one day, and where.
 *
 * Times are the local wall clock the person stated, plus the zone they meant it
 * in — not instants. `net_minutes` is resolved server-side, which is what makes
 * the two clock-change days a year come out right, so it is never worked out
 * here from the two times.
 */
export type THrAttendanceDay = {
  id: string;
  profile: string;
  work_date: string;
  /** "HH:MM:SS". */
  started_at_local: string;
  /** Null while the day is still running. */
  ended_at_local: string | null;
  local_timezone: string;
  break_minutes: number;
  crosses_midnight: boolean;
  work_location: EHrWorkLocation;
  net_minutes: number;
  recording_method: EHrRecordingMethod;
  note: string;
  locked_period: string | null;
};

/**
 * Annual leave for one leave year, in minutes.
 *
 * Minutes rather than days because a day is not a fixed quantity for anyone
 * working uneven hours, and the moment contracted hours change mid-year the day
 * figure becomes ambiguous while the minute figure does not. Days are worked out
 * for display from the schedule and never stored.
 */
export type THrLeaveEntitlement = {
  id: string;
  profile: string;
  leave_year_start: string;
  leave_year_end: string;
  entitlement_minutes: number;
  /** Signed: leave can be carried forward, and it can also be taken in advance. */
  carryover_minutes: number;
  /** The sum of the adjustments; it moves only with them. */
  adjustment_minutes: number;
  granted_minutes: number;
  /** Approved leave inside the year, by the month's own arithmetic. */
  taken_minutes: number;
  /** Signed: somebody allowed leave in advance is over, and that is worth seeing. */
  remaining_minutes: number;
  adjustments: THrLeaveAdjustment[];
  expires_on: string | null;
  basis_note: string;
  /** Agreed with the person, after which it is adjusted rather than edited. */
  is_final: boolean;
};

/** A change to a leave year after it was agreed, with its reason. */
export type THrLeaveAdjustment = {
  id: string;
  /** Signed: leave can be given and taken away. */
  minutes: number;
  reason: string;
  created_at: string;
  created_by_name: string;
};

/** How somebody is paid for a stretch of time. */
export enum EHrRateBasis {
  HOURLY = 10,
  MONTHLY_FIXED = 20,
  MONTHLY_PLUS_OVERTIME = 30,
}

/**
 * What an hour of somebody's time costs.
 *
 * Amounts arrive as strings and stay strings. They are decimals on the server and
 * turning them into JavaScript numbers to carry them across would be the one place
 * money could quietly lose a cent.
 */
export type THrRateCard = {
  id: string;
  profile: string | null;
  valid_from: string;
  valid_to: string | null;
  currency: string;
  basis: EHrRateBasis;
  hourly_rate: string | null;
  monthly_amount: string | null;
  overtime_multiplier: string;
  holiday_multiplier: string;
  vat_rate: string | null;
  is_vat_exempt: boolean;
  vat_exemption_note: string;
};

export type THrOpeningBalance = {
  id: string;
  effective_on: string;
  kind: EHrBalanceKind;
  minutes: number;
  confidence: EHrConfidence;
  basis: string;
  superseded_by: string | null;
  acknowledged_at: string | null;
};

/** What being away does to the arithmetic. */
export type THrAbsenceType = {
  id: string;
  code: string;
  name_de: string;
  name_en: string;
  credits_actual: boolean;
  consumes_leave_entitlement: boolean;
  consumes_balance: boolean;
  is_paid: boolean;
  requires_approval: boolean;
  requires_document: boolean;
  max_consecutive_days: number | null;
  colour: string;
  is_active: boolean;
  /** Absences agreed or waiting under this reason, where the reasons list counted them. */
  in_use?: number | null;
};

/** How much of a day an absence covers. */
export enum EHrGranularity {
  FULL_DAY = 10,
  HALF_DAY = 20,
  HOURS = 30,
}

/** Which half of a day a part-day absence falls in. */
export enum EHrHalf {
  MORNING = 10,
  AFTERNOON = 20,
}

/** How far an absence has got through being agreed. */
export enum EHrAbsenceState {
  DRAFT = 10,
  REQUESTED = 20,
  APPROVED = 30,
  REJECTED = 40,
  CANCELLED = 50,
}

export type THrAbsence = {
  id: string;
  profile: string;
  absence_type: string;
  absence_type_code: string;
  /** The German name, kept under its old key so nothing that reads it breaks. */
  absence_type_name: string;
  absence_type_name_en: string;
  start_date: string;
  end_date: string;
  granularity: EHrGranularity;
  start_half: EHrHalf | null;
  end_half: EHrHalf | null;
  minutes_per_day: number | null;
  total_minutes: number;
  state: EHrAbsenceState;
  approved_at: string | null;
  reason: string;
  rejection_reason: string;
  /** Set once the month it falls in has been locked, after which it cannot change. */
  locked_period: string | null;
};

/**
 * The refusal body, carrying the status that produced it.
 *
 * Every call here used to throw `error.response.data` alone, which reads well
 * for a refusal the server explained and tells a screen nothing about a network
 * failure — so a dropped connection and a 403 arrived identically, and the
 * screens reported both as "you are not allowed to see this". The body is still
 * the thing `refusalMessage` reads; the status simply rides along with it.
 */
function withStatus(error: unknown): unknown {
  const response = (error as { response?: { data?: unknown; status?: number } })?.response;
  const body = response?.data;
  if (body && typeof body === "object") return Object.assign({}, body, { status: response?.status });
  // A non-object body is a gateway's HTML page or a bare string from something
  // that is not this API. It is kept for debugging but deliberately not under a
  // key refusalMessage reads, so it can never be rendered to somebody as if it
  // were a sentence the server wrote for them.
  return { raw: body, status: response?.status };
}

export class HrService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  // No workspace in any of these paths. The workspaces on this installation
  // belong to one company and the people in them are the same people, so somebody
  // reaches their own hours and their own month from wherever they happen to be.
  private base = "/api/hr";

  async access(): Promise<THrAccess> {
    return this.get(`${this.base}/access/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** The signed-in person's month, or `profileId`'s for whoever looks after the team. */
  async me(year?: number, month?: number, profileId?: string): Promise<THrMe> {
    const params = new URLSearchParams();
    if (year && month) {
      params.set("year", String(year));
      params.set("month", String(month));
    }
    if (profileId) params.set("profile_id", profileId);
    const query = params.size > 0 ? `?${params.toString()}` : "";
    return this.get(`${this.base}/me/${query}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** One leave year of somebody's account. `start` picks the year that starts on that day; none opens the current one. */
  async leave(profileId?: string, start?: string): Promise<THrLeavePage> {
    const params = new URLSearchParams();
    if (profileId) params.set("profile_id", profileId);
    if (start) params.set("start", start);
    const query = params.size > 0 ? `?${params.toString()}` : "";
    return this.get(`${this.base}/leave/${query}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async overview(year?: number, month?: number): Promise<THrOverview> {
    const query = year && month ? `?year=${year}&month=${month}` : "";
    return this.get(`${this.base}/overview/${query}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async approve(periodId: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/approve/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async lock(periodId: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/lock/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Send a month that was handed in (or agreed) back to its person. The reason is shown to them. */
  async sendBack(periodId: string, reason: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/return/`, { reason })
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async reopen(periodId: string, reason: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/reopen/`, { reason })
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * A download link, which the browser follows itself.
   *
   * These are the only calls not made through axios, so they are the only ones
   * that do not get the base URL applied for them. A bare path is served by
   * whatever is answering the web app's own origin — in development that is the
   * dev server, which hands back the page rather than the file.
   */
  private fileUrl(path: string): string {
    return `${this.baseURL}${this.base}${path}`;
  }

  /** The payroll export for a whole month, as a file. */
  monthExportUrl(year: number, month: number, fileFormat: "csv" | "xlsx"): string {
    return this.fileUrl(`/export/?year=${year}&month=${month}&file_format=${fileFormat}`);
  }

  /**
   * One person's month, day by day, as a file.
   *
   * The whole-month export above is a line per person for payroll; this is the
   * detail behind one of those lines — what the person themselves is asked to
   * stand behind, and what gets attached when a figure is queried later.
   */
  periodExportUrl(periodId: string, fileFormat: "csv" | "xlsx"): string {
    return this.fileUrl(`/periods/${periodId}/export/?file_format=${fileFormat}`);
  }

  /** One year of a holiday calendar, with the headings the holiday import reads back. */
  holidayExportUrl(calendarId: string, year: number, fileFormat: "csv" | "xlsx"): string {
    return this.fileUrl(`/holidays/export/?calendar=${calendarId}&year=${year}&file_format=${fileFormat}`);
  }

  async periods(year?: number): Promise<THrPeriod[]> {
    const query = year ? `?year=${year}` : "";
    return this.get(`${this.base}/periods/${query}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async periodDays(periodId: string): Promise<THrPeriodDay[]> {
    return this.get(`${this.base}/periods/${periodId}/days/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * Record that a flagged day has been looked at.
   *
   * A month refuses to close while any day is flagged, and the flag says only
   * that hours counted earlier are no longer there — whether they were withdrawn
   * on purpose or lost by accident is a question only a person can answer. The
   * note is what the month is then closed on, so the server refuses an empty one.
   */
  async settleDay(periodId: string, dayId: string, note: string): Promise<THrPeriodDay> {
    return this.post(`${this.base}/periods/${periodId}/days/${dayId}/settle/`, { note })
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * Where the hours from one day to another went, entry by entry (both days
   * included, as `YYYY-MM-DD`; a whole month is its first to its last day).
   *
   * Always for one person. Unscoped this would return every work item name and
   * note the caller may see, which for a manager is the whole company — a great
   * deal more than the number it exists to explain.
   */
  async worklogDetail(
    profileId: string,
    start: string,
    end: string,
    groupBy: THrWorklogGrouping,
    project = "",
    query = ""
  ): Promise<THrWorklogDetail> {
    const narrowed = `${project ? `&project=${encodeURIComponent(project)}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}`;
    return this.get(
      `${this.base}/worklogs/?profile_id=${profileId}&start=${start}&end=${end}&group_by=${groupBy}${narrowed}`
    )
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async recompute(periodId: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/recompute/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async submit(periodId: string): Promise<THrPeriod> {
    return this.post(`${this.base}/periods/${periodId}/submit/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async statement(periodId: string): Promise<THrStatement> {
    return this.get(`${this.base}/periods/${periodId}/statement/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createTimeEntry(data: Partial<THrTimeEntry> & { profile_id: string }) {
    return this.post(`${this.base}/time-entries/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateTimeEntry(entryId: string, data: Partial<THrTimeEntry>) {
    return this.patch(`${this.base}/time-entries/${entryId}/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async deleteTimeEntry(entryId: string) {
    return this.delete(`${this.base}/time-entries/${entryId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * Non-project hours in a date window.
   *
   * Always ask for one person. Left unscoped this returns everyone the caller may
   * see, which for a manager is the whole company — so a screen showing one
   * person's day would quietly list, and offer to delete, their colleagues' hours.
   */
  async timeEntries(from: string, to: string, profileId: string): Promise<THrTimeEntry[]> {
    return this.get(`${this.base}/time-entries/?from=${from}&to=${to}&profile_id=${profileId}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  // ---------------------------------------------------------------------------
  // Master data. Company-wide like everything else here, and only reachable by
  // whoever looks after the team.
  // ---------------------------------------------------------------------------

  async candidates(): Promise<THrCandidate[]> {
    return this.get(`${this.base}/candidates/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async employees(): Promise<THrEmploymentProfile[]> {
    return this.get(`${this.base}/employees/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createEmployee(payload: Partial<THrEmploymentProfile>): Promise<THrEmploymentProfile> {
    return this.post(`${this.base}/employees/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateEmployee(profileId: string, payload: Partial<THrEmploymentProfile>): Promise<THrEmploymentProfile> {
    return this.patch(`${this.base}/employees/${profileId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Marks somebody as having left. Their closed months stay readable. */
  /** Sends one person's CRM work items again: their waiting hours, and the tasks they are on. */
  async resyncEmployeeToCrm(profileId: string): Promise<{ connected: boolean; work_items: number }> {
    return this.post(`${this.base}/employees/${profileId}/crm-resync/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async removeEmployee(profileId: string) {
    return this.delete(`${this.base}/employees/${profileId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async contracts(profileId: string): Promise<THrContract[]> {
    return this.get(`${this.base}/employees/${profileId}/contracts/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createContract(profileId: string, payload: Partial<THrContract>): Promise<THrContract> {
    return this.post(`${this.base}/employees/${profileId}/contracts/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateContract(profileId: string, contractId: string, payload: Partial<THrContract>): Promise<THrContract> {
    return this.patch(`${this.base}/employees/${profileId}/contracts/${contractId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async deleteContract(profileId: string, contractId: string) {
    return this.delete(`${this.base}/employees/${profileId}/contracts/${contractId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async schedules(): Promise<THrWorkSchedule[]> {
    return this.get(`${this.base}/schedules/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createSchedule(payload: Partial<THrWorkSchedule>): Promise<THrWorkSchedule> {
    return this.post(`${this.base}/schedules/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateSchedule(scheduleId: string, payload: Partial<THrWorkSchedule>): Promise<THrWorkSchedule> {
    return this.patch(`${this.base}/schedules/${scheduleId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async deleteSchedule(scheduleId: string) {
    return this.delete(`${this.base}/schedules/${scheduleId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  // ---------------------------------------------------------------------------
  // Bringing months in from whatever recorded them before.
  // ---------------------------------------------------------------------------

  async imports(): Promise<THrImportBatch[]> {
    return this.get(`${this.base}/imports/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * One import with its checked rows.
   *
   * The list omits them deliberately — a hundred batches of a thousand rows is
   * not a page — so anything that renders the preview has to ask for the batch
   * itself.
   */
  async importBatch(batchId: string): Promise<THrImportBatch> {
    return this.get(`${this.base}/imports/${batchId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Uploads a file and returns what it WOULD do. Nothing is written yet. */
  async checkImport(file: File, kind: EHrImportKind): Promise<THrImportBatch> {
    const body = new FormData();
    body.append("file", file);
    body.append("kind", String(kind));
    // The boundary is axios's to set from the FormData; naming the content type
    // here would send one without it and the file would arrive unreadable.
    return this.post(`${this.base}/imports/`, body)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async applyImport(batchId: string): Promise<THrImportBatch & { written: number }> {
    return this.post(`${this.base}/imports/${batchId}/commit/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async undoImport(batchId: string, reason: string): Promise<THrImportBatch & { removed: number }> {
    return this.post(`${this.base}/imports/${batchId}/undo/`, { reason })
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  // ---------------------------------------------------------------------------
  // Where somebody stood before this started counting. Agreed, never derived.
  // ---------------------------------------------------------------------------

  async openingBalances(profileId: string): Promise<THrOpeningBalance[]> {
    return this.get(`${this.base}/employees/${profileId}/opening-balances/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async recordOpeningBalance(profileId: string, payload: Partial<THrOpeningBalance>) {
    return this.post(`${this.base}/employees/${profileId}/opening-balances/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Replaces a figure with a corrected one, keeping the original readable. */
  async correctOpeningBalance(profileId: string, balanceId: string, payload: Partial<THrOpeningBalance>) {
    return this.patch(`${this.base}/employees/${profileId}/opening-balances/${balanceId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Only the person a balance belongs to can do this. */
  async agreeOpeningBalance(profileId: string, balanceId: string) {
    return this.post(`${this.base}/employees/${profileId}/opening-balances/${balanceId}/agree/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /* ----------------------------------------------------------------- absence */

  async absenceTypes(): Promise<THrAbsenceType[]> {
    return this.get(`${this.base}/absence-types/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** The usual reasons for being away, added to a list that has none yet. */
  async addStandardAbsenceTypes(): Promise<{ created: number; absence_types: THrAbsenceType[] }> {
    return this.post(`${this.base}/absence-types/standard/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createAbsenceType(payload: Partial<THrAbsenceType>) {
    return this.post(`${this.base}/absence-types/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateAbsenceType(typeId: string, payload: Partial<THrAbsenceType>) {
    return this.patch(`${this.base}/absence-types/${typeId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async removeAbsenceType(typeId: string) {
    return this.delete(`${this.base}/absence-types/${typeId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * Absences overlapping a window, for one person or for everyone in view.
   *
   * The window is inclusive at both ends and matches an absence that merely
   * touches it, so a holiday running across a month boundary shows up in both
   * months rather than only the one it started in.
   */
  async absences(from: string, to: string, profileId?: string): Promise<THrAbsence[]> {
    const scope = profileId ? `&profile_id=${profileId}` : "";
    return this.get(`${this.base}/absences/?from=${from}&to=${to}${scope}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * `reopen` sends the months the absence falls in back first, when they have been handed
   * in or closed. Only honoured for whoever looks after the team, and only once they have
   * been told which months those are.
   */
  async createAbsence(payload: Record<string, unknown>, reopen = false) {
    return this.post(`${this.base}/absences/${reopen ? "?reopen=1" : ""}`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateAbsence(absenceId: string, payload: Record<string, unknown>) {
    return this.patch(`${this.base}/absences/${absenceId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * Delete an absence. One in a month already handed in or closed is refused
   * unless `reopen` says that month may go back to be counted again.
   */
  async removeAbsence(absenceId: string, reopen = false) {
    return this.delete(`${this.base}/absences/${absenceId}/${reopen ? "?reopen=1" : ""}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** `approve`, `reject` or `cancel`. Nobody may decide on their own absence. */
  async decideAbsence(absenceId: string, decision: "approve" | "reject" | "cancel", reason?: string) {
    return this.post(`${this.base}/absences/${absenceId}/${decision}/`, reason ? { reason } : {})
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * The rates on record, newest first. Manager-only in both directions: these are
   * internal cost rates and one person has no business reading another's.
   */
  async rateCards(profileId?: string): Promise<THrRateCard[]> {
    const query = profileId ? `?profile=${profileId}` : "";
    return this.get(`${this.base}/rate-cards/${query}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createRateCard(payload: Partial<THrRateCard>): Promise<THrRateCard> {
    return this.post(`${this.base}/rate-cards/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateRateCard(rateId: string, payload: Partial<THrRateCard>): Promise<THrRateCard> {
    return this.patch(`${this.base}/rate-cards/${rateId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async removeRateCard(rateId: string) {
    return this.delete(`${this.base}/rate-cards/${rateId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** A person may read their own; only a manager may write. */
  async leaveEntitlements(profileId: string): Promise<THrLeaveEntitlement[]> {
    return this.get(`${this.base}/employees/${profileId}/leave/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createLeaveEntitlement(profileId: string, payload: Partial<THrLeaveEntitlement>): Promise<THrLeaveEntitlement> {
    return this.post(`${this.base}/employees/${profileId}/leave/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Refused once the figure has been agreed, which the server enforces. */
  async updateLeaveEntitlement(
    profileId: string,
    entitlementId: string,
    payload: Partial<THrLeaveEntitlement>
  ): Promise<THrLeaveEntitlement> {
    return this.patch(`${this.base}/employees/${profileId}/leave/${entitlementId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Refused once the figure has been agreed; adjust it instead. */
  async deleteLeaveEntitlement(profileId: string, entitlementId: string): Promise<void> {
    return this.delete(`${this.base}/employees/${profileId}/leave/${entitlementId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Answers with the leave year as it stands after the change. */
  async adjustLeaveEntitlement(
    profileId: string,
    entitlementId: string,
    payload: { minutes: number; reason: string }
  ): Promise<THrLeaveEntitlement> {
    return this.post(`${this.base}/employees/${profileId}/leave/${entitlementId}/adjustments/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async holidayCalendars(): Promise<THrHolidayCalendar[]> {
    return this.get(`${this.base}/holiday-calendars/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** The default holiday calendar, made and filled in with the statutory days if there is none. */
  async setUpDefaultHolidayCalendar(): Promise<{
    calendar: THrHolidayCalendar;
    created: boolean;
    holidays_added: number;
  }> {
    return this.post(`${this.base}/holiday-calendars/default/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createHolidayCalendar(payload: Partial<THrHolidayCalendar>): Promise<THrHolidayCalendar> {
    return this.post(`${this.base}/holiday-calendars/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /** Everybody may read the calendar; only a manager may change it. */
  async holidays(calendarId: string, year: number): Promise<THrHoliday[]> {
    return this.get(`${this.base}/holidays/?calendar=${calendarId}&year=${year}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createHoliday(payload: Partial<THrHoliday>): Promise<THrHoliday> {
    return this.post(`${this.base}/holidays/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateHoliday(holidayId: string, payload: Partial<THrHoliday>): Promise<THrHoliday> {
    return this.patch(`${this.base}/holidays/${holidayId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async deleteHoliday(holidayId: string) {
    return this.delete(`${this.base}/holidays/${holidayId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  /**
   * The days somebody was at work, within a window.
   *
   * One row per person per day, so a window of one day is how a single day is
   * read — there is no endpoint for "the day", only for days.
   */
  async attendanceDays(from: string, to: string, profileId?: string): Promise<THrAttendanceDay[]> {
    const scope = profileId ? `&profile_id=${profileId}` : "";
    return this.get(`${this.base}/attendance/?from=${from}&to=${to}${scope}`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async createAttendanceDay(payload: Record<string, unknown>): Promise<THrAttendanceDay> {
    return this.post(`${this.base}/attendance/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async updateAttendanceDay(dayId: string, payload: Record<string, unknown>): Promise<THrAttendanceDay> {
    return this.patch(`${this.base}/attendance/${dayId}/`, payload)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }

  async deleteAttendanceDay(dayId: string) {
    return this.delete(`${this.base}/attendance/${dayId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw withStatus(error);
      });
  }
}
