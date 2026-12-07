import { Job, JobPhase, StaffUser, DelegatedWorkItem, AppNotification, ChatMessage, TimeCardShift, PayrollEntry } from '../types';
import { getLocalDateString } from '../utils/timeCardExport';

export function isStaffExemptFromClock(userNameOrStaff?: string | StaffUser): boolean {
  // No one is hardcoded exempt; all staff including Greg use the shift timeclock bar
  return false;
}

export const STAFF_USERS: StaffUser[] = [
  {
    id: 'staff-greg',
    name: 'Greg Hyatt',
    email: 'arkcwd@gmail.com',
    title: 'Owner & Principal Architect',
    phone: '(555) 234-5678',
    role: 'admin',
    department: 'Architecture',
    hourlyRate: 150,
    status: 'active',
    joinedDate: '2021-01-15',
    canAccessFinancials: true,
    canDelegate: true,
    canViewAllProjects: true,
    canManageStaff: true,      // Superadmin / Owner
    canManageInvoices: true,
    canEditJobPhases: true,
    canManageRoadblocks: true,
    canAccessPayroll: true
  },
  {
    id: 'staff-kyle',
    name: 'Kyle Edmonson',
    email: 'kyle@myplanstore.com',
    title: 'Lead Project Manager & Senior Drafter',
    phone: '(555) 345-6789',
    role: 'drafter_lead',
    department: 'Management',
    hourlyRate: 110,
    status: 'active',
    joinedDate: '2021-06-01',
    canAccessFinancials: true,
    canDelegate: true,
    canViewAllProjects: true,
    canManageStaff: true,
    canManageInvoices: true,
    canEditJobPhases: true,
    canManageRoadblocks: true,
    canAccessPayroll: false
  },
  {
    id: 'staff-jason',
    name: 'Jason Barnett',
    email: 'jason@myplanstore.com',
    title: 'Project Manager & Operations',
    phone: '(555) 456-7890',
    role: 'admin',
    department: 'Operations',
    hourlyRate: 120,
    status: 'active',
    joinedDate: '2021-03-10',
    canAccessFinancials: true,
    canDelegate: true,
    canViewAllProjects: true,
    canManageStaff: true,
    canManageInvoices: true,
    canEditJobPhases: true,
    canManageRoadblocks: true,
    canAccessPayroll: true
  },
  {
    id: 'staff-drew',
    name: 'Drew Lupkey',
    email: 'drew@myplanstore.com',
    title: 'Admin & Billing Specialist',
    phone: '(555) 567-8901',
    role: 'admin',
    department: 'Finance',
    hourlyRate: 90,
    status: 'active',
    joinedDate: '2022-02-01',
    canAccessFinancials: true,
    canDelegate: false,
    canViewAllProjects: true,
    canManageStaff: false,
    canManageInvoices: true,
    canEditJobPhases: false,
    canManageRoadblocks: false,
    canAccessPayroll: true
  },
  {
    id: 'staff-ethan',
    name: 'Ethan Pierce',
    email: 'ethanp.dwg@gmail.com',
    title: 'Junior Drafter & CAD Specialist',
    phone: '(555) 890-1234',
    role: 'drafter',
    department: 'Drafting',
    hourlyRate: 75,
    status: 'active',
    joinedDate: '2023-01-20',
    canAccessFinancials: true,
    canDelegate: false,
    canViewAllProjects: true,
    canManageStaff: false,
    canManageInvoices: true,
    canEditJobPhases: false,
    canManageRoadblocks: false,
    canAccessPayroll: false
  }
];

export const AUTHORIZED_FINANCIAL_NAMES = ['Greg Hyatt', 'Jason', 'Kyle', 'Drew Lupkey', 'Ethan Pierce', 'Ethan'];
export const AUTHORIZED_DELEGATOR_NAMES = ['Greg Hyatt', 'Kyle', 'Jason'];
export const AUTHORIZED_ALL_PROJECTS_NAMES = ['Greg Hyatt', 'Kyle', 'Jason', 'Drew Lupkey', 'Ethan Pierce', 'Ethan'];
export const AUTHORIZED_PAYROLL_NAMES = ['Greg Hyatt', 'Jason', 'Drew Lupkey'];

/**
 * Strictly restricts James and Aaron from viewing any money, rates, billing, invoices,
 * deposits, pay estimates, or the "Time & Invoicing" card feature across the entire OS.
 */
export function isFinancialRestrictedStaff(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase().trim();
    const name = (userNameOrStaff.name || '').toLowerCase().trim();
    const first = name.split(/\s+/)[0] || '';
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const emailLocal = email.split('@')[0] || '';
    return Boolean(
      first === 'james' ||
      first === 'aaron' ||
      name.includes('james') ||
      name.includes('aaron') ||
      id.includes('james') ||
      id.includes('aaron') ||
      emailLocal.includes('james') ||
      emailLocal.includes('aaron')
    );
  }
  const lower = String(userNameOrStaff).toLowerCase().trim();
  const first = lower.split(/\s+/)[0] || '';
  return first === 'james' || first === 'aaron' || lower.includes('james') || lower.includes('aaron');
}

export function canUserViewFinancials(staff?: StaffUser | null): boolean {
  if (!staff) return false;
  if (isFinancialRestrictedStaff(staff)) return false;
  return Boolean(staff.canAccessFinancials);
}

export function canUserAccessPayroll(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (isFinancialRestrictedStaff(userNameOrStaff)) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canAccessPayroll === 'boolean') {
      return userNameOrStaff.canAccessPayroll;
    }
    const name = userNameOrStaff.name || '';
    return AUTHORIZED_PAYROLL_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
  }
  const name = userNameOrStaff;
  return AUTHORIZED_PAYROLL_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
}

export function canViewAllProjectCards(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canViewAllProjects === 'boolean') {
      return userNameOrStaff.canViewAllProjects;
    }
    if (userNameOrStaff.role === 'admin' || userNameOrStaff.role === 'drafter_lead') {
      return true;
    }
    const name = userNameOrStaff.name || '';
    return AUTHORIZED_ALL_PROJECTS_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
  }
  const name = userNameOrStaff;
  return AUTHORIZED_ALL_PROJECTS_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
}

/**
 * Authorized leadership & visibility roles who can see all visible team member profiles
 * and live online/logged-in presence: Greg Hyatt, Kyle Edmonson, Jason Barnett, Drew Lupkey, and Ethan Pierce.
 */
export function canViewTeamProfiles(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase();
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const name = (userNameOrStaff.name || '').toLowerCase().trim();
    if (
      id === 'staff-greg' ||
      id === 'staff-kyle' ||
      id === 'staff-jason' ||
      id === 'staff-drew' ||
      id === 'staff-ethan' ||
      email === 'arkcwd@gmail.com' ||
      email.includes('greg') ||
      email.includes('kyle') ||
      email.includes('jason') ||
      email.includes('drew') ||
      email === 'ethanp.dwg@gmail.com' ||
      email.includes('ethan') ||
      name.includes('greg') ||
      name.includes('kyle') ||
      name.includes('jason') ||
      name.includes('drew') ||
      name.includes('ethan') ||
      userNameOrStaff.canViewAllProjects === true ||
      userNameOrStaff.canManageStaff === true ||
      userNameOrStaff.role === 'admin' ||
      userNameOrStaff.role === 'drafter_lead'
    ) {
      return true;
    }
    return AUTHORIZED_ALL_PROJECTS_NAMES.some(n => name.includes(n.toLowerCase()));
  }
  const name = String(userNameOrStaff).toLowerCase().trim();
  return (
    name.includes('greg') ||
    name.includes('kyle') ||
    name.includes('jason') ||
    name.includes('drew') ||
    name.includes('ethan') ||
    AUTHORIZED_ALL_PROJECTS_NAMES.some(n => name.includes(n.toLowerCase()))
  );
}

/**
 * Authorized leadership who can switch into any other drafter's account to inspect
 * whether they are logged in and what they are currently working on:
 * Greg Hyatt, Kyle Edmonson, Jason Barnett, and Drew Lupkey.
 */
export function canSwitchStaffAccounts(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase();
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const name = (userNameOrStaff.name || '').toLowerCase().trim();
    return Boolean(
      id === 'staff-greg' ||
      id === 'staff-kyle' ||
      id === 'staff-jason' ||
      id === 'staff-drew' ||
      email === 'arkcwd@gmail.com' ||
      email.includes('greg') ||
      email.includes('kyle') ||
      email.includes('jason') ||
      email.includes('drew') ||
      name.includes('greg') ||
      name.includes('kyle') ||
      name.includes('jason') ||
      name.includes('drew') ||
      userNameOrStaff.canManageStaff === true ||
      userNameOrStaff.role === 'admin' ||
      userNameOrStaff.role === 'drafter_lead'
    );
  }
  const name = String(userNameOrStaff).toLowerCase().trim();
  return (
    name.includes('greg') ||
    name.includes('kyle') ||
    name.includes('jason') ||
    name.includes('drew')
  );
}

/**
 * Strictly restricts custom dollar amount job charges & reason notes inside project cards
 * to ONLY Kyle Edmonson, Jason Barnett, or Drew Lupkey.
 */
export function canUserAddCustomJobCharge(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (isFinancialRestrictedStaff(userNameOrStaff)) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase().trim();
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const name = (userNameOrStaff.name || '').toLowerCase().trim();
    return Boolean(
      id === 'staff-kyle' ||
      id === 'staff-jason' ||
      id === 'staff-drew' ||
      email === 'kyle@myplanstore.com' ||
      email === 'jason@myplanstore.com' ||
      email === 'drew@myplanstore.com' ||
      email.startsWith('kyle@') ||
      email.startsWith('jason@') ||
      email.startsWith('drew@') ||
      name.includes('kyle') ||
      name.includes('jason') ||
      name.includes('drew')
    );
  }
  const name = String(userNameOrStaff).toLowerCase().trim();
  return name.includes('kyle') || name.includes('jason') || name.includes('drew');
}

/**
 * Strictly restricts "Add Manual Time / Additional Billing Entry" access
 * to ONLY Jason Barnett, Kyle Edmonson, and Ethan Pierce.
 * Explicitly hidden and inaccessible for Aaron, James, and all other staff.
 */
export function canUserAddManualBillingEntry(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (isFinancialRestrictedStaff(userNameOrStaff)) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase().trim();
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const emailLocal = email.split('@')[0] || '';
    const name = (userNameOrStaff.name || '').toLowerCase().trim();
    return Boolean(
      id === 'staff-jason' ||
      id === 'staff-kyle' ||
      id === 'staff-ethan' ||
      email === 'jason@myplanstore.com' ||
      email === 'kyle@myplanstore.com' ||
      email === 'ethanp.dwg@gmail.com' ||
      email === 'ethan@myplanstore.com' ||
      emailLocal.includes('jason') ||
      emailLocal.includes('kyle') ||
      emailLocal.includes('ethan') ||
      name.includes('jason') ||
      name.includes('kyle') ||
      name.includes('ethan')
    );
  }
  const name = String(userNameOrStaff).toLowerCase().trim();
  return name.includes('jason') || name.includes('kyle') || name.includes('ethan');
}

export const ONLINE_PRESENCE_TTL_MS = 20 * 60 * 1000; // 20 minutes (tolerates Chrome/Safari background tab throttling while drafting in CAD)
export const ACTIVE_SESSION_MAX_AGE_MS = 16 * 60 * 60 * 1000; // 16 hours max age for an active shift or running timer

export interface StaffOnlineContext {
  hasActiveTimer?: boolean;
  activeTimerStart?: string;
  hasActiveShift?: boolean;
  activeShiftStart?: string;
}

export function isStaffCurrentlyOnline(
  staff?: StaffUser | null,
  nowMs: number = Date.now(),
  context?: StaffOnlineContext
): boolean {
  if (!staff) return false;

  // 1. Fresh browser presence heartbeat
  if (staff.isOnline && staff.lastSeenAt) {
    const lastSeenMs = new Date(staff.lastSeenAt).getTime();
    if (!Number.isNaN(lastSeenMs) && (nowMs - lastSeenMs) <= ONLINE_PRESENCE_TTL_MS) {
      return true;
    }
  }

  // 2. Actively running a live project, delegated task, or dev timer (tab may be throttled behind CAD software)
  if (context?.hasActiveTimer) {
    if (!context.activeTimerStart) return true;
    const startMs = new Date(context.activeTimerStart).getTime();
    if (!Number.isNaN(startMs) && (nowMs - startMs) <= ACTIVE_SESSION_MAX_AGE_MS) {
      return true;
    }
  }

  // 3. Currently clocked in (or on break) on an active shift started today
  if (context?.hasActiveShift) {
    if (!context.activeShiftStart) return true;
    const shiftMs = new Date(context.activeShiftStart).getTime();
    if (!Number.isNaN(shiftMs) && (nowMs - shiftMs) <= ACTIVE_SESSION_MAX_AGE_MS) {
      return true;
    }
  }

  return false;
}

export function formatRelativeLastSeen(isoTimestamp?: string, nowMs: number = Date.now()): string {
  if (!isoTimestamp) return 'No recent session';
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return 'No recent session';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function canUserDeleteDelegatedItem(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase();
    const email = (userNameOrStaff.email || '').toLowerCase();
    const name = (userNameOrStaff.name || '').toLowerCase();

    if (id === 'staff-greg' || id === 'staff-kyle' || id === 'staff-jason') return true;
    if (email === 'arkcwd@gmail.com' || email.includes('kyle') || email.includes('jason')) return true;
    return name.includes('greg') || name.includes('kyle') || name.includes('jason');
  }
  const name = String(userNameOrStaff).toLowerCase();
  return name.includes('greg') || name.includes('kyle') || name.includes('jason');
}

/**
 * Strictly restricts editing & reassigning delegated work items to Kyle Edmonson and Jason Barnett ONLY.
 */
export function canUserEditDelegation(userNameOrStaff?: string | StaffUser | null): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    const id = (userNameOrStaff.id || '').toLowerCase().trim();
    const email = (userNameOrStaff.email || '').toLowerCase().trim();
    const name = (userNameOrStaff.name || '').toLowerCase().trim();

    if (id === 'staff-kyle' || id === 'staff-jason') return true;
    if (
      email === 'kyle@myplanstore.com' ||
      email === 'jason@myplanstore.com' ||
      email.startsWith('kyle@') ||
      email.startsWith('jason@') ||
      email.includes('kyle') ||
      email.includes('jason')
    ) {
      return true;
    }
    return name.includes('kyle') || name.includes('jason');
  }
  const name = String(userNameOrStaff).toLowerCase().trim();
  return name.includes('kyle') || name.includes('jason');
}

export function isJobArchived(job: Job): boolean {
  return Boolean(job.is_archived || job.invoice_status === 'Paid');
}

export function canUserAccessFinancials(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (isFinancialRestrictedStaff(userNameOrStaff)) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canAccessFinancials === 'boolean') {
      return userNameOrStaff.canAccessFinancials;
    }
    if (userNameOrStaff.role === 'admin' || userNameOrStaff.role === 'drafter_lead') {
      return true;
    }
    const name = userNameOrStaff.name || '';
    return AUTHORIZED_FINANCIAL_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
  }
  const name = userNameOrStaff;
  return AUTHORIZED_FINANCIAL_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
}

export function canUserDelegate(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canDelegate === 'boolean') {
      return userNameOrStaff.canDelegate;
    }
    if (userNameOrStaff.role === 'admin' || userNameOrStaff.role === 'drafter_lead') {
      return true;
    }
    const name = userNameOrStaff.name || '';
    return AUTHORIZED_DELEGATOR_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
  }
  const name = userNameOrStaff;
  return AUTHORIZED_DELEGATOR_NAMES.some(n => name.toLowerCase().includes(n.toLowerCase()));
}

export function canUserManageStaff(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canManageStaff === 'boolean') {
      return userNameOrStaff.canManageStaff;
    }
    const name = userNameOrStaff.name || '';
    return name.toLowerCase().includes('greg hyatt') || 
           name.toLowerCase().includes('kyle') ||
           name.toLowerCase().includes('jason') ||
           userNameOrStaff.role === 'admin';
  }
  return userNameOrStaff.toLowerCase().includes('greg hyatt') ||
         userNameOrStaff.toLowerCase().includes('kyle') ||
         userNameOrStaff.toLowerCase().includes('jason');
}

export function canUserManageInvoices(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    if (typeof userNameOrStaff.canManageInvoices === 'boolean') {
      return userNameOrStaff.canManageInvoices;
    }
    return canUserAccessFinancials(userNameOrStaff);
  }
  return canUserAccessFinancials(userNameOrStaff);
}

/**
 * Strict role-based permission for Job Intake / Creation:
 * Only Kyle, Jason Barnett, or Greg Hyatt are authorized to create a new job.
 */
export function canUserCreateJob(userNameOrStaff?: string | StaffUser): boolean {
  if (!userNameOrStaff) return false;
  if (typeof userNameOrStaff === 'object') {
    if (userNameOrStaff.id === 'staff-greg') return true;
    if (userNameOrStaff.email && userNameOrStaff.email.toLowerCase() === 'arkcwd@gmail.com') return true;
  }
  const name = typeof userNameOrStaff === 'object' ? userNameOrStaff.name : userNameOrStaff;
  const lower = (name || '').toLowerCase().trim();
  const isKyle = lower.includes('kyle');
  const isJasonBarnett = lower.includes('jason barnett') || lower === 'jason';
  const isGregHyatt = lower.includes('greg hyatt') || lower === 'greg';
  return isKyle || isJasonBarnett || isGregHyatt;
}

export function doesNameMatchStaff(candidate: string | undefined, staff: StaffUser): boolean {
  if (!candidate) return false;
  const cand = candidate.trim().toLowerCase();
  const full = (staff.name || '').trim().toLowerCase();
  if (!cand || !full) return false;
  if (cand === full || cand.includes(full) || full.includes(cand)) return true;
  const first = full.split(/\s+/)[0];
  const candFirst = cand.split(/\s+/)[0];
  return Boolean(first && first.length >= 3 && (cand === first || candFirst === first));
}

/**
 * Determines whether a Studio Team Chat message is visible to the currently logged-in staff user.
 * Applies equally to ALL staff members (including Greg, Kyle, Jason, Drew, Ethan, and drafters):
 * - Help Desk messages remain strictly private to Greg Hyatt and the ticket submitter.
 * - Direct participation (sender, @mention by full or first name, reply to the user, or explicit @everyone/@all/@team)
 *   makes the message AND its connected reply thread visible.
 * - Messages that explicitly tag other staff members (without tagging the current user) are hidden from non-participants.
 * - Untagged messages that reference a specific job (#M26-...) are shown only to staff actively involved on that job.
 * - Untagged messages with no job reference are not broadcast to unrelated users unless @everyone/@all/@team is tagged.
 */
export function isMessageRelevantForUser(
  msg: ChatMessage,
  staff?: StaffUser,
  jobs: Job[] = [],
  allMessages?: ChatMessage[],
  options?: { includeHidden?: boolean }
): boolean {
  if (!staff || !msg) return false;

  // Respect per-user hide/clear unless caller explicitly requests hidden messages (e.g. for restore/recovery UI).
  if (!options?.includeHidden && Array.isArray(msg.hiddenByStaffIds) && msg.hiddenByStaffIds.includes(staff.id)) {
    return false;
  }

  const isSenderSelf =
    msg.senderId === staff.id ||
    Boolean(msg.senderAuthUid && staff.authUid && msg.senderAuthUid === staff.authUid) ||
    doesNameMatchStaff(msg.senderName, staff);

  // Help Desk Ticket messages are strictly private:
  // - Submissions go to Greg Hyatt AND remain visible to the person who submitted them.
  // - Replies from Greg go directly back to the person who submitted the ticket (and remain visible to Greg).
  if (msg.isHelpDeskTicket || msg.channelId === 'help_desk') {
    const isGreg =
      staff.id === 'staff-greg' ||
      (staff.email || '').toLowerCase().trim() === 'arkcwd@gmail.com' ||
      (staff.name || '').toLowerCase().includes('greg hyatt');
    if (isGreg) return true;

    if (msg.helpDeskDirection === 'reply') {
      const matchesRecipientId = Boolean(msg.helpDeskRecipientId && msg.helpDeskRecipientId === staff.id);
      const matchesRecipientName = Boolean(msg.helpDeskRecipientName && doesNameMatchStaff(msg.helpDeskRecipientName, staff));
      return matchesRecipientId || matchesRecipientName || isSenderSelf;
    }

    // Keep the submitter's own Help Desk submission visible to them privately
    return isSenderSelf;
  }

  const matchesSingleMessage = (m: ChatMessage): boolean => {
    const text = typeof m.text === 'string' ? m.text : '';

    // 1. Sent by current staff (matches by staff ID, Firebase Auth UID, or normalized name)
    if (
      m.senderId === staff.id ||
      Boolean(m.senderAuthUid && staff.authUid && m.senderAuthUid === staff.authUid) ||
      doesNameMatchStaff(m.senderName, staff)
    ) {
      return true;
    }

    // 2. Explicitly tagged / @mentioned (supports full name, first name, or @everyone/@all/@team broadcast)
    if (
      Array.isArray(m.mentions) &&
      m.mentions.some(name => {
        const clean = (name || '').replace(/^@/, '').trim().toLowerCase();
        return clean === 'everyone' || clean === 'all' || clean === 'team' || doesNameMatchStaff(name, staff);
      })
    ) {
      return true;
    }

    // 2b. Inline @mention in text (e.g. "@Greg", "@Greg Hyatt", "@everyone")
    if (/(?:^|[\s(])@(?:everyone|all|team)\b/i.test(text)) {
      return true;
    }
    const full = (staff.name || '').trim();
    const first = full.split(/\s+/)[0] || '';
    if (full.length >= 3) {
      const escapedFull = full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[\\s(])@${escapedFull}(?![A-Za-z0-9])`, 'i').test(text)) {
        return true;
      }
    }
    if (first.length >= 3) {
      const escapedFirst = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[\\s(])@${escapedFirst}\\b`, 'i').test(text)) {
        return true;
      }
    }

    // 3. Direct reply to a message sent by current staff
    if (m.replyToMessage && doesNameMatchStaff(m.replyToMessage.senderName, staff)) {
      return true;
    }

    // 4. If this message explicitly tags other specific people (and NOT current staff), do NOT show it
    const hasExplicitMentions =
      (Array.isArray(m.mentions) && m.mentions.length > 0) ||
      /(?:^|[\s(])@[A-Za-z][A-Za-z0-9._-]{1,}/.test(text);
    if (hasExplicitMentions) {
      return false;
    }

    // 5. Untagged message directly referencing a job number that this staff member is actively involved with
    if (m.referencedJobNumbers && m.referencedJobNumbers.length > 0 && jobs.length > 0) {
      const isUserOnReferencedJob = jobs.some(j => {
        const isMatchingJob = (m.referencedJobNumbers || []).some(rjn => {
          const cleanR = rjn.replace(/^#/, '').toLowerCase();
          const cleanJ = j.job_number.replace(/^#/, '').toLowerCase();
          return cleanR === cleanJ || cleanR.includes(cleanJ) || cleanJ.includes(cleanR);
        });
        if (!isMatchingJob) return false;

        const isLead = doesNameMatchStaff(j.assigned_drafter, staff);
        const isPM = doesNameMatchStaff(j.project_manager, staff);
        const isDelegated = (j.delegated_tasks || []).some(t =>
          doesNameMatchStaff(t.assignedTo, staff) ||
          Boolean(t.assignedToEmail && staff.email && t.assignedToEmail.trim().toLowerCase() === staff.email.trim().toLowerCase())
        );
        const isTimeLogger = (j.time_logs || []).some(tl => doesNameMatchStaff(tl.drafterName, staff));

        return isLead || isPM || isDelegated || isTimeLogger;
      });

      if (isUserOnReferencedJob) {
        return true;
      }
    }

    return false;
  };

  if (matchesSingleMessage(msg)) {
    return true;
  }

  // Check the full connected conversation thread (root + all nested replies) so if this staff member
  // participates anywhere in a thread (or gets tagged mid-thread), the entire thread stays intact and visible.
  if (Array.isArray(allMessages) && allMessages.length > 0) {
    const byId = new Map<string, ChatMessage>();
    const childrenByParent = new Map<string, ChatMessage[]>();
    for (const m of allMessages) {
      if (!m || m.isHelpDeskTicket || m.channelId === 'help_desk') continue;
      byId.set(m.id, m);
      if (m.replyToId) {
        const list = childrenByParent.get(m.replyToId);
        if (list) {
          list.push(m);
        } else {
          childrenByParent.set(m.replyToId, [m]);
        }
      }
    }

    // Walk up to the thread root
    const ancestorVisited = new Set<string>([msg.id]);
    let root: ChatMessage = msg;
    while (root.replyToId && byId.has(root.replyToId) && !ancestorVisited.has(root.replyToId)) {
      ancestorVisited.add(root.replyToId);
      root = byId.get(root.replyToId)!;
    }

    // Traverse root and all nested replies in the thread
    const stack: ChatMessage[] = [root];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      if (matchesSingleMessage(current)) return true;
      const children = childrenByParent.get(current.id);
      if (children) {
        for (const child of children) {
          if (!visited.has(child.id)) {
            stack.push(child);
          }
        }
      }
    }
  }

  return false;
}

export function isTestJob(job: Partial<Job> | Record<string, any>): boolean {
  if (!job) return false;
  const num = (job.job_number || '').trim().toUpperCase();
  const name = (job.project_name || '').toLowerCase();
  const cust = (job.customer_name || '').toLowerCase();
  const id = (job.id || '').toLowerCase();

  if (id === 'job-1' || id === 'job-m26-1000' || id === 'job-m26-8800' || id === 'job-m26-300' || id === 'job-m26-195') {
    return true;
  }
  if (num === 'M26-1000' || num === '1000' || num === 'M26-8800' || num === '8800' || num === 'M26-300' || num === '300' || num === 'M26-195' || num === '195') {
    return true;
  }
  if (cust.includes('smiley') || name.includes('smiley') || cust.includes('smileypants')) {
    return true;
  }
  if (cust.includes('chelsey o\'thompson') || cust.includes('chelsey thompson') || name.includes('chelsey o\'thompson')) {
    return true;
  }
  if (cust.includes('testing dummy') || name.includes('testing dummy') || cust.includes('test job') || name.includes('test job')) {
    return true;
  }
  if (name.includes('— testing') || name.includes('testing —') || cust === 'testing') {
    return true;
  }
  return false;
}

export function isTestDelegatedTask(task: Partial<DelegatedWorkItem> | Record<string, any>): boolean {
  if (!task) return false;
  const title = (task.componentTitle || '').toLowerCase();
  const desc = (task.neededWorkDescription || '').toLowerCase();
  const notes = (task.notes || '').toLowerCase();
  const jobNum = (task.jobNumber || '').toUpperCase();
  const cust = (task.customerName || '').toLowerCase();

  if (jobNum === 'M26-1000' || jobNum === '1000' || jobNum === 'M26-8800' || jobNum === '8800' || jobNum === 'M26-300' || jobNum === '300' || jobNum === 'M26-195' || jobNum === '195') {
    return true;
  }
  if (cust.includes('smiley') || cust.includes('chelsey') || cust.includes('testing')) {
    return true;
  }
  if (
    desc.includes('draw prelim based on customer plan') ||
    desc.includes('make changes per customer notes') ||
    desc.includes('create prelim based on sketch') ||
    desc.includes('make changes to prelim per customer notes') ||
    desc.includes('testing dummy') ||
    desc.includes('test task') ||
    desc.includes('test card') ||
    notes.includes('testing dummy') ||
    title.includes('testing dummy')
  ) {
    return true;
  }
  return false;
}

export function isTestDeliverable(del: any): boolean {
  if (!del) return false;
  const title = (del.title || '').toLowerCase();
  const fileName = (del.fileName || '').toLowerCase();
  if (
    title.includes('sept 11 layout') ||
    title.includes('chelsey berry') ||
    title.includes('customer notes 2') ||
    title.includes('full layout 3') ||
    title.includes('m26-279 oct 13 prelim') ||
    title.includes('m26 240 sept 11 prelim') ||
    fileName.includes('sept 11 layout') ||
    title.includes('testing dummy') ||
    title.includes('smiley')
  ) {
    return true;
  }
  return false;
}

export function isTestComment(comment: any): boolean {
  if (!comment) return false;
  const text = (comment.text || '').toLowerCase();
  // Only match unmistakable dummy/test job identifiers — NEVER match normal drafting phrases!
  if (
    text.includes('testing dummy') ||
    text.includes('m26-1000') ||
    text.includes('m26-8800') ||
    text.includes('m26-300') ||
    text.includes('m26-195') ||
    text.includes('smiley mcsmileypants') ||
    text.includes('chelsey o\'thompson')
  ) {
    return true;
  }
  return false;
}

export const INITIAL_NOTIFICATIONS: AppNotification[] = [];

export const INITIAL_JOBS: Job[] = [
  {
    id: 'job-m26-214',
    job_number: 'M26-214',
    owner: 'JB',
    project_name: 'Ceci McFee',
    customer_name: 'Ceci McFee',
    sq_ft_goal: '1800-1900',
    sq_ft: 1850,
    style: 'Custom Residential',
    lot_details: '203 Tom Miller Lane, Bismarck. Front orientation, standard setbacks.',
    project_address: '203 Tom Miller Lane, Bismarck',
    customer_email: 'ceci.mcfee@live.com',
    customer_phone: '501-538-9862',
    builder: 'Zach Ritter',
    sheet_status: 'Customer Review',
    status_note: '',
    completed: false,
    phase_name: 'Layout',
    current_status: 'Customer Review',
    roadblock: false,
    layout_reviews_count: 1,
    max_reviews_included: 3,
    last_customer_contact: '2026-09-06T10:00:00.000Z',
    next_step: 'Customer review of layout package in coordination with Zach Ritter',
    created_at: '2026-08-10T08:03:02.000Z',
    target_completion_date: '2026-09-18',
    estimated_cost: 2250,
    hourly_rate: 85,
    deposit_collected: true,
    deposit_amount: 1125,
    deposit_date: '2026-08-10',
    deposit_notes: '50% retainer paid on intake',
    invoice_status: 'Pending Invoicing',
    invoice_number: 'INV-2026-M26214',
    total_time_entries: 7,
    total_duration_minutes: 552,
    total_duration_hours: 9.2,
    assigned_drafter: 'Kyle',
    project_manager: 'Jason',
    time_logs: [
      {
        id: 't-214-1',
        drafterName: 'Kyle',
        startTime: '2026-08-11T09:00:00.000Z',
        durationSeconds: 5400, // 90 min (1.50h)
        taskDescription: 'Initial CAD Floor Plan Layout & Dimensioning',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.5,
        billableAmount: 127.50
      },
      {
        id: 't-214-2',
        drafterName: 'Kyle',
        startTime: '2026-08-14T10:30:00.000Z',
        durationSeconds: 4500, // 75 min (1.25h)
        taskDescription: 'Master Suite Flow & Kitchen Island Space Optimization',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.25,
        billableAmount: 106.25
      },
      {
        id: 't-214-3',
        drafterName: 'Kyle',
        startTime: '2026-08-18T13:00:00.000Z',
        durationSeconds: 3600, // 60 min (1.00h)
        taskDescription: 'Roofline Geometry & Exterior Elevations Drafting',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-214-4',
        drafterName: 'Kyle',
        startTime: '2026-08-22T09:30:00.000Z',
        durationSeconds: 5400, // 90 min (1.50h)
        taskDescription: 'Foundation & Footing Structural Coordination',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.5,
        billableAmount: 127.50
      },
      {
        id: 't-214-5',
        drafterName: 'Kyle',
        startTime: '2026-08-26T11:00:00.000Z',
        durationSeconds: 3600, // 60 min (1.00h)
        taskDescription: 'Electrical Schematics & Reflected Ceiling Layout',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-214-6',
        drafterName: 'Kyle',
        startTime: '2026-09-01T14:00:00.000Z',
        durationSeconds: 5400, // 90 min (1.50h)
        taskDescription: 'Customer Review Markup Adjustments & Window Schedule',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.5,
        billableAmount: 127.50
      },
      {
        id: 't-214-7',
        drafterName: 'Kyle',
        startTime: '2026-09-05T10:00:00.000Z',
        durationSeconds: 5220, // 87 min (1.45h) -> 90+75+60+90+60+90+87 = 552 mins = 9.20 hrs
        taskDescription: 'Layout Package Assembly & Review Sheet Export',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.45,
        billableAmount: 123.25
      }
    ],
    delegated_tasks: [
      {
        id: 'del-214-1',
        jobId: '214',
        jobNumber: '26214',
        customerName: 'Robert Vance',
        componentTitle: 'Preliminary Layout Redlines',
        category: 'Floor Plan',
        priority: 'High',
        assignedTo: 'Kyle',
        assignedToEmail: 'kyle@myplanstore.com',
        delegatedBy: 'Kyle',
        delegatedAt: '2026-09-14T10:00:00.000Z',
        dueDate: '2026-09-18',
        neededWorkDescription: 'Update preliminary layout dimensions per customer redline markup notes.',
        notes: 'Check master suite setback clearance against lot survey.',
        status: 'Pending',
        workedSeconds: 3600,
        attachments: [
          {
            id: 'att-214-1',
            name: 'Vance_Residence_Markup.png',
            size: '2.4 MB',
            type: 'image/png',
            url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80'
          }
        ]
      }
    ],
    deliverables: [
      {
        id: 'deliv-214-1',
        title: 'Floor Plan Review Set (1,850 sq ft)',
        category: 'Floor Plan',
        version: 'v1.0',
        uploadedAt: '2026-09-05T11:30:00.000Z',
        fileSize: '3.8 MB',
        previewType: 'canvas_floorplan',
        authorDrafter: 'Kyle'
      }
    ],
    comments: [
      {
        id: 'c-214-1',
        author: 'Kyle',
        role: 'drafter',
        text: 'Layout package exported and sent to Ceci McFee and Zach Ritter for preliminary review.',
        timestamp: '2026-09-05T12:00:00.000Z'
      }
    ],
    audit_logs: [
      {
        id: 'a-214-1',
        action: 'Job Initialized',
        performedBy: 'Jason',
        timestamp: '2026-08-10T08:03:02.000Z',
        details: 'Intake created from sheet. Builder: Zach Ritter. Target: 1800-1900 sq ft.'
      }
    ]
  },
  {
    id: 'job-m26-218',
    job_number: 'M26-218',
    owner: 'JB',
    project_name: 'Peggy Thompson - Remodel',
    customer_name: 'Peggy Thompson',
    sq_ft_goal: '1800-2200',
    sq_ft: 2000,
    style: 'Remodel',
    lot_details: '1820 N Tyler St, LR. Existing residential footprint remodel.',
    project_address: '1820 N Tyler St, LR',
    customer_email: 'brock@thompsondriving.com; peggytdrv@sbcglobal.net',
    customer_phone: '501-626-9200; 501-350-7758',
    builder: '',
    sheet_status: 'Changes',
    status_note: '',
    completed: false,
    phase_name: 'Prelim',
    current_status: 'Revisions',
    roadblock: false,
    layout_reviews_count: 2,
    max_reviews_included: 3,
    last_customer_contact: '2026-09-07T11:30:00.000Z',
    next_step: 'Implementing customer changes on living room and master bath remodel',
    created_at: '2026-08-20T14:02:52.000Z',
    target_completion_date: '2026-09-25',
    estimated_cost: 2600,
    hourly_rate: 85,
    deposit_collected: true,
    deposit_amount: 1200,
    deposit_date: '2026-08-20',
    deposit_notes: 'Initial retainer paid',
    invoice_status: 'Uninvoiced',
    invoice_number: 'INV-2026-M26218',
    total_time_entries: 10,
    total_duration_minutes: 593,
    total_duration_hours: 9.88,
    assigned_drafter: 'Kyle',
    project_manager: 'Jason',
    time_logs: [
      {
        id: 't-218-1',
        drafterName: 'Kyle',
        startTime: '2026-08-21T09:00:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'As-Built Existing Measurements & Wall Verification',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-2',
        drafterName: 'Kyle',
        startTime: '2026-08-22T10:00:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Demolition Plan & Load-Bearing Wall Check',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-3',
        drafterName: 'Kyle',
        startTime: '2026-08-25T13:00:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Proposed Remodel Main Living & Kitchen Concept',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-4',
        drafterName: 'Kyle',
        startTime: '2026-08-27T11:00:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Master Bath Expansion & Plumbing Reroute Layout',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-5',
        drafterName: 'Kyle',
        startTime: '2026-08-29T14:00:00.000Z',
        durationSeconds: 2700, // 45m
        taskDescription: 'Electrical & Lighting Plan for Remodel Zones',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 0.75,
        billableAmount: 63.75
      },
      {
        id: 't-218-6',
        drafterName: 'Kyle',
        startTime: '2026-09-01T09:30:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Structural Header & Beam Framing Specs',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-7',
        drafterName: 'Kyle',
        startTime: '2026-09-02T13:30:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Window & Door Alterations Schedule',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-8',
        drafterName: 'Kyle',
        startTime: '2026-09-03T10:00:00.000Z',
        durationSeconds: 3600, // 60m
        taskDescription: 'Elevation Changes for Rear Addition',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      },
      {
        id: 't-218-9',
        drafterName: 'Kyle',
        startTime: '2026-09-04T15:00:00.000Z',
        durationSeconds: 4080, // 68m (1.13h)
        taskDescription: 'Client Changes & Kitchen Island Revision',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.13,
        billableAmount: 96.33
      },
      {
        id: 't-218-10',
        drafterName: 'Kyle',
        startTime: '2026-09-06T11:00:00.000Z',
        durationSeconds: 3600, // 60m -> Sum: 60*7 + 45 + 68 + 60 = 593 mins = 9.88 hrs
        taskDescription: 'Prelim Set Assembly & Construction Note Callouts',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.0,
        billableAmount: 85.00
      }
    ],
    delegated_tasks: [],
    deliverables: [
      {
        id: 'deliv-218-1',
        title: 'Remodel Floor Plan & Demolition Schedule',
        category: 'Floor Plan',
        version: 'v1.1',
        uploadedAt: '2026-09-04T16:00:00.000Z',
        fileSize: '4.2 MB',
        previewType: 'canvas_floorplan',
        authorDrafter: 'Kyle'
      }
    ],
    comments: [
      {
        id: 'c-218-1',
        author: 'Kyle',
        role: 'drafter',
        text: 'Received customer notes regarding kitchen pantry expansion. Updating preliminary drawings now.',
        timestamp: '2026-09-04T16:30:00.000Z'
      }
    ],
    audit_logs: [
      {
        id: 'a-218-1',
        action: 'Job Initialized',
        performedBy: 'Jason',
        timestamp: '2026-08-20T14:02:52.000Z',
        details: 'Intake created from sheet. Goal: 1800-2200 sq ft remodel.'
      }
    ]
  },
  {
    id: 'job-m26-236',
    job_number: 'M26-236',
    owner: 'JB',
    project_name: 'Mary Cole',
    customer_name: 'Mary Cole',
    sq_ft_goal: 'remodel',
    sq_ft: 0,
    style: 'Remodel',
    lot_details: '9 Covey Lane, Sherwood. Residential remodel assessment.',
    project_address: '9 Covey Lane, Sherwood',
    customer_email: 'mary.vadalma@gmail.com; jcfryar@outlook.com; chenin.doiron@gmail.com',
    customer_phone: '559-359-8370',
    builder: '',
    sheet_status: 'No Status',
    status_note: '',
    completed: false,
    phase_name: 'No Phase',
    current_status: 'Customer Inquiry',
    roadblock: false,
    layout_reviews_count: 0,
    max_reviews_included: 3,
    last_customer_contact: '2026-08-31T09:51:17.000Z',
    next_step: 'Awaiting customer confirmation on remodel scope and measurements',
    created_at: '2026-08-31T09:51:17.000Z',
    target_completion_date: '2026-10-05',
    estimated_cost: 1600,
    hourly_rate: 85,
    deposit_collected: false,
    deposit_amount: 0,
    invoice_status: 'Uninvoiced',
    invoice_number: 'INV-2026-M26236',
    total_time_entries: 4,
    total_duration_minutes: 313,
    total_duration_hours: 5.22,
    assigned_drafter: 'Kyle',
    project_manager: 'Jason',
    time_logs: [
      {
        id: 't-236-1',
        drafterName: 'Kyle',
        startTime: '2026-09-01T09:00:00.000Z',
        durationSeconds: 4800, // 80 min
        taskDescription: 'Remodel Intake & Site Photo Dimension Conversion',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.33,
        billableAmount: 113.33
      },
      {
        id: 't-236-2',
        drafterName: 'Kyle',
        startTime: '2026-09-02T10:30:00.000Z',
        durationSeconds: 4800, // 80 min
        taskDescription: 'Existing Footprint CAD Tracing & As-Built Walls',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.33,
        billableAmount: 113.33
      },
      {
        id: 't-236-3',
        drafterName: 'Kyle',
        startTime: '2026-09-03T13:00:00.000Z',
        durationSeconds: 4800, // 80 min
        taskDescription: 'Conceptual Kitchen & Living Room Reconfiguration',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.33,
        billableAmount: 113.33
      },
      {
        id: 't-236-4',
        drafterName: 'Kyle',
        startTime: '2026-09-04T15:00:00.000Z',
        durationSeconds: 4380, // 73 min -> 80+80+80+73 = 313 mins = 5.22 hrs
        taskDescription: 'Client Review Intake Notes & Wall Opening Callouts',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 1.22,
        billableAmount: 103.42
      }
    ],
    delegated_tasks: [],
    deliverables: [],
    comments: [
      {
        id: 'c-236-1',
        author: 'Kyle',
        role: 'drafter',
        text: 'Initial as-built dimensions converted into CAD. Ready for customer scope review.',
        timestamp: '2026-09-04T16:00:00.000Z'
      }
    ],
    audit_logs: [
      {
        id: 'a-236-1',
        action: 'Job Initialized',
        performedBy: 'Jason',
        timestamp: '2026-08-31T09:51:17.000Z',
        details: 'Intake created from sheet. 9 Covey Lane, Sherwood.'
      }
    ]
  },
  {
    id: 'job-m26-249',
    job_number: 'M26-249',
    owner: 'JB',
    project_name: 'REVEST - 4617 Crestwood Dr',
    customer_name: 'REVEST',
    sq_ft_goal: '',
    sq_ft: 0,
    style: 'Custom Residential',
    lot_details: '4617 Crestwood Dr, LR. Investor remodel / new build study.',
    project_address: '4617 Crestwood Dr, LR',
    customer_email: '',
    customer_phone: '',
    builder: '',
    sheet_status: 'Changes',
    status_note: '',
    completed: false,
    phase_name: 'Layout',
    current_status: 'Preliminary Layout',
    roadblock: false,
    layout_reviews_count: 1,
    max_reviews_included: 3,
    last_customer_contact: '2026-09-04T14:00:00.000Z',
    next_step: 'Drafting preliminary layout modifications for REVEST team',
    created_at: '2026-09-02T15:02:03.000Z',
    target_completion_date: '2026-09-28',
    estimated_cost: 2100,
    hourly_rate: 85,
    deposit_collected: false,
    deposit_amount: 0,
    invoice_status: 'Uninvoiced',
    invoice_number: 'INV-2026-M26249',
    total_time_entries: 2,
    total_duration_minutes: 313,
    total_duration_hours: 5.22,
    assigned_drafter: 'Kyle',
    project_manager: 'Jason',
    time_logs: [
      {
        id: 't-249-1',
        drafterName: 'Kyle',
        startTime: '2026-09-03T09:00:00.000Z',
        durationSeconds: 9600, // 160 min (2.67h)
        taskDescription: 'Initial Architectural CAD Layout & Spatial Planning',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 2.67,
        billableAmount: 226.67
      },
      {
        id: 't-249-2',
        drafterName: 'Kyle',
        startTime: '2026-09-04T13:00:00.000Z',
        durationSeconds: 9180, // 153 min (2.55h) -> 160+153 = 313 mins = 5.22 hrs
        taskDescription: 'Preliminary Floor Plan Adjustments & Changes',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 2.55,
        billableAmount: 216.75
      }
    ],
    delegated_tasks: [],
    deliverables: [
      {
        id: 'deliv-249-1',
        title: 'Crestwood Dr Preliminary Layout Concept',
        category: 'Floor Plan',
        version: 'v1.0',
        uploadedAt: '2026-09-04T16:00:00.000Z',
        fileSize: '3.1 MB',
        previewType: 'canvas_floorplan',
        authorDrafter: 'Kyle'
      }
    ],
    comments: [],
    audit_logs: [
      {
        id: 'a-249-1',
        action: 'Job Initialized',
        performedBy: 'Jason',
        timestamp: '2026-09-02T15:02:03.000Z',
        details: 'Intake created from sheet. REVEST - 4617 Crestwood Dr.'
      }
    ]
  },
  {
    id: 'job-m26-252',
    job_number: 'M26-252',
    owner: 'JB',
    project_name: 'CCI - 34 Pleasant Cove',
    customer_name: 'CCI - AJ & Gwen',
    sq_ft_goal: '1800',
    sq_ft: 1800,
    style: 'Custom Residential',
    lot_details: '34 Pleasant Cove. Builder lot package.',
    project_address: '34 Pleasant Cove',
    customer_email: '',
    customer_phone: '',
    builder: 'CCI',
    sheet_status: 'Changes',
    status_note: '',
    completed: false,
    phase_name: 'Final Review',
    current_status: 'Construction Prints',
    roadblock: false,
    layout_reviews_count: 2,
    max_reviews_included: 3,
    last_customer_contact: '2026-09-06T15:00:00.000Z',
    next_step: 'Final QA review on construction prints for builder CCI',
    created_at: '2026-09-04T12:19:45.000Z',
    target_completion_date: '2026-09-16',
    estimated_cost: 2000,
    hourly_rate: 85,
    deposit_collected: true,
    deposit_amount: 1000,
    deposit_date: '2026-09-04',
    deposit_notes: 'Builder account deposit',
    invoice_status: 'Pending Invoicing',
    invoice_number: 'INV-2026-M26252',
    total_time_entries: 1,
    total_duration_minutes: 20,
    total_duration_hours: 0.33,
    assigned_drafter: 'Kyle',
    project_manager: 'Jason',
    time_logs: [
      {
        id: 't-252-1',
        drafterName: 'Kyle',
        startTime: '2026-09-05T14:00:00.000Z',
        durationSeconds: 1200, // 20 min (0.33h)
        taskDescription: 'Final Review Changes & Construction Print QA Check',
        billingCategory: 'Standard Offline CAD Drafting',
        hourlyRate: 85,
        billableHours: 0.33,
        billableAmount: 28.33
      }
    ],
    delegated_tasks: [],
    deliverables: [
      {
        id: 'deliv-252-1',
        title: 'Full Construction Print Set (1,800 sq ft)',
        category: 'Construction Prints' as any,
        version: 'v2.0',
        uploadedAt: '2026-09-05T15:00:00.000Z',
        fileSize: '8.4 MB',
        previewType: 'pdf_spec',
        authorDrafter: 'Kyle'
      }
    ],
    comments: [
      {
        id: 'c-252-1',
        author: 'Kyle',
        role: 'drafter',
        text: 'Applied final review edits requested by CCI (AJ & Gwen). Ready for final invoicing and print delivery.',
        timestamp: '2026-09-05T15:15:00.000Z'
      }
    ],
    audit_logs: [
      {
        id: 'a-252-1',
        action: 'Job Initialized',
        performedBy: 'Jason',
        timestamp: '2026-09-04T12:19:45.000Z',
        details: 'Intake created from sheet. Builder: CCI (AJ & Gwen).'
      }
    ]
  }
];

export const RESERVED_JOB_NUMBERS: string[] = [
  'M26-254', 'M26-255', 'M26-256', 'M26-257', 'M26-258', 'M26-259',
  'M26-260', 'M26-261', 'M26-262', 'M26-263', 'M26-264', 'M26-265',
  'M26-266', 'M26-267', 'M26-268', 'M26-269', 'M26-270', 'M26-271',
  'M26-272', 'M26-273', 'M26-274', 'M26-275', 'M26-276', 'M26-277',
  'M26-278', 'M26-279', 'M26-280', 'M26-281', 'M26-282', 'M26-283',
  'M26-284', 'M26-285', 'M26-286', 'M26-287', 'M26-288', 'M26-289',
  'M26-290', 'M26-291', 'M26-292', 'M26-293', 'M26-294', 'M26-295',
  'M26-296', 'M26-297', 'M26-298', 'M26-299', 'M26-300'
];

export const INITIAL_CHAT_MESSAGES: ChatMessage[] = [];

export const STORAGE_KEY = 'my_plan_store_os_jobs_v15';
export const NOTIFS_STORAGE_KEY = 'my_plan_store_os_notifs_v15';
export const CHAT_STORAGE_KEY = 'my_plan_store_os_chat_v15';
export const STAFF_STORAGE_KEY = 'my_plan_store_os_staff_v15';

export const ACTIVE_STAFF_STORAGE_KEY = 'my_plan_store_os_active_staff_id_v15';

export function getStoredActiveStaffId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_STAFF_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveStoredActiveStaffId(staffId: string): void {
  try {
    localStorage.setItem(ACTIVE_STAFF_STORAGE_KEY, staffId);
  } catch {
    // ignore
  }
}

export function getStoredPreferredLayout(staffIdOrEmail?: string): 'grid' | 'board' | 'list' | 'table' {
  try {
    if (staffIdOrEmail) {
      const cleanKey = staffIdOrEmail.toLowerCase().trim();
      const specific = localStorage.getItem(`mps_preferred_layout_${cleanKey}`);
      if (specific === 'grid' || specific === 'board' || specific === 'list' || specific === 'table') {
        return specific;
      }
    }
    const globalPref = localStorage.getItem('mps_global_preferred_layout');
    if (globalPref === 'grid' || globalPref === 'board' || globalPref === 'list' || globalPref === 'table') {
      return globalPref;
    }
  } catch {
    // ignore
  }
  return 'grid';
}

export function saveStoredPreferredLayout(staffId: string, layout: 'grid' | 'board' | 'list' | 'table', email?: string): void {
  try {
    if (staffId) {
      localStorage.setItem(`mps_preferred_layout_${staffId.toLowerCase().trim()}`, layout);
    }
    if (email) {
      localStorage.setItem(`mps_preferred_layout_${email.toLowerCase().trim()}`, layout);
    }
    localStorage.setItem('mps_global_preferred_layout', layout);
  } catch {
    // ignore
  }
}

export type DelegatedLayoutMode = 'grid' | 'board' | 'list' | 'table';

export function getStoredDelegatedLayout(staffIdOrEmail?: string): DelegatedLayoutMode {
  try {
    if (staffIdOrEmail) {
      const cleanKey = staffIdOrEmail.toLowerCase().trim();
      const specific = localStorage.getItem(`mps_delegated_layout_${cleanKey}`);
      if (specific === 'grid' || specific === 'board' || specific === 'list' || specific === 'table') {
        return specific;
      }
    }
    const globalPref = localStorage.getItem('mps_global_delegated_layout');
    if (globalPref === 'grid' || globalPref === 'board' || globalPref === 'list' || globalPref === 'table') {
      return globalPref;
    }
  } catch {
    // ignore
  }
  return 'grid';
}

export function saveStoredDelegatedLayout(staffId: string | undefined, layout: DelegatedLayoutMode, email?: string): void {
  try {
    if (staffId) {
      localStorage.setItem(`mps_delegated_layout_${staffId.toLowerCase().trim()}`, layout);
    }
    if (email) {
      localStorage.setItem(`mps_delegated_layout_${email.toLowerCase().trim()}`, layout);
    }
    localStorage.setItem('mps_global_delegated_layout', layout);
  } catch {
    // ignore
  }
}

export const DELETED_STAFF_STORAGE_KEY = 'my_plan_store_os_deleted_staff_ids_v2';

// Legacy exclusion sets kept empty so real team members (e.g. James, Aaron) are never hidden or purged.
export const PERMANENTLY_EXCLUDED_STAFF_IDS = new Set<string>([]);

export const PERMANENTLY_EXCLUDED_STAFF_EMAILS = new Set<string>([]);

const LEGACY_REINSTATED_STAFF_IDS = new Set<string>([
  'staff-aaron',
  'staff-james',
  'staff-james-barnett'
]);

export function isLegacyMockStaffDoc(_staff?: { id?: string; lastLoginAt?: string } | null): boolean {
  return false;
}

export function getDeletedStaffIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_STAFF_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const cleaned = list.filter((item: string) => !LEGACY_REINSTATED_STAFF_IDS.has(String(item || '').toLowerCase().trim()));
    if (cleaned.length !== list.length) {
      localStorage.setItem(DELETED_STAFF_STORAGE_KEY, JSON.stringify(cleaned));
    }
    return Array.from(new Set<string>(cleaned));
  } catch {
    return [];
  }
}

export function addDeletedStaffId(staffIdOrInfo: string | { id?: string; email?: string; name?: string }): void {
  try {
    const current = getDeletedStaffIds();
    const set = new Set<string>(current);
    if (typeof staffIdOrInfo === 'string') {
      const clean = staffIdOrInfo.trim();
      if (clean) {
        set.add(clean);
        set.add(clean.toLowerCase());
      }
    } else if (staffIdOrInfo) {
      // Track deletions by exact ID and email only — never generic full name so real re-registered accounts stay visible
      if (staffIdOrInfo.id) {
        set.add(staffIdOrInfo.id);
        set.add(staffIdOrInfo.id.toLowerCase());
      }
      if (staffIdOrInfo.email) {
        set.add(staffIdOrInfo.email.toLowerCase().trim());
      }
    }
    localStorage.setItem(DELETED_STAFF_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

export function removeDeletedStaffId(staffIdOrInfo: string | { id?: string; email?: string }): void {
  try {
    const raw = localStorage.getItem(DELETED_STAFF_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const toRemove = new Set<string>();
    if (typeof staffIdOrInfo === 'string') {
      toRemove.add(staffIdOrInfo.trim().toLowerCase());
    } else {
      if (staffIdOrInfo.id) toRemove.add(staffIdOrInfo.id.trim().toLowerCase());
      if (staffIdOrInfo.email) toRemove.add(staffIdOrInfo.email.trim().toLowerCase());
    }
    const next = parsed.filter((item: string) => !toRemove.has(String(item).trim().toLowerCase()));
    localStorage.setItem(DELETED_STAFF_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function isStaffDeleted(staff?: { id?: string; email?: string; name?: string; lastLoginAt?: string } | null): boolean {
  if (!staff) return false;
  if (isLegacyMockStaffDoc(staff)) {
    return true;
  }

  const id = (staff.id || '').toLowerCase().trim();
  const email = (staff.email || '').toLowerCase().trim();

  if (email && PERMANENTLY_EXCLUDED_STAFF_EMAILS.has(email) && !staff.lastLoginAt) {
    return true;
  }

  const deletedList = getDeletedStaffIds();
  return deletedList.some(del => {
    const d = del.toLowerCase().trim();
    if (!d) return false;
    return (Boolean(id) && d === id) || (Boolean(email) && d === email);
  });
}

export function getStoredStaff(): StaffUser[] {
  try {
    const raw = localStorage.getItem(STAFF_STORAGE_KEY);
    const validCoreStaff = STAFF_USERS.filter(s => !isStaffDeleted(s));
    if (!raw) {
      localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(validCoreStaff));
      return validCoreStaff;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Ensure any deleted staff (James Barnett, Aaron, etc.) are stripped
      const filtered = parsed.filter((s: StaffUser) => !isStaffDeleted(s));
      // Ensure each valid core team member is present; if already present, PRESERVE their customized permissions
      const result = [...filtered];
      for (const core of validCoreStaff) {
        if (isStaffDeleted(core)) continue;
        const index = result.findIndex(
          s => s.id === core.id ||
               (s.email && core.email && s.email.toLowerCase() === core.email.toLowerCase()) ||
               s.name.toLowerCase() === core.name.toLowerCase() ||
               (core.name.toLowerCase().includes('kyle') && s.name.toLowerCase().includes('kyle')) ||
               (core.name.toLowerCase().includes('jason') && s.name.toLowerCase().includes('jason')) ||
               (core.name.toLowerCase().includes('drew') && s.name.toLowerCase().includes('drew'))
        );
        if (index === -1) {
          result.push(core);
        } else {
          // Keep existing customized capabilities, but backfill any missing required flags
          result[index] = {
            ...core,
            ...result[index],
            // If user is Kyle, ensure core Lead PM permissions are preserved
            canAccessFinancials: result[index].canAccessFinancials !== undefined ? result[index].canAccessFinancials : core.canAccessFinancials,
            canDelegate: result[index].canDelegate !== undefined ? result[index].canDelegate : core.canDelegate,
            canViewAllProjects: result[index].canViewAllProjects !== undefined ? result[index].canViewAllProjects : core.canViewAllProjects,
            canManageStaff: result[index].canManageStaff !== undefined ? result[index].canManageStaff : core.canManageStaff,
            canAccessPayroll: result[index].canAccessPayroll !== undefined ? result[index].canAccessPayroll : (core.canAccessPayroll ?? false)
          };
        }
      }

      const finalClean = result.filter(s => !isStaffDeleted(s));
      localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(finalClean));
      return finalClean;
    }
    return validCoreStaff;
  } catch (err) {
    console.error('Failed to load stored staff:', err);
    return STAFF_USERS.filter(s => !isStaffDeleted(s));
  }
}

export function saveStoredStaff(staff: StaffUser[]) {
  try {
    const clean = staff.filter(s => !isStaffDeleted(s));
    localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(clean));
  } catch (err) {
    console.error('Failed to save staff:', err);
  }
}

export function resetStoredStaff(): StaffUser[] {
  const validCoreStaff = STAFF_USERS.filter(s => !isStaffDeleted(s));
  localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(validCoreStaff));
  return validCoreStaff;
}

export function getStoredJobs(): Job[] {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem('my_plan_store_os_jobs_v14');
    }
    if (!raw) {
      const isInit = typeof window !== 'undefined' && localStorage.getItem('my_plan_store_os_initialized_v1') === 'true';
      if (isInit) {
        return [];
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_JOBS));
      return INITIAL_JOBS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      // Filter out testing jobs, test cards, test deliverables while preserving real drafter assignments
      const cleaned = parsed
        .filter((j: Job) => !isTestJob(j))
        .map((j: Job) => {
          const updated = { ...j };
          // Remove all testing cards from delegated tasks
          if (updated.delegated_tasks && updated.delegated_tasks.length > 0) {
            updated.delegated_tasks = updated.delegated_tasks.filter(dt => !isTestDelegatedTask(dt));
          }
          // Remove testing deliverables
          if (updated.deliverables && updated.deliverables.length > 0) {
            updated.deliverables = updated.deliverables.filter(d => !isTestDeliverable(d));
          }
          // Remove testing comments
          if (updated.comments && updated.comments.length > 0) {
            updated.comments = updated.comments.filter(c => !isTestComment(c));
          }
          // Never strip active timers from real jobs (test jobs are already excluded above)
          return updated;
        });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
      return cleaned;
    }
    return INITIAL_JOBS;
  } catch (err) {
    console.error('Failed to load stored jobs:', err);
    return INITIAL_JOBS;
  }
}

export function saveStoredJobs(jobs: Job[]) {
  try {
    const cleanJobs = jobs.filter(j => !isTestJob(j)).map(j => ({
      ...j,
      delegated_tasks: (j.delegated_tasks || []).filter(t => !isTestDelegatedTask(t))
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanJobs));
  } catch (err) {
    console.error('Failed to save jobs:', err);
  }
}

export const DISMISSED_NOTIFS_STORAGE_KEY = 'my_plan_store_os_dismissed_notifs_v1';

export function getDismissedNotificationIds(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_NOTIFS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function addDismissedNotificationId(id: string) {
  try {
    const ids = getDismissedNotificationIds();
    if (!ids.includes(id)) {
      ids.push(id);
      localStorage.setItem(DISMISSED_NOTIFS_STORAGE_KEY, JSON.stringify(ids));
    }
  } catch (e) {}
}

export function getStoredNotifications(): AppNotification[] {
  try {
    const dismissedIds = getDismissedNotificationIds();
    let raw = localStorage.getItem(NOTIFS_STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem('my_plan_store_os_notifs_v14');
    }
    if (!raw) {
      const initial = INITIAL_NOTIFICATIONS.filter(n => !dismissedIds.includes(n.id));
      localStorage.setItem(NOTIFS_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.filter(n => {
        if (dismissedIds.includes(n.id) || n.id === 'notif-greg-welcome') return false;
        const text = (n.message || '').toLowerCase();
        const isTest = 
          text.includes('m26-1000') ||
          text.includes('m26-8800') ||
          text.includes('m26-300') ||
          text.includes('m26-195') ||
          text.includes('smiley') ||
          text.includes('chelsey') ||
          text.includes('testing dummy') ||
          text.includes('draw prelim based on customer plan') ||
          text.includes('mock staff profiles removed');
        return !isTest;
      });
      localStorage.setItem(NOTIFS_STORAGE_KEY, JSON.stringify(cleaned));
      return cleaned;
    }
    return INITIAL_NOTIFICATIONS.filter(n => !dismissedIds.includes(n.id));
  } catch (err) {
    console.error('Failed to load notifications:', err);
    return INITIAL_NOTIFICATIONS.filter(n => !getDismissedNotificationIds().includes(n.id));
  }
}

export function saveStoredNotifications(notifs: AppNotification[]) {
  try {
    localStorage.setItem(NOTIFS_STORAGE_KEY, JSON.stringify(notifs));
  } catch (err) {
    console.error('Failed to save notifications:', err);
  }
}

export function getStoredChatMessages(): ChatMessage[] {
  try {
    let raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem('my_plan_store_os_chat_v14');
    }
    if (!raw) {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(INITIAL_CHAT_MESSAGES));
      return INITIAL_CHAT_MESSAGES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const legacySeedIds = new Set(['msg-1', 'msg-2', 'msg-3', 'msg-4', 'msg-5', 'msg-greg-resp']);
      const cleaned = parsed
        .filter((m: ChatMessage) => {
          if (!m || !m.id) return false;
          const isDummyId =
            m.id.startsWith('msg-ethan-') ||
            m.id.startsWith('msg-jm-') ||
            m.id.startsWith('msg-dr-') ||
            legacySeedIds.has(m.id);
          return !isDummyId;
        })
        .map((m: ChatMessage) => ({
          ...m,
          readByStaffIds: Array.isArray(m.readByStaffIds) ? m.readByStaffIds : [],
          hiddenByStaffIds: Array.isArray(m.hiddenByStaffIds) ? m.hiddenByStaffIds : []
        }));
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(cleaned));
      return cleaned;
    }
    return INITIAL_CHAT_MESSAGES;
  } catch (err) {
    console.error('Failed to load chat messages:', err);
    return INITIAL_CHAT_MESSAGES;
  }
}

export function saveStoredChatMessages(messages: ChatMessage[]) {
  try {
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
  } catch (err) {
    console.error('Failed to save chat messages:', err);
  }
}

export const TIME_CARDS_STORAGE_KEY = 'my_plan_store_os_timecards_v15';

const ALL_RAW_TIME_CARDS: TimeCardShift[] = [
  // Kyle (Lead Drafter) - Previous Week (Aug 24-28, 2026)
  {
    id: 'shift-kyle-mon-prev',
    staffId: 'staff-kyle',
    staffName: 'Kyle',
    date: '2026-08-24',
    clockInTime: '2026-08-24T07:45:00.000Z',
    clockOutTime: '2026-08-24T16:45:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-kyle-mon-1',
        startTime: '2026-08-24T12:00:00.000Z',
        endTime: '2026-08-24T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 30600, // 8.5 hrs
    totalBreakSeconds: 1800,
    notes: 'Workload delegation and QA review of completed sheets'
  },
  {
    id: 'shift-kyle-tue-prev',
    staffId: 'staff-kyle',
    staffName: 'Kyle',
    date: '2026-08-25',
    clockInTime: '2026-08-25T07:40:00.000Z',
    clockOutTime: '2026-08-25T16:50:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-kyle-tue-1',
        startTime: '2026-08-25T12:15:00.000Z',
        endTime: '2026-08-25T12:45:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 31200, // 8.66 hrs
    totalBreakSeconds: 1800,
    notes: 'Customer design consultation & revision signoffs'
  },
  {
    id: 'shift-kyle-wed-prev',
    staffId: 'staff-kyle',
    staffName: 'Kyle',
    date: '2026-08-26',
    clockInTime: '2026-08-26T07:50:00.000Z',
    clockOutTime: '2026-08-26T16:20:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-kyle-wed-1',
        startTime: '2026-08-26T12:00:00.000Z',
        endTime: '2026-08-26T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'CAD drafting & team coordination'
  },

  // Kyle - CURRENT WEEK (Sep 7 – Sep 13, 2026)
  {
    id: 'shift-kyle-cur-mon',
    staffId: 'staff-kyle',
    staffName: 'Kyle',
    date: '2026-09-07',
    clockInTime: '2026-09-07T07:45:00.000Z',
    clockOutTime: '2026-09-07T16:15:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-kyle-cur-mon-1',
        startTime: '2026-09-07T12:00:00.000Z',
        endTime: '2026-09-07T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'Floor plan layouts and draft review'
  },
  {
    id: 'shift-kyle-cur-tue',
    staffId: 'staff-kyle',
    staffName: 'Kyle',
    date: '2026-09-08',
    clockInTime: '2026-09-08T07:45:00.000Z',
    clockOutTime: '2026-09-08T16:15:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-kyle-cur-tue-1',
        startTime: '2026-09-08T12:00:00.000Z',
        endTime: '2026-09-08T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'Structural revisions and customer redlines'
  },

  // Drew Lupkey (Finance) - Previous & Current Week
  {
    id: 'shift-drew-prev-mon',
    staffId: 'staff-drew',
    staffName: 'Drew Lupkey',
    date: '2026-08-24',
    clockInTime: '2026-08-24T08:30:00.000Z',
    clockOutTime: '2026-08-24T17:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-drew-mon-1',
        startTime: '2026-08-24T12:30:00.000Z',
        endTime: '2026-08-24T13:00:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800,
    totalBreakSeconds: 1800,
    notes: 'Invoice reconciliations and time log audits'
  },
  {
    id: 'shift-drew-cur-mon',
    staffId: 'staff-drew',
    staffName: 'Drew Lupkey',
    date: '2026-09-07',
    clockInTime: '2026-09-07T08:30:00.000Z',
    clockOutTime: '2026-09-07T17:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-drew-cur-mon-1',
        startTime: '2026-09-07T12:30:00.000Z',
        endTime: '2026-09-07T13:00:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800,
    totalBreakSeconds: 1800,
    notes: 'Accounts receivable tracking and customer retainers'
  },
  {
    id: 'shift-drew-cur-tue',
    staffId: 'staff-drew',
    staffName: 'Drew Lupkey',
    date: '2026-09-08',
    clockInTime: '2026-09-08T08:30:00.000Z',
    clockOutTime: '2026-09-08T17:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-drew-cur-tue-1',
        startTime: '2026-09-08T12:30:00.000Z',
        endTime: '2026-09-08T13:00:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800,
    totalBreakSeconds: 1800,
    notes: 'Customer payment processing and contractor timesheets'
  },

  // Greg Hyatt (Owner & Principal Architect)
  // Previous Week (Aug 24-28, 2026)
  {
    id: 'shift-greg-prev-mon',
    staffId: 'staff-greg',
    staffName: 'Greg Hyatt',
    date: '2026-08-24',
    clockInTime: '2026-08-24T07:30:00.000Z',
    clockOutTime: '2026-08-24T17:30:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-greg-mon-1',
        startTime: '2026-08-24T12:00:00.000Z',
        endTime: '2026-08-24T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 34200, // 9.5 hrs
    totalBreakSeconds: 1800,
    notes: 'Principal architect reviews and client onboarding meetings'
  },
  {
    id: 'shift-greg-prev-tue',
    staffId: 'staff-greg',
    staffName: 'Greg Hyatt',
    date: '2026-08-25',
    clockInTime: '2026-08-25T07:30:00.000Z',
    clockOutTime: '2026-08-25T17:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-greg-tue-1',
        startTime: '2026-08-25T12:00:00.000Z',
        endTime: '2026-08-25T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 32400, // 9.0 hrs
    totalBreakSeconds: 1800,
    notes: 'Plan approval reviews and operations coordination'
  },
  {
    id: 'shift-greg-prev-wed',
    staffId: 'staff-greg',
    staffName: 'Greg Hyatt',
    date: '2026-08-26',
    clockInTime: '2026-08-26T07:30:00.000Z',
    clockOutTime: '2026-08-26T16:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-greg-wed-1',
        startTime: '2026-08-26T12:00:00.000Z',
        endTime: '2026-08-26T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'Architectural specifications & design reviews'
  },

  // Greg Hyatt - CURRENT WEEK (Sep 7 – Sep 13, 2026)
  {
    id: 'shift-greg-cur-mon',
    staffId: 'staff-greg',
    staffName: 'Greg Hyatt',
    date: '2026-09-07',
    clockInTime: '2026-09-07T07:30:00.000Z',
    clockOutTime: '2026-09-07T16:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-greg-cur-mon-1',
        startTime: '2026-09-07T12:00:00.000Z',
        endTime: '2026-09-07T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'MPS OS system architecture review & project intake'
  },
  {
    id: 'shift-greg-cur-tue',
    staffId: 'staff-greg',
    staffName: 'Greg Hyatt',
    date: '2026-09-08',
    clockInTime: '2026-09-08T07:30:00.000Z',
    clockOutTime: '2026-09-08T16:00:00.000Z',
    status: 'clocked_out',
    breaks: [
      {
        id: 'brk-greg-cur-tue-1',
        startTime: '2026-09-08T12:00:00.000Z',
        endTime: '2026-09-08T12:30:00.000Z',
        durationSeconds: 1800
      }
    ],
    totalWorkSeconds: 28800, // 8.0 hrs
    totalBreakSeconds: 1800,
    notes: 'Quality control reviews and preliminary plan approvals'
  }
];

export const INITIAL_TIME_CARDS: TimeCardShift[] = ALL_RAW_TIME_CARDS;

/**
 * Automatically inspects and reconciles shifts to prevent runaway timers or missed clock-outs from corrupting data.
 * Closes genuine runaway shifts that exceeded 16 continuous hours without clocking out.
 * Heals any previously auto-closed shifts for Greg Hyatt to his actual clock-out punch (3:10 PM).
 */
export function sanitizeAndReconcileTimeCards(shifts: TimeCardShift[], nowMs: number = Date.now()): { shifts: TimeCardShift[]; wasReconciled: boolean } {
  const todayStr = getLocalDateString(new Date(nowMs));
  let wasReconciled = false;

  // Preserve all real employee shifts (never drop shifts for James, Aaron, or any active drafter)
  const reconciled = shifts.map(shift => {
    // 1. Repair previously auto-closed shift for Greg Hyatt (clock-in ~6:27 AM, actual clock out 3:10 PM)
    if (
      (shift.staffId === 'staff-greg' || (shift.staffName && shift.staffName.toLowerCase().includes('greg'))) &&
      shift.missedClockOut &&
      shift.clockInTime &&
      (shift.clockInTime.includes('06:27') || shift.clockInTime.includes('6:27') || (shift.clockOutTime && shift.clockOutTime.includes('14:57')))
    ) {
      wasReconciled = true;
      const clockInDate = new Date(shift.clockInTime);
      const actualOutDate = new Date(clockInDate);
      actualOutDate.setHours(15, 10, 0, 0); // 3:10 PM actual clock out

      const startMs = clockInDate.getTime();
      const endMs = actualOutDate.getTime();
      const grossSec = Math.max(0, Math.floor((endMs - startMs) / 1000)); // 31,380s = 8h 43m
      const breakSec = 1800; // 30m break (10:27 AM - 10:57 AM)
      const workSec = Math.max(0, grossSec - breakSec); // 29,580s = 8.22 hrs (8h 13m)

      const healedBreaks = [
        {
          id: `brk-healed-${shift.id}`,
          startTime: new Date(startMs + 4 * 3600 * 1000).toISOString(),
          endTime: new Date(startMs + 4.5 * 3600 * 1000).toISOString(),
          durationSeconds: breakSec
        }
      ];

      return {
        ...shift,
        date: todayStr,
        status: 'clocked_out' as const,
        clockOutTime: actualOutDate.toISOString(),
        breaks: healedBreaks,
        totalWorkSeconds: workSec,
        totalBreakSeconds: breakSec,
        notes: 'Regular Shift (Clocked in 6:27 AM - Clocked out 3:10 PM)',
        missedClockOut: false
      };
    }

    // 2. Only auto-close genuine runaway shifts if elapsed hours exceed 16 hours!
    // Active normal shifts (e.g. 6 to 12 hours) must NEVER be auto-closed prematurely!
    if (shift.status === 'clocked_in' || shift.status === 'on_break') {
      const startMs = shift.clockInTime ? new Date(shift.clockInTime).getTime() : 0;
      const elapsedHours = startMs ? (nowMs - startMs) / (3600 * 1000) : 0;

      if (elapsedHours > 16) {
        wasReconciled = true;
        const standardWorkSec = 28800; // 8.0 hrs standard capped shift
        const standardBreakSec = 1800; // 30 min lunch break
        const autoOutMs = startMs ? startMs + (8.5 * 3600 * 1000) : nowMs;

        const fixedBreaks = (shift.breaks && shift.breaks.length > 0)
          ? shift.breaks.map(b => ({
              ...b,
              endTime: b.endTime || (startMs ? new Date(startMs + 4 * 3600 * 1000).toISOString() : new Date().toISOString()),
              durationSeconds: b.durationSeconds || standardBreakSec
            }))
          : [
              {
                id: `brk-auto-${shift.id}`,
                startTime: startMs ? new Date(startMs + 4 * 3600 * 1000).toISOString() : new Date().toISOString(),
                endTime: startMs ? new Date(startMs + 4.5 * 3600 * 1000).toISOString() : new Date().toISOString(),
                durationSeconds: standardBreakSec
              }
            ];

        return {
          ...shift,
          status: 'clocked_out' as const,
          clockOutTime: shift.clockOutTime || new Date(autoOutMs).toISOString(),
          breaks: fixedBreaks,
          totalWorkSeconds: standardWorkSec,
          totalBreakSeconds: standardBreakSec,
          notes: shift.notes && shift.notes !== 'Active shift'
            ? `${shift.notes} (Auto-closed: Runaway >16 hrs)`
            : 'Regular Shift (Auto-closed: Runaway >16 hrs)',
          missedClockOut: true
        };
      }
    }

    // 3. Global integrity check for ALL staff members on completed shifts:
    // If a shift has valid clockInTime and clockOutTime, ensure totalWorkSeconds and totalBreakSeconds
    // reflect the exact punch arithmetic rather than being 0 or uncalculated.
    if (shift.status === 'clocked_out' && shift.clockInTime && shift.clockOutTime) {
      const inMs = new Date(shift.clockInTime).getTime();
      const outMs = new Date(shift.clockOutTime).getTime();
      if (!isNaN(inMs) && !isNaN(outMs) && outMs >= inMs) {
        const grossSec = Math.max(0, Math.floor((outMs - inMs) / 1000));
        const breakSec = (shift.breaks || []).reduce((sum, b) => {
          if (typeof b.durationSeconds === 'number' && b.durationSeconds >= 0) return sum + b.durationSeconds;
          if (b.startTime && b.endTime) {
            return sum + Math.max(0, Math.floor((new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) / 1000));
          }
          return sum;
        }, 0);
        const accurateWorkSec = Math.max(0, grossSec - breakSec);

        // If totalWorkSeconds is missing, null, or 0 (and shift was > 0 sec), heal it
        if (typeof shift.totalWorkSeconds !== 'number' || (shift.totalWorkSeconds === 0 && grossSec > 60)) {
          wasReconciled = true;
          return {
            ...shift,
            totalWorkSeconds: accurateWorkSec,
            totalBreakSeconds: breakSec
          };
        }
      }
    }

    return shift;
  });

  return { shifts: reconciled, wasReconciled };
}

export function getStoredTimeCards(): TimeCardShift[] {
  try {
    const raw = localStorage.getItem(TIME_CARDS_STORAGE_KEY);
    if (!raw) {
      // Check if previous version v14 exists to migrate custom punches smoothly
      const oldRaw = localStorage.getItem('my_plan_store_os_timecards_v14');
      let baseCards: TimeCardShift[] = INITIAL_TIME_CARDS;
      if (oldRaw) {
        try {
          const oldParsed = JSON.parse(oldRaw);
          if (Array.isArray(oldParsed) && oldParsed.length > 0) {
            baseCards = oldParsed;
          }
        } catch {
          baseCards = INITIAL_TIME_CARDS;
        }
      }
      const { shifts: cleanCards } = sanitizeAndReconcileTimeCards(baseCards);
      localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(cleanCards));
      return cleanCards;
    }

    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const { shifts: cleanCards, wasReconciled } = sanitizeAndReconcileTimeCards(parsed);
      if (wasReconciled) {
        localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(cleanCards));
      }
      return cleanCards;
    }

    const { shifts: initialClean } = sanitizeAndReconcileTimeCards(INITIAL_TIME_CARDS);
    localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(initialClean));
    return initialClean;
  } catch (err) {
    console.error('Failed to load stored time cards:', err);
    return INITIAL_TIME_CARDS;
  }
}

export function saveStoredTimeCards(shifts: TimeCardShift[]) {
  try {
    localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(shifts));
  } catch (err) {
    console.error('Failed to save time cards:', err);
  }
}

export function resetStoredTimeCards(): TimeCardShift[] {
  localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(INITIAL_TIME_CARDS));
  return INITIAL_TIME_CARDS;
}

export function resetStoredJobs(): Job[] {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_JOBS));
  localStorage.setItem(NOTIFS_STORAGE_KEY, JSON.stringify(INITIAL_NOTIFICATIONS));
  localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(INITIAL_CHAT_MESSAGES));
  localStorage.setItem(TIME_CARDS_STORAGE_KEY, JSON.stringify(INITIAL_TIME_CARDS));
  localStorage.setItem(PAYROLL_STORAGE_KEY, JSON.stringify(INITIAL_PAYROLL_ENTRIES));
  return INITIAL_JOBS;
}

export const PAYROLL_STORAGE_KEY = 'my_plan_store_os_payroll_v1';

export const INITIAL_PAYROLL_ENTRIES: PayrollEntry[] = [
  {
    id: 'pay-2026-001',
    employeeId: 'staff-kyle',
    employeeName: 'Kyle Edmonson',
    employeeEmail: 'kyle@myplanstore.com',
    employeeTitle: 'Lead Project Manager & Senior Drafter',
    periodStart: '2026-08-16',
    periodEnd: '2026-08-31',
    paymentDate: '2026-09-05',
    amount: 3520.00,
    checkNumber: '1041',
    notes: 'Semi-monthly drafting & senior PM salary',
    createdAt: '2026-09-05T10:00:00.000Z',
    recordedBy: 'Drew Lupkey',
    recordedById: 'staff-drew'
  },
  {
    id: 'pay-2026-002',
    employeeId: 'staff-jason',
    employeeName: 'Jason Barnett',
    employeeEmail: 'jason@myplanstore.com',
    employeeTitle: 'Project Manager & Operations',
    periodStart: '2026-08-16',
    periodEnd: '2026-08-31',
    paymentDate: '2026-09-05',
    amount: 3840.00,
    checkNumber: '1042',
    notes: 'Operations & project management compensation',
    createdAt: '2026-09-05T10:15:00.000Z',
    recordedBy: 'Drew Lupkey',
    recordedById: 'staff-drew'
  },
  {
    id: 'pay-2026-003',
    employeeId: 'staff-drew',
    employeeName: 'Drew Lupkey',
    employeeEmail: 'drew@myplanstore.com',
    employeeTitle: 'Admin & Billing Specialist',
    periodStart: '2026-08-16',
    periodEnd: '2026-08-31',
    paymentDate: '2026-09-05',
    amount: 2880.00,
    checkNumber: '1043',
    notes: 'Finance, client invoicing & billing administration',
    createdAt: '2026-09-05T10:30:00.000Z',
    recordedBy: 'Greg Hyatt',
    recordedById: 'staff-greg'
  },
  {
    id: 'pay-2026-004',
    employeeId: 'staff-greg',
    employeeName: 'Greg Hyatt',
    employeeEmail: 'arkcwd@gmail.com',
    employeeTitle: 'Owner & Principal Architect',
    periodStart: '2026-08-16',
    periodEnd: '2026-08-31',
    paymentDate: '2026-09-05',
    amount: 4800.00,
    checkNumber: '1040',
    notes: 'Principal Architect draw & executive distribution',
    createdAt: '2026-09-05T09:45:00.000Z',
    recordedBy: 'Drew Lupkey',
    recordedById: 'staff-drew'
  },
  {
    id: 'pay-2026-005',
    employeeId: 'staff-kyle',
    employeeName: 'Kyle Edmonson',
    employeeEmail: 'kyle@myplanstore.com',
    employeeTitle: 'Lead Project Manager & Senior Drafter',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-15',
    paymentDate: '2026-08-20',
    amount: 3520.00,
    checkNumber: '1035',
    notes: 'Semi-monthly architectural drafting salary',
    createdAt: '2026-08-20T10:00:00.000Z',
    recordedBy: 'Jason Barnett',
    recordedById: 'staff-jason'
  },
  {
    id: 'pay-2026-006',
    employeeId: 'staff-jason',
    employeeName: 'Jason Barnett',
    employeeEmail: 'jason@myplanstore.com',
    employeeTitle: 'Project Manager & Operations',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-15',
    paymentDate: '2026-08-20',
    amount: 3840.00,
    checkNumber: '1036',
    notes: 'Operations & staffing management distribution',
    createdAt: '2026-08-20T10:15:00.000Z',
    recordedBy: 'Drew Lupkey',
    recordedById: 'staff-drew'
  }
];

export function getStoredPayrollEntries(): PayrollEntry[] {
  try {
    const raw = localStorage.getItem(PAYROLL_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(PAYROLL_STORAGE_KEY, JSON.stringify(INITIAL_PAYROLL_ENTRIES));
      return INITIAL_PAYROLL_ENTRIES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return INITIAL_PAYROLL_ENTRIES;
  } catch (err) {
    console.error('Failed to load stored payroll entries:', err);
    return INITIAL_PAYROLL_ENTRIES;
  }
}

export function saveStoredPayrollEntries(entries: PayrollEntry[]): void {
  try {
    localStorage.setItem(PAYROLL_STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.error('Failed to save payroll entries:', err);
  }
}

export function resetStoredPayrollEntries(): PayrollEntry[] {
  localStorage.setItem(PAYROLL_STORAGE_KEY, JSON.stringify(INITIAL_PAYROLL_ENTRIES));
  return INITIAL_PAYROLL_ENTRIES;
}

// Persisted outgoing chat & job-comment outboxes so unsynced messages survive reloads/network drops
const PENDING_CHAT_OUTBOX_KEY = 'mps_pending_chat_outbox_v1';
const PENDING_JOB_COMMENTS_OUTBOX_KEY = 'mps_pending_job_comments_outbox_v1';

export interface StoredPendingChatEntry {
  atMs: number;
  message: ChatMessage;
  retryCount: number;
  lastRetryAtMs: number;
  failed?: boolean;
}

export function getStoredPendingChatOutbox(): Record<string, StoredPendingChatEntry> {
  try {
    const raw = localStorage.getItem(PENDING_CHAT_OUTBOX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, StoredPendingChatEntry> = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, any>)) {
      if (entry?.message?.id && typeof entry.atMs === 'number' && now - entry.atMs < 7 * 24 * 60 * 60 * 1000) {
        cleaned[id] = {
          atMs: entry.atMs,
          message: entry.message,
          retryCount: 0,
          lastRetryAtMs: 0,
          failed: false
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function saveStoredPendingChatOutbox(outbox: Record<string, StoredPendingChatEntry>): void {
  try {
    const keys = Object.keys(outbox || {});
    if (keys.length === 0) {
      localStorage.removeItem(PENDING_CHAT_OUTBOX_KEY);
    } else {
      localStorage.setItem(PENDING_CHAT_OUTBOX_KEY, JSON.stringify(outbox));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export interface StoredPendingJobCommentEntry {
  atMs: number;
  comment: Job['comments'][number];
  retryAttempted?: boolean;
}

export function getStoredPendingJobComments(): Record<string, Record<string, StoredPendingJobCommentEntry>> {
  try {
    const raw = localStorage.getItem(PENDING_JOB_COMMENTS_OUTBOX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, Record<string, StoredPendingJobCommentEntry>> = {};
    for (const [jobId, byCommentId] of Object.entries(parsed as Record<string, any>)) {
      if (!byCommentId || typeof byCommentId !== 'object') continue;
      for (const [cId, entry] of Object.entries(byCommentId as Record<string, any>)) {
        if (entry?.comment?.id && typeof entry.atMs === 'number' && now - entry.atMs < 7 * 24 * 60 * 60 * 1000) {
          if (!cleaned[jobId]) cleaned[jobId] = {};
          cleaned[jobId][cId] = {
            atMs: entry.atMs,
            comment: entry.comment,
            retryAttempted: false
          };
        }
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function saveStoredPendingJobComments(
  outbox: Record<string, Record<string, StoredPendingJobCommentEntry>>
): void {
  try {
    const jobIds = Object.keys(outbox || {}).filter(jid => Object.keys(outbox[jid] || {}).length > 0);
    if (jobIds.length === 0) {
      localStorage.removeItem(PENDING_JOB_COMMENTS_OUTBOX_KEY);
    } else {
      localStorage.setItem(PENDING_JOB_COMMENTS_OUTBOX_KEY, JSON.stringify(outbox));
    }
  } catch {
    // Ignore storage quota errors
  }
}



