import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Megaphone, Image as ImageIcon, CheckCheck, ArrowUpRight } from 'lucide-react';
import { Job, JobActiveTimer, JobPhase, EmailTemplate, PinnedLocation, TimeLog, JobComment, StaffUser, AppNotification, DelegatedWorkItem, TaskAttachment, ChatAttachment, ChatMessage, TimeCardShift, TimeCardBreak, GregDevProjectCard, GregDevTimeEntry, PayrollEntry, DeliverableFile, HelpDeskTicket, HelpDeskTicketType, HelpDeskTicketStatus, HelpDeskAttachment, HelpDeskReply, NotificationPreferences } from './types';
import { getStoredJobs, saveStoredJobs, resetStoredJobs, getStoredChatMessages, saveStoredChatMessages, getStoredPendingChatOutbox, saveStoredPendingChatOutbox, getStoredPendingJobComments, saveStoredPendingJobComments, STAFF_USERS, INITIAL_NOTIFICATIONS, isMessageRelevantForUser, doesNameMatchStaff, getStoredStaff, saveStoredStaff, resetStoredStaff, getStoredTimeCards, saveStoredTimeCards, resetStoredTimeCards, isStaffExemptFromClock, getStoredNotifications, saveStoredNotifications, addDismissedNotificationId, getDismissedNotificationIds, canUserCreateJob, getStoredActiveStaffId, saveStoredActiveStaffId, getStoredPayrollEntries, saveStoredPayrollEntries, resetStoredPayrollEntries, getStoredPreferredLayout, saveStoredPreferredLayout, canUserDeleteDelegatedItem, canUserEditDelegation, isStaffDeleted, isLegacyMockStaffDoc, addDeletedStaffId, removeDeletedStaffId, canViewTeamProfiles, canSwitchStaffAccounts, canUserManageStaff, formatRelativeLastSeen, isFinancialRestrictedStaff, canUserViewFinancials } from './data/mockData';
import { extractMentionedStaff, doesNotificationMatchStaff } from './utils/mentionUtils';
import { initNotificationAudioUnlock, playNotificationSound } from './utils/notificationSound';
import { showBrowserPushNotification } from './utils/browserPush';
import {
  getStoredNotificationPreferences,
  saveStoredNotificationPreferences,
  mapNotificationTypeToCategory,
  resolveSoundForCategory,
  doesTextExplicitlyMentionStaff,
  isExplicitMentionNotification
} from './utils/notificationPrefs';
import { 
  isUserGregHyatt, 
  getStoredGregDevCards, 
  saveStoredGregDevCards, 
  getStoredGregDevEntries, 
  saveStoredGregDevEntries,
  sanitizeAndDedupeDevProjectCards,
  getStoredDevCardTimerIntents,
  saveStoredDevCardTimerIntents,
  recordDevCardTimerIntent,
  clearDevCardTimerIntent,
  reconcileDevCardsWithTimerIntents
} from './utils/gregDevTimeService';
import { HeaderNav } from './components/HeaderNav';
import { AuthScreen } from './components/AuthScreen';
import {
  testConnection,
  subscribeToJobs,
  saveJobToFirestore,
  deleteJobFromFirestore,
  seedInitialJobsToFirestore,
  subscribeToStaff,
  saveStaffToFirestore,
  updateStaffFieldsInFirestore,
  deleteStaffFromFirestore,
  deleteDelegatedTaskFromFirestore,
  seedStaffToFirestore,
  subscribeToChat,
  saveChatMessageToFirestore,
  deleteChatMessageFromFirestore,
  hideChatMessagesForStaffInFirestore,
  unhideChatMessagesForStaffInFirestore,
  markChatMessagesAsReadInFirestore,
  purgeDummyDataFromFirestore,
  subscribeToAuth,
  syncAuthToStaffUser,
  logoutUser,
  getDeviceSessionId,
  triggerRemoteLogoutInFirestore,
  hasActiveAuthSession,
  markAuthSessionActive,
  updateStaffPresenceInFirestore,
  purgeRemovedMockStaff,
  subscribeToDevTimeEntries,
  saveDevTimeEntryToFirestore,
  deleteDevTimeEntryFromFirestore,
  subscribeToDevProjectCards,
  saveDevProjectCardsToFirestore,
  saveSingleDevProjectCardToFirestore,
  updateDevCardNotesInFirestore,
  deleteDevProjectCardFromFirestore,
  subscribeToPayrollEntries,
  savePayrollEntryToFirestore,
  deletePayrollEntryFromFirestore,
  seedInitialPayrollEntries,
  subscribeToTimeCards,
  saveTimeCardToFirestore,
  deleteTimeCardFromFirestore,
  seedTimeCardsToFirestore,
  subscribeToNotifications,
  saveNotificationsToFirestore,
  updateNotificationsReadInFirestore,
  deleteNotificationsFromFirestore,
  sanitizeNotificationDocId,
  subscribeToHelpDeskTickets,
  saveHelpDeskTicketToFirestore,
  deleteHelpDeskTicketFromFirestore
} from './services/firebase';
import { User as FirebaseUser } from 'firebase/auth';
import { DrafterDashboard } from './components/DrafterDashboard';
import { AdminBillingDashboard } from './components/AdminBillingDashboard';
import { CustomerPortal } from './components/CustomerPortal';
import { JobDetailModal } from './components/JobDetailModal';
import { EmailSimulatorModal } from './components/EmailSimulatorModal';
import { NewJobModal } from './components/NewJobModal';
import { DelegateWorkModal } from './components/DelegateWorkModal';
import {
  EditDelegationModal,
  DelegationReassignedConfirmModal,
  EditDelegationUpdates,
  DelegationReassignmentConfirmation
} from './components/EditDelegationModal';
import { StartTimerModal } from './components/StartTimerModal';
import { StopTimerModal } from './components/StopTimerModal';
import { CompleteTaskModal, CompleteTaskPayload } from './components/CompleteTaskModal';
import { KyleDelegationInboxModal } from './components/KyleDelegationInboxModal';
import { GeneralChatWidget } from './components/GeneralChatWidget';
import { StaffManagementModal } from './components/StaffManagementModal';
import { TimeClockBar } from './components/TimeClockBar';
import { TimeCardModal } from './components/TimeCardModal';
import { GregDevProjectCardsSection } from './components/GregDevProjectCardsSection';
import { GregDevTimeReviewModal } from './components/GregDevTimeReviewModal';
import { HelpDeskModal, generateNextHelpDeskTicketNumber } from './components/HelpDeskModal';
import { GregHelpDeskBoardsSection, formatHelpDeskReplyWithInstructions } from './components/GregHelpDeskBoardsSection';
import { GregBroadcastModal } from './components/GregBroadcastModal';
import { BroadcastViewerModal } from './components/BroadcastViewerModal';
import { NotificationSettingsModal } from './components/NotificationSettingsModal';
import { LiveNotificationToasts, LiveToastItem } from './components/LiveNotificationToasts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getLocalDateString, isShiftForStaff, formatTimeOnly } from './utils/timeCardExport';
import {
  formatSecondsToReadable,
  formatSecondsToHHMMSS,
  getStaffActiveWork,
  isStaffOnlineWithActivity,
  getStoredJobTimerIntents,
  saveStoredJobTimerIntents,
  recordJobTimerIntent,
  getTimerKeyForStaff,
  getJobActiveTimersMap,
  getJobPausedTimersMap,
  getStaffActiveTimerOnJob,
  getStaffPausedTimerOnJob,
  removeStaffFromTimerMap,
  withUpdatedJobTimers,
  doesSingleDrafterNameMatch,
  doesTimerEntryMatchStaff,
  doesTimeLogMatchDelegatedTask
} from './utils/timeUtils';

const PHASES: JobPhase[] = [
  'Customer Inquiry',
  'Preliminary Layout',
  'Customer Review',
  'Revisions',
  'Exterior Elevations',
  'Construction Prints',
  'Completed',
];

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [userRole, setUserRole] = useState<'drafter' | 'admin' | 'customer'>('drafter');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [nowTimestamp, setNowTimestamp] = useState<number>(Date.now());
  
  // Staff User, Notifications & Time Cards State
  const [staffList, setStaffList] = useState<StaffUser[]>(() => {
    const list = getStoredStaff();
    return list.filter(s => !isStaffDeleted(s));
  });
  const [currentStaff, setCurrentStaff] = useState<StaffUser>(() => {
    const list = getStoredStaff().filter(s => !isStaffDeleted(s));
    return list[0] || STAFF_USERS[0];
  }); // Default: Greg Hyatt (Owner)
  const [notifications, setNotifications] = useState<AppNotification[]>(() => getStoredNotifications());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [syncingChatMessageIds, setSyncingChatMessageIds] = useState<string[]>([]);
  const [failedChatMessageIds, setFailedChatMessageIds] = useState<string[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatPrefillMentionName, setChatPrefillMentionName] = useState<string | null>(null);
  const handleQuickMessageStaff = (staffName: string) => {
    setChatPrefillMentionName(staffName);
    setIsChatOpen(true);
  };
  const [timeCards, setTimeCards] = useState<TimeCardShift[]>([]);
  const [pausedJobsNotice, setPausedJobsNotice] = useState<{ jobNumbers: string[]; devProjects?: string[]; remoteSignedOut?: boolean; type: 'paused' | 'resumed' | 'clock_out_stopped' } | null>(null);
  const [remoteLogoutNotice, setRemoteLogoutNotice] = useState<string | null>(null);
  const [availableUpdateVersion, setAvailableUpdateVersion] = useState<string | null>(null);

  // Greg Hyatt Dev Project Cards & Timesheet State
  const [devCards, setDevCards] = useState<GregDevProjectCard[]>(() => getStoredGregDevCards());
  const [devEntries, setDevEntries] = useState<GregDevTimeEntry[]>(() => getStoredGregDevEntries());
  const [isDevReviewModalOpen, setIsDevReviewModalOpen] = useState(false);

  // Payroll Entries State
  const [payrollEntries, setPayrollEntries] = useState<PayrollEntry[]>(() => getStoredPayrollEntries());

  // Firebase Authentication State
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authEmailVerified, setAuthEmailVerified] = useState<boolean>(false);
  const [authenticatedStaff, setAuthenticatedStaff] = useState<StaffUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isDemoModeBypassed, setIsDemoModeBypassed] = useState<boolean>(false);

  // Modals state
  const [selectedJobForDetail, setSelectedJobForDetail] = useState<Job | null>(null);
  const [jobDetailInitialTab, setJobDetailInitialTab] = useState<'overview' | 'canvas' | 'deliverables' | 'comments' | 'audit' | 'time'>('overview');
  const [jobDetailHighlightCommentId, setJobDetailHighlightCommentId] = useState<string | undefined>(undefined);
  const [emailModalData, setEmailModalData] = useState<EmailTemplate | null>(null);
  const [isNewJobModalOpen, setIsNewJobModalOpen] = useState(false);
  const [jobToDelegate, setJobToDelegate] = useState<Job | null>(null);
  const [taskToEditDelegation, setTaskToEditDelegation] = useState<{ task: DelegatedWorkItem; job: Job } | null>(null);
  const [delegationReassignConfirm, setDelegationReassignConfirm] = useState<DelegationReassignmentConfirmation | null>(null);
  const [taskToComplete, setTaskToComplete] = useState<{ task: DelegatedWorkItem; job: Job } | null>(null);
  const [timerPromptJob, setTimerPromptJob] = useState<{ job: Job; initialNote?: string } | null>(null);
  const [stopTimerPromptJob, setStopTimerPromptJob] = useState<{ job: Job; initialNote?: string } | null>(null);
  const [isKyleInboxOpen, setIsKyleInboxOpen] = useState(false);
  const [isStaffManagementOpen, setIsStaffManagementOpen] = useState(false);
  const [isTimeCardModalOpen, setIsTimeCardModalOpen] = useState(false);
  const [timeCardModalStaffId, setTimeCardModalStaffId] = useState<string | undefined>(undefined);
  const [helpDeskTickets, setHelpDeskTickets] = useState<HelpDeskTicket[]>(() => {
    try {
      const raw = localStorage.getItem('mps_help_desk_tickets_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isHelpDeskModalOpen, setIsHelpDeskModalOpen] = useState(false);
  const [highlightedHelpDeskTicketId, setHighlightedHelpDeskTicketId] = useState<string | null>(null);
  const [isGregBroadcastModalOpen, setIsGregBroadcastModalOpen] = useState(false);
  const [broadcastInitialDraft, setBroadcastInitialDraft] = useState('');
  const [activeBroadcastViewerMsg, setActiveBroadcastViewerMsg] = useState<ChatMessage | null>(null);
  const [isNotificationSettingsOpen, setIsNotificationSettingsOpen] = useState(false);
  const [liveToasts, setLiveToasts] = useState<LiveToastItem[]>([]);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(() =>
    getStoredNotificationPreferences(getStoredStaff().filter(s => !isStaffDeleted(s))[0] || STAFF_USERS[0])
  );
  const devCardsCloudDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const devCardNotesDebounceMapRef = useRef<Record<string, NodeJS.Timeout>>({});
  const devCardsRef = useRef<GregDevProjectCard[]>(devCards);
  const devEntriesRef = useRef<GregDevTimeEntry[]>(devEntries);
  const jobsRef = useRef<Job[]>(jobs);
  const chatMessagesRef = useRef<ChatMessage[]>(chatMessages);
  const pendingDevCardMutationRef = useRef<Record<string, { atMs: number; card: GregDevProjectCard }>>({});
  const pendingJobTimerMutationRef = useRef<Record<string, Record<string, {
    atMs: number;
    drafterKey: string;
    drafterId: string;
    drafterName: string;
    state: 'running' | 'paused' | 'stopped';
    startTime?: string;
    task?: string;
    delegatedTaskId?: string;
    pausedAt?: string;
    elapsedSeconds?: number;
    stoppedAt?: string;
  }>>>({});
  const pendingJobTaskMutationRef = useRef<Record<string, Record<string, { atMs: number; task: DelegatedWorkItem; retryAttempted?: boolean }>>>({});
  const pendingJobCommentMutationRef = useRef<Record<string, Record<string, { atMs: number; comment: JobComment; retryAttempted?: boolean }>>>(getStoredPendingJobComments());
  const pendingJobDeliverableMutationRef = useRef<Record<string, Record<string, { atMs: number; deliverable: DeliverableFile; retryAttempted?: boolean }>>>({});
  const pendingChatSendRef = useRef<Record<string, { atMs: number; message: ChatMessage; retryCount: number; lastRetryAtMs: number; failed?: boolean }>>(getStoredPendingChatOutbox());
  const pendingChatDeleteRef = useRef<Record<string, number>>({});
  const pendingChatHideRef = useRef<Record<string, { atMs: number; staffId: string; mode?: 'hide' | 'unhide' }>>({});
  const pendingChatReadRef = useRef<Record<string, { atMs: number; staffId: string }>>({});
  const pendingStaffMutationRef = useRef<Record<string, { atMs: number; staff: StaffUser; settled?: boolean }>>({});
  const authenticatedStaffRef = useRef<StaffUser | null>(authenticatedStaff);
  const healedZombieTokensRef = useRef<Set<string>>(new Set());
  const lastDevCardHealAtRef = useRef<Record<string, number>>({});
  const lastJobTimerHealAtRef = useRef<Record<string, number>>({});
  const hasActiveWorkOrShiftRef = useRef<boolean>(false);
  const hasSeededTimeCardsRef = useRef<boolean>(false);
  const staffListRef = useRef<StaffUser[]>(staffList);
  useEffect(() => {
    staffListRef.current = staffList;
  }, [staffList]);
  const lastActivityRef = useRef<number>(Date.now());
  const lastHeartbeatSentAtRef = useRef<number>(0);
  const sessionLoginAtRef = useRef<number>(Date.now());
  const initialForceLogoutAtRef = useRef<string | null | undefined>(undefined);
  const notificationsRef = useRef<AppNotification[]>(notifications);
  const pendingNotifSendRef = useRef<Record<string, { atMs: number; notif: AppNotification }>>({});
  const pendingNotifReadRef = useRef<Record<string, { atMs: number; read: boolean; settled: boolean }>>({});
  const pendingNotifDeleteRef = useRef<Record<string, { atMs: number; settled: boolean }>>({});
  const hasReceivedNotifSnapshotRef = useRef<boolean>(false);
  const hasReceivedChatSnapshotRef = useRef<boolean>(false);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const seenChatMessageIdsRef = useRef<Set<string>>(new Set());
  const lastNotifBaselineOwnerIdRef = useRef<string>('');
  const lastChatBaselineOwnerIdRef = useRef<string>('');
  const recentMentionAlertAtRef = useRef<number>(0);
  const pendingChatAlertTimersRef = useRef<Record<string, number>>({});
  const isChatOpenRef = useRef<boolean>(isChatOpen);
  const notificationPrefsRef = useRef<NotificationPreferences>(notificationPrefs);
  const activeNotifOwner = authenticatedStaff || currentStaff;
  const activeNotifOwnerRef = useRef<StaffUser>(activeNotifOwner);

  useEffect(() => {
    authenticatedStaffRef.current = authenticatedStaff;
  }, [authenticatedStaff]);

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
  }, [isChatOpen]);

  useEffect(() => {
    notificationPrefsRef.current = notificationPrefs;
  }, [notificationPrefs]);

  useEffect(() => {
    activeNotifOwnerRef.current = activeNotifOwner;
  }, [activeNotifOwner]);

  useEffect(() => {
    staffListRef.current = staffList;
  }, [staffList]);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  // Unlock Web Audio API on first user interaction so incoming notification chimes play reliably
  useEffect(() => {
    return initNotificationAudioUnlock();
  }, []);

  // Hydrate & sync per-user notification preferences whenever active user or their Firestore profile updates
  useEffect(() => {
    const owner = authenticatedStaff || currentStaff;
    if (!owner) return;
    const latestRosterDoc =
      staffList.find(
        s =>
          s.id === owner.id ||
          (owner.email && s.email && s.email.toLowerCase().trim() === owner.email.toLowerCase().trim())
      ) || owner;
    const resolved = getStoredNotificationPreferences(latestRosterDoc);
    setNotificationPrefs(resolved);
    notificationPrefsRef.current = resolved;
  }, [
    authenticatedStaff?.id,
    currentStaff?.id,
    staffList
  ]);

  // Automatically retry any unsynced chat messages (including persisted outbox messages from before a reload/network blip)
  useEffect(() => {
    const flushPendingOutbox = () => {
      const pendingIds = Object.keys(pendingChatSendRef.current);
      if (pendingIds.length === 0) return;
      pendingIds.forEach(msgId => {
        const entry = pendingChatSendRef.current[msgId];
        if (!entry?.message) return;
        entry.failed = false;
        entry.lastRetryAtMs = Date.now();
        setFailedChatMessageIds(prev => prev.filter(id => id !== msgId));
        setSyncingChatMessageIds(prev => (prev.includes(msgId) ? prev : [...prev, msgId]));
        saveChatMessageToFirestore(entry.message)
          .then((ok) => {
            if (ok) {
              setSyncingChatMessageIds(prev => prev.filter(id => id !== msgId));
              setFailedChatMessageIds(prev => prev.filter(id => id !== msgId));
            }
          })
          .catch(() => {
            entry.failed = true;
            setSyncingChatMessageIds(prev => prev.filter(id => id !== msgId));
            setFailedChatMessageIds(prev => (prev.includes(msgId) ? prev : [...prev, msgId]));
          });
      });
    };

    // Immediately attempt to sync any messages saved in local outbox before a page refresh
    flushPendingOutbox();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        flushPendingOutbox();
      }
    };
    window.addEventListener('online', flushPendingOutbox);
    window.addEventListener('focus', flushPendingOutbox);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', flushPendingOutbox);
      window.removeEventListener('focus', flushPendingOutbox);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Detect newer published builds cleanly so stale browser tabs/caches can refresh in one click
  useEffect(() => {
    const currentBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
    if (!currentBuildId) return;

    let cancelled = false;
    const checkLatestVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.buildId && data.buildId !== currentBuildId) {
          setAvailableUpdateVersion(String(data.version || 'latest'));
        }
      } catch {
        // Ignore transient network errors
      }
    };

    checkLatestVersion();
    const interval = setInterval(checkLatestVersion, 2 * 60 * 1000);
    const onFocus = () => checkLatestVersion();
    const onVis = () => {
      if (document.visibilityState === 'visible') checkLatestVersion();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const handleForceRefreshLatestVersion = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch {
      // ignore cache API errors
    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(Date.now()));
    window.location.replace(url.toString());
  };

  useEffect(() => {
    devCardsRef.current = devCards;
  }, [devCards]);

  useEffect(() => {
    devEntriesRef.current = devEntries;
  }, [devEntries]);

  useEffect(() => {
    const me = authenticatedStaff;
    if (!me) {
      hasActiveWorkOrShiftRef.current = false;
      return;
    }
    const hasShift = timeCards.some(
      tc => isShiftForStaff(tc, me) && (tc.status === 'clocked_in' || tc.status === 'on_break')
    );
    const work = getStaffActiveWork(me, jobs, devCards, Date.now());
    const hasTimer = Boolean(work.activeItem && !work.activeItem.isPaused);
    hasActiveWorkOrShiftRef.current = hasShift || hasTimer;
  }, [authenticatedStaff, timeCards, jobs, devCards]);

  const handleOpenJobDetail = (job: Job, options?: { initialTab?: 'overview' | 'canvas' | 'deliverables' | 'comments' | 'audit' | 'time'; highlightCommentId?: string }) => {
    setSelectedJobForDetail(job);
    const requestedTab = options?.initialTab || 'overview';
    setJobDetailInitialTab(isFinancialRestrictedStaff(currentStaff) && requestedTab === 'time' ? 'overview' : requestedTab);
    setJobDetailHighlightCommentId(options?.highlightCommentId);
  };

  // Live ticker for active timers (snaps immediately when waking mobile / switching tabs)
  useEffect(() => {
    const syncNow = () => setNowTimestamp(Date.now());
    const timer = setInterval(syncNow, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // 1. One-time immediate localStorage fallback hydration on mount
  useEffect(() => {
    const loaded = getStoredJobs();
    jobsRef.current = loaded;
    setJobs(loaded);
    if (loaded.length > 0) {
      setSelectedCustomerId(loaded[0].id);
    }
    setChatMessages(getStoredChatMessages());
    const storedStaff = getStoredStaff();
    staffListRef.current = storedStaff;
    setStaffList(storedStaff);
    const activeStaffId = getStoredActiveStaffId();
    const matchingStaff = (activeStaffId && storedStaff.find(s => s.id === activeStaffId || s.name.toLowerCase() === activeStaffId.toLowerCase() || (s.name.toLowerCase().includes('kyle') && activeStaffId.toLowerCase().includes('kyle')))) ||
      storedStaff.find(s => s.id === 'staff-greg') ||
      storedStaff[0];
    if (matchingStaff) {
      const layoutPref = matchingStaff.preferredLayout || getStoredPreferredLayout(matchingStaff.id || matchingStaff.email);
      setCurrentStaff({ ...matchingStaff, preferredLayout: layoutPref });
    }
    setTimeCards(getStoredTimeCards());

    // Immediately reconcile stored Dev Project Cards with persisted running intents so local boot state is accurate
    const storedDevCards = getStoredGregDevCards();
    const storedDevEntries = getStoredGregDevEntries();
    if (storedDevCards.length > 0) {
      const { cards: bootReconciled } = reconcileDevCardsWithTimerIntents(
        storedDevCards,
        getStoredDevCardTimerIntents(),
        storedDevCards,
        storedDevEntries
      );
      devCardsRef.current = bootReconciled;
      setDevCards(bootReconciled);
    }
  }, []);

  // 2. Auth-aware real-time Firestore synchronization
  // CRITICAL: Only attach Firestore onSnapshot listeners once Firebase Auth is ready (or Demo Mode is active)
  // so unauthenticated boot or switching Firebase accounts NEVER kills listeners with PERMISSION_DENIED.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!isDemoModeBypassed && (!authUser || !authUser.emailVerified)) return;

    const isAuthGreg = () =>
      isUserGregHyatt(authenticatedStaffRef.current) ||
      (authUser?.email || '').toLowerCase().trim() === 'arkcwd@gmail.com';

    // Test Firebase connection & purge dummy data from cloud
    testConnection();
    purgeDummyDataFromFirestore().catch(err => console.warn('Dummy data purge skipped/failed:', err));

    // Protect any in-flight job timer Start/Stop/Break/ClockOut, persisted running job timer intents,
    // AND delegated task status/completion writes from stale or out-of-order Firestore snapshots.
    // NEVER auto-stop a running job timer or revert a completed task from a snapshot listener!
    const protectInFlightJobMutations = (cloudJobs: Job[]): Job[] => {
      const now = Date.now();
      const jobIntents = getStoredJobTimerIntents();
      let jobIntentsChanged = false;
      const myStaffId = authenticatedStaffRef.current?.id;

      const parseMs = (iso?: string): number => {
        if (!iso) return NaN;
        const ms = new Date(iso).getTime();
        return isNaN(ms) ? NaN : ms;
      };

      const result = cloudJobs.map(job => {
        let protectedJob = job;

        // 1. Protect in-flight per-drafter job timer mutations (20s immediate window)
        // Strictly updates ONLY the mutated drafter's slot so other drafters' concurrent timers are never touched.
        const pendingByDrafter = pendingJobTimerMutationRef.current[job.id];
        if (pendingByDrafter) {
          const drafterKeys = Object.keys(pendingByDrafter);
          if (drafterKeys.length > 0) {
            let nextActiveMap = getJobActiveTimersMap(protectedJob);
            let nextPausedMap = getJobPausedTimersMap(protectedJob);
            let nextStops = { ...(protectedJob.timer_explicit_stops || {}) };
            let didOverride = false;

            for (const dKey of drafterKeys) {
              const entry = pendingByDrafter[dKey];
              if (!entry) continue;
              const cloudActiveEntry = nextActiveMap[dKey];
              const cloudPausedEntry = nextPausedMap[dKey];

              const cloudMatchesExpected =
                (entry.state === 'running' && (cloudActiveEntry?.startTime || '') === (entry.startTime || '')) ||
                (entry.state === 'paused' && !cloudActiveEntry && Boolean(cloudPausedEntry)) ||
                (entry.state === 'stopped' && !cloudActiveEntry && !cloudPausedEntry);

              if (cloudMatchesExpected || now - entry.atMs > 20000) {
                delete pendingByDrafter[dKey];
              } else {
                didOverride = true;
                nextActiveMap = removeStaffFromTimerMap(nextActiveMap, { id: entry.drafterId, name: entry.drafterName });
                nextPausedMap = removeStaffFromTimerMap(nextPausedMap, { id: entry.drafterId, name: entry.drafterName });
                if (entry.state === 'running' && entry.startTime) {
                  nextActiveMap[dKey] = {
                    drafterId: entry.drafterId,
                    drafterName: entry.drafterName,
                    startTime: entry.startTime,
                    task: entry.task,
                    delegatedTaskId: entry.delegatedTaskId
                  };
                } else if (entry.state === 'paused') {
                  nextPausedMap[dKey] = {
                    drafterId: entry.drafterId,
                    drafterName: entry.drafterName,
                    pausedAt: entry.pausedAt || new Date(entry.atMs).toISOString(),
                    task: entry.task,
                    delegatedTaskId: entry.delegatedTaskId,
                    elapsedSeconds: entry.elapsedSeconds
                  };
                } else if (entry.stoppedAt) {
                  nextStops[dKey] = entry.stoppedAt;
                }
              }
            }

            if (Object.keys(pendingByDrafter).length === 0) {
              delete pendingJobTimerMutationRef.current[job.id];
            }

            if (didOverride) {
              protectedJob = withUpdatedJobTimers(protectedJob, nextActiveMap, nextPausedMap, {
                explicitStops: nextStops
              });
            }
          }
        }

        // 1b. Authoritative persisted Job Timer Intent Ledger reconciliation (scoped strictly to current authenticated user)
        const intent = jobIntents[job.id];
        const authStaffObj = authenticatedStaffRef.current;
        const myKey = authStaffObj ? getTimerKeyForStaff(authStaffObj) : (myStaffId || '');
        const myCloudActiveTimer = authStaffObj ? getStaffActiveTimerOnJob(protectedJob, authStaffObj) : undefined;
        const myCloudPausedTimer = authStaffObj ? getStaffPausedTimerOnJob(protectedJob, authStaffObj) : undefined;
        const myCloudStartMs = parseMs(myCloudActiveTimer?.startTime);
        const myCloudHasRunningTimer = Boolean(myCloudActiveTimer?.startTime && !isNaN(myCloudStartMs));

        if (intent?.state === 'running') {
          const belongsToCurrentAuthUser =
            !myStaffId ||
            !intent.active_timer_drafter_id ||
            intent.active_timer_drafter_id === myStaffId;

          if (belongsToCurrentAuthUser && myKey) {
            const intentStartMs = parseMs(intent.active_timer_start);
            if (myCloudHasRunningTimer) {
              if (!isNaN(myCloudStartMs) && !isNaN(intentStartMs) && myCloudStartMs > intentStartMs + 1500) {
                jobIntents[job.id] = {
                  state: 'running',
                  drafterKey: myKey,
                  active_timer_start: myCloudActiveTimer!.startTime,
                  active_timer_task: myCloudActiveTimer!.task,
                  active_timer_drafter_id: myCloudActiveTimer!.drafterId || myStaffId,
                  active_timer_drafter_name: myCloudActiveTimer!.drafterName || authStaffObj?.name,
                  active_timer_delegated_task_id: myCloudActiveTimer!.delegatedTaskId,
                  updatedAtMs: now
                };
                jobIntentsChanged = true;
              }
            } else {
              // Cloud says THIS user's timer is NOT running while local intent says running.
              // Accept stop ONLY if proof exists of a genuine explicit stop or finalized time_log for this session.
              const explicitStopIso =
                protectedJob.timer_explicit_stops?.[myKey] ||
                (Object.keys(getJobActiveTimersMap(protectedJob)).length === 0 ? protectedJob.timer_explicit_stop_at : undefined);
              const explicitStopMs = parseMs(explicitStopIso);
              const hasNewerExplicitStop =
                !isNaN(intentStartMs) && !isNaN(explicitStopMs) && explicitStopMs >= intentStartMs - 1500;
              const hasFinalizedTimeLog = (protectedJob.time_logs || []).some(tl => {
                const tlStartMs = parseMs(tl.startTime);
                const matchesUser = !authStaffObj || doesSingleDrafterNameMatch(tl.drafterName, authStaffObj);
                return matchesUser && !isNaN(tlStartMs) && !isNaN(intentStartMs) && Math.abs(tlStartMs - intentStartMs) <= 2500;
              });

              if (hasNewerExplicitStop || Boolean(myCloudPausedTimer) || hasFinalizedTimeLog) {
                jobIntents[job.id] = {
                  state: 'stopped',
                  drafterKey: myKey,
                  stoppedAt: explicitStopIso || new Date(now).toISOString(),
                  pausedByBreak: Boolean(myCloudPausedTimer),
                  updatedAtMs: now
                };
                jobIntentsChanged = true;
              } else {
                // Stale snapshot or non-timer overwrite cleared THIS user's timer — preserve & heal ONLY this user's slot!
                const healedActiveMap = getJobActiveTimersMap(protectedJob);
                const healedPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(protectedJob), authStaffObj || myKey);
                healedActiveMap[myKey] = {
                  drafterId: intent.active_timer_drafter_id || myStaffId || myKey,
                  drafterName: intent.active_timer_drafter_name || authStaffObj?.name || '',
                  startTime: intent.active_timer_start,
                  task: intent.active_timer_task,
                  delegatedTaskId: intent.active_timer_delegated_task_id
                };
                protectedJob = withUpdatedJobTimers(protectedJob, healedActiveMap, healedPausedMap);

                if (now - (lastJobTimerHealAtRef.current[job.id] || 0) > 5000) {
                  lastJobTimerHealAtRef.current[job.id] = now;
                  saveJobToFirestore(protectedJob).catch(err =>
                    console.warn('[Firestore] Job timer self-heal notice:', job.job_number, err)
                  );
                }
              }
            }
          }
        } else if (intent?.state === 'stopped' && myKey) {
          const intentStopMs = parseMs(intent.stoppedAt);
          if (myCloudHasRunningTimer) {
            if (!isNaN(myCloudStartMs) && !isNaN(intentStopMs) && myCloudStartMs > intentStopMs + 1500) {
              // Strictly newer timer started by this user after our stop — adopt it
              jobIntents[job.id] = {
                state: 'running',
                drafterKey: myKey,
                active_timer_start: myCloudActiveTimer!.startTime,
                active_timer_task: myCloudActiveTimer!.task,
                active_timer_drafter_id: myCloudActiveTimer!.drafterId || myStaffId,
                active_timer_drafter_name: myCloudActiveTimer!.drafterName || authStaffObj?.name,
                active_timer_delegated_task_id: myCloudActiveTimer!.delegatedTaskId,
                updatedAtMs: now
              };
              jobIntentsChanged = true;
            } else {
              // Stale pre-stop cloud echo for THIS user ONLY: keep stopped and heal cloud without touching other drafters
              const healedActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(protectedJob), authStaffObj || myKey);
              const healedPausedMap = getJobPausedTimersMap(protectedJob);
              const healedStops = { ...(protectedJob.timer_explicit_stops || {}), [myKey]: intent.stoppedAt };
              protectedJob = withUpdatedJobTimers(protectedJob, healedActiveMap, healedPausedMap, {
                explicitStops: healedStops,
                explicitStopAt: Object.keys(healedActiveMap).length === 0 ? intent.stoppedAt : undefined
              });
              if (now - (lastJobTimerHealAtRef.current[job.id] || 0) > 5000) {
                lastJobTimerHealAtRef.current[job.id] = now;
                saveJobToFirestore(protectedJob, { timerClearedForKeys: [myKey] }).catch(err =>
                  console.warn('[Firestore] Job timer stop-heal notice:', job.job_number, err)
                );
              }
            }
          }
        } else if (myCloudHasRunningTimer && myKey) {
          // Record running timer started by THIS user on another device so this device protects it going forward
          jobIntents[job.id] = {
            state: 'running',
            drafterKey: myKey,
            active_timer_start: myCloudActiveTimer!.startTime,
            active_timer_task: myCloudActiveTimer!.task,
            active_timer_drafter_id: myCloudActiveTimer!.drafterId || myStaffId,
            active_timer_drafter_name: myCloudActiveTimer!.drafterName || authStaffObj?.name,
            active_timer_delegated_task_id: myCloudActiveTimer!.delegatedTaskId,
            updatedAtMs: now
          };
          jobIntentsChanged = true;
        }

        // 2. Protect in-flight delegated task mutations (status / completion / review / revision) for 60s
        let shouldRetryProtectedJobSave = false;
        const pendingTasksForJob = pendingJobTaskMutationRef.current[job.id];
        if (pendingTasksForJob) {
          const pendingTaskIds = Object.keys(pendingTasksForJob);
          if (pendingTaskIds.length > 0) {
            const existingTasks = [...(protectedJob.delegated_tasks || [])];
            let didOverrideTask = false;

            for (const taskId of pendingTaskIds) {
              const entry = pendingTasksForJob[taskId];
              if (!entry) continue;

              const idx = existingTasks.findIndex(t => String(t.id).trim() === String(taskId).trim());
              const cloudTask = idx >= 0 ? existingTasks[idx] : undefined;
              const expected = entry.task;

              const expectedAttachments = expected.attachments || [];
              const cloudAttachments = cloudTask?.attachments || [];
              const cloudHasAllExpectedAttachments = expectedAttachments.every(expAtt =>
                cloudAttachments.some(cAtt => cAtt.id === expAtt.id && (!expAtt.url || Boolean(cAtt.url)))
              );

              const cloudMatchesTask = Boolean(
                cloudTask &&
                cloudTask.status === expected.status &&
                (cloudTask.completedAt || '') === (expected.completedAt || '') &&
                Boolean(cloudTask.isReviewed) === Boolean(expected.isReviewed) &&
                Boolean(cloudTask.revisionRequested) === Boolean(expected.revisionRequested) &&
                (cloudTask.revisionCount || 0) === (expected.revisionCount || 0) &&
                (cloudTask.revisionNotes || '') === (expected.revisionNotes || '') &&
                (cloudTask.assignedTo || '') === (expected.assignedTo || '') &&
                (cloudTask.completionNotes || '') === (expected.completionNotes || '') &&
                (cloudTask.workedSeconds || 0) === (expected.workedSeconds || 0) &&
                cloudHasAllExpectedAttachments
              );

              if (cloudMatchesTask || now - entry.atMs > 120000) {
                delete pendingTasksForJob[taskId];
              } else {
                if (idx >= 0) {
                  existingTasks[idx] = expected;
                } else {
                  existingTasks.unshift(expected);
                }
                didOverrideTask = true;
                if (now - entry.atMs > 4000 && !entry.retryAttempted) {
                  entry.retryAttempted = true;
                  shouldRetryProtectedJobSave = true;
                }
              }
            }

            if (Object.keys(pendingTasksForJob).length === 0) {
              delete pendingJobTaskMutationRef.current[job.id];
            }

            if (didOverrideTask) {
              protectedJob = {
                ...protectedJob,
                delegated_tasks: existingTasks
              };
            }
          }
        }

        // 3. Protect in-flight job comments & notes so concurrent snapshots NEVER drop newly posted job messages
        const pendingCommentsForJob = pendingJobCommentMutationRef.current[job.id];
        if (pendingCommentsForJob) {
          const pendingCommentIds = Object.keys(pendingCommentsForJob);
          if (pendingCommentIds.length > 0) {
            const existingComments = [...(protectedJob.comments || [])];
            let didMergeComment = false;
            let didUpdateOutbox = false;

            for (const commentId of pendingCommentIds) {
              const entry = pendingCommentsForJob[commentId];
              if (!entry) continue;
              const existsInCloud = existingComments.some(c => c.id === commentId);
              if (existsInCloud || now - entry.atMs > 7 * 24 * 60 * 60 * 1000) {
                delete pendingCommentsForJob[commentId];
                didUpdateOutbox = true;
              } else {
                existingComments.push(entry.comment);
                didMergeComment = true;
                if (now - entry.atMs > 4000 && !entry.retryAttempted) {
                  entry.retryAttempted = true;
                  shouldRetryProtectedJobSave = true;
                }
              }
            }

            if (Object.keys(pendingCommentsForJob).length === 0) {
              delete pendingJobCommentMutationRef.current[job.id];
              didUpdateOutbox = true;
            }
            if (didUpdateOutbox) {
              saveStoredPendingJobComments(pendingJobCommentMutationRef.current);
            }

            if (didMergeComment) {
              existingComments.sort(
                (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
              );
              protectedJob = {
                ...protectedJob,
                comments: existingComments
              };
            }
          }
        }

        // 4. Protect in-flight job deliverables so newly uploaded DWG/PDF sheets are NEVER dropped by stale snapshots
        const pendingDeliverablesForJob = pendingJobDeliverableMutationRef.current[job.id];
        if (pendingDeliverablesForJob) {
          const pendingDelIds = Object.keys(pendingDeliverablesForJob);
          if (pendingDelIds.length > 0) {
            const existingDeliverables = [...(protectedJob.deliverables || [])];
            let didMergeDeliverable = false;

            for (const delId of pendingDelIds) {
              const entry = pendingDeliverablesForJob[delId];
              if (!entry) continue;
              const existsInCloud = existingDeliverables.some(
                d => d.id === delId && (!entry.deliverable.fileUrl || Boolean(d.fileUrl))
              );
              if (existsInCloud || now - entry.atMs > 120000) {
                delete pendingDeliverablesForJob[delId];
              } else {
                const existingIdx = existingDeliverables.findIndex(d => d.id === delId);
                if (existingIdx >= 0) {
                  existingDeliverables[existingIdx] = entry.deliverable;
                } else {
                  existingDeliverables.unshift(entry.deliverable);
                }
                didMergeDeliverable = true;
                if (now - entry.atMs > 4000 && !entry.retryAttempted) {
                  entry.retryAttempted = true;
                  shouldRetryProtectedJobSave = true;
                }
              }
            }

            if (Object.keys(pendingDeliverablesForJob).length === 0) {
              delete pendingJobDeliverableMutationRef.current[job.id];
            }

            if (didMergeDeliverable) {
              protectedJob = {
                ...protectedJob,
                deliverables: existingDeliverables
              };
            }
          }
        }

        if (shouldRetryProtectedJobSave) {
          saveJobToFirestore(protectedJob).catch(err =>
            console.warn('[Firestore] Background retry saving protected job mutation failed:', err)
          );
        }

        return protectedJob;
      });

      if (jobIntentsChanged) {
        saveStoredJobTimerIntents(jobIntents);
      }

      return result;
    };

    // 3. Connect real-time Firestore synchronization
    const unsubscribeJobs = subscribeToJobs(
      (cloudJobs) => {
        if (cloudJobs) {
          const protectedJobs = protectInFlightJobMutations(cloudJobs);
          jobsRef.current = protectedJobs;
          setJobs(protectedJobs);
          saveStoredJobs(protectedJobs);
          setSelectedCustomerId(prev => {
            if (protectedJobs.some(j => j.id === prev)) return prev;
            return protectedJobs[0]?.id || '';
          });

          // Keep selectedJobForDetail synchronized with cloud updates if open
          setSelectedJobForDetail(prevSelected => {
            if (!prevSelected) return null;
            return protectedJobs.find(j => j.id === prevSelected.id) || null;
          });
        }
      },
      () => {
        // Only seed on initial launch if not previously initialized
        const isInit = typeof window !== 'undefined' && localStorage.getItem('my_plan_store_os_initialized_v1') === 'true';
        if (isInit) {
          console.log('[Firestore] Jobs empty but workspace already initialized. Skipping re-seed.');
          return;
        }
        const local = getStoredJobs();
        if (local && local.length > 0) {
          seedInitialJobsToFirestore(local);
        }
      }
    );

    const unsubscribeStaff = subscribeToStaff(
      (cloudStaff, meta) => {
        if (cloudStaff && cloudStaff.length > 0) {
          const now = Date.now();
          const activeCloudStaff = cloudStaff.filter(s => !isLegacyMockStaffDoc(s));
          activeCloudStaff.forEach(s => {
            removeDeletedStaffId({ id: s.id, email: s.email });
          });

          const isServerConfirmedSnapshot = Boolean(meta && !meta.fromCache && !meta.hasPendingWrites);

          const staffEditableFieldsMatch = (a: StaffUser, b: StaffUser): boolean => (
            a.name === b.name &&
            (a.email || '').toLowerCase().trim() === (b.email || '').toLowerCase().trim() &&
            a.title === b.title &&
            (a.phone || '') === (b.phone || '') &&
            a.role === b.role &&
            (a.department || '') === (b.department || '') &&
            (typeof a.hourlyRate === 'number' && Number.isFinite(a.hourlyRate) ? a.hourlyRate : null) ===
              (typeof b.hourlyRate === 'number' && Number.isFinite(b.hourlyRate) ? b.hourlyRate : null) &&
            (a.status || 'active') === (b.status || 'active') &&
            (a.preferredLayout || 'grid') === (b.preferredLayout || 'grid') &&
            Boolean(a.canAccessFinancials) === Boolean(b.canAccessFinancials) &&
            Boolean(a.canDelegate) === Boolean(b.canDelegate) &&
            Boolean(a.canViewAllProjects) === Boolean(b.canViewAllProjects) &&
            Boolean(a.canManageStaff) === Boolean(b.canManageStaff) &&
            Boolean(a.canManageInvoices) === Boolean(b.canManageInvoices) &&
            Boolean(a.canEditJobPhases) === Boolean(b.canEditJobPhases) &&
            Boolean(a.canManageRoadblocks) === Boolean(b.canManageRoadblocks) &&
            Boolean(a.canAccessPayroll) === Boolean(b.canAccessPayroll)
          );

          // Reconcile cloud snapshot against in-flight staff profile/permission mutations
          const seenIds = new Set<string>();
          const reconciledCloud = activeCloudStaff.map(cloudItem => {
            seenIds.add(cloudItem.id);
            const pending = pendingStaffMutationRef.current[cloudItem.id];
            if (!pending) return cloudItem;

            const isConfirmedMatch =
              Boolean(pending.settled) &&
              isServerConfirmedSnapshot &&
              staffEditableFieldsMatch(cloudItem, pending.staff);
            const isExpired = (now - pending.atMs) > 30000;

            if (isConfirmedMatch || isExpired) {
              delete pendingStaffMutationRef.current[cloudItem.id];
              return cloudItem;
            }

            // Preserve in-flight profile/permission/rate edits while keeping latest cloud presence/auth fields
            return {
              ...cloudItem,
              ...pending.staff,
              id: cloudItem.id,
              authUid: cloudItem.authUid || pending.staff.authUid,
              emailVerified: cloudItem.emailVerified ?? pending.staff.emailVerified,
              isOnline: cloudItem.isOnline ?? pending.staff.isOnline,
              lastSeenAt: cloudItem.lastSeenAt || pending.staff.lastSeenAt,
              lastLoginAt: cloudItem.lastLoginAt || pending.staff.lastLoginAt,
              forceLogoutAt: cloudItem.forceLogoutAt || pending.staff.forceLogoutAt
            };
          });

          // Retain newly added staff records that are still in flight to Firestore
          const pendingEntries = Object.entries(pendingStaffMutationRef.current) as Array<[string, { atMs: number; staff: StaffUser; settled?: boolean }]>;
          for (const [pendingId, pendingEntry] of pendingEntries) {
            if (!seenIds.has(pendingId)) {
              if ((now - pendingEntry.atMs) <= 30000) {
                reconciledCloud.push(pendingEntry.staff);
                seenIds.add(pendingId);
              } else {
                delete pendingStaffMutationRef.current[pendingId];
              }
            }
          }

          // Ensure all active non-deleted core staff (Greg, Kyle, Jason, Drew, Ethan) exist in roster
          // Skip core fallback injection on incomplete cached snapshots so hardcoded defaults never appear
          const merged = [...reconciledCloud];
          if (!meta?.fromCache) {
            for (const core of STAFF_USERS) {
              if (isStaffDeleted(core)) continue;
              const coreEmail = (core.email || '').toLowerCase().trim();
              const exists = merged.some(s =>
                s.id === core.id ||
                (coreEmail && s.email && s.email.toLowerCase().trim() === coreEmail) ||
                s.name.toLowerCase() === core.name.toLowerCase() ||
                (core.name.toLowerCase().includes('kyle') && s.name.toLowerCase().includes('kyle'))
              );
              if (!exists) {
                merged.push(core);
              }
            }
          }

          staffListRef.current = merged;
          setStaffList(merged);
          saveStoredStaff(merged);

          const findMatchingStaff = (target: StaffUser) =>
            merged.find(s => s.id === target.id) ||
            merged.find(s => s.email && target.email && s.email.toLowerCase().trim() === target.email.toLowerCase().trim()) ||
            merged.find(s => s.name.toLowerCase().trim() === target.name.toLowerCase().trim()) ||
            (target.name.toLowerCase().includes('kyle') ? merged.find(s => s.name.toLowerCase().includes('kyle')) : undefined);

          // Update currentStaff if matching cloud record has latest edits to capabilities
          setCurrentStaff(prevCurrent => {
            if (isLegacyMockStaffDoc(prevCurrent)) {
              return merged[0] || STAFF_USERS[0];
            }
            const updatedMatch = findMatchingStaff(prevCurrent);
            return updatedMatch ? { ...prevCurrent, ...updatedMatch } : prevCurrent;
          });

          // Keep authenticatedStaff in sync with latest permission changes too
          setAuthenticatedStaff(prevAuth => {
            if (!prevAuth) return prevAuth;
            const updatedMatch = findMatchingStaff(prevAuth);
            return updatedMatch ? { ...prevAuth, ...updatedMatch } : prevAuth;
          });
        }
      },
      () => {
        seedStaffToFirestore(STAFF_USERS.filter(s => !isStaffDeleted(s)));
      }
    );

    const unsubscribeChat = subscribeToChat((cloudMsgs) => {
      if (!cloudMsgs) return;
      const now = Date.now();
      const cloudById = new Map<string, ChatMessage>();

      // Reconcile cloud messages against in-flight delete, hide, and read-receipt mutations
      for (const rawMsg of cloudMsgs) {
        const pendingDelAt = pendingChatDeleteRef.current[rawMsg.id];
        if (pendingDelAt) {
          if (now - pendingDelAt < 20000) {
            continue; // Still waiting for cloud delete confirmation
          }
          delete pendingChatDeleteRef.current[rawMsg.id];
        }

        let mergedMsg = rawMsg;

        const pendingHide = pendingChatHideRef.current[rawMsg.id];
        if (pendingHide) {
          const isUnhide = pendingHide.mode === 'unhide';
          const alreadyHidden = (mergedMsg.hiddenByStaffIds || []).includes(pendingHide.staffId);
          const cloudMatchesHide = isUnhide ? !alreadyHidden : alreadyHidden;
          if (cloudMatchesHide || now - pendingHide.atMs > 20000) {
            delete pendingChatHideRef.current[rawMsg.id];
          } else if (isUnhide) {
            mergedMsg = {
              ...mergedMsg,
              hiddenByStaffIds: (mergedMsg.hiddenByStaffIds || []).filter(id => id !== pendingHide.staffId)
            };
          } else {
            mergedMsg = {
              ...mergedMsg,
              hiddenByStaffIds: [...(mergedMsg.hiddenByStaffIds || []), pendingHide.staffId]
            };
          }
        }

        const pendingRead = pendingChatReadRef.current[rawMsg.id];
        if (pendingRead) {
          const alreadyRead = (mergedMsg.readByStaffIds || []).includes(pendingRead.staffId);
          if (alreadyRead || now - pendingRead.atMs > 20000) {
            delete pendingChatReadRef.current[rawMsg.id];
          } else {
            mergedMsg = {
              ...mergedMsg,
              readByStaffIds: [...(mergedMsg.readByStaffIds || []), pendingRead.staffId]
            };
          }
        }

        cloudById.set(mergedMsg.id, mergedMsg);
      }

      // Clean up confirmed pending deletes no longer in cloud
      for (const delId of Object.keys(pendingChatDeleteRef.current)) {
        if (!cloudById.has(delId)) {
          delete pendingChatDeleteRef.current[delId];
        }
      }

      // Protect newly sent in-flight messages so concurrent snapshots NEVER make them disappear.
      // NEVER silently drop an unconfirmed message after a timeout — keep it visible and retry with backoff.
      const confirmedSendIds: string[] = [];
      const newlyFailedSendIds: string[] = [];
      const retryDelaysMs = [3000, 8000, 18000, 30000];

      for (const sendId of Object.keys(pendingChatSendRef.current)) {
        const entry = pendingChatSendRef.current[sendId];
        if (!entry) continue;
        if (cloudById.has(sendId)) {
          delete pendingChatSendRef.current[sendId];
          confirmedSendIds.push(sendId);
        } else {
          // Always preserve unconfirmed sent message in the UI until Firestore confirms it
          cloudById.set(sendId, entry.message);
          const nextDelay = retryDelaysMs[Math.min(entry.retryCount, retryDelaysMs.length - 1)];
          if (entry.retryCount < retryDelaysMs.length && now - entry.lastRetryAtMs >= nextDelay) {
            entry.retryCount += 1;
            entry.lastRetryAtMs = now;
            saveChatMessageToFirestore(entry.message)
              .then(() => {
                setSyncingChatMessageIds(prev => prev.filter(id => id !== sendId));
                setFailedChatMessageIds(prev => prev.filter(id => id !== sendId));
              })
              .catch(err => {
                console.warn('[Firestore] Retry saving chat message failed:', err);
                if (entry.retryCount >= retryDelaysMs.length) {
                  entry.failed = true;
                  setSyncingChatMessageIds(prev => prev.filter(id => id !== sendId));
                  setFailedChatMessageIds(prev => (prev.includes(sendId) ? prev : [...prev, sendId]));
                }
              });
          } else if (entry.retryCount >= retryDelaysMs.length && now - entry.lastRetryAtMs >= 15000 && !entry.failed) {
            entry.failed = true;
            newlyFailedSendIds.push(sendId);
          }
        }
      }

      if (confirmedSendIds.length > 0) {
        saveStoredPendingChatOutbox(pendingChatSendRef.current);
        const confirmedSet = new Set(confirmedSendIds);
        setSyncingChatMessageIds(prev => prev.filter(id => !confirmedSet.has(id)));
        setFailedChatMessageIds(prev => prev.filter(id => !confirmedSet.has(id)));
      }
      if (newlyFailedSendIds.length > 0) {
        const failedSet = new Set(newlyFailedSendIds);
        setSyncingChatMessageIds(prev => prev.filter(id => !failedSet.has(id)));
        setFailedChatMessageIds(prev => {
          const next = new Set(prev);
          newlyFailedSendIds.forEach(id => next.add(id));
          return Array.from(next);
        });
      }

      const reconciled = Array.from(cloudById.values()).sort(
        (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
      );
      hasReceivedChatSnapshotRef.current = true;
      setChatMessages(reconciled);
      saveStoredChatMessages(reconciled);
    });

    // Non-destructive Dev Project Cards cloud reconciliation:
    // NEVER auto-stops a running timer or writes is_active: false to Firestore from a snapshot listener.
    const applyCloudDevCards = (rawCloudCards: GregDevProjectCard[], entriesForCheck: GregDevTimeEntry[]) => {
      if (!rawCloudCards || rawCloudCards.length === 0) return;

      // 1. Protect any card whose Start/Stop/Break/ClockOut write is still in-flight (20s window)
      const now = Date.now();
      const seenIds = new Set<string>();
      const protectedCards: GregDevProjectCard[] = rawCloudCards.map(cloudCard => {
        seenIds.add(cloudCard.id);
        const pending = pendingDevCardMutationRef.current[cloudCard.id];
        if (!pending) return cloudCard;

        const cloudMatchesExpected =
          Boolean(cloudCard.isActive) === Boolean(pending.card.isActive) &&
          (cloudCard.activeTimerStart || '') === (pending.card.activeTimerStart || '');

        if (cloudMatchesExpected || now - pending.atMs > 20000) {
          delete pendingDevCardMutationRef.current[cloudCard.id];
          return cloudCard;
        }

        return {
          ...cloudCard,
          isActive: pending.card.isActive,
          isPausedByBreak: pending.card.isPausedByBreak,
          activeTimerStart: pending.card.activeTimerStart,
          lastStartedAt: pending.card.lastStartedAt,
          lastStoppedAt: pending.card.lastStoppedAt,
          explicitStopAt: pending.card.explicitStopAt,
          stoppedReason: pending.card.stoppedReason,
          todaySeconds: pending.card.todaySeconds,
          totalSeconds: pending.card.totalSeconds,
          currentNotes: pending.card.currentNotes
        };
      });

      // Preserve any newly-started or newly-added pending card that Firestore hasn't echoed yet
      Object.keys(pendingDevCardMutationRef.current).forEach((pendingId) => {
        const pending = pendingDevCardMutationRef.current[pendingId];
        if (!pending) return;
        if (now - pending.atMs > 20000) {
          delete pendingDevCardMutationRef.current[pendingId];
          return;
        }
        if (!seenIds.has(pendingId)) {
          protectedCards.push(pending.card);
        }
      });

      // 2. Authoritative persisted Dev Timer Intent Ledger reconciliation (when authenticated as Greg)
      let cardsAfterIntentCheck = protectedCards;
      if (isAuthGreg()) {
        const {
          cards: reconciledCards,
          cardsToHealToCloud,
          updatedIntents,
          intentsChanged
        } = reconcileDevCardsWithTimerIntents(
          protectedCards,
          getStoredDevCardTimerIntents(),
          devCardsRef.current,
          entriesForCheck
        );

        cardsAfterIntentCheck = reconciledCards;
        if (intentsChanged) {
          saveStoredDevCardTimerIntents(updatedIntents);
        }

        if (cardsToHealToCloud.length > 0) {
          cardsToHealToCloud.forEach(cardToHeal => {
            if (now - (lastDevCardHealAtRef.current[cardToHeal.id] || 0) > 4000) {
              lastDevCardHealAtRef.current[cardToHeal.id] = now;
              saveSingleDevProjectCardToFirestore(cardToHeal).catch(err =>
                console.warn('[Firestore] Dev card timer self-heal notice:', cardToHeal.id, err)
              );
            }
          });
        }
      }

      // 3. Deduplicate duplicate projectType docs cleanly without ever stopping a valid running timer
      const { cards: cleanCards, duplicateIdsToDelete } = sanitizeAndDedupeDevProjectCards(
        cardsAfterIntentCheck,
        entriesForCheck
      );

      // Only Greg Hyatt's own authenticated session may clean up duplicate dev_project_cards docs
      if (isAuthGreg() && duplicateIdsToDelete.length > 0) {
        duplicateIdsToDelete.forEach(dupId => {
          const token = `dev-dup:${dupId}`;
          if (!healedZombieTokensRef.current.has(token)) {
            healedZombieTokensRef.current.add(token);
            deleteDevProjectCardFromFirestore(dupId).catch(err =>
              console.warn('[Firestore] Duplicate dev card cleanup notice:', dupId, err)
            );
          }
        });
      }

      devCardsRef.current = cleanCards;
      setDevCards(cleanCards);
      saveStoredGregDevCards(cleanCards);
    };

    const unsubscribeDevEntries = subscribeToDevTimeEntries((entries) => {
      if (entries) {
        devEntriesRef.current = entries;
        setDevEntries(entries);
        saveStoredGregDevEntries(entries);
      }
    });

    const unsubscribeDevCards = subscribeToDevProjectCards((cards) => {
      if (cards && cards.length > 0) {
        applyCloudDevCards(cards, devEntriesRef.current);
      }
    });

    const unsubscribeTimeCards = subscribeToTimeCards(
      (cloudShifts) => {
        if (cloudShifts) {
          hasSeededTimeCardsRef.current = true;
          setTimeCards(cloudShifts);
          saveStoredTimeCards(cloudShifts);
        }
      },
      () => {
        if (hasSeededTimeCardsRef.current) {
          setTimeCards([]);
          saveStoredTimeCards([]);
          return;
        }
        hasSeededTimeCardsRef.current = true;
        const localShifts = getStoredTimeCards();
        if (localShifts && localShifts.length > 0) {
          seedTimeCardsToFirestore(localShifts).catch(err =>
            console.warn('[Firestore] Time cards initial seed notice:', err)
          );
        }
      }
    );

    const unsubscribePayroll = subscribeToPayrollEntries(
      (cloudPayroll) => {
        if (cloudPayroll && cloudPayroll.length > 0) {
          setPayrollEntries(cloudPayroll);
          saveStoredPayrollEntries(cloudPayroll);
        }
      },
      () => {
        const local = getStoredPayrollEntries();
        if (local && local.length > 0) {
          seedInitialPayrollEntries(local);
        }
      }
    );

    const unsubscribeNotifications = subscribeToNotifications((cloudNotifs, meta) => {
      if (!cloudNotifs) return;
      const now = Date.now();
      const dismissedSet = new Set(getDismissedNotificationIds());
      const mergedById = new Map<string, AppNotification>();
      const isServerConfirmedSnapshot = !meta?.hasPendingWrites && !meta?.fromCache;

      for (const rawNotif of cloudNotifs) {
        if (dismissedSet.has(rawNotif.id)) continue;
        const pendingDel = pendingNotifDeleteRef.current[rawNotif.id];
        if (pendingDel) {
          if (!pendingDel.settled || now - pendingDel.atMs < 30000) continue;
          delete pendingNotifDeleteRef.current[rawNotif.id];
        }

        let item = rawNotif;
        const pendingRead = pendingNotifReadRef.current[rawNotif.id];
        if (pendingRead) {
          const isReadConfirmedByServer =
            pendingRead.settled &&
            isServerConfirmedSnapshot &&
            item.read === pendingRead.read;
          if (isReadConfirmedByServer || now - pendingRead.atMs > 30000) {
            delete pendingNotifReadRef.current[rawNotif.id];
          } else {
            item = { ...item, read: pendingRead.read };
          }
        }
        mergedById.set(item.id, item);
      }

      // Clean up confirmed deletes once absent from a server-confirmed snapshot (or expired)
      for (const [delId, pendingDel] of Object.entries(pendingNotifDeleteRef.current) as Array<
        [string, { atMs: number; settled: boolean }]
      >) {
        if ((!mergedById.has(delId) && pendingDel.settled && isServerConfirmedSnapshot) || now - pendingDel.atMs > 30000) {
          delete pendingNotifDeleteRef.current[delId];
        }
      }

      // Retain newly dispatched in-flight notifications until Firestore echoes them back
      for (const [sendId, entry] of Object.entries(pendingNotifSendRef.current) as Array<[string, { atMs: number; notif: AppNotification }]>) {
        if (mergedById.has(sendId)) {
          delete pendingNotifSendRef.current[sendId];
        } else if (now - entry.atMs <= 30000 && !dismissedSet.has(sendId) && !pendingNotifDeleteRef.current[sendId]) {
          const pendingRead = pendingNotifReadRef.current[sendId];
          const nextEntryNotif = pendingRead ? { ...entry.notif, read: pendingRead.read } : entry.notif;
          mergedById.set(sendId, nextEntryNotif);
        } else {
          delete pendingNotifSendRef.current[sendId];
        }
      }

      const mergedList = Array.from(mergedById.values()).sort(
        (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
      );
      hasReceivedNotifSnapshotRef.current = true;
      notificationsRef.current = mergedList;
      setNotifications(mergedList);
      saveStoredNotifications(mergedList);
    });

    const unsubscribeHelpDesk = subscribeToHelpDeskTickets((cloudTickets) => {
      if (!cloudTickets) return;
      setHelpDeskTickets(cloudTickets);
      try {
        localStorage.setItem('mps_help_desk_tickets_v1', JSON.stringify(cloudTickets));
      } catch {
        // ignore storage quota
      }
    });

    return () => {
      unsubscribeJobs();
      unsubscribeStaff();
      unsubscribeChat();
      unsubscribeDevEntries();
      unsubscribeDevCards();
      unsubscribeTimeCards();
      unsubscribePayroll();
      unsubscribeNotifications();
      unsubscribeHelpDesk();
    };
  }, [isAuthLoading, authUser?.uid, authUser?.email, authEmailVerified, isDemoModeBypassed]);

  // Listen to Firebase Auth state & enforce session-scoped login (no stale cookies keeping users logged in)
  useEffect(() => {
    let isInitialBootCheck = true;

    const unsubscribeAuth = subscribeToAuth(async (user) => {
      const checkingInitialBoot = isInitialBootCheck;
      isInitialBootCheck = false;

      if (checkingInitialBoot && user && !hasActiveAuthSession()) {
        // User reopened browser/tab with a stale persistent session from an earlier visit:
        // sign them out cleanly so reopening the app requires logging back in.
        console.log('[Auth] Cleared stale previous-browser session for:', user.email);
        try {
          const staleMatch = staffListRef.current.find(
            s => (s.email || '').toLowerCase().trim() === (user.email || '').toLowerCase().trim()
          );
          await logoutUser(staleMatch?.id);
        } catch (err) {
          console.warn('[Auth] Stale session cleanup notice:', err);
        }
        setAuthUser(null);
        setAuthEmailVerified(false);
        setAuthenticatedStaff(null);
        setIsAuthLoading(false);
        return;
      }

      if (user) {
        markAuthSessionActive(user.uid);
      }

      setAuthUser(user);
      setAuthEmailVerified(Boolean(user?.emailVerified));
      setIsAuthLoading(false);

      if (!user) {
        setAuthenticatedStaff(null);
        return;
      }

      if (user && user.emailVerified) {
        try {
          const matched = await syncAuthToStaffUser(user, staffListRef.current);
          const pendingMatch = pendingStaffMutationRef.current[matched.id];
          const reconciledMatched =
            pendingMatch && (Date.now() - pendingMatch.atMs) <= 30000
              ? { ...matched, ...pendingMatch.staff, id: matched.id }
              : matched;
          const layoutPref = reconciledMatched.preferredLayout || getStoredPreferredLayout(reconciledMatched.id || reconciledMatched.email);
          const hydratedStaff = { ...reconciledMatched, preferredLayout: layoutPref };
          sessionLoginAtRef.current = Date.now();
          initialForceLogoutAtRef.current = reconciledMatched.forceLogoutAt || null;
          setAuthenticatedStaff(hydratedStaff);
          setCurrentStaff(hydratedStaff);
          saveStoredActiveStaffId(hydratedStaff.id);
          setStaffList(prev => {
            const exists = prev.some(
              s => s.id === hydratedStaff.id ||
                (s.email && hydratedStaff.email && s.email.toLowerCase().trim() === hydratedStaff.email.toLowerCase().trim())
            );
            const next = exists
              ? prev.map(s =>
                  s.id === hydratedStaff.id ||
                  (s.email && hydratedStaff.email && s.email.toLowerCase().trim() === hydratedStaff.email.toLowerCase().trim())
                    ? { ...s, ...hydratedStaff }
                    : s
                )
              : [...prev, hydratedStaff];
            staffListRef.current = next;
            saveStoredStaff(next);
            return next;
          });
        } catch (err) {
          console.warn('[Auth] Staff profile sync notice:', err);
        }
      }
    });
    return () => unsubscribeAuth();
  }, []);

  // Cross-device remote sign-out watcher: if the signed-in user clocks out from another device (e.g. mobile),
  // automatically sign this session out cleanly so their desktop does not stay logged in.
  useEffect(() => {
    if (!authUser || !authEmailVerified || !authenticatedStaff?.id) return;

    const myEmail = (authenticatedStaff.email || '').toLowerCase().trim();
    const cloudMe = staffList.find(
      s => s.id === authenticatedStaff.id || (myEmail.length > 0 && (s.email || '').toLowerCase().trim() === myEmail)
    );
    if (!cloudMe?.forceLogoutAt) return;

    // Baseline existing forceLogoutAt when a fresh session initializes
    if (initialForceLogoutAtRef.current === undefined) {
      initialForceLogoutAtRef.current = cloudMe.forceLogoutAt;
      return;
    }

    const isNewSignal = cloudMe.forceLogoutAt !== initialForceLogoutAtRef.current;
    const isFromOtherDevice = cloudMe.forceLogoutOriginSessionId !== getDeviceSessionId();
    const forceLogoutMs = new Date(cloudMe.forceLogoutAt).getTime();
    const isAfterSessionStart = !isNaN(forceLogoutMs) && forceLogoutMs >= sessionLoginAtRef.current - 60_000;

    if (isNewSignal && isFromOtherDevice && isAfterSessionStart) {
      initialForceLogoutAtRef.current = cloudMe.forceLogoutAt;
      console.log('[Auth] Remote sign-out triggered from another device:', cloudMe.forceLogoutAt);
      logoutUser(undefined, { skipPresenceUpdate: true }).catch(() => {});
      setAuthUser(null);
      setAuthEmailVerified(false);
      setAuthenticatedStaff(null);
      setIsDemoModeBypassed(false);
      setRemoteLogoutNotice(
        'Your shift was clocked out from another device. All active timers have been stopped & saved, and this session was automatically signed out.'
      );
    }
  }, [staffList, authUser?.uid, authEmailVerified, authenticatedStaff?.id, authenticatedStaff?.email]);

  // Real-time online presence heartbeat + safe pagehide + inactivity auto-sign-out (8h)
  useEffect(() => {
    const staffId = authenticatedStaff?.id;
    if (!authUser || !authEmailVerified || !staffId) return;

    const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000; // 8 hours of complete inactivity
    lastActivityRef.current = Date.now();

    const sendHeartbeat = () => {
      lastHeartbeatSentAtRef.current = Date.now();
      updateStaffPresenceInFirestore(staffId, true).catch(() => {});
    };

    const recordActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      // If background throttling delayed setInterval, immediately refresh presence on any interaction
      if (now - lastHeartbeatSentAtRef.current > 45 * 1000) {
        sendHeartbeat();
      }
    };

    sendHeartbeat();
    const heartbeatInterval = setInterval(() => {
      if (!hasActiveWorkOrShiftRef.current && Date.now() - lastActivityRef.current > IDLE_TIMEOUT_MS) {
        console.log('[Auth] Signing out due to extended inactivity.');
        logoutUser(staffId).catch(() => {});
        setAuthUser(null);
        setAuthEmailVerified(false);
        setAuthenticatedStaff(null);
        return;
      }
      sendHeartbeat();
    }, 45 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (!hasActiveWorkOrShiftRef.current && Date.now() - lastActivityRef.current > IDLE_TIMEOUT_MS) {
          logoutUser(staffId).catch(() => {});
          setAuthUser(null);
          setAuthEmailVerified(false);
          setAuthenticatedStaff(null);
          return;
        }
        sendHeartbeat();
      }
    };

    const handlePageClose = (event: Event) => {
      // Never falsely flip a user offline when mobile/desktop merely backgrounds a page (bfcache)
      // or when the user is currently clocked in / actively running a timer.
      if ((event as PageTransitionEvent)?.persisted) return;
      if (hasActiveWorkOrShiftRef.current) return;
      updateStaffPresenceInFirestore(staffId, false).catch(() => {});
    };

    window.addEventListener('pointerdown', recordActivity, { passive: true });
    window.addEventListener('keydown', recordActivity, { passive: true });
    window.addEventListener('touchstart', recordActivity, { passive: true });
    window.addEventListener('focus', sendHeartbeat);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageClose);
    window.addEventListener('beforeunload', handlePageClose);

    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('pointerdown', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      window.removeEventListener('touchstart', recordActivity);
      window.removeEventListener('focus', sendHeartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageClose);
      window.removeEventListener('beforeunload', handlePageClose);
    };
  }, [authUser?.uid, authEmailVerified, authenticatedStaff?.id]);

  const handleSignOut = async () => {
    await logoutUser(authenticatedStaff?.id || currentStaff?.id);
    setAuthUser(null);
    setAuthEmailVerified(false);
    setAuthenticatedStaff(null);
    setIsDemoModeBypassed(false);
  };

  // Flexible matcher to find a job by id, job_number, or sanitized number
  const isTargetJob = (j: Job, targetId: string): boolean => {
    if (!targetId || !j) return false;
    if (j.id === targetId || j.job_number === targetId) return true;
    const cleanTarget = targetId.replace(/^[#M\-_]+/i, '').trim().toLowerCase();
    const cleanJobNum = (j.job_number || '').replace(/^[#M\-_]+/i, '').trim().toLowerCase();
    const cleanJobId = (j.id || '').replace(/^[#M\-_]+/i, '').trim().toLowerCase();
    return (
      (cleanJobNum.length > 0 && cleanJobNum === cleanTarget) ||
      (cleanJobId.length > 0 && cleanJobId === cleanTarget) ||
      (j.job_number && j.job_number.replace(/^#/, '').toLowerCase() === targetId.replace(/^#/, '').toLowerCase())
    );
  };

  // Sync jobs state to localStorage and Firestore whenever modified (synchronous ref computation avoids React 18 batching races)
  const updateJobsState = (
    newJobsOrUpdater: Job[] | ((prev: Job[]) => Job[]),
    specificJobId?: string | string[],
    options?: {
      allowTimerClear?: boolean;
      timerClearedForKeys?: string[];
      timerPausedForKeys?: string[];
      timerResumedForKeys?: string[];
      removedTimeLogIds?: string[];
    }
  ): Promise<boolean> => {
    const prevJobs = jobsRef.current;
    const nextJobs = typeof newJobsOrUpdater === 'function'
      ? newJobsOrUpdater(prevJobs)
      : newJobsOrUpdater;

    jobsRef.current = nextJobs;
    setJobs(nextJobs);
    saveStoredJobs(nextJobs);

    // Sync only modified job(s) to Firestore immediately & deterministically
    const jobsToSync = Array.isArray(specificJobId)
      ? nextJobs.filter(j => specificJobId.some(id => isTargetJob(j, id)))
      : specificJobId
      ? nextJobs.filter(j => isTargetJob(j, specificJobId))
      : nextJobs.filter(newJob => {
          const oldJob = prevJobs.find(j => j.id === newJob.id);
          if (!oldJob) return true;
          return JSON.stringify(newJob) !== JSON.stringify(oldJob);
        });

    const syncPromise: Promise<boolean> = jobsToSync.length === 0
      ? Promise.resolve(true)
      : Promise.all(
          jobsToSync.map(job =>
            saveJobToFirestore(job, options).catch(err => {
              console.warn('[Firestore] Sync warning for job:', job.job_number, err);
              return false;
            })
          )
        ).then(results => results.every(Boolean));

    // Safely update detail and modal references with the fresh computed list
    setSelectedJobForDetail(prev => {
      if (!prev) return null;
      return nextJobs.find(j => j.id === prev.id) || null;
    });

    setJobToDelegate(prev => {
      if (!prev) return null;
      return nextJobs.find(j => j.id === prev.id) || null;
    });

    setTimerPromptJob(prev => {
      if (!prev) return null;
      const match = nextJobs.find(j => j.id === prev.job.id);
      return match ? { ...prev, job: match } : null;
    });

    setStopTimerPromptJob(prev => {
      if (!prev) return null;
      const match = nextJobs.find(j => j.id === prev.job.id);
      return match ? { ...prev, job: match } : null;
    });

    return syncPromise;
  };

  // Record an in-flight delegated task mutation so out-of-order Firestore snapshots cannot revert it
  const recordPendingTaskMutation = (jobId: string, task: DelegatedWorkItem) => {
    if (!pendingJobTaskMutationRef.current[jobId]) {
      pendingJobTaskMutationRef.current[jobId] = {};
    }
    pendingJobTaskMutationRef.current[jobId][task.id] = {
      atMs: Date.now(),
      task
    };
  };

  // Record an in-flight job comment/note so out-of-order Firestore snapshots cannot overwrite it
  const recordPendingCommentMutation = (jobId: string, comment: JobComment) => {
    if (!pendingJobCommentMutationRef.current[jobId]) {
      pendingJobCommentMutationRef.current[jobId] = {};
    }
    pendingJobCommentMutationRef.current[jobId][comment.id] = {
      atMs: Date.now(),
      comment
    };
    saveStoredPendingJobComments(pendingJobCommentMutationRef.current);
  };

  // Record an in-flight deliverable sheet so out-of-order Firestore snapshots cannot overwrite it
  const recordPendingDeliverableMutation = (jobId: string, deliverable: DeliverableFile) => {
    if (!pendingJobDeliverableMutationRef.current[jobId]) {
      pendingJobDeliverableMutationRef.current[jobId] = {};
    }
    pendingJobDeliverableMutationRef.current[jobId][deliverable.id] = {
      atMs: Date.now(),
      deliverable
    };
  };

  // Safe direct job update handler (used by JobDetailModal & AdminBillingDashboard) that registers
  // in-flight task/comment/deliverable/timer mutation guards automatically before syncing to Firestore
  const handleDirectJobUpdate = (updatedJob: Job) => {
    const prevJob = jobsRef.current.find(j => j.id === updatedJob.id);
    let safeJob = updatedJob;
    let allowTimerClear = false;

    if (prevJob) {
      // Guard any delegated task changes against stale snapshots
      const prevTasksById = new Map<string, DelegatedWorkItem>((prevJob.delegated_tasks || []).map(t => [t.id, t]));
      for (const nextTask of safeJob.delegated_tasks || []) {
        const oldTask = prevTasksById.get(nextTask.id);
        if (
          !oldTask ||
          oldTask.status !== nextTask.status ||
          (oldTask.completedAt || '') !== (nextTask.completedAt || '') ||
          Boolean(oldTask.isReviewed) !== Boolean(nextTask.isReviewed) ||
          Boolean(oldTask.revisionRequested) !== Boolean(nextTask.revisionRequested) ||
          (oldTask.completionNotes || '') !== (nextTask.completionNotes || '') ||
          (oldTask.workedSeconds || 0) !== (nextTask.workedSeconds || 0) ||
          (oldTask.attachments?.length || 0) !== (nextTask.attachments?.length || 0)
        ) {
          recordPendingTaskMutation(safeJob.id, nextTask);
        }
      }

      // Guard any newly added job comments/notes against stale snapshots
      const prevCommentIds = new Set((prevJob.comments || []).map(c => c.id));
      for (const nextComment of safeJob.comments || []) {
        if (!prevCommentIds.has(nextComment.id)) {
          recordPendingCommentMutation(safeJob.id, nextComment);
        }
      }

      // Guard any newly added deliverables against stale snapshots
      const prevDeliverableIds = new Set((prevJob.deliverables || []).map(d => d.id));
      for (const nextDeliverable of safeJob.deliverables || []) {
        if (!prevDeliverableIds.has(nextDeliverable.id)) {
          recordPendingDeliverableMutation(safeJob.id, nextDeliverable);
        }
      }

      // Never allow a stale non-timer modal edit to accidentally wipe any drafter's actively running timer
      const prevActiveMap = getJobActiveTimersMap(prevJob);
      const nextActiveMap = getJobActiveTimersMap(safeJob);
      const prevPausedMap = getJobPausedTimersMap(prevJob);
      const nextPausedMap = getJobPausedTimersMap(safeJob);
      const isLegitTimerStop = Boolean(
        safeJob.timer_explicit_stop_at ||
        (safeJob.time_logs?.length || 0) > (prevJob.time_logs?.length || 0)
      );

      const clearedKeys: string[] = [];
      let restoredAny = false;
      for (const [k, prevTimer] of Object.entries(prevActiveMap)) {
        if (!nextActiveMap[k]) {
          const hasExplicitStopForKey = Boolean(safeJob.timer_explicit_stops?.[k]);
          if (!isLegitTimerStop && !hasExplicitStopForKey && !nextPausedMap[k]) {
            nextActiveMap[k] = prevTimer;
            restoredAny = true;
          } else {
            clearedKeys.push(k);
          }
        }
      }

      if (restoredAny) {
        safeJob = withUpdatedJobTimers(safeJob, nextActiveMap, nextPausedMap);
      }

      if (clearedKeys.length > 0) {
        allowTimerClear = true;
      }

      // Guard any genuine per-drafter timer state changes against stale snapshots
      const allKeys = new Set([...Object.keys(prevActiveMap), ...Object.keys(nextActiveMap), ...Object.keys(prevPausedMap), ...Object.keys(nextPausedMap)]);
      for (const k of allKeys) {
        const pAct = prevActiveMap[k];
        const nAct = nextActiveMap[k];
        const pPau = prevPausedMap[k];
        const nPau = nextPausedMap[k];
        if ((pAct?.startTime || '') !== (nAct?.startTime || '') || Boolean(pPau) !== Boolean(nPau)) {
          if (!pendingJobTimerMutationRef.current[safeJob.id]) {
            pendingJobTimerMutationRef.current[safeJob.id] = {};
          }
          if (nAct) {
            pendingJobTimerMutationRef.current[safeJob.id][k] = {
              atMs: Date.now(),
              drafterKey: k,
              drafterId: nAct.drafterId || k,
              drafterName: nAct.drafterName || currentStaff.name,
              state: 'running',
              startTime: nAct.startTime,
              task: nAct.task,
              delegatedTaskId: nAct.delegatedTaskId
            };
          } else if (nPau) {
            pendingJobTimerMutationRef.current[safeJob.id][k] = {
              atMs: Date.now(),
              drafterKey: k,
              drafterId: nPau.drafterId || k,
              drafterName: nPau.drafterName || currentStaff.name,
              state: 'paused',
              pausedAt: nPau.pausedAt,
              task: nPau.task,
              delegatedTaskId: nPau.delegatedTaskId,
              elapsedSeconds: nPau.elapsedSeconds
            };
          } else {
            pendingJobTimerMutationRef.current[safeJob.id][k] = {
              atMs: Date.now(),
              drafterKey: k,
              drafterId: pAct?.drafterId || pPau?.drafterId || k,
              drafterName: pAct?.drafterName || pPau?.drafterName || currentStaff.name,
              state: 'stopped',
              stoppedAt: safeJob.timer_explicit_stops?.[k] || safeJob.timer_explicit_stop_at || new Date().toISOString()
            };
          }
        }
      }

      const nextLogIds = new Set((safeJob.time_logs || []).map(l => String(l.id)));
      const removedTimeLogIds = (prevJob.time_logs || [])
        .map(l => String(l.id))
        .filter(id => id && !nextLogIds.has(id));

      const syncOptions: {
        allowTimerClear?: boolean;
        timerClearedForKeys?: string[];
        removedTimeLogIds?: string[];
      } = {};
      if (clearedKeys.length > 0) {
        syncOptions.timerClearedForKeys = clearedKeys;
      } else if (allowTimerClear) {
        syncOptions.allowTimerClear = true;
      }
      if (removedTimeLogIds.length > 0) {
        syncOptions.removedTimeLogIds = removedTimeLogIds;
      }

      updateJobsState(
        prevJobs => prevJobs.map(j => (j.id === safeJob.id ? safeJob : j)),
        safeJob.id,
        Object.keys(syncOptions).length > 0 ? syncOptions : undefined
      );
      return;
    }

    updateJobsState(
      prevJobs => prevJobs.map(j => (j.id === safeJob.id ? safeJob : j)),
      safeJob.id,
      allowTimerClear ? { allowTimerClear: true } : undefined
    );
  };

  // Helper to update and persist notifications across page loads and sessions
  const updateNotificationsState = (updater: (prev: AppNotification[]) => AppNotification[]) => {
    const optimisticNext = updater(notificationsRef.current);
    notificationsRef.current = optimisticNext;
    saveStoredNotifications(optimisticNext);
    setNotifications(prev => {
      const next = updater(prev);
      notificationsRef.current = next;
      saveStoredNotifications(next);
      return next;
    });
  };

  const doesNotificationMatchRecipientScope = (
    notif: AppNotification,
    recipient?: StaffUser | string
  ): boolean => {
    if (!recipient) return true;
    if (typeof recipient !== 'string') {
      return doesNotificationMatchStaff(notif, recipient);
    }
    const trimmed = recipient.trim();
    if (!trimmed) return true;
    const roster = staffListRef.current || [];
    const matchedStaff = roster.find(
      s => s.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (matchedStaff && doesNotificationMatchStaff(notif, matchedStaff)) {
      return true;
    }
    const recLower = (notif.recipientName || '').trim().toLowerCase();
    const targetLower = trimmed.toLowerCase();
    return Boolean(recLower && (recLower.includes(targetLower) || targetLower.includes(recLower)));
  };

  // Mark notification as read and sync to Firestore
  const handleMarkNotificationRead = (notificationId: string) => {
    if (!notificationId) return;
    const now = Date.now();
    const safeId = sanitizeNotificationDocId(notificationId);
    pendingNotifReadRef.current[notificationId] = { atMs: now, read: true, settled: false };
    if (safeId !== notificationId) {
      pendingNotifReadRef.current[safeId] = { atMs: now, read: true, settled: false };
    }
    updateNotificationsState(prev =>
      prev.map(n => (n.id === notificationId || n.id === safeId ? { ...n, read: true } : n))
    );
    updateNotificationsReadInFirestore([safeId], true)
      .then(() => {
        for (const key of [notificationId, safeId]) {
          const entry = pendingNotifReadRef.current[key];
          if (entry && entry.atMs === now) {
            pendingNotifReadRef.current[key] = { ...entry, settled: true };
          }
        }
      })
      .catch(err => console.warn('[Firestore] Mark notification read notice:', err));
  };

  // Toggle notification read/unread and sync to Firestore
  const handleToggleNotificationRead = (notificationId: string) => {
    if (!notificationId) return;
    const safeId = sanitizeNotificationDocId(notificationId);
    const target = notificationsRef.current.find(n => n.id === notificationId || n.id === safeId);
    if (!target) return;

    const nextReadState = !target.read;
    const now = Date.now();
    pendingNotifReadRef.current[target.id] = { atMs: now, read: nextReadState, settled: false };
    if (safeId !== target.id) {
      pendingNotifReadRef.current[safeId] = { atMs: now, read: nextReadState, settled: false };
    }
    updateNotificationsState(prev =>
      prev.map(n => (n.id === target.id || n.id === safeId ? { ...n, read: nextReadState } : n))
    );
    updateNotificationsReadInFirestore([safeId], nextReadState)
      .then(() => {
        for (const key of [target.id, safeId]) {
          const entry = pendingNotifReadRef.current[key];
          if (entry && entry.atMs === now) {
            pendingNotifReadRef.current[key] = { ...entry, settled: true };
          }
        }
      })
      .catch(err => console.warn('[Firestore] Toggle notification read notice:', err));
  };

  // Delete / Dismiss a single notification and sync to Firestore
  const handleDeleteNotification = (notificationId: string) => {
    if (!notificationId) return;
    const now = Date.now();
    const safeId = sanitizeNotificationDocId(notificationId);
    addDismissedNotificationId(notificationId);
    if (safeId !== notificationId) addDismissedNotificationId(safeId);
    pendingNotifDeleteRef.current[notificationId] = { atMs: now, settled: false };
    if (safeId !== notificationId) {
      pendingNotifDeleteRef.current[safeId] = { atMs: now, settled: false };
    }
    updateNotificationsState(prev => prev.filter(n => n.id !== notificationId && n.id !== safeId));
    deleteNotificationsFromFirestore([safeId])
      .then(() => {
        for (const key of [notificationId, safeId]) {
          const entry = pendingNotifDeleteRef.current[key];
          if (entry && entry.atMs === now) {
            pendingNotifDeleteRef.current[key] = { ...entry, settled: true };
          }
        }
      })
      .catch(err => console.warn('[Firestore] Delete notification notice:', err));
  };

  // Mark all notifications as read (optionally scoped to staff recipient) and sync to Firestore
  const handleMarkAllNotificationsRead = (recipient?: StaffUser | string) => {
    const now = Date.now();
    const markedIds = notificationsRef.current
      .filter(n => !n.read && doesNotificationMatchRecipientScope(n, recipient))
      .map(n => n.id);
    if (markedIds.length === 0) return;

    const markedIdSet = new Set(markedIds);
    for (const id of markedIds) {
      const safeId = sanitizeNotificationDocId(id);
      pendingNotifReadRef.current[id] = { atMs: now, read: true, settled: false };
      if (safeId !== id) {
        pendingNotifReadRef.current[safeId] = { atMs: now, read: true, settled: false };
      }
    }

    updateNotificationsState(prev =>
      prev.map(n => (markedIdSet.has(n.id) ? { ...n, read: true } : n))
    );
    updateNotificationsReadInFirestore(markedIds, true)
      .then(() => {
        for (const id of markedIds) {
          const safeId = sanitizeNotificationDocId(id);
          for (const key of [id, safeId]) {
            const entry = pendingNotifReadRef.current[key];
            if (entry && entry.atMs === now) {
              pendingNotifReadRef.current[key] = { ...entry, settled: true };
            }
          }
        }
      })
      .catch(err => console.warn('[Firestore] Mark all notifications read notice:', err));
  };

  // Clear all notifications for staff recipient and sync to Firestore
  const handleClearAllNotifications = (recipient?: StaffUser | string) => {
    const now = Date.now();
    const deletedIds = notificationsRef.current
      .filter(n => doesNotificationMatchRecipientScope(n, recipient))
      .map(n => n.id);
    if (deletedIds.length === 0) return;

    const deletedIdSet = new Set(deletedIds);
    for (const id of deletedIds) {
      const safeId = sanitizeNotificationDocId(id);
      addDismissedNotificationId(id);
      if (safeId !== id) addDismissedNotificationId(safeId);
      pendingNotifDeleteRef.current[id] = { atMs: now, settled: false };
      if (safeId !== id) {
        pendingNotifDeleteRef.current[safeId] = { atMs: now, settled: false };
      }
    }

    updateNotificationsState(prev => prev.filter(n => !deletedIdSet.has(n.id)));
    deleteNotificationsFromFirestore(deletedIds)
      .then(() => {
        for (const id of deletedIds) {
          const safeId = sanitizeNotificationDocId(id);
          for (const key of [id, safeId]) {
            const entry = pendingNotifDeleteRef.current[key];
            if (entry && entry.atMs === now) {
              pendingNotifDeleteRef.current[key] = { ...entry, settled: true };
            }
          }
        }
      })
      .catch(err => console.warn('[Firestore] Clear all notifications notice:', err));
  };

  // Clear only read notifications for staff recipient and sync to Firestore
  const handleClearReadNotifications = (recipient?: StaffUser | string) => {
    const now = Date.now();
    const deletedIds = notificationsRef.current
      .filter(n => n.read && doesNotificationMatchRecipientScope(n, recipient))
      .map(n => n.id);
    if (deletedIds.length === 0) return;

    const deletedIdSet = new Set(deletedIds);
    for (const id of deletedIds) {
      const safeId = sanitizeNotificationDocId(id);
      addDismissedNotificationId(id);
      if (safeId !== id) addDismissedNotificationId(safeId);
      pendingNotifDeleteRef.current[id] = { atMs: now, settled: false };
      if (safeId !== id) {
        pendingNotifDeleteRef.current[safeId] = { atMs: now, settled: false };
      }
    }

    updateNotificationsState(prev => prev.filter(n => !deletedIdSet.has(n.id)));
    deleteNotificationsFromFirestore(deletedIds)
      .then(() => {
        for (const id of deletedIds) {
          const safeId = sanitizeNotificationDocId(id);
          for (const key of [id, safeId]) {
            const entry = pendingNotifDeleteRef.current[key];
            if (entry && entry.atMs === now) {
              pendingNotifDeleteRef.current[key] = { ...entry, settled: true };
            }
          }
        }
      })
      .catch(err => console.warn('[Firestore] Clear read notifications notice:', err));
  };

  // Dispatch new app notifications, persist locally, and sync in real time via Firestore so every tagged drafter receives them
  const handleDispatchNotifications = (newNotifs: AppNotification[]) => {
    if (!newNotifs || newNotifs.length === 0) return;
    const now = Date.now();
    const normalizedNotifs = newNotifs.map(n => ({
      ...n,
      id: sanitizeNotificationDocId(n.id),
    }));
    normalizedNotifs.forEach(n => {
      pendingNotifSendRef.current[n.id] = { atMs: now, notif: n };
    });
    updateNotificationsState(prev => {
      const existingIds = new Set(prev.map(n => n.id));
      const uniqueNew = normalizedNotifs.filter(n => !existingIds.has(n.id));
      return [...uniqueNew, ...prev];
    });
    saveNotificationsToFirestore(normalizedNotifs).catch(err =>
      console.warn('[Firestore] Dispatch notifications notice:', err)
    );
  };

  // Save per-user global notification preferences locally AND to Firestore staff/{staffId}
  const handleUpdateNotificationPreferences = useCallback((nextPrefs: NotificationPreferences) => {
    const owner = activeNotifOwnerRef.current;
    const stamped: NotificationPreferences = {
      ...nextPrefs,
      updatedAt: new Date().toISOString(),
    };
    setNotificationPrefs(stamped);
    notificationPrefsRef.current = stamped;

    if (!owner) return;
    saveStoredNotificationPreferences(owner, stamped);

    const isMatchStaff = (s: StaffUser) =>
      s.id === owner.id ||
      Boolean(owner.email && s.email && s.email.toLowerCase().trim() === owner.email.toLowerCase().trim());

    setStaffList(prevList => {
      const updatedList = prevList.map(s => {
        if (!isMatchStaff(s)) return s;
        const updatedStaff = { ...s, notificationPreferences: stamped };
        updateStaffFieldsInFirestore(s.id, { notificationPreferences: stamped }).catch(err =>
          console.warn('[Firestore] Error saving notification preferences:', err)
        );
        return updatedStaff;
      });
      staffListRef.current = updatedList;
      saveStoredStaff(updatedList);
      return updatedList;
    });

    setCurrentStaff(prev => (isMatchStaff(prev) ? { ...prev, notificationPreferences: stamped } : prev));
    setAuthenticatedStaff(prev => (prev && isMatchStaff(prev) ? { ...prev, notificationPreferences: stamped } : prev));
  }, []);

  const handleDismissLiveToast = useCallback((toastId: string) => {
    setLiveToasts(prev => prev.filter(t => t.id !== toastId));
  }, []);

  // Keep chatMessagesRef synchronized for notification click handlers
  useEffect(() => {
    chatMessagesRef.current = chatMessages;
  }, [chatMessages]);

  const handleOpenBroadcastMessage = useCallback((broadcastMessageId?: string) => {
    if (broadcastMessageId) {
      const found = chatMessagesRef.current.find(m => m.id === broadcastMessageId);
      if (found) {
        setActiveBroadcastViewerMsg(found);
        return;
      }
    }
    setIsChatOpen(true);
  }, []);

  // Unified click handler for live toast banners and OS browser push notifications
  const handleOpenNotificationTarget = useCallback((notif: AppNotification) => {
    if (!notif.id.startsWith('toast-chat-') && !notif.id.startsWith('test-notif-')) {
      handleMarkNotificationRead(notif.id);
    }

    if (notif.type === 'broadcast') {
      handleOpenBroadcastMessage(notif.broadcastMessageId);
      return;
    }

    if (notif.type === 'help_desk_ticket') {
      handleJumpToHelpDeskTicket(notif.ticketId);
      return;
    }

    if (notif.type === 'help_desk_reply' || notif.type === 'chat_message') {
      setIsChatOpen(true);
      return;
    }

    const isStudioChatNotif =
      notif.id.startsWith('notif-chat-') ||
      notif.id.startsWith('notif-reply-') ||
      (notif.title || '').toLowerCase().includes('studio chat');

    const liveJobs = jobsRef.current;
    const targetJob = liveJobs.find(
      j => (notif.jobId && j.id === notif.jobId) || (notif.jobNumber && j.job_number === notif.jobNumber)
    );

    if (isStudioChatNotif && !targetJob) {
      setIsChatOpen(true);
      return;
    }

    if (targetJob) {
      const targetTab =
        notif.type === 'tag_mention' || notif.type === 'tag_reply' || notif.type === 'comment'
          ? 'comments'
          : notif.type === 'deliverable_uploaded'
          ? 'deliverables'
          : 'overview';
      handleOpenJobDetail(targetJob, { initialTab: targetTab, highlightCommentId: notif.commentId });
    } else {
      setIsChatOpen(true);
    }
  }, []);

  // Delivers sound, OS push notification, and clickable in-app toast according to the user's preferences
  const deliverLiveAlert = useCallback(
    (
      notif: AppNotification,
      options?: {
        overridePrefs?: NotificationPreferences;
        isTest?: boolean;
        isChatMessage?: boolean;
        skipToastIfChatOpen?: boolean;
      }
    ) => {
      const prefs = options?.overridePrefs || notificationPrefsRef.current;
      const category = mapNotificationTypeToCategory(notif.type);
      const catPref = prefs.categories[category];

      if (!options?.isTest) {
        if (prefs.doNotDisturb) return;
        if (prefs.onlyNotifyOnMentions && !isExplicitMentionNotification(notif, activeNotifOwnerRef.current)) {
          return;
        }
        if (!catPref || !catPref.enabled) return;
      }

      // 1. Play user's selected Web Audio sound for this category
      const soundId = options?.isTest
        ? prefs.soundEnabled
          ? prefs.defaultSound
          : 'none'
        : resolveSoundForCategory(prefs, category);

      if (soundId !== 'none') {
        playNotificationSound(soundId, prefs.volume, { bypassThrottle: Boolean(options?.isTest) });
      }

      // 2. Show slide-in in-app toast banner
      const shouldSkipToast = Boolean(options?.skipToastIfChatOpen && isChatOpenRef.current && !document.hidden);
      if ((options?.isTest || prefs.inAppToastsEnabled) && !shouldSkipToast) {
        const toastId = `toast-${notif.id}-${Date.now()}`;
        setLiveToasts(prev => [
          ...prev.slice(-3),
          {
            id: toastId,
            notification: notif,
            createdAtMs: Date.now(),
            isChatMessage: options?.isChatMessage,
          },
        ]);
      }

      // 3. Dispatch native browser / OS push notification (if permitted & enabled)
      const shouldPush =
        prefs.pushEnabled &&
        (options?.isTest || catPref.pushEnabled) &&
        (options?.isTest || !prefs.onlyPushWhenBackground || document.hidden || !document.hasFocus());

      if (shouldPush) {
        const cleanTitle = (notif.title || 'My Plan Store OS').replace(/^\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]+\s*/u, '').trim() || 'My Plan Store OS';
        showBrowserPushNotification({
          title: cleanTitle,
          body: notif.message || `New update from ${notif.senderName || 'My Plan Store OS'}`,
          tag: notif.id,
          // Keep OS notification silent if we already played our custom Web Audio chime
          silent: soundId !== 'none',
          onClick: () => {
            if (!options?.isTest) {
              handleOpenNotificationTarget(notif);
            }
          },
        });
      }
    },
    [handleOpenNotificationTarget]
  );

  const handleSendTestNotification = useCallback(
    (testPrefs: NotificationPreferences) => {
      const owner = activeNotifOwnerRef.current;
      const sampleNotif: AppNotification = {
        id: `test-notif-${Date.now()}`,
        recipientName: owner?.name || 'Team Member',
        recipientEmail: owner?.email || '',
        title: 'Test Notification — My Plan Store OS',
        message: 'Sound, push alerts, and live popups are configured for your workspace.',
        timestamp: new Date().toISOString(),
        read: false,
        type: 'tag_mention',
        senderName: 'My Plan Store OS',
      };
      deliverLiveAlert(sampleNotif, { overridePrefs: testPrefs, isTest: true });
    },
    [deliverLiveAlert]
  );

  // Real-time watcher for incoming AppNotifications (mentions, replies, delegations, roadblocks, job notes, Help Desk)
  useEffect(() => {
    const owner = authenticatedStaff || currentStaff;
    if (!owner?.id) return;

    // Reset baseline when switching the real signed-in owner so historical alerts never replay
    if (lastNotifBaselineOwnerIdRef.current !== owner.id) {
      seenNotificationIdsRef.current = new Set(notifications.map(n => n.id));
      lastNotifBaselineOwnerIdRef.current = owner.id;
      return;
    }

    // Wait until the first cloud snapshot arrives before treating items as "live new arrivals"
    if (!hasReceivedNotifSnapshotRef.current) {
      notifications.forEach(n => seenNotificationIdsRef.current.add(n.id));
      return;
    }

    const nowMs = Date.now();
    const newlyArrived: AppNotification[] = [];

    for (const notif of notifications) {
      if (seenNotificationIdsRef.current.has(notif.id)) continue;
      seenNotificationIdsRef.current.add(notif.id);

      if (notif.read) continue;
      if (!doesNotificationMatchStaff(notif, owner)) continue;

      // Never alert the user about an action they just performed themselves
      if (notif.senderName && doesNameMatchStaff(notif.senderName, owner)) continue;

      // Guard against stale historical records arriving late on initial hydrate (2-minute freshness window)
      const tsMs = new Date(notif.timestamp || 0).getTime();
      if (Number.isFinite(tsMs) && tsMs > 0 && nowMs - tsMs > 120_000) continue;

      newlyArrived.push(notif);
    }

    if (newlyArrived.length > 0) {
      const hasMentionOrHelpDesk = newlyArrived.some(
        n => n.type === 'tag_mention' || n.type === 'tag_reply' || n.type === 'help_desk_ticket' || n.type === 'help_desk_reply' || n.type === 'broadcast'
      );
      if (hasMentionOrHelpDesk) {
        recentMentionAlertAtRef.current = Date.now();
      }
      // Deliver newest alerts (cap burst to 3 to keep audio/toast clean)
      newlyArrived.slice(0, 3).forEach(n => deliverLiveAlert(n));
    }
  }, [notifications, authenticatedStaff?.id, currentStaff?.id, deliverLiveAlert]);

  // Real-time watcher for incoming Studio Team Chat messages (including general messages without @mentions)
  useEffect(() => {
    const owner = authenticatedStaff || currentStaff;
    if (!owner?.id) return;

    if (lastChatBaselineOwnerIdRef.current !== owner.id) {
      seenChatMessageIdsRef.current = new Set(chatMessages.map(m => m.id));
      lastChatBaselineOwnerIdRef.current = owner.id;
      return;
    }

    if (!hasReceivedChatSnapshotRef.current) {
      chatMessages.forEach(m => seenChatMessageIdsRef.current.add(m.id));
      return;
    }

    const nowMs = Date.now();

    for (const msg of chatMessages) {
      if (seenChatMessageIdsRef.current.has(msg.id)) continue;
      seenChatMessageIdsRef.current.add(msg.id);

      const isOwnMsg =
        msg.senderId === owner.id ||
        Boolean(msg.senderAuthUid && owner.authUid && msg.senderAuthUid === owner.authUid) ||
        doesNameMatchStaff(msg.senderName, owner);
      if (isOwnMsg) continue;

      if ((msg.readByStaffIds || []).includes(owner.id)) continue;
      if (!isMessageRelevantForUser(msg, owner, jobsRef.current, chatMessages)) continue;

      // Freshness guard (2 minutes)
      const tsMs = new Date(msg.timestamp || 0).getTime();
      if (Number.isFinite(tsMs) && tsMs > 0 && nowMs - tsMs > 120_000) continue;

      // Help Desk and Team Broadcast messages always emit a dedicated AppNotification — skip duplicate chat alert
      if (msg.isHelpDeskTicket || msg.channelId === 'help_desk' || msg.isBroadcast || msg.channelId === 'broadcast') continue;

      const explicitlyMentionsMe =
        (msg.mentions || []).some(m => doesNameMatchStaff(m, owner)) ||
        doesTextExplicitlyMentionStaff(msg.text, owner);

      const isReplyToMe = Boolean(
        msg.replyToMessage && doesNameMatchStaff(msg.replyToMessage.senderName, owner)
      );

      // Never trigger live alerts for messages in a shared thread explicitly directed at OTHER people
      const explicitlyMentionsOthersOnly =
        !explicitlyMentionsMe &&
        !isReplyToMe &&
        ((Array.isArray(msg.mentions) &&
          msg.mentions.some(m => {
            const clean = (m || '').replace(/^@/, '').trim().toLowerCase();
            return Boolean(clean) && clean !== 'everyone' && clean !== 'all' && clean !== 'team';
          })) ||
          /(?:^|[^A-Za-z0-9._%+-])@(?!everyone\b|all\b|team\b)[A-Za-z][A-Za-z0-9._-]{1,}/i.test(msg.text || ''));
      if (explicitlyMentionsOthersOnly) continue;

      // In @Mentions Only focus mode, skip any chat message that does not explicitly @mention the user
      if (notificationPrefsRef.current.onlyNotifyOnMentions && !explicitlyMentionsMe) continue;

      const planSuffix =
        msg.referencedJobNumbers && msg.referencedJobNumbers.length > 0
          ? ` (${msg.referencedJobNumbers.slice(0, 2).join(', ')})`
          : '';

      const syntheticChatNotif: AppNotification = {
        id: `toast-chat-${msg.id}`,
        recipientName: owner.name,
        recipientEmail: owner.email || '',
        title: `${msg.senderName} in Studio Chat${planSuffix}`,
        message: `"${(msg.text || '').slice(0, 140)}${(msg.text || '').length > 140 ? '...' : ''}"`,
        timestamp: msg.timestamp || new Date().toISOString(),
        read: false,
        type: explicitlyMentionsMe ? 'tag_mention' : isReplyToMe ? 'tag_reply' : 'chat_message',
        senderName: msg.senderName,
      };

      if (explicitlyMentionsMe || isReplyToMe) {
        // Dedicated tag_mention / tag_reply AppNotification usually arrives within ~100ms.
        // Wait briefly and only fire fallback if no AppNotification arrived for it.
        const scheduledAt = Date.now();
        const timerId = window.setTimeout(() => {
          delete pendingChatAlertTimersRef.current[msg.id];
          if (recentMentionAlertAtRef.current >= scheduledAt - 1500) {
            return;
          }
          deliverLiveAlert(syntheticChatNotif, { isChatMessage: true });
        }, 550);
        pendingChatAlertTimersRef.current[msg.id] = timerId;
      } else {
        deliverLiveAlert(syntheticChatNotif, {
          isChatMessage: true,
          skipToastIfChatOpen: true,
        });
      }
    }
  }, [chatMessages, authenticatedStaff?.id, currentStaff?.id, deliverLiveAlert]);

  // Clean up any pending chat alert timers on unmount
  useEffect(() => {
    return () => {
      (Object.values(pendingChatAlertTimersRef.current) as number[]).forEach(id => window.clearTimeout(id));
      pendingChatAlertTimersRef.current = {};
    };
  }, []);

  // Live Browser Tab Title unread badge so users notice new messages/alerts even on minimized tabs
  useEffect(() => {
    const owner = authenticatedStaff || currentStaff;
    if (!notificationPrefs.tabTitleBadgeEnabled || !owner) {
      document.title = 'My Plan Store OS';
      return;
    }
    const unreadNotifs = notifications.filter(n => {
      if (n.read || !doesNotificationMatchStaff(n, owner)) return false;
      if (notificationPrefs.onlyNotifyOnMentions) {
        return isExplicitMentionNotification(n, owner);
      }
      return true;
    }).length;
    const unreadChats = notificationPrefs.onlyNotifyOnMentions
      ? 0
      : chatMessages.filter(m => {
          const isOwn =
            m.senderId === owner.id ||
            Boolean(m.senderAuthUid && owner.authUid && m.senderAuthUid === owner.authUid) ||
            doesNameMatchStaff(m.senderName, owner);
          return (
            !isOwn &&
            isMessageRelevantForUser(m, owner, jobs, chatMessages) &&
            !(m.readByStaffIds || []).includes(owner.id)
          );
        }).length;
    const total = unreadNotifs + unreadChats;
    document.title = total > 0 ? `(${total}) My Plan Store OS` : 'My Plan Store OS';
    return () => {
      document.title = 'My Plan Store OS';
    };
  }, [
    notifications,
    chatMessages,
    jobs,
    authenticatedStaff,
    currentStaff,
    notificationPrefs.tabTitleBadgeEnabled,
    notificationPrefs.onlyNotifyOnMentions,
  ]);

  // Timer Start Handler (prompts for required note if not provided; supports multiple drafters working concurrently on the same job)
  const handleStartTimer = (jobId: string, taskNote?: string, delegatedTaskId?: string) => {
    const trimmed = taskNote ? taskNote.trim() : '';

    // If no note provided, open the StartTimerModal prompt
    if (!trimmed) {
      const target = jobs.find(j => isTargetJob(j, jobId));
      if (target) {
        setTimerPromptJob({ job: target, initialNote: '' });
      }
      return;
    }

    const startTimestamp = new Date().toISOString();
    const myKey = getTimerKeyForStaff(currentStaff);

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (isTargetJob(j, jobId)) {
            // If a delegated task was selected, ONLY that specific task is started; never alter completed tasks!
            let matchedTaskId = delegatedTaskId;
            const updatedTasks = (j.delegated_tasks || []).map(t => {
              const isRevisionTask = t.status === 'Revision Requested' || Boolean(t.revisionRequested);
              if (!isRevisionTask && (t.status === 'Completed' || t.status === 'Under Review' || Boolean(t.isReviewed) || Boolean(t.completedAt))) {
                return t;
              }

              const isMatch = delegatedTaskId
                ? String(t.id).trim() === String(delegatedTaskId).trim()
                : Boolean(trimmed && t.componentTitle && trimmed.trim().toLowerCase() === t.componentTitle.trim().toLowerCase());

              if (isMatch) {
                matchedTaskId = t.id;
                return {
                  ...t,
                  status: isRevisionTask ? ('Revision Requested' as const) : ('In Progress' as const),
                  activeTimerStart: startTimestamp,
                  activeTimerDrafterName: currentStaff.name
                };
              }
              return t;
            });

            // Preserve ALL other drafters' concurrent active & paused timers; update ONLY currentStaff's slot!
            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            nextActiveMap[myKey] = {
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              startTime: startTimestamp,
              task: trimmed,
              delegatedTaskId: matchedTaskId
            };
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              drafterKey: myKey,
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              state: 'running',
              startTime: startTimestamp,
              task: trimmed,
              delegatedTaskId: matchedTaskId
            };

            recordJobTimerIntent(j.id, {
              state: 'running',
              drafterKey: myKey,
              active_timer_start: startTimestamp,
              active_timer_task: trimmed,
              active_timer_drafter_id: currentStaff.id,
              active_timer_drafter_name: currentStaff.name,
              active_timer_delegated_task_id: matchedTaskId,
              updatedAtMs: Date.now()
            });

            const withTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              clearGlobalExplicitStop: true
            });

            return {
              ...withTimers,
              hourly_rate: j.hourly_rate || 85,
              delegated_tasks: updatedTasks,
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: 'Timer Started',
                  performedBy: currentStaff.name || j.assigned_drafter.split(',')[0],
                  timestamp: startTimestamp,
                  details: `Started drafting timer for: ${trimmed} (@ $${j.hourly_rate || 85}/hr)`
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      jobId,
      { timerResumedForKeys: [myKey] }
    );

    if (authenticatedStaff?.id) {
      updateStaffPresenceInFirestore(authenticatedStaff.id, true).catch(() => {});
    }

    setTimerPromptJob(null);
  };

  // Confirm and execute stopping of ONLY currentStaff's timer with a required work completed note
  const handleConfirmStopTimer = (jobId: string, completedWorkNote: string, delegatedTaskId?: string) => {
    const trimmed = completedWorkNote.trim();
    if (!trimmed) return;

    const myKey = getTimerKeyForStaff(currentStaff);

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (isTargetJob(j, jobId)) {
            const myActiveTimer = getStaffActiveTimerOnJob(j, currentStaff);
            const myPausedTimer = getStaffPausedTimerOnJob(j, currentStaff);
            const hasMyTimer = Boolean(myActiveTimer || myPausedTimer);
            if (!hasMyTimer) {
              // Never stop another drafter's running timer if currentStaff doesn't have a timer on this job
              return j;
            }

            const startMs = myActiveTimer?.startTime ? new Date(myActiveTimer.startTime).getTime() : Date.now();
            const endMs = Date.now();
            const durationSeconds = myActiveTimer?.startTime
              ? Math.max(1, Math.floor((endMs - startMs) / 1000))
              : (myPausedTimer?.elapsedSeconds || 0);

            const drafterDisplayName = currentStaff.name || myActiveTimer?.drafterName || myPausedTimer?.drafterName || j.assigned_drafter.split(',')[0];
            const durationFormatted = formatSecondsToReadable(durationSeconds);

            const effectiveTaskId = delegatedTaskId || myActiveTimer?.delegatedTaskId || myPausedTimer?.delegatedTaskId;
            let matchedTaskTitle: string | undefined;

            // Update ONLY delegated tasks that currentStaff was actively timing
            const updatedTasks = (j.delegated_tasks || []).map(t => {
              const isRevisionTask = t.status === 'Revision Requested' || Boolean(t.revisionRequested);
              const isMyTaskTimer = Boolean(
                t.activeTimerStart &&
                (!t.activeTimerDrafterName || doesSingleDrafterNameMatch(t.activeTimerDrafterName, currentStaff))
              );
              if (!isRevisionTask && (t.status === 'Completed' || t.status === 'Under Review' || Boolean(t.isReviewed) || Boolean(t.completedAt))) {
                return isMyTaskTimer ? { ...t, activeTimerStart: undefined, activeTimerDrafterName: undefined } : t;
              }

              const isMatch = effectiveTaskId
                ? String(t.id).trim() === String(effectiveTaskId).trim()
                : Boolean(isMyTaskTimer || (trimmed && t.componentTitle && trimmed.trim().toLowerCase() === t.componentTitle.trim().toLowerCase()));

              if (isMatch) {
                matchedTaskTitle = t.componentTitle;
                const curWorked = t.workedSeconds || 0;
                return {
                  ...t,
                  status: isRevisionTask ? ('Revision Requested' as const) : (t.status === 'In Progress' ? 'Pending' as const : t.status),
                  activeTimerStart: isMyTaskTimer || effectiveTaskId ? undefined : t.activeTimerStart,
                  activeTimerDrafterName: isMyTaskTimer || effectiveTaskId ? undefined : t.activeTimerDrafterName,
                  workedSeconds: curWorked + durationSeconds
                };
              }
              if (isMyTaskTimer) {
                return { ...t, activeTimerStart: undefined, activeTimerDrafterName: undefined };
              }
              return t;
            });

            // Only add a new time log if there was an active/paused timer session with duration > 0
            const effectiveRate = j.hourly_rate || 85;
            const newLog: TimeLog | null = durationSeconds > 0 ? {
              id: `tl-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
              drafterName: drafterDisplayName,
              startTime: myActiveTimer?.startTime || new Date().toISOString(),
              endTime: new Date(endMs).toISOString(),
              durationSeconds,
              taskDescription: trimmed,
              hourlyRate: effectiveRate,
              billableAmount: Math.round(((durationSeconds / 3600) * effectiveRate) * 100) / 100,
              delegatedTaskId: effectiveTaskId,
              delegatedTaskTitle: matchedTaskTitle
            } : null;

            // Post work completed note as an item in the Messages & Notes area inside the project card
            const timerComment: JobComment = {
              id: `c-timer-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
              author: drafterDisplayName,
              authorId: currentStaff.id,
              role: 'drafter',
              text: `⏱️ Drafting Session Completed (${durationFormatted}):\n"${trimmed}"`,
              timestamp: new Date().toISOString()
            };

            const updatedLogs = newLog ? [...(j.time_logs || []), newLog] : (j.time_logs || []);
            const totalSec = updatedLogs.reduce((s, l) => s + (l.durationSeconds || 0), 0);
            const totalMins = Math.round(totalSec / 60);
            const totalHours = Number((totalSec / 3600).toFixed(2));

            const stopIso = new Date(endMs).toISOString();

            // Remove ONLY currentStaff's timer entry; leave all other drafters' timers running untouched!
            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);
            const nextStops = { ...(j.timer_explicit_stops || {}), [myKey]: stopIso };

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              drafterKey: myKey,
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              state: 'stopped',
              stoppedAt: stopIso
            };

            recordJobTimerIntent(j.id, {
              state: 'stopped',
              drafterKey: myKey,
              stoppedAt: stopIso,
              updatedAtMs: endMs
            });

            const withTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: Object.keys(nextActiveMap).length === 0 ? stopIso : undefined
            });

            return {
              ...withTimers,
              hourly_rate: effectiveRate,
              delegated_tasks: updatedTasks,
              time_logs: updatedLogs,
              total_time_entries: updatedLogs.length,
              total_duration_minutes: totalMins,
              total_duration_hours: totalHours,
              comments: [...(j.comments || []), timerComment],
              audit_logs: [
                {
                  id: `a-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                  action: 'Timer Stopped & Work Logged',
                  performedBy: drafterDisplayName,
                  timestamp: stopIso,
                  details: durationSeconds > 0
                    ? `Logged ${durationFormatted} for: "${trimmed}" (posted to Messages & Notes)`
                    : `Session stopped for: "${trimmed}"`
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      jobId,
      { timerClearedForKeys: [myKey] }
    );

    setStopTimerPromptJob(null);
  };

  // Timer Stop Handler - prompts for mandatory note if missing (strictly for currentStaff's own timer)
  const handleStopTimer = (jobId: string, taskNote?: string, delegatedTaskId?: string) => {
    const target = jobs.find(j => isTargetJob(j, jobId));
    if (!target) return;

    const myActiveTimer = getStaffActiveTimerOnJob(target, currentStaff);
    const myPausedTimer = getStaffPausedTimerOnJob(target, currentStaff);
    if (!myActiveTimer && !myPausedTimer) {
      // Current user does not have a running or paused timer on this job — never interfere with another drafter's timer
      return;
    }

    const trimmed = taskNote ? taskNote.trim() : '';

    // If no note provided, prompt user with StopTimerModal to require work note
    if (!trimmed) {
      setStopTimerPromptJob({
        job: target,
        initialNote: myActiveTimer?.task || myPausedTimer?.task || ''
      });
      return;
    }

    handleConfirmStopTimer(jobId, trimmed, delegatedTaskId);
  };

  // Reset demo data helper
  const handleResetData = () => {
    if (window.confirm('Reset all jobs to default sample architectural plans?')) {
      const reset = resetStoredJobs();
      setJobs(reset);
      notificationsRef.current = INITIAL_NOTIFICATIONS;
      setNotifications(INITIAL_NOTIFICATIONS);
      setChatMessages(getStoredChatMessages());
      const resetStaff = resetStoredStaff();
      setStaffList(resetStaff);
      const resetCards = resetStoredTimeCards();
      setTimeCards(resetCards);
      const resetPayroll = resetStoredPayrollEntries();
      setPayrollEntries(resetPayroll);
      if (reset.length > 0) setSelectedCustomerId(reset[0].id);
    }
  };

  // Payroll handlers
  const handleSavePayrollEntry = async (entry: PayrollEntry) => {
    const existingIdx = payrollEntries.findIndex(e => e.id === entry.id);
    let updated: PayrollEntry[];
    if (existingIdx >= 0) {
      updated = payrollEntries.map(e => e.id === entry.id ? entry : e);
    } else {
      updated = [entry, ...payrollEntries];
    }
    setPayrollEntries(updated);
    saveStoredPayrollEntries(updated);
    try {
      await savePayrollEntryToFirestore(entry);
    } catch (err) {
      console.warn('[Firestore] Error saving payroll entry:', err);
    }
  };

  const handleDeletePayrollEntry = async (entryId: string) => {
    const updated = payrollEntries.filter(e => e.id !== entryId);
    setPayrollEntries(updated);
    saveStoredPayrollEntries(updated);
    try {
      await deletePayrollEntryFromFirestore(entryId);
    } catch (err) {
      console.warn('[Firestore] Error deleting payroll entry:', err);
    }
  };

  // Time card & punch clock handlers (synced in real time to Firestore across desktop & mobile)
  const handleClockIn = (notes?: string) => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) return;
    if (isStaffExemptFromClock(currentStaff)) {
      return;
    }
    const todayStr = getLocalDateString(new Date());
    const active = timeCards.find(s => isShiftForStaff(s, currentStaff) && (s.status === 'clocked_in' || s.status === 'on_break'));
    if (active) return;

    const newShift: TimeCardShift = {
      id: `shift-${currentStaff.id}-${Date.now()}`,
      staffId: currentStaff.id,
      staffName: currentStaff.name,
      date: todayStr,
      clockInTime: new Date().toISOString(),
      status: 'clocked_in',
      breaks: [],
      totalWorkSeconds: 0,
      totalBreakSeconds: 0,
      notes: notes || 'Regular Shift'
    };

    const updated = [newShift, ...timeCards];
    setTimeCards(updated);
    saveStoredTimeCards(updated);
    saveTimeCardToFirestore(newShift).catch(err => console.warn('[Firestore] Clock-in sync error:', err));
    if (authenticatedStaff?.id) {
      updateStaffPresenceInFirestore(authenticatedStaff.id, true).catch(() => {});
    }
  };

  const handleStartBreak = (breakNote?: string) => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) return;
    if (isStaffExemptFromClock(currentStaff)) return;

    const normalizedBreakNote = (breakNote || '').trim().slice(0, 500);
    const myKey = getTimerKeyForStaff(currentStaff);
    const pausedJobNumbers: string[] = [];
    const pausedJobIds: string[] = [];

    // Identify ONLY jobs where currentStaff has an active running timer
    const targetJobsToPause = jobs.filter(j => Boolean(getStaffActiveTimerOnJob(j, currentStaff)));
    targetJobsToPause.forEach(j => {
      pausedJobNumbers.push(j.job_number);
      pausedJobIds.push(j.id);
    });

    if (pausedJobIds.length > 0) {
      const endMs = Date.now();
      const breakIso = new Date(endMs).toISOString();
      updateJobsState(
        prevJobs =>
          prevJobs.map(j => {
            if (!pausedJobIds.includes(j.id)) return j;
            const myTimer = getStaffActiveTimerOnJob(j, currentStaff);
            if (!myTimer?.startTime) return j;
            const startMs = new Date(myTimer.startTime).getTime();
            const durationSeconds = Math.max(1, Math.floor((endMs - startMs) / 1000));
            const taskNote = myTimer.task || `Drafting ${j.current_status}`;

            const effectiveBreakRate = j.hourly_rate || 85;
            const partialLog: TimeLog = {
              id: `tl-break-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              drafterName: currentStaff.name,
              startTime: myTimer.startTime,
              endTime: breakIso,
              durationSeconds,
              taskDescription: `${taskNote} (Pre-Break Segment)`,
              hourlyRate: effectiveBreakRate,
              billableAmount: Math.round(((durationSeconds / 3600) * effectiveBreakRate) * 100) / 100,
              delegatedTaskId: myTimer.delegatedTaskId
            };

            const updatedLogs = [...(j.time_logs || []), partialLog];
            const totalSec = updatedLogs.reduce((s, l) => s + (l.durationSeconds || 0), 0);
            const totalMins = Math.round(totalSec / 60);
            const totalHours = Number((totalSec / 3600).toFixed(2));

            // Move ONLY currentStaff's slot from active_timers to paused_timers; leave all other drafters running!
            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);
            nextPausedMap[myKey] = {
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              pausedAt: breakIso,
              task: taskNote,
              delegatedTaskId: myTimer.delegatedTaskId
            };
            const nextStops = { ...(j.timer_explicit_stops || {}), [myKey]: breakIso };

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              drafterKey: myKey,
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              state: 'paused',
              pausedAt: breakIso,
              task: taskNote,
              delegatedTaskId: myTimer.delegatedTaskId
            };
            recordJobTimerIntent(j.id, {
              state: 'stopped',
              drafterKey: myKey,
              stoppedAt: breakIso,
              pausedByBreak: true,
              paused_timer_task: taskNote,
              paused_timer_drafter_id: currentStaff.id,
              paused_timer_drafter_name: currentStaff.name,
              updatedAtMs: endMs
            });

            const withTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: Object.keys(nextActiveMap).length === 0 ? breakIso : undefined
            });

            return {
              ...withTimers,
              hourly_rate: effectiveBreakRate,
              time_logs: updatedLogs,
              total_time_entries: updatedLogs.length,
              total_duration_minutes: totalMins,
              total_duration_hours: totalHours,
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: 'Timer Auto-Paused (Break)',
                  performedBy: currentStaff.name,
                  timestamp: breakIso,
                  details: `Drafting timer on ${j.job_number} auto-paused for employee break${normalizedBreakNote ? ` ("${normalizedBreakNote}")` : ''}. Logged ${Math.round(durationSeconds / 60)} mins pre-break.`
                },
                ...j.audit_logs
              ]
            };
          }),
        pausedJobIds,
        { timerPausedForKeys: [myKey] }
      );
      setPausedJobsNotice({ jobNumbers: pausedJobNumbers, type: 'paused' });
    }

    // Update timecard shift status to on_break
    const existingActiveShift = timeCards.find(s => isShiftForStaff(s, currentStaff) && (s.status === 'clocked_in' || !s.clockOutTime));
    
    let updatedCards: TimeCardShift[];
    let modifiedShift: TimeCardShift | null = null;
    if (existingActiveShift) {
      updatedCards = timeCards.map(s => {
        if (s.id === existingActiveShift.id) {
          const newBreak: TimeCardBreak = {
            id: `brk-${Date.now()}`,
            startTime: new Date().toISOString(),
            ...(normalizedBreakNote ? { note: normalizedBreakNote } : {})
          };
          modifiedShift = {
            ...s,
            status: 'on_break' as const,
            breaks: [...(s.breaks || []), newBreak],
            pausedProjectJobIds: pausedJobIds
          };
          return modifiedShift;
        }
        return s;
      });
    } else {
      // Auto-clock in and immediately start break if not already clocked in
      const todayStr = getLocalDateString(new Date());
      const newShift: TimeCardShift = {
        id: `tc-${Date.now()}`,
        staffId: currentStaff.id,
        staffName: currentStaff.name,
        date: todayStr,
        clockInTime: new Date().toISOString(),
        status: 'on_break',
        breaks: [{
          id: `brk-${Date.now()}`,
          startTime: new Date().toISOString(),
          ...(normalizedBreakNote ? { note: normalizedBreakNote } : {})
        }],
        totalWorkSeconds: 0,
        totalBreakSeconds: 0,
        notes: 'Break started',
        pausedProjectJobIds: pausedJobIds
      };
      modifiedShift = newShift;
      updatedCards = [newShift, ...timeCards];
    }

    setTimeCards(updatedCards);
    saveStoredTimeCards(updatedCards);
    if (modifiedShift) {
      saveTimeCardToFirestore(modifiedShift).catch(err => console.warn('[Firestore] Break start sync error:', err));
    }

    // For Greg Hyatt: Pause any active Dev Project Card timers during shift break
    if (isUserGregHyatt(currentStaff)) {
      const currentDevCards = devCardsRef.current;
      const runningCards = currentDevCards.filter(c => c.isActive && c.activeTimerStart);
      if (runningCards.length > 0) {
        const newDevLogs: GregDevTimeEntry[] = [];
        const pausedCardsToSave: GregDevProjectCard[] = [];
        const updatedDevCards = currentDevCards.map(c => {
          if (c.isActive && c.activeTimerStart) {
            const startMs = new Date(c.activeTimerStart).getTime();
            const endMs = Date.now();
            const durationSeconds = Math.max(1, Math.floor((endMs - startMs) / 1000));
            const hours = durationSeconds / 3600;
            const liveStaffForRate =
              staffListRef.current.find(s => s.id === currentStaff.id) ||
              staffListRef.current.find(s => s.email && currentStaff.email && s.email.toLowerCase().trim() === currentStaff.email.toLowerCase().trim()) ||
              currentStaff;
            const rate =
              typeof liveStaffForRate.hourlyRate === 'number' && Number.isFinite(liveStaffForRate.hourlyRate) && liveStaffForRate.hourlyRate >= 0
                ? liveStaffForRate.hourlyRate
                : typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) && currentStaff.hourlyRate >= 0
                ? currentStaff.hourlyRate
                : 150;
            const billableAmount = Number((hours * rate).toFixed(2));

            const log: GregDevTimeEntry = {
              id: `dev-entry-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              staffId: currentStaff.id,
              staffName: currentStaff.name,
              projectType: c.projectType,
              date: getLocalDateString(new Date()),
              startTime: c.activeTimerStart,
              endTime: new Date(endMs).toISOString(),
              durationSeconds,
              notes: `${c.currentNotes || c.projectType} (Paused for shift break)`,
              hourlyRate: rate,
              billableAmount,
              shiftId: existingActiveShift?.id,
              createdAt: new Date().toISOString()
            };
            newDevLogs.push(log);
            saveDevTimeEntryToFirestore(log);

            const endIso = new Date(endMs).toISOString();
            const pausedCard: GregDevProjectCard = {
              ...c,
              isActive: false,
              isPausedByBreak: true,
              activeTimerStart: undefined,
              todaySeconds: (c.todaySeconds || 0) + durationSeconds,
              totalSeconds: (c.totalSeconds || 0) + durationSeconds,
              lastStoppedAt: endIso,
              explicitStopAt: endIso,
              stoppedReason: 'break'
            };
            recordDevCardTimerIntent(c.id, {
              state: 'stopped',
              stoppedAt: endIso,
              updatedAtMs: endMs,
              reason: 'break'
            });
            pausedCardsToSave.push(pausedCard);
            return pausedCard;
          }
          return c;
        });

        if (newDevLogs.length > 0) {
          const allEntries = [...newDevLogs, ...devEntriesRef.current];
          devEntriesRef.current = allEntries;
          setDevEntries(allEntries);
          saveStoredGregDevEntries(allEntries);
        }
        pausedCardsToSave.forEach(card => {
          pendingDevCardMutationRef.current[card.id] = { atMs: Date.now(), card };
        });
        devCardsRef.current = updatedDevCards;
        setDevCards(updatedDevCards);
        saveStoredGregDevCards(updatedDevCards);
        pausedCardsToSave.forEach(card => {
          saveSingleDevProjectCardToFirestore(card);
        });
      }
    }
  };

  const handleUpdateActiveBreakNote = (note: string) => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) return;
    if (isStaffExemptFromClock(currentStaff)) return;

    const normalizedNote = (note || '').trim().slice(0, 500);
    const updatedShifts: TimeCardShift[] = [];

    const updatedCards = timeCards.map(s => {
      if (isShiftForStaff(s, currentStaff) && s.status === 'on_break') {
        const updatedBreaks = (s.breaks || []).map(b => {
          if (!b.endTime) {
            const nextBreak: TimeCardBreak = { ...b };
            if (normalizedNote) {
              nextBreak.note = normalizedNote;
            } else {
              delete nextBreak.note;
            }
            return nextBreak;
          }
          return b;
        });
        const updatedShift: TimeCardShift = {
          ...s,
          breaks: updatedBreaks
        };
        updatedShifts.push(updatedShift);
        return updatedShift;
      }
      return s;
    });

    if (updatedShifts.length === 0) return;

    setTimeCards(updatedCards);
    saveStoredTimeCards(updatedCards);
    updatedShifts.forEach(sh => {
      saveTimeCardToFirestore(sh).catch(err => console.warn('[Firestore] Active break note sync error:', err));
    });
  };

  const handleResumeFromBreak = () => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) return;
    if (isStaffExemptFromClock(currentStaff)) return;

    const myKey = getTimerKeyForStaff(currentStaff);
    const resumedJobNumbers: string[] = [];
    const resumedJobIds: string[] = [];

    // Find shift to get paused jobs
    const activeShift = timeCards.find(s => isShiftForStaff(s, currentStaff) && s.status === 'on_break');
    const pausedJobIds = activeShift?.pausedProjectJobIds || [];

    // Identify ONLY jobs paused for this returning staff member
    const isJobPausedForCurrentStaff = (j: Job) => {
      if (pausedJobIds.includes(j.id)) return true;
      return Boolean(getStaffPausedTimerOnJob(j, currentStaff));
    };

    jobs.filter(isJobPausedForCurrentStaff).forEach(j => {
      resumedJobNumbers.push(j.job_number);
      resumedJobIds.push(j.id);
    });

    if (resumedJobIds.length > 0) {
      const nowIso = new Date().toISOString();
      updateJobsState(
        prevJobs =>
          prevJobs.map(j => {
            if (!resumedJobIds.includes(j.id)) return j;
            const myPaused = getStaffPausedTimerOnJob(j, currentStaff);
            const taskToResume = myPaused?.task || `Drafting ${j.current_status}`;
            const taskIdToResume = myPaused?.delegatedTaskId;

            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            nextActiveMap[myKey] = {
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              startTime: nowIso,
              task: taskToResume,
              delegatedTaskId: taskIdToResume
            };
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              drafterKey: myKey,
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              state: 'running',
              startTime: nowIso,
              task: taskToResume,
              delegatedTaskId: taskIdToResume
            };
            recordJobTimerIntent(j.id, {
              state: 'running',
              drafterKey: myKey,
              active_timer_start: nowIso,
              active_timer_task: taskToResume,
              active_timer_drafter_id: currentStaff.id,
              active_timer_drafter_name: currentStaff.name,
              active_timer_delegated_task_id: taskIdToResume,
              updatedAtMs: Date.now()
            });

            const withTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              clearGlobalExplicitStop: true
            });

            return {
              ...withTimers,
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: 'Timer Resumed from Break',
                  performedBy: currentStaff.name,
                  timestamp: nowIso,
                  details: `Drafting timer on ${j.job_number} automatically resumed upon returning from break (${taskToResume}).`
                },
                ...j.audit_logs
              ]
            };
          }),
        resumedJobIds,
        { timerResumedForKeys: [myKey] }
      );
      setPausedJobsNotice({ jobNumbers: resumedJobNumbers, type: 'resumed' });
    }

    // Update timecard shift: close the open break and set status to clocked_in
    const resumedShifts: TimeCardShift[] = [];
    const updatedCards = timeCards.map(s => {
      if (isShiftForStaff(s, currentStaff) && s.status === 'on_break') {
        const closedBreaks = (s.breaks || []).map(b => {
          if (!b.endTime) {
            const endMs = Date.now();
            const startMs = new Date(b.startTime).getTime();
            return {
              ...b,
              endTime: new Date(endMs).toISOString(),
              durationSeconds: Math.max(0, Math.floor((endMs - startMs) / 1000))
            };
          }
          return b;
        });

        const updatedShift: TimeCardShift = {
          ...s,
          status: 'clocked_in' as const,
          breaks: closedBreaks,
          pausedProjectJobIds: []
        };
        resumedShifts.push(updatedShift);
        return updatedShift;
      }
      return s;
    });

    setTimeCards(updatedCards);
    saveStoredTimeCards(updatedCards);
    resumedShifts.forEach(sh => {
      saveTimeCardToFirestore(sh).catch(err => console.warn('[Firestore] Resume break sync error:', err));
    });

    // For Greg Hyatt: Automatically resume Dev Project Card timers that were paused by break
    if (isUserGregHyatt(currentStaff)) {
      const currentDevCards = devCardsRef.current;
      const pausedDevCards = currentDevCards.filter(c => c.isPausedByBreak);
      if (pausedDevCards.length > 0) {
        const nowIso = new Date().toISOString();
        const resumedCardsToSave: GregDevProjectCard[] = [];
        const updatedDevCards = currentDevCards.map(c => {
          if (c.isPausedByBreak) {
            const resumedCard: GregDevProjectCard = {
              ...c,
              isActive: true,
              isPausedByBreak: false,
              activeTimerStart: nowIso,
              lastStartedAt: nowIso,
              lastStoppedAt: undefined,
              explicitStopAt: undefined,
              stoppedReason: undefined
            };
            recordDevCardTimerIntent(c.id, {
              state: 'running',
              activeTimerStart: nowIso,
              updatedAtMs: Date.now(),
              projectType: c.projectType,
              currentNotes: c.currentNotes
            });
            resumedCardsToSave.push(resumedCard);
            return resumedCard;
          }
          return c;
        });
        resumedCardsToSave.forEach(card => {
          pendingDevCardMutationRef.current[card.id] = { atMs: Date.now(), card };
        });
        devCardsRef.current = updatedDevCards;
        setDevCards(updatedDevCards);
        saveStoredGregDevCards(updatedDevCards);
        resumedCardsToSave.forEach(card => {
          saveSingleDevProjectCardToFirestore(card);
        });
      }
    }
  };

  const handleClockOut = (notes?: string) => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) return;
    if (isStaffExemptFromClock(currentStaff)) return;

    const myKey = getTimerKeyForStaff(currentStaff);
    const stoppedJobNumbers: string[] = [];
    const stoppedJobIds: string[] = [];
    const stoppedDevProjects: string[] = [];

    const isTaskTimerForCurrentStaff = (t: DelegatedWorkItem) => {
      if (!t.activeTimerStart) return false;
      if (t.activeTimerDrafterName) {
        return doesSingleDrafterNameMatch(t.activeTimerDrafterName, currentStaff);
      }
      return doesSingleDrafterNameMatch(t.assignedTo, currentStaff);
    };

    // Helper to determine if an active or paused job timer (or delegated task timer) belongs strictly to this clocking-out staff
    const isJobTimerForCurrentStaff = (j: Job) => {
      const hasTaskTimer = (j.delegated_tasks || []).some(isTaskTimerForCurrentStaff);
      if (hasTaskTimer) return true;
      return Boolean(getStaffActiveTimerOnJob(j, currentStaff) || getStaffPausedTimerOnJob(j, currentStaff));
    };

    jobs.filter(isJobTimerForCurrentStaff).forEach(j => {
      stoppedJobNumbers.push(j.job_number);
      stoppedJobIds.push(j.id);
    });

    // Stop and save ONLY the current staff member's timer slot (never stop other drafters' timers on shared jobs)
    if (stoppedJobIds.length > 0) {
      const stopEndMs = Date.now();
      const stopEndIso = new Date(stopEndMs).toISOString();

      updateJobsState(
        prevJobs =>
          prevJobs.map(j => {
            if (!stoppedJobIds.includes(j.id)) return j;

            const myActiveTimer = getStaffActiveTimerOnJob(j, currentStaff);
            const myPausedTimer = getStaffPausedTimerOnJob(j, currentStaff);
            const newLogs: TimeLog[] = [];
            let durationSeconds = 0;
            const taskNote = myActiveTimer?.task || myPausedTimer?.task || `Drafting ${j.current_status}`;

            const effectiveClockOutRate = j.hourly_rate || 85;
            if (myActiveTimer?.startTime) {
              const startMs = new Date(myActiveTimer.startTime).getTime();
              durationSeconds = Math.max(1, Math.floor((stopEndMs - startMs) / 1000));
              newLogs.push({
                id: `tl-${stopEndMs}-${Math.random().toString(36).substr(2, 5)}`,
                drafterName: currentStaff.name,
                startTime: myActiveTimer.startTime,
                endTime: stopEndIso,
                durationSeconds,
                taskDescription: `${taskNote} (Shift End Auto-Stop)`,
                hourlyRate: effectiveClockOutRate,
                billableAmount: Math.round(((durationSeconds / 3600) * effectiveClockOutRate) * 100) / 100,
                delegatedTaskId: myActiveTimer.delegatedTaskId
              });
            }

            // Also stop any delegated task timers belonging to this staff member
            const updatedTasks = (j.delegated_tasks || []).map(t => {
              const isRevisionTask = t.status === 'Revision Requested' || Boolean(t.revisionRequested);
              if (!isTaskTimerForCurrentStaff(t)) return t;
              if (!isRevisionTask && (t.status === 'Completed' || t.status === 'Under Review' || Boolean(t.isReviewed) || Boolean(t.completedAt))) {
                return { ...t, activeTimerStart: undefined, activeTimerDrafterName: undefined };
              }
              const tStartMs = t.activeTimerStart ? new Date(t.activeTimerStart).getTime() : stopEndMs;
              const tElapsed = t.activeTimerStart ? Math.max(1, Math.floor((stopEndMs - tStartMs) / 1000)) : 0;
              // If job-level timer wasn't already tracking this task, record its time log too
              if (tElapsed > 0 && myActiveTimer?.delegatedTaskId !== t.id && !myActiveTimer?.startTime) {
                newLogs.push({
                  id: `tl-task-${stopEndMs}-${Math.random().toString(36).substr(2, 5)}`,
                  drafterName: currentStaff.name,
                  startTime: t.activeTimerStart || stopEndIso,
                  endTime: stopEndIso,
                  durationSeconds: tElapsed,
                  taskDescription: `Task: ${t.componentTitle} (Shift End Auto-Stop)`,
                  hourlyRate: effectiveClockOutRate,
                  billableAmount: Math.round(((tElapsed / 3600) * effectiveClockOutRate) * 100) / 100,
                  delegatedTaskId: t.id,
                  delegatedTaskTitle: t.componentTitle
                });
                durationSeconds += tElapsed;
              }
              return {
                ...t,
                status: isRevisionTask ? ('Revision Requested' as const) : (t.status === 'In Progress' ? ('Pending' as const) : t.status),
                activeTimerStart: undefined,
                activeTimerDrafterName: undefined,
                workedSeconds: (t.workedSeconds || 0) + tElapsed
              };
            });

            const updatedLogs = newLogs.length > 0 ? [...(j.time_logs || []), ...newLogs] : (j.time_logs || []);
            const totalSec = updatedLogs.reduce((s, l) => s + (l.durationSeconds || 0), 0);
            const totalMins = Math.round(totalSec / 60);
            const totalHours = Number((totalSec / 3600).toFixed(2));

            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);
            const nextStops = { ...(j.timer_explicit_stops || {}), [myKey]: stopEndIso };

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              drafterKey: myKey,
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              state: 'stopped',
              stoppedAt: stopEndIso
            };

            recordJobTimerIntent(j.id, {
              state: 'stopped',
              drafterKey: myKey,
              stoppedAt: stopEndIso,
              updatedAtMs: stopEndMs
            });

            const withTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: Object.keys(nextActiveMap).length === 0 ? stopEndIso : undefined
            });

            return {
              ...withTimers,
              hourly_rate: effectiveClockOutRate,
              delegated_tasks: updatedTasks,
              time_logs: updatedLogs,
              total_time_entries: updatedLogs.length,
              total_duration_minutes: totalMins,
              total_duration_hours: totalHours,
              audit_logs: [
                {
                  id: `a-${stopEndMs}-${Math.random().toString(36).substr(2, 5)}`,
                  action: 'Timer Stopped (Clock Out)',
                  performedBy: currentStaff.name,
                  timestamp: stopEndIso,
                  details: durationSeconds > 0
                    ? `Drafting timer on ${j.job_number} automatically stopped & finalized upon shift clock-out (${Math.max(1, Math.round(durationSeconds / 60))} mins logged).`
                    : `Drafting timer ended upon shift clock-out for "${taskNote}".`
                },
                ...j.audit_logs
              ]
            };
          }),
        stoppedJobIds,
        { timerClearedForKeys: [myKey] }
      );
    }

    // Finalize active timecard shift
    const endMs = Date.now();
    const closedShifts: TimeCardShift[] = [];
    const updatedCards = timeCards.map(s => {
      if (isShiftForStaff(s, currentStaff) && (s.status === 'clocked_in' || s.status === 'on_break')) {
        // Close open break if on break
        const finalBreaks = (s.breaks || []).map(b => {
          if (!b.endTime) {
            const bStartMs = new Date(b.startTime).getTime();
            return {
              ...b,
              endTime: new Date(endMs).toISOString(),
              durationSeconds: Math.max(0, Math.floor((endMs - bStartMs) / 1000))
            };
          }
          return b;
        });

        const totalBreakSec = finalBreaks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0);
        const shiftGrossSec = Math.max(0, Math.floor((endMs - new Date(s.clockInTime).getTime()) / 1000));
        const totalWorkSec = Math.max(0, shiftGrossSec - totalBreakSec);

        const finalizedShift: TimeCardShift = {
          ...s,
          clockOutTime: new Date(endMs).toISOString(),
          status: 'clocked_out' as const,
          breaks: finalBreaks,
          totalWorkSeconds: totalWorkSec,
          totalBreakSeconds: totalBreakSec,
          notes: notes || s.notes || 'Completed shift',
          pausedProjectJobIds: []
        };
        closedShifts.push(finalizedShift);
        return finalizedShift;
      }
      return s;
    });

    setTimeCards(updatedCards);
    saveStoredTimeCards(updatedCards);
    closedShifts.forEach(sh => {
      saveTimeCardToFirestore(sh).catch(err => console.warn('[Firestore] Clock-out sync error:', err));
    });

    // For Greg Hyatt: Stop and finalize ALL active or break-paused Dev Project Card timers upon clocking out
    if (isUserGregHyatt(currentStaff)) {
      const currentDevCards = devCardsRef.current;
      const newDevLogs: GregDevTimeEntry[] = [];
      const stoppedCardsToSave: GregDevProjectCard[] = [];
      const updatedDevCards = currentDevCards.map(c => {
        if (!c.isActive && !c.isPausedByBreak && !c.activeTimerStart) {
          return c;
        }
        let additionalSec = 0;
        if (c.isActive && c.activeTimerStart) {
          stoppedDevProjects.push(c.projectType);
          const startMs = new Date(c.activeTimerStart).getTime();
          const curEndMs = Date.now();
          additionalSec = Math.max(1, Math.floor((curEndMs - startMs) / 1000));
          const hours = additionalSec / 3600;
          const liveStaffForRate =
            staffListRef.current.find(s => s.id === currentStaff.id) ||
            staffListRef.current.find(s => s.email && currentStaff.email && s.email.toLowerCase().trim() === currentStaff.email.toLowerCase().trim()) ||
            currentStaff;
          const rate =
            typeof liveStaffForRate.hourlyRate === 'number' && Number.isFinite(liveStaffForRate.hourlyRate) && liveStaffForRate.hourlyRate >= 0
              ? liveStaffForRate.hourlyRate
              : typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) && currentStaff.hourlyRate >= 0
              ? currentStaff.hourlyRate
              : 150;
          const billableAmount = Number((hours * rate).toFixed(2));

          const log: GregDevTimeEntry = {
            id: `dev-entry-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            staffId: currentStaff.id,
            staffName: currentStaff.name,
            projectType: c.projectType,
            date: getLocalDateString(new Date()),
            startTime: c.activeTimerStart,
            endTime: new Date(curEndMs).toISOString(),
            durationSeconds: additionalSec,
            notes: `${c.currentNotes || c.projectType} (Shift Clock-Out Finalized)`,
            hourlyRate: rate,
            billableAmount,
            createdAt: new Date().toISOString()
          };
          newDevLogs.push(log);
          saveDevTimeEntryToFirestore(log);
        }

        const curEndMs = Date.now();
        const curEndIso = new Date(curEndMs).toISOString();
        const stoppedCard: GregDevProjectCard = {
          ...c,
          isActive: false,
          isPausedByBreak: false,
          activeTimerStart: undefined,
          todaySeconds: (c.todaySeconds || 0) + additionalSec,
          totalSeconds: (c.totalSeconds || 0) + additionalSec,
          lastStoppedAt: additionalSec > 0 ? curEndIso : c.lastStoppedAt,
          explicitStopAt: curEndIso,
          stoppedReason: 'clock_out'
        };
        recordDevCardTimerIntent(c.id, {
          state: 'stopped',
          stoppedAt: curEndIso,
          updatedAtMs: curEndMs,
          reason: 'clock_out'
        });
        stoppedCardsToSave.push(stoppedCard);
        return stoppedCard;
      });

      if (newDevLogs.length > 0) {
        const allEntries = [...newDevLogs, ...devEntriesRef.current];
        devEntriesRef.current = allEntries;
        setDevEntries(allEntries);
        saveStoredGregDevEntries(allEntries);
      }
      if (stoppedCardsToSave.length > 0) {
        stoppedCardsToSave.forEach(card => {
          pendingDevCardMutationRef.current[card.id] = { atMs: Date.now(), card };
        });
        devCardsRef.current = updatedDevCards;
        setDevCards(updatedDevCards);
        saveStoredGregDevCards(updatedDevCards);
        stoppedCardsToSave.forEach(card => {
          saveSingleDevProjectCardToFirestore(card);
        });
      }
    }

    // Broadcast remote sign-out to all OTHER active sessions/devices for this user (e.g., desktop left open)
    const originSessionId = getDeviceSessionId();
    triggerRemoteLogoutInFirestore(currentStaff.id, originSessionId, 'clock_out')
      .then((signalIso) => {
        if (authenticatedStaff?.id === currentStaff.id) {
          initialForceLogoutAtRef.current = signalIso;
        }
      })
      .catch(err => console.warn('[Auth] Remote logout broadcast notice:', err));

    setPausedJobsNotice({
      jobNumbers: stoppedJobNumbers,
      devProjects: stoppedDevProjects,
      remoteSignedOut: true,
      type: 'clock_out_stopped'
    });
  };

  // Sync manual edits or deletions from TimeCardModal directly to Firestore
  const handleSyncTimeCards = (updated: TimeCardShift[]) => {
    const prevCards = timeCards;
    setTimeCards(updated);
    saveStoredTimeCards(updated);

    // Sync added or edited shifts
    updated.forEach(shift => {
      const existing = prevCards.find(p => p.id === shift.id);
      if (!existing || JSON.stringify(existing) !== JSON.stringify(shift)) {
        saveTimeCardToFirestore(shift).catch(err => console.warn('[Firestore] Time card edit sync error:', err));
      }
    });

    // Sync deleted shifts
    prevCards.forEach(prevShift => {
      if (!updated.some(u => u.id === prevShift.id)) {
        deleteTimeCardFromFirestore(prevShift.id).catch(err => console.warn('[Firestore] Time card delete sync error:', err));
      }
    });
  };

  // Atomic single-card Greg Dev Project Card handlers
  // CRITICAL: Compute the updated card synchronously BEFORE setDevCards so React 18 batching
  // NEVER skips saveSingleDevProjectCardToFirestore!
  const handleStartDevCardTimer = (cardId: string, notesOverride?: string) => {
    // Cancel any pending notes debounce for this card so it cannot race with start
    if (devCardNotesDebounceMapRef.current[cardId]) {
      clearTimeout(devCardNotesDebounceMapRef.current[cardId]);
      delete devCardNotesDebounceMapRef.current[cardId];
    }

    const nowIso = new Date().toISOString();
    const prevCards = devCardsRef.current;
    let startedCard: GregDevProjectCard | null = null;

    const next = prevCards.map(c => {
      if (c.id !== cardId) return c;
      startedCard = {
        ...c,
        isActive: true,
        isPausedByBreak: false,
        activeTimerStart: nowIso,
        lastStartedAt: nowIso,
        lastStoppedAt: undefined,
        explicitStopAt: undefined,
        stoppedReason: undefined,
        currentNotes: notesOverride !== undefined ? notesOverride : c.currentNotes
      };
      return startedCard;
    });

    if (!startedCard) return;

    const confirmedStartedCard: GregDevProjectCard = startedCard;
    recordDevCardTimerIntent(cardId, {
      state: 'running',
      activeTimerStart: nowIso,
      updatedAtMs: Date.now(),
      projectType: confirmedStartedCard.projectType,
      currentNotes: confirmedStartedCard.currentNotes
    });

    pendingDevCardMutationRef.current[cardId] = { atMs: Date.now(), card: confirmedStartedCard };
    devCardsRef.current = next;
    setDevCards(next);
    saveStoredGregDevCards(next);
    saveSingleDevProjectCardToFirestore(confirmedStartedCard);

    if (authenticatedStaff?.id) {
      updateStaffPresenceInFirestore(authenticatedStaff.id, true).catch(() => {});
    }
  };

  const handleStopDevCardTimer = (cardId: string, notesOverride?: string, activeShiftId?: string): number => {
    if (devCardNotesDebounceMapRef.current[cardId]) {
      clearTimeout(devCardNotesDebounceMapRef.current[cardId]);
      delete devCardNotesDebounceMapRef.current[cardId];
    }

    const prevCards = devCardsRef.current;
    const currentCard = prevCards.find(c => c.id === cardId);
    if (!currentCard || (!currentCard.isActive && !currentCard.activeTimerStart)) return 0;

    const endMs = Date.now();
    const startMs = currentCard.activeTimerStart ? new Date(currentCard.activeTimerStart).getTime() : NaN;
    const hasValidStart = !isNaN(startMs);
    const noteToLog = (notesOverride !== undefined ? notesOverride : currentCard.currentNotes)?.trim() || `Dev session on ${currentCard.projectType}`;

    let durationSeconds = 0;
    let updatedEntries = devEntriesRef.current;

    if (hasValidStart && currentCard.activeTimerStart) {
      durationSeconds = Math.max(1, Math.floor((endMs - startMs) / 1000));
      const hours = durationSeconds / 3600;
      const liveStaffForRate =
        staffListRef.current.find(s => s.id === currentStaff.id) ||
        staffListRef.current.find(s => s.email && currentStaff.email && s.email.toLowerCase().trim() === currentStaff.email.toLowerCase().trim()) ||
        currentStaff;
      const rate =
        typeof liveStaffForRate.hourlyRate === 'number' && Number.isFinite(liveStaffForRate.hourlyRate) && liveStaffForRate.hourlyRate >= 0
          ? liveStaffForRate.hourlyRate
          : typeof currentStaff.hourlyRate === 'number' && Number.isFinite(currentStaff.hourlyRate) && currentStaff.hourlyRate >= 0
          ? currentStaff.hourlyRate
          : 150;
      const billableAmount = Number((hours * rate).toFixed(2));
      const todayStr = getLocalDateString(new Date(endMs));

      const newEntry: GregDevTimeEntry = {
        id: `dev-entry-${endMs}-${Math.random().toString(36).substr(2, 4)}`,
        staffId: currentStaff.id,
        staffName: currentStaff.name,
        projectType: currentCard.projectType,
        date: todayStr,
        startTime: currentCard.activeTimerStart,
        endTime: new Date(endMs).toISOString(),
        durationSeconds,
        notes: noteToLog,
        hourlyRate: rate,
        billableAmount,
        shiftId: activeShiftId,
        createdAt: new Date(endMs).toISOString()
      };

      updatedEntries = [newEntry, ...devEntriesRef.current];
      devEntriesRef.current = updatedEntries;
      setDevEntries(updatedEntries);
      saveStoredGregDevEntries(updatedEntries);
      saveDevTimeEntryToFirestore(newEntry);
    }

    const todayStr = getLocalDateString(new Date(endMs));
    const endIso = new Date(endMs).toISOString();
    let stoppedCard: GregDevProjectCard | null = null;
    const next = prevCards.map(c => {
      if (c.id !== cardId) return c;
      const normType = (c.projectType || '').trim().toLowerCase();
      const cardTodaySec = updatedEntries
        .filter(e => (e.projectType || '').trim().toLowerCase() === normType && (e.date === todayStr || (e.startTime && getLocalDateString(new Date(e.startTime)) === todayStr)))
        .reduce((sum, e) => sum + (e.durationSeconds || 0), 0);
      const cardTotalSec = updatedEntries
        .filter(e => (e.projectType || '').trim().toLowerCase() === normType)
        .reduce((sum, e) => sum + (e.durationSeconds || 0), 0);
      stoppedCard = {
        ...c,
        isActive: false,
        isPausedByBreak: false,
        activeTimerStart: undefined,
        todaySeconds: cardTodaySec,
        totalSeconds: Math.max(c.totalSeconds || 0, cardTotalSec),
        lastStoppedAt: endIso,
        explicitStopAt: endIso,
        stoppedReason: 'user_stop',
        currentNotes: noteToLog
      };
      return stoppedCard;
    });

    if (stoppedCard) {
      recordDevCardTimerIntent(cardId, {
        state: 'stopped',
        stoppedAt: endIso,
        updatedAtMs: endMs,
        reason: 'user_stop'
      });
      pendingDevCardMutationRef.current[cardId] = { atMs: Date.now(), card: stoppedCard };
      devCardsRef.current = next;
      setDevCards(next);
      saveStoredGregDevCards(next);
      saveSingleDevProjectCardToFirestore(stoppedCard);
    }

    if (authenticatedStaff?.id) {
      updateStaffPresenceInFirestore(authenticatedStaff.id, true).catch(() => {});
    }

    return durationSeconds;
  };

  const handleUpdateDevCardNotes = (cardId: string, notes: string) => {
    // Functional local update ONLY touches currentNotes — NEVER touches isActive / activeTimerStart
    setDevCards(prev => {
      const next = prev.map(c => (c.id === cardId ? { ...c, currentNotes: notes } : c));
      devCardsRef.current = next;
      saveStoredGregDevCards(next);
      return next;
    });

    if (devCardNotesDebounceMapRef.current[cardId]) {
      clearTimeout(devCardNotesDebounceMapRef.current[cardId]);
    }
    devCardNotesDebounceMapRef.current[cardId] = setTimeout(() => {
      delete devCardNotesDebounceMapRef.current[cardId];
      // Merge ONLY current_notes in Firestore so typing or blurring can NEVER stop a running timer
      updateDevCardNotesInFirestore(cardId, notes);
    }, 500);
  };

  const handleAddDevCard = (newCard: GregDevProjectCard) => {
    const prevCards = devCardsRef.current;
    const normNewType = (newCard.projectType || '').trim().toLowerCase();
    if (prevCards.some(c => c.id === newCard.id || (c.projectType || '').trim().toLowerCase() === normNewType)) {
      return;
    }
    const next = [...prevCards, newCard];
    pendingDevCardMutationRef.current[newCard.id] = { atMs: Date.now(), card: newCard };
    devCardsRef.current = next;
    setDevCards(next);
    saveStoredGregDevCards(next);
    saveSingleDevProjectCardToFirestore(newCard);
  };

  const handleDismissDevCard = (cardId: string) => {
    if (devCardNotesDebounceMapRef.current[cardId]) {
      clearTimeout(devCardNotesDebounceMapRef.current[cardId]);
      delete devCardNotesDebounceMapRef.current[cardId];
    }
    clearDevCardTimerIntent(cardId);
    const next = devCardsRef.current.filter(c => c.id !== cardId);
    devCardsRef.current = next;
    setDevCards(next);
    saveStoredGregDevCards(next);
    deleteDevProjectCardFromFirestore(cardId).catch(err => console.warn('[Firestore] Dev card delete error:', err));
  };

  // Fallback bulk sync handler for any legacy callers (writes only changed cards)
  const handleSyncDevCards = (updated: GregDevProjectCard[]) => {
    const prevCards = devCardsRef.current;
    devCardsRef.current = updated;
    setDevCards(updated);
    saveStoredGregDevCards(updated);

    const removedIds = prevCards
      .filter(p => !updated.some(u => u.id === p.id))
      .map(p => p.id);
    removedIds.forEach(cardId => {
      deleteDevProjectCardFromFirestore(cardId).catch(err => console.warn('[Firestore] Dev card delete error:', err));
    });

    const changedCards = updated.filter(u => {
      const p = prevCards.find(c => c.id === u.id);
      if (!p) return true;
      return JSON.stringify(p) !== JSON.stringify(u);
    });

    if (devCardsCloudDebounceRef.current) {
      clearTimeout(devCardsCloudDebounceRef.current);
      devCardsCloudDebounceRef.current = null;
    }

    if (changedCards.length > 0) {
      saveDevProjectCardsToFirestore(changedCards).catch(err => console.warn('Firestore dev card save error:', err));
    }
  };

  // Sync Greg Dev Time Entries (adds, edits, deletions) directly to Firestore
  const handleSyncDevEntries = (updated: GregDevTimeEntry[]) => {
    const prevEntries = devEntries;
    setDevEntries(updated);
    saveStoredGregDevEntries(updated);

    updated.forEach(entry => {
      const existing = prevEntries.find(p => p.id === entry.id);
      if (!existing || JSON.stringify(existing) !== JSON.stringify(entry)) {
        saveDevTimeEntryToFirestore(entry).catch(err => console.warn('[Firestore] Dev entry save error:', err));
      }
    });

    prevEntries.forEach(prevEntry => {
      if (!updated.some(u => u.id === prevEntry.id)) {
        deleteDevTimeEntryFromFirestore(prevEntry.id).catch(err => console.warn('[Firestore] Dev entry delete error:', err));
      }
    });
  };

  // Staff Management handlers
  const handleAddStaff = async (newStaff: StaffUser): Promise<void> => {
    const nowMs = Date.now();
    const { hourly_rate: _discardLegacyRate, ...restNewStaff } = newStaff as StaffUser & { hourly_rate?: unknown };
    const safeRate =
      typeof restNewStaff.hourlyRate === 'number' && Number.isFinite(restNewStaff.hourlyRate) && restNewStaff.hourlyRate >= 0
        ? Math.round(restNewStaff.hourlyRate * 100) / 100
        : 0;
    const cleanStaff: StaffUser = {
      ...restNewStaff,
      email: (restNewStaff.email || '').trim().toLowerCase(),
      name: (restNewStaff.name || '').trim(),
      hourlyRate: safeRate,
      hourlyRateUpdatedAt: nowMs
    };
    removeDeletedStaffId({ id: cleanStaff.id, email: cleanStaff.email });
    pendingStaffMutationRef.current[cleanStaff.id] = { atMs: nowMs, staff: cleanStaff, settled: false };

    setStaffList(prev => {
      const exists = prev.some(s => s.id === cleanStaff.id);
      const updated = exists
        ? prev.map(s => (s.id === cleanStaff.id ? { ...s, ...cleanStaff } : s))
        : [...prev, cleanStaff];
      staffListRef.current = updated;
      saveStoredStaff(updated);
      return updated;
    });

    try {
      await saveStaffToFirestore(cleanStaff, { expectedHourlyRate: cleanStaff.hourlyRate, rateChanged: true });
      if (pendingStaffMutationRef.current[cleanStaff.id]?.atMs === nowMs) {
        pendingStaffMutationRef.current[cleanStaff.id].settled = true;
      }
    } catch (err) {
      delete pendingStaffMutationRef.current[cleanStaff.id];
      console.error('[Firestore] Error saving staff:', err);
      throw err;
    }
  };

  const handleUpdateStaff = async (updatedStaff: StaffUser): Promise<void> => {
    const { hourly_rate: _discardLegacyRate, ...cleanIncoming } = updatedStaff as StaffUser & { hourly_rate?: unknown };
    const normalizedEmail = (cleanIncoming.email || '').trim().toLowerCase();
    const normalizedName = (cleanIncoming.name || '').trim().toLowerCase();
    const rawRate = cleanIncoming.hourlyRate;
    const cleanHourlyRate =
      typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0
        ? Math.round(rawRate * 100) / 100
        : typeof rawRate === 'string' && String(rawRate).trim() !== '' && Number.isFinite(Number(rawRate)) && Number(rawRate) >= 0
        ? Math.round(Number(rawRate) * 100) / 100
        : undefined;
    const prevList = staffListRef.current;
    const nowMs = Date.now();

    // Match exact document ID first, plus any duplicate doc sharing the exact same authUid,
    // non-empty email, or exact full name (without conflicting distinct email) so stale
    // duplicate docs in Firestore can never revert hourly rate or permission changes.
    const docsToPersist: Array<{ doc: StaffUser; rateChanged: boolean; expectedRate?: number }> = [];
    let matchedPrimary = false;

    const nextList = prevList.map(s => {
      const sEmail = (s.email || '').trim().toLowerCase();
      const sName = (s.name || '').trim().toLowerCase();
      const idMatch = s.id === cleanIncoming.id;
      const uidMatch = Boolean(cleanIncoming.authUid) && Boolean(s.authUid) && s.authUid === cleanIncoming.authUid;
      const emailMatch = Boolean(normalizedEmail) && Boolean(sEmail) && sEmail === normalizedEmail;
      const nameDuplicateMatch =
        Boolean(normalizedName) &&
        sName === normalizedName &&
        (!sEmail || !normalizedEmail || sEmail === normalizedEmail);

      if (idMatch || uidMatch || emailMatch || nameDuplicateMatch) {
        if (idMatch) matchedPrimary = true;
        const { hourly_rate: _discardExistingLegacy, ...cleanExisting } = s as StaffUser & { hourly_rate?: unknown };
        const nextRate = cleanHourlyRate !== undefined ? cleanHourlyRate : cleanExisting.hourlyRate;
        const prevRate = typeof cleanExisting.hourlyRate === 'number' && Number.isFinite(cleanExisting.hourlyRate) ? cleanExisting.hourlyRate : undefined;
        const rateChanged = nextRate !== undefined && (prevRate !== nextRate || !cleanExisting.hourlyRateUpdatedAt);
        const nextRateUpdatedAt = rateChanged
          ? Math.max(nowMs, (cleanExisting.hourlyRateUpdatedAt || 0) + 1)
          : cleanExisting.hourlyRateUpdatedAt;

        const mergedRecord: StaffUser = {
          ...cleanExisting,
          ...cleanIncoming,
          id: cleanExisting.id,
          email: normalizedEmail || cleanExisting.email,
          ...(nextRate !== undefined ? { hourlyRate: nextRate } : {}),
          ...(nextRateUpdatedAt !== undefined ? { hourlyRateUpdatedAt: nextRateUpdatedAt } : {}),
          // Never drop live account/session metadata during a profile or permission edit
          authUid: cleanIncoming.authUid || cleanExisting.authUid,
          emailVerified: cleanIncoming.emailVerified ?? cleanExisting.emailVerified,
          isOnline: cleanIncoming.isOnline ?? cleanExisting.isOnline,
          lastSeenAt: cleanIncoming.lastSeenAt || cleanExisting.lastSeenAt,
          lastLoginAt: cleanIncoming.lastLoginAt || cleanExisting.lastLoginAt,
          forceLogoutAt: cleanIncoming.forceLogoutAt || cleanExisting.forceLogoutAt,
          joinedDate: cleanIncoming.joinedDate || cleanExisting.joinedDate
        };
        docsToPersist.push({
          doc: mergedRecord,
          rateChanged,
          expectedRate: nextRate
        });
        return mergedRecord;
      }
      return s;
    });

    if (!matchedPrimary) {
      const fallbackRecord: StaffUser = {
        ...cleanIncoming,
        email: normalizedEmail || cleanIncoming.email,
        ...(cleanHourlyRate !== undefined ? { hourlyRate: cleanHourlyRate, hourlyRateUpdatedAt: nowMs } : {})
      };
      docsToPersist.push({
        doc: fallbackRecord,
        rateChanged: cleanHourlyRate !== undefined,
        expectedRate: cleanHourlyRate
      });
      if (!nextList.some(s => s.id === fallbackRecord.id)) {
        nextList.push(fallbackRecord);
      }
    }

    docsToPersist.forEach(({ doc: docItem }) => {
      removeDeletedStaffId({ id: docItem.id, email: docItem.email });
      pendingStaffMutationRef.current[docItem.id] = { atMs: nowMs, staff: docItem, settled: false };
    });

    const primaryUpdated = (docsToPersist.find(d => d.doc.id === cleanIncoming.id) || docsToPersist[0]).doc;

    staffListRef.current = nextList;
    setStaffList(nextList);
    saveStoredStaff(nextList);

    const matchesProfile = (target: StaffUser | null) => {
      if (!target) return false;
      return (
        target.id === primaryUpdated.id ||
        (Boolean(target.email) && Boolean(primaryUpdated.email) && target.email.trim().toLowerCase() === primaryUpdated.email.trim().toLowerCase()) ||
        target.name.trim().toLowerCase() === primaryUpdated.name.trim().toLowerCase()
      );
    };

    if (matchesProfile(currentStaff)) {
      setCurrentStaff(prev => ({ ...prev, ...primaryUpdated }));
      saveStoredActiveStaffId(primaryUpdated.id);
    }

    if (matchesProfile(authenticatedStaffRef.current)) {
      setAuthenticatedStaff(prev => (prev ? { ...prev, ...primaryUpdated } : prev));
    }

    try {
      await Promise.all(
        docsToPersist.map(({ doc: docItem, rateChanged, expectedRate }) =>
          saveStaffToFirestore(docItem, { expectedHourlyRate: expectedRate, rateChanged })
        )
      );
      docsToPersist.forEach(({ doc: docItem }) => {
        if (pendingStaffMutationRef.current[docItem.id]?.atMs === nowMs) {
          pendingStaffMutationRef.current[docItem.id].settled = true;
        }
      });
    } catch (err) {
      docsToPersist.forEach(({ doc: docItem }) => {
        delete pendingStaffMutationRef.current[docItem.id];
      });
      console.error('[Firestore] Error updating staff:', err);
      throw err;
    }
  };

  // Targeted non-rate field update (for permission matrix toggles, status toggles, etc.)
  // Never sends hourlyRate so unrelated toggles can never touch or overwrite a saved rate.
  const handlePatchStaffFields = async (staffId: string, fields: Partial<StaffUser>): Promise<void> => {
    const {
      hourlyRate: _ignoreRate,
      hourlyRateUpdatedAt: _ignoreRateTs,
      ...safeFields
    } = fields;
    const prevList = staffListRef.current;
    const target = prevList.find(s => s.id === staffId);
    if (!target) return;

    const nowMs = Date.now();
    const mergedTarget: StaffUser = { ...target, ...safeFields, id: target.id };
    pendingStaffMutationRef.current[target.id] = { atMs: nowMs, staff: mergedTarget, settled: false };

    const nextList = prevList.map(s => (s.id === target.id ? mergedTarget : s));
    staffListRef.current = nextList;
    setStaffList(nextList);
    saveStoredStaff(nextList);

    if (currentStaff.id === target.id) {
      setCurrentStaff(prev => ({ ...prev, ...safeFields }));
    }
    if (authenticatedStaffRef.current?.id === target.id) {
      setAuthenticatedStaff(prev => (prev ? { ...prev, ...safeFields } : prev));
    }

    try {
      await updateStaffFieldsInFirestore(target.id, safeFields as Record<string, any>, { throwOnError: true });
      if (pendingStaffMutationRef.current[target.id]?.atMs === nowMs) {
        pendingStaffMutationRef.current[target.id].settled = true;
      }
    } catch (err) {
      delete pendingStaffMutationRef.current[target.id];
      console.error('[Firestore] Error patching staff fields:', err);
      throw err;
    }
  };

  const handleSelectStaff = (staff: StaffUser) => {
    // Only authorized leadership (Greg, Kyle, Jason, Drew) can switch into other drafters' accounts
    const realViewer = authenticatedStaff || currentStaff;
    if (staff.id !== realViewer.id && !canSwitchStaffAccounts(realViewer)) {
      return;
    }
    const layoutPref = staff.preferredLayout || getStoredPreferredLayout(staff.id || staff.email);
    const staffWithPref = { ...staff, preferredLayout: layoutPref };
    setCurrentStaff(staffWithPref);
    saveStoredActiveStaffId(staff.id);
  };

  const handleUpdatePreferredLayout = (staffId: string, layout: 'board' | 'grid' | 'list' | 'table') => {
    saveStoredPreferredLayout(staffId, layout, currentStaff.email);

    setCurrentStaff(prev => {
      const isMatch = prev.id === staffId ||
        (prev.email && prev.email.toLowerCase() === staffId.toLowerCase()) ||
        prev.name.toLowerCase() === staffId.toLowerCase();
      if (isMatch) {
        const updated = { ...prev, preferredLayout: layout };
        updateStaffFieldsInFirestore(prev.id, { preferredLayout: layout }).catch(err => console.warn('[Firestore] Error saving layout pref:', err));
        return updated;
      }
      return prev;
    });

    setStaffList(prevList => {
      const updatedList = prevList.map(s => {
        const isMatch = s.id === staffId ||
          (s.email && s.email.toLowerCase() === staffId.toLowerCase()) ||
          s.name.toLowerCase() === staffId.toLowerCase();
        if (isMatch) {
          const updated = { ...s, preferredLayout: layout };
          updateStaffFieldsInFirestore(s.id, { preferredLayout: layout }).catch(err => console.warn('[Firestore] Error saving layout pref:', err));
          return updated;
        }
        return s;
      });
      staffListRef.current = updatedList;
      saveStoredStaff(updatedList);
      return updatedList;
    });
  };

  const handleDeleteStaff = (staffId: string) => {
    const target = staffList.find(s => s.id === staffId);
    // Only record locally if deleting a hardcoded core default so it doesn't locally re-seed;
    // for all other accounts, deleting from Firestore is authoritative and allows clean re-creation later!
    const isCoreDefault = STAFF_USERS.some(c => c.id === staffId);
    if (isCoreDefault) {
      if (target) {
        addDeletedStaffId({ id: target.id, email: target.email, name: target.name });
      } else {
        addDeletedStaffId(staffId);
      }
    }
    const updated = staffList.filter(s => s.id !== staffId);
    staffListRef.current = updated;
    setStaffList(updated);
    saveStoredStaff(updated);
    if (currentStaff.id === staffId && updated.length > 0) {
      setCurrentStaff(updated[0]);
      saveStoredActiveStaffId(updated[0].id);
    }
    deleteStaffFromFirestore(staffId).catch(err => console.warn('[Firestore] Error deleting staff:', err));
  };

  const handleResetStaff = () => {
    const prevById = new Map<string, StaffUser>(staffListRef.current.map(s => [s.id, s] as [string, StaffUser]));
    const resetBase = resetStoredStaff();
    // Preserve any existing custom hourly rates when resetting default role permissions
    const reset = resetBase.map(baseStaff => {
      const prev = prevById.get(baseStaff.id);
      if (prev && typeof prev.hourlyRate === 'number' && Number.isFinite(prev.hourlyRate) && prev.hourlyRate >= 0) {
        return {
          ...baseStaff,
          hourlyRate: prev.hourlyRate,
          ...(prev.hourlyRateUpdatedAt ? { hourlyRateUpdatedAt: prev.hourlyRateUpdatedAt } : {})
        };
      }
      return baseStaff;
    });
    staffListRef.current = reset;
    saveStoredStaff(reset);
    setStaffList(reset);
    const matching = reset.find(s => s.id === currentStaff.id) || reset[0];
    setCurrentStaff(matching);
    saveStoredActiveStaffId(matching.id);
  };

  // Chat message handlers
  const handleSendChatMessage = (
    text: string,
    mentions?: string[],
    referencedJobNumbers?: string[],
    replyToId?: string
  ) => {
    const replyTarget = replyToId ? chatMessages.find(m => m.id === replyToId) : undefined;
    const liveJobs = jobsRef.current;

    // Collect all referenced jobs from explicit mentions, text scanning (e.g. M26-314 or #M26-314),
    // and ancestor messages in the same reply thread so Q&A threads stay linked to the job.
    const detectedJobNumberSet = new Set<string>(referencedJobNumbers || []);

    // Scan message text against all known jobs (case-insensitive, with or without leading #)
    liveJobs.forEach(j => {
      const cleanNum = (j.job_number || '').replace(/^#/, '').trim();
      if (!cleanNum) return;
      const escaped = cleanNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^A-Za-z0-9])#?${escaped}(?![A-Za-z0-9])`, 'i').test(text)) {
        detectedJobNumberSet.add(j.job_number);
      }
    });

    // Inherit job reference(s) from parent reply chain if replying to a job-tagged thread
    if (replyTarget) {
      const byId = new Map<string, ChatMessage>(chatMessages.map(m => [m.id, m]));
      const visited = new Set<string>();
      let cursor: ChatMessage | undefined = replyTarget;
      while (cursor && !visited.has(cursor.id)) {
        visited.add(cursor.id);
        (cursor.referencedJobNumbers || []).forEach(rjn => detectedJobNumberSet.add(rjn));
        cursor = cursor.replyToId ? byId.get(cursor.replyToId) : undefined;
      }
    }

    const lookupRoster = staffList.length > 0 ? staffList : STAFF_USERS;
    // Defensively resolve ALL tagged staff from BOTH the message text AND explicit mentions list
    const resolvedMentionedStaff = extractMentionedStaff(text, lookupRoster, mentions);
    const finalMentions = resolvedMentionedStaff.map(s => s.name);

    const finalReferencedJobNumbers = Array.from(detectedJobNumberSet);
    const nowIso = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: currentStaff.id,
      ...(authUser?.uid ? { senderAuthUid: authUser.uid } : currentStaff.authUid ? { senderAuthUid: currentStaff.authUid } : {}),
      senderName: currentStaff.name,
      senderRole: currentStaff.title || '',
      text,
      timestamp: nowIso,
      ...(finalMentions.length > 0 ? { mentions: finalMentions } : {}),
      ...(finalReferencedJobNumbers.length > 0 ? { referencedJobNumbers: finalReferencedJobNumbers } : {}),
      ...(replyToId ? { replyToId } : {}),
      ...(replyTarget
        ? {
            replyToMessage: {
              id: replyTarget.id,
              senderName: replyTarget.senderName,
              text: (replyTarget.text || '').slice(0, 80)
            }
          }
        : {}),
      readByStaffIds: [currentStaff.id],
      hiddenByStaffIds: [],
      channelId: 'general'
    };

    // Guard against snapshot race conditions & refreshes until Firestore confirms the write
    const sendNow = Date.now();
    pendingChatSendRef.current[newMsg.id] = {
      atMs: sendNow,
      message: newMsg,
      retryCount: 0,
      lastRetryAtMs: sendNow
    };
    saveStoredPendingChatOutbox(pendingChatSendRef.current);
    setSyncingChatMessageIds(prev => (prev.includes(newMsg.id) ? prev : [...prev, newMsg.id]));

    setChatMessages(prev => {
      if (prev.some(m => m.id === newMsg.id)) return prev;
      const updated = [...prev, newMsg];
      saveStoredChatMessages(updated);
      return updated;
    });
    saveChatMessageToFirestore(newMsg)
      .then(() => {
        setSyncingChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
        setFailedChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
      })
      .catch(err => {
        console.warn('[Firestore] Error saving chat message:', err);
        const pendingEntry = pendingChatSendRef.current[newMsg.id];
        if (pendingEntry) {
          pendingEntry.failed = true;
        }
        setSyncingChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
        setFailedChatMessageIds(prev => (prev.includes(newMsg.id) ? prev : [...prev, newMsg.id]));
      });

    // Cross-post job-referenced Studio Chat messages into each referenced job's "Messages & Notes"
    if (finalReferencedJobNumbers.length > 0 && liveJobs.length > 0) {
      const matchedJobs = liveJobs.filter(j => {
        const cleanJ = (j.job_number || '').replace(/^#/, '').trim().toLowerCase();
        return finalReferencedJobNumbers.some(rjn => rjn.replace(/^#/, '').trim().toLowerCase() === cleanJ);
      });

      if (matchedJobs.length > 0) {
        const matchedJobIds = matchedJobs.map(j => j.id);
        const syncedCommentId = `c-chat-${newMsg.id}`;
        const replyPrefix = replyTarget ? ` (replying to ${replyTarget.senderName})` : '';
        const syncedComment: JobComment = {
          id: syncedCommentId,
          author: currentStaff.name,
          authorId: currentStaff.id,
          role: 'drafter',
          text: `[Studio Chat${replyPrefix}] ${text}`,
          timestamp: nowIso,
          ...(finalMentions.length > 0 ? { taggedStaff: finalMentions } : {}),
          isJobNote: true
        };

        matchedJobIds.forEach(jid => recordPendingCommentMutation(jid, syncedComment));

        updateJobsState(
          prevJobs =>
            prevJobs.map(j => {
              if (!matchedJobIds.includes(j.id)) return j;
              const existingComments = j.comments || [];
              if (existingComments.some(c => c.id === syncedCommentId)) return j;
              return {
                ...j,
                comments: [...existingComments, syncedComment]
              };
            }),
          matchedJobIds
        );
      }
    }

    // Dispatch real-time Firestore notifications to EVERY tagged drafter + reply target (deduplicated)
    const chatNotificationsToDispatch: AppNotification[] = [];
    const notifiedStaffIds = new Set<string>();
    const baseTs = Date.now();
    const previewSnippet = `"${text.slice(0, 140)}${text.length > 140 ? '...' : ''}"`;
    const planLabel = finalReferencedJobNumbers.length > 0
      ? ` (${finalReferencedJobNumbers.slice(0, 2).join(', ')})`
      : '';

    resolvedMentionedStaff.forEach((targetStaff, idx) => {
      const isSelf =
        targetStaff.id === currentStaff.id ||
        (targetStaff.email && currentStaff.email && targetStaff.email.toLowerCase().trim() === currentStaff.email.toLowerCase().trim());
      if (isSelf || notifiedStaffIds.has(targetStaff.id)) return;
      notifiedStaffIds.add(targetStaff.id);

      chatNotificationsToDispatch.push({
        id: `notif-chat-${baseTs}-${idx}-${targetStaff.id}`,
        recipientName: targetStaff.name,
        recipientEmail: targetStaff.email || '',
        title: `💬 ${currentStaff.name} tagged you in Studio Chat${planLabel}`,
        message: previewSnippet,
        timestamp: nowIso,
        read: false,
        type: 'tag_mention',
        senderName: currentStaff.name
      });
    });

    // If replying to someone else's message and they were not already notified via @mention, notify them
    if (replyTarget && replyTarget.senderId !== currentStaff.id) {
      const replyTargetStaff = lookupRoster.find(
        s => s.id === replyTarget.senderId || s.name.toLowerCase() === (replyTarget.senderName || '').toLowerCase()
      );
      const replyTargetId = replyTargetStaff?.id || replyTarget.senderId;
      const isSelfReply =
        replyTargetId === currentStaff.id ||
        (replyTargetStaff?.email && currentStaff.email && replyTargetStaff.email.toLowerCase().trim() === currentStaff.email.toLowerCase().trim());

      if (!isSelfReply && !notifiedStaffIds.has(replyTargetId)) {
        notifiedStaffIds.add(replyTargetId);
        chatNotificationsToDispatch.push({
          id: `notif-reply-${baseTs}-${replyTargetId}`,
          recipientName: replyTargetStaff?.name || replyTarget.senderName,
          recipientEmail: replyTargetStaff?.email || '',
          title: `↩️ ${currentStaff.name} replied to your message in Studio Chat${planLabel}`,
          message: previewSnippet,
          timestamp: nowIso,
          read: false,
          type: 'tag_reply',
          senderName: currentStaff.name
        });
      }
    }

    if (chatNotificationsToDispatch.length > 0) {
      handleDispatchNotifications(chatNotificationsToDispatch);
    }
  };

  // Hide messages for the real authenticated staff user ONLY (never deletes shared history and never mutates another drafter's view during account inspection)
  const handleHideChatMessagesForMe = (messageIds: string[], options?: { skipOwnMessages?: boolean }) => {
    if (!messageIds || messageIds.length === 0) return;
    const actualActor = authenticatedStaff || currentStaff;
    const now = Date.now();
    const filteredIds = options?.skipOwnMessages
      ? messageIds.filter(id => {
          const msg = chatMessages.find(m => m.id === id);
          if (!msg) return true;
          const isOwn =
            msg.senderId === actualActor.id ||
            Boolean(msg.senderAuthUid && actualActor.authUid && msg.senderAuthUid === actualActor.authUid) ||
            (msg.senderName || '').trim().toLowerCase() === (actualActor.name || '').trim().toLowerCase();
          return !isOwn;
        })
      : messageIds;
    if (filteredIds.length === 0) return;

    const idSet = new Set(filteredIds);
    filteredIds.forEach(id => {
      pendingChatHideRef.current[id] = { atMs: now, staffId: actualActor.id, mode: 'hide' };
    });

    setChatMessages(prev => {
      const updated = prev.map(m => {
        if (!idSet.has(m.id)) return m;
        const existing = m.hiddenByStaffIds || [];
        if (existing.includes(actualActor.id)) return m;
        return { ...m, hiddenByStaffIds: [...existing, actualActor.id] };
      });
      saveStoredChatMessages(updated);
      return updated;
    });

    hideChatMessagesForStaffInFirestore(filteredIds, actualActor.id).catch(err =>
      console.warn('[Firestore] Error hiding chat messages for staff:', err)
    );
  };

  // Restore previously hidden messages for the currently viewed staff user so nothing is ever permanently lost
  const handleRestoreHiddenChatMessages = (messageIds?: string[]) => {
    const targetStaffId = currentStaff.id;
    const targetIds =
      messageIds && messageIds.length > 0
        ? messageIds
        : chatMessages
            .filter(m => Array.isArray(m.hiddenByStaffIds) && m.hiddenByStaffIds.includes(targetStaffId))
            .map(m => m.id);
    if (targetIds.length === 0) return;

    const now = Date.now();
    const idSet = new Set(targetIds);
    targetIds.forEach(id => {
      pendingChatHideRef.current[id] = { atMs: now, staffId: targetStaffId, mode: 'unhide' };
    });

    setChatMessages(prev => {
      const updated = prev.map(m => {
        if (!idSet.has(m.id)) return m;
        return {
          ...m,
          hiddenByStaffIds: (m.hiddenByStaffIds || []).filter(id => id !== targetStaffId)
        };
      });
      saveStoredChatMessages(updated);
      return updated;
    });

    unhideChatMessagesForStaffInFirestore(targetIds, targetStaffId).catch(err =>
      console.warn('[Firestore] Error restoring hidden chat messages:', err)
    );
  };

  const handleRetrySendChatMessage = (messageId: string) => {
    const pendingEntry = pendingChatSendRef.current[messageId];
    const targetMsg = pendingEntry?.message || chatMessages.find(m => m.id === messageId);
    if (!targetMsg) return;

    const now = Date.now();
    pendingChatSendRef.current[messageId] = {
      atMs: pendingEntry?.atMs || now,
      message: targetMsg,
      retryCount: 0,
      lastRetryAtMs: now,
      failed: false
    };
    saveStoredPendingChatOutbox(pendingChatSendRef.current);

    setFailedChatMessageIds(prev => prev.filter(id => id !== messageId));
    setSyncingChatMessageIds(prev => (prev.includes(messageId) ? prev : [...prev, messageId]));

    saveChatMessageToFirestore(targetMsg)
      .then(() => {
        setSyncingChatMessageIds(prev => prev.filter(id => id !== messageId));
        setFailedChatMessageIds(prev => prev.filter(id => id !== messageId));
      })
      .catch(err => {
        console.warn('[Firestore] Manual retry saving chat message failed:', err);
        const entry = pendingChatSendRef.current[messageId];
        if (entry) entry.failed = true;
        setSyncingChatMessageIds(prev => prev.filter(id => id !== messageId));
        setFailedChatMessageIds(prev => (prev.includes(messageId) ? prev : [...prev, messageId]));
      });
  };

  const handleDeleteChatMessage = (messageId: string) => {
    const targetMsg = chatMessages.find(m => m.id === messageId);
    // Check the real authenticated staff member (not an impersonated switched-account view)
    // so switching into a teammate's account can never permanently delete their messages for everyone.
    const actualActor = authenticatedStaff || currentStaff;
    const isOriginalSender = Boolean(
      targetMsg &&
      actualActor &&
      (targetMsg.senderId === actualActor.id ||
        Boolean(targetMsg.senderAuthUid && (authUser?.uid || actualActor.authUid) && targetMsg.senderAuthUid === (authUser?.uid || actualActor.authUid)) ||
        (targetMsg.senderName || '').trim().toLowerCase() === (actualActor.name || '').trim().toLowerCase())
    );

    // Only the verified original sender with a matching senderAuthUid can hard-delete from Firestore;
    // for all other messages (or legacy messages without senderAuthUid), hide cleanly for the current user only!
    const canHardDeleteInCloud = Boolean(
      isOriginalSender &&
      targetMsg?.senderAuthUid &&
      authUser?.uid &&
      targetMsg.senderAuthUid === authUser.uid
    );

    if (!canHardDeleteInCloud) {
      handleHideChatMessagesForMe([messageId]);
      return;
    }

    pendingChatDeleteRef.current[messageId] = Date.now();
    delete pendingChatSendRef.current[messageId];
    saveStoredPendingChatOutbox(pendingChatSendRef.current);
    setSyncingChatMessageIds(prev => prev.filter(id => id !== messageId));
    setFailedChatMessageIds(prev => prev.filter(id => id !== messageId));
    setChatMessages(prev => {
      const updated = prev.filter(m => m.id !== messageId);
      saveStoredChatMessages(updated);
      return updated;
    });
    deleteChatMessageFromFirestore(messageId).catch(err => {
      console.warn('[Firestore] Hard delete blocked/failed, falling back to per-user hide:', err);
      delete pendingChatDeleteRef.current[messageId];
      handleHideChatMessagesForMe([messageId]);
    });
  };

  const handleDeleteMultipleChatMessages = (messageIds: string[]) => {
    if (!messageIds || messageIds.length === 0) return;
    // Bulk clear / "Clear Read" ALWAYS hides messages only for the current user and NEVER hides their own sent messages!
    handleHideChatMessagesForMe(messageIds, { skipOwnMessages: true });
  };

  const handleMarkChatRead = (specificMessageIds?: string[]) => {
    const now = Date.now();
    setChatMessages(prev => {
      const targetSet = specificMessageIds && specificMessageIds.length > 0 ? new Set(specificMessageIds) : null;
      const relevantMsgs = prev.filter(m => {
        if (targetSet) return targetSet.has(m.id);
        return isMessageRelevantForUser(m, currentStaff, jobs, prev);
      });
      const unreadIds = relevantMsgs
        .filter(m => !(m.readByStaffIds || []).includes(currentStaff.id))
        .map(m => m.id);

      if (unreadIds.length === 0) return prev;

      unreadIds.forEach(id => {
        pendingChatReadRef.current[id] = { atMs: now, staffId: currentStaff.id };
      });

      const unreadSet = new Set(unreadIds);
      const updated = prev.map(m => {
        if (unreadSet.has(m.id)) {
          return { ...m, readByStaffIds: [...(m.readByStaffIds || []), currentStaff.id] };
        }
        return m;
      });
      saveStoredChatMessages(updated);
      markChatMessagesAsReadInFirestore(unreadIds, currentStaff.id).catch(err => console.warn('[Firestore] Error syncing chat read status:', err));
      return updated;
    });
  };

  // Count unread chat messages for current staff (only counting visible messages sent by someone else)
  const unreadChatCount = chatMessages.filter(m => {
    const isOwnMessage =
      m.senderId === currentStaff.id ||
      (m.senderName || '').trim().toLowerCase() === (currentStaff.name || '').trim().toLowerCase();
    return (
      !isOwnMessage &&
      isMessageRelevantForUser(m, currentStaff, jobs, chatMessages) &&
      !(m.readByStaffIds || []).includes(currentStaff.id)
    );
  }).length;

  // Strictly Greg Hyatt view check for Issue Tracker, Suggestions boards, and Team Broadcasts
  const isGregOnlyView =
    isUserGregHyatt(currentStaff) &&
    (!authenticatedStaff || isUserGregHyatt(authenticatedStaff));

  // Unread Team Broadcasts sent by Greg Hyatt for the current user (newest first)
  const unreadBroadcastMessages = chatMessages
    .filter(m => {
      if (!(m.isBroadcast || m.channelId === 'broadcast')) return false;
      const isOwn =
        m.senderId === currentStaff.id ||
        Boolean(m.senderAuthUid && currentStaff.authUid && m.senderAuthUid === currentStaff.authUid) ||
        doesNameMatchStaff(m.senderName, currentStaff);
      if (isOwn) return false;
      if (Array.isArray(m.hiddenByStaffIds) && m.hiddenByStaffIds.includes(currentStaff.id)) return false;
      return !(m.readByStaffIds || []).includes(currentStaff.id);
    })
    .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

  // Mark a broadcast message read AND clear any matching broadcast notification in the bell
  const handleMarkBroadcastRead = (messageId: string) => {
    handleMarkChatRead([messageId]);
    const matchingNotifs = notifications.filter(
      n => !n.read && n.type === 'broadcast' && n.broadcastMessageId === messageId && doesNotificationMatchStaff(n, currentStaff)
    );
    matchingNotifs.forEach(n => handleMarkNotificationRead(n.id));
  };

  // Greg Hyatt ONLY: Send a team-wide broadcast with optional screenshot attachments to ALL active users
  const handleSendBroadcastMessage = async (payload: {
    subject: string;
    message: string;
    attachments: ChatAttachment[];
  }): Promise<{ message: ChatMessage; recipientCount: number }> => {
    if (!isGregOnlyView) {
      throw new Error('Restricted: Only Greg Hyatt can send team-wide broadcasts.');
    }

    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const lookupRoster = staffList.length > 0 ? staffList : STAFF_USERS;

    // Deduplicate all active recipients excluding Greg Hyatt
    const seenKeys = new Set<string>();
    const activeRecipients = lookupRoster.filter(s => {
      if (!s || s.status === 'inactive') return false;
      if (isUserGregHyatt(s)) return false;
      const key = (s.email || s.id || s.name).toLowerCase().trim();
      if (!key || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    const trimmedSubject = (payload.subject || '').trim().slice(0, 200);
    const trimmedText = (payload.message || '').trim().slice(0, 4000);
    const cleanAttachments = Array.isArray(payload.attachments) ? payload.attachments.slice(0, 10) : [];

    const newMsg: ChatMessage = {
      id: `msg-broadcast-${baseTs}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: currentStaff.id,
      ...(authUser?.uid ? { senderAuthUid: authUser.uid } : currentStaff.authUid ? { senderAuthUid: currentStaff.authUid } : {}),
      senderName: currentStaff.name,
      senderRole: currentStaff.title || 'Owner & Principal Architect',
      text: trimmedText,
      timestamp: nowIso,
      mentions: ['Everyone'],
      readByStaffIds: [currentStaff.id],
      hiddenByStaffIds: [],
      channelId: 'broadcast',
      isBroadcast: true,
      ...(trimmedSubject ? { broadcastSubject: trimmedSubject } : {}),
      ...(cleanAttachments.length > 0 ? { attachments: cleanAttachments } : {})
    };

    pendingChatSendRef.current[newMsg.id] = {
      atMs: baseTs,
      message: newMsg,
      retryCount: 0,
      lastRetryAtMs: baseTs
    };
    saveStoredPendingChatOutbox(pendingChatSendRef.current);
    setSyncingChatMessageIds(prev => (prev.includes(newMsg.id) ? prev : [...prev, newMsg.id]));

    setChatMessages(prev => {
      if (prev.some(m => m.id === newMsg.id)) return prev;
      const updated = [...prev, newMsg];
      saveStoredChatMessages(updated);
      return updated;
    });

    try {
      await saveChatMessageToFirestore(newMsg);
      setSyncingChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
      setFailedChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
    } catch (err) {
      console.warn('[Firestore] Error saving broadcast message:', err);
      const pendingEntry = pendingChatSendRef.current[newMsg.id];
      if (pendingEntry) pendingEntry.failed = true;
      setSyncingChatMessageIds(prev => prev.filter(id => id !== newMsg.id));
      setFailedChatMessageIds(prev => (prev.includes(newMsg.id) ? prev : [...prev, newMsg.id]));
      throw err;
    }

    // Dispatch a real-time cross-device broadcast notification to EVERY active team member
    const attachTag =
      cleanAttachments.length > 0
        ? ` [${cleanAttachments.length} screenshot${cleanAttachments.length > 1 ? 's' : ''} attached]`
        : '';
    const snippet = `${trimmedText.slice(0, 140)}${trimmedText.length > 140 ? '...' : ''}${attachTag}`;
    const notifTitle = trimmedSubject
      ? `Team Broadcast from Greg Hyatt: ${trimmedSubject}`
      : 'Team Broadcast from Greg Hyatt';

    const broadcastNotifications: AppNotification[] = activeRecipients.map((recipient, idx) => ({
      id: `notif-broadcast-${baseTs}-${idx}-${recipient.id}`,
      recipientName: recipient.name,
      recipientEmail: recipient.email || '',
      title: notifTitle,
      message: snippet,
      timestamp: nowIso,
      read: false,
      type: 'broadcast',
      broadcastMessageId: newMsg.id,
      senderName: currentStaff.name
    }));

    if (broadcastNotifications.length > 0) {
      handleDispatchNotifications(broadcastNotifications);
    }

    return {
      message: newMsg,
      recipientCount: activeRecipients.length
    };
  };

  // Unread Help Desk indicator count:
  // - For Greg Hyatt: unread submitted tickets (readByGreg === false)
  // - For submitters: unread Help Desk replies sent back by Greg
  const unreadHelpDeskCount = isGregOnlyView
    ? helpDeskTickets.filter(t => !t.readByGreg).length
    : chatMessages.filter(
        m =>
          Boolean(m.isHelpDeskTicket || m.channelId === 'help_desk') &&
          m.helpDeskDirection === 'reply' &&
          isMessageRelevantForUser(m, currentStaff, jobs, chatMessages) &&
          !(m.readByStaffIds || []).includes(currentStaff.id)
      ).length;

  const persistHelpDeskTicketsLocal = (tickets: HelpDeskTicket[]) => {
    try {
      localStorage.setItem('mps_help_desk_tickets_v1', JSON.stringify(tickets));
    } catch {
      // ignore storage quota
    }
  };

  const handleSubmitHelpDeskTicket = async (payload: {
    ticketNumber: string;
    type: HelpDeskTicketType;
    subject: string;
    description: string;
    attachments: HelpDeskAttachment[];
  }): Promise<HelpDeskTicket> => {
    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    // Ensure uniqueness against latest live tickets list
    const existingNums = new Set(helpDeskTickets.map(t => t.ticketNumber.toUpperCase()));
    const finalTicketNumber = existingNums.has(payload.ticketNumber.toUpperCase())
      ? generateNextHelpDeskTicketNumber(helpDeskTickets)
      : payload.ticketNumber;

    const ticketId = `hd-${baseTs}-${Math.random().toString(36).slice(2, 6)}`;
    const chatMessageId = `msg-hd-${baseTs}-${Math.random().toString(36).slice(2, 6)}`;

    const lookupRoster = staffList.length > 0 ? staffList : STAFF_USERS;
    const gregStaff =
      lookupRoster.find(s => isUserGregHyatt(s)) ||
      STAFF_USERS.find(s => isUserGregHyatt(s));
    const gregName = gregStaff?.name || 'Greg Hyatt';
    const gregEmail = gregStaff?.email || 'arkcwd@gmail.com';

    const newTicket: HelpDeskTicket = {
      id: ticketId,
      ticketNumber: finalTicketNumber,
      type: payload.type,
      subject: payload.subject || '',
      description: payload.description,
      status: 'Open',
      submittedById: currentStaff.id,
      submittedByName: currentStaff.name,
      submittedByEmail: currentStaff.email || '',
      submittedByTitle: currentStaff.title || '',
      assignedToName: gregName,
      attachments: payload.attachments || [],
      replies: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      readByGreg: false,
      chatMessageId
    };

    setHelpDeskTickets(prev => {
      const updated = [newTicket, ...prev.filter(t => t.id !== newTicket.id)];
      persistHelpDeskTicketsLocal(updated);
      return updated;
    });

    await saveHelpDeskTicketToFirestore(newTicket);

    // 1. Post real-time indicator alert directly to Greg Hyatt in Studio Chat
    const typeLabel = payload.type === 'issue' ? 'Issue Tracker' : 'Suggestion';
    const subjectLine = payload.subject ? `\nSubject: ${payload.subject}` : '';
    const attachNote =
      payload.attachments.length > 0
        ? `\nAttachments: ${payload.attachments.length} screenshot${payload.attachments.length > 1 ? 's' : ''} attached`
        : '';

    const helpDeskChatMsg: ChatMessage = {
      id: chatMessageId,
      senderId: currentStaff.id,
      ...(authUser?.uid ? { senderAuthUid: authUser.uid } : currentStaff.authUid ? { senderAuthUid: currentStaff.authUid } : {}),
      senderName: currentStaff.name,
      senderRole: currentStaff.title || '',
      text: `[Help Desk ${typeLabel} #${finalTicketNumber}] @${gregName}${subjectLine}\n${payload.description}${attachNote}`,
      timestamp: nowIso,
      mentions: [gregName],
      readByStaffIds: [currentStaff.id],
      hiddenByStaffIds: [],
      channelId: 'help_desk',
      isHelpDeskTicket: true,
      helpDeskTicketId: ticketId,
      helpDeskTicketNumber: finalTicketNumber,
      helpDeskTicketType: payload.type,
      helpDeskDirection: 'submission',
      helpDeskRecipientId: gregStaff?.id || 'staff-greg',
      helpDeskRecipientName: gregName,
      helpDeskAttachmentCount: payload.attachments.length
    };

    pendingChatSendRef.current[chatMessageId] = {
      atMs: baseTs,
      message: helpDeskChatMsg,
      retryCount: 0,
      lastRetryAtMs: baseTs
    };
    saveStoredPendingChatOutbox(pendingChatSendRef.current);
    setChatMessages(prev => {
      if (prev.some(m => m.id === chatMessageId)) return prev;
      const updated = [...prev, helpDeskChatMsg];
      saveStoredChatMessages(updated);
      return updated;
    });
    saveChatMessageToFirestore(helpDeskChatMsg).catch(err =>
      console.warn('[Firestore] Error saving Help Desk chat alert:', err)
    );

    // 2. Dispatch real-time notification directly to Greg Hyatt
    const gregNotification: AppNotification = {
      id: `notif-hd-${baseTs}-${ticketId}`,
      recipientName: gregName,
      recipientEmail: gregEmail,
      title: `🎫 New Help Desk ${payload.type === 'issue' ? 'Issue' : 'Suggestion'} #${finalTicketNumber} from ${currentStaff.name}`,
      message: payload.subject
        ? `${payload.subject} — ${payload.description.slice(0, 140)}`
        : payload.description.slice(0, 160),
      timestamp: nowIso,
      read: false,
      type: 'help_desk_ticket',
      ticketId,
      ticketNumber: finalTicketNumber,
      senderName: currentStaff.name
    };
    handleDispatchNotifications([gregNotification]);

    return newTicket;
  };

  const handleReplyToHelpDeskTicket = async (
    ticket: HelpDeskTicket,
    rawReplyText: string,
    markResolved = false
  ): Promise<void> => {
    const trimmed = rawReplyText.trim();
    if (!trimmed) return;

    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const { finalMessage, includesRefreshInstruction } = formatHelpDeskReplyWithInstructions(
      trimmed,
      ticket.type
    );

    const newReply: HelpDeskReply = {
      id: `hd-reply-${baseTs}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: currentStaff.id,
      authorName: currentStaff.name,
      authorRole: currentStaff.title || 'OS Developer',
      message: finalMessage,
      timestamp: nowIso,
      includesRefreshInstruction
    };

    const nextStatus: HelpDeskTicketStatus = markResolved
      ? 'Resolved'
      : ticket.status === 'Open'
      ? 'In Progress'
      : ticket.status;

    const updatedTicket: HelpDeskTicket = {
      ...ticket,
      status: nextStatus,
      readByGreg: true,
      updatedAt: nowIso,
      replies: [...(ticket.replies || []), newReply]
    };

    setHelpDeskTickets(prev => {
      const updated = prev.map(t => (t.id === ticket.id ? updatedTicket : t));
      persistHelpDeskTicketsLocal(updated);
      return updated;
    });

    await saveHelpDeskTicketToFirestore(updatedTicket);

    // Mark original ticket alert message read for Greg if linked
    if (ticket.chatMessageId) {
      handleMarkChatRead([ticket.chatMessageId]);
    }

    // 1. Send direct Studio Chat reply back to the person who submitted the ticket
    const replyChatId = `msg-hd-reply-${baseTs}-${Math.random().toString(36).slice(2, 6)}`;
    const typeLabel = ticket.type === 'issue' ? 'Issue' : 'Suggestion';
    const replyChatMsg: ChatMessage = {
      id: replyChatId,
      senderId: currentStaff.id,
      ...(authUser?.uid ? { senderAuthUid: authUser.uid } : currentStaff.authUid ? { senderAuthUid: currentStaff.authUid } : {}),
      senderName: currentStaff.name,
      senderRole: currentStaff.title || 'OS Developer',
      text: `[Help Desk Reply • Ticket #${ticket.ticketNumber} (${typeLabel})] @${ticket.submittedByName}\n${finalMessage}`,
      timestamp: nowIso,
      mentions: [ticket.submittedByName],
      ...(ticket.chatMessageId ? { replyToId: ticket.chatMessageId } : {}),
      ...(ticket.chatMessageId
        ? {
            replyToMessage: {
              id: ticket.chatMessageId,
              senderName: ticket.submittedByName,
              text: `#${ticket.ticketNumber}: ${(ticket.subject || ticket.description).slice(0, 70)}`
            }
          }
        : {}),
      readByStaffIds: [currentStaff.id],
      hiddenByStaffIds: [],
      channelId: 'help_desk',
      isHelpDeskTicket: true,
      helpDeskTicketId: ticket.id,
      helpDeskTicketNumber: ticket.ticketNumber,
      helpDeskTicketType: ticket.type,
      helpDeskDirection: 'reply',
      helpDeskRecipientId: ticket.submittedById,
      helpDeskRecipientName: ticket.submittedByName
    };

    pendingChatSendRef.current[replyChatId] = {
      atMs: baseTs,
      message: replyChatMsg,
      retryCount: 0,
      lastRetryAtMs: baseTs
    };
    saveStoredPendingChatOutbox(pendingChatSendRef.current);
    setChatMessages(prev => {
      if (prev.some(m => m.id === replyChatId)) return prev;
      const updated = [...prev, replyChatMsg];
      saveStoredChatMessages(updated);
      return updated;
    });
    saveChatMessageToFirestore(replyChatMsg).catch(err =>
      console.warn('[Firestore] Error saving Help Desk reply chat message:', err)
    );

    // 2. Dispatch real-time notification directly back to the person who sent the ticket
    const lookupRoster = staffList.length > 0 ? staffList : STAFF_USERS;
    const submitterStaff = lookupRoster.find(
      s =>
        s.id === ticket.submittedById ||
        s.name.toLowerCase().trim() === ticket.submittedByName.toLowerCase().trim()
    );
    const submitterNotification: AppNotification = {
      id: `notif-hd-reply-${baseTs}-${ticket.id}`,
      recipientName: submitterStaff?.name || ticket.submittedByName,
      recipientEmail: submitterStaff?.email || ticket.submittedByEmail || '',
      title: `📩 Help Desk Reply for #${ticket.ticketNumber} from ${currentStaff.name}`,
      message: finalMessage,
      timestamp: nowIso,
      read: false,
      type: 'help_desk_reply',
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      senderName: currentStaff.name
    };
    handleDispatchNotifications([submitterNotification]);
  };

  const handleUpdateHelpDeskTicketStatus = (ticketId: string, status: HelpDeskTicketStatus) => {
    const target = helpDeskTickets.find(t => t.id === ticketId);
    if (!target) return;
    const updatedTicket: HelpDeskTicket = {
      ...target,
      status,
      readByGreg: true,
      updatedAt: new Date().toISOString()
    };
    setHelpDeskTickets(prev => {
      const updated = prev.map(t => (t.id === ticketId ? updatedTicket : t));
      persistHelpDeskTicketsLocal(updated);
      return updated;
    });
    saveHelpDeskTicketToFirestore(updatedTicket).catch(err =>
      console.warn('[Firestore] Error updating Help Desk ticket status:', err)
    );
  };

  const handleMarkHelpDeskTicketRead = (ticketId: string) => {
    const target = helpDeskTickets.find(t => t.id === ticketId);
    if (!target || target.readByGreg) return;
    const updatedTicket: HelpDeskTicket = {
      ...target,
      readByGreg: true,
      updatedAt: new Date().toISOString()
    };
    setHelpDeskTickets(prev => {
      const updated = prev.map(t => (t.id === ticketId ? updatedTicket : t));
      persistHelpDeskTicketsLocal(updated);
      return updated;
    });
    saveHelpDeskTicketToFirestore(updatedTicket).catch(err =>
      console.warn('[Firestore] Error marking Help Desk ticket read:', err)
    );
    if (target.chatMessageId) {
      handleMarkChatRead([target.chatMessageId]);
    }
  };

  const handleDeleteHelpDeskTicket = (ticketId: string) => {
    setHelpDeskTickets(prev => {
      const updated = prev.filter(t => t.id !== ticketId);
      persistHelpDeskTicketsLocal(updated);
      return updated;
    });
    deleteHelpDeskTicketFromFirestore(ticketId).catch(err =>
      console.warn('[Firestore] Error deleting Help Desk ticket:', err)
    );
  };

  const handleJumpToHelpDeskTicket = (ticketId?: string) => {
    if (userRole === 'customer') {
      setUserRole('drafter');
    }
    if (ticketId) {
      setHighlightedHelpDeskTicketId(ticketId);
      handleMarkHelpDeskTicketRead(ticketId);
    } else {
      const el = document.getElementById('greg-help-desk-boards');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  // 1. Update Job Status & Automatically Trigger Email
  const handleUpdateJobStatus = (jobId: string, newStatus: JobPhase) => {
    const targetJob = jobs.find(j => j.id === jobId);
    if (!targetJob) return;

    // Completed status can only be set by Kyle or Jason
    if (newStatus === 'Completed' && userRole === 'drafter') {
      const canMarkCompleted = currentStaff && (
        currentStaff.name.toLowerCase().includes('kyle') ||
        currentStaff.name.toLowerCase().includes('jason')
      );
      if (!canMarkCompleted) {
        alert('Permission Restricted: Only Kyle or Jason have the authority to mark a project as Completed.');
        return;
      }
    }

    const nextPhaseIndex = Math.min(PHASES.length - 1, PHASES.indexOf(newStatus) + 1);
    const calculatedNextStep = PHASES[nextPhaseIndex]
      ? `Preparing drawings & sheets for ${PHASES[nextPhaseIndex]}`
      : 'Final construction print package complete.';

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === jobId) {
            return {
              ...j,
              current_status: newStatus,
              next_step: calculatedNextStep,
              last_customer_contact: new Date().toISOString(),
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: 'Status Updated',
                  performedBy: userRole === 'drafter' ? currentStaff.name : j.customer_name,
                  timestamp: new Date().toISOString(),
                  details: `Phase changed to ${newStatus}`
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      jobId
    );

    // Create Email Simulator Notification
    setEmailModalData({
      recipientEmail: targetJob.customer_email,
      recipientName: targetJob.customer_name,
      subject: `Phase Updated: Job #${targetJob.job_number} is now ${newStatus}`,
      body: `Hi ${targetJob.customer_name},\n\nGreat news! Your house plan project (#${targetJob.job_number}) has transitioned to the ${newStatus} phase.\n\nAssigned Drafter: ${targetJob.assigned_drafter}\nNext Focus: ${calculatedNextStep}\n\nPlease visit your Plan Store customer portal to review updated drawing sheets.\n\nBest regards,\nMy Plan Store OS Team`,
      timestamp: new Date().toISOString(),
      jobId: targetJob.id,
      jobNumber: targetJob.job_number
    });
  };

  // 2. Toggle Roadblock
  const handleToggleRoadblock = (jobId: string, resolutionCommentText?: string) => {
    const targetJob = jobs.find(j => j.id === jobId);
    if (!targetJob) return;

    const newRoadblockState = !targetJob.roadblock;

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === jobId) {
            const note = newRoadblockState
              ? j.roadblock_note || 'Awaiting customer site survey input'
              : '';

            const commentToAdd = newRoadblockState
              ? {
                  id: `c-rb-${Date.now()}`,
                  author: currentStaff.name || j.assigned_drafter.split(',')[0] || 'Drafter Workspace',
                  role: 'drafter' as const,
                  text: `🚨 ROADBLOCK FLAGGED: ${note}`,
                  timestamp: new Date().toISOString()
                }
              : {
                  id: `c-rb-res-${Date.now()}`,
                  author: currentStaff.name || j.assigned_drafter.split(',')[0] || 'Drafter Workspace',
                  role: 'drafter' as const,
                  text: `✅ ROADBLOCK RESOLVED: ${resolutionCommentText || 'Roadblock cleared and project work resumed.'}`,
                  timestamp: new Date().toISOString()
                };

            return {
              ...j,
              roadblock: newRoadblockState,
              roadblock_note: note,
              comments: [...j.comments, commentToAdd],
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: newRoadblockState ? 'Roadblock Activated' : 'Roadblock Resolved',
                  performedBy: currentStaff.name || 'Drafter Workspace',
                  timestamp: new Date().toISOString(),
                  details: newRoadblockState ? `Flagged roadblock: ${note}` : `Cleared roadblock: ${resolutionCommentText || 'Resolved'}`
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      jobId
    );
  };

  // 3. Add Comment / Pinned Markup Feedback
  const handleAddComment = (jobId: string, text: string, pinnedLocation?: PinnedLocation) => {
    const nowIso = new Date().toISOString();
    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === jobId) {
            const authorName = userRole === 'drafter' ? currentStaff.name : j.customer_name;
            const newComment: JobComment = {
              id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              author: authorName,
              authorId: userRole === 'drafter' ? currentStaff.id : undefined,
              role: userRole,
              text,
              timestamp: nowIso,
              pinnedLocation
            };
            recordPendingCommentMutation(j.id, newComment);

            return {
              ...j,
              comments: [...(j.comments || []), newComment],
              last_customer_contact: nowIso
            };
          }
          return j;
        }),
      jobId
    );
  };

  // 3b. Add Specific Job Note (From Drafter Dashboard Table or Modals)
  const handleAddJobNote = (jobId: string, text: string, customTimestamp?: string) => {
    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === jobId) {
            const newNote: JobComment = {
              id: `c-note-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              author: currentStaff.name,
              authorId: currentStaff.id,
              role: 'drafter',
              text: text.trim(),
              timestamp: customTimestamp || new Date().toISOString(),
              isJobNote: true
            };
            recordPendingCommentMutation(j.id, newNote);

            return {
              ...j,
              comments: [...(j.comments || []), newNote]
            };
          }
          return j;
        }),
      jobId
    );
  };

  // 4. Customer Formal Approval
  const handleApprovePhase = (jobId: string) => {
    const targetJob = jobs.find(j => j.id === jobId);
    if (!targetJob) return;

    const currentIndex = PHASES.indexOf(targetJob.current_status);
    const nextPhase = PHASES[Math.min(PHASES.length - 1, currentIndex + 1)];

    handleUpdateJobStatus(jobId, nextPhase);
  };

  // 5. Customer Request Revision
  const handleRequestRevision = (jobId: string, notes: string) => {
    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === jobId) {
            const newReviewCount = j.layout_reviews_count + 1;
            const revisionComment = {
              id: `c-${Date.now()}`,
              author: j.customer_name,
              role: 'customer' as const,
              text: `[REVISION REQUEST #${newReviewCount}] ${notes}`,
              timestamp: new Date().toISOString()
            };

            return {
              ...j,
              current_status: 'Revisions' as JobPhase,
              layout_reviews_count: newReviewCount,
              comments: [...j.comments, revisionComment],
              last_customer_contact: new Date().toISOString(),
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: `Revision Requested (#${newReviewCount})`,
                  performedBy: j.customer_name,
                  timestamp: new Date().toISOString(),
                  details: notes
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      jobId
    );
  };

  // 6. Create New Job Intake (Restricted to Kyle, Jason Barnett, or Greg Hyatt)
  const handleCreateJob = (newJob: Job) => {
    if (!canUserCreateJob(currentStaff)) {
      alert('Permission Restricted: Only Kyle, Jason Barnett, or Greg Hyatt have authorization to create a new job.');
      return;
    }
    updateJobsState(prevJobs => [newJob, ...prevJobs], newJob.id);
    setSelectedCustomerId(newJob.id);
  };

  // 7. Handle Delegated Task Creation
  const handleDelegateTask = (newTask: DelegatedWorkItem, notifyDrafter: boolean) => {
    const targetJob = jobs.find(j => j.id === newTask.jobId);
    if (!targetJob) return;

    const delegationComment = {
      id: `c-del-${Date.now()}`,
      author: newTask.delegatedBy,
      role: 'drafter' as const,
      text: `📋 WORK COMPONENT DELEGATED to ${newTask.assignedTo}: "${newTask.componentTitle}" (${newTask.priority} priority). Notes: ${newTask.notes || 'None'}`,
      timestamp: new Date().toISOString()
    };

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id === newTask.jobId) {
            return {
              ...j,
              delegated_tasks: [newTask, ...(j.delegated_tasks || [])],
              comments: [...j.comments, delegationComment],
              audit_logs: [
                {
                  id: `a-${Date.now()}`,
                  action: 'Task Delegated',
                  performedBy: newTask.delegatedBy,
                  timestamp: new Date().toISOString(),
                  details: `Delegated "${newTask.componentTitle}" to ${newTask.assignedTo} with ${(newTask.attachments || []).length} attachments.`
                },
                ...j.audit_logs
              ]
            };
          }
          return j;
        }),
      newTask.jobId
    );

    // Create Notification for the assigned drafter
    if (notifyDrafter) {
      const targetLower = newTask.assignedTo.trim().toLowerCase();
      const assignedStaff =
        staffList.find(s => s.name.trim().toLowerCase() === targetLower) ||
        staffList.find(s => s.name.trim().toLowerCase().includes(targetLower)) ||
        STAFF_USERS.find(s => s.name.trim().toLowerCase() === targetLower);
      const newNotification: AppNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientName: newTask.assignedTo,
        recipientEmail: assignedStaff?.email || `${newTask.assignedTo.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
        senderName: newTask.delegatedBy,
        title: `New Component Delegated: ${newTask.componentTitle}`,
        message: `${newTask.delegatedBy} assigned you "${newTask.componentTitle}" on Job #${targetJob.job_number} (${targetJob.customer_name}). ${(newTask.attachments || []).length > 0 ? `Includes ${(newTask.attachments || []).length} reference file(s).` : ''}`,
        jobId: targetJob.id,
        jobNumber: targetJob.job_number,
        taskId: newTask.id,
        timestamp: new Date().toISOString(),
        read: false,
        type: 'delegation'
      };

      handleDispatchNotifications([newNotification]);
    }

    setJobToDelegate(null);
  };

  // 7b. Handle Editing and/or Reassigning an Existing Delegated Task (Strictly Kyle Edmonson & Jason Barnett ONLY)
  const handleEditDelegatedTask = (
    jobId: string,
    taskId: string,
    updates: EditDelegationUpdates,
    notifyNewAssignee: boolean = true
  ) => {
    if (!canUserEditDelegation(currentStaff)) {
      return;
    }

    const cleanAssignee = (updates.assignedTo || '').trim();
    if (!cleanAssignee) return;

    const liveJobs = jobsRef.current;
    const targetJob = liveJobs.find(
      j =>
        (j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())) ||
        (jobId && (j.id === jobId || isTargetJob(j, jobId)))
    );
    if (!targetJob) return;

    const existingTask = (targetJob.delegated_tasks || []).find(
      t => String(t.id).trim() === String(taskId).trim()
    );
    if (!existingTask) return;

    const previousAssignee = existingTask.assignedTo || '';
    const targetLower = cleanAssignee.toLowerCase();
    const assignedStaff =
      staffList.find(s => s.name.trim().toLowerCase() === targetLower) ||
      staffList.find(s => s.name.trim().toLowerCase().includes(targetLower)) ||
      STAFF_USERS.find(s => s.name.trim().toLowerCase() === targetLower);

    const resolvedAssigneeName = assignedStaff ? assignedStaff.name : cleanAssignee;
    const resolvedAssigneeEmail =
      updates.assignedToEmail ||
      assignedStaff?.email ||
      `${resolvedAssigneeName.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`;

    const isAssigneeChanged =
      previousAssignee.trim().toLowerCase() !== resolvedAssigneeName.trim().toLowerCase();

    const nextTitle = (updates.componentTitle || existingTask.componentTitle).trim();
    const nowIso = new Date().toISOString();

    const matchingTimerKeys = isAssigneeChanged
      ? Array.from(
          new Set([
            ...Object.entries(getJobActiveTimersMap(targetJob))
              .filter(([, entry]) => String(entry.delegatedTaskId || '').trim() === String(taskId).trim())
              .map(([k]) => k),
            ...Object.entries(getJobPausedTimersMap(targetJob))
              .filter(([, entry]) => String(entry.delegatedTaskId || '').trim() === String(taskId).trim())
              .map(([k]) => k),
          ])
        )
      : [];
    const shouldStopJobTimer = matchingTimerKeys.length > 0;

    let updatedJobRef: Job | null = null;

    updateJobsState(
      prevJobs =>
        prevJobs.map(j => {
          if (j.id !== targetJob.id || !j.delegated_tasks) return j;

          const updatedTasks = j.delegated_tasks.map(t => {
            if (String(t.id).trim() !== String(taskId).trim()) return t;
            return {
              ...t,
              componentTitle: nextTitle,
              category: updates.category ?? t.category,
              priority: updates.priority ?? t.priority,
              dueDate: updates.dueDate !== undefined ? updates.dueDate : t.dueDate,
              neededWorkDescription:
                updates.neededWorkDescription !== undefined
                  ? updates.neededWorkDescription
                  : t.neededWorkDescription,
              notes: updates.notes !== undefined ? updates.notes : t.notes,
              assignedTo: resolvedAssigneeName,
              assignedToEmail: resolvedAssigneeEmail,
              ...(isAssigneeChanged
                ? {
                    delegatedBy: currentStaff.name,
                    reassignedFrom: previousAssignee,
                    reassignedBy: currentStaff.name,
                    reassignedAt: nowIso,
                    activeTimerStart: undefined,
                    activeTimerDrafterName: undefined,
                  }
                : {}),
            };
          });

          const reassignmentComment: JobComment | null = isAssigneeChanged
            ? {
                id: `c-redel-${Date.now()}`,
                author: currentStaff.name,
                authorId: currentStaff.id,
                role: 'drafter',
                text: `🔄 DELEGATION REASSIGNED: "${nextTitle}" moved from ${previousAssignee} to ${resolvedAssigneeName} by ${currentStaff.name}.`,
                timestamp: nowIso,
              }
            : null;

          let nextBaseJob: Job = j;
          if (shouldStopJobTimer) {
            const nextActiveMap = { ...getJobActiveTimersMap(j) };
            const nextPausedMap = { ...getJobPausedTimersMap(j) };
            const nextStops = { ...(j.timer_explicit_stops || {}) };
            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            matchingTimerKeys.forEach(k => {
              delete nextActiveMap[k];
              delete nextPausedMap[k];
              nextStops[k] = nowIso;
              pendingJobTimerMutationRef.current[j.id][k] = {
                atMs: Date.now(),
                state: 'stopped'
              };
            });
            nextBaseJob = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: Object.keys(nextActiveMap).length === 0 ? nowIso : undefined
            });
          }

          const nextJob: Job = {
            ...nextBaseJob,
            delegated_tasks: updatedTasks,
            comments: reassignmentComment ? [...j.comments, reassignmentComment] : j.comments,
            audit_logs: [
              {
                id: `a-${Date.now()}`,
                action: isAssigneeChanged ? 'Delegated Task Reassigned' : 'Delegated Task Updated',
                performedBy: currentStaff.name,
                timestamp: nowIso,
                details: isAssigneeChanged
                  ? `Re-delegated "${nextTitle}" from ${previousAssignee} to ${resolvedAssigneeName}.`
                  : `Updated delegated component "${nextTitle}" (assigned to ${resolvedAssigneeName}).`,
              },
              ...j.audit_logs,
            ],
          };

          updatedJobRef = nextJob;
          return nextJob;
        }),
      targetJob.id,
      shouldStopJobTimer ? { timerClearedForKeys: matchingTimerKeys } : undefined
    );

    if (
      updatedJobRef &&
      selectedJobForDetail &&
      (selectedJobForDetail.id === targetJob.id || isTargetJob(selectedJobForDetail, targetJob.id))
    ) {
      setSelectedJobForDetail(updatedJobRef);
    }

    if (isAssigneeChanged) {
      // Remove stale delegation notifications addressed to the previous assignee for this task
      const prevLower = previousAssignee.trim().toLowerCase();
      const prevFirst = prevLower.split(/\s+/)[0] || '';
      const nowMs = Date.now();
      const staleIds = notificationsRef.current
        .filter(n => {
          const isDelNotif = n.type === 'delegation' || n.type === 'delegated_task';
          if (!isDelNotif) return false;
          const matchesJob =
            (n.jobId && n.jobId === targetJob.id) ||
            (n.jobNumber && n.jobNumber === targetJob.job_number);
          if (!matchesJob) return false;
          const matchesTask =
            (n.taskId && String(n.taskId).trim() === String(taskId).trim()) ||
            (existingTask.componentTitle &&
              (n.title || '').toLowerCase().includes(existingTask.componentTitle.toLowerCase()));
          if (!matchesTask) return false;
          const recLower = (n.recipientName || '').trim().toLowerCase();
          return Boolean(
            recLower &&
              prevLower &&
              (recLower === prevLower ||
                recLower.includes(prevLower) ||
                prevLower.includes(recLower) ||
                (prevFirst.length >= 3 && recLower.startsWith(prevFirst)))
          );
        })
        .map(n => n.id);

      if (staleIds.length > 0) {
        const staleIdSet = new Set(staleIds);
        staleIds.forEach(id => {
          addDismissedNotificationId(id);
          pendingNotifDeleteRef.current[id] = { atMs: nowMs, settled: false };
        });
        updateNotificationsState(prev => prev.filter(n => !staleIdSet.has(n.id)));
        deleteNotificationsFromFirestore(staleIds)
          .then(() => {
            staleIds.forEach(id => {
              const entry = pendingNotifDeleteRef.current[id];
              if (entry && entry.atMs === nowMs) {
                pendingNotifDeleteRef.current[id] = { ...entry, settled: true };
              }
            });
          })
          .catch(err =>
            console.warn('[Firestore] Clean stale delegation notifications notice:', err)
          );
      }

      // Send real-time Firestore-synced notification to the new assignee
      if (notifyNewAssignee) {
        const reassignNotif: AppNotification = {
          id: `notif-redel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientName: resolvedAssigneeName,
          recipientEmail: resolvedAssigneeEmail,
          senderName: currentStaff.name,
          title: `Component Delegated to You: ${nextTitle}`,
          message: `${currentStaff.name} delegated "${nextTitle}" on Job #${targetJob.job_number} (${targetJob.customer_name}) to you (reassigned from ${previousAssignee}).`,
          jobId: targetJob.id,
          jobNumber: targetJob.job_number,
          taskId: taskId,
          timestamp: nowIso,
          read: false,
          type: 'delegation',
        };
        handleDispatchNotifications([reassignNotif]);
      }

      const wasAssignedToCurrentUser = doesNameMatchStaff(previousAssignee, currentStaff);

      // Show explicit confirmation modal to Kyle / Jason
      setDelegationReassignConfirm({
        taskTitle: nextTitle,
        jobNumber: targetJob.job_number,
        customerName: targetJob.customer_name,
        previousAssignee,
        newAssignee: resolvedAssigneeName,
        reassignedBy: currentStaff.name,
        notifiedNewAssignee: notifyNewAssignee,
        removedFromCurrentUserView: wasAssignedToCurrentUser,
      });
    }
  };

  // 7c. Quick Reassign Helper (delegates directly to handleEditDelegatedTask with Kyle/Jason guard & confirmation)
  const handleReassignDelegatedTask = (jobId: string, taskId: string, newAssigneeName: string) => {
    if (!canUserEditDelegation(currentStaff)) return;
    const cleanAssignee = newAssigneeName.trim();
    if (!cleanAssignee) return;

    const liveJobs = jobsRef.current;
    const targetJob = liveJobs.find(
      j =>
        (j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())) ||
        (jobId && (j.id === jobId || isTargetJob(j, jobId)))
    );
    if (!targetJob) return;

    const existingTask = (targetJob.delegated_tasks || []).find(
      t => String(t.id).trim() === String(taskId).trim()
    );
    if (!existingTask || existingTask.assignedTo.trim().toLowerCase() === cleanAssignee.toLowerCase()) return;

    handleEditDelegatedTask(
      targetJob.id,
      taskId,
      {
        assignedTo: cleanAssignee,
        componentTitle: existingTask.componentTitle,
        category: existingTask.category,
        priority: existingTask.priority,
        dueDate: existingTask.dueDate,
        neededWorkDescription: existingTask.neededWorkDescription,
        notes: existingTask.notes,
      },
      true
    );
  };

  // 8. Handle Updating Delegated Task Status
  const handleUpdateTaskStatus = (jobId: string, taskId: string, newStatus: DelegatedWorkItem['status']) => {
    let completedTaskTitle = '';
    let delegatorName = '';

    const currentJobs = jobsRef.current;
    const targetJob = currentJobs.find(j =>
      (j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())) ||
      (jobId && isTargetJob(j, jobId)) ||
      (jobId && j.id === jobId)
    );
    const targetJobId = targetJob ? targetJob.id : jobId;
    const myKey = getTimerKeyForStaff(currentStaff);
    const matchingClearKeys: string[] = [];
    if (newStatus === 'Completed' && targetJob) {
      Object.entries(getJobActiveTimersMap(targetJob)).forEach(([k, entry]) => {
        const matchesTask = String(entry.delegatedTaskId || '').trim() === String(taskId).trim();
        const isMineUnbound = !entry.delegatedTaskId && doesTimerEntryMatchStaff(entry, currentStaff);
        if (matchesTask || isMineUnbound) matchingClearKeys.push(k);
      });
      Object.entries(getJobPausedTimersMap(targetJob)).forEach(([k, entry]) => {
        const matchesTask = String(entry.delegatedTaskId || '').trim() === String(taskId).trim();
        const isMineUnbound = !entry.delegatedTaskId && doesTimerEntryMatchStaff(entry, currentStaff);
        if ((matchesTask || isMineUnbound) && !matchingClearKeys.includes(k)) matchingClearKeys.push(k);
      });
    }

    updateJobsState(prevJobs =>
      prevJobs.map(j => {
        const isMatch = targetJob
          ? j.id === targetJob.id
          : (isTargetJob(j, jobId) || Boolean(j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())));
        if (isMatch && j.delegated_tasks) {
          let updatedTaskRef: DelegatedWorkItem | null = null;
          const updatedTasks = j.delegated_tasks.map(t => {
            if (String(t.id).trim() === String(taskId).trim()) {
              completedTaskTitle = t.componentTitle;
              delegatorName = t.delegatedBy;
              const isMovingToRevision = newStatus === 'Revision Requested';
              updatedTaskRef = {
                ...t,
                status: newStatus,
                completedAt: newStatus === 'Completed' ? new Date().toISOString() : (isMovingToRevision ? undefined : t.completedAt),
                completedBy: newStatus === 'Completed' ? (t.completedBy || currentStaff.name) : t.completedBy,
                isReviewed: (newStatus === 'Completed' || isMovingToRevision) ? false : t.isReviewed,
                revisionRequested: newStatus === 'Completed' ? false : (isMovingToRevision ? true : t.revisionRequested),
                activeTimerStart: newStatus === 'Completed' ? undefined : t.activeTimerStart,
                activeTimerDrafterName: newStatus === 'Completed' ? undefined : t.activeTimerDrafterName
              };
              return updatedTaskRef;
            }
            return t;
          });

          if (updatedTaskRef) {
            recordPendingTaskMutation(j.id, updatedTaskRef);
          }

          // Multi-drafter timer management for task status changes (never clobber other drafters' timers)
          let nextJobWithTimers: Job = j;
          const myExistingTimer = getStaffActiveTimerOnJob(j, currentStaff);

          if (newStatus === 'In Progress' && !myExistingTimer) {
            const startIso = new Date().toISOString();
            const taskLabel = completedTaskTitle ? `Task: ${completedTaskTitle}` : 'Delegated Task';
            const nextActiveMap = removeStaffFromTimerMap(getJobActiveTimersMap(j), currentStaff);
            const nextPausedMap = removeStaffFromTimerMap(getJobPausedTimersMap(j), currentStaff);
            const myEntry: JobActiveTimer = {
              drafterId: currentStaff.id,
              drafterName: currentStaff.name,
              startTime: startIso,
              task: taskLabel,
              delegatedTaskId: taskId
            };
            nextActiveMap[myKey] = myEntry;
            const nextStops = { ...(j.timer_explicit_stops || {}) };
            delete nextStops[myKey];

            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            pendingJobTimerMutationRef.current[j.id][myKey] = {
              atMs: Date.now(),
              state: 'running',
              activeEntry: myEntry
            };
            recordJobTimerIntent(j.id, {
              state: 'running',
              drafterKey: myKey,
              active_timer_start: startIso,
              active_timer_task: taskLabel,
              active_timer_drafter_id: currentStaff.id,
              active_timer_drafter_name: currentStaff.name,
              active_timer_delegated_task_id: taskId,
              updatedAtMs: Date.now()
            });
            nextJobWithTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: undefined
            });
          } else if (newStatus === 'Completed') {
            const curActiveMap = getJobActiveTimersMap(j);
            const curPausedMap = getJobPausedTimersMap(j);
            const keysToClear = new Set<string>();
            Object.entries(curActiveMap).forEach(([k, entry]) => {
              if (
                String(entry.delegatedTaskId || '').trim() === String(taskId).trim() ||
                (!entry.delegatedTaskId && doesTimerEntryMatchStaff(entry, currentStaff))
              ) {
                keysToClear.add(k);
              }
            });
            Object.entries(curPausedMap).forEach(([k, entry]) => {
              if (
                String(entry.delegatedTaskId || '').trim() === String(taskId).trim() ||
                (!entry.delegatedTaskId && doesTimerEntryMatchStaff(entry, currentStaff))
              ) {
                keysToClear.add(k);
              }
            });

            if (keysToClear.size > 0) {
              const stopIso = new Date().toISOString();
              const nextActiveMap = { ...curActiveMap };
              const nextPausedMap = { ...curPausedMap };
              const nextStops = { ...(j.timer_explicit_stops || {}) };
              if (!pendingJobTimerMutationRef.current[j.id]) {
                pendingJobTimerMutationRef.current[j.id] = {};
              }
              keysToClear.forEach(k => {
                delete nextActiveMap[k];
                delete nextPausedMap[k];
                nextStops[k] = stopIso;
                pendingJobTimerMutationRef.current[j.id][k] = {
                  atMs: Date.now(),
                  state: 'stopped'
                };
              });
              if (keysToClear.has(myKey)) {
                recordJobTimerIntent(j.id, {
                  state: 'stopped',
                  drafterKey: myKey,
                  stoppedAt: stopIso,
                  updatedAtMs: Date.now()
                });
              }
              nextJobWithTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
                explicitStops: nextStops,
                explicitStopAt: Object.keys(nextActiveMap).length === 0 ? stopIso : undefined
              });
            }
          }

          return {
            ...nextJobWithTimers,
            delegated_tasks: updatedTasks,
            audit_logs: [
              {
                id: `a-${Date.now()}`,
                action: 'Delegated Task Updated',
                performedBy: currentStaff.name,
                timestamp: new Date().toISOString(),
                details: `Updated status of task "${completedTaskTitle}" to "${newStatus}"`
              },
              ...j.audit_logs
            ]
          };
        }
        return j;
      }),
      targetJobId,
      matchingClearKeys.length > 0 ? { timerClearedForKeys: matchingClearKeys } : undefined
    );

    // If marked Completed, notify delegator (Kyle / Jason / Greg)
    if (newStatus === 'Completed' && delegatorName && delegatorName !== currentStaff.name) {
      const delegatorStaff = STAFF_USERS.find(s => s.name === delegatorName);
      const completionNotif: AppNotification = {
        id: `notif-${Date.now()}`,
        recipientName: delegatorName,
        recipientEmail: delegatorStaff?.email || `${delegatorName.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
        senderName: currentStaff.name,
        title: `Task Completed: ${completedTaskTitle}`,
        message: `${currentStaff.name} has completed the delegated component "${completedTaskTitle}" on Job #${targetJob?.job_number || ''}.`,
        jobId: targetJobId,
        jobNumber: targetJob?.job_number || '',
        timestamp: new Date().toISOString(),
        read: false,
        type: 'status_change'
      };

      handleDispatchNotifications([completionNotif]);
    }
  };

  // 9. Handle Comprehensive Task Completion Submission (Modal with Notes, Files, Time Log, and Notification)
  const handleCompleteTask = async (payload: CompleteTaskPayload): Promise<boolean> => {
    // Resilient job discovery from live jobsRef (ALWAYS match by exact taskId FIRST so another job can never shadow it!)
    const currentJobs = jobsRef.current;
    const cleanTaskId = String(payload.taskId || '').trim();
    const targetJob =
      currentJobs.find(j =>
        Array.isArray(j.delegated_tasks) &&
        j.delegated_tasks.some(t => String(t.id).trim() === cleanTaskId)
      ) ||
      currentJobs.find(j => Boolean(payload.jobId && (j.id === payload.jobId || isTargetJob(j, payload.jobId))));

    if (!targetJob) {
      console.warn('handleCompleteTask: Target job not found for payload', payload);
      return false;
    }

    const targetJobId = targetJob.id;
    let targetTaskTitle = '';
    const nowIso = payload.completedAtDate || new Date().toISOString();
    const myKey = getTimerKeyForStaff(currentStaff);
    const preCheckTask = (targetJob.delegated_tasks || []).find(t => String(t.id).trim() === String(payload.taskId).trim());
    const preCheckTitle = preCheckTask ? preCheckTask.componentTitle : '';
    const matchesCompletedTaskTimer = (entry: { delegatedTaskId?: string; task?: string }, title: string, taskHasTimer: boolean, isSelf: boolean) => {
      if (entry.delegatedTaskId && String(entry.delegatedTaskId).trim() === String(payload.taskId).trim()) return true;
      if (!entry.delegatedTaskId && title && entry.task && entry.task.toLowerCase().includes(title.toLowerCase())) return true;
      if (taskHasTimer && isSelf && !entry.delegatedTaskId) return true;
      return false;
    };

    const preClearKeys = Array.from(
      new Set([
        ...Object.entries(getJobActiveTimersMap(targetJob))
          .filter(([, entry]) =>
            matchesCompletedTaskTimer(entry, preCheckTitle, Boolean(preCheckTask?.activeTimerStart), doesTimerEntryMatchStaff(entry, currentStaff))
          )
          .map(([k]) => k),
        ...Object.entries(getJobPausedTimersMap(targetJob))
          .filter(([, entry]) =>
            matchesCompletedTaskTimer(entry, preCheckTitle, Boolean(preCheckTask?.activeTimerStart), doesTimerEntryMatchStaff(entry, currentStaff))
          )
          .map(([k]) => k),
      ])
    );

    const removedLogIdsDuringComplete: string[] = [];
    if (
      preCheckTask &&
      payload.timeEntryMode === 'set_total' &&
      (payload.loggedDurationSeconds !== undefined || payload.loggedHours !== undefined)
    ) {
      const preMatching = (targetJob.time_logs || []).filter(tl => doesTimeLogMatchDelegatedTask(tl, preCheckTask));
      const desiredSec = payload.loggedDurationSeconds !== undefined
        ? Math.max(0, Math.round(payload.loggedDurationSeconds))
        : Math.max(0, Math.round((payload.loggedHours || 0) * 3600));
      const keptId = desiredSec > 0 && preMatching.length > 0 ? String(preMatching[0].id) : '';
      preMatching.forEach(tl => {
        if (String(tl.id) !== keptId) {
          removedLogIdsDuringComplete.push(String(tl.id));
        }
      });
    }

    const saved = await updateJobsState(prevJobs =>
      prevJobs.map(j => {
        if (j.id === targetJobId && j.delegated_tasks) {
          const targetTask = j.delegated_tasks.find(t => String(t.id).trim() === String(payload.taskId).trim());
          targetTaskTitle = targetTask ? targetTask.componentTitle : '';
          const hasExplicitManualSec = payload.loggedDurationSeconds !== undefined || payload.loggedHours !== undefined;
          const manualLoggedSec = payload.loggedDurationSeconds !== undefined
            ? Math.max(0, Math.round(payload.loggedDurationSeconds))
            : payload.loggedHours !== undefined
            ? Math.max(0, Math.round(payload.loggedHours * 3600))
            : 0;
          const isSetTotalMode = hasExplicitManualSec && payload.timeEntryMode === 'set_total';

          const curActiveMap = getJobActiveTimersMap(j);
          const curPausedMap = getJobPausedTimersMap(j);
          const matchingActiveEntries = Object.entries(curActiveMap).filter(([, entry]) =>
            matchesCompletedTaskTimer(entry, targetTaskTitle, Boolean(targetTask?.activeTimerStart), doesTimerEntryMatchStaff(entry, currentStaff))
          );
          const matchingPausedEntries = Object.entries(curPausedMap).filter(([, entry]) =>
            matchesCompletedTaskTimer(entry, targetTaskTitle, Boolean(targetTask?.activeTimerStart), doesTimerEntryMatchStaff(entry, currentStaff))
          );
          const keysToClear = Array.from(
            new Set([
              ...matchingActiveEntries.map(([k]) => k),
              ...matchingPausedEntries.map(([k]) => k),
            ])
          );

          const primaryActiveEntry =
            matchingActiveEntries.find(([, e]) => doesTimerEntryMatchStaff(e, currentStaff))?.[1] ||
            matchingActiveEntries[0]?.[1];
          const primaryPausedEntry =
            matchingPausedEntries.find(([, e]) => doesTimerEntryMatchStaff(e, currentStaff))?.[1] ||
            matchingPausedEntries[0]?.[1];

          let liveTimerSec = 0;
          if (primaryActiveEntry?.startTime) {
            const startMs = new Date(primaryActiveEntry.startTime).getTime();
            liveTimerSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          } else if (primaryPausedEntry?.elapsedSeconds) {
            liveTimerSec = Math.max(0, primaryPausedEntry.elapsedSeconds);
          } else if (targetTask?.activeTimerStart) {
            const startMs = new Date(targetTask.activeTimerStart).getTime();
            liveTimerSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          }

          const existingTaskLogSum = targetTask
            ? (j.time_logs || [])
                .filter(tl => doesTimeLogMatchDelegatedTask(tl, targetTask))
                .reduce((acc, l) => acc + (l.durationSeconds || 0), 0)
            : 0;

          const effectiveAddedSec = isSetTotalMode
            ? 0
            : payload.timeEntryMode === 'add' && hasExplicitManualSec
            ? liveTimerSec + manualLoggedSec
            : manualLoggedSec > 0
            ? manualLoggedSec
            : liveTimerSec;

          let completedTaskRecord: DelegatedWorkItem | null = null;
          const updatedTasks = j.delegated_tasks.map(t => {
            if (String(t.id).trim() === String(payload.taskId).trim()) {
              targetTaskTitle = t.componentTitle;
              const existingAttachments = t.attachments || [];
              // Merge newly uploaded review attachments with full metadata
              const mergedAttachments = [...existingAttachments, ...payload.reviewFiles];
              const curWorked = Math.max(t.workedSeconds || 0, existingTaskLogSum);

              completedTaskRecord = {
                ...t,
                status: 'Completed' as const,
                completedAt: nowIso,
                completedBy: currentStaff.name,
                completionNotes: payload.resolutionNotes,
                attachments: mergedAttachments,
                workedSeconds: isSetTotalMode ? manualLoggedSec : curWorked + effectiveAddedSec,
                isReviewed: false,
                revisionRequested: false,
                activeTimerStart: undefined,
                activeTimerDrafterName: undefined
              };
              return completedTaskRecord;
            }
            return t;
          });

          if (completedTaskRecord) {
            recordPendingTaskMutation(j.id, completedTaskRecord);
          }

          // If user wants deliverables added to project sheet gallery, guard each new sheet against stale snapshots
          const updatedDeliverables = payload.addToJobDeliverables && payload.deliverableSheets.length > 0
            ? [...payload.deliverableSheets, ...(j.deliverables || [])]
            : (j.deliverables || []);

          if (payload.addToJobDeliverables && payload.deliverableSheets.length > 0) {
            for (const delSheet of payload.deliverableSheets) {
              recordPendingDeliverableMutation(j.id, delSheet);
            }
          }

          // Update project time_logs cleanly (consolidating all task logs if user chose Set Total Task Time)
          const effectiveCompRate = j.hourly_rate || 85;
          let updatedTimeLogs = [...(j.time_logs || [])];
          if (isSetTotalMode && targetTask) {
            const matchingTaskLogs = updatedTimeLogs.filter(tl => doesTimeLogMatchDelegatedTask(tl, targetTask));
            const nonMatchingLogs = updatedTimeLogs.filter(tl => !doesTimeLogMatchDelegatedTask(tl, targetTask));
            if (manualLoggedSec > 0) {
              const baseLog = matchingTaskLogs[0];
              const rate = baseLog?.hourlyRate || effectiveCompRate;
              const earliestStart = matchingTaskLogs.reduce<string>(
                (earliest, l) =>
                  l.startTime && (!earliest || new Date(l.startTime).getTime() < new Date(earliest).getTime())
                    ? l.startTime
                    : earliest,
                baseLog?.startTime || primaryActiveEntry?.startTime || targetTask.delegatedAt || new Date(Date.now() - manualLoggedSec * 1000).toISOString()
              );
              const consolidatedLog: TimeLog = {
                ...(baseLog || { id: `log-comp-${Date.now()}` }),
                id: baseLog?.id || `log-comp-${Date.now()}`,
                drafterName: baseLog?.drafterName || currentStaff.name,
                startTime: earliestStart,
                endTime: nowIso,
                durationSeconds: manualLoggedSec,
                taskDescription: payload.loggedTaskDescription || baseLog?.taskDescription || `Task: ${targetTaskTitle}`,
                hourlyRate: rate,
                billableHours: Number((manualLoggedSec / 3600).toFixed(2)),
                billableAmount: Math.round(((manualLoggedSec / 3600) * rate) * 100) / 100,
                delegatedTaskId: payload.taskId,
                delegatedTaskTitle: targetTaskTitle
              };
              updatedTimeLogs = [consolidatedLog, ...nonMatchingLogs];
            } else {
              updatedTimeLogs = nonMatchingLogs;
            }
          } else {
            if (liveTimerSec > 0 && (payload.timeEntryMode === 'add' || !hasExplicitManualSec)) {
              const liveLog: TimeLog = {
                id: `log-live-${Date.now()}`,
                drafterName: primaryActiveEntry?.drafterName || primaryPausedEntry?.drafterName || currentStaff.name,
                startTime: primaryActiveEntry?.startTime || targetTask?.activeTimerStart || new Date(Date.now() - liveTimerSec * 1000).toISOString(),
                endTime: nowIso,
                durationSeconds: liveTimerSec,
                taskDescription: `Completed: ${targetTaskTitle}`,
                hourlyRate: effectiveCompRate,
                billableAmount: Math.round(((liveTimerSec / 3600) * effectiveCompRate) * 100) / 100,
                delegatedTaskId: payload.taskId,
                delegatedTaskTitle: targetTaskTitle
              };
              updatedTimeLogs = [liveLog, ...updatedTimeLogs];
            }
            if (manualLoggedSec > 0) {
              const manualLog: TimeLog = {
                id: `log-comp-${Date.now() + 1}`,
                drafterName: currentStaff.name,
                startTime: new Date(Date.now() - manualLoggedSec * 1000).toISOString(),
                endTime: nowIso,
                durationSeconds: manualLoggedSec,
                taskDescription: payload.loggedTaskDescription || `Completed task: ${targetTaskTitle}`,
                hourlyRate: effectiveCompRate,
                billableHours: Number((manualLoggedSec / 3600).toFixed(2)),
                billableAmount: Math.round(((manualLoggedSec / 3600) * effectiveCompRate) * 100) / 100,
                delegatedTaskId: payload.taskId,
                delegatedTaskTitle: targetTaskTitle
              };
              updatedTimeLogs = [manualLog, ...updatedTimeLogs];
            }
          }

          const totalSec = updatedTimeLogs.reduce((s, l) => s + (l.durationSeconds || 0), 0);
          const totalMins = Math.round(totalSec / 60);
          const totalHours = Number((totalSec / 3600).toFixed(2));

          // Clear ONLY matching task timer(s) without disturbing other drafters' timers on the same job
          let nextJobWithTimers: Job = j;
          if (keysToClear.length > 0) {
            const nextActiveMap = { ...curActiveMap };
            const nextPausedMap = { ...curPausedMap };
            const nextStops = { ...(j.timer_explicit_stops || {}) };
            if (!pendingJobTimerMutationRef.current[j.id]) {
              pendingJobTimerMutationRef.current[j.id] = {};
            }
            keysToClear.forEach(k => {
              delete nextActiveMap[k];
              delete nextPausedMap[k];
              nextStops[k] = nowIso;
              pendingJobTimerMutationRef.current[j.id][k] = {
                atMs: Date.now(),
                state: 'stopped'
              };
            });
            if (keysToClear.includes(myKey)) {
              recordJobTimerIntent(j.id, {
                state: 'stopped',
                drafterKey: myKey,
                stoppedAt: nowIso,
                updatedAtMs: Date.now()
              });
            }
            nextJobWithTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
              explicitStops: nextStops,
              explicitStopAt: Object.keys(nextActiveMap).length === 0 ? nowIso : undefined
            });
          }

          // Add a detailed comment in the project stream for the team
          const completionComment: JobComment = {
            id: `c-task-comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            author: currentStaff.name,
            authorId: currentStaff.id,
            role: 'drafter' as const,
            text: `✅ TASK COMPLETED & SUBMITTED FOR REVIEW to ${payload.delegatorName} (CC: Jason):\n"${targetTaskTitle}"\n\nReview Notes:\n${payload.resolutionNotes}${payload.reviewFiles.length > 0 ? `\n\n📁 Attached ${payload.reviewFiles.length} file(s): ${payload.reviewFiles.map(f => f.name).join(', ')}` : ''}`,
            timestamp: nowIso
          };
          recordPendingCommentMutation(j.id, completionComment);

          return {
            ...nextJobWithTimers,
            hourly_rate: effectiveCompRate,
            delegated_tasks: updatedTasks,
            deliverables: updatedDeliverables,
            time_logs: updatedTimeLogs,
            total_time_entries: updatedTimeLogs.length,
            total_duration_minutes: totalMins,
            total_duration_hours: totalHours,
            comments: [...(j.comments || []), completionComment],
            audit_logs: [
              {
                id: `a-${Date.now()}`,
                action: 'Delegated Task Completed',
                performedBy: currentStaff.name,
                timestamp: nowIso,
                details: `Marked "${targetTaskTitle}" completed with ${payload.reviewFiles.length} review file(s) submitted to ${payload.delegatorName} (CC: Jason). Notes: ${payload.resolutionNotes}`
              },
              ...(j.audit_logs || [])
            ]
          };
        }
        return j;
      }),
      targetJobId,
      preClearKeys.length > 0 || removedLogIdsDuringComplete.length > 0
        ? {
            ...(preClearKeys.length > 0 ? { timerClearedForKeys: preClearKeys } : {}),
            ...(removedLogIdsDuringComplete.length > 0 ? { removedTimeLogIds: removedLogIdsDuringComplete } : {})
          }
        : undefined
    );

    const newNotifs: AppNotification[] = [];

    // 1. Send Notification to delegator (Kyle / Jason / Greg)
    const activeRoster = staffListRef.current.length > 0 ? staffListRef.current : STAFF_USERS;
    if (payload.notifyDelegator && payload.delegatorName) {
      const delegatorStaff = activeRoster.find(s => s.name.toLowerCase().includes(payload.delegatorName.toLowerCase()));
      const newCompletionNotif: AppNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientName: delegatorStaff?.name || payload.delegatorName,
        recipientEmail: payload.delegatorEmail || delegatorStaff?.email || `${payload.delegatorName.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
        senderName: currentStaff.name,
        title: `Task Completed for Review: ${targetTaskTitle}`,
        message: `${currentStaff.name} completed "${targetTaskTitle}" on Job #${targetJob.job_number} (${targetJob.customer_name}) and submitted ${payload.reviewFiles.length} file(s) for your review. Notes: "${payload.resolutionNotes}"`,
        jobId: targetJob.id,
        jobNumber: targetJob.job_number,
        timestamp: nowIso,
        read: false,
        type: 'status_change'
      };
      newNotifs.push(newCompletionNotif);
    }

    // 2. Always CC Jason on completed delegated tasks
    const jasonStaff = activeRoster.find(s => s.name.toLowerCase().includes('jason'));
    const isAlreadyJason = payload.delegatorName.toLowerCase().includes('jason');
    if (!isAlreadyJason) {
      const ccJasonNotif: AppNotification = {
        id: `notif-cc-jason-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientName: jasonStaff?.name || 'Jason',
        recipientEmail: jasonStaff?.email || 'jason@myplanstore.com',
        senderName: currentStaff.name,
        title: `[CC] Task Completed for Review: ${targetTaskTitle}`,
        message: `${currentStaff.name} completed "${targetTaskTitle}" on Job #${targetJob.job_number} (${targetJob.customer_name}) and submitted review deliverables to ${payload.delegatorName}.\n\nReview Notes:\n"${payload.resolutionNotes}"`,
        jobId: targetJob.id,
        jobNumber: targetJob.job_number,
        timestamp: nowIso,
        read: false,
        type: 'status_change'
      };
      newNotifs.push(ccJasonNotif);
    }

    if (!saved) {
      console.warn('handleCompleteTask: Cloud save did not confirm for job', targetJob.job_number);
      return false;
    }

    if (newNotifs.length > 0) {
      handleDispatchNotifications(newNotifs);
    }

    setTaskToComplete(null);
    return true;
  };

  // 10. Handle Approving / Signing Off on a Reviewed Delegated Task
  const handleApproveTaskReview = (jobId: string, taskId: string, reviewNote?: string) => {
    const currentJobs = jobsRef.current;
    const targetJob = currentJobs.find(j =>
      (j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())) ||
      (jobId && isTargetJob(j, jobId)) ||
      (jobId && j.id === jobId)
    );
    if (!targetJob) return;
    const targetJobId = targetJob.id;
    const nowIso = new Date().toISOString();
    let assignedDrafter = '';
    let taskTitle = '';

    updateJobsState(prevJobs =>
      prevJobs.map(j => {
        if (j.id === targetJobId && j.delegated_tasks) {
          let approvedTaskRef: DelegatedWorkItem | null = null;
          const updatedTasks = j.delegated_tasks.map(t => {
            if (String(t.id).trim() === String(taskId).trim()) {
              assignedDrafter = t.assignedTo;
              taskTitle = t.componentTitle;
              approvedTaskRef = {
                ...t,
                status: 'Completed' as const,
                isReviewed: true,
                reviewedBy: currentStaff.name,
                reviewedAt: nowIso,
                reviewNotes: reviewNote || `Approved & signed off by ${currentStaff.name}`,
                revisionRequested: false
              };
              return approvedTaskRef;
            }
            return t;
          });

          if (approvedTaskRef) {
            recordPendingTaskMutation(j.id, approvedTaskRef);
          }

          return {
            ...j,
            delegated_tasks: updatedTasks,
            comments: [
              ...(j.comments || []),
              {
                id: `c-appr-${Date.now()}`,
                author: currentStaff.name,
                role: 'drafter' as const,
                text: `✅ TASK SIGNED OFF & APPROVED: "${taskTitle}" completed by ${assignedDrafter}. ${reviewNote ? `Notes: ${reviewNote}` : `Approved by ${currentStaff.name}`}`,
                timestamp: nowIso
              }
            ],
            audit_logs: [
              {
                id: `a-rev-${Date.now()}`,
                action: 'Task Reviewed & Approved',
                performedBy: currentStaff.name,
                timestamp: nowIso,
                details: `Signed off on "${taskTitle}" completed by ${assignedDrafter}. ${reviewNote ? `Notes: ${reviewNote}` : 'All drawings & deliverables verified.'}`
              },
              ...(j.audit_logs || [])
            ]
          };
        }
        return j;
      }),
      targetJobId
    );

    // Remove the delegation notification from the specific drafter, and send sign-off approval notification
    if (assignedDrafter) {
      const drafterStaff = STAFF_USERS.find(s => s.name.toLowerCase().includes(assignedDrafter.toLowerCase()));
      const nowMs = Date.now();
      const staleIds = notificationsRef.current
        .filter(n =>
          n.jobId === targetJob.id &&
          n.recipientName.toLowerCase() === assignedDrafter.toLowerCase() &&
          (n.type === 'delegation' || n.title.toLowerCase().includes(taskTitle.toLowerCase()))
        )
        .map(n => n.id);

      if (staleIds.length > 0) {
        const staleIdSet = new Set(staleIds);
        staleIds.forEach(id => {
          pendingNotifDeleteRef.current[id] = { atMs: nowMs, settled: false };
        });
        updateNotificationsState(prev => prev.filter(n => !staleIdSet.has(n.id)));
        deleteNotificationsFromFirestore(staleIds)
          .then(() => {
            staleIds.forEach(id => {
              const entry = pendingNotifDeleteRef.current[id];
              if (entry && entry.atMs === nowMs) {
                pendingNotifDeleteRef.current[id] = { ...entry, settled: true };
              }
            });
          })
          .catch(err =>
            console.warn('[Firestore] Clean approved task notifications notice:', err)
          );
      }

      handleDispatchNotifications([
        {
          id: `notif-appr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientName: assignedDrafter,
          recipientEmail: drafterStaff?.email || `${assignedDrafter.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
          senderName: currentStaff.name,
          title: `✓ Signed Off & Approved: ${taskTitle}`,
          message: `${currentStaff.name} has reviewed and signed off on your completed work for "${taskTitle}" on Job #${targetJob.job_number} (${targetJob.customer_name}). ${reviewNote ? `Notes: "${reviewNote}"` : ''}`,
          jobId: targetJob.id,
          jobNumber: targetJob.job_number,
          timestamp: nowIso,
          read: false,
          type: 'status_change'
        }
      ]);
    }
  };

  // 11. Handle Requesting Revisions on a Delegated Task (with optional drafter reassignment & file attachments)
  const handleRequestTaskRevision = (
    jobId: string,
    taskId: string,
    feedbackNote: string,
    targetDrafterName?: string,
    revisionAttachments?: TaskAttachment[]
  ) => {
    const currentJobs = jobsRef.current;
    const targetJob = currentJobs.find(j =>
      (j.delegated_tasks && j.delegated_tasks.some(t => String(t.id).trim() === String(taskId).trim())) ||
      (jobId && isTargetJob(j, jobId)) ||
      (jobId && j.id === jobId)
    );
    if (!targetJob) return;
    const targetJobId = targetJob.id;
    const nowIso = new Date().toISOString();
    let originalDrafter = '';
    let assignedDrafter = '';
    let assignedDrafterEmail = '';
    let wasReassigned = false;
    let taskTitle = '';
    let currentRevCount = 1;
    let taggedRevisionFiles: TaskAttachment[] = [];

    const incomingAttachments = (revisionAttachments || []).filter(att => Boolean(att && att.name));

    const currentStaffRoster = staffListRef.current && staffListRef.current.length > 0 ? staffListRef.current : staffList;
    const resolveStaffMatch = (name: string) => {
      const lower = name.trim().toLowerCase();
      if (!lower) return undefined;
      return (
        currentStaffRoster.find(s => s.name.trim().toLowerCase() === lower) ||
        currentStaffRoster.find(s => s.name.trim().toLowerCase().includes(lower)) ||
        STAFF_USERS.find(s => s.name.trim().toLowerCase() === lower) ||
        STAFF_USERS.find(s => s.name.trim().toLowerCase().includes(lower))
      );
    };

    updateJobsState(prevJobs =>
      prevJobs.map(j => {
        if (j.id === targetJobId && j.delegated_tasks) {
          let revisedTaskRef: DelegatedWorkItem | null = null;
          const updatedTasks = j.delegated_tasks.map(t => {
            if (String(t.id).trim() === String(taskId).trim()) {
              originalDrafter = t.assignedTo;
              const requestedTarget = (targetDrafterName || '').trim() || t.assignedTo;
              const matchedStaff = resolveStaffMatch(requestedTarget);
              assignedDrafter = matchedStaff?.name || requestedTarget;
              wasReassigned =
                Boolean(originalDrafter) &&
                Boolean(assignedDrafter) &&
                assignedDrafter.trim().toLowerCase() !== originalDrafter.trim().toLowerCase();
              assignedDrafterEmail =
                matchedStaff?.email ||
                (!wasReassigned && t.assignedToEmail) ||
                `${assignedDrafter.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`;
              taskTitle = t.componentTitle;
              currentRevCount = (t.revisionCount || 0) + 1;

              taggedRevisionFiles = incomingAttachments.map((att, idx) => ({
                id: att.id || `rev-att-${Date.now()}-${idx}`,
                name: att.name,
                size: att.size || '—',
                type: att.type || 'application/octet-stream',
                url: att.url || '',
                uploadedAt: att.uploadedAt || nowIso,
                uploadedBy: att.uploadedBy || currentStaff.name,
                category: att.category || 'Revision Redlines',
                isRevisionAttachment: true,
                revisionNumber: currentRevCount
              }));

              const existingAttachments = t.attachments || [];
              const existingIds = new Set(existingAttachments.map(a => a.id));
              const mergedAttachments = [
                ...existingAttachments,
                ...taggedRevisionFiles.filter(a => !existingIds.has(a.id))
              ];

              const reassignmentNotePrefix = wasReassigned
                ? ` → Reassigned from ${originalDrafter} to ${assignedDrafter}`
                : '';
              const filesSummary = taggedRevisionFiles.length > 0
                ? ` [${taggedRevisionFiles.length} revision file${taggedRevisionFiles.length === 1 ? '' : 's'} attached: ${taggedRevisionFiles.map(f => f.name).join(', ')}]`
                : '';

              revisedTaskRef = {
                ...t,
                assignedTo: assignedDrafter,
                assignedToEmail: assignedDrafterEmail,
                status: 'Revision Requested' as const,
                isReviewed: false,
                completedAt: undefined,
                revisionRequested: true,
                revisionRequestedBy: currentStaff.name,
                revisionRequestedAt: nowIso,
                revisionNotes: feedbackNote,
                revisionCount: currentRevCount,
                attachments: mergedAttachments,
                notes: `${t.notes ? `${t.notes} | ` : ''}Revision Request #${currentRevCount} (${currentStaff.name}${reassignmentNotePrefix}): ${feedbackNote}${filesSummary}`
              };
              return revisedTaskRef;
            }
            return t;
          });

          if (revisedTaskRef) {
            recordPendingTaskMutation(j.id, revisedTaskRef);
          }

          const commentAttachmentSuffix = taggedRevisionFiles.length > 0
            ? `\n📎 Attached ${taggedRevisionFiles.length} revision file${taggedRevisionFiles.length === 1 ? '' : 's'}: ${taggedRevisionFiles.map(f => f.name).join(', ')}`
            : '';
          const firstAttachedFile = taggedRevisionFiles.find(f => Boolean(f.url));

          const newRevComment: JobComment = {
            id: `c-rev-req-${Date.now()}`,
            author: currentStaff.name,
            role: 'drafter' as const,
            text: (wasReassigned
              ? `🔄 REVISION REQUESTED on "${taskTitle}" (Rev #${currentRevCount} • Reassigned from ${originalDrafter} to ${assignedDrafter}): ${feedbackNote}`
              : `🔄 REVISION REQUESTED on "${taskTitle}" (Rev #${currentRevCount}): ${feedbackNote}`) + commentAttachmentSuffix,
            timestamp: nowIso,
            ...(firstAttachedFile ? { attachmentUrl: firstAttachedFile.url, attachmentName: firstAttachedFile.name } : {})
          };

          const auditAttachmentSuffix = taggedRevisionFiles.length > 0
            ? ` (Attached ${taggedRevisionFiles.length} file${taggedRevisionFiles.length === 1 ? '' : 's'}: ${taggedRevisionFiles.map(f => f.name).join(', ')})`
            : '';

          return {
            ...j,
            delegated_tasks: updatedTasks,
            comments: [
              ...(j.comments || []),
              newRevComment
            ],
            audit_logs: [
              {
                id: `a-rev-req-${Date.now()}`,
                action: `Task Revision Requested (#${currentRevCount})`,
                performedBy: currentStaff.name,
                timestamp: nowIso,
                details: (wasReassigned
                  ? `Requested revisions on "${taskTitle}" and reassigned from ${originalDrafter} to ${assignedDrafter}: "${feedbackNote}"`
                  : `Requested revisions on "${taskTitle}" from ${assignedDrafter}: "${feedbackNote}"`) + auditAttachmentSuffix
              },
              ...(j.audit_logs || [])
            ]
          };
        }
        return j;
      }),
      targetJobId
    );

    // Notify target drafter with clear Revision Request notification (including attached file count)
    if (assignedDrafter) {
      const drafterStaff = resolveStaffMatch(assignedDrafter);
      const notifAttachmentSuffix = taggedRevisionFiles.length > 0
        ? ` 📎 ${taggedRevisionFiles.length} revision file${taggedRevisionFiles.length === 1 ? '' : 's'} attached (${taggedRevisionFiles.map(f => f.name).join(', ')}).`
        : '';
      handleDispatchNotifications([
        {
          id: `notif-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientName: assignedDrafter,
          recipientEmail:
            assignedDrafterEmail ||
            drafterStaff?.email ||
            `${assignedDrafter.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
          senderName: currentStaff.name,
          title: `⚠️ Revision Requested (Rev #${currentRevCount}): ${taskTitle}`,
          message: (wasReassigned
            ? `${currentStaff.name} assigned Revision #${currentRevCount} for "${taskTitle}" (originally submitted by ${originalDrafter}) on Job #${targetJob.job_number} to you: "${feedbackNote}"`
            : `${currentStaff.name} reviewed your submission for "${taskTitle}" on Job #${targetJob.job_number} and requested modifications: "${feedbackNote}"`) + notifAttachmentSuffix,
          jobId: targetJob.id,
          jobNumber: targetJob.job_number,
          taskId,
          timestamp: nowIso,
          read: false,
          type: 'status_change'
        }
      ]);
    }
  };

  // 11b. Handle Deleting a Delegated Task and All its Attachments (Only Greg, Kyle, or Jason)
  const handleDeleteDelegatedTask = async (jobId: string, taskId: string) => {
    if (!canUserDeleteDelegatedItem(currentStaff)) {
      console.warn('Unauthorized attempt to delete delegated task by:', currentStaff.name);
      return;
    }

    const targetJob = jobs.find(j => 
      (j.delegated_tasks && j.delegated_tasks.some(t => t.id === taskId)) ||
      (jobId && isTargetJob(j, jobId)) ||
      (jobId && j.id === jobId)
    );
    if (!targetJob) return;

    const targetJobId = targetJob.id;
    const taskToDelete = (targetJob.delegated_tasks || []).find(t => t.id === taskId);
    const taskTitle = taskToDelete ? taskToDelete.componentTitle : 'Delegated Component';
    const attachmentCount = taskToDelete?.attachments?.length || 0;
    const deletedAttachmentIds = new Set((taskToDelete?.attachments || []).map(a => a.id));
    const deletedAttachmentNames = new Set((taskToDelete?.attachments || []).map(a => a.name.toLowerCase()));
    const nowIso = new Date().toISOString();

    const updatedJobs = jobs.map(j => {
      if (j.id === targetJobId) {
        const remainingTasks = (j.delegated_tasks || []).filter(t => t.id !== taskId);

        // Remove any deliverables linked to this task or its attachments
        const remainingDeliverables = (j.deliverables || []).filter(del => {
          if (Array.from(deletedAttachmentIds).some(attId => del.id === `deliv-att-${attId}` || del.id === attId)) {
            return false;
          }
          if (del.fileName && deletedAttachmentNames.has(del.fileName.toLowerCase())) {
            return false;
          }
          if (taskTitle && del.changeNotes && del.changeNotes.toLowerCase().includes(`"${taskTitle.toLowerCase()}"`)) {
            return false;
          }
          return true;
        });

        // Clear ONLY active/paused timer entries targeting this deleted delegated task
        const curActiveMap = getJobActiveTimersMap(j);
        const curPausedMap = getJobPausedTimersMap(j);
        const deletedTaskTimerKeys = Array.from(
          new Set([
            ...Object.entries(curActiveMap)
              .filter(([, entry]) =>
                entry.delegatedTaskId === taskId ||
                Boolean(taskTitle && entry.task && entry.task.toLowerCase().includes(taskTitle.toLowerCase()))
              )
              .map(([k]) => k),
            ...Object.entries(curPausedMap)
              .filter(([, entry]) =>
                entry.delegatedTaskId === taskId ||
                Boolean(taskTitle && entry.task && entry.task.toLowerCase().includes(taskTitle.toLowerCase()))
              )
              .map(([k]) => k),
          ])
        );

        let nextJobWithTimers: Job = j;
        if (deletedTaskTimerKeys.length > 0) {
          const myKey = getTimerKeyForStaff(currentStaff);
          const nextActiveMap = { ...curActiveMap };
          const nextPausedMap = { ...curPausedMap };
          const nextStops = { ...(j.timer_explicit_stops || {}) };
          if (!pendingJobTimerMutationRef.current[j.id]) {
            pendingJobTimerMutationRef.current[j.id] = {};
          }
          deletedTaskTimerKeys.forEach(k => {
            delete nextActiveMap[k];
            delete nextPausedMap[k];
            nextStops[k] = nowIso;
            pendingJobTimerMutationRef.current[j.id][k] = {
              atMs: Date.now(),
              state: 'stopped'
            };
          });
          if (deletedTaskTimerKeys.includes(myKey)) {
            recordJobTimerIntent(j.id, {
              state: 'stopped',
              drafterKey: myKey,
              stoppedAt: nowIso,
              updatedAtMs: Date.now()
            });
          }
          nextJobWithTimers = withUpdatedJobTimers(j, nextActiveMap, nextPausedMap, {
            explicitStops: nextStops,
            explicitStopAt: Object.keys(nextActiveMap).length === 0 ? nowIso : undefined
          });
        }

        return {
          ...nextJobWithTimers,
          delegated_tasks: remainingTasks,
          deliverables: remainingDeliverables,
          audit_logs: [
            {
              id: `a-${Date.now()}`,
              action: 'Delegated Task Deleted',
              performedBy: currentStaff.name,
              timestamp: nowIso,
              details: `Permanently deleted delegated component "${taskTitle}" and all ${attachmentCount} associated file attachments.`
            },
            ...j.audit_logs
          ]
        };
      }
      return j;
    });

    const clearedKeysForDeletedTask = Array.from(
      new Set([
        ...Object.entries(getJobActiveTimersMap(targetJob))
          .filter(([, entry]) =>
            entry.delegatedTaskId === taskId ||
            Boolean(taskTitle && entry.task && entry.task.toLowerCase().includes(taskTitle.toLowerCase()))
          )
          .map(([k]) => k),
        ...Object.entries(getJobPausedTimersMap(targetJob))
          .filter(([, entry]) =>
            entry.delegatedTaskId === taskId ||
            Boolean(taskTitle && entry.task && entry.task.toLowerCase().includes(taskTitle.toLowerCase()))
          )
          .map(([k]) => k),
      ])
    );
    updateJobsState(
      updatedJobs,
      targetJobId,
      clearedKeysForDeletedTask.length > 0 ? { timerClearedForKeys: clearedKeysForDeletedTask } : undefined
    );

    // Call dedicated Firestore deletion helper for instant cloud cleanup
    deleteDelegatedTaskFromFirestore(targetJobId, taskId).catch(err => {
      console.warn('[Firestore] Notice during delegated task deletion:', err);
    });

    // Keep selectedJobForDetail synchronized if currently open
    if (selectedJobForDetail && (selectedJobForDetail.id === targetJobId || isTargetJob(selectedJobForDetail, targetJobId))) {
      const freshJob = updatedJobs.find(j => j.id === targetJobId);
      if (freshJob) {
        setSelectedJobForDetail(freshJob);
      }
    }

    // Clean any lingering notifications related to this task
    const nowMs = Date.now();
    const taskNotifIds = notificationsRef.current
      .filter(n => n.jobId === targetJobId && n.title.toLowerCase().includes(taskTitle.toLowerCase()))
      .map(n => n.id);
    if (taskNotifIds.length > 0) {
      const taskNotifIdSet = new Set(taskNotifIds);
      taskNotifIds.forEach(id => {
        pendingNotifDeleteRef.current[id] = { atMs: nowMs, settled: false };
      });
      updateNotificationsState(prev => prev.filter(n => !taskNotifIdSet.has(n.id)));
      deleteNotificationsFromFirestore(taskNotifIds)
        .then(() => {
          taskNotifIds.forEach(id => {
            const entry = pendingNotifDeleteRef.current[id];
            if (entry && entry.atMs === nowMs) {
              pendingNotifDeleteRef.current[id] = { ...entry, settled: true };
            }
          });
        })
        .catch(err =>
          console.warn('[Firestore] Clean deleted task notifications notice:', err)
        );
    }
  };

  // 11c. Handle Permanently Deleting a Project Plan / Job (Only Greg, Kyle, or Jason)
  const handleDeleteJob = async (jobId: string) => {
    if (!canUserDeleteDelegatedItem(currentStaff)) {
      console.warn('Unauthorized attempt to delete project by:', currentStaff.name);
      alert('Only Greg Hyatt, Kyle Edmonson, or Jason Barnett are authorized to delete projects.');
      return;
    }

    const targetJob = jobs.find(j => j.id === jobId || isTargetJob(j, jobId));
    if (!targetJob) return;

    const realJobId = targetJob.id;
    const jobNumber = targetJob.job_number;
    const customerName = targetJob.customer_name;

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('my_plan_store_os_initialized_v1', 'true');
      }
    } catch {}

    // 1. Close all modals referencing this job immediately
    setSelectedJobForDetail(prev => (prev && (prev.id === realJobId || isTargetJob(prev, realJobId)) ? null : prev));
    setJobToDelegate(prev => (prev && (prev.id === realJobId || isTargetJob(prev, realJobId)) ? null : prev));
    setTimerPromptJob(prev => (prev && (prev.job.id === realJobId || isTargetJob(prev.job, realJobId)) ? null : prev));
    setStopTimerPromptJob(prev => (prev && (prev.job.id === realJobId || isTargetJob(prev.job, realJobId)) ? null : prev));

    // 2. Remove from local state
    const remainingJobs = jobs.filter(j => j.id !== realJobId && !isTargetJob(j, realJobId));
    updateJobsState(remainingJobs);

    // 3. Update customer ID if active
    setSelectedCustomerId(prev => (prev === realJobId ? (remainingJobs[0]?.id || '') : prev));

    // 4. Delete from Firestore permanently
    try {
      await deleteJobFromFirestore(realJobId);
      console.log(`[Firestore] Successfully deleted job #${jobNumber} (${realJobId}) from Firestore`);
    } catch (err) {
      console.error('[Firestore] Error deleting job from Firestore:', err);
    }

    // 5. Dispatch a system notification
    setNotifications(prev => [
      {
        id: `notif-del-${Date.now()}`,
        senderId: currentStaff.id,
        senderName: currentStaff.name,
        title: `🗑️ Project Deleted: #${jobNumber}`,
        message: `${currentStaff.name} permanently deleted project #${jobNumber} (${customerName}) and all associated files.`,
        jobId: realJobId,
        jobNumber: jobNumber,
        timestamp: new Date().toISOString(),
        read: false,
        type: 'general'
      },
      ...prev
    ]);
  };

  // 12. Handle Updating Customer Contact Info (Email, Phone, Address, Name)
  const handleUpdateCustomerContact = (
    targetCustomerName: string,
    updatedContact: {
      customer_name?: string;
      customer_email?: string;
      customer_phone?: string;
      project_address?: string;
      updateAllPlans?: boolean;
      currentJobId?: string;
    }
  ) => {
    const nowIso = new Date().toISOString();
    const matchedJobIds: string[] = [];
    jobs.forEach(job => {
      const isTarget = updatedContact.updateAllPlans
        ? (job.customer_name && job.customer_name.trim().toLowerCase() === targetCustomerName.trim().toLowerCase()) ||
          (updatedContact.currentJobId && job.id === updatedContact.currentJobId)
        : (updatedContact.currentJobId ? job.id === updatedContact.currentJobId : (job.customer_name && job.customer_name.trim().toLowerCase() === targetCustomerName.trim().toLowerCase()));
      if (isTarget) matchedJobIds.push(job.id);
    });

    if (matchedJobIds.length === 0) return;

    updateJobsState(
      prevJobs =>
        prevJobs.map((job) => {
          if (!matchedJobIds.includes(job.id)) return job;

          const changeAudit: string[] = [];
          if (updatedContact.customer_name && updatedContact.customer_name !== job.customer_name) {
            changeAudit.push(`Name: "${job.customer_name}" ➔ "${updatedContact.customer_name}"`);
          }
          if (updatedContact.customer_email !== undefined && updatedContact.customer_email !== job.customer_email) {
            changeAudit.push(`Email: "${job.customer_email || 'none'}" ➔ "${updatedContact.customer_email || 'none'}"`);
          }
          if (updatedContact.customer_phone !== undefined && updatedContact.customer_phone !== job.customer_phone) {
            changeAudit.push(`Phone: "${job.customer_phone || 'none'}" ➔ "${updatedContact.customer_phone || 'none'}"`);
          }
          if (updatedContact.project_address !== undefined && updatedContact.project_address !== job.project_address) {
            changeAudit.push(`Address: "${job.project_address || 'none'}" ➔ "${updatedContact.project_address || 'none'}"`);
          }

          return {
            ...job,
            customer_name: updatedContact.customer_name !== undefined ? updatedContact.customer_name : job.customer_name,
            customer_email: updatedContact.customer_email !== undefined ? updatedContact.customer_email : job.customer_email,
            customer_phone: updatedContact.customer_phone !== undefined ? updatedContact.customer_phone : job.customer_phone,
            project_address: updatedContact.project_address !== undefined ? updatedContact.project_address : job.project_address,
            audit_logs: [
              {
                id: `a-contact-${Date.now()}-${job.id}`,
                action: 'Customer Contact Info Updated',
                performedBy: currentStaff.name,
                timestamp: nowIso,
                details: changeAudit.length > 0 ? changeAudit.join('; ') : 'Contact information saved.'
              },
              ...job.audit_logs
            ]
          };
        }),
      matchedJobIds
    );
  };

  // Get active selected customer job object
  const activeCustomerJob = jobs.find(j => j.id === selectedCustomerId) || jobs[0];

  // 1. Loading state while checking Firebase Auth status
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white p-4">
        <div className="w-10 h-10 border-3 border-blue-500/20 border-t-blue-400 rounded-full animate-spin mb-4" />
        <div className="text-center space-y-1">
          <p className="text-sm font-semibold tracking-wide text-white font-sans">Connecting to My Plan Store OS...</p>
          <p className="text-xs text-slate-400 font-mono">Verifying authentication & security session</p>
        </div>
      </div>
    );
  }

  // 2. Gate access: Require user to be authenticated and have a verified email address
  const isAuthRequired = !isDemoModeBypassed && (!authUser || !authEmailVerified);
  if (isAuthRequired) {
    return (
      <AuthScreen
        currentUser={authUser}
        remoteLogoutNotice={remoteLogoutNotice}
        onDismissRemoteLogoutNotice={() => setRemoteLogoutNotice(null)}
        onAuthenticated={async (user) => {
          markAuthSessionActive(user.uid);
          setRemoteLogoutNotice(null);
          setAuthUser(user);
          setAuthEmailVerified(true);
          setIsDemoModeBypassed(false);
          try {
            const matched = await syncAuthToStaffUser(user, staffListRef.current);
            const pendingMatch = pendingStaffMutationRef.current[matched.id];
            const reconciledMatched =
              pendingMatch && (Date.now() - pendingMatch.atMs) <= 30000
                ? { ...matched, ...pendingMatch.staff, id: matched.id }
                : matched;
            const layoutPref = reconciledMatched.preferredLayout || getStoredPreferredLayout(reconciledMatched.id || reconciledMatched.email);
            const hydrated = { ...reconciledMatched, preferredLayout: layoutPref };
            sessionLoginAtRef.current = Date.now();
            initialForceLogoutAtRef.current = reconciledMatched.forceLogoutAt || null;
            setAuthenticatedStaff(hydrated);
            setCurrentStaff(hydrated);
            saveStoredActiveStaffId(hydrated.id);
            setStaffList(prev => {
              const exists = prev.some(
                s => s.id === hydrated.id ||
                  (s.email && hydrated.email && s.email.toLowerCase().trim() === hydrated.email.toLowerCase().trim())
              );
              const next = exists
                ? prev.map(s =>
                    s.id === hydrated.id ||
                    (s.email && hydrated.email && s.email.toLowerCase().trim() === hydrated.email.toLowerCase().trim())
                      ? { ...s, ...hydrated }
                      : s
                  )
                : [...prev, hydrated];
              staffListRef.current = next;
              saveStoredStaff(next);
              return next;
            });
          } catch (err) {
            console.warn('[Auth] Staff profile sync notice:', err);
          }
        }}
        onBypassDemo={() => setIsDemoModeBypassed(true)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 selection:bg-blue-500 selection:text-white flex flex-col">
      
      {/* Stale-Cache / New Build Auto-Update Banner */}
      {availableUpdateVersion && (
        <div className="bg-cyan-950 border-b border-cyan-500/60 px-4 py-2.5 text-xs text-cyan-100 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider bg-cyan-400 text-slate-950 px-2 py-0.5 rounded text-[10px] font-mono">
              Update Ready ({availableUpdateVersion})
            </span>
            <span className="font-medium">
              A newer version of My Plan Store OS is live (includes global sound &amp; push notifications). Refresh now to load the latest build.
            </span>
          </div>
          <button
            type="button"
            onClick={handleForceRefreshLatestVersion}
            className="text-xs font-extrabold text-slate-950 bg-cyan-400 hover:bg-cyan-300 px-3.5 py-1 rounded-lg transition shadow-xs cursor-pointer"
          >
            Load Latest Version
          </button>
        </div>
      )}

      {/* Guest Demo Mode Banner if user bypassed authentication to inspect system */}
      {isDemoModeBypassed && !authUser && (
        <div className="bg-amber-950 border-b border-amber-800 px-4 py-2 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded text-[10px] font-mono">
              Guest Preview Mode
            </span>
            <span>You are browsing the workspace in demo mode. Sign in to link your verified employee credentials.</span>
          </div>
          <button
            onClick={() => setIsDemoModeBypassed(false)}
            className="text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 px-3 py-1 rounded-lg transition shadow-xs cursor-pointer"
          >
            Employee Sign In / Sign Up
          </button>
        </div>
      )}

      {/* Top OS Header Bar */}
      <HeaderNav
        userRole={userRole}
        setUserRole={setUserRole}
        currentStaff={currentStaff}
        authenticatedStaff={authenticatedStaff}
        setCurrentStaff={handleSelectStaff}
        staffList={staffList}
        timeCards={timeCards}
        devCards={devCards}
        nowTimestamp={nowTimestamp}
        selectedCustomerId={selectedCustomerId}
        setSelectedCustomerId={setSelectedCustomerId}
        jobs={jobs}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onToggleNotificationRead={handleToggleNotificationRead}
        onDeleteNotification={handleDeleteNotification}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onClearAllNotifications={handleClearAllNotifications}
        onClearReadNotifications={handleClearReadNotifications}
        onSelectJob={handleOpenJobDetail}
        onOpenNewJobModal={() => {
          if (!canUserCreateJob(currentStaff)) {
            alert('Permission Restricted: Only Kyle, Jason Barnett, or Greg Hyatt are authorized to create a new job.');
            return;
          }
          setIsNewJobModalOpen(true);
        }}
        onOpenStaffManagement={() => setIsStaffManagementOpen(true)}
        onResetData={handleResetData}
        onOpenKyleInbox={() => setIsKyleInboxOpen(true)}
        onOpenHelpDesk={() => setIsHelpDeskModalOpen(true)}
        unreadHelpDeskCount={unreadHelpDeskCount}
        onJumpToHelpDeskTicket={handleJumpToHelpDeskTicket}
        onOpenBroadcastMessage={handleOpenBroadcastMessage}
        onToggleChat={() => {
          setIsChatOpen(prev => !prev);
        }}
        onQuickMessageStaff={handleQuickMessageStaff}
        isChatOpen={isChatOpen}
        unreadChatCount={unreadChatCount}
        notificationPreferences={notificationPrefs}
        onOpenNotificationSettings={() => setIsNotificationSettingsOpen(true)}
        onUpdateNotificationPreferences={handleUpdateNotificationPreferences}
        authUser={authUser}
        onSignOut={handleSignOut}
      />

      {/* Live Account Inspection Banner when Greg, Kyle, Jason, or Drew switches into another drafter's account */}
      {authenticatedStaff && currentStaff.id !== authenticatedStaff.id && canSwitchStaffAccounts(authenticatedStaff) && (() => {
        const inspectedOnline = isStaffOnlineWithActivity(currentStaff, jobs, timeCards, devCards, nowTimestamp);
        const inspectedShift = timeCards.find(
          tc => isShiftForStaff(tc, currentStaff) && (tc.status === 'clocked_in' || tc.status === 'on_break')
        );
        const inspectedWork = getStaffActiveWork(currentStaff, jobs, devCards, nowTimestamp);
        const ownWork = getStaffActiveWork(authenticatedStaff, jobs, devCards, nowTimestamp);
        const switchableStaff = staffList.filter(s => !isLegacyMockStaffDoc(s));

        return (
          <div className="bg-indigo-950 text-indigo-100 border-b border-indigo-700/80 px-4 sm:px-6 lg:px-8 py-2.5 shadow-sm">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="bg-indigo-500 text-white font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded shrink-0">
                  Inspecting Account
                </span>
                <span className="font-bold text-white text-sm">{currentStaff.name}</span>

                {inspectedOnline ? (
                  <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Logged In Now
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-full font-mono text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    Offline{currentStaff.lastSeenAt ? ` • Last seen ${formatRelativeLastSeen(currentStaff.lastSeenAt, nowTimestamp)}` : ''}
                  </span>
                )}

                {inspectedShift ? (
                  <span className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold border ${
                    inspectedShift.status === 'on_break'
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      : 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                  }`}>
                    {inspectedShift.status === 'on_break'
                      ? 'On Break'
                      : `Clocked In (${formatTimeOnly(inspectedShift.clockInTime)})`}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full font-mono text-[11px] bg-slate-900/70 text-slate-400 border border-slate-700/80">
                    Not Clocked In
                  </span>
                )}

                {inspectedWork.activeItem ? (
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-medium ${
                    inspectedWork.activeItem.isPaused
                      ? 'bg-amber-950/70 border-amber-600/60 text-amber-200'
                      : 'bg-emerald-950/80 border-emerald-500/60 text-emerald-100'
                  }`}>
                    <span>{inspectedWork.activeItem.isPaused ? '⏸ Paused:' : '▶ Working on:'}</span>
                    <strong className="text-white">{inspectedWork.activeItem.label}</strong>
                    {inspectedWork.activeItem.sublabel && (
                      <span className="text-emerald-200/80 hidden md:inline">({inspectedWork.activeItem.sublabel})</span>
                    )}
                    <span className="font-mono font-bold text-emerald-300 ml-1">
                      {formatSecondsToHHMMSS(inspectedWork.activeItem.elapsedSeconds)}
                    </span>
                  </span>
                ) : (
                  <span className="text-indigo-200/80 font-mono text-[11px]">
                    No active timer • {inspectedWork.assignedJobsCount} active {inspectedWork.assignedJobsCount === 1 ? 'plan' : 'plans'} • {inspectedWork.openTasksCount} open {inspectedWork.openTasksCount === 1 ? 'task' : 'tasks'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {ownWork.activeItem && !ownWork.activeItem.isPaused && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 font-mono text-[11px] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Your Timer Running:</span>
                    <strong className="text-white font-sans">{ownWork.activeItem.label}</strong>
                    <span className="text-emerald-300 font-bold">
                      {formatSecondsToHHMMSS(ownWork.activeItem.elapsedSeconds)}
                    </span>
                  </span>
                )}

                <select
                  aria-label="Switch inspected drafter account"
                  value={currentStaff.id}
                  onChange={(e) => {
                    const next = switchableStaff.find(s => s.id === e.target.value);
                    if (next) {
                      handleSelectStaff(next);
                      if (next.id !== authenticatedStaff.id) {
                        setUserRole('drafter');
                      }
                    }
                  }}
                  className="bg-slate-900 text-white border border-indigo-500/50 rounded-lg px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-indigo-400 cursor-pointer"
                >
                  {switchableStaff.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.id === authenticatedStaff.id ? ' (My Account)' : isStaffOnlineWithActivity(s, jobs, timeCards, devCards, nowTimestamp) ? ' ● Online' : ' (Offline)'}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleSelectStaff(authenticatedStaff)}
                  className="bg-white hover:bg-indigo-50 text-indigo-950 font-bold px-3 py-1 rounded-lg transition shadow-xs cursor-pointer"
                >
                  Return to {authenticatedStaff.name.split(' ')[0]}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Clock-In, Break & Clock-Out Bar (Accessible to all employees, with special manager view for Jason) */}
      {userRole !== 'customer' && (
        <TimeClockBar
          currentStaff={currentStaff}
          authenticatedStaff={authenticatedStaff}
          isInspectingOtherAccount={Boolean(authenticatedStaff && currentStaff.id !== authenticatedStaff.id)}
          staffList={staffList}
          timeCards={timeCards}
          jobs={jobs}
          devCards={devCards}
          devEntries={devEntries}
          onClockIn={handleClockIn}
          onStartBreak={handleStartBreak}
          onUpdateBreakNote={handleUpdateActiveBreakNote}
          onResumeFromBreak={handleResumeFromBreak}
          onClockOut={handleClockOut}
          onSignOutCurrentDevice={handleSignOut}
          onOpenTimeCardModal={(staffId) => {
            setTimeCardModalStaffId(staffId || currentStaff.id);
            setIsTimeCardModalOpen(true);
          }}
          onQuickMessageStaff={handleQuickMessageStaff}
          pausedJobsNotice={pausedJobsNotice}
          onClearPausedNotice={() => setPausedJobsNotice(null)}
        />
      )}

      {/* Greg Hyatt Dedicated Project Dev Time Cards (MPS OS Dev, BigX Media Dev, Sound Extraction Dev, Other Dev, FB Media Dev) */}
      {isUserGregHyatt(currentStaff) && userRole !== 'customer' && (() => {
        const activeGregShift = timeCards.find(
          s => (isShiftForStaff(s, currentStaff) || s.staffName.toLowerCase().includes('greg hyatt')) && 
               (s.status === 'clocked_in' || s.status === 'on_break')
        );
        const isClockedIn = Boolean(activeGregShift);
        const isOnBreak = activeGregShift?.status === 'on_break';

        return (
          <GregDevProjectCardsSection
            currentStaff={currentStaff}
            isClockedIn={isClockedIn}
            isOnBreak={isOnBreak}
            devCards={devCards}
            devEntries={devEntries}
            onUpdateDevCards={handleSyncDevCards}
            onUpdateDevEntries={handleSyncDevEntries}
            onStartDevCardTimer={handleStartDevCardTimer}
            onStopDevCardTimer={handleStopDevCardTimer}
            onUpdateDevCardNotes={handleUpdateDevCardNotes}
            onAddDevCard={handleAddDevCard}
            onDismissDevCard={handleDismissDevCard}
            onOpenReviewModal={() => setIsDevReviewModalOpen(true)}
            activeShiftId={activeGregShift?.id}
          />
        );
      })()}

      {/* Greg Hyatt Exclusive Help Desk Boards: Issue Tracker & Suggestions */}
      {isGregOnlyView && userRole !== 'customer' && (
        <GregHelpDeskBoardsSection
          tickets={helpDeskTickets}
          currentStaff={currentStaff}
          highlightedTicketId={highlightedHelpDeskTicketId}
          onClearHighlight={() => setHighlightedHelpDeskTicketId(null)}
          onReplyToTicket={handleReplyToHelpDeskTicket}
          onUpdateTicketStatus={handleUpdateHelpDeskTicketStatus}
          onMarkTicketRead={handleMarkHelpDeskTicketRead}
          onDeleteTicket={handleDeleteHelpDeskTicket}
          onOpenNewTicketModal={() => setIsHelpDeskModalOpen(true)}
        />
      )}

      {/* Unread Team Broadcast Announcement Banner from Greg Hyatt (visible to all recipients until read) */}
      {userRole !== 'customer' && unreadBroadcastMessages.length > 0 && (() => {
        const latestBroadcast = unreadBroadcastMessages[0];
        const shotCount = latestBroadcast.attachments?.length || 0;
        return (
          <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-amber-950/90 border-b border-amber-500/50 text-amber-50 shadow-md">
            <div className="w-full px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 shrink-0">
                      Team Broadcast from Greg Hyatt
                    </span>
                    {unreadBroadcastMessages.length > 1 && (
                      <span className="text-[10px] font-mono font-bold text-amber-200 bg-amber-500/15 border border-amber-400/40 px-1.5 py-0.5 rounded">
                        +{unreadBroadcastMessages.length - 1} more unread
                      </span>
                    )}
                    {shotCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-200 bg-slate-900/80 border border-amber-500/40 px-1.5 py-0.5 rounded">
                        <ImageIcon className="w-3 h-3 text-amber-400" />
                        <span>{shotCount} screenshot{shotCount > 1 ? 's' : ''}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-100 mt-0.5 truncate">
                    {latestBroadcast.broadcastSubject ? (
                      <>
                        <strong className="text-amber-200">{latestBroadcast.broadcastSubject}:</strong>{' '}
                        {latestBroadcast.text}
                      </>
                    ) : (
                      latestBroadcast.text
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveBroadcastViewerMsg(latestBroadcast)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-xs transition cursor-pointer"
                >
                  <span>{shotCount > 0 ? 'View Message & Screenshot' : 'Read Broadcast'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkBroadcastRead(latestBroadcast.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold border border-slate-700 transition cursor-pointer"
                  title="Mark broadcast as read"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Mark Read</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Main OS View Switcher */}
      <main className="flex-1">
        <ErrorBoundary fallbackTitle="Workspace View Error">
          {userRole === 'drafter' || (userRole === 'admin' && isFinancialRestrictedStaff(currentStaff)) ? (
            !isUserGregHyatt(currentStaff) ? (
              <DrafterDashboard
                jobs={jobs}
                currentStaff={currentStaff}
                staffList={staffList}
                onUpdateStatus={handleUpdateJobStatus}
                onToggleRoadblock={handleToggleRoadblock}
                onSelectJob={handleOpenJobDetail}
                onOpenNewJobModal={() => setIsNewJobModalOpen(true)}
                onStartTimer={handleStartTimer}
                onStopTimer={handleStopTimer}
                onOpenDelegateModal={(job) => setJobToDelegate(job)}
                onOpenCompleteTaskModal={(task, job) => setTaskToComplete({ task, job })}
                onUpdateTaskStatus={handleUpdateTaskStatus}
                onApproveTaskReview={handleApproveTaskReview}
                onRequestTaskRevision={handleRequestTaskRevision}
                onDeleteDelegatedTask={handleDeleteDelegatedTask}
                onReassignDelegatedTask={handleReassignDelegatedTask}
                onEditDelegatedTask={(task, job) => setTaskToEditDelegation({ task, job })}
                onDeleteJob={handleDeleteJob}
                onOpenKyleInbox={() => setIsKyleInboxOpen(true)}
                onSaveDefaultLayout={handleUpdatePreferredLayout}
                onUpdateCustomerContact={handleUpdateCustomerContact}
                nowTimestamp={nowTimestamp}
                devCards={devCards}
                devEntries={devEntries}
                onOpenDevReviewModal={() => setIsDevReviewModalOpen(true)}
                onAddJobNote={handleAddJobNote}
                onOpenHelpDesk={() => setIsHelpDeskModalOpen(true)}
                isInspectingOtherAccount={Boolean(authenticatedStaff && currentStaff.id !== authenticatedStaff.id)}
                authenticatedStaff={authenticatedStaff}
              />
            ) : (
              <div className="pb-10" />
            )
          ) : userRole === 'admin' ? (
            <AdminBillingDashboard
              jobs={jobs}
              currentStaff={currentStaff}
              staffList={staffList}
              onOpenStaffManagement={() => setIsStaffManagementOpen(true)}
              onUpdateStatus={handleUpdateJobStatus}
              onToggleRoadblock={handleToggleRoadblock}
              onSelectJob={handleOpenJobDetail}
              onUpdateJob={handleDirectJobUpdate}
              onDispatchNotifications={handleDispatchNotifications}
              nowTimestamp={nowTimestamp}
              payrollEntries={payrollEntries}
              onSavePayrollEntry={handleSavePayrollEntry}
              onDeletePayrollEntry={handleDeletePayrollEntry}
              devCards={devCards}
              devEntries={devEntries}
              onOpenDevReviewModal={() => setIsDevReviewModalOpen(true)}
            />
          ) : (
            activeCustomerJob ? (
              <CustomerPortal
                job={activeCustomerJob}
                allJobs={jobs}
                onAddComment={(text, loc) => handleAddComment(activeCustomerJob.id, text, loc)}
                onApprovePhase={() => handleApprovePhase(activeCustomerJob.id)}
                onRequestRevision={(notes) => handleRequestRevision(activeCustomerJob.id, notes)}
                onUpdateCustomerContact={handleUpdateCustomerContact}
              />
            ) : (
              <div className="p-12 text-center text-slate-500">No active customer jobs found.</div>
            )
          )}
        </ErrorBoundary>
      </main>

      {/* MODAL 1: Drafter Job Detail & Control Workspace */}
      {selectedJobForDetail && (
        <JobDetailModal
          job={selectedJobForDetail}
          allJobs={jobs}
          onClose={() => {
            setSelectedJobForDetail(null);
            setJobDetailHighlightCommentId(undefined);
          }}
          onUpdateJob={handleDirectJobUpdate}
          onUpdateCustomerContact={handleUpdateCustomerContact}
          onDispatchNotifications={handleDispatchNotifications}
          onTriggerEmail={(email) => setEmailModalData(email)}
          onStartTimer={handleStartTimer}
          onStopTimer={handleStopTimer}
          canAccessFinancials={canUserViewFinancials(currentStaff)}
          canDelegate={Boolean(currentStaff.canDelegate || authenticatedStaff?.canDelegate)}
          onOpenDelegateModal={(job) => setJobToDelegate(job)}
          onOpenCompleteTaskModal={(task, job) => setTaskToComplete({ task, job })}
          onUpdateTaskStatus={handleUpdateTaskStatus}
          onApproveTaskReview={handleApproveTaskReview}
          onRequestTaskRevision={handleRequestTaskRevision}
          onDeleteDelegatedTask={handleDeleteDelegatedTask}
          onEditDelegatedTask={(task, job) => setTaskToEditDelegation({ task, job })}
          onDeleteJob={handleDeleteJob}
          currentStaff={currentStaff}
          staffList={staffList}
          timeCards={timeCards}
          devCards={devCards}
          initialTab={jobDetailInitialTab}
          initialHighlightCommentId={jobDetailHighlightCommentId}
          nowTimestamp={nowTimestamp}
        />
      )}

      {/* MODAL 2: Automated Email Simulator Modal */}
      <EmailSimulatorModal
        email={emailModalData}
        onClose={() => setEmailModalData(null)}
        onSend={() => {
          alert(`Automated notification email successfully sent to ${emailModalData?.recipientEmail}!`);
          setEmailModalData(null);
        }}
      />

      {/* MODAL 3: New Job Intake Modal */}
      <NewJobModal
        isOpen={isNewJobModalOpen}
        onClose={() => setIsNewJobModalOpen(false)}
        onCreateJob={handleCreateJob}
        staffList={staffList}
        currentStaff={currentStaff}
      />

      {/* MODAL 4: Delegate Work Modal */}
      {jobToDelegate && (
        <DelegateWorkModal
          isOpen={!!jobToDelegate}
          onClose={() => setJobToDelegate(null)}
          job={jobToDelegate}
          currentStaff={currentStaff}
          authenticatedStaff={authenticatedStaff}
          staffList={staffList}
          timeCards={timeCards}
          jobs={jobs}
          devCards={devCards}
          nowTimestamp={nowTimestamp}
          onDelegateTask={handleDelegateTask}
        />
      )}

      {/* MODAL 4b: Edit / Reassign Delegated Component Modal (Kyle & Jason Only) */}
      {taskToEditDelegation && canUserEditDelegation(currentStaff) && (
        <EditDelegationModal
          isOpen={!!taskToEditDelegation}
          onClose={() => setTaskToEditDelegation(null)}
          task={taskToEditDelegation.task}
          job={taskToEditDelegation.job}
          currentStaff={currentStaff}
          staffList={staffList}
          timeCards={timeCards}
          jobs={jobs}
          devCards={devCards}
          nowTimestamp={nowTimestamp}
          onSaveDelegationEdit={handleEditDelegatedTask}
        />
      )}

      {/* MODAL 4c: Re-Delegation Confirmation Modal */}
      <DelegationReassignedConfirmModal
        confirmation={delegationReassignConfirm}
        onClose={() => setDelegationReassignConfirm(null)}
      />

      {/* MODAL 5: Mark Task Completed & Submit for Review Modal */}
      {taskToComplete && (
        <CompleteTaskModal
          isOpen={!!taskToComplete}
          onClose={() => setTaskToComplete(null)}
          task={taskToComplete.task}
          job={taskToComplete.job}
          currentStaff={currentStaff}
          onCompleteTask={handleCompleteTask}
        />
      )}

      {/* MODAL 6: Prompt Required Note To Start Timer Modal */}
      {timerPromptJob && (
        <StartTimerModal
          isOpen={!!timerPromptJob}
          onClose={() => setTimerPromptJob(null)}
          job={timerPromptJob.job}
          currentStaff={currentStaff}
          initialNote={timerPromptJob.initialNote}
          onConfirmStartTimer={(jobId, taskNote) => handleStartTimer(jobId, taskNote)}
        />
      )}

      {/* MODAL 6b: Required Note To Stop Timer Modal */}
      {stopTimerPromptJob && (
        <StopTimerModal
          isOpen={!!stopTimerPromptJob}
          onClose={() => setStopTimerPromptJob(null)}
          job={stopTimerPromptJob.job}
          currentStaff={currentStaff}
          initialNote={stopTimerPromptJob.initialNote}
          nowTimestamp={nowTimestamp}
          onConfirmStopTimer={(jobId, completedNote) => handleConfirmStopTimer(jobId, completedNote)}
        />
      )}

      {/* MODAL 7: Kyle's Delegation Return Review Inbox Modal */}
      <KyleDelegationInboxModal
        isOpen={isKyleInboxOpen}
        onClose={() => setIsKyleInboxOpen(false)}
        jobs={jobs}
        currentStaff={currentStaff}
        staffList={staffList}
        onSelectJob={(job) => {
          setSelectedJobForDetail(job);
          setIsKyleInboxOpen(false);
        }}
        onApproveTaskReview={handleApproveTaskReview}
        onRequestTaskRevision={handleRequestTaskRevision}
        onDeleteDelegatedTask={handleDeleteDelegatedTask}
        onOpenRevisionModal={(task, job) => {
          if (job) {
            setSelectedJobForDetail(job);
            setIsKyleInboxOpen(false);
          }
        }}
      />

      {/* WIDGET: General Studio Team Chat Widget */}
      <GeneralChatWidget
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        messages={chatMessages}
        currentStaff={currentStaff}
        staffList={staffList}
        jobs={jobs}
        onSendMessage={handleSendChatMessage}
        onDeleteMessage={handleDeleteChatMessage}
        onDeleteMultipleMessages={handleDeleteMultipleChatMessages}
        onRestoreHiddenMessages={handleRestoreHiddenChatMessages}
        onSelectJob={(job) => setSelectedJobForDetail(job)}
        onMarkAsRead={handleMarkChatRead}
        syncingMessageIds={syncingChatMessageIds}
        failedMessageIds={failedChatMessageIds}
        onRetrySendMessage={handleRetrySendChatMessage}
        unreadHelpDeskTicketCount={isGregOnlyView ? unreadHelpDeskCount : 0}
        onJumpToHelpDeskTicket={isGregOnlyView ? handleJumpToHelpDeskTicket : undefined}
        onOpenHelpDesk={() => setIsHelpDeskModalOpen(true)}
        onOpenNotificationSettings={() => setIsNotificationSettingsOpen(true)}
        notificationSoundEnabled={notificationPrefs.soundEnabled && !notificationPrefs.doNotDisturb}
        onlyNotifyOnMentions={notificationPrefs.onlyNotifyOnMentions}
        onToggleOnlyNotifyOnMentions={() => {
          const nextOnly = !notificationPrefs.onlyNotifyOnMentions;
          handleUpdateNotificationPreferences({
            ...notificationPrefs,
            onlyNotifyOnMentions: nextOnly,
            categories: nextOnly
              ? {
                  ...notificationPrefs.categories,
                  mentions: { ...notificationPrefs.categories.mentions, enabled: true },
                }
              : notificationPrefs.categories,
          });
        }}
        isGregOnly={isGregOnlyView}
        onOpenBroadcastModal={
          isGregOnlyView
            ? (draft) => {
                setBroadcastInitialDraft(draft || '');
                setIsGregBroadcastModalOpen(true);
              }
            : undefined
        }
        onViewBroadcast={(msg) => setActiveBroadcastViewerMsg(msg)}
        timeCards={timeCards}
        devCards={devCards}
        nowTimestamp={nowTimestamp}
        prefillMentionName={chatPrefillMentionName}
        onClearPrefillMention={() => setChatPrefillMentionName(null)}
      />

      {/* MODAL: Greg Hyatt ONLY Team Broadcast Composer */}
      {isGregOnlyView && (
        <GregBroadcastModal
          isOpen={isGregBroadcastModalOpen}
          onClose={() => {
            setIsGregBroadcastModalOpen(false);
            setBroadcastInitialDraft('');
          }}
          currentStaff={currentStaff}
          staffList={staffList}
          isGregOnly={isGregOnlyView}
          initialDraft={broadcastInitialDraft}
          onSendBroadcast={handleSendBroadcastMessage}
          onOpenChatAfterSend={() => setIsChatOpen(true)}
        />
      )}

      {/* MODAL: Team Broadcast & Screenshot Reader */}
      <BroadcastViewerModal
        message={activeBroadcastViewerMsg}
        onClose={() => setActiveBroadcastViewerMsg(null)}
        isUnread={Boolean(
          activeBroadcastViewerMsg &&
            !doesNameMatchStaff(activeBroadcastViewerMsg.senderName, currentStaff) &&
            activeBroadcastViewerMsg.senderId !== currentStaff.id &&
            !(activeBroadcastViewerMsg.readByStaffIds || []).includes(currentStaff.id)
        )}
        onMarkAsRead={(messageId) => handleMarkBroadcastRead(messageId)}
        onOpenInChat={() => setIsChatOpen(true)}
      />

      {/* MODAL: Help Desk Ticket Submission Modal */}
      <HelpDeskModal
        isOpen={isHelpDeskModalOpen}
        onClose={() => setIsHelpDeskModalOpen(false)}
        currentStaff={currentStaff}
        existingTickets={helpDeskTickets}
        onSubmitTicket={handleSubmitHelpDeskTicket}
      />

      {/* MODAL 8: Staff & Permissions Management Modal */}
      <StaffManagementModal
        isOpen={isStaffManagementOpen}
        onClose={() => setIsStaffManagementOpen(false)}
        staffList={staffList}
        currentStaff={currentStaff}
        jobs={jobs}
        timeCards={timeCards}
        devCards={devCards}
        nowTimestamp={nowTimestamp}
        readOnly={!canUserManageStaff(authenticatedStaff || currentStaff)}
        canSwitchAccounts={canSwitchStaffAccounts(authenticatedStaff || currentStaff)}
        onSwitchToStaff={(staff) => {
          handleSelectStaff(staff);
          if (authenticatedStaff && staff.id !== authenticatedStaff.id) {
            setUserRole('drafter');
          }
        }}
        onAddStaff={handleAddStaff}
        onUpdateStaff={handleUpdateStaff}
        onPatchStaffFields={handlePatchStaffFields}
        onDeleteStaff={handleDeleteStaff}
        onResetStaff={handleResetStaff}
      />

      {/* MODAL 9: Employee Time Cards & Weekly Hours Modal (with CSV export) */}
      <TimeCardModal
        isOpen={isTimeCardModalOpen}
        onClose={() => setIsTimeCardModalOpen(false)}
        currentStaff={currentStaff}
        staffList={staffList}
        timeCards={timeCards}
        jobs={jobs}
        devEntries={devEntries}
        devCards={devCards}
        initialSelectedStaffId={timeCardModalStaffId}
        onUpdateTimeCards={handleSyncTimeCards}
      />

      {/* MODAL 10: Greg Hyatt Dev Project Time Entries Review & CSV Export Modal */}
      <GregDevTimeReviewModal
        isOpen={isDevReviewModalOpen}
        onClose={() => setIsDevReviewModalOpen(false)}
        currentStaff={currentStaff}
        devEntries={devEntries}
        devCards={devCards}
        timeCards={timeCards}
        jobs={jobs}
        onUpdateDevEntries={handleSyncDevEntries}
      />

      {/* MODAL 11: Global Per-User Notification, Sound & Push Preferences Modal */}
      <NotificationSettingsModal
        isOpen={isNotificationSettingsOpen}
        onClose={() => setIsNotificationSettingsOpen(false)}
        staff={activeNotifOwner}
        preferences={notificationPrefs}
        onUpdatePreferences={handleUpdateNotificationPreferences}
        onSendTestNotification={handleSendTestNotification}
      />

      {/* LIVE FLOATING NOTIFICATION TOAST POPUPS (Global for all users) */}
      <LiveNotificationToasts
        toasts={liveToasts}
        onDismiss={handleDismissLiveToast}
        onClickToast={(toast) => {
          handleDismissLiveToast(toast.id);
          handleOpenNotificationTarget(toast.notification);
        }}
        onOpenSettings={() => setIsNotificationSettingsOpen(true)}
      />

    </div>
  );
}
