import * as React from 'react';
import { Link } from '@tanstack/react-router';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar, PieChart, Pie, Cell, Legend,
} from 'recharts';
import {
  IndianRupee, ShoppingCart, TrendingUp, Wallet, Boxes, Package,
  AlertTriangle, Clock, Store, Users, Monitor, ArrowUpRight,
} from 'lucide-react';
import { useErpStore } from '@/store/useErpStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { daysUntil, formatCompactINR, formatDateTime, formatINR } from '@/lib/utils';

const PIE_COLORS = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#e11d48'];

export function DashboardPage() {
  const { data, activeStoreId } = useErpStore();
  const [rangeDays, setRangeDays] = React.useState<number>(30);

  const storeIds = React.useMemo(
    () => (activeStoreId === 'ALL' ? data.stores.map((s) => s.id) : [activeStoreId]),
    [activeStoreId, data.stores]
  );

  const cutoffMs = Date.now() - rangeDays * 86400000;
  const filteredSales = React.useMemo(
    () => data.sales.filter((s) => storeIds.includes(s.storeId) && new Date(s.createdAt).getTime() >= cutoffMs),
    [data.sales, storeIds, cutoffMs]
  );

  const filteredExpenses = React.useMemo(
    () => data.expenses.filter((e) => storeIds.includes(e.storeId) && new Date(e.date).getTime() >= cutoffMs),
    [data.expenses, storeIds, cutoffMs]
  );

  const metrics = React.useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayRevenue = filteredSales
      .filter((s) => s.createdAt.slice(0, 10) === todayStr)
      .reduce((acc, s) => acc + s.grandTotal, 0);
    const totalSales = filteredSales.reduce((acc, s) => acc + s.grandTotal, 0);
    const cogs = filteredSales.reduce(
      (acc, s) => acc + s.items.reduce((ia, it) => ia + it.costPrice * it.quantity, 0),
      0
    );
    const grossProfit = totalSales - cogs;
    const totalExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);

    let inventoryVal = 0;
    let lowStockCount = 0;
    storeIds.forEach((sid) => {
      data.products.forEach((p) => {
        const qty = data.stock[sid]?.[p.id] ?? 0;
        inventoryVal += qty * p.purchasePrice;
        if (qty <= p.minStockLevel) lowStockCount++;
      });
    });

    const expiringCount = data.batches.filter(
      (b) => storeIds.includes(b.storeId) && b.quantity > 0 && daysUntil(b.expiryDate) <= 30
    ).length;

    const activeEmployees = data.employees.filter((e) => storeIds.includes(e.storeId) && e.active).length;

    return {
      todayRevenue, totalSales, grossProfit, totalExpenses, inventoryVal,
      lowStockCount, expiringCount, activeEmployees,
    };
  }, [filteredSales, filteredExpenses, data, storeIds]);

  // 14-day sales trend
  const trendData = React.useMemo(() => {
    const days = Math.min(rangeDays, 14);
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const rev = filteredSales
        .filter((s) => s.createdAt.slice(0, 10) === key)
        .reduce((a, s) => a + s.grandTotal, 0);
      out.push({
        day: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        revenue: Math.round(rev),
      });
    }
    return out;
  }, [filteredSales, rangeDays]);

  // Store-wise revenue vs expenses
  const storePerf = React.useMemo(
    () =>
      data.stores.map((st) => ({
        name: st.city,
        revenue: Math.round(
          data.sales.filter((s) => s.storeId === st.id && new Date(s.createdAt).getTime() >= cutoffMs).reduce((a, s) => a + s.grandTotal, 0)
        ),
        expenses: Math.round(
          data.expenses.filter((e) => e.storeId === st.id && new Date(e.date).getTime() >= cutoffMs).reduce((a, e) => a + e.amount, 0)
        ),
      })),
    [data.stores, data.sales, data.expenses, cutoffMs]
  );

  // Category-wise sales
  const categorySales = React.useMemo(() => {
    const prodMap = Object.fromEntries(data.products.map((p) => [p.id, p.categoryId]));
    const catName = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
    const totals: Record<string, number> = {};
    filteredSales.forEach((s) =>
      s.items.forEach((it) => {
        const cid = prodMap[it.productId] || 'Other';
        totals[cid] = (totals[cid] || 0) + it.total;
      })
    );
    return Object.entries(totals)
      .map(([cid, value]) => ({ name: (catName[cid] || cid).split('&')[0].trim(), value: Math.round(value) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [filteredSales, data.products, data.categories]);

  // Payment breakdown
  const paymentMix = React.useMemo(() => {
    const map: Record<string, number> = {};
    filteredSales.forEach((s) => {
      map[s.paymentMethod] = (map[s.paymentMethod] || 0) + s.grandTotal;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value: Math.round(value) }));
  }, [filteredSales]);

  // Top-selling products
  const topProducts = React.useMemo(() => {
    const map: Record<string, { name: string; qty: number; rev: number }> = {};
    filteredSales.forEach((s) =>
      s.items.forEach((it) => {
        if (!map[it.productId]) map[it.productId] = { name: it.productName, qty: 0, rev: 0 };
        map[it.productId].qty += it.quantity;
        map[it.productId].rev += it.total;
      })
    );
    return Object.values(map).sort((a, b) => b.rev - a.rev).slice(0, 6);
  }, [filteredSales]);

  // Low stock alerts
  const lowAlerts = React.useMemo(() => {
    const list: { product: string; store: string; qty: number; min: number }[] = [];
    const storeName = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));
    storeIds.forEach((sid) => {
      data.products.forEach((p) => {
        const qty = data.stock[sid]?.[p.id] ?? 0;
        if (qty <= p.minStockLevel) {
          list.push({ product: p.name, store: storeName[sid], qty, min: p.minStockLevel });
        }
      });
    });
    return list.sort((a, b) => a.qty - b.qty).slice(0, 7);
  }, [data, storeIds]);

  const kpis = [
    { label: "Today's Revenue", val: formatINR(metrics.todayRevenue), icon: IndianRupee, tone: 'text-emerald-600' },
    { label: `Total Sales (${rangeDays}d)`, val: formatCompactINR(metrics.totalSales), icon: ShoppingCart, tone: 'text-emerald-600' },
    { label: 'Gross Profit', val: formatCompactINR(metrics.grossProfit), icon: TrendingUp, tone: 'text-blue-600' },
    { label: 'Total Expenses', val: formatCompactINR(metrics.totalExpenses), icon: Wallet, tone: 'text-amber-600' },
    { label: 'Inventory Valuation', val: formatCompactINR(metrics.inventoryVal), icon: Boxes, tone: 'text-violet-600' },
    { label: 'Total Products', val: String(data.products.length), icon: Package, tone: 'text-slate-600' },
    { label: 'Low-Stock Alerts', val: String(metrics.lowStockCount), icon: AlertTriangle, tone: 'text-red-600' },
    { label: 'Expiring (≤30d)', val: String(metrics.expiringCount), icon: Clock, tone: 'text-amber-600' },
    { label: 'Active Stores', val: String(data.stores.filter((s) => s.active).length), icon: Store, tone: 'text-emerald-600' },
    { label: 'Active Employees', val: String(metrics.activeEmployees), icon: Users, tone: 'text-blue-600' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Executive Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            Real-time multi-store retail performance, inventory health, and cashflow analytics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="h-8 rounded-md border border-border bg-card px-2.5 text-xs"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Link to="/pos">
            <Button size="sm"><Monitor className="h-3.5 w-3.5" /> Launch POS</Button>
          </Link>
        </div>
      </div>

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
            <Badge tone="emerald">{filteredSales.length} invoices</Badge>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v / 1000}k`} />
                <Tooltip formatter={(v: number) => formatINR(v)} />
                <Area type="monotone" dataKey="revenue" stroke="#059669" strokeWidth={2} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Payment Method Breakdown</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={paymentMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {paymentMix.map((_, idx) => <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => formatINR(v)} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Store-Wise Revenue vs. Expenses</CardTitle></CardHeader>
          <CardContent className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={storePerf}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v / 1000}k`} />
                <Tooltip formatter={(v: number) => formatINR(v)} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="revenue" name="Revenue" fill="#059669" radius={[3, 3, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Top Categories by Sales</CardTitle></CardHeader>
          <CardContent className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categorySales} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v / 1000}k`} />
                <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => formatINR(v)} />
                <Bar dataKey="value" name="Sales" fill="#0284c7" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Top-Selling Products</CardTitle></CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border text-xs">
              {topProducts.map((tp, idx) => (
                <div key={idx} className="flex items-center justify-between px-4 py-2.5">
                  <div className="truncate pr-2">
                    <div className="font-medium truncate">{tp.name}</div>
                    <div className="text-[11px] text-muted-foreground">{tp.qty.toFixed(1)} units sold</div>
                  </div>
                  <div className="font-semibold text-emerald-600">{formatINR(tp.rev)}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Transactions</CardTitle>
            <Link to="/sales" className="text-[11px] text-emerald-600 flex items-center gap-0.5 hover:underline">
              All <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border text-xs">
              {filteredSales.slice(0, 6).map((s) => (
                <div key={s.id} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <div className="font-medium">{s.invoiceNo}</div>
                    <div className="text-[11px] text-muted-foreground">{s.customerName} · {formatDateTime(s.createdAt)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{formatINR(s.grandTotal)}</div>
                    <Badge tone="slate">{s.paymentMethod}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inventory Alerts</CardTitle>
            <Link to="/inventory" className="text-[11px] text-emerald-600 flex items-center gap-0.5 hover:underline">
              Restock <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border text-xs">
              {lowAlerts.map((a, idx) => (
                <div key={idx} className="flex items-center justify-between px-4 py-2.5">
                  <div className="truncate pr-2">
                    <div className="font-medium truncate">{a.product}</div>
                    <div className="text-[11px] text-muted-foreground">{a.store} · Min: {a.min}</div>
                  </div>
                  <Badge tone={a.qty === 0 ? 'red' : 'amber'}>
                    {a.qty === 0 ? 'OUT OF STOCK' : `${a.qty} left`}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
