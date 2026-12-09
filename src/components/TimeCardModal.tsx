import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  FileSpreadsheet, 
  Coffee, 
  User, 
  ChevronLeft,
  ChevronRight,
  DollarSign, 
  Layers, 
  Users, 
  ShieldCheck,
  Search,
  Briefcase,
  Edit2,
  Trash2,
  Save,
  StickyNote,
  ArrowUpDown,
  Code2,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Activity
} from 'lucide-react';
import { StaffUser, TimeCardShift, Job, GregDevTimeEntry, GregDevProjectCard } from '../types';
import { isStaffExemptFromClock, canViewTeamProfiles, isFinancialRestrictedStaff } from '../data/mockData';
import { 
  formatTimeOnly, 
  formatDateOnly, 
  formatShortMonthDay,
  formatDateRangeLabel,
  formatMinutesToReadable,
  calculateShiftWorkSeconds,
  calculateShiftBreakSeconds,
  getBiweeklyPayPeriod,
  getRecentBiweeklyPayPeriods,
  getStartOfWeek,
  getEndOfWeek,
  getLocalDateString,
  getEmployeeRangeSummary,
  exportSingleEmployeeTimeCardCSV,
  exportTeamTimeCardsSummaryCSV,
  isShiftForStaff,
  isStaffGregHyatt
} from '../utils/timeCardExport';

interface TimeCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStaff: StaffUser;
  staffList: StaffUser[];
  timeCards: TimeCardShift[];
  jobs: Job[];
  devEntries?: GregDevTimeEntry[];
  devCards?: GregDevProjectCard[];
  initialSelectedStaffId?: string;
  onAddManualShift?: (shift: TimeCardShift) => void;
  onUpdateTimeCards?: (shifts: TimeCardShift[]) => void;
}

type DateScopeMode = 'pay_period' | 'this_week' | 'custom' | 'all_time';
type ShiftSortOrder = 'date_desc' | 'date_asc' | 'hours_desc' | 'hours_asc';
type TimerSortOrder = 'date_desc' | 'date_asc' | 'duration_desc' | 'duration_asc' | 'project_asc';
type TimerViewMode = 'by_project' | 'by_day' | 'all_sessions';
type GregDailySortOrder = 'date_desc' | 'date_asc' | 'worked_desc' | 'timers_desc';

export const TimeCardModal: React.FC<TimeCardModalProps> = ({
  isOpen,
  onClose,
  currentStaff,
  staffList,
  timeCards,
  jobs,
  devEntries = [],
  devCards = [],
  initialSelectedStaffId,
  onUpdateTimeCards
}) => {
  const isFinRestricted = isFinancialRestrictedStaff(currentStaff);
  const isJason = isStaffExemptFromClock(currentStaff);
  const isManagerOrAdmin =
    !isFinRestricted &&
    (isJason ||
      canViewTeamProfiles(currentStaff) ||
      currentStaff.role === 'admin' ||
      currentStaff.canAccessFinancials ||
      currentStaff.canManageStaff);

  // Live ticker while modal is open so active shifts & running timers stay up to date
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isOpen]);

  // View tab: 'single_employee' or 'team_matrix' (managers/admins only; locked to single_employee for James & Aaron)
  const [activeTab, setActiveTab] = useState<'single_employee' | 'team_matrix'>(
    !isFinRestricted && isJason ? 'team_matrix' : 'single_employee'
  );

  // Selected employee for detailed single view
  const [selectedStaffId, setSelectedStaffId] = useState<string>(() => {
    if (isFinRestricted) return currentStaff.id;
    if (initialSelectedStaffId) return initialSelectedStaffId;
    return currentStaff.id;
  });

  useEffect(() => {
    if (!isOpen) return;
    if (isFinRestricted) {
      setSelectedStaffId(currentStaff.id);
      setActiveTab('single_employee');
    } else if (initialSelectedStaffId) {
      setSelectedStaffId(initialSelectedStaffId);
    }
  }, [isOpen, initialSelectedStaffId, isFinRestricted, currentStaff.id]);

  // Pay Period & Custom Date Range state
  const currentPayPeriod = useMemo(() => getBiweeklyPayPeriod(new Date(), 0), []);
  const previousPayPeriod = useMemo(() => getBiweeklyPayPeriod(new Date(), -1), []);
  const recentPayPeriods = useMemo(() => getRecentBiweeklyPayPeriods(10, 0), []);

  const [scopeMode, setScopeMode] = useState<DateScopeMode>('pay_period');
  const [payPeriodOffset, setPayPeriodOffset] = useState<number>(0);
  const [customStartDate, setCustomStartDate] = useState<string>(() => currentPayPeriod.startDate);
  const [customEndDate, setCustomEndDate] = useState<string>(() => currentPayPeriod.endDate);

  // Sorting & Filtering states
  const [shiftSort, setShiftSort] = useState<ShiftSortOrder>('date_desc');
  const [timerViewMode, setTimerViewMode] = useState<TimerViewMode>('by_project');
  const [timerSort, setTimerSort] = useState<TimerSortOrder>('date_desc');
  const [timerSearch, setTimerSearch] = useState<string>('');
  const [gregDailySort, setGregDailySort] = useState<GregDailySortOrder>('date_desc');
  const [expandedGregDays, setExpandedGregDays] = useState<Record<string, boolean>>({});
  const [teamSort, setTeamSort] = useState<'name_asc' | 'shift_desc' | 'project_desc'>('shift_desc');

  // Shift Editing State
  const [editingShift, setEditingShift] = useState<TimeCardShift | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editClockIn, setEditClockIn] = useState('');
  const [editClockOut, setEditClockOut] = useState('');
  const [editBreakMinutes, setEditBreakMinutes] = useState(0);
  const [originalBreakMinutes, setOriginalBreakMinutes] = useState(0);
  const [editBreakNotes, setEditBreakNotes] = useState<Record<string, string>>({});
  const [editManualBreakNote, setEditManualBreakNote] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<'clocked_in' | 'clocked_out'>('clocked_out');

  // Compute effective [startDate, endDate] and display metadata from selected scope
  const activeRange = useMemo(() => {
    if (scopeMode === 'pay_period') {
      const pp = getBiweeklyPayPeriod(new Date(), payPeriodOffset);
      return {
        startDate: pp.startDate,
        endDate: pp.endDate,
        label: pp.label,
        badge: pp.offsetFromCurrent === 0
          ? `Current 2-Week Pay Period • Payday ${formatShortMonthDay(pp.paydayDate, true)}`
          : pp.offsetFromCurrent === -1
          ? `Previous 2-Week Pay Period • Paid ${formatShortMonthDay(pp.paydayDate, true)}`
          : `2-Week Pay Period • Payday ${formatShortMonthDay(pp.paydayDate, true)}`,
        regularThreshold: 80
      };
    }

    if (scopeMode === 'this_week') {
      const ws = getLocalDateString(getStartOfWeek(new Date()));
      const we = getLocalDateString(getEndOfWeek(new Date()));
      return {
        startDate: ws,
        endDate: we,
        label: formatDateRangeLabel(ws, we),
        badge: `Current Work Week (${formatDateRangeLabel(ws, we)})`,
        regularThreshold: 40
      };
    }

    if (scopeMode === 'custom') {
      // Ensure chronological order if user temporarily types end before start
      let s = customStartDate || undefined;
      let e = customEndDate || undefined;
      if (s && e && s > e) {
        const tmp = s;
        s = e;
        e = tmp;
      }
      return {
        startDate: s,
        endDate: e,
        label: formatDateRangeLabel(s || '', e || ''),
        badge: `Custom Date Range • ${formatDateRangeLabel(s || '', e || '')}`,
        regularThreshold: 80
      };
    }

    return {
      startDate: undefined,
      endDate: undefined,
      label: 'All Recorded History',
      badge: 'All Recorded Shifts & Timers',
      regularThreshold: 80
    };
  }, [scopeMode, payPeriodOffset, customStartDate, customEndDate]);

  // Keep visible date inputs synced with active preset
  const displayedStartInput = scopeMode === 'custom' ? customStartDate : (activeRange.startDate || '');
  const displayedEndInput = scopeMode === 'custom' ? customEndDate : (activeRange.endDate || '');

  const handleSelectPayPeriod = (offset: number) => {
    const pp = getBiweeklyPayPeriod(new Date(), offset);
    setPayPeriodOffset(offset);
    setScopeMode('pay_period');
    setCustomStartDate(pp.startDate);
    setCustomEndDate(pp.endDate);
  };

  const handleManualStartDateChange = (val: string) => {
    const nextEnd = scopeMode === 'custom' ? customEndDate : (activeRange.endDate || getLocalDateString(new Date()));
    setCustomStartDate(val);
    if (!customEndDate || scopeMode !== 'custom') {
      setCustomEndDate(nextEnd);
    }
    setScopeMode('custom');
  };

  const handleManualEndDateChange = (val: string) => {
    const nextStart = scopeMode === 'custom' ? customStartDate : (activeRange.startDate || currentPayPeriod.startDate);
    if (!customStartDate || scopeMode !== 'custom') {
      setCustomStartDate(nextStart);
    }
    setCustomEndDate(val);
    setScopeMode('custom');
  };

  const targetStaff = isFinRestricted
    ? currentStaff
    : (staffList.find(s => s.id === selectedStaffId) || currentStaff);
  const effectiveActiveTab = isFinRestricted ? 'single_employee' : activeTab;
  const isTargetJason = isStaffExemptFromClock(targetStaff);
  const isTargetGreg = isStaffGregHyatt(targetStaff);

  // Range summary for selected staff (shifts, breaks, drafting/project timers, daily breakdown)
  const rangeSummary = useMemo(
    () =>
      getEmployeeRangeSummary(
        targetStaff,
        timeCards,
        jobs,
        devEntries,
        devCards,
        activeRange.startDate,
        activeRange.endDate,
        nowMs,
        activeRange.regularThreshold
      ),
    [targetStaff, timeCards, jobs, devEntries, devCards, activeRange, nowMs]
  );

  // Sorted shifts for the shift punches table
  const sortedShifts = useMemo(() => {
    const list = [...rangeSummary.shifts];
    list.sort((a, b) => {
      if (shiftSort === 'date_asc') {
        return new Date(a.clockInTime || a.date).getTime() - new Date(b.clockInTime || b.date).getTime();
      }
      if (shiftSort === 'hours_desc') {
        return calculateShiftWorkSeconds(b, nowMs) - calculateShiftWorkSeconds(a, nowMs);
      }
      if (shiftSort === 'hours_asc') {
        return calculateShiftWorkSeconds(a, nowMs) - calculateShiftWorkSeconds(b, nowMs);
      }
      return new Date(b.clockInTime || b.date).getTime() - new Date(a.clockInTime || a.date).getTime();
    });
    return list;
  }, [rangeSummary.shifts, shiftSort, nowMs]);

  // Filtered & sorted timer sessions for the Project Timers explorer
  const filteredTimerSessions = useMemo(() => {
    const q = timerSearch.trim().toLowerCase();
    const filtered = q
      ? rangeSummary.timerSessions.filter(s =>
          s.itemTitle.toLowerCase().includes(q) ||
          (s.itemSublabel || '').toLowerCase().includes(q) ||
          (s.taskDescription || '').toLowerCase().includes(q) ||
          (s.date || '').includes(q)
        )
      : [...rangeSummary.timerSessions];

    filtered.sort((a, b) => {
      if (timerSort === 'date_asc') {
        return new Date(a.startTime || a.date).getTime() - new Date(b.startTime || b.date).getTime();
      }
      if (timerSort === 'duration_desc') {
        return b.durationSeconds - a.durationSeconds;
      }
      if (timerSort === 'duration_asc') {
        return a.durationSeconds - b.durationSeconds;
      }
      if (timerSort === 'project_asc') {
        return `${a.itemTitle} ${a.itemSublabel || ''}`.localeCompare(`${b.itemTitle} ${b.itemSublabel || ''}`);
      }
      return new Date(b.startTime || b.date).getTime() - new Date(a.startTime || a.date).getTime();
    });
    return filtered;
  }, [rangeSummary.timerSessions, timerSearch, timerSort]);

  // Filtered & sorted project rollups
  const filteredProjectRollups = useMemo(() => {
    const q = timerSearch.trim().toLowerCase();
    const filtered = q
      ? rangeSummary.projectRollups.filter(p =>
          p.itemTitle.toLowerCase().includes(q) ||
          (p.itemSublabel || '').toLowerCase().includes(q) ||
          p.sessions.some(s => (s.taskDescription || '').toLowerCase().includes(q))
        )
      : [...rangeSummary.projectRollups];

    filtered.sort((a, b) => {
      if (timerSort === 'date_asc') {
        return new Date(a.latestStartTime || 0).getTime() - new Date(b.latestStartTime || 0).getTime();
      }
      if (timerSort === 'duration_desc') {
        return b.totalSeconds - a.totalSeconds;
      }
      if (timerSort === 'duration_asc') {
        return a.totalSeconds - b.totalSeconds;
      }
      if (timerSort === 'project_asc') {
        return `${a.itemTitle} ${a.itemSublabel || ''}`.localeCompare(`${b.itemTitle} ${b.itemSublabel || ''}`);
      }
      // Default for project summary when date_desc is selected: newest activity or longest duration
      return new Date(b.latestStartTime || 0).getTime() - new Date(a.latestStartTime || 0).getTime();
    });
    return filtered;
  }, [rangeSummary.projectRollups, timerSearch, timerSort]);

  // Sorted Daily Activity Breakdown (powers Greg Hyatt's dedicated daily view & By Day tab)
  const sortedDailyBreakdown = useMemo(() => {
    const list = [...rangeSummary.dailyBreakdown];
    list.sort((a, b) => {
      if (gregDailySort === 'date_asc') return a.date.localeCompare(b.date);
      if (gregDailySort === 'worked_desc') return b.totalShiftWorkSeconds - a.totalShiftWorkSeconds;
      if (gregDailySort === 'timers_desc') return b.totalTimerSeconds - a.totalTimerSeconds;
      return b.date.localeCompare(a.date);
    });
    return list;
  }, [rangeSummary.dailyBreakdown, gregDailySort]);

  // Team Matrix Summaries (Managers / Admins only)
  const teamSummaries = useMemo(() => {
    if (isFinRestricted) return [];
    const list = staffList.map(staff => {
      const summary = getEmployeeRangeSummary(
        staff,
        timeCards,
        jobs,
        devEntries,
        devCards,
        activeRange.startDate,
        activeRange.endDate,
        nowMs,
        activeRange.regularThreshold
      );
      const activeShift = timeCards.find(
        s => isShiftForStaff(s, staff) && (s.status === 'clocked_in' || s.status === 'on_break')
      );
      return { staff, summary, activeShift };
    });

    list.sort((a, b) => {
      if (teamSort === 'name_asc') return a.staff.name.localeCompare(b.staff.name);
      if (teamSort === 'project_desc') return b.summary.totalProjectHours - a.summary.totalProjectHours;
      return b.summary.totalShiftHours - a.summary.totalShiftHours;
    });
    return list;
  }, [isFinRestricted, staffList, timeCards, jobs, devEntries, devCards, activeRange, nowMs, teamSort]);

  if (!isOpen) return null;

  const toggleGregDayExpanded = (dateStr: string) => {
    setExpandedGregDays(prev => ({ ...prev, [dateStr]: !prev[dateStr] }));
  };

  // Open Edit Modal for a specific shift
  const handleOpenEdit = (shift: TimeCardShift) => {
    setEditingShift(shift);
    setEditDate(shift.date || '');
    setEditStatus(shift.status === 'clocked_in' ? 'clocked_in' : 'clocked_out');

    if (shift.clockInTime) {
      const inD = new Date(shift.clockInTime);
      setEditClockIn(`${String(inD.getHours()).padStart(2, '0')}:${String(inD.getMinutes()).padStart(2, '0')}`);
    } else {
      setEditClockIn('08:00');
    }

    if (shift.clockOutTime) {
      const outD = new Date(shift.clockOutTime);
      setEditClockOut(`${String(outD.getHours()).padStart(2, '0')}:${String(outD.getMinutes()).padStart(2, '0')}`);
    } else {
      setEditClockOut('17:00');
    }

    const breakSec = calculateShiftBreakSeconds(shift);
    const roundedBreakMins = Math.round(breakSec / 60);
    setEditBreakMinutes(roundedBreakMins);
    setOriginalBreakMinutes(roundedBreakMins);

    const breakNoteMap: Record<string, string> = {};
    (shift.breaks || []).forEach((b, idx) => {
      const key = b.id || `brk-idx-${idx}`;
      breakNoteMap[key] = b.note || '';
    });
    setEditBreakNotes(breakNoteMap);
    setEditManualBreakNote(shift.breaks?.[0]?.note || '');
    setEditNotes(shift.notes || '');
  };

  const handleSaveShiftEdit = () => {
    if (!editingShift || !onUpdateTimeCards) return;

    const [inHours, inMins] = editClockIn.split(':').map(Number);
    const [outHours, outMins] = editClockOut.split(':').map(Number);
    const [year, month, day] = editDate.split('-').map(Number);

    const inDate = new Date(year, month - 1, day, inHours, inMins, 0, 0);
    const outDate = editStatus === 'clocked_in'
      ? undefined
      : new Date(year, month - 1, day, outHours, outMins, 0, 0);

    const grossSec = outDate ? Math.max(0, Math.floor((outDate.getTime() - inDate.getTime()) / 1000)) : 0;
    const breakSec = Math.max(0, editBreakMinutes * 60);
    const netWorkSec = Math.max(0, grossSec - breakSec);

    const existingBreaks = editingShift.breaks || [];
    let updatedBreaks = existingBreaks;

    if (breakSec === 0) {
      updatedBreaks = [];
    } else if (existingBreaks.length > 0 && editBreakMinutes === originalBreakMinutes) {
      updatedBreaks = existingBreaks.map((b, idx) => {
        const key = b.id || `brk-idx-${idx}`;
        const trimmed = (editBreakNotes[key] || '').trim().slice(0, 500);
        const nextBreak = { ...b };
        if (trimmed) {
          nextBreak.note = trimmed;
        } else {
          delete nextBreak.note;
        }
        return nextBreak;
      });
    } else if (outDate) {
      const combinedExistingNote = existingBreaks
        .map((b, idx) => (editBreakNotes[b.id || `brk-idx-${idx}`] || '').trim())
        .filter(Boolean)
        .join('; ');
      const fallbackNote = (combinedExistingNote || editManualBreakNote || '').trim().slice(0, 500);
      updatedBreaks = [
        {
          id: existingBreaks[0]?.id || `brk-${editingShift.id}`,
          startTime: new Date(inDate.getTime() + Math.floor(grossSec / 2) * 1000 - (breakSec / 2) * 1000).toISOString(),
          endTime: new Date(inDate.getTime() + Math.floor(grossSec / 2) * 1000 + (breakSec / 2) * 1000).toISOString(),
          durationSeconds: breakSec,
          ...(fallbackNote ? { note: fallbackNote } : {})
        }
      ];
    }

    const updatedShift: TimeCardShift = {
      ...editingShift,
      date: editDate,
      clockInTime: inDate.toISOString(),
      clockOutTime: outDate ? outDate.toISOString() : undefined,
      status: editStatus,
      breaks: updatedBreaks,
      totalWorkSeconds: editStatus === 'clocked_in' ? 0 : netWorkSec,
      totalBreakSeconds: breakSec,
      notes: editNotes.trim() || 'Regular Shift',
      missedClockOut: false
    };

    const updatedList = timeCards.map(s => s.id === editingShift.id ? updatedShift : s);
    onUpdateTimeCards(updatedList);
    setEditingShift(null);
  };

  const handleDeleteShift = (shiftId: string) => {
    if (!window.confirm('Are you sure you want to delete this shift record?')) return;
    if (!onUpdateTimeCards) return;
    const updatedList = timeCards.filter(s => s.id !== shiftId);
    onUpdateTimeCards(updatedList);
    setEditingShift(null);
  };

  const handleExportSingleCSV = () => {
    exportSingleEmployeeTimeCardCSV(
      targetStaff,
      timeCards,
      jobs,
      undefined,
      undefined,
      activeRange.badge,
      {
        excludeFinancials: isFinRestricted,
        startDate: activeRange.startDate,
        endDate: activeRange.endDate,
        devEntries,
        devCards
      }
    );
  };

  const handleExportTeamCSV = () => {
    if (isFinRestricted) return;
    exportTeamTimeCardsSummaryCSV(
      staffList,
      timeCards,
      jobs,
      activeRange.badge,
      undefined,
      undefined,
      {
        startDate: activeRange.startDate,
        endDate: activeRange.endDate,
        devEntries,
        devCards,
        regularHourThreshold: activeRange.regularThreshold
      }
    );
  };

  const draftingCoveragePct =
    rangeSummary.totalShiftHours > 0
      ? Math.min(100, Math.round((rangeSummary.totalProjectHours / rangeSummary.totalShiftHours) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">

        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold tracking-tight">
                  Employee Time Cards & Work Shift Reports
                </h2>
                <span className="text-[11px] bg-slate-800 text-blue-300 font-semibold px-2.5 py-0.5 rounded-full border border-slate-700">
                  Biweekly Pay Period Engine
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {isFinRestricted
                  ? 'Reviewing 2-week pay period hours, clocked shifts, project drafting timers, and custom date history'
                  : 'Reviewing 2-week pay period hours, shift punches, project timers, custom date history, and CSV exports'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {effectiveActiveTab === 'single_employee' ? (
              <button
                onClick={handleExportSingleCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                title={`Export ${targetStaff.name}'s time card for ${activeRange.label} to CSV`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export {targetStaff.name.split(' ')[0]}'s CSV</span>
              </button>
            ) : (
              <button
                onClick={handleExportTeamCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                title="Export company-wide timesheet for this date range to CSV"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Company Summary (CSV)</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close time card view"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Manager View Switcher Bar */}
        {isManagerOrAdmin && (
          <div className="bg-slate-100 border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('team_matrix')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'team_matrix'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Company Hours Matrix</span>
              </button>

              <button
                onClick={() => setActiveTab('single_employee')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'single_employee'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Individual Employee Time Card</span>
              </button>
            </div>

            {activeTab === 'single_employee' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">Select Staff:</span>
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-800 text-xs rounded-lg px-2.5 py-1.5 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {staffList.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.title}) {isStaffExemptFromClock(s) ? '• Exempt' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Pay Period & Custom Date Range Selector Bar (Always accessible for historical inspection) */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-3 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Quick Period Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectPayPeriod(0)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  scopeMode === 'pay_period' && payPeriodOffset === 0
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Current Pay Period ({currentPayPeriod.shortLabel})
              </button>

              <button
                type="button"
                onClick={() => handleSelectPayPeriod(-1)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  scopeMode === 'pay_period' && payPeriodOffset === -1
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Last Pay Period ({previousPayPeriod.shortLabel})
              </button>

              <button
                type="button"
                onClick={() => setScopeMode('this_week')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  scopeMode === 'this_week'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                This Week
              </button>

              <button
                type="button"
                onClick={() => setScopeMode('all_time')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  scopeMode === 'all_time'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                All History
              </button>
            </div>

            {/* Biweekly Pay Period Stepper & Dropdown */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectPayPeriod(scopeMode === 'pay_period' ? payPeriodOffset - 1 : -1)}
                className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                title="Previous 2-week pay period"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                value={scopeMode === 'pay_period' ? String(payPeriodOffset) : ''}
                onChange={(e) => {
                  if (e.target.value !== '') {
                    handleSelectPayPeriod(Number(e.target.value));
                  }
                }}
                className="bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                title="Jump to any 2-week pay period"
              >
                {scopeMode !== 'pay_period' && (
                  <option value="">Jump to Pay Period...</option>
                )}
                {recentPayPeriods.map(pp => (
                  <option key={pp.id} value={String(pp.offsetFromCurrent)}>
                    {pp.offsetFromCurrent === 0
                      ? `Current: ${pp.label} (Payday ${formatShortMonthDay(pp.paydayDate)})`
                      : pp.offsetFromCurrent === -1
                      ? `Previous: ${pp.label} (Paid ${formatShortMonthDay(pp.paydayDate)})`
                      : `${pp.label} (Payday ${formatShortMonthDay(pp.paydayDate)})`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleSelectPayPeriod(scopeMode === 'pay_period' ? payPeriodOffset + 1 : 0)}
                disabled={scopeMode === 'pay_period' && payPeriodOffset >= 0}
                className={`p-1.5 border rounded-lg transition-colors ${
                  scopeMode === 'pay_period' && payPeriodOffset >= 0
                    ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300 cursor-pointer'
                }`}
                title="Next 2-week pay period"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Manual Start Date & End Date Pickers */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                <CalendarRange className="w-3.5 h-3.5 text-blue-600" />
                <span>Custom Date Range:</span>
              </span>
              <label className="flex items-center gap-1.5 text-slate-600 font-medium">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Start</span>
                <input
                  type="date"
                  value={displayedStartInput}
                  onChange={(e) => handleManualStartDateChange(e.target.value)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    scopeMode === 'custom' ? 'border-blue-500 ring-1 ring-blue-200' : 'border-slate-300'
                  }`}
                />
              </label>
              <span className="text-slate-400 font-bold">to</span>
              <label className="flex items-center gap-1.5 text-slate-600 font-medium">
                <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">End</span>
                <input
                  type="date"
                  value={displayedEndInput}
                  onChange={(e) => handleManualEndDateChange(e.target.value)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    scopeMode === 'custom' ? 'border-blue-500 ring-1 ring-blue-200' : 'border-slate-300'
                  }`}
                />
              </label>
              {scopeMode === 'custom' && (
                <button
                  type="button"
                  onClick={() => handleSelectPayPeriod(0)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer ml-1"
                >
                  Reset to Current Pay Period
                </button>
              )}
            </div>

            <div className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
              {activeRange.badge}
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">

          {/* VIEW 1: SINGLE EMPLOYEE DETAILED TIME CARD */}
          {effectiveActiveTab === 'single_employee' && (
            <div className="space-y-6">

              {/* Employee Summary Header + Metric Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 border border-blue-200 flex items-center justify-center font-bold text-lg">
                      {targetStaff.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-slate-900">{targetStaff.name}</h3>
                        {isTargetJason ? (
                          <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-bold">
                            Salaried Exempt
                          </span>
                        ) : (
                          <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-semibold">
                            {targetStaff.department || 'Drafting'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">{targetStaff.title} • {targetStaff.email}</p>
                    </div>
                  </div>

                  {!isFinRestricted && (
                    <div className="flex items-center gap-3 text-right">
                      <div>
                        <span className="text-[10px] uppercase font-semibold text-slate-500">Base Hourly Rate</span>
                        <p className="text-base font-bold font-mono text-slate-900">
                          ${(typeof targetStaff.hourlyRate === 'number' && Number.isFinite(targetStaff.hourlyRate) ? targetStaff.hourlyRate : 75).toFixed(2)}<span className="text-xs text-slate-500 font-normal">/hr</span>
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Summary Stat Cards (3 cards for James/Aaron with ZERO dollar values; 4 cards for financial roles) */}
                <div className={`grid grid-cols-1 sm:grid-cols-2 ${isFinRestricted ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-3`}>
                  {/* 1. Total Clocked Shift Time */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 text-xs">
                      <span className="font-semibold">Total Clocked Shift Time</span>
                      <Clock className="w-4 h-4 text-blue-600" />
                    </div>
                    <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                      {rangeSummary.totalShiftHours.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">hrs</span>
                    </p>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      {rangeSummary.shifts.length} {rangeSummary.shifts.length === 1 ? 'shift' : 'shifts'} •{' '}
                      {formatMinutesToReadable(rangeSummary.totalShiftHours * 60)}
                      {scopeMode !== 'all_time' && rangeSummary.overtimeHours > 0
                        ? ` • OT: ${rangeSummary.overtimeHours.toFixed(1)}h`
                        : ''}
                    </span>
                  </div>

                  {/* 2. Automatic Pay Period / Range Drafting & Project Timer Time */}
                  <div className="bg-white border border-indigo-200/80 rounded-xl p-3.5 shadow-xs">
                    <div className="flex items-center justify-between text-slate-600 text-xs">
                      <span className="font-semibold">
                        {isTargetGreg ? 'Active Timer Time (Dev & CAD)' : 'Drafting / Project Timer Time'}
                      </span>
                      <Layers className="w-4 h-4 text-indigo-600" />
                    </div>
                    <p className="text-xl font-bold font-mono text-indigo-700 mt-1">
                      {rangeSummary.totalProjectHours.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">hrs</span>
                    </p>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      {formatMinutesToReadable(rangeSummary.totalTimerSeconds / 60)} across{' '}
                      {rangeSummary.timerSessions.length}{' '}
                      {rangeSummary.timerSessions.length === 1 ? 'timer' : 'timers'}
                      {rangeSummary.totalShiftHours > 0 ? ` (${draftingCoveragePct}% of shift)` : ''}
                    </span>
                  </div>

                  {/* 3. Break Time */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 text-xs">
                      <span className="font-semibold">Break & Meal Time</span>
                      <Coffee className="w-4 h-4 text-amber-600" />
                    </div>
                    <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                      {rangeSummary.totalBreakHours.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">hrs</span>
                    </p>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      {formatMinutesToReadable(rangeSummary.totalBreakHours * 60)} unpaid rest
                    </span>
                  </div>

                  {/* 4. Estimated Gross — STRICTLY HIDDEN for James & Aaron */}
                  {!isFinRestricted && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
                      <div className="flex items-center justify-between text-slate-500 text-xs">
                        <span className="font-semibold">Estimated Gross</span>
                        <DollarSign className="w-4 h-4 text-emerald-600" />
                      </div>
                      <p className="text-xl font-bold font-mono text-emerald-700 mt-1">
                        ${rangeSummary.estimatedGrossPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </p>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        {scopeMode === 'pay_period'
                          ? `Biweekly (Reg <= 80h)`
                          : scopeMode === 'this_week'
                          ? `Weekly (Reg <= 40h)`
                          : activeRange.label}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* GREG HYATT DEDICATED DAILY ACTIVE TIMERS & TOTAL WORKED BREAKDOWN */}
              {isTargetGreg && (
                <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 overflow-hidden shadow-md">
                  <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Activity className="w-4 h-4 text-indigo-400" />
                        <h4 className="text-sm font-bold text-white">
                          Greg Hyatt • Daily Active Timers & Total Time Worked
                        </h4>
                        <span className="text-[10px] font-mono bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 px-2 py-0.5 rounded-full">
                          {sortedDailyBreakdown.length} {sortedDailyBreakdown.length === 1 ? 'Day' : 'Days'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Every item that ran an active timer each day, each timer&apos;s daily total, and total time worked ({activeRange.label})
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                      <select
                        value={gregDailySort}
                        onChange={(e) => setGregDailySort(e.target.value as GregDailySortOrder)}
                        className="bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="date_desc">Sort: Date (Newest First)</option>
                        <option value="date_asc">Sort: Date (Oldest First)</option>
                        <option value="worked_desc">Sort: Total Worked (Highest)</option>
                        <option value="timers_desc">Sort: Active Timers (Highest)</option>
                      </select>
                    </div>
                  </div>

                  {sortedDailyBreakdown.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                      <p>No shifts or active timers found for Greg Hyatt during {activeRange.label}.</p>
                      {scopeMode === 'pay_period' && payPeriodOffset === 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectPayPeriod(-1)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          View Last Pay Period ({previousPayPeriod.shortLabel})
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-800 max-h-[420px] overflow-y-auto">
                      {sortedDailyBreakdown.map(day => {
                        const isExpanded = Boolean(expandedGregDays[day.date]);
                        const workedHrs = (day.totalShiftWorkSeconds / 3600).toFixed(2);
                        const timerHrs = (day.totalTimerSeconds / 3600).toFixed(2);
                        const firstIn = day.shifts[0]?.clockInTime;
                        const lastShift = day.shifts[day.shifts.length - 1];

                        return (
                          <div key={day.date} className="p-4 hover:bg-slate-800/40 transition-colors space-y-3">
                            {/* Day Header Bar */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <span className="font-bold text-sm text-white">
                                  {formatDateOnly(day.date)}
                                </span>
                                {day.hasActiveShift && (
                                  <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full animate-pulse">
                                    Shift Active
                                  </span>
                                )}
                                {firstIn && (
                                  <span className="text-[11px] text-slate-400 font-mono">
                                    Shift: {formatTimeOnly(firstIn)} –{' '}
                                    {lastShift?.status === 'clocked_out'
                                      ? formatTimeOnly(lastShift.clockOutTime)
                                      : 'In Progress'}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-blue-400" />
                                  <span className="text-slate-400">Total Worked:</span>
                                  <strong className="font-mono text-white">
                                    {workedHrs} hrs
                                  </strong>
                                  <span className="text-[10px] text-slate-400 font-mono">
                                    ({formatMinutesToReadable(day.totalShiftWorkSeconds / 60)})
                                  </span>
                                </div>
                                <div className="bg-indigo-950/80 border border-indigo-500/40 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-indigo-400" />
                                  <span className="text-indigo-200">Timers Total:</span>
                                  <strong className="font-mono text-indigo-300">
                                    {timerHrs} hrs
                                  </strong>
                                  <span className="text-[10px] text-indigo-300/80 font-mono">
                                    ({day.items.length} {day.items.length === 1 ? 'item' : 'items'})
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Items with Active Timers on This Day */}
                            {day.items.length > 0 ? (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {day.items.map(item => {
                                  const itemHrs = (item.totalSeconds / 3600).toFixed(2);
                                  const isDev = item.source === 'dev_project';
                                  return (
                                    <div
                                      key={item.itemKey}
                                      className="bg-slate-800/80 border border-slate-700/80 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span
                                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                              isDev
                                                ? 'bg-indigo-950 text-indigo-300 border-indigo-500/40'
                                                : 'bg-black text-white border-slate-600 font-mono'
                                            }`}
                                          >
                                            {isDev ? <Code2 className="w-3 h-3" /> : <Briefcase className="w-3 h-3" />}
                                            <span>{item.itemTitle}</span>
                                          </span>
                                          {!isDev && item.itemSublabel && (
                                            <span className="text-xs font-semibold text-slate-200 truncate">
                                              {item.itemSublabel}
                                            </span>
                                          )}
                                          {item.hasLiveTimer && (
                                            <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded-full animate-pulse">
                                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                              ACTIVE
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-400 mt-1 truncate">
                                          {item.sessionCount} {item.sessionCount === 1 ? 'timer run' : 'timer runs'}
                                          {item.sessions[0]?.taskDescription
                                            ? ` • ${item.sessions[0].taskDescription}`
                                            : ''}
                                        </div>
                                      </div>

                                      <div className="text-right shrink-0">
                                        <div className="font-mono font-bold text-sm text-emerald-300">
                                          {formatMinutesToReadable(item.totalSeconds / 60)}
                                        </div>
                                        <div className="font-mono text-[10px] text-slate-400">
                                          {itemHrs} hrs
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500 italic bg-slate-800/40 border border-dashed border-slate-700 rounded-lg px-3 py-2">
                                Clocked shift recorded — no individual project or dev timers were logged on this day.
                              </div>
                            )}

                            {/* Optional Session Details Expandable Toggle */}
                            {day.sessions.length > 0 && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => toggleGregDayExpanded(day.date)}
                                  className="text-[11px] text-indigo-300 hover:text-indigo-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="w-3.5 h-3.5" />
                                      <span>Hide individual timer intervals ({day.sessions.length})</span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3.5 h-3.5" />
                                      <span>View {day.sessions.length} individual timer {day.sessions.length === 1 ? 'session' : 'sessions'} for this day</span>
                                    </>
                                  )}
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-indigo-500/40">
                                    {day.sessions.map(ses => (
                                      <div
                                        key={ses.id}
                                        className="bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-mono text-slate-400 mr-2">
                                            {formatTimeOnly(ses.startTime)} – {ses.isLive ? 'Running' : formatTimeOnly(ses.endTime)}
                                          </span>
                                          <strong className="text-slate-100 mr-1.5">{ses.itemTitle}</strong>
                                          <span className="text-slate-400 truncate">{ses.taskDescription}</span>
                                        </div>
                                        <span className="font-mono font-bold text-indigo-300 shrink-0">
                                          {formatMinutesToReadable(ses.durationSeconds / 60)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Shift History Punches Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>Shift Logs & Punch Records</span>
                    <span className="text-xs text-slate-500 font-normal">
                      ({sortedShifts.length} {sortedShifts.length === 1 ? 'shift' : 'shifts'} in {activeRange.label})
                    </span>
                  </h4>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                      <select
                        value={shiftSort}
                        onChange={(e) => setShiftSort(e.target.value as ShiftSortOrder)}
                        className="bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        <option value="date_desc">Date: Newest First</option>
                        <option value="date_asc">Date: Oldest First</option>
                        <option value="hours_desc">Work Hours: Highest</option>
                        <option value="hours_asc">Work Hours: Lowest</option>
                      </select>
                    </div>

                    <button
                      onClick={handleExportSingleCSV}
                      className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Download CSV</span>
                    </button>
                  </div>
                </div>

                {isTargetJason ? (
                  <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl text-slate-500 text-xs space-y-2">
                    <ShieldCheck className="w-8 h-8 text-blue-500 mx-auto" />
                    <p className="font-semibold text-slate-700 text-sm">
                      Jason is an Operations Manager on Salaried Exempt Status
                    </p>
                    <p className="max-w-md mx-auto">
                      Daily clock punch tracking is not required for Jason. Jason can monitor, audit, and export timesheets for all architectural drafters and team members.
                    </p>
                  </div>
                ) : sortedShifts.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl text-slate-500 text-xs space-y-2.5">
                    <p>No time card shifts recorded for {targetStaff.name} during <strong>{activeRange.label}</strong>.</p>
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {scopeMode === 'pay_period' && payPeriodOffset === 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectPayPeriod(-1)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          View Last Pay Period ({previousPayPeriod.shortLabel})
                        </button>
                      )}
                      {scopeMode !== 'all_time' && (
                        <button
                          type="button"
                          onClick={() => setScopeMode('all_time')}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Show All Recorded History
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Clock In</th>
                            <th className="py-2.5 px-3">Breaks & Meals</th>
                            <th className="py-2.5 px-3">Clock Out</th>
                            <th className="py-2.5 px-3 text-right">Work Hours</th>
                            {!isFinRestricted && <th className="py-2.5 px-3 text-right">Pay Est.</th>}
                            <th className="py-2.5 px-3">Shift Notes</th>
                            <th className="py-2.5 px-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono">
                          {sortedShifts.map((shift) => {
                            const workSec = calculateShiftWorkSeconds(shift, nowMs);
                            const workHours = (workSec / 3600).toFixed(2);
                            const rate = typeof targetStaff.hourlyRate === 'number' && Number.isFinite(targetStaff.hourlyRate) ? targetStaff.hourlyRate : 75;
                            const pay = (parseFloat(workHours) * rate).toFixed(2);

                            return (
                              <tr key={shift.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-2.5 px-3 font-sans font-medium text-slate-900 whitespace-nowrap">
                                  {formatDateOnly(shift.date)}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap font-sans">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      shift.status === 'clocked_in'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 animate-pulse'
                                        : shift.status === 'on_break'
                                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                        : shift.missedClockOut
                                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                                    }`}
                                    title={shift.missedClockOut ? 'Auto-closed after exceeding 16h without clocking out. Click Edit to adjust actual punch.' : undefined}
                                  >
                                    {shift.status === 'clocked_in'
                                      ? 'Clocked In'
                                      : shift.status === 'on_break'
                                      ? 'On Break'
                                      : shift.missedClockOut
                                      ? 'Auto-Closed (Missed Punch)'
                                      : 'Completed'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                                  {formatTimeOnly(shift.clockInTime)}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 font-sans">
                                  {shift.breaks && shift.breaks.length > 0 ? (
                                    <div className="flex flex-col gap-1.5">
                                      {shift.breaks.map((b, idx) => (
                                        <div key={b.id || idx} className="flex flex-col gap-0.5">
                                          <span className="text-[11px] whitespace-nowrap">
                                            {formatTimeOnly(b.startTime)} - {formatTimeOnly(b.endTime)}{' '}
                                            <span className="text-amber-700 font-mono text-[10px]">
                                              ({b.endTime
                                                ? `${Math.round((new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) / 60000)}m`
                                                : 'in progress'})
                                            </span>
                                          </span>
                                          {b.note && (
                                            <span
                                              className="inline-flex items-start gap-1 text-[10px] text-amber-900 bg-amber-50 border border-amber-200/80 rounded px-1.5 py-0.5 max-w-[240px] leading-snug"
                                              title={b.note}
                                            >
                                              <StickyNote className="w-2.5 h-2.5 text-amber-600 shrink-0 mt-0.5" />
                                              <span className="break-words">{b.note}</span>
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 italic whitespace-nowrap">No breaks taken</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                                  {shift.status === 'clocked_out' ? formatTimeOnly(shift.clockOutTime) : <span className="text-emerald-600 font-sans italic">In Progress</span>}
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                                  {workHours} <span className="text-[10px] font-normal text-slate-500 font-sans">hrs</span>
                                </td>
                                {!isFinRestricted && (
                                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                                    ${pay}
                                  </td>
                                )}
                                <td className="py-2.5 px-3 font-sans text-slate-600 max-w-xs truncate text-[11px]">
                                  {shift.notes || '--'}
                                </td>
                                <td className="py-2.5 px-3 text-center whitespace-nowrap font-sans">
                                  <button
                                    onClick={() => handleOpenEdit(shift)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-300 rounded-md text-[11px] font-semibold transition-all cursor-pointer"
                                    title="Edit shift punches, breaks, or notes"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* HISTORICAL PROJECT & DRAFTING TIMERS EXPLORER (Time-Only — ZERO Dollar Values) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 flex-wrap">
                      <Briefcase className="w-4 h-4 text-blue-600" />
                      <span>
                        Project Blueprint & Item Timers ({rangeSummary.timerSessions.length}{' '}
                        {rangeSummary.timerSessions.length === 1 ? 'Session' : 'Sessions'})
                      </span>
                      <span className="font-mono text-[11px] bg-indigo-100 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-md normal-case">
                        Total: {rangeSummary.totalProjectHours.toFixed(2)} hrs ({formatMinutesToReadable(rangeSummary.totalTimerSeconds / 60)})
                      </span>
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Timers ran during <strong>{activeRange.label}</strong> — filter, sort, or group by project and day
                    </p>
                  </div>

                  {/* View Mode Tabs: By Project | By Day | All Sessions */}
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 text-xs self-start lg:self-auto">
                    <button
                      type="button"
                      onClick={() => setTimerViewMode('by_project')}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                        timerViewMode === 'by_project'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      By Project ({rangeSummary.projectRollups.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimerViewMode('by_day')}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                        timerViewMode === 'by_day'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      By Day ({rangeSummary.dailyBreakdown.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimerViewMode('all_sessions')}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                        timerViewMode === 'all_sessions'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All Sessions ({rangeSummary.timerSessions.length})
                    </button>
                  </div>
                </div>

                {/* Search & Sort Controls for Project Timers */}
                {rangeSummary.timerSessions.length > 0 && timerViewMode !== 'by_day' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={timerSearch}
                        onChange={(e) => setTimerSearch(e.target.value)}
                        placeholder="Search job #, customer, project, or task note..."
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                      <select
                        value={timerSort}
                        onChange={(e) => setTimerSort(e.target.value as TimerSortOrder)}
                        className="bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        <option value="date_desc">Sort: Most Recent</option>
                        <option value="date_asc">Sort: Oldest First</option>
                        <option value="duration_desc">Sort: Longest Duration</option>
                        <option value="duration_asc">Sort: Shortest Duration</option>
                        <option value="project_asc">Sort: Project / Job (A–Z)</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Empty State */}
                {rangeSummary.timerSessions.length === 0 ? (
                  <div className="bg-white border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500 space-y-2">
                    <p>No project timers were logged for {targetStaff.name} during <strong>{activeRange.label}</strong>.</p>
                    {scopeMode === 'pay_period' && payPeriodOffset === 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectPayPeriod(-1)}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Check Last Pay Period ({previousPayPeriod.shortLabel})
                      </button>
                    )}
                  </div>
                ) : timerViewMode === 'by_project' ? (
                  /* BY PROJECT ROLLUP VIEW */
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {filteredProjectRollups.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-400">
                        No projects match &ldquo;{timerSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredProjectRollups.map(proj => {
                        const pct = rangeSummary.totalTimerSeconds > 0
                          ? Math.round((proj.totalSeconds / rangeSummary.totalTimerSeconds) * 100)
                          : 0;
                        return (
                          <div
                            key={proj.itemKey}
                            className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`font-mono font-black text-xs px-2 py-0.5 rounded tracking-wide ${
                                    proj.source === 'dev_project'
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-black text-white'
                                  }`}
                                >
                                  {proj.itemTitle}
                                </span>
                                {proj.source === 'cad_job' && proj.itemSublabel && (
                                  <span className="font-bold text-slate-900 text-xs">{proj.itemSublabel}</span>
                                )}
                                {proj.hasLiveTimer && (
                                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full animate-pulse">
                                    Live Timer Running
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                                <span>
                                  {proj.sessionCount} {proj.sessionCount === 1 ? 'timer session' : 'timer sessions'}
                                </span>
                                <span>•</span>
                                <span>Last run: {formatDateOnly(getLocalDateString(new Date(proj.latestStartTime)))}</span>
                                <span>•</span>
                                <span>{pct}% of period timer time</span>
                              </div>
                            </div>

                            <div className="text-left sm:text-right shrink-0">
                              <div className="font-mono font-bold text-sm text-slate-900">
                                {formatMinutesToReadable(proj.totalSeconds / 60)}
                              </div>
                              <div className="font-mono text-[11px] text-indigo-700 font-semibold">
                                {(proj.totalSeconds / 3600).toFixed(2)} hrs
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : timerViewMode === 'by_day' ? (
                  /* BY DAY VIEW (For any employee to correlate daily clocked time vs projects worked on) */
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {sortedDailyBreakdown.map(day => (
                      <div key={day.date} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <span className="font-bold text-xs text-slate-900">{formatDateOnly(day.date)}</span>
                          <div className="flex items-center gap-3 text-[11px] font-mono">
                            <span className="text-slate-600">
                              Clocked: <strong className="text-slate-900">{(day.totalShiftWorkSeconds / 3600).toFixed(2)}h</strong>
                            </span>
                            <span className="text-indigo-700">
                              Timers: <strong>{(day.totalTimerSeconds / 3600).toFixed(2)}h</strong>
                            </span>
                          </div>
                        </div>

                        {day.items.length > 0 ? (
                          <div className="space-y-1.5">
                            {day.items.map(it => (
                              <div key={it.itemKey} className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`font-mono font-black text-[11px] px-2 py-0.5 rounded shrink-0 ${
                                      it.source === 'dev_project' ? 'bg-indigo-600 text-white' : 'bg-black text-white'
                                    }`}
                                  >
                                    {it.itemTitle}
                                  </span>
                                  {it.source === 'cad_job' && it.itemSublabel && (
                                    <span className="text-slate-800 font-medium truncate">{it.itemSublabel}</span>
                                  )}
                                  <span className="text-[11px] text-slate-400 shrink-0">
                                    ({it.sessionCount} {it.sessionCount === 1 ? 'run' : 'runs'})
                                  </span>
                                </div>
                                <span className="font-mono font-bold text-slate-900 shrink-0">
                                  {formatMinutesToReadable(it.totalSeconds / 60)}{' '}
                                  <span className="text-[10px] text-slate-400 font-normal">
                                    ({(it.totalSeconds / 3600).toFixed(2)}h)
                                  </span>
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400 italic">No project timers logged on this day.</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  /* ALL INDIVIDUAL TIMER SESSIONS VIEW */
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {filteredTimerSessions.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-400">
                        No timer sessions match &ldquo;{timerSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredTimerSessions.map((ses) => (
                        <div
                          key={ses.id}
                          className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-semibold text-slate-500 font-mono">
                                {formatShortMonthDay(ses.date, true)} • {formatTimeOnly(ses.startTime)}
                                {ses.isLive ? ' – Live' : ses.endTime ? ` – ${formatTimeOnly(ses.endTime)}` : ''}
                              </span>
                              <span
                                className={`font-mono font-black text-[11px] px-2 py-0.5 rounded tracking-wide ${
                                  ses.source === 'dev_project' ? 'bg-indigo-600 text-white' : 'bg-black text-white'
                                }`}
                              >
                                {ses.itemTitle}
                              </span>
                              {ses.source === 'cad_job' && ses.itemSublabel && (
                                <span className="text-slate-900 font-semibold">{ses.itemSublabel}</span>
                              )}
                              {ses.isLive && (
                                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full animate-pulse">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              {ses.taskDescription}
                            </p>
                          </div>

                          <div className="text-left sm:text-right shrink-0 font-mono">
                            <div className="font-bold text-slate-900">
                              {formatMinutesToReadable(ses.durationSeconds / 60)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {(ses.durationSeconds / 3600).toFixed(2)} hrs
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* VIEW 2: COMPANY HOURS MATRIX (Managers & Admins ONLY — Hidden for James & Aaron) */}
          {effectiveActiveTab === 'team_matrix' && !isFinRestricted && (
            <div className="space-y-5">

              <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Users className="w-5 h-5 text-blue-400" />
                    <h3 className="text-base font-bold text-white">Company-Wide Timesheet & Pay Period Matrix</h3>
                    <span className="text-[11px] bg-blue-600/30 border border-blue-400/40 text-blue-200 px-2 py-0.5 rounded-full font-semibold">
                      {activeRange.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Clocked shift hours, automatic drafting/project timer totals, break durations, and pay estimates for the selected period.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={teamSort}
                    onChange={(e) => setTeamSort(e.target.value as any)}
                    className="bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold rounded-xl px-2.5 py-2 focus:outline-none cursor-pointer"
                  >
                    <option value="shift_desc">Sort: Shift Hours</option>
                    <option value="project_desc">Sort: Drafting / Timer Hours</option>
                    <option value="name_asc">Sort: Name (A–Z)</option>
                  </select>

                  <button
                    onClick={handleExportTeamCSV}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-md transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export Period CSV</span>
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Staff Member</th>
                        <th className="py-2.5 px-3">Title & Dept</th>
                        <th className="py-2.5 px-3">Current Status</th>
                        <th className="py-2.5 px-3 text-right">Hourly Rate</th>
                        <th className="py-2.5 px-3 text-right">Shifts</th>
                        <th className="py-2.5 px-3 text-right">Breaks</th>
                        <th className="py-2.5 px-3 text-right">Shift Hours</th>
                        <th className="py-2.5 px-3 text-right">Drafting / Timers</th>
                        <th className="py-2.5 px-3 text-right">Estimated Gross</th>
                        <th className="py-2.5 px-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {teamSummaries.map(({ staff, summary, activeShift }) => {
                        const isThisJason = isStaffExemptFromClock(staff);
                        const statusLabel = isThisJason
                          ? 'Salaried (Exempt)'
                          : activeShift
                          ? (activeShift.status === 'clocked_in' ? 'Clocked In' : 'On Break')
                          : 'Clocked Out';

                        return (
                          <tr key={staff.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-3 px-3 font-semibold text-slate-900">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
                                  {staff.name.split(' ').map(n => n[0]).join('')}
                                </div>
                                <span>{staff.name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-slate-600">
                              <div className="text-[11px] font-medium text-slate-800">{staff.title}</div>
                              <div className="text-[10px] text-slate-500">{staff.department || 'Drafting'}</div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    isThisJason
                                      ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                      : statusLabel === 'Clocked In'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 animate-pulse'
                                      : statusLabel === 'On Break'
                                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {statusLabel}
                                </span>
                                {activeShift?.status === 'on_break' && (() => {
                                  const openBrk = (activeShift.breaks || []).find(b => !b.endTime);
                                  if (!openBrk?.note) return null;
                                  return (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 max-w-[180px] truncate"
                                      title={openBrk.note}
                                    >
                                      <StickyNote className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                                      <span className="truncate">{openBrk.note}</span>
                                    </span>
                                  );
                                })()}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-medium text-slate-800">
                              ${(typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75).toFixed(2)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-slate-700">
                              {summary.shifts.length}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-slate-600">
                              {summary.totalBreakHours.toFixed(1)}h
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                              {summary.totalShiftHours.toFixed(2)}h
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-indigo-700 font-semibold">
                              {summary.totalProjectHours.toFixed(2)}h
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                              ${summary.estimatedGrossPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => {
                                    setSelectedStaffId(staff.id);
                                    setActiveTab('single_employee');
                                  }}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                                  title="View individual time card"
                                >
                                  View
                                </button>
                                <button
                                  onClick={() =>
                                    exportSingleEmployeeTimeCardCSV(
                                      staff,
                                      timeCards,
                                      jobs,
                                      undefined,
                                      undefined,
                                      activeRange.badge,
                                      {
                                        startDate: activeRange.startDate,
                                        endDate: activeRange.endDate,
                                        devEntries,
                                        devCards
                                      }
                                    )
                                  }
                                  className="p-1 text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer"
                                  title="Download employee CSV for selected date range"
                                >
                                  <FileSpreadsheet className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-100 border-t border-slate-200 p-3 sm:p-4 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <div>
            My Plan Store Operating System • 2-Week Biweekly Pay Period Tracking
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>

      </div>

      {/* SUB-MODAL: Edit Specific Shift Record */}
      {editingShift && (
        <div className="fixed inset-0 z-60 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-400">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Edit Shift Punch Record</h3>
                  <p className="text-[11px] text-slate-400">
                    {isFinRestricted ? targetStaff.name : `${targetStaff.name} • $${(typeof targetStaff.hourlyRate === 'number' && Number.isFinite(targetStaff.hourlyRate) ? targetStaff.hourlyRate : 75).toFixed(2)}/hr`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingShift(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Date & Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Shift Date
                  </label>
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Shift Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="clocked_out">Completed (Clocked Out)</option>
                    <option value="clocked_in">Active (Clocked In)</option>
                  </select>
                </div>
              </div>

              {/* Clock In & Clock Out Times */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-emerald-600" />
                    <span>Clock In Time</span>
                  </label>
                  <input
                    type="time"
                    value={editClockIn}
                    onChange={(e) => setEditClockIn(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-blue-600" />
                    <span>Clock Out Time</span>
                  </label>
                  <input
                    type="time"
                    value={editClockOut}
                    disabled={editStatus === 'clocked_in'}
                    onChange={(e) => setEditClockOut(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      editStatus === 'clocked_in'
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Break Duration */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Coffee className="w-3 h-3 text-amber-600" />
                    <span>Total Break Time (Minutes)</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">Unpaid meal/rest</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="300"
                    step="5"
                    value={editBreakMinutes}
                    onChange={(e) => setEditBreakMinutes(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-24 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex items-center gap-1">
                    {[0, 15, 30, 45, 60].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setEditBreakMinutes(mins)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                          editBreakMinutes === mins
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {mins === 0 ? 'None' : `${mins}m`}
                      </button>
                    ))}
                  </div>
                </div>

                {editBreakMinutes > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {editingShift.breaks && editingShift.breaks.length > 0 && editBreakMinutes === originalBreakMinutes ? (
                      editingShift.breaks.map((b, idx) => {
                        const key = b.id || `brk-idx-${idx}`;
                        return (
                          <div key={key} className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5">
                            <label className="block text-[10px] font-bold text-amber-900 mb-1 flex items-center gap-1">
                              <StickyNote className="w-3 h-3 text-amber-600" />
                              <span>
                                Break #{idx + 1} Note ({formatTimeOnly(b.startTime)} - {formatTimeOnly(b.endTime)}) — Optional
                              </span>
                            </label>
                            <input
                              type="text"
                              value={editBreakNotes[key] || ''}
                              onChange={(e) => setEditBreakNotes(prev => ({ ...prev, [key]: e.target.value }))}
                              placeholder="Optional note (e.g., Lunch, Errand, Appointment)..."
                              maxLength={500}
                              className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                            />
                          </div>
                        );
                      })
                    ) : (
                      <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5">
                        <label className="block text-[10px] font-bold text-amber-900 mb-1 flex items-center gap-1">
                          <StickyNote className="w-3 h-3 text-amber-600" />
                          <span>Break Note (Optional)</span>
                        </label>
                        <input
                          type="text"
                          value={editManualBreakNote}
                          onChange={(e) => setEditManualBreakNote(e.target.value)}
                          placeholder="Optional note (e.g., Lunch, Errand, Appointment)..."
                          maxLength={500}
                          className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Shift Hours Preview Calculation */}
              {editStatus === 'clocked_out' && (
                <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-blue-800 tracking-wider">
                    Calculated Shift Summary
                  </span>
                  <div className={`grid ${isFinRestricted ? 'grid-cols-2' : 'grid-cols-3'} gap-2 mt-1 text-xs`}>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Gross Span</span>
                      <span className="font-mono font-bold text-slate-800">
                        {(() => {
                          const [ih, im] = editClockIn.split(':').map(Number);
                          const [oh, om] = editClockOut.split(':').map(Number);
                          const totalMins = Math.max(0, (oh * 60 + om) - (ih * 60 + im));
                          return `${(totalMins / 60).toFixed(2)} hrs`;
                        })()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Net Work</span>
                      <span className="font-mono font-bold text-blue-700">
                        {(() => {
                          const [ih, im] = editClockIn.split(':').map(Number);
                          const [oh, om] = editClockOut.split(':').map(Number);
                          const totalMins = Math.max(0, (oh * 60 + om) - (ih * 60 + im));
                          const netMins = Math.max(0, totalMins - editBreakMinutes);
                          return `${(netMins / 60).toFixed(2)} hrs`;
                        })()}
                      </span>
                    </div>
                    {!isFinRestricted && (
                      <div>
                        <span className="text-[10px] text-slate-500 block">Est. Earnings</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {(() => {
                            const [ih, im] = editClockIn.split(':').map(Number);
                            const [oh, om] = editClockOut.split(':').map(Number);
                            const totalMins = Math.max(0, (oh * 60 + om) - (ih * 60 + im));
                            const netMins = Math.max(0, totalMins - editBreakMinutes);
                            const rate = typeof targetStaff.hourlyRate === 'number' && Number.isFinite(targetStaff.hourlyRate) ? targetStaff.hourlyRate : 75;
                            return `$${((netMins / 60) * rate).toFixed(2)}`;
                          })()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Shift Notes / Tasks Performed
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Regular Shift, MPS OS Dev, Drafter coordination..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="bg-slate-50 border-t border-slate-200 p-3 sm:p-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDeleteShift(editingShift.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Shift</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingShift(null)}
                  className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveShiftEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
