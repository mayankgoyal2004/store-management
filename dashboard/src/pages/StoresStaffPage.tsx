import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive, CalendarClock, Edit2, KeyRound, Loader2, Monitor, Plus, RotateCcw, ShieldCheck,
  Store as StoreIcon, UserCheck, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiEmployee, ApiPosRegister, ApiStore } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Dialog } from '@/components/ui/dialog';
import { Input, PasswordInput, Select } from '@/components/ui/input';
import { formatDate, formatINR, formatPhoneMask } from '@/lib/utils';

type TabKey = 'stores' | 'staff' | 'counters' | 'shifts' | 'roles';

const DESIGNATION_PRESETS = [
  'Store Manager',
  'Cashier',
  'Inventory Manager',
  'Accountant',
  'Supervisor',
  'Floor Staff',
  'Other',
];

function toJoinedAtIso(dateOnly: string): string | undefined {
  const trimmed = dateOnly.trim();
  if (!trimmed) return undefined;
  return new Date(`${trimmed}T00:00:00.000Z`).toISOString();
}

function joinedAtToDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export function StoresStaffPage({ initialTab = 'stores' }: { initialTab?: TabKey }) {
  const queryClient = useQueryClient();
  const { authUser, isOrgWide, accessibleStores, hasApiPermission } = useErpStore();
  const { scopedStoreId: scopedStoreFilter, isAllOutlets, scopeLabel } = useOutletScope();

  const [tab, setTab] = React.useState<TabKey>(initialTab);
  const [expandedRoles, setExpandedRoles] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Permissions
  const canReadStores = hasApiPermission('STORE:READ');
  const canCreateStore = hasApiPermission('STORE:CREATE');
  const canArchiveStore = hasApiPermission('STORE:ARCHIVE');
  const canReadStaff = hasApiPermission('EMPLOYEE:READ');
  const canCreateStaff = hasApiPermission('EMPLOYEE:CREATE');
  const canUpdateStaff = hasApiPermission('EMPLOYEE:UPDATE');
  const canArchiveStaff = hasApiPermission('EMPLOYEE:ARCHIVE');
  const canActivateAdmin = hasApiPermission('ADMIN:CREATE');
  const canManageAdminRoles = hasApiPermission('ADMIN:UPDATE');
  const canReadShifts = hasApiPermission('SHIFT:READ');
  const canCreateShift = hasApiPermission('SHIFT:CREATE');
  const canUpdateShift = hasApiPermission('SHIFT:UPDATE');
  const canReadRoles = hasApiPermission('ROLE:READ');
  const canReadRegisters = hasApiPermission('POS_REGISTER:READ');
  const canCreateRegisters = hasApiPermission('POS_REGISTER:CREATE');
  const [counterStoreId, setCounterStoreId] = React.useState('');

  // Queries
  const storesQuery = useQuery({
    queryKey: ['stores', authUser?.id, 'page'],
    queryFn: () => erpApi.listStores({ limit: 50 }),
    enabled: Boolean(authUser?.id && canReadStores),
  });

  const [staffSearch, setStaffSearch] = React.useState('');
  const staffStoreScope =
    tab === 'counters' ? counterStoreId || scopedStoreFilter : scopedStoreFilter;
  const staffQuery = useQuery({
    queryKey: ['staff', authUser?.id, staffStoreScope, staffSearch],
    queryFn: () =>
      erpApi.listStaff({
        storeId: staffStoreScope,
        search: staffSearch || undefined,
        limit: 50,
      }),
    enabled: Boolean(authUser?.id && canReadStaff),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles', authUser?.id],
    queryFn: () => erpApi.listRoles(),
    enabled: Boolean(authUser?.id && canReadRoles),
  });

  const shiftTemplatesQuery = useQuery({
    queryKey: ['shift-templates', authUser?.id],
    queryFn: () => erpApi.listShiftTemplates(),
    enabled: Boolean(authUser?.id && canReadShifts),
  });

  const shiftsQuery = useQuery({
    queryKey: ['shifts', authUser?.id, scopedStoreFilter],
    queryFn: () => erpApi.listShifts({ storeId: scopedStoreFilter, limit: 50 }),
    enabled: Boolean(authUser?.id && canReadShifts),
  });

  React.useEffect(() => {
    if (counterStoreId) return;
    const fallback = scopedStoreFilter || accessibleStores[0]?.id || '';
    if (fallback) setCounterStoreId(fallback);
  }, [counterStoreId, scopedStoreFilter, accessibleStores]);

  React.useEffect(() => {
    if (scopedStoreFilter) setCounterStoreId(scopedStoreFilter);
  }, [scopedStoreFilter]);

  const countersQuery = useQuery({
    queryKey: ['pos-registers', authUser?.id, counterStoreId, 'manage'],
    queryFn: () => erpApi.listPosRegisters(counterStoreId),
    enabled: Boolean(authUser?.id && canReadRegisters && counterStoreId),
  });

  // Store Form State
  const [storeModalOpen, setStoreModalOpen] = React.useState(false);
  const [editingStore, setEditingStore] = React.useState<ApiStore | null>(null);
  const [sCode, setSCode] = React.useState('');
  const [sName, setSName] = React.useState('');
  const [sCity, setSCity] = React.useState('');
  const [sAddress, setSAddress] = React.useState('');
  const [sPhone, setSPhone] = React.useState('');
  const [sGstin, setSGstin] = React.useState('');
  const [sIs24x7, setSIs24x7] = React.useState(true);
  const [sGroceryEnabled, setSGroceryEnabled] = React.useState(true);
  const [sCafeEnabled, setSCafeEnabled] = React.useState(false);

  // Store Detail / Outlet Products Modal
  const [inspectStoreId, setInspectStoreId] = React.useState<string | null>(null);
  const inspectStoreQuery = useQuery({
    queryKey: ['store-detail', authUser?.id, inspectStoreId],
    queryFn: () => erpApi.getStore(inspectStoreId!),
    enabled: Boolean(authUser?.id && inspectStoreId),
  });
  const inspectStoreProductsQuery = useQuery({
    queryKey: ['store-products', authUser?.id, inspectStoreId],
    queryFn: () => erpApi.listStoreProducts(inspectStoreId!, { limit: 50 }),
    enabled: Boolean(authUser?.id && inspectStoreId && hasApiPermission('STORE_PRODUCT:READ', inspectStoreId)),
  });

  // Staff Create / Edit State
  const [empModalOpen, setEmpModalOpen] = React.useState(false);
  const [editingEmp, setEditingEmp] = React.useState<ApiEmployee | null>(null);
  const [eCode, setECode] = React.useState('');
  const [eName, setEName] = React.useState('');
  const [ePhone, setEPhone] = React.useState('');
  const [eEmail, setEEmail] = React.useState('');
  const [eDesignation, setEDesignation] = React.useState('');
  const [eJoinedAt, setEJoinedAt] = React.useState('');
  const [ePrimaryStore, setEPrimaryStore] = React.useState('');
  const [eStoreIds, setEStoreIds] = React.useState<string[]>([]);
  const [createdEmpForOnboarding, setCreatedEmpForOnboarding] = React.useState<ApiEmployee | null>(null);

  // Staff Account Activation / Password Reset / Placements / Role Assignments Modals
  const [activateEmp, setActivateEmp] = React.useState<ApiEmployee | null>(null);
  const [actEmail, setActEmail] = React.useState('');
  const [actPassword, setActPassword] = React.useState('');

  const [resetEmp, setResetEmp] = React.useState<ApiEmployee | null>(null);
  const [resetPass, setResetPass] = React.useState('');

  const [placementEmp, setPlacementEmp] = React.useState<ApiEmployee | null>(null);
  const [placePrimary, setPlacePrimary] = React.useState('');
  const [placeStores, setPlaceStores] = React.useState<string[]>([]);

  const [roleEmp, setRoleEmp] = React.useState<ApiEmployee | null>(null);
  const [selectedOrgRoleIds, setSelectedOrgRoleIds] = React.useState<number[]>([]);
  const [selectedStoreGrants, setSelectedStoreGrants] = React.useState<Record<string, number | ''>>({});
  const [rolePlaceStores, setRolePlaceStores] = React.useState<string[]>([]);
  const [rolePrimaryStore, setRolePrimaryStore] = React.useState<string>('');

  // Shift Create Modal
  const [shiftModalOpen, setShiftModalOpen] = React.useState(false);
  const [shStoreId, setShStoreId] = React.useState('');
  const [shEmployeeId, setShEmployeeId] = React.useState('');
  const [shTemplateId, setShTemplateId] = React.useState('');
  const [shDate, setShDate] = React.useState(new Date().toISOString().slice(0, 10));

  // Billing counters
  const [counterModalOpen, setCounterModalOpen] = React.useState(false);
  const [cCode, setCCode] = React.useState('');
  const [cName, setCName] = React.useState('');
  const [cKind, setCKind] = React.useState<'GROCERY' | 'CAFE'>('GROCERY');
  const [assignRegister, setAssignRegister] = React.useState<ApiPosRegister | null>(null);
  const [assignAdminIds, setAssignAdminIds] = React.useState<string[]>([]);
  const [assignPrimaryId, setAssignPrimaryId] = React.useState('');

  const stores = storesQuery.data?.data ?? [];
  const employees = staffQuery.data?.data ?? [];
  const roles = rolesQuery.data?.data ?? [];
  const shiftTemplates = shiftTemplatesQuery.data?.data ?? [];
  const shifts = shiftsQuery.data?.data ?? [];
  const counters = countersQuery.data?.data.registers ?? [];
  const openCounterSessions = countersQuery.data?.data.openSessions ?? [];
  const assignableCashiers = employees.filter(
    (e) =>
      e.isActive &&
      e.hasLoginAccount &&
      e.account?.id &&
      e.storePlacements.some((p) => p.storeId === counterStoreId)
  );

  const orgRoleTemplates = roles.filter((r) => r.scope === 'ORGANIZATION');
  const storeRoleTemplates = roles.filter((r) => r.scope === 'STORE');

  // Store mutations
  const saveStoreMut = useMutation({
    mutationFn: () => {
      const payload = {
        code: sCode.trim().toUpperCase(),
        name: sName.trim(),
        city: sCity.trim(),
        address: sAddress.trim(),
        phone: sPhone.trim(),
        gstin: sGstin.trim() || null,
        is24x7: sIs24x7,
        groceryEnabled: sGroceryEnabled,
        cafeEnabled: sCafeEnabled,
      };
      return editingStore
        ? erpApi.updateStore(editingStore.id, payload)
        : erpApi.createStore(payload);
    },
    onSuccess: async () => {
      toast.success(editingStore ? 'Outlet updated.' : 'Outlet created.');
      setStoreModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['stores'] });
      await queryClient.invalidateQueries({ queryKey: ['store-detail'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save outlet'),
  });

  const archiveStoreMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveStore(id),
    onSuccess: () => {
      toast.success('Outlet archived.');
      void queryClient.invalidateQueries({ queryKey: ['stores'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive outlet'),
  });

  const restoreStoreMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreStore(id),
    onSuccess: () => {
      toast.success('Outlet restored and active.');
      void queryClient.invalidateQueries({ queryKey: ['stores'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to restore outlet'),
  });

  // Staff mutations
  const saveStaffMut = useMutation({
    mutationFn: async () => {
      const joinedAtIso = toJoinedAtIso(eJoinedAt);
      if (editingEmp) {
        const updated = await erpApi.updateStaff(editingEmp.id, {
          name: eName.trim(),
          phone: ePhone.trim(),
          email: eEmail.trim() || null,
          designation: eDesignation.trim() || null,
          primaryStoreId: ePrimaryStore ? Number(ePrimaryStore) : null,
          ...(joinedAtIso ? { joinedAt: joinedAtIso } : {}),
        });
        if (canUpdateStaff) {
          await erpApi.updateStaffPlacements(editingEmp.id, {
            primaryStoreId: ePrimaryStore ? Number(ePrimaryStore) : null,
            storeIds: eStoreIds.map(Number),
          });
        }
        return updated;
      }
      return erpApi.createStaff({
        employeeCode: eCode.trim().toUpperCase(),
        name: eName.trim(),
        phone: ePhone.trim(),
        email: eEmail.trim() || null,
        designation: eDesignation.trim() || null,
        primaryStoreId: ePrimaryStore ? Number(ePrimaryStore) : null,
        storeIds: eStoreIds.map(Number),
        ...(joinedAtIso ? { joinedAt: joinedAtIso } : {}),
      });
    },
    onSuccess: (res) => {
      if (editingEmp) {
        toast.success('Employee profile & store assignments updated.');
        setEmpModalOpen(false);
      } else {
        toast.success('Employee created. Continue with login, roles, and shifts.');
        setEmpModalOpen(false);
        setCreatedEmpForOnboarding(res.data);
      }
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save employee'),
  });

  const archiveStaffMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveStaff(id),
    onSuccess: () => {
      toast.success('Staff member offboarded and portal sessions revoked.');
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to offboard staff'),
  });

  const restoreStaffMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreStaff(id),
    onSuccess: () => {
      toast.success('Staff member restored.');
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to restore staff'),
  });

  const activateAccountMut = useMutation({
    mutationFn: () =>
      erpApi.activateStaffAccount(activateEmp!.id, {
        email: actEmail.trim(),
        password: actPassword,
        mustChangePassword: true,
      }),
    onSuccess: () => {
      toast.success('Portal account activated (password change required on first login).');
      setActivateEmp(null);
      setActPassword('');
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Activation failed'),
  });

  const resetPasswordMut = useMutation({
    mutationFn: () =>
      erpApi.resetStaffPassword(resetEmp!.id, {
        newPassword: resetPass,
        mustChangePassword: true,
      }),
    onSuccess: () => {
      toast.success('Temporary password reset and existing sessions revoked.');
      setResetEmp(null);
      setResetPass('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Password reset failed'),
  });

  const placementsMut = useMutation({
    mutationFn: () =>
      erpApi.updateStaffPlacements(placementEmp!.id, {
        primaryStoreId: placePrimary ? Number(placePrimary) : null,
        storeIds: placeStores.map(Number),
      }),
    onSuccess: () => {
      toast.success('Outlet placements updated.');
      setPlacementEmp(null);
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Placement update failed'),
  });

  const assignmentsMut = useMutation({
    mutationFn: async () => {
      const storeIds = rolePlaceStores.map(Number);
      const storeGrants = Object.entries(selectedStoreGrants)
        .filter(([sid, rid]) => rid !== '' && rolePlaceStores.includes(sid))
        .map(([sid, rid]) => ({
          storeId: Number(sid),
          roleId: Number(rid),
          isPrimary: rolePrimaryStore ? sid === rolePrimaryStore : false,
        }));

      if (canUpdateStaff) {
        await erpApi.updateStaffPlacements(roleEmp!.id, {
          primaryStoreId: rolePrimaryStore ? Number(rolePrimaryStore) : null,
          storeIds,
        });
      }

      return erpApi.updateStaffAssignments(roleEmp!.id, {
        ...(isOrgWide ? { orgRoleIds: selectedOrgRoleIds } : {}),
        storeGrants,
      });
    },
    onSuccess: () => {
      toast.success('Access, outlet placements & roles updated.');
      setRoleEmp(null);
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Role update failed'),
  });

  const createShiftMut = useMutation({
    mutationFn: () => {
      const tpl = shiftTemplates.find((t) => t.id === shTemplateId);
      const startTime = tpl?.startTime || '09:00';
      const endTime = tpl?.endTime || '17:00';
      const startLocal = new Date(`${shDate}T${startTime}:00`);
      const endLocal = new Date(`${shDate}T${endTime}:00`);
      if (tpl?.crossesMidnight || endLocal <= startLocal) {
        endLocal.setDate(endLocal.getDate() + 1);
      }
      return erpApi.createShift({
        storeId: Number(shStoreId),
        employeeId: Number(shEmployeeId),
        shiftTemplateId: shTemplateId ? Number(shTemplateId) : null,
        businessDate: shDate,
        startsAt: startLocal.toISOString(),
        endsAt: endLocal.toISOString(),
      });
    },
    onSuccess: () => {
      toast.success('Shift scheduled.');
      setShiftModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to schedule shift'),
  });

  const updateShiftMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'COMPLETED' | 'ABSENT' | 'CANCELLED' }) =>
      erpApi.updateShift(id, { status }),
    onSuccess: () => {
      toast.success('Shift updated.');
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Shift update failed'),
  });

  const createCounterMut = useMutation({
    mutationFn: () =>
      erpApi.createPosRegister(counterStoreId, {
        code: cCode.trim().toUpperCase(),
        name: cName.trim(),
        registerKind: cKind,
      }),
    onSuccess: () => {
      toast.success('Billing counter created.');
      setCounterModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to create counter'),
  });

  const archiveCounterMut = useMutation({
    mutationFn: (registerId: string) => erpApi.archivePosRegister(counterStoreId, registerId),
    onSuccess: () => {
      toast.success('Billing counter archived.');
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive counter'),
  });

  const saveAssignmentsMut = useMutation({
    mutationFn: () => {
      if (!assignRegister) throw new Error('No counter selected');
      return erpApi.updatePosRegisterAssignments(counterStoreId, assignRegister.id, {
        assignments: assignAdminIds.map((adminId) => ({
          adminId: Number(adminId),
          isPrimary: adminId === assignPrimaryId,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Counter cashier assignments updated.');
      setAssignRegister(null);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to update assignments'),
  });

  const openCreateCounter = () => {
    const next = counters.length + 1;
    setCKind('GROCERY');
    setCCode(`TILL-${String(next).padStart(2, '0')}`);
    setCName(`Front Counter ${next}`);
    setCounterModalOpen(true);
  };

  const openAssignCounter = (reg: ApiPosRegister) => {
    setAssignRegister(reg);
    const ids = (reg.assignments ?? []).map((a) => a.adminId);
    setAssignAdminIds(ids);
    setAssignPrimaryId(reg.assignments?.find((a) => a.isPrimary)?.adminId || ids[0] || '');
  };

  const openCreateStore = () => {
    setEditingStore(null);
    setSCode(`FM-NEW-${stores.length + 1}`);
    setSName('');
    setSCity('');
    setSAddress('');
    setSPhone('');
    setSGstin('');
    setSIs24x7(true);
    setSGroceryEnabled(true);
    setSCafeEnabled(false);
    setStoreModalOpen(true);
  };

  const openEditStore = (st: ApiStore) => {
    setEditingStore(st);
    setSCode(st.code);
    setSName(st.name);
    setSCity(st.city);
    setSAddress(st.address);
    setSPhone(st.phone);
    setSGstin(st.gstin || '');
    setSIs24x7(st.is24x7);
    setSGroceryEnabled(st.groceryEnabled ?? true);
    setSCafeEnabled(st.cafeEnabled ?? false);
    setStoreModalOpen(true);
  };

  const openCreateStaff = () => {
    setEditingEmp(null);
    const defaultStore = scopedStoreFilter || accessibleStores[0]?.id || '';
    setECode(`FM-EMP-${String(1001 + employees.length).padStart(4, '0')}`);
    setEName('');
    setEPhone('');
    setEEmail('');
    setEDesignation('Cashier');
    setEJoinedAt(new Date().toISOString().slice(0, 10));
    setEPrimaryStore(defaultStore);
    setEStoreIds(defaultStore ? [defaultStore] : []);
    setEmpModalOpen(true);
  };

  const openEditStaff = (emp: ApiEmployee) => {
    setEditingEmp(emp);
    setECode(emp.employeeCode);
    setEName(emp.name);
    setEPhone(emp.phone);
    setEEmail(emp.email || '');
    setEDesignation(emp.designation || '');
    setEJoinedAt(joinedAtToDateInput(emp.joinedAt));
    setEPrimaryStore(emp.primaryStoreId || '');
    setEStoreIds(emp.storePlacements.map((p) => p.storeId));
    setEmpModalOpen(true);
  };

  const openRoleGrantsModal = (emp: ApiEmployee) => {
    setRoleEmp(emp);
    setSelectedOrgRoleIds((emp.account?.orgRoles ?? []).map((r) => Number(r.roleId)));
    const placedIds = new Set(emp.storePlacements.map((p) => p.storeId));
    const map: Record<string, number | ''> = {};
    accessibleStores.forEach((s) => {
      const existing = emp.account?.storeRoles.find((sr) => sr.storeId === s.id);
      if (existing) placedIds.add(s.id);
      map[s.id] = existing ? Number(existing.roleId) : '';
    });
    setRolePlaceStores([...placedIds]);
    setRolePrimaryStore(emp.primaryStoreId || '');
    setSelectedStoreGrants(map);
  };

  const visibleTabs: Array<[TabKey, string]> = [
    ...(canReadStores ? ([['stores', `Outlets (${stores.length})`]] as Array<[TabKey, string]>) : []),
    ...(canReadStaff ? ([['staff', `Employees (${employees.length})`]] as Array<[TabKey, string]>) : []),
    ...(canReadRegisters
      ? ([['counters', `Billing Counters (${counters.length})`]] as Array<[TabKey, string]>)
      : []),
    ...(canReadShifts ? ([['shifts', `Shifts (${shifts.length})`]] as Array<[TabKey, string]>) : []),
    ...(canReadRoles ? ([['roles', 'Roles & Permissions']] as Array<[TabKey, string]>) : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Outlets, Employees &amp; Access Control</h1>
          <p className="text-xs text-muted-foreground">
            Super Admin manages employee profiles, store assignments, portal login, roles/permissions, and
            shift timings. Staff/shifts/counters follow the header outlet filter.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          {canCreateStore && (
            <Button variant="outline" size="sm" onClick={openCreateStore}>
              <Plus className="h-3.5 w-3.5" /> Add Outlet
            </Button>
          )}
          {canCreateStaff && (
            <Button size="sm" onClick={openCreateStaff}>
              <Plus className="h-3.5 w-3.5" /> Add Employee
            </Button>
          )}
          {canCreateShift && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShStoreId(scopedStoreFilter || accessibleStores[0]?.id || '');
                setShEmployeeId(employees[0]?.id || '');
                setShTemplateId(shiftTemplates[0]?.id || '');
                setShiftModalOpen(true);
              }}
            >
              <CalendarClock className="h-3.5 w-3.5" /> Schedule Shift
            </Button>
          )}
          {canCreateRegisters && tab === 'counters' && (
            <Button size="sm" onClick={openCreateCounter} disabled={!counterStoreId}>
              <Monitor className="h-3.5 w-3.5" /> Add Counter
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {visibleTabs.map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === k ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* OUTLETS TAB */}
      {tab === 'stores' && canReadStores && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {storesQuery.isLoading && (
            <div className="col-span-3 py-8 text-center text-xs text-muted-foreground">
              <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading outlets...
            </div>
          )}
          {stores.map((st) => {
            const canEditThis = hasApiPermission('STORE:UPDATE', st.id);
            return (
              <div key={st.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <Badge tone="emerald" className="font-mono">
                    {st.code}
                  </Badge>
                  <Badge tone={st.isActive ? 'emerald' : 'slate'}>
                    {st.isActive ? 'Active' : 'Archived'}
                  </Badge>
                </div>
                <div className="text-sm font-semibold">{st.name}</div>
                <div className="text-muted-foreground">
                  {st.city} · {st.address}
                </div>
                <div className="text-[11px] font-mono text-muted-foreground">
                  {st.phone} {st.gstin ? `· GSTIN: ${st.gstin}` : ''}
                </div>
                <div className="flex flex-wrap gap-1.5 border-t border-border pt-2.5">
                  <Button variant="outline" size="sm" onClick={() => setInspectStoreId(st.id)}>
                    <StoreIcon className="h-3.5 w-3.5" /> Details &amp; Products
                  </Button>
                  {canEditThis && st.isActive && (
                    <Button variant="ghost" size="sm" onClick={() => openEditStore(st)}>
                      <Edit2 className="h-3.5 w-3.5" /> Edit
                    </Button>
                  )}
                  {canArchiveStore && st.isActive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={archiveStoreMut.isPending}
                      onClick={() => archiveStoreMut.mutate(st.id)}
                      title="Archive outlet"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {canArchiveStore && !st.isActive && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={restoreStoreMut.isPending}
                      onClick={() => restoreStoreMut.mutate(st.id)}
                      title="Restore outlet"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* STAFF TAB */}
      {tab === 'staff' && canReadStaff && (
        <div className="space-y-3">
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-[11px] text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Employee onboarding (Super Admin):</strong> 1) Add profile
            (name, phone, email, designation, joining date, stores) → 2) Activate Login → 3) Assign Roles &amp;
            permissions → 4) Schedule Shifts. Org-wide roles require Super Admin / Store Owner.
          </div>
          <div className="flex items-center justify-between gap-2">
            <Input
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Search employees by name, code, phone, or email..."
              className="w-72"
            />
            <span className="text-[11px] text-muted-foreground">
              {scopedStoreFilter ? 'Filtered to selected outlet' : 'Showing all authorized outlets'}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Joined</th>
                  <th className="px-3 py-2.5">Outlet Placements</th>
                  <th className="px-3 py-2.5">Portal Account &amp; Grants</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {staffQuery.isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading employees...
                    </td>
                  </tr>
                ) : employees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      No employees found. Use <strong>Add Employee</strong> to create a profile.
                    </td>
                  </tr>
                ) : (
                  employees.map((e) => (
                    <tr key={e.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2 font-medium">
                        {e.name}
                        <div className="text-[11px] text-muted-foreground">
                          {e.employeeCode} · {e.phone}
                          {e.email ? ` · ${e.email}` : ''}
                          {e.designation ? ` · ${e.designation}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                        {e.joinedAt ? formatDate(e.joinedAt) : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {e.storePlacements.length > 0 ? (
                            e.storePlacements.map((p) => (
                              <Badge
                                key={p.storeId}
                                tone={p.storeId === e.primaryStoreId ? 'emerald' : 'slate'}
                              >
                                {p.storeCode || p.storeId}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted-foreground">Unplaced</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {e.account ? (
                          <div className="space-y-1">
                            <div className="text-[11px] font-mono">{e.account.email}</div>
                            <div className="flex flex-wrap gap-1">
                              {e.account.orgRoles.map((r) => (
                                <Badge key={r.roleId} tone="blue">
                                  Org: {r.roleName}
                                </Badge>
                              ))}
                              {e.account.storeRoles.map((sr) => (
                                <Badge key={`${sr.storeId}-${sr.roleId}`} tone="emerald">
                                  {sr.storeCode}: {sr.roleName}
                                </Badge>
                              ))}
                              {e.account.orgRoles.length === 0 && e.account.storeRoles.length === 0 && (
                                <Badge tone="amber">No active grants</Badge>
                              )}
                            </div>
                          </div>
                        ) : (
                          <Badge tone="slate">Directory only (no login)</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={e.isActive ? 'emerald' : 'red'}>
                          {e.isActive ? 'Active' : 'Offboarded'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        {e.isActive ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {canUpdateStaff && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditStaff(e)}
                                title="Edit profile"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canUpdateStaff && (!e.hasLoginAccount || !canManageAdminRoles) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setPlacementEmp(e);
                                  setPlacePrimary(e.primaryStoreId || '');
                                  setPlaceStores(e.storePlacements.map((p) => p.storeId));
                                }}
                                title="Outlet placements"
                              >
                                <Users className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {!e.hasLoginAccount && canActivateAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setActivateEmp(e);
                                  setActEmail(e.email || '');
                                  setActPassword('');
                                }}
                              >
                                <UserCheck className="h-3 w-3" /> Activate Login
                              </Button>
                            )}
                            {e.hasLoginAccount && canManageAdminRoles && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openRoleGrantsModal(e)}
                                >
                                  <ShieldCheck className="h-3 w-3" /> Roles
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                    setResetEmp(e);
                                    setResetPass('');
                                  }}
                                  title="Reset temporary password"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                            {canArchiveStaff && (
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={archiveStaffMut.isPending}
                                onClick={() => archiveStaffMut.mutate(e.id)}
                                title="Offboard staff"
                              >
                                <Archive className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            )}
                          </div>
                        ) : (
                          canArchiveStaff && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={restoreStaffMut.isPending}
                              onClick={() => restoreStaffMut.mutate(e.id)}
                              title="Restore staff"
                            >
                              <RotateCcw className="h-3 w-3" /> Restore
                            </Button>
                          )
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BILLING COUNTERS TAB */}
      {tab === 'counters' && canReadRegisters && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground max-w-2xl">
              Each outlet can have multiple POS billing counters. Assign cashiers with portal login so they can
              open only their assigned tills (managers with counter create/approve can open any till).
            </p>
            <Select
              value={counterStoreId}
              onChange={(e) => setCounterStoreId(e.target.value)}
              className="w-56"
            >
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Session</th>
                  <th className="px-3 py-2.5">Assigned cashiers</th>
                  <th className="px-3 py-2.5">Permissions</th>
                  {canCreateRegisters && <th className="px-3 py-2.5">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {countersQuery.isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading counters...
                    </td>
                  </tr>
                ) : counters.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      No billing counters for this outlet. Create TILL-01 / TILL-02 to start multi-counter POS.
                    </td>
                  </tr>
                ) : (
                  counters.map((r) => {
                    const open = openCounterSessions.find((s) => s.registerId === r.id);
                    return (
                      <tr key={r.id} className="hover:bg-muted/40">
                        <td className="px-3 py-2 font-mono font-semibold">{r.code}</td>
                        <td className="px-3 py-2">{r.name}</td>
                        <td className="px-3 py-2">
                          {open ? (
                            <Badge tone="emerald">
                              Open · {formatINR(open.liveDrawerCash)}
                            </Badge>
                          ) : (
                            <Badge tone="slate">Closed</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {(r.assignments ?? []).length === 0 ? (
                            <span className="text-muted-foreground">Unassigned</span>
                          ) : (
                            <div className="space-y-0.5">
                              {(r.assignments ?? []).map((a) => (
                                <div key={a.adminId}>
                                  <span className="font-medium">{a.adminName}</span>
                                  {a.isPrimary ? (
                                    <Badge tone="blue" className="ml-1 text-[9px]">
                                      Primary
                                    </Badge>
                                  ) : null}
                                  <div className="text-[10px] text-muted-foreground">
                                    {[a.employeeCode, a.designation].filter(Boolean).join(' · ') || a.adminEmail}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-muted-foreground">
                          Needs <span className="font-mono">SALE:CREATE</span> +{' '}
                          <span className="font-mono">POS_REGISTER:UPDATE</span> (or assignment) to bill
                        </td>
                        {canCreateRegisters && (
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap gap-1">
                              <Button variant="outline" size="sm" onClick={() => openAssignCounter(r)}>
                                <UserCheck className="h-3 w-3" /> Assign
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={archiveCounterMut.isPending || Boolean(open)}
                                title={open ? 'Close the till before archiving' : 'Archive counter'}
                                onClick={() => {
                                  if (confirm(`Archive counter ${r.code}?`)) {
                                    archiveCounterMut.mutate(r.id);
                                  }
                                }}
                              >
                                <Archive className="h-3 w-3" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHIFTS TAB */}
      {tab === 'shifts' && canReadShifts && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Business Date</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Staff Member</th>
                <th className="px-3 py-2.5">Window</th>
                <th className="px-3 py-2.5">Status</th>
                {canUpdateShift && <th className="px-3 py-2.5">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {shifts.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2 font-mono">{s.businessDate}</td>
                  <td className="px-3 py-2">{s.storeName}</td>
                  <td className="px-3 py-2 font-medium">
                    {s.employeeName}{' '}
                    <span className="text-[11px] text-muted-foreground">({s.employeeCode})</span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-muted-foreground">
                    {s.shiftTemplateName ? `${s.shiftTemplateName} · ` : ''}
                    {new Date(s.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                    {new Date(s.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      tone={
                        s.status === 'COMPLETED'
                          ? 'emerald'
                          : s.status === 'SCHEDULED'
                          ? 'blue'
                          : 'slate'
                      }
                    >
                      {s.status}
                    </Badge>
                  </td>
                  {canUpdateShift && (
                    <td className="px-3 py-2">
                      {s.status === 'SCHEDULED' && (
                        <div className="flex gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => updateShiftMut.mutate({ id: s.id, status: 'COMPLETED' })}
                          >
                            Complete
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => updateShiftMut.mutate({ id: s.id, status: 'CANCELLED' })}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {shifts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                    No shifts scheduled in the current outlet scope.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ROLES MATRIX TAB (Read-only API Reference) */}
      {tab === 'roles' && canReadRoles && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {roles.map((r) => {
            const isExpanded = Boolean(expandedRoles[r.id]);
            const visiblePerms = isExpanded ? r.permissions : r.permissions.slice(0, 10);
            return (
              <div key={r.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{r.name}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">
                      {r.permissions.length} perms
                    </span>
                    <Badge tone={r.scope === 'ORGANIZATION' ? 'blue' : 'emerald'}>{r.scope}</Badge>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-muted-foreground">{r.roleType}</div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {visiblePerms.map((p) => (
                    <Badge key={p.key} tone="slate" className="text-[10px]">
                      {p.name}
                    </Badge>
                  ))}
                  {r.permissions.length > 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRoles((prev) => ({ ...prev, [r.id]: !isExpanded }))
                      }
                      className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted cursor-pointer"
                    >
                      {isExpanded ? 'Show less' : `+${r.permissions.length - 10} more`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Store Create / Edit Modal */}
      <Dialog
        open={storeModalOpen}
        onClose={() => setStoreModalOpen(false)}
        title={editingStore ? `Edit Outlet — ${editingStore.code}` : 'Create Outlet'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveStoreMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Outlet Code *</label>
              <Input value={sCode} onChange={(e) => setSCode(e.target.value)} required />
            </div>
            <div>
              <label className="font-medium">City *</label>
              <Input value={sCity} onChange={(e) => setSCity(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="font-medium">Outlet Name *</label>
            <Input value={sName} onChange={(e) => setSName(e.target.value)} required />
          </div>
          <div>
            <label className="font-medium">Address *</label>
            <Input value={sAddress} onChange={(e) => setSAddress(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Phone *</label>
              <Input value={sPhone} onChange={(e) => setSPhone(e.target.value)} required />
            </div>
            <div>
              <label className="font-medium">GSTIN</label>
              <Input value={sGstin} onChange={(e) => setSGstin(e.target.value)} />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sIs24x7}
              onChange={(e) => setSIs24x7(e.target.checked)}
              className="accent-emerald-600"
            />
            24/7 Operations
          </label>
          <div className="rounded-md border border-border bg-muted/20 p-2 space-y-2">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Outlet modules</div>
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={sGroceryEnabled}
                onChange={(e) => setSGroceryEnabled(e.target.checked)}
                className="accent-emerald-600"
              />
              Grocery POS
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={sCafeEnabled}
                onChange={(e) => setSCafeEnabled(e.target.checked)}
                className="accent-emerald-600"
              />
              Cafe (menu + counter billing)
            </label>
            <p className="text-[11px] text-muted-foreground">
              Hybrid outlets can run both. Enable cafe, then configure Cafe Menu.
            </p>
          </div>
          <Button type="submit" className="w-full" disabled={saveStoreMut.isPending}>
            {saveStoreMut.isPending ? 'Saving...' : editingStore ? 'Save Changes' : 'Create Outlet'}
          </Button>
        </form>
      </Dialog>

      {/* Store Detail & Catalog Overrides Modal */}
      <Dialog
        open={Boolean(inspectStoreId)}
        onClose={() => setInspectStoreId(null)}
        title={`Outlet Details — ${inspectStoreQuery.data?.data.code || ''}`}
      >
        <div className="space-y-3 text-xs">
          {inspectStoreQuery.data?.data && (
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1">
              <div className="font-semibold text-sm">{inspectStoreQuery.data.data.name}</div>
              <div className="text-muted-foreground">{inspectStoreQuery.data.data.address}</div>
              <div className="text-[11px] text-muted-foreground">
                Phone: {inspectStoreQuery.data.data.phone} · Timezone:{' '}
                {inspectStoreQuery.data.data.timezone || 'Org Default'}
              </div>
            </div>
          )}
          <div className="font-semibold">Outlet Catalog Overrides</div>
          {inspectStoreProductsQuery.isLoading ? (
            <div className="py-4 text-center text-muted-foreground">Loading outlet products...</div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-border rounded-md border border-border">
              {(inspectStoreProductsQuery.data?.data ?? []).map((sp) => (
                <div key={sp.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <div className="font-medium">{sp.product.name}</div>
                    <div className="text-[11px] text-muted-foreground font-mono">{sp.product.sku}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{formatINR(sp.effectiveSellingPrice)}</span>
                    <Badge tone={sp.isAvailable ? 'emerald' : 'red'}>
                      {sp.isAvailable ? 'Available' : 'Unavailable'}
                    </Badge>
                  </div>
                </div>
              ))}
              {(inspectStoreProductsQuery.data?.data ?? []).length === 0 && (
                <div className="p-4 text-center text-muted-foreground">
                  No outlet overrides configured yet. Set overrides from the Products page.
                </div>
              )}
            </div>
          )}
        </div>
      </Dialog>

      {/* Create / Edit Employee Modal */}
      <Dialog
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? `Edit Employee — ${editingEmp.employeeCode}` : 'Add Employee'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (eName.trim().length < 2) {
              toast.error('Enter employee name');
              return;
            }
            if (ePhone.trim().length < 6) {
              toast.error('Enter a valid phone number');
              return;
            }
            if (eStoreIds.length === 0) {
              toast.error('Assign at least one store');
              return;
            }
            saveStaffMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          {!editingEmp && (
            <div>
              <label className="font-medium">Employee Code *</label>
              <Input
                value={eCode}
                onChange={(e) => setECode(e.target.value.toUpperCase())}
                className="font-mono"
                required
              />
            </div>
          )}
          <div>
            <label className="font-medium">Full Name *</label>
            <Input value={eName} onChange={(e) => setEName(e.target.value)} required autoComplete="off" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Phone *</label>
              <Input
                value={ePhone}
                onChange={(e) => setEPhone(formatPhoneMask(e.target.value))}
                placeholder="222-222-2222"
                inputMode="numeric"
                required
              />
            </div>
            <div>
              <label className="font-medium">Email</label>
              <Input
                type="email"
                value={eEmail}
                onChange={(e) => setEEmail(e.target.value)}
                placeholder="staff@freshmart.in"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Designation</label>
              <Input
                list="employee-designation-presets"
                value={eDesignation}
                onChange={(e) => setEDesignation(e.target.value)}
                placeholder="e.g. Cashier"
              />
              <datalist id="employee-designation-presets">
                {DESIGNATION_PRESETS.filter((d) => d !== 'Other').map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="font-medium">Joining Date</label>
              <Input
                type="date"
                value={eJoinedAt}
                onChange={(e) => setEJoinedAt(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="font-medium">Primary / Assigned Store *</label>
            <Select
              value={ePrimaryStore}
              onChange={(e) => {
                const next = e.target.value;
                setEPrimaryStore(next);
                if (next && !eStoreIds.includes(next)) {
                  setEStoreIds((prev) => [...prev, next]);
                }
              }}
            >
              <option value="">Select primary store…</option>
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <label className="font-medium">Assigned Stores *</label>
            <div className="grid grid-cols-1 gap-1 rounded-md border border-border p-2 max-h-40 overflow-y-auto">
              {accessibleStores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eStoreIds.includes(s.id)}
                    onChange={(ev) =>
                      setEStoreIds((prev) =>
                        ev.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                      )
                    }
                    className="accent-emerald-600"
                  />
                  {s.name} ({s.code})
                  {s.id === ePrimaryStore ? (
                    <Badge tone="emerald" className="ml-auto">
                      Primary
                    </Badge>
                  ) : null}
                </label>
              ))}
            </div>
            <p className="text-[10px] text-muted-foreground">
              Roles &amp; permissions are set after Activate Login. Shift timings are scheduled on the Shifts
              tab.
            </p>
          </div>
          <Button type="submit" className="w-full" disabled={saveStaffMut.isPending}>
            {saveStaffMut.isPending
              ? 'Saving...'
              : editingEmp
                ? 'Save Employee'
                : 'Create Employee'}
          </Button>
        </form>
      </Dialog>

      {/* Post-create onboarding helper */}
      <Dialog
        open={Boolean(createdEmpForOnboarding)}
        onClose={() => setCreatedEmpForOnboarding(null)}
        title="Employee created — next steps"
      >
        {createdEmpForOnboarding && (
          <div className="space-y-3 text-xs">
            <p>
              <strong>{createdEmpForOnboarding.name}</strong> ({createdEmpForOnboarding.employeeCode}) is in
              the directory. Complete access so they can use the ERP:
            </p>
            <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
              <li>Activate portal login (email + temporary password)</li>
              <li>Assign store / org roles &amp; permissions</li>
              <li>Schedule shift timings on the Shifts tab</li>
            </ol>
            <div className="flex flex-col gap-2">
              {canActivateAdmin && (
                <Button
                  onClick={() => {
                    setActivateEmp(createdEmpForOnboarding);
                    setActEmail(createdEmpForOnboarding.email || '');
                    setActPassword('');
                    setCreatedEmpForOnboarding(null);
                  }}
                >
                  <UserCheck className="h-3.5 w-3.5" /> Activate Login now
                </Button>
              )}
              {canManageAdminRoles && (
                <Button
                  variant="outline"
                  onClick={() => {
                    openRoleGrantsModal(createdEmpForOnboarding);
                    setCreatedEmpForOnboarding(null);
                  }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Assign roles later
                </Button>
              )}
              <Button variant="ghost" onClick={() => setCreatedEmpForOnboarding(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Activate Portal Account Modal */}
      <Dialog
        open={Boolean(activateEmp)}
        onClose={() => setActivateEmp(null)}
        title={`Activate Login — ${activateEmp?.name || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            activateAccountMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Work Email *</label>
            <Input
              type="email"
              value={actEmail}
              onChange={(e) => setActEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="font-medium">Temporary Password (min 8 chars, max 72 UTF-8 bytes) *</label>
            <PasswordInput
              value={actPassword}
              onChange={(e) => setActPassword(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="w-full" disabled={activateAccountMut.isPending}>
            {activateAccountMut.isPending ? 'Activating...' : 'Activate Portal Login'}
          </Button>
        </form>
      </Dialog>

      {/* Reset Temporary Password Modal */}
      <Dialog
        open={Boolean(resetEmp)}
        onClose={() => setResetEmp(null)}
        title={`Reset Password — ${resetEmp?.name || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetPasswordMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <p className="text-muted-foreground">
            Sets a temporary password, forces change on next login, and revokes all active sessions.
          </p>
          <div>
            <label className="font-medium">Temporary Password (min 8 chars, max 72 UTF-8 bytes) *</label>
            <PasswordInput
              value={resetPass}
              onChange={(e) => setResetPass(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="w-full" disabled={resetPasswordMut.isPending}>
            {resetPasswordMut.isPending ? 'Resetting...' : 'Reset Temporary Password'}
          </Button>
        </form>
      </Dialog>

      {/* Staff Placements Modal */}
      <Dialog
        open={Boolean(placementEmp)}
        onClose={() => setPlacementEmp(null)}
        title={`Outlet Placements — ${placementEmp?.name || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            placementsMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Primary Outlet</label>
            <Select value={placePrimary} onChange={(e) => setPlacePrimary(e.target.value)}>
              <option value="">None</option>
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <label className="font-medium">Active Outlet Placements</label>
            <p className="text-[11px] text-muted-foreground">
              Unchecking an outlet also revokes its store-level RBAC role grant for this staff member.
            </p>
            <div className="space-y-1 rounded-md border border-border p-2">
              {accessibleStores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={placeStores.includes(s.id)}
                    onChange={(ev) =>
                      setPlaceStores((prev) =>
                        ev.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                      )
                    }
                    className="accent-emerald-600"
                  />
                  {s.name} ({s.code})
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={placementsMut.isPending}>
            Save Placements
          </Button>
        </form>
      </Dialog>

      {/* Unified Access, Outlet Placements & Roles Modal */}
      <Dialog
        open={Boolean(roleEmp)}
        onClose={() => setRoleEmp(null)}
        title={`Access & Roles — ${roleEmp?.name || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignmentsMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          {isOrgWide && (
            <div className="space-y-1">
              <label className="font-medium">Organization-Wide Roles</label>
              <div className="space-y-1 rounded-md border border-border p-2">
                {orgRoleTemplates.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedOrgRoleIds.includes(Number(r.id))}
                      onChange={(ev) => {
                        const rid = Number(r.id);
                        setSelectedOrgRoleIds((prev) =>
                          ev.target.checked ? [...prev, rid] : prev.filter((id) => id !== rid)
                        );
                      }}
                      className="accent-emerald-600"
                    />
                    {r.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          {canUpdateStaff && (
            <div>
              <label className="font-medium">Primary Outlet</label>
              <Select
                value={rolePrimaryStore}
                onChange={(e) => {
                  const sid = e.target.value;
                  setRolePrimaryStore(sid);
                  if (sid && !rolePlaceStores.includes(sid)) {
                    setRolePlaceStores((prev) => [...prev, sid]);
                  }
                }}
              >
                <option value="">None</option>
                {accessibleStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <label className="font-medium">Outlet Placements &amp; Roles</label>
            <div className="space-y-2 rounded-md border border-border p-2">
              {accessibleStores
                .filter((s) => hasApiPermission('ADMIN:UPDATE', s.id))
                .map((s) => {
                  const isPlaced = rolePlaceStores.includes(s.id);
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={isPlaced}
                          onChange={(ev) => {
                            const checked = ev.target.checked;
                            setRolePlaceStores((prev) =>
                              checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                            );
                            if (!checked) {
                              setSelectedStoreGrants((prev) => ({ ...prev, [s.id]: '' }));
                              if (rolePrimaryStore === s.id) setRolePrimaryStore('');
                            }
                          }}
                          className="accent-emerald-600 shrink-0"
                        />
                        <span className="truncate font-medium">
                          {s.name} ({s.code})
                        </span>
                      </label>
                      <Select
                        value={selectedStoreGrants[s.id] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : '';
                          setSelectedStoreGrants((prev) => ({ ...prev, [s.id]: val }));
                          if (val !== '' && !rolePlaceStores.includes(s.id)) {
                            setRolePlaceStores((prev) => [...prev, s.id]);
                          }
                        }}
                        className="w-44 shrink-0"
                      >
                        <option value="">
                          {isPlaced ? 'Placement only (no role)' : 'No access'}
                        </option>
                        {storeRoleTemplates.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                })}
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={assignmentsMut.isPending}>
            {assignmentsMut.isPending ? 'Saving...' : 'Save Role Assignments'}
          </Button>
        </form>
      </Dialog>

      {/* Schedule Shift Modal */}
      <Dialog
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title="Schedule Staff Shift"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createShiftMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Outlet *</label>
            <Select value={shStoreId} onChange={(e) => setShStoreId(e.target.value)} required>
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="font-medium">Staff Member *</label>
            <Select value={shEmployeeId} onChange={(e) => setShEmployeeId(e.target.value)} required>
              {employees
                .filter((e) => e.isActive)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.employeeCode})
                  </option>
                ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Shift Template</label>
              <Select value={shTemplateId} onChange={(e) => setShTemplateId(e.target.value)}>
                {shiftTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.startTime}–{t.endTime}{t.crossesMidnight ? ' +1d' : ''})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="font-medium">Business Date *</label>
              <Input type="date" value={shDate} onChange={(e) => setShDate(e.target.value)} required />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={createShiftMut.isPending}>
            {createShiftMut.isPending ? 'Scheduling...' : 'Create Shift'}
          </Button>
        </form>
      </Dialog>

      {/* Create Billing Counter */}
      <Dialog
        open={counterModalOpen}
        onClose={() => setCounterModalOpen(false)}
        title="Add Billing Counter"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCounterMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <p className="text-muted-foreground">
            Outlet:{' '}
            <span className="font-medium text-foreground">
              {accessibleStores.find((s) => s.id === counterStoreId)?.name || counterStoreId}
            </span>
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="font-medium">Counter type *</label>
              <Select
                value={cKind}
                onChange={(e) => {
                  const nextKind = e.target.value as 'GROCERY' | 'CAFE';
                  setCKind(nextKind);
                  if (nextKind === 'CAFE' && cCode.startsWith('TILL-')) {
                    const cafeCount = counters.filter((c) => c.registerKind === 'CAFE').length + 1;
                    setCCode(`CAFE-${String(cafeCount).padStart(2, '0')}`);
                    setCName(`Cafe Counter ${cafeCount}`);
                  } else if (nextKind === 'GROCERY' && cCode.startsWith('CAFE-')) {
                    const tillCount = counters.filter((c) => c.registerKind !== 'CAFE').length + 1;
                    setCCode(`TILL-${String(tillCount).padStart(2, '0')}`);
                    setCName(`Front Counter ${tillCount}`);
                  }
                }}
              >
                <option value="GROCERY">Grocery POS Counter (TILL)</option>
                <option value="CAFE">Cafe Billing Counter (CAFE)</option>
              </Select>
            </div>
            <div>
              <label className="font-medium">Counter code *</label>
              <Input
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="TILL-03"
                required
              />
            </div>
            <div>
              <label className="font-medium">Display name *</label>
              <Input
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Front Counter 3"
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={createCounterMut.isPending}>
            {createCounterMut.isPending ? 'Creating...' : 'Create Counter'}
          </Button>
        </form>
      </Dialog>

      {/* Assign Cashiers to Counter */}
      <Dialog
        open={Boolean(assignRegister)}
        onClose={() => setAssignRegister(null)}
        title={`Assign cashiers — ${assignRegister?.code || ''}`}
      >
        {assignRegister && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveAssignmentsMut.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-muted-foreground">
              Only employees with portal login and placement at this outlet can be assigned. Cashiers without
              manager override can open only assigned counters.
            </p>
            {assignableCashiers.length === 0 ? (
              <div className="rounded-md bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-400">
                No eligible cashiers at this outlet. Activate login and assign store placement first.
              </div>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border border-border p-2">
                {assignableCashiers.map((e) => {
                  const adminId = e.account!.id;
                  const checked = assignAdminIds.includes(adminId);
                  return (
                    <label
                      key={e.id}
                      className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(ev) => {
                            setAssignAdminIds((prev) => {
                              const next = ev.target.checked
                                ? [...prev, adminId]
                                : prev.filter((id) => id !== adminId);
                              if (!next.includes(assignPrimaryId)) {
                                setAssignPrimaryId(next[0] || '');
                              }
                              return next;
                            });
                          }}
                        />
                        <span>
                          <span className="font-medium">{e.name}</span>
                          <span className="ml-1 text-muted-foreground">
                            ({e.employeeCode}
                            {e.designation ? ` · ${e.designation}` : ''})
                          </span>
                        </span>
                      </span>
                      {checked && (
                        <button
                          type="button"
                          className={`text-[10px] uppercase ${
                            assignPrimaryId === adminId
                              ? 'font-semibold text-emerald-600'
                              : 'text-muted-foreground'
                          }`}
                          onClick={() => setAssignPrimaryId(adminId)}
                        >
                          {assignPrimaryId === adminId ? 'Primary' : 'Make primary'}
                        </button>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={saveAssignmentsMut.isPending || assignableCashiers.length === 0}
            >
              {saveAssignmentsMut.isPending ? 'Saving...' : 'Save Assignments'}
            </Button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
