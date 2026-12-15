import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  X, 
  Send, 
  MessageSquare, 
  AtSign, 
  Hash, 
  Reply, 
  ExternalLink, 
  Search, 
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Maximize2, 
  Minimize2, 
  Trash2,
  FileText, 
  CheckCheck, 
  CheckSquare,
  Square,
  RefreshCw,
  AlertCircle,
  LifeBuoy,
  Bug,
  Lightbulb,
  Image as ImageIcon,
  ArrowUpRight,
  RotateCcw,
  Volume2,
  VolumeX,
  Megaphone,
  Eye,
  Users,
  Coffee,
  AlertTriangle
} from 'lucide-react';
import { ChatAttachment, ChatMessage, Job, StaffUser, TimeCardShift, GregDevProjectCard } from '../types';
import { STAFF_USERS, isMessageRelevantForUser, doesNameMatchStaff } from '../data/mockData';
import { extractMentionedStaff, splitTextWithStaffMentions } from '../utils/mentionUtils';
import { isUserGregHyatt } from '../utils/gregDevTimeService';
import { getStaffAvailabilityStatus, getTeamAvailabilityRoster } from '../utils/timeUtils';
import { AvailabilityDot, AvailabilityBadge } from './TeamPresencePanel';
import { ChatScreenshotLightbox, ChatScreenshotThumbnail } from './BroadcastViewerModal';

const MAX_CHAT_MESSAGE_LENGTH = 2500;

interface GeneralChatWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  currentStaff: StaffUser;
  staffList?: StaffUser[];
  jobs: Job[];
  onSendMessage: (text: string, mentions?: string[], referencedJobNumbers?: string[], replyToId?: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  onDeleteMultipleMessages?: (messageIds: string[]) => void;
  onRestoreHiddenMessages?: (messageIds?: string[]) => void;
  onSelectJob: (job: Job) => void;
  onMarkAsRead: (messageIds?: string[]) => void;
  syncingMessageIds?: string[];
  failedMessageIds?: string[];
  onRetrySendMessage?: (messageId: string) => void;
  unreadHelpDeskTicketCount?: number;
  onJumpToHelpDeskTicket?: (ticketId?: string) => void;
  onOpenHelpDesk?: () => void;
  onOpenNotificationSettings?: () => void;
  notificationSoundEnabled?: boolean;
  onlyNotifyOnMentions?: boolean;
  onToggleOnlyNotifyOnMentions?: () => void;
  isGregOnly?: boolean;
  onOpenBroadcastModal?: (initialDraft?: string) => void;
  onViewBroadcast?: (msg: ChatMessage) => void;
  timeCards?: TimeCardShift[];
  devCards?: GregDevProjectCard[];
  nowTimestamp?: number;
  prefillMentionName?: string | null;
  onClearPrefillMention?: () => void;
}

interface ChatThread {
  root: ChatMessage;
  replies: ChatMessage[];
  allMessages: ChatMessage[];
  latestTimestampMs: number;
  unreadIds: string[];
  unreadReplyCount: number;
  isRootUnread: boolean;
  hasUnread: boolean;
}

export const GeneralChatWidget: React.FC<GeneralChatWidgetProps> = ({
  isOpen,
  onClose,
  messages,
  currentStaff,
  staffList,
  jobs,
  onSendMessage,
  onDeleteMessage,
  onDeleteMultipleMessages,
  onRestoreHiddenMessages,
  onSelectJob,
  onMarkAsRead,
  syncingMessageIds = [],
  failedMessageIds = [],
  onRetrySendMessage,
  unreadHelpDeskTicketCount = 0,
  onJumpToHelpDeskTicket,
  onOpenHelpDesk,
  onOpenNotificationSettings,
  notificationSoundEnabled = true,
  onlyNotifyOnMentions = false,
  onToggleOnlyNotifyOnMentions,
  isGregOnly = false,
  onOpenBroadcastModal,
  onViewBroadcast,
  timeCards = [],
  devCards = [],
  nowTimestamp = Date.now(),
  prefillMentionName = null,
  onClearPrefillMention
}) => {
  const effectiveStaffList = staffList && staffList.length > 0 ? staffList : STAFF_USERS;
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'mentions' | 'plans' | 'help_desk'>('all');
  const [isExpanded, setIsExpanded] = useState(false);
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [showJobPicker, setShowJobPicker] = useState(false);
  const [showTeamRosterInChat, setShowTeamRosterInChat] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [jobQuery, setJobQuery] = useState('');
  const [collapsedThreadIds, setCollapsedThreadIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteAllRead, setConfirmDeleteAllRead] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);

  // Multi-message select and bulk delete state
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const jobSearchInputRef = useRef<HTMLInputElement>(null);
  const mentionSearchInputRef = useRef<HTMLInputElement>(null);

  // Real-time team working availability summary
  const teamAvailability = useMemo(
    () => getTeamAvailabilityRoster(effectiveStaffList, jobs, timeCards, devCards, nowTimestamp),
    [effectiveStaffList, jobs, timeCards, devCards, nowTimestamp]
  );

  // Support clicking a teammate from the "Who's Working" header/bar to open chat with @Name prefilled
  useEffect(() => {
    if (!isOpen || !prefillMentionName) return;
    const cleanName = prefillMentionName.trim();
    if (!cleanName) return;
    setInputText(prev => {
      const mentionToken = `@${cleanName} `;
      if (prev.toLowerCase().includes(`@${cleanName.toLowerCase()}`)) {
        return prev;
      }
      const needsSpace = prev.length > 0 && !/\s$/.test(prev);
      return `${prev}${needsSpace ? ' ' : ''}${mentionToken}`.slice(0, MAX_CHAT_MESSAGE_LENGTH);
    });
    onClearPrefillMention?.();
    setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }, [isOpen, prefillMentionName]);

  // Auto scroll to bottom on new messages or when opened (without wiping unread green dots!)
  useEffect(() => {
    if (isOpen && !searchQuery) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  // Focus plan search input when plan picker opens
  useEffect(() => {
    if (showJobPicker) {
      setTimeout(() => {
        jobSearchInputRef.current?.focus();
      }, 50);
    }
  }, [showJobPicker]);

  // Focus mention search input when mention picker opens
  useEffect(() => {
    if (showMentionPicker) {
      setTimeout(() => {
        mentionSearchInputRef.current?.focus();
      }, 50);
    }
  }, [showMentionPicker]);

  // Auto-expand message textarea to comfortably fit multiple paragraphs without turning into an unbounded box
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 84), 220);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 220 ? 'auto' : 'hidden';
  }, [inputText, isOpen, isExpanded]);

  // Filter messages visible to current staff user (passes full messages list so nested thread chains stay intact)
  const userRelevantMessages = useMemo(
    () => messages.filter(msg => isMessageRelevantForUser(msg, currentStaff, jobs, messages)),
    [messages, currentStaff, jobs]
  );

  // Detect any relevant messages currently hidden for this staff user so they can restore them in 1 click
  const hiddenRelevantMessages = useMemo(
    () =>
      messages.filter(
        msg =>
          Array.isArray(msg.hiddenByStaffIds) &&
          msg.hiddenByStaffIds.includes(currentStaff.id) &&
          isMessageRelevantForUser(msg, currentStaff, jobs, messages, { includeHidden: true })
      ),
    [messages, currentStaff, jobs]
  );

  // Build nested conversation threads (parent + all associated nested replies)
  const threads: ChatThread[] = useMemo(() => {
    const byId = new Map<string, ChatMessage>(userRelevantMessages.map(m => [m.id, m]));

    // Trace any reply chain (including replies-to-replies) back to the root message in the thread
    const resolveRootId = (msg: ChatMessage): string => {
      const visited = new Set<string>([msg.id]);
      let curr = msg;
      while (curr.replyToId && byId.has(curr.replyToId) && !visited.has(curr.replyToId)) {
        visited.add(curr.replyToId);
        curr = byId.get(curr.replyToId)!;
      }
      return curr.id;
    };

    const grouped = new Map<string, { root: ChatMessage; replies: ChatMessage[] }>();

    // Register roots first
    for (const msg of userRelevantMessages) {
      const rootId = resolveRootId(msg);
      if (rootId === msg.id) {
        if (!grouped.has(msg.id)) {
          grouped.set(msg.id, { root: msg, replies: [] });
        }
      }
    }

    // Attach replies to their root thread
    for (const msg of userRelevantMessages) {
      const rootId = resolveRootId(msg);
      if (rootId !== msg.id) {
        const entry = grouped.get(rootId);
        if (entry) {
          entry.replies.push(msg);
        } else {
          grouped.set(msg.id, { root: msg, replies: [] });
        }
      }
    }

    const result: ChatThread[] = [];
    for (const { root, replies } of grouped.values()) {
      const sortedReplies = [...replies].sort(
        (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
      );
      const allMsgs = [root, ...sortedReplies];
      const latestTimestampMs = Math.max(
        ...allMsgs.map(m => new Date(m.timestamp || 0).getTime() || 0)
      );
      const isOwnMsg = (m: ChatMessage) =>
        m.senderId === currentStaff.id ||
        Boolean(m.senderAuthUid && currentStaff.authUid && m.senderAuthUid === currentStaff.authUid) ||
        doesNameMatchStaff(m.senderName, currentStaff);
      const isUnread = (m: ChatMessage) =>
        !isOwnMsg(m) && !(m.readByStaffIds || []).includes(currentStaff.id);
      const isRootUnread = isUnread(root);
      const unreadReplies = sortedReplies.filter(isUnread);
      const unreadIds = allMsgs.filter(isUnread).map(m => m.id);

      result.push({
        root,
        replies: sortedReplies,
        allMessages: allMsgs,
        latestTimestampMs,
        unreadIds,
        unreadReplyCount: unreadReplies.length,
        isRootUnread,
        hasUnread: unreadIds.length > 0
      });
    }

    // Order threads by latest activity so threads with fresh replies surface naturally
    result.sort((a, b) => a.latestTimestampMs - b.latestTimestampMs);
    return result;
  }, [userRelevantMessages, currentStaff]);

  if (!isOpen) return null;

  // Handle detecting '@' and '#' in typing
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputText(val);

    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, cursorPos);
    const words = textBeforeCursor.split(/\s/);
    const lastWord = words[words.length - 1];

    if (lastWord.startsWith('@')) {
      setShowMentionPicker(true);
      setShowJobPicker(false);
      setMentionQuery(lastWord.slice(1).toLowerCase());
    } else if (lastWord.startsWith('#')) {
      setShowJobPicker(true);
      setShowMentionPicker(false);
      setJobQuery(lastWord.slice(1).toLowerCase());
    } else {
      setShowMentionPicker(false);
      setShowJobPicker(false);
    }
  };

  // Insert a staff mention cleanly (supports tagging multiple drafters in a row, even after searching in picker)
  const handleInsertMention = (staffName: string) => {
    const el = inputRef.current;
    const rawCursor = el && typeof el.selectionStart === 'number' ? el.selectionStart : inputText.length;
    const cursorPos = Math.min(Math.max(rawCursor, 0), inputText.length);
    const textBeforeCursor = inputText.slice(0, cursorPos);
    const textAfterCursor = inputText.slice(cursorPos);

    let nextText: string;
    let nextCursorPos: number;

    if (/@[^@\s]*$/.test(textBeforeCursor)) {
      const updatedBefore = textBeforeCursor.replace(/@[^@\s]*$/, `@${staffName} `);
      nextText = updatedBefore + textAfterCursor;
      nextCursorPos = updatedBefore.length;
    } else if (/@[^@\s]*$/.test(inputText)) {
      const updated = inputText.replace(/@[^@\s]*$/, `@${staffName} `);
      nextText = updated;
      nextCursorPos = updated.length;
    } else {
      const needsSpace = textBeforeCursor.length > 0 && !/\s$/.test(textBeforeCursor);
      const insertion = `${needsSpace ? ' ' : ''}@${staffName} `;
      nextText = textBeforeCursor + insertion + textAfterCursor;
      nextCursorPos = textBeforeCursor.length + insertion.length;
    }

    setInputText(nextText.slice(0, MAX_CHAT_MESSAGE_LENGTH));
    setShowMentionPicker(false);
    setMentionQuery('');

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const clamped = Math.min(nextCursorPos, MAX_CHAT_MESSAGE_LENGTH);
        inputRef.current.setSelectionRange(clamped, clamped);
      }
    }, 30);
  };

  // Insert an MPS Job link
  const handleInsertJob = (jobNumber: string) => {
    const el = inputRef.current;
    const rawCursor = el && typeof el.selectionStart === 'number' ? el.selectionStart : inputText.length;
    const cursorPos = Math.min(Math.max(rawCursor, 0), inputText.length);
    const textBeforeCursor = inputText.slice(0, cursorPos);
    const textAfterCursor = inputText.slice(cursorPos);

    let nextText: string;
    let nextCursorPos: number;

    if (/#[^#\s]*$/.test(textBeforeCursor)) {
      const updatedBefore = textBeforeCursor.replace(/#[^#\s]*$/, `#${jobNumber} `);
      nextText = updatedBefore + textAfterCursor;
      nextCursorPos = updatedBefore.length;
    } else if (/#[^#\s]*$/.test(inputText)) {
      const updated = inputText.replace(/#[^#\s]*$/, `#${jobNumber} `);
      nextText = updated;
      nextCursorPos = updated.length;
    } else {
      const needsSpace = textBeforeCursor.length > 0 && !/\s$/.test(textBeforeCursor);
      const insertion = `${needsSpace ? ' ' : ''}#${jobNumber} `;
      nextText = textBeforeCursor + insertion + textAfterCursor;
      nextCursorPos = textBeforeCursor.length + insertion.length;
    }

    setInputText(nextText.slice(0, MAX_CHAT_MESSAGE_LENGTH));
    setShowJobPicker(false);
    setJobQuery('');

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const clamped = Math.min(nextCursorPos, MAX_CHAT_MESSAGE_LENGTH);
        inputRef.current.setSelectionRange(clamped, clamped);
      }
    }, 30);
  };

  // Submit message
  const handleSend = () => {
    if (!inputText.trim()) return;

    // Detect ALL mentioned staff from text (handles multiple @Full Name and @FirstName tags cleanly)
    const matchedStaffMembers = extractMentionedStaff(inputText, effectiveStaffList);
    const foundMentions = matchedStaffMembers.map(s => s.name);

    // Detect referenced jobs from text (supports both #M26-314 and M26-314 case-insensitively)
    const foundJobNumbers: string[] = [];
    jobs.forEach(j => {
      const cleanNum = (j.job_number || '').replace(/^#/, '').trim();
      if (!cleanNum) return;
      const escaped = cleanNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|[^A-Za-z0-9])#?${escaped}(?![A-Za-z0-9])`, 'i');
      if (regex.test(inputText) && !foundJobNumbers.includes(j.job_number)) {
        foundJobNumbers.push(j.job_number);
      }
    });

    // If replying to a thread, ensure that thread stays expanded and mark its existing unread messages read for sender
    if (replyingTo) {
      const parentThread = threads.find(t => t.allMessages.some(m => m.id === replyingTo.id));
      if (parentThread) {
        setCollapsedThreadIds(prev => ({ ...prev, [parentThread.root.id]: false }));
        if (parentThread.unreadIds.length > 0) {
          onMarkAsRead(parentThread.unreadIds);
        }
      }
    }

    const trimmed = inputText.trim();
    onSendMessage(
      trimmed,
      foundMentions.length > 0 ? foundMentions : undefined,
      foundJobNumbers.length > 0 ? foundJobNumbers : undefined,
      replyingTo?.id
    );

    // Ensure the sender always immediately sees the message they just sent
    // (don't hide it behind an Unread / Mentions / Plans filter or non-matching search query)
    if (activeTab !== 'all') {
      setActiveTab('all');
    }
    if (searchQuery.trim() && !trimmed.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
      setSearchQuery('');
    }

    setInputText('');
    setReplyingTo(null);
    setShowMentionPicker(false);
    setShowJobPicker(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const isOwnMessage = (m: ChatMessage) =>
    m.senderId === currentStaff.id ||
    Boolean(m.senderAuthUid && currentStaff.authUid && m.senderAuthUid === currentStaff.authUid) ||
    doesNameMatchStaff(m.senderName, currentStaff);

  // Count unread and read messages from others for this user (never count own sent messages as "clearable read")
  const unreadCount = userRelevantMessages.filter(
    m => !isOwnMessage(m) && !(m.readByStaffIds || []).includes(currentStaff.id)
  ).length;
  const readCount = userRelevantMessages.filter(
    m => !isOwnMessage(m) && (m.readByStaffIds || []).includes(currentStaff.id)
  ).length;
  const isViewerGreg = isUserGregHyatt(currentStaff);
  const canSendBroadcast = Boolean(isGregOnly) && isViewerGreg;
  const activeRecipientRoster = effectiveStaffList.filter(
    s => s && s.status !== 'inactive' && !isUserGregHyatt(s)
  );
  const unreadHelpDeskMsgsCount = userRelevantMessages.filter(
    m => Boolean(m.isHelpDeskTicket || m.channelId === 'help_desk') && !isOwnMessage(m) && !(m.readByStaffIds || []).includes(currentStaff.id)
  ).length;
  const helpDeskIndicatorCount = isViewerGreg
    ? Math.max(unreadHelpDeskMsgsCount, unreadHelpDeskTicketCount)
    : unreadHelpDeskMsgsCount;
  const hasAnyHelpDeskMessages = userRelevantMessages.some(
    m => Boolean(m.isHelpDeskTicket || m.channelId === 'help_desk')
  );

  const currentFirstName = (currentStaff.name || '').trim().split(/\s+/)[0].toLowerCase();
  const doesMsgMentionCurrentUser = (msg: ChatMessage): boolean => {
    const fullLower = (currentStaff.name || '').toLowerCase();
    const mentionsMe = (msg.mentions || []).some(m => {
      const ml = m.toLowerCase();
      return ml.includes(fullLower) || fullLower.includes(ml) || (currentFirstName.length >= 3 && ml.includes(currentFirstName));
    });
    const textMentionsMe =
      currentFirstName.length >= 3 &&
      new RegExp(`@${currentFirstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(msg.text || '');
    const repliedToMe = Boolean(
      msg.replyToMessage &&
      ((msg.replyToMessage.senderName || '').toLowerCase().includes(fullLower) ||
        (currentFirstName.length >= 3 && (msg.replyToMessage.senderName || '').toLowerCase().includes(currentFirstName)))
    );
    return mentionsMe || textMentionsMe || repliedToMe || Boolean(msg.isBroadcast || msg.channelId === 'broadcast');
  };

  const doesMsgMatchSearch = (msg: ChatMessage, q: string): boolean => {
    if (!q) return true;
    const textMatch = (msg.text || '').toLowerCase().includes(q);
    const subjectMatch = (msg.broadcastSubject || '').toLowerCase().includes(q);
    const senderMatch = (msg.senderName || '').toLowerCase().includes(q);
    const mentionMatch = (msg.mentions || []).some(m => m.toLowerCase().includes(q));
    const jobMatch = (msg.referencedJobNumbers || []).some(j => j.toLowerCase().includes(q));
    const customerMatch = (msg.referencedJobNumbers || []).some(rjn => {
      const cleanR = rjn.replace(/^#/, '').toLowerCase();
      const job = jobs.find(j => j.job_number.replace(/^#/, '').toLowerCase() === cleanR);
      return Boolean(
        job &&
        ((job.customer_name || '').toLowerCase().includes(q) || (job.project_name || '').toLowerCase().includes(q))
      );
    });
    return textMatch || subjectMatch || senderMatch || mentionMatch || jobMatch || customerMatch;
  };

  // Filter nested threads by search query (matches parent OR any nested reply) and active tab
  const filteredThreads = threads.filter(thread => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const anyMatch = thread.allMessages.some(m => doesMsgMatchSearch(m, q));
      if (!anyMatch) return false;
    }

    if (activeTab === 'unread') {
      return thread.hasUnread;
    }

    if (activeTab === 'mentions') {
      return thread.allMessages.some(doesMsgMentionCurrentUser);
    }

    if (activeTab === 'plans') {
      return thread.allMessages.some(m => m.referencedJobNumbers && m.referencedJobNumbers.length > 0);
    }

    if (activeTab === 'help_desk') {
      return thread.allMessages.some(m => Boolean(m.isHelpDeskTicket || m.channelId === 'help_desk'));
    }

    return true;
  });

  const filteredMessages = filteredThreads.flatMap(t => t.allMessages);

  // Selection handlers
  const toggleSelectMessage = (id: string) => {
    setSelectedMessageIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    // Only bulk-select messages from others so a user never accidentally hides their own sent messages
    const visibleIds = filteredMessages.filter(m => !isOwnMessage(m)).map(m => m.id);
    setSelectedMessageIds(new Set(visibleIds));
  };

  const handleSelectAllRead = () => {
    const readIds = userRelevantMessages
      .filter(m => !isOwnMessage(m) && (m.readByStaffIds || []).includes(currentStaff.id))
      .map(m => m.id);
    setSelectedMessageIds(new Set(readIds));
  };

  const handleClearSelection = () => {
    setSelectedMessageIds(new Set());
    setConfirmBulkDelete(false);
  };

  const executeBulkDelete = () => {
    const ids = Array.from(selectedMessageIds);
    if (ids.length === 0) return;
    if (onDeleteMultipleMessages) {
      onDeleteMultipleMessages(ids);
    } else if (onDeleteMessage) {
      ids.forEach(id => onDeleteMessage(id));
    }
    setSelectedMessageIds(new Set());
    setConfirmBulkDelete(false);
    setIsMultiSelectMode(false);
  };

  const executeQuickDeleteAllRead = () => {
    const readIds = userRelevantMessages
      .filter(m => !isOwnMessage(m) && (m.readByStaffIds || []).includes(currentStaff.id))
      .map(m => m.id);
    if (readIds.length === 0) return;
    if (onDeleteMultipleMessages) {
      onDeleteMultipleMessages(readIds);
    } else if (onDeleteMessage) {
      readIds.forEach(id => onDeleteMessage(id));
    }
    setConfirmDeleteAllRead(false);
  };

  const toggleThreadExpanded = (thread: ChatThread) => {
    const currentlyCollapsed = collapsedThreadIds[thread.root.id] ?? false;
    setCollapsedThreadIds(prev => ({
      ...prev,
      [thread.root.id]: !currentlyCollapsed
    }));
  };

  // Filtered staff for @ autocomplete — sorted so actively clocked-in & working teammates appear first
  const filteredStaff = effectiveStaffList
    .filter(s => {
      if (!mentionQuery) return true;
      const q = mentionQuery.toLowerCase();
      return s.name.toLowerCase().includes(q) || s.title.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
    })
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

  // Filtered jobs for # autocomplete
  const filteredJobs = jobs.filter(j => {
    if (!jobQuery) return true;
    const q = jobQuery.toLowerCase();
    return (
      j.job_number.toLowerCase().includes(q) || 
      j.customer_name.toLowerCase().includes(q) ||
      (j.style || '').toLowerCase().includes(q) ||
      (j.current_status || '').toLowerCase().includes(q) ||
      (j.assigned_drafter || '').toLowerCase().includes(q) ||
      (j.project_manager || '').toLowerCase().includes(q)
    );
  });

  // Render message text with deterministic multi-drafter @mention highlights and clickable #MPS-numbers
  const renderMessageContent = (text: string) => {
    const mentionSegments = splitTextWithStaffMentions(text, effectiveStaffList);

    return mentionSegments.map((seg, segIdx) => {
      if (seg.type === 'mention' && seg.staff) {
        const matchedStaff = seg.staff;
        const isMe =
          matchedStaff.id === currentStaff.id ||
          matchedStaff.name.trim().toLowerCase() === (currentStaff.name || '').trim().toLowerCase();

        return (
          <span
            key={`mention-${segIdx}`}
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md text-xs font-bold border align-baseline transition ${
              isMe
                ? 'bg-amber-500/25 text-amber-200 border-amber-400/60 ring-1 ring-amber-400/35 shadow-2xs'
                : 'bg-blue-500/25 text-blue-200 border-blue-400/50 ring-1 ring-blue-500/20'
            }`}
            title={`Tagged: ${matchedStaff.name}${matchedStaff.title ? ` (${matchedStaff.title})` : ''}`}
          >
            <AtSign className="w-2.5 h-2.5 inline shrink-0" />
            <span>{matchedStaff.name}</span>
          </span>
        );
      }

      // Split plain text segments on potential job numbers (#M26-314 or M26-314)
      const parts = seg.text.split(/(#?[A-Za-z0-9_-]+)/g);
      return (
        <React.Fragment key={`seg-${segIdx}`}>
          {parts.map((part, index) => {
            if (!part) return null;
            const normalizedPart = part.replace(/^#/, '');
            const matchedJob = normalizedPart.length >= 3
              ? jobs.find(j => {
                  const jNum = j.job_number.replace(/^#/, '');
                  return (
                    jNum.toLowerCase() === normalizedPart.toLowerCase() ||
                    j.job_number.toLowerCase() === part.toLowerCase()
                  );
                })
              : undefined;

            if (matchedJob) {
              return (
                <button
                  key={`job-${segIdx}-${index}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectJob(matchedJob);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 my-0.5 bg-blue-950/80 hover:bg-blue-900 text-blue-300 hover:text-blue-200 border border-blue-500/40 hover:border-blue-400 rounded-md text-xs font-mono font-bold transition shadow-xs cursor-pointer group"
                  title={`Click to open Plan ${matchedJob.job_number} (${matchedJob.customer_name})`}
                >
                  <FileText className="w-3 h-3 text-blue-400 group-hover:scale-110 transition-transform" />
                  <span>{matchedJob.job_number}</span>
                  <ExternalLink className="w-2.5 h-2.5 text-blue-400 opacity-70 group-hover:opacity-100" />
                </button>
              );
            }

            return <React.Fragment key={`txt-${segIdx}-${index}`}>{part}</React.Fragment>;
          })}
        </React.Fragment>
      );
    });
  };

  const getStaffAvatarColor = (name: string) => {
    if (name.toLowerCase().includes('greg')) return 'bg-amber-600 text-amber-100';
    if (name.toLowerCase().includes('jason')) return 'bg-blue-600 text-blue-100';
    if (name.toLowerCase().includes('kyle')) return 'bg-emerald-600 text-emerald-100';
    if (name.toLowerCase().includes('sarah')) return 'bg-purple-600 text-purple-100';
    if (name.toLowerCase().includes('alex')) return 'bg-cyan-600 text-cyan-100';
    if (name.toLowerCase().includes('elena')) return 'bg-rose-600 text-rose-100';
    if (name.toLowerCase().includes('drew')) return 'bg-indigo-600 text-indigo-100';
    return 'bg-slate-700 text-slate-200';
  };

  const getStaffInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div
      className={`fixed right-4 bg-slate-900/98 backdrop-blur-md border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col z-50 overflow-hidden transition-all duration-200 ${
        isExpanded
          ? 'top-16 bottom-4 w-[600px] max-w-[calc(100vw-2rem)] ring-4 ring-blue-500/20'
          : 'top-16 w-[440px] max-w-[calc(100vw-2rem)] h-[620px] max-h-[calc(100vh-5rem)]'
      }`}
    >
      {/* Top Header */}
      <div className="px-3.5 pt-3 pb-2.5 bg-slate-950/90 border-b border-slate-800 space-y-2.5 shrink-0">
        {/* Row 1: Title + Always-Visible Window Controls (Expand & Close) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-wide truncate">Studio Team Chat</h3>
                <span className="flex items-center gap-1 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-full font-medium shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Live
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Logged in as <span className="text-slate-200 font-semibold">{currentStaff.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onToggleOnlyNotifyOnMentions && (
              <button
                type="button"
                onClick={onToggleOnlyNotifyOnMentions}
                className={`p-1.5 border rounded-lg transition cursor-pointer ${
                  onlyNotifyOnMentions
                    ? 'text-sky-300 hover:text-white bg-sky-950/60 hover:bg-sky-800/70 border-sky-600/70'
                    : 'text-slate-400 hover:text-white bg-slate-800/70 hover:bg-slate-700 border-slate-700/80'
                }`}
                title={
                  onlyNotifyOnMentions
                    ? '@Mentions Only ON — only explicit @mentions trigger desktop & sound alerts (click to turn off)'
                    : 'Only notify when @mentioned (click to turn on Focus Mode)'
                }
                aria-label="Toggle @Mentions Only notifications"
              >
                <AtSign className="w-4 h-4" />
              </button>
            )}
            {onOpenNotificationSettings && (
              <button
                type="button"
                onClick={onOpenNotificationSettings}
                className={`p-1.5 border rounded-lg transition cursor-pointer ${
                  notificationSoundEnabled
                    ? 'text-emerald-300 hover:text-white bg-emerald-950/50 hover:bg-emerald-800/70 border-emerald-700/60'
                    : 'text-slate-400 hover:text-white bg-slate-800/70 hover:bg-slate-700 border-slate-700/80'
                }`}
                title={
                  notificationSoundEnabled
                    ? 'Chat & Notification Sound Settings (Sound ON)'
                    : 'Chat & Notification Sound Settings (Muted / DND)'
                }
                aria-label="Notification & Sound Settings"
              >
                {notificationSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700 border border-slate-700/80 rounded-lg transition cursor-pointer"
              title={isExpanded ? "Collapse width" : "Expand width"}
              aria-label={isExpanded ? "Collapse chat width" : "Expand chat width"}
            >
              {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-200 hover:text-white bg-slate-800 hover:bg-rose-600 border border-slate-600 hover:border-rose-500 rounded-lg transition cursor-pointer"
              title="Close chat"
              aria-label="Close chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Compact Action Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mark All Read Button (clears all green dots) */}
          {unreadCount > 0 && !isMultiSelectMode && (
            <button
              type="button"
              onClick={() => onMarkAsRead()}
              className="px-2 py-1 text-emerald-300 hover:text-white bg-emerald-500/15 hover:bg-emerald-600/40 rounded-lg transition flex items-center gap-1 text-[11px] font-semibold border border-emerald-500/30 whitespace-nowrap cursor-pointer"
              title={`Mark all ${unreadCount} unread messages as read`}
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Mark All Read</span>
            </button>
          )}

          {/* Quick Clear All Read Messages Button (hides from current user's view only — never deletes for others) */}
          {readCount > 0 && !isMultiSelectMode && (
            confirmDeleteAllRead ? (
              <div className="flex items-center gap-1 bg-slate-800 border border-slate-600 rounded-lg px-2 py-1">
                <span className="text-[10px] font-bold text-slate-200 whitespace-nowrap">Hide {readCount} read for you?</span>
                <button
                  type="button"
                  onClick={executeQuickDeleteAllRead}
                  className="text-[10px] font-bold bg-blue-600 hover:bg-blue-500 text-white px-1.5 py-0.5 rounded cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAllRead(false)}
                  className="text-[10px] text-slate-300 hover:text-white px-1 py-0.5 cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteAllRead(true)}
                className="px-2 py-1 text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition flex items-center gap-1 text-[11px] font-medium border border-slate-800 hover:border-slate-700 whitespace-nowrap cursor-pointer"
                title={`Hide ${readCount} read messages from your view only (senders and other team members keep their chat history)`}
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Clear Read ({readCount})</span>
              </button>
            )
          )}

          {/* Quick Help Desk shortcut inside Studio Chat */}
          {onOpenHelpDesk && !isMultiSelectMode && (
            <button
              type="button"
              onClick={() => {
                onOpenHelpDesk();
              }}
              className="px-2.5 py-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-lg transition flex items-center gap-1 text-[11px] font-extrabold shadow-xs whitespace-nowrap cursor-pointer"
              title="Open Help Desk to submit an Issue or Suggestion ticket to Greg Hyatt"
            >
              <LifeBuoy className="w-3.5 h-3.5 shrink-0" />
              <span>Help Desk</span>
            </button>
          )}

          {/* Greg Hyatt ONLY: Broadcast to All Users with Screenshot Attachment */}
          {canSendBroadcast && onOpenBroadcastModal && !isMultiSelectMode && (
            <button
              type="button"
              onClick={() => onOpenBroadcastModal(inputText.trim() || undefined)}
              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition flex items-center gap-1 text-[11px] font-extrabold shadow-xs whitespace-nowrap cursor-pointer"
              title="Greg Hyatt Only: Send a team-wide broadcast message with screenshot attachments to all users"
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>Broadcast All</span>
            </button>
          )}

          {/* Multi-Select Messages Mode Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsMultiSelectMode(!isMultiSelectMode);
              setConfirmDeleteAllRead(false);
              if (isMultiSelectMode) {
                handleClearSelection();
              }
            }}
            className={`ml-auto px-2 py-1 rounded-lg transition flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
              isMultiSelectMode
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700'
            }`}
            title={isMultiSelectMode ? "Exit selection mode" : "Select multiple messages to hide from your view"}
          >
            <CheckSquare className="w-3.5 h-3.5 shrink-0" />
            <span>{isMultiSelectMode ? 'Cancel' : 'Select'}</span>
          </button>
        </div>

        {/* Live "Who's Working" Compact Bar inside Studio Chat (Click any teammate to @mention) */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${teamAvailability.workingCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                <span>Working ({teamAvailability.workingCount}):</span>
              </span>
              {teamAvailability.working.length === 0 ? (
                <span className="text-[10px] text-slate-500 italic truncate">None clocked in right now</span>
              ) : (
                teamAvailability.working.map(({ staff, availability }) => (
                  <button
                    key={staff.id}
                    type="button"
                    onClick={() => handleInsertMention(staff.name)}
                    title={`${staff.name} — ${availability.detail} (Click to @mention)`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-600/40 text-emerald-200 hover:text-white text-[10px] font-semibold transition cursor-pointer shrink-0"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{staff.name.split(' ')[0]}</span>
                  </button>
                ))
              )}
              {teamAvailability.onBreak.map(({ staff, availability }) => (
                <button
                  key={staff.id}
                  type="button"
                  onClick={() => handleInsertMention(staff.name)}
                  title={`${staff.name} — ${availability.detail} (On Break — Click to @mention)`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-950/60 hover:bg-amber-900/70 border border-amber-600/40 text-amber-200 text-[10px] font-medium transition cursor-pointer shrink-0"
                >
                  <Coffee className="w-2.5 h-2.5 text-amber-400" />
                  <span>{staff.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowTeamRosterInChat(prev => !prev)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[10px] font-semibold transition cursor-pointer shrink-0"
              title="View full team clock-in & availability list"
            >
              <Users className="w-2.5 h-2.5 text-slate-400" />
              <span>{showTeamRosterInChat ? 'Hide' : 'All'}</span>
            </button>
          </div>

          {showTeamRosterInChat && (
            <div className="mt-2 max-h-40 overflow-y-auto bg-slate-900/95 border border-slate-800 rounded-xl p-1.5 space-y-1">
              {teamAvailability.entries.map(({ staff, availability }) => (
                <button
                  key={staff.id}
                  type="button"
                  onClick={() => {
                    handleInsertMention(staff.name);
                    setShowTeamRosterInChat(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded-lg hover:bg-slate-800 flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AvailabilityDot state={availability.state} size="xs" title={availability.optionSuffix} />
                    <span className={`text-[11px] font-semibold truncate ${availability.state === 'offline' ? 'text-slate-400' : 'text-white'}`}>
                      {staff.name}
                    </span>
                    <span className="text-[9px] text-slate-500 truncate hidden sm:inline">
                      {availability.detail}
                    </span>
                  </div>
                  <AvailabilityBadge availability={availability} compact />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="px-3 pt-2.5 pb-2 bg-slate-900/90 border-b border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex-1 text-xs font-semibold py-1 px-2 rounded-lg transition ${
              activeTab === 'all'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('unread')}
            className={`flex-1 text-xs font-semibold py-1 px-2 rounded-lg transition flex items-center justify-center gap-1 ${
              activeTab === 'unread'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Unread</span>
            {unreadCount > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === 'unread' ? 'bg-white text-emerald-700' : 'bg-emerald-500/20 text-emerald-400'
              }`}>
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mentions')}
            className={`flex-1 text-xs font-semibold py-1 px-2 rounded-lg transition flex items-center justify-center gap-1 ${
              activeTab === 'mentions'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AtSign className="w-3 h-3" />
            <span>Mentions</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className={`flex-1 text-xs font-semibold py-1 px-1.5 rounded-lg transition flex items-center justify-center gap-1 ${
              activeTab === 'plans'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hash className="w-3 h-3" />
            <span>Plans</span>
          </button>
          {(isViewerGreg || hasAnyHelpDeskMessages) && (
            <button
              type="button"
              onClick={() => setActiveTab('help_desk')}
              className={`flex-1 text-xs font-semibold py-1 px-1.5 rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'help_desk'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : helpDeskIndicatorCount > 0
                  ? 'bg-rose-500/15 text-rose-200 border border-rose-500/40 hover:bg-rose-500/25'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Filter Help Desk tickets & replies"
            >
              <LifeBuoy className="w-3 h-3 shrink-0" />
              <span className="truncate">Help</span>
              {helpDeskIndicatorCount > 0 && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold font-mono ${
                  activeTab === 'help_desk'
                    ? 'bg-white text-cyan-800'
                    : 'bg-rose-500 text-white animate-pulse'
                }`}>
                  {helpDeskIndicatorCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Live Help Desk Ticket Indicator Banner strictly for Greg Hyatt */}
        {isViewerGreg && helpDeskIndicatorCount > 0 && (
          <div className="bg-gradient-to-r from-rose-950/90 via-slate-900 to-cyan-950/80 border border-rose-500/40 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400 animate-pulse shrink-0" />
              <span className="text-[11px] font-bold text-rose-100 truncate">
                {helpDeskIndicatorCount} new Help Desk {helpDeskIndicatorCount === 1 ? 'ticket' : 'tickets'} for Greg Hyatt
              </span>
            </div>
            {onJumpToHelpDeskTicket && (
              <button
                type="button"
                onClick={() => {
                  onJumpToHelpDeskTicket();
                  onClose();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-cyan-600 hover:bg-cyan-500 text-white px-2.5 py-1 rounded-lg transition cursor-pointer shrink-0"
              >
                <span>Open Boards</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Hidden Messages Recovery Banner — lets any user instantly unhide cleared/hidden messages */}
        {hiddenRelevantMessages.length > 0 && onRestoreHiddenMessages && (
          <div className="bg-amber-950/70 border border-amber-500/40 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-amber-200 font-medium">
              {hiddenRelevantMessages.length} older {hiddenRelevantMessages.length === 1 ? 'message is' : 'messages are'} hidden from your view.
            </span>
            <button
              type="button"
              onClick={() => onRestoreHiddenMessages(hiddenRelevantMessages.map(m => m.id))}
              className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-0.5 rounded-lg transition cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore All</span>
            </button>
          </div>
        )}

        {/* Search input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search chat text, drafter name, or #Job..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Multi-Select Action Banner */}
        {isMultiSelectMode && (
          <div className="bg-blue-950/90 border border-blue-500/40 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-lg animate-fadeIn">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-blue-200 mr-1">
                {selectedMessageIds.size} of {filteredMessages.length} selected
              </span>
              <button
                type="button"
                onClick={handleSelectAllVisible}
                className="text-[11px] font-semibold text-blue-300 hover:text-white bg-blue-900/60 hover:bg-blue-800 px-2 py-0.5 rounded transition cursor-pointer"
              >
                Select All
              </button>
              {readCount > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllRead}
                  className="text-[11px] font-semibold text-emerald-300 hover:text-white bg-emerald-950/60 hover:bg-emerald-800 px-2 py-0.5 rounded transition cursor-pointer"
                >
                  Select Read ({readCount})
                </button>
              )}
              {selectedMessageIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="text-[11px] text-slate-400 hover:text-white px-1.5 py-0.5 transition cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {selectedMessageIds.size > 0 && (
                confirmBulkDelete ? (
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-600 rounded-lg px-2 py-1">
                    <span className="text-xs font-bold text-slate-200">
                      Hide {selectedMessageIds.size} message{selectedMessageIds.size > 1 ? 's' : ''} from your view?
                    </span>
                    <button
                      type="button"
                      onClick={executeBulkDelete}
                      className="text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white px-2 py-0.5 rounded transition cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="text-xs text-slate-400 hover:text-white px-1.5 py-0.5 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(true)}
                    className="text-xs font-bold bg-slate-700 hover:bg-slate-600 text-white px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                    title="Hide selected messages from your view only (does not delete for other team members)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hide Selected ({selectedMessageIds.size})</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </div>

      {/* Nested Threads Feed */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-900/60">
        {filteredThreads.length === 0 ? (
          <div className="text-center py-12 px-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 mx-auto flex items-center justify-center text-slate-500 mb-3">
              <MessageSquare className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-300">
              {searchQuery ? `No chats matching "${searchQuery}"` : 'No messages in this view'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              {searchQuery
                ? 'Try searching by a different word, drafter name, customer name, or plan number.'
                : activeTab === 'unread'
                ? 'All caught up! New messages and nested thread replies will appear here with a green dot.'
                : activeTab === 'mentions'
                ? "You don't have any @mentions or replies yet."
                : 'Type below to start chatting with drafters and project managers.'}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-blue-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Clear Search
              </button>
            ) : activeTab !== 'all' && threads.length > 0 ? (
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className="mt-3 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition cursor-pointer"
              >
                View All Conversations ({threads.length})
              </button>
            ) : null}
          </div>
        ) : (
          filteredThreads.map((thread) => {
            const { root, replies, unreadIds, unreadReplyCount, isRootUnread, hasUnread } = thread;
            const isSearchActive = searchQuery.trim().length > 0;
            // Threads with unread replies or active search auto-show expanded unless explicitly collapsed by user
            const isThreadExpanded = isSearchActive
              ? true
              : collapsedThreadIds[root.id] !== undefined
              ? !collapsedThreadIds[root.id]
              : true;

            const renderMessageCard = (msg: ChatMessage, isNestedReply: boolean) => {
              const isMe = isOwnMessage(msg);
              const isBroadcastMsg = Boolean(msg.isBroadcast || msg.channelId === 'broadcast');
              const mentionsMe = doesMsgMentionCurrentUser(msg);
              const isSelected = selectedMessageIds.has(msg.id);
              const isMsgUnread = !isMe && !(msg.readByStaffIds || []).includes(currentStaff.id);
              const isSyncing = syncingMessageIds.includes(msg.id);
              const isFailed = failedMessageIds.includes(msg.id);
              const showThreadGreenDot = !isNestedReply && hasUnread;

              return (
                <div
                  key={msg.id}
                  onClick={() => {
                    if (isMultiSelectMode) {
                      toggleSelectMessage(msg.id);
                    }
                  }}
                  className={`group relative flex flex-col gap-1 rounded-xl p-2.5 transition ${
                    isMultiSelectMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'bg-blue-600/20 border-2 border-blue-400 ring-2 ring-blue-500/20 shadow-md'
                      : isBroadcastMsg
                      ? 'bg-gradient-to-br from-amber-950/50 via-slate-950/90 to-slate-950 border border-amber-500/50 border-l-2 border-l-amber-400 shadow-sm'
                      : isMsgUnread || showThreadGreenDot
                      ? 'bg-emerald-950/20 border border-emerald-500/40 border-l-2 border-l-emerald-400 shadow-xs'
                      : mentionsMe
                      ? 'bg-amber-500/10 border border-amber-500/30'
                      : isMe
                      ? 'bg-blue-600/10 border border-blue-500/20'
                      : isNestedReply
                      ? 'bg-slate-950/80 border border-slate-800/70 hover:border-slate-700'
                      : 'bg-slate-950/60 border border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  {/* For nested replies-to-replies, show compact quote only if replying to a non-root reply */}
                  {isNestedReply && msg.replyToId && msg.replyToId !== root.id && msg.replyToMessage && (
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 bg-slate-900/90 border-l-2 border-blue-500/70 px-2 py-0.5 rounded mb-0.5">
                      <Reply className="w-2.5 h-2.5 text-blue-400 shrink-0" />
                      <span className="font-semibold text-slate-300">@{msg.replyToMessage.senderName}:</span>
                      <span className="truncate max-w-[240px]">{msg.replyToMessage.text}</span>
                    </div>
                  )}

                  {/* Message Header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {/* Multi-Select Checkbox */}
                      {isMultiSelectMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectMessage(msg.id);
                          }}
                          className={`p-0.5 rounded transition cursor-pointer shrink-0 ${
                            isSelected ? 'text-blue-400' : 'text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          {isSelected ? <CheckSquare className="w-4 h-4 fill-blue-500/20" /> : <Square className="w-4 h-4" />}
                        </button>
                      )}

                      {/* Avatar with live working status dot + pulsing green dot when message is unread */}
                      {(() => {
                        const senderStaff = effectiveStaffList.find(
                          s => s.id === msg.senderId || doesNameMatchStaff(msg.senderName, s)
                        );
                        const senderAvail = senderStaff
                          ? getStaffAvailabilityStatus(senderStaff, jobs, timeCards, devCards, nowTimestamp)
                          : null;
                        return (
                          <div className="relative shrink-0">
                            <div
                              className={`${isNestedReply ? 'w-5 h-5 text-[9px]' : 'w-6 h-6 text-[10px]'} rounded-lg flex items-center justify-center font-extrabold shadow-xs ${getStaffAvatarColor(
                                msg.senderName
                              )}`}
                            >
                              {getStaffInitials(msg.senderName)}
                            </div>
                            {senderAvail && (
                              <AvailabilityDot
                                state={senderAvail.state}
                                size="xs"
                                className="absolute -bottom-0.5 -right-0.5 border border-slate-950"
                                title={`${msg.senderName}: ${senderAvail.optionSuffix}`}
                              />
                            )}
                            {(isMsgUnread || showThreadGreenDot) && (
                              <span
                                className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-slate-950 shadow-[0_0_8px_rgba(52,211,153,0.95)] animate-pulse"
                                title={
                                  showThreadGreenDot && unreadReplyCount > 0
                                    ? `${unreadReplyCount} new nested repl${unreadReplyCount === 1 ? 'y' : 'ies'} in this thread`
                                    : 'New unread message'
                                }
                              />
                            )}
                          </div>
                        );
                      })()}

                      <span className="text-xs font-bold text-slate-200 truncate">{msg.senderName}</span>
                      {msg.senderRole && !isNestedReply && (
                        <span className="text-[10px] text-slate-400 truncate max-w-[120px] font-mono hidden sm:inline">
                          {msg.senderRole.split('&')[0]}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Delivery / Sync status or New indicator */}
                      {isFailed ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRetrySendMessage?.(msg.id);
                          }}
                          className="inline-flex items-center gap-1 text-[9px] font-bold text-red-200 bg-red-600/30 hover:bg-red-600/50 border border-red-500/60 px-1.5 py-0.5 rounded-full cursor-pointer transition"
                          title="Cloud save failed — click to retry sending"
                        >
                          <AlertCircle className="w-2.5 h-2.5 text-red-300" />
                          <span>Not synced · Retry</span>
                          <RefreshCw className="w-2.5 h-2.5" />
                        </button>
                      ) : isSyncing ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 rounded-full">
                          <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                          Saving...
                        </span>
                      ) : isMsgUnread ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 px-1.5 py-0.2 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          New
                        </span>
                      ) : !isNestedReply && unreadReplyCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 px-1.5 py-0.2 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {unreadReplyCount} new {unreadReplyCount === 1 ? 'reply' : 'replies'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500 flex items-center gap-0.5" title="Synced & Read">
                          <CheckCheck className="w-3 h-3 text-blue-400/70" />
                        </span>
                      )}

                      <span className="text-[10px] text-slate-500 font-mono">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>

                      {/* Quick Action Buttons on Hover (always visible on unread thread mark-read) */}
                      {!isMultiSelectMode && (
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReplyingTo(msg);
                              setCollapsedThreadIds(prev => ({ ...prev, [root.id]: false }));
                              inputRef.current?.focus();
                            }}
                            className="text-[11px] text-slate-300 hover:text-blue-300 flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded transition cursor-pointer"
                            title="Reply in nested thread"
                          >
                            <Reply className="w-3 h-3" />
                            <span>Reply</span>
                          </button>

                          {onDeleteMessage && (
                            deletingMessageId === msg.id ? (
                              <div className="flex items-center gap-1 bg-red-950/90 border border-red-500/40 rounded px-1.5 py-0.5 animate-fadeIn" onClick={(e) => e.stopPropagation()}>
                                <span className="text-[10px] text-red-300 font-bold">{isMe ? 'Delete?' : 'Hide?'}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteMessage(msg.id);
                                    setDeletingMessageId(null);
                                  }}
                                  className="text-[10px] font-bold bg-red-600 hover:bg-red-500 text-white px-1.5 py-0.2 rounded transition cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingMessageId(null)}
                                  className="text-[10px] text-slate-400 hover:text-white px-1 py-0.2 rounded transition cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeletingMessageId(msg.id);
                                }}
                                className="text-[11px] text-slate-400 hover:text-red-400 p-1 hover:bg-red-500/10 rounded transition cursor-pointer"
                                title={isMe ? 'Delete your message' : 'Hide message from your view only'}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Help Desk Ticket Badge Bar (for submitted tickets & Greg's replies) */}
                  {(msg.isHelpDeskTicket || msg.channelId === 'help_desk') && (
                    <div className={`flex items-center justify-between gap-2 flex-wrap ${isMultiSelectMode ? 'pl-14' : isNestedReply ? 'pl-7' : 'pl-8'} pb-1`}>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {msg.helpDeskTicketNumber && (
                          <span className="text-[10px] font-mono font-black bg-black text-white border border-slate-600 px-2 py-0.5 rounded">
                            #{msg.helpDeskTicketNumber}
                          </span>
                        )}
                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                          msg.helpDeskTicketType === 'suggestion'
                            ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                            : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                        }`}>
                          {msg.helpDeskTicketType === 'suggestion' ? (
                            <Lightbulb className="w-2.5 h-2.5" />
                          ) : (
                            <Bug className="w-2.5 h-2.5" />
                          )}
                          <span>{msg.helpDeskTicketType === 'suggestion' ? 'Suggestion' : 'Issue'}</span>
                        </span>
                        <span className="text-[10px] font-semibold text-cyan-300 bg-cyan-950/70 border border-cyan-700/50 px-1.5 py-0.5 rounded">
                          {msg.helpDeskDirection === 'reply' ? 'Help Desk Reply' : 'Help Desk Ticket'}
                        </span>
                        {msg.helpDeskAttachmentCount && msg.helpDeskAttachmentCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded">
                            <ImageIcon className="w-2.5 h-2.5 text-cyan-400" />
                            <span>{msg.helpDeskAttachmentCount} screenshot{msg.helpDeskAttachmentCount > 1 ? 's' : ''}</span>
                          </span>
                        ) : null}
                      </div>
                      {isViewerGreg && onJumpToHelpDeskTicket && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToHelpDeskTicket(msg.helpDeskTicketId);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-500/40 px-2 py-0.5 rounded-md transition cursor-pointer"
                        >
                          <span>View Card</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Team Broadcast Banner Bar (Greg Hyatt All-Users Announcement) */}
                  {isBroadcastMsg && (
                    <div className={`space-y-1.5 ${isMultiSelectMode ? 'pl-14' : isNestedReply ? 'pl-7' : 'pl-8'} pb-1`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                            <Megaphone className="w-2.5 h-2.5" />
                            <span>Team Broadcast • All Users</span>
                          </span>
                          {msg.attachments && msg.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 rounded">
                              <ImageIcon className="w-2.5 h-2.5 text-amber-400" />
                              <span>{msg.attachments.length} screenshot{msg.attachments.length > 1 ? 's' : ''}</span>
                            </span>
                          )}
                          {canSendBroadcast && activeRecipientRoster.length > 0 && (() => {
                            const readByIds = new Set(msg.readByStaffIds || []);
                            const seenUsers = activeRecipientRoster.filter(u => readByIds.has(u.id));
                            const unseenUsers = activeRecipientRoster.filter(u => !readByIds.has(u.id));
                            const tooltip = [
                              seenUsers.length > 0 ? `Seen by: ${seenUsers.map(u => u.name).join(', ')}` : 'Not yet read by team members',
                              unseenUsers.length > 0 ? `Pending: ${unseenUsers.map(u => u.name).join(', ')}` : ''
                            ].filter(Boolean).join(' | ');
                            return (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-300 bg-slate-800/90 border border-slate-700 px-1.5 py-0.5 rounded"
                                title={tooltip}
                              >
                                <Eye className="w-2.5 h-2.5 text-emerald-400" />
                                <span>Seen {seenUsers.length}/{activeRecipientRoster.length}</span>
                              </span>
                            );
                          })()}
                        </div>
                        {onViewBroadcast && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewBroadcast(msg);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 px-2 py-0.5 rounded-md transition cursor-pointer"
                            title="Open full broadcast & screenshots"
                          >
                            <span>Expand</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {msg.broadcastSubject && (
                        <h4 className="text-xs font-extrabold text-amber-100 leading-snug">
                          {msg.broadcastSubject}
                        </h4>
                      )}
                    </div>
                  )}

                  {/* Message Body (preserves multi-paragraph line breaks) */}
                  <div className={`text-xs text-slate-200 leading-relaxed whitespace-pre-wrap ${isMultiSelectMode ? 'pl-14' : isNestedReply ? 'pl-7' : 'pl-8'} break-words`}>
                    {renderMessageContent(msg.text)}
                  </div>

                  {/* Inline Screenshot Attachments (e.g. from Greg's Team Broadcast) */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className={`pt-1.5 grid gap-2 ${msg.attachments.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} ${isMultiSelectMode ? 'pl-14' : isNestedReply ? 'pl-7' : 'pl-8'}`}>
                      {msg.attachments.map((att) => (
                        <ChatScreenshotThumbnail
                          key={att.id}
                          attachment={att}
                          compact={msg.attachments!.length > 1}
                          onClick={(clicked) => setPreviewAttachment(clicked)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Highlighted Tagged Drafters Summary (confirms all tagged team members) */}
                  {(() => {
                    const taggedInMsg = extractMentionedStaff(msg.text, effectiveStaffList, msg.mentions);
                    if (taggedInMsg.length === 0) return null;
                    return (
                      <div className={`flex flex-wrap items-center gap-1 pt-0.5 ${isMultiSelectMode ? 'pl-14' : isNestedReply ? 'pl-7' : 'pl-8'}`}>
                        <span className="text-[10px] text-slate-400 font-semibold mr-0.5">Tagged:</span>
                        {taggedInMsg.map(tagged => {
                          const isCurrent =
                            tagged.id === currentStaff.id ||
                            tagged.name.trim().toLowerCase() === (currentStaff.name || '').trim().toLowerCase();
                          return (
                            <span
                              key={tagged.id}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold border ${
                                isCurrent
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                                  : 'bg-blue-500/15 text-blue-300 border-blue-400/35'
                              }`}
                            >
                              <AtSign className="w-2.5 h-2.5" />
                              {tagged.name}
                            </span>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Root Footer Bar: Nested Replies Toggle + Thread Mark Read */}
                  {!isNestedReply && (replies.length > 0 || hasUnread) && (
                    <div className="flex items-center justify-between gap-2 pt-1.5 mt-1 pl-8 border-t border-slate-800/60">
                      <div className="flex items-center gap-2">
                        {replies.length > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleThreadExpanded(thread);
                            }}
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-lg transition cursor-pointer ${
                              unreadReplyCount > 0
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25'
                                : 'bg-slate-800/80 text-slate-300 border border-slate-700/70 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {isThreadExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                            <CornerDownRight className="w-3 h-3 opacity-80" />
                            <span>
                              {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                            </span>
                            {unreadReplyCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-200 ml-0.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.95)] animate-pulse" />
                                {unreadReplyCount} new
                              </span>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReplyingTo(root);
                              inputRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-blue-300 transition cursor-pointer"
                          >
                            <Reply className="w-3 h-3" />
                            <span>Reply</span>
                          </button>
                        )}
                      </div>

                      {hasUnread && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMarkAsRead(unreadIds);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 hover:text-white bg-emerald-500/10 hover:bg-emerald-600/30 border border-emerald-500/30 px-2 py-0.5 rounded-md transition cursor-pointer"
                          title="Mark this conversation and all its nested replies as read"
                        >
                          <CheckCheck className="w-3 h-3" />
                          <span>Mark read</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            };

            return (
              <div key={root.id} className="space-y-1.5">
                {/* Parent / Root Message */}
                {renderMessageCard(root, false)}

                {/* Nested Child Replies Rail */}
                {replies.length > 0 && isThreadExpanded && (
                  <div
                    className={`ml-4 pl-3 space-y-1.5 border-l-2 ${
                      unreadReplyCount > 0 ? 'border-emerald-500/60' : 'border-slate-700/70'
                    }`}
                  >
                    {replies.map((replyMsg) => renderMessageCard(replyMsg, true))}

                    {/* Quick inline reply button at bottom of nested thread */}
                    {!isMultiSelectMode && (
                      <div className="pt-0.5 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(replies[replies.length - 1] || root);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-blue-300 px-2 py-0.5 rounded hover:bg-slate-800/70 transition cursor-pointer"
                        >
                          <CornerDownRight className="w-3 h-3" />
                          <span>Reply to thread...</span>
                        </button>
                        {unreadReplyCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onMarkAsRead(unreadIds)}
                            className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-200 cursor-pointer"
                          >
                            Clear green dot
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Autocomplete Dropdown Popovers */}
      {showMentionPicker && (
        <div className="bg-slate-950 border border-blue-500/50 rounded-xl mx-3 mb-2 shadow-2xl z-20 overflow-hidden flex flex-col max-h-64 ring-2 ring-blue-500/20">
          <div className="p-2 bg-slate-900 border-b border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
              <span className="flex items-center gap-1.5 text-blue-400">
                <AtSign className="w-3.5 h-3.5" />
                Tag a Drafter / Manager
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {filteredStaff.length} of {effectiveStaffList.length} staff
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={mentionSearchInputRef}
                type="text"
                value={mentionQuery}
                onChange={(e) => setMentionQuery(e.target.value)}
                onKeyDown={(e) => {
                  const mq = mentionQuery.trim().toLowerCase();
                  const matchesEveryone = !mq || 'everyone'.includes(mq) || 'all'.includes(mq) || 'team'.includes(mq);
                  if (e.key === 'Enter') {
                    if (filteredStaff.length > 0) {
                      e.preventDefault();
                      handleInsertMention(filteredStaff[0].staff.name);
                    } else if (matchesEveryone) {
                      e.preventDefault();
                      handleInsertMention('Everyone');
                    }
                  } else if (e.key === 'Escape') {
                    setShowMentionPicker(false);
                  }
                }}
                placeholder="Search staff by name or role..."
                className="w-full pl-8 pr-7 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-400"
              />
              {mentionQuery && (
                <button
                  type="button"
                  onClick={() => setMentionQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto max-h-44 p-1 divide-y divide-slate-800/40">
            {(() => {
              const mq = mentionQuery.trim().toLowerCase();
              const showEveryoneOption = !mq || 'everyone'.includes(mq) || 'all'.includes(mq) || 'team'.includes(mq);
              return (
                <>
                  {showEveryoneOption && (
                    <button
                      type="button"
                      onClick={() => handleInsertMention('Everyone')}
                      className="w-full text-left p-1.5 hover:bg-indigo-600/20 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold shrink-0 bg-indigo-600 text-white">
                          ALL
                        </div>
                        <div className="truncate">
                          <span className="text-xs font-semibold text-indigo-200 group-hover:text-white block leading-tight truncate">Everyone (Entire Team)</span>
                          <span className="text-[10px] text-slate-400 block truncate">Broadcast to all studio staff</span>
                        </div>
                      </div>
                      <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-700/60 px-1.5 py-0.5 rounded font-mono shrink-0">
                        @Everyone
                      </span>
                    </button>
                  )}
                  {filteredStaff.length === 0 && !showEveryoneOption ? (
                    <div className="text-center py-4 px-2 text-slate-400 text-xs">
                      <p>No staff matching "{mentionQuery}"</p>
                      <button
                        type="button"
                        onClick={() => setMentionQuery('')}
                        className="mt-1 text-[11px] text-blue-400 hover:underline cursor-pointer"
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    filteredStaff.map(({ staff, availability }) => (
                <button
                  key={staff.id}
                  type="button"
                  onClick={() => handleInsertMention(staff.name)}
                  className={`w-full text-left p-1.5 hover:bg-blue-600/20 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer group ${
                    availability.state === 'offline' ? 'opacity-75 hover:opacity-100' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="relative shrink-0">
                      <div className={`w-6 h-6 rounded-md flex items-center justify-center text-[9px] font-bold ${getStaffAvatarColor(staff.name)}`}>
                        {getStaffInitials(staff.name)}
                      </div>
                      <AvailabilityDot
                        state={availability.state}
                        size="xs"
                        className="absolute -bottom-0.5 -right-0.5 border border-slate-950"
                        title={availability.optionSuffix}
                      />
                    </div>
                    <div className="min-w-0 truncate">
                      <span className="text-xs font-semibold text-white group-hover:text-blue-300 block leading-tight truncate">{staff.name}</span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {availability.detail}
                      </span>
                    </div>
                  </div>
                  <AvailabilityBadge availability={availability} compact />
                </button>
                    ))
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {showJobPicker && (
        <div className="bg-slate-950 border border-indigo-500/50 rounded-xl mx-3 mb-2 shadow-2xl z-20 overflow-hidden flex flex-col max-h-72 ring-2 ring-indigo-500/20">
          {/* Dedicated Plan Search Box Header */}
          <div className="p-2 bg-slate-900 border-b border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
              <span className="flex items-center gap-1.5 text-indigo-400">
                <FileText className="w-3.5 h-3.5" />
                Link an Architectural Plan (#)
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {filteredJobs.length} of {jobs.length} plans
              </span>
            </div>
            
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={jobSearchInputRef}
                type="text"
                value={jobQuery}
                onChange={(e) => setJobQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredJobs.length > 0) {
                    e.preventDefault();
                    handleInsertJob(filteredJobs[0].job_number);
                  } else if (e.key === 'Escape') {
                    setShowJobPicker(false);
                  }
                }}
                placeholder="Search by job #, customer name, style, or phase..."
                className="w-full pl-8 pr-7 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
              />
              {jobQuery && (
                <button
                  type="button"
                  onClick={() => setJobQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Plan List */}
          <div className="overflow-y-auto max-h-48 p-1 divide-y divide-slate-800/40">
            {filteredJobs.length === 0 ? (
              <div className="text-center py-6 px-3 text-slate-400 text-xs">
                <FileText className="w-6 h-6 mx-auto text-slate-600 mb-1.5" />
                <p className="font-semibold text-slate-300">No architectural plans found</p>
                <p className="text-[11px] text-slate-500 mt-0.5">No match for "{jobQuery}"</p>
                <button
                  type="button"
                  onClick={() => setJobQuery('')}
                  className="mt-2 text-xs text-indigo-400 hover:text-indigo-300 hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Show all active plans</span>
                </button>
              </div>
            ) : (
              filteredJobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => handleInsertJob(job.job_number)}
                  className="w-full text-left p-2 hover:bg-indigo-600/20 rounded-lg flex items-center justify-between gap-2.5 transition cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-indigo-950/80 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0 group-hover:scale-105 transition-transform">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 truncate">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-blue-300 group-hover:text-blue-200">{job.job_number}</span>
                        <span className="text-[10px] text-slate-400 truncate">• {job.customer_name}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 truncate block">{job.style || 'Custom Architectural Plan'}</span>
                    </div>
                  </div>
                  <span className="text-[10px] bg-slate-800/90 group-hover:bg-indigo-950 text-slate-300 group-hover:text-indigo-200 border border-slate-700/50 group-hover:border-indigo-500/40 px-2 py-0.5 rounded-md font-mono shrink-0">
                    {job.current_status}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Input Area */}
      <div className="p-3 bg-slate-950 border-t border-slate-800">
        {/* Active Reply Banner */}
        {replyingTo && (
          <div className="flex items-center justify-between gap-2 bg-blue-950/60 border border-blue-500/30 px-2.5 py-1.5 rounded-lg mb-2 text-xs">
            <div className="flex items-center gap-1.5 text-blue-300 truncate">
              <Reply className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Replying to <strong className="text-white">@{replyingTo.senderName}</strong>:</span>
              <span className="text-slate-300 truncate max-w-[200px]">"{replyingTo.text}"</span>
            </div>
            <button
              onClick={() => setReplyingTo(null)}
              className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
              title="Cancel reply"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Helper Action Buttons */}
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => {
              const opening = !showMentionPicker;
              setShowMentionPicker(opening);
              setShowJobPicker(false);
              setMentionQuery('');
              if (opening) {
                setInputText(prev => {
                  const needsSpace = prev.length > 0 && !/\s$/.test(prev);
                  return prev.endsWith('@') ? prev : `${prev}${needsSpace ? ' ' : ''}@`;
                });
              } else {
                inputRef.current?.focus();
              }
            }}
            className="flex items-center gap-1 px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold rounded-md border border-slate-700 transition cursor-pointer"
          >
            <AtSign className="w-3 h-3 text-amber-400" />
            <span>Tag Drafter</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const opening = !showJobPicker;
              setShowJobPicker(opening);
              setShowMentionPicker(false);
              setJobQuery('');
              if (opening) {
                setInputText(prev => {
                  const needsSpace = prev.length > 0 && !/\s$/.test(prev);
                  return prev.endsWith('#') ? prev : `${prev}${needsSpace ? ' ' : ''}#`;
                });
              } else {
                inputRef.current?.focus();
              }
            }}
            className="flex items-center gap-1 px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold rounded-md border border-slate-700 transition cursor-pointer"
          >
            <Hash className="w-3 h-3 text-blue-400" />
            <span>Link Plan #</span>
          </button>

          {canSendBroadcast && onOpenBroadcastModal && (
            <button
              type="button"
              onClick={() => onOpenBroadcastModal(inputText.trim() || undefined)}
              className="flex items-center gap-1 px-2 py-0.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 hover:text-amber-100 text-[11px] font-bold rounded-md border border-amber-500/40 transition cursor-pointer"
              title="Greg Hyatt Only: Broadcast to all users with screenshot attachment(s)"
            >
              <Megaphone className="w-3 h-3 text-amber-400" />
              <span>Broadcast + Image</span>
            </button>
          )}

          <span className="text-[10px] text-slate-500 ml-auto font-mono hidden sm:inline">
            Enter ↵ send • Shift+Enter new line
          </span>
        </div>

        {/* Live preview of tagged drafters & offline/not-working recipient advisory */}
        {(() => {
          const hasEveryoneTag = /(?:^|[\s(])@(?:everyone|all|team)\b/i.test(inputText);
          const draftTagged = inputText.includes('@')
            ? extractMentionedStaff(inputText, effectiveStaffList)
            : [];

          // Also check the sender of the message being replied to (if not self)
          const replyTargetStaff = replyingTo
            ? effectiveStaffList.find(
                s =>
                  s.id !== currentStaff.id &&
                  (s.id === replyingTo.senderId || doesNameMatchStaff(replyingTo.senderName, s))
              )
            : undefined;

          const recipientsToCheck: StaffUser[] = [...draftTagged];
          if (replyTargetStaff && !recipientsToCheck.some(s => s.id === replyTargetStaff.id)) {
            recipientsToCheck.push(replyTargetStaff);
          }

          const unavailableRecipients = recipientsToCheck
            .filter(s => s.id !== currentStaff.id)
            .map(s => ({
              staff: s,
              availability: getStaffAvailabilityStatus(s, jobs, timeCards, devCards, nowTimestamp)
            }))
            .filter(item => !item.availability.isActivelyWorking);

          if (!hasEveryoneTag && draftTagged.length === 0 && unavailableRecipients.length === 0) return null;

          return (
            <div className="space-y-1.5 mb-2">
              {(hasEveryoneTag || draftTagged.length > 0) && (
                <div className="flex flex-wrap items-center gap-1 px-2 py-1 bg-slate-900/90 border border-slate-800 rounded-lg">
                  <span className="text-[10px] text-slate-400 font-semibold mr-0.5">Will notify:</span>
                  {hasEveryoneTag && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/50 text-[10px] font-bold">
                      <AtSign className="w-2.5 h-2.5" />
                      Everyone ({teamAvailability.workingCount} working now)
                    </span>
                  )}
                  {draftTagged.map(s => {
                    const avail = getStaffAvailabilityStatus(s, jobs, timeCards, devCards, nowTimestamp);
                    return (
                      <span
                        key={s.id}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          avail.isActivelyWorking
                            ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40'
                            : avail.state === 'on_break'
                            ? 'bg-amber-500/15 text-amber-200 border-amber-500/40'
                            : 'bg-slate-800 text-slate-300 border-slate-600'
                        }`}
                        title={`${s.name}: ${avail.optionSuffix}`}
                      >
                        <AvailabilityDot state={avail.state} size="xs" />
                        <span>@{s.name}</span>
                        <span className="text-[9px] font-mono opacity-80">({avail.label})</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {unavailableRecipients.length > 0 && (
                <div className="flex items-start gap-2 px-2.5 py-1.5 rounded-lg bg-amber-950/60 border border-amber-500/45 text-[11px] text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 leading-snug">
                    {unavailableRecipients.length === 1 ? (
                      <>
                        <strong className="text-amber-100">{unavailableRecipients[0].staff.name}</strong> is{' '}
                        {unavailableRecipients[0].availability.notWorkingReason}. They may not see this message until they clock in.
                      </>
                    ) : (
                      <>
                        <strong className="text-amber-100">
                          {unavailableRecipients.map(r => r.staff.name.split(' ')[0]).join(', ')}
                        </strong>{' '}
                        are not actively clocked in &amp; working right now and may not respond immediately.
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Auto-Expanding Multi-Paragraph Message Textarea & Send Button */}
        <div className="flex items-end gap-2">
          <div className="flex-1 flex flex-col">
            <textarea
              ref={inputRef}
              rows={3}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              value={inputText}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="Message team (type @ to tag one or more drafters, # for plan, Shift+Enter for new paragraph)..."
              className="w-full min-h-[84px] max-h-[220px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 leading-relaxed focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
            />
            {inputText.length > 1600 && (
              <div className="flex justify-end mt-1 pr-1">
                <span
                  className={`text-[10px] font-mono ${
                    inputText.length >= MAX_CHAT_MESSAGE_LENGTH - 150
                      ? 'text-amber-400 font-bold'
                      : 'text-slate-400'
                  }`}
                >
                  {inputText.length.toLocaleString()} / {MAX_CHAT_MESSAGE_LENGTH.toLocaleString()}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSend}
            disabled={!inputText.trim()}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white p-2.5 rounded-xl transition shadow-xs cursor-pointer flex items-center justify-center shrink-0 active:scale-95"
            title="Send Message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Full-Resolution Screenshot Lightbox */}
      <ChatScreenshotLightbox
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
};
