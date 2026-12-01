import { AppNotification, StaffUser } from '../types';

export interface MentionSegment {
  type: 'mention' | 'text';
  text: string;
  staff?: StaffUser;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface MentionTokenEntry {
  token: string;
  tokenLower: string;
  staff: StaffUser;
}

/**
 * Builds deterministic @mention lookup tokens sorted longest-first so full names
 * (e.g. "@Aaron Pharr") always match before shorter first names ("@Aaron"),
 * preventing greedy consumption of trailing words or multiple adjacent @tags.
 */
function buildMentionTokenMap(staffList: StaffUser[]): {
  entries: MentionTokenEntry[];
  byLower: Map<string, StaffUser>;
} {
  const byLower = new Map<string, StaffUser>();
  const firstNameCounts = new Map<string, number>();

  const validStaff = (staffList || []).filter(s => s && typeof s.name === 'string' && s.name.trim().length > 0);

  for (const staff of validStaff) {
    const first = staff.name.trim().split(/\s+/)[0].toLowerCase();
    if (first.length >= 2) {
      firstNameCounts.set(first, (firstNameCounts.get(first) || 0) + 1);
    }
  }

  // Register full names first (highest precedence)
  for (const staff of validStaff) {
    const full = staff.name.trim();
    const fullLower = full.toLowerCase();
    if (!byLower.has(fullLower)) {
      byLower.set(fullLower, staff);
    }
  }

  // Register first names (>= 3 chars, or unique 2-char names) without overwriting full names
  for (const staff of validStaff) {
    const first = staff.name.trim().split(/\s+/)[0];
    const firstLower = first.toLowerCase();
    if (first.length >= 3 && !byLower.has(firstLower)) {
      // Only bind first name if unique OR if no other full name took it
      // (If two people share a first name, typing the full name still resolves unambiguously)
      if ((firstNameCounts.get(firstLower) || 0) === 1) {
        byLower.set(firstLower, staff);
      }
    }
  }

  // Fallback for shared first names: still highlight them using the first matching staff if not full-name matched
  for (const staff of validStaff) {
    const first = staff.name.trim().split(/\s+/)[0];
    const firstLower = first.toLowerCase();
    if (first.length >= 3 && !byLower.has(firstLower)) {
      byLower.set(firstLower, staff);
    }
  }

  const entries: MentionTokenEntry[] = Array.from(byLower.entries())
    .map(([tokenLower, staff]) => ({
      token: staff.name.trim().toLowerCase() === tokenLower
        ? staff.name.trim()
        : staff.name.trim().split(/\s+/)[0],
      tokenLower,
      staff
    }))
    .sort((a, b) => b.token.length - a.token.length);

  return { entries, byLower };
}

/**
 * Splits arbitrary text into plain text segments and matched @Staff mention segments.
 * Handles multiple drafters in any order, separated by spaces, commas, punctuation, or newlines.
 */
export function splitTextWithStaffMentions(text: string, staffList: StaffUser[]): MentionSegment[] {
  if (!text) return [];
  const { entries, byLower } = buildMentionTokenMap(staffList);
  if (entries.length === 0) {
    return [{ type: 'text', text }];
  }

  const pattern = entries.map(e => escapeRegex(e.token)).join('|');
  // Match @ followed by a known staff full name or first name, NOT followed by another alphanumeric character
  const mentionRegex = new RegExp(`(@(?:${pattern}))(?![A-Za-z0-9])`, 'gi');

  const segments: MentionSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mentionRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const matchedRaw = match[1];
    const nameKey = matchedRaw.slice(1).trim().toLowerCase();
    const matchedStaff = byLower.get(nameKey);
    segments.push({
      type: 'mention',
      text: matchedRaw,
      staff: matchedStaff
    });
    lastIndex = match.index + matchedRaw.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments;
}

/**
 * Extracts every unique StaffUser tagged in a message via `@Full Name`, `@FirstName`,
 * or an explicit mentions array. Full names are resolved before first names so
 * multiple drafters in the same message are ALL reliably captured.
 */
export function extractMentionedStaff(
  text: string,
  staffList: StaffUser[],
  explicitMentions?: string[]
): StaffUser[] {
  const validStaff = (staffList || []).filter(s => s && typeof s.name === 'string' && s.name.trim().length > 0);
  if (validStaff.length === 0) return [];

  const foundById = new Map<string, StaffUser>();

  // 1. Scan message text using deterministic longest-first staff matcher
  if (text) {
    const segments = splitTextWithStaffMentions(text, validStaff);
    for (const seg of segments) {
      if (seg.type === 'mention' && seg.staff && !foundById.has(seg.staff.id)) {
        foundById.set(seg.staff.id, seg.staff);
      }
    }
  }

  // 2. Also resolve any explicitly passed mention names (e.g. from quick-tag pills)
  if (Array.isArray(explicitMentions)) {
    for (const rawName of explicitMentions) {
      const cleaned = (rawName || '').replace(/^@/, '').trim().toLowerCase();
      if (!cleaned) continue;
      const exactMatch =
        validStaff.find(s => s.name.trim().toLowerCase() === cleaned) ||
        validStaff.find(s => s.name.trim().split(/\s+/)[0].toLowerCase() === cleaned) ||
        validStaff.find(s => s.email && s.email.trim().toLowerCase() === cleaned);
      if (exactMatch && !foundById.has(exactMatch.id)) {
        foundById.set(exactMatch.id, exactMatch);
      }
    }
  }

  return Array.from(foundById.values());
}

/**
 * Determines whether a notification belongs to the given staff member.
 * Matches by email first (exact), then full name or unambiguous first-name match.
 */
export function doesNotificationMatchStaff(
  notif: Pick<AppNotification, 'recipientName' | 'recipientEmail'>,
  staff: Pick<StaffUser, 'name' | 'email'>
): boolean {
  const staffEmail = (staff.email || '').trim().toLowerCase();
  const notifEmail = (notif.recipientEmail || '').trim().toLowerCase();
  if (staffEmail && notifEmail && staffEmail === notifEmail) {
    return true;
  }

  const staffName = (staff.name || '').trim().toLowerCase();
  const notifName = (notif.recipientName || '').trim().toLowerCase();
  if (!staffName || !notifName) return false;

  if (staffName === notifName) return true;

  // Allow matching when one side is a full name ("Kyle Edmonson") and the other is a single first name ("Kyle")
  const staffParts = staffName.split(/\s+/);
  const notifParts = notifName.split(/\s+/);
  if (notifParts.length === 1 && notifParts[0].length >= 3 && staffParts[0] === notifParts[0]) {
    return true;
  }
  if (staffParts.length === 1 && staffParts[0].length >= 3 && notifParts[0] === staffParts[0]) {
    return true;
  }

  return false;
}
