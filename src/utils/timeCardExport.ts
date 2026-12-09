import { TimeCardShift, StaffUser, Job, EmployeeWeeklySummary, TimeCardBreak, GregDevProjectCard, GregDevTimeEntry } from '../types';

/**
 * Application Time Zone: Arkansas is located in US Central Time (America/Chicago).
 * All clock in, clock out, break times, and time cards are standardized to Central Time (CT).
 */
export const ARKANSAS_TIMEZONE = 'America/Chicago';

/**
 * Matches a TimeCardShift to a StaffUser across devices by canonical staffId or full name
 */
export function isShiftForStaff(shift: TimeCardShift, staff?: StaffUser | null): boolean {
  if (!shift || !staff) return false;
  if (shift.staffId && staff.id && shift.staffId === staff.id) return true;
  const shiftName = (shift.staffName || '').trim().toLowerCase();
  const staffName = (staff.name || '').trim().toLowerCase();
  if (!shiftName || !staffName) return false;
  if (shiftName === staffName) return true;
  // Handle shorthand first-name records in either direction (e.g. "James" <-> "James Smith")
  // while never colliding two different people who both have different last names.
  const shiftParts = shiftName.split(/\s+/).filter(Boolean);
  const staffParts = staffName.split(/\s+/).filter(Boolean);
  if (shiftParts.length === 1 && staffParts.length >= 1 && shiftParts[0].length >= 3 && shiftParts[0] === staffParts[0]) {
    return true;
  }
  if (staffParts.length === 1 && shiftParts.length >= 1 && staffParts[0].length >= 3 && staffParts[0] === shiftParts[0]) {
    return true;
  }
  return false;
}

/**
 * Returns a date formatted as YYYY-MM-DD in Arkansas Central Time (prevents UTC timezone date jumps)
 */
export function getLocalDateString(d: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: ARKANSAS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(d);
  } catch {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

/**
 * Returns Monday 00:00:00 of the week containing the given date
 */
export function getStartOfWeek(d: Date = new Date()): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const diff = date.getDate() - (day === 0 ? 6 : day - 1);
  const monday = new Date(date);
  monday.setDate(diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

/**
 * Returns Sunday 23:59:59.999 of the week containing the given date
 */
export function getEndOfWeek(d: Date = new Date()): Date {
  const monday = getStartOfWeek(d);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return sunday;
}

/**
 * Returns true if the YYYY-MM-DD date string falls inside the [weekStart, weekEnd] range
 */
export function isDateInWeek(dateStr: string, weekStart: Date, weekEnd: Date): boolean {
  if (!dateStr) return false;
  const parts = dateStr.split('-').map(Number);
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return false;
  // Local noon to avoid DST or midnight edge crossings
  const shiftDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  return shiftDate.getTime() >= weekStart.getTime() && shiftDate.getTime() <= weekEnd.getTime();
}

/**
 * Format date range e.g. "Sep 7 – Sep 13, 2026" in Arkansas Central Time
 */
export function getWeekDateRangeLabel(targetDate: Date = new Date()): string {
  const start = getStartOfWeek(targetDate);
  const end = getEndOfWeek(targetDate);
  const sMonth = start.toLocaleDateString('en-US', { timeZone: ARKANSAS_TIMEZONE, month: 'short' });
  const sDay = start.toLocaleDateString('en-US', { timeZone: ARKANSAS_TIMEZONE, day: 'numeric' });
  const eMonth = end.toLocaleDateString('en-US', { timeZone: ARKANSAS_TIMEZONE, month: 'short' });
  const eDay = end.toLocaleDateString('en-US', { timeZone: ARKANSAS_TIMEZONE, day: 'numeric' });
  const year = end.toLocaleDateString('en-US', { timeZone: ARKANSAS_TIMEZONE, year: 'numeric' });
  if (sMonth === eMonth) {
    return `${sMonth} ${sDay} – ${eDay}, ${year}`;
  }
  return `${sMonth} ${sDay} – ${eMonth} ${eDay}, ${year}`;
}

/**
 * Biweekly Pay Period Anchor:
 * Company operates on a 2-week (14-day) pay period with Friday paydays.
 * Confirmed Payday Anchor: Friday, December 4, 2026 ('2026-12-04').
 * Each 14-day pay period runs Saturday through Payday Friday (e.g. Nov 21 – Dec 4, 2026; Dec 5 – Dec 18, 2026).
 */
export const BIWEEKLY_PAYDAY_ANCHOR = '2026-12-04';
export const BIWEEKLY_PERIOD_DAYS = 14;

function ymdToDayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}

function dayNumberToYmd(dayNum: number): string {
  const dt = new Date(dayNum * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortMonthDay(dateStr: string, includeYear: boolean = false): string {
  if (!dateStr) return '--';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const d = new Date(Date.UTC(year, month - 1, day, 18, 0, 0));
  return d.toLocaleDateString('en-US', {
    timeZone: ARKANSAS_TIMEZONE,
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {})
  });
}

export function formatDateRangeLabel(startDate: string, endDate: string): string {
  if (!startDate && !endDate) return 'All History';
  if (startDate && !endDate) return `From ${formatShortMonthDay(startDate, true)}`;
  if (!startDate && endDate) return `Through ${formatShortMonthDay(endDate, true)}`;
  if (startDate === endDate) return formatShortMonthDay(startDate, true);

  const [sy] = startDate.split('-').map(Number);
  const [ey] = endDate.split('-').map(Number);
  if (sy === ey) {
    return `${formatShortMonthDay(startDate, false)} – ${formatShortMonthDay(endDate, true)}`;
  }
  return `${formatShortMonthDay(startDate, true)} – ${formatShortMonthDay(endDate, true)}`;
}

export interface BiweeklyPayPeriod {
  id: string;
  startDate: string; // 'YYYY-MM-DD' (Saturday)
  endDate: string;   // 'YYYY-MM-DD' (Payday Friday)
  paydayDate: string; // 'YYYY-MM-DD' (Friday)
  label: string;      // e.g. 'Nov 21 – Dec 4, 2026'
  shortLabel: string; // e.g. 'Nov 21 – Dec 4'
  offsetFromCurrent: number; // 0 = current, -1 = previous, +1 = next
  isCurrent: boolean;
}

/**
 * Returns the 2-week (14-day) biweekly pay period containing `referenceDate`,
 * optionally shifted by `periodOffsetDelta` pay periods (e.g. -1 for previous pay period).
 */
export function getBiweeklyPayPeriod(
  referenceDate: Date | string = new Date(),
  periodOffsetDelta: number = 0
): BiweeklyPayPeriod {
  const todayStr = getLocalDateString(new Date());
  const refStr = typeof referenceDate === 'string' ? referenceDate : getLocalDateString(referenceDate);

  const anchorEndDay = ymdToDayNumber(BIWEEKLY_PAYDAY_ANCHOR);
  const anchorStartDay = anchorEndDay - (BIWEEKLY_PERIOD_DAYS - 1); // 2026-11-21 (Saturday)

  const todayPeriodIdx = Math.floor((ymdToDayNumber(todayStr) - anchorStartDay) / BIWEEKLY_PERIOD_DAYS);
  const refPeriodIdx = Math.floor((ymdToDayNumber(refStr) - anchorStartDay) / BIWEEKLY_PERIOD_DAYS) + periodOffsetDelta;

  const startDay = anchorStartDay + refPeriodIdx * BIWEEKLY_PERIOD_DAYS;
  const endDay = startDay + (BIWEEKLY_PERIOD_DAYS - 1);

  const startDate = dayNumberToYmd(startDay);
  const endDate = dayNumberToYmd(endDay);
  const offsetFromCurrent = refPeriodIdx - todayPeriodIdx;

  return {
    id: `${startDate}_${endDate}`,
    startDate,
    endDate,
    paydayDate: endDate,
    label: formatDateRangeLabel(startDate, endDate),
    shortLabel: `${formatShortMonthDay(startDate, false)} – ${formatShortMonthDay(endDate, false)}`,
    offsetFromCurrent,
    isCurrent: offsetFromCurrent === 0
  };
}

/**
 * Generates a list of recent biweekly pay periods (including current, previous periods, and optional next).
 */
export function getRecentBiweeklyPayPeriods(periodsBack: number = 10, periodsForward: number = 0): BiweeklyPayPeriod[] {
  const list: BiweeklyPayPeriod[] = [];
  for (let delta = periodsForward; delta >= -periodsBack; delta--) {
    list.push(getBiweeklyPayPeriod(new Date(), delta));
  }
  return list;
}

/**
 * Checks whether a YYYY-MM-DD local date string falls within optional [startDate, endDate] inclusive bounds.
 */
export function isDateInRange(dateStr?: string, startDate?: string, endDate?: string): boolean {
  if (!dateStr) return false;
  const clean = dateStr.slice(0, 10);
  if (startDate && clean < startDate.slice(0, 10)) return false;
  if (endDate && clean > endDate.slice(0, 10)) return false;
  return true;
}

/**
 * Checks if a shift or log staff name matches a StaffUser cleanly (handles full name or first-name shorthand
 * without colliding two different people who have different last names).
 */
export function doesStaffNameMatch(candidateName: string | undefined | null, staff?: StaffUser | null): boolean {
  if (!candidateName || !staff) return false;
  const cand = candidateName.trim().toLowerCase();
  const full = (staff.name || '').trim().toLowerCase();
  if (!cand || !full) return false;
  if (cand === full) return true;
  const candParts = cand.split(/\s+/).filter(Boolean);
  const staffParts = full.split(/\s+/).filter(Boolean);
  if (candParts.length === 1 && staffParts.length >= 1 && candParts[0].length >= 3 && candParts[0] === staffParts[0]) {
    return true;
  }
  if (staffParts.length === 1 && candParts.length >= 1 && staffParts[0].length >= 3 && staffParts[0] === candParts[0]) {
    return true;
  }
  if (cand.includes(full) || full.includes(cand)) {
    return true;
  }
  return false;
}

export function isStaffGregHyatt(staff?: StaffUser | null): boolean {
  if (!staff) return false;
  const id = (staff.id || '').toLowerCase();
  const email = (staff.email || '').toLowerCase().trim();
  const name = (staff.name || '').toLowerCase().trim();
  return id === 'staff-greg' || email === 'arkcwd@gmail.com' || name.includes('greg hyatt');
}

/**
 * Format ISO date string into standard Arkansas time "8:30 AM" or "8:30 AM CT"
 */
export function formatTimeOnly(isoString?: string, includeZone: boolean = false): string {
  if (!isoString) return '--:--';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '--:--';
    const timeFormatted = d.toLocaleTimeString('en-US', {
      timeZone: ARKANSAS_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
    return includeZone ? `${timeFormatted} CT` : timeFormatted;
  } catch {
    return '--:--';
  }
}

/**
 * Format ISO date string into standard short date in Arkansas Central Time "Aug 26, 2026"
 */
export function formatDateOnly(dateStr: string): string {
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    if (!year || !month || !day) return dateStr;
    const d = new Date(Date.UTC(year, month - 1, day, 18, 0, 0));
    return d.toLocaleDateString('en-US', {
      timeZone: ARKANSAS_TIMEZONE,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

/**
 * Format minutes into readable hours & mins
 */
export function formatMinutesToReadable(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0h 0m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

/**
 * Calculate total work seconds for a shift (excluding breaks).
 * - For completed shifts with recorded totalWorkSeconds, uses recorded value.
 * - For active shifts, protects against runaway timers (caps past-day or >16h shifts).
 */
export function calculateShiftWorkSeconds(shift: TimeCardShift, nowMs: number = Date.now()): number {
  if (!shift.clockInTime) return 0;

  // If already clocked out with a valid positive recorded total, use it directly
  if (shift.status === 'clocked_out' && typeof shift.totalWorkSeconds === 'number' && shift.totalWorkSeconds > 0 && shift.clockOutTime) {
    return shift.totalWorkSeconds;
  }

  const startMs = new Date(shift.clockInTime).getTime();
  if (isNaN(startMs)) return 0;

  let endMs: number;
  if (shift.clockOutTime) {
    endMs = new Date(shift.clockOutTime).getTime();
  } else {
    // Active shift (clocked_in or on_break)
    const elapsedMs = Math.max(0, nowMs - startMs);
    // Anti-runaway protection: If shift started over 16 hours ago or on a prior day without clocking out,
    // cap at standard 8-hour shift (28,800 sec) so it never blows out to 300+ hours!
    const maxShiftMs = 16 * 3600 * 1000;
    if (elapsedMs > maxShiftMs) {
      endMs = startMs + (8 * 3600 * 1000);
    } else {
      endMs = nowMs;
    }
  }

  const grossSeconds = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const breakSeconds = calculateShiftBreakSeconds(shift, nowMs);

  return Math.max(0, grossSeconds - breakSeconds);
}

/**
 * Calculate total break seconds for a shift.
 * If currently on break, includes live break time (with safety ceiling).
 */
export function calculateShiftBreakSeconds(shift: TimeCardBreak[] | TimeCardShift, nowMs: number = Date.now()): number {
  const breaks: TimeCardBreak[] = Array.isArray(shift) ? shift : (shift.breaks || []);
  const isShiftOnBreak = !Array.isArray(shift) && shift.status === 'on_break';

  if (!breaks || breaks.length === 0) return 0;

  return breaks.reduce((sum, b) => {
    if (!b.startTime) return sum;
    if (b.endTime && typeof b.durationSeconds === 'number' && b.durationSeconds >= 0) {
      return sum + b.durationSeconds;
    }
    const startMs = new Date(b.startTime).getTime();
    if (isNaN(startMs)) return sum;

    let endMs: number;
    if (b.endTime) {
      endMs = new Date(b.endTime).getTime();
    } else if (isShiftOnBreak) {
      // Break currently in progress: cap runaway breaks at 2 hours
      const elapsedBreak = Math.max(0, nowMs - startMs);
      endMs = elapsedBreak > 4 * 3600 * 1000 ? startMs + (1800 * 1000) : nowMs;
    } else {
      endMs = startMs;
    }

    const duration = Math.max(0, Math.floor((endMs - startMs) / 1000));
    return sum + duration;
  }, 0);
}

/**
 * Unified timer session record covering CAD Job blueprint timers (completed + live)
 * and Greg Hyatt's Dev Project timers (completed + live).
 */
export interface EmployeeTimerSession {
  id: string;
  source: 'cad_job' | 'dev_project';
  itemKey: string;
  itemTitle: string;
  itemSublabel?: string;
  jobId?: string;
  jobNumber?: string;
  customerName?: string;
  projectType?: string;
  date: string;       // 'YYYY-MM-DD' in Arkansas CT
  startTime: string;  // ISO string
  endTime?: string;   // ISO string
  durationSeconds: number;
  taskDescription: string;
  isLive: boolean;
}

export interface ProjectTimerRollup {
  itemKey: string;
  source: 'cad_job' | 'dev_project';
  itemTitle: string;
  itemSublabel?: string;
  jobNumber?: string;
  customerName?: string;
  projectType?: string;
  totalSeconds: number;
  sessionCount: number;
  hasLiveTimer: boolean;
  latestStartTime: string;
  sessions: EmployeeTimerSession[];
}

export interface EmployeeDailyActivitySummary {
  date: string; // 'YYYY-MM-DD'
  shifts: TimeCardShift[];
  totalShiftWorkSeconds: number;
  totalBreakSeconds: number;
  totalTimerSeconds: number;
  hasActiveShift: boolean;
  hasLiveTimer: boolean;
  items: ProjectTimerRollup[];
  sessions: EmployeeTimerSession[];
}

export interface EmployeeRangeSummary extends EmployeeWeeklySummary {
  startDate?: string;
  endDate?: string;
  timerSessions: EmployeeTimerSession[];
  projectRollups: ProjectTimerRollup[];
  dailyBreakdown: EmployeeDailyActivitySummary[];
  totalTimerSeconds: number;
}

/**
 * Collects every timer session (completed + live running) executed by `staff`
 * within optional `[startDate, endDate]` (YYYY-MM-DD in Arkansas Central Time).
 */
export function getEmployeeTimerSessionsInRange(
  staff: StaffUser,
  jobs: Job[],
  devEntries: GregDevTimeEntry[] = [],
  devCards: GregDevProjectCard[] = [],
  startDate?: string,
  endDate?: string,
  nowMs: number = Date.now()
): EmployeeTimerSession[] {
  const sessions: EmployeeTimerSession[] = [];

  // 1. CAD Job Blueprint Timers (completed logs + live active timer)
  jobs.forEach(job => {
    const cleanJobNum = (job.job_number || '').replace(/^#/, '');
    const customerLabel = job.project_name || job.customer_name || 'Untitled Project';

    (job.time_logs || []).forEach(log => {
      if (!doesStaffNameMatch(log.drafterName, staff)) return;
      const dateStr = log.startTime
        ? getLocalDateString(new Date(log.startTime))
        : (log.endTime ? getLocalDateString(new Date(log.endTime)) : '');
      if (!dateStr || !isDateInRange(dateStr, startDate, endDate)) return;

      sessions.push({
        id: log.id || `job-log-${job.id}-${log.startTime}`,
        source: 'cad_job',
        itemKey: `job:${job.id}`,
        itemTitle: `#${cleanJobNum}`,
        itemSublabel: customerLabel,
        jobId: job.id,
        jobNumber: cleanJobNum,
        customerName: customerLabel,
        date: dateStr,
        startTime: log.startTime,
        endTime: log.endTime,
        durationSeconds: Math.max(0, log.durationSeconds || 0),
        taskDescription: log.taskDescription || log.delegatedTaskTitle || 'CAD Drafting',
        isLive: false
      });
    });

    // Include currently running active timer on this job if owned by `staff`
    if (job.active_timer_start) {
      const hasExplicit = Boolean(job.active_timer_drafter_id || job.active_timer_drafter_name);
      const isOwnedByStaff =
        (Boolean(job.active_timer_drafter_id) && job.active_timer_drafter_id === staff.id) ||
        (Boolean(job.active_timer_drafter_name) && doesStaffNameMatch(job.active_timer_drafter_name, staff)) ||
        (!hasExplicit && doesStaffNameMatch(job.assigned_drafter, staff));

      if (isOwnedByStaff) {
        const startMs = new Date(job.active_timer_start).getTime();
        if (!Number.isNaN(startMs)) {
          const dateStr = getLocalDateString(new Date(startMs));
          if (isDateInRange(dateStr, startDate, endDate)) {
            const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
            sessions.push({
              id: `live-job-${job.id}`,
              source: 'cad_job',
              itemKey: `job:${job.id}`,
              itemTitle: `#${cleanJobNum}`,
              itemSublabel: customerLabel,
              jobId: job.id,
              jobNumber: cleanJobNum,
              customerName: customerLabel,
              date: dateStr,
              startTime: job.active_timer_start,
              endTime: undefined,
              durationSeconds: elapsedSec,
              taskDescription: job.active_timer_task || `Active Drafting (${job.current_status})`,
              isLive: true
            });
          }
        }
      }
    }
  });

  // 2. Greg Hyatt Dev Project Timers (completed dev entries + live dev cards)
  if (isStaffGregHyatt(staff)) {
    (devEntries || []).forEach(entry => {
      const entryDate = entry.date
        ? entry.date.slice(0, 10)
        : (entry.startTime ? getLocalDateString(new Date(entry.startTime)) : '');
      if (!entryDate || !isDateInRange(entryDate, startDate, endDate)) return;

      const projName = (entry.projectType || 'Other Dev').trim();
      sessions.push({
        id: entry.id || `dev-entry-${entry.startTime}`,
        source: 'dev_project',
        itemKey: `dev:${projName.toLowerCase()}`,
        itemTitle: projName,
        itemSublabel: 'Dev Project Timer',
        projectType: projName,
        date: entryDate,
        startTime: entry.startTime || `${entryDate}T09:00:00`,
        endTime: entry.endTime,
        durationSeconds: Math.max(0, entry.durationSeconds || 0),
        taskDescription: entry.notes || projName,
        isLive: false
      });
    });

    (devCards || []).forEach(card => {
      if (!card.isActive || !card.activeTimerStart) return;
      const startMs = new Date(card.activeTimerStart).getTime();
      if (Number.isNaN(startMs)) return;
      const dateStr = getLocalDateString(new Date(startMs));
      if (!isDateInRange(dateStr, startDate, endDate)) return;

      const projName = (card.projectType || 'Other Dev').trim();
      const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
      sessions.push({
        id: `live-dev-${card.id}`,
        source: 'dev_project',
        itemKey: `dev:${projName.toLowerCase()}`,
        itemTitle: projName,
        itemSublabel: 'Dev Project Timer',
        projectType: projName,
        date: dateStr,
        startTime: card.activeTimerStart,
        endTime: undefined,
        durationSeconds: elapsedSec,
        taskDescription: card.currentNotes || `Active ${projName} Session`,
        isLive: true
      });
    });
  }

  return sessions.sort(
    (a, b) => new Date(b.startTime || b.date).getTime() - new Date(a.startTime || a.date).getTime()
  );
}

/**
 * Groups timer sessions by project/item (e.g. each CAD Job or Greg Dev Project) with totals.
 */
export function rollupTimerSessionsByItem(sessions: EmployeeTimerSession[]): ProjectTimerRollup[] {
  const map = new Map<string, ProjectTimerRollup>();

  for (const s of sessions) {
    const existing = map.get(s.itemKey);
    if (existing) {
      existing.totalSeconds += s.durationSeconds;
      existing.sessionCount += 1;
      existing.hasLiveTimer = existing.hasLiveTimer || s.isLive;
      if ((s.startTime || '') > (existing.latestStartTime || '')) {
        existing.latestStartTime = s.startTime;
      }
      existing.sessions.push(s);
    } else {
      map.set(s.itemKey, {
        itemKey: s.itemKey,
        source: s.source,
        itemTitle: s.itemTitle,
        itemSublabel: s.itemSublabel,
        jobNumber: s.jobNumber,
        customerName: s.customerName,
        projectType: s.projectType,
        totalSeconds: s.durationSeconds,
        sessionCount: 1,
        hasLiveTimer: s.isLive,
        latestStartTime: s.startTime,
        sessions: [s]
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalSeconds - a.totalSeconds);
}

/**
 * Builds day-by-day activity rollups showing every item that had an active timer on that day,
 * the total duration of each timer item, and the total shift time worked on that day.
 */
export function getEmployeeDailyActivityInRange(
  staff: StaffUser,
  allShifts: TimeCardShift[],
  jobs: Job[],
  devEntries: GregDevTimeEntry[] = [],
  devCards: GregDevProjectCard[] = [],
  startDate?: string,
  endDate?: string,
  nowMs: number = Date.now()
): EmployeeDailyActivitySummary[] {
  const rangeShifts = allShifts.filter(
    s => isShiftForStaff(s, staff) && isDateInRange(s.date, startDate, endDate)
  );
  const rangeSessions = getEmployeeTimerSessionsInRange(
    staff,
    jobs,
    devEntries,
    devCards,
    startDate,
    endDate,
    nowMs
  );

  const dayMap = new Map<string, { shifts: TimeCardShift[]; sessions: EmployeeTimerSession[] }>();

  const ensureDay = (dateStr: string) => {
    if (!dayMap.has(dateStr)) {
      dayMap.set(dateStr, { shifts: [], sessions: [] });
    }
    return dayMap.get(dateStr)!;
  };

  rangeShifts.forEach(shift => {
    if (shift.date) ensureDay(shift.date.slice(0, 10)).shifts.push(shift);
  });

  rangeSessions.forEach(session => {
    if (session.date) ensureDay(session.date.slice(0, 10)).sessions.push(session);
  });

  const summaries: EmployeeDailyActivitySummary[] = [];
  dayMap.forEach((bucket, dateStr) => {
    const totalShiftWorkSeconds = bucket.shifts.reduce(
      (sum, sh) => sum + calculateShiftWorkSeconds(sh, nowMs),
      0
    );
    const totalBreakSeconds = bucket.shifts.reduce(
      (sum, sh) => sum + calculateShiftBreakSeconds(sh, nowMs),
      0
    );
    const totalTimerSeconds = bucket.sessions.reduce(
      (sum, ses) => sum + (ses.durationSeconds || 0),
      0
    );
    const items = rollupTimerSessionsByItem(bucket.sessions);

    summaries.push({
      date: dateStr,
      shifts: bucket.shifts.sort(
        (a, b) => new Date(a.clockInTime || a.date).getTime() - new Date(b.clockInTime || b.date).getTime()
      ),
      totalShiftWorkSeconds,
      totalBreakSeconds,
      totalTimerSeconds,
      hasActiveShift: bucket.shifts.some(s => s.status === 'clocked_in' || s.status === 'on_break'),
      hasLiveTimer: bucket.sessions.some(s => s.isLive),
      items,
      sessions: bucket.sessions
    });
  });

  return summaries.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Generates a full summary for any custom date range or biweekly pay period (or all-time when omitted).
 */
export function getEmployeeRangeSummary(
  staff: StaffUser,
  allShifts: TimeCardShift[],
  jobs: Job[],
  devEntries: GregDevTimeEntry[] = [],
  devCards: GregDevProjectCard[] = [],
  startDate?: string,
  endDate?: string,
  nowMs: number = Date.now(),
  regularHourThreshold: number = 80
): EmployeeRangeSummary {
  const staffShifts = allShifts
    .filter(s => isShiftForStaff(s, staff) && isDateInRange(s.date, startDate, endDate))
    .sort((a, b) => new Date(b.clockInTime || b.date).getTime() - new Date(a.clockInTime || a.date).getTime());

  let totalWorkSec = 0;
  let totalBreakSec = 0;
  staffShifts.forEach(shift => {
    totalWorkSec += calculateShiftWorkSeconds(shift, nowMs);
    totalBreakSec += calculateShiftBreakSeconds(shift, nowMs);
  });

  const timerSessions = getEmployeeTimerSessionsInRange(
    staff,
    jobs,
    devEntries,
    devCards,
    startDate,
    endDate,
    nowMs
  );
  const projectRollups = rollupTimerSessionsByItem(timerSessions);
  const dailyBreakdown = getEmployeeDailyActivityInRange(
    staff,
    allShifts,
    jobs,
    devEntries,
    devCards,
    startDate,
    endDate,
    nowMs
  );

  const totalTimerSeconds = timerSessions.reduce((sum, s) => sum + (s.durationSeconds || 0), 0);
  const totalShiftHours = Math.round((totalWorkSec / 3600) * 100) / 100;
  const totalBreakHours = Math.round((totalBreakSec / 3600) * 100) / 100;
  const totalProjectHours = Math.round((totalTimerSeconds / 3600) * 100) / 100;

  const regularHours = Math.min(regularHourThreshold, totalShiftHours);
  const overtimeHours = Math.max(0, Math.round((totalShiftHours - regularHourThreshold) * 100) / 100);
  const rate = typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75;
  const regularPay = regularHours * rate;
  const overtimePay = overtimeHours * (rate * 1.5);
  const estimatedGrossPay = Math.round((regularPay + overtimePay) * 100) / 100;

  return {
    staffId: staff.id,
    staffName: staff.name,
    title: staff.title,
    department: staff.department || 'Drafting',
    hourlyRate: rate,
    totalShiftHours,
    totalBreakHours,
    totalProjectHours,
    regularHours,
    overtimeHours,
    estimatedGrossPay,
    shifts: staffShifts,
    startDate,
    endDate,
    timerSessions,
    projectRollups,
    dailyBreakdown,
    totalTimerSeconds
  };
}

/**
 * Calculate project hours logged by this staff member on jobs within a specific week
 */
export function calculateEmployeeProjectSecondsInWeek(
  staffName: string, 
  jobs: Job[], 
  weekStart: Date, 
  weekEnd: Date
): number {
  const staffLower = staffName.toLowerCase();
  let totalSeconds = 0;

  jobs.forEach(job => {
    (job.time_logs || []).forEach(log => {
      const logDrafter = (log.drafterName || '').toLowerCase();
      if (logDrafter.includes(staffLower) || staffLower.includes(logDrafter)) {
        if (log.startTime) {
          const logDate = new Date(log.startTime);
          if (logDate.getTime() >= weekStart.getTime() && logDate.getTime() <= weekEnd.getTime()) {
            totalSeconds += log.durationSeconds || 0;
          }
        }
      }
    });
  });

  return totalSeconds;
}

/**
 * Calculate all-time project hours logged by this staff member on jobs
 */
export function calculateEmployeeProjectSeconds(staffName: string, jobs: Job[]): number {
  const staffLower = staffName.toLowerCase();
  let totalSeconds = 0;

  jobs.forEach(job => {
    (job.time_logs || []).forEach(log => {
      const logDrafter = (log.drafterName || '').toLowerCase();
      if (logDrafter.includes(staffLower) || staffLower.includes(logDrafter)) {
        totalSeconds += log.durationSeconds || 0;
      }
    });
  });

  return totalSeconds;
}

/**
 * Generate weekly summary for an employee for a specific week (defaults to CURRENT calendar week)
 */
export function getEmployeeWeeklySummary(
  staff: StaffUser,
  allShifts: TimeCardShift[],
  jobs: Job[],
  nowMs: number = Date.now(),
  targetDate: Date = new Date(nowMs)
): EmployeeWeeklySummary {
  const weekStart = getStartOfWeek(targetDate);
  const weekEnd = getEndOfWeek(targetDate);

  // Filter shifts strictly to this employee AND within the specified week
  const staffShifts = allShifts.filter(s => 
    isShiftForStaff(s, staff) && isDateInWeek(s.date, weekStart, weekEnd)
  );

  let totalWorkSec = 0;
  let totalBreakSec = 0;

  staffShifts.forEach(shift => {
    totalWorkSec += calculateShiftWorkSeconds(shift, nowMs);
    totalBreakSec += calculateShiftBreakSeconds(shift, nowMs);
  });

  const totalShiftHours = Math.round((totalWorkSec / 3600) * 100) / 100;
  const totalBreakHours = Math.round((totalBreakSec / 3600) * 100) / 100;
  const projectSec = calculateEmployeeProjectSecondsInWeek(staff.name, jobs, weekStart, weekEnd);
  const totalProjectHours = Math.round((projectSec / 3600) * 100) / 100;

  const regularHours = Math.min(40, totalShiftHours);
  const overtimeHours = Math.max(0, Math.round((totalShiftHours - 40) * 100) / 100);
  const rate = typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75;
  const regularPay = regularHours * rate;
  const overtimePay = overtimeHours * (rate * 1.5);
  const estimatedGrossPay = Math.round((regularPay + overtimePay) * 100) / 100;

  return {
    staffId: staff.id,
    staffName: staff.name,
    title: staff.title,
    department: staff.department || 'Drafting',
    hourlyRate: rate,
    totalShiftHours,
    totalBreakHours,
    totalProjectHours,
    regularHours,
    overtimeHours,
    estimatedGrossPay,
    shifts: staffShifts
  };
}

/**
 * Generate all-time historical summary for an employee across all shifts ever recorded
 */
export function getEmployeeAllTimeSummary(
  staff: StaffUser,
  allShifts: TimeCardShift[],
  jobs: Job[],
  nowMs: number = Date.now()
): EmployeeWeeklySummary {
  const staffShifts = allShifts.filter(s => isShiftForStaff(s, staff));

  let totalWorkSec = 0;
  let totalBreakSec = 0;

  staffShifts.forEach(shift => {
    totalWorkSec += calculateShiftWorkSeconds(shift, nowMs);
    totalBreakSec += calculateShiftBreakSeconds(shift, nowMs);
  });

  const totalShiftHours = Math.round((totalWorkSec / 3600) * 100) / 100;
  const totalBreakHours = Math.round((totalBreakSec / 3600) * 100) / 100;
  const projectSec = calculateEmployeeProjectSeconds(staff.name, jobs);
  const totalProjectHours = Math.round((projectSec / 3600) * 100) / 100;

  const regularHours = Math.min(40, totalShiftHours);
  const overtimeHours = Math.max(0, Math.round((totalShiftHours - 40) * 100) / 100);
  const rate = typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75;
  const regularPay = regularHours * rate;
  const overtimePay = overtimeHours * (rate * 1.5);
  const estimatedGrossPay = Math.round((regularPay + overtimePay) * 100) / 100;

  return {
    staffId: staff.id,
    staffName: staff.name,
    title: staff.title,
    department: staff.department || 'Drafting',
    hourlyRate: rate,
    totalShiftHours,
    totalBreakHours,
    totalProjectHours,
    regularHours,
    overtimeHours,
    estimatedGrossPay,
    shifts: staffShifts
  };
}

export interface AvailableWeekOption {
  id: string;
  label: string;
  weekStart: Date;
  weekEnd: Date;
  isCurrent: boolean;
}

/**
 * Returns available weeks derived from shift records, with the current week always present and first.
 */
export function getAvailableWeeks(allShifts: TimeCardShift[] = []): AvailableWeekOption[] {
  const currentStart = getStartOfWeek(new Date());
  const weekMap = new Map<string, Date>();

  // Always include current week
  weekMap.set(getLocalDateString(currentStart), currentStart);

  // Add all shift dates
  allShifts.forEach(s => {
    if (s.date) {
      const parts = s.date.split('-').map(Number);
      if (parts[0] && parts[1] && parts[2]) {
        const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
        const start = getStartOfWeek(d);
        weekMap.set(getLocalDateString(start), start);
      }
    }
  });

  // Sort descending (most recent week first)
  const sortedStarts = Array.from(weekMap.values()).sort((a, b) => b.getTime() - a.getTime());

  return sortedStarts.map(start => {
    const end = getEndOfWeek(start);
    const isCurrent = start.getTime() === currentStart.getTime();
    const rangeLabel = getWeekDateRangeLabel(start);
    const label = isCurrent ? `Current Week (${rangeLabel})` : `Week of ${rangeLabel}`;
    return {
      id: getLocalDateString(start),
      label,
      weekStart: start,
      weekEnd: end,
      isCurrent
    };
  });
}

/**
 * Export Individual Employee Time Card to CSV (supports biweekly pay period, custom start/end date,
 * project timer sessions, Greg Hyatt daily breakdown, and strict financial exclusion for James & Aaron)
 */
export function exportSingleEmployeeTimeCardCSV(
  staff: StaffUser,
  allShifts: TimeCardShift[],
  jobs: Job[],
  weekStart?: Date,
  weekEnd?: Date,
  periodLabel?: string,
  options?: {
    excludeFinancials?: boolean;
    startDate?: string;
    endDate?: string;
    devEntries?: GregDevTimeEntry[];
    devCards?: GregDevProjectCard[];
  }
) {
  const excludeFinancials = Boolean(options?.excludeFinancials);
  const startDate = options?.startDate || (weekStart ? getLocalDateString(weekStart) : undefined);
  const endDate = options?.endDate || (weekEnd ? getLocalDateString(weekEnd) : undefined);

  let staffShifts = allShifts.filter(s => isShiftForStaff(s, staff));
  if (startDate || endDate) {
    staffShifts = staffShifts.filter(s => isDateInRange(s.date, startDate, endDate));
  }
  staffShifts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const timerSessions = getEmployeeTimerSessionsInRange(
    staff,
    jobs,
    options?.devEntries || [],
    options?.devCards || [],
    startDate,
    endDate
  );
  const totalTimerHours = Math.round(
    (timerSessions.reduce((sum, s) => sum + (s.durationSeconds || 0), 0) / 3600) * 100
  ) / 100;

  const rate = typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75;
  const headers = excludeFinancials
    ? [
        'Date',
        'Day',
        'Employee Name',
        'Job Title',
        'Department',
        'Status',
        'Clock In',
        'Breaks Detail',
        'Break Notes',
        'Total Break (Minutes)',
        'Clock Out',
        'Shift Work (Hours)',
        'Notes'
      ]
    : [
        'Date',
        'Day',
        'Employee Name',
        'Job Title',
        'Department',
        'Status',
        'Clock In',
        'Breaks Detail',
        'Break Notes',
        'Total Break (Minutes)',
        'Clock Out',
        'Shift Work (Hours)',
        'Hourly Rate ($)',
        'Estimated Gross Pay ($)',
        'Notes'
      ];

  let sumWorkHours = 0;
  let sumBreakMins = 0;
  let sumPay = 0;

  const rows = staffShifts.map(shift => {
    const workSec = calculateShiftWorkSeconds(shift);
    const breakSec = calculateShiftBreakSeconds(shift);
    const workHours = Math.round((workSec / 3600) * 100) / 100;
    const breakMins = Math.round(breakSec / 60);
    const pay = Math.round(workHours * rate * 100) / 100;

    sumWorkHours += workHours;
    sumBreakMins += breakMins;
    sumPay += pay;

    const breakDetails = (shift.breaks || []).map(b => {
      const bStart = formatTimeOnly(b.startTime);
      const bEnd = formatTimeOnly(b.endTime);
      const dur = b.endTime 
        ? `${Math.round((new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) / 60000)}m`
        : 'In progress';
      const trimmedNote = (b.note || '').trim();
      return trimmedNote ? `${bStart} to ${bEnd} (${dur}) - ${trimmedNote}` : `${bStart} to ${bEnd} (${dur})`;
    }).join('; ') || 'None';

    const breakNotesOnly = (shift.breaks || [])
      .map(b => (b.note || '').trim())
      .filter(Boolean)
      .join('; ');

    const dayName = new Date(shift.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });

    const baseRow = [
      `"${shift.date}"`,
      `"${dayName}"`,
      `"${staff.name}"`,
      `"${staff.title}"`,
      `"${staff.department || 'Drafting'}"`,
      `"${shift.status === 'clocked_in' ? 'Clocked In' : shift.status === 'on_break' ? 'On Break' : 'Clocked Out'}"`,
      `"${formatTimeOnly(shift.clockInTime)}"`,
      `"${breakDetails.replace(/"/g, '""')}"`,
      `"${breakNotesOnly.replace(/"/g, '""')}"`,
      breakMins,
      `"${formatTimeOnly(shift.clockOutTime)}"`,
      workHours.toFixed(2)
    ];

    if (excludeFinancials) {
      return [...baseRow, `"${(shift.notes || '').replace(/"/g, '""')}"`];
    }

    return [
      ...baseRow,
      rate.toFixed(2),
      pay.toFixed(2),
      `"${(shift.notes || '').replace(/"/g, '""')}"`
    ];
  });

  // Add Totals row
  const totalsBase = [
    '"TOTALS / SUMMARY"',
    '""',
    `"${staff.name}"`,
    `"${staff.title}"`,
    `"${staff.department || 'Drafting'}"`,
    '""',
    '""',
    '""',
    '""',
    sumBreakMins,
    '""',
    sumWorkHours.toFixed(2)
  ];
  rows.push(
    excludeFinancials
      ? [...totalsBase, `"Total Shifts: ${staffShifts.length} | Project/Drafting Timers: ${totalTimerHours.toFixed(2)} hrs"`]
      : [...totalsBase, rate.toFixed(2), sumPay.toFixed(2), `"Total Shifts: ${staffShifts.length} | Project/Drafting Timers: ${totalTimerHours.toFixed(2)} hrs"`]
  );

  // Project / Dev Timers Breakdown Section (time-only — no dollar columns ever)
  const timerSectionLines: string[] = [];
  if (timerSessions.length > 0) {
    timerSectionLines.push('');
    timerSectionLines.push('# PROJECT & ITEM TIMERS IN SELECTED PERIOD');
    timerSectionLines.push('Date,Item / Job,Project / Customer,Type,Start Time,End Time,Duration (Hours),Duration (Readable),Task Notes');
    timerSessions.forEach(t => {
      const hrs = (t.durationSeconds / 3600).toFixed(2);
      const readable = formatMinutesToReadable(t.durationSeconds / 60);
      timerSectionLines.push([
        `"${t.date}"`,
        `"${t.itemTitle.replace(/"/g, '""')}"`,
        `"${(t.itemSublabel || '').replace(/"/g, '""')}"`,
        `"${t.source === 'dev_project' ? 'Dev Project' : 'CAD Job'}"`,
        `"${formatTimeOnly(t.startTime)}"`,
        `"${t.isLive ? 'IN PROGRESS' : formatTimeOnly(t.endTime)}"`,
        hrs,
        `"${readable}"`,
        `"${(t.taskDescription || '').replace(/"/g, '""')}"`
      ].join(','));
    });
  }

  // Daily Active Timers + Total Worked Breakdown (especially for Greg Hyatt)
  if (isStaffGregHyatt(staff)) {
    const daily = getEmployeeDailyActivityInRange(
      staff,
      allShifts,
      jobs,
      options?.devEntries || [],
      options?.devCards || [],
      startDate,
      endDate
    );
    if (daily.length > 0) {
      timerSectionLines.push('');
      timerSectionLines.push('# DAILY SUMMARY - ACTIVE TIMERS & TOTAL TIME WORKED');
      timerSectionLines.push('Date,Total Time Worked (Hours),Total Timer Time (Hours),Active Timer Items Breakdown');
      daily.forEach(day => {
        const itemsSummary = day.items.length > 0
          ? day.items.map(it => `${it.itemTitle}: ${(it.totalSeconds / 3600).toFixed(2)}h (${formatMinutesToReadable(it.totalSeconds / 60)})`).join(' | ')
          : 'No project timers';
        timerSectionLines.push([
          `"${day.date}"`,
          (day.totalShiftWorkSeconds / 3600).toFixed(2),
          (day.totalTimerSeconds / 3600).toFixed(2),
          `"${itemsSummary.replace(/"/g, '""')}"`
        ].join(','));
      });
    }
  }

  const effectiveRangeLabel =
    periodLabel ||
    (startDate || endDate ? formatDateRangeLabel(startDate || '', endDate || '') : 'All History');

  const metaLines = [
    `# MY PLAN STORE OS - EMPLOYEE TIME CARD REPORT`,
    `# Employee: ${staff.name} (${staff.title})`,
    `# Period: ${effectiveRangeLabel}`,
    `# Total Shift Hours: ${sumWorkHours.toFixed(2)} hrs | Project/Drafting Timer Hours: ${totalTimerHours.toFixed(2)} hrs`,
    `# Export Date: ${new Date().toLocaleString()}`
  ];
  if (!excludeFinancials) {
    metaLines.push(`# Base Hourly Rate: $${rate}/hr`);
  }

  const csvContent = [
    ...metaLines,
    '',
    headers.join(','),
    ...rows.map(r => r.join(',')),
    ...timerSectionLines
  ].join('\n');

  downloadCSV(csvContent, `MPS_TimeCard_${staff.name.replace(/\s+/g, '_')}_${getLocalDateString(new Date())}.csv`);
}

/**
 * Export Full Company Team Time Cards to CSV (Used by Jason, Greg Hyatt, Admin)
 */
export function exportTeamTimeCardsSummaryCSV(
  staffList: StaffUser[],
  allShifts: TimeCardShift[],
  jobs: Job[],
  dateRangeLabel: string = 'Current Pay Period',
  weekStart?: Date,
  weekEnd?: Date,
  options?: {
    startDate?: string;
    endDate?: string;
    devEntries?: GregDevTimeEntry[];
    devCards?: GregDevProjectCard[];
    regularHourThreshold?: number;
  }
) {
  const startDate = options?.startDate || (weekStart ? getLocalDateString(weekStart) : undefined);
  const endDate = options?.endDate || (weekEnd ? getLocalDateString(weekEnd) : undefined);
  const regularThreshold = options?.regularHourThreshold ?? 80;

  const headers = [
    'Employee ID',
    'Employee Name',
    'Job Title',
    'Department',
    'Status',
    'Hourly Rate ($)',
    'Total Shifts',
    'Total Break (Hours)',
    'Total Shift (Hours)',
    `Regular Hours (<=${regularThreshold})`,
    `Overtime Hours (>${regularThreshold})`,
    'Drafting / Project Hours Logged',
    'Estimated Gross Pay ($)'
  ];

  let grandTotalHours = 0;
  let grandTotalBreakHours = 0;
  let grandTotalProjectHours = 0;
  let grandTotalPay = 0;
  let grandTotalShiftsCount = 0;

  const rows = staffList.map(staff => {
    const summary = getEmployeeRangeSummary(
      staff,
      allShifts,
      jobs,
      options?.devEntries || [],
      options?.devCards || [],
      startDate,
      endDate,
      Date.now(),
      regularThreshold
    );

    grandTotalHours += summary.totalShiftHours;
    grandTotalBreakHours += summary.totalBreakHours;
    grandTotalProjectHours += summary.totalProjectHours;
    grandTotalPay += summary.estimatedGrossPay;
    grandTotalShiftsCount += summary.shifts.length;

    return [
      `"${staff.id}"`,
      `"${staff.name}"`,
      `"${staff.title}"`,
      `"${staff.department || 'Drafting'}"`,
      `"${staff.status === 'inactive' ? 'Inactive' : 'Active'}"`,
      `"${summary.hourlyRate.toFixed(2)}"`,
      summary.shifts.length,
      summary.totalBreakHours.toFixed(2),
      summary.totalShiftHours.toFixed(2),
      summary.regularHours.toFixed(2),
      summary.overtimeHours.toFixed(2),
      summary.totalProjectHours.toFixed(2),
      summary.estimatedGrossPay.toFixed(2)
    ];
  });

  // Grand Totals Summary Row
  rows.push([
    '"GRAND TOTALS"',
    `"ALL STAFF (${staffList.length})"`,
    '""',
    '""',
    '""',
    '""',
    grandTotalShiftsCount,
    grandTotalBreakHours.toFixed(2),
    grandTotalHours.toFixed(2),
    '""',
    '""',
    grandTotalProjectHours.toFixed(2),
    grandTotalPay.toFixed(2)
  ]);

  const csvContent = [
    `# MY PLAN STORE OS - COMPANY-WIDE TIME CARD & PAYROLL SUMMARY`,
    `# Pay Period / Range: ${dateRangeLabel}`,
    `# Generated By: My Plan Store Operations Suite`,
    `# Generated At: ${new Date().toLocaleString()}`,
    '',
    headers.join(','),
    ...rows.map(r => r.join(','))
  ].join('\n');

  downloadCSV(csvContent, `MPS_Team_TimeCards_Summary_${getLocalDateString(new Date())}.csv`);
}

/**
 * Browser download helper for CSV strings
 */
function downloadCSV(csvContent: string, filename: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
