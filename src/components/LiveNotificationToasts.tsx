import React, { useEffect, useState } from 'react';
import {
  X,
  MessageSquare,
  AtSign,
  Briefcase,
  AlertTriangle,
  Bell,
  LifeBuoy,
  Sliders,
  ArrowUpRight,
  Megaphone,
} from 'lucide-react';
import { AppNotification } from '../types';

export interface LiveToastItem {
  id: string;
  notification: AppNotification;
  createdAtMs: number;
  isChatMessage?: boolean;
}

interface LiveNotificationToastsProps {
  toasts: LiveToastItem[];
  onDismiss: (toastId: string) => void;
  onClickToast: (toast: LiveToastItem) => void;
  onOpenSettings: () => void;
}

function getToastVisuals(notif: AppNotification) {
  switch (notif.type) {
    case 'tag_mention':
    case 'tag_reply':
      return {
        icon: <AtSign className="w-4 h-4 text-amber-300" />,
        badge: notif.type === 'tag_reply' ? 'Reply' : 'Mention',
        accent: 'border-amber-500/60 bg-amber-500/10',
        badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
      };
    case 'broadcast':
      return {
        icon: <Megaphone className="w-4 h-4 text-amber-300" />,
        badge: 'Team Broadcast',
        accent: 'border-amber-400/70 bg-amber-500/15',
        badgeClass: 'bg-amber-500 text-slate-950 border-amber-400',
      };
    case 'chat_message':
      return {
        icon: <MessageSquare className="w-4 h-4 text-blue-300" />,
        badge: 'Studio Chat',
        accent: 'border-blue-500/60 bg-blue-500/10',
        badgeClass: 'bg-blue-500/20 text-blue-200 border-blue-400/40',
      };
    case 'delegation':
    case 'delegated_task':
    case 'review_ready':
      return {
        icon: <Briefcase className="w-4 h-4 text-emerald-300" />,
        badge: notif.type === 'review_ready' ? 'Review Ready' : 'Task',
        accent: 'border-emerald-500/60 bg-emerald-500/10',
        badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
      };
    case 'roadblock':
      return {
        icon: <AlertTriangle className="w-4 h-4 text-rose-300" />,
        badge: 'Roadblock',
        accent: 'border-rose-500/60 bg-rose-500/10',
        badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
      };
    case 'help_desk_ticket':
    case 'help_desk_reply':
      return {
        icon: <LifeBuoy className="w-4 h-4 text-cyan-300" />,
        badge: 'Help Desk',
        accent: 'border-cyan-500/60 bg-cyan-500/10',
        badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40',
      };
    default:
      return {
        icon: <Bell className="w-4 h-4 text-indigo-300" />,
        badge: 'Update',
        accent: 'border-indigo-500/60 bg-indigo-500/10',
        badgeClass: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
      };
  }
}

const SingleToastCard: React.FC<{
  toast: LiveToastItem;
  onDismiss: (id: string) => void;
  onClick: (toast: LiveToastItem) => void;
  onOpenSettings: () => void;
}> = ({ toast, onDismiss, onClick, onOpenSettings }) => {
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (isHovered) return;
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [toast.id, isHovered, onDismiss]);

  const visuals = getToastVisuals(toast.notification);

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onClick(toast)}
      className={`pointer-events-auto w-80 sm:w-96 rounded-2xl border bg-slate-950/95 backdrop-blur-md shadow-2xl shadow-slate-950/70 p-3.5 text-left transition-all duration-200 hover:scale-[1.01] cursor-pointer ${visuals.accent}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0 mt-0.5">
          {visuals.icon}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${visuals.badgeClass}`}
            >
              {visuals.badge}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSettings();
                }}
                className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition cursor-pointer"
                title="Notification & Sound Settings"
              >
                <Sliders className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(toast.id);
                }}
                className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition cursor-pointer"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="text-xs font-bold text-white leading-snug line-clamp-2">
            {toast.notification.title}
          </div>

          {toast.notification.message && (
            <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
              {toast.notification.message}
            </p>
          )}

          <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400">
            <span className="truncate">
              {toast.notification.senderName ? `From ${toast.notification.senderName}` : 'My Plan Store OS'}
            </span>
            <span className="inline-flex items-center gap-0.5 font-bold text-sky-400 shrink-0">
              Open <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const LiveNotificationToasts: React.FC<LiveNotificationToastsProps> = ({
  toasts,
  onDismiss,
  onClickToast,
  onOpenSettings,
}) => {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[60] flex flex-col-reverse gap-2.5 pointer-events-none max-w-[calc(100vw-2rem)]"
    >
      {toasts.slice(-4).map((toast) => (
        <SingleToastCard
          key={toast.id}
          toast={toast}
          onDismiss={onDismiss}
          onClick={onClickToast}
          onOpenSettings={onOpenSettings}
        />
      ))}
    </div>
  );
};
