import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  Megaphone,
  Upload,
  Image as ImageIcon,
  Trash2,
  CheckCircle2,
  Send,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  Users,
  ShieldCheck,
  MessageSquare
} from 'lucide-react';
import { ChatAttachment, ChatMessage, StaffUser } from '../types';
import { processFileForAttachment } from '../utils/attachmentUtils';
import { isUserGregHyatt } from '../utils/gregDevTimeService';

const MAX_BROADCAST_SUBJECT_LENGTH = 200;
const MAX_BROADCAST_MESSAGE_LENGTH = 4000;
const MAX_BROADCAST_SCREENSHOTS = 6;

interface GregBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStaff: StaffUser;
  staffList: StaffUser[];
  isGregOnly: boolean;
  initialDraft?: string;
  onSendBroadcast: (payload: {
    subject: string;
    message: string;
    attachments: ChatAttachment[];
  }) => Promise<{ message: ChatMessage; recipientCount: number }>;
  onOpenChatAfterSend?: () => void;
}

interface PendingBroadcastScreenshot {
  id: string;
  name: string;
  size: string;
  type: string;
  previewDataUrl: string;
  cloudUrl: string;
  progress: number;
  uploading: boolean;
  error?: string;
}

export const GregBroadcastModal: React.FC<GregBroadcastModalProps> = ({
  isOpen,
  onClose,
  currentStaff,
  staffList,
  isGregOnly,
  initialDraft = '',
  onSendBroadcast,
  onOpenChatAfterSend
}) => {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [screenshots, setScreenshots] = useState<PendingBroadcastScreenshot[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sentResult, setSentResult] = useState<{
    message: ChatMessage;
    recipientCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);

  const canBroadcast = isGregOnly && isUserGregHyatt(currentStaff);

  // Active recipients who will receive this broadcast (every active staff member other than Greg)
  const recipients = useMemo(() => {
    const seen = new Set<string>();
    return (staffList || []).filter((s) => {
      if (!s || s.status === 'inactive') return false;
      if (isUserGregHyatt(s)) return false;
      const key = (s.email || s.id || s.name).toLowerCase().trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [staffList]);

  // Seed draft when opening; reset cleanly when closing
  useEffect(() => {
    if (isOpen) {
      if (initialDraft && initialDraft.trim()) {
        setMessage(initialDraft.trim().slice(0, MAX_BROADCAST_MESSAGE_LENGTH));
      }
      setTimeout(() => {
        messageInputRef.current?.focus();
      }, 60);
    } else {
      setScreenshots((prev) => {
        prev.forEach((s) => {
          if (s.previewDataUrl?.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(s.previewDataUrl);
            } catch {
              // ignore
            }
          }
        });
        return [];
      });
      setSubject('');
      setMessage('');
      setErrorMsg('');
      setIsSubmitting(false);
      setSentResult(null);
      setIsDragging(false);
    }
  }, [isOpen, initialDraft]);

  // Support pasting screenshots directly from clipboard (Ctrl+V / Cmd+V) while modal is open
  useEffect(() => {
    if (!isOpen || !canBroadcast || sentResult) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const ext = item.type.split('/')[1] || 'png';
            const renamed = new File(
              [file],
              `screenshot-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
              { type: item.type }
            );
            pastedImageFiles.push(renamed);
          }
        }
      }
      if (pastedImageFiles.length > 0) {
        e.preventDefault();
        handleFilesSelected(pastedImageFiles);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, canBroadcast, sentResult, screenshots.length]);

  if (!isOpen || !canBroadcast) return null;

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setErrorMsg('');

    const remainingSlots = Math.max(0, MAX_BROADCAST_SCREENSHOTS - screenshots.length);
    if (remainingSlots === 0) {
      setErrorMsg(`You can attach up to ${MAX_BROADCAST_SCREENSHOTS} screenshots per broadcast.`);
      return;
    }

    const acceptedFiles = fileArr
      .filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name))
      .slice(0, remainingSlots);

    if (acceptedFiles.length === 0) {
      setErrorMsg('Please attach image screenshots (PNG, JPG, WEBP, or GIF).');
      return;
    }

    for (const file of acceptedFiles) {
      const tempId = `bc-att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const localPreviewUrl = URL.createObjectURL(file);
      const formattedSize =
        file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

      setScreenshots((prev) => [
        ...prev,
        {
          id: tempId,
          name: file.name,
          size: formattedSize,
          type: file.type || 'image/png',
          previewDataUrl: localPreviewUrl,
          cloudUrl: '',
          progress: 5,
          uploading: true
        }
      ]);

      try {
        const processed = await processFileForAttachment(file, {
          jobId: 'team-broadcast',
          uploadedBy: currentStaff.name,
          onProgress: (pct) => {
            setScreenshots((prev) =>
              prev.map((s) => (s.id === tempId ? { ...s, progress: pct } : s))
            );
          }
        });

        setScreenshots((prev) =>
          prev.map((s) =>
            s.id === tempId
              ? {
                  ...s,
                  name: processed.name || s.name,
                  size: processed.size || s.size,
                  type: processed.type || s.type,
                  cloudUrl: processed.url,
                  progress: 100,
                  uploading: false,
                  error: processed.uploadError
                }
              : s
          )
        );
      } catch (err) {
        console.warn('[Broadcast] Screenshot processing failed:', err);
        setScreenshots((prev) =>
          prev.map((s) =>
            s.id === tempId
              ? {
                  ...s,
                  uploading: false,
                  error: 'Failed to process screenshot. Try again.'
                }
              : s
          )
        );
      }
    }
  };

  const handleRemoveScreenshot = (id: string) => {
    setScreenshots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target?.previewDataUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(target.previewDataUrl);
        } catch {
          // ignore
        }
      }
      return prev.filter((s) => s.id !== id);
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const isAnyUploading = screenshots.some((s) => s.uploading);
  const failedUploads = screenshots.filter((s) => Boolean(s.error));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMsg = message.trim();
    const trimmedSubject = subject.trim().slice(0, MAX_BROADCAST_SUBJECT_LENGTH);

    if (!trimmedMsg && screenshots.length === 0) {
      setErrorMsg('Please enter a message or attach at least one screenshot.');
      return;
    }
    if (isAnyUploading) {
      setErrorMsg('Please wait for your screenshot upload(s) to finish before sending.');
      return;
    }
    if (failedUploads.length > 0) {
      setErrorMsg('Please remove any failed screenshot upload(s) and try again.');
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const nowIso = new Date().toISOString();
      const readyAttachments: ChatAttachment[] = screenshots
        .filter((s) => Boolean(s.cloudUrl))
        .map((s) => ({
          id: s.id,
          name: s.name,
          size: s.size,
          type: s.type,
          url: s.cloudUrl,
          uploadedAt: nowIso
        }));

      const res = await onSendBroadcast({
        subject: trimmedSubject,
        message: trimmedMsg || (trimmedSubject ? trimmedSubject : 'See attached screenshot.'),
        attachments: readyAttachments
      });
      setSentResult(res);
    } catch (err) {
      console.error('[Broadcast] Failed to send broadcast:', err);
      setErrorMsg('Could not send the broadcast right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl ring-2 ring-amber-500/15"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-950/80 via-slate-950 to-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0 shadow-xs">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  Team Broadcast to All Users
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  <ShieldCheck className="w-3 h-3" />
                  Greg Hyatt Only
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Sends an announcement + screenshots to every team member in Studio Chat, Notification Bell, and a top alert banner.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            title="Close"
            aria-label="Close Broadcast Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {sentResult ? (
          <div className="p-6 text-center space-y-4 overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-white">
                Broadcast Delivered to All Users
              </h3>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                Your message{sentResult.message.attachments && sentResult.message.attachments.length > 0 ? ` with ${sentResult.message.attachments.length} attached screenshot${sentResult.message.attachments.length > 1 ? 's' : ''}` : ''} has been sent to{' '}
                <strong className="text-amber-300">
                  {sentResult.recipientCount} team {sentResult.recipientCount === 1 ? 'member' : 'members'}
                </strong>{' '}
                (including users in @Mentions Only mode).
              </p>
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-2">
              {onOpenChatAfterSend && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChatAfterSend();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>View in Studio Chat</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Recipients summary */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                    <Users className="w-3.5 h-3.5" />
                    Recipients ({recipients.length} Active Users)
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Bypasses @Mentions Only mode
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recipients.length > 0 ? (
                    recipients.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1 text-[11px] font-medium bg-slate-900 text-slate-200 border border-slate-700/80 px-2 py-0.5 rounded-md"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${r.isOnline ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                        {r.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">All active studio team members</span>
                  )}
                </div>
              </div>

              {/* Optional Headline / Subject */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-200">
                  Headline / Topic <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={MAX_BROADCAST_SUBJECT_LENGTH}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. How to Customize Chat & Notification Settings"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40"
                />
              </div>

              {/* Main Message Body */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-200">
                    Message / Explanation
                  </label>
                  <span className="text-[10px] font-mono text-slate-500">
                    {message.length.toLocaleString()} / {MAX_BROADCAST_MESSAGE_LENGTH.toLocaleString()}
                  </span>
                </div>
                <textarea
                  ref={messageInputRef}
                  rows={5}
                  maxLength={MAX_BROADCAST_MESSAGE_LENGTH}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Explain the update, tip, or walkthrough for the whole team..."
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 leading-relaxed focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40 resize-y min-h-[120px]"
                />
              </div>

              {/* Screenshot Upload / Paste Dropzone */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>Attach Screenshot(s)</span>
                    <span className="text-slate-500 font-normal">
                      ({screenshots.length}/{MAX_BROADCAST_SCREENSHOTS})
                    </span>
                  </label>
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-300/90 bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-md font-medium">
                    <ClipboardPaste className="w-3 h-3" />
                    Tip: Paste screenshot with Ctrl+V / Cmd+V
                  </span>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-4 text-center transition cursor-pointer ${
                    isDragging
                      ? 'border-amber-400 bg-amber-500/10'
                      : 'border-slate-700 hover:border-amber-500/60 bg-slate-950/70 hover:bg-slate-950'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) {
                        handleFilesSelected(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-col items-center gap-1.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-amber-400">
                      <Upload className="w-4 h-4" />
                    </div>
                    <p className="text-xs font-semibold text-slate-200">
                      Click to choose screenshot, drag &amp; drop, or paste from clipboard
                    </p>
                    <p className="text-[11px] text-slate-500">
                      PNG, JPG, WEBP, or GIF — automatically optimized for fast cloud viewing by all users
                    </p>
                  </div>
                </div>

                {/* Attached Screenshot Previews */}
                {screenshots.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {screenshots.map((shot) => (
                      <div
                        key={shot.id}
                        className={`relative rounded-xl border overflow-hidden bg-slate-950 ${
                          shot.error
                            ? 'border-rose-500/60'
                            : shot.uploading
                            ? 'border-amber-500/50'
                            : 'border-slate-700/80'
                        }`}
                      >
                        <div className="h-32 bg-slate-950 flex items-center justify-center overflow-hidden relative">
                          <img
                            src={shot.previewDataUrl}
                            alt={shot.name}
                            className="w-full h-full object-contain"
                          />
                          {shot.uploading && (
                            <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-1.5 px-3">
                              <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                              <span className="text-[11px] font-mono text-amber-200">
                                Uploading {shot.progress}%
                              </span>
                              <div className="w-full max-w-[140px] h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-amber-400 transition-all duration-150"
                                  style={{ width: `${Math.max(5, shot.progress)}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="px-2.5 py-1.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-slate-200 truncate">
                              {shot.name}
                            </p>
                            {shot.error ? (
                              <p className="text-[10px] text-rose-400 truncate">{shot.error}</p>
                            ) : (
                              <p className="text-[10px] font-mono text-slate-400">
                                {shot.uploading ? 'Optimizing & uploading...' : `${shot.size} • Ready`}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveScreenshot(shot.id)}
                            className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition cursor-pointer shrink-0"
                            title="Remove screenshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || isAnyUploading || (!message.trim() && screenshots.length === 0)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:hover:bg-amber-500 text-slate-950 text-xs font-extrabold shadow-sm transition cursor-pointer active:scale-98"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending to All Users...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      Send Broadcast to All Users{recipients.length > 0 ? ` (${recipients.length})` : ''}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
