import React, { useState, useEffect } from 'react';
import {
  Bug,
  Lightbulb,
  LifeBuoy,
  Send,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Search,
  Trash2,
  User,
  MessageSquare,
  Download,
  X,
  RefreshCw,
  Check,
  Mail
} from 'lucide-react';
import {
  HelpDeskAttachment,
  HelpDeskTicket,
  HelpDeskTicketStatus,
  StaffUser
} from '../types';
import { FileThumbnailPreview } from './FileThumbnailPreview';
import { downloadFileFromUrl, resolveAttachmentUrl } from '../utils/attachmentUtils';

export const ISSUE_REFRESH_INSTRUCTION =
  'Please press CTRL+R on your keyboard to refresh your browser in order to see any changes.';

export function formatHelpDeskReplyWithInstructions(
  rawReply: string,
  ticketType: HelpDeskTicket['type']
): { finalMessage: string; includesRefreshInstruction: boolean } {
  const trimmed = rawReply.trim();
  if (ticketType !== 'issue') {
    return { finalMessage: trimmed, includesRefreshInstruction: false };
  }
  // Always ensure issue ticket responses end with the CTRL+R refresh instructions
  const alreadyHasCtrlR = /ctrl\s*\+\s*r/i.test(trimmed);
  const finalMessage = alreadyHasCtrlR
    ? trimmed
    : `${trimmed}\n\n${ISSUE_REFRESH_INSTRUCTION}`;
  return { finalMessage, includesRefreshInstruction: true };
}

interface GregHelpDeskBoardsSectionProps {
  tickets: HelpDeskTicket[];
  currentStaff: StaffUser;
  highlightedTicketId?: string | null;
  onClearHighlight?: () => void;
  onReplyToTicket: (
    ticket: HelpDeskTicket,
    replyText: string,
    markResolved?: boolean
  ) => Promise<void>;
  onUpdateTicketStatus: (ticketId: string, status: HelpDeskTicketStatus) => void;
  onMarkTicketRead: (ticketId: string) => void;
  onDeleteTicket: (ticketId: string) => void;
  onOpenNewTicketModal?: () => void;
}

const STATUS_BADGE_STYLES: Record<HelpDeskTicketStatus, string> = {
  Open: 'bg-rose-50 text-rose-700 border-rose-300',
  'In Progress': 'bg-amber-50 text-amber-800 border-amber-300',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  Closed: 'bg-slate-100 text-slate-600 border-slate-300'
};

interface ScreenshotLightboxProps {
  attachment: HelpDeskAttachment | null;
  onClose: () => void;
}

const ScreenshotLightbox: React.FC<ScreenshotLightboxProps> = ({ attachment, onClose }) => {
  const [resolvedUrl, setResolvedUrl] = useState('');

  useEffect(() => {
    if (!attachment?.url) {
      setResolvedUrl('');
      return;
    }
    let cancelled = false;
    resolveAttachmentUrl(attachment.url).then(url => {
      if (!cancelled) setResolvedUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [attachment]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="text-sm font-bold text-white truncate">{attachment.name}</span>
            <span className="text-xs font-mono text-slate-400 shrink-0">{attachment.size}</span>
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
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-4 min-h-[300px]">
          {resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={attachment.name}
              className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-xl"
            />
          ) : (
            <div className="text-xs text-slate-400 font-mono">Loading screenshot...</div>
          )}
        </div>
      </div>
    </div>
  );
};

interface HelpDeskTicketCardProps {
  ticket: HelpDeskTicket;
  isHighlighted: boolean;
  onReply: (ticket: HelpDeskTicket, replyText: string, markResolved?: boolean) => Promise<void>;
  onUpdateStatus: (ticketId: string, status: HelpDeskTicketStatus) => void;
  onMarkRead: (ticketId: string) => void;
  onDelete: (ticketId: string) => void;
  onPreviewAttachment: (att: HelpDeskAttachment) => void;
}

const HelpDeskTicketCard: React.FC<HelpDeskTicketCardProps> = ({
  ticket,
  isHighlighted,
  onReply,
  onUpdateStatus,
  onMarkRead,
  onDelete,
  onPreviewAttachment
}) => {
  const [replyText, setReplyText] = useState('');
  const [markResolvedOnReply, setMarkResolvedOnReply] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isIssue = ticket.type === 'issue';
  const isResolved = ticket.status === 'Resolved' || ticket.status === 'Closed';
  const isUnread = !ticket.readByGreg;

  const formattedDate = ticket.createdAt
    ? new Date(ticket.createdAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })
    : '';

  const submitterInitials = (ticket.submittedByName || 'TM')
    .split(' ')
    .map(n => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || isSendingReply) return;

    setIsSendingReply(true);
    try {
      await onReply(ticket, trimmed, markResolvedOnReply);
      setReplyText('');
      setMarkResolvedOnReply(false);
      setSentFeedback(`Sent to ${ticket.submittedByName} (#${ticket.ticketNumber})`);
      setTimeout(() => setSentFeedback(null), 4000);
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <div
      id={`help-desk-ticket-${ticket.id}`}
      onClick={() => {
        if (isUnread) onMarkRead(ticket.id);
      }}
      className={`bg-white rounded-xl border transition-all duration-200 shadow-sm hover:shadow-md flex flex-col justify-between overflow-hidden relative font-sans ${
        isHighlighted
          ? 'border-cyan-500 ring-4 ring-cyan-400/40 shadow-lg'
          : isUnread
          ? isIssue
            ? 'border-rose-400 ring-2 ring-rose-400/25'
            : 'border-indigo-400 ring-2 ring-indigo-400/25'
          : 'border-slate-200 hover:border-blue-400'
      }`}
    >
      {/* Top Banner Stripe matching JobCard style */}
      <div
        className={`h-1.5 w-full ${
          isResolved
            ? 'bg-emerald-500'
            : isIssue
            ? isUnread
              ? 'bg-rose-500 animate-pulse'
              : 'bg-rose-500'
            : isUnread
            ? 'bg-indigo-500 animate-pulse'
            : 'bg-indigo-600'
        }`}
      />

      <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3.5">
        {/* Header Row: Black Monospace Ticket Number Badge (just like JobCard #M26-214) + Status + Delete */}
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-mono font-black bg-black text-white border border-black px-2.5 py-0.5 rounded-md shadow-xs tracking-wide">
              #{ticket.ticketNumber}
            </span>

            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                isIssue
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}
            >
              {isIssue ? <Bug className="w-3 h-3" /> : <Lightbulb className="w-3 h-3" />}
              <span>{isIssue ? 'Issue' : 'Suggestion'}</span>
            </span>

            {isUnread && (
              <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500 text-white px-2 py-0.5 rounded-full shadow-2xs animate-pulse">
                New
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label={`Status for ticket ${ticket.ticketNumber}`}
              value={ticket.status}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onUpdateStatus(ticket.id, e.target.value as HelpDeskTicketStatus)}
              className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none transition ${
                STATUS_BADGE_STYLES[ticket.status] || STATUS_BADGE_STYLES.Open
              }`}
            >
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>

            {confirmDelete ? (
              <div
                className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-1.5 py-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onDelete(ticket.id)}
                  className="text-[10px] font-bold bg-rose-600 hover:bg-rose-700 text-white px-1.5 py-0.5 rounded cursor-pointer"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 px-1 cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmDelete(true);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                title="Delete ticket"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Submitter & Title Section */}
        <div className="space-y-1.5">
          {ticket.subject && (
            <h4 className="text-base font-extrabold text-slate-900 leading-snug">
              {ticket.subject}
            </h4>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                {submitterInitials}
              </div>
              <div className="min-w-0">
                <span className="font-bold text-slate-900">{ticket.submittedByName}</span>
                {ticket.submittedByTitle && (
                  <span className="text-slate-500 text-[11px] ml-1.5 hidden sm:inline">
                    • {ticket.submittedByTitle}
                  </span>
                )}
              </div>
            </div>
            <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1 shrink-0">
              <Clock className="w-3 h-3 text-slate-400" />
              {formattedDate}
            </span>
          </div>
        </div>

        {/* Ticket Body Description */}
        <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-3 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
          {ticket.description}
        </div>

        {/* Attached Screenshots Gallery */}
        {ticket.attachments && ticket.attachments.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
              <span>
                Attached Screenshot{ticket.attachments.length > 1 ? 's' : ''} ({ticket.attachments.length})
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ticket.attachments.map((att) => (
                <div key={att.id} className="space-y-1">
                  <FileThumbnailPreview
                    url={att.url}
                    filename={att.name}
                    title={att.name}
                    previewType="render_image"
                    className="h-24 w-full"
                    onExpand={() => onPreviewAttachment(att)}
                  />
                  <p className="text-[10px] text-slate-500 truncate px-0.5" title={att.name}>
                    {att.name}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sent Replies History */}
        {ticket.replies && ticket.replies.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              <span>Replies Sent to {ticket.submittedByName} ({ticket.replies.length})</span>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {ticket.replies.map((reply) => (
                <div
                  key={reply.id}
                  className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-blue-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      {reply.authorName} → {ticket.submittedByName}
                    </span>
                    <span className="font-mono text-slate-500">
                      {new Date(reply.timestamp).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                  <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {reply.message}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Direct Reply Form right on the Card */}
        <form
          onSubmit={handleSendReply}
          onClick={(e) => e.stopPropagation()}
          className="pt-2.5 border-t border-slate-200 space-y-2 mt-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`reply-input-${ticket.id}`}
              className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5 text-blue-600" />
              <span>Reply directly to {ticket.submittedByName}</span>
            </label>
            {sentFeedback && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                <Check className="w-3 h-3" />
                {sentFeedback}
              </span>
            )}
          </div>

          <textarea
            id={`reply-input-${ticket.id}`}
            rows={2}
            maxLength={4000}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder={`Write your response for #${ticket.ticketNumber} back to ${ticket.submittedByName}...`}
            className="w-full bg-white border border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none transition resize-y min-h-[60px]"
          />

          {/* Automatic CTRL+R notice strictly on Issue tickets */}
          {isIssue && (
            <div className="flex items-start gap-1.5 bg-amber-50 border border-amber-200/90 text-amber-900 rounded-lg px-2.5 py-1.5 text-[11px]">
              <RefreshCw className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Auto-included at end of reply:</strong> &ldquo;{ISSUE_REFRESH_INSTRUCTION}&rdquo;
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={markResolvedOnReply}
                onChange={(e) => setMarkResolvedOnReply(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
              <span>Mark as Resolved on send</span>
            </label>

            <button
              type="submit"
              disabled={!replyText.trim() || isSendingReply}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSendingReply ? 'Sending...' : `Send Reply (#${ticket.ticketNumber})`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const GregHelpDeskBoardsSection: React.FC<GregHelpDeskBoardsSectionProps> = ({
  tickets,
  highlightedTicketId,
  onClearHighlight,
  onReplyToTicket,
  onUpdateTicketStatus,
  onMarkTicketRead,
  onDeleteTicket,
  onOpenNewTicketModal
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'resolved'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<HelpDeskAttachment | null>(null);

  // Auto-expand and scroll to a ticket if Greg clicked it from Studio Chat
  useEffect(() => {
    if (!highlightedTicketId) return;
    setIsCollapsed(false);
    const target = tickets.find(t => t.id === highlightedTicketId);
    if (target && (target.status === 'Resolved' || target.status === 'Closed') && statusFilter === 'active') {
      setStatusFilter('all');
    }
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`help-desk-ticket-${highlightedTicketId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = setTimeout(() => {
      onClearHighlight?.();
    }, 5000);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [highlightedTicketId]);

  const filterTicket = (t: HelpDeskTicket) => {
    if (statusFilter === 'active' && (t.status === 'Resolved' || t.status === 'Closed')) {
      return false;
    }
    if (statusFilter === 'resolved' && t.status !== 'Resolved' && t.status !== 'Closed') {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.ticketNumber.toLowerCase().includes(q) ||
      (t.subject || '').toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.submittedByName.toLowerCase().includes(q)
    );
  };

  const allIssues = tickets.filter(t => t.type === 'issue');
  const allSuggestions = tickets.filter(t => t.type === 'suggestion');

  const visibleIssues = allIssues.filter(filterTicket);
  const visibleSuggestions = allSuggestions.filter(filterTicket);

  const openIssueCount = allIssues.filter(t => t.status !== 'Resolved' && t.status !== 'Closed').length;
  const openSuggestionCount = allSuggestions.filter(t => t.status !== 'Resolved' && t.status !== 'Closed').length;
  const unreadTotalCount = tickets.filter(t => !t.readByGreg).length;

  return (
    <section
      id="greg-help-desk-boards"
      className="w-full bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-4 shadow-inner"
    >
      <div className="max-w-[1800px] mx-auto space-y-4">
        {/* Section Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-600 flex items-center justify-center text-white shadow-md shadow-cyan-900/30 shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  Greg&apos;s Help Desk Command Boards
                </h2>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-md">
                  Greg Only View
                </span>
                {unreadTotalCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {unreadTotalCount} New
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Two dedicated boards for <strong className="text-rose-300">Issue Tracker</strong> ({openIssueCount} open) &amp; <strong className="text-indigo-300">Suggestions</strong> ({openSuggestionCount} open)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Search */}
            {!isCollapsed && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search #HD-1001, sender..."
                  className="bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none w-48 sm:w-56"
                />
              </div>
            )}

            {/* Status Filter Toggle */}
            {!isCollapsed && (
              <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
                {(['active', 'all', 'resolved'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-2.5 py-1 rounded-md font-semibold capitalize transition cursor-pointer ${
                      statusFilter === tab
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}

            {onOpenNewTicketModal && (
              <button
                type="button"
                onClick={onOpenNewTicketModal}
                className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-200 border border-cyan-500/40 text-xs font-bold transition cursor-pointer"
              >
                + New Ticket
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsCollapsed(prev => !prev)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              {isCollapsed ? (
                <>
                  <span>Show Boards ({tickets.length})</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>Collapse</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Two Distinct Board Areas: Issue Tracker & Suggestions */}
        {!isCollapsed && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            {/* BOARD AREA 1: ISSUE TRACKER */}
            <div className="bg-slate-100 rounded-2xl border border-slate-300/90 overflow-hidden shadow-lg">
              <div className="px-4 py-3 bg-gradient-to-r from-rose-950 via-slate-900 to-slate-900 border-b border-rose-800/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
                    <Bug className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-white tracking-tight">
                      Issue Tracker
                    </h3>
                    <p className="text-[11px] text-rose-200/80">
                      Bug reports &amp; fixes — replies automatically include CTRL+R refresh instructions
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono font-extrabold bg-rose-500 text-white px-2.5 py-0.5 rounded-full shadow-xs">
                    {openIssueCount} Open
                  </span>
                  <span className="text-[11px] font-mono text-slate-300 bg-slate-800 border border-slate-700 px-2 py-0.5 rounded-full">
                    {allIssues.length} Total
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-4 max-h-[760px] overflow-y-auto">
                {visibleIssues.length === 0 ? (
                  <div className="bg-white/80 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-1.5">
                    <Bug className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      {statusFilter === 'active'
                        ? 'No open issues right now'
                        : 'No issues match this filter'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Submitted Help Desk issue tickets will appear here in project card style.
                    </p>
                  </div>
                ) : (
                  visibleIssues.map((ticket) => (
                    <HelpDeskTicketCard
                      key={ticket.id}
                      ticket={ticket}
                      isHighlighted={highlightedTicketId === ticket.id}
                      onReply={onReplyToTicket}
                      onUpdateStatus={onUpdateTicketStatus}
                      onMarkRead={onMarkTicketRead}
                      onDelete={onDeleteTicket}
                      onPreviewAttachment={setPreviewAttachment}
                    />
                  ))
                )}
              </div>
            </div>

            {/* BOARD AREA 2: SUGGESTIONS */}
            <div className="bg-slate-100 rounded-2xl border border-slate-300/90 overflow-hidden shadow-lg">
              <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-slate-900 to-slate-900 border-b border-indigo-800/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 flex items-center justify-center">
                    <Lightbulb className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-white tracking-tight">
                      Suggestions
                    </h3>
                    <p className="text-[11px] text-indigo-200/80">
                      Team feature requests &amp; OS workflow improvement ideas
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono font-extrabold bg-indigo-500 text-white px-2.5 py-0.5 rounded-full shadow-xs">
                    {openSuggestionCount} Open
                  </span>
                  <span className="text-[11px] font-mono text-slate-300 bg-slate-800 border border-slate-700 px-2 py-0.5 rounded-full">
                    {allSuggestions.length} Total
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-4 max-h-[760px] overflow-y-auto">
                {visibleSuggestions.length === 0 ? (
                  <div className="bg-white/80 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-1.5">
                    <Lightbulb className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      {statusFilter === 'active'
                        ? 'No open suggestions yet'
                        : 'No suggestions match this filter'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Submitted Help Desk suggestion tickets will appear here in project card style.
                    </p>
                  </div>
                ) : (
                  visibleSuggestions.map((ticket) => (
                    <HelpDeskTicketCard
                      key={ticket.id}
                      ticket={ticket}
                      isHighlighted={highlightedTicketId === ticket.id}
                      onReply={onReplyToTicket}
                      onUpdateStatus={onUpdateTicketStatus}
                      onMarkRead={onMarkTicketRead}
                      onDelete={onDeleteTicket}
                      onPreviewAttachment={setPreviewAttachment}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Full-Resolution Screenshot Lightbox */}
      <ScreenshotLightbox
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </section>
  );
};
