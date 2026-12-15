import React, { useState, useEffect } from 'react';
import {
  X,
  UserCheck,
  ArrowRight,
  Bell,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Send,
  Calendar,
  Sparkles,
  AlertTriangle,
  Coffee,
} from 'lucide-react';
import { Job, DelegatedWorkItem, StaffUser, TimeCardShift, GregDevProjectCard } from '../types';
import { STAFF_USERS, isStaffDeleted, isLegacyMockStaffDoc } from '../data/mockData';
import { getStaffAvailabilityStatus } from '../utils/timeUtils';
import { AvailabilityDot, AvailabilityBadge } from './TeamPresencePanel';

export interface EditDelegationUpdates {
  assignedTo: string;
  assignedToEmail?: string;
  componentTitle: string;
  category: DelegatedWorkItem['category'];
  priority: DelegatedWorkItem['priority'];
  dueDate?: string;
  neededWorkDescription?: string;
  notes?: string;
}

export interface DelegationReassignmentConfirmation {
  taskTitle: string;
  jobNumber: string;
  customerName: string;
  previousAssignee: string;
  newAssignee: string;
  reassignedBy: string;
  notifiedNewAssignee: boolean;
  removedFromCurrentUserView: boolean;
}

interface EditDelegationModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: DelegatedWorkItem;
  job: Job;
  currentStaff: StaffUser;
  staffList?: StaffUser[];
  timeCards?: TimeCardShift[];
  jobs?: Job[];
  devCards?: GregDevProjectCard[];
  nowTimestamp?: number;
  onSaveDelegationEdit: (
    jobId: string,
    taskId: string,
    updates: EditDelegationUpdates,
    notifyNewAssignee: boolean
  ) => void;
}

export const EditDelegationModal: React.FC<EditDelegationModalProps> = ({
  isOpen,
  onClose,
  task,
  job,
  currentStaff,
  staffList,
  timeCards = [],
  jobs = [],
  devCards = [],
  nowTimestamp = Date.now(),
  onSaveDelegationEdit,
}) => {
  const rawStaff = staffList && staffList.length > 0 ? staffList : STAFF_USERS;
  const availableStaff = rawStaff.filter(
    s => s.status !== 'inactive' && !isStaffDeleted(s) && !isLegacyMockStaffDoc(s)
  );
  const allJobsForPresence = jobs.length > 0 ? jobs : [job];
  const getAvailability = (staff: StaffUser) =>
    getStaffAvailabilityStatus(staff, allJobsForPresence, timeCards, devCards, nowTimestamp);

  const drafters = availableStaff
    .filter(
      s =>
        s.role === 'drafter' ||
        s.role === 'drafter_lead' ||
        s.department === 'Drafting' ||
        s.department === 'Architecture' ||
        s.department === 'Engineering' ||
        (s.title || '').toLowerCase().includes('draft') ||
        (s.title || '').toLowerCase().includes('cad')
    )
    .sort((a, b) => {
      const rankDiff = getAvailability(a).sortRank - getAvailability(b).sortRank;
      return rankDiff !== 0 ? rankDiff : a.name.localeCompare(b.name);
    });

  const otherStaff = availableStaff
    .filter(s => !drafters.some(d => d.id === s.id))
    .sort((a, b) => {
      const rankDiff = getAvailability(a).sortRank - getAvailability(b).sortRank;
      return rankDiff !== 0 ? rankDiff : a.name.localeCompare(b.name);
    });

  const activelyWorkingStaff = availableStaff
    .filter(s => getAvailability(s).isActivelyWorking)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Resolve current assignee to canonical roster name if available so the select matches cleanly
  const resolveCanonicalAssignee = (rawName: string): string => {
    const clean = (rawName || '').trim();
    if (!clean) return availableStaff[0]?.name || '';
    const lower = clean.toLowerCase();
    const exact = availableStaff.find(s => s.name.trim().toLowerCase() === lower);
    if (exact) return exact.name;
    const partial = availableStaff.find(
      s => s.name.trim().toLowerCase().includes(lower) || lower.includes(s.name.trim().toLowerCase())
    );
    return partial ? partial.name : clean;
  };

  const originalAssigneeCanonical = resolveCanonicalAssignee(task.assignedTo);

  const [assignedTo, setAssignedTo] = useState<string>(originalAssigneeCanonical);
  const [componentTitle, setComponentTitle] = useState<string>(task.componentTitle || '');
  const [category, setCategory] = useState<DelegatedWorkItem['category']>(task.category || 'Floor Plan');
  const [priority, setPriority] = useState<DelegatedWorkItem['priority']>(task.priority || 'Normal');
  const [dueDate, setDueDate] = useState<string>(task.dueDate || '');
  const [neededWorkDescription, setNeededWorkDescription] = useState<string>(task.neededWorkDescription || '');
  const [notes, setNotes] = useState<string>(task.notes || '');
  const [notifyNewAssignee, setNotifyNewAssignee] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAssignedTo(resolveCanonicalAssignee(task.assignedTo));
    setComponentTitle(task.componentTitle || '');
    setCategory(task.category || 'Floor Plan');
    setPriority(task.priority || 'Normal');
    setDueDate(task.dueDate || '');
    setNeededWorkDescription(task.neededWorkDescription || '');
    setNotes(task.notes || '');
    setNotifyNewAssignee(true);
    setFormError(null);
  }, [isOpen, task.id]);

  if (!isOpen) return null;

  const isAssigneeChanged =
    assignedTo.trim().toLowerCase() !== originalAssigneeCanonical.trim().toLowerCase() &&
    assignedTo.trim().toLowerCase() !== (task.assignedTo || '').trim().toLowerCase();

  const currentFirstName = (currentStaff.name || '').trim().split(/\s+/)[0] || 'your';
  const wasAssignedToCurrentUser = Boolean(
    task.assignedTo &&
      currentStaff.name &&
      (task.assignedTo.trim().toLowerCase() === currentStaff.name.trim().toLowerCase() ||
        task.assignedTo.trim().toLowerCase().includes(currentStaff.name.trim().toLowerCase()) ||
        currentStaff.name.trim().toLowerCase().includes(task.assignedTo.trim().toLowerCase()))
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!componentTitle.trim()) {
      setFormError('Please provide a component title.');
      return;
    }
    if (!assignedTo.trim()) {
      setFormError('Please select who this delegated item should be assigned to.');
      return;
    }

    const assignedLower = assignedTo.trim().toLowerCase();
    const matchedStaff =
      availableStaff.find(s => s.name.trim().toLowerCase() === assignedLower) ||
      availableStaff.find(s => s.name.trim().toLowerCase().includes(assignedLower)) ||
      STAFF_USERS.find(s => s.name.trim().toLowerCase() === assignedLower);

    const updates: EditDelegationUpdates = {
      assignedTo: matchedStaff ? matchedStaff.name : assignedTo.trim(),
      assignedToEmail:
        matchedStaff?.email ||
        `${assignedTo.trim().toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
      componentTitle: componentTitle.trim(),
      category,
      priority,
      dueDate: dueDate || undefined,
      neededWorkDescription: neededWorkDescription.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    onSaveDelegationEdit(job.id, task.id, updates, notifyNewAssignee);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base text-white">Edit Delegated Component</h3>
                <span className="text-xs font-mono font-black bg-black text-white border border-slate-700 px-2.5 py-0.5 rounded tracking-wide">
                  #{job.job_number.replace(/^#/, '')}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {job.customer_name} • Editing as <strong className="text-indigo-300">{currentStaff.name}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition hover:bg-slate-800 cursor-pointer shrink-0"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs text-slate-700 max-h-[78vh] overflow-y-auto">
          {/* Primary Highlight: Reassign / Delegate To */}
          <div className="bg-indigo-50/80 border border-indigo-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="font-bold text-indigo-950 text-xs flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-indigo-600" />
                <span>Delegated / Assigned To</span>
                <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] font-mono text-indigo-800 bg-white border border-indigo-200 px-2 py-0.5 rounded">
                Currently: <strong>{task.assignedTo}</strong>
              </span>
            </div>

            <select
              value={assignedTo}
              onChange={(e) => {
                setAssignedTo(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full bg-white border border-indigo-300 rounded-xl p-2.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer shadow-2xs"
              required
            >
              {!availableStaff.some(s => s.name === assignedTo) && assignedTo && (
                <option value={assignedTo}>{assignedTo} (Current)</option>
              )}
              <optgroup label="Staff Drafters & Detailers">
                {drafters.map((staff) => {
                  const avail = getAvailability(staff);
                  const icon = avail.state === 'working' ? '● ' : avail.state === 'on_break' ? '☕ ' : '○ ';
                  return (
                    <option key={staff.id} value={staff.name}>
                      {icon}{staff.name}
                      {staff.name.toLowerCase() === originalAssigneeCanonical.toLowerCase() ? ' (Current)' : ''}
                      {` — ${avail.optionSuffix}`}
                    </option>
                  );
                })}
              </optgroup>
              {otherStaff.length > 0 && (
                <optgroup label="Management & Operations">
                  {otherStaff.map((staff) => {
                    const avail = getAvailability(staff);
                    const icon = avail.state === 'working' ? '● ' : avail.state === 'on_break' ? '☕ ' : '○ ';
                    return (
                      <option key={staff.id} value={staff.name}>
                        {icon}{staff.name}
                        {staff.name.toLowerCase() === originalAssigneeCanonical.toLowerCase() ? ' (Current)' : ''}
                        {` — ${avail.optionSuffix}`}
                      </option>
                    );
                  })}
                </optgroup>
              )}
            </select>

            {/* Live Selected Assignee Availability Notice */}
            {(() => {
              const selectedStaffObj = availableStaff.find(
                s => s.name.trim().toLowerCase() === assignedTo.trim().toLowerCase()
              );
              if (!selectedStaffObj) return null;
              const selectedAvail = getAvailability(selectedStaffObj);
              const workingAlternatives = activelyWorkingStaff.filter(s => s.id !== selectedStaffObj.id);

              if (selectedAvail.isActivelyWorking) {
                return (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <AvailabilityDot state="working" size="sm" />
                      <span className="truncate">
                        <strong>{selectedStaffObj.name}</strong> is actively clocked in &amp; working ({selectedAvail.detail}).
                      </span>
                    </div>
                    <AvailabilityBadge availability={selectedAvail} compact tone="light" />
                  </div>
                );
              }

              return (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {selectedAvail.state === 'on_break' ? (
                        <Coffee className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <span className="text-[11px] leading-snug">
                        <strong>{selectedStaffObj.name}</strong> is {selectedAvail.notWorkingReason}.
                      </span>
                    </div>
                    <AvailabilityBadge availability={selectedAvail} compact tone="light" />
                  </div>
                  {workingAlternatives.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-amber-200/80">
                      <span className="text-[10px] font-bold text-amber-800 mr-0.5">Working now:</span>
                      {workingAlternatives.map(alt => (
                        <button
                          key={alt.id}
                          type="button"
                          onClick={() => setAssignedTo(alt.name)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 text-[10px] font-bold cursor-pointer"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span>{alt.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Reassignment Transfer Preview when assignee is changed */}
            {isAssigneeChanged && (
              <div className="bg-white border border-emerald-300 rounded-xl p-3 space-y-2 shadow-2xs">
                <div className="flex items-center gap-2 flex-wrap text-xs font-bold text-slate-900">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 line-through">
                    {task.assignedTo}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200">
                    {assignedTo}
                  </span>
                </div>

                <ul className="text-[11px] text-slate-600 space-y-1 pl-0.5">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Removes this delegated task from{' '}
                      <strong className="text-slate-800">
                        {wasAssignedToCurrentUser ? `your (${currentFirstName}'s)` : `${task.assignedTo}'s`}
                      </strong>{' '}
                      assigned view &amp; queue.
                    </span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>
                      Sends an instant real-time notification alert to{' '}
                      <strong className="text-slate-800">{assignedTo}</strong>.
                    </span>
                  </li>
                </ul>

                <label className="flex items-center gap-2 pt-1.5 border-t border-slate-100 cursor-pointer text-[11px] font-semibold text-indigo-950">
                  <input
                    type="checkbox"
                    checked={notifyNewAssignee}
                    onChange={(e) => setNotifyNewAssignee(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Dispatch real-time notification alert to {assignedTo} immediately</span>
                </label>
              </div>
            )}
          </div>

          {/* Component Title & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-900 mb-1">
                Component / Work Item Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={componentTitle}
                onChange={(e) => setComponentTitle(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1">Work Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DelegatedWorkItem['category'])}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none cursor-pointer"
              >
                <option value="Floor Plan">Floor Plan</option>
                <option value="Exterior Elevations">Exterior Elevations</option>
                <option value="Foundation Plan">Foundation Plan</option>
                <option value="Structural Details">Structural Details</option>
                <option value="Electrical & Reflected Ceiling">Electrical &amp; Lighting</option>
                <option value="3D Render">3D Render &amp; Perspective</option>
                <option value="Site Plan">Site Plan &amp; Topography</option>
                <option value="CAD Modeling">CAD Modeling</option>
                <option value="Revisions">Revisions</option>
                <option value="General">General Task</option>
              </select>
            </div>
          </div>

          {/* Priority & Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-900 mb-1">Priority Level</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as DelegatedWorkItem['priority'])}
                className={`w-full border rounded-xl p-2.5 text-xs font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer ${
                  priority === 'Urgent'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : priority === 'High'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-slate-50 text-slate-800 border-slate-300'
                }`}
              >
                <option value="Normal">Normal Priority</option>
                <option value="High">High Priority</option>
                <option value="Urgent">Urgent / Blocking</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Target Due Date</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Needed Work Description */}
          <div>
            <label className="block font-bold text-slate-900 mb-1">
              Needed Work Description &amp; Instructions
            </label>
            <textarea
              value={neededWorkDescription}
              onChange={(e) => setNeededWorkDescription(e.target.value)}
              placeholder="Technical drafting requirements, dimensions, roof pitch, or sheet deliverables..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none h-24 resize-none leading-relaxed"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block font-bold text-slate-900 mb-1">
              Delegation / Handoff Notes <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add handoff context or special notes for the assigned drafter..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white focus:outline-none h-16 resize-none"
            />
          </div>

          {formError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              className={`flex items-center gap-2 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-md transition active:scale-95 cursor-pointer ${
                isAssigneeChanged
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {isAssigneeChanged ? (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Re-delegate to {assignedTo.split(' ')[0]} &amp; Notify</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DelegationReassignedConfirmModalProps {
  confirmation: DelegationReassignmentConfirmation | null;
  onClose: () => void;
}

export const DelegationReassignedConfirmModal: React.FC<DelegationReassignedConfirmModalProps> = ({
  confirmation,
  onClose,
}) => {
  if (!confirmation) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-emerald-200 overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Delegation Reassigned</h3>
              <p className="text-xs text-emerald-100 font-mono">
                #{confirmation.jobNumber.replace(/^#/, '')} • {confirmation.customerName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-emerald-100 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-700">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Delegated Work Component
            </div>
            <div className="font-bold text-sm text-slate-900">{confirmation.taskTitle}</div>
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <span className="px-2 py-0.5 rounded bg-slate-200/80 text-slate-600 font-semibold line-through">
                {confirmation.previousAssignee}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                {confirmation.newAssignee}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {confirmation.removedFromCurrentUserView && (
              <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-950">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Removed from your assigned view</span>
                  <span className="text-[11px] text-emerald-800">
                    This task is no longer assigned to you and has been moved to{' '}
                    <strong>{confirmation.newAssignee}</strong>&apos;s queue.
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-200 text-indigo-950">
              <Bell className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">
                  {confirmation.notifiedNewAssignee
                    ? `Notification sent to ${confirmation.newAssignee}`
                    : `Assigned to ${confirmation.newAssignee}`}
                </span>
                <span className="text-[11px] text-indigo-800">
                  {confirmation.notifiedNewAssignee
                    ? `${confirmation.newAssignee} has been alerted in real time with a direct link to this component.`
                    : `Task assignment updated in Firestore without sending an alert.`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition shadow-sm cursor-pointer active:scale-95"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
