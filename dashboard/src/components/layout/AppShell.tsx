import * as React from 'react';
import { Link, Navigate, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  LayoutDashboard, Users, Package, FolderTree, Truck, Store, UserCog,
  Search, Sun, Moon, PanelLeftClose, PanelLeft, Menu, X, ChevronRight, LogOut,
  Loader2, ShieldCheck, Boxes, Tag, FileText, Settings, CalendarClock, ScrollText,
  ShoppingBag, Monitor, LayoutGrid, Receipt, RotateCcw, Wallet, BarChart3, Coffee,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { broadcastAuthEvent, setAccessToken } from '@/services/apiClient';
import { erpApi } from '@/services/erpApi';
import { queryClient } from '@/App';
import { cn } from '@/lib/utils';
import { CommandPalette } from './CommandPalette';

interface NavItem {
  label: string;
  to: string;
  search?: Record<string, string>;
  icon: React.ComponentType<{ className?: string }>;
  requiredPerms?: string[];
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard }],
  },
  {
    title: 'Grocery',
    items: [
      { label: 'POS Terminal', to: '/pos', icon: Monitor, requiredPerms: ['SALE:CREATE', 'POS_REGISTER:READ'] },
      { label: 'Grocery Sales', to: '/sales', icon: Receipt, requiredPerms: ['SALE:READ'] },
      { label: 'Returns & Refunds', to: '/returns', icon: RotateCcw, requiredPerms: ['RETURN:READ'] },
      {
        label: 'Grocery Products',
        to: '/products',
        search: { catalogKind: 'GROCERY' },
        icon: Package,
        requiredPerms: ['PRODUCT:READ'],
      },
    ],
  },
  {
    title: 'Cafe',
    items: [
      { label: 'Cafe Counter', to: '/cafe/counter', icon: Coffee, requiredPerms: ['SALE:CREATE', 'CAFE_MENU:READ'] },
      { label: 'Cafe Menu', to: '/cafe/menu', icon: Coffee, requiredPerms: ['CAFE_MENU:READ'] },
      { label: 'Cafe Sales', to: '/cafe/sales', icon: Receipt, requiredPerms: ['SALE:READ'] },
      {
        label: 'Cafe Products',
        to: '/products',
        search: { catalogKind: 'CAFE' },
        icon: Package,
        requiredPerms: ['PRODUCT:READ'],
      },
    ],
  },
  {
    title: 'Inventory',
    items: [
      {
        label: 'Categories & Brands',
        to: '/catalog',
        icon: FolderTree,
        requiredPerms: ['CATEGORY:READ', 'BRAND:READ'],
      },
      { label: 'Current Stock', to: '/inventory', icon: Boxes, requiredPerms: ['STOCK:READ'] },
      { label: 'Batch & Expiry', to: '/batches', icon: CalendarClock, requiredPerms: ['STOCK:READ'] },
      { label: 'Stock Ledger', to: '/ledger', icon: ScrollText, requiredPerms: ['STOCK:READ'] },
    ],
  },
  {
    title: 'CRM & Offers',
    items: [
      { label: 'Customers', to: '/customers', icon: Users, requiredPerms: ['CUSTOMER:READ'] },
      { label: 'Offers & Discounts', to: '/offers', icon: Tag, requiredPerms: ['OFFER:READ'] },
    ],
  },
  {
    title: 'Procurement',
    items: [
      {
        label: 'Purchase Orders & GRN',
        to: '/procurement',
        icon: ShoppingBag,
        requiredPerms: ['SUPPLIER:READ', 'STOCK:CREATE', 'PRODUCT:READ'],
      },
      { label: 'Suppliers', to: '/suppliers', icon: Truck, requiredPerms: ['SUPPLIER:READ'] },
    ],
  },
  {
    title: 'Business Management',
    items: [
      { label: 'Stores', to: '/stores', icon: Store, requiredPerms: ['STORE:READ'] },
      { label: 'Billing Counters', to: '/counters', icon: LayoutGrid, requiredPerms: ['POS_REGISTER:READ'] },
      {
        label: 'Employees & Roles',
        to: '/staff',
        icon: UserCog,
        requiredPerms: ['EMPLOYEE:READ', 'SHIFT:READ', 'ROLE:READ'],
      },
      {
        label: 'User Roles & Permissions',
        to: '/roles',
        icon: ShieldCheck,
        requiredPerms: ['ROLE:READ'],
      },
    ],
  },
  {
    title: 'Finance & Insights',
    items: [
      {
        label: 'Finance & P&L',
        to: '/finance',
        icon: Wallet,
        requiredPerms: ['REPORT:READ', 'SALE:READ'],
      },
      {
        label: 'Reports',
        to: '/reports',
        icon: BarChart3,
        requiredPerms: ['REPORT:READ', 'SALE:READ', 'STOCK:READ'],
      },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Audit Logs', to: '/audit', icon: FileText, requiredPerms: ['AUDIT_LOG:READ'] },
      { label: 'Settings', to: '/settings', icon: Settings, requiredPerms: ['SETTING:READ'] },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    authStatus,
    authUser,
    organization,
    isOrgWide,
    orgRoles,
    accessibleStores,
    activeStoreId,
    setActiveStore,
    hasApiPermission,
    clearSession,
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    setCommandOpen,
  } = useErpStore();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const locationSearch = useRouterState({ select: (s) => s.location.searchStr || '' });
  const isLogin = pathname === '/login';

  const visibleGroups = React.useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.requiredPerms || item.requiredPerms.length === 0) return true;
        return item.requiredPerms.some((p) => hasApiPermission(p));
      }),
    })).filter((g) => g.items.length > 0);
  }, [hasApiPermission, accessibleStores, activeStoreId, orgRoles]);

  const currentLabel =
    visibleGroups.flatMap((g) => g.items).find((i) => i.to === pathname)?.label || 'Dashboard';

  if (authStatus === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          <span>Restoring workspace session...</span>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated' && !isLogin) {
    return <Navigate to="/login" replace />;
  }

  if (authStatus === 'authenticated' && authUser?.mustChangePassword && !isLogin) {
    return <Navigate to="/login" replace />;
  }

  if (authStatus === 'authenticated' && !authUser?.mustChangePassword && isLogin) {
    return <Navigate to="/" replace />;
  }

  if (isLogin || pathname === '/pos' || pathname === '/cafe/counter') {
    return <div className="min-h-screen bg-background text-foreground">{children}</div>;
  }

  const primaryRoleLabel =
    orgRoles[0]?.roleName ||
    accessibleStores.find((s) => s.id === activeStoreId)?.roles[0]?.roleName ||
    accessibleStores[0]?.roles[0]?.roleName ||
    'Staff';

  const handleSignOut = async () => {
    try {
      await erpApi.logout();
    } catch {
      // Clear local session regardless
    }
    setAccessToken(null);
    clearSession();
    queryClient.clear();
    broadcastAuthEvent({ type: 'LOGOUT' });
    toast.message('Signed out of 24Seven ERP');
    navigate({ to: '/login' });
  };

  const showAllOption = isOrgWide || accessibleStores.length > 1;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <CommandPalette />

      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-card transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 no-print',
          sidebarCollapsed ? 'w-16' : 'w-60',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex h-13 items-center justify-between border-b border-border px-3 py-2.5">
          <Link to="/" className="flex items-center gap-2 overflow-hidden">
            {organization?.brandLogoUrl ? (
              <img
                src={organization.brandLogoUrl}
                alt={organization.brandName || organization.name || 'Brand'}
                className="h-7 w-7 shrink-0 rounded-md object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">
                {(organization?.brandName || organization?.name || 'FM')
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase() ?? '')
                  .join('') || 'FM'}
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="truncate">
                <div className="text-xs font-bold leading-tight">
                  {organization?.brandName || organization?.name || '24Seven ERP'}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {accessibleStores.length} Authorized Outlet{accessibleStores.length === 1 ? '' : 's'}
                </div>
              </div>
            )}
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden rounded p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              {!sidebarCollapsed && (
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const currentSearch = new URLSearchParams(
                    locationSearch.startsWith('?') ? locationSearch.slice(1) : locationSearch
                  );
                  const searchMatches = item.search
                    ? Object.entries(item.search).every(([k, v]) => currentSearch.get(k) === v)
                    : !currentSearch.get('catalogKind') || item.to !== '/products';
                  const active =
                    pathname === item.to &&
                    (item.search ? searchMatches : item.to !== '/products' || searchMatches);
                  return (
                    <Link
                      key={`${item.to}-${item.label}`}
                      to={item.to}
                      search={item.search}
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
            {sidebarCollapsed ? (
              <PanelLeft className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" /> Collapse
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-border bg-card/95 px-4 backdrop-blur no-print">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded p-1.5 hover:bg-muted">
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{organization?.name || '24 Seven'}</span>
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
              <span>Jump...</span>
              <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">Ctrl K</kbd>
            </button>

            {/* Authorized Outlet Switcher (strictly from /admin/auth/me) */}
            {accessibleStores.length > 0 ? (
              <select
                aria-label="Active Outlet"
                value={activeStoreId}
                onChange={(e) => setActiveStore(e.target.value)}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {showAllOption && (
                  <option value="ALL">
                    {isOrgWide
                      ? `All Outlets (${accessibleStores.length})`
                      : `All Assigned (${accessibleStores.length})`}
                  </option>
                )}
                {accessibleStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                No outlets assigned
              </span>
            )}

            {/* Authenticated Role Pill */}
            <div
              className="hidden xl:flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 h-8 text-xs"
              title={`${authUser?.email || ''} (${primaryRoleLabel})`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span className="font-medium">{primaryRoleLabel}</span>
            </div>

            {/* Theme */}
            <button
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
              title="Toggle light/dark mode"
              aria-label="Toggle light/dark mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Sign Out */}
            <button
              onClick={handleSignOut}
              className="flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              title={`Signed in as ${authUser?.name || ''} — Sign out`}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline max-w-28 truncate">
                {authUser?.name?.split(' ')[0] || 'Sign out'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-5 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
