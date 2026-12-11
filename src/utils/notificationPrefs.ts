import {
  AppNotification,
  NotificationCategoryKey,
  NotificationCategoryPreference,
  NotificationPreferences,
  NotificationSoundId,
  StaffUser,
} from '../types';

export interface NotificationCategoryMeta {
  key: NotificationCategoryKey;
  label: string;
  description: string;
  defaultSound: NotificationSoundId;
}

export const NOTIFICATION_CATEGORIES: NotificationCategoryMeta[] = [
  {
    key: 'mentions',
    label: '@Mentions & Replies',
    description: 'When someone @tags you or replies to your message in Chat or Job Notes',
    defaultSound: 'triple',
  },
  {
    key: 'chat',
    label: 'Studio Team Chat',
    description: 'New messages posted in Studio Team Chat relevant to you',
    defaultSound: 'pop',
  },
  {
    key: 'tasks',
    label: 'Tasks & Delegations',
    description: 'New delegated tasks, approvals, revisions, and task review alerts',
    defaultSound: 'chime',
  },
  {
    key: 'jobs',
    label: 'Job Updates, Notes & Roadblocks',
    description: 'Job status changes, roadblock alerts, deliverables, and job comments',
    defaultSound: 'ding',
  },
  {
    key: 'help_desk',
    label: 'Help Desk Tickets & Replies',
    description: 'New Help Desk tickets and direct responses from Greg Hyatt',
    defaultSound: 'pulse',
  },
];

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  soundEnabled: true,
  volume: 0.7,
  defaultSound: 'chime',
  pushEnabled: true,
  onlyPushWhenBackground: false,
  inAppToastsEnabled: true,
  tabTitleBadgeEnabled: true,
  doNotDisturb: false,
  onlyNotifyOnMentions: false,
  categories: {
    mentions: { enabled: true, soundEnabled: true, pushEnabled: true, sound: 'default' },
    chat: { enabled: true, soundEnabled: true, pushEnabled: true, sound: 'pop' },
    tasks: { enabled: true, soundEnabled: true, pushEnabled: true, sound: 'default' },
    jobs: { enabled: true, soundEnabled: true, pushEnabled: true, sound: 'default' },
    help_desk: { enabled: true, soundEnabled: true, pushEnabled: true, sound: 'pulse' },
  },
};

const STORAGE_KEY_PREFIX = 'mps_notification_prefs_v1:';
const PUSH_PROMPT_DISMISSED_KEY = 'mps_push_prompt_dismissed_v1';

const VALID_SOUNDS: Set<string> = new Set([
  'chime',
  'pop',
  'ding',
  'triple',
  'marimba',
  'pulse',
  'urgent',
  'none',
]);

function normalizeCategoryPref(
  raw: Partial<NotificationCategoryPreference> | undefined,
  fallback: NotificationCategoryPreference
): NotificationCategoryPreference {
  const rawSound = raw?.sound;
  const sound: NotificationSoundId | 'default' =
    rawSound === 'default' || (typeof rawSound === 'string' && VALID_SOUNDS.has(rawSound))
      ? (rawSound as NotificationSoundId | 'default')
      : fallback.sound;

  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : fallback.enabled,
    soundEnabled: typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : fallback.soundEnabled,
    pushEnabled: typeof raw?.pushEnabled === 'boolean' ? raw.pushEnabled : fallback.pushEnabled,
    sound,
  };
}

export function normalizeNotificationPreferences(
  raw?: Partial<NotificationPreferences> | null
): NotificationPreferences {
  const base = DEFAULT_NOTIFICATION_PREFERENCES;
  if (!raw || typeof raw !== 'object') {
    return {
      ...base,
      categories: {
        mentions: { ...base.categories.mentions },
        chat: { ...base.categories.chat },
        tasks: { ...base.categories.tasks },
        jobs: { ...base.categories.jobs },
        help_desk: { ...base.categories.help_desk },
      },
    };
  }

  const defaultSound: NotificationSoundId =
    typeof raw.defaultSound === 'string' && VALID_SOUNDS.has(raw.defaultSound)
      ? (raw.defaultSound as NotificationSoundId)
      : base.defaultSound;

  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.max(0, Math.min(1, raw.volume))
      : base.volume;

  const rawCats = raw.categories || ({} as Partial<Record<NotificationCategoryKey, NotificationCategoryPreference>>);

  return {
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : base.soundEnabled,
    volume,
    defaultSound,
    pushEnabled: typeof raw.pushEnabled === 'boolean' ? raw.pushEnabled : base.pushEnabled,
    onlyPushWhenBackground:
      typeof raw.onlyPushWhenBackground === 'boolean'
        ? raw.onlyPushWhenBackground
        : base.onlyPushWhenBackground,
    inAppToastsEnabled:
      typeof raw.inAppToastsEnabled === 'boolean' ? raw.inAppToastsEnabled : base.inAppToastsEnabled,
    tabTitleBadgeEnabled:
      typeof raw.tabTitleBadgeEnabled === 'boolean'
        ? raw.tabTitleBadgeEnabled
        : base.tabTitleBadgeEnabled,
    doNotDisturb: typeof raw.doNotDisturb === 'boolean' ? raw.doNotDisturb : base.doNotDisturb,
    onlyNotifyOnMentions:
      typeof raw.onlyNotifyOnMentions === 'boolean'
        ? raw.onlyNotifyOnMentions
        : base.onlyNotifyOnMentions,
    categories: {
      mentions: normalizeCategoryPref(rawCats.mentions, base.categories.mentions),
      chat: normalizeCategoryPref(rawCats.chat, base.categories.chat),
      tasks: normalizeCategoryPref(rawCats.tasks, base.categories.tasks),
      jobs: normalizeCategoryPref(rawCats.jobs, base.categories.jobs),
      help_desk: normalizeCategoryPref(rawCats.help_desk, base.categories.help_desk),
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

function getStorageKey(staff?: Pick<StaffUser, 'id' | 'email'> | null): string {
  const idPart = (staff?.id || staff?.email || 'global').trim().toLowerCase();
  return `${STORAGE_KEY_PREFIX}${idPart}`;
}

export function getStoredNotificationPreferences(
  staff?: Pick<StaffUser, 'id' | 'email' | 'notificationPreferences'> | null
): NotificationPreferences {
  let localPrefs: Partial<NotificationPreferences> | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getStorageKey(staff));
      if (raw) {
        localPrefs = JSON.parse(raw);
      }
    } catch {
      // ignore storage errors
    }
  }

  const cloudPrefs = staff?.notificationPreferences;
  if (cloudPrefs && localPrefs) {
    const cloudMs = cloudPrefs.updatedAt ? new Date(cloudPrefs.updatedAt).getTime() : 0;
    const localMs = localPrefs.updatedAt ? new Date(localPrefs.updatedAt).getTime() : 0;
    return normalizeNotificationPreferences(cloudMs >= localMs ? cloudPrefs : localPrefs);
  }
  if (cloudPrefs) {
    return normalizeNotificationPreferences(cloudPrefs);
  }
  if (localPrefs) {
    return normalizeNotificationPreferences(localPrefs);
  }
  return normalizeNotificationPreferences(null);
}

export function saveStoredNotificationPreferences(
  staff: Pick<StaffUser, 'id' | 'email'>,
  prefs: NotificationPreferences
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(staff), JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function isPushPromptDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PUSH_PROMPT_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPushPromptDismissed(dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      localStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, 'true');
    } else {
      localStorage.removeItem(PUSH_PROMPT_DISMISSED_KEY);
    }
  } catch {
    // ignore
  }
}

export function mapNotificationTypeToCategory(
  type: AppNotification['type'] | string
): NotificationCategoryKey {
  switch (type) {
    case 'tag_mention':
    case 'tag_reply':
    case 'broadcast':
      return 'mentions';
    case 'chat_message':
      return 'chat';
    case 'delegation':
    case 'delegated_task':
    case 'review_ready':
      return 'tasks';
    case 'help_desk_ticket':
    case 'help_desk_reply':
      return 'help_desk';
    case 'status_change':
    case 'roadblock':
    case 'comment':
    case 'deliverable_uploaded':
    default:
      return 'jobs';
  }
}

export function resolveSoundForCategory(
  prefs: NotificationPreferences,
  category: NotificationCategoryKey
): NotificationSoundId {
  if (prefs.doNotDisturb || !prefs.soundEnabled) return 'none';
  const catPref = prefs.categories[category];
  if (!catPref || !catPref.enabled || !catPref.soundEnabled) return 'none';
  if (catPref.sound === 'default') {
    return prefs.defaultSound;
  }
  return catPref.sound;
}

/**
 * Checks whether freeform text explicitly @mentions the given staff member
 * by full name (e.g. "@Aaron Pharr") or first name (e.g. "@Aaron").
 * Does NOT match broadcast tags like @everyone, @all, or @team.
 */
export function doesTextExplicitlyMentionStaff(
  text?: string | null,
  staff?: Pick<StaffUser, 'name'> | null
): boolean {
  if (!text || !staff?.name) return false;
  const full = staff.name.trim();
  const first = full.split(/\s+/)[0] || '';
  const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (full.length >= 3) {
    if (new RegExp(`(?:^|[^A-Za-z0-9._%+-])@${escape(full)}(?![A-Za-z0-9])`, 'i').test(text)) {
      return true;
    }
  }
  if (first.length >= 3) {
    if (new RegExp(`(?:^|[^A-Za-z0-9._%+-])@${escape(first)}\\b`, 'i').test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Determines whether a notification represents an explicit @mention of the user
 * (used when "Only Notify on @Mentions" focus mode is enabled).
 * Official Team Broadcasts from Greg Hyatt also always qualify so everyone receives them.
 */
export function isExplicitMentionNotification(
  notif: Pick<AppNotification, 'type' | 'message'>,
  staff?: Pick<StaffUser, 'name'> | null
): boolean {
  if (notif.type === 'tag_mention' || notif.type === 'broadcast') return true;
  if (notif.type === 'tag_reply' && doesTextExplicitlyMentionStaff(notif.message, staff)) {
    return true;
  }
  return false;
}
