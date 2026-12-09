import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  FileSpreadsheet, 
  ChevronLeft, 
  ChevronRight, 
  Filter, 
  Download, 
  Plus, 
  Trash2, 
  Code2, 
  Video, 
  Volume2, 
  Share2, 
  Cpu, 
  DollarSign, 
  Layers,
  ArrowUpDown,
  Briefcase
} from 'lucide-react';
import { GregDevTimeEntry, GregDevProjectCard, Job, StaffUser, TimeCardShift } from '../types';
import { 
  PRESET_DEV_PROJECT_TYPES, 
  filterGregDevEntries, 
  exportGregDevTimeEntriesCSV,
  saveStoredGregDevEntries 
} from '../utils/gregDevTimeService';
import { 
  formatMinutesToReadable, 
  formatDateOnly,
  formatDateRangeLabel,
  formatTimeOnly,
  getBiweeklyPayPeriod,
  getEmployeeDailyActivityInRange,
  getLocalDateString,
  getRecentBiweeklyPayPeriods,
  isDateInRange
} from '../utils/timeCardExport';

interface GregDevTimeReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStaff: StaffUser;
  devEntries: GregDevTimeEntry[];
  devCards?: GregDevProjectCard[];
  timeCards?: TimeCardShift[];
  jobs?: Job[];
  onUpdateDevEntries: (entries: GregDevTimeEntry[]) => void;
}

type ReviewPeriodMode = 'pay_period' | 'custom' | 'daily' | 'weekly' | 'monthly';
type DailySortOption = 'date_desc' | 'date_asc' | 'worked_desc' | 'timers_desc';
type SessionSortOption = 'date_desc' | 'date_asc' | 'duration_desc' | 'duration_asc' | 'project_asc';

export const GregDevTimeReviewModal: React.FC<GregDevTimeReviewModalProps> = ({
  isOpen,
  onClose,
  currentStaff,
  devEntries,
  devCards = [],
  timeCards = [],
  jobs = [],
  onUpdateDevEntries
}) => {
  const [periodFilter, setPeriodFilter] = useState<ReviewPeriodMode>('pay_period');
  const [payPeriodOffset, setPayPeriodOffset] = useState<number>(0);
  const [anchorDate, setAnchorDate] = useState<Date>(new Date());
  const [customStartDate, setCustomStartDate] = useState<string>(() => getBiweeklyPayPeriod(new Date(), 0).startDate);
  const [customEndDate, setCustomEndDate] = useState<string>(() => getBiweeklyPayPeriod(new Date(), 0).endDate);
  const [projectTypeFilter, setProjectTypeFilter] = useState<string>('all');
  const [dailySort, setDailySort] = useState<DailySortOption>('date_desc');
  const [sessionSort, setSessionSort] = useState<SessionSortOption>('date_desc');
  const [nowMs, setNowMs] = useState<number>(Date.now());

  // Live 1-second tick while modal is open so active shifts and running timers update live
  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isOpen]);
  
  // Manual Entry Form state
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualProject, setManualProject] = useState<string>('MPS OS Dev');
  const [manualDate, setManualDate] = useState<string>(() => getLocalDateString(new Date()));
  const [manualHours, setManualHours] = useState<string>('1.5');
  const [manualNotes, setManualNotes] = useState<string>('');

  const recentPayPeriods = useMemo(() => getRecentBiweeklyPayPeriods(10, 0), []);
  const activePayPeriod = useMemo(() => getBiweeklyPayPeriod(new Date(nowMs), payPeriodOffset), [nowMs, payPeriodOffset]);

  // Compute effective [startDateStr, endDateStr] and range label
  const { startDateStr, endDateStr, rangeLabel } = useMemo(() => {
    if (periodFilter === 'pay_period') {
      return {
        startDateStr: activePayPeriod.startDate,
        endDateStr: activePayPeriod.endDate,
        rangeLabel: `Pay Period: ${activePayPeriod.label}`
      };
    }
    if (periodFilter === 'custom') {
      const s = customStartDate && customEndDate && customStartDate > customEndDate ? customEndDate : customStartDate;
      const e = customStartDate && customEndDate && customStartDate > customEndDate ? customStartDate : customEndDate;
      return {
        startDateStr: s || undefined,
        endDateStr: e || undefined,
        rangeLabel: formatDateRangeLabel(s, e)
      };
    }
    const { range } = filterGregDevEntries(devEntries, periodFilter, anchorDate, projectTypeFilter);
    return {
      startDateStr: getLocalDateString(range.start),
      endDateStr: getLocalDateString(range.end),
      rangeLabel: range.label
    };
  }, [periodFilter, activePayPeriod, customStartDate, customEndDate, devEntries, anchorDate, projectTypeFilter]);

  // Filter & sort dev entries based on period and project type
  const filteredEntries = useMemo(() => {
    let base: GregDevTimeEntry[];
    if (periodFilter === 'pay_period' || periodFilter === 'custom') {
      base = devEntries.filter(entry => {
        const entryDate = entry.date ? entry.date.slice(0, 10) : getLocalDateString(new Date(entry.startTime));
        if (!isDateInRange(entryDate, startDateStr, endDateStr)) return false;
        if (projectTypeFilter !== 'all' && entry.projectType.toLowerCase() !== projectTypeFilter.toLowerCase()) {
          return false;
        }
        return true;
      });
    } else {
      base = filterGregDevEntries(devEntries, periodFilter, anchorDate, projectTypeFilter).filtered;
    }

    const sorted = [...base];
    sorted.sort((a, b) => {
      if (sessionSort === 'date_asc') {
        return new Date(a.startTime || a.date).getTime() - new Date(b.startTime || b.date).getTime();
      }
      if (sessionSort === 'duration_desc') {
        return (b.durationSeconds || 0) - (a.durationSeconds || 0);
      }
      if (sessionSort === 'duration_asc') {
        return (a.durationSeconds || 0) - (b.durationSeconds || 0);
      }
      if (sessionSort === 'project_asc') {
        return (a.projectType || '').localeCompare(b.projectType || '');
      }
      return new Date(b.startTime || b.date).getTime() - new Date(a.startTime || a.date).getTime();
    });
    return sorted;
  }, [devEntries, periodFilter, startDateStr, endDateStr, anchorDate, projectTypeFilter, sessionSort]);

  // Daily breakdown: active timer items (dev projects + CAD jobs), total per timer item, and total shift time worked per day
  const dailyActivity = useMemo(() => {
    const raw = getEmployeeDailyActivityInRange(
      currentStaff,
      timeCards,
      jobs,
      devEntries,
      devCards,
      startDateStr,
      endDateStr,
      nowMs
    );
    const filtered = projectTypeFilter === 'all'
      ? raw
      : raw
          .map(day => {
            const matchingItems = day.items.filter(
              item => (item.projectType || item.itemTitle).toLowerCase() === projectTypeFilter.toLowerCase()
            );
            const matchingSessions = day.sessions.filter(
              s => (s.projectType || s.itemTitle).toLowerCase() === projectTypeFilter.toLowerCase()
            );
            return {
              ...day,
              items: matchingItems,
              sessions: matchingSessions,
              totalTimerSeconds: matchingSessions.reduce((sum, s) => sum + s.durationSeconds, 0)
            };
          })
          .filter(day => day.items.length > 0 || day.shifts.length > 0);

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (dailySort === 'date_asc') return a.date.localeCompare(b.date);
      if (dailySort === 'worked_desc') return b.totalShiftWorkSeconds - a.totalShiftWorkSeconds;
      if (dailySort === 'timers_desc') return b.totalTimerSeconds - a.totalTimerSeconds;
      return b.date.localeCompare(a.date);
    });
    return sorted;
  }, [currentStaff, timeCards, jobs, devEntries, devCards, startDateStr, endDateStr, nowMs, projectTypeFilter, dailySort]);

  const totalWorkedShiftSeconds = useMemo(
    () => dailyActivity.reduce((sum, d) => sum + d.totalShiftWorkSeconds, 0),
    [dailyActivity]
  );

  // Totals calculations
  const totalSeconds = filteredEntries.reduce((sum, e) => sum + (e.durationSeconds || 0), 0);
  const totalHours = totalSeconds / 3600;
  const totalGross = filteredEntries.reduce((sum, e) => sum + (e.billableAmount || 0), 0);
  const sessionCount = filteredEntries.length;

  // Breakdown by project type for visual progress bars
  const projectBreakdown = useMemo(() => {
    const map: { [key: string]: number } = {};
    filteredEntries.forEach(e => {
      map[e.projectType] = (map[e.projectType] || 0) + (e.durationSeconds || 0);
    });
    return Object.entries(map).map(([type, seconds]) => ({
      type,
      seconds,
      hours: seconds / 3600,
      percentage: totalSeconds > 0 ? (seconds / totalSeconds) * 100 : 0
    })).sort((a, b) => b.seconds - a.seconds);
  }, [filteredEntries, totalSeconds]);

  if (!isOpen) return null;

  // Navigate Period (Prev / Next)
  const handlePrev = () => {
    if (periodFilter === 'pay_period') {
      setPayPeriodOffset(prev => prev - 1);
      return;
    }
    const nextDate = new Date(anchorDate);
    if (periodFilter === 'daily') {
      nextDate.setDate(nextDate.getDate() - 1);
    } else if (periodFilter === 'weekly') {
      nextDate.setDate(nextDate.getDate() - 7);
    } else {
      nextDate.setMonth(nextDate.getMonth() - 1);
    }
    setAnchorDate(nextDate);
  };

  const handleNext = () => {
    if (periodFilter === 'pay_period') {
      setPayPeriodOffset(prev => Math.min(0, prev + 1));
      return;
    }
    const nextDate = new Date(anchorDate);
    if (periodFilter === 'daily') {
      nextDate.setDate(nextDate.getDate() + 1);
    } else if (periodFilter === 'weekly') {
      nextDate.setDate(nextDate.getDate() + 7);
    } else {
      nextDate.setMonth(nextDate.getMonth() + 1);
    }
    setAnchorDate(nextDate);
  };

  const handleResetCurrent = () => {
    if (periodFilter === 'pay_period') {
      setPayPeriodOffset(0);
    } else if (periodFilter === 'custom') {
      const current = getBiweeklyPayPeriod(new Date(), 0);
      setCustomStartDate(current.startDate);
      setCustomEndDate(current.endDate);
    } else {
      setAnchorDate(new Date());
    }
  };

  // Delete an entry
  const handleDeleteEntry = (id: string) => {
    if (!window.confirm('Delete this dev project time entry?')) return;
    const updated = devEntries.filter(e => e.id !== id);
    onUpdateDevEntries(updated);
    saveStoredGregDevEntries(updated);
  };

  // Save manual entry
  const handleSaveManualEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const hoursNum = parseFloat(manualHours);
    if (isNaN(hoursNum) || hoursNum <= 0) {
      alert('Please enter a valid number of hours.');
      return;
    }

    const durationSeconds = Math.round(hoursNum * 3600);
    const rate = typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) ? currentStaff.hourlyRate : 150;
    const billableAmount = Number((hoursNum * rate).toFixed(2));

    const newEntry: GregDevTimeEntry = {
      id: `dev-entry-manual-${Date.now()}`,
      staffId: currentStaff.id,
      staffName: currentStaff.name,
      projectType: manualProject,
      date: manualDate,
      startTime: new Date(`${manualDate}T09:00:00`).toISOString(),
      endTime: new Date(new Date(`${manualDate}T09:00:00`).getTime() + durationSeconds * 1000).toISOString(),
      durationSeconds,
      notes: manualNotes.trim() || `Manual dev entry for ${manualProject}`,
      hourlyRate: rate,
      billableAmount,
      createdAt: new Date().toISOString()
    };

    const updated = [newEntry, ...devEntries];
    onUpdateDevEntries(updated);
    saveStoredGregDevEntries(updated);
    setShowManualForm(false);
    setManualNotes('');
  };

  const getProjectIcon = (type: string) => {
    switch (type) {
      case 'MPS OS Dev':
        return <Code2 className="w-3.5 h-3.5 text-indigo-400" />;
      case 'BigX Media Dev':
        return <Video className="w-3.5 h-3.5 text-cyan-400" />;
      case 'Sound Extraction Dev':
        return <Volume2 className="w-3.5 h-3.5 text-purple-400" />;
      case 'FB Media Dev':
        return <Share2 className="w-3.5 h-3.5 text-blue-400" />;
      case 'Other Dev':
      default:
        return <Cpu className="w-3.5 h-3.5 text-amber-400" />;
    }
  };

  const getBadgeClass = (type: string) => {
    switch (type) {
      case 'MPS OS Dev':
        return 'bg-indigo-900/60 text-indigo-300 border-indigo-700/50';
      case 'BigX Media Dev':
        return 'bg-cyan-900/60 text-cyan-300 border-cyan-700/50';
      case 'Sound Extraction Dev':
        return 'bg-purple-900/60 text-purple-300 border-purple-700/50';
      case 'FB Media Dev':
        return 'bg-blue-900/60 text-blue-300 border-blue-700/50';
      case 'Other Dev':
      default:
        return 'bg-amber-900/60 text-amber-300 border-amber-700/50';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn font-sans">
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold tracking-tight">
                  Greg Hyatt • Dev Project Time &amp; Daily Activity Review
                </h2>
                <span className="text-[11px] bg-slate-800 text-indigo-300 font-semibold px-2.5 py-0.5 rounded-full border border-slate-700">
                  2-Week Pay Period • Custom Range • Daily Timers
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Review daily active timer items, per-timer totals, total shift time worked, and export CSV reports
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {/* Export CSV Action Button */}
            <button
              onClick={() => exportGregDevTimeEntriesCSV(filteredEntries, periodFilter, rangeLabel, projectTypeFilter)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer hover:scale-[1.02]"
              title={`Export filtered ${rangeLabel} time entries to CSV`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close review modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Navigation Bar: Pay Period / Custom / Daily / Weekly / Monthly & Project Filter */}
        <div className="bg-slate-100 border-b border-slate-200 px-4 sm:px-6 py-3 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Period Segmented Toggle */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-200/80 p-1 rounded-xl">
              {(
                [
                  { key: 'pay_period', label: '2-Week Pay Period' },
                  { key: 'custom', label: 'Custom Dates' },
                  { key: 'daily', label: 'Daily' },
                  { key: 'weekly', label: 'Weekly' },
                  { key: 'monthly', label: 'Monthly' }
                ] as { key: ReviewPeriodMode; label: string }[]
              ).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setPeriodFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    periodFilter === tab.key
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Project Type Filter & Add Manual Button */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={projectTypeFilter}
                  onChange={(e) => setProjectTypeFilter(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-800 text-xs rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="all">All Dev Projects</option>
                  {PRESET_DEV_PROJECT_TYPES.map(p => (
                    <option key={p.type} value={p.type}>{p.type}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => setShowManualForm(!showManualForm)}
                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Manual</span>
              </button>
            </div>
          </div>

          {/* Date Range Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
            {periodFilter === 'custom' ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Date Range:</span>
                <label className="flex items-center gap-1.5 text-xs text-slate-700">
                  <span className="text-[11px] font-semibold text-slate-500">Start</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <span className="text-slate-400 text-xs">to</span>
                <label className="flex items-center gap-1.5 text-xs text-slate-700">
                  <span className="text-[11px] font-semibold text-slate-500">End</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleResetCurrent}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Current Pay Period
                </button>
              </div>
            ) : periodFilter === 'pay_period' ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handlePrev}
                  className="p-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs transition-colors cursor-pointer"
                  title="Previous 2-week pay period"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <select
                  value={payPeriodOffset}
                  onChange={(e) => setPayPeriodOffset(Number(e.target.value))}
                  className="bg-white border border-slate-300 text-slate-800 text-xs font-bold font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {recentPayPeriods.map(p => (
                    <option key={p.id} value={p.offsetFromCurrent}>
                      {p.label}{p.offsetFromCurrent === 0 ? ' (Current Pay Period)' : p.offsetFromCurrent === -1 ? ' (Last Pay Period)' : ''}
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleNext}
                  disabled={payPeriodOffset >= 0}
                  className="p-1.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 rounded-lg text-xs transition-colors cursor-pointer"
                  title="Next 2-week pay period"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setPayPeriodOffset(-1)}
                  className={`px-2.5 py-1 border rounded-lg text-xs font-semibold cursor-pointer ${
                    payPeriodOffset === -1
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  Last Pay Period
                </button>
                <button
                  type="button"
                  onClick={() => setPayPeriodOffset(0)}
                  className={`px-2.5 py-1 border rounded-lg text-xs font-semibold cursor-pointer ${
                    payPeriodOffset === 0
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  Current Pay Period
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrev}
                  className="p-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs transition-colors cursor-pointer"
                  title="Previous period"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="text-xs font-bold text-slate-800 px-2.5 py-1 bg-white border border-slate-300 rounded-lg min-w-44 text-center font-mono">
                  {rangeLabel}
                </span>

                <button
                  onClick={handleNext}
                  className="p-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs transition-colors cursor-pointer"
                  title="Next period"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  onClick={handleResetCurrent}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Today
                </button>
              </div>
            )}

            <span className="text-[11px] font-mono text-slate-500">
              Showing: <strong className="text-slate-800">{rangeLabel}</strong>
            </span>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">

          {/* Manual Entry Form (Collapsible) */}
          {showManualForm && (
            <form onSubmit={handleSaveManualEntry} className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 animate-fadeIn">
              <div className="flex items-center justify-between pb-3 border-b border-indigo-200/80 mb-3">
                <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Log Past Dev Project Session</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="text-slate-400 hover:text-slate-600 text-xs"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-600 mb-1">Project Type</label>
                  <select
                    value={manualProject}
                    onChange={(e) => setManualProject(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    {PRESET_DEV_PROJECT_TYPES.map(p => (
                      <option key={p.type} value={p.type}>{p.type}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-600 mb-1">Duration (Hours)</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    max="24"
                    value={manualHours}
                    onChange={(e) => setManualHours(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-600 mb-1">Estimated Value</label>
                  <div className="px-2.5 py-1.5 bg-indigo-100/70 border border-indigo-200 rounded-lg text-xs font-bold text-indigo-900 font-mono">
                    ${(parseFloat(manualHours || '0') * (typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) ? currentStaff.hourlyRate : 150)).toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <label className="block text-[10px] uppercase font-bold text-slate-600 mb-1">Session Description / Task Notes</label>
                <input
                  type="text"
                  placeholder="e.g. Architectural blueprint calculation algorithm optimization"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold border border-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          )}

          {/* 4-Stat Metric Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs">
                <span className="font-semibold uppercase text-[10px] tracking-wider">Total Dev Hours</span>
                <Clock className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
                {totalHours.toFixed(1)} <span className="text-xs font-normal text-slate-500">hrs</span>
              </p>
              <span className="text-[10px] text-slate-500">
                {formatMinutesToReadable(totalSeconds / 60)} logged
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs">
                <span className="font-semibold uppercase text-[10px] tracking-wider">Total Value</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-emerald-700 mt-1">
                ${totalGross.toFixed(2)}
              </p>
              <span className="text-[10px] text-slate-500">
                @ ${(typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) ? currentStaff.hourlyRate : 150).toFixed(2)}/hr standard rate
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs">
                <span className="font-semibold uppercase text-[10px] tracking-wider">Logged Sessions</span>
                <Layers className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
                {sessionCount} <span className="text-xs font-normal text-slate-500">entries</span>
              </p>
              <span className="text-[10px] text-slate-500">
                Across {projectBreakdown.length} active project{projectBreakdown.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs">
                <span className="font-semibold uppercase text-[10px] tracking-wider">Shift Time Worked</span>
                <Briefcase className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
                {(totalWorkedShiftSeconds / 3600).toFixed(1)} <span className="text-xs font-normal text-slate-500">hrs</span>
              </p>
              <span className="text-[10px] text-slate-500 font-mono">
                {formatMinutesToReadable(totalWorkedShiftSeconds / 60)} across {dailyActivity.length} active day{dailyActivity.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Daily Active Timer Items & Total Time Worked Breakdown */}
          <div className="border border-indigo-200 rounded-2xl overflow-hidden shadow-xs bg-white">
            <div className="bg-indigo-50/80 border-b border-indigo-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Daily Active Timers &amp; Total Time Worked ({dailyActivity.length} Days)</span>
                </h3>
                <p className="text-[11px] text-indigo-800/80 mt-0.5">
                  Shows every item with an active timer on each day, the total for each timer item, and total shift time worked that day
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
                <select
                  value={dailySort}
                  onChange={(e) => setDailySort(e.target.value as DailySortOption)}
                  className="bg-white border border-indigo-200 text-slate-800 text-xs font-semibold rounded-lg px-2 py-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="date_desc">Newest Day First</option>
                  <option value="date_asc">Oldest Day First</option>
                  <option value="worked_desc">Most Shift Time Worked</option>
                  <option value="timers_desc">Most Active Timer Time</option>
                </select>
              </div>
            </div>

            {dailyActivity.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No shifts or active timers recorded during {rangeLabel}.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {dailyActivity.map(day => (
                  <div key={day.date} className="p-3.5 sm:p-4 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {formatDateOnly(day.date)}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {day.date}
                        </span>
                        {(day.hasActiveShift || day.hasLiveTimer) && (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                            Live Now
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <div className="bg-slate-900 text-white px-2.5 py-1 rounded-lg font-mono">
                          <span className="text-slate-400 text-[10px] mr-1.5 font-sans uppercase">Total Worked:</span>
                          <strong>{formatMinutesToReadable(day.totalShiftWorkSeconds / 60)}</strong>
                          <span className="text-slate-400 text-[10px] ml-1">({(day.totalShiftWorkSeconds / 3600).toFixed(2)}h)</span>
                        </div>
                        <div className="bg-indigo-50 text-indigo-900 border border-indigo-200 px-2.5 py-1 rounded-lg font-mono">
                          <span className="text-indigo-600 text-[10px] mr-1.5 font-sans uppercase">Timers Total:</span>
                          <strong>{formatMinutesToReadable(day.totalTimerSeconds / 60)}</strong>
                          <span className="text-indigo-500 text-[10px] ml-1">({(day.totalTimerSeconds / 3600).toFixed(2)}h)</span>
                        </div>
                      </div>
                    </div>

                    {day.items.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">
                        Clocked shift logged ({day.shifts.map(s => `${formatTimeOnly(s.clockInTime)}–${s.clockOutTime ? formatTimeOnly(s.clockOutTime) : 'Active'}`).join(', ')}), no project timers recorded on this day.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {day.items.map(item => (
                          <div
                            key={item.itemKey}
                            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {item.source === 'dev_project' ? (
                                  getProjectIcon(item.itemTitle)
                                ) : (
                                  <Layers className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                )}
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {item.itemTitle}
                                </span>
                                {item.hasLiveTimer && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                {item.itemSublabel ? `${item.itemSublabel} • ` : ''}
                                {item.sessionCount} timer{item.sessionCount === 1 ? '' : 's'}
                              </div>
                            </div>
                            <div className="text-right shrink-0 font-mono">
                              <div className="text-xs font-bold text-indigo-700">
                                {formatMinutesToReadable(item.totalSeconds / 60)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {(item.totalSeconds / 3600).toFixed(2)}h
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Visual Distribution Breakdown Bar */}
          {projectBreakdown.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Project Type Distribution ({rangeLabel})
                </span>
                <span className="text-xs text-slate-500 font-mono">{totalHours.toFixed(1)} total hours</span>
              </div>

              {/* Multi-segmented color bar */}
              <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden flex mb-3">
                {projectBreakdown.map((item) => {
                  let bg = 'bg-indigo-600';
                  if (item.type === 'BigX Media Dev') bg = 'bg-cyan-500';
                  if (item.type === 'Sound Extraction Dev') bg = 'bg-purple-600';
                  if (item.type === 'FB Media Dev') bg = 'bg-blue-600';
                  if (item.type === 'Other Dev') bg = 'bg-amber-500';

                  return (
                    <div
                      key={item.type}
                      className={`${bg} h-full transition-all duration-300`}
                      style={{ width: `${item.percentage}%` }}
                      title={`${item.type}: ${item.hours.toFixed(1)} hrs (${Math.round(item.percentage)}%)`}
                    />
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-3">
                {projectBreakdown.map((item) => (
                  <div key={item.type} className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
                    <span className={`w-2.5 h-2.5 rounded-full ${
                      item.type === 'MPS OS Dev' ? 'bg-indigo-600' :
                      item.type === 'BigX Media Dev' ? 'bg-cyan-500' :
                      item.type === 'Sound Extraction Dev' ? 'bg-purple-600' :
                      item.type === 'FB Media Dev' ? 'bg-blue-600' : 'bg-amber-500'
                    }`} />
                    <span>{item.type}:</span>
                    <strong className="font-mono text-slate-900">{item.hours.toFixed(1)}h</strong>
                    <span className="text-[10px] text-slate-500">({Math.round(item.percentage)}%)</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Time Entries Table */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="bg-slate-100 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                <span>Detailed Dev Session Log ({filteredEntries.length})</span>
                <span className="text-slate-500 font-normal">for {rangeLabel}</span>
              </h3>
              <div className="flex items-center gap-3">
                <select
                  value={sessionSort}
                  onChange={(e) => setSessionSort(e.target.value as SessionSortOption)}
                  className="bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-lg px-2 py-1 cursor-pointer"
                >
                  <option value="date_desc">Newest First</option>
                  <option value="date_asc">Oldest First</option>
                  <option value="duration_desc">Longest Duration</option>
                  <option value="duration_asc">Shortest Duration</option>
                  <option value="project_asc">Project A–Z</option>
                </select>
                <span className="text-xs text-slate-500 font-mono font-bold">
                  Rate: ${(typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) ? currentStaff.hourlyRate : 150).toFixed(2)}/hr
                </span>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <div className="text-center py-12 px-4 bg-white">
                <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">No Dev Time Entries Found</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  No sessions were logged for the selected period ({rangeLabel}).
                </p>
                <button
                  onClick={() => setShowManualForm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Past Dev Session</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Date</th>
                      <th className="py-2.5 px-3.5">Project Type</th>
                      <th className="py-2.5 px-3.5">Time Interval</th>
                      <th className="py-2.5 px-3.5 text-right">Duration</th>
                      <th className="py-2.5 px-3.5 text-right">Hours</th>
                      <th className="py-2.5 px-3.5 text-right">Total ($)</th>
                      <th className="py-2.5 px-3.5">Session Description / Notes</th>
                      <th className="py-2.5 px-3.5 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {filteredEntries.map((entry) => {
                      const startObj = entry.startTime ? new Date(entry.startTime) : null;
                      const endObj = entry.endTime ? new Date(entry.endTime) : null;
                      const startStr = startObj ? startObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--';
                      const endStr = endObj ? endObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--';
                      
                      const hrsDec = (entry.durationSeconds / 3600).toFixed(2);
                      const hrs = Math.floor(entry.durationSeconds / 3600);
                      const mins = Math.floor((entry.durationSeconds % 3600) / 60);

                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3.5 font-sans font-medium text-slate-900 whitespace-nowrap">
                            {entry.date}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap font-sans">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getBadgeClass(entry.projectType)}`}>
                              {getProjectIcon(entry.projectType)}
                              <span>{entry.projectType}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-700 whitespace-nowrap font-sans">
                            {startStr} - {endStr}
                          </td>
                          <td className="py-2.5 px-3.5 text-right text-slate-900 font-bold whitespace-nowrap">
                            {hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`}
                          </td>
                          <td className="py-2.5 px-3.5 text-right text-slate-600 whitespace-nowrap">
                            {hrsDec}h
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                            ${entry.billableAmount.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3.5 font-sans text-slate-700 max-w-sm truncate text-[11px]">
                            {entry.notes || <span className="text-slate-400 italic">No notes</span>}
                          </td>
                          <td className="py-2.5 px-3.5 text-center font-sans">
                            <button
                              onClick={() => handleDeleteEntry(entry.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                              title="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-100 border-t border-slate-200 p-4 px-6 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-600">
            Filtered Report: <strong>{filteredEntries.length} entries</strong> • <strong>{totalHours.toFixed(1)} hrs</strong> • <strong className="text-emerald-700">${totalGross.toFixed(2)}</strong>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => exportGregDevTimeEntriesCSV(filteredEntries, periodFilter, rangeLabel, projectTypeFilter)}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
