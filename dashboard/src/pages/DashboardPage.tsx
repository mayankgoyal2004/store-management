import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  IndianRupee,
  ShoppingCart,
  TrendingUp,
  RotateCcw,
  Boxes,
  Package,
  AlertTriangle,
  Clock,
  Store,
  Users,
  Monitor,
  ArrowUpRight,
  Loader2,
  FolderTree,
  Truck,
} from 'lucide-react';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { formatCompactINR, formatDateTime, formatINR } from '@/lib/utils';

const PIE_COLORS = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#e11d48'];

export function DashboardPage() {
  const { authUser, organization, hasApiPermission } = useErpStore();
  const { scopedStoreId, isAllOutlets, accessibleStores, scopeLabel } = useOutletScope();
  const [rangeDays, setRangeDays] = React.useState<7 | 14 | 30 | 90>(30);

  const canReadReport = hasApiPermission('REPORT:READ', scopedStoreId);
  const canLaunchPos =
    hasApiPermission('POS_REGISTER:READ', scopedStoreId) ||
    hasApiPermission('SALE:CREATE', scopedStoreId);

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary', authUser?.id, scopedStoreId ?? 'ALL', rangeDays],
    queryFn: () => erpApi.getDashboardSummary({ storeId: scopedStoreId, rangeDays }),
    enabled: Boolean(authUser?.id && canReadReport),
  });

  const summary = summaryQuery.data?.data;
  const kpisData = summary?.kpis;

  const kpis = [
    {
      label: "Today's Revenue",
      val: formatINR(kpisData?.todayRevenue ?? 0),
      icon: IndianRupee,
      tone: 'text-emerald-600',
    },
    {
      label: `Total Sales (${rangeDays}d)`,
      val: formatCompactINR(kpisData?.totalSales ?? 0),
      icon: ShoppingCart,
      tone: 'text-emerald-600',
    },
    {
      label: 'Gross Profit',
      val: formatCompactINR(kpisData?.grossProfit ?? 0),
      icon: TrendingUp,
      tone: 'text-blue-600',
    },
    {
      label: `Returns (${rangeDays}d)`,
      val: formatCompactINR(kpisData?.totalReturns ?? 0),
      icon: RotateCcw,
      tone: 'text-amber-600',
    },
    {
      label: 'Inventory Valuation',
      val: formatCompactINR(kpisData?.inventoryValuation ?? 0),
      icon: Boxes,
      tone: 'text-violet-600',
    },
    {
      label: 'Total Products',
      val: String(kpisData?.totalProducts ?? 0),
      icon: Package,
      tone: 'text-slate-600',
    },
    {
      label: 'Low-Stock Alerts',
      val: String(kpisData?.lowStockCount ?? 0),
      icon: AlertTriangle,
      tone: 'text-red-600',
    },
    {
      label: 'Expiring (≤30d)',
      val: String(kpisData?.expiringCount ?? 0),
      icon: Clock,
      tone: 'text-amber-600',
    },
    {
      label: 'Active Stores',
      val: String(kpisData?.activeStores ?? accessibleStores.length),
      icon: Store,
      tone: 'text-emerald-600',
    },
    {
      label: 'Active Employees',
      val: String(kpisData?.activeEmployees ?? 0),
      icon: Users,
      tone: 'text-blue-600',
    },
  ];

  const fallbackLinks = [
    { label: 'POS Terminal', desc: 'Open till, scan barcodes, and complete checkouts', to: '/pos', icon: Monitor, perm: 'SALE:CREATE' },
    { label: 'Sales History', desc: 'Inspect POS invoices and export sales', to: '/sales', icon: ShoppingCart, perm: 'SALE:READ' },
    { label: 'Current Stock', desc: 'Check live outlet stock balances and post adjustments', to: '/inventory', icon: Boxes, perm: 'STOCK:READ' },
    { label: 'Products', desc: 'Organization SKUs, barcodes, and store overrides', to: '/products', icon: Package, perm: 'PRODUCT:READ' },
    { label: 'Categories & Brands', desc: 'Manage categories, GST defaults, and brands', to: '/catalog', icon: FolderTree, perm: 'CATEGORY:READ' },
    { label: 'Suppliers', desc: 'Supplier contacts, GSTIN, and payment terms', to: '/suppliers', icon: Truck, perm: 'SUPPLIER:READ' },
  ].filter((q) => hasApiPermission(q.perm, scopedStoreId));

  if (!canReadReport) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              Welcome, {authUser?.name || 'Team Member'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {organization?.name || '24 Seven Retail'} · Select a workspace module below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
            {canLaunchPos && (
              <Link to="/pos">
                <Button size="sm">
                  <Monitor className="h-3.5 w-3.5" /> Launch POS
                </Button>
              </Link>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fallbackLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} to={item.to} className="group">
                <Card className="h-full p-4 transition-colors group-hover:border-emerald-500/60">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-emerald-600" />
                  </div>
                  <div className="mt-3 text-sm font-semibold">{item.label}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{item.desc}</div>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Executive Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            {isAllOutlets
              ? 'Real-time multi-outlet retail performance, inventory health, and cashflow analytics.'
              : `Scoped to ${scopeLabel} — KPIs, charts, and alerts follow the header outlet filter.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          <select
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value) as 7 | 14 | 30 | 90)}
            className="h-8 rounded-md border border-border bg-card px-2.5 text-xs"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          {canLaunchPos && (
            <Link to="/pos">
              <Button size="sm">
                <Monitor className="h-3.5 w-3.5" /> Launch POS
              </Button>
            </Link>
          )}
        </div>
      </div>

      {summaryQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card py-16 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading live dashboard analytics...
        </div>
      ) : summaryQuery.isError ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          Failed to load dashboard analytics. Please verify your connection and retry.
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {kpis.map((k) => {
              const Icon = k.icon;
              return (
                <Card key={k.label} className="p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground">{k.label}</span>
                    <Icon className={`h-3.5 w-3.5 ${k.tone}`} />
                  </div>
                  <div className="mt-1.5 text-lg font-bold tracking-tight">{k.val}</div>
                </Card>
              );
            })}
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Sales Trend (Daily Revenue)</CardTitle>
                <Badge tone="emerald">{kpisData?.invoiceCount ?? 0} invoices</Badge>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary?.trend ?? []}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`)}
                    />
                    <Tooltip formatter={(v: number) => formatINR(v)} />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#059669"
                      strokeWidth={2}
                      fill="url(#revGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payment Method Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {(summary?.paymentMix ?? []).length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No completed POS payments in this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={summary?.paymentMix ?? []}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={2}
                      >
                        {(summary?.paymentMix ?? []).map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: number) => formatINR(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>
                  {isAllOutlets ? 'Store-Wise Revenue vs. Returns' : 'Outlet Revenue vs. Returns'}
                </CardTitle>
              </CardHeader>
              <CardContent className="h-60">
                {(summary?.storePerformance ?? []).length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No active stores in current scope.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary?.storePerformance ?? []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`)}
                      />
                      <Tooltip formatter={(v: number) => formatINR(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="revenue" name="Revenue" fill="#059669" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="returns" name="Returns" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Top Categories by Sales</CardTitle>
              </CardHeader>
              <CardContent className="h-60">
                {(summary?.categorySales ?? []).length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No category sales recorded in this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary?.categorySales ?? []} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`)}
                      />
                      <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => formatINR(v)} />
                      <Bar dataKey="value" name="Sales" fill="#0284c7" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Bottom Tables */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Top-Selling Products</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border text-xs">
                  {(summary?.topProducts ?? []).map((tp) => (
                    <div key={tp.productId} className="flex items-center justify-between px-4 py-2.5">
                      <div className="truncate pr-2">
                        <div className="truncate font-medium">{tp.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {tp.qty.toFixed(1)} units sold
                        </div>
                      </div>
                      <div className="font-semibold text-emerald-600">{formatINR(tp.rev)}</div>
                    </div>
                  ))}
                  {(summary?.topProducts ?? []).length === 0 && (
                    <div className="px-4 py-6 text-center text-muted-foreground">
                      No product sales yet in this period.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent Transactions</CardTitle>
                <Link
                  to="/sales"
                  className="flex items-center gap-0.5 text-[11px] text-emerald-600 hover:underline"
                >
                  All <ArrowUpRight className="h-3 w-3" />
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border text-xs">
                  {(summary?.recentTransactions ?? []).map((s) => (
                    <div key={s.id} className="flex items-center justify-between px-4 py-2.5">
                      <div className="min-w-0 pr-2">
                        <div className="font-medium">{s.documentNo}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {s.customerName} · {formatDateTime(s.completedAt)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-semibold">{formatINR(s.grandTotal)}</div>
                        <Badge tone="slate">{s.paymentMethod}</Badge>
                      </div>
                    </div>
                  ))}
                  {(summary?.recentTransactions ?? []).length === 0 && (
                    <div className="px-4 py-6 text-center text-muted-foreground">
                      No POS transactions recorded yet.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Inventory Alerts</CardTitle>
                <Link
                  to="/inventory"
                  className="flex items-center gap-0.5 text-[11px] text-emerald-600 hover:underline"
                >
                  Restock <ArrowUpRight className="h-3 w-3" />
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border text-xs">
                  {(summary?.lowStockAlerts ?? []).map((a) => (
                    <div
                      key={`${a.storeCode}-${a.productId}`}
                      className="flex items-center justify-between px-4 py-2.5"
                    >
                      <div className="truncate pr-2">
                        <div className="truncate font-medium">{a.productName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {a.storeName} · Min: {a.min} {a.unit}
                        </div>
                      </div>
                      <Badge tone={a.qty === 0 ? 'red' : 'amber'}>
                        {a.qty === 0 ? 'OUT OF STOCK' : `${a.qty} left`}
                      </Badge>
                    </div>
                  ))}
                  {(summary?.lowStockAlerts ?? []).length === 0 && (
                    <div className="px-4 py-6 text-center text-muted-foreground">
                      All tracked outlet stock levels are healthy.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
