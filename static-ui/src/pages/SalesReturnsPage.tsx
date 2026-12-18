import * as React from 'react';
import { RotateCcw, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { exportToCSV, formatDateTime, formatINR } from '@/lib/utils';

export function SalesReturnsPage({ initialTab = 'sales' }: { initialTab?: 'sales' | 'returns' }) {
  const { data, activeStoreId, createReturn } = useErpStore();
  const [tab, setTab] = React.useState<'sales' | 'returns'>(initialTab);
  const [search, setSearch] = React.useState('');
  const [retOpen, setRetOpen] = React.useState(false);

  // Return form
  const [retType, setRetType] = React.useState<'CUSTOMER' | 'SUPPLIER'>('CUSTOMER');
  const [refNo, setRefNo] = React.useState(data.sales[0]?.invoiceNo || '');
  const [prodId, setProdId] = React.useState(data.products[0].id);
  const [qty, setQty] = React.useState('1');
  const [restockable, setRestockable] = React.useState(true);
  const [reason, setReason] = React.useState('Customer changed mind (seal intact)');

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const storeIds = activeStoreId === 'ALL' ? data.stores.map((s) => s.id) : [activeStoreId];
  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));

  const sales = data.sales.filter(
    (s) =>
      storeIds.includes(s.storeId) &&
      (!search || s.invoiceNo.toLowerCase().includes(search.toLowerCase()) || s.customerName.toLowerCase().includes(search.toLowerCase()))
  );

  const handleReturn = () => {
    const p = data.products.find((x) => x.id === prodId);
    if (!p) return;
    const q = Number(qty) || 1;
    const amt = Number((q * (retType === 'CUSTOMER' ? p.sellingPrice : p.purchasePrice)).toFixed(2));
    createReturn({
      type: retType,
      storeId: activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId,
      referenceNo: refNo || 'MANUAL-REF',
      partyName: retType === 'CUSTOMER' ? 'Walk-in / Registered Customer' : data.suppliers[0].name,
      items: [{ productId: p.id, productName: p.name, quantity: q, refundAmount: amt, restockable }],
      totalAmount: amt,
      reason,
      refundMethod: 'UPI',
      status: 'COMPLETED',
    });
    toast.success(`Return recorded (${restockable ? 'restocked to inventory' : 'marked non-restockable'}).`);
    setRetOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Sales History & Returns</h1>
          <p className="text-xs text-muted-foreground">Complete POS invoice ledger and restock-aware customer/supplier returns.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => exportToCSV('freshmart-sales.csv', sales.map((s) => ({ invoice: s.invoiceNo, date: s.createdAt, customer: s.customerName, method: s.paymentMethod, total: s.grandTotal })))}>
            <Download className="h-3.5 w-3.5" /> Export Sales
          </Button>
          <Button size="sm" onClick={() => setRetOpen(true)}><RotateCcw className="h-3.5 w-3.5" /> Process Return</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          <button onClick={() => setTab('sales')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'sales' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Sales Invoices ({sales.length})</button>
          <button onClick={() => setTab('returns')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'returns' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Returns & Refunds ({data.returns.length})</button>
        </div>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice or customer..." className="w-64" />
      </div>

      {tab === 'sales' ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Invoice #</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Store</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Items</th>
                <th className="px-3 py-2.5">GST</th>
                <th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {sales.slice(0, 60).map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2 font-mono font-semibold">{s.invoiceNo}</td>
                  <td className="px-3 py-2 text-muted-foreground">{formatDateTime(s.createdAt)}</td>
                  <td className="px-3 py-2">{storeMap[s.storeId]}</td>
                  <td className="px-3 py-2">{s.customerName}</td>
                  <td className="px-3 py-2">{s.items.length}</td>
                  <td className="px-3 py-2">{formatINR(s.taxTotal)}</td>
                  <td className="px-3 py-2 font-semibold text-emerald-600">{formatINR(s.grandTotal)}</td>
                  <td className="px-3 py-2"><Badge tone="slate">{s.paymentMethod}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.returns.map((r) => (
            <div key={r.id} className="rounded-lg border border-border bg-card p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold">{r.returnNo}</span>
                  <Badge tone={r.type === 'CUSTOMER' ? 'blue' : 'amber'}>{r.type}</Badge>
                  <Badge tone="emerald">{r.status}</Badge>
                </div>
                <div className="mt-1 text-muted-foreground">Ref: {r.referenceNo} · {r.partyName} · {r.reason}</div>
              </div>
              <div className="text-right">
                <div className="font-bold text-red-600">{formatINR(r.totalAmount)}</div>
                <div className="text-[11px] text-muted-foreground">{r.items[0]?.restockable ? 'Restocked' : 'Non-restockable'}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={retOpen} onClose={() => setRetOpen(false)} title="Process Return & Refund">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="font-medium">Return Type</label><Select value={retType} onChange={(e) => setRetType(e.target.value as any)}><option value="CUSTOMER">Customer Return</option><option value="SUPPLIER">Supplier Return</option></Select></div>
            <div><label className="font-medium">Invoice / PO Ref</label><Input value={refNo} onChange={(e) => setRefNo(e.target.value)} /></div>
          </div>
          <div><label className="font-medium">Product</label><Select value={prodId} onChange={(e) => setProdId(e.target.value)}>{data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
          <div><label className="font-medium">Quantity</label><Input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
          <div><label className="font-medium">Reason</label><Input value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={restockable} onChange={(e) => setRestockable(e.target.checked)} className="accent-emerald-600" />
            Eligible for resale (automatically restock to inventory)
          </label>
          <Button className="w-full" onClick={handleReturn}>Confirm Return & Refund</Button>
        </div>
      </Dialog>
    </div>
  );
}
