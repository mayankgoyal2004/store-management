import * as React from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  LayoutDashboard, Monitor, Receipt, RotateCcw, Users, Tag, Package, FolderTree,
  Boxes, ArrowLeftRight, CalendarClock, ClipboardList, ShoppingBag, Truck,
  Store, UserCog, ShieldCheck, Wallet, BarChart3, Bell, FileText, Settings,
  Search, Sun, Moon, PanelLeftClose, PanelLeft, Menu, X, ChevronRight,
} from 'lucide-react';
import { useErpStore } from '@/store/useErpStore';
import { ALL_ROLES } from '@/lib/permissions';
import { cn, daysUntil } from '@/lib/utils';
import { CommandPalette } from './CommandPalette';
import { RoleName } from '@/types/erp';

const NAV_GROUPS = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard }],
  },
  {
    title: 'Retail Operations',
    items: [
      { label: 'POS Terminal', to: '/pos', icon: Monitor },
      { label: 'Sales', to: '/sales', icon: Receipt },
      { label: 'Returns & Refunds', to: '/returns', icon: RotateCcw },
      { label: 'Customers', to: '/customers', icon: Users },
      { label: 'Offers & Discounts', to: '/offers', icon: Tag },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { label: 'Products', to: '/products', icon: Package },
      { label: 'Categories & Brands', to: '/catalog', icon: FolderTree },
      { label: 'Current Stock', to: '/inventory', icon: Boxes },
      { label: 'Stock Transfers', to: '/transfers', icon: ArrowLeftRight },
      { label: 'Batch & Expiry', to: '/batches', icon: CalendarClock },
      { label: 'Stock Ledger', to: '/ledger', icon: ClipboardList },
    ],
  },
  {
    title: 'Procurement',
    items: [
      { label: 'Purchase Orders & GRN', to: '/procurement', icon: ShoppingBag },
      { label: 'Suppliers', to: '/suppliers', icon: Truck },
    ],
  },
  {
    title: 'Business Management',
    items: [
      { label: 'Stores', to: '/stores', icon: Store },
      { label: 'Staff & Roles', to: '/staff', icon: UserCog },
      { label: 'Finance & Expenses', to: '/finance', icon: Wallet },
      { label: 'Reports', to: '/reports', icon: BarChart3 },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Notifications', to: '/notifications', icon: Bell },
      { label: 'Audit Logs', to: '/audit', icon: FileText },
      { label: 'Settings', to: '/settings', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    data, activeStoreId, setActiveStore, activeRole, setActiveRole,
    theme, toggleTheme, sidebarCollapsed, toggleSidebar, setCommandOpen,
  } = useErpStore();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPos = pathname === '/pos';

  // Live alert badge count
  const alertCount = React.useMemo(() => {
    const storeIds = activeStoreId === 'ALL' ? data.stores.map((s) => s.id) : [activeStoreId];
    let low = 0;
    storeIds.forEach((sid) => {
      data.products.forEach((p) => {
        if ((data.stock[sid]?.[p.id] ?? 0) <= p.minStockLevel) low++;
      });
    });
    const expiring = data.batches.filter((b) => storeIds.includes(b.storeId) && daysUntil(b.expiryDate) <= 30).length;
    const pendingPO = data.purchaseOrders.filter((po) => po.status !== 'COMPLETED').length;
    return low + expiring + pendingPO;
  }, [data, activeStoreId]);

  const currentLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.to === pathname)?.label || 'Dashboard';

  if (isPos) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <CommandPalette />
        {children}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <CommandPalette />

      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-card transition-all duration-200 lg:static no-print',
          sidebarCollapsed ? 'w-16' : 'w-60',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex h-13 items-center justify-between border-b border-border px-3 py-2.5">
          <Link to="/" className="flex items-center gap-2 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">
              FM
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <div className="text-xs font-bold leading-tight">FreshMart ERP</div>
                <div className="text-[10px] text-muted-foreground">Multi-Store Retail</div>
              </div>
            )}
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden rounded p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              {!sidebarCollapsed && (
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                        active
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-2">
          <button
            onClick={toggleSidebar}
            className="hidden lg:flex w-full items-center justify-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {sidebarCollapsed ? <PanelLeft className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-border bg-card/95 px-4 backdrop-blur no-print">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded p-1.5 hover:bg-muted">
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>FreshMart</span>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-medium text-foreground">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search */}
            <button
              onClick={() => setCommandOpen(true)}
              className="hidden md:flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground hover:border-emerald-500/50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search...</span>
              <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">Ctrl K</kbd>
            </button>

            {/* Store Switcher */}
            <select
              value={activeStoreId}
              onChange={(e) => setActiveStore(e.target.value)}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">All Stores ({data.stores.length})</option>
              {data.stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            {/* Demo Role Switcher */}
            <div className="hidden xl:flex items-center gap-1 rounded-md border border-border bg-background px-2 h-8">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <select
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value as RoleName)}
                className="bg-transparent text-xs outline-none"
                title="Demo Role Switcher"
              >
                {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
              >
                <Bell className="h-4 w-4" />
                {alertCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                    {alertCount > 99 ? '99+' : alertCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-10 z-50 w-72 rounded-lg border border-border bg-card p-3 shadow-xl">
                  <div className="flex items-center justify-between pb-2 border-b border-border">
                    <span className="text-xs font-semibold">Live Store Alerts</span>
                    <Link to="/notifications" onClick={() => setNotifOpen(false)} className="text-[11px] text-emerald-600 hover:underline">
                      View all
                    </Link>
                  </div>
                  <div className="mt-2 space-y-2 text-xs text-muted-foreground">
                    <p>• {data.purchaseOrders.filter((p) => p.status !== 'COMPLETED').length} pending purchase order(s)</p>
                    <p>• {data.transfers.filter((t) => t.status !== 'RECEIVED' && t.status !== 'CANCELLED').length} active stock transfer(s)</p>
                    <p>• {data.suppliers.filter((s) => s.outstandingBalance > 0).length} suppliers with outstanding dues</p>
                  </div>
                </div>
              )}
            </div>

            {/* Theme */}
            <button
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
              title="Toggle light/dark mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 md:p-5 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
