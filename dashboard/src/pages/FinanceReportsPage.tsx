import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Select } from '@/components/ui/input';
import { exportToExcel, formatDate, formatDateTime, formatINR } from '@/lib/utils';

type ReportKey =
  | 'Sales Report'
  | 'GST Tax Report'
  | 'Profit & Loss'
  | 'Store Performance'
  | 'Best-Selling Products'
  | 'Category Sales'
  | 'Payment Mix'
  | 'Inventory Valuation'
  | 'Stock Movement'
  | 'Damaged Stock'
  | 'Expired Products'
  | 'Low Stock Alerts'
  | 'Returns Report'
  | 'Purchase Report'
  | 'Expense Report'
  | 'Supplier Payables'
  | 'Customer Udhaar'
  | 'Staff Performance'
  | 'Slow-Moving Products';

const LIVE_REPORTS: ReportKey[] = [
  'Sales Report',
  'GST Tax Report',
  'Profit & Loss',
  'Store Performance',
  'Best-Selling Products',
  'Category Sales',
  'Payment Mix',
  'Inventory Valuation',
  'Stock Movement',
  'Damaged Stock',
  'Expired Products',
  'Low Stock Alerts',
  'Returns Report',
];

const DEFERRED_REPORTS: ReportKey[] = [
  'Purchase Report',
  'Expense Report',
  'Supplier Payables',
  'Customer Udhaar',
  'Staff Performance',
  'Slow-Moving Products',
];

const REPORT_TYPES: ReportKey[] = [...LIVE_REPORTS, ...DEFERRED_REPORTS];

const DEFERRED_NOTES: Partial<Record<ReportKey, string>> = {
  'Purchase Report': 'Purchase Orders & GRN domain API is still Phase 5.',
  'Expense Report': 'Operating expenses are not persisted on the backend yet.',
  'Supplier Payables': 'Supplier outstanding balance is not tracked in the live API yet.',
  'Customer Udhaar': 'Customer credit / udhaar ledger is not exposed on the live API yet.',
  'Staff Performance': 'Cashier performance metrics API is not available yet.',
  'Slow-Moving Products': 'Slow-mover ranking requires a dedicated inventory analytics endpoint.',
};

export function FinanceReportsPage({ initialTab = 'finance' }: { initialTab?: 'finance' | 'reports' }) {
  const { authUser, hasApiPermission } = useErpStore();
  const { scopedStoreId, isAllOutlets, scopeLabel } = useOutletScope();
  const [tab, setTab] = React.useState<'finance' | 'reports'>(initialTab);
  const [selectedReport, setSelectedReport] = React.useState<ReportKey>('Sales Report');
  const [rangeDays, setRangeDays] = React.useState<7 | 14 | 30 | 90>(30);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const canReadReport = hasApiPermission('REPORT:READ', scopedStoreId);
  const canReadSales = hasApiPermission('SALE:READ', scopedStoreId);
  const canReadReturns = hasApiPermission('RETURN:READ', scopedStoreId);
  const canReadStock = hasApiPermission('STOCK:READ', scopedStoreId);

  const summaryQuery = useQuery({
    queryKey: ['finance-summary', authUser?.id, scopedStoreId ?? 'ALL', rangeDays],
    queryFn: () => erpApi.getDashboardSummary({ storeId: scopedStoreId, rangeDays }),
    enabled: Boolean(authUser?.id && canReadReport),
  });

  const salesQuery = useQuery({
    queryKey: ['finance-sales', authUser?.id, scopedStoreId ?? 'ALL'],
    queryFn: () =>
      erpApi.listPosSales({
        storeId: scopedStoreId,
        status: 'COMPLETED',
        page: 1,
        limit: 100,
      }),
    enabled: Boolean(
      authUser?.id &&
        canReadSales &&
        (tab === 'finance' ||
          selectedReport === 'Sales Report' ||
          selectedReport === 'GST Tax Report' ||
          selectedReport === 'Profit & Loss')
    ),
  });

  const returnsQuery = useQuery({
    queryKey: ['finance-returns', authUser?.id, scopedStoreId ?? 'ALL'],
    queryFn: () =>
      erpApi.listPosReturns({
        storeId: scopedStoreId,
        page: 1,
        limit: 100,
      }),
    enabled: Boolean(authUser?.id && canReadReturns && selectedReport === 'Returns Report'),
  });

  const balancesQuery = useQuery({
    queryKey: ['finance-balances', authUser?.id, scopedStoreId ?? 'ALL'],
    queryFn: () =>
      erpApi.listStockBalances({
        storeId: scopedStoreId,
        page: 1,
        limit: 100,
      }),
    enabled: Boolean(authUser?.id && canReadStock && selectedReport === 'Inventory Valuation'),
  });

  const ledgerQuery = useQuery({
    queryKey: ['finance-ledger', authUser?.id, scopedStoreId ?? 'ALL', selectedReport],
    queryFn: () =>
      erpApi.listStockLedger({
        storeId: scopedStoreId,
        movementType: selectedReport === 'Damaged Stock' ? 'DAMAGED' : undefined,
        page: 1,
        limit: 100,
      }),
    enabled: Boolean(
      authUser?.id &&
        canReadStock &&
        (selectedReport === 'Stock Movement' || selectedReport === 'Damaged Stock')
    ),
  });

  const batchesQuery = useQuery({
    queryKey: ['finance-batches-expiry', authUser?.id, scopedStoreId ?? 'ALL'],
    queryFn: () =>
      erpApi.listStockBatches({
        storeId: scopedStoreId,
        expiryStatus: 'ALL',
        expiryWindowDays: 30,
        page: 1,
        limit: 100,
      }),
    enabled: Boolean(authUser?.id && canReadStock && selectedReport === 'Expired Products'),
  });

  const summary = summaryQuery.data?.data;
  const sales = salesQuery.data?.data ?? [];
  const taxCollected = sales.reduce((a, s) => a + (s.taxTotal || 0), 0);
  const revenue = summary?.kpis.totalSales ?? sales.reduce((a, s) => a + s.grandTotal, 0);
  const grossProfit = summary?.kpis.grossProfit ?? 0;
  const cogs = Math.max(0, revenue - grossProfit);
  const returnsTotal = summary?.kpis.totalReturns ?? 0;
  const inventoryValuation = summary?.kpis.inventoryValuation ?? 0;
  const netSalesApprox = Math.max(0, revenue - taxCollected);

  const isDeferred = DEFERRED_REPORTS.includes(selectedReport);

  const reportRows = React.useMemo((): Record<string, string | number>[] => {
    if (isDeferred) return [];

    switch (selectedReport) {
      case 'Sales Report':
        return sales.map((s) => ({
          Invoice: s.documentNo,
          Date: formatDateTime(s.occurredAt),
          Store: s.store?.city || s.store?.name || s.storeId,
          Customer: s.customer?.name || 'Walk-in',
          Payment: s.payments.map((p) => p.method).join('+') || '—',
          Subtotal: s.subtotal,
          GST: s.taxTotal,
          Total: s.grandTotal,
        }));
      case 'GST Tax Report':
        return sales.map((s) => {
          const cgst = Number((s.taxTotal / 2).toFixed(2));
          return {
            Invoice: s.documentNo,
            Date: formatDate(s.occurredAt),
            Store: s.store?.city || s.store?.name || s.storeId,
            Taxable: Number((s.grandTotal - s.taxTotal).toFixed(2)),
            CGST: cgst,
            SGST: Number((s.taxTotal - cgst).toFixed(2)),
            TotalGST: s.taxTotal,
          };
        });
      case 'Profit & Loss':
        return [
          { LineItem: `Gross Revenue (${rangeDays}d)`, Amount: revenue },
          { LineItem: 'Less: GST Collected (from invoices)', Amount: -taxCollected },
          { LineItem: 'Net Sales (approx.)', Amount: netSalesApprox },
          { LineItem: 'Less: Cost of Goods Sold (COGS)', Amount: -cogs },
          { LineItem: 'Gross Profit', Amount: grossProfit },
          { LineItem: 'Less: Returns / Refunds', Amount: -returnsTotal },
          { LineItem: 'Operating Expenses', Amount: 0 },
          {
            LineItem: 'Note: Expenses API pending — treated as ₹0',
            Amount: 0,
          },
        ];
      case 'Store Performance':
        return (summary?.storePerformance ?? []).map((st) => ({
          Store: st.name,
          Code: st.code,
          Revenue: st.revenue,
          Returns: st.returns,
          Net: Number((st.revenue - st.returns).toFixed(2)),
        }));
      case 'Best-Selling Products':
        return (summary?.topProducts ?? []).map((p) => ({
          SKU: p.sku,
          Product: p.name,
          QtySold: p.qty,
          Revenue: p.rev,
        }));
      case 'Category Sales':
        return (summary?.categorySales ?? []).map((c) => ({
          Category: c.name,
          Revenue: c.value,
        }));
      case 'Payment Mix':
        return (summary?.paymentMix ?? []).map((p) => ({
          Method: p.name,
          Amount: p.value,
        }));
      case 'Inventory Valuation':
        return (balancesQuery.data?.data ?? []).map((b) => ({
          Store: b.storeName,
          SKU: b.sku,
          Product: b.productName,
          OnHand: b.onHandQty,
          AvgCost: b.averageCost,
          Valuation: b.valuation,
        }));
      case 'Stock Movement':
        return (ledgerQuery.data?.data ?? []).map((m) => ({
          Date: formatDateTime(m.occurredAt),
          Store: m.storeName,
          Type: m.movementType,
          SKU: m.sku,
          Product: m.productName,
          Qty: m.movementQty,
          Reason: m.reason,
        }));
      case 'Damaged Stock':
        return (ledgerQuery.data?.data ?? []).map((m) => ({
          Date: formatDateTime(m.occurredAt),
          Store: m.storeName,
          SKU: m.sku,
          Product: m.productName,
          Qty: m.movementQty,
          Reason: m.reason,
          Actor: m.actorName,
        }));
      case 'Expired Products':
        return (batchesQuery.data?.data ?? [])
          .filter((b) => b.expiryHealth === 'EXPIRED' || b.expiryHealth === 'EXPIRING_SOON')
          .map((b) => ({
            Batch: b.batchNumber,
            Store: b.storeName,
            SKU: b.sku,
            Product: b.productName,
            Expiry: b.expiryDate || '—',
            Qty: b.remainingQty,
            DaysLeft: b.daysUntilExpiry ?? '—',
            Health: b.expiryHealth,
          }));
      case 'Low Stock Alerts':
        return (summary?.lowStockAlerts ?? []).map((a) => ({
          Store: a.storeName,
          SKU: a.sku,
          Product: a.productName,
          Qty: a.qty,
          Min: a.min,
          Unit: a.unit,
        }));
      case 'Returns Report':
        return (returnsQuery.data?.data ?? []).map((r) => ({
          ReturnNo: r.documentNo,
          Original: r.originalDocumentNo || r.originalSaleId,
          Date: formatDateTime(r.occurredAt),
          Store: r.store?.name || r.storeId,
          Reason: r.reason,
          Refund: r.totalRefundAmount,
        }));
      default:
        return [];
    }
  }, [
    isDeferred,
    selectedReport,
    sales,
    rangeDays,
    revenue,
    taxCollected,
    netSalesApprox,
    cogs,
    grossProfit,
    returnsTotal,
    summary,
    balancesQuery.data,
    ledgerQuery.data,
    batchesQuery.data,
    returnsQuery.data,
  ]);

  const cols = reportRows.length ? Object.keys(reportRows[0]) : [];

  const reportLoading =
    (selectedReport === 'Sales Report' ||
      selectedReport === 'GST Tax Report' ||
      selectedReport === 'Profit & Loss') &&
    salesQuery.isFetching
      ? true
      : selectedReport === 'Returns Report' && returnsQuery.isFetching
        ? true
        : selectedReport === 'Inventory Valuation' && balancesQuery.isFetching
          ? true
          : (selectedReport === 'Stock Movement' || selectedReport === 'Damaged Stock') &&
              ledgerQuery.isFetching
            ? true
            : selectedReport === 'Expired Products' && batchesQuery.isFetching
              ? true
              : (selectedReport === 'Store Performance' ||
                  selectedReport === 'Best-Selling Products' ||
                  selectedReport === 'Category Sales' ||
                  selectedReport === 'Payment Mix' ||
                  selectedReport === 'Low Stock Alerts') &&
                summaryQuery.isFetching;

  if (!canReadReport && !canReadSales && !canReadStock) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-xs text-muted-foreground">
        You do not have permission to view finance or reports (`REPORT:READ` / `SALE:READ` / `STOCK:READ`).
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div>
          <h1 className="text-lg font-semibold">Finance, P&amp;L &amp; Reports</h1>
          <p className="text-xs text-muted-foreground">
            Live totals from POS sales, stock valuation, and dashboard report APIs — follows header
            outlet filter.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          <Select
            value={String(rangeDays)}
            onChange={(e) => setRangeDays(Number(e.target.value) as 7 | 14 | 30 | 90)}
            className="w-28"
          >
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
          </Select>
        </div>
      </div>

      <div className="flex gap-1.5 border-b border-border pb-2 no-print">
        <button
          type="button"
          onClick={() => setTab('finance')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'finance' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
          }`}
        >
          Finance &amp; P&amp;L
        </button>
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'reports' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
          }`}
        >
          Reports Center ({LIVE_REPORTS.length} live)
        </button>
      </div>

      {tab === 'finance' ? (
        <div className="space-y-4">
          {summaryQuery.isLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-8 justify-center">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading finance summary…
            </div>
          ) : summaryQuery.isError ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Failed to load report summary. Check `REPORT:READ` permission and try again.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Total Revenue ({rangeDays}d)</div>
                  <div className="text-lg font-bold text-emerald-600">{formatINR(revenue)}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Gross Profit</div>
                  <div className="text-lg font-bold">{formatINR(grossProfit)}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">GST Collected (invoices)</div>
                  <div className="text-lg font-bold text-amber-600">{formatINR(taxCollected)}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Inventory Valuation</div>
                  <div className="text-lg font-bold text-violet-600">{formatINR(inventoryValuation)}</div>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle>Profit &amp; Loss Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span>Gross Revenue</span>
                      <span className="font-semibold">{formatINR(revenue)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>GST in invoices</span>
                      <span>-{formatINR(taxCollected)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Net Sales (approx.)</span>
                      <span className="font-semibold">{formatINR(netSalesApprox)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Cost of Goods Sold</span>
                      <span>-{formatINR(cogs)}</span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-2 font-semibold">
                      <span>Gross Profit</span>
                      <span>{formatINR(grossProfit)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Returns / Refunds</span>
                      <span>-{formatINR(returnsTotal)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Operating Expenses</span>
                      <span className="italic">API pending</span>
                    </div>
                    <div className="pt-3 border-t border-border space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span>Invoices ({rangeDays}d)</span>
                        <span className="font-semibold">{summary?.kpis.invoiceCount ?? sales.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Low-stock SKUs</span>
                        <span className="font-semibold text-amber-600">
                          {summary?.kpis.lowStockCount ?? 0}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Expiring lots (30d)</span>
                        <span className="font-semibold text-red-600">
                          {summary?.kpis.expiringCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Recent POS invoices</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    {salesQuery.isLoading ? (
                      <div className="flex items-center gap-2 px-3 py-6 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading sales…
                      </div>
                    ) : sales.length === 0 ? (
                      <p className="px-3 py-6 text-xs text-muted-foreground">No completed sales in scope.</p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2">Invoice</th>
                            <th className="px-3 py-2">When</th>
                            <th className="px-3 py-2">Store</th>
                            <th className="px-3 py-2">Customer</th>
                            <th className="px-3 py-2">GST</th>
                            <th className="px-3 py-2">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {sales.slice(0, 25).map((s) => (
                            <tr key={s.id}>
                              <td className="px-3 py-2 font-mono">{s.documentNo}</td>
                              <td className="px-3 py-2">{formatDateTime(s.occurredAt)}</td>
                              <td className="px-3 py-2">{s.store?.city || s.store?.name || '—'}</td>
                              <td className="px-3 py-2">{s.customer?.name || 'Walk-in'}</td>
                              <td className="px-3 py-2">{formatINR(s.taxTotal)}</td>
                              <td className="px-3 py-2 font-semibold text-emerald-600">
                                {formatINR(s.grandTotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            <Select
              value={selectedReport}
              onChange={(e) => setSelectedReport(e.target.value as ReportKey)}
              className="w-72"
            >
              <optgroup label="Live (backend)">
                {LIVE_REPORTS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Coming soon">
                {DEFERRED_REPORTS.map((r) => (
                  <option key={r} value={r}>
                    {r} (pending)
                  </option>
                ))}
              </optgroup>
            </Select>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isDeferred || reportRows.length === 0}
                onClick={() => {
                  exportToExcel(
                    `${selectedReport.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
                    reportRows,
                    selectedReport.slice(0, 31)
                  );
                  toast.success('Excel report exported.');
                }}
              >
                <Download className="h-3.5 w-3.5" /> Export Excel
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
            </div>
          </div>

          {isDeferred ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-xs space-y-2">
              <Badge tone="slate">Pending backend</Badge>
              <p className="font-medium">{selectedReport}</p>
              <p className="text-muted-foreground">
                {DEFERRED_NOTES[selectedReport] || 'This report is not backed by a live API yet.'}
              </p>
            </div>
          ) : reportLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading {selectedReport}…
            </div>
          ) : reportRows.length === 0 ? (
            <div className="rounded-lg border border-border bg-card p-6 text-xs text-muted-foreground">
              No rows for <strong>{selectedReport}</strong> in the current outlet / filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    {cols.map((c) => (
                      <th key={c} className="px-3 py-2.5">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {reportRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-muted/40">
                      {cols.map((c) => {
                        const val = row[c];
                        const isMoney =
                          typeof val === 'number' &&
                          /amount|total|revenue|refund|valuation|gst|cgst|sgst|taxable|avgcost|subtotal|net|cost|cogs|profit/i.test(
                            c
                          );
                        return (
                          <td key={c} className="px-3 py-2">
                            {isMoney ? formatINR(val as number) : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
