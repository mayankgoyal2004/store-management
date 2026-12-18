import * as React from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { StockMovementType } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { daysUntil, exportToCSV, formatDate, formatDateTime, formatINR } from '@/lib/utils';

export function InventoryPage({ initialTab = 'stock' }: { initialTab?: 'stock' | 'batches' | 'ledger' }) {
  const { data, activeStoreId, adjustStock } = useErpStore();
  const [tab, setTab] = React.useState<'stock' | 'batches' | 'ledger'>(initialTab);
  const [search, setSearch] = React.useState('');
  const [modalMode, setModalMode] = React.useState<'IN' | 'OUT' | null>(null);

  // Stock entry form
  const defaultStore = activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId;
  const [storeId, setStoreId] = React.useState(defaultStore);
  const [productId, setProductId] = React.useState(data.products[0]?.id || '');
  const [qty, setQty] = React.useState('10');
  const [moveType, setMoveType] = React.useState<StockMovementType>('STOCK_IN');
  const [reason, setReason] = React.useState('');
  const [batchNo, setBatchNo] = React.useState(`B${Math.floor(2600 + Math.random() * 900)}`);
  const [expiryDate, setExpiryDate] = React.useState(new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10));

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const openModal = (mode: 'IN' | 'OUT') => {
    setStoreId(activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId);
    setMoveType(mode === 'IN' ? 'STOCK_IN' : 'DAMAGED');
    setReason(mode === 'IN' ? 'Manual replenishment' : 'Damaged / expired write-off');
    setModalMode(mode);
  };

  const handleAdjust = () => {
    const num = Number(qty);
    if (!num || num <= 0) { toast.error('Enter a valid positive quantity.'); return; }
    const delta = modalMode === 'IN' ? num : -num;
    const res = adjustStock({
      storeId, productId, delta, movementType: moveType, reason: reason || moveType,
      batchNumber: modalMode === 'IN' ? batchNo : undefined,
      expiryDate: modalMode === 'IN' ? expiryDate : undefined,
    });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(`Stock ${modalMode === 'IN' ? 'increased' : 'decreased'} and logged in Stock Ledger.`);
    setModalMode(null);
  };

  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));
  const prodMap = Object.fromEntries(data.products.map((p) => [p.id, p]));
  const storeIds = activeStoreId === 'ALL' ? data.stores.map((s) => s.id) : [activeStoreId];

  const stockRows = React.useMemo(() => {
    const q = search.toLowerCase();
    return data.products
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q))
      .map((p) => {
        const byStore = data.stores.map((s) => ({ id: s.id, city: s.city, qty: data.stock[s.id]?.[p.id] ?? 0 }));
        const total = storeIds.reduce((sum, sid) => sum + (data.stock[sid]?.[p.id] ?? 0), 0);
        return { product: p, byStore, total, valuation: total * p.purchasePrice };
      });
  }, [data, search, storeIds]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Inventory & Stock Control</h1>
          <p className="text-xs text-muted-foreground">Store-isolated stock quantities, batch expiry tracking, and audit-ready stock ledger.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => openModal('IN')}><ArrowDownToLine className="h-3.5 w-3.5" /> Stock IN</Button>
          <Button variant="outline" size="sm" onClick={() => openModal('OUT')}><ArrowUpFromLine className="h-3.5 w-3.5" /> Stock OUT / Write-Off</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              exportToCSV('freshmart-inventory.csv', stockRows.map((r) => ({
                sku: r.product.sku, name: r.product.name, totalStock: r.total, valuationINR: r.valuation,
              })));
              toast.success('Inventory exported.');
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          {([['stock', 'Current Stock'], ['batches', 'Batch & Expiry'], ['ledger', 'Stock Ledger']] as const).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === k ? 'bg-emerald-600 text-white' : 'bg-card border border-border hover:bg-muted'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter products..." className="w-64" />
      </div>

      {tab === 'stock' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Product</th>
                {data.stores.map((s) => <th key={s.id} className="px-3 py-2.5">{s.city}</th>)}
                <th className="px-3 py-2.5">In Transit</th>
                <th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Valuation</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {stockRows.slice(0, 60).map((r) => (
                <tr key={r.product.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.product.name}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">{r.product.sku}</div>
                  </td>
                  {r.byStore.map((st) => (
                    <td key={st.id} className="px-3 py-2 font-mono">{st.qty}</td>
                  ))}
                  <td className="px-3 py-2 font-mono text-blue-600">{data.inTransitStock[r.product.id] ?? 0}</td>
                  <td className="px-3 py-2 font-semibold">{r.total} {r.product.unit}</td>
                  <td className="px-3 py-2">{formatINR(r.valuation)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.total === 0 ? 'red' : r.total <= r.product.minStockLevel ? 'amber' : 'emerald'}>
                      {r.total === 0 ? 'Out of Stock' : r.total <= r.product.minStockLevel ? 'Low Stock' : 'Healthy'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'batches' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Batch #</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Store</th>
                <th className="px-3 py-2.5">Mfg Date</th>
                <th className="px-3 py-2.5">Expiry Date</th>
                <th className="px-3 py-2.5">Qty</th>
                <th className="px-3 py-2.5">Health</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.batches
                .filter((b) => storeIds.includes(b.storeId))
                .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
                .slice(0, 60)
                .map((b) => {
                  const days = daysUntil(b.expiryDate);
                  return (
                    <tr key={b.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2 font-mono">{b.batchNumber}</td>
                      <td className="px-3 py-2 font-medium">{prodMap[b.productId]?.name || b.productId}</td>
                      <td className="px-3 py-2">{storeMap[b.storeId]}</td>
                      <td className="px-3 py-2">{formatDate(b.mfgDate)}</td>
                      <td className="px-3 py-2">{formatDate(b.expiryDate)}</td>
                      <td className="px-3 py-2 font-semibold">{b.quantity}</td>
                      <td className="px-3 py-2">
                        <Badge tone={days < 0 ? 'red' : days <= 30 ? 'amber' : 'emerald'}>
                          {days < 0 ? `Expired (${Math.abs(days)}d ago)` : days <= 30 ? `Expiring in ${days}d` : `${days}d left`}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Date & Time</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Store</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Prev → New</th>
                <th className="px-3 py-2.5">Delta</th>
                <th className="px-3 py-2.5">Reason / Ref</th>
                <th className="px-3 py-2.5">Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.movements
                .filter((m) => storeIds.includes(m.storeId))
                .slice(0, 80)
                .map((m) => (
                  <tr key={m.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2 text-muted-foreground">{formatDateTime(m.timestamp)}</td>
                    <td className="px-3 py-2 font-medium">{prodMap[m.productId]?.name || m.productId}</td>
                    <td className="px-3 py-2">{storeMap[m.storeId]}</td>
                    <td className="px-3 py-2"><Badge tone={m.movementQty > 0 ? 'emerald' : 'amber'}>{m.movementType}</Badge></td>
                    <td className="px-3 py-2 font-mono">{m.previousQty} → {m.updatedQty}</td>
                    <td className={`px-3 py-2 font-mono font-bold ${m.movementQty > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {m.movementQty > 0 ? `+${m.movementQty}` : m.movementQty}
                    </td>
                    <td className="px-3 py-2">{m.reason} <span className="text-muted-foreground">({m.referenceNo})</span></td>
                    <td className="px-3 py-2">{m.staffName}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock IN / OUT Modal */}
      <Dialog open={!!modalMode} onClose={() => setModalMode(null)} title={modalMode === 'IN' ? 'Record Stock IN' : 'Record Stock OUT / Adjustment'}>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium">Store Branch</label>
              <Select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
            <div>
              <label className="font-medium">Movement Type</label>
              <Select value={moveType} onChange={(e) => setMoveType(e.target.value as StockMovementType)}>
                {modalMode === 'IN' ? (
                  <>
                    <option value="STOCK_IN">Stock IN</option>
                    <option value="OPENING">Opening Stock</option>
                    <option value="ADJUSTMENT">Physical Audit Surplus</option>
                  </>
                ) : (
                  <>
                    <option value="STOCK_OUT">Stock OUT</option>
                    <option value="DAMAGED">Damaged Stock</option>
                    <option value="EXPIRED">Expired Stock</option>
                    <option value="MISSING">Missing / Shrinkage</option>
                    <option value="ADJUSTMENT">Physical Audit Shortage</option>
                  </>
                )}
              </Select>
            </div>
          </div>
          <div>
            <label className="font-medium">Product</label>
            <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (Current: {data.stock[storeId]?.[p.id] ?? 0} {p.unit})</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="font-medium">Quantity</label><Input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
            <div><label className="font-medium">Reason</label><Input value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          {modalMode === 'IN' && (
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-medium">Batch Number</label><Input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} /></div>
              <div><label className="font-medium">Expiry Date</label><Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} /></div>
            </div>
          )}
          <Button className="w-full" onClick={handleAdjust}>Confirm Stock Entry</Button>
        </div>
      </Dialog>
    </div>
  );
}
