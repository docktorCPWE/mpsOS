import { initializeApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile,
  setPersistence,
  browserSessionPersistence,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  getDocsFromServer,
  writeBatch,
  query,
  orderBy,
  limit,
  updateDoc,
  arrayUnion,
  arrayRemove,
  deleteField
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Job, StaffUser, ChatMessage, GregDevTimeEntry, GregDevProjectCard, PayrollEntry, TimeCardShift, AppNotification, HelpDeskTicket } from '../types';
import { isTestJob, isTestDelegatedTask, isTestDeliverable, isTestComment, STAFF_USERS, isStaffDeleted, removeDeletedStaffId, sanitizeAndReconcileTimeCards } from '../data/mockData';

// Root owner accounts with master system privileges
export const ROOT_OWNER_EMAILS = ['arkcwd@gmail.com', 'greg.hyatt@myplanstore.com'];

// Session-scoped login marker so closing the browser/tab always ends the login session
// and legacy browserLocalPersistence sessions from earlier visits are cleanly signed out.
export const AUTH_SESSION_STORAGE_KEY = 'mps_auth_session_active_v1';
export const DEVICE_SESSION_ID_STORAGE_KEY = 'mps_device_session_id_v1';

// In-memory session flag guards against both async onAuthStateChanged timing races
// and environments where sessionStorage may be restricted.
let inMemoryAuthSessionActive = false;
let inMemoryDeviceSessionId: string | null = null;

export function getDeviceSessionId(): string {
  if (inMemoryDeviceSessionId) return inMemoryDeviceSessionId;
  try {
    const existing = sessionStorage.getItem(DEVICE_SESSION_ID_STORAGE_KEY);
    if (existing) {
      inMemoryDeviceSessionId = existing;
      return existing;
    }
    const fresh = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(DEVICE_SESSION_ID_STORAGE_KEY, fresh);
    inMemoryDeviceSessionId = fresh;
    return fresh;
  } catch {
    const fallback = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    inMemoryDeviceSessionId = fallback;
    return fallback;
  }
}

export function resetDeviceSessionId(): string {
  const fresh = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  inMemoryDeviceSessionId = fresh;
  try {
    sessionStorage.setItem(DEVICE_SESSION_ID_STORAGE_KEY, fresh);
  } catch {
    // ignore
  }
  return fresh;
}

export function markAuthSessionActive(uid?: string): void {
  inMemoryAuthSessionActive = true;
  getDeviceSessionId();
  try {
    sessionStorage.setItem(AUTH_SESSION_STORAGE_KEY, uid || 'active');
  } catch {
    // ignore
  }
}

export function hasActiveAuthSession(): boolean {
  if (inMemoryAuthSessionActive) return true;
  try {
    return Boolean(sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function clearAuthSessionMarker(): void {
  inMemoryAuthSessionActive = false;
  try {
    sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    localStorage.removeItem('my_plan_store_os_active_staff_id_v1');
  } catch {
    // ignore
  }
}

// Initialize Firebase App & Firestore with strict databaseId
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId); /* CRITICAL: The app will break without this line */
export const auth = getAuth(app);

// Default Firebase Auth to browserSessionPersistence (clears when tab/browser closes)
setPersistence(auth, browserSessionPersistence).catch((err) => {
  console.warn('[Auth] Session persistence setup notice:', err);
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate Connection to Firestore on boot
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log('[Firestore] Successfully verified connection to cloud database.');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('[Firestore] Client is offline or database is unreachable. Check Firebase configuration.');
      return false;
    }
    // Any other error (e.g. doc doesn't exist) still proves the database endpoint responded
    console.log('[Firestore] Database endpoint is reachable.');
    return true;
  }
}

// ----------------------------------------------------
// JOBS SYNCHRONIZATION
// ----------------------------------------------------

export function subscribeToJobs(
  onUpdate: (jobs: Job[]) => void,
  onSeedNeeded: () => void
): () => void {
  const path = 'jobs';
  try {
    const unsub = onSnapshot(
      collection(db, path),
      (snapshot) => {
        if (snapshot.empty) {
          // Always notify subscribers that jobs is empty so UI clears deleted cards
          onUpdate([]);
          const isInitialized = typeof window !== 'undefined' && localStorage.getItem('my_plan_store_os_initialized_v1') === 'true';
          if (!isInitialized && onSeedNeeded) {
            console.log('[Firestore] Jobs collection is empty on first boot. Triggering initial seed...');
            onSeedNeeded();
          } else {
            console.log('[Firestore] Jobs collection is currently empty (cards purged/deleted by user).');
          }
        } else {
          const loaded: Job[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Job;
            const jobItem = { ...data, id: docSnap.id };
            if (!isTestJob(jobItem)) {
              if (jobItem.delegated_tasks && jobItem.delegated_tasks.length > 0) {
                jobItem.delegated_tasks = jobItem.delegated_tasks.filter(t => !isTestDelegatedTask(t));
              }
              if (jobItem.deliverables && jobItem.deliverables.length > 0) {
                jobItem.deliverables = jobItem.deliverables.filter(d => !isTestDeliverable(d));
              }
              if (jobItem.comments && jobItem.comments.length > 0) {
                jobItem.comments = jobItem.comments.filter(c => !isTestComment(c));
              }
              loaded.push(jobItem);
            }
          });
          onUpdate(loaded);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

// ----------------------------------------------------
// CLOUD ATTACHMENT STORAGE (CHUNKED IN FIRESTORE)
// Keeps jobs/{jobId} documents tiny (<100 KB) even when multi-MB PDFs/DWGs are attached
// ----------------------------------------------------

export const CLOUD_FILE_URL_PREFIX = 'mps-cloud-file://';
const CLOUD_ATTACHMENT_CHUNK_CHARS = 380_000; // ~380 KB UTF-8 per chunk doc (well below Firestore's 1 MiB limit)
export const MAX_CLOUD_ATTACHMENT_RAW_BYTES = 35 * 1024 * 1024; // 35 MB max per file (supports large DWG + multi-sheet PDF sets)
const CLOUD_CHUNK_CONCURRENCY = 4;

const cloudFileMemoryCache = new Map<string, string>();
const cloudFileInflightFetches = new Map<string, Promise<string>>();

export function isCloudFileUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.startsWith(CLOUD_FILE_URL_PREFIX);
}

export function extractCloudFileId(url?: string | null): string | null {
  if (!isCloudFileUrl(url)) return null;
  const id = (url as string).slice(CLOUD_FILE_URL_PREFIX.length).trim();
  return id || null;
}

function inferMimeTypeFromFileName(name?: string, fallback?: string): string {
  const cleanFallback = (fallback || '').trim();
  if (cleanFallback && cleanFallback !== 'application/octet-stream') {
    return cleanFallback;
  }
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.dwg')) return 'application/acad';
  if (lower.endsWith('.dxf')) return 'application/dxf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  return cleanFallback || 'application/octet-stream';
}

function cacheCloudFileDataUrl(fileId: string, dataUrl: string): void {
  if (!fileId || !dataUrl) return;
  // Cap in-memory cache to 30 files to keep browser memory tidy
  if (cloudFileMemoryCache.size >= 30 && !cloudFileMemoryCache.has(fileId)) {
    const oldestKey = cloudFileMemoryCache.keys().next().value;
    if (oldestKey) cloudFileMemoryCache.delete(oldestKey);
  }
  cloudFileMemoryCache.set(fileId, dataUrl);
}

/**
 * Uploads a data: URL (PDF, CAD/DWG, image, doc — up to 35 MB) into the dedicated
 * `job_attachments/{fileId}/chunks/*` collection using parallel batches with per-chunk retry
 * and progress reporting, returning `{ url, error }`.
 */
export async function uploadAttachmentToFirestoreCloudDetailed(
  dataUrl: string,
  meta: {
    name: string;
    mimeType?: string;
    sizeBytes?: number;
    jobId?: string;
    uploadedBy?: string;
  },
  onProgress?: (percent: number) => void
): Promise<{ url: string; error?: string }> {
  if (!dataUrl) return { url: '', error: 'File data was empty.' };
  if (isCloudFileUrl(dataUrl)) {
    onProgress?.(100);
    return { url: dataUrl };
  }
  if (!dataUrl.startsWith('data:')) {
    onProgress?.(100);
    return { url: dataUrl };
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return { url: '', error: 'Could not read encoded file payload.' };

  const header = dataUrl.slice(0, commaIdx);
  const base64Body = dataUrl.slice(commaIdx + 1);
  // Matches both `data:application/pdf;base64` and `data:;base64` (common for .dwg on Windows/macOS)
  const mimeMatch = header.match(/^data:([^;]*);base64$/i);
  const extractedMime = mimeMatch && mimeMatch[1] ? mimeMatch[1] : '';
  const mimeType = inferMimeTypeFromFileName(meta.name, meta.mimeType || extractedMime);
  const approxRawBytes = meta.sizeBytes ?? Math.round((base64Body.length * 3) / 4);

  if (approxRawBytes > MAX_CLOUD_ATTACHMENT_RAW_BYTES) {
    const maxMb = Math.round(MAX_CLOUD_ATTACHMENT_RAW_BYTES / (1024 * 1024));
    const sizeMb = (approxRawBytes / (1024 * 1024)).toFixed(1);
    console.warn(`[Firestore] File "${meta.name}" (${sizeMb} MB) exceeds ${maxMb} MB cloud attachment cap.`);
    return {
      url: '',
      error: `File is ${sizeMb} MB, which exceeds the ${maxMb} MB cloud attachment limit.`
    };
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const fileId = `file-${Date.now()}-${rand}`;

  const chunks: string[] = [];
  for (let offset = 0; offset < base64Body.length; offset += CLOUD_ATTACHMENT_CHUNK_CHARS) {
    chunks.push(base64Body.slice(offset, offset + CLOUD_ATTACHMENT_CHUNK_CHARS));
  }
  if (chunks.length === 0) {
    chunks.push('');
  }

  const totalSteps = chunks.length + 1; // +1 for manifest write
  let completedSteps = 0;
  onProgress?.(5);

  const writeChunkWithRetry = async (index: number, chunkData: string) => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise(resolve => setTimeout(resolve, 350 * attempt));
        }
        const chunkDocRef = doc(db, 'job_attachments', fileId, 'chunks', `chunk_${index}`);
        await setDoc(chunkDocRef, {
          index,
          data: chunkData
        });
        completedSteps += 1;
        onProgress?.(Math.min(95, Math.max(5, Math.round((completedSteps / totalSteps) * 100))));
        return;
      } catch (err) {
        lastErr = err;
        console.warn(`[Firestore] Chunk ${index + 1}/${chunks.length} attempt ${attempt + 1} failed for "${meta.name}":`, err);
      }
    }
    throw lastErr;
  };

  try {
    // Upload chunks in parallel batches of CLOUD_CHUNK_CONCURRENCY so multi-MB DWG + PDF sets upload quickly
    for (let start = 0; start < chunks.length; start += CLOUD_CHUNK_CONCURRENCY) {
      const batch = chunks.slice(start, start + CLOUD_CHUNK_CONCURRENCY);
      await Promise.all(batch.map((chunkData, offset) => writeChunkWithRetry(start + offset, chunkData)));
    }

    // Write manifest last (with retry) so readers only see a complete set of chunks
    let manifestSaved = false;
    let manifestErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise(resolve => setTimeout(resolve, 350 * attempt));
        }
        await setDoc(doc(db, 'job_attachments', fileId), {
          id: fileId,
          jobId: meta.jobId || '',
          name: meta.name || 'attachment',
          mimeType,
          sizeBytes: approxRawBytes,
          chunkCount: chunks.length,
          uploadedBy: meta.uploadedBy || '',
          uploadedAt: new Date().toISOString()
        });
        manifestSaved = true;
        break;
      } catch (err) {
        manifestErr = err;
        console.warn(`[Firestore] Manifest attempt ${attempt + 1} failed for "${meta.name}":`, err);
      }
    }

    if (!manifestSaved) {
      throw manifestErr;
    }

    const normalizedDataUrl = `data:${mimeType};base64,${base64Body}`;
    cacheCloudFileDataUrl(fileId, normalizedDataUrl);
    onProgress?.(100);
    return { url: `${CLOUD_FILE_URL_PREFIX}${fileId}` };
  } catch (err: any) {
    console.warn(`[Firestore] Attachment cloud upload failed for "${meta.name}":`, err);
    const reason = err?.message ? String(err.message) : 'Network or cloud storage error.';
    return { url: '', error: `Upload failed: ${reason}` };
  }
}

/**
 * Backward-compatible helper that uploads a data: URL to chunked cloud storage and returns the
 * `mps-cloud-file://<fileId>` pointer (or `''` on failure).
 */
export async function uploadAttachmentToFirestoreCloud(
  dataUrl: string,
  meta: {
    name: string;
    mimeType?: string;
    sizeBytes?: number;
    jobId?: string;
    uploadedBy?: string;
  },
  onProgress?: (percent: number) => void
): Promise<string> {
  const result = await uploadAttachmentToFirestoreCloudDetailed(dataUrl, meta, onProgress);
  return result.url;
}

/**
 * Resolves a `mps-cloud-file://<fileId>` pointer back into a full `data:<mime>;base64,...` URL
 * with in-memory caching and deduplicated concurrent fetches.
 */
export async function fetchCloudAttachmentDataUrl(urlOrId: string): Promise<string> {
  if (!urlOrId) return '';
  if (!isCloudFileUrl(urlOrId)) return urlOrId;

  const fileId = extractCloudFileId(urlOrId);
  if (!fileId) return '';

  const cached = cloudFileMemoryCache.get(fileId);
  if (cached) return cached;

  const existingPromise = cloudFileInflightFetches.get(fileId);
  if (existingPromise) return existingPromise;

  const fetchPromise = (async () => {
    try {
      const manifestSnap = await getDoc(doc(db, 'job_attachments', fileId));
      if (!manifestSnap.exists()) {
        console.warn(`[Firestore] Cloud attachment manifest not found: ${fileId}`);
        return '';
      }
      const manifest = manifestSnap.data() as Record<string, any>;
      const mimeType = inferMimeTypeFromFileName(
        typeof manifest.name === 'string' ? manifest.name : undefined,
        typeof manifest.mimeType === 'string' ? manifest.mimeType : undefined
      );

      const chunksSnap = await getDocs(collection(db, 'job_attachments', fileId, 'chunks'));
      const chunkEntries: Array<{ index: number; data: string }> = [];
      chunksSnap.forEach((d) => {
        const cData = d.data() as Record<string, any>;
        chunkEntries.push({
          index: typeof cData.index === 'number' ? cData.index : 0,
          data: typeof cData.data === 'string' ? cData.data : ''
        });
      });

      if (chunkEntries.length === 0) return '';
      chunkEntries.sort((a, b) => a.index - b.index);
      const fullBase64 = chunkEntries.map(c => c.data).join('');
      const resolvedDataUrl = `data:${mimeType};base64,${fullBase64}`;
      cacheCloudFileDataUrl(fileId, resolvedDataUrl);
      return resolvedDataUrl;
    } catch (err) {
      console.warn(`[Firestore] Failed to fetch cloud attachment ${fileId}:`, err);
      return '';
    } finally {
      cloudFileInflightFetches.delete(fileId);
    }
  })();

  cloudFileInflightFetches.set(fileId, fetchPromise);
  return fetchPromise;
}

/**
 * Deletes an offloaded cloud attachment's manifest and chunks when permanently removed from a job.
 */
export async function deleteCloudAttachment(urlOrId?: string | null): Promise<void> {
  const fileId = extractCloudFileId(urlOrId);
  if (!fileId) return;
  cloudFileMemoryCache.delete(fileId);
  try {
    const chunksSnap = await getDocs(collection(db, 'job_attachments', fileId, 'chunks'));
    if (!chunksSnap.empty) {
      const batch = writeBatch(db);
      chunksSnap.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'job_attachments', fileId));
  } catch (err) {
    console.warn(`[Firestore] Notice cleaning up cloud attachment ${fileId}:`, err);
  }
}

const FIRESTORE_SAFE_JOB_BYTES = 550_000; // Generous safety margin under Firestore's 1,048,576-byte wire limit
const INLINE_DATA_URL_OFFLOAD_THRESHOLD = 45_000;

function getUtf8ByteLength(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length;
  }
}

/**
 * Automatically offloads any large inline `data:` URLs on a job object into `job_attachments`
 * before saving `jobs/{jobId}` so legacy or newly attached PDFs/DWGs/images NEVER bloat the job document.
 */
async function offloadInlineJobBlobsToCloud(cleanJob: Record<string, any>): Promise<void> {
  const jobId = String(cleanJob.id || '');
  const uploadedByDataUrl = new Map<string, string>();

  const maybeOffload = async (
    currentUrl: unknown,
    name: string,
    mimeType?: string,
    uploadedBy?: string
  ): Promise<string | undefined> => {
    if (typeof currentUrl !== 'string' || !currentUrl.startsWith('data:')) return undefined;
    if (currentUrl.length <= INLINE_DATA_URL_OFFLOAD_THRESHOLD) return undefined;

    const existingPointer = uploadedByDataUrl.get(currentUrl);
    if (existingPointer !== undefined) {
      return existingPointer;
    }

    const pointer = await uploadAttachmentToFirestoreCloud(currentUrl, {
      name: name || 'attachment',
      mimeType,
      jobId,
      uploadedBy
    });
    if (pointer) {
      uploadedByDataUrl.set(currentUrl, pointer);
      return pointer;
    }
    return undefined;
  };

  if (Array.isArray(cleanJob.deliverables)) {
    for (const del of cleanJob.deliverables) {
      const pointer = await maybeOffload(del?.fileUrl, del?.fileName || del?.title || 'deliverable', undefined, del?.authorDrafter);
      if (pointer) del.fileUrl = pointer;
    }
  }

  if (Array.isArray(cleanJob.delegated_tasks)) {
    for (const task of cleanJob.delegated_tasks) {
      if (Array.isArray(task?.attachments)) {
        for (const att of task.attachments) {
          const pointer = await maybeOffload(att?.url, att?.name || 'attachment', att?.type, att?.uploadedBy);
          if (pointer) att.url = pointer;
        }
      }
    }
  }

  if (Array.isArray(cleanJob.comments)) {
    for (const c of cleanJob.comments) {
      const pointer = await maybeOffload(c?.attachmentUrl, c?.attachmentName || 'comment-attachment', undefined, c?.author);
      if (pointer) c.attachmentUrl = pointer;
      if (Array.isArray(c?.attachments)) {
        for (const att of c.attachments) {
          const attPointer = await maybeOffload(att?.url, att?.name || 'attachment', att?.type, c?.author);
          if (attPointer) att.url = attPointer;
        }
      }
    }
  }

  // Also offload any inline blobs inside version_snapshots (and legacy snapshots)
  const snapshotLists = [cleanJob.version_snapshots, cleanJob.snapshots];
  for (const snapList of snapshotLists) {
    if (!Array.isArray(snapList)) continue;
    for (const snap of snapList) {
      if (Array.isArray(snap?.deliverables)) {
        for (const del of snap.deliverables) {
          const pointer = await maybeOffload(del?.fileUrl, del?.fileName || del?.title || 'snapshot-deliverable', undefined, del?.authorDrafter);
          if (pointer) del.fileUrl = pointer;
        }
      }
      if (Array.isArray(snap?.comments)) {
        for (const c of snap.comments) {
          const pointer = await maybeOffload(c?.attachmentUrl, c?.attachmentName || 'snapshot-comment-attachment', undefined, c?.author);
          if (pointer) c.attachmentUrl = pointer;
          if (Array.isArray(c?.attachments)) {
            for (const att of c.attachments) {
              const attPointer = await maybeOffload(att?.url, att?.name || 'attachment', att?.type, c?.author);
              if (attPointer) att.url = attPointer;
            }
          }
        }
      }
    }
  }
}

/**
 * Strips all inline `data:` URLs from a job copy while preserving `mps-cloud-file://` pointers
 * and all file metadata (name, size, type, category, uploadedAt, etc.).
 */
function stripAllInlineDataUrlsFromJob(cleanJob: Record<string, any>): void {
  if (Array.isArray(cleanJob.delegated_tasks)) {
    for (const task of cleanJob.delegated_tasks) {
      if (Array.isArray(task?.attachments)) {
        for (const att of task.attachments) {
          if (typeof att?.url === 'string' && att.url.startsWith('data:')) {
            att.url = '';
          }
        }
      }
    }
  }
  if (Array.isArray(cleanJob.deliverables)) {
    for (const del of cleanJob.deliverables) {
      if (typeof del?.fileUrl === 'string' && del.fileUrl.startsWith('data:')) {
        del.fileUrl = '';
      }
    }
  }
  if (Array.isArray(cleanJob.comments)) {
    for (const c of cleanJob.comments) {
      if (typeof c?.attachmentUrl === 'string' && c.attachmentUrl.startsWith('data:')) {
        c.attachmentUrl = '';
      }
      if (Array.isArray(c?.attachments)) {
        for (const att of c.attachments) {
          if (typeof att?.url === 'string' && att.url.startsWith('data:')) {
            att.url = '';
          }
        }
      }
    }
  }
  for (const snapList of [cleanJob.version_snapshots, cleanJob.snapshots]) {
    if (!Array.isArray(snapList)) continue;
    for (const snap of snapList) {
      if (Array.isArray(snap?.deliverables)) {
        for (const del of snap.deliverables) {
          if (typeof del?.fileUrl === 'string' && del.fileUrl.startsWith('data:')) {
            del.fileUrl = '';
          }
        }
      }
      if (Array.isArray(snap?.comments)) {
        for (const c of snap.comments) {
          if (typeof c?.attachmentUrl === 'string' && c.attachmentUrl.startsWith('data:')) {
            c.attachmentUrl = '';
          }
          if (Array.isArray(c?.attachments)) {
            for (const att of c.attachments) {
              if (typeof att?.url === 'string' && att.url.startsWith('data:')) {
                att.url = '';
              }
            }
          }
        }
      }
    }
  }
}

/**
 * Ensures a job document fits comfortably under Firestore's hard 1 MiB (1,048,576 byte) limit
 * so saving a task completion, comment, timer update, or status change NEVER fails silently due to
 * oversized or duplicated base64 data: URLs.
 */
function fitJobDocumentWithinFirestoreLimit(cleanJob: Record<string, any>): { trimmed: boolean; byteSize: number } {
  const measure = () => getUtf8ByteLength(JSON.stringify(cleanJob));
  let byteSize = measure();
  if (byteSize <= FIRESTORE_SAFE_JOB_BYTES) {
    return { trimmed: false, byteSize };
  }

  let trimmed = false;

  // Step 1: Deduplicate identical large inline data: URLs that exist in BOTH deliverables and task attachments
  const deliverableDataUrls = new Set<string>();
  if (Array.isArray(cleanJob.deliverables)) {
    for (const del of cleanJob.deliverables) {
      if (typeof del?.fileUrl === 'string' && del.fileUrl.startsWith('data:') && del.fileUrl.length > 10_000) {
        deliverableDataUrls.add(del.fileUrl);
      }
    }
  }
  if (deliverableDataUrls.size > 0 && Array.isArray(cleanJob.delegated_tasks)) {
    for (const task of cleanJob.delegated_tasks) {
      if (Array.isArray(task?.attachments)) {
        for (const att of task.attachments) {
          if (typeof att?.url === 'string' && deliverableDataUrls.has(att.url)) {
            att.url = '';
            trimmed = true;
          }
        }
      }
    }
  }

  byteSize = measure();
  if (byteSize <= FIRESTORE_SAFE_JOB_BYTES) {
    return { trimmed, byteSize };
  }

  // Step 2: Progressively strip the largest inline data: URLs (keeping cloud pointers & all file metadata intact)
  type DataUrlSlot = { len: number; clear: () => void };
  const slots: DataUrlSlot[] = [];

  if (Array.isArray(cleanJob.delegated_tasks)) {
    for (const task of cleanJob.delegated_tasks) {
      if (Array.isArray(task?.attachments)) {
        for (const att of task.attachments) {
          if (typeof att?.url === 'string' && att.url.startsWith('data:') && att.url.length > 4_000) {
            slots.push({ len: att.url.length, clear: () => { att.url = ''; } });
          }
        }
      }
    }
  }
  if (Array.isArray(cleanJob.deliverables)) {
    for (const del of cleanJob.deliverables) {
      if (typeof del?.fileUrl === 'string' && del.fileUrl.startsWith('data:') && del.fileUrl.length > 4_000) {
        slots.push({ len: del.fileUrl.length, clear: () => { del.fileUrl = ''; } });
      }
    }
  }
  if (Array.isArray(cleanJob.comments)) {
    for (const c of cleanJob.comments) {
      if (typeof c?.attachmentUrl === 'string' && c.attachmentUrl.startsWith('data:') && c.attachmentUrl.length > 4_000) {
        slots.push({ len: c.attachmentUrl.length, clear: () => { c.attachmentUrl = ''; } });
      }
      if (Array.isArray(c?.attachments)) {
        for (const att of c.attachments) {
          if (typeof att?.url === 'string' && att.url.startsWith('data:') && att.url.length > 4_000) {
            slots.push({ len: att.url.length, clear: () => { att.url = ''; } });
          }
        }
      }
    }
  }
  for (const snapList of [cleanJob.version_snapshots, cleanJob.snapshots]) {
    if (!Array.isArray(snapList)) continue;
    for (const snap of snapList) {
      if (Array.isArray(snap?.deliverables)) {
        for (const del of snap.deliverables) {
          if (typeof del?.fileUrl === 'string' && del.fileUrl.startsWith('data:') && del.fileUrl.length > 4_000) {
            slots.push({ len: del.fileUrl.length, clear: () => { del.fileUrl = ''; } });
          }
        }
      }
      if (Array.isArray(snap?.comments)) {
        for (const c of snap.comments) {
          if (typeof c?.attachmentUrl === 'string' && c.attachmentUrl.startsWith('data:') && c.attachmentUrl.length > 4_000) {
            slots.push({ len: c.attachmentUrl.length, clear: () => { c.attachmentUrl = ''; } });
          }
          if (Array.isArray(c?.attachments)) {
            for (const att of c.attachments) {
              if (typeof att?.url === 'string' && att.url.startsWith('data:') && att.url.length > 4_000) {
                slots.push({ len: att.url.length, clear: () => { att.url = ''; } });
              }
            }
          }
        }
      }
    }
  }

  slots.sort((a, b) => b.len - a.len);
  for (const slot of slots) {
    if (byteSize <= FIRESTORE_SAFE_JOB_BYTES) break;
    slot.clear();
    trimmed = true;
    byteSize = measure();
  }

  return { trimmed, byteSize };
}

function isFirestoreDocSizeError(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'invalid-argument' ||
    code === 'resource-exhausted' ||
    msg.includes('exceeds the maximum') ||
    msg.includes('too large') ||
    msg.includes('longer than') ||
    msg.includes('1048576') ||
    msg.includes('1,048,576') ||
    msg.includes('1048487') ||
    msg.includes('1,048,487')
  );
}

export async function saveJobToFirestore(
  job: Job,
  options?: {
    allowTimerClear?: boolean;
    timerClearedForKeys?: string[];
    timerPausedForKeys?: string[];
    timerResumedForKeys?: string[];
    removedTimeLogIds?: string[];
  }
): Promise<boolean> {
  const path = `jobs/${job.id}`;
  const allowTimerClear = Boolean(options?.allowTimerClear);
  const explicitlyClearedKeys = new Set<string>((options?.timerClearedForKeys || []).filter(Boolean));
  const explicitlyPausedKeys = new Set<string>((options?.timerPausedForKeys || []).filter(Boolean));
  const explicitlyResumedKeys = new Set<string>((options?.timerResumedForKeys || []).filter(Boolean));
  const explicitlyRemovedLogIds = new Set<string>((options?.removedTimeLogIds || []).filter(Boolean).map(String));
  const hasScopedTimerMutation =
    explicitlyClearedKeys.size > 0 || explicitlyPausedKeys.size > 0 || explicitlyResumedKeys.size > 0;

  try {
    const cleanJob: Record<string, any> = JSON.parse(JSON.stringify(job));

    // Step 1: Automatically offload any large inline data: URLs into `job_attachments`
    // so PDFs/CAD files/images are preserved in full while keeping `jobs/{jobId}` tiny.
    await offloadInlineJobBlobsToCloud(cleanJob).catch(err => {
      console.warn('[Firestore] Attachment offload notice for job:', job.job_number, err);
    });

    // Step 2: Fit within Firestore's safe document size limit BEFORE attaching deleteField() sentinels
    const { trimmed, byteSize } = fitJobDocumentWithinFirestoreLimit(cleanJob);
    if (trimmed) {
      console.warn(
        `[Firestore] Job ${job.job_number} exceeded safe document size; stripped duplicate/oversized inline file blobs while preserving cloud links & metadata (final size: ${byteSize} bytes).`
      );
    }

    const extractActiveMap = (raw: Record<string, any> | undefined): Record<string, any> => {
      const map: Record<string, any> = {};
      if (!raw) return map;
      if (raw.active_timers && typeof raw.active_timers === 'object') {
        for (const [k, v] of Object.entries<any>(raw.active_timers)) {
          if (v && v.startTime && !Number.isNaN(new Date(v.startTime).getTime())) {
            map[k] = v;
          }
        }
        return map;
      }
      if (raw.active_timer_start && !Number.isNaN(new Date(raw.active_timer_start).getTime())) {
        const key =
          (raw.active_timer_drafter_id && String(raw.active_timer_drafter_id).trim()) ||
          (raw.active_timer_drafter_name
            ? `name_${String(raw.active_timer_drafter_name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_')}`
            : 'legacy');
        map[key] = {
          drafterId: raw.active_timer_drafter_id || '',
          drafterName: raw.active_timer_drafter_name || '',
          startTime: raw.active_timer_start,
          task: raw.active_timer_task,
          delegatedTaskId: raw.active_timer_delegated_task_id
        };
      }
      return map;
    };

    const extractPausedMap = (raw: Record<string, any> | undefined): Record<string, any> => {
      const map: Record<string, any> = {};
      if (!raw) return map;
      if (raw.paused_timers && typeof raw.paused_timers === 'object') {
        for (const [k, v] of Object.entries<any>(raw.paused_timers)) {
          if (v) map[k] = v;
        }
        return map;
      }
      if (raw.paused_by_break) {
        const key =
          (raw.paused_timer_drafter_id && String(raw.paused_timer_drafter_id).trim()) ||
          (raw.paused_timer_drafter_name
            ? `name_${String(raw.paused_timer_drafter_name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_')}`
            : 'legacy');
        map[key] = {
          drafterId: raw.paused_timer_drafter_id || '',
          drafterName: raw.paused_timer_drafter_name || '',
          pausedAt: raw.timer_explicit_stop_at || new Date().toISOString(),
          task: raw.paused_timer_task,
          delegatedTaskId: raw.active_timer_delegated_task_id,
          elapsedSeconds: raw.paused_elapsed_seconds
        };
      }
      return map;
    };

    const localActiveMap = extractActiveMap(cleanJob);
    const localPausedMap = extractPausedMap(cleanJob);
    const localStops: Record<string, string> =
      cleanJob.timer_explicit_stops && typeof cleanJob.timer_explicit_stops === 'object'
        ? { ...cleanJob.timer_explicit_stops }
        : {};

    let cloudRawActiveKeys: string[] = [];
    let cloudRawPausedKeys: string[] = [];
    const mergedActiveMap: Record<string, any> = { ...localActiveMap };
    const mergedPausedMap: Record<string, any> = { ...localPausedMap };
    const mergedStops: Record<string, string> = { ...localStops };

    const docRef = doc(db, 'jobs', job.id);

    // CRITICAL CONCURRENT PRESERVATION (Comments, Time Logs, & Multi-Drafter Active/Paused Timers):
    // Read existing cloud doc before merging so two drafters working concurrently on the same job
    // never overwrite each other's running timers, paused timers, freshly logged sessions, or comments.
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Record<string, any>;

        // 1. Merge comments by ID
        const cloudComments = Array.isArray(existingData?.comments) ? existingData.comments : [];
        const localComments = Array.isArray(cleanJob.comments) ? cleanJob.comments : [];
        if (cloudComments.length > 0) {
          const mergedById = new Map<string, any>();
          for (const c of cloudComments) {
            if (c?.id && !isTestComment(c)) {
              mergedById.set(String(c.id), c);
            }
          }
          for (const c of localComments) {
            if (c?.id) {
              mergedById.set(String(c.id), c);
            }
          }
          const mergedList = Array.from(mergedById.values()).sort(
            (a, b) => new Date(a?.timestamp || 0).getTime() - new Date(b?.timestamp || 0).getTime()
          );
          if (mergedList.length > localComments.length) {
            cleanJob.comments = mergedList;
            fitJobDocumentWithinFirestoreLimit(cleanJob);
          }
        }

        // 2. Preserve very recent concurrent time logs saved by another drafter (within last 5 mins)
        const cloudLogs = Array.isArray(existingData?.time_logs) ? existingData.time_logs : [];
        const localLogs = Array.isArray(cleanJob.time_logs) ? cleanJob.time_logs : [];
        if (cloudLogs.length > 0) {
          const localLogIds = new Set(localLogs.map((l: any) => String(l?.id || '')));
          const fiveMinsAgo = Date.now() - 5 * 60 * 1000;
          const missingRecentCloudLogs = cloudLogs.filter((cl: any) => {
            if (!cl?.id) return false;
            const clId = String(cl.id);
            if (localLogIds.has(clId) || explicitlyRemovedLogIds.has(clId)) return false;
            const endMs = new Date(cl.endTime || cl.startTime || 0).getTime();
            return !Number.isNaN(endMs) && endMs >= fiveMinsAgo;
          });
          if (missingRecentCloudLogs.length > 0) {
            const combinedLogs = [...localLogs, ...missingRecentCloudLogs];
            const totalSec = combinedLogs.reduce((s: number, l: any) => s + (Number(l?.durationSeconds) || 0), 0);
            cleanJob.time_logs = combinedLogs;
            cleanJob.total_time_entries = combinedLogs.length;
            cleanJob.total_duration_minutes = Math.round(totalSec / 60);
            cleanJob.total_duration_hours = Number((totalSec / 3600).toFixed(2));
          }
        }

        // 3. Merge per-drafter explicit stop timestamps
        const cloudStops =
          existingData?.timer_explicit_stops && typeof existingData.timer_explicit_stops === 'object'
            ? existingData.timer_explicit_stops
            : {};
        for (const [k, iso] of Object.entries<any>(cloudStops)) {
          if (typeof iso !== 'string') continue;
          const prevMs = mergedStops[k] ? new Date(mergedStops[k]).getTime() : 0;
          const cloudMs = new Date(iso).getTime();
          if (!Number.isNaN(cloudMs) && cloudMs > prevMs) {
            mergedStops[k] = iso;
          }
        }

        // 4. Merge multi-drafter active_timers safely
        if (existingData?.active_timers && typeof existingData.active_timers === 'object') {
          cloudRawActiveKeys = Object.keys(existingData.active_timers);
        }
        const cloudActiveMap = extractActiveMap(existingData);
        for (const [k, cloudTimer] of Object.entries(cloudActiveMap)) {
          if (mergedActiveMap[k]) continue;
          const isExplicitlyCleared =
            explicitlyClearedKeys.has(k) ||
            explicitlyPausedKeys.has(k) ||
            (allowTimerClear && !hasScopedTimerMutation);
          if (isExplicitlyCleared) continue;

          const stopIso = mergedStops[k];
          const stopMs = stopIso ? new Date(stopIso).getTime() : NaN;
          const startMs = new Date(cloudTimer.startTime).getTime();
          if (!Number.isNaN(stopMs) && !Number.isNaN(startMs) && stopMs >= startMs - 1500) {
            continue;
          }
          mergedActiveMap[k] = cloudTimer;
        }

        // 5. Merge multi-drafter paused_timers safely
        if (existingData?.paused_timers && typeof existingData.paused_timers === 'object') {
          cloudRawPausedKeys = Object.keys(existingData.paused_timers);
        }
        const cloudPausedMap = extractPausedMap(existingData);
        for (const [k, cloudPaused] of Object.entries(cloudPausedMap)) {
          if (mergedActiveMap[k] || mergedPausedMap[k]) continue;
          const isExplicitlyRemoved =
            explicitlyClearedKeys.has(k) ||
            explicitlyResumedKeys.has(k) ||
            (allowTimerClear && !hasScopedTimerMutation);
          if (isExplicitlyRemoved) continue;
          mergedPausedMap[k] = cloudPaused;
        }
      }
    } catch (mergeErr) {
      console.warn('[Firestore] Concurrent merge pre-check notice for job:', job.job_number, mergeErr);
    }

    // Build Firestore-ready nested maps with deleteField() for explicitly removed keys
    // (required because setDoc(..., { merge: true }) deep-merges nested maps)
    const firestoreActiveTimers: Record<string, any> = { ...mergedActiveMap };
    for (const oldKey of cloudRawActiveKeys) {
      if (!(oldKey in mergedActiveMap)) {
        firestoreActiveTimers[oldKey] = deleteField();
      }
    }
    for (const clearedKey of explicitlyClearedKeys) {
      if (!(clearedKey in mergedActiveMap)) {
        firestoreActiveTimers[clearedKey] = deleteField();
      }
    }
    for (const pausedKey of explicitlyPausedKeys) {
      if (!(pausedKey in mergedActiveMap)) {
        firestoreActiveTimers[pausedKey] = deleteField();
      }
    }

    const firestorePausedTimers: Record<string, any> = { ...mergedPausedMap };
    for (const oldKey of cloudRawPausedKeys) {
      if (!(oldKey in mergedPausedMap)) {
        firestorePausedTimers[oldKey] = deleteField();
      }
    }
    for (const clearedKey of explicitlyClearedKeys) {
      if (!(clearedKey in mergedPausedMap)) {
        firestorePausedTimers[clearedKey] = deleteField();
      }
    }
    for (const resumedKey of explicitlyResumedKeys) {
      if (!(resumedKey in mergedPausedMap)) {
        firestorePausedTimers[resumedKey] = deleteField();
      }
    }

    if (Object.keys(firestoreActiveTimers).length > 0) {
      cleanJob.active_timers = firestoreActiveTimers;
    } else if (allowTimerClear || hasScopedTimerMutation) {
      cleanJob.active_timers = {};
    } else {
      delete cleanJob.active_timers;
    }

    if (Object.keys(firestorePausedTimers).length > 0) {
      cleanJob.paused_timers = firestorePausedTimers;
    } else if (allowTimerClear || hasScopedTimerMutation) {
      cleanJob.paused_timers = {};
    } else {
      delete cleanJob.paused_timers;
    }

    if (Object.keys(mergedStops).length > 0) {
      cleanJob.timer_explicit_stops = mergedStops;
    } else {
      delete cleanJob.timer_explicit_stops;
    }

    // Synchronize legacy single-timer scalar fields from the merged multi-drafter maps
    const activeValues = Object.values(mergedActiveMap);
    const pausedValues = Object.values(mergedPausedMap);
    const primaryActive = activeValues[0];
    const primaryPaused = pausedValues[0];

    if (primaryActive) {
      cleanJob.active_timer_start = primaryActive.startTime;
      cleanJob.active_timer_task = primaryActive.task || deleteField();
      cleanJob.active_timer_drafter_id = primaryActive.drafterId || deleteField();
      cleanJob.active_timer_drafter_name = primaryActive.drafterName || deleteField();
      cleanJob.active_timer_delegated_task_id = primaryActive.delegatedTaskId || deleteField();
      cleanJob.timer_explicit_stop_at = deleteField();
    } else if (allowTimerClear || hasScopedTimerMutation) {
      cleanJob.active_timer_start = deleteField();
      cleanJob.active_timer_task = deleteField();
      cleanJob.active_timer_drafter_id = deleteField();
      cleanJob.active_timer_drafter_name = deleteField();
      cleanJob.active_timer_delegated_task_id = deleteField();
      if (!cleanJob.timer_explicit_stop_at) {
        delete cleanJob.timer_explicit_stop_at;
      }
    } else {
      delete cleanJob.active_timer_start;
      delete cleanJob.active_timer_task;
      delete cleanJob.active_timer_drafter_id;
      delete cleanJob.active_timer_drafter_name;
      delete cleanJob.active_timer_delegated_task_id;
      if (!cleanJob.timer_explicit_stop_at) {
        delete cleanJob.timer_explicit_stop_at;
      }
    }

    if (primaryPaused) {
      cleanJob.paused_by_break = true;
      cleanJob.paused_timer_task = primaryPaused.task || deleteField();
      cleanJob.paused_timer_drafter_id = primaryPaused.drafterId || deleteField();
      cleanJob.paused_timer_drafter_name = primaryPaused.drafterName || deleteField();
      cleanJob.paused_elapsed_seconds =
        typeof primaryPaused.elapsedSeconds === 'number' ? primaryPaused.elapsedSeconds : deleteField();
    } else if (allowTimerClear || hasScopedTimerMutation || Boolean(primaryActive)) {
      cleanJob.paused_by_break = false;
      cleanJob.paused_timer_task = deleteField();
      cleanJob.paused_timer_drafter_id = deleteField();
      cleanJob.paused_timer_drafter_name = deleteField();
      cleanJob.paused_elapsed_seconds = deleteField();
    } else {
      delete cleanJob.paused_by_break;
      delete cleanJob.paused_timer_task;
      delete cleanJob.paused_timer_drafter_id;
      delete cleanJob.paused_timer_drafter_name;
      delete cleanJob.paused_elapsed_seconds;
    }

    let lastErr: unknown = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await setDoc(docRef, cleanJob, { merge: true });
        return true;
      } catch (err: any) {
        lastErr = err;

        if (isFirestoreDocSizeError(err)) {
          // Tier 1 size-safe fallback: strip ALL inline data: URLs across deliverables, tasks,
          // comments, version_snapshots, AND legacy snapshots.
          try {
            stripAllInlineDataUrlsFromJob(cleanJob);
            await setDoc(docRef, cleanJob, { merge: true });
            console.warn(`[Firestore] Saved job ${job.job_number} via full inline-blob strip fallback.`);
            return true;
          } catch (stripErr) {
            // Tier 2 fallback: also trim audit_logs & version_snapshots while preserving ALL
            // delegated_tasks, deliverables, comments, time_logs, and timer fields.
            try {
              console.warn(`[Firestore] Strip fallback still large for ${job.job_number}, applying compact write:`, stripErr);
              const compactJob: Record<string, any> = {
                ...cleanJob,
                version_snapshots: Array.isArray(cleanJob.version_snapshots) ? cleanJob.version_snapshots.slice(0, 5) : [],
                snapshots: Array.isArray(cleanJob.snapshots) ? cleanJob.snapshots.slice(0, 5) : [],
                audit_logs: Array.isArray(cleanJob.audit_logs) ? cleanJob.audit_logs.slice(0, 50) : []
              };
              await setDoc(docRef, compactJob, { merge: true });
              return true;
            } catch (compactErr) {
              // Tier 3 surgical fallback: overwrite the core operational fields (and drop bloated snapshots)
              // so task completion & cloud attachments ALWAYS save cleanly.
              console.warn(`[Firestore] Compact write still failed for ${job.job_number}, applying surgical updateDoc:`, compactErr);
              const surgicalPatch: Record<string, any> = {
                delegated_tasks: cleanJob.delegated_tasks || [],
                deliverables: cleanJob.deliverables || [],
                comments: cleanJob.comments || [],
                time_logs: cleanJob.time_logs || [],
                total_time_entries: cleanJob.total_time_entries ?? 0,
                total_duration_minutes: cleanJob.total_duration_minutes ?? 0,
                total_duration_hours: cleanJob.total_duration_hours ?? 0,
                audit_logs: Array.isArray(cleanJob.audit_logs) ? cleanJob.audit_logs.slice(0, 30) : [],
                version_snapshots: [],
                snapshots: deleteField()
              };
              if (cleanJob.active_timers !== undefined) surgicalPatch.active_timers = mergedActiveMap;
              if (cleanJob.paused_timers !== undefined) surgicalPatch.paused_timers = mergedPausedMap;
              if (cleanJob.timer_explicit_stops !== undefined) surgicalPatch.timer_explicit_stops = mergedStops;
              if (cleanJob.active_timer_start !== undefined) surgicalPatch.active_timer_start = cleanJob.active_timer_start;
              if (cleanJob.active_timer_task !== undefined) surgicalPatch.active_timer_task = cleanJob.active_timer_task;
              if (cleanJob.active_timer_drafter_id !== undefined) surgicalPatch.active_timer_drafter_id = cleanJob.active_timer_drafter_id;
              if (cleanJob.active_timer_drafter_name !== undefined) surgicalPatch.active_timer_drafter_name = cleanJob.active_timer_drafter_name;
              if (cleanJob.active_timer_delegated_task_id !== undefined) surgicalPatch.active_timer_delegated_task_id = cleanJob.active_timer_delegated_task_id;
              if (cleanJob.paused_by_break !== undefined) surgicalPatch.paused_by_break = cleanJob.paused_by_break;
              if (cleanJob.paused_timer_task !== undefined) surgicalPatch.paused_timer_task = cleanJob.paused_timer_task;
              if (cleanJob.paused_timer_drafter_id !== undefined) surgicalPatch.paused_timer_drafter_id = cleanJob.paused_timer_drafter_id;
              if (cleanJob.paused_timer_drafter_name !== undefined) surgicalPatch.paused_timer_drafter_name = cleanJob.paused_timer_drafter_name;
              if (cleanJob.paused_elapsed_seconds !== undefined) surgicalPatch.paused_elapsed_seconds = cleanJob.paused_elapsed_seconds;
              if (cleanJob.timer_explicit_stop_at !== undefined) surgicalPatch.timer_explicit_stop_at = cleanJob.timer_explicit_stop_at;
              await updateDoc(docRef, surgicalPatch);
              return true;
            }
          }
        }

        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
        }
      }
    }

    throw lastErr;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteJobFromFirestore(jobId: string): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'jobs', jobId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Permanently deletes an attachment or deliverable from a job in Firestore to reduce document size.
 */
export async function deleteFileFromJobInFirestore(
  jobId: string,
  options: {
    type: 'task_attachment' | 'deliverable';
    taskId?: string;
    fileId: string;
  }
): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    const jobDocRef = doc(db, 'jobs', jobId);
    const snap = await getDoc(jobDocRef);
    if (!snap.exists()) return;

    const currentJob = snap.data() as Job;

    if (options.type === 'task_attachment' && options.taskId) {
      let deletedUrl: string | undefined;
      const updatedTasks = (currentJob.delegated_tasks || []).map(task => {
        if (task.id === options.taskId) {
          const targetAtt = (task.attachments || []).find(att => att.id === options.fileId);
          if (targetAtt?.url) deletedUrl = targetAtt.url;
          return {
            ...task,
            attachments: (task.attachments || []).filter(att => att.id !== options.fileId)
          };
        }
        return task;
      });

      await updateDoc(jobDocRef, {
        delegated_tasks: updatedTasks
      });
      // Only delete underlying cloud blob if no remaining deliverable/attachment still references the same pointer
      if (deletedUrl && isCloudFileUrl(deletedUrl)) {
        const stillReferenced =
          (currentJob.deliverables || []).some(d => d.fileUrl === deletedUrl) ||
          updatedTasks.some(t => (t.attachments || []).some(a => a.url === deletedUrl));
        if (!stillReferenced) {
          await deleteCloudAttachment(deletedUrl);
        }
      }
      console.log(`[Firestore] Deleted attachment ${options.fileId} from task ${options.taskId} in job ${jobId}. Document size reduced.`);
    } else if (options.type === 'deliverable') {
      const targetDel = (currentJob.deliverables || []).find(del => del.id === options.fileId);
      const updatedDeliverables = (currentJob.deliverables || []).filter(del => del.id !== options.fileId);
      await updateDoc(jobDocRef, {
        deliverables: updatedDeliverables
      });
      if (targetDel?.fileUrl && isCloudFileUrl(targetDel.fileUrl)) {
        const stillReferenced =
          updatedDeliverables.some(d => d.fileUrl === targetDel.fileUrl) ||
          (currentJob.delegated_tasks || []).some(t => (t.attachments || []).some(a => a.url === targetDel.fileUrl));
        if (!stillReferenced) {
          await deleteCloudAttachment(targetDel.fileUrl);
        }
      }
      console.log(`[Firestore] Deleted deliverable ${options.fileId} from job ${jobId}. Document size reduced.`);
    }
  } catch (err) {
    console.error('[Firestore] Failed to delete file from Firestore:', err);
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Permanently deletes a delegated work item and all of its attached files/deliverables
 * from a job document in Firestore to minimize document payload size.
 */
export async function deleteDelegatedTaskFromFirestore(
  jobId: string,
  taskId: string
): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    const jobDocRef = doc(db, 'jobs', jobId);
    const snap = await getDoc(jobDocRef);
    if (!snap.exists()) return;

    const currentJob = snap.data() as Job;
    const taskToDelete = (currentJob.delegated_tasks || []).find(t => t.id === taskId);
    if (!taskToDelete) return;

    const taskTitle = taskToDelete.componentTitle;
    const deletedAttachmentIds = new Set((taskToDelete.attachments || []).map(a => a.id));
    const deletedAttachmentNames = new Set((taskToDelete.attachments || []).map(a => a.name.toLowerCase()));

    const updatedTasks = (currentJob.delegated_tasks || []).filter(t => t.id !== taskId);

    const updatedDeliverables = (currentJob.deliverables || []).filter(del => {
      if (Array.from(deletedAttachmentIds).some(attId => del.id === `deliv-att-${attId}` || del.id === attId)) {
        return false;
      }
      if (del.fileName && deletedAttachmentNames.has(del.fileName.toLowerCase())) {
        return false;
      }
      if (taskTitle && del.changeNotes && del.changeNotes.toLowerCase().includes(`"${taskTitle.toLowerCase()}"`)) {
        return false;
      }
      return true;
    });

    const updates: Record<string, any> = {
      delegated_tasks: updatedTasks,
      deliverables: updatedDeliverables
    };

    const existingTimers = currentJob.active_timers && typeof currentJob.active_timers === 'object'
      ? { ...currentJob.active_timers }
      : null;

    if (existingTimers) {
      let removedAny = false;
      for (const [k, t] of Object.entries(existingTimers)) {
        const matchesDeletedTask = Boolean(
          t && (
            t.delegatedTaskId === taskId ||
            (taskTitle && t.task && t.task.toLowerCase().includes(taskTitle.toLowerCase()))
          )
        );
        if (matchesDeletedTask) {
          delete existingTimers[k];
          removedAny = true;
        }
      }
      if (removedAny) {
        updates.active_timers = existingTimers;
        const primary = Object.values(existingTimers)[0];
        if (primary) {
          updates.active_timer_start = primary.startTime;
          updates.active_timer_task = primary.task || deleteField();
          updates.active_timer_drafter_id = primary.drafterId || deleteField();
          updates.active_timer_drafter_name = primary.drafterName || deleteField();
          updates.active_timer_delegated_task_id = primary.delegatedTaskId || deleteField();
        } else {
          updates.active_timer_start = deleteField();
          updates.active_timer_task = deleteField();
          updates.active_timer_drafter_id = deleteField();
          updates.active_timer_drafter_name = deleteField();
          updates.active_timer_delegated_task_id = deleteField();
        }
      }
    } else {
      const isTimerOnThisTask = Boolean(
        currentJob.active_timer_start && (
          currentJob.active_timer_delegated_task_id === taskId ||
          (taskTitle && currentJob.active_timer_task && currentJob.active_timer_task.toLowerCase().includes(taskTitle.toLowerCase()))
        )
      );

      if (isTimerOnThisTask) {
        updates.active_timer_start = deleteField();
        updates.active_timer_task = deleteField();
        updates.active_timer_drafter_id = deleteField();
        updates.active_timer_drafter_name = deleteField();
        updates.active_timer_delegated_task_id = deleteField();
      }
    }

    await updateDoc(jobDocRef, updates);
    console.log(`[Firestore] Deleted delegated task ${taskId} ("${taskTitle}") and all attachments from job ${jobId}. Document size reduced.`);
  } catch (err) {
    console.error('[Firestore] Failed to delete delegated task from Firestore:', err);
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function seedInitialJobsToFirestore(initialJobs: Job[]): Promise<void> {
  const path = 'jobs';
  try {
    const batch = writeBatch(db);
    for (const job of initialJobs) {
      const cleanJob = JSON.parse(JSON.stringify(job));
      batch.set(doc(db, 'jobs', job.id), cleanJob);
    }
    await batch.commit();
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('my_plan_store_os_initialized_v1', 'true');
      }
    } catch {}
    console.log(`[Firestore] Successfully seeded ${initialJobs.length} projects to cloud database.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ----------------------------------------------------
// STAFF SYNCHRONIZATION
// ----------------------------------------------------

function parseValidHourlyRate(rawRate: unknown): number | undefined {
  if (typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0) {
    return Math.round(rawRate * 100) / 100;
  }
  if (typeof rawRate === 'string' && rawRate.trim() !== '') {
    const parsed = Number(rawRate.trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return undefined;
}

function normalizeStaffDoc(rawData: Record<string, any>, docId: string): StaffUser {
  const { hourly_rate: legacyHourlyRate, ...restRaw } = rawData || {};
  const normalizedRate =
    parseValidHourlyRate(restRaw.hourlyRate) ?? parseValidHourlyRate(legacyHourlyRate);
  const rawUpdatedAt = restRaw.hourlyRateUpdatedAt;
  const normalizedRateUpdatedAt =
    typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0
      ? Math.floor(rawUpdatedAt)
      : undefined;

  return {
    ...(restRaw as StaffUser),
    id: docId,
    ...(normalizedRate !== undefined ? { hourlyRate: normalizedRate } : {}),
    ...(normalizedRateUpdatedAt !== undefined ? { hourlyRateUpdatedAt: normalizedRateUpdatedAt } : {})
  };
}

export function subscribeToStaff(
  onUpdate: (staff: StaffUser[], meta: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onSeedNeeded: () => void
): () => void {
  const path = 'staff';
  try {
    const unsub = onSnapshot(
      collection(db, path),
      (snapshot) => {
        const meta = {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites
        };
        if (snapshot.empty) {
          // Never trigger destructive seeding from an empty local cache snapshot
          if (!meta.fromCache) {
            onSeedNeeded();
          }
        } else {
          const staff: StaffUser[] = [];
          snapshot.forEach((docSnap) => {
            staff.push(normalizeStaffDoc(docSnap.data() as Record<string, any>, docSnap.id));
          });
          onUpdate(staff, meta);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function saveStaffToFirestore(
  staffUser: StaffUser,
  options?: { expectedHourlyRate?: number; rateChanged?: boolean }
): Promise<void> {
  const rawId = String(staffUser.id || '').trim();
  const safeDocId = /^[a-zA-Z0-9_\-#]+$/.test(rawId) && rawId.length <= 128
    ? rawId
    : `staff-${rawId.replace(/[^a-zA-Z0-9_\-#]/g, '-').replace(/-+/g, '-').slice(0, 80) || Date.now()}`;
  const path = `staff/${safeDocId}`;
  // Strip any stale legacy hourly_rate property and keep hourlyRate / hourly_rate synchronized as finite numbers
  const { hourly_rate: _discardLegacyRate, ...cleanUser } = staffUser as StaffUser & { hourly_rate?: unknown };
  const parsedRate = parseValidHourlyRate(cleanUser.hourlyRate);
  const docRef = doc(db, 'staff', safeDocId);

  // If the hourly rate is being updated, ensure hourlyRateUpdatedAt is strictly monotonic against server state
  let rateUpdatedAt =
    typeof cleanUser.hourlyRateUpdatedAt === 'number' &&
    Number.isFinite(cleanUser.hourlyRateUpdatedAt) &&
    cleanUser.hourlyRateUpdatedAt > 0
      ? Math.floor(cleanUser.hourlyRateUpdatedAt)
      : undefined;

  if (options?.rateChanged && parsedRate !== undefined) {
    try {
      const existingSnap = await getDocFromServer(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Record<string, any>;
        const serverTs =
          typeof existingData.hourlyRateUpdatedAt === 'number' && Number.isFinite(existingData.hourlyRateUpdatedAt)
            ? Math.floor(existingData.hourlyRateUpdatedAt)
            : 0;
        rateUpdatedAt = Math.max(Date.now(), rateUpdatedAt || 0, serverTs + 1);
      } else {
        rateUpdatedAt = Math.max(Date.now(), rateUpdatedAt || 0);
      }
    } catch {
      rateUpdatedAt = Math.max(Date.now(), rateUpdatedAt || 0);
    }
  }

  const payloadWithRate: Record<string, any> = {
    ...cleanUser,
    id: safeDocId,
    ...(parsedRate !== undefined ? { hourlyRate: parsedRate, hourly_rate: parsedRate } : {}),
    ...(rateUpdatedAt !== undefined ? { hourlyRateUpdatedAt: rateUpdatedAt } : {})
  };
  const sanitized = JSON.parse(JSON.stringify(payloadWithRate));
  const retryDelaysMs = [0, 400, 1100];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (retryDelaysMs[attempt] > 0) {
      await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
    }
    try {
      await setDoc(docRef, sanitized, { merge: true });
      if (options?.expectedHourlyRate !== undefined) {
        const verifySnap = await getDocFromServer(docRef);
        const verifiedStaff = verifySnap.exists()
          ? normalizeStaffDoc(verifySnap.data() as Record<string, any>, verifySnap.id)
          : null;
        if (!verifiedStaff || verifiedStaff.hourlyRate !== options.expectedHourlyRate) {
          throw new Error(
            `Server verification mismatch for ${safeDocId}: expected hourlyRate=${options.expectedHourlyRate}, got=${verifiedStaff?.hourlyRate}`
          );
        }
      }
      return;
    } catch (err) {
      lastError = err;
      console.warn(`[Firestore] Staff save attempt ${attempt + 1} failed for ${safeDocId}:`, err);
    }
  }

  handleFirestoreError(lastError, OperationType.WRITE, path);
}

export async function updateStaffFieldsInFirestore(
  staffId: string,
  fields: Record<string, any>,
  options?: { throwOnError?: boolean }
): Promise<void> {
  if (!db || !staffId) return;
  const rawId = String(staffId).trim();
  if (!/^[a-zA-Z0-9_\-#]+$/.test(rawId) || rawId.length > 128) return;
  const sanitized = JSON.parse(JSON.stringify(fields));
  try {
    await setDoc(doc(db, 'staff', rawId), sanitized, { merge: true });
  } catch (err) {
    console.warn(`[Firestore] Targeted staff field update failed for ${rawId}:`, err);
    if (options?.throwOnError) {
      throw err;
    }
  }
}

export async function seedStaffToFirestore(staffList: StaffUser[]): Promise<void> {
  const path = 'staff';
  try {
    // Safety guard: verify on the live server that the staff collection is genuinely empty before seeding
    const serverCheck = await getDocsFromServer(collection(db, path));
    if (!serverCheck.empty) {
      console.log(`[Firestore] Staff collection already has ${serverCheck.size} server docs. Skipping seed to preserve custom rates.`);
      return;
    }
    const nowMs = Date.now();
    const batch = writeBatch(db);
    for (const staff of staffList) {
      const rate = parseValidHourlyRate(staff.hourlyRate);
      const docPayload = JSON.parse(JSON.stringify({
        ...staff,
        ...(rate !== undefined ? { hourlyRate: rate, hourly_rate: rate, hourlyRateUpdatedAt: nowMs } : {})
      }));
      batch.set(doc(db, 'staff', staff.id), docPayload);
    }
    await batch.commit();
    console.log(`[Firestore] Successfully seeded ${staffList.length} staff users to cloud database.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteStaffFromFirestore(staffId: string): Promise<void> {
  const path = `staff/${staffId}`;
  try {
    await deleteDoc(doc(db, 'staff', staffId));
    console.log(`[Firestore] Deleted staff doc: ${staffId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateStaffPresenceInFirestore(
  staffId: string,
  isOnline: boolean,
  options?: { markLogin?: boolean }
): Promise<void> {
  if (!db || !staffId) return;
  try {
    const nowIso = new Date().toISOString();
    const payload: Record<string, any> = {
      isOnline,
      lastSeenAt: nowIso
    };
    if (options?.markLogin) {
      payload.lastLoginAt = nowIso;
    }
    await setDoc(doc(db, 'staff', staffId), payload, { merge: true });
  } catch (err) {
    console.warn('[Firestore] Presence update notice:', err);
  }
}

export async function purgeRemovedMockStaff(): Promise<void> {
  // No-op: never auto-delete staff documents from Firestore (prevents accidentally removing real drafters like James or Aaron).
}

// ----------------------------------------------------
// DISCUSSIONS / CHAT SYNCHRONIZATION
// ----------------------------------------------------

export function subscribeToChat(
  onUpdate: (messages: ChatMessage[]) => void
): () => void {
  const path = 'discussions';
  try {
    const unsub = onSnapshot(
      collection(db, path),
      (snapshot) => {
        const msgs: ChatMessage[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, any>;
          const rawTs = data.timestamp;
          const normalizedTs =
            rawTs && typeof rawTs === 'object' && typeof rawTs.toDate === 'function'
              ? rawTs.toDate().toISOString()
              : typeof rawTs === 'string' && rawTs
              ? rawTs
              : new Date(0).toISOString();

          msgs.push({
            ...(data as ChatMessage),
            id: docSnap.id,
            senderId: typeof data.senderId === 'string' ? data.senderId : '',
            senderName: typeof data.senderName === 'string' && data.senderName.trim() ? data.senderName : 'Team Member',
            text: typeof data.text === 'string' ? data.text : '',
            timestamp: normalizedTs,
            mentions: Array.isArray(data.mentions) ? data.mentions : undefined,
            referencedJobNumbers: Array.isArray(data.referencedJobNumbers) ? data.referencedJobNumbers : undefined,
            readByStaffIds: Array.isArray(data.readByStaffIds) ? data.readByStaffIds : [],
            hiddenByStaffIds: Array.isArray(data.hiddenByStaffIds) ? data.hiddenByStaffIds : [],
            isBroadcast: Boolean(data.isBroadcast),
            broadcastSubject: typeof data.broadcastSubject === 'string' && data.broadcastSubject.trim() ? data.broadcastSubject : undefined,
            attachments: Array.isArray(data.attachments) ? data.attachments : undefined
          });
        });
        msgs.sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());
        onUpdate(msgs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function saveChatMessageToFirestore(message: ChatMessage): Promise<boolean> {
  const path = `discussions/${message.id}`;
  // Strip all undefined fields so Firestore setDoc never rejects optional fields (mentions, replyToId, etc.)
  const sanitized = JSON.parse(
    JSON.stringify({
      ...message,
      readByStaffIds: Array.isArray(message.readByStaffIds) ? message.readByStaffIds : [],
      hiddenByStaffIds: Array.isArray(message.hiddenByStaffIds) ? message.hiddenByStaffIds : []
    })
  );

  const retryDelaysMs = [0, 400, 1100, 2200];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (retryDelaysMs[attempt] > 0) {
      await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
    }
    try {
      await setDoc(doc(db, 'discussions', message.id), sanitized, { merge: true });
      return true;
    } catch (err) {
      lastError = err;
      console.warn(`[Firestore] Chat save attempt ${attempt + 1} failed for ${message.id}:`, err);
    }
  }

  handleFirestoreError(lastError, OperationType.WRITE, path);
  return false;
}

export async function deleteChatMessageFromFirestore(messageId: string): Promise<void> {
  const path = `discussions/${messageId}`;
  try {
    await deleteDoc(doc(db, 'discussions', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteMultipleChatMessagesFromFirestore(messageIds: string[]): Promise<void> {
  // Permanently disabled to protect shared Studio Team Chat history:
  // Bulk clear/hide actions must ONLY update per-user hiddenByStaffIds, never delete shared messages.
  if (messageIds && messageIds.length > 0) {
    console.warn(`[Firestore] Blocked bulk delete of ${messageIds.length} chat messages to preserve shared history.`);
  }
}

export async function hideChatMessagesForStaffInFirestore(messageIds: string[], staffId: string): Promise<void> {
  if (!messageIds || messageIds.length === 0 || !staffId) return;
  // Firestore writeBatch supports up to 500 operations per batch
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < messageIds.length; i += CHUNK_SIZE) {
      const chunk = messageIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.set(
          doc(db, 'discussions', id),
          { hiddenByStaffIds: arrayUnion(staffId) },
          { merge: true }
        );
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('[Firestore] Notice while hiding chat messages for staff:', err);
  }
}

export async function unhideChatMessagesForStaffInFirestore(messageIds: string[], staffId: string): Promise<void> {
  if (!messageIds || messageIds.length === 0 || !staffId) return;
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < messageIds.length; i += CHUNK_SIZE) {
      const chunk = messageIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.set(
          doc(db, 'discussions', id),
          { hiddenByStaffIds: arrayRemove(staffId) },
          { merge: true }
        );
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('[Firestore] Notice while restoring hidden chat messages for staff:', err);
  }
}

export async function markChatMessagesAsReadInFirestore(messageIds: string[], staffId: string): Promise<void> {
  if (!messageIds || messageIds.length === 0 || !staffId) return;
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < messageIds.length; i += CHUNK_SIZE) {
      const chunk = messageIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.set(
          doc(db, 'discussions', id),
          { readByStaffIds: arrayUnion(staffId) },
          { merge: true }
        );
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('[Firestore] Notice while syncing message read states:', err);
  }
}

/**
 * Clean up unmistakable legacy dummy test records (e.g. Smiley McSmileypants, Chelsey O'Thompson,
 * Testing Dummy) while NEVER blocking or deleting real plan numbers (such as M26-300 / 300)
 * or real staff accounts.
 */
export async function purgeDummyDataFromFirestore(): Promise<void> {
  if (!db) return;
  try {

    // 2. Preserve and verify real staff users (core + all real accounts, plus auto-recover any
    // previously purged real drafter like James or Aaron whose real activity exists in Firestore)
    try {
      // Read existing staff docs once first; NEVER overwrite existing docs or seed defaults on transient read failures
      const existingStaffSnap = await getDocs(collection(db, 'staff')).catch(() => null);
      if (existingStaffSnap) {
        const existingDocs = existingStaffSnap.docs.map(d => normalizeStaffDoc(d.data() as Record<string, any>, d.id));

        for (const core of STAFF_USERS) {
          if (isStaffDeleted(core)) continue;
          const coreEmail = (core.email || '').toLowerCase().trim();
          const coreName = (core.name || '').toLowerCase().trim();
          const alreadyExists = existingDocs.some(s => {
            const sEmail = (s.email || '').toLowerCase().trim();
            const sName = (s.name || '').toLowerCase().trim();
            return (
              s.id === core.id ||
              (Boolean(coreEmail) && Boolean(sEmail) && sEmail === coreEmail) ||
              (Boolean(coreName) && sName === coreName)
            );
          });
          if (!alreadyExists) {
            const staffRef = doc(db, 'staff', core.id);
            const snap = await getDoc(staffRef).catch(() => null);
            if (snap && !snap.exists()) {
              await setDoc(staffRef, { ...core, hourly_rate: core.hourlyRate }, { merge: true }).catch(() => {});
            }
          }
        }

        // Recover James (or Aaron) ONLY if their staff doc was previously wiped by the legacy purge
        // AND they have real activity in time_cards, jobs (delegations/assignments/time_logs), or discussions.
        const recoveryTargets = ['james', 'aaron'];
        const missingTargets = recoveryTargets.filter(targetFirst =>
          !existingDocs.some(s => {
            const sName = (s.name || '').toLowerCase().trim();
            const sId = (s.id || '').toLowerCase().trim();
            const sEmail = (s.email || '').toLowerCase().trim();
            return (
              sName === targetFirst ||
              sName.startsWith(`${targetFirst} `) ||
              sId === `staff-${targetFirst}` ||
              sId.startsWith(`staff-${targetFirst}-`) ||
              sEmail.startsWith(`${targetFirst}@`)
            );
          })
        );

        if (missingTargets.length > 0) {
          const [timeCardsSnap, jobsActivitySnap, chatActivitySnap] = await Promise.all([
            getDocs(collection(db, 'time_cards')).catch(() => null),
            getDocs(collection(db, 'jobs')).catch(() => null),
            getDocs(collection(db, 'discussions')).catch(() => null)
          ]);

          for (const targetFirst of missingTargets) {
            let recoveredId = '';
            let recoveredName = '';
            let recoveredEmail = '';
            let recoveredRate = 75;
            let foundActivity = false;

            const isMatchingPerson = (rawName?: string, rawId?: string) => {
              const n = (rawName || '').toLowerCase().trim();
              const id = (rawId || '').toLowerCase().trim();
              return (
                n === targetFirst ||
                n.startsWith(`${targetFirst} `) ||
                id === `staff-${targetFirst}` ||
                id.startsWith(`staff-${targetFirst}-`)
              );
            };

            const adoptBetterName = (candidate?: string) => {
              const clean = (candidate || '').trim();
              if (!clean) return;
              if (!recoveredName || clean.length > recoveredName.length) {
                recoveredName = clean;
              }
            };

            const adoptValidId = (candidate?: string) => {
              const clean = (candidate || '').trim();
              if (!clean) return;
              if (/^[a-zA-Z0-9_\-#]+$/.test(clean) && clean.length <= 120) {
                if (!recoveredId || clean.startsWith('staff-')) {
                  recoveredId = clean;
                }
              }
            };

            if (timeCardsSnap) {
              timeCardsSnap.forEach(d => {
                const shift = d.data() as Record<string, any>;
                if (isMatchingPerson(shift.staffName, shift.staffId)) {
                  foundActivity = true;
                  adoptBetterName(shift.staffName);
                  adoptValidId(shift.staffId);
                  if (typeof shift.hourlyRate === 'number' && shift.hourlyRate > 0) {
                    recoveredRate = shift.hourlyRate;
                  }
                }
              });
            }

            if (jobsActivitySnap) {
              jobsActivitySnap.forEach(d => {
                const job = d.data() as Job;
                if (isTestJob(job)) return;

                if (job.assigned_drafter) {
                  job.assigned_drafter.split(',').forEach(part => {
                    if (isMatchingPerson(part)) {
                      foundActivity = true;
                      adoptBetterName(part);
                    }
                  });
                }

                (job.delegated_tasks || []).forEach(t => {
                  if (isTestDelegatedTask(t)) return;
                  if (isMatchingPerson(t.assignedTo)) {
                    foundActivity = true;
                    adoptBetterName(t.assignedTo);
                    if (t.assignedToEmail && t.assignedToEmail.includes('@') && !recoveredEmail) {
                      recoveredEmail = t.assignedToEmail.trim().toLowerCase();
                    }
                  }
                });

                (job.time_logs || []).forEach(tl => {
                  if (isMatchingPerson(tl.drafterName)) {
                    foundActivity = true;
                    adoptBetterName(tl.drafterName);
                  }
                });
              });
            }

            if (chatActivitySnap) {
              chatActivitySnap.forEach(d => {
                const msg = d.data() as Record<string, any>;
                if (isMatchingPerson(msg.senderName, msg.senderId)) {
                  foundActivity = true;
                  adoptBetterName(msg.senderName);
                  adoptValidId(msg.senderId);
                }
              });
            }

            if (foundActivity) {
              const displayCap = targetFirst.charAt(0).toUpperCase() + targetFirst.slice(1);
              const finalName = recoveredName || displayCap;
              const finalId = recoveredId || `staff-${targetFirst}`;
              const restoredProfile: StaffUser = {
                id: finalId,
                name: finalName,
                email: recoveredEmail || '',
                title: 'Architectural Drafter',
                role: 'drafter',
                department: 'Drafting',
                hourlyRate: recoveredRate,
                status: 'active',
                joinedDate: new Date().toISOString().split('T')[0],
                canAccessFinancials: false,
                canDelegate: false,
                canViewAllProjects: false,
                canManageStaff: false,
                canManageInvoices: false,
                canEditJobPhases: false,
                canManageRoadblocks: false,
                canAccessPayroll: false
              };
              removeDeletedStaffId({ id: finalId, email: restoredProfile.email });
              await setDoc(doc(db, 'staff', finalId), restoredProfile, { merge: true }).catch(() => {});
              console.log(`[Firestore] Auto-recovered staff profile from activity records: ${finalName} (${finalId})`);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[Firestore] Notice during staff verification:', err);
    }

    // 3. Scan jobs collection: delete all test jobs and remove test cards/deliverables from real jobs
    try {
      const jobsSnap = await getDocs(collection(db, 'jobs'));
      for (const d of jobsSnap.docs) {
        const j = d.data() as Job;
        if (isTestJob(j)) {
          await deleteDoc(doc(db, 'jobs', d.id));
          console.log(`[Firestore] Purged testing job doc: ${d.id} (${j.job_number || ''})`);
          continue;
        }

        let needsUpdate = false;
        const updates: Record<string, any> = {};

        // Clean out any testing delegated cards
        if (Array.isArray(j.delegated_tasks) && j.delegated_tasks.length > 0) {
          const originalLen = j.delegated_tasks.length;
          const cleanTasks = j.delegated_tasks.filter(dt => !isTestDelegatedTask(dt));
          if (cleanTasks.length !== originalLen) {
            updates.delegated_tasks = cleanTasks;
            needsUpdate = true;
            console.log(`[Firestore] Removed ${originalLen - cleanTasks.length} test cards from job: ${d.id}`);
          }
        }

        // Clean out testing deliverables/attachments
        if (Array.isArray(j.deliverables) && j.deliverables.length > 0) {
          const originalLen = j.deliverables.length;
          const cleanDeliverables = j.deliverables.filter(del => !isTestDeliverable(del));
          if (cleanDeliverables.length !== originalLen) {
            updates.deliverables = cleanDeliverables;
            needsUpdate = true;
            console.log(`[Firestore] Removed ${originalLen - cleanDeliverables.length} test deliverables from job: ${d.id}`);
          }
        }

        // Clean out testing comments
        if (Array.isArray(j.comments) && j.comments.length > 0) {
          const originalLen = j.comments.length;
          const cleanComments = j.comments.filter(c => !isTestComment(c));
          if (cleanComments.length !== originalLen) {
            updates.comments = cleanComments;
            needsUpdate = true;
          }
        }

        // Never stop active timers on real jobs during startup cleanup (test jobs are already deleted above)

        if (needsUpdate) {
          await updateDoc(doc(db, 'jobs', d.id), updates);
          console.log(`[Firestore] Cleaned and saved job doc: ${d.id}`);
        }
      }
    } catch (e) {
      console.warn('[Firestore] Notice during jobs purge:', e);
    }

    // 4. Scan dev_project_cards & clean ONLY explicit test notes (NEVER stop active running timers!)
    try {
      const devCardsSnap = await getDocs(collection(db, 'dev_project_cards'));
      for (const d of devCardsSnap.docs) {
        const card = d.data();
        const notes = (card.current_notes || card.currentNotes || '').toLowerCase();
        if (notes.includes('dsp testing')) {
          await updateDoc(doc(db, 'dev_project_cards', d.id), {
            current_notes: 'Stem separation & frequency DSP processing'
          });
        }
      }
    } catch (e) {
      console.warn('[Firestore] Notice during dev_project_cards cleanup:', e);
    }

    // 5. Scan dev_time_entries & delete any testing dev entries
    try {
      const devEntriesSnap = await getDocs(collection(db, 'dev_time_entries'));
      for (const d of devEntriesSnap.docs) {
        const entry = d.data();
        const text = (entry.notes || '').toLowerCase();
        if (
          text.includes('dsp testing') ||
          text.includes('test card') ||
          text.includes('testing dummy')
        ) {
          await deleteDoc(doc(db, 'dev_time_entries', d.id));
          console.log(`[Firestore] Purged test dev time entry: ${d.id}`);
        }
      }
    } catch (e) {
      console.warn('[Firestore] Notice during dev_time_entries cleanup:', e);
    }

    // 6. Scan discussions to purge ONLY explicit legacy dummy seed IDs
    // CRITICAL: NEVER delete real user-authored messages (msg-<timestamp>-...) based on text heuristics!
    try {
      const chatSnap = await getDocs(collection(db, 'discussions'));
      const batch = writeBatch(db);
      let purgeCount = 0;
      const legacySeedIds = new Set(['msg-1', 'msg-2', 'msg-3', 'msg-4', 'msg-5', 'msg-greg-resp']);
      chatSnap.forEach((d) => {
        const isExplicitLegacySeed =
          d.id.startsWith('msg-ethan-') ||
          d.id.startsWith('msg-jm-') ||
          d.id.startsWith('msg-dr-') ||
          legacySeedIds.has(d.id);

        if (isExplicitLegacySeed) {
          batch.delete(doc(db, 'discussions', d.id));
          purgeCount++;
        }
      });
      if (purgeCount > 0) {
        await batch.commit();
        console.log(`[Firestore] Purged ${purgeCount} legacy seed chat messages from discussions.`);
      }
    } catch (e) {
      console.warn('[Firestore] Notice during chat purge:', e);
    }
  } catch (err) {
    console.warn('[Firestore] General notice during dummy data cleanup:', err);
  }
}

// ----------------------------------------------------
// AUTHENTICATION & EMAIL VERIFICATION
// ----------------------------------------------------

export function subscribeToAuth(
  onUserChanged: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    onUserChanged(user);
  });
}

const PENDING_SIGNUP_NAME_PREFIX = 'mps_pending_signup_name_';

export function savePendingSignupName(email: string, fullName: string): void {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();
  if (!cleanEmail || !cleanName) return;
  try {
    sessionStorage.setItem(`${PENDING_SIGNUP_NAME_PREFIX}${cleanEmail}`, cleanName);
  } catch {
    // ignore
  }
}

export function getPendingSignupName(email: string): string | null {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    return sessionStorage.getItem(`${PENDING_SIGNUP_NAME_PREFIX}${cleanEmail}`);
  } catch {
    return null;
  }
}

export function clearPendingSignupName(email: string): void {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  try {
    sessionStorage.removeItem(`${PENDING_SIGNUP_NAME_PREFIX}${cleanEmail}`);
  } catch {
    // ignore
  }
}

export interface RegisterEmailResult {
  user: User;
  reactivated: boolean;
  needsVerification: boolean;
}

async function sendVerificationEmailSafe(user: User): Promise<void> {
  try {
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
      await sendEmailVerification(user, {
        url: window.location.origin,
        handleCodeInApp: false
      });
      return;
    }
  } catch (continueUrlErr) {
    // Fallback if current preview origin isn't allowlisted in Firebase Auth authorized domains
    console.warn('[Auth] Verification continue URL fallback:', continueUrlErr);
  }
  await sendEmailVerification(user);
}

export async function registerWithEmail(
  email: string,
  pass: string,
  fullName: string
): Promise<RegisterEmailResult> {
  const cleanEmail = email.trim();
  const cleanName = fullName.trim();
  if (cleanName) {
    savePendingSignupName(cleanEmail, cleanName);
  }
  // Mark active BEFORE calling Firebase Auth so onAuthStateChanged never treats this fresh sign-up as stale
  markAuthSessionActive('pending');
  try {
    await setPersistence(auth, browserSessionPersistence);
    const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
    const user = userCredential.user;
    markAuthSessionActive(user.uid);
    const safeUidPrefix = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || Date.now().toString(36);
    removeDeletedStaffId({ id: `staff-${safeUidPrefix}`, email: cleanEmail });

    // Set profile display name
    if (cleanName) {
      await updateProfile(user, { displayName: cleanName }).catch(() => {});
    }

    // Immediately provision the employee's Staff Directory record in Firestore at signup
    // so they appear in Staff Listings right away (even if they verify their email in another tab/device)
    await syncAuthToStaffUser(user, [], {
      isInitialSignup: true,
      fullNameOverride: cleanName
    }).catch((syncErr) => {
      console.warn('[Firestore] Initial signup staff profile sync notice:', syncErr);
    });

    // Send email verification link
    await sendVerificationEmailSafe(user);
    console.log('[Auth] Verification email sent to:', user.email);

    return { user, reactivated: false, needsVerification: true };
  } catch (err: any) {
    // If the email already exists in Firebase Auth (e.g. from staging after their staff profile was deleted),
    // automatically reactivate their account if the password matches, or guide them to a 1-click password reset!
    if (err?.code === 'auth/email-already-in-use') {
      if (cleanName) {
        savePendingSignupName(cleanEmail, cleanName);
      }
      try {
        await setPersistence(auth, browserSessionPersistence);
        const existingCred = await signInWithEmailAndPassword(auth, cleanEmail, pass);
        const existingUser = existingCred.user;
        markAuthSessionActive(existingUser.uid);
        const safeUidPrefix = existingUser.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || Date.now().toString(36);
        removeDeletedStaffId({ id: `staff-${safeUidPrefix}`, email: cleanEmail });

        if (cleanName && existingUser.displayName !== cleanName) {
          await updateProfile(existingUser, { displayName: cleanName }).catch(() => {});
        }

        // Immediately provision / restore their Staff Directory record in Firestore
        await syncAuthToStaffUser(existingUser, [], {
          isInitialSignup: !existingUser.emailVerified,
          fullNameOverride: cleanName
        }).catch((syncErr) => {
          console.warn('[Firestore] Reactivation staff profile sync notice:', syncErr);
        });

        if (!existingUser.emailVerified) {
          try {
            await sendVerificationEmailSafe(existingUser);
            console.log('[Auth] Sent fresh verification email for reactivated account:', existingUser.email);
          } catch (verifyErr) {
            console.warn('[Auth] Verification email notice for reactivated account:', verifyErr);
          }
          return { user: existingUser, reactivated: true, needsVerification: true };
        }

        return { user: existingUser, reactivated: true, needsVerification: false };
      } catch (signInErr: any) {
        clearAuthSessionMarker();
        const recoveryErr: any = new Error(
          'This email already has a saved login from an earlier or staging session. Reset your password to choose a new password and automatically re-create your staff profile.'
        );
        recoveryErr.code = 'auth/existing-account-needs-reset';
        recoveryErr.originalCode = signInErr?.code || 'auth/email-already-in-use';
        throw recoveryErr;
      }
    }

    clearAuthSessionMarker();
    throw err;
  }
}

export async function loginWithEmail(
  email: string,
  pass: string
): Promise<User> {
  // Mark active BEFORE calling Firebase Auth because onAuthStateChanged fires before the promise resolves
  markAuthSessionActive('pending');
  try {
    await setPersistence(auth, browserSessionPersistence);
    const userCredential = await signInWithEmailAndPassword(auth, email.trim(), pass);
    markAuthSessionActive(userCredential.user.uid);
    return userCredential.user;
  } catch (err) {
    clearAuthSessionMarker();
    throw err;
  }
}

export async function logoutUser(
  staffId?: string,
  options?: { skipPresenceUpdate?: boolean }
): Promise<void> {
  if (staffId && !options?.skipPresenceUpdate) {
    await updateStaffPresenceInFirestore(staffId, false).catch(() => {});
  }
  clearAuthSessionMarker();
  await signOut(auth);
}

/**
 * Broadcasts a remote sign-out signal to all other active sessions/devices for this staff member
 * (for example when clocking out from mobile after forgetting to clock out on desktop).
 */
export async function triggerRemoteLogoutInFirestore(
  staffId: string,
  originSessionId: string,
  reason: string = 'clock_out'
): Promise<string> {
  const nowIso = new Date().toISOString();
  if (!db || !staffId) return nowIso;
  try {
    await setDoc(
      doc(db, 'staff', staffId),
      {
        forceLogoutAt: nowIso,
        forceLogoutOriginSessionId: originSessionId,
        forceLogoutReason: reason
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[Firestore] Remote logout broadcast notice:', err);
  }
  return nowIso;
}

export async function resendVerificationEmail(): Promise<void> {
  if (auth.currentUser) {
    await sendVerificationEmailSafe(auth.currentUser);
    console.log('[Auth] Resent verification email to:', auth.currentUser.email);
  } else {
    throw new Error('No user is currently signed in.');
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function checkEmailVerified(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  if (auth.currentUser.emailVerified) {
    markAuthSessionActive(auth.currentUser.uid);
    // Proactively sync verified status + Staff Directory profile to Firestore right away
    await syncAuthToStaffUser(auth.currentUser, []).catch((err) => {
      console.warn('[Auth] Post-verification staff sync notice:', err);
    });
  }
  return auth.currentUser.emailVerified;
}

// Maps authenticated Firebase user to a StaffUser record in the OS and updates live presence
export async function syncAuthToStaffUser(
  user: User,
  existingStaffList: StaffUser[],
  options?: { isInitialSignup?: boolean; fullNameOverride?: string }
): Promise<StaffUser> {
  const userEmail = (user.email || '').toLowerCase().trim();
  const pendingName = options?.fullNameOverride?.trim() || getPendingSignupName(userEmail);
  const resolvedDisplayName = (pendingName || user.displayName || '').trim();
  const userName = resolvedDisplayName.toLowerCase();
  const isOwnerEmail = ROOT_OWNER_EMAILS.map(e => e.toLowerCase()).includes(userEmail);
  const isKyle = userEmail.includes('kyle') || userName.includes('kyle');
  const isJason = userEmail.includes('jason') || userName.includes('jason');
  const isDrew = userEmail.includes('drew') || userName.includes('drew');
  const isEthan = userEmail === 'ethanp.dwg@gmail.com' || userEmail.includes('ethan') || userName.includes('ethan');
  const nowIso = new Date().toISOString();
  const safeUidPrefix = (user.uid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || Date.now().toString(36);
  const directStaffId = `staff-${safeUidPrefix}`;
  const isInitialSignup = Boolean(options?.isInitialSignup);
  const isVerified = Boolean(user.emailVerified);

  // If the user provided a fresh name during reactivation/sign-up, sync it to Firebase Auth profile too
  if (pendingName && user.displayName !== pendingName) {
    await updateProfile(user, { displayName: pendingName }).catch(() => {});
  }

  let matched: StaffUser | undefined;
  let checkedFirestore = false;

  // 1. Check Firestore directly first: prioritize exact authUid or email match across ALL staff docs
  // so manually pre-created staff records link cleanly with zero duplicates!
  if (db) {
    try {
      let staffSnap;
      try {
        staffSnap = await getDocsFromServer(collection(db, 'staff'));
      } catch {
        staffSnap = await getDocs(collection(db, 'staff'));
      }
      let uidMatch: StaffUser | undefined;
      let emailMatch: StaffUser | undefined;
      let directIdMatch: StaffUser | undefined;
      let roleFallbackMatch: StaffUser | undefined;
      let unlinkedNameMatch: StaffUser | undefined;

      staffSnap.forEach((d) => {
        const s = normalizeStaffDoc(d.data() as Record<string, any>, d.id);
        const sEmail = (s.email || '').toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();

        if (!uidMatch && s.authUid && s.authUid === user.uid) {
          uidMatch = s;
        }
        if (!emailMatch && userEmail && sEmail === userEmail) {
          emailMatch = s;
        }
        if (!directIdMatch && d.id === directStaffId) {
          directIdMatch = s;
        }
        if (!roleFallbackMatch) {
          if (isOwnerEmail && (sName.includes('greg hyatt') || (s.role === 'admin' && s.canManageStaff === true))) {
            roleFallbackMatch = s;
          } else if (isKyle && (sName.includes('kyle') || s.id === 'staff-kyle')) {
            roleFallbackMatch = s;
          } else if (isJason && (sName.includes('jason') || s.id === 'staff-jason')) {
            roleFallbackMatch = s;
          } else if (isDrew && (sName.includes('drew') || s.id === 'staff-drew')) {
            roleFallbackMatch = s;
          } else if (isEthan && (sName.includes('ethan') || s.id === 'staff-ethan')) {
            roleFallbackMatch = s;
          }
        }
        // Safely link an unlinked/recovered staff profile whose email is empty when name matches closely
        if (!unlinkedNameMatch && !s.authUid && !sEmail && userName && sName) {
          const sFirst = sName.split(/\s+/)[0];
          const uFirst = userName.split(/\s+/)[0];
          if (sName === userName || (sFirst.length >= 3 && sFirst === uFirst && (sName === sFirst || userName === uFirst))) {
            unlinkedNameMatch = s;
          }
        }
      });

      matched = uidMatch || emailMatch || directIdMatch || roleFallbackMatch || unlinkedNameMatch;
      checkedFirestore = true;
    } catch (err) {
      console.warn('[Firestore] Error looking up staff for auth user:', err);
    }
  }

  // 2. Fall back to in-memory staff list only if Firestore lookup was unavailable
  if (!matched && !checkedFirestore) {
    matched = existingStaffList.find(s => s.authUid === user.uid) ||
              existingStaffList.find(s => (s.email || '').toLowerCase().trim() === userEmail);

    if (!matched && isOwnerEmail) {
      matched = existingStaffList.find(s => s.name.toLowerCase().includes('greg hyatt')) ||
                existingStaffList.find(s => s.role === 'admin' && s.canManageStaff === true);
    }
    if (!matched && isKyle) {
      matched = existingStaffList.find(s => s.name.toLowerCase().includes('kyle') || s.id === 'staff-kyle');
    }
    if (!matched && isJason) {
      matched = existingStaffList.find(s => s.name.toLowerCase().includes('jason') || s.id === 'staff-jason');
    }
    if (!matched && isDrew) {
      matched = existingStaffList.find(s => s.name.toLowerCase().includes('drew') || s.id === 'staff-drew');
    }
    if (!matched && isEthan) {
      matched = existingStaffList.find(s => s.name.toLowerCase().includes('ethan') || s.id === 'staff-ethan');
    }
  }

  if (matched) {
    // Ensure a real signed-in account is never locally marked deleted
    removeDeletedStaffId({ id: matched.id, email: userEmail });
    if (isVerified) {
      clearPendingSignupName(userEmail);
    }

    const presenceFields = isInitialSignup && !isVerified
      ? {
          authUid: user.uid,
          emailVerified: false,
          isOnline: Boolean(matched.isOnline),
          lastSeenAt: matched.lastSeenAt || nowIso
        }
      : {
          authUid: user.uid,
          emailVerified: isVerified,
          isOnline: true,
          lastSeenAt: nowIso,
          lastLoginAt: nowIso
        };

    // If user is owner, ensure superadmin privileges without overwriting customized fields like hourlyRate
    if (isOwnerEmail) {
      const ownerPatch: Record<string, any> = {
        email: userEmail,
        role: 'admin',
        title: matched.title || 'Owner & Principal Architect',
        status: 'active',
        canAccessFinancials: true,
        canDelegate: true,
        canViewAllProjects: true,
        canManageStaff: true,
        canManageInvoices: true,
        canEditJobPhases: true,
        canManageRoadblocks: true,
        canAccessPayroll: true,
        ...presenceFields
      };
      await updateStaffFieldsInFirestore(matched.id, ownerPatch);
      return { ...matched, ...ownerPatch };
    }
    // If user is Kyle, ensure Lead PM capabilities are preserved without overwriting customized fields like hourlyRate
    if (isKyle) {
      const kylePatch: Record<string, any> = {
        email: matched.email || userEmail,
        name: matched.name || resolvedDisplayName || 'Kyle Edmonson',
        title: matched.title || 'Lead Project Manager & Senior Drafter',
        role: matched.role || 'drafter_lead',
        status: 'active',
        canAccessFinancials: matched.canAccessFinancials !== undefined ? matched.canAccessFinancials : true,
        canDelegate: matched.canDelegate !== undefined ? matched.canDelegate : true,
        canViewAllProjects: matched.canViewAllProjects !== undefined ? matched.canViewAllProjects : true,
        canManageStaff: matched.canManageStaff !== undefined ? matched.canManageStaff : true,
        canManageInvoices: matched.canManageInvoices !== undefined ? matched.canManageInvoices : true,
        canEditJobPhases: matched.canEditJobPhases !== undefined ? matched.canEditJobPhases : true,
        canManageRoadblocks: matched.canManageRoadblocks !== undefined ? matched.canManageRoadblocks : true,
        ...presenceFields
      };
      await updateStaffFieldsInFirestore(matched.id, kylePatch);
      return { ...matched, ...kylePatch };
    }
    // For Ethan, Drew, Jason, and all other staff: preserve capabilities & hourlyRate, update live presence only
    const matchedPatch: Record<string, any> = {
      name: matched.name || pendingName || resolvedDisplayName || user.email?.split('@')[0] || 'Staff Member',
      email: matched.email || userEmail,
      status: 'active',
      canViewAllProjects: typeof matched.canViewAllProjects === 'boolean'
        ? matched.canViewAllProjects
        : (isJason || isDrew || isEthan),
      ...presenceFields
    };
    await updateStaffFieldsInFirestore(matched.id, matchedPatch);
    return { ...matched, ...matchedPatch };
  }

  // Create fresh active staff profile for new or re-registering user immediately
  const newStaffId = isOwnerEmail
    ? 'staff-greg'
    : isKyle
    ? 'staff-kyle'
    : isJason
    ? 'staff-jason'
    : isDrew
    ? 'staff-drew'
    : isEthan
    ? 'staff-ethan'
    : directStaffId;

  const newStaff: StaffUser = {
    id: newStaffId,
    authUid: user.uid,
    emailVerified: isVerified,
    name: resolvedDisplayName || (isOwnerEmail ? 'Greg Hyatt' : isKyle ? 'Kyle Edmonson' : isJason ? 'Jason Barnett' : isDrew ? 'Drew Lupkey' : isEthan ? 'Ethan Pierce' : user.email?.split('@')[0] || 'Staff Member'),
    email: userEmail,
    title: isOwnerEmail ? 'Owner & Principal Architect' : isKyle ? 'Lead Project Manager & Senior Drafter' : isJason ? 'Project Manager & Operations' : isDrew ? 'Admin & Billing Specialist' : isEthan ? 'Junior Drafter & CAD Specialist' : 'Architectural Drafter',
    role: isOwnerEmail || isJason || isDrew ? 'admin' : isKyle ? 'drafter_lead' : 'drafter',
    department: isOwnerEmail ? 'Architecture' : isKyle ? 'Management' : isJason ? 'Operations' : isDrew ? 'Finance' : 'Drafting',
    hourlyRate: isOwnerEmail ? 150 : isJason ? 120 : isKyle ? 110 : isDrew ? 90 : 75,
    hourlyRateUpdatedAt: Date.now(),
    status: 'active',
    joinedDate: new Date().toISOString().split('T')[0],
    canAccessFinancials: isOwnerEmail || isKyle || isJason || isDrew || isEthan,
    canDelegate: isOwnerEmail || isKyle || isJason,
    canViewAllProjects: isOwnerEmail || isKyle || isJason || isDrew || isEthan,
    canManageStaff: isOwnerEmail || isKyle || isJason,
    canManageInvoices: isOwnerEmail || isKyle || isJason || isDrew || isEthan,
    canEditJobPhases: isOwnerEmail || isKyle || isJason,
    canManageRoadblocks: isOwnerEmail || isKyle || isJason,
    isOnline: !isInitialSignup || isVerified,
    lastSeenAt: nowIso,
    ...((!isInitialSignup || isVerified) ? { lastLoginAt: nowIso } : {})
  };

  removeDeletedStaffId({ id: newStaff.id, email: newStaff.email });
  if (isVerified) {
    clearPendingSignupName(userEmail);
  }
  // Only persist a brand-new default profile if we verified on Firestore that this doc does not already exist
  if (checkedFirestore && db) {
    try {
      const existingCheck = await getDocFromServer(doc(db, 'staff', newStaff.id));
      if (existingCheck.exists()) {
        const existingStaff = normalizeStaffDoc(existingCheck.data() as Record<string, any>, existingCheck.id);
        await updateStaffFieldsInFirestore(existingStaff.id, {
          authUid: user.uid,
          emailVerified: isVerified,
          isOnline: !isInitialSignup || isVerified,
          lastSeenAt: nowIso,
          ...((!isInitialSignup || isVerified) ? { lastLoginAt: nowIso } : {})
        });
        return {
          ...existingStaff,
          authUid: user.uid,
          emailVerified: isVerified,
          isOnline: !isInitialSignup || isVerified,
          lastSeenAt: nowIso
        };
      }
    } catch (err) {
      console.warn('[Firestore] Could not verify non-existence before creating new staff doc; skipping default write:', err);
      return newStaff;
    }
    await saveStaffToFirestore(newStaff);
  }
  return newStaff;
}

// -------------------------------------------------------------
// Greg Hyatt Dev Project Time Entries & Cards (Firestore Sync)
// -------------------------------------------------------------

export function subscribeToDevTimeEntries(callback: (entries: GregDevTimeEntry[]) => void): () => void {
  if (!db) {
    return () => {};
  }
  try {
    const q = query(collection(db, 'dev_time_entries'), orderBy('created_at', 'desc'), limit(200));
    return onSnapshot(q, (snapshot) => {
      const items: GregDevTimeEntry[] = [];
      snapshot.forEach((doc) => {
        const d = doc.data();
        items.push({
          id: doc.id,
          staffId: d.staff_id || d.staffId || 'staff-greg',
          staffName: d.staff_name || d.staffName || 'Greg Hyatt',
          projectType: d.project_type || d.projectType || 'MPS OS Dev',
          date: d.date || new Date().toISOString().split('T')[0],
          startTime: d.start_time || d.startTime || new Date().toISOString(),
          endTime: d.end_time || d.endTime || new Date().toISOString(),
          durationSeconds: d.duration_seconds || d.durationSeconds || 0,
          notes: d.notes || '',
          hourlyRate: parseValidHourlyRate(d.hourly_rate) ?? parseValidHourlyRate(d.hourlyRate) ?? 150,
          billableAmount: typeof d.billable_amount === 'number' ? d.billable_amount : (typeof d.billableAmount === 'number' ? d.billableAmount : 0),
          shiftId: d.shift_id || d.shiftId,
          createdAt: d.created_at || d.createdAt || new Date().toISOString()
        });
      });
      callback(items);
    }, (err) => {
      console.warn('[Firestore] dev_time_entries subscription error:', err);
    });
  } catch (err) {
    console.warn('[Firestore] failed to subscribe to dev_time_entries:', err);
    return () => {};
  }
}

export async function saveDevTimeEntryToFirestore(entry: GregDevTimeEntry): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, 'dev_time_entries', entry.id);
    await setDoc(docRef, {
      id: entry.id,
      staff_id: entry.staffId,
      staff_name: entry.staffName,
      project_type: entry.projectType,
      date: entry.date,
      start_time: entry.startTime,
      end_time: entry.endTime,
      duration_seconds: entry.durationSeconds,
      notes: entry.notes || '',
      hourly_rate: entry.hourlyRate,
      billable_amount: entry.billableAmount,
      shift_id: entry.shiftId || '',
      created_at: entry.createdAt
    }, { merge: true });
  } catch (err) {
    console.warn('[Firestore] error saving dev time entry:', err);
  }
}

export async function deleteDevTimeEntryFromFirestore(entryId: string): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, 'dev_time_entries', entryId);
    await deleteDoc(docRef);
  } catch (err) {
    console.warn('[Firestore] error deleting dev time entry:', err);
  }
}

export function subscribeToDevProjectCards(callback: (cards: GregDevProjectCard[]) => void): () => void {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'dev_project_cards');
    return onSnapshot(colRef, (snapshot) => {
      const items: GregDevProjectCard[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        // Prefer canonical snake_case fields; only fall back to legacy camelCase when snake_case is undefined
        const rawStart = d.active_timer_start !== undefined ? d.active_timer_start : d.activeTimerStart;
        const rawIsActive = d.is_active !== undefined ? d.is_active : d.isActive;
        const rawIsPaused = d.is_paused_by_break !== undefined ? d.is_paused_by_break : d.isPausedByBreak;
        items.push({
          id: docSnap.id,
          projectType: d.project_type || d.projectType || 'Other Dev',
          colorTheme: d.color_theme || d.colorTheme || 'indigo',
          isActive: Boolean(rawIsActive),
          isPausedByBreak: Boolean(rawIsPaused),
          activeTimerStart: rawStart ? String(rawStart) : undefined,
          todaySeconds: Number(d.today_seconds ?? d.todaySeconds ?? 0) || 0,
          totalSeconds: Number(d.total_seconds ?? d.totalSeconds ?? 0) || 0,
          currentNotes: typeof (d.current_notes ?? d.currentNotes) === 'string' ? (d.current_notes ?? d.currentNotes) : '',
          lastStartedAt: (d.last_started_at ?? d.lastStartedAt) || undefined,
          lastStoppedAt: (d.last_stopped_at ?? d.lastStoppedAt) || undefined,
          explicitStopAt: (d.explicit_stop_at ?? d.explicitStopAt) || undefined,
          stoppedReason: (d.stopped_reason ?? d.stoppedReason) || undefined
        });
      });
      if (items.length > 0) {
        callback(items);
      }
    }, (err) => {
      console.warn('[Firestore] dev_project_cards subscription error:', err);
    });
  } catch (err) {
    console.warn('[Firestore] failed to subscribe to dev_project_cards:', err);
    return () => {};
  }
}

function buildSanitizedDevCardPayload(card: GregDevProjectCard): Record<string, any> {
  const active = Boolean(card.isActive && card.activeTimerStart);
  return {
    id: card.id,
    project_type: card.projectType || 'Other Dev',
    color_theme: card.colorTheme || 'indigo',
    is_active: active,
    is_paused_by_break: Boolean(card.isPausedByBreak),
    active_timer_start: active && card.activeTimerStart ? String(card.activeTimerStart) : null,
    today_seconds: typeof card.todaySeconds === 'number' && !isNaN(card.todaySeconds) ? card.todaySeconds : 0,
    total_seconds: typeof card.totalSeconds === 'number' && !isNaN(card.totalSeconds) ? card.totalSeconds : 0,
    current_notes: typeof card.currentNotes === 'string' ? card.currentNotes : '',
    last_started_at: card.lastStartedAt ? String(card.lastStartedAt) : null,
    last_stopped_at: active ? null : (card.lastStoppedAt ? String(card.lastStoppedAt) : null),
    explicit_stop_at: active ? null : (card.explicitStopAt ? String(card.explicitStopAt) : null),
    stopped_reason: active ? null : (card.stoppedReason || null),
    timer_updated_at: new Date().toISOString(),
    origin_session_id: getDeviceSessionId(),
    // Clear any legacy camelCase ghost fields so snake_case is the sole source of truth
    isActive: deleteField(),
    isPausedByBreak: deleteField(),
    activeTimerStart: deleteField()
  };
}

/**
 * Saves a single dev project card document cleanly without touching any other card's running timer.
 * Retries up to 4 times with exponential backoff on transient errors so timer start/stop writes never silently drop.
 */
export async function saveSingleDevProjectCardToFirestore(card: GregDevProjectCard): Promise<boolean> {
  if (!db || !card?.id) return false;
  const docRef = doc(db, 'dev_project_cards', card.id);
  const payload = buildSanitizedDevCardPayload(card);
  const backoffDelays = [0, 450, 1200, 2500];

  for (let attempt = 0; attempt < backoffDelays.length; attempt++) {
    if (backoffDelays[attempt] > 0) {
      await new Promise(resolve => setTimeout(resolve, backoffDelays[attempt]));
    }
    try {
      await setDoc(docRef, payload, { merge: true });
      return true;
    } catch (err) {
      if (attempt < backoffDelays.length - 1) {
        console.warn(`[Firestore] Retrying single dev project card save (attempt ${attempt + 1}):`, card.id, err);
      } else {
        console.error('[Firestore] error saving single dev project card after retries:', card.id, err);
      }
    }
  }
  return false;
}

/**
 * Updates ONLY the notes text of a dev project card — NEVER touches is_active or active_timer_start,
 * preventing blur/debounce races from ever stopping a running timer.
 */
export async function updateDevCardNotesInFirestore(cardId: string, notes: string): Promise<void> {
  if (!db || !cardId) return;
  try {
    const docRef = doc(db, 'dev_project_cards', cardId);
    await setDoc(
      docRef,
      {
        id: cardId,
        current_notes: typeof notes === 'string' ? notes : ''
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[Firestore] error saving dev card notes:', cardId, err);
  }
}

export async function saveDevProjectCardsToFirestore(cards: GregDevProjectCard[]): Promise<void> {
  if (!db || !Array.isArray(cards) || cards.length === 0) return;
  try {
    await Promise.all(
      cards
        .filter(card => Boolean(card?.id))
        .map(card => saveSingleDevProjectCardToFirestore(card))
    );
  } catch (err) {
    console.error('[Firestore] error saving dev project cards:', err);
  }
}

export async function deleteDevProjectCardFromFirestore(cardId: string): Promise<void> {
  if (!db) return;
  const path = `dev_project_cards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'dev_project_cards', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Payroll Entries Sync & Persistence
// ---------------------------------------------------------------------------

export function subscribeToPayrollEntries(
  callback: (entries: PayrollEntry[]) => void,
  onEmptyOrErrorFallback?: () => void
): () => void {
  if (!db) {
    onEmptyOrErrorFallback?.();
    return () => {};
  }
  try {
    const colRef = collection(db, 'payroll_entries');
    return onSnapshot(colRef, (snapshot) => {
      if (snapshot.empty) {
        onEmptyOrErrorFallback?.();
        return;
      }
      const entries: PayrollEntry[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        entries.push({
          id: d.id,
          employeeId: data.employee_id || data.employeeId || '',
          employeeName: data.employee_name || data.employeeName || '',
          employeeEmail: data.employee_email || data.employeeEmail || '',
          employeeTitle: data.employee_title || data.employeeTitle || '',
          periodStart: data.period_start || data.periodStart || '',
          periodEnd: data.period_end || data.periodEnd || '',
          paymentDate: data.payment_date || data.paymentDate || '',
          amount: typeof data.amount === 'number' ? data.amount : parseFloat(data.amount || '0'),
          checkNumber: String(data.check_number || data.checkNumber || ''),
          notes: data.notes || '',
          createdAt: data.created_at || data.createdAt || new Date().toISOString(),
          recordedBy: data.recorded_by || data.recordedBy || '',
          recordedById: data.recorded_by_id || data.recordedById || ''
        });
      });
      // Sort newest payment date or created date first
      entries.sort((a, b) => new Date(b.paymentDate || b.createdAt).getTime() - new Date(a.paymentDate || a.createdAt).getTime());
      callback(entries);
    }, (err) => {
      console.warn('[Firestore] payroll_entries subscription warning:', err);
      onEmptyOrErrorFallback?.();
    });
  } catch (err) {
    console.warn('[Firestore] failed to subscribe to payroll_entries:', err);
    onEmptyOrErrorFallback?.();
    return () => {};
  }
}

export async function savePayrollEntryToFirestore(entry: PayrollEntry): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, 'payroll_entries', entry.id);
    await setDoc(docRef, {
      id: entry.id,
      employee_id: entry.employeeId,
      employee_name: entry.employeeName,
      employee_email: entry.employeeEmail || '',
      employee_title: entry.employeeTitle || '',
      period_start: entry.periodStart,
      period_end: entry.periodEnd,
      payment_date: entry.paymentDate,
      amount: entry.amount,
      check_number: entry.checkNumber,
      notes: entry.notes || '',
      created_at: entry.createdAt,
      recorded_by: entry.recordedBy || '',
      recorded_by_id: entry.recordedById || ''
    });
  } catch (err) {
    console.warn('[Firestore] error saving payroll entry to Firestore:', err);
  }
}

export async function deletePayrollEntryFromFirestore(entryId: string): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, 'payroll_entries', entryId);
    await deleteDoc(docRef);
  } catch (err) {
    console.warn('[Firestore] error deleting payroll entry from Firestore:', err);
  }
}

export async function seedInitialPayrollEntries(entries: PayrollEntry[]): Promise<void> {
  if (!db) return;
  try {
    for (const entry of entries) {
      const docRef = doc(db, 'payroll_entries', entry.id);
      await setDoc(docRef, {
        id: entry.id,
        employee_id: entry.employeeId,
        employee_name: entry.employeeName,
        employee_email: entry.employeeEmail || '',
        employee_title: entry.employeeTitle || '',
        period_start: entry.periodStart,
        period_end: entry.periodEnd,
        payment_date: entry.paymentDate,
        amount: entry.amount,
        check_number: entry.checkNumber,
        notes: entry.notes || '',
        created_at: entry.createdAt,
        recorded_by: entry.recordedBy || '',
        recorded_by_id: entry.recordedById || ''
      }, { merge: true });
    }
  } catch (err) {
    console.warn('[Firestore] error seeding payroll entries:', err);
  }
}

// ---------------------------------------------------------------------------
// Employee Shift Time Cards (Clock-In, Break, Clock-Out Real-Time Cloud Sync)
// ---------------------------------------------------------------------------

export function subscribeToTimeCards(
  onUpdate: (shifts: TimeCardShift[]) => void,
  onEmptyFallback?: () => void
): () => void {
  const path = 'time_cards';
  if (!db) {
    onEmptyFallback?.();
    return () => {};
  }
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        if (snapshot.empty) {
          onEmptyFallback?.();
          return;
        }
        const loaded: TimeCardShift[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as TimeCardShift;
          loaded.push({
            id: docSnap.id,
            staffId: d.staffId || '',
            staffName: d.staffName || '',
            date: d.date || '',
            clockInTime: d.clockInTime || '',
            clockOutTime: d.clockOutTime || undefined,
            status: d.status || 'clocked_out',
            breaks: Array.isArray(d.breaks) ? d.breaks : [],
            totalWorkSeconds: typeof d.totalWorkSeconds === 'number' ? d.totalWorkSeconds : 0,
            totalBreakSeconds: typeof d.totalBreakSeconds === 'number' ? d.totalBreakSeconds : 0,
            notes: d.notes || '',
            pausedProjectJobIds: Array.isArray(d.pausedProjectJobIds) ? d.pausedProjectJobIds : [],
            missedClockOut: Boolean(d.missedClockOut)
          });
        });

        const { shifts: reconciled } = sanitizeAndReconcileTimeCards(loaded);
        reconciled.sort((a, b) => {
          const timeA = a.clockInTime ? new Date(a.clockInTime).getTime() : 0;
          const timeB = b.clockInTime ? new Date(b.clockInTime).getTime() : 0;
          return timeB - timeA;
        });
        onUpdate(reconciled);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function saveTimeCardToFirestore(shift: TimeCardShift): Promise<void> {
  if (!db || !shift?.id) return;
  const path = `time_cards/${shift.id}`;
  try {
    const cleanShift: Record<string, any> = JSON.parse(JSON.stringify(shift));
    if (shift.status === 'clocked_in' || shift.status === 'on_break' || !shift.clockOutTime) {
      cleanShift.clockOutTime = deleteField();
    }
    if (shift.totalWorkSeconds === undefined) {
      cleanShift.totalWorkSeconds = 0;
    }
    if (shift.totalBreakSeconds === undefined) {
      cleanShift.totalBreakSeconds = 0;
    }
    if (!Array.isArray(cleanShift.breaks)) {
      cleanShift.breaks = [];
    }
    await setDoc(doc(db, 'time_cards', shift.id), cleanShift, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteTimeCardFromFirestore(shiftId: string): Promise<void> {
  if (!db || !shiftId) return;
  const path = `time_cards/${shiftId}`;
  try {
    await deleteDoc(doc(db, 'time_cards', shiftId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedTimeCardsToFirestore(shifts: TimeCardShift[]): Promise<void> {
  if (!db || !shifts || shifts.length === 0) return;
  const path = 'time_cards';
  try {
    const batch = writeBatch(db);
    for (const shift of shifts) {
      if (!shift?.id) continue;
      const cleanShift: Record<string, any> = JSON.parse(JSON.stringify(shift));
      if (shift.status === 'clocked_in' || shift.status === 'on_break' || !shift.clockOutTime) {
        delete cleanShift.clockOutTime;
      }
      batch.set(doc(db, 'time_cards', shift.id), cleanShift, { merge: true });
    }
    await batch.commit();
    console.log(`[Firestore] Successfully seeded ${shifts.length} time card shifts to cloud database.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ----------------------------------------------------
// REAL-TIME CROSS-DEVICE NOTIFICATIONS SYNCHRONIZATION
// ----------------------------------------------------

export function sanitizeNotificationDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-#]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return cleaned || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function subscribeToNotifications(
  onUpdate: (
    notifications: AppNotification[],
    meta?: { fromCache: boolean; hasPendingWrites: boolean }
  ) => void
): () => void {
  const path = 'notifications';
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const loaded: AppNotification[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, any>;
          const rawTs = data.timestamp;
          const normalizedTs =
            rawTs && typeof rawTs === 'object' && typeof rawTs.toDate === 'function'
              ? rawTs.toDate().toISOString()
              : typeof rawTs === 'string' && rawTs
              ? rawTs
              : new Date(0).toISOString();

          loaded.push({
            ...(data as AppNotification),
            id: docSnap.id,
            recipientName: typeof data.recipientName === 'string' ? data.recipientName : '',
            recipientEmail: typeof data.recipientEmail === 'string' ? data.recipientEmail : '',
            title: typeof data.title === 'string' ? data.title : 'Notification',
            message: typeof data.message === 'string' ? data.message : '',
            timestamp: normalizedTs,
            read: Boolean(data.read),
            type: (data.type as AppNotification['type']) || 'comment'
          });
        });

        loaded.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
        onUpdate(loaded, {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function saveNotificationsToFirestore(notifs: AppNotification[]): Promise<void> {
  if (!db || !notifs || notifs.length === 0) return;
  const path = 'notifications';
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < notifs.length; i += CHUNK_SIZE) {
      const chunk = notifs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const notif of chunk) {
        const safeId = sanitizeNotificationDocId(notif.id);
        const sanitized = JSON.parse(JSON.stringify({ ...notif, id: safeId }));
        batch.set(doc(db, 'notifications', safeId), sanitized, { merge: true });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateNotificationsReadInFirestore(
  notificationIds: string[],
  read: boolean
): Promise<void> {
  if (!db || !notificationIds || notificationIds.length === 0) return;
  const uniqueIds = Array.from(
    new Set(notificationIds.filter(Boolean).map(id => sanitizeNotificationDocId(id)))
  );
  if (uniqueIds.length === 0) return;

  const CHUNK_SIZE = 25;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const results = await Promise.allSettled(
      chunk.map((safeId) => updateDoc(doc(db, 'notifications', safeId), { read }))
    );
    for (const res of results) {
      if (res.status === 'rejected') {
        const err = res.reason as { code?: string; message?: string } | undefined;
        // Ignore 'not-found' if the notification was already deleted elsewhere or local-only
        if (err?.code !== 'not-found') {
          console.warn('[Firestore] Update notification read notice:', err);
        }
      }
    }
  }
}

export async function deleteNotificationsFromFirestore(notificationIds: string[]): Promise<void> {
  if (!db || !notificationIds || notificationIds.length === 0) return;
  const uniqueIds = Array.from(
    new Set(notificationIds.filter(Boolean).map(id => sanitizeNotificationDocId(id)))
  );
  if (uniqueIds.length === 0) return;

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const safeId of chunk) {
        batch.delete(doc(db, 'notifications', safeId));
      }
      await batch.commit();
    }
  } catch (err) {
    console.warn('[Firestore] Delete notifications notice:', err);
  }
}

// ----------------------------------------------------
// HELP DESK TICKETS SYNCHRONIZATION (ISSUE TRACKER & SUGGESTIONS)
// ----------------------------------------------------

function sanitizeHelpDeskTicketDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-#]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return cleaned || `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function subscribeToHelpDeskTickets(
  onUpdate: (tickets: HelpDeskTicket[]) => void
): () => void {
  const path = 'help_desk_tickets';
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const loaded: HelpDeskTicket[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, any>;
          loaded.push({
            id: docSnap.id,
            ticketNumber: typeof data.ticketNumber === 'string' && data.ticketNumber.trim() ? data.ticketNumber : docSnap.id,
            type: data.type === 'suggestion' ? 'suggestion' : 'issue',
            subject: typeof data.subject === 'string' ? data.subject : '',
            description: typeof data.description === 'string' ? data.description : '',
            status: (['Open', 'In Progress', 'Resolved', 'Closed'].includes(data.status) ? data.status : 'Open') as HelpDeskTicket['status'],
            submittedById: typeof data.submittedById === 'string' ? data.submittedById : '',
            submittedByName: typeof data.submittedByName === 'string' && data.submittedByName.trim() ? data.submittedByName : 'Team Member',
            submittedByEmail: typeof data.submittedByEmail === 'string' ? data.submittedByEmail : '',
            submittedByTitle: typeof data.submittedByTitle === 'string' ? data.submittedByTitle : '',
            assignedToName: typeof data.assignedToName === 'string' && data.assignedToName.trim() ? data.assignedToName : 'Greg Hyatt',
            attachments: Array.isArray(data.attachments) ? data.attachments : [],
            replies: Array.isArray(data.replies) ? data.replies : [],
            createdAt: typeof data.createdAt === 'string' && data.createdAt ? data.createdAt : new Date().toISOString(),
            updatedAt: typeof data.updatedAt === 'string' && data.updatedAt ? data.updatedAt : new Date().toISOString(),
            readByGreg: Boolean(data.readByGreg),
            chatMessageId: typeof data.chatMessageId === 'string' ? data.chatMessageId : undefined
          });
        });

        loaded.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        onUpdate(loaded);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function saveHelpDeskTicketToFirestore(ticket: HelpDeskTicket): Promise<boolean> {
  if (!db || !ticket?.id) return false;
  const safeId = sanitizeHelpDeskTicketDocId(ticket.id);
  const path = `help_desk_tickets/${safeId}`;
  const sanitized = JSON.parse(
    JSON.stringify({
      ...ticket,
      id: safeId,
      attachments: Array.isArray(ticket.attachments) ? ticket.attachments : [],
      replies: Array.isArray(ticket.replies) ? ticket.replies : []
    })
  );

  const retryDelaysMs = [0, 400, 1100];
  let lastError: unknown = null;
  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (retryDelaysMs[attempt] > 0) {
      await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
    }
    try {
      await setDoc(doc(db, 'help_desk_tickets', safeId), sanitized, { merge: true });
      return true;
    } catch (err) {
      lastError = err;
      console.warn(`[Firestore] Help Desk ticket save attempt ${attempt + 1} failed for ${safeId}:`, err);
    }
  }

  handleFirestoreError(lastError, OperationType.WRITE, path);
  return false;
}

export async function deleteHelpDeskTicketFromFirestore(ticketId: string): Promise<void> {
  if (!db || !ticketId) return;
  const safeId = sanitizeHelpDeskTicketDocId(ticketId);
  const path = `help_desk_tickets/${safeId}`;
  try {
    await deleteDoc(doc(db, 'help_desk_tickets', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}




