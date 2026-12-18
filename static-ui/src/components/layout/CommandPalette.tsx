import * as React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search, ArrowRight, Package, Users, Store as StoreIcon } from 'lucide-react';
import { useErpStore } from '@/store/useErpStore';
import { formatINR } from '@/lib/utils';

const QUICK_ROUTES = [
  { label: 'Dashboard Overview', to: '/' },
  { label: 'POS Billing Terminal', to: '/pos' },
  { label: 'Products Catalog', to: '/products' },
  { label: 'Inventory & Current Stock', to: '/inventory' },
  { label: 'Stock Transfers', to: '/transfers' },
  { label: 'Purchase Orders & GRN', to: '/procurement' },
  { label: 'Sales & Returns', to: '/sales' },
  { label: 'Customers & Udhaar', to: '/customers' },
  { label: 'Stores & Staff', to: '/stores' },
  { label: 'Finance & Reports', to: '/finance' },
  { label: 'Settings & Audit Logs', to: '/admin' },
];

export function CommandPalette() {
  const { commandOpen, setCommandOpen, data } = useErpStore();
  const [q, setQ] = React.useState('');
  const navigate = useNavigate();

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
      if (e.key === 'Escape' && commandOpen) setCommandOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandOpen, setCommandOpen]);

  if (!commandOpen) return null;

  const ql = q.toLowerCase();
  const routes = QUICK_ROUTES.filter((r) => r.label.toLowerCase().includes(ql));
  const prods = ql.length > 1
    ? data.products.filter((p) => p.name.toLowerCase().includes(ql) || p.sku.toLowerCase().includes(ql) || p.barcode.includes(ql)).slice(0, 5)
    : [];
  const custs = ql.length > 1
    ? data.customers.filter((c) => c.name.toLowerCase().includes(ql) || c.phone.includes(ql)).slice(0, 4)
    : [];

  const go = (to: string) => {
    navigate({ to });
    setCommandOpen(false);
    setQ('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-20 p-4 backdrop-blur-[1px]" onClick={() => setCommandOpen(false)}>
      <div className="w-full max-w-lg rounded-lg border border-border bg-card shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to page, product SKU/barcode, or customer..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2 space-y-2">
          <div>
            <p className="px-2 py-1 text-[10px] font-semibold uppercase text-muted-foreground">Navigation</p>
            {routes.map((r) => (
              <button
                key={r.to}
                onClick={() => go(r.to)}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-muted"
              >
                <span className="flex items-center gap-2"><StoreIcon className="h-3.5 w-3.5 text-emerald-600" /> {r.label}</span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
              </button>
            ))}
          </div>
          {prods.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[10px] font-semibold uppercase text-muted-foreground">Products</p>
              {prods.map((p) => (
                <button key={p.id} onClick={() => go('/products')} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-muted">
                  <span className="flex items-center gap-2 truncate"><Package className="h-3.5 w-3.5 text-muted-foreground" /> {p.name} <span className="text-muted-foreground">({p.sku})</span></span>
                  <span className="font-medium text-emerald-600">{formatINR(p.sellingPrice)}</span>
                </button>
              ))}
            </div>
          )}
          {custs.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[10px] font-semibold uppercase text-muted-foreground">Customers</p>
              {custs.map((c) => (
                <button key={c.id} onClick={() => go('/customers')} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-muted">
                  <span className="flex items-center gap-2"><Users className="h-3.5 w-3.5 text-muted-foreground" /> {c.name}</span>
                  <span className="text-muted-foreground">{c.phone}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
