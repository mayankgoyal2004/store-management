import * as React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search, ArrowRight, Store as StoreIcon } from 'lucide-react';
import { useErpStore } from '@/store/useErpStore';

interface QuickRoute {
  label: string;
  to: string;
  requiredPerms?: string[];
}

const QUICK_ROUTES: QuickRoute[] = [
  { label: 'Dashboard Overview', to: '/' },
  { label: 'POS Billing Terminal', to: '/pos', requiredPerms: ['SALE:CREATE', 'POS_REGISTER:READ'] },
  { label: 'Cafe Counter Billing', to: '/cafe/counter', requiredPerms: ['SALE:CREATE', 'CAFE_MENU:READ'] },
  { label: 'Cafe Menu & Channel Prices', to: '/cafe/menu', requiredPerms: ['CAFE_MENU:READ'] },
  { label: 'Cafe Sales', to: '/cafe/sales', requiredPerms: ['SALE:READ'] },
  { label: 'Billing Counters', to: '/counters', requiredPerms: ['POS_REGISTER:READ'] },
  { label: 'Grocery Sales', to: '/sales', requiredPerms: ['SALE:READ'] },
  { label: 'Returns & Refunds', to: '/returns', requiredPerms: ['RETURN:READ'] },
  { label: 'Current Stock', to: '/inventory', requiredPerms: ['STOCK:READ'] },
  { label: 'Batch & Expiry', to: '/batches', requiredPerms: ['STOCK:READ'] },
  { label: 'Stock Ledger', to: '/ledger', requiredPerms: ['STOCK:READ'] },
  { label: 'Stores & Outlet Overrides', to: '/stores', requiredPerms: ['STORE:READ'] },
  {
    label: 'Employees, Shifts & Roles',
    to: '/staff',
    requiredPerms: ['EMPLOYEE:READ', 'SHIFT:READ', 'ROLE:READ'],
  },
  { label: 'Products Catalog', to: '/products', requiredPerms: ['PRODUCT:READ'] },
  {
    label: 'Categories & Brands',
    to: '/catalog',
    requiredPerms: ['CATEGORY:READ', 'BRAND:READ'],
  },
  {
    label: 'Purchase Orders & GRN',
    to: '/procurement',
    requiredPerms: ['SUPPLIER:READ', 'STOCK:CREATE', 'PRODUCT:READ'],
  },
  { label: 'Suppliers Directory', to: '/suppliers', requiredPerms: ['SUPPLIER:READ'] },
  { label: 'Customers Directory', to: '/customers', requiredPerms: ['CUSTOMER:READ'] },
  { label: 'Offers & Discounts', to: '/offers', requiredPerms: ['OFFER:READ'] },
  { label: 'Finance & P&L', to: '/finance', requiredPerms: ['REPORT:READ', 'SALE:READ'] },
  { label: 'Reports Center', to: '/reports', requiredPerms: ['REPORT:READ', 'SALE:READ', 'STOCK:READ'] },
  { label: 'Audit Logs', to: '/audit', requiredPerms: ['AUDIT_LOG:READ'] },
  { label: 'System Settings', to: '/settings', requiredPerms: ['SETTING:READ'] },
];

export function CommandPalette() {
  const { commandOpen, setCommandOpen, authStatus, authUser, hasApiPermission } = useErpStore();
  const [q, setQ] = React.useState('');
  const navigate = useNavigate();

  const canUsePalette = authStatus === 'authenticated' && !authUser?.mustChangePassword;

  React.useEffect(() => {
    if (!canUsePalette) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
      if (e.key === 'Escape' && commandOpen) setCommandOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandOpen, setCommandOpen, canUsePalette]);

  if (!commandOpen || !canUsePalette) return null;

  const ql = q.toLowerCase();
  const routes = QUICK_ROUTES.filter((r) => {
    const permitted =
      !r.requiredPerms || r.requiredPerms.some((perm) => hasApiPermission(perm));
    return permitted && r.label.toLowerCase().includes(ql);
  });

  const go = (to: string) => {
    navigate({ to });
    setCommandOpen(false);
    setQ('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-20 p-4 backdrop-blur-[1px]"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to authorized page..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2 space-y-2">
          <div>
            <p className="px-2 py-1 text-[10px] font-semibold uppercase text-muted-foreground">
              Navigation
            </p>
            {routes.map((r) => (
              <button
                key={r.to}
                onClick={() => go(r.to)}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-muted"
              >
                <span className="flex items-center gap-2">
                  <StoreIcon className="h-3.5 w-3.5 text-emerald-600" /> {r.label}
                </span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
              </button>
            ))}
          </div>
          {routes.length === 0 && (
            <p className="p-4 text-center text-xs text-muted-foreground">
              No matching authorized pages for &ldquo;{q}&rdquo;.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
