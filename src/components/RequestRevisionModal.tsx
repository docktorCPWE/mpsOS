import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  RotateCcw, 
  AlertTriangle, 
  Send, 
  CheckCircle,
  UserCheck,
  ArrowRightLeft,
  Paperclip,
  Upload,
  FileCheck,
  AlertCircle,
  Loader2,
  RefreshCw,
  Trash2,
  Eye
} from 'lucide-react';
import { Job, DelegatedWorkItem, StaffUser, TaskAttachment } from '../types';
import { STAFF_USERS, isStaffDeleted } from '../data/mockData';
import { processFileForAttachment } from '../utils/attachmentUtils';
import { UniversalFileViewerModal, ViewableFile } from './UniversalFileViewerModal';

interface StagedRevisionFile extends TaskAttachment {
  uploadStatus: 'uploading' | 'ready' | 'error';
  uploadProgress: number;
  uploadError?: string;
  rawFile?: File;
}

interface RequestRevisionModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: DelegatedWorkItem | null;
  job?: Job | null;
  currentStaff: StaffUser;
  staffList?: StaffUser[];
  onSubmitRevision: (
    jobId: string,
    taskId: string,
    feedbackNote: string,
    targetDrafterName?: string,
    revisionAttachments?: TaskAttachment[]
  ) => void;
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
  const [attachedFiles, setAttachedFiles] = useState<StagedRevisionFile[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [previewFile, setPreviewFile] = useState<ViewableFile | null>(null);

  // Track initialization per task session so Firestore staffList presence heartbeats never reset the reviewer's pick or uploaded files
  const initializedTaskIdRef = useRef<string | null>(null);
  const userPickedDrafterRef = useRef<boolean>(false);
  const sessionTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen || !task) {
      initializedTaskIdRef.current = null;
      userPickedDrafterRef.current = false;
      sessionTokenRef.current += 1;
      setAttachedFiles([]);
      setIsDraggingOver(false);
      setPreviewFile(null);
      return;
    }

    if (initializedTaskIdRef.current !== task.id) {
      initializedTaskIdRef.current = task.id;
      userPickedDrafterRef.current = false;
      sessionTokenRef.current += 1;
      setSelectedDrafter(resolveOriginalDrafterName(task));
      setFeedbackNote('');
      setSelectedPreset(null);
      setErrorMsg('');
      setAttachedFiles([]);
      setIsDraggingOver(false);
      setPreviewFile(null);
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

  const uploadingCount = attachedFiles.filter(f => f.uploadStatus === 'uploading').length;
  const failedCount = attachedFiles.filter(f => f.uploadStatus === 'error').length;
  const readyFiles = attachedFiles.filter(f => f.uploadStatus === 'ready');
  const isUploading = uploadingCount > 0;

  const uploadSingleRevisionFile = async (fileId: string, file: File, sessionToken: number) => {
    try {
      const res = await processFileForAttachment(file, {
        jobId: job?.id || task.jobId,
        uploadedBy: currentStaff.name,
        onProgress: (percent) => {
          if (sessionTokenRef.current !== sessionToken) return;
          setAttachedFiles(prev =>
            prev.map(item =>
              item.id === fileId
                ? { ...item, uploadProgress: Math.max(item.uploadProgress, percent) }
                : item
            )
          );
        }
      });

      if (sessionTokenRef.current !== sessionToken) return;

      if (!res.url) {
        setAttachedFiles(prev =>
          prev.map(item =>
            item.id === fileId
              ? {
                  ...item,
                  name: res.name,
                  size: res.size,
                  type: res.type,
                  url: '',
                  uploadStatus: 'error',
                  uploadProgress: 0,
                  uploadError: res.uploadError || 'Cloud upload did not finish. Click Retry to try again.'
                }
              : item
          )
        );
        return;
      }

      setAttachedFiles(prev =>
        prev.map(item =>
          item.id === fileId
            ? {
                ...item,
                name: res.name,
                size: res.size,
                type: res.type,
                url: res.url,
                uploadedAt: new Date().toISOString(),
                uploadedBy: currentStaff.name,
                uploadStatus: 'ready',
                uploadProgress: 100,
                uploadError: undefined
              }
            : item
        )
      );
    } catch (err) {
      console.warn('Error uploading revision attachment:', err);
      if (sessionTokenRef.current !== sessionToken) return;
      setAttachedFiles(prev =>
        prev.map(item =>
          item.id === fileId
            ? {
                ...item,
                uploadStatus: 'error',
                uploadProgress: 0,
                uploadError: 'Unexpected error while uploading this file. Click Retry to try again.'
              }
            : item
        )
      );
    }
  };

  const queueRevisionFiles = (fileList: File[]) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');

    const sessionToken = sessionTokenRef.current;
    const now = Date.now();

    const newStaged: StagedRevisionFile[] = fileList.map((file, idx) => {
      const formattedSize = file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
      return {
        id: `rev-att-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        size: formattedSize,
        type: file.type || 'application/octet-stream',
        url: '',
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentStaff.name,
        category: 'Revision Redlines',
        isRevisionAttachment: true,
        revisionNumber: currentRevNumber,
        uploadStatus: 'uploading',
        uploadProgress: 5,
        rawFile: file
      };
    });

    setAttachedFiles(prev => [...prev, ...newStaged]);

    newStaged.forEach((staged) => {
      if (staged.rawFile) {
        void uploadSingleRevisionFile(staged.id, staged.rawFile, sessionToken);
      }
    });
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    queueRevisionFiles(Array.from(files));
    e.target.value = '';
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer?.files?.length) {
      queueRevisionFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handlePasteFiles = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const file = items[i].getAsFile();
        if (file) {
          pastedFiles.push(file);
        }
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      queueRevisionFiles(pastedFiles);
    }
  };

  const handleRetryFile = (fileId: string) => {
    const target = attachedFiles.find(f => f.id === fileId);
    if (!target || !target.rawFile) return;
    const sessionToken = sessionTokenRef.current;
    setErrorMsg('');
    setAttachedFiles(prev =>
      prev.map(item =>
        item.id === fileId
          ? { ...item, uploadStatus: 'uploading', uploadProgress: 5, uploadError: undefined }
          : item
      )
    );
    void uploadSingleRevisionFile(fileId, target.rawFile, sessionToken);
  };

  const handleRemoveFile = (fileId: string) => {
    setAttachedFiles(prev => prev.filter(f => f.id !== fileId));
    setErrorMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackNote.trim()) {
      setErrorMsg(`Please enter clear revision instructions for ${targetDrafterName}.`);
      return;
    }

    if (isUploading) {
      setErrorMsg(`Please wait for ${uploadingCount} file${uploadingCount === 1 ? '' : 's'} to finish uploading before submitting.`);
      return;
    }

    if (failedCount > 0) {
      setErrorMsg(`${failedCount} attached file${failedCount === 1 ? '' : 's'} failed to upload. Click "Retry" or remove ${failedCount === 1 ? 'it' : 'them'} before submitting.`);
      return;
    }

    const cleanAttachments: TaskAttachment[] = readyFiles
      .filter(f => Boolean(f.url))
      .map(f => ({
        id: f.id,
        name: f.name,
        size: f.size,
        type: f.type,
        url: f.url,
        uploadedAt: f.uploadedAt || new Date().toISOString(),
        uploadedBy: f.uploadedBy || currentStaff.name,
        category: f.category || 'Revision Redlines',
        isRevisionAttachment: true,
        revisionNumber: currentRevNumber
      }));

    onSubmitRevision(
      task.jobId,
      task.id,
      feedbackNote.trim(),
      targetDrafterName,
      cleanAttachments.length > 0 ? cleanAttachments : undefined
    );
    onClose();
  };

  return (
    <div
      onPaste={handlePasteFiles}
      className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
    >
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
                errorMsg && !feedbackNote.trim() ? 'border-red-400 bg-red-50/20' : 'border-slate-300 bg-slate-50/50 focus:bg-white'
              }`}
            />
          </div>

          {/* Attach Revision Files / Redlines Section (Drag & Drop, File Picker, or Paste Screenshot) */}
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
            onDrop={handleDropFiles}
            className={`p-4 rounded-xl border-2 border-dashed space-y-3 transition ${
              isDraggingOver
                ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
                : 'bg-amber-50/40 border-amber-300/80 hover:border-amber-400'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-amber-600" />
                  <span>
                    Attach Revision Files / Redlines
                    {attachedFiles.length > 0 && (
                      <span className="ml-1 text-amber-800">
                        ({readyFiles.length}{isUploading ? ` of ${attachedFiles.length}` : ''})
                      </span>
                    )}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload, drag &amp; drop, or paste (Ctrl+V) redlined PDFs, markup photos, or CAD/DWG files to send back to <strong>{targetDrafterName}</strong> (up to 35 MB each).
                </p>
              </div>

              <label className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg shadow-2xs cursor-pointer transition shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Attach Files</span>
                <input
                  type="file"
                  multiple
                  onChange={handleFileInputChange}
                  className="hidden"
                />
              </label>
            </div>

            {attachedFiles.length === 0 ? (
              <div className="text-center py-2 text-[11px] text-slate-500">
                {isDraggingOver ? (
                  <span className="font-bold text-amber-800">Drop files here to attach to Revision #{currentRevNumber}</span>
                ) : (
                  <span>Optional — drag &amp; drop files here or click <strong>Attach Files</strong></span>
                )}
              </div>
            ) : (
              <div className="space-y-1.5 pt-2 border-t border-amber-200/80">
                {attachedFiles.map((file) => {
                  const isFileUploading = file.uploadStatus === 'uploading';
                  const isFileError = file.uploadStatus === 'error';
                  return (
                    <div
                      key={file.id}
                      className={`p-2 rounded-lg border text-xs shadow-2xs ${
                        isFileError
                          ? 'bg-red-50 border-red-200'
                          : isFileUploading
                          ? 'bg-amber-50 border-amber-200'
                          : 'bg-white border-amber-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isFileUploading ? (
                            <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />
                          ) : isFileError ? (
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                          ) : (
                            <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-800 block truncate" title={file.name}>
                              {file.name}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] text-slate-400 font-mono">{file.size}</span>
                              {isFileUploading && (
                                <span className="text-[10px] text-amber-700 font-semibold">
                                  Uploading to cloud ({file.uploadProgress}%)...
                                </span>
                              )}
                              {file.uploadStatus === 'ready' && (
                                <span className="text-[10px] text-emerald-700 font-semibold">
                                  Ready to send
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
                          {file.uploadStatus === 'ready' && file.url && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewFile({
                                  id: file.id,
                                  name: file.name,
                                  url: file.url || '',
                                  size: file.size,
                                  type: file.type,
                                  title: `Revision #${currentRevNumber} Attachment: ${file.name}`,
                                  category: 'Revision Redlines',
                                  uploadedAt: file.uploadedAt,
                                  authorDrafter: currentStaff.name
                                })
                              }
                              className="p-1 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded transition cursor-pointer"
                              title="Preview attached file"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isFileError && file.rawFile && (
                            <button
                              type="button"
                              onClick={() => handleRetryFile(file.id)}
                              className="bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(file.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded transition cursor-pointer"
                            title="Remove attached file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isFileUploading && (
                        <div className="mt-1.5 w-full h-1 bg-amber-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-600 rounded-full transition-all duration-200"
                            style={{ width: `${Math.max(8, file.uploadProgress)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl font-semibold flex items-center gap-2 text-[11px]">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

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
              {readyFiles.length > 0 && (
                <li>
                  <strong className="text-amber-800">{readyFiles.length} attached revision file{readyFiles.length === 1 ? '' : 's'}</strong> will be delivered directly to <strong>{targetDrafterName}</strong> inside the revision banner and task files tray.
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
              disabled={isUploading}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold transition flex items-center gap-2 shadow-sm cursor-pointer active:scale-95"
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {isUploading
                  ? `Uploading ${uploadingCount} File${uploadingCount === 1 ? '' : 's'}...`
                  : readyFiles.length > 0
                  ? `Submit Revision + ${readyFiles.length} File${readyFiles.length === 1 ? '' : 's'} to ${targetDrafterName}`
                  : `Submit Revision Request to ${targetDrafterName}`}
              </span>
            </button>
          </div>
        </form>
      </div>

      {previewFile && (
        <UniversalFileViewerModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
};
