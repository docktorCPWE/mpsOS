import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  RotateCcw, 
  AlertTriangle, 
  Send, 
  CheckCircle,
  UserCheck,
  ArrowRightLeft
} from 'lucide-react';
import { Job, DelegatedWorkItem, StaffUser } from '../types';
import { STAFF_USERS, isStaffDeleted } from '../data/mockData';

interface RequestRevisionModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: DelegatedWorkItem | null;
  job?: Job | null;
  currentStaff: StaffUser;
  staffList?: StaffUser[];
  onSubmitRevision: (jobId: string, taskId: string, feedbackNote: string, targetDrafterName?: string) => void;
}

const REVISION_REASON_PRESETS = [
  'Please adjust dimensions & clear headroom per architectural redlines.',
  'Update footing depth and stem wall callouts to match civil site slope.',
  'Correct window header heights and door swing directions.',
  'Missing electrical switch legends & reflected ceiling light layout.',
  'Revise roof truss pitch & overhang soffit detail per builder notes.',
  'Re-export high-resolution vector PDF with verified title block scale.'
];

export const RequestRevisionModal: React.FC<RequestRevisionModalProps> = ({
  isOpen,
  onClose,
  task,
  job,
  currentStaff,
  staffList,
  onSubmitRevision
}) => {
  const availableStaff = (staffList && staffList.length > 0 ? staffList : STAFF_USERS).filter(
    s => !isStaffDeleted(s) && s.status !== 'inactive'
  );

  // Categorize staff identically to DelegateWorkModal: Drafters & Detailers vs Management & Operations
  const drafters = availableStaff.filter(
    s =>
      s.role === 'drafter' ||
      s.role === 'drafter_lead' ||
      s.department === 'Drafting' ||
      s.department === 'Architecture' ||
      s.department === 'Engineering' ||
      (s.title || '').toLowerCase().includes('draft') ||
      (s.title || '').toLowerCase().includes('cad')
  );

  const otherStaff = availableStaff.filter(
    s => !drafters.some(d => d.id === s.id)
  );

  const resolveOriginalDrafterName = (t: DelegatedWorkItem | null): string => {
    if (!t) return '';
    const rawAssigned = (t.assignedTo || '').trim();
    const rawEmail = (t.assignedToEmail || '').trim().toLowerCase();

    if (rawAssigned) {
      const exactMatch = availableStaff.find(
        s => s.name.trim().toLowerCase() === rawAssigned.toLowerCase()
      );
      if (exactMatch) return exactMatch.name;
    }

    if (rawEmail) {
      const emailMatch = availableStaff.find(
        s => (s.email || '').trim().toLowerCase() === rawEmail
      );
      if (emailMatch) return emailMatch.name;
    }

    if (rawAssigned) {
      const partialMatch = availableStaff.find(
        s =>
          s.name.trim().toLowerCase().includes(rawAssigned.toLowerCase()) ||
          rawAssigned.toLowerCase().includes(s.name.trim().toLowerCase())
      );
      if (partialMatch) return partialMatch.name;
      return rawAssigned;
    }

    return drafters[0]?.name || availableStaff[0]?.name || '';
  };

  const [selectedDrafter, setSelectedDrafter] = useState<string>(() => resolveOriginalDrafterName(task));
  const [feedbackNote, setFeedbackNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);

  // Track initialization per task session so Firestore staffList presence heartbeats never reset the reviewer's pick
  const initializedTaskIdRef = useRef<string | null>(null);
  const userPickedDrafterRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen || !task) {
      initializedTaskIdRef.current = null;
      userPickedDrafterRef.current = false;
      return;
    }

    if (initializedTaskIdRef.current !== task.id) {
      initializedTaskIdRef.current = task.id;
      userPickedDrafterRef.current = false;
      setSelectedDrafter(resolveOriginalDrafterName(task));
      setFeedbackNote('');
      setSelectedPreset(null);
      setErrorMsg('');
    }
  }, [isOpen, task?.id]);

  // If staff roster finishes loading after open and the user has NOT manually picked anyone yet, sync to matched name
  useEffect(() => {
    if (isOpen && task && !userPickedDrafterRef.current && availableStaff.length > 0) {
      const resolved = resolveOriginalDrafterName(task);
      if (resolved && resolved !== selectedDrafter) {
        setSelectedDrafter(resolved);
      }
    }
  }, [isOpen, task?.id, availableStaff.length]);

  if (!isOpen || !task) return null;

  const currentRevNumber = (task.revisionCount || 0) + 1;
  const originalDrafterName = resolveOriginalDrafterName(task) || task.assignedTo || 'Assigned Drafter';
  const targetDrafterName = (selectedDrafter || originalDrafterName || 'Assigned Drafter').trim();
  const isReassigning =
    Boolean(originalDrafterName) &&
    Boolean(targetDrafterName) &&
    targetDrafterName.toLowerCase() !== originalDrafterName.trim().toLowerCase();

  const isSelectedInStaffList = availableStaff.some(
    s => s.name.trim().toLowerCase() === targetDrafterName.toLowerCase()
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackNote.trim()) {
      setErrorMsg(`Please enter clear revision instructions for ${targetDrafterName}.`);
      return;
    }

    onSubmitRevision(task.jobId, task.id, feedbackNote.trim(), targetDrafterName);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-amber-300 overflow-hidden my-6 animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-orange-700 text-white p-5 flex items-center justify-between border-b border-amber-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/30 border border-amber-300/40 flex items-center justify-center text-amber-100 shadow-xs">
              <RotateCcw className="w-5 h-5 animate-spin-reverse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base text-white">Request Revisions on Component</h3>
                <span className="text-[10px] font-mono font-extrabold bg-amber-950 text-amber-300 border border-amber-800 px-2 py-0.5 rounded uppercase">
                  Revision #{currentRevNumber}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-xs text-amber-100/90 flex-wrap">
                <span className="font-mono font-black text-xs bg-black text-white border border-slate-700 px-2 py-0.5 rounded shadow-xs tracking-wide">
                  #{task.jobNumber.replace(/^#/, '')}
                </span>
                {task.customerName && (
                  <span className="font-bold text-white">
                    {task.customerName}
                  </span>
                )}
                <span>• Sending feedback to <strong className="text-white underline">{targetDrafterName}</strong></span>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-amber-200 hover:text-white rounded-lg transition hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs text-slate-700 overflow-y-auto flex-1">
          
          {/* Target Component Context Banner */}
          <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 font-mono">
                  Target Work Item
                </span>
                <h4 className="text-sm font-bold text-slate-900 mt-0.5">{task.componentTitle}</h4>
                <p className="text-[11px] text-slate-500">{task.customerName}</p>
              </div>

              <span className="text-[10px] font-bold bg-white text-slate-700 border border-slate-200 px-2 py-0.5 rounded">
                {task.category}
              </span>
            </div>

            {task.completionNotes && (
              <div className="pt-2 border-t border-amber-200/70 text-[11px]">
                <span className="font-semibold text-amber-900 block mb-0.5">
                  Drafter's Submission Notes ({task.completedBy || originalDrafterName}):
                </span>
                <p className="bg-white/90 p-2 rounded border border-amber-100 italic text-slate-700">
                  "{task.completionNotes}"
                </p>
              </div>
            )}
          </div>

          {/* Drafter Selection Dropdown */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label htmlFor="revision-target-drafter" className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>Send Revision To (Drafter) <span className="text-red-500">*</span></span>
              </label>

              {isReassigning ? (
                <button
                  type="button"
                  onClick={() => {
                    userPickedDrafterRef.current = true;
                    setSelectedDrafter(originalDrafterName);
                  }}
                  className="text-[11px] font-semibold text-amber-700 hover:text-amber-900 underline cursor-pointer"
                >
                  Reset to {originalDrafterName}
                </button>
              ) : (
                <span className="text-[10px] font-semibold text-slate-500">
                  Original drafter selected
                </span>
              )}
            </div>

            <div className="relative">
              <select
                id="revision-target-drafter"
                value={targetDrafterName}
                onChange={(e) => {
                  userPickedDrafterRef.current = true;
                  setSelectedDrafter(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                className={`w-full rounded-xl border p-2.5 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-amber-500 focus:bg-white focus:outline-none cursor-pointer transition ${
                  isReassigning
                    ? 'bg-amber-50 border-amber-400'
                    : 'bg-slate-50 border-slate-300'
                }`}
              >
                {!isSelectedInStaffList && targetDrafterName && (
                  <option value={targetDrafterName}>
                    {targetDrafterName} (Original Drafter)
                  </option>
                )}
                <optgroup label="Staff Drafters & Detailers">
                  {drafters.map((staff) => {
                    const isOriginal =
                      staff.name.trim().toLowerCase() === originalDrafterName.trim().toLowerCase();
                    return (
                      <option key={staff.id} value={staff.name}>
                        {staff.name} ({staff.title || (staff.role === 'drafter_lead' ? 'Lead Drafter' : 'Drafter')}){isOriginal ? ' — Original Drafter' : ''}
                      </option>
                    );
                  })}
                </optgroup>
                {otherStaff.length > 0 && (
                  <optgroup label="Management & Operations">
                    {otherStaff.map((staff) => {
                      const isOriginal =
                        staff.name.trim().toLowerCase() === originalDrafterName.trim().toLowerCase();
                      return (
                        <option key={staff.id} value={staff.name}>
                          {staff.name} ({staff.title || staff.role}){isOriginal ? ' — Original Drafter' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>

            {isReassigning && (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 text-[11px] text-amber-900">
                <ArrowRightLeft className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Reassigning this component from <strong>{originalDrafterName}</strong> to <strong>{targetDrafterName}</strong> for Revision #{currentRevNumber}.
                </span>
              </div>
            )}
          </div>

          {/* Quick Preset Feedback Chips */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-900 text-xs flex items-center justify-between">
              <span>Select Common Revision Reason or Guidance:</span>
              <span className="text-[10px] text-slate-400 font-normal">Click to insert</span>
            </label>

            <div className="space-y-1.5">
              {REVISION_REASON_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(preset);
                    setFeedbackNote(preset);
                    setErrorMsg('');
                  }}
                  className={`w-full text-left p-2 rounded-lg border transition text-[11px] cursor-pointer flex items-center justify-between gap-2 ${
                    selectedPreset === preset
                      ? 'bg-amber-100 text-amber-950 border-amber-400 font-bold'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <span>{preset}</span>
                  {selectedPreset === preset && <CheckCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Revision Feedback Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block font-bold text-slate-900 text-xs">
                Detailed Revision Instructions for {targetDrafterName} <span className="text-red-500">*</span>
              </label>
              <span className="text-[10px] text-slate-400">Clear modifications needed</span>
            </div>

            <textarea
              value={feedbackNote}
              onChange={(e) => {
                setFeedbackNote(e.target.value);
                setErrorMsg('');
              }}
              rows={4}
              placeholder={`Specify what ${targetDrafterName} needs to correct or adjust before you can sign off and approve...`}
              className={`w-full p-3 rounded-xl border text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none transition leading-relaxed ${
                errorMsg ? 'border-red-400 bg-red-50/20' : 'border-slate-300 bg-slate-50/50 focus:bg-white'
              }`}
            />

            {errorMsg && (
              <p className="text-red-600 font-semibold flex items-center gap-1 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{errorMsg}</span>
              </p>
            )}
          </div>

          {/* Revision Workflow Notice */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>What happens next:</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-slate-600 pl-1">
              {isReassigning ? (
                <li>
                  Task is reassigned from <strong>{originalDrafterName}</strong> to <strong>{targetDrafterName}</strong> and status changes to <strong className="text-amber-700">"Revision Requested (Rev #{currentRevNumber})"</strong> on both your workspace and {targetDrafterName}'s board.
                </li>
              ) : (
                <li>
                  Status changes to <strong className="text-amber-700">"Revision Requested (Rev #{currentRevNumber})"</strong> on both your workspace and the drafter's board.
                </li>
              )}
              <li>A direct revision alert and notification is sent to <strong>{targetDrafterName}</strong>.</li>
              <li>{targetDrafterName} will update the CAD/PDF files and re-submit for your sign-off.</li>
            </ul>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold transition cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold transition flex items-center gap-2 shadow-sm cursor-pointer active:scale-95"
            >
              <Send className="w-4 h-4" />
              <span>Submit Revision Request to {targetDrafterName}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
