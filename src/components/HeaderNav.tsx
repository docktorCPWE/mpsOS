import React, { useState, useEffect, useRef } from 'react';
import { Compass, Users, LayoutDashboard, UserCheck, Plus, RefreshCw, AlertTriangle, Layers, Ruler, Building2, DollarSign, Bell, BellOff, Lock, ShieldCheck, Share2, Check, CheckCheck, Trash2, ExternalLink, X, Mail, MessageSquare, AtSign, Database, LogOut, ChevronDown, LifeBuoy, Volume2, VolumeX, Sliders, Megaphone } from 'lucide-react';
import { Job, StaffUser, AppNotification, TimeCardShift, GregDevProjectCard, NotificationPreferences } from '../types';
import { STAFF_USERS, canViewAllProjectCards, canViewTeamProfiles, canSwitchStaffAccounts, isJobArchived, canUserManageStaff, canUserCreateJob, isStaffDeleted, isLegacyMockStaffDoc, formatRelativeLastSeen, isFinancialRestrictedStaff, canUserViewFinancials } from '../data/mockData';
import { formatTimeOnly, isShiftForStaff } from '../utils/timeCardExport';
import { getStaffActiveWork, formatSecondsToHHMMSS, isStaffOnlineWithActivity, getTeamAvailabilityRoster } from '../utils/timeUtils';
import { doesNotificationMatchStaff } from '../utils/mentionUtils';
import { getBrowserPushPermission, requestBrowserPushPermission, BrowserPushPermissionStatus } from '../utils/browserPush';
import { isPushPromptDismissed, setPushPromptDismissed } from '../utils/notificationPrefs';
import { TeamAvailabilityPopover } from './TeamPresencePanel';
import { User as FirebaseUser } from 'firebase/auth';

interface HeaderNavProps {
  userRole: 'drafter' | 'admin' | 'customer';
  setUserRole: (role: 'drafter' | 'admin' | 'customer') => void;
  currentStaff: StaffUser;
  authenticatedStaff?: StaffUser | null;
  setCurrentStaff: (staff: StaffUser) => void;
  staffList?: StaffUser[];
  timeCards?: TimeCardShift[];
  devCards?: GregDevProjectCard[];
  nowTimestamp?: number;
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  jobs: Job[];
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onToggleNotificationRead?: (id: string) => void;
  onDeleteNotification?: (id: string) => void;
  onMarkAllNotificationsRead?: (recipient?: StaffUser | string) => void;
  onClearAllNotifications?: (recipient?: StaffUser | string) => void;
  onClearReadNotifications?: (recipient?: StaffUser | string) => void;
  onSelectJob: (job: Job, options?: { initialTab?: 'overview' | 'canvas' | 'deliverables' | 'comments' | 'audit' | 'time'; highlightCommentId?: string }) => void;
  onOpenNewJobModal: () => void;
  onOpenStaffManagement?: () => void;
  onResetData: () => void;
  onOpenKyleInbox?: () => void;
  onOpenHelpDesk?: () => void;
  unreadHelpDeskCount?: number;
  onJumpToHelpDeskTicket?: (ticketId?: string) => void;
  onOpenBroadcastMessage?: (broadcastMessageId?: string) => void;
  onToggleChat?: () => void;
  onQuickMessageStaff?: (staffName: string) => void;
  isChatOpen?: boolean;
  unreadChatCount?: number;
  notificationPreferences?: NotificationPreferences;
  onOpenNotificationSettings?: () => void;
  onUpdateNotificationPreferences?: (next: NotificationPreferences) => void;
  isCloudConnected?: boolean;
  authUser?: FirebaseUser | null;
  onSignOut?: () => void;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  userRole,
  setUserRole,
  currentStaff,
  authenticatedStaff = null,
  setCurrentStaff,
  staffList = [],
  timeCards = [],
  devCards = [],
  nowTimestamp = Date.now(),
  selectedCustomerId,
  setSelectedCustomerId,
  jobs,
  notifications,
  onMarkNotificationRead,
  onToggleNotificationRead,
  onDeleteNotification,
  onMarkAllNotificationsRead,
  onClearAllNotifications,
  onClearReadNotifications,
  onSelectJob,
  onOpenNewJobModal,
  onOpenStaffManagement,
  onResetData,
  onOpenKyleInbox,
  onOpenHelpDesk,
  unreadHelpDeskCount = 0,
  onJumpToHelpDeskTicket,
  onOpenBroadcastMessage,
  onToggleChat,
  onQuickMessageStaff,
  isChatOpen = false,
  unreadChatCount = 0,
  notificationPreferences,
  onOpenNotificationSettings,
  onUpdateNotificationPreferences,
  isCloudConnected = true,
  authUser = null,
  onSignOut
}) => {
  const [showStaffDropdown, setShowStaffDropdown] = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [showTeamPresencePopover, setShowTeamPresencePopover] = useState(false);
  const [notifFilterTab, setNotifFilterTab] = useState<'unread' | 'all'>('unread');
  const [restrictedModalOpen, setRestrictedModalOpen] = useState(false);
  const [pushPermStatus, setPushPermStatus] = useState<BrowserPushPermissionStatus>(() => getBrowserPushPermission());
  const [pushBannerDismissed, setPushBannerDismissed] = useState<boolean>(() => isPushPromptDismissed());

  const staffDropdownRef = useRef<HTMLDivElement>(null);
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const teamPresenceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showNotifDropdown) {
      setPushPermStatus(getBrowserPushPermission());
    }
  }, [showNotifDropdown]);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (staffDropdownRef.current && !staffDropdownRef.current.contains(target)) {
        setShowStaffDropdown(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(target)) {
        setShowNotifDropdown(false);
      }
      if (teamPresenceRef.current && !teamPresenceRef.current.contains(target)) {
        setShowTeamPresencePopover(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeRoadblocksCount = jobs.filter(j => j.roadblock).length;
  const pendingInvoicingCount = jobs.filter(j => (j.invoice_status || 'Uninvoiced') === 'Pending Invoicing').length;

  // Delegated tasks completed and waiting for Kyle to review
  const allDelegated = jobs.flatMap(j => j.delegated_tasks || []);
  const tasksWaitingForKyle = allDelegated.filter(
    t => !(t.status === 'Revision Requested' || Boolean(t.revisionRequested)) && (t.status === 'Completed' || t.status === 'Under Review' || Boolean(t.completedAt)) && !t.isReviewed
  );
  const waitingForKyleCount = tasksWaitingForKyle.length;

  // Filter notifications for the current active staff user (matches by email OR name)
  const userNotifications = notifications.filter(n => doesNotificationMatchStaff(n, currentStaff));
  const unreadNotifications = userNotifications.filter(n => !n.read);
  const readNotifications = userNotifications.filter(n => n.read);
  const unreadCount = unreadNotifications.length;

  // Displayed notifications based on active tab filter
  const displayedNotifications = notifFilterTab === 'unread' ? unreadNotifications : userNotifications;

  const realViewer = authenticatedStaff || currentStaff;
  const canSeeAllProfiles = canViewTeamProfiles(realViewer);
  const canSwitchAccounts = canSwitchStaffAccounts(realViewer);
  const canManageTeam = canUserManageStaff(realViewer);
  const isInspectingOtherAccount = Boolean(authenticatedStaff && currentStaff.id !== authenticatedStaff.id);
  const visibleStaffRoster = (staffList && staffList.length > 0)
    ? staffList.filter(s => !isLegacyMockStaffDoc(s))
    : STAFF_USERS.filter(s => !isStaffDeleted(s));
  const onlineStaffCount = visibleStaffRoster.filter(s => isStaffOnlineWithActivity(s, jobs, timeCards, devCards, nowTimestamp)).length;
  const teamAvailability = getTeamAvailabilityRoster(visibleStaffRoster, jobs, timeCards, devCards, nowTimestamp);

  const isFinRestricted = isFinancialRestrictedStaff(currentStaff);
  const canSeeFinancials = canUserViewFinancials(currentStaff);
  const isAuthorizedForAdmin = !isFinRestricted && (canSeeFinancials || currentStaff.role === 'drafter_lead' || currentStaff.name === 'Kyle' || currentStaff.canAccessPayroll);

  const handleAdminTabClick = () => {
    if (isAuthorizedForAdmin) {
      setUserRole('admin');
    } else {
      setRestrictedModalOpen(true);
    }
  };

  const handleStaffChange = (staff: StaffUser) => {
    if (!canSwitchAccounts && staff.id !== realViewer.id) {
      return;
    }
    setCurrentStaff(staff);
    setShowStaffDropdown(false);
    // When switching into another drafter's account to inspect their live work, open Drafter Studio immediately
    if (authenticatedStaff && staff.id !== authenticatedStaff.id && userRole !== 'drafter') {
      setUserRole('drafter');
      return;
    }
    // If switching to an unauthorized user while in admin view, switch back to drafter view
    const targetIsAuthorized = !isFinancialRestrictedStaff(staff) && (canUserViewFinancials(staff) || staff.role === 'drafter_lead' || staff.name === 'Kyle' || staff.canAccessPayroll);
    if (!targetIsAuthorized && userRole === 'admin') {
      setUserRole('drafter');
    }
  };

  const handleNotificationClick = (notif: AppNotification) => {
    onMarkNotificationRead(notif.id);
    if (notif.type === 'help_desk_ticket' && onJumpToHelpDeskTicket) {
      onJumpToHelpDeskTicket(notif.ticketId);
      setShowNotifDropdown(false);
      return;
    }
    if (notif.type === 'broadcast') {
      if (onOpenBroadcastMessage && notif.broadcastMessageId) {
        onOpenBroadcastMessage(notif.broadcastMessageId);
      } else if (onToggleChat && !isChatOpen) {
        onToggleChat();
      }
      setShowNotifDropdown(false);
      return;
    }
    if (notif.type === 'help_desk_reply' && onToggleChat) {
      if (!isChatOpen) {
        onToggleChat();
      }
      setShowNotifDropdown(false);
      return;
    }

    const isStudioChatNotif =
      notif.id.startsWith('notif-chat-') ||
      notif.id.startsWith('notif-reply-') ||
      (notif.title || '').toLowerCase().includes('studio chat');

    const targetJob = jobs.find(j => (notif.jobId && j.id === notif.jobId) || (notif.jobNumber && j.job_number === notif.jobNumber));
    if (isStudioChatNotif && !targetJob) {
      if (!isChatOpen && onToggleChat) {
        onToggleChat();
      }
      setShowNotifDropdown(false);
      return;
    }

    if (targetJob) {
      const targetTab = (notif.type === 'tag_mention' || notif.type === 'tag_reply' || notif.type === 'comment')
        ? 'comments'
        : notif.type === 'deliverable_uploaded'
        ? 'deliverables'
        : 'overview';
      onSelectJob(targetJob, { initialTab: targetTab, highlightCommentId: notif.commentId });
      setShowNotifDropdown(false);
    } else if (onToggleChat) {
      if (!isChatOpen) {
        onToggleChat();
      }
      setShowNotifDropdown(false);
    }
  };

  return (
    <>
      <header className="bg-slate-900 text-slate-100 border-b border-slate-800 sticky top-0 z-40 shadow-md w-full">
        {/* Row 1: Brand Logo, System Live Status & Staff Profile Identity */}
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between py-2 sm:py-2.5 gap-4">
            
            {/* Logo & OS Branding - Compact & Sleek */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-blue-700 via-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-blue-600/30 ring-1 ring-white/20 shrink-0">
                <Compass className="w-5 h-5 sm:w-5.5 sm:h-5.5 animate-spin-slow shrink-0 text-white" />
              </div>
              <div className="flex flex-col justify-center shrink-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white font-sans leading-none">
                    My Plan Store
                  </h1>
                  <span className="text-[10px] font-mono font-bold text-sky-300 px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-800/80 uppercase shadow-xs">
                    OS
                  </span>
                  <span
                    className="text-[10px] font-mono font-bold bg-slate-800 text-cyan-300 border border-cyan-700/60 px-1.5 py-0.5 rounded-md inline-block"
                    title="Current My Plan Store OS build version"
                  >
                    {typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'v2.5'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-medium tracking-normal mt-0.5 hidden xl:block leading-none">
                  Architectural Drafting & Customer Workflow Engine
                </p>
              </div>
            </div>

            {/* Center: Live Stats Pill */}
            {userRole !== 'customer' && (
              (() => {
                const isAllAuthorized = canViewAllProjectCards(currentStaff);
                const activeJobs = jobs.filter(j => !isJobArchived(j));
                const relevantCount = isAllAuthorized
                  ? activeJobs.length
                  : activeJobs.filter(j => 
                      j.assigned_drafter.toLowerCase().includes(currentStaff.name.toLowerCase()) ||
                      (j.delegated_tasks || []).some(t => t.assignedTo.toLowerCase().includes(currentStaff.name.toLowerCase())) ||
                      (j.time_logs || []).some(tl => (tl.drafterName || '').toLowerCase().includes(currentStaff.name.toLowerCase()))
                    ).length;

                return (
                  <div className="hidden xl:flex items-center gap-3 bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-300 shrink-0 shadow-inner">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-blue-400" />
                      <span>{isAllAuthorized ? 'Active Plans' : `${currentStaff.name.split(' ')[0]}'s Plans`}: <strong className="text-white">{relevantCount}</strong></span>
                    </div>
                    <span className="text-slate-700">|</span>
                    
                    {canSeeFinancials ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Pending Billing: <strong className="text-amber-300">{pendingInvoicingCount}</strong></span>
                        </div>
                        <span className="text-slate-700">|</span>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5">
                          <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Delegated Tasks</span>
                        </div>
                        <span className="text-slate-700">|</span>
                      </>
                    )}

                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className={`w-3.5 h-3.5 ${activeRoadblocksCount > 0 ? 'text-red-400 animate-pulse' : 'text-slate-500'}`} />
                      <span>Roadblocks: <strong className={activeRoadblocksCount > 0 ? 'text-red-400' : 'text-slate-400'}>{activeRoadblocksCount}</strong></span>
                    </div>

                    <span className="text-slate-700">|</span>

                    {/* Firestore Cloud Database Indicator */}
                    <div className="flex items-center gap-1 font-mono text-[11px] text-emerald-300" title="Connected to Google Cloud Firestore">
                      <Database className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Cloud DB</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    </div>
                  </div>
                );
              })()
            )}

            {/* Right: Who's Working Indicator, Active Staff User Switcher & Sign Out */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Universal "Who's Working" Live Team Availability Popover (Visible to EVERY staff member) */}
              {userRole !== 'customer' && (
                <div ref={teamPresenceRef} className="relative shrink-0">
                  <button
                    id="whos-working-presence-btn"
                    type="button"
                    onClick={() => {
                      setShowTeamPresencePopover(prev => !prev);
                      setShowStaffDropdown(false);
                      setShowNotifDropdown(false);
                    }}
                    className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition shadow-xs cursor-pointer select-none ${
                      showTeamPresencePopover
                        ? 'bg-emerald-950/90 border-emerald-400/80 text-emerald-100 ring-2 ring-emerald-500/25'
                        : teamAvailability.workingCount > 0
                        ? 'bg-emerald-950/50 hover:bg-emerald-950/85 border-emerald-500/45 hover:border-emerald-400/70 text-emerald-200'
                        : 'bg-slate-800/90 hover:bg-slate-800 border-slate-700 hover:border-slate-600 text-slate-300'
                    }`}
                    title={`See who is actively clocked in & working right now (${teamAvailability.workingCount} working, ${teamAvailability.onBreakCount} on break)`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        teamAvailability.workingCount > 0
                          ? 'bg-emerald-400 shadow-[0_0_7px_rgba(52,211,153,0.95)] animate-pulse'
                          : 'bg-slate-500'
                      }`}
                    />
                    <span className="hidden md:inline">Who&apos;s Working</span>
                    <span className="font-mono text-[11px] bg-slate-950/70 border border-emerald-500/35 text-emerald-300 px-1.5 py-0.2 rounded-full">
                      {teamAvailability.workingCount}/{teamAvailability.totalCount}
                    </span>
                    {teamAvailability.onBreakCount > 0 && (
                      <span
                        className="hidden sm:inline-flex items-center font-mono text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/35 px-1.5 py-0.2 rounded-full"
                        title={`${teamAvailability.onBreakCount} on break`}
                      >
                        {teamAvailability.onBreakCount} brk
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-emerald-300/80 transition-transform duration-200 ${
                        showTeamPresencePopover ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showTeamPresencePopover && (
                    <TeamAvailabilityPopover
                      staffList={visibleStaffRoster}
                      currentStaff={currentStaff}
                      authenticatedStaff={authenticatedStaff}
                      jobs={jobs}
                      timeCards={timeCards}
                      devCards={devCards}
                      nowTimestamp={nowTimestamp}
                      onQuickMessageStaff={onQuickMessageStaff}
                      onClose={() => setShowTeamPresencePopover(false)}
                    />
                  )}
                </div>
              )}

              {/* Active Staff User Switcher (Team visibility for Greg, Kyle, Jason, Drew, Ethan) */}
              <div ref={staffDropdownRef} className="relative shrink-0">
                <button
                  id="staff-identity-switcher-btn"
                  type="button"
                  onClick={() => {
                    if (!canSeeAllProfiles) return;
                    setShowStaffDropdown(prev => !prev);
                    setShowNotifDropdown(false);
                    setShowTeamPresencePopover(false);
                  }}
                  className={`flex items-center gap-2 border px-2.5 sm:px-3 py-1.5 rounded-xl text-xs transition shadow-xs text-left select-none ${
                    !canSeeAllProfiles
                      ? 'bg-slate-800/80 border-slate-700/80 cursor-default'
                      : isInspectingOtherAccount
                      ? 'bg-indigo-950/90 border-indigo-400/80 ring-2 ring-indigo-500/30 cursor-pointer'
                      : showStaffDropdown
                      ? 'bg-slate-800 border-blue-500/80 ring-2 ring-blue-500/20 cursor-pointer'
                      : 'bg-slate-800/90 hover:bg-slate-750 border-slate-700 hover:border-slate-600 cursor-pointer'
                  }`}
                  title={
                    canSwitchAccounts
                      ? `Switch into any drafter's account to see if they're logged in & what they're working on (${onlineStaffCount} online)`
                      : canSeeAllProfiles
                      ? `View Team Profiles & Live Online Status (${onlineStaffCount} online)`
                      : `Signed in as ${currentStaff.name}`
                  }
                >
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 relative ${
                    canSeeFinancials ? 'bg-amber-500 text-slate-950 font-mono' : 'bg-blue-600 text-white'
                  }`}>
                    {currentStaff.name.split(' ').map(n => n[0]).join('')}
                    {currentStaff.name.toLowerCase().includes('kyle') && waitingForKyleCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full border border-slate-900 animate-ping"></span>
                    )}
                    {isStaffOnlineWithActivity(currentStaff, jobs, timeCards, devCards, nowTimestamp) && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-slate-900" title="Online"></span>
                    )}
                  </div>
                  
                  <div className="text-left hidden sm:block">
                    <div className="font-bold text-white leading-tight flex items-center gap-1.5 text-xs">
                      {isInspectingOtherAccount && (
                        <span className="text-[9px] bg-indigo-500 text-white px-1.5 py-0.2 rounded font-mono uppercase">
                          Viewing
                        </span>
                      )}
                      <span>{currentStaff.name}</span>
                      {canSeeAllProfiles && (
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded-full font-mono flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {onlineStaffCount} Online
                        </span>
                      )}
                      {currentStaff.name.toLowerCase().includes('kyle') && waitingForKyleCount > 0 && (
                        <span className="text-[8px] bg-amber-500 text-slate-950 font-extrabold px-1.5 py-0.2 rounded-full font-mono">
                          {waitingForKyleCount}
                        </span>
                      )}
                      {currentStaff.name.toLowerCase().includes('greg hyatt') && (
                        <span className="text-[8px] bg-amber-500/25 text-amber-300 border border-amber-400/30 px-1 py-0.2 rounded font-mono hidden md:inline">
                          OWNER
                        </span>
                      )}
                      {canSeeFinancials && (
                        <span className="text-[8px] bg-amber-400/20 text-amber-300 border border-amber-400/30 px-1 py-0.2 rounded font-mono hidden md:inline">
                          FINANCE
                        </span>
                      )}
                      {currentStaff.canDelegate && (
                        <span className="text-[8px] bg-indigo-400/20 text-indigo-300 border border-indigo-400/30 px-1 py-0.2 rounded font-mono hidden md:inline">
                          LEAD
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 leading-tight truncate max-w-[180px]">
                      {isInspectingOtherAccount && authenticatedStaff
                        ? `Signed in as ${authenticatedStaff.name.split(' ')[0]}`
                        : currentStaff.title}
                    </div>
                  </div>

                  {canSeeAllProfiles && (
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${showStaffDropdown ? 'rotate-180 text-blue-400' : ''}`} />
                  )}
                </button>

                {/* Staff Dropdown Menu (Team presence for Greg, Kyle, Jason, Drew, Ethan; Account Switching for Greg, Kyle, Jason, Drew) */}
                {showStaffDropdown && canSeeAllProfiles && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-[420px] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden py-1">
                    <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold tracking-wider text-slate-300 block">
                          {canSwitchAccounts ? 'Switch Into Drafter Account' : 'Team Profiles & Live Presence'}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {canSwitchAccounts
                            ? 'Click any team member to view their login status & active work:'
                            : 'See who is currently logged in & what they are working on:'}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded-full shrink-0">
                        {onlineStaffCount}/{visibleStaffRoster.length} online
                      </span>
                    </div>

                    {isInspectingOtherAccount && authenticatedStaff && (
                      <div className="px-3 py-2 bg-indigo-950/70 border-b border-indigo-800/60 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-indigo-200">
                          Viewing <strong>{currentStaff.name}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStaffChange(authenticatedStaff)}
                          className="text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1 rounded-lg transition cursor-pointer"
                        >
                          Return to {authenticatedStaff.name.split(' ')[0]}
                        </button>
                      </div>
                    )}

                    <div className="divide-y divide-slate-800 max-h-96 overflow-y-auto">
                      {[...visibleStaffRoster]
                        .sort((a, b) => {
                          const aWork = getStaffActiveWork(a, jobs, devCards, nowTimestamp).activeItem && !getStaffActiveWork(a, jobs, devCards, nowTimestamp).activeItem?.isPaused ? 1 : 0;
                          const bWork = getStaffActiveWork(b, jobs, devCards, nowTimestamp).activeItem && !getStaffActiveWork(b, jobs, devCards, nowTimestamp).activeItem?.isPaused ? 1 : 0;
                          if (aWork !== bWork) return bWork - aWork;
                          const aOnline = isStaffOnlineWithActivity(a, jobs, timeCards, devCards, nowTimestamp) ? 1 : 0;
                          const bOnline = isStaffOnlineWithActivity(b, jobs, timeCards, devCards, nowTimestamp) ? 1 : 0;
                          if (aOnline !== bOnline) return bOnline - aOnline;
                          return a.name.localeCompare(b.name);
                        })
                        .map((staff) => {
                        const isCurrent = staff.id === currentStaff.id;
                        const isSelf = Boolean(authenticatedStaff && staff.id === authenticatedStaff.id);
                        const isOnline = isStaffOnlineWithActivity(staff, jobs, timeCards, devCards, nowTimestamp);
                        const activeShift = timeCards.find(
                          tc => isShiftForStaff(tc, staff) && (tc.status === 'clocked_in' || tc.status === 'on_break')
                        );
                        const activeWork = getStaffActiveWork(staff, jobs, devCards, nowTimestamp);
                        const canClickThisRow = canSwitchAccounts || isSelf;

                        return (
                          <button
                            key={staff.id}
                            type="button"
                            onClick={() => {
                              if (canClickThisRow) handleStaffChange(staff);
                            }}
                            disabled={!canClickThisRow}
                            className={`w-full text-left p-2.5 transition flex items-start justify-between group ${
                              isCurrent
                                ? 'bg-blue-950/80 text-white'
                                : canClickThisRow
                                ? 'hover:bg-slate-800/80 text-slate-300 cursor-pointer'
                                : 'text-slate-300 cursor-default'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 relative ${
                                staff.canAccessFinancials ? 'bg-amber-500 text-slate-950 font-mono' : 'bg-blue-600 text-white'
                              }`}>
                                {staff.name.split(' ').map(n => n[0]).join('')}
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-slate-900 ${
                                    isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                                  }`}
                                  title={isOnline ? 'Logged in & online now' : 'Offline'}
                                />
                              </div>
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="font-bold text-xs flex items-center justify-between gap-1.5 text-white">
                                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <span className="truncate">{staff.name}</span>
                                    {isSelf && (
                                      <span className="text-[9px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1 py-0.2 rounded font-mono shrink-0">
                                        YOU
                                      </span>
                                    )}
                                    {isCurrent && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                                    {isOnline ? (
                                      <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.2 rounded-full font-mono shrink-0">
                                        ● Logged In
                                      </span>
                                    ) : (
                                      <span className="text-[9px] bg-slate-800 text-slate-400 border border-slate-700 px-1.5 py-0.2 rounded-full font-mono shrink-0">
                                        Offline
                                      </span>
                                    )}
                                    {activeShift && (
                                      <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-mono shrink-0 ${
                                        activeShift.status === 'on_break'
                                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                          : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                      }`}>
                                        {activeShift.status === 'on_break' ? 'On Break' : 'Clocked In'}
                                      </span>
                                    )}
                                  </div>
                                  {canSwitchAccounts && !isCurrent && (
                                    <span className="text-[10px] font-semibold text-sky-400 opacity-80 group-hover:opacity-100 shrink-0">
                                      Switch →
                                    </span>
                                  )}
                                </div>

                                <div className="text-[10px] text-slate-400 truncate flex items-center justify-between gap-2">
                                  <span className="truncate">{staff.title}</span>
                                  {!isOnline && staff.lastSeenAt && (
                                    <span className="text-[9px] text-slate-500 font-mono shrink-0">
                                      Seen {formatRelativeLastSeen(staff.lastSeenAt, nowTimestamp)}
                                    </span>
                                  )}
                                </div>

                                {/* Live Working On Status */}
                                {activeWork.activeItem ? (
                                  <div className={`text-[10px] px-2 py-1 rounded-lg border flex items-center justify-between gap-2 ${
                                    activeWork.activeItem.isPaused
                                      ? 'bg-amber-950/60 border-amber-800/60 text-amber-200'
                                      : 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                                  }`}>
                                    <span className="truncate font-medium">
                                      {activeWork.activeItem.isPaused ? '⏸ Paused: ' : '▶ Working on: '}
                                      <strong className="text-white">{activeWork.activeItem.label}</strong>
                                      {activeWork.activeItem.sublabel ? ` • ${activeWork.activeItem.sublabel}` : ''}
                                    </span>
                                    <span className="font-mono font-bold text-[10px] shrink-0 text-emerald-300">
                                      {formatSecondsToHHMMSS(activeWork.activeItem.elapsedSeconds)}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    No active timer • {activeWork.assignedJobsCount} {activeWork.assignedJobsCount === 1 ? 'plan' : 'plans'} • {activeWork.openTasksCount} open {activeWork.openTasksCount === 1 ? 'task' : 'tasks'}
                                  </div>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Manage Staff / View Directory Action Button in Dropdown */}
                    {onOpenStaffManagement && canSeeAllProfiles && (
                      <div className="p-2 border-t border-slate-800 bg-slate-950">
                        <button
                          onClick={() => {
                            setShowStaffDropdown(false);
                            onOpenStaffManagement();
                          }}
                          className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{canManageTeam ? 'Manage Staff & Permissions' : 'View Team Profiles Directory'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Authenticated User Sign Out Button */}
              {onSignOut && (
                <button
                  onClick={onSignOut}
                  title={authUser ? `Signed in as ${authUser.email}. Click to Sign Out` : 'Sign Out'}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-red-950/60 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-800/60 rounded-xl text-xs font-medium transition cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-300" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              )}
            </div>

          </div>
        </div>

        {/* Row 2: Secondary Navigation Tabs & Operational Action Controls */}
        <div className="w-full bg-slate-950/80 border-t border-slate-800/80 px-4 sm:px-6 lg:px-8 py-1.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">

            {/* Left: Role Switcher Navigation Tabs */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800 shrink-0">
                <button
                  onClick={() => setUserRole('drafter')}
                  className={`flex items-center gap-1 text-xs font-semibold px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer ${
                    userRole === 'drafter'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Drafter Studio</span>
                  <span className="sm:hidden">Studio</span>
                </button>

                {!isFinRestricted && (
                  <button
                    onClick={handleAdminTabClick}
                    className={`flex items-center gap-1 text-xs font-semibold px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer relative ${
                      userRole === 'admin'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : !isAuthorizedForAdmin
                        ? 'text-slate-500 hover:text-amber-300 hover:bg-slate-900/60'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                    title={
                      isAuthorizedForAdmin
                        ? (currentStaff.name === 'Kyle' ? 'Admin & Project Management Center' : 'Admin & Billing Center')
                        : 'Restricted: Financial & Admin Access limited to Jason, Greg Hyatt, Drew Lupkey, and Kyle'
                    }
                  >
                    {isAuthorizedForAdmin ? (
                      <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>{currentStaff.name === 'Kyle' ? 'Admin & Ops' : 'Admin & Billing'}</span>
                    {!isAuthorizedForAdmin && (
                      <span className="text-[8px] bg-slate-800 text-amber-400 px-1 rounded font-mono">
                        Locked
                      </span>
                    )}
                  </button>
                )}

                <button
                  onClick={() => setUserRole('customer')}
                  className={`flex items-center gap-1 text-xs font-semibold px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer ${
                    userRole === 'customer'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Customer View</span>
                  <span className="sm:hidden">Portal</span>
                </button>
              </div>

              {/* Customer Switcher Dropdown (If Customer Mode) */}
              {userRole === 'customer' && (
                <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 px-2 py-1 rounded-lg text-xs shrink-0">
                  <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-slate-400 font-medium hidden sm:inline">Portal:</span>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="bg-slate-950 text-white text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 py-0.5 px-1.5 rounded border border-slate-700 cursor-pointer"
                  >
                    {jobs.map((job) => (
                      <option key={job.id} value={job.id}>
                        {job.job_number} - {job.customer_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Right: Operational Action Controls */}
            <div className="flex items-center gap-2 min-w-0 max-w-full flex-wrap">

              {/* Job Creation Action: Kyle, Jason Barnett, or Greg Hyatt */}
              {userRole !== 'customer' && (
                canUserCreateJob(currentStaff) ? (
                  <button
                    onClick={onOpenNewJobModal}
                    className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-2.5 py-1 rounded-lg transition shadow-xs border border-blue-400/20 active:scale-95 cursor-pointer shrink-0"
                    title="Create new project (Authorized for Kyle, Jason Barnett & Greg Hyatt)"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Job</span>
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-1 bg-slate-800/80 text-slate-400 text-xs font-medium px-2 py-1 rounded-lg border border-slate-700/60 cursor-not-allowed select-none shrink-0"
                    title="Creation Restricted: Only Kyle, Jason Barnett, or Greg Hyatt can create a new job"
                  >
                    <Lock className="w-3 h-3 text-slate-500" />
                    <span className="hidden xl:inline text-[11px]">New Job</span>
                    <span className="text-[9px] text-amber-400 font-mono bg-amber-500/10 px-1 py-0.2 rounded">Kyle / Jason / Greg</span>
                  </div>
                )
              )}

              {/* Staff Management / Team Profiles Button for Greg, Kyle, Jason, Drew, and Ethan */}
              {onOpenStaffManagement && canSeeAllProfiles && (
                <button
                  onClick={onOpenStaffManagement}
                  className="flex items-center gap-1 bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 text-xs font-semibold px-2.5 py-1 rounded-lg transition shadow-xs active:scale-95 cursor-pointer shrink-0"
                  title={canManageTeam ? 'Manage Staff Directory & Permission Levels' : 'View Team Profiles & Live Presence'}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                  <span className="hidden sm:inline">{canManageTeam ? 'Staff & Perms' : 'Team Profiles'}</span>
                </button>
              )}

              {/* Kyle's Review Inbox Button - Visible strictly to Kyle */}
              {onOpenKyleInbox && currentStaff.name.toLowerCase().includes('kyle') && (
                <button
                  onClick={onOpenKyleInbox}
                  className="flex items-center gap-1 px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-bold transition cursor-pointer shadow-xs shrink-0"
                  title="Open Kyle's Delegation Review Inbox"
                >
                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Kyle's Inbox</span>
                  {waitingForKyleCount > 0 && (
                    <span className="bg-amber-500 text-slate-950 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full font-mono">
                      {waitingForKyleCount}
                    </span>
                  )}
                </button>
              )}

              {/* Help Desk Ticket Submission Button (Available to all users, high-contrast for instant visibility) */}
              {onOpenHelpDesk && (
                <button
                  type="button"
                  onClick={onOpenHelpDesk}
                  className="flex items-center gap-1.5 px-3 py-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 border border-cyan-300 rounded-lg text-xs font-extrabold transition shadow-sm shadow-cyan-500/20 active:scale-95 cursor-pointer shrink-0"
                  title="Open Help Desk to submit an Issue or Suggestion ticket to Greg Hyatt"
                >
                  <LifeBuoy className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                  <span>Help Desk</span>
                </button>
              )}

              {/* General Studio Chat Button (Available to everyone) */}
              {onToggleChat && (
                <button
                  type="button"
                  onClick={onToggleChat}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer relative shadow-xs shrink-0 ${
                    isChatOpen
                      ? 'bg-blue-600 text-white border border-blue-400 shadow-blue-500/20'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-slate-600'
                  }`}
                  title={
                    unreadHelpDeskCount > 0
                      ? `Open Team Studio Chat (${unreadHelpDeskCount} new Help Desk ticket${unreadHelpDeskCount === 1 ? '' : 's'})`
                      : 'Open Team Studio Chat (@mentions & #MPS-plans)'
                  }
                >
                  <MessageSquare className={`w-3.5 h-3.5 ${isChatOpen ? 'text-white' : 'text-blue-400'}`} />
                  <span className="hidden sm:inline">Chat</span>
                  {unreadChatCount > 0 && (
                    <span className="inline-flex items-center gap-1 bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full font-mono">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.95)] animate-pulse" />
                      {unreadChatCount}
                    </span>
                  )}
                  {unreadHelpDeskCount > 0 && (
                    <span
                      className="inline-flex items-center gap-1 bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full font-mono"
                      title={`${unreadHelpDeskCount} new Help Desk ticket${unreadHelpDeskCount === 1 ? '' : 's'} submitted`}
                    >
                      <LifeBuoy className="w-2.5 h-2.5 text-rose-300 animate-pulse" />
                      <span>{unreadHelpDeskCount}</span>
                    </span>
                  )}
                </button>
              )}

              {/* Notification Bell Dropdown */}
              <div ref={notifDropdownRef} className="relative shrink-0">
                <button
                  onClick={() => {
                    setShowNotifDropdown(!showNotifDropdown);
                    setShowStaffDropdown(false);
                  }}
                  className={`p-1.5 border rounded-lg transition relative cursor-pointer ${
                    notificationPreferences?.doNotDisturb
                      ? 'bg-amber-950/70 hover:bg-amber-900/70 border-amber-600/60'
                      : notificationPreferences?.onlyNotifyOnMentions
                      ? 'bg-sky-950/70 hover:bg-sky-900/70 border-sky-600/60'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700'
                  }`}
                  title={
                    notificationPreferences?.doNotDisturb
                      ? 'Notifications (Do Not Disturb active — click to open inbox & settings)'
                      : notificationPreferences?.onlyNotifyOnMentions
                      ? 'Notifications (@Mentions Only mode active — click to open inbox & settings)'
                      : 'View Notifications, Sound & Push Alert Settings'
                  }
                >
                  {notificationPreferences?.doNotDisturb ? (
                    <BellOff className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Bell
                      className={`w-4 h-4 ${
                        notificationPreferences?.onlyNotifyOnMentions ? 'text-sky-300' : 'text-slate-300'
                      }`}
                    />
                  )}
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center animate-pulse">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {/* Notifications Dropdown Panel */}
                {showNotifDropdown && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden py-1">
                    {/* Header */}
                    <div className="p-3 border-b border-slate-800 bg-slate-950 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-white truncate block">
                            Notifications for {currentStaff.name.split(' ')[0]}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
                            {notificationPreferences?.doNotDisturb
                              ? ' • DND On'
                              : notificationPreferences?.onlyNotifyOnMentions
                              ? ' • @Mentions Only'
                              : ''}
                            {!notificationPreferences?.doNotDisturb &&
                            notificationPreferences &&
                            !notificationPreferences.soundEnabled
                              ? ' • Muted'
                              : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {/* Quick @Mentions Only Focus Mode Toggle */}
                          {notificationPreferences && onUpdateNotificationPreferences && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextOnly = !notificationPreferences.onlyNotifyOnMentions;
                                onUpdateNotificationPreferences({
                                  ...notificationPreferences,
                                  onlyNotifyOnMentions: nextOnly,
                                  categories: nextOnly
                                    ? {
                                        ...notificationPreferences.categories,
                                        mentions: {
                                          ...notificationPreferences.categories.mentions,
                                          enabled: true,
                                        },
                                      }
                                    : notificationPreferences.categories,
                                });
                              }}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                notificationPreferences.onlyNotifyOnMentions
                                  ? 'text-sky-300 bg-sky-950/70 border-sky-600/70 hover:bg-sky-900/70'
                                  : 'text-slate-400 bg-slate-900 border-slate-700 hover:text-white'
                              }`}
                              title={
                                notificationPreferences.onlyNotifyOnMentions
                                  ? '@Mentions Only ON — only explicit @mentions trigger push & sound alerts (click to allow all)'
                                  : 'Only notify when @mentioned (click to silence non-mention popups)'
                              }
                              aria-label="Toggle @Mentions Only notification mode"
                            >
                              <AtSign className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Quick Mute / Unmute Sound Toggle */}
                          {notificationPreferences && onUpdateNotificationPreferences && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateNotificationPreferences({
                                  ...notificationPreferences,
                                  soundEnabled: !notificationPreferences.soundEnabled,
                                })
                              }
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                notificationPreferences.soundEnabled && !notificationPreferences.doNotDisturb
                                  ? 'text-emerald-300 bg-emerald-950/60 border-emerald-800/60 hover:bg-emerald-900/70'
                                  : 'text-slate-400 bg-slate-900 border-slate-700 hover:text-white'
                              }`}
                              title={
                                notificationPreferences.soundEnabled
                                  ? 'Notification sounds ON (click to mute)'
                                  : 'Notification sounds MUTED (click to unmute)'
                              }
                            >
                              {notificationPreferences.soundEnabled && !notificationPreferences.doNotDisturb ? (
                                <Volume2 className="w-3.5 h-3.5" />
                              ) : (
                                <VolumeX className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {/* Open Full Notification & Sound Preferences Modal */}
                          {onOpenNotificationSettings && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowNotifDropdown(false);
                                onOpenNotificationSettings();
                              }}
                              className="text-[10px] font-bold text-sky-300 hover:text-white bg-sky-950/70 hover:bg-sky-800/80 px-2 py-1 rounded-lg transition border border-sky-800/60 flex items-center gap-1 cursor-pointer"
                              title="Customize notification sounds, volume, event types & desktop push"
                            >
                              <Sliders className="w-3 h-3" />
                              <span>Settings</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setShowNotifDropdown(false)}
                            className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition cursor-pointer ml-0.5"
                            title="Close"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Bulk inbox actions row */}
                      {(unreadCount > 0 || readNotifications.length > 0 || userNotifications.length > 0) && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {unreadCount > 0 && onMarkAllNotificationsRead && (
                            <button
                              type="button"
                              onClick={() => onMarkAllNotificationsRead(currentStaff)}
                              className="text-[10px] font-semibold text-blue-400 hover:text-blue-200 bg-blue-950/70 hover:bg-blue-900/80 px-2 py-1 rounded transition border border-blue-800/50 flex items-center gap-1 cursor-pointer"
                              title="Mark all alerts as read"
                            >
                              <CheckCheck className="w-3 h-3" />
                              <span>Mark all read</span>
                            </button>
                          )}
                          {readNotifications.length > 0 && onClearReadNotifications && (
                            <button
                              type="button"
                              onClick={() => onClearReadNotifications(currentStaff)}
                              className="text-[10px] font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 px-2 py-1 rounded transition border border-slate-800 hover:border-rose-900/50 flex items-center gap-1 cursor-pointer"
                              title="Clear all read notifications"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Clear read</span>
                            </button>
                          )}
                          {userNotifications.length > 0 && onClearAllNotifications && (
                            <button
                              type="button"
                              onClick={() => onClearAllNotifications(currentStaff)}
                              className="text-[10px] font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 px-2 py-1 rounded transition border border-slate-800 hover:border-rose-900/50 flex items-center gap-1 cursor-pointer"
                              title="Clear all alerts for this user"
                            >
                              <Trash2 className="w-3 h-3 text-rose-400" />
                              <span>Clear all</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* 1-Click Desktop Push Notification Opt-In Prompt */}
                      {pushPermStatus === 'default' && !pushBannerDismissed && (
                        <div className="bg-blue-950/70 border border-blue-700/60 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2">
                          <div className="text-[10px] text-blue-100 leading-snug">
                            <strong className="text-white block">Enable Desktop Push Alerts?</strong>
                            Get alerts for chats &amp; @mentions even in other windows.
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await requestBrowserPushPermission();
                                setPushPermStatus(res.status);
                                if (res.status === 'granted' && notificationPreferences && onUpdateNotificationPreferences) {
                                  onUpdateNotificationPreferences({ ...notificationPreferences, pushEnabled: true });
                                }
                              }}
                              className="text-[10px] font-extrabold bg-blue-600 hover:bg-blue-500 text-white px-2 py-1 rounded-md transition cursor-pointer"
                            >
                              Enable
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPushBannerDismissed(true);
                                setPushPromptDismissed(true);
                              }}
                              className="p-1 text-blue-300 hover:text-white rounded cursor-pointer"
                              title="Dismiss"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Filter Tabs: Unread vs All */}
                      <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => setNotifFilterTab('unread')}
                          className={`flex-1 py-1 px-2 rounded-lg text-xs font-semibold text-center transition cursor-pointer ${
                            notifFilterTab === 'unread'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Unread ({unreadCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotifFilterTab('all')}
                          className={`flex-1 py-1 px-2 rounded-lg text-xs font-semibold text-center transition cursor-pointer ${
                            notifFilterTab === 'all'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          All ({userNotifications.length})
                        </button>
                      </div>
                    </div>

                    {/* Notification List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80">
                      {displayedNotifications.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-400 italic flex flex-col items-center gap-2">
                          <Check className="w-5 h-5 text-emerald-400/60" />
                          <span>
                            {notifFilterTab === 'unread'
                              ? userNotifications.length > 0
                                ? 'No unread notifications! All caught up.'
                                : `No active notifications for ${currentStaff.name}. You're all caught up!`
                              : `No notifications recorded for ${currentStaff.name}.`}
                          </span>
                          {notifFilterTab === 'unread' && readNotifications.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setNotifFilterTab('all')}
                              className="text-xs text-blue-400 hover:text-blue-300 underline font-medium mt-1 cursor-pointer"
                            >
                              View {readNotifications.length} previously read {readNotifications.length === 1 ? 'alert' : 'alerts'}
                            </button>
                          )}
                        </div>
                      ) : (
                        displayedNotifications.map((notif) => (
                          <div
                            key={notif.id}
                            onClick={() => handleNotificationClick(notif)}
                            className={`p-3 text-xs transition cursor-pointer hover:bg-slate-850 space-y-1.5 group relative ${
                              notif.read ? 'opacity-75 bg-slate-900/90' : 'bg-slate-850/90 border-l-3 border-blue-500'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                {notif.type === 'tag_mention' ? (
                                  <span className="bg-blue-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                                    <AtSign className="w-2.5 h-2.5" /> MENTION
                                  </span>
                                ) : notif.type === 'tag_reply' ? (
                                  <span className="bg-indigo-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                                    FOLLOW-UP
                                  </span>
                                ) : notif.type === 'delegation' || notif.type === 'delegated_task' ? (
                                  <span className="bg-amber-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    TASK
                                  </span>
                                ) : notif.type === 'broadcast' ? (
                                  <span className="bg-amber-500 text-slate-950 font-mono text-[9px] font-extrabold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                                    <Megaphone className="w-2.5 h-2.5" /> BROADCAST
                                  </span>
                                ) : notif.type === 'chat_message' ? (
                                  <span className="bg-sky-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    CHAT
                                  </span>
                                ) : notif.type === 'help_desk_ticket' || notif.type === 'help_desk_reply' ? (
                                  <span className="bg-cyan-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    HELP DESK
                                  </span>
                                ) : notif.type === 'roadblock' ? (
                                  <span className="bg-rose-600/90 text-white font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    ROADBLOCK
                                  </span>
                                ) : null}

                                <span className="font-bold text-white text-[11px] leading-tight break-words">
                                  {notif.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {!notif.read && (
                                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" title="Unread" />
                                )}
                                {onDeleteNotification && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteNotification(notif.id);
                                    }}
                                    className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded transition cursor-pointer"
                                    title="Delete notification permanently"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <p className="text-[11px] text-slate-300 leading-snug">
                              {notif.message}
                            </p>

                            {/* Project details pill preview if carried over */}
                            {notif.projectDetails && (
                              <div className="bg-slate-950/80 border border-slate-800 rounded-md p-1.5 text-[10px] text-slate-300 font-mono flex items-center justify-between">
                                <span>📋 {notif.projectDetails.customerName} ({notif.projectDetails.phase})</span>
                                <span className="text-blue-400 font-bold hover:underline">Open ↗</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/40">
                              <span>From: <strong className="text-slate-300">{notif.senderName || 'System'}</strong></span>
                              <div className="flex items-center gap-2">
                                <span>{formatTimeOnly(notif.timestamp, true)}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onToggleNotificationRead) {
                                      onToggleNotificationRead(notif.id);
                                    } else {
                                      onMarkNotificationRead(notif.id);
                                    }
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 transition cursor-pointer ${
                                    notif.read
                                      ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-700/60'
                                      : 'text-sky-400 hover:text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-800/60'
                                  }`}
                                  title={notif.read ? 'Mark as unread' : 'Mark as read'}
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>{notif.read ? 'Mark unread' : 'Mark read'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Reset Demo Data Button */}
              <button
                onClick={onResetData}
                title="Reset to default mock data"
                className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition border border-transparent hover:border-slate-700 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

            </div>

          </div>
        </div>
      </header>

      {/* Restricted Access Information Modal */}
      {restrictedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>

            <div>
              <h3 className="font-bold text-slate-900 text-base">Financial & Billing Access Restricted</h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                As a standard security protocol, invoicing values, financials, and the Admin & Billing dashboard are restricted to:
              </p>
              
              <div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-left space-y-1.5 text-xs font-semibold text-slate-800">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Greg Hyatt (Owner & Principal Architect)</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Jason (Project Manager & Operations)</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Kyle (Lead Project Manager & Senior Drafter)</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Drew Lupkey (Admin & Billing Specialist)</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 mt-3">
                Currently logged in as <strong>{currentStaff.name}</strong>. To view Admin & Billing, switch identity to Greg Hyatt, Jason, Kyle, or Drew Lupkey in the top bar.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setRestrictedModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition"
              >
                Close
              </button>
              <button
                onClick={() => {
                  const greg =
                    visibleStaffRoster.find(s => s.id === 'staff-greg' || s.name.toLowerCase().includes('greg hyatt')) ||
                    STAFF_USERS.find(s => s.name === 'Greg Hyatt');
                  if (greg) handleStaffChange(greg);
                  setUserRole('admin');
                  setRestrictedModalOpen(false);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition shadow-xs"
              >
                Switch to Greg Hyatt & Open
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
