import React, { useState } from 'react';
import { 
  X, 
  UserPlus, 
  ShieldCheck, 
  ShieldAlert, 
  Users, 
  DollarSign, 
  Share2, 
  Eye, 
  Lock, 
  Check, 
  Edit3, 
  Trash2, 
  Search, 
  Filter, 
  Building2, 
  FileText, 
  Sparkles, 
  AlertTriangle, 
  CheckCircle2, 
  Compass, 
  Phone, 
  Mail, 
  Layers, 
  Grid, 
  List,
  RotateCcw,
  Sliders,
  Shield,
  HelpCircle,
  Clock,
  Briefcase
} from 'lucide-react';
import { StaffUser, StaffDepartment, Job, TimeCardShift, GregDevProjectCard } from '../types';
import { isLegacyMockStaffDoc, formatRelativeLastSeen } from '../data/mockData';
import { isShiftForStaff } from '../utils/timeCardExport';
import { getStaffActiveWork, formatSecondsToHHMMSS, isStaffOnlineWithActivity } from '../utils/timeUtils';

interface StaffManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffList: StaffUser[];
  currentStaff: StaffUser;
  jobs: Job[];
  timeCards?: TimeCardShift[];
  devCards?: GregDevProjectCard[];
  nowTimestamp?: number;
  readOnly?: boolean;
  canSwitchAccounts?: boolean;
  onSwitchToStaff?: (staff: StaffUser) => void;
  onAddStaff: (newStaff: StaffUser) => void | Promise<void>;
  onUpdateStaff: (updatedStaff: StaffUser) => void | Promise<void>;
  onPatchStaffFields?: (staffId: string, fields: Partial<StaffUser>) => void | Promise<void>;
  onDeleteStaff: (staffId: string) => void;
  onResetStaff: () => void;
}

const DEPARTMENTS: StaffDepartment[] = [
  'Architecture',
  'Drafting',
  'Management',
  'Engineering',
  'Operations',
  'Finance'
];

interface RolePreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  role: 'admin' | 'drafter_lead' | 'drafter';
  department: StaffDepartment;
  permissions: {
    canAccessFinancials: boolean;
    canDelegate: boolean;
    canViewAllProjects: boolean;
    canManageStaff: boolean;
    canManageInvoices: boolean;
    canEditJobPhases: boolean;
    canManageRoadblocks: boolean;
    canAccessPayroll: boolean;
  };
}

const ROLE_PRESETS: RolePreset[] = [
  {
    id: 'owner_superadmin',
    name: 'Super Admin / Owner',
    badge: '👑 Owner / Super Admin',
    description: 'Unrestricted master access to all OS tools, financial billing, staff management, payroll, and workflows.',
    role: 'admin',
    department: 'Architecture',
    permissions: {
      canAccessFinancials: true,
      canDelegate: true,
      canViewAllProjects: true,
      canManageStaff: true,
      canManageInvoices: true,
      canEditJobPhases: true,
      canManageRoadblocks: true,
      canAccessPayroll: true
    }
  },
  {
    id: 'pm_operations',
    name: 'Project Manager & Operations',
    badge: '👔 PM & Operations',
    description: 'Manages all project queues, delegates tasks, monitors finances, payroll entries, and client invoices.',
    role: 'admin',
    department: 'Management',
    permissions: {
      canAccessFinancials: true,
      canDelegate: true,
      canViewAllProjects: true,
      canManageStaff: false,
      canManageInvoices: true,
      canEditJobPhases: true,
      canManageRoadblocks: true,
      canAccessPayroll: true
    }
  },
  {
    id: 'lead_drafter_reviewer',
    name: 'Lead Project Manager & Reviewer',
    badge: '📐 Lead Reviewer',
    description: 'Coordinates drafting team, assigns component tasks, performs QA review sign-offs & revisions.',
    role: 'drafter_lead',
    department: 'Management',
    permissions: {
      canAccessFinancials: true,
      canDelegate: true,
      canViewAllProjects: true,
      canManageStaff: false,
      canManageInvoices: false,
      canEditJobPhases: true,
      canManageRoadblocks: true,
      canAccessPayroll: false
    }
  },
  {
    id: 'finance_admin',
    name: 'Billing & Finance Admin',
    badge: '💳 Billing Admin',
    description: 'Oversees time logs, hourly billing calculations, invoice generation, payroll compensation checks, and revenue exports.',
    role: 'admin',
    department: 'Finance',
    permissions: {
      canAccessFinancials: true,
      canDelegate: false,
      canViewAllProjects: true,
      canManageStaff: false,
      canManageInvoices: true,
      canEditJobPhases: false,
      canManageRoadblocks: false,
      canAccessPayroll: true
    }
  },
  {
    id: 'cad_drafter',
    name: 'Architectural Drafter',
    badge: '✏️ Drafter',
    description: 'Focuses on assigned drafting cards and delegated tasks. Financial and admin controls locked.',
    role: 'drafter',
    department: 'Drafting',
    permissions: {
      canAccessFinancials: false,
      canDelegate: false,
      canViewAllProjects: false,
      canManageStaff: false,
      canManageInvoices: false,
      canEditJobPhases: false,
      canManageRoadblocks: false,
      canAccessPayroll: false
    }
  }
];

export const StaffManagementModal: React.FC<StaffManagementModalProps> = ({
  isOpen,
  onClose,
  staffList,
  currentStaff,
  jobs,
  timeCards = [],
  devCards = [],
  nowTimestamp = Date.now(),
  readOnly = false,
  canSwitchAccounts = false,
  onSwitchToStaff,
  onAddStaff,
  onUpdateStaff,
  onPatchStaffFields,
  onDeleteStaff,
  onResetStaff
}) => {
  const [viewMode, setViewMode] = useState<'cards' | 'matrix'>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<'all' | 'admin' | 'drafter_lead' | 'drafter'>('all');
  const [filterDepartment, setFilterDepartment] = useState<string>('all');
  const [editingStaff, setEditingStaff] = useState<StaffUser | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [staffToDelete, setStaffToDelete] = useState<StaffUser | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Form State for Add / Edit
  const [formData, setFormData] = useState<{
    id: string;
    name: string;
    email: string;
    title: string;
    phone: string;
    role: 'admin' | 'drafter_lead' | 'drafter';
    department: StaffDepartment;
    hourlyRate: string;
    status: 'active' | 'inactive';
    preferredLayout: 'grid' | 'board' | 'table';
    canAccessFinancials: boolean;
    canDelegate: boolean;
    canViewAllProjects: boolean;
    canManageStaff: boolean;
    canManageInvoices: boolean;
    canEditJobPhases: boolean;
    canManageRoadblocks: boolean;
    canAccessPayroll: boolean;
  }>({
    id: '',
    name: '',
    email: '',
    title: '',
    phone: '',
    role: 'drafter',
    department: 'Drafting',
    hourlyRate: '75',
    status: 'active',
    preferredLayout: 'grid',
    canAccessFinancials: false,
    canDelegate: false,
    canViewAllProjects: false,
    canManageStaff: false,
    canManageInvoices: false,
    canEditJobPhases: false,
    canManageRoadblocks: false,
    canAccessPayroll: false
  });

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setErrorToast(null);
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const showErrorToast = (msg: string) => {
    setSuccessToast(null);
    setErrorToast(msg);
    setTimeout(() => setErrorToast(null), 5000);
  };

  // Open Create New Staff Form
  const handleOpenCreate = () => {
    setFormError(null);
    setEditingStaff(null);
    setFormData({
      id: `staff-${Date.now()}`,
      name: '',
      email: '',
      title: 'Architectural Drafter',
      phone: '(555) 000-0000',
      role: 'drafter',
      department: 'Drafting',
      hourlyRate: '85',
      status: 'active',
      preferredLayout: 'grid',
      canAccessFinancials: false,
      canDelegate: false,
      canViewAllProjects: false,
      canManageStaff: false,
      canManageInvoices: false,
      canEditJobPhases: false,
      canManageRoadblocks: false,
      canAccessPayroll: false
    });
    setIsCreatingNew(true);
  };

  // Open Edit Existing Staff Form
  const handleOpenEdit = (staff: StaffUser) => {
    setFormError(null);
    setIsCreatingNew(false);
    setEditingStaff(staff);
    const initialRate =
      typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) && staff.hourlyRate >= 0
        ? String(staff.hourlyRate)
        : '85';
    setFormData({
      id: staff.id,
      name: staff.name || '',
      email: staff.email || '',
      title: staff.title || '',
      phone: staff.phone || '(555) 000-0000',
      role: staff.role || 'drafter',
      department: staff.department || 'Drafting',
      hourlyRate: initialRate,
      status: staff.status || 'active',
      preferredLayout: staff.preferredLayout || 'grid',
      canAccessFinancials: Boolean(staff.canAccessFinancials),
      canDelegate: Boolean(staff.canDelegate),
      canViewAllProjects: Boolean(staff.canViewAllProjects),
      canManageStaff: Boolean(staff.canManageStaff),
      canManageInvoices: Boolean(staff.canManageInvoices),
      canEditJobPhases: Boolean(staff.canEditJobPhases),
      canManageRoadblocks: Boolean(staff.canManageRoadblocks),
      canAccessPayroll: Boolean(staff.canAccessPayroll)
    });
  };

  // Apply Role Preset to Form
  const handleApplyPreset = (preset: RolePreset) => {
    setFormData(prev => ({
      ...prev,
      role: preset.role,
      department: preset.department,
      ...preset.permissions
    }));
    showToast(`Applied preset: ${preset.name}`);
  };

  // Save Form (Create or Update)
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingForm) return;
    setFormError(null);

    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Please enter a full name before saving.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid email address before saving.');
      return;
    }

    const rawBaseRecord: Partial<StaffUser> & { hourly_rate?: unknown } = isCreatingNew ? {} : (editingStaff || {});
    const { hourly_rate: _discardLegacyRate, ...baseRecord } = rawBaseRecord;
    const trimmedRate = String(formData.hourlyRate ?? '').trim();
    if (trimmedRate === '') {
      setFormError('Please enter a valid hourly billing rate (0 or greater) before saving.');
      return;
    }
    const parsedRate = Number(trimmedRate);
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setFormError('Hourly billing rate must be a valid number greater than or equal to 0.');
      return;
    }
    const safeRate = Math.round(parsedRate * 100) / 100;

    const payload: StaffUser = {
      ...baseRecord,
      id: isCreatingNew ? (formData.id || `staff-${Date.now()}`) : (editingStaff?.id || formData.id || `staff-${Date.now()}`),
      name: trimmedName,
      email: trimmedEmail,
      title: formData.title.trim() || 'Staff Member',
      phone: formData.phone.trim(),
      role: formData.role,
      department: formData.department,
      hourlyRate: safeRate,
      status: formData.status,
      joinedDate: isCreatingNew ? new Date().toISOString().split('T')[0] : (editingStaff?.joinedDate || '2023-01-01'),
      canAccessFinancials: Boolean(formData.canAccessFinancials),
      canDelegate: Boolean(formData.canDelegate),
      canViewAllProjects: Boolean(formData.canViewAllProjects),
      canManageStaff: trimmedName.toLowerCase().includes('greg hyatt') ? true : Boolean(formData.canManageStaff),
      canManageInvoices: Boolean(formData.canManageInvoices),
      canEditJobPhases: Boolean(formData.canEditJobPhases),
      canManageRoadblocks: Boolean(formData.canManageRoadblocks),
      canAccessPayroll: Boolean(formData.canAccessPayroll),
      preferredLayout: formData.preferredLayout || 'grid'
    };

    setIsSavingForm(true);
    try {
      if (isCreatingNew) {
        await Promise.resolve(onAddStaff(payload));
        showToast(`Added ${payload.name} ($${safeRate}/hr) to My Plan Store OS staff roster.`);
      } else {
        await Promise.resolve(onUpdateStaff(payload));
        showToast(`Saved & verified profile for ${payload.name} ($${safeRate}/hr).`);
      }

      setIsCreatingNew(false);
      setEditingStaff(null);
      setFormError(null);
    } catch (err) {
      console.error('[StaffManagementModal] Failed to save staff profile:', err);
      setFormError('Could not verify saved changes in the cloud database. Please check your connection and click Save Changes again.');
    } finally {
      setIsSavingForm(false);
    }
  };

  // Quick Permission Toggle from Matrix View
  const handleQuickTogglePermission = async (
    staff: StaffUser, 
    permKey: keyof Pick<StaffUser, 'canAccessFinancials' | 'canDelegate' | 'canViewAllProjects' | 'canManageStaff' | 'canManageInvoices' | 'canEditJobPhases' | 'canManageRoadblocks' | 'canAccessPayroll'>
  ) => {
    if (readOnly) return;
    // Prevent locking out Greg Hyatt
    if (staff.name.toLowerCase().includes('greg hyatt') && permKey === 'canManageStaff') {
      showErrorToast('Greg Hyatt is the Owner and primary Super Admin. His staff management permission cannot be disabled.');
      return;
    }

    const nextValue = !Boolean(staff[permKey]);
    try {
      if (onPatchStaffFields) {
        await Promise.resolve(onPatchStaffFields(staff.id, { [permKey]: nextValue }));
      } else {
        await Promise.resolve(onUpdateStaff({ ...staff, [permKey]: nextValue }));
      }
      showToast(`Saved permission update for ${staff.name}.`);
    } catch (err) {
      console.error('[StaffManagementModal] Quick toggle failed:', err);
      showErrorToast(`Failed to save permission change for ${staff.name}. Please try again.`);
    }
  };

  // Quick Status Toggle (Active/Inactive)
  const handleToggleStatus = async (staff: StaffUser) => {
    if (readOnly) return;
    if (staff.name.toLowerCase().includes('greg hyatt')) {
      showErrorToast('Cannot deactivate the Owner / Founder account.');
      return;
    }
    const newStatus = staff.status === 'inactive' ? 'active' : 'inactive';
    try {
      if (onPatchStaffFields) {
        await Promise.resolve(onPatchStaffFields(staff.id, { status: newStatus }));
      } else {
        await Promise.resolve(onUpdateStaff({ ...staff, status: newStatus }));
      }
      showToast(`${staff.name} is now ${newStatus}`);
    } catch (err) {
      console.error('[StaffManagementModal] Status toggle failed:', err);
      showErrorToast(`Failed to update status for ${staff.name}.`);
    }
  };

  // Confirm Delete
  const handleConfirmDelete = () => {
    if (!staffToDelete) return;
    if (staffToDelete.name.toLowerCase().includes('greg hyatt')) {
      showErrorToast('Greg Hyatt (Owner & Founder) cannot be deleted.');
      setStaffToDelete(null);
      return;
    }

    onDeleteStaff(staffToDelete.id);
    showToast(`Removed ${staffToDelete.name} from staff directory.`);
    setStaffToDelete(null);
  };

  // Filtered staff list
  const filteredStaff = staffList.filter(s => {
    if (isLegacyMockStaffDoc(s)) return false;
    if (filterRole !== 'all' && s.role !== filterRole) return false;
    if (filterDepartment !== 'all' && s.department !== filterDepartment) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = s.name.toLowerCase().includes(q);
      const matchEmail = s.email.toLowerCase().includes(q);
      const matchTitle = s.title.toLowerCase().includes(q);
      const matchDept = (s.department || '').toLowerCase().includes(q);
      return matchName || matchEmail || matchTitle || matchDept;
    }
    return true;
  });

  // Calculate high-level stats
  const activeValidStaff = staffList.filter(s => !isLegacyMockStaffDoc(s));
  const totalStaffCount = activeValidStaff.length;
  const activeStaffCount = activeValidStaff.filter(s => s.status !== 'inactive').length;
  const financialStaffCount = activeValidStaff.filter(s => s.canAccessFinancials).length;
  const delegatorStaffCount = staffList.filter(s => s.canDelegate).length;
  const adminStaffCount = staffList.filter(s => s.role === 'admin').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header Bar */}
        <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-tight">
                  {readOnly ? 'Team Profiles & Live Presence Directory' : 'Staff & Permissions Management'}
                </h2>
                <span className="text-[10px] font-mono uppercase bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded-full font-bold">
                  {readOnly ? 'Team Visibility' : 'Owner Level Control'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Logged in as <strong>{currentStaff.name}</strong> • {readOnly ? 'View all visible team profiles and live login/shift status.' : 'Configure team members, access roles, and OS feature permissions.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && (
              <>
                {/* Reset to Default Staff Button */}
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl transition border border-slate-800 cursor-pointer"
                  title="Reset Staff Directory to Defaults"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* Add New Staff Button */}
                <button
                  onClick={handleOpenCreate}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-xl transition shadow-lg shadow-blue-600/20 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Staff Member</span>
                </button>
              </>
            )}

            {/* Close Modal Button */}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Metrics Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-slate-950/60 border-b border-slate-800 text-xs">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span>Total Roster</span>
            </div>
            <div className="text-lg font-bold text-white mt-1">
              {totalStaffCount} <span className="text-xs font-normal text-emerald-400">({activeStaffCount} active)</span>
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
              <span>Administrators</span>
            </div>
            <div className="text-lg font-bold text-purple-300 mt-1 font-mono">
              {adminStaffCount}
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Task Delegators</span>
            </div>
            <div className="text-lg font-bold text-indigo-300 mt-1 font-mono">
              {delegatorStaffCount}
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
              <span>Financial Access</span>
            </div>
            <div className="text-lg font-bold text-emerald-400 mt-1 font-mono">
              {financialStaffCount}
            </div>
          </div>

          <div className="col-span-2 sm:col-span-1 bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>Production Drafters</span>
            </div>
            <div className="text-lg font-bold text-amber-300 mt-1 font-mono">
              {staffList.filter(s => s.role === 'drafter').length}
            </div>
          </div>
        </div>

        {/* Toolbar & Filter Bar */}
        <div className="px-6 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Search */}
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff by name, title, email..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {/* Role Filter */}
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value as any)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin / Operations</option>
              <option value="drafter_lead">Lead Project Manager</option>
              <option value="drafter">Architectural Drafter</option>
            </select>

            {/* Department Filter */}
            <select
              value={filterDepartment}
              onChange={(e) => setFilterDepartment(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Departments</option>
              {DEPARTMENTS.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          {/* View Mode Toggle: Cards vs Matrix Table */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === 'cards' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Staff Cards</span>
            </button>
            <button
              onClick={() => setViewMode('matrix')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === 'matrix' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Permissions Matrix</span>
            </button>
          </div>
        </div>

        {/* Success / Error Toast Notices & Reset Confirm */}
        {successToast && (
          <div className="mx-6 mt-3 bg-emerald-950/80 border border-emerald-700/80 text-emerald-300 text-xs px-4 py-2 rounded-xl flex items-center gap-2 animate-fade-in shadow-lg">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}
        {errorToast && (
          <div className="mx-6 mt-3 bg-red-950/80 border border-red-700/80 text-red-200 text-xs px-4 py-2 rounded-xl flex items-center justify-between gap-2 animate-fade-in shadow-lg">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorToast}</span>
            </div>
            <button type="button" onClick={() => setErrorToast(null)} className="text-red-300 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {confirmResetOpen && (
          <div className="mx-6 mt-3 bg-amber-950/80 border border-amber-700/80 text-amber-200 text-xs px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-lg">
            <span>Reset staff directory to original default profiles? Any custom local overrides will be refreshed.</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetStaff();
                  setConfirmResetOpen(false);
                  showToast('Staff roster reset to system defaults.');
                }}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          
          {filteredStaff.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <Users className="w-12 h-12 mx-auto text-slate-600 mb-3" />
              <p className="text-sm font-semibold text-slate-400">No staff members found matching criteria.</p>
              <p className="text-xs text-slate-500 mt-1">Try changing your search terms or filters.</p>
            </div>
          ) : viewMode === 'cards' ? (
            
            /* CARDS ROSTER VIEW */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStaff.map((staff) => {
                const isOwner = staff.name.toLowerCase().includes('greg hyatt');
                const isCurrent = staff.id === currentStaff.id;
                const isOnline = isStaffOnlineWithActivity(staff, jobs, timeCards, devCards, nowTimestamp);
                const activeShift = timeCards.find(
                  tc => isShiftForStaff(tc, staff) && (tc.status === 'clocked_in' || tc.status === 'on_break')
                );
                const activeWork = getStaffActiveWork(staff, jobs, devCards, nowTimestamp);

                // Count active assigned jobs
                const assignedJobCount = activeWork.assignedJobsCount;

                return (
                  <div
                    key={staff.id}
                    className={`bg-slate-950/70 border rounded-2xl p-4 flex flex-col justify-between transition hover:border-slate-600 ${
                      staff.status === 'inactive' ? 'opacity-60 border-slate-800' : 'border-slate-800 shadow-lg'
                    } ${isCurrent ? 'ring-1 ring-blue-500/50' : ''}`}
                  >
                    <div>
                      {/* Top Row: Avatar & Badges */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm text-slate-950 shadow-md relative ${
                            staff.role === 'admin' 
                              ? 'bg-amber-400' 
                              : staff.role === 'drafter_lead' 
                              ? 'bg-indigo-400' 
                              : 'bg-blue-400'
                          }`}>
                            {staff.name.split(' ').map(n => n[0]).join('')}
                            <span
                              className={`absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-slate-950 ${
                                isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                              title={isOnline ? 'Online right now' : 'Offline'}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="font-bold text-sm text-white">{staff.name}</h3>
                              {isOwner && (
                                <span className="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-mono font-bold">
                                  OWNER
                                </span>
                              )}
                              {isCurrent && (
                                <span className="text-[9px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1.5 py-0.2 rounded font-mono">
                                  YOU
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 leading-tight mt-0.5">{staff.title}</p>
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              {isOnline ? (
                                <span className="text-[9px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.2 rounded-full">
                                  ● Online Now
                                </span>
                              ) : (
                                <span className="text-[9px] font-mono bg-slate-800 text-slate-400 border border-slate-700 px-1.5 py-0.2 rounded-full">
                                  Offline{staff.lastSeenAt ? ` • ${formatRelativeLastSeen(staff.lastSeenAt, nowTimestamp)}` : ''}
                                </span>
                              )}
                              {activeShift && (() => {
                                const openBreakNote = activeShift.status === 'on_break'
                                  ? (activeShift.breaks || []).find(b => !b.endTime)?.note
                                  : undefined;
                                return (
                                  <span
                                    className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full max-w-[180px] truncate ${
                                      activeShift.status === 'on_break'
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                        : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                    }`}
                                    title={openBreakNote ? `On Break: ${openBreakNote}` : undefined}
                                  >
                                    {activeShift.status === 'on_break'
                                      ? openBreakNote ? `On Break • ${openBreakNote}` : 'On Break'
                                      : 'Clocked In'}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        {/* Status Switch Badge */}
                        <button
                          onClick={() => !readOnly && handleToggleStatus(staff)}
                          disabled={isOwner || readOnly}
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold border transition ${
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            staff.status === 'inactive'
                              ? 'bg-red-950 text-red-400 border-red-800 hover:bg-red-900'
                              : 'bg-emerald-950 text-emerald-300 border-emerald-800 hover:bg-emerald-900'
                          }`}
                          title={isOwner ? 'Owner account is permanently active' : readOnly ? 'Account status' : 'Click to toggle Active/Inactive'}
                        >
                          {staff.status === 'inactive' ? 'INACTIVE' : 'ACTIVE'}
                        </button>
                      </div>

                      {/* Contact & Meta info */}
                      <div className="space-y-1 text-xs text-slate-400 bg-slate-900/60 rounded-xl p-2.5 border border-slate-850 mb-3">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-slate-400 truncate">
                            <Mail className="w-3 h-3 text-slate-500 shrink-0" />
                            <span className="truncate">{staff.email}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-1.5 py-0.2 rounded">
                            {staff.department || 'Drafting'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-slate-800 text-[11px]">
                          <span className="flex items-center gap-1 text-slate-400">
                            <Phone className="w-3 h-3 text-slate-500" />
                            <span>{staff.phone || '(555) 000-0000'}</span>
                          </span>
                          <span className="font-mono text-emerald-400 font-bold">
                            ${(() => {
                              const rate = typeof staff.hourlyRate === 'number' && Number.isFinite(staff.hourlyRate) ? staff.hourlyRate : 75;
                              return Number.isInteger(rate) ? rate : rate.toFixed(2);
                            })()}/hr
                          </span>
                        </div>
                      </div>

                      {/* Live Working On Status */}
                      <div className="mb-3">
                        {activeWork.activeItem ? (
                          <div className={`text-[11px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                            activeWork.activeItem.isPaused
                              ? 'bg-amber-950/50 border-amber-800/60 text-amber-200'
                              : 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                          }`}>
                            <div className="min-w-0 truncate">
                              <span className="font-semibold">
                                {activeWork.activeItem.isPaused ? '⏸ Paused: ' : '▶ Working on: '}
                              </span>
                              <span className="text-white font-bold">{activeWork.activeItem.label}</span>
                            </div>
                            <span className="font-mono font-bold text-emerald-300 shrink-0">
                              {formatSecondsToHHMMSS(activeWork.activeItem.elapsedSeconds)}
                            </span>
                          </div>
                        ) : (
                          <div className="text-[11px] px-2.5 py-1.5 rounded-xl bg-slate-900/50 border border-slate-800/80 text-slate-500 font-mono">
                            No active timer • {activeWork.openTasksCount} open delegated {activeWork.openTasksCount === 1 ? 'task' : 'tasks'}
                          </div>
                        )}
                      </div>

                      {/* Active Permissions Chips */}
                      <div className="space-y-1.5 mb-3">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                          Granted OS Capabilities
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {staff.canAccessFinancials ? (
                            <span className="text-[9px] font-mono bg-emerald-950/80 text-emerald-300 border border-emerald-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <DollarSign className="w-2.5 h-2.5" /> Financials
                            </span>
                          ) : (
                            <span className="text-[9px] font-mono bg-slate-900 text-slate-600 border border-slate-800 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" /> No Financials
                            </span>
                          )}

                          {staff.canDelegate && (
                            <span className="text-[9px] font-mono bg-indigo-950/80 text-indigo-300 border border-indigo-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Share2 className="w-2.5 h-2.5" /> Delegator & QA
                            </span>
                          )}

                          {staff.canViewAllProjects && (
                            <span className="text-[9px] font-mono bg-blue-950/80 text-blue-300 border border-blue-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Layers className="w-2.5 h-2.5" /> All Boards
                            </span>
                          )}

                          {staff.canManageStaff && (
                            <span className="text-[9px] font-mono bg-purple-950/80 text-purple-300 border border-purple-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Shield className="w-2.5 h-2.5" /> Staff Admin
                            </span>
                          )}

                          {staff.canManageInvoices && (
                            <span className="text-[9px] font-mono bg-amber-950/80 text-amber-300 border border-amber-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <FileText className="w-2.5 h-2.5" /> Invoices
                            </span>
                          )}

                          {staff.canEditJobPhases && (
                            <span className="text-[9px] font-mono bg-teal-950/80 text-teal-300 border border-teal-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Compass className="w-2.5 h-2.5" /> Job Phases
                            </span>
                          )}

                          {staff.canManageRoadblocks && (
                            <span className="text-[9px] font-mono bg-orange-950/80 text-orange-300 border border-orange-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <AlertTriangle className="w-2.5 h-2.5" /> Roadblocks
                            </span>
                          )}

                          {staff.canAccessPayroll && (
                            <span className="text-[9px] font-mono bg-emerald-950/80 text-emerald-300 border border-emerald-800/80 px-1.5 py-0.5 rounded flex items-center gap-1">
                              <DollarSign className="w-2.5 h-2.5" /> Payroll Admin
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Card Actions Footer */}
                    <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] text-slate-500 font-mono">
                        {assignedJobCount} active assigned {assignedJobCount === 1 ? 'plan' : 'plans'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {canSwitchAccounts && onSwitchToStaff && !isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchToStaff(staff);
                              onClose();
                            }}
                            className="px-2 py-1.5 bg-indigo-600/90 hover:bg-indigo-500 text-white rounded-lg transition text-xs font-semibold flex items-center gap-1 cursor-pointer shadow-xs"
                            title={`Switch into ${staff.name}'s account to see what they are working on`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect Account</span>
                          </button>
                        )}

                        {!readOnly && (
                          <>
                            <button
                              onClick={() => handleOpenEdit(staff)}
                              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition border border-slate-700 text-xs flex items-center gap-1 cursor-pointer"
                              title="Edit Profile & Permissions"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                              <span>Edit</span>
                            </button>

                            {!isOwner && (
                              <button
                                onClick={() => setStaffToDelete(staff)}
                                className="p-1.5 bg-slate-800 hover:bg-red-950 text-slate-400 hover:text-red-300 rounded-lg transition border border-slate-700 hover:border-red-800 cursor-pointer"
                                title="Delete Staff Member"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-red-400" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            
            /* PERMISSIONS MATRIX TABLE VIEW */
            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-3 bg-slate-900 border-b border-slate-800 text-xs text-slate-400 flex items-center justify-between">
                <span>
                  💡 <strong>Instant Matrix Toggles:</strong> Click any permission box below to instantly enable or revoke access for that staff member across the OS.
                </span>
                <span className="text-[10px] text-slate-500 font-mono">8 Configurable Access Levels</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-950 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="p-3.5 font-bold text-white min-w-[200px]">Staff Member</th>
                      <th className="p-3.5 text-center min-w-[110px]" title="View billing rates, job costs, and financial analytics">
                        💰 Financials
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Delegate component tasks & QA sign-off review">
                        ⚡ Delegator
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="View all team plans vs only assigned board">
                        🌐 All Boards
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Add/Edit/Delete staff and configure system permissions">
                        🛡️ Staff Admin
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Mark jobs as Uninvoiced, Pending, Invoiced, or Paid">
                        🧾 Invoices
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Advance phases like Customer Inquiry to Construction Prints">
                        📐 Job Phases
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Flag and clear roadblock alerts">
                        🚧 Roadblocks
                      </th>
                      <th className="p-3.5 text-center min-w-[110px]" title="Access and record employee payroll entries and compensation checks">
                        💵 Payroll
                      </th>
                      <th className="p-3.5 text-right min-w-[90px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredStaff.map((staff) => {
                      const isOwner = staff.name.toLowerCase().includes('greg hyatt');
                      return (
                        <tr key={staff.id} className="hover:bg-slate-900/60 transition">
                          <td className="p-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-white">
                                {staff.name.split(' ').map(n => n[0]).join('')}
                              </div>
                              <div>
                                <div className="font-bold text-white flex items-center gap-1.5">
                                  <span>{staff.name}</span>
                                  {isOwner && (
                                    <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1 py-0.2 rounded font-mono">
                                      OWNER
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">{staff.title}</div>
                              </div>
                            </div>
                          </td>

                          {/* 1. Financial Access */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canAccessFinancials')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canAccessFinancials
                                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:bg-emerald-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canAccessFinancials ? 'Financial Access: Enabled (Click to toggle)' : 'Financial Access: Disabled'}
                            >
                              {staff.canAccessFinancials ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 2. Task Delegation */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canDelegate')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canDelegate
                                  ? 'bg-indigo-950 text-indigo-300 border-indigo-700 hover:bg-indigo-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canDelegate ? 'Delegation & QA: Enabled' : 'Delegation: Disabled'}
                            >
                              {staff.canDelegate ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 3. View All Boards */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canViewAllProjects')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canViewAllProjects
                                  ? 'bg-blue-950 text-blue-300 border-blue-700 hover:bg-blue-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canViewAllProjects ? 'View All Boards: Enabled' : 'Assigned Only'}
                            >
                              {staff.canViewAllProjects ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 4. Staff Management */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canManageStaff')}
                              disabled={isOwner}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canManageStaff
                                  ? 'bg-purple-950 text-purple-300 border-purple-700 hover:bg-purple-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              } ${isOwner ? 'opacity-80 cursor-not-allowed' : ''}`}
                              title={isOwner ? 'Owner has permanent staff admin rights' : (staff.canManageStaff ? 'Staff Admin: Enabled' : 'Staff Admin: Disabled')}
                            >
                              {staff.canManageStaff ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 5. Invoicing & Paid Status */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canManageInvoices')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canManageInvoices
                                  ? 'bg-amber-950 text-amber-300 border-amber-700 hover:bg-amber-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canManageInvoices ? 'Invoice Status Management: Enabled' : 'Invoice Status: Disabled'}
                            >
                              {staff.canManageInvoices ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 6. Job Phases */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canEditJobPhases')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canEditJobPhases
                                  ? 'bg-teal-950 text-teal-300 border-teal-700 hover:bg-teal-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canEditJobPhases ? 'Phase Advance Authority: Enabled' : 'Phase Edit: Disabled'}
                            >
                              {staff.canEditJobPhases ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 7. Roadblocks */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canManageRoadblocks')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canManageRoadblocks
                                  ? 'bg-orange-950 text-orange-300 border-orange-700 hover:bg-orange-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canManageRoadblocks ? 'Roadblock Toggle: Enabled' : 'Roadblocks: Disabled'}
                            >
                              {staff.canManageRoadblocks ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* 8. Payroll Access */}
                          <td className="p-3.5 text-center">
                            <button
                              onClick={() => handleQuickTogglePermission(staff, 'canAccessPayroll')}
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition border cursor-pointer ${
                                staff.canAccessPayroll
                                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:bg-emerald-900'
                                  : 'bg-slate-900 text-slate-600 border-slate-800 hover:border-slate-600'
                              }`}
                              title={staff.canAccessPayroll ? 'Payroll Access: Enabled (Click to toggle)' : 'Payroll Access: Disabled'}
                            >
                              {staff.canAccessPayroll ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                            </button>
                          </td>

                          {/* Actions */}
                          <td className="p-3.5 text-right">
                            {readOnly ? (
                              <span className="text-[10px] font-mono text-slate-500">View Only</span>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => handleOpenEdit(staff)}
                                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                                  title="Edit Full Profile"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {!isOwner && (
                                  <button
                                    onClick={() => setStaffToDelete(staff)}
                                    className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                    title="Delete Staff Member"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>

        {/* Footer info */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            Changes made here are permanently preserved in the backend local database and immediately reflected across all OS modules.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl transition cursor-pointer"
          >
            Done
          </button>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* DRAWER / SUB-MODAL: ADD OR EDIT STAFF MEMBER */}
      {/* ========================================================================= */}
      {(isCreatingNew || editingStaff) && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            
            {/* Drawer Header */}
            <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">
                    {isCreatingNew ? 'Add New Team Member' : `Edit Profile: ${editingStaff?.name}`}
                  </h3>
                  <p className="text-xs text-slate-400">Configure personal credentials, department & granular OS access</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsCreatingNew(false);
                  setEditingStaff(null);
                }}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body Form */}
            <form onSubmit={handleSaveForm} noValidate className="flex-1 flex flex-col min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
              
              {/* Quick Role Presets */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Quick Permission Presets</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ROLE_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="text-left p-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 rounded-xl transition cursor-pointer"
                    >
                      <div className="font-bold text-[11px] text-white leading-tight">{preset.badge}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">{preset.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Personal Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. Marcus Vance"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Email Address *</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="marcus@myplanstore.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Job Title / Designation</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Senior Architectural Drafter"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="(555) 000-0000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Department</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData(prev => ({ ...prev, department: e.target.value as StaffDepartment }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {DEPARTMENTS.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Hourly Billing Rate ($/hr)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono">$</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={formData.hourlyRate}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9.]/g, '');
                        const parts = raw.split('.');
                        const clean = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                        setFormData(prev => ({ ...prev, hourlyRate: clean }));
                      }}
                      placeholder="e.g. 25"
                      className="w-full pl-7 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Status & Base Role */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Base System Role</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData(prev => ({ ...prev, role: e.target.value as 'admin' | 'drafter_lead' | 'drafter' }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="admin">Administrator / Executive</option>
                    <option value="drafter_lead">Lead Project Manager / QA Lead</option>
                    <option value="drafter">Architectural & CAD Drafter</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Account Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value as 'active' | 'inactive' }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="active">Active (Full Studio Access)</option>
                    <option value="inactive">Inactive (Suspended)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Default Dashboard View</label>
                  <select
                    value={formData.preferredLayout || 'grid'}
                    onChange={(e) => setFormData(prev => ({ ...prev, preferredLayout: e.target.value as 'grid' | 'board' | 'table' }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="grid">Grid Cards View (Recommended)</option>
                    <option value="board">Kanban Phase Columns</option>
                    <option value="table">Tabular Project Records</option>
                  </select>
                </div>
              </div>

              {/* Granular Permission Toggles */}
              <div className="pt-3 border-t border-slate-800 space-y-3">
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Granular OS Permissions Matrix
                </label>

                {/* 1. Financials */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canAccessFinancials)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canAccessFinancials: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">💰 Invoicing & Financial Rates Access</span>
                    <span className="text-[11px] text-slate-400">
                      Can access Admin & Billing view, view job costs, hourly drafter billing rates, and export itemized invoicing CSV sheets.
                    </span>
                  </div>
                </label>

                {/* 2. Delegation */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canDelegate)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canDelegate: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">⚡ Task Delegation & QA Sign-off</span>
                    <span className="text-[11px] text-slate-400">
                      Authority to delegate work items to drafters, perform quality control reviews, approve submissions, and request revisions.
                    </span>
                  </div>
                </label>

                {/* 3. All Boards */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canViewAllProjects)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canViewAllProjects: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">🌐 View All Team Project Boards</span>
                    <span className="text-[11px] text-slate-400">
                      Can view all customer plans across the entire organization (otherwise restricted strictly to their assigned cards).
                    </span>
                  </div>
                </label>

                {/* 4. Staff Admin */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canManageStaff)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canManageStaff: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">🛡️ Staff & Permissions Administration</span>
                    <span className="text-[11px] text-slate-400">
                      Owner-level privilege to add, edit, or delete staff and reconfigure system permissions.
                    </span>
                  </div>
                </label>

                {/* 5. Invoices */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canManageInvoices)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canManageInvoices: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">🧾 Manage Invoice Status & Paid Archive</span>
                    <span className="text-[11px] text-slate-400">
                      Can change invoice statuses from Pending to Invoiced and Paid (auto-archiving completed jobs).
                    </span>
                  </div>
                </label>

                {/* 6. Phases */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canEditJobPhases)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canEditJobPhases: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">📐 Job Phase & Workflow Transitions</span>
                    <span className="text-[11px] text-slate-400">
                      Authority to advance jobs through workflow stages and trigger automatic customer notification emails.
                    </span>
                  </div>
                </label>

                {/* 7. Roadblocks */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canManageRoadblocks)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canManageRoadblocks: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">🚧 Roadblock Flagging & Resolution</span>
                    <span className="text-[11px] text-slate-400">
                      Can flag project blockers and clear roadblock holds on jobs.
                    </span>
                  </div>
                </label>

                {/* 8. Payroll & Compensation */}
                <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-slate-700 transition cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.canAccessPayroll)}
                    onChange={(e) => setFormData(prev => ({ ...prev, canAccessPayroll: e.target.checked }))}
                    className="mt-0.5 rounded border-slate-700 text-emerald-600 focus:ring-0"
                  />
                  <div>
                    <span className="font-bold text-white block">💵 Manage & View Payroll</span>
                    <span className="text-[11px] text-slate-400">
                      Authorize access to the payroll ledger, select existing users to issue compensation checks, record payment entries, and view disbursement logs.
                    </span>
                  </div>
                </label>
              </div>

              {formError && (
                <div className="p-3 bg-red-950/80 border border-red-700/80 rounded-xl text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              </div>

              {/* Sticky Form Buttons Footer */}
              <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isSavingForm}
                  onClick={() => {
                    setFormError(null);
                    setIsCreatingNew(false);
                    setEditingStaff(null);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold rounded-xl transition shadow-lg shadow-blue-600/30 cursor-pointer"
                >
                  {isSavingForm
                    ? 'Saving...'
                    : (isCreatingNew ? 'Create Staff Profile' : 'Save Changes')}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DELETE CONFIRMATION */}
      {/* ========================================================================= */}
      {staffToDelete && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-950/80 border border-red-800 text-red-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="font-bold text-white text-base">
                Delete Staff Member: {staffToDelete.name}?
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Are you sure you want to permanently remove <strong>{staffToDelete.name}</strong> ({staffToDelete.email}) from My Plan Store OS?
              </p>

              {jobs.some(j => j.assigned_drafter.toLowerCase().includes(staffToDelete.name.toLowerCase())) && (
                <div className="mt-3 p-3 bg-amber-950/50 border border-amber-800/60 rounded-xl text-left text-xs text-amber-300">
                  ⚠️ Note: {staffToDelete.name} has active plans assigned. Deleting this account will require reassigning their active jobs.
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-2">
              <button
                onClick={() => setStaffToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl transition"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl transition shadow-lg shadow-red-600/30"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
