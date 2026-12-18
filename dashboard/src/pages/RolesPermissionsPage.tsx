import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { useErpStore } from '@/store/useErpStore';
import type { ApiPermissionItem, ApiRoleTemplate } from '@/types/api';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const GROUP_ORDER: string[] = [
  'DASHBOARD',
  'SALE',
  'POS_REGISTER',
  'CAFE_MENU',
  'RETURN',
  'PRODUCT',
  'CATEGORY',
  'BRAND',
  'STORE_PRODUCT',
  'STOCK',
  'CUSTOMER',
  'OFFER',
  'SUPPLIER',
  'PURCHASE_ORDER',
  'TRANSFER',
  'EXPENSE',
  'STORE',
  'EMPLOYEE',
  'SHIFT',
  'ADMIN',
  'ROLE',
  'PERMISSION',
  'REPORT',
  'AUDIT_LOG',
  'ORGANIZATION',
  'SETTING',
];

const GROUP_LABELS: Record<string, string> = {
  DASHBOARD: 'DASHBOARD',
  SALE: 'POS & SALES',
  POS_REGISTER: 'BILLING COUNTERS',
  CAFE_MENU: 'CAFE MENU',
  RETURN: 'RETURNS & REFUNDS',
  PRODUCT: 'PRODUCTS',
  CATEGORY: 'CATEGORIES',
  BRAND: 'BRANDS',
  STORE_PRODUCT: 'OUTLET PRICING & AVAILABILITY',
  STOCK: 'INVENTORY & STOCK',
  CUSTOMER: 'CUSTOMERS',
  OFFER: 'OFFERS & COUPONS',
  SUPPLIER: 'SUPPLIERS',
  PURCHASE_ORDER: 'PURCHASE ORDERS',
  TRANSFER: 'STOCK TRANSFERS',
  EXPENSE: 'EXPENSES',
  STORE: 'STORES & OUTLETS',
  EMPLOYEE: 'STAFF DIRECTORY',
  SHIFT: 'STAFF SHIFTS',
  ADMIN: 'PORTAL ACCOUNTS & ACCESS',
  ROLE: 'ROLES',
  PERMISSION: 'PERMISSIONS',
  REPORT: 'REPORTS & ANALYTICS',
  AUDIT_LOG: 'AUDIT LOGS',
  ORGANIZATION: 'ORGANIZATION',
  SETTING: 'SYSTEM SETTINGS',
};

const ROLE_ICON_TONES: Record<string, string> = {
  SUPER_ADMIN: 'bg-rose-50 text-rose-600 border-rose-200',
  STORE_OWNER: 'bg-amber-50 text-amber-600 border-amber-200',
  STORE_MANAGER: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  INVENTORY_MANAGER: 'bg-violet-50 text-violet-600 border-violet-200',
  ACCOUNTANT: 'bg-sky-50 text-sky-600 border-sky-200',
  CASHIER: 'bg-emerald-50 text-emerald-600 border-emerald-200',
};

function formatPermissionTitle(p: ApiPermissionItem): string {
  if (p.description) return p.description;
  const action = p.action.charAt(0) + p.action.slice(1).toLowerCase();
  const res = p.resource
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
  return `${action} ${res}`;
}

function ToggleSwitch({
  checked,
  disabled,
  onChange,
  title,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange();
      }}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
        checked ? 'bg-primary' : 'bg-muted-foreground/25',
        disabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0'
        )}
      />
    </button>
  );
}

interface RoleCardProps {
  role: ApiRoleTemplate;
  groupedPermissions: Array<{ resource: string; label: string; items: ApiPermissionItem[] }>;
  totalPermissions: number;
  globalSearch: string;
  canUpdateRoles: boolean;
  isSaving: boolean;
  onUpdatePermissions: (roleId: string, permissionKeys: string[]) => void;
}

function RolePermissionCard({
  role,
  groupedPermissions,
  totalPermissions,
  globalSearch,
  canUpdateRoles,
  isSaving,
  onUpdatePermissions,
}: RoleCardProps) {
  const [localSearch, setLocalSearch] = React.useState('');
  const [collapsedGroups, setCollapsedGroups] = React.useState<Record<string, boolean>>({});

  const isLocked = Boolean(role.isLocked || role.roleType === 'SUPER_ADMIN');
  const readOnly = isLocked || !canUpdateRoles || isSaving;

  const enabledKeys = React.useMemo(() => {
    if (isLocked) {
      return new Set(groupedPermissions.flatMap((g) => g.items.map((i) => i.key)));
    }
    return new Set(role.permissions.map((p) => p.key));
  }, [isLocked, role.permissions, groupedPermissions]);

  const effectiveQuery = (localSearch.trim() || globalSearch.trim()).toLowerCase();

  const filteredGroups = React.useMemo(() => {
    if (!effectiveQuery) return groupedPermissions;
    const roleMatchesGlobal =
      !localSearch.trim() &&
      globalSearch.trim() &&
      (role.name.toLowerCase().includes(effectiveQuery) ||
        role.roleType.toLowerCase().includes(effectiveQuery));
    if (roleMatchesGlobal) return groupedPermissions;

    return groupedPermissions
      .map((g) => {
        const groupMatches = g.label.toLowerCase().includes(effectiveQuery);
        const items = groupMatches
          ? g.items
          : g.items.filter(
              (item) =>
                item.name.toLowerCase().includes(effectiveQuery) ||
                item.key.toLowerCase().includes(effectiveQuery) ||
                (item.description ?? '').toLowerCase().includes(effectiveQuery)
            );
        return { ...g, items };
      })
      .filter((g) => g.items.length > 0);
  }, [groupedPermissions, effectiveQuery, localSearch, globalSearch, role.name, role.roleType]);

  const allCollapsed =
    filteredGroups.length > 0 && filteredGroups.every((g) => Boolean(collapsedGroups[g.resource]));

  const toggleCollapseAll = () => {
    const nextState: Record<string, boolean> = {};
    const target = !allCollapsed;
    for (const g of filteredGroups) {
      nextState[g.resource] = target;
    }
    setCollapsedGroups(nextState);
  };

  const togglePermission = (key: string) => {
    if (readOnly) return;
    const next = new Set(enabledKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onUpdatePermissions(role.id, [...next]);
  };

  const toggleGroup = (items: ApiPermissionItem[]) => {
    if (readOnly) return;
    const allInGroupEnabled = items.every((i) => enabledKeys.has(i.key));
    const next = new Set(enabledKeys);
    for (const i of items) {
      if (allInGroupEnabled) next.delete(i.key);
      else next.add(i.key);
    }
    onUpdatePermissions(role.id, [...next]);
  };

  const enabledCount = isLocked ? totalPermissions : enabledKeys.size;
  const iconTone = ROLE_ICON_TONES[role.roleType] ?? 'bg-muted text-muted-foreground border-border';

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card shadow-xs">
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
              iconTone
            )}
          >
            {isLocked ? <ShieldCheck className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">{role.name}</h2>
              {isLocked ? (
                <Badge tone="amber" className="gap-1 text-[10px]">
                  <Lock className="h-2.5 w-2.5" />
                  Locked
                </Badge>
              ) : (
                <Badge tone={role.scope === 'ORGANIZATION' ? 'blue' : 'emerald'} className="text-[10px]">
                  {role.scope === 'ORGANIZATION' ? 'ORG' : 'STORE'}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {enabledCount}/{totalPermissions} permissions enabled
            </p>
          </div>
        </div>
      </div>

      {/* Per-role Search */}
      <div className="px-4 pb-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={`Search ${role.name} permissions...`}
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Summary & Collapse All */}
      <div className="flex items-center justify-between border-b border-border px-4 pb-2 text-[11px] text-muted-foreground">
        <span>
          {totalPermissions} permissions across {groupedPermissions.length} groups
        </span>
        <button
          type="button"
          onClick={toggleCollapseAll}
          className="font-medium text-foreground/80 hover:text-primary cursor-pointer"
        >
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </button>
      </div>

      {/* Scrollable Groups */}
      <div className="max-h-[400px] flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {filteredGroups.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No permissions match your search.
          </div>
        ) : (
          filteredGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.resource]);
            const enabledInGroup = group.items.filter((i) => enabledKeys.has(i.key)).length;
            const allGroupOn = enabledInGroup === group.items.length;
            const isPartial = enabledInGroup > 0 && enabledInGroup < group.items.length;

            return (
              <div key={group.resource} className="space-y-1">
                {/* Group Header */}
                <div
                  onClick={() =>
                    setCollapsedGroups((prev) => ({
                      ...prev,
                      [group.resource]: !isCollapsed,
                    }))
                  }
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted/50"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate text-[11px] font-semibold tracking-wider text-muted-foreground">
                      {group.label}
                    </span>
                    {isPartial && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                        partial
                      </span>
                    )}
                  </div>
                  <ToggleSwitch
                    checked={allGroupOn}
                    disabled={readOnly}
                    onChange={() => toggleGroup(group.items)}
                    title={
                      isLocked
                        ? 'Super Admin always has all permissions'
                        : !canUpdateRoles
                          ? 'ROLE:UPDATE permission required'
                          : `Toggle all ${group.label} permissions`
                    }
                  />
                </div>

                {/* Permission Items */}
                {!isCollapsed && (
                  <div className="space-y-1 pl-2">
                    {group.items.map((perm) => {
                      const isOn = enabledKeys.has(perm.key);
                      return (
                        <div
                          key={perm.key}
                          onClick={() => togglePermission(perm.key)}
                          className={cn(
                            'flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 transition-colors',
                            isOn ? 'bg-primary/5' : 'hover:bg-muted/40',
                            !readOnly && 'cursor-pointer'
                          )}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-foreground">
                              {formatPermissionTitle(perm)}
                            </div>
                            <div className="truncate font-mono text-[10px] text-muted-foreground">
                              {perm.name}
                            </div>
                          </div>
                          <ToggleSwitch
                            checked={isOn}
                            disabled={readOnly}
                            onChange={() => togglePermission(perm.key)}
                            title={
                              isLocked
                                ? 'Super Admin always has all permissions'
                                : !canUpdateRoles
                                  ? 'ROLE:UPDATE permission required'
                                  : `Toggle ${perm.name}`
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function RolesPermissionsPage() {
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission } = useErpStore();
  const [globalSearch, setGlobalSearch] = React.useState('');

  const canReadRoles = hasApiPermission('ROLE:READ');
  const canReadPerms = hasApiPermission('PERMISSION:READ');
  const canUpdateRoles = hasApiPermission('ROLE:UPDATE');

  const rolesQuery = useQuery({
    queryKey: ['roles', authUser?.id],
    queryFn: () => erpApi.listRoles(),
    enabled: Boolean(authUser?.id && canReadRoles),
  });

  const permissionsQuery = useQuery({
    queryKey: ['permissions-catalog', authUser?.id],
    queryFn: () => erpApi.listPermissions(),
    enabled: Boolean(authUser?.id && canReadPerms),
  });

  const updateMut = useMutation({
    mutationFn: ({ roleId, permissionKeys }: { roleId: string; permissionKeys: string[] }) =>
      erpApi.updateRolePermissions(roleId, permissionKeys),
    onSuccess: async (res) => {
      toast.success(res.message || 'Role permissions updated');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['auth-me'] }),
      ]);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update role permissions');
    },
  });

  const roles = rolesQuery.data?.data ?? [];
  const allPermissions = permissionsQuery.data?.data ?? [];

  const groupedPermissions = React.useMemo(() => {
    const byResource = new Map<string, ApiPermissionItem[]>();
    for (const p of allPermissions) {
      const list = byResource.get(p.resource) ?? [];
      list.push(p);
      byResource.set(p.resource, list);
    }

    const orderedResources = [
      ...GROUP_ORDER.filter((r) => byResource.has(r)),
      ...[...byResource.keys()].filter((r) => !GROUP_ORDER.includes(r)).sort(),
    ];

    return orderedResources.map((resource) => ({
      resource,
      label: GROUP_LABELS[resource] ?? resource.replace(/_/g, ' '),
      items: byResource.get(resource) ?? [],
    }));
  }, [allPermissions]);

  const filteredRoles = React.useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter((r) => {
      if (r.name.toLowerCase().includes(q) || r.roleType.toLowerCase().includes(q)) {
        return true;
      }
      return allPermissions.some(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.key.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q) ||
          (GROUP_LABELS[p.resource] ?? p.resource).toLowerCase().includes(q)
      );
    });
  }, [roles, allPermissions, globalSearch]);

  if (!canReadRoles) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6">
        <div className="text-center space-y-2">
          <ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="text-base font-semibold">Access Restricted</h2>
          <p className="text-sm text-muted-foreground">
            You need <span className="font-mono">ROLE:READ</span> permission to view roles and permissions.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            User Roles &amp; Permissions
          </h1>
          <p className="text-xs text-muted-foreground">
            Toggle permissions dynamically per role. Super Admin always retains all permissions.
          </p>
        </div>

        <div className="relative w-full sm:w-96">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search roles or permissions..."
            className="pl-9"
          />
        </div>
      </div>

      {!canUpdateRoles && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-800">
          Read-only view: <span className="font-mono font-semibold">ROLE:UPDATE</span> permission is
          required to modify role permissions.
        </div>
      )}

      {/* Role Cards Grid */}
      {rolesQuery.isLoading || permissionsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-[480px] animate-pulse rounded-xl border border-border bg-muted/30" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {filteredRoles.map((role) => (
            <RolePermissionCard
              key={role.id}
              role={role}
              groupedPermissions={groupedPermissions}
              totalPermissions={allPermissions.length}
              globalSearch={globalSearch}
              canUpdateRoles={canUpdateRoles}
              isSaving={updateMut.isPending}
              onUpdatePermissions={(roleId, permissionKeys) =>
                updateMut.mutate({ roleId, permissionKeys })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
