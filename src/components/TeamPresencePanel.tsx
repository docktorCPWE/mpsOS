import React, { useState, useMemo } from 'react';
import {
  Users,
  Coffee,
  Clock,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Circle,
  Radio,
  Search,
  X
} from 'lucide-react';
import { StaffUser, Job, TimeCardShift, GregDevProjectCard } from '../types';
import {
  StaffAvailabilityInfo,
  StaffAvailabilityState,
  TeamAvailabilityEntry,
  getTeamAvailabilityRoster,
  formatSecondsToHHMMSS
} from '../utils/timeUtils';
import { formatMinutesToReadable } from '../utils/timeCardExport';

export const AvailabilityDot: React.FC<{
  state: StaffAvailabilityState;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
}> = ({ state, size = 'sm', className = '', title }) => {
  const sizeClass =
    size === 'xs' ? 'w-2 h-2' : size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  const colorClass =
    state === 'working'
      ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
      : state === 'on_break'
      ? 'bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.7)]'
      : state === 'online_idle'
      ? 'bg-sky-400'
      : 'bg-slate-500';

  return (
    <span
      className={`inline-block rounded-full shrink-0 ${sizeClass} ${colorClass} ${
        state === 'working' ? 'animate-pulse' : ''
      } ${className}`}
      title={title}
    />
  );
};

export const AvailabilityBadge: React.FC<{
  availability: StaffAvailabilityInfo;
  compact?: boolean;
  tone?: 'dark' | 'light';
}> = ({ availability, compact = false, tone = 'dark' }) => {
  const { state, breakNote } = availability;

  if (state === 'working') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-mono font-bold border shrink-0 ${
          compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
        } ${
          tone === 'light'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
        }`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        <span>{compact ? 'Working' : 'Clocked In & Working'}</span>
      </span>
    );
  }

  if (state === 'on_break') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-mono font-bold border shrink-0 max-w-[150px] truncate ${
          compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
        } ${
          tone === 'light'
            ? 'bg-amber-50 text-amber-800 border-amber-300'
            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        }`}
        title={breakNote ? `On Break: ${breakNote}` : 'On Break'}
      >
        <Coffee className="w-2.5 h-2.5 shrink-0" />
        <span className="truncate">
          {compact ? 'On Break' : breakNote ? `Break • ${breakNote}` : 'On Break'}
        </span>
      </span>
    );
  }

  if (state === 'online_idle') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-mono font-semibold border shrink-0 ${
          compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
        } ${
          tone === 'light'
            ? 'bg-sky-50 text-sky-800 border-sky-300'
            : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
        }`}
        title="App is open, but not clocked in to work"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
        <span>{compact ? 'Off Clock' : 'Logged In (Off Clock)'}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-mono font-medium border shrink-0 ${
        compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
      } ${
        tone === 'light'
          ? 'bg-slate-100 text-slate-600 border-slate-300'
          : 'bg-slate-800 text-slate-400 border-slate-700'
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
      <span>Offline</span>
    </span>
  );
};

interface TeamAvailabilityPopoverProps {
  staffList: StaffUser[];
  currentStaff: StaffUser;
  authenticatedStaff?: StaffUser | null;
  jobs: Job[];
  timeCards: TimeCardShift[];
  devCards?: GregDevProjectCard[];
  nowTimestamp: number;
  onQuickMessageStaff?: (staffName: string) => void;
  onClose: () => void;
}

export const TeamAvailabilityPopover: React.FC<TeamAvailabilityPopoverProps> = ({
  staffList,
  currentStaff,
  authenticatedStaff = null,
  jobs,
  timeCards,
  devCards = [],
  nowTimestamp,
  onQuickMessageStaff,
  onClose
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'working'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const summary = useMemo(
    () => getTeamAvailabilityRoster(staffList, jobs, timeCards, devCards, nowTimestamp),
    [staffList, jobs, timeCards, devCards, nowTimestamp]
  );

  const selfId = authenticatedStaff?.id || currentStaff.id;

  const filterEntry = (entry: TeamAvailabilityEntry) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (entry.staff.name || '').toLowerCase().includes(q) ||
      (entry.staff.title || '').toLowerCase().includes(q) ||
      (entry.staff.department || '').toLowerCase().includes(q)
    );
  };

  const workingList = summary.working.filter(filterEntry);
  const onBreakList = filterMode === 'working' ? [] : summary.onBreak.filter(filterEntry);
  const onlineIdleList = filterMode === 'working' ? [] : summary.onlineIdle.filter(filterEntry);
  const offlineList = filterMode === 'working' ? [] : summary.offline.filter(filterEntry);

  const renderRow = (entry: TeamAvailabilityEntry) => {
    const { staff, availability } = entry;
    const isSelf = staff.id === selfId;
    const initials = (staff.name || '?')
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    return (
      <div
        key={staff.id}
        className={`px-3 py-2.5 flex items-start justify-between gap-2.5 transition ${
          availability.state === 'working'
            ? 'bg-emerald-950/20 hover:bg-emerald-950/35'
            : availability.state === 'on_break'
            ? 'bg-amber-950/15 hover:bg-amber-950/25'
            : 'hover:bg-slate-800/60'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {/* Avatar + Presence Dot */}
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 relative ${
              availability.state === 'working'
                ? 'bg-emerald-600 text-white ring-2 ring-emerald-400/40'
                : availability.state === 'on_break'
                ? 'bg-amber-600 text-white ring-2 ring-amber-400/30'
                : availability.state === 'online_idle'
                ? 'bg-sky-700 text-white'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {initials}
            <AvailabilityDot
              state={availability.state}
              size="sm"
              className="absolute -bottom-0.5 -right-0.5 border-2 border-slate-900"
              title={availability.optionSuffix}
            />
          </div>

          {/* Name, Status & Detail */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-xs font-bold truncate ${
                  availability.state === 'offline' ? 'text-slate-400' : 'text-white'
                }`}
              >
                {staff.name}
              </span>
              {isSelf && (
                <span className="text-[9px] bg-blue-500/20 text-blue-300 border border-blue-500/35 px-1 py-0.2 rounded font-mono font-bold shrink-0">
                  YOU
                </span>
              )}
              <AvailabilityBadge availability={availability} compact />
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="truncate">{staff.title || staff.role}</span>
              <span
                className={`font-mono shrink-0 ${
                  availability.state === 'working'
                    ? 'text-emerald-300/90'
                    : availability.state === 'on_break'
                    ? 'text-amber-300/90'
                    : 'text-slate-500'
                }`}
              >
                {availability.detail}
              </span>
            </div>

            {/* Active timer / shift duration context when actively working */}
            {availability.state === 'working' && (
              <div className="flex items-center justify-between gap-2 text-[10px] bg-emerald-950/60 border border-emerald-700/40 rounded-lg px-2 py-1 text-emerald-200">
                {availability.activeWork.activeItem && !availability.activeWork.activeItem.isPaused ? (
                  <>
                    <span className="truncate">
                      <span className="text-emerald-400 font-bold">▶ Active:</span>{' '}
                      <strong className="text-white">{availability.activeWork.activeItem.label}</strong>
                    </span>
                    <span className="font-mono font-bold text-emerald-300 shrink-0">
                      {formatSecondsToHHMMSS(availability.activeWork.activeItem.elapsedSeconds)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1 text-emerald-300/90 truncate">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>Clocked in &amp; available for messages/tasks</span>
                    </span>
                    {availability.shiftElapsedSeconds > 0 && (
                      <span className="font-mono text-emerald-300 shrink-0">
                        {formatMinutesToReadable(availability.shiftElapsedSeconds / 60)}
                      </span>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Break context */}
            {availability.state === 'on_break' && (
              <div className="flex items-center justify-between gap-2 text-[10px] bg-amber-950/50 border border-amber-700/40 rounded-lg px-2 py-1 text-amber-200">
                <span className="truncate">
                  <Coffee className="w-3 h-3 inline mr-1 text-amber-400" />
                  {availability.breakNote ? `Break: ${availability.breakNote}` : 'Stepped away on break'}
                </span>
                {availability.breakElapsedSeconds > 0 && (
                  <span className="font-mono text-amber-300 shrink-0">
                    {formatSecondsToHHMMSS(availability.breakElapsedSeconds)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Quick Message Button (so you can directly @mention an active colleague) */}
        {onQuickMessageStaff && !isSelf && (
          <button
            type="button"
            onClick={() => {
              onQuickMessageStaff(staff.name);
              onClose();
            }}
            className={`mt-1 px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0 border ${
              availability.state === 'working'
                ? 'bg-emerald-600/20 hover:bg-emerald-600 text-emerald-200 hover:text-white border-emerald-500/40'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border-slate-700'
            }`}
            title={
              availability.state === 'working'
                ? `Message @${staff.name} in Studio Chat (Working now)`
                : `Leave a message for @${staff.name} (${availability.optionSuffix})`
            }
          >
            <MessageSquare className="w-3 h-3" />
            <span className="hidden sm:inline">Chat</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="absolute right-0 mt-2 w-[340px] sm:w-[420px] max-w-[calc(100vw-1.5rem)] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-3 bg-slate-950 border-b border-slate-800 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Who&apos;s Working Right Now
              </h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Live clock-in &amp; active work status before sending messages or tasks
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Status Counters */}
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="bg-emerald-950/60 border border-emerald-700/50 rounded-lg px-2 py-1.5">
            <div className="text-sm font-mono font-extrabold text-emerald-300 leading-none">
              {summary.workingCount}
            </div>
            <div className="text-[10px] font-semibold text-emerald-200/80 mt-0.5">Working</div>
          </div>
          <div className="bg-amber-950/50 border border-amber-700/40 rounded-lg px-2 py-1.5">
            <div className="text-sm font-mono font-extrabold text-amber-300 leading-none">
              {summary.onBreakCount}
            </div>
            <div className="text-[10px] font-semibold text-amber-200/80 mt-0.5">On Break</div>
          </div>
          <div className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1.5">
            <div className="text-sm font-mono font-extrabold text-slate-300 leading-none">
              {summary.onlineIdleCount + summary.offlineCount}
            </div>
            <div className="text-[10px] font-semibold text-slate-400 mt-0.5">Not Working</div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({summary.totalCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('working')}
              className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                filterMode === 'working'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Working ({summary.workingCount})
            </button>
          </div>

          <div className="relative flex-1">
            <Search className="w-3 h-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter team..."
              className="w-full pl-7 pr-6 py-1 bg-slate-900 border border-slate-700/80 rounded-lg text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grouped Roster List */}
      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/80">
        {/* Section 1: Actively Clocked In & Working */}
        <div>
          <div className="px-3 py-1.5 bg-emerald-950/40 border-b border-emerald-900/50 flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Actively Clocked In &amp; Working
            </span>
            <span className="text-[10px] font-mono text-emerald-300/80">{workingList.length}</span>
          </div>
          {workingList.length === 0 ? (
            <div className="px-3 py-3 text-[11px] text-slate-400 italic text-center">
              {searchQuery
                ? 'No matching team members clocked in right now.'
                : 'No one is actively clocked in right now.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/60">{workingList.map(renderRow)}</div>
          )}
        </div>

        {/* Section 2: On Break */}
        {onBreakList.length > 0 && (
          <div>
            <div className="px-3 py-1.5 bg-amber-950/35 border-b border-amber-900/50 flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Coffee className="w-3 h-3 text-amber-400" />
                On Break (Away)
              </span>
              <span className="text-[10px] font-mono text-amber-300/80">{onBreakList.length}</span>
            </div>
            <div className="divide-y divide-slate-800/60">{onBreakList.map(renderRow)}</div>
          </div>
        )}

        {/* Section 3: Logged In (Not Clocked In) */}
        {onlineIdleList.length > 0 && (
          <div>
            <div className="px-3 py-1.5 bg-sky-950/30 border-b border-sky-900/40 flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <Circle className="w-2.5 h-2.5 text-sky-400 fill-sky-400" />
                Logged In (Not Clocked In)
              </span>
              <span className="text-[10px] font-mono text-sky-300/80">{onlineIdleList.length}</span>
            </div>
            <div className="divide-y divide-slate-800/60">{onlineIdleList.map(renderRow)}</div>
          </div>
        )}

        {/* Section 4: Offline / Clocked Out */}
        {offlineList.length > 0 && (
          <div>
            <div className="px-3 py-1.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-slate-500" />
                Offline / Clocked Out
              </span>
              <span className="text-[10px] font-mono text-slate-500">{offlineList.length}</span>
            </div>
            <div className="divide-y divide-slate-800/60">{offlineList.map(renderRow)}</div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3.5 py-2 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
        <span>Synced live from Time Cards &amp; active sessions</span>
        <span className="font-mono text-emerald-400">Live</span>
      </div>
    </div>
  );
};

interface TeamWorkingLiveStripProps {
  staffList: StaffUser[];
  currentStaff: StaffUser;
  authenticatedStaff?: StaffUser | null;
  jobs: Job[];
  timeCards: TimeCardShift[];
  devCards?: GregDevProjectCard[];
  nowTimestamp: number;
  onQuickMessageStaff?: (staffName: string) => void;
}

/**
 * Compact, always-visible "Working Now" team availability strip shown inside the TimeClockBar
 * for EVERY team member so anyone can immediately see who is actively clocked in and working.
 */
export const TeamWorkingLiveStrip: React.FC<TeamWorkingLiveStripProps> = ({
  staffList,
  currentStaff,
  authenticatedStaff = null,
  jobs,
  timeCards,
  devCards = [],
  nowTimestamp,
  onQuickMessageStaff
}) => {
  const [expanded, setExpanded] = useState(false);

  const summary = useMemo(
    () => getTeamAvailabilityRoster(staffList, jobs, timeCards, devCards, nowTimestamp),
    [staffList, jobs, timeCards, devCards, nowTimestamp]
  );

  const selfId = authenticatedStaff?.id || currentStaff.id;

  if (summary.totalCount === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-800/90">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Live Working Chips */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300 mr-1 shrink-0">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>Working Now:</span>
            <span className="font-mono text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.2 rounded-full text-[10px]">
              {summary.workingCount}/{summary.totalCount}
            </span>
          </div>

          {summary.working.length === 0 ? (
            <span className="text-[11px] text-slate-400 italic">
              No one is clocked in right now
            </span>
          ) : (
            summary.working.map(({ staff, availability }) => {
              const isSelf = staff.id === selfId;
              const firstName = (staff.name || '').split(' ')[0];
              const activeLabel =
                availability.activeWork.activeItem && !availability.activeWork.activeItem.isPaused
                  ? ` • Active: ${availability.activeWork.activeItem.label}`
                  : '';
              const tooltip = `${staff.name} — ${availability.detail}${activeLabel}${
                onQuickMessageStaff && !isSelf ? ' (Click to message in Studio Chat)' : ''
              }`;

              return (
                <button
                  key={staff.id}
                  type="button"
                  onClick={() => {
                    if (onQuickMessageStaff && !isSelf) {
                      onQuickMessageStaff(staff.name);
                    } else {
                      setExpanded(prev => !prev);
                    }
                  }}
                  title={tooltip}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                    isSelf
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                      : 'bg-emerald-950/70 hover:bg-emerald-900/80 border-emerald-600/45 hover:border-emerald-400/70 text-emerald-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span>{firstName}</span>
                  {isSelf && <span className="text-[9px] text-emerald-300/80 font-mono">(you)</span>}
                </button>
              );
            })
          )}

          {/* Compact On Break indicators */}
          {summary.onBreak.map(({ staff, availability }) => {
            const firstName = (staff.name || '').split(' ')[0];
            return (
              <span
                key={staff.id}
                title={`${staff.name} — ${availability.detail}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-950/60 border border-amber-600/40 text-amber-200"
              >
                <Coffee className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                <span>{firstName}</span>
                <span className="text-[9px] text-amber-300/80 font-mono">Break</span>
              </span>
            );
          })}
        </div>

        {/* Right: Expand / Collapse Full Team Status Drawer */}
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[11px] font-semibold transition cursor-pointer shrink-0"
          title="View complete team clock-in & availability status"
        >
          <span>{expanded ? 'Hide Team Status' : 'All Team Status'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Expandable Inline Full Team Grid */}
      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 animate-fadeIn">
          {summary.entries.map(({ staff, availability }) => {
            const isSelf = staff.id === selfId;
            return (
              <div
                key={staff.id}
                className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                  availability.state === 'working'
                    ? 'bg-emerald-950/35 border-emerald-700/50'
                    : availability.state === 'on_break'
                    ? 'bg-amber-950/30 border-amber-700/45'
                    : availability.state === 'online_idle'
                    ? 'bg-sky-950/25 border-sky-800/50'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AvailabilityDot state={availability.state} size="sm" title={availability.optionSuffix} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-xs font-bold truncate ${
                          availability.state === 'offline' ? 'text-slate-400' : 'text-white'
                        }`}
                      >
                        {staff.name}
                      </span>
                      {isSelf && (
                        <span className="text-[9px] text-blue-300 font-mono">(You)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {availability.state === 'working' &&
                      availability.activeWork.activeItem &&
                      !availability.activeWork.activeItem.isPaused
                        ? `▶ ${availability.activeWork.activeItem.label}`
                        : availability.detail}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <AvailabilityBadge availability={availability} compact />
                  {onQuickMessageStaff && !isSelf && availability.state === 'working' && (
                    <button
                      type="button"
                      onClick={() => onQuickMessageStaff(staff.name)}
                      className="p-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 transition cursor-pointer"
                      title={`Message @${staff.name} in Studio Chat`}
                    >
                      <MessageSquare className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
