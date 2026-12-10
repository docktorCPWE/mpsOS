import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  CheckCircle2, 
  Upload, 
  FileText, 
  Paperclip, 
  Trash2, 
  Clock, 
  AlertCircle, 
  Sparkles, 
  BellRing,
  Calendar,
  Mail,
  RefreshCw,
  Loader2,
  CloudCheck,
  Eye,
  Download
} from 'lucide-react';
import { Job, DelegatedWorkItem, DeliverableFile, TaskAttachment, StaffUser } from '../types';
import { STAFF_USERS } from '../data/mockData';
import { DELEGATION_COMPLETION_TEMPLATES } from '../data/delegationEmailTemplates';
import { processFileForAttachment, downloadFileFromUrl } from '../utils/attachmentUtils';
import { UniversalFileViewerModal, ViewableFile } from './UniversalFileViewerModal';
import { calculateDelegatedTaskWorkedSeconds, formatSecondsToReadable } from '../utils/timeUtils';

export interface CompleteTaskPayload {
  jobId: string;
  taskId: string;
  resolutionNotes: string;
  reviewFiles: TaskAttachment[];
  deliverableSheets: DeliverableFile[];
  addToJobDeliverables: boolean;
  loggedHours?: number;
  loggedDurationSeconds?: number;
  timeEntryMode?: 'set_total' | 'add';
  loggedTaskDescription?: string;
  notifyDelegator: boolean;
  delegatorName: string;
  delegatorEmail?: string;
  completedAtDate?: string;
}

interface CompleteTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: DelegatedWorkItem | null;
  job?: Job | null;
  currentStaff: StaffUser;
  onCompleteTask: (payload: CompleteTaskPayload) => void | Promise<boolean>;
}

interface StagedReviewFile extends TaskAttachment {
  uploadStatus: 'uploading' | 'ready' | 'error';
  uploadProgress: number;
  uploadError?: string;
  rawFile?: File;
}

const SAMPLE_REVIEW_FILES: { name: string; size: string; type: string; category: DeliverableFile['category']; url: string }[] = [
  {
    name: 'Foundation_Slab_Structural_Rev2.pdf',
    size: '4.2 MB',
    type: 'application/pdf',
    category: 'Foundation Plan',
    url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80'
  },
  {
    name: 'Kitchen_Island_Millwork_Detail.dwg',
    size: '5.8 MB',
    type: 'application/acad',
    category: 'CAD / DWG File',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80'
  },
  {
    name: 'Exterior_Elevations_Final_Render.jpg',
    size: '2.9 MB',
    type: 'image/jpeg',
    category: 'Exterior Elevations',
    url: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80'
  }
];

function detectDeliverableCategory(fileName: string): DeliverableFile['category'] {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.dwg') || lower.endsWith('.dxf')) return 'CAD / DWG File';
  if (lower.includes('foundation')) return 'Foundation Plan';
  if (lower.includes('elevation')) return 'Exterior Elevations';
  if (lower.includes('render')) return '3D Render';
  if (lower.includes('electrical') || lower.includes('rcp')) return 'Electrical & Reflected Ceiling';
  if (lower.endsWith('.pdf') && lower.includes('spec')) return 'PDF Specs';
  return 'Floor Plan';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '1 KB';
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CompleteTaskModal: React.FC<CompleteTaskModalProps> = ({
  isOpen,
  onClose,
  task,
  job,
  currentStaff,
  onCompleteTask,
}) => {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('preliminary_plan_completed');
  const [completionNotes, setCompletionNotes] = useState('');
  const [reviewFiles, setReviewFiles] = useState<StagedReviewFile[]>([]);
  const [fileCategories, setFileCategories] = useState<Record<string, DeliverableFile['category']>>({});
  const [addToDeliverables, setAddToDeliverables] = useState(true);
  const [timeEntryMode, setTimeEntryMode] = useState<'set_total' | 'add'>('set_total');
  const [loggedHoursInput, setLoggedHoursInput] = useState('');
  const [loggedMinutesInput, setLoggedMinutesInput] = useState('');
  const [timeTaskDescription, setTimeTaskDescription] = useState('');
  const [completionDate, setCompletionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notifyDelegator, setNotifyDelegator] = useState(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [previewRevisionFile, setPreviewRevisionFile] = useState<ViewableFile | null>(null);
  const modalSessionRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Pre-populate template and reset stale fields only when opening the modal for a specific task
  useEffect(() => {
    if (!isOpen || !task) return;

    modalSessionRef.current += 1;
    setReviewFiles([]);
    setFileCategories({});
    setTimeEntryMode('set_total');
    setLoggedHoursInput('');
    setLoggedMinutesInput('');
    setTimeTaskDescription('');
    setCompletionDate(new Date().toISOString().split('T')[0]);
    setIsDraggingOver(false);
    setIsSubmitting(false);
    setErrorMsg('');
    setPreviewRevisionFile(null);

    // Detect most appropriate initial template based on task properties
    let initialTemplateId = 'preliminary_plan_completed';
    const cat = (task.category || '').toLowerCase();
    const title = (task.componentTitle || '').toLowerCase();

    if (task.revisionRequested || task.status === 'Revision Requested' || title.includes('revision') || title.includes('post-final')) {
      initialTemplateId = 'revisions_after_finals_completed';
    } else if (title.includes('change') || title.includes('preliminary changes') || title.includes('redline')) {
      initialTemplateId = 'changes_to_preliminary_completed';
    } else if (cat.includes('elevation') || title.includes('elevation')) {
      initialTemplateId = 'elevations_completed';
    } else if (cat.includes('final') || title.includes('final') || title.includes('construction doc') || cat.includes('electrical')) {
      initialTemplateId = 'final_construction_docs_completed';
    }

    setSelectedTemplateId(initialTemplateId);

    const tmpl = DELEGATION_COMPLETION_TEMPLATES.find(t => t.id === initialTemplateId);
    if (tmpl) {
      const generated = tmpl.generateText({
        projectNumber: task.jobNumber ? `#${task.jobNumber.replace(/^#/, '')}` : (job ? `#${job.job_number.replace(/^#/, '')}` : '#1042'),
        customerName: task.customerName || (job ? job.customer_name : 'Customer'),
        drafterName: currentStaff.name || 'Drafter',
        attachedFiles: [],
        dateStr: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }),
        revisionCount: task.revisionCount || 1
      });
      setCompletionNotes(generated);
    }
    // Intentionally depend on modal open state and task.id so live Firestore timer ticks
    // do not overwrite notes or clear uploaded files while the drafter is filling out the modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, task?.id]);

  if (!isOpen || !task) return null;

  const delegator = task.delegatedBy || 'Kyle';
  const uploadingCount = reviewFiles.filter(f => f.uploadStatus === 'uploading').length;
  const failedCount = reviewFiles.filter(f => f.uploadStatus === 'error').length;
  const readyFiles = reviewFiles.filter(f => f.uploadStatus === 'ready');
  const isUploading = uploadingCount > 0;

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    setErrorMsg('');

    if (templateId === 'custom') {
      setCompletionNotes(`Kyle,\n\nThe work for ${task.componentTitle} on #${(task.jobNumber || job?.job_number || '').replace(/^#/, '')} — ${task.customerName || job?.customer_name} has been completed and is ready for review.\n\nFiles:\n${reviewFiles.length > 0 ? reviewFiles.map(f => `• ${f.name}`).join('\n') : '[FILE LINKS OR ATTACHMENTS]'}\n\nDrafter notes:\n[NOTES]\n\nPlease review and either approve it or return with corrections.\n\n${currentStaff.name}`);
      return;
    }

    const tmpl = DELEGATION_COMPLETION_TEMPLATES.find(t => t.id === templateId);
    if (tmpl) {
      const text = tmpl.generateText({
        projectNumber: task.jobNumber ? `#${task.jobNumber.replace(/^#/, '')}` : (job ? `#${job.job_number.replace(/^#/, '')}` : '#1042'),
        customerName: task.customerName || (job ? job.customer_name : 'Customer'),
        drafterName: currentStaff.name || 'Drafter',
        attachedFiles: reviewFiles.map(f => f.name),
        dateStr: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }),
        revisionCount: task.revisionCount || 1
      });
      setCompletionNotes(text);
    }
  };

  const handleSyncFilesIntoEmail = () => {
    if (reviewFiles.length === 0) return;
    const fileListText = reviewFiles.map(f => `• ${f.name} (${f.size})`).join('\n');
    
    if (completionNotes.includes('Files:\n')) {
      const regex = /Files:\n([\s\S]*?)(\n\n[A-Z]|\nDrafter|\nItems|\nPlease|\n\[DRAFTER)/;
      if (regex.test(completionNotes)) {
        setCompletionNotes(prev => prev.replace(regex, `Files:\n${fileListText}\n$2`));
        return;
      }
    }
    
    if (completionNotes.includes('[FILE LINKS OR ATTACHMENTS]') || completionNotes.includes('[UPDATED FILE LINKS OR ATTACHMENTS]') || completionNotes.includes('[FINAL PDF LINKS OR ATTACHMENTS]') || completionNotes.includes('[REVISED FILE LINKS OR ATTACHMENTS]')) {
      setCompletionNotes(prev => 
        prev.replace(/\[(FILE LINKS OR ATTACHMENTS|UPDATED FILE LINKS OR ATTACHMENTS|FINAL PDF LINKS OR ATTACHMENTS|REVISED FILE LINKS OR ATTACHMENTS)\]/g, fileListText)
      );
    }
  };

  const uploadSingleStagedFile = async (fileId: string, file: File, sessionToken: number) => {
    try {
      const res = await processFileForAttachment(file, {
        jobId: job?.id || task.jobId || task.jobNumber,
        uploadedBy: currentStaff.name,
        onProgress: (percent) => {
          if (modalSessionRef.current !== sessionToken) return;
          setReviewFiles(prev =>
            prev.map(item =>
              item.id === fileId
                ? { ...item, uploadProgress: Math.max(item.uploadProgress, percent) }
                : item
            )
          );
        }
      });

      if (modalSessionRef.current !== sessionToken) return;

      if (!res.url) {
        setReviewFiles(prev =>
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

      setReviewFiles(prev =>
        prev.map(item =>
          item.id === fileId
            ? {
                ...item,
                name: res.name,
                size: res.size,
                type: res.type,
                url: res.url,
                uploadedAt: new Date().toISOString(),
                uploadStatus: 'ready',
                uploadProgress: 100,
                uploadError: undefined
              }
            : item
        )
      );
    } catch (err) {
      console.warn(`Error processing review file "${file.name}":`, err);
      if (modalSessionRef.current !== sessionToken) return;
      setReviewFiles(prev =>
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

  const queueFilesForUpload = (incomingFiles: File[]) => {
    if (!incomingFiles || incomingFiles.length === 0) return;
    setErrorMsg('');
    const sessionToken = modalSessionRef.current;
    const baseTs = Date.now();
    const stagedBatch: StagedReviewFile[] = [];
    const batchCategories: Record<string, DeliverableFile['category']> = {};

    incomingFiles.forEach((file, idx) => {
      const rand = Math.random().toString(36).slice(2, 6);
      const fileId = `att-comp-${baseTs}-${idx}-${rand}`;
      const defaultCat = detectDeliverableCategory(file.name);
      batchCategories[fileId] = defaultCat;

      stagedBatch.push({
        id: fileId,
        name: file.name,
        size: formatBytes(file.size),
        type: file.type || 'application/octet-stream',
        url: '',
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentStaff.name,
        category: defaultCat,
        uploadStatus: 'uploading',
        uploadProgress: 5,
        rawFile: file
      });
    });

    // Show every selected/dropped file IMMEDIATELY with live upload progress
    setReviewFiles(prev => [...prev, ...stagedBatch]);
    setFileCategories(prev => ({ ...prev, ...batchCategories }));

    // Upload all queued files concurrently (each tracks its own progress & error independently)
    stagedBatch.forEach(staged => {
      if (staged.rawFile) {
        void uploadSingleStagedFile(staged.id, staged.rawFile, sessionToken);
      }
    });
  };

  // Handle file picker selection (supports selecting DWG + PDF together or in multiple rounds)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    queueFilesForUpload(Array.from(files));
    // Reset input so re-selecting or adding another batch always triggers onChange
    e.target.value = '';
  };

  // Handle real Drag & Drop onto the upload zone
  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const droppedFiles = e.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      queueFilesForUpload(Array.from(droppedFiles));
    }
  };

  const handleRetryFile = (fileId: string) => {
    const target = reviewFiles.find(f => f.id === fileId);
    if (!target?.rawFile) return;
    setErrorMsg('');
    const sessionToken = modalSessionRef.current;
    setReviewFiles(prev =>
      prev.map(item =>
        item.id === fileId
          ? { ...item, uploadStatus: 'uploading', uploadProgress: 5, uploadError: undefined }
          : item
      )
    );
    void uploadSingleStagedFile(fileId, target.rawFile, sessionToken);
  };

  // Add preset sample file
  const handleAddSampleFile = (sample: typeof SAMPLE_REVIEW_FILES[0]) => {
    const fileId = `att-sample-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!reviewFiles.some(f => f.name === sample.name)) {
      setReviewFiles(prev => [
        ...prev,
        {
          id: fileId,
          name: sample.name,
          size: sample.size,
          type: sample.type,
          url: sample.url,
          uploadedAt: new Date().toISOString(),
          uploadedBy: currentStaff.name,
          category: sample.category,
          uploadStatus: 'ready',
          uploadProgress: 100
        }
      ]);
      setFileCategories(prev => ({
        ...prev,
        [fileId]: sample.category
      }));
    }
  };

  const handleRemoveFile = (fileId: string) => {
    setReviewFiles(prev => prev.filter(f => f.id !== fileId));
    setFileCategories(prev => {
      const next = { ...prev };
      delete next[fileId];
      return next;
    });
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (isUploading) {
      setErrorMsg(`Please wait for ${uploadingCount} file${uploadingCount === 1 ? '' : 's'} to finish uploading to the cloud before submitting.`);
      return;
    }

    if (failedCount > 0) {
      setErrorMsg(`${failedCount} file${failedCount === 1 ? '' : 's'} failed to upload to the cloud. Click "Retry" on the highlighted file${failedCount === 1 ? '' : 's'} or remove ${failedCount === 1 ? 'it' : 'them'} before submitting.`);
      return;
    }

    if (!completionNotes.trim()) {
      setErrorMsg(`Please enter a brief completion note or review summary for ${delegator}.`);
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    const delegatorStaff = STAFF_USERS.find(s => s.name.toLowerCase().includes(delegator.toLowerCase()));
    const effectiveCompletionDate = completionDate ? new Date(completionDate + 'T12:00:00').toISOString() : new Date().toISOString();

    // Strip transient staged UI fields (uploadStatus, uploadProgress, rawFile) before saving to Firestore
    const enrichedReviewFiles: TaskAttachment[] = readyFiles.map(f => ({
      id: f.id,
      name: f.name,
      size: f.size,
      type: f.type,
      url: f.url,
      uploadedAt: f.uploadedAt || effectiveCompletionDate,
      uploadedBy: f.uploadedBy || currentStaff.name,
      category: fileCategories[f.id] || f.category || 'Floor Plan'
    }));

    // Create DeliverableFile objects for project gallery if option selected
    const deliverableSheets: DeliverableFile[] = enrichedReviewFiles.map((f, idx) => {
      const cat = fileCategories[f.id] || f.category || 'Floor Plan';
      const isImg = f.name.match(/\.(jpg|jpeg|png|webp|gif|svg|bmp)$/i) !== null || 
                    Boolean(f.type?.startsWith('image/')) || 
                    Boolean(f.url?.startsWith('data:image'));
      const isPdfFile = !isImg && (f.name.toLowerCase().endsWith('.pdf') || Boolean(f.type?.includes('pdf')));
      const isCadFile = !isImg && !isPdfFile && (f.name.toLowerCase().endsWith('.dwg') || f.name.toLowerCase().endsWith('.dxf') || cat === 'CAD / DWG File');

      const previewType: DeliverableFile['previewType'] = isImg
        ? 'render_image'
        : isPdfFile
        ? 'pdf_spec'
        : isCadFile
        ? 'cad_file'
        : cat === 'Exterior Elevations'
        ? 'canvas_elevation'
        : 'pdf_spec';

      return {
        id: `deliv-${Date.now()}-${idx}-${f.id}`,
        title: f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
        category: cat as DeliverableFile['category'],
        version: `v2.${Date.now().toString().slice(-2)} (Review)`,
        uploadedAt: effectiveCompletionDate,
        fileSize: f.size,
        previewType,
        fileUrl: f.url,
        fileName: f.name,
        changeNotes: `Submitted for review on delegated task "${task.componentTitle}". Notes: ${completionNotes.trim()}`,
        authorDrafter: currentStaff.name
      };
    });

    const hasManualTimeInput = loggedHoursInput.trim() !== '' || loggedMinutesInput.trim() !== '';
    const parsedHrs = Math.max(0, parseFloat(loggedHoursInput) || 0);
    const parsedMins = Math.max(0, parseFloat(loggedMinutesInput) || 0);
    const manualDurationSec = hasManualTimeInput ? Math.max(0, Math.round(parsedHrs * 3600 + parsedMins * 60)) : undefined;

    const payload: CompleteTaskPayload = {
      jobId: job?.id || task.jobId || task.jobNumber,
      taskId: task.id,
      resolutionNotes: completionNotes.trim(),
      reviewFiles: enrichedReviewFiles,
      deliverableSheets,
      addToJobDeliverables: addToDeliverables,
      loggedHours: manualDurationSec !== undefined ? Number((manualDurationSec / 3600).toFixed(4)) : undefined,
      loggedDurationSeconds: manualDurationSec,
      timeEntryMode: manualDurationSec !== undefined ? timeEntryMode : undefined,
      loggedTaskDescription: timeTaskDescription.trim() || `Task: ${task.componentTitle}`,
      notifyDelegator,
      delegatorName: delegator,
      delegatorEmail: delegatorStaff?.email || `${delegator.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`,
      completedAtDate: effectiveCompletionDate
    };

    try {
      const result = await onCompleteTask(payload);
      if (result === false) {
        setErrorMsg('Could not confirm cloud save yet. Please check your internet connection and click Submit again.');
        setIsSubmitting(false);
        return;
      }
      onClose();
    } catch (err) {
      console.warn('Error completing task:', err);
      setErrorMsg('Could not save completion to cloud. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className={`p-5 flex items-center justify-between border-b shrink-0 text-white ${
          task.status === 'Revision Requested' || task.revisionRequested
            ? 'bg-gradient-to-r from-amber-700 via-amber-800 to-orange-800 border-amber-900'
            : 'bg-slate-900 border-slate-800'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-md ${
              task.status === 'Revision Requested' || task.revisionRequested ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-emerald-600'
            }`}>
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base text-white">
                  {task.status === 'Revision Requested' || task.revisionRequested 
                    ? `Submit Revised Deliverable (Rev #${task.revisionCount || 1})` 
                    : 'Mark Task Completed & Submit for Review'}
                </h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-mono font-black bg-black text-white border border-slate-700 px-2.5 py-0.5 rounded shadow-xs tracking-wide">
                    #{task.jobNumber.replace(/^#/, '')}
                  </span>
                  {task.customerName && (
                    <span className="text-xs sm:text-sm font-bold text-amber-200">
                      {task.customerName}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Delegated by <strong className="text-amber-300 font-semibold">{delegator}</strong>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg transition hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs text-slate-700 overflow-y-auto flex-1">
          
          {/* Revision Instructions Alert if Revision Requested */}
          {(task.status === 'Revision Requested' || task.revisionRequested) && (() => {
            const revFiles = (task.attachments || []).filter(att => att.isRevisionAttachment);
            return (
              <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-3.5 space-y-2 text-amber-950 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wide text-amber-900">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping"></span>
                    <span>Revision Request from {task.revisionRequestedBy || delegator}</span>
                  </div>
                  {task.revisionRequestedAt && (
                    <span className="text-[10px] text-amber-800 font-mono">
                      {new Date(task.revisionRequestedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="bg-white/90 p-3 rounded-lg border border-amber-300 text-xs leading-relaxed font-medium">
                  "{task.revisionNotes || task.notes || 'Please make the requested adjustments and upload new deliverable files.'}"
                </div>
                {revFiles.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1">
                      <Paperclip className="w-3 h-3 text-amber-700" />
                      <span>Attached Revision Files &amp; Redlines ({revFiles.length})</span>
                    </span>
                    <div className="space-y-1">
                      {revFiles.map((file) => (
                        <div
                          key={file.id}
                          className="flex items-center justify-between p-2 bg-white rounded-lg border border-amber-300 text-xs shadow-2xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate" title={file.name}>{file.name}</p>
                              <span className="text-[10px] text-slate-500 font-mono">
                                Rev #{file.revisionNumber || task.revisionCount || 1} • {file.size}
                              </span>
                            </div>
                          </div>
                          {file.url && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewRevisionFile({
                                  id: file.id,
                                  name: file.name,
                                  url: file.url || '',
                                  size: file.size,
                                  type: file.type,
                                  title: `Revision #${file.revisionNumber || task.revisionCount || 1}: ${file.name}`,
                                  category: 'Revision Redlines',
                                  uploadedAt: file.uploadedAt || task.revisionRequestedAt,
                                  authorDrafter: file.uploadedBy || task.revisionRequestedBy || delegator
                                })}
                                className="px-2 py-1 text-[10px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-md transition flex items-center gap-1 cursor-pointer border border-amber-300"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadFileFromUrl(file.url || '', file.name)}
                                className="px-2 py-1 text-[10px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition flex items-center gap-1 cursor-pointer border border-slate-200"
                                title="Download revision file"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Task Context Card */}
          <div className="bg-indigo-50/60 border border-indigo-200/80 rounded-xl p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 font-mono">
                  Assigned Work Component
                </span>
                <h4 className="text-sm font-bold text-slate-900 mt-0.5">{task.componentTitle}</h4>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold bg-white text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded">
                  {task.category}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  task.priority === 'Urgent'
                    ? 'bg-red-100 text-red-700 border border-red-200'
                    : task.priority === 'High'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-700'
                }`}>
                  {task.priority} Priority
                </span>
              </div>
            </div>

            {task.neededWorkDescription && (
              <div className="pt-2 border-t border-indigo-100 text-slate-600 text-xs">
                <span className="font-semibold text-indigo-900 block mb-0.5">Original Task Brief:</span>
                <p className="bg-white/80 p-2.5 rounded-lg border border-indigo-100 italic leading-relaxed">
                  "{task.neededWorkDescription}"
                </p>
              </div>
            )}
          </div>

          {/* Email Composer & Review Summary */}
          <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                  <Mail className="w-3.5 h-3.5" />
                </div>
                <div>
                  <label className="block font-bold text-slate-900 text-xs">
                    Completion Notice & Email Composer for {delegator} <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-slate-500">Select template below and customize email body</span>
                </div>
              </div>

              {/* Template Selector Dropdown */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 hidden sm:inline">Template:</span>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleTemplateSelect(e.target.value)}
                  className="bg-white border border-slate-300 hover:border-blue-500 text-slate-800 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer shadow-2xs"
                >
                  <option value="preliminary_plan_completed">1. Preliminary plan completed</option>
                  <option value="changes_to_preliminary_completed">2. Changes to preliminary plan completed</option>
                  <option value="elevations_completed">3. Elevations completed</option>
                  <option value="final_construction_docs_completed">4. Final construction documents completed</option>
                  <option value="revisions_after_finals_completed">5. Revisions after finals completed</option>
                  <option value="custom">Custom / Freeform Notice</option>
                </select>
              </div>
            </div>

            {/* Email Metadata Simulation Header */}
            <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold w-12 text-[11px]">To:</span>
                <span className="font-semibold text-slate-800">
                  {delegator} &lt;{delegator.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com&gt;
                </span>
                <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded font-mono">
                  Lead Reviewer
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold w-12 text-[11px]">Cc:</span>
                <span className="font-semibold text-slate-800">
                  Jason &lt;jason@myplanstore.com&gt;
                </span>
                <span className="text-[10px] bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.2 rounded font-mono font-bold">
                  ✓ Automatically CC'd
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold w-12 text-[11px]">From:</span>
                <span className="font-semibold text-slate-700">
                  {currentStaff.name} &lt;{currentStaff.email || `${currentStaff.name.toLowerCase().replace(/\s+/g, '.')}@myplanstore.com`}&gt;
                </span>
              </div>
            </div>

            {/* Sync Files Button */}
            {reviewFiles.length > 0 && (
              <div className="flex items-center justify-between bg-blue-50/70 border border-blue-200 p-2 rounded-lg text-xs text-blue-950">
                <div className="flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {readyFiles.length} of {reviewFiles.length} file(s) attached
                    {isUploading ? ` (${uploadingCount} uploading...)` : ' and ready for notice.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSyncFilesIntoEmail}
                  className="bg-white hover:bg-blue-100 text-blue-800 text-[11px] font-bold px-2.5 py-1 rounded border border-blue-300 transition flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sync Files into Email Text</span>
                </button>
              </div>
            )}

            {/* Email Body Editor */}
            <div className="space-y-1">
              <textarea
                value={completionNotes}
                onChange={(e) => {
                  setCompletionNotes(e.target.value);
                  if (e.target.value.trim()) setErrorMsg('');
                }}
                placeholder="Compose completion email notes..."
                className="w-full bg-white border border-slate-300 rounded-xl p-3.5 text-xs text-slate-900 font-mono h-48 focus:ring-2 focus:ring-blue-500 focus:outline-none resize-y leading-relaxed"
                required
              />
              <p className="text-[10px] text-slate-400 text-right">
                Tip: Replace bracketed text like [MAIN FLOOR] or [NOTES] with project details.
              </p>
            </div>
          </div>

          {/* Upload Deliverables & Review Files */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <label className="block font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-blue-600" />
                  <span>Upload Files / Deliverables for {delegator}'s Review</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Attach multiple files at once or in batches — CAD (.dwg, .dxf), PDFs (.pdf), images, or ZIP archives (up to 35 MB each)
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {isUploading && (
                  <span className="text-[10px] font-mono bg-amber-50 text-amber-800 px-2 py-0.5 rounded border border-amber-300 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Uploading {uploadingCount}...</span>
                  </span>
                )}
                <span className="text-[10px] font-mono bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                  {readyFiles.length} attached
                </span>
              </div>
            </div>

            {/* Real Drag & Drop + Multi-File Picker Zone */}
            <label
              onDragOver={handleDragOver}
              onDragEnter={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition text-center group ${
                isDraggingOver
                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-300/60 scale-[1.005]'
                  : 'border-slate-300 hover:border-emerald-500 bg-slate-50 hover:bg-emerald-50/40'
              }`}
            >
              <Upload className={`w-6 h-6 transition ${isDraggingOver ? 'text-emerald-600 scale-110' : 'text-slate-400 group-hover:text-emerald-600'}`} />
              <span className="font-bold text-slate-800 text-xs">
                {isDraggingOver
                  ? 'Drop files here to attach to this task'
                  : reviewFiles.length > 0
                  ? 'Click to add more files or drag & drop here (e.g. DWG + PDF)'
                  : 'Click to browse or drag & drop completed drawing files here'}
              </span>
              <span className="text-[10px] text-slate-500">
                Select multiple files at once (DWG, DXF, PDF, PNG, JPG, ZIP — up to 35 MB per file)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {/* Quick Sample File Presets */}
            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              <span className="text-slate-500 font-semibold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Add Sample Sheet:</span>
              </span>
              {SAMPLE_REVIEW_FILES.map(sample => (
                <button
                  key={sample.name}
                  type="button"
                  onClick={() => handleAddSampleFile(sample)}
                  className="bg-white border border-slate-200 hover:border-blue-400 text-slate-700 hover:text-blue-700 px-2.5 py-1 rounded-lg text-[11px] transition flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <FileText className="w-3 h-3 text-blue-500" />
                  <span>{sample.name}</span>
                </button>
              ))}
            </div>

            {/* Attached Files List with Live Progress & Retry */}
            {reviewFiles.length > 0 && (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {reviewFiles.map((file) => {
                  const isFileUploading = file.uploadStatus === 'uploading';
                  const isFileError = file.uploadStatus === 'error';
                  return (
                    <div
                      key={file.id}
                      className={`p-2.5 rounded-xl border text-xs shadow-2xs transition ${
                        isFileError
                          ? 'bg-red-50/70 border-red-300'
                          : isFileUploading
                          ? 'bg-blue-50/50 border-blue-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isFileError
                              ? 'bg-red-100 text-red-700'
                              : isFileUploading
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {isFileUploading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : isFileError ? (
                              <AlertCircle className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900 truncate">{file.name}</p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="text-[10px] text-slate-500 font-mono">{file.size}</span>
                              {isFileUploading && (
                                <span className="text-[10px] text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded font-semibold">
                                  Uploading to cloud ({file.uploadProgress}%)...
                                </span>
                              )}
                              {file.uploadStatus === 'ready' && (
                                <span className="text-[10px] text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded font-semibold inline-flex items-center gap-0.5">
                                  <CloudCheck className="w-3 h-3" />
                                  <span>Attached</span>
                                </span>
                              )}
                              {isFileError && (
                                <span className="text-[10px] text-red-700 bg-red-100 border border-red-200 px-1.5 py-0.2 rounded font-semibold">
                                  {file.uploadError || 'Upload failed'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isFileError && file.rawFile && (
                            <button
                              type="button"
                              onClick={() => handleRetryFile(file.id)}
                              className="bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg transition flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}

                          <select
                            value={fileCategories[file.id] || file.category || 'Floor Plan'}
                            onChange={(e) => {
                              const nextCat = e.target.value as DeliverableFile['category'];
                              setFileCategories(prev => ({
                                ...prev,
                                [file.id]: nextCat
                              }));
                            }}
                            className="bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-lg px-2 py-1 focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                          >
                            <option value="Floor Plan">Floor Plan</option>
                            <option value="Foundation Plan">Foundation Plan</option>
                            <option value="Exterior Elevations">Exterior Elevations</option>
                            <option value="Electrical & Reflected Ceiling">Electrical & Reflected Ceiling</option>
                            <option value="CAD / DWG File">CAD / DWG File</option>
                            <option value="PDF Specs">PDF Specs</option>
                            <option value="3D Render">3D Render</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => handleRemoveFile(file.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded transition cursor-pointer"
                            title="Remove attached file"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isFileUploading && (
                        <div className="mt-2 w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all duration-200"
                            style={{ width: `${Math.max(8, file.uploadProgress)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Checkbox: Add to Deliverables */}
            <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={addToDeliverables}
                onChange={(e) => setAddToDeliverables(e.target.checked)}
                className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 font-medium">
                Publish uploaded files directly to project's official <strong>Deliverables / Drawing Sheets</strong> tab
              </span>
            </label>
          </div>

          {/* Date Task Was Completed Field */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Date Task Completed</span>
              </label>
              <p className="text-[11px] text-slate-500">Record when this delegated component was finished</p>
            </div>
            <input
              type="date"
              value={completionDate}
              onChange={(e) => setCompletionDate(e.target.value)}
              className="text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs cursor-pointer"
            />
          </div>

          {/* Optional Quick Time Log / Adjustment Entry */}
          {(() => {
            const currentlyTrackedSec = calculateDelegatedTaskWorkedSeconds(task, job);
            const hasManualInput = loggedHoursInput.trim() !== '' || loggedMinutesInput.trim() !== '';
            const previewHrs = Math.max(0, parseFloat(loggedHoursInput) || 0);
            const previewMins = Math.max(0, parseFloat(loggedMinutesInput) || 0);
            const enteredSec = Math.max(0, Math.round(previewHrs * 3600 + previewMins * 60));
            const resultingTotalSec = hasManualInput
              ? (timeEntryMode === 'set_total' ? enteredSec : currentlyTrackedSec + enteredSec)
              : currentlyTrackedSec;

            return (
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>Log or Adjust Drafting Time (Optional)</span>
                  </span>
                  {currentlyTrackedSec > 0 ? (
                    <span className="text-[11px] font-mono font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      Tracked so far: {formatSecondsToReadable(currentlyTrackedSec)}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400">Leave blank if timer already recorded exact time</span>
                  )}
                </div>

                {/* Mode selector: Set Total vs Add Missed Time */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setTimeEntryMode('set_total')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      timeEntryMode === 'set_total'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    Set Total Task Time
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeEntryMode('add')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      timeEntryMode === 'add'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    Add Missed Time
                  </button>
                  <span className="text-[10px] text-slate-500">
                    {timeEntryMode === 'set_total'
                      ? 'Replaces tracked time on this task with the exact total you enter.'
                      : 'Adds extra minutes/hours on top of time already tracked.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      value={timeTaskDescription}
                      onChange={(e) => setTimeTaskDescription(e.target.value)}
                      placeholder={`Task: ${task.componentTitle}`}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={loggedHoursInput}
                      onChange={(e) => setLoggedHoursInput(e.target.value)}
                      placeholder="0"
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-mono font-bold text-center"
                    />
                    <span className="text-[11px] text-slate-500 font-semibold shrink-0">hrs</span>
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={loggedMinutesInput}
                      onChange={(e) => setLoggedMinutesInput(e.target.value)}
                      placeholder="0"
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-mono font-bold text-center"
                    />
                    <span className="text-[11px] text-slate-500 font-semibold shrink-0">mins</span>
                  </div>
                </div>

                {hasManualInput && (
                  <div className="text-[11px] font-medium text-indigo-900 bg-indigo-50/70 border border-indigo-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                    <span>Final time that will be saved on this task:</span>
                    <strong className="font-mono">{formatSecondsToReadable(resultingTotalSec)} ({(resultingTotalSec / 3600).toFixed(2)} hrs)</strong>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Review Notification Handoff Summary Card */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                  <BellRing className="w-3.5 h-3.5" />
                </div>
                <div>
                  <span className="font-bold text-emerald-950 text-xs block">
                    Instant Notification for {delegator} (Lead Project Manager)
                  </span>
                  <span className="text-[10px] text-emerald-700">
                    Dispatched to {delegator}'s Ops Notification Center & email log
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-emerald-900">
                <input
                  type="checkbox"
                  checked={notifyDelegator}
                  onChange={(e) => setNotifyDelegator(e.target.checked)}
                  className="w-3.5 h-3.5 text-emerald-600 rounded border-emerald-300 focus:ring-emerald-500"
                />
                <span>Notify {delegator}</span>
              </label>
            </div>

            {/* Notification preview box */}
            <div className="bg-white/90 p-3 rounded-lg border border-emerald-200/80 text-[11px] space-y-1 text-slate-700">
              <div className="flex justify-between font-mono font-bold text-emerald-900 border-b border-emerald-100 pb-1">
                <span>🔔 Task Completed: {task.componentTitle}</span>
                <span className="text-[10px] text-slate-400">Just now</span>
              </div>
              <p className="text-slate-600 mt-1">
                <strong className="text-slate-800">{currentStaff.name}</strong> has completed the delegated component on{' '}
                <span className="font-mono font-black text-xs bg-black text-white px-2 py-0.5 rounded shadow-xs">#{task.jobNumber.replace(/^#/, '')}</span> ({task.customerName}).
              </p>
              <div className="text-[10px] text-slate-500 font-mono flex items-center gap-3 pt-1">
                <span>📁 {readyFiles.length} file(s) attached</span>
                <span>👤 Drafter: {currentStaff.name}</span>
                <span>📅 {new Date().toLocaleDateString()}</span>
              </div>
            </div>
          </div>

        </form>

        {/* Modal Footer (always displays upload or save errors clearly) */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 shrink-0 space-y-2.5">
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={isUploading || isSubmitting}
              onClick={handleSubmit}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs px-5 py-2.5 rounded-xl transition shadow-xs flex items-center gap-2 cursor-pointer active:scale-95"
            >
              {isUploading || isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {isUploading
                  ? `Uploading ${uploadingCount} File${uploadingCount === 1 ? '' : 's'} to Cloud...`
                  : isSubmitting
                  ? 'Saving Completion...'
                  : `Mark Task Completed & Submit to ${delegator}`}
              </span>
            </button>
          </div>
        </div>

      </div>

      {previewRevisionFile && (
        <UniversalFileViewerModal
          file={previewRevisionFile}
          onClose={() => setPreviewRevisionFile(null)}
        />
      )}
    </div>
  );
};
