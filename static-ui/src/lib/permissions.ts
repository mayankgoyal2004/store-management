import { RoleName } from '@/types/erp';

export type PermissionKey =
  | 'dashboard.view'
  | 'pos.operate'
  | 'products.manage'
  | 'inventory.manage'
  | 'procurement.manage'
  | 'transfers.manage'
  | 'customers.manage'
  | 'staff.manage'
  | 'finance.view'
  | 'reports.view'
  | 'settings.manage';

export const ROLE_PERMISSIONS: Record<RoleName, PermissionKey[]> = {
  'Super Admin': [
    'dashboard.view', 'pos.operate', 'products.manage', 'inventory.manage',
    'procurement.manage', 'transfers.manage', 'customers.manage', 'staff.manage',
    'finance.view', 'reports.view', 'settings.manage',
  ],
  'Store Owner': [
    'dashboard.view', 'pos.operate', 'products.manage', 'inventory.manage',
    'procurement.manage', 'transfers.manage', 'customers.manage', 'staff.manage',
    'finance.view', 'reports.view', 'settings.manage',
  ],
  'Store Manager': [
    'dashboard.view', 'pos.operate', 'products.manage', 'inventory.manage',
    'procurement.manage', 'transfers.manage', 'customers.manage', 'staff.manage',
    'reports.view',
  ],
  'Cashier': ['dashboard.view', 'pos.operate', 'customers.manage'],
  'Inventory Manager': [
    'dashboard.view', 'products.manage', 'inventory.manage', 'procurement.manage',
    'transfers.manage', 'reports.view',
  ],
  'Accountant': ['dashboard.view', 'finance.view', 'reports.view', 'procurement.manage'],
};

export const ALL_ROLES: RoleName[] = [
  'Super Admin',
  'Store Owner',
  'Store Manager',
  'Cashier',
  'Inventory Manager',
  'Accountant',
];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  'dashboard.view': 'View Executive Dashboard',
  'pos.operate': 'Operate POS & Billing Terminal',
  'products.manage': 'Create, Edit & Bulk Import Products',
  'inventory.manage': 'Stock IN/OUT, Adjustments & Batches',
  'procurement.manage': 'Purchase Orders, GRN & Suppliers',
  'transfers.manage': 'Inter-Store Stock Transfers',
  'customers.manage': 'Customers, Loyalty & Udhaar Ledger',
  'staff.manage': 'Staff Directory, Shifts & Roles',
  'finance.view': 'Finance, P&L & Expenses',
  'reports.view': 'Analytics & CSV/Print Reports',
  'settings.manage': 'System & Store Settings',
};

export function hasPermission(role: RoleName, perm: PermissionKey): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}
