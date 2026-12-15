import React, { useState } from 'react';
import { X, Send, Paperclip, FileText, CheckCircle2, UserCheck, AlertCircle, AlertTriangle, Calendar, Sparkles, Upload, FileCheck, Trash2, ArrowRight, Loader2, RefreshCw, Coffee } from 'lucide-react';
import { Job, DelegatedWorkItem, TaskAttachment, StaffUser, TimeCardShift, GregDevProjectCard } from '../types';
import { STAFF_USERS } from '../data/mockData';
import { processFileForAttachment } from '../utils/attachmentUtils';
import { getStaffAvailabilityStatus } from '../utils/timeUtils';
import { AvailabilityDot, AvailabilityBadge } from './TeamPresencePanel';

interface DelegateWorkModalProps {
  isOpen: boolean;
  onClose: () => void;
  job: Job;
  currentStaff: StaffUser;
  authenticatedStaff?: StaffUser | null;
  staffList?: StaffUser[];
  timeCards?: TimeCardShift[];
  jobs?: Job[];
  devCards?: GregDevProjectCard[];
  nowTimestamp?: number;
  onDelegateTask: (task: DelegatedWorkItem, notifyDrafter: boolean) => void;
}

const COMMON_COMPONENT_PRESETS = [
  'Foundation & Stem Wall Structural Detail',
  'Kitchen Island & Hidden Pantry Millwork CAD',
  'Main Floor Electrical & Lighting Layout',
  'Truss & Roof Overhang Engineering Calculations',
  'Front & Rear 3D Exterior Rendering',
  'Site Setbacks & Coastal Flood Plain Plan',
  'HVAC & Mechanical Duct Chase Plan',
  'Window & Door Architectural Schedule'
];

const PRESET_SAMPLE_FILES: TaskAttachment[] = [
  {
    id: 'att-sample-1',
    name: 'Topography_Civil_Survey.pdf',
    size: '3.1 MB',
    type: 'application/pdf',
    url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'att-sample-2',
    name: 'CAD_Redlines_Markup.dwg',
    size: '6.4 MB',
    type: 'application/acad',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'att-sample-3',
    name: 'Cabinetry_Reference_Photo.jpg',
    size: '1.9 MB',
    type: 'image/jpeg',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80'
  }
];

export const DelegateWorkModal: React.FC<DelegateWorkModalProps> = ({
  isOpen,
  onClose,
  job,
  currentStaff,
  authenticatedStaff = null,
  staffList,
  timeCards = [],
  jobs = [],
  devCards = [],
  nowTimestamp = Date.now(),
  onDelegateTask,
}) => {
  const delegatorStaff = authenticatedStaff && authenticatedStaff.canDelegate ? authenticatedStaff : currentStaff;
  const availableStaff = staffList && staffList.length > 0 ? staffList : STAFF_USERS;
  const allJobsForPresence = jobs.length > 0 ? jobs : [job];

  const getAvailability = (staff: StaffUser) =>
    getStaffAvailabilityStatus(staff, allJobsForPresence, timeCards, devCards, nowTimestamp);

  // Categorize staff: Drafters & CAD Specialists vs Management & Operations (sorted with actively working first)
  const drafters = availableStaff
    .filter(
      s => s.role === 'drafter' || 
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
    .filter(s => s.status !== 'inactive' && getAvailability(s).isActivelyWorking)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Helper to check if a staff member matches the current delegator
  const isSameStaffMember = (staff: StaffUser, other: StaffUser) => {
    if (staff.id && other.id && staff.id === other.id) return true;
    if (staff.email && other.email && staff.email.toLowerCase() === other.email.toLowerCase()) return true;
    return staff.name.trim().toLowerCase() === other.name.trim().toLowerCase();
  };

  // Determine initial drafter assignment (preferring the inspected drafter or another drafter when delegating from one's own job)
  const getInitialDrafter = () => {
    if (authenticatedStaff && currentStaff.id !== authenticatedStaff.id) {
      return currentStaff.name;
    }
    const otherDrafters = drafters.filter(s => !isSameStaffMember(s, delegatorStaff));

    if (job?.assigned_drafter) {
      const assignedLower = job.assigned_drafter.toLowerCase();
      const match =
        availableStaff.find(s => s.name.toLowerCase() === assignedLower) ||
        availableStaff.find(s =>
          assignedLower.includes(s.name.toLowerCase()) ||
          s.name.toLowerCase().includes(assignedLower)
        );
      if (match && !isSameStaffMember(match, delegatorStaff)) {
        return match.name;
      }
      // If the job's lead drafter is the delegator themselves (e.g., Kyle delegating his own job),
      // default to another available drafter instead of kicking it back to Kyle.
      if (otherDrafters.length > 0) {
        return otherDrafters[0].name;
      }
      if (match) return match.name;
    }

    const firstCandidate = otherDrafters[0] || drafters[0] || availableStaff[0];
    return firstCandidate ? firstCandidate.name : 'Kyle Edmonson';
  };

  const [componentTitle, setComponentTitle] = useState('');
  const [category, setCategory] = useState<DelegatedWorkItem['category']>('Floor Plan');
  const [assignedTo, setAssignedTo] = useState<string>(getInitialDrafter);
  const [priority, setPriority] = useState<DelegatedWorkItem['priority']>('Normal');
  const [delegatedDate, setDelegatedDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().split('T')[0];
  });
  const [neededWorkDescription, setNeededWorkDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<Array<TaskAttachment & {
    uploadStatus?: 'uploading' | 'ready' | 'error';
    uploadProgress?: number;
    uploadError?: string;
    rawFile?: File;
  }>>([]);
  const [notifyDrafter, setNotifyDrafter] = useState(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Track initialization per modal session & whether the user explicitly chose a drafter.
  // CRITICAL: Do NOT reset `assignedTo` when `staffList` updates in the background from Firestore presence heartbeats!
  const initializedJobKeyRef = React.useRef<string | null>(null);
  const userPickedDrafterRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    if (!isOpen) {
      initializedJobKeyRef.current = null;
      userPickedDrafterRef.current = false;
      setFormError(null);
      return;
    }

    const jobKey = job?.id || '__open__';
    if (initializedJobKeyRef.current !== jobKey) {
      initializedJobKeyRef.current = jobKey;
      userPickedDrafterRef.current = false;
      setFormError(null);
      setAssignedTo(getInitialDrafter());
    }
  }, [isOpen, job?.id]);

  // If the staff roster finishes loading after open and the user has NOT manually picked anyone yet,
  // only populate a default when `assignedTo` is currently empty.
  React.useEffect(() => {
    if (isOpen && !userPickedDrafterRef.current && !assignedTo && availableStaff.length > 0) {
      setAssignedTo(getInitialDrafter());
    }
  }, [isOpen, assignedTo, availableStaff.length]);

  if (!isOpen) return null;

  const uploadingCount = attachments.filter(a => a.uploadStatus === 'uploading').length;
  const failedUploadCount = attachments.filter(a => a.uploadStatus === 'error').length;
  const isUploading = uploadingCount > 0;

  const handleAddSampleFile = (sample: TaskAttachment) => {
    if (!attachments.some(a => a.name === sample.name)) {
      setAttachments(prev => [
        ...prev,
        {
          ...sample,
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          uploadStatus: 'ready',
          uploadProgress: 100
        }
      ]);
    }
  };

  const uploadDelegatedAttachment = async (attId: string, file: File) => {
    try {
      const res = await processFileForAttachment(file, {
        jobId: job.id,
        uploadedBy: currentStaff.name,
        onProgress: (percent) => {
          setAttachments(prev =>
            prev.map(item =>
              item.id === attId
                ? { ...item, uploadProgress: Math.max(item.uploadProgress || 0, percent) }
                : item
            )
          );
        }
      });

      if (!res.url) {
        setAttachments(prev =>
          prev.map(item =>
            item.id === attId
              ? {
                  ...item,
                  name: res.name,
                  size: res.size,
                  type: res.type,
                  url: '',
                  uploadStatus: 'error',
                  uploadProgress: 0,
                  uploadError: res.uploadError || 'Upload failed. Click Retry.'
                }
              : item
          )
        );
        return;
      }

      setAttachments(prev =>
        prev.map(item =>
          item.id === attId
            ? {
                ...item,
                name: res.name,
                size: res.size,
                type: res.type,
                url: res.url,
                uploadStatus: 'ready',
                uploadProgress: 100,
                uploadError: undefined
              }
            : item
        )
      );
    } catch (err) {
      console.warn('Error processing delegated attachment:', err);
      setAttachments(prev =>
        prev.map(item =>
          item.id === attId
            ? {
                ...item,
                uploadStatus: 'error',
                uploadProgress: 0,
                uploadError: 'Unexpected error uploading file. Click Retry.'
              }
            : item
        )
      );
    }
  };

  const queueDelegatedFiles = (fileList: File[]) => {
    if (!fileList || fileList.length === 0) return;
    setFormError(null);
    const baseTs = Date.now();
    const staged = fileList.map((file, index) => {
      const formattedSize = file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
      return {
        id: `att-upload-${baseTs}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        size: formattedSize,
        type: file.type || 'application/octet-stream',
        url: '',
        uploadStatus: 'uploading' as const,
        uploadProgress: 5,
        rawFile: file
      };
    });

    setAttachments(prev => [...prev, ...staged]);
    staged.forEach(item => {
      if (item.rawFile) {
        void uploadDelegatedAttachment(item.id, item.rawFile);
      }
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    queueDelegatedFiles(Array.from(files));
    e.target.value = '';
  };

  const handleRetryAttachment = (attId: string) => {
    const target = attachments.find(a => a.id === attId);
    if (!target?.rawFile) return;
    setFormError(null);
    setAttachments(prev =>
      prev.map(item =>
        item.id === attId
          ? { ...item, uploadStatus: 'uploading', uploadProgress: 5, uploadError: undefined }
          : item
      )
    );
    void uploadDelegatedAttachment(attId, target.rawFile);
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (isUploading) {
      setFormError(`Please wait for ${uploadingCount} file${uploadingCount === 1 ? '' : 's'} to finish uploading before delegating.`);
      return;
    }
    if (failedUploadCount > 0) {
      setFormError(`${failedUploadCount} file${failedUploadCount === 1 ? '' : 's'} failed to upload. Click Retry or remove them before delegating.`);
      return;
    }
    if (!componentTitle.trim()) {
      setFormError('Please provide a component title for the delegated work.');
      return;
    }
    if (!assignedTo.trim()) {
      setFormError('Please select a drafter to delegate this component to.');
      return;
    }

    const assignedLower = assignedTo.trim().toLowerCase();
    const assignedStaff =
      availableStaff.find(s => s.name.trim().toLowerCase() === assignedLower) ||
      availableStaff.find(s => s.name.trim().toLowerCase().includes(assignedLower)) ||
      STAFF_USERS.find(s => s.name.trim().toLowerCase() === assignedLower);

    const cleanAttachments: TaskAttachment[] = attachments
      .filter(a => a.uploadStatus !== 'error' && a.uploadStatus !== 'uploading')
      .map(a => ({
        id: a.id,
        name: a.name,
        size: a.size,
        type: a.type,
        url: a.url,
        uploadedAt: a.uploadedAt || new Date().toISOString(),
        uploadedBy: a.uploadedBy || delegatorStaff.name
      }));

    const now = new Date();
    const todayLocalStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let delegatedAtIso = now.toISOString();
    if (delegatedDate && delegatedDate !== todayLocalStr) {
      const [year, month, day] = delegatedDate.split('-').map(Number);
      if (year && month && day) {
        const customDate = new Date(
          year,
          month - 1,
          day,
          now.getHours(),
          now.getMinutes(),
          now.getSeconds(),
          now.getMilliseconds()
        );
        if (!Number.isNaN(customDate.getTime())) {
          delegatedAtIso = customDate.toISOString();
        }
      }
    }

    const newTask: DelegatedWorkItem = {
      id: `del-${now.getTime()}`,
      jobId: job.id,
      jobNumber: job.job_number,
      customerName: job.customer_name,
      componentTitle: componentTitle.trim(),
      category,
      priority,
      assignedTo: assignedTo.trim(),
      assignedToEmail: assignedStaff?.email || `${assignedTo.trim().toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
      delegatedBy: delegatorStaff.name,
      delegatedAt: delegatedAtIso,
      dueDate,
      neededWorkDescription: neededWorkDescription.trim() || undefined,
      notes: notes.trim() || undefined,
      status: 'Pending',
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined
    };

    onDelegateTask(newTask, notifyDrafter);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6">
        
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Delegate Work Component</h3>
                <span className="text-xs sm:text-sm font-mono font-black bg-black text-white border border-slate-700 px-2.5 py-0.5 rounded shadow-xs tracking-wide">
                  #{job.job_number.replace(/^#/, '')}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {job.customer_name} • Delegator: <strong className="text-blue-300">{delegatorStaff.name}</strong> ({delegatorStaff.title})
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs text-slate-700 max-h-[75vh] overflow-y-auto">
          
          {/* Quick Preset Chips */}
          <div>
            <label className="block font-bold text-slate-900 mb-1.5 flex items-center justify-between">
              <span>Quick Component Presets</span>
              <span className="text-[10px] text-slate-400 font-normal">Click to auto-fill title</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_COMPONENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setComponentTitle(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition border ${
                    componentTitle === preset
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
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
                placeholder="e.g. Foundation & Stem Wall Structural Detail"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1">Work Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none cursor-pointer"
              >
                <option value="Floor Plan">Floor Plan</option>
                <option value="Exterior Elevations">Exterior Elevations</option>
                <option value="Foundation Plan">Foundation Plan</option>
                <option value="Structural Details">Structural Details</option>
                <option value="Electrical & Reflected Ceiling">Electrical & Lighting</option>
                <option value="3D Render">3D Render & Perspective</option>
                <option value="Site Plan">Site Plan & Topography</option>
                <option value="CAD Modeling">CAD Modeling</option>
                <option value="Revisions">Revisions</option>
                <option value="General">General Task</option>
              </select>
            </div>
          </div>

          {/* Assignee, Priority, Delegated Date & Target Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-900 mb-1 flex items-center justify-between">
                <span>
                  Delegate To (Drafter) <span className="text-red-500">*</span>
                </span>
                <span className="text-[10px] font-medium text-blue-600">
                  {drafters.length} drafter{drafters.length === 1 ? '' : 's'}
                </span>
              </label>
              <select
                value={assignedTo}
                onChange={(e) => {
                  userPickedDrafterRef.current = true;
                  setAssignedTo(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none cursor-pointer"
                required
              >
                <optgroup label="Staff Drafters & Detailers">
                  {drafters.map((staff) => {
                    const avail = getAvailability(staff);
                    const icon =
                      avail.state === 'working'
                        ? '● '
                        : avail.state === 'on_break'
                        ? '☕ '
                        : '○ ';
                    return (
                      <option key={staff.id} value={staff.name}>
                        {icon}{staff.name} — {avail.optionSuffix}
                      </option>
                    );
                  })}
                </optgroup>
                {otherStaff.length > 0 && (
                  <optgroup label="Management & Operations">
                    {otherStaff.map((staff) => {
                      const avail = getAvailability(staff);
                      const icon =
                        avail.state === 'working'
                          ? '● '
                          : avail.state === 'on_break'
                          ? '☕ '
                          : '○ ';
                      return (
                        <option key={staff.id} value={staff.name}>
                          {icon}{staff.name} — {avail.optionSuffix}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1">Priority Level</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className={`w-full border rounded-xl p-2.5 text-xs font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer ${
                  priority === 'Urgent'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : priority === 'High'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-slate-50 text-slate-800 border-slate-300'
                }`}
              >
                <option value="Normal">Normal Priority</option>
                <option value="High">High Priority</option>
                <option value="Urgent">🚨 Urgent / Blocking</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1">Date Delegated</label>
              <div className="relative">
                <input
                  type="date"
                  value={delegatedDate}
                  onChange={(e) => setDelegatedDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-900 mb-1">Target Due Date</label>
              <div className="relative">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Real-Time Assignee Working Status & Offline Advisory */}
          {(() => {
            const selectedStaffObj = availableStaff.find(
              s => s.name.trim().toLowerCase() === assignedTo.trim().toLowerCase()
            );
            if (!selectedStaffObj) return null;
            const selectedAvail = getAvailability(selectedStaffObj);
            const otherWorkingAlternatives = activelyWorkingStaff.filter(
              s => s.id !== selectedStaffObj.id
            );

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
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {selectedAvail.state === 'on_break' ? (
                      <Coffee className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs leading-snug">
                      <span className="font-bold block">
                        {selectedStaffObj.name} is {selectedAvail.notWorkingReason}
                      </span>
                      <span className="text-[11px] text-amber-800">
                        They will still receive the task when they log in and clock in, or you can assign it to someone working right now:
                      </span>
                    </div>
                  </div>
                  <AvailabilityBadge availability={selectedAvail} compact tone="light" />
                </div>

                {otherWorkingAlternatives.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mr-0.5">
                      Working Now (Click to Assign):
                    </span>
                    {otherWorkingAlternatives.map(alt => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => {
                          userPickedDrafterRef.current = true;
                          setAssignedTo(alt.name);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 text-[11px] font-bold transition cursor-pointer shadow-2xs"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>{alt.name}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-800 italic pt-1 border-t border-amber-200/80">
                    No other team members are clocked in right now.
                  </div>
                )}
              </div>
            );
          })()}

          {/* Description of Needed Work */}
          <div>
            <label className="block font-bold text-slate-900 mb-1">
              Needed Work Description & Instructions <span className="text-slate-400 font-normal text-xs">(Optional)</span>
            </label>
            <textarea
              value={neededWorkDescription}
              onChange={(e) => setNeededWorkDescription(e.target.value)}
              placeholder="Clearly describe the technical drafting requirements, dimensions, municipal codes, or CAD drawing components needed (optional)..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none h-24 resize-none leading-relaxed"
            />
          </div>

          {/* Notes & Special Instructions */}
          <div>
            <label className="block font-bold text-slate-900 mb-1">
              Notes & Background Reference (Optional)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add client preferences, specific redline comments, engineer notes, or coordinate with other sheets..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none h-16 resize-none"
            />
          </div>

          {/* File Attachments Section (supports drag-and-drop & multi-file DWG + PDF) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingOver(false);
              if (e.dataTransfer?.files?.length) {
                queueDelegatedFiles(Array.from(e.dataTransfer.files));
              }
            }}
            className={`p-4 rounded-xl border space-y-3 transition ${
              isDraggingOver
                ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-blue-600" />
                  <span>File Attachments & CAD Drawings ({attachments.filter(a => a.uploadStatus !== 'uploading' && a.uploadStatus !== 'error').length})</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload or drag & drop multiple reference blueprints, DWG files, PDFs, or surveys (up to 35 MB each).
                </p>
              </div>

              {/* Upload Input */}
              <label className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg shadow-2xs cursor-pointer transition">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Files</span>
                <input
                  type="file"
                  multiple
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Quick Sample Attachments Picker */}
            <div className="pt-2 border-t border-slate-200/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                Quick Architectural Reference Presets:
              </span>
              <div className="flex flex-wrap gap-2">
                {PRESET_SAMPLE_FILES.map((sample) => (
                  <button
                    key={sample.name}
                    type="button"
                    onClick={() => handleAddSampleFile(sample)}
                    className="flex items-center gap-1 text-[11px] bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 px-2 py-1 rounded-lg text-slate-700 transition"
                  >
                    <FileText className="w-3 h-3 text-blue-500" />
                    <span>+ {sample.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Attached Files List */}
            {attachments.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                {attachments.map((file) => {
                  const isFileUploading = file.uploadStatus === 'uploading';
                  const isFileError = file.uploadStatus === 'error';
                  return (
                    <div
                      key={file.id}
                      className={`p-2 rounded-lg border text-xs shadow-2xs ${
                        isFileError
                          ? 'bg-red-50 border-red-200'
                          : isFileUploading
                          ? 'bg-blue-50/60 border-blue-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isFileUploading ? (
                            <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                          ) : isFileError ? (
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                          ) : (
                            <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-800 block truncate">{file.name}</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] text-slate-400">{file.size}</span>
                              {isFileUploading && (
                                <span className="text-[10px] text-blue-700 font-semibold">
                                  Uploading ({file.uploadProgress || 5}%)...
                                </span>
                              )}
                              {isFileError && (
                                <span className="text-[10px] text-red-700 font-semibold">
                                  {file.uploadError || 'Upload failed'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isFileError && file.rawFile && (
                            <button
                              type="button"
                              onClick={() => handleRetryAttachment(file.id)}
                              className="bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(file.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded transition cursor-pointer"
                            title="Remove attachment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isFileUploading && (
                        <div className="mt-1.5 w-full h-1 bg-blue-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all duration-200"
                            style={{ width: `${Math.max(8, file.uploadProgress || 5)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Automatic Notification Toggle Box */}
          <div className="bg-blue-50/80 p-3.5 rounded-xl border border-blue-200 flex items-start gap-3">
            <input
              type="checkbox"
              id="notifyDrafterToggle"
              checked={notifyDrafter}
              onChange={(e) => setNotifyDrafter(e.target.checked)}
              className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
            />
            <label htmlFor="notifyDrafterToggle" className="cursor-pointer text-xs">
              <span className="font-bold text-blue-950 block">
                Instant Drafter Notification & Message Alert
              </span>
              <span className="text-blue-800 text-[11px] block mt-0.5">
                Automatically dispatches an in-app notification and email alert to <strong>{assignedTo}</strong> with direct links to this component and attached files.
              </span>
            </label>
          </div>

          {formError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isUploading}
              className="flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl shadow-md transition active:scale-95 cursor-pointer"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {isUploading
                  ? `Uploading ${uploadingCount} File${uploadingCount === 1 ? '' : 's'}...`
                  : `Delegate Component & Notify ${assignedTo.split(' ')[0]}`}
              </span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
