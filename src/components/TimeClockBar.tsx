import React, { useState, useEffect } from 'react';
import { 
  Play, 
  Square, 
  Coffee, 
  Clock, 
  FileSpreadsheet, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  PauseCircle, 
  Users, 
  ShieldCheck,
  ChevronRight,
  Sparkles,
  ArrowRight,
  StickyNote,
  Edit2,
  Check,
  X
} from 'lucide-react';
import { StaffUser, TimeCardShift, Job, GregDevProjectCard, GregDevTimeEntry } from '../types';
import { isStaffExemptFromClock, isFinancialRestrictedStaff } from '../data/mockData';
import { isUserGregHyatt } from '../utils/gregDevTimeService';
import { 
  calculateShiftWorkSeconds, 
  calculateShiftBreakSeconds, 
  formatTimeOnly, 
  formatMinutesToReadable,
  exportSingleEmployeeTimeCardCSV,
  exportTeamTimeCardsSummaryCSV,
  getBiweeklyPayPeriod,
  getEmployeeRangeSummary,
  getLocalDateString,
  isShiftForStaff
} from '../utils/timeCardExport';
import { formatSecondsToHHMMSS } from '../utils/timeUtils';

interface TimeClockBarProps {
  currentStaff: StaffUser;
  authenticatedStaff?: StaffUser | null;
  isInspectingOtherAccount?: boolean;
  staffList: StaffUser[];
  timeCards: TimeCardShift[];
  jobs: Job[];
  devCards?: GregDevProjectCard[];
  devEntries?: GregDevTimeEntry[];
  onClockIn: (notes?: string) => void;
  onStartBreak: (breakNote?: string) => void;
  onUpdateBreakNote?: (note: string) => void;
  onResumeFromBreak: () => void;
  onClockOut: (notes?: string) => void;
  onSignOutCurrentDevice?: () => void;
  onOpenTimeCardModal: (initialStaffId?: string) => void;
  pausedJobsNotice?: { jobNumbers: string[]; devProjects?: string[]; remoteSignedOut?: boolean; type: 'paused' | 'resumed' | 'clock_out_stopped' } | null;
  onClearPausedNotice?: () => void;
}

export const TimeClockBar: React.FC<TimeClockBarProps> = ({
  currentStaff,
  authenticatedStaff = null,
  isInspectingOtherAccount = false,
  staffList,
  timeCards,
  jobs,
  devCards = [],
  devEntries = [],
  onClockIn,
  onStartBreak,
  onUpdateBreakNote,
  onResumeFromBreak,
  onClockOut,
  onSignOutCurrentDevice,
  onOpenTimeCardModal,
  pausedJobsNotice,
  onClearPausedNotice
}) => {
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [confirmClockOut, setConfirmClockOut] = useState(false);
  const [showBreakNotePrompt, setShowBreakNotePrompt] = useState(false);
  const [breakNoteInput, setBreakNoteInput] = useState('');
  const [isEditingActiveBreakNote, setIsEditingActiveBreakNote] = useState(false);
  const [activeBreakNoteDraft, setActiveBreakNoteDraft] = useState('');

  // Live second ticker (snaps immediately when returning to mobile tab)
  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const interval = setInterval(syncNow, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const isJason = isStaffExemptFromClock(currentStaff);
  const todayStr = getLocalDateString(new Date(nowMs));

  // Find active shift for current staff (matched across devices by staffId or name)
  const staffShifts = timeCards.filter(s => isShiftForStaff(s, currentStaff));
  const activeShift = staffShifts.find(s => 
    s.status === 'clocked_in' || s.status === 'on_break'
  );
  const todayCompletedShifts = staffShifts.filter(s => s.date === todayStr && s.status === 'clocked_out');

  // Compute shift status
  const currentStatus = activeShift ? activeShift.status : 'clocked_out';

  // Calculate live work duration & break duration
  const activeShiftWorkSec = activeShift ? calculateShiftWorkSeconds(activeShift, nowMs) : 0;
  const activeShiftBreakSec = activeShift ? calculateShiftBreakSeconds(activeShift, nowMs) : 0;

  // Active break interval (if currently on break)
  const currentOpenBreak = activeShift?.breaks.find(b => !b.endTime);
  const currentBreakElapsedSec = currentOpenBreak 
    ? Math.max(0, Math.floor((nowMs - new Date(currentOpenBreak.startTime).getTime()) / 1000))
    : 0;

  // Reset transient break/clock-out prompts when status or viewed employee changes
  useEffect(() => {
    setShowBreakNotePrompt(false);
    setBreakNoteInput('');
    setIsEditingActiveBreakNote(false);
    setConfirmClockOut(false);
  }, [currentStatus, currentStaff.id]);

  const handleConfirmStartBreak = () => {
    const trimmed = breakNoteInput.trim();
    setShowBreakNotePrompt(false);
    setBreakNoteInput('');
    onStartBreak(trimmed || undefined);
  };

  const handleSaveActiveBreakNote = () => {
    onUpdateBreakNote?.(activeBreakNoteDraft.trim());
    setIsEditingActiveBreakNote(false);
  };

  // Today's total work seconds
  const todayWorkSec = todayCompletedShifts.reduce((sum, s) => sum + (s.totalWorkSeconds || 0), 0) + activeShiftWorkSec;
  const todayBreakSec = todayCompletedShifts.reduce((sum, s) => sum + (s.totalBreakSeconds || 0), 0) + activeShiftBreakSec;

  // Current 2-week biweekly pay period stats (auto-calculates shift hours + drafting/project timer time)
  const currentPayPeriod = getBiweeklyPayPeriod(new Date(nowMs), 0);
  const payPeriodSummary = getEmployeeRangeSummary(
    currentStaff,
    timeCards,
    jobs,
    devEntries,
    devCards,
    currentPayPeriod.startDate,
    currentPayPeriod.endDate,
    nowMs,
    80
  );

  // Team summary counts for manager/Jason view
  const teamClockedIn = timeCards.filter(s => s.status === 'clocked_in').length;
  const teamOnBreak = timeCards.filter(s => s.status === 'on_break').length;
  const teamActiveCount = teamClockedIn + teamOnBreak;

  // Check if current user has any active project timer running on jobs
  const curName = (currentStaff.name || '').toLowerCase().trim();
  const userRunningJobTimer = jobs.find(j => {
    if (!j.active_timer_start) return false;
    if (j.active_timer_drafter_id) return j.active_timer_drafter_id === currentStaff.id;
    if (j.active_timer_drafter_name) return j.active_timer_drafter_name.toLowerCase().trim() === curName;
    const assigned = (j.assigned_drafter || '').toLowerCase().trim();
    const assignedFirst = assigned.split(',')[0].trim();
    return Boolean(
      (curName.length > 0 && assigned.includes(curName)) ||
      (assignedFirst.length > 0 && curName.includes(assignedFirst))
    );
  });

  // Check if current user has any job timer paused on break
  const userPausedJobTimer = jobs.find(j => {
    if (!j.paused_by_break) return false;
    if (j.paused_timer_drafter_id) return j.paused_timer_drafter_id === currentStaff.id;
    if (j.paused_timer_drafter_name) return j.paused_timer_drafter_name.toLowerCase().trim() === curName;
    const assigned = (j.assigned_drafter || '').toLowerCase().trim();
    const assignedFirst = assigned.split(',')[0].trim();
    return Boolean(
      (curName.length > 0 && assigned.includes(curName)) ||
      (assignedFirst.length > 0 && curName.includes(assignedFirst))
    );
  });

  // Active Greg Dev Project timers
  const runningDevTimers = isUserGregHyatt(currentStaff)
    ? devCards.filter(c => c.isActive && c.activeTimerStart)
    : [];

  // When inspecting another staff member's account, keep visibility of the signed-in user's own active timers
  const selfRunningDevTimers =
    isInspectingOtherAccount && authenticatedStaff && isUserGregHyatt(authenticatedStaff)
      ? devCards.filter(c => c.isActive && c.activeTimerStart)
      : [];
  const selfNameLower = (authenticatedStaff?.name || '').toLowerCase().trim();
  const selfRunningJobTimer =
    isInspectingOtherAccount && authenticatedStaff
      ? jobs.find(j => {
          if (!j.active_timer_start) return false;
          if (j.active_timer_drafter_id) return j.active_timer_drafter_id === authenticatedStaff.id;
          if (j.active_timer_drafter_name) return j.active_timer_drafter_name.toLowerCase().trim() === selfNameLower;
          return false;
        })
      : undefined;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-2 font-sans">
      {/* Toast Notice for Project Timers Auto-Paused / Resumed on Break / Stopped on Clock Out */}
      {pausedJobsNotice && (
        <div className={`mb-3 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs font-medium animate-fadeIn ${
          pausedJobsNotice.type === 'paused'
            ? 'bg-amber-50 border-amber-300 text-amber-900'
            : pausedJobsNotice.type === 'clock_out_stopped'
            ? 'bg-blue-50 border-blue-300 text-blue-950'
            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
        }`}>
          <div className="flex items-center gap-2.5">
            {pausedJobsNotice.type === 'paused' ? (
              <PauseCircle className="w-4 h-4 text-amber-600 shrink-0 animate-pulse" />
            ) : pausedJobsNotice.type === 'clock_out_stopped' ? (
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>
              {pausedJobsNotice.type === 'paused' ? (
                <>
                  <strong>Project Timer Auto-Paused:</strong> Running timer on plan(s){' '}
                  <span className="font-mono font-bold underline">{pausedJobsNotice.jobNumbers.join(', ')}</span> was automatically paused while you are on break.
                </>
              ) : pausedJobsNotice.type === 'clock_out_stopped' ? (
                <>
                  <strong>Shift Ended & Clocked Out:</strong>{' '}
                  {pausedJobsNotice.jobNumbers.length > 0 && (
                    <>
                      Job timer(s){' '}
                      <span className="font-mono font-bold underline">{pausedJobsNotice.jobNumbers.join(', ')}</span> stopped & saved.{' '}
                    </>
                  )}
                  {pausedJobsNotice.devProjects && pausedJobsNotice.devProjects.length > 0 && (
                    <>
                      Dev timer(s){' '}
                      <span className="font-mono font-bold underline">{pausedJobsNotice.devProjects.join(', ')}</span> stopped & logged.{' '}
                    </>
                  )}
                  {pausedJobsNotice.remoteSignedOut && (
                    <span>All other signed-in devices (e.g., desktop) have been automatically signed out.</span>
                  )}
                </>
              ) : (
                <>
                  <strong>Welcome Back:</strong> Project timer on plan(s){' '}
                  <span className="font-mono font-bold underline">{pausedJobsNotice.jobNumbers.join(', ')}</span> has automatically resumed!
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            {pausedJobsNotice.type === 'clock_out_stopped' && onSignOutCurrentDevice && (
              <button
                onClick={onSignOutCurrentDevice}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
              >
                Sign Out Here Too
              </button>
            )}
            {onClearPausedNotice && (
              <button
                onClick={onClearPausedNotice}
                className="text-slate-500 hover:text-slate-800 text-[11px] underline cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Time Clock Strip Container */}
      <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-md p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        
        {/* Left: Punch Status & Live Ticker / Jason Exemption Info */}
        {isJason ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2.5 bg-slate-800/90 border border-slate-700/80 px-3 py-2 rounded-xl">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-400"></div>
              <div>
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Operations Manager
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Salaried Exempt (No Punch Required)</p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300">
              <div className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Team Active: <strong className="text-emerald-400">{teamClockedIn} Clocked In</strong>
                  {teamOnBreak > 0 && <span className="text-amber-400 ml-1">({teamOnBreak} on break)</span>}
                </span>
              </div>
              <span className="text-slate-500 hidden sm:inline">•</span>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Track and export all employee time cards below
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            
            {/* Status Pulse Badge */}
            <div className="flex items-center gap-3">
              <div className={`px-3 py-2 rounded-xl border flex items-center gap-2.5 ${
                currentStatus === 'clocked_in' 
                  ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300' 
                  : currentStatus === 'on_break'
                  ? 'bg-amber-950/80 border-amber-500/40 text-amber-300'
                  : 'bg-slate-800/90 border-slate-700 text-slate-300'
              }`}>
                <div className={`w-2.5 h-2.5 rounded-full ${
                  currentStatus === 'clocked_in'
                    ? 'bg-emerald-400 animate-pulse'
                    : currentStatus === 'on_break'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-slate-500'
                }`} />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                    {currentStatus === 'clocked_in' && 'Clocked In'}
                    {currentStatus === 'on_break' && 'On Break'}
                    {currentStatus === 'clocked_out' && 'Clocked Out'}
                  </div>
                  <div className="text-[11px] opacity-80 flex items-center gap-1.5">
                    <span>
                      {activeShift 
                        ? `Since ${formatTimeOnly(currentStatus === 'on_break' && currentOpenBreak ? currentOpenBreak.startTime : activeShift.clockInTime, true)}`
                        : 'Shift not started'}
                    </span>
                    <span className="text-[9px] bg-slate-700/80 text-blue-300 font-mono px-1 py-0.5 rounded">Arkansas (CT)</span>
                  </div>
                </div>
              </div>

              {/* Live Ticker Clock */}
              {activeShift && (
                <div className="bg-slate-800/80 border border-slate-700/80 px-3 py-1.5 rounded-xl flex flex-col justify-center">
                  <span className="text-[10px] uppercase font-semibold text-slate-400">
                    {currentStatus === 'on_break' ? 'Break Elapsed' : 'Active Shift Elapsed'}
                  </span>
                  <span className={`text-base font-mono font-bold tracking-tight ${
                    currentStatus === 'on_break' ? 'text-amber-400' : 'text-emerald-400'
                  }`}>
                    {currentStatus === 'on_break' 
                      ? formatSecondsToHHMMSS(currentBreakElapsedSec)
                      : formatSecondsToHHMMSS(activeShiftWorkSec)}
                  </span>
                </div>
              )}
            </div>

            {/* Quick Shift & Pay Period Accumulators */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="bg-slate-800/50 border border-slate-700/50 px-2.5 py-1.5 rounded-lg text-slate-300">
                <span className="text-slate-400 text-[11px]">Today: </span>
                <strong className="text-white font-mono">{formatMinutesToReadable(todayWorkSec / 60)}</strong>
                {todayBreakSec > 0 && (
                  <span className="text-amber-400 text-[10px] ml-1 font-mono">({Math.round(todayBreakSec / 60)}m brk)</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenTimeCardModal(currentStaff.id)}
                className="bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 px-2.5 py-1.5 rounded-lg text-slate-300 transition-colors cursor-pointer text-left"
                title={`2-Week Pay Period (${currentPayPeriod.label}) — Click to view full pay period breakdown`}
              >
                <span className="text-slate-400 text-[11px]">Pay Period ({currentPayPeriod.shortLabel}): </span>
                <strong className="text-white font-mono">{payPeriodSummary.totalShiftHours.toFixed(1)} hrs</strong>
              </button>

              <button
                type="button"
                onClick={() => onOpenTimeCardModal(currentStaff.id)}
                className="bg-blue-950/50 hover:bg-blue-950/80 border border-blue-700/50 px-2.5 py-1.5 rounded-lg text-blue-200 transition-colors cursor-pointer text-left"
                title={`Auto-calculated ${isUserGregHyatt(currentStaff) ? 'project & dev timer' : 'drafting'} time for ${currentPayPeriod.label}`}
              >
                <span className="text-blue-300/80 text-[11px]">
                  {isUserGregHyatt(currentStaff) ? 'Period Timers: ' : 'Period Drafting: '}
                </span>
                <strong className="text-white font-mono">{payPeriodSummary.totalProjectHours.toFixed(1)} hrs</strong>
              </button>

              {userRunningJobTimer && (
                <div className="bg-blue-950/60 border border-blue-600/40 text-blue-300 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 animate-pulse">
                  <Clock className="w-3 h-3 text-blue-400 animate-spin" />
                  <span>Drafting Timer: <strong>{userRunningJobTimer.job_number}</strong></span>
                </div>
              )}

              {runningDevTimers.length > 0 && (
                <div className="bg-indigo-950/70 border border-indigo-500/50 text-indigo-200 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 animate-pulse">
                  <Clock className="w-3 h-3 text-indigo-400" />
                  <span>Dev Timer: <strong>{runningDevTimers.map(c => c.projectType).join(', ')}</strong></span>
                </div>
              )}

              {userPausedJobTimer && currentStatus === 'on_break' && (
                <div className="bg-amber-950/60 border border-amber-500/50 text-amber-300 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5">
                  <Coffee className="w-3 h-3 text-amber-400" />
                  <span>Paused Timer: <strong>{userPausedJobTimer.job_number}</strong> (Resumes on return)</span>
                </div>
              )}

              {/* Active Break Note Display & Quick Inline Editor */}
              {currentStatus === 'on_break' && (
                isEditingActiveBreakNote && !isInspectingOtherAccount ? (
                  <div className="flex items-center gap-1.5 bg-amber-950/90 border border-amber-500/60 px-2 py-1 rounded-lg animate-fadeIn">
                    <StickyNote className="w-3 h-3 text-amber-400 shrink-0" />
                    <input
                      type="text"
                      value={activeBreakNoteDraft}
                      onChange={(e) => setActiveBreakNoteDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveActiveBreakNote();
                        if (e.key === 'Escape') setIsEditingActiveBreakNote(false);
                      }}
                      placeholder="Optional break note..."
                      maxLength={500}
                      autoFocus
                      className="bg-slate-900/90 border border-amber-500/40 rounded px-2 py-0.5 text-[11px] text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-400 w-44 sm:w-56"
                    />
                    <button
                      type="button"
                      onClick={handleSaveActiveBreakNote}
                      className="p-1 bg-amber-600 hover:bg-amber-500 text-white rounded cursor-pointer"
                      title="Save break note"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingActiveBreakNote(false)}
                      className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                      title="Cancel"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : currentOpenBreak?.note ? (
                  <div className="bg-amber-950/60 border border-amber-500/40 text-amber-200 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 max-w-xs sm:max-w-sm">
                    <StickyNote className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="truncate" title={currentOpenBreak.note}>
                      <strong className="text-amber-300">Note:</strong> {currentOpenBreak.note}
                    </span>
                    {!isInspectingOtherAccount && onUpdateBreakNote && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveBreakNoteDraft(currentOpenBreak.note || '');
                          setIsEditingActiveBreakNote(true);
                        }}
                        className="ml-0.5 text-amber-300/80 hover:text-white p-0.5 rounded hover:bg-amber-500/20 transition-colors cursor-pointer shrink-0"
                        title="Edit break note"
                      >
                        <Edit2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                ) : !isInspectingOtherAccount && onUpdateBreakNote ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBreakNoteDraft('');
                      setIsEditingActiveBreakNote(true);
                    }}
                    className="bg-slate-800/80 hover:bg-amber-950/70 border border-slate-700 hover:border-amber-500/50 text-slate-300 hover:text-amber-200 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Add an optional note for this break"
                  >
                    <StickyNote className="w-3 h-3 text-amber-400" />
                    <span>+ Add Break Note</span>
                  </button>
                ) : null
              )}
            </div>

          </div>
        )}

        {/* Right: Actions (Clock In, Break, Clock Out, Time Card Modal, CSV) */}
        <div className="flex flex-wrap items-center gap-2.5">
          
          {isJason ? (
            /* Jason Operations Manager Actions */
            <>
              <button
                onClick={() => onOpenTimeCardModal()}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Team Time Cards & Hours</span>
              </button>

              <button
                onClick={() =>
                  exportTeamTimeCardsSummaryCSV(
                    staffList,
                    timeCards,
                    jobs,
                    `Pay Period (${currentPayPeriod.label})`,
                    undefined,
                    undefined,
                    {
                      startDate: currentPayPeriod.startDate,
                      endDate: currentPayPeriod.endDate,
                      devEntries,
                      devCards,
                      regularHourThreshold: 80
                    }
                  )
                }
                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                title={`Export company-wide employee time cards for ${currentPayPeriod.label} to CSV`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export All Time Cards (CSV)</span>
              </button>
            </>
          ) : (
            /* Standard Employee Actions (Read-Only when inspecting another staff member's account) */
            <>
              {isInspectingOtherAccount ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1.5 bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 rounded-xl text-[11px] font-semibold">
                    Viewing {currentStaff.name.split(' ')[0]}&apos;s Shift (Read-Only)
                  </span>
                  {selfRunningDevTimers.length > 0 && (
                    <span className="px-2.5 py-1.5 bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 rounded-xl text-[11px] font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Your Timer Active: <strong className="text-white">{selfRunningDevTimers.map(c => c.projectType).join(', ')}</strong>
                    </span>
                  )}
                  {selfRunningJobTimer && (
                    <span className="px-2.5 py-1.5 bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 rounded-xl text-[11px] font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Your Job Timer Active: <strong className="text-white">{selfRunningJobTimer.job_number}</strong>
                    </span>
                  )}
                </div>
              ) : (
                <>
                  {/* CLOCK IN BUTTON */}
                  {currentStatus === 'clocked_out' && (
                    <button
                      onClick={() => onClockIn()}
                      className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer hover:scale-[1.02]"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Clock In</span>
                    </button>
                  )}

                  {/* START BREAK BUTTON */}
                  {currentStatus === 'clocked_in' && (
                    <button
                      onClick={() => {
                        setConfirmClockOut(false);
                        setShowBreakNotePrompt(prev => !prev);
                      }}
                      className={`flex items-center gap-1.5 px-3.5 py-2 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer ${
                        showBreakNotePrompt
                          ? 'bg-amber-500 ring-2 ring-amber-300/50'
                          : 'bg-amber-600 hover:bg-amber-500 active:bg-amber-700'
                      }`}
                      title="Pause shift and any active project timers for break (optional note)"
                    >
                      <Coffee className="w-3.5 h-3.5" />
                      <span>Start Break</span>
                    </button>
                  )}

                  {/* RETURN FROM BREAK BUTTON */}
                  {currentStatus === 'on_break' && (
                    <button
                      onClick={onResumeFromBreak}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer animate-pulse"
                      title="Return from break and resume shift and project timers"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Return From Break</span>
                    </button>
                  )}

                  {/* CLOCK OUT BUTTON */}
                  {currentStatus !== 'clocked_out' && (
                    confirmClockOut ? (
                      <div className="flex flex-wrap items-center gap-1.5 bg-rose-950 border border-rose-600 px-2.5 py-1.5 rounded-xl animate-fadeIn">
                        <span className="text-[11px] text-rose-200 font-semibold">
                          {userRunningJobTimer || runningDevTimers.length > 0
                            ? 'Stop all active timers, end shift & sign out other devices?'
                            : 'End shift & sign out other devices?'}
                        </span>
                        <button
                          onClick={() => {
                            setConfirmClockOut(false);
                            onClockOut();
                          }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Yes, Clock Out
                        </button>
                        <button
                          onClick={() => setConfirmClockOut(false)}
                          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmClockOut(true)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-rose-600/90 text-slate-200 hover:text-white rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                        title="Finish work, stop all active timers, and automatically sign out other devices"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Clock Out</span>
                      </button>
                    )
                  )}
                </>
              )}

              {/* TIME CARD MODAL TRIGGER */}
              <button
                onClick={() => onOpenTimeCardModal(currentStaff.id)}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                title="View full time card history and shift breakdowns"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-400" />
                <span>My Time Card</span>
              </button>

              {/* QUICK CSV EXPORT */}
              <button
                onClick={() =>
                  exportSingleEmployeeTimeCardCSV(
                    currentStaff,
                    timeCards,
                    jobs,
                    undefined,
                    undefined,
                    `Pay Period (${currentPayPeriod.label})`,
                    {
                      excludeFinancials: isFinancialRestrictedStaff(currentStaff),
                      startDate: currentPayPeriod.startDate,
                      endDate: currentPayPeriod.endDate,
                      devEntries,
                      devCards
                    }
                  )
                }
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-emerald-600/90 text-slate-200 hover:text-white rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                title={`Export time card for current pay period (${currentPayPeriod.label}) to CSV`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Export CSV</span>
              </button>
            </>
          )}

        </div>

      </div>

      {/* Optional Break Note Drawer (shown when clicking Start Break — completely optional for all employees) */}
      {showBreakNotePrompt && currentStatus === 'clocked_in' && !isInspectingOtherAccount && !isJason && (
        <div className="mt-2 bg-slate-900 text-white rounded-2xl border border-amber-500/50 shadow-lg p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center gap-3 animate-fadeIn">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Coffee className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-xs font-bold text-amber-300">Start Break</div>
              <div className="text-[10px] text-slate-400">Optional note (leave blank if none)</div>
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            <input
              type="text"
              value={breakNoteInput}
              onChange={(e) => setBreakNoteInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleConfirmStartBreak();
                } else if (e.key === 'Escape') {
                  setShowBreakNotePrompt(false);
                }
              }}
              placeholder="Add an optional note for your break (e.g., Lunch, Errand, Appointment)..."
              maxLength={500}
              autoFocus
              className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-slate-400">Quick tags:</span>
              {['Lunch', 'Errand', 'Appointment', 'Personal'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBreakNoteInput(preset)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                    breakNoteInput.trim().toLowerCase() === preset.toLowerCase()
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={() => {
                setShowBreakNotePrompt(false);
                setBreakNoteInput('');
              }}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmStartBreak}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>Confirm Break</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
