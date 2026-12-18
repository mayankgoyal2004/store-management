import * as React from 'react';
import { Plus, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { ExpenseCategory } from '@/types/erp';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { daysUntil, exportToCSV, formatDate, formatINR } from '@/lib/utils';

const EXPENSE_CATS: ExpenseCategory[] = ['Rent', 'Electricity', 'Employee salaries', 'Transportation', 'Maintenance', 'Miscellaneous'];

const REPORT_TYPES = [
  'Sales Report', 'Purchase Report', 'Inventory Valuation', 'Stock Movement',
  'Profit & Loss', 'Expense Report', 'GST Tax Report', 'Staff Performance',
  'Store Performance', 'Supplier Payables', 'Customer Udhaar', 'Damaged Stock',
  'Expired Products', 'Best-Selling Products', 'Slow-Moving Products',
];

export function FinanceReportsPage({ initialTab = 'finance' }: { initialTab?: 'finance' | 'reports' }) {
  const { data, activeStoreId, activeUser, addExpense } = useErpStore();
  const [tab, setTab] = React.useState<'finance' | 'reports'>(initialTab);
  const [expOpen, setExpOpen] = React.useState(false);
  const [selectedReport, setSelectedReport] = React.useState(REPORT_TYPES[0]);

  // Expense form
  const [expStore, setExpStore] = React.useState(activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId);
  const [expCat, setExpCat] = React.useState<ExpenseCategory>('Electricity');
  const [expDesc, setExpDesc] = React.useState('');
  const [expAmt, setExpAmt] = React.useState('');

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const storeIds = activeStoreId === 'ALL' ? data.stores.map((s) => s.id) : [activeStoreId];
  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));

  const finance = React.useMemo(() => {
    const sales = data.sales.filter((s) => storeIds.includes(s.storeId));
    const revenue = sales.reduce((a, s) => a + s.grandTotal, 0);
    const taxCollected = sales.reduce((a, s) => a + s.taxTotal, 0);
    const netSales = revenue - taxCollected;
    const cogs = sales.reduce((a, s) => a + s.items.reduce((ia, i) => ia + i.costPrice * i.quantity, 0), 0);
    const grossProfit = netSales - cogs;
    const expenses = data.expenses.filter((e) => storeIds.includes(e.storeId));
    const totalExpenses = expenses.reduce((a, e) => a + e.amount, 0);
    const operatingProfit = grossProfit - totalExpenses;
    const supplierDue = data.suppliers.reduce((a, s) => a + s.outstandingBalance, 0);
    const customerDue = data.customers.reduce((a, c) => a + c.udhaarBalance, 0);
    return { revenue, taxCollected, netSales, cogs, grossProfit, totalExpenses, operatingProfit, supplierDue, customerDue, expenses };
  }, [data, storeIds]);

  // Build rows for whichever of the 15 reports is selected
  const reportRows = React.useMemo((): Record<string, string | number>[] => {
    switch (selectedReport) {
      case 'Sales Report':
        return data.sales.filter((s) => storeIds.includes(s.storeId)).slice(0, 50).map((s) => ({
          Invoice: s.invoiceNo, Date: formatDate(s.createdAt), Store: storeMap[s.storeId], Customer: s.customerName, Payment: s.paymentMethod, Total: s.grandTotal,
        }));
      case 'Purchase Report':
        return data.purchaseOrders.map((p) => ({ PO: p.poNumber, Status: p.status, Store: storeMap[p.storeId], Total: p.grandTotal, Expected: p.expectedDate }));
      case 'Expense Report':
        return finance.expenses.map((e) => ({ Date: e.date, Store: storeMap[e.storeId], Category: e.category, Description: e.description, Amount: e.amount }));
      case 'GST Tax Report':
        return data.sales.filter((s) => storeIds.includes(s.storeId)).slice(0, 50).map((s) => ({
          Invoice: s.invoiceNo, Taxable: Number((s.grandTotal - s.taxTotal).toFixed(2)), CGST: Number((s.taxTotal / 2).toFixed(2)), SGST: Number((s.taxTotal / 2).toFixed(2)), TotalGST: s.taxTotal,
        }));
      case 'Profit & Loss':
        return [
          { LineItem: 'Gross Revenue', Amount: finance.revenue },
          { LineItem: 'Less: GST Collected', Amount: -finance.taxCollected },
          { LineItem: 'Net Sales', Amount: finance.netSales },
          { LineItem: 'Less: Cost of Goods Sold (COGS)', Amount: -finance.cogs },
          { LineItem: 'Gross Profit', Amount: finance.grossProfit },
          { LineItem: 'Less: Operating Expenses', Amount: -finance.totalExpenses },
          { LineItem: 'Operating Profit (EBITDA)', Amount: finance.operatingProfit },
        ];
      case 'Damaged Stock':
        return data.movements.filter((m) => m.movementType === 'DAMAGED').map((m) => ({ Date: formatDate(m.timestamp), Store: storeMap[m.storeId], ProductID: m.productId, Qty: m.movementQty, Reason: m.reason }));
      case 'Expired Products':
        return data.batches.filter((b) => daysUntil(b.expiryDate) <= 30).map((b) => ({ Batch: b.batchNumber, Store: storeMap[b.storeId], Expiry: b.expiryDate, Qty: b.quantity, DaysLeft: daysUntil(b.expiryDate) }));
      case 'Supplier Payables':
        return data.suppliers.map((s) => ({ Supplier: s.name, GSTIN: s.gstin, TotalPurchases: s.totalPurchases, Outstanding: s.outstandingBalance }));
      case 'Customer Udhaar':
        return data.customers.filter((c) => c.udhaarBalance > 0).map((c) => ({ Customer: c.name, Phone: c.phone, Tier: c.membership, UdhaarDue: c.udhaarBalance }));
      case 'Store Performance':
        return data.stores.map((st) => ({
          Store: st.name,
          Sales: data.sales.filter((s) => s.storeId === st.id).reduce((a, s) => a + s.grandTotal, 0),
          Expenses: data.expenses.filter((e) => e.storeId === st.id).reduce((a, e) => a + e.amount, 0),
        }));
      default:
        return data.products.slice(0, 40).map((p) => {
          const qty = storeIds.reduce((a, sid) => a + (data.stock[sid]?.[p.id] ?? 0), 0);
          return { SKU: p.sku, Product: p.name, Stock: qty, Cost: p.purchasePrice, Selling: p.sellingPrice, Valuation: qty * p.purchasePrice };
        });
    }
  }, [selectedReport, data, storeIds, finance, storeMap]);

  const cols = reportRows.length ? Object.keys(reportRows[0]) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div>
          <h1 className="text-lg font-semibold">Finance, P&L & Reports</h1>
          <p className="text-xs text-muted-foreground">Live P&L calculated directly from POS transactions, COGS, and store operating expenses.</p>
        </div>
        <Button size="sm" onClick={() => setExpOpen(true)}><Plus className="h-3.5 w-3.5" /> Record Expense</Button>
      </div>

      <div className="flex gap-1.5 border-b border-border pb-2 no-print">
        <button onClick={() => setTab('finance')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'finance' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Finance & P&L</button>
        <button onClick={() => setTab('reports')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'reports' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Reports Center (15)</button>
      </div>

      {tab === 'finance' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-3"><div className="text-[11px] text-muted-foreground">Total Revenue</div><div className="text-lg font-bold text-emerald-600">{formatINR(finance.revenue)}</div></Card>
            <Card className="p-3"><div className="text-[11px] text-muted-foreground">Gross Profit</div><div className="text-lg font-bold">{formatINR(finance.grossProfit)}</div></Card>
            <Card className="p-3"><div className="text-[11px] text-muted-foreground">Operating Expenses</div><div className="text-lg font-bold text-amber-600">{formatINR(finance.totalExpenses)}</div></Card>
            <Card className="p-3"><div className="text-[11px] text-muted-foreground">Operating Profit</div><div className={`text-lg font-bold ${finance.operatingProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatINR(finance.operatingProfit)}</div></Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader><CardTitle>Profit & Loss Summary</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between"><span>Gross Revenue</span><span className="font-semibold">{formatINR(finance.revenue)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>GST Tax Liability</span><span>-{formatINR(finance.taxCollected)}</span></div>
                <div className="flex justify-between"><span>Net Sales</span><span className="font-semibold">{formatINR(finance.netSales)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Cost of Goods Sold</span><span>-{formatINR(finance.cogs)}</span></div>
                <div className="flex justify-between border-t border-border pt-2 font-semibold"><span>Gross Profit</span><span>{formatINR(finance.grossProfit)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Operating Expenses</span><span>-{formatINR(finance.totalExpenses)}</span></div>
                <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                  <span>Operating Profit</span>
                  <span className={finance.operatingProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}>{formatINR(finance.operatingProfit)}</span>
                </div>
                <div className="pt-3 border-t border-border space-y-1 text-[11px]">
                  <div className="flex justify-between"><span>Supplier Outstanding Payables</span><span className="text-amber-600 font-semibold">{formatINR(finance.supplierDue)}</span></div>
                  <div className="flex justify-between"><span>Customer Udhaar Receivables</span><span className="text-blue-600 font-semibold">{formatINR(finance.customerDue)}</span></div>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader><CardTitle>Recorded Expenses ({finance.expenses.length})</CardTitle></CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                    <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Store</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Description</th><th className="px-3 py-2">Amount</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {finance.expenses.map((e) => (
                      <tr key={e.id}>
                        <td className="px-3 py-2">{e.date}</td>
                        <td className="px-3 py-2">{storeMap[e.storeId]}</td>
                        <td className="px-3 py-2"><Badge tone="slate">{e.category}</Badge></td>
                        <td className="px-3 py-2">{e.description}</td>
                        <td className="px-3 py-2 font-semibold text-amber-600">{formatINR(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            <Select value={selectedReport} onChange={(e) => setSelectedReport(e.target.value)} className="w-64">
              {REPORT_TYPES.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { exportToCSV(`${selectedReport.toLowerCase().replace(/\s+/g, '-')}.csv`, reportRows); toast.success('Report exported.'); }}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>{cols.map((c) => <th key={c} className="px-3 py-2.5">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {reportRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-muted/40">
                    {cols.map((c) => <td key={c} className="px-3 py-2">{typeof row[c] === 'number' && Math.abs(row[c] as number) > 50 ? formatINR(row[c] as number) : String(row[c])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={expOpen} onClose={() => setExpOpen(false)} title="Record Operating Expense">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="font-medium">Store</label><Select value={expStore} onChange={(e) => setExpStore(e.target.value)}>{data.stores.map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}</Select></div>
            <div><label className="font-medium">Category</label><Select value={expCat} onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}>{EXPENSE_CATS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></div>
          </div>
          <div><label className="font-medium">Description</label><Input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Monthly electricity bill / logistics" /></div>
          <div><label className="font-medium">Amount (₹)</label><Input type="number" min="1" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} /></div>
          <Button className="w-full" onClick={() => { if (!expDesc || !Number(expAmt)) return; addExpense({ storeId: expStore, category: expCat, description: expDesc, amount: Number(expAmt), date: new Date().toISOString().slice(0, 10), paymentMode: 'BANK', recordedBy: activeUser }); toast.success('Expense recorded. Operating profit updated.'); setExpOpen(false); setExpDesc(''); setExpAmt(''); }}>Save Expense</Button>
        </div>
      </Dialog>
    </div>
  );
}
