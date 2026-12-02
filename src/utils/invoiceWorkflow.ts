import { Job, InvoiceStatus, AppNotification, StaffUser } from '../types';
import { getLocalDateString } from './timeCardExport';
import {
  STANDARD_DRAFTING_HOURLY_RATE,
  calculateJobTotalSeconds,
  calculateJobGrossInvoiceAmount,
  calculateJobNetInvoiceAmount
} from './timeUtils';
import { isFinancialRestrictedStaff } from '../data/mockData';

/**
 * Checks whether an item has received Jason's explicit approval for invoicing
 */
export function isJasonApproved(job: Job): boolean {
  return Boolean(job.jason_approved || job.invoice_status === 'Jason Approved');
}

/**
 * Checks if the current staff user has authority to approve items for invoicing.
 * Authority is strictly granted to Jason, Kyle, and Drew.
 */
export function canUserApproveAsJason(staff?: StaffUser): boolean {
  if (!staff) return false;
  const name = staff.name.toLowerCase();
  return name.includes('jason') || name.includes('kyle') || name.includes('drew');
}

/**
 * Checks if the user or staff member has permissions to generate, view, and export official invoices.
 * Granted to admin, billing specialists, finance department, and staff with invoice management or financial access privileges.
 */
export function canGenerateInvoice(staff?: StaffUser | null, userRole?: string): boolean {
  if (isFinancialRestrictedStaff(staff)) return false;
  if (userRole === 'admin') return true;
  if (!staff) return false;
  if (staff.role === 'admin') return true;
  if (staff.canManageInvoices || staff.canAccessFinancials) return true;
  if (staff.department === 'Finance' || staff.department === 'Management' || staff.department === 'Operations') return true;
  const name = staff.name.toLowerCase();
  return (
    name.includes('jason') ||
    name.includes('kyle') ||
    name.includes('drew') ||
    name.includes('ethan') ||
    name.includes('greg') ||
    name.includes('admin')
  );
}

/**
 * Calculates a due date that is N business days (skipping weekends) from the start date
 */
export function calculateBusinessDueDate(startDateStr?: string, businessDays: number = 7): string {
  const date = startDateStr ? new Date(startDateStr) : new Date();
  if (isNaN(date.getTime())) {
    const today = new Date();
    return calculateBusinessDueDate(getLocalDateString(today), businessDays);
  }

  let addedDays = 0;
  const cur = new Date(date);
  while (addedDays < businessDays) {
    cur.setDate(cur.getDate() + 1);
    const dayOfWeek = cur.getDay();
    // 0 = Sunday, 6 = Saturday
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      addedDays++;
    }
  }

  return getLocalDateString(cur);
}

/**
 * Centralized invoice status state-machine & notification dispatcher:
 * - When set to "Pending Invoicing": Dispatches notification to Jason for approval.
 * - When set to "Jason Approved": Sets jason_approved to true (checkmark appears) & dispatches notifications to Ethan & Drew.
 * - When set to "Paid": Auto-archives the project while keeping it retrievable.
 */
export function applyInvoiceStatusTransition(
  job: Job,
  newStatus: InvoiceStatus,
  staffUser?: StaffUser | string
): { updatedJob: Job; newNotifications: AppNotification[] } {
  const staffName = typeof staffUser === 'string' ? staffUser : staffUser?.name || 'Operations';
  const nowIso = new Date().toISOString();
  const newNotifications: AppNotification[] = [];

  const isPaid = newStatus === 'Paid';
  const wasPreviouslyApproved = Boolean(job.jason_approved);

  let jasonApproved = job.jason_approved;
  let jasonApprovedAt = job.jason_approved_at;
  let jasonApprovedBy = job.jason_approved_by;

  let auditAction = 'Invoice Status Updated';
  let auditDetails = `Changed invoice status to "${newStatus}".`;

  const effectiveRate = job.hourly_rate || STANDARD_DRAFTING_HOURLY_RATE;
  const totalHours = calculateJobTotalSeconds(job) / 3600;
  const grossTotal = calculateJobGrossInvoiceAmount({ ...job, hourly_rate: effectiveRate });
  const netDue = calculateJobNetInvoiceAmount({ ...job, hourly_rate: effectiveRate });
  const billingSummary = `${totalHours.toFixed(2)} hrs @ $${effectiveRate}/hr • Gross: $${grossTotal.toFixed(2)} • Net Due: $${netDue.toFixed(2)}`;

  if (newStatus === 'Pending Invoicing') {
    // Queued for Jason's approval
    jasonApproved = false;
    jasonApprovedAt = undefined;
    jasonApprovedBy = undefined;
    auditAction = 'Routed to Jason for Invoicing Approval';
    auditDetails = `Item marked as "Pending Invoicing" by ${staffName} (${billingSummary}). Queued for Jason's sign-off before invoicing.`;

    // Dispatch direct notification to Jason
    newNotifications.push({
      id: `notif-jason-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      recipientName: 'Jason',
      recipientEmail: 'jason@myplanstore.com',
      title: `Invoice Approval Request: ${job.job_number}`,
      message: `${job.job_number} (${job.customer_name}) has been submitted for invoicing by ${staffName} (${billingSummary}) and is waiting for your review and approval.`,
      timestamp: nowIso,
      read: false,
      type: 'review_ready',
      jobId: job.id,
      jobNumber: job.job_number,
      senderName: staffName
    });
  } else if (newStatus === 'Jason Approved') {
    // Approved by Jason
    jasonApproved = true;
    jasonApprovedAt = nowIso;
    jasonApprovedBy = staffName;
    auditAction = 'Approved for Invoicing by Jason';
    auditDetails = `${staffName} approved project for invoicing (${billingSummary}). Automated alerts dispatched to Ethan and Drew to begin invoicing.`;

    // Dispatch notifications to Ethan & Drew
    newNotifications.push(
      {
        id: `notif-ethan-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        recipientName: 'Ethan',
        recipientEmail: 'ethan@myplanstore.com',
        title: `Ready for Invoicing: ${job.job_number}`,
        message: `Jason has approved ${job.job_number} (${job.customer_name}) for invoicing (${billingSummary}). Please start the invoicing process.`,
        timestamp: nowIso,
        read: false,
        type: 'status_change',
        jobId: job.id,
        jobNumber: job.job_number,
        senderName: staffName
      },
      {
        id: `notif-drew-${Date.now() + 1}-${Math.random().toString(36).substring(2, 6)}`,
        recipientName: 'Drew Lupkey',
        recipientEmail: 'drew.lupkey@myplanstore.com',
        title: `Ready for Invoicing: ${job.job_number}`,
        message: `Jason has approved ${job.job_number} (${job.customer_name}) for invoicing (${billingSummary}). Please start the invoicing process.`,
        timestamp: nowIso,
        read: false,
        type: 'status_change',
        jobId: job.id,
        jobNumber: job.job_number,
        senderName: staffName
      }
    );
  } else if (isPaid) {
    auditAction = 'Project Paid & Archived';
    auditDetails = `Marked as Paid by ${staffName} (${billingSummary}). Project archived and removed from active drafter boards. Retrievable via search by Kyle, Jason, Drew, and Ethan.`;
  } else if (newStatus === 'Uninvoiced') {
    jasonApproved = false;
    jasonApprovedAt = undefined;
    jasonApprovedBy = undefined;
    auditAction = 'Invoice Status Reset';
    auditDetails = `Reset invoice status to "Uninvoiced" by ${staffName}.`;
  }

  const updatedJob: Job = {
    ...job,
    hourly_rate: effectiveRate,
    invoice_status: newStatus,
    jason_approved: jasonApproved,
    jason_approved_at: jasonApprovedAt,
    jason_approved_by: jasonApprovedBy,
    is_archived: isPaid,
    archived_at: isPaid ? (job.archived_at || nowIso) : undefined,
    archived_by: isPaid ? (job.archived_by || staffName) : undefined,
    audit_logs: [
      {
        id: `a-${Date.now()}`,
        action: auditAction,
        performedBy: staffName,
        timestamp: nowIso,
        details: auditDetails
      },
      ...(job.audit_logs || [])
    ]
  };

  return { updatedJob, newNotifications };
}
