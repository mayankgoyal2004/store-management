import * as React from 'react';
import { Plus, PackageCheck, IndianRupee } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { PurchaseOrder } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { formatDate, formatINR } from '@/lib/utils';

export function ProcurementPage({ initialTab = 'po' }: { initialTab?: 'po' | 'suppliers' }) {
  const { data, activeStoreId, createPurchaseOrder, receivePOGoods, addSupplier, paySupplier } = useErpStore();
  const [tab, setTab] = React.useState<'po' | 'suppliers'>(initialTab);
  const [poOpen, setPoOpen] = React.useState(false);
  const [grnPo, setGrnPo] = React.useState<PurchaseOrder | null>(null);
  const [grnQtys, setGrnQtys] = React.useState<Record<string, number>>({});
  const [supOpen, setSupOpen] = React.useState(false);

  // New PO state
  const [supplierId, setSupplierId] = React.useState(data.suppliers[0].id);
  const [storeId, setStoreId] = React.useState(activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId);
  const [prodId, setProdId] = React.useState(data.products[0].id);
  const [orderQty, setOrderQty] = React.useState('40');

  // New Supplier state
  const [supName, setSupName] = React.useState('');
  const [supContact, setSupContact] = React.useState('');
  const [supPhone, setSupPhone] = React.useState('');
  const [supGstin, setSupGstin] = React.useState('');

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const supMap = Object.fromEntries(data.suppliers.map((s) => [s.id, s.name]));
  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));

  const handleCreatePO = () => {
    const p = data.products.find((x) => x.id === prodId);
    if (!p) return;
    const qty = Number(orderQty) || 10;
    const sub = qty * p.purchasePrice;
    const tax = Number(((sub * p.taxRate) / 100).toFixed(2));
    createPurchaseOrder({
      supplierId,
      storeId,
      status: 'ORDERED',
      paymentStatus: 'UNPAID',
      paidAmount: 0,
      items: [{ productId: p.id, productName: p.name, orderedQty: qty, receivedQty: 0, unitCost: p.purchasePrice, taxRate: p.taxRate }],
      subtotal: sub,
      taxTotal: tax,
      grandTotal: sub + tax,
      expectedDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    });
    toast.success('Purchase Order created.');
    setPoOpen(false);
  };

  const openGRN = (po: PurchaseOrder) => {
    const init: Record<string, number> = {};
    po.items.forEach((i) => { init[i.productId] = Math.max(0, i.orderedQty - i.receivedQty); });
    setGrnQtys(init);
    setGrnPo(po);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Procurement & Suppliers</h1>
          <p className="text-xs text-muted-foreground">Purchase Orders, partial/full Goods Received Notes (GRN), and Supplier Ledger.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setSupOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Supplier</Button>
          <Button size="sm" onClick={() => setPoOpen(true)}><Plus className="h-3.5 w-3.5" /> Create PO</Button>
        </div>
      </div>

      <div className="flex gap-1.5 border-b border-border pb-2">
        <button onClick={() => setTab('po')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'po' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Purchase Orders & GRN ({data.purchaseOrders.length})</button>
        <button onClick={() => setTab('suppliers')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'suppliers' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Suppliers ({data.suppliers.length})</button>
      </div>

      {tab === 'po' ? (
        <div className="space-y-3">
          {data.purchaseOrders.map((po) => (
            <div key={po.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold">{po.poNumber}</span>
                  <Badge tone={po.status === 'COMPLETED' || po.status === 'RECEIVED' ? 'emerald' : 'amber'}>{po.status}</Badge>
                  <span className="text-muted-foreground">{supMap[po.supplierId]} → {storeMap[po.storeId]}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">{formatINR(po.grandTotal)}</span>
                  {po.status !== 'RECEIVED' && po.status !== 'COMPLETED' && (
                    <Button size="sm" onClick={() => openGRN(po)}><PackageCheck className="h-3.5 w-3.5" /> Receive GRN</Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {po.items.map((it, idx) => (
                  <Badge key={idx} tone="slate">{it.productName}: {it.receivedQty}/{it.orderedQty} rcvd</Badge>
                ))}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Expected: {formatDate(po.expectedDate)} · GRNs: {po.grnNumbers.length ? po.grnNumbers.join(', ') : 'None yet'}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Supplier</th>
                <th className="px-3 py-2.5">Contact</th>
                <th className="px-3 py-2.5">GSTIN</th>
                <th className="px-3 py-2.5">Total Purchases</th>
                <th className="px-3 py-2.5">Outstanding</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2 font-medium">{s.name}<div className="text-[11px] text-muted-foreground">{s.paymentTerms}</div></td>
                  <td className="px-3 py-2">{s.contactPerson}<div className="text-[11px] text-muted-foreground">{s.phone}</div></td>
                  <td className="px-3 py-2 font-mono">{s.gstin}</td>
                  <td className="px-3 py-2">{formatINR(s.totalPurchases)}</td>
                  <td className="px-3 py-2 font-semibold text-amber-600">{formatINR(s.outstandingBalance)}</td>
                  <td className="px-3 py-2">
                    {s.outstandingBalance > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const amt = Math.min(s.outstandingBalance, 10000);
                          paySupplier(s.id, amt);
                          toast.success(`Recorded ₹${amt} payment to ${s.name}.`);
                        }}
                      >
                        <IndianRupee className="h-3 w-3" /> Pay ₹10k
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create PO Modal */}
      <Dialog open={poOpen} onClose={() => setPoOpen(false)} title="Create Purchase Order">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Supplier</label><Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
          <div><label className="font-medium">Destination Store</label><Select value={storeId} onChange={(e) => setStoreId(e.target.value)}>{data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
          <div><label className="font-medium">Product</label><Select value={prodId} onChange={(e) => setProdId(e.target.value)}>{data.products.map((p) => <option key={p.id} value={p.id}>{p.name} (Cost: {formatINR(p.purchasePrice)})</option>)}</Select></div>
          <div><label className="font-medium">Order Quantity</label><Input type="number" min="1" value={orderQty} onChange={(e) => setOrderQty(e.target.value)} /></div>
          <Button className="w-full" onClick={handleCreatePO}>Submit Purchase Order</Button>
        </div>
      </Dialog>

      {/* GRN Receive Modal */}
      <Dialog open={!!grnPo} onClose={() => setGrnPo(null)} title={`Goods Received Note — ${grnPo?.poNumber}`}>
        {grnPo && (
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">Enter received quantities (supports partial receiving). Stock will update immediately.</p>
            {grnPo.items.map((it) => {
              const rem = it.orderedQty - it.receivedQty;
              return (
                <div key={it.productId} className="flex items-center justify-between gap-2 rounded border border-border p-2.5">
                  <div>
                    <div className="font-medium">{it.productName}</div>
                    <div className="text-[11px] text-muted-foreground">Remaining: {rem} of {it.orderedQty}</div>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={rem}
                    value={grnQtys[it.productId] ?? 0}
                    onChange={(e) => setGrnQtys((g) => ({ ...g, [it.productId]: Number(e.target.value) }))}
                    className="w-24"
                  />
                </div>
              );
            })}
            <Button className="w-full" onClick={() => { receivePOGoods(grnPo.id, grnQtys); toast.success('GRN processed & inventory increased.'); setGrnPo(null); }}>
              Confirm Goods Receipt
            </Button>
          </div>
        )}
      </Dialog>

      {/* Add Supplier Modal */}
      <Dialog open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Company Name *</label><Input value={supName} onChange={(e) => setSupName(e.target.value)} /></div>
          <div><label className="font-medium">Contact Person</label><Input value={supContact} onChange={(e) => setSupContact(e.target.value)} /></div>
          <div><label className="font-medium">Phone</label><Input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} /></div>
          <div><label className="font-medium">GSTIN</label><Input value={supGstin} onChange={(e) => setSupGstin(e.target.value)} /></div>
          <Button
            className="w-full"
            onClick={() => {
              if (!supName.trim()) return;
              addSupplier({ name: supName, contactPerson: supContact || 'Manager', phone: supPhone || '+91 9800000000', email: 'sales@supplier.in', address: 'Chandigarh', gstin: supGstin || '04AAAAA0000A1Z5', paymentTerms: 'Net 15 Days', active: true });
              toast.success('Supplier added.');
              setSupOpen(false);
              setSupName('');
            }}
          >
            Save Supplier
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
