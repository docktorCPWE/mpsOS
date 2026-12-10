import React, { useState, useEffect } from 'react';
import {
  X,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Play,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Monitor,
  MessageSquare,
  AtSign,
  Briefcase,
  LifeBuoy,
  Sparkles,
  RotateCcw,
  Moon,
  ExternalLink,
} from 'lucide-react';
import {
  NotificationCategoryKey,
  NotificationPreferences,
  NotificationSoundId,
  StaffUser,
} from '../types';
import {
  NOTIFICATION_SOUND_OPTIONS,
  playNotificationSound,
} from '../utils/notificationSound';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  resolveSoundForCategory,
} from '../utils/notificationPrefs';
import {
  BrowserPushPermissionStatus,
  getBrowserPushPermission,
  isEmbeddedInIframe,
  requestBrowserPushPermission,
} from '../utils/browserPush';

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: StaffUser;
  preferences: NotificationPreferences;
  onUpdatePreferences: (next: NotificationPreferences) => void;
  onSendTestNotification: (prefs: NotificationPreferences) => void;
}

const CATEGORY_ICONS: Record<NotificationCategoryKey, React.ReactNode> = {
  mentions: <AtSign className="w-4 h-4 text-amber-400" />,
  chat: <MessageSquare className="w-4 h-4 text-blue-400" />,
  tasks: <Briefcase className="w-4 h-4 text-emerald-400" />,
  jobs: <Bell className="w-4 h-4 text-indigo-400" />,
  help_desk: <LifeBuoy className="w-4 h-4 text-cyan-400" />,
};

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  isOpen,
  onClose,
  staff,
  preferences,
  onUpdatePreferences,
  onSendTestNotification,
}) => {
  const [pushStatus, setPushStatus] = useState<BrowserPushPermissionStatus>(() =>
    getBrowserPushPermission()
  );
  const [pushRequesting, setPushRequesting] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPushStatus(getBrowserPushPermission());
      setPushFeedback(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const commit = (next: NotificationPreferences) => {
    onUpdatePreferences({
      ...next,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateCategory = (
    key: NotificationCategoryKey,
    patch: Partial<NotificationPreferences['categories'][NotificationCategoryKey]>
  ) => {
    commit({
      ...preferences,
      categories: {
        ...preferences.categories,
        [key]: {
          ...preferences.categories[key],
          ...patch,
        },
      },
    });
  };

  const handleRequestPushPermission = async () => {
    setPushRequesting(true);
    setPushFeedback(null);
    const result = await requestBrowserPushPermission();
    setPushStatus(result.status);
    setPushRequesting(false);

    if (result.status === 'granted') {
      if (!preferences.pushEnabled) {
        commit({ ...preferences, pushEnabled: true });
      }
      setPushFeedback('Browser push notifications enabled! Try "Test Alert" below.');
    } else if (result.status === 'denied') {
      setPushFeedback(
        result.blockedByIframe
          ? 'Browser blocked push inside an embedded preview frame. Open the app directly in its own browser tab to allow desktop push notifications.'
          : 'Notifications are blocked in your browser site settings. Click the lock/tune icon in your browser address bar to allow notifications for this site.'
      );
    } else if (result.status === 'unsupported') {
      setPushFeedback('This browser does not support desktop push notifications. In-app popups and sounds will still work.');
    } else {
      setPushFeedback('Permission prompt was dismissed. Click Enable Push anytime to turn it on.');
    }
  };

  const handleResetDefaults = () => {
    commit({
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      categories: {
        mentions: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories.mentions },
        chat: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories.chat },
        tasks: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories.tasks },
        jobs: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories.jobs },
        help_desk: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories.help_desk },
      },
    });
    playNotificationSound(DEFAULT_NOTIFICATION_PREFERENCES.defaultSound, DEFAULT_NOTIFICATION_PREFERENCES.volume, {
      bypassThrottle: true,
    });
  };

  const embeddedIframe = isEmbeddedInIframe();
  const volumePercent = Math.round(preferences.volume * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white tracking-tight truncate">
                Notification &amp; Sound Preferences
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Saved automatically to <strong className="text-slate-200">{staff.name}</strong>&apos;s profile across all devices
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-xl border border-slate-700 transition cursor-pointer shrink-0"
            aria-label="Close notification settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Do Not Disturb Quick Banner */}
          <div
            className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition ${
              preferences.doNotDisturb
                ? 'bg-amber-950/50 border-amber-500/50'
                : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  preferences.doNotDisturb
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                <Moon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Do Not Disturb</span>
                  {preferences.doNotDisturb && (
                    <span className="text-[10px] font-mono uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.5 rounded">
                      Paused
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Silence all alert sounds, push notifications, and popups while still collecting items in your bell inbox.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.doNotDisturb}
              onClick={() => commit({ ...preferences, doNotDisturb: !preferences.doNotDisturb })}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer ${
                preferences.doNotDisturb ? 'bg-amber-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                  preferences.doNotDisturb ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* @Mentions Only (Focus Mode) Quick Banner */}
          <div
            className={`rounded-xl border p-3.5 transition space-y-2 ${
              preferences.onlyNotifyOnMentions
                ? 'bg-sky-950/45 border-sky-500/50'
                : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    preferences.onlyNotifyOnMentions
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  <AtSign className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>Only Notify When @Mentioned</span>
                    {preferences.onlyNotifyOnMentions && (
                      <span className="text-[10px] font-mono uppercase bg-sky-500/20 text-sky-300 border border-sky-500/40 px-1.5 py-0.5 rounded">
                        Focus Mode
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Only show desktop push popups, in-app banners, and alert sounds when someone explicitly @mentions you. Other updates still appear quietly in your bell inbox.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.onlyNotifyOnMentions}
                onClick={() => {
                  const nextOnly = !preferences.onlyNotifyOnMentions;
                  commit({
                    ...preferences,
                    onlyNotifyOnMentions: nextOnly,
                    categories: nextOnly
                      ? {
                          ...preferences.categories,
                          mentions: {
                            ...preferences.categories.mentions,
                            enabled: true,
                          },
                        }
                      : preferences.categories,
                  });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer ${
                  preferences.onlyNotifyOnMentions ? 'bg-sky-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    preferences.onlyNotifyOnMentions ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {preferences.onlyNotifyOnMentions && preferences.doNotDisturb && (
              <div className="text-[11px] text-amber-300 bg-amber-950/50 border border-amber-500/35 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Do Not Disturb is also enabled above, which pauses all alerts including @mentions.
                </span>
              </div>
            )}
          </div>

          {/* Section 1: Desktop / Browser Push Notifications */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <Monitor className="w-4 h-4 text-sky-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Desktop &amp; Browser Push Notifications
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Get OS notification banners even while working in CAD, Revit, or another window.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {pushStatus === 'granted' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-1 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Allowed
                  </span>
                ) : pushStatus === 'denied' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/35 px-2.5 py-1 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Blocked
                  </span>
                ) : pushStatus === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 bg-slate-800 border border-slate-700 px-2.5 py-1 rounded-lg">
                    Unsupported
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestPushPermission}
                    disabled={pushRequesting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{pushRequesting ? 'Requesting...' : 'Enable Push'}</span>
                  </button>
                )}
              </div>
            </div>

            {pushFeedback && (
              <div className="text-[11px] rounded-lg px-3 py-2 bg-slate-900 border border-slate-700 text-slate-200 flex items-start gap-2">
                <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span>{pushFeedback}</span>
              </div>
            )}

            {embeddedIframe && pushStatus !== 'granted' && (
              <div className="text-[11px] rounded-lg px-3 py-2 bg-sky-950/50 border border-sky-800/60 text-sky-200 flex items-center justify-between gap-2">
                <span>
                  Tip: Some browsers require opening the site in its own tab before granting OS push permission.
                </span>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-sky-300 hover:text-white underline shrink-0"
                >
                  Open Tab <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                <div>
                  <div className="text-xs font-semibold text-white">Send Push Notifications</div>
                  <div className="text-[10px] text-slate-400">Deliver OS alerts when allowed</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.pushEnabled}
                  onChange={(e) => commit({ ...preferences, pushEnabled: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                <div>
                  <div className="text-xs font-semibold text-white">Only When Tab Hidden</div>
                  <div className="text-[10px] text-slate-400">Push only when app is in background</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.onlyPushWhenBackground}
                  onChange={(e) => commit({ ...preferences, onlyPushWhenBackground: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                <div>
                  <div className="text-xs font-semibold text-white">In-App Popup Banners</div>
                  <div className="text-[10px] text-slate-400">Slide-in clickable toast cards</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.inAppToastsEnabled}
                  onChange={(e) => commit({ ...preferences, inAppToastsEnabled: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                <div>
                  <div className="text-xs font-semibold text-white">Browser Tab Unread Count</div>
                  <div className="text-[10px] text-slate-400">Shows (N) unread in browser tab</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.tabTitleBadgeEnabled}
                  onChange={(e) => commit({ ...preferences, tabTitleBadgeEnabled: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Section 2: Sound & Volume Controls */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {preferences.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Notification Sounds
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Choose your default tone and volume, then customize per alert type below.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={preferences.soundEnabled}
                onClick={() => commit({ ...preferences, soundEnabled: !preferences.soundEnabled })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer ${
                  preferences.soundEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    preferences.soundEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Volume Slider */}
            <div className={`space-y-1.5 ${!preferences.soundEnabled ? 'opacity-45 pointer-events-none' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Alert Volume</span>
                <span className="font-mono font-bold text-blue-300">{volumePercent}%</span>
              </div>
              <div className="flex items-center gap-3">
                <VolumeX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volumePercent}
                  onChange={(e) => {
                    const nextVol = Number(e.target.value) / 100;
                    commit({ ...preferences, volume: nextVol });
                  }}
                  onMouseUp={() => {
                    playNotificationSound(preferences.defaultSound, preferences.volume, { bypassThrottle: true });
                  }}
                  onTouchEnd={() => {
                    playNotificationSound(preferences.defaultSound, preferences.volume, { bypassThrottle: true });
                  }}
                  className="flex-1 accent-blue-500 cursor-pointer"
                />
                <Volume2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              </div>
            </div>

            {/* Sound Preset Picker Grid */}
            <div className={`space-y-2 ${!preferences.soundEnabled ? 'opacity-45 pointer-events-none' : ''}`}>
              <span className="text-xs font-semibold text-slate-300 block">Default Sound Style</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {NOTIFICATION_SOUND_OPTIONS.map((opt) => {
                  const selected = preferences.defaultSound === opt.id;
                  return (
                    <div
                      key={opt.id}
                      onClick={() => {
                        commit({ ...preferences, defaultSound: opt.id });
                        if (opt.id !== 'none') {
                          playNotificationSound(opt.id, preferences.volume, { bypassThrottle: true });
                        }
                      }}
                      className={`rounded-xl border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                        selected
                          ? 'bg-blue-600/20 border-blue-400 ring-1 ring-blue-400/40'
                          : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`text-xs font-bold truncate ${selected ? 'text-white' : 'text-slate-200'}`}>
                          {opt.label}
                        </span>
                        {opt.id !== 'none' ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playNotificationSound(opt.id, preferences.volume, { bypassThrottle: true });
                            }}
                            className="p-1 rounded-md bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                            title={`Preview ${opt.label}`}
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                          </button>
                        ) : (
                          <BellOff className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 leading-tight line-clamp-2">
                        {opt.description}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 3: Per-Category Alert & Sound Rules */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Customize By Event Type
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Pick exactly which events chime, push, or stay quiet—and assign a unique sound to each if you like.
              </p>
            </div>

            {preferences.onlyNotifyOnMentions && (
              <div className="text-[11px] rounded-lg px-3 py-2 bg-sky-950/45 border border-sky-700/50 text-sky-200 flex items-start gap-2">
                <AtSign className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">@Mentions Only</strong> is active — only explicit @mentions will trigger desktop push popups, in-app banners, and sounds. Non-mention categories below are silenced until you turn off Focus Mode.
                </span>
              </div>
            )}

            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-slate-900/70">
              {NOTIFICATION_CATEGORIES.map((cat) => {
                const catPref = preferences.categories[cat.key];
                const silencedByMentionsOnly =
                  preferences.onlyNotifyOnMentions && cat.key !== 'mentions';
                const effectiveSound = resolveSoundForCategory(
                  { ...preferences, doNotDisturb: false, soundEnabled: true },
                  cat.key
                );

                return (
                  <div
                    key={cat.key}
                    className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                      silencedByMentionsOnly
                        ? 'opacity-40'
                        : catPref.enabled
                        ? ''
                        : 'opacity-55'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                        {CATEGORY_ICONS[cat.key]}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">{cat.label}</span>
                          {preferences.onlyNotifyOnMentions && cat.key === 'mentions' && (
                            <span className="text-[10px] font-semibold text-sky-300 bg-sky-500/15 border border-sky-500/35 px-1.5 py-0.5 rounded">
                              Explicit @mentions active
                            </span>
                          )}
                          {silencedByMentionsOnly && (
                            <span className="text-[10px] font-medium text-slate-400 bg-slate-800/90 border border-slate-700 px-1.5 py-0.5 rounded">
                              Muted by @Mentions Only
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{cat.description}</p>
                      </div>
                    </div>

                    <div
                      className={`flex items-center flex-wrap gap-2 shrink-0 ${
                        silencedByMentionsOnly ? 'pointer-events-none' : ''
                      }`}
                    >
                      {/* Enable Category */}
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-2 py-1 rounded-lg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={catPref.enabled}
                          onChange={(e) => updateCategory(cat.key, { enabled: e.target.checked })}
                          className="accent-blue-500 cursor-pointer"
                        />
                        <span>On</span>
                      </label>

                      {/* Push Toggle */}
                      <label
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-2 py-1 rounded-lg cursor-pointer ${
                          !catPref.enabled ? 'pointer-events-none opacity-50' : ''
                        }`}
                        title="Send desktop push notification for this category"
                      >
                        <input
                          type="checkbox"
                          checked={catPref.pushEnabled}
                          onChange={(e) => updateCategory(cat.key, { pushEnabled: e.target.checked })}
                          className="accent-sky-500 cursor-pointer"
                        />
                        <span>Push</span>
                      </label>

                      {/* Sound Dropdown + Preview */}
                      <div
                        className={`flex items-center gap-1 ${
                          !catPref.enabled ? 'pointer-events-none opacity-50' : ''
                        }`}
                      >
                        <select
                          aria-label={`${cat.label} sound`}
                          value={catPref.soundEnabled ? catPref.sound : 'none'}
                          onChange={(e) => {
                            const val = e.target.value as NotificationSoundId | 'default';
                            if (val === 'none') {
                              updateCategory(cat.key, { soundEnabled: false, sound: 'none' });
                            } else {
                              updateCategory(cat.key, { soundEnabled: true, sound: val });
                              const previewId = val === 'default' ? preferences.defaultSound : val;
                              if (previewId !== 'none') {
                                playNotificationSound(previewId, preferences.volume, { bypassThrottle: true });
                              }
                            }
                          }}
                          className="bg-slate-950 border border-slate-700 text-slate-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="default">Default Tone</option>
                          {NOTIFICATION_SOUND_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (effectiveSound !== 'none') {
                              playNotificationSound(effectiveSound, preferences.volume, { bypassThrottle: true });
                            }
                          }}
                          disabled={!catPref.soundEnabled || effectiveSound === 'none'}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={`Preview sound for ${cat.label}`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSendTestNotification(preferences)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-sky-200 bg-sky-950 hover:bg-sky-900 border border-sky-700/70 transition cursor-pointer shadow-xs"
            >
              <Bell className="w-3.5 h-3.5 text-sky-400" />
              <span>Test Alert &amp; Sound</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-500 transition shadow-sm cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
