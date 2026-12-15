import { Job, JobActiveTimer, JobPausedTimer, DelegatedWorkItem, StaffUser, GregDevProjectCard, TimeCardShift, TimeLog } from '../types';
import {
  isStaffCurrentlyOnline,
  ONLINE_PRESENCE_TTL_MS,
  ACTIVE_SESSION_MAX_AGE_MS,
  formatRelativeLastSeen,
  isLegacyMockStaffDoc,
  isStaffDeleted
} from '../data/mockData';
import { isShiftForStaff, formatTimeOnly, calculateShiftWorkSeconds } from './timeCardExport';

/** Standard hourly billing rate applied when any drafter runs a timer on a job */
export const STANDARD_DRAFTING_HOURLY_RATE = 85;

export type StaffMatchTarget = { id?: string; name?: string } | string;

/**
 * Stable map key for storing per-drafter timers inside `job.active_timers` / `job.paused_timers`.
 */
export function getTimerKeyForStaff(staff?: StaffMatchTarget | null): string {
  if (!staff) return '';
  if (typeof staff === 'string') {
    const clean = staff.trim();
    if (!clean) return '';
    return clean.startsWith('staff-') ? clean : `name_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  }
  if (staff.id && staff.id.trim()) {
    return staff.id.trim();
  }
  const cleanName = (staff.name || '').trim();
  return cleanName ? `name_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` : '';
}

/**
 * Strict single-person name comparison (avoids false positives between different people or multi-drafter lists).
 */
export function doesSingleDrafterNameMatch(rawName: string | undefined | null, staffOrName: StaffMatchTarget | null | undefined): boolean {
  if (!rawName || !staffOrName) return false;
  const raw = rawName.toLowerCase().trim();
  const target = (typeof staffOrName === 'string' ? staffOrName : staffOrName.name || '').toLowerCase().trim();
  if (!raw || !target) return false;
  if (raw === target) return true;

  const rawParts = raw.split(/\s+/).filter(Boolean);
  const targetParts = target.split(/\s+/).filter(Boolean);
  const rawFirst = rawParts[0] || '';
  const targetFirst = targetParts[0] || '';

  // If both names include a last name, require matching first AND last names
  if (rawParts.length >= 2 && targetParts.length >= 2) {
    return rawFirst === targetFirst && rawParts[rawParts.length - 1] === targetParts[targetParts.length - 1];
  }

  // If one side is first-name-only (e.g. "Kyle" vs "Kyle Edmonson"), match first token
  if (rawParts.length === 1 && targetFirst.length >= 2) {
    return rawFirst === targetFirst;
  }
  if (targetParts.length === 1 && rawFirst.length >= 2) {
    return targetFirst === rawFirst;
  }
  return false;
}

/**
 * Check if a timer entry (active or paused) belongs to a given staff member (by ID or drafterName).
 */
export function doesTimerEntryMatchStaff(
  entry: { drafterId?: string; drafterName?: string } | undefined | null,
  staffOrName?: StaffMatchTarget | null
): boolean {
  if (!entry || !staffOrName) return false;
  if (typeof staffOrName === 'object') {
    if (entry.drafterId && staffOrName.id && entry.drafterId.trim() === staffOrName.id.trim()) {
      return true;
    }
    if (entry.drafterName && doesSingleDrafterNameMatch(entry.drafterName, staffOrName)) {
      return true;
    }
    return false;
  }
  const str = staffOrName.trim();
  if (!str) return false;
  if (entry.drafterId && entry.drafterId.trim() === str) return true;
  if (entry.drafterName && doesSingleDrafterNameMatch(entry.drafterName, str)) return true;
  return false;
}

/**
 * Returns the map of all currently running per-drafter timers on a job.
 * Backwards-compatible with legacy single-timer `active_timer_start` fields when `active_timers` is absent.
 */
export function getJobActiveTimersMap(job?: Job | null): Record<string, JobActiveTimer> {
  if (!job) return {};
  const result: Record<string, JobActiveTimer> = {};

  if (job.active_timers && typeof job.active_timers === 'object') {
    for (const [key, entry] of Object.entries(job.active_timers)) {
      if (!entry || !entry.startTime) continue;
      const ms = new Date(entry.startTime).getTime();
      if (Number.isNaN(ms)) continue;
      const safeKey = key.trim() || getTimerKeyForStaff({ id: entry.drafterId, name: entry.drafterName }) || 'legacy';
      result[safeKey] = {
        drafterId: entry.drafterId || safeKey,
        drafterName: entry.drafterName || '',
        startTime: entry.startTime,
        task: entry.task,
        delegatedTaskId: entry.delegatedTaskId
      };
    }
    return result;
  }

  // Legacy fallback only when `active_timers` has never been written on this job document
  if (job.active_timer_start) {
    const ms = new Date(job.active_timer_start).getTime();
    if (!Number.isNaN(ms)) {
      const key =
        getTimerKeyForStaff({ id: job.active_timer_drafter_id, name: job.active_timer_drafter_name }) ||
        'legacy';
      result[key] = {
        drafterId: job.active_timer_drafter_id || '',
        drafterName: job.active_timer_drafter_name || '',
        startTime: job.active_timer_start,
        task: job.active_timer_task,
        delegatedTaskId: job.active_timer_delegated_task_id
      };
    }
  }

  return result;
}

/**
 * Returns all active timers running on a job as a deduplicated array.
 */
export function getJobActiveTimers(job?: Job | null): JobActiveTimer[] {
  return Object.values(getJobActiveTimersMap(job));
}

/**
 * Returns the map of all break-paused per-drafter timers on a job.
 * Backwards-compatible with legacy `paused_by_break` fields when `paused_timers` is absent.
 */
export function getJobPausedTimersMap(job?: Job | null): Record<string, JobPausedTimer> {
  if (!job) return {};
  const result: Record<string, JobPausedTimer> = {};

  if (job.paused_timers && typeof job.paused_timers === 'object') {
    for (const [key, entry] of Object.entries(job.paused_timers)) {
      if (!entry) continue;
      const safeKey = key.trim() || getTimerKeyForStaff({ id: entry.drafterId, name: entry.drafterName }) || 'legacy';
      result[safeKey] = {
        drafterId: entry.drafterId || safeKey,
        drafterName: entry.drafterName || '',
        pausedAt: entry.pausedAt || job.timer_explicit_stop_at || new Date().toISOString(),
        task: entry.task,
        delegatedTaskId: entry.delegatedTaskId,
        elapsedSeconds: entry.elapsedSeconds
      };
    }
    return result;
  }

  if (job.paused_by_break) {
    const key =
      getTimerKeyForStaff({ id: job.paused_timer_drafter_id, name: job.paused_timer_drafter_name }) ||
      'legacy';
    result[key] = {
      drafterId: job.paused_timer_drafter_id || '',
      drafterName: job.paused_timer_drafter_name || '',
      pausedAt: job.timer_explicit_stop_at || new Date().toISOString(),
      task: job.paused_timer_task,
      delegatedTaskId: job.active_timer_delegated_task_id,
      elapsedSeconds: job.paused_elapsed_seconds
    };
  }

  return result;
}

export function getJobPausedTimers(job?: Job | null): JobPausedTimer[] {
  return Object.values(getJobPausedTimersMap(job));
}

/**
 * Finds the active timer owned strictly by `staffOrName` on `job`.
 * Never attributes another drafter's running timer to an assigned drafter.
 */
export function getStaffActiveTimerOnJob(
  job?: Job | null,
  staffOrName?: StaffMatchTarget | null
): JobActiveTimer | undefined {
  if (!job || !staffOrName) return undefined;
  const timers = getJobActiveTimers(job);
  for (const timer of timers) {
    const hasExplicitOwner = Boolean(timer.drafterId || timer.drafterName);
    if (hasExplicitOwner) {
      if (doesTimerEntryMatchStaff(timer, staffOrName)) {
        return timer;
      }
    } else {
      // Ultra-legacy unattributed timer: attribute ONLY to the primary (first) assigned drafter
      const primaryAssigned = (job.assigned_drafter || '').split(',')[0]?.trim();
      if (primaryAssigned && doesSingleDrafterNameMatch(primaryAssigned, staffOrName)) {
        return timer;
      }
    }
  }
  return undefined;
}

/**
 * Finds the break-paused timer owned strictly by `staffOrName` on `job`.
 */
export function getStaffPausedTimerOnJob(
  job?: Job | null,
  staffOrName?: StaffMatchTarget | null
): JobPausedTimer | undefined {
  if (!job || !staffOrName) return undefined;
  const paused = getJobPausedTimers(job);
  for (const entry of paused) {
    const hasExplicitOwner = Boolean(entry.drafterId || entry.drafterName);
    if (hasExplicitOwner) {
      if (doesTimerEntryMatchStaff(entry, staffOrName)) {
        return entry;
      }
    } else {
      const primaryAssigned = (job.assigned_drafter || '').split(',')[0]?.trim();
      if (primaryAssigned && doesSingleDrafterNameMatch(primaryAssigned, staffOrName)) {
        return entry;
      }
    }
  }
  return undefined;
}

/**
 * Returns active timers on `job` that belong to OTHER drafters (excluding `staffOrName`).
 */
export function getOtherActiveTimersOnJob(
  job?: Job | null,
  staffOrName?: StaffMatchTarget | null
): JobActiveTimer[] {
  if (!job) return [];
  const timers = getJobActiveTimers(job);
  if (!staffOrName) return timers;
  const ownTimer = getStaffActiveTimerOnJob(job, staffOrName);
  if (!ownTimer) return timers;
  return timers.filter(t => t !== ownTimer);
}

/**
 * Removes all entries in an active/paused timer map that match `staffOrName`.
 */
export function removeStaffFromTimerMap<T extends { drafterId?: string; drafterName?: string }>(
  map: Record<string, T>,
  staffOrName: StaffMatchTarget
): Record<string, T> {
  const next: Record<string, T> = {};
  const targetKey = getTimerKeyForStaff(staffOrName);
  for (const [k, v] of Object.entries(map)) {
    if (k === targetKey || doesTimerEntryMatchStaff(v, staffOrName)) {
      continue;
    }
    next[k] = v;
  }
  return next;
}

/**
 * Returns a new Job with updated `active_timers` & `paused_timers` maps and synchronized legacy scalar fields.
 */
export function withUpdatedJobTimers(
  job: Job,
  nextActiveMap: Record<string, JobActiveTimer>,
  nextPausedMap: Record<string, JobPausedTimer>,
  options?: {
    explicitStops?: Record<string, string>;
    explicitStopAt?: string;
    clearGlobalExplicitStop?: boolean;
  }
): Job {
  const activeEntries = Object.values(nextActiveMap);
  const pausedEntries = Object.values(nextPausedMap);
  const primaryActive = activeEntries[0];
  const primaryPaused = pausedEntries[0];

  const nextExplicitStops =
    options?.explicitStops !== undefined
      ? options.explicitStops
      : job.timer_explicit_stops;

  const nextExplicitStopAt = options?.clearGlobalExplicitStop
    ? undefined
    : options?.explicitStopAt !== undefined
    ? options.explicitStopAt
    : primaryActive
    ? undefined
    : job.timer_explicit_stop_at;

  return {
    ...job,
    active_timers: nextActiveMap,
    paused_timers: nextPausedMap,
    timer_explicit_stops: nextExplicitStops,
    active_timer_start: primaryActive?.startTime,
    active_timer_task: primaryActive?.task,
    active_timer_drafter_id: primaryActive?.drafterId || undefined,
    active_timer_drafter_name: primaryActive?.drafterName || undefined,
    active_timer_delegated_task_id: primaryActive?.delegatedTaskId,
    paused_by_break: pausedEntries.length > 0,
    paused_timer_task: primaryPaused?.task,
    paused_timer_drafter_id: primaryPaused?.drafterId || undefined,
    paused_timer_drafter_name: primaryPaused?.drafterName || undefined,
    paused_elapsed_seconds: primaryPaused?.elapsedSeconds,
    timer_explicit_stop_at: nextExplicitStopAt
  };
}

/**
 * Calculate time logged specifically by ONE staff member on a job (completed time_logs + their own active timer).
 */
export function calculateStaffSecondsOnJob(
  job: Job,
  staffOrName: StaffMatchTarget,
  nowTimestamp?: number
): { completedSeconds: number; activeSeconds: number; totalSeconds: number; sessionsCount: number } {
  const matchingLogs = (job.time_logs || []).filter(log =>
    doesSingleDrafterNameMatch(log.drafterName, staffOrName)
  );
  const completedSeconds = matchingLogs.reduce((sum, log) => sum + (log.durationSeconds || 0), 0);

  let activeSeconds = 0;
  const ownTimer = getStaffActiveTimerOnJob(job, staffOrName);
  if (ownTimer?.startTime) {
    const startMs = new Date(ownTimer.startTime).getTime();
    if (!Number.isNaN(startMs)) {
      const currentMs = nowTimestamp || Date.now();
      activeSeconds = Math.max(0, Math.floor((currentMs - startMs) / 1000));
    }
  }

  return {
    completedSeconds,
    activeSeconds,
    totalSeconds: completedSeconds + activeSeconds,
    sessionsCount: matchingLogs.length
  };
}

/**
 * Canonical predicate determining whether a job TimeLog entry belongs to a specific delegated task.
 * Shared across display calculations, inline task time edits, completion overrides, and session edits
 * so duplicate or title-matched logs are always accounted for consistently.
 */
export function doesTimeLogMatchDelegatedTask(
  tl: TimeLog | undefined | null,
  task: DelegatedWorkItem | undefined | null
): boolean {
  if (!tl || !task) return false;
  const taskId = String(task.id || '').trim();
  const logTaskId = tl.delegatedTaskId ? String(tl.delegatedTaskId).trim() : '';
  if (logTaskId) {
    return taskId !== '' && logTaskId === taskId;
  }
  const titleLower = (task.componentTitle || '').trim().toLowerCase();
  if (!titleLower) return false;
  if (tl.delegatedTaskTitle && tl.delegatedTaskTitle.trim().toLowerCase() === titleLower) {
    return true;
  }
  if (tl.taskDescription && tl.taskDescription.toLowerCase().includes(titleLower)) {
    return true;
  }
  return false;
}

/**
 * Calculate total seconds worked on a specific delegated work item.
 * Combines task.workedSeconds, any time logs explicitly tagged with task.id or matching task title,
 * and any currently running active timer(s) specifically on this task.
 */
export function calculateDelegatedTaskWorkedSeconds(
  task: DelegatedWorkItem,
  job?: Job | null,
  nowTimestamp?: number
): number {
  if (!task) return 0;
  let seconds = task.workedSeconds || 0;

  // If the job has time logs referencing this delegated task
  if (job && job.time_logs && job.time_logs.length > 0) {
    const matchingLogs = job.time_logs.filter(tl => doesTimeLogMatchDelegatedTask(tl, task));
    const logSum = matchingLogs.reduce((acc, l) => acc + (l.durationSeconds || 0), 0);
    // Ensure we don't undercount if time logs exist
    seconds = Math.max(seconds, logSum);
  }

  // A completed task or task waiting review only reports its finalized workedSeconds / matching time logs
  const isCompleted = task.status === 'Completed' || task.status === 'Under Review' || Boolean(task.isReviewed) || Boolean(task.completedAt);
  if (isCompleted) {
    return Math.max(0, seconds);
  }

  const currentMs = nowTimestamp || Date.now();
  const jobTaskTimers = getJobActiveTimers(job).filter(t => t.delegatedTaskId === task.id);

  if (jobTaskTimers.length > 0) {
    for (const timer of jobTaskTimers) {
      const startMs = new Date(timer.startTime).getTime();
      if (!Number.isNaN(startMs)) {
        seconds += Math.max(0, Math.floor((currentMs - startMs) / 1000));
      }
    }
  } else if (task.activeTimerStart) {
    const startMs = new Date(task.activeTimerStart).getTime();
    if (!Number.isNaN(startMs)) {
      seconds += Math.max(0, Math.floor((currentMs - startMs) / 1000));
    }
  }

  return Math.max(0, seconds);
}

/**
 * Format total seconds into human readable format like "2h 45m 12s" or "02:45:10"
 */
export function formatSecondsToHHMMSS(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  const pad = (n: number) => n.toString().padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function formatSecondsToReadable(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 hrs 0 mins';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return `${minutes} min${minutes === 1 ? '' : 's'}`;
  }
  return `${hours} hr${hours === 1 ? '' : 's'} ${minutes} min${minutes === 1 ? '' : 's'}`;
}

/**
 * Calculate total logged seconds for a job, including completed logs and ALL currently running concurrent timers.
 */
export function calculateJobTotalSeconds(job: Job, nowTimestamp?: number): number {
  let completedSeconds = (job.time_logs || []).reduce(
    (sum, log) => sum + (log.durationSeconds || 0),
    0
  );

  // Fallback to sheet duration if time_logs is empty
  if (completedSeconds === 0 && (job.total_duration_minutes || job.total_duration_hours)) {
    completedSeconds = Math.round((job.total_duration_minutes || (job.total_duration_hours! * 60)) * 60);
  }

  let activeSeconds = 0;
  const currentMs = nowTimestamp || Date.now();
  for (const timer of getJobActiveTimers(job)) {
    const startMs = new Date(timer.startTime).getTime();
    if (!Number.isNaN(startMs)) {
      activeSeconds += Math.max(0, Math.floor((currentMs - startMs) / 1000));
    }
  }

  return Math.max(0, completedSeconds + activeSeconds);
}

/**
 * Calculate billable hours for additional work / offline drafting / 1-on-1s.
 * Rules:
 * 1. Minimum 0.25 hour (15 mins) for all additional billing entries.
 * 2. Round up in quarter-hour (0.25h) increments (0.25, 0.50, 0.75, 1.00, 1.25, 1.50...).
 */
export function calculateAdditionalBillableHours(rawHours: number): number {
  if (!rawHours || rawHours <= 0) return 0;
  const quarters = Math.ceil(Math.round(rawHours * 4 * 1e6) / 1e6);
  return Number(Math.max(0.25, quarters * 0.25).toFixed(2));
}

/**
 * Calculate billable drafting total for a job based on all logs (at $85/hr standard rate unless overridden)
 * and any currently running active timer (live ticking while in progress).
 */
export function calculateJobBillableAmount(job: Job, nowTimestamp?: number): number {
  const defaultRate = job.hourly_rate || STANDARD_DRAFTING_HOURLY_RATE;
  let completedBillable = 0;

  if (job.time_logs && job.time_logs.length > 0) {
    for (const log of job.time_logs) {
      const rate = log.hourlyRate || defaultRate;
      if (typeof log.billableAmount === 'number') {
        completedBillable += log.billableAmount;
      } else if (typeof log.billableHours === 'number') {
        completedBillable += log.billableHours * rate;
      } else {
        const hours = (log.durationSeconds || 0) / 3600;
        completedBillable += hours * rate;
      }
    }
  } else if (job.total_duration_minutes || job.total_duration_hours) {
    // Fallback to imported sheet duration if time_logs array is empty
    const fallbackHours = job.total_duration_minutes
      ? job.total_duration_minutes / 60
      : (job.total_duration_hours || 0);
    completedBillable = Math.max(0, fallbackHours) * defaultRate;
  }

  let activeBillable = 0;
  const currentMs = nowTimestamp || Date.now();
  for (const timer of getJobActiveTimers(job)) {
    const startMs = new Date(timer.startTime).getTime();
    if (!Number.isNaN(startMs)) {
      const activeSec = Math.max(0, Math.floor((currentMs - startMs) / 1000));
      activeBillable += (activeSec / 3600) * defaultRate;
    }
  }

  return Math.max(0, Math.round((completedBillable + activeBillable) * 100) / 100);
}

/**
 * Get the effective deposit collected amount for a job.
 */
export function calculateJobDepositAmount(job: Job): number {
  if (job.deposit_collected && typeof job.deposit_amount === 'number' && job.deposit_amount > 0) {
    return Math.round(job.deposit_amount * 100) / 100;
  }
  return 0;
}

/**
 * Calculate total custom dollar additions attached to a job (entered by Kyle, Jason, or Drew).
 */
export function calculateJobCustomChargesTotal(job: Job): number {
  const charges = job.custom_charges || [];
  const total = charges.reduce((sum, charge) => {
    const amt = typeof charge.amount === 'number' ? charge.amount : parseFloat(String(charge.amount || 0));
    return sum + (Number.isFinite(amt) ? amt : 0);
  }, 0);
  return Math.round(total * 100) / 100;
}

/**
 * Calculate gross billable total for a job (Drafting Time @ $85/hr + Custom Charges),
 * including any live in-progress timer session.
 */
export function calculateJobGrossInvoiceAmount(job: Job, nowTimestamp?: number): number {
  const loggedBillable = calculateJobBillableAmount(job, nowTimestamp);
  const customChargesTotal = calculateJobCustomChargesTotal(job);
  return Math.max(0, Math.round((loggedBillable + customChargesTotal) * 100) / 100);
}

/**
 * Calculate net amount due for invoicing (Drafting Time @ $85/hr + Custom Charges minus Deposit Collected).
 */
export function calculateJobNetInvoiceAmount(job: Job, nowTimestamp?: number): number {
  const grossTotal = calculateJobGrossInvoiceAmount(job, nowTimestamp);
  const deposit = calculateJobDepositAmount(job);
  return Math.max(0, Math.round((grossTotal - deposit) * 100) / 100);
}

/**
 * Generate & download CSV report for the invoicing team
 */
export function exportInvoicingCSV(jobs: Job[], selectedJobId?: string) {
  const jobsToExport = selectedJobId ? jobs.filter(j => j.id === selectedJobId) : jobs;

  const headers = [
    'Job Number',
    'Customer Name',
    'Customer Email',
    'Assigned Drafter',
    'House Style',
    'Square Footage',
    'Current Phase',
    'Hourly Rate ($)',
    'Total Seconds Logged',
    'Total Hours Logged',
    'Drafting Billable Subtotal ($)',
    'Custom Additions / Charges ($)',
    'Custom Charge Reasons',
    'Gross Billable Total ($)',
    'Deposit Collected ($)',
    'Deposit Notes / Ref',
    'Net Balance Due / Invoice Amount ($)',
    'Invoice Status',
    'Total Completed Sessions',
    'Last Activity Date'
  ];

  const rows = jobsToExport.map(job => {
    const totalSec = calculateJobTotalSeconds(job);
    const totalHours = (totalSec / 3600).toFixed(2);
    const draftingBillable = calculateJobBillableAmount(job);
    const customChargesTotal = calculateJobCustomChargesTotal(job);
    const customChargeNotes = (job.custom_charges || [])
      .map(c => `$${Number(c.amount || 0).toFixed(2)}: ${c.note}`)
      .join(' | ');
    const effectiveGross = Math.round((draftingBillable + customChargesTotal) * 100) / 100;
    const deposit = calculateJobDepositAmount(job);
    const netDue = Math.max(0, effectiveGross - deposit).toFixed(2);
    const rate = (job.hourly_rate || STANDARD_DRAFTING_HOURLY_RATE).toFixed(2);
    const sessionsCount = (job.time_logs || []).length;

    return [
      `"${job.job_number}"`,
      `"${job.customer_name.replace(/"/g, '""')}"`,
      `"${job.customer_email}"`,
      `"${job.assigned_drafter.replace(/"/g, '""')}"`,
      `"${job.style.replace(/"/g, '""')}"`,
      `"${(job.sq_ft_goal || (job.sq_ft > 0 ? String(job.sq_ft) : 'N/A')).replace(/"/g, '""')}"`,
      `"${job.current_status}"`,
      rate,
      totalSec,
      totalHours,
      draftingBillable.toFixed(2),
      customChargesTotal.toFixed(2),
      `"${customChargeNotes.replace(/"/g, '""')}"`,
      effectiveGross.toFixed(2),
      deposit.toFixed(2),
      `"${(job.deposit_notes || (job.deposit_date ? `Paid on ${job.deposit_date}` : '')).replace(/"/g, '""')}"`,
      netDue,
      `"${job.invoice_status || 'Uninvoiced'}"`,
      sessionsCount,
      `"${new Date().toLocaleDateString()}"`
    ];
  });

  // Detailed Sessions Breakdown section at bottom of CSV
  const sessionHeaders = [
    '',
    '--- DETAILED TIME ENTRY LOGS ---',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    ''
  ];

  const sessionSubHeaders = [
    'Job Number',
    'Customer Name',
    'Drafter Name',
    'Billing Category',
    'Task Description / Notes',
    'Start Time',
    'End Time',
    'Raw Duration (HH:MM:SS)',
    'Billable Hours',
    'Hourly Rate ($)',
    'Session Total ($)'
  ];

  const sessionRows: string[][] = [];
  jobsToExport.forEach(job => {
    const defaultRate = job.hourly_rate || 85;
    (job.time_logs || []).forEach(log => {
      const rate = log.hourlyRate || defaultRate;
      const rawHours = (log.durationSeconds / 3600);
      const billableHrs = typeof log.billableHours === 'number' ? log.billableHours : Number(rawHours.toFixed(2));
      const sessionTotal = typeof log.billableAmount === 'number' 
        ? log.billableAmount.toFixed(2) 
        : (billableHrs * rate).toFixed(2);

      sessionRows.push([
        `"${job.job_number}"`,
        `"${job.customer_name.replace(/"/g, '""')}"`,
        `"${log.drafterName.replace(/"/g, '""')}"`,
        `"${(log.billingCategory || 'Standard CAD Drafting').replace(/"/g, '""')}"`,
        `"${(log.taskDescription || 'CAD Drafting & Revisions').replace(/"/g, '""')}"`,
        `"${new Date(log.startTime).toLocaleString()}"`,
        log.endTime ? `"${new Date(log.endTime).toLocaleString()}"` : '"IN PROGRESS"',
        `"${formatSecondsToHHMMSS(log.durationSeconds)}"`,
        billableHrs.toFixed(2),
        rate.toFixed(2),
        sessionTotal
      ]);
    });
  });

  const csvContent = [
    headers.join(','),
    ...rows.map(r => r.join(',')),
    '',
    sessionHeaders.join(','),
    sessionSubHeaders.join(','),
    ...sessionRows.map(r => r.join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  const filename = selectedJobId 
    ? `PlanStore_Invoice_Job_${jobsToExport[0]?.job_number || 'export'}_${new Date().toISOString().slice(0, 10)}.csv`
    : `PlanStore_Full_Invoicing_Report_${new Date().toISOString().slice(0, 10)}.csv`;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface StaffActiveWorkItem {
  kind: 'job' | 'delegated_task' | 'dev_project';
  label: string;
  sublabel?: string;
  jobId?: string;
  startTime?: string;
  elapsedSeconds: number;
  isPaused: boolean;
}

export interface StaffActiveWorkSummary {
  activeItem: StaffActiveWorkItem | null;
  assignedJobsCount: number;
  openTasksCount: number;
}

function matchesStaffName(rawName: string | undefined | null, staff: StaffUser): boolean {
  const raw = (rawName || '').toLowerCase().trim();
  const full = (staff.name || '').toLowerCase().trim();
  const first = full.split(' ')[0]?.trim() || '';
  if (!raw || !full) return false;
  if (raw === full || (first.length >= 2 && raw === first)) return true;
  if (raw.includes(full) || full.includes(raw)) return true;
  const parts = raw.split(',').map(p => p.trim()).filter(Boolean);
  return parts.some(p => p === full || (first.length >= 2 && (p === first || p.startsWith(`${first} `))));
}

/**
 * Resolves what a specific staff member is actively working on right now (running job timer,
 * running delegated task timer, Greg's dev project timer, or paused-on-break timer)
 * along with their active assigned plans & open delegated task counts.
 */
export function getStaffActiveWork(
  staff: StaffUser,
  jobs: Job[],
  devCards: GregDevProjectCard[] = [],
  nowTimestamp: number = Date.now()
): StaffActiveWorkSummary {
  const activeJobs = jobs.filter(j => !j.is_archived && j.invoice_status !== 'Paid');

  const assignedJobsCount = activeJobs.filter(j => matchesStaffName(j.assigned_drafter, staff)).length;

  let openTasksCount = 0;
  let runningTaskItem: StaffActiveWorkItem | null = null;
  let runningJobItem: StaffActiveWorkItem | null = null;
  let pausedJobItem: StaffActiveWorkItem | null = null;

  for (const job of jobs) {
    // Check delegated tasks assigned to this staff member
    for (const task of job.delegated_tasks || []) {
      const isTaskOpen =
        task.status !== 'Completed' &&
        task.status !== 'Under Review' &&
        !task.isReviewed &&
        !task.completedAt;
      const isAssignedToStaff =
        matchesStaffName(task.assignedTo, staff) ||
        (Boolean(task.assignedToEmail) &&
          Boolean(staff.email) &&
          task.assignedToEmail!.toLowerCase().trim() === staff.email.toLowerCase().trim());

      if (isTaskOpen && isAssignedToStaff && !job.is_archived && job.invoice_status !== 'Paid') {
        openTasksCount++;
      }

      if (isTaskOpen && !runningTaskItem) {
        const staffJobTimerForTask = getJobActiveTimers(job).find(
          t => t.delegatedTaskId === task.id && doesTimerEntryMatchStaff(t, staff)
        );
        const taskTimerStart =
          staffJobTimerForTask?.startTime ||
          (task.activeTimerStart && (
            task.activeTimerDrafterName
              ? doesSingleDrafterNameMatch(task.activeTimerDrafterName, staff)
              : isAssignedToStaff
          )
            ? task.activeTimerStart
            : undefined);

        if (taskTimerStart) {
          const startMs = new Date(taskTimerStart).getTime();
          const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowTimestamp - startMs) / 1000));
          runningTaskItem = {
            kind: 'delegated_task',
            label: `${job.job_number} — ${task.componentTitle}`,
            sublabel: job.customer_name,
            jobId: job.id,
            startTime: taskTimerStart,
            elapsedSeconds: elapsed,
            isPaused: false
          };
        }
      }
    }

    // Check active running job-level timer strictly owned by this staff member
    if (!runningJobItem) {
      const staffTimer = getStaffActiveTimerOnJob(job, staff);
      if (staffTimer?.startTime) {
        const startMs = new Date(staffTimer.startTime).getTime();
        const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowTimestamp - startMs) / 1000));
        runningJobItem = {
          kind: 'job',
          label: `${job.job_number} (${job.customer_name})`,
          sublabel: staffTimer.task || job.current_status,
          jobId: job.id,
          startTime: staffTimer.startTime,
          elapsedSeconds: elapsed,
          isPaused: false
        };
      }
    }

    // Check paused-on-break timer strictly owned by this staff member
    if (!pausedJobItem) {
      const staffPaused = getStaffPausedTimerOnJob(job, staff);
      if (staffPaused) {
        pausedJobItem = {
          kind: 'job',
          label: `${job.job_number} (${job.customer_name})`,
          sublabel: staffPaused.task || 'Paused on Break',
          jobId: job.id,
          elapsedSeconds: staffPaused.elapsedSeconds || 0,
          isPaused: true
        };
      }
    }
  }

  // Check Greg's Dev Project timers if inspecting Greg
  let devTimerItem: StaffActiveWorkItem | null = null;
  const isGreg =
    staff.id === 'staff-greg' ||
    (staff.email || '').toLowerCase().trim() === 'arkcwd@gmail.com' ||
    (staff.name || '').toLowerCase().includes('greg hyatt');
  if (isGreg && devCards.length > 0) {
    const runningCard = devCards.find(c => c.isActive && c.activeTimerStart);
    if (runningCard && runningCard.activeTimerStart) {
      const startMs = new Date(runningCard.activeTimerStart).getTime();
      const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowTimestamp - startMs) / 1000));
      devTimerItem = {
        kind: 'dev_project',
        label: runningCard.projectType,
        sublabel: runningCard.currentNotes || 'Dev Timer Active',
        startTime: runningCard.activeTimerStart,
        elapsedSeconds: elapsed,
        isPaused: false
      };
    }
  }

  return {
    activeItem: runningTaskItem || runningJobItem || devTimerItem || pausedJobItem,
    assignedJobsCount,
    openTasksCount
  };
}

/**
 * Unified real-time online check combining Firestore presence heartbeat, live running timers,
 * and active clocked-in/on-break shifts so working drafters never falsely show Offline when
 * their browser tab is backgrounded behind CAD software.
 */
export function isStaffOnlineWithActivity(
  staff: StaffUser | null | undefined,
  jobs: Job[],
  timeCards: TimeCardShift[],
  devCards: GregDevProjectCard[] = [],
  nowTimestamp: number = Date.now()
): boolean {
  if (!staff) return false;
  const activeShift = timeCards.find(
    tc => isShiftForStaff(tc, staff) && (tc.status === 'clocked_in' || tc.status === 'on_break')
  );
  const work = getStaffActiveWork(staff, jobs, devCards, nowTimestamp);
  const hasActiveTimer = Boolean(work.activeItem && !work.activeItem.isPaused);
  return isStaffCurrentlyOnline(staff, nowTimestamp, {
    hasActiveTimer,
    activeTimerStart: work.activeItem?.startTime,
    hasActiveShift: Boolean(activeShift),
    activeShiftStart: activeShift?.clockInTime
  });
}

export type StaffAvailabilityState = 'working' | 'on_break' | 'online_idle' | 'offline';

export interface StaffAvailabilityInfo {
  state: StaffAvailabilityState;
  /** True ONLY when the person is actively clocked in (not on break) or actively running a work timer */
  isActivelyWorking: boolean;
  /** True when clocked in, on break, running a timer, or has a fresh browser session */
  isOnline: boolean;
  isClockedIn: boolean;
  isOnBreak: boolean;
  hasRunningTimer: boolean;
  /** Concise status pill label */
  label: string;
  /** Short descriptor for select options & tooltips */
  optionSuffix: string;
  /** Secondary contextual detail (e.g., "Clocked in 8:05 AM", "Lunch • 12m", "Not clocked in", "Last seen 2h ago") */
  detail: string;
  /** Human-friendly warning shown before messaging or assigning a task to someone not actively working */
  notWorkingReason?: string;
  activeShift?: TimeCardShift;
  shiftElapsedSeconds: number;
  breakElapsedSeconds: number;
  breakNote?: string;
  activeWork: StaffActiveWorkSummary;
  /** Lower rank sorts higher: 0 = working+timer, 1 = clocked in, 2 = on break, 3 = online not clocked in, 4 = offline */
  sortRank: number;
}

export interface TeamAvailabilityEntry {
  staff: StaffUser;
  availability: StaffAvailabilityInfo;
}

export interface TeamAvailabilitySummary {
  entries: TeamAvailabilityEntry[];
  working: TeamAvailabilityEntry[];
  onBreak: TeamAvailabilityEntry[];
  onlineIdle: TeamAvailabilityEntry[];
  offline: TeamAvailabilityEntry[];
  workingCount: number;
  onBreakCount: number;
  onlineIdleCount: number;
  offlineCount: number;
  onlineCount: number;
  totalCount: number;
}

/**
 * Computes a team member's real-time working availability by combining active shift clock-in/break
 * status, running project/task/dev timers, and live browser session heartbeat.
 */
export function getStaffAvailabilityStatus(
  staff: StaffUser | null | undefined,
  jobs: Job[],
  timeCards: TimeCardShift[],
  devCards: GregDevProjectCard[] = [],
  nowTimestamp: number = Date.now()
): StaffAvailabilityInfo {
  const emptyWork: StaffActiveWorkSummary = { activeItem: null, assignedJobsCount: 0, openTasksCount: 0 };
  if (!staff) {
    return {
      state: 'offline',
      isActivelyWorking: false,
      isOnline: false,
      isClockedIn: false,
      isOnBreak: false,
      hasRunningTimer: false,
      label: 'Offline',
      optionSuffix: 'Offline',
      detail: 'Offline',
      notWorkingReason: 'currently offline and not clocked in',
      shiftElapsedSeconds: 0,
      breakElapsedSeconds: 0,
      activeWork: emptyWork,
      sortRank: 4
    };
  }

  // Find a fresh active shift (within 16h so forgotten shifts from prior days don't appear active)
  const matchingShift = timeCards.find(tc => {
    if (!isShiftForStaff(tc, staff)) return false;
    if (tc.status !== 'clocked_in' && tc.status !== 'on_break') return false;
    if (!tc.clockInTime) return true;
    const startMs = new Date(tc.clockInTime).getTime();
    return Number.isNaN(startMs) || (nowTimestamp - startMs) <= ACTIVE_SESSION_MAX_AGE_MS;
  });

  const activeWork = getStaffActiveWork(staff, jobs, devCards, nowTimestamp);
  const rawRunningTimer = Boolean(activeWork.activeItem && !activeWork.activeItem.isPaused);
  const hasRunningTimer = Boolean(
    rawRunningTimer &&
      (!activeWork.activeItem?.startTime ||
        (() => {
          const sMs = new Date(activeWork.activeItem!.startTime!).getTime();
          return Number.isNaN(sMs) || (nowTimestamp - sMs) <= ACTIVE_SESSION_MAX_AGE_MS;
        })())
  );

  const isHeartbeatOnline = Boolean(
    staff.isOnline &&
      staff.lastSeenAt &&
      (() => {
        const seenMs = new Date(staff.lastSeenAt!).getTime();
        return !Number.isNaN(seenMs) && (nowTimestamp - seenMs) <= ONLINE_PRESENCE_TTL_MS;
      })()
  );

  const isOnBreak = matchingShift?.status === 'on_break';
  const isClockedIn = matchingShift?.status === 'clocked_in';

  const openBreak = isOnBreak ? (matchingShift?.breaks || []).find(b => !b.endTime) : undefined;
  const breakNote = openBreak?.note?.trim() || undefined;
  const breakElapsedSeconds = openBreak?.startTime
    ? Math.max(0, Math.floor((nowTimestamp - new Date(openBreak.startTime).getTime()) / 1000))
    : 0;
  const shiftElapsedSeconds = matchingShift ? calculateShiftWorkSeconds(matchingShift, nowTimestamp) : 0;

  if (isOnBreak && matchingShift) {
    const breakMins = Math.max(1, Math.floor(breakElapsedSeconds / 60));
    const breakTimeStr = openBreak?.startTime ? formatTimeOnly(openBreak.startTime) : '';
    const detail = breakNote
      ? `${breakNote} • ${breakMins}m`
      : breakTimeStr
      ? `Break since ${breakTimeStr} (${breakMins}m)`
      : `On break (${breakMins}m)`;
    return {
      state: 'on_break',
      isActivelyWorking: false,
      isOnline: true,
      isClockedIn: false,
      isOnBreak: true,
      hasRunningTimer: false,
      label: 'On Break',
      optionSuffix: breakNote ? `On Break — ${breakNote}` : 'On Break',
      detail,
      notWorkingReason: breakNote
        ? `currently on break (${breakNote}, ${breakMins}m)`
        : `currently on break (${breakMins}m)`,
      activeShift: matchingShift,
      shiftElapsedSeconds,
      breakElapsedSeconds,
      breakNote,
      activeWork,
      sortRank: 2
    };
  }

  if (isClockedIn || hasRunningTimer) {
    const clockInStr = matchingShift?.clockInTime ? formatTimeOnly(matchingShift.clockInTime) : '';
    const detail = clockInStr
      ? `Clocked in ${clockInStr}`
      : hasRunningTimer
      ? 'Active timer running'
      : 'Clocked in & working';
    return {
      state: 'working',
      isActivelyWorking: true,
      isOnline: true,
      isClockedIn,
      isOnBreak: false,
      hasRunningTimer,
      label: 'Working',
      optionSuffix: isClockedIn ? 'Clocked In & Working' : 'Actively Working',
      detail,
      activeShift: matchingShift,
      shiftElapsedSeconds,
      breakElapsedSeconds: 0,
      activeWork,
      sortRank: hasRunningTimer ? 0 : 1
    };
  }

  if (isHeartbeatOnline) {
    return {
      state: 'online_idle',
      isActivelyWorking: false,
      isOnline: true,
      isClockedIn: false,
      isOnBreak: false,
      hasRunningTimer: false,
      label: 'Not Clocked In',
      optionSuffix: 'Logged In — Not Clocked In',
      detail: 'Logged in • Not clocked in',
      notWorkingReason: 'logged in right now, but not actively clocked in to work',
      shiftElapsedSeconds: 0,
      breakElapsedSeconds: 0,
      activeWork,
      sortRank: 3
    };
  }

  const lastSeenLabel = staff.lastSeenAt ? formatRelativeLastSeen(staff.lastSeenAt, nowTimestamp) : '';
  return {
    state: 'offline',
    isActivelyWorking: false,
    isOnline: false,
    isClockedIn: false,
    isOnBreak: false,
    hasRunningTimer: false,
    label: 'Offline',
    optionSuffix: 'Offline',
    detail: lastSeenLabel && lastSeenLabel !== 'No recent session' ? `Seen ${lastSeenLabel}` : 'Clocked out / Offline',
    notWorkingReason:
      lastSeenLabel && lastSeenLabel !== 'No recent session'
        ? `currently offline & not clocked in (last seen ${lastSeenLabel})`
        : 'currently offline & not clocked in',
    shiftElapsedSeconds: 0,
    breakElapsedSeconds: 0,
    activeWork,
    sortRank: 4
  };
}

/**
 * Returns the full studio team sorted by real-time availability (Actively Working first)
 * along with live status buckets and counts.
 */
export function getTeamAvailabilityRoster(
  staffList: StaffUser[],
  jobs: Job[],
  timeCards: TimeCardShift[],
  devCards: GregDevProjectCard[] = [],
  nowTimestamp: number = Date.now()
): TeamAvailabilitySummary {
  const activeRoster = (staffList || []).filter(
    s => s && s.status !== 'inactive' && !isLegacyMockStaffDoc(s) && !isStaffDeleted(s)
  );

  const entries: TeamAvailabilityEntry[] = activeRoster
    .map(staff => ({
      staff,
      availability: getStaffAvailabilityStatus(staff, jobs, timeCards, devCards, nowTimestamp)
    }))
    .sort((a, b) => {
      if (a.availability.sortRank !== b.availability.sortRank) {
        return a.availability.sortRank - b.availability.sortRank;
      }
      return (a.staff.name || '').localeCompare(b.staff.name || '');
    });

  const working = entries.filter(e => e.availability.state === 'working');
  const onBreak = entries.filter(e => e.availability.state === 'on_break');
  const onlineIdle = entries.filter(e => e.availability.state === 'online_idle');
  const offline = entries.filter(e => e.availability.state === 'offline');

  return {
    entries,
    working,
    onBreak,
    onlineIdle,
    offline,
    workingCount: working.length,
    onBreakCount: onBreak.length,
    onlineIdleCount: onlineIdle.length,
    offlineCount: offline.length,
    onlineCount: working.length + onBreak.length + onlineIdle.length,
    totalCount: entries.length
  };
}

export const JOB_TIMER_INTENTS_STORAGE_KEY = 'myplanstore_job_timer_intents_v1';

export type JobTimerIntent =
  | {
      state: 'running';
      drafterKey?: string;
      active_timer_start: string;
      active_timer_task?: string;
      active_timer_drafter_id?: string;
      active_timer_drafter_name?: string;
      active_timer_delegated_task_id?: string;
      updatedAtMs: number;
    }
  | {
      state: 'stopped';
      drafterKey?: string;
      stoppedAt: string;
      pausedByBreak?: boolean;
      paused_timer_task?: string;
      paused_timer_drafter_id?: string;
      paused_timer_drafter_name?: string;
      updatedAtMs: number;
    };

export function getStoredJobTimerIntents(): Record<string, JobTimerIntent> {
  try {
    const raw = localStorage.getItem(JOB_TIMER_INTENTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStoredJobTimerIntents(intents: Record<string, JobTimerIntent>): void {
  try {
    localStorage.setItem(JOB_TIMER_INTENTS_STORAGE_KEY, JSON.stringify(intents));
  } catch {
    // ignore storage errors
  }
}

export function recordJobTimerIntent(jobId: string, intent: JobTimerIntent): void {
  if (!jobId) return;
  const intents = getStoredJobTimerIntents();
  intents[jobId] = intent;
  saveStoredJobTimerIntents(intents);
}

export function clearJobTimerIntent(jobId: string): void {
  if (!jobId) return;
  const intents = getStoredJobTimerIntents();
  if (jobId in intents) {
    delete intents[jobId];
    saveStoredJobTimerIntents(intents);
  }
}

