import React, { useEffect, useState } from 'react';
import {
  X,
  Megaphone,
  Image as ImageIcon,
  Download,
  Maximize2,
  CheckCheck,
  MessageSquare,
  Loader2,
  Clock
} from 'lucide-react';
import { ChatAttachment, ChatMessage } from '../types';
import { downloadFileFromUrl, resolveAttachmentUrl } from '../utils/attachmentUtils';

interface ChatScreenshotLightboxProps {
  attachment: ChatAttachment | null;
  onClose: () => void;
}

export const ChatScreenshotLightbox: React.FC<ChatScreenshotLightboxProps> = ({
  attachment,
  onClose
}) => {
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!attachment?.url) {
      setResolvedUrl('');
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    resolveAttachmentUrl(attachment.url)
      .then((url) => {
        if (!cancelled) {
          setResolvedUrl(url);
          if (!url) setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attachment]);

  useEffect(() => {
    if (!attachment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/92 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-sm font-bold text-white truncate">{attachment.name}</span>
            {attachment.size && (
              <span className="text-xs font-mono text-slate-400 shrink-0">{attachment.size}</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadFileFromUrl(attachment.url, attachment.name)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Close preview"
              aria-label="Close screenshot preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-4 min-h-[320px]">
          {failed ? (
            <div className="text-xs text-rose-300 font-medium">
              Unable to load screenshot preview. Try clicking Download above.
            </div>
          ) : resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={attachment.name}
              className="max-w-full max-h-[78vh] object-contain rounded-lg shadow-xl"
            />
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Loading full-resolution screenshot...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ChatScreenshotThumbnailProps {
  attachment: ChatAttachment;
  onClick: (att: ChatAttachment) => void;
  compact?: boolean;
}

export const ChatScreenshotThumbnail: React.FC<ChatScreenshotThumbnailProps> = ({
  attachment,
  onClick,
  compact = false
}) => {
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!attachment?.url) {
      setLoading(false);
      setError(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(false);
    resolveAttachmentUrl(attachment.url)
      .then((url) => {
        if (!cancelled) {
          setResolvedUrl(url);
          setLoading(false);
          if (!url) setError(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attachment.url]);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick(attachment);
      }}
      className={`group/thumb relative w-full text-left rounded-xl overflow-hidden border border-slate-700/80 hover:border-amber-400/70 bg-slate-950 transition shadow-sm cursor-pointer`}
      title={`Click to view ${attachment.name} full screen`}
    >
      <div
        className={`relative w-full ${
          compact ? 'h-36' : 'max-h-[340px] min-h-[160px]'
        } bg-slate-950 flex items-center justify-center overflow-hidden`}
      >
        {loading ? (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono py-8">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            <span>Loading screenshot...</span>
          </div>
        ) : error || !resolvedUrl ? (
          <div className="flex flex-col items-center gap-1 text-slate-400 py-6 px-3">
            <ImageIcon className="w-5 h-5 text-slate-500" />
            <span className="text-[11px] truncate max-w-full">{attachment.name}</span>
          </div>
        ) : (
          <img
            src={resolvedUrl}
            alt={attachment.name}
            onError={() => setError(true)}
            className={`w-full ${
              compact ? 'h-36 object-cover' : 'max-h-[340px] object-contain'
            } transition duration-200 group-hover/thumb:scale-[1.02]`}
          />
        )}

        <div className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover/thumb:opacity-100 transition flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 bg-slate-900/95 text-white border border-amber-400/60 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-lg">
            <Maximize2 className="w-3 h-3 text-amber-400" />
            <span>Click to Zoom</span>
          </span>
        </div>
      </div>

      <div className="px-2.5 py-1.5 bg-slate-900/95 border-t border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <ImageIcon className="w-3 h-3 text-amber-400 shrink-0" />
          <span className="text-[10px] font-semibold text-slate-200 truncate">
            {attachment.name}
          </span>
        </div>
        {attachment.size && (
          <span className="text-[10px] font-mono text-slate-400 shrink-0">{attachment.size}</span>
        )}
      </div>
    </button>
  );
};

interface BroadcastViewerModalProps {
  message: ChatMessage | null;
  onClose: () => void;
  isUnread: boolean;
  onMarkAsRead: (messageId: string) => void;
  onOpenInChat: () => void;
}

export const BroadcastViewerModal: React.FC<BroadcastViewerModalProps> = ({
  message,
  onClose,
  isUnread,
  onMarkAsRead,
  onOpenInChat
}) => {
  const [lightboxAttachment, setLightboxAttachment] = useState<ChatAttachment | null>(null);

  if (!message) return null;

  const attachments = message.attachments || [];
  const formattedDate = (() => {
    try {
      const d = new Date(message.timestamp);
      return d.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  })();

  return (
    <>
      <div
        className="fixed inset-0 z-[72] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-slate-900 border border-amber-500/50 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl ring-2 ring-amber-500/20"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-amber-950/90 via-slate-950 to-slate-950 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0 mt-0.5">
                <Megaphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500 text-slate-950">
                    Team Broadcast • All Users
                  </span>
                  {formattedDate && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
                      <Clock className="w-3 h-3" />
                      {formattedDate}
                    </span>
                  )}
                </div>
                <h2 className="text-base font-extrabold text-white mt-1 leading-snug break-words">
                  {message.broadcastSubject || 'Announcement from Greg Hyatt'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sent by <strong className="text-amber-200">{message.senderName || 'Greg Hyatt'}</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 space-y-5 overflow-y-auto flex-1">
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-sm text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
              {message.text}
            </div>

            {attachments.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 uppercase tracking-wider">
                    <ImageIcon className="w-3.5 h-3.5" />
                    Attached Screenshot{attachments.length > 1 ? `s (${attachments.length})` : ''}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Click any screenshot to zoom full screen
                  </span>
                </div>
                <div
                  className={`grid gap-3 ${
                    attachments.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {attachments.map((att) => (
                    <div key={att.id} className="space-y-1.5">
                      <ChatScreenshotThumbnail
                        attachment={att}
                        onClick={(clicked) => setLightboxAttachment(clicked)}
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => downloadFileFromUrl(att.url, att.name)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-blue-200 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download image</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isUnread) {
                  onMarkAsRead(message.id);
                }
                onClose();
                onOpenInChat();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-bold border border-slate-700 transition cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
              <span>Reply in Studio Chat</span>
            </button>

            <div className="flex items-center gap-2">
              {isUnread ? (
                <button
                  type="button"
                  onClick={() => {
                    onMarkAsRead(message.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Got It — Mark as Read</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <ChatScreenshotLightbox
        attachment={lightboxAttachment}
        onClose={() => setLightboxAttachment(null)}
      />
    </>
  );
};
