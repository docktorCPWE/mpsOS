import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  LifeBuoy,
  Bug,
  Lightbulb,
  Upload,
  Image as ImageIcon,
  Trash2,
  CheckCircle2,
  Send,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  Ticket
} from 'lucide-react';
import {
  HelpDeskAttachment,
  HelpDeskTicket,
  HelpDeskTicketType,
  StaffUser
} from '../types';
import { processFileForAttachment } from '../utils/attachmentUtils';

interface HelpDeskModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStaff: StaffUser;
  existingTickets: HelpDeskTicket[];
  onSubmitTicket: (payload: {
    ticketNumber: string;
    type: HelpDeskTicketType;
    subject: string;
    description: string;
    attachments: HelpDeskAttachment[];
  }) => Promise<HelpDeskTicket>;
}

interface PendingScreenshot {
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

export function generateNextHelpDeskTicketNumber(existingTickets: HelpDeskTicket[]): string {
  let maxNum = 1000;
  for (const t of existingTickets || []) {
    const match = String(t.ticketNumber || '').match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `HD-${maxNum + 1}`;
}

export const HelpDeskModal: React.FC<HelpDeskModalProps> = ({
  isOpen,
  onClose,
  currentStaff,
  existingTickets,
  onSubmitTicket
}) => {
  const [ticketType, setTicketType] = useState<HelpDeskTicketType>('issue');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [screenshots, setScreenshots] = useState<PendingScreenshot[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<HelpDeskTicket | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const previewTicketNumber = useMemo(
    () => generateNextHelpDeskTicketNumber(existingTickets),
    [existingTickets]
  );

  // Reset form cleanly when closed
  useEffect(() => {
    if (!isOpen) {
      setTicketType('issue');
      setSubject('');
      setDescription('');
      setScreenshots([]);
      setErrorMsg('');
      setIsSubmitting(false);
      setSubmittedTicket(null);
      setIsDragging(false);
    }
  }, [isOpen]);

  // Support pasting screenshots directly from clipboard (Ctrl+V / Cmd+V) while modal is open
  useEffect(() => {
    if (!isOpen || submittedTicket) return;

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
  }, [isOpen, submittedTicket, screenshots.length]);

  if (!isOpen) return null;

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setErrorMsg('');

    const remainingSlots = Math.max(0, 10 - screenshots.length);
    if (remainingSlots === 0) {
      setErrorMsg('You can attach up to 10 screenshots per Help Desk ticket.');
      return;
    }

    const acceptedFiles = fileArr
      .filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name))
      .slice(0, remainingSlots);

    if (acceptedFiles.length === 0) {
      setErrorMsg('Please attach image screenshots (PNG, JPG, WEBP, or GIF).');
      return;
    }

    for (const file of acceptedFiles) {
      const tempId = `hd-att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const localPreviewUrl = URL.createObjectURL(file);
      const formattedSize =
        file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

      setScreenshots(prev => [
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
          jobId: `help-desk-${previewTicketNumber}`,
          uploadedBy: currentStaff.name,
          onProgress: (pct) => {
            setScreenshots(prev =>
              prev.map(s => (s.id === tempId ? { ...s, progress: pct } : s))
            );
          }
        });

        setScreenshots(prev =>
          prev.map(s =>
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
        console.warn('[HelpDesk] Screenshot processing failed:', err);
        setScreenshots(prev =>
          prev.map(s =>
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
    setScreenshots(prev => {
      const target = prev.find(s => s.id === id);
      if (target?.previewDataUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(target.previewDataUrl);
        } catch {
          // ignore
        }
      }
      return prev.filter(s => s.id !== id);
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

  const isAnyUploading = screenshots.some(s => s.uploading);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setErrorMsg('Please enter details describing your issue or suggestion.');
      return;
    }
    if (isAnyUploading) {
      setErrorMsg('Please wait a moment for your screenshot upload to finish.');
      return;
    }

    const failedShot = screenshots.find(s => s.error || !s.cloudUrl);
    if (failedShot) {
      setErrorMsg(`Remove or re-upload "${failedShot.name}" before submitting.`);
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const nowIso = new Date().toISOString();
      const attachments: HelpDeskAttachment[] = screenshots.map(s => ({
        id: s.id,
        name: s.name,
        size: s.size,
        type: s.type,
        url: s.cloudUrl,
        uploadedAt: nowIso
      }));

      const created = await onSubmitTicket({
        ticketNumber: previewTicketNumber,
        type: ticketType,
        subject: subject.trim(),
        description: trimmedDesc,
        attachments
      });

      setSubmittedTicket(created);
    } catch (err) {
      console.error('[HelpDesk] Ticket submission failed:', err);
      setErrorMsg('Could not submit ticket right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAnother = () => {
    setSubmittedTicket(null);
    setTicketType('issue');
    setSubject('');
    setDescription('');
    setScreenshots([]);
    setErrorMsg('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden text-slate-100 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-600 flex items-center justify-center text-white shadow-md shadow-cyan-900/40 shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  Help Desk
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold bg-slate-800 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded-md">
                  <Ticket className="w-3 h-3" />
                  <span>#{submittedTicket ? submittedTicket.ticketNumber : previewTicketNumber}</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                Submitted tickets are routed directly to <strong className="text-slate-200">Greg Hyatt</strong> (OS Developer)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            title="Close Help Desk"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Confirmation State after Submission */}
        {submittedTicket ? (
          <div className="p-6 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 mx-auto flex items-center justify-center shadow-inner">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-white">
                Ticket Submitted to Greg Hyatt
              </h3>
              <div className="inline-flex items-center gap-2 bg-slate-950 border border-slate-700 px-3.5 py-1.5 rounded-xl font-mono text-sm font-black text-white">
                <span>#{submittedTicket.ticketNumber}</span>
                <span className="text-slate-600">•</span>
                <span className={submittedTicket.type === 'issue' ? 'text-rose-400 uppercase text-xs' : 'text-indigo-400 uppercase text-xs'}>
                  {submittedTicket.type === 'issue' ? 'Issue Tracker' : 'Suggestion'}
                </span>
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto pt-1 leading-relaxed">
                Your {submittedTicket.type === 'issue' ? 'issue report' : 'suggestion'} has been logged and flagged in Greg Hyatt&apos;s Studio Chat &amp; Help Desk board. When Greg replies, his response will be sent right back to you with ticket <strong className="text-slate-200">#{submittedTicket.ticketNumber}</strong>.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSubmitAnother}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Submit Another Ticket
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow-md cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Ticket Submission Form */
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {/* Submitter & Auto-Generated Case Number Bar */}
            <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  {currentStaff.name
                    .split(' ')
                    .map(n => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 text-[10px] block leading-tight">Submitting as</span>
                  <span className="font-bold text-slate-100 truncate block">{currentStaff.name}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-slate-400 text-[10px] block leading-tight">Auto-Generated Case</span>
                <span className="font-mono font-black text-cyan-300">#{previewTicketNumber}</span>
              </div>
            </div>

            {/* Ticket Type Dropdown */}
            <div className="space-y-1.5">
              <label
                htmlFor="help-desk-ticket-type"
                className="block text-xs font-bold text-slate-200 uppercase tracking-wider"
              >
                Ticket Type <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <select
                  id="help-desk-ticket-type"
                  value={ticketType}
                  onChange={(e) => setTicketType(e.target.value as HelpDeskTicketType)}
                  className="w-full bg-slate-950 border border-slate-700 hover:border-slate-600 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white outline-none transition cursor-pointer"
                >
                  <option value="issue">Issue — Report a bug, glitch, or problem</option>
                  <option value="suggestion">Suggestion — Share a feature idea or improvement</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-0.5">
                {ticketType === 'issue' ? (
                  <>
                    <Bug className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>Routes to Greg Hyatt&apos;s <strong className="text-rose-300">Issue Tracker</strong> board.</span>
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span>Routes to Greg Hyatt&apos;s <strong className="text-indigo-300">Suggestions</strong> board.</span>
                  </>
                )}
              </div>
            </div>

            {/* Optional Subject / Summary */}
            <div className="space-y-1.5">
              <label
                htmlFor="help-desk-subject"
                className="block text-xs font-bold text-slate-200 uppercase tracking-wider"
              >
                Short Title <span className="text-slate-500 font-normal normal-case">(optional)</span>
              </label>
              <input
                id="help-desk-subject"
                type="text"
                maxLength={180}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  ticketType === 'issue'
                    ? 'e.g. Timer resets when switching tabs'
                    : 'e.g. Add quick filter for builder name'
                }
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none transition"
              />
            </div>

            {/* Main Details Text Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="help-desk-description"
                className="block text-xs font-bold text-slate-200 uppercase tracking-wider"
              >
                {ticketType === 'issue' ? 'Describe the Issue' : 'Describe Your Suggestion'}{' '}
                <span className="text-rose-400">*</span>
              </label>
              <textarea
                id="help-desk-description"
                rows={4}
                maxLength={8000}
                required
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder={
                  ticketType === 'issue'
                    ? 'What happened, which screen/plan were you on, and what did you expect to happen?'
                    : 'Explain the idea, improvement, or feature you would like added to My Plan Store OS...'
                }
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition resize-y min-h-[100px]"
              />
            </div>

            {/* Screenshot Attachment Dropzone */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Attach Screenshots</span>
                  <span className="text-slate-500 font-normal normal-case">(optional)</span>
                </label>
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <ClipboardPaste className="w-3 h-3 text-slate-500" />
                  <span>Tip: Paste with Ctrl+V</span>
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
                    ? 'border-cyan-400 bg-cyan-950/30'
                    : 'border-slate-700 hover:border-cyan-500/60 bg-slate-950/50 hover:bg-slate-950/90'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <div className="flex flex-col items-center gap-1.5">
                  <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400">
                    <Upload className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-semibold text-slate-200">
                    Click to attach screenshots, drag &amp; drop, or press <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-[10px] font-mono text-cyan-300">Ctrl+V</kbd>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    PNG, JPG, WEBP, or GIF • Up to 10 screenshots per ticket
                  </p>
                </div>
              </div>

              {/* Uploaded Screenshot Thumbnails */}
              {screenshots.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                  {screenshots.map((shot) => (
                    <div
                      key={shot.id}
                      className="relative group bg-slate-950 border border-slate-700/80 rounded-xl overflow-hidden"
                    >
                      <div className="aspect-video bg-slate-900 flex items-center justify-center overflow-hidden">
                        <img
                          src={shot.previewDataUrl}
                          alt={shot.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {shot.uploading && (
                        <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-1 p-2">
                          <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                          <span className="text-[10px] font-mono font-bold text-cyan-300">
                            {shot.progress}%
                          </span>
                        </div>
                      )}

                      {shot.error && (
                        <div className="absolute inset-0 bg-rose-950/90 flex items-center justify-center p-2 text-center">
                          <span className="text-[10px] font-semibold text-rose-200">
                            {shot.error}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveScreenshot(shot.id)}
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-slate-950/85 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-700 transition cursor-pointer"
                        title="Remove screenshot"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>

                      <div className="px-2 py-1 border-t border-slate-800 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                        <span className="truncate">{shot.name}</span>
                        <span className="font-mono shrink-0">{shot.size}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Validation / Error Banner */}
            {errorMsg && (
              <div className="flex items-center gap-2 bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-medium px-3.5 py-2.5 rounded-xl">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || isAnyUploading}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white transition shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  ticketType === 'issue'
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-900/30'
                    : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/30'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Ticket...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      Submit {ticketType === 'issue' ? 'Issue' : 'Suggestion'} (#{previewTicketNumber})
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
