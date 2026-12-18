import * as React from 'react';
import { Plus, ArrowRight, Check, Truck, PackageCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { TransferStatus } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/utils';

const STATUS_TONE: Record<TransferStatus, 'amber' | 'blue' | 'emerald' | 'red' | 'slate'> = {
  REQUESTED: 'amber',
  APPROVED: 'blue',
  DISPATCHED: 'blue',
  IN_TRANSIT: 'blue',
  RECEIVED: 'emerald',
  CANCELLED: 'red',
};

export function StockTransfersPage() {
  const { data, activeUser, createTransfer, advanceTransfer } = useErpStore();
  const [open, setOpen] = React.useState(false);
  const [sourceStoreId, setSourceStoreId] = React.useState(data.stores[0].id);
  const [destinationStoreId, setDestinationStoreId] = React.useState(data.stores[1]?.id || data.stores[0].id);
  const [productId, setProductId] = React.useState(data.products[0].id);
  const [qty, setQty] = React.useState('10');
  const [notes, setNotes] = React.useState('');

  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.name]));

  const handleCreate = () => {
    const prod = data.products.find((p) => p.id === productId);
    if (!prod) return;
    const res = createTransfer({
      sourceStoreId,
      destinationStoreId,
      items: [{ productId, productName: prod.name, quantity: Number(qty) || 1 }],
      requestedBy: activeUser,
      notes,
    });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success('Transfer request created.');
    setOpen(false);
    setNotes('');
  };

  const handleStep = (id: string, next: TransferStatus) => {
    const res = advanceTransfer(id, next);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(`Transfer moved to ${next}.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Inter-Store Stock Transfers</h1>
          <p className="text-xs text-muted-foreground">Requested → Approved → Dispatched (In Transit) → Received. Source deducted on dispatch; destination credited on receipt.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-3.5 w-3.5" /> New Transfer</Button>
      </div>

      <div className="space-y-3">
        {data.transfers.map((t) => (
          <div key={t.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold">{t.transferNo}</span>
                <Badge tone={STATUS_TONE[t.status]}>{t.status.replace('_', ' ')}</Badge>
                <span className="text-muted-foreground">{formatDateTime(t.updatedAt)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {t.status === 'REQUESTED' && (
                  <>
                    <Button size="sm" onClick={() => handleStep(t.id, 'APPROVED')}><Check className="h-3.5 w-3.5" /> Approve</Button>
                    <Button size="sm" variant="outline" onClick={() => handleStep(t.id, 'CANCELLED')}><XCircle className="h-3.5 w-3.5" /> Cancel</Button>
                  </>
                )}
                {t.status === 'APPROVED' && (
                  <Button size="sm" onClick={() => handleStep(t.id, 'IN_TRANSIT')}><Truck className="h-3.5 w-3.5" /> Dispatch & Deduct Source</Button>
                )}
                {(t.status === 'DISPATCHED' || t.status === 'IN_TRANSIT') && (
                  <Button size="sm" onClick={() => handleStep(t.id, 'RECEIVED')}><PackageCheck className="h-3.5 w-3.5" /> Confirm Receipt</Button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 font-medium">
              <span>{storeMap[t.sourceStoreId]}</span>
              <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
              <span>{storeMap[t.destinationStoreId]}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {t.items.map((it, idx) => (
                <Badge key={idx} tone="slate">{it.productName} × {it.quantity}</Badge>
              ))}
            </div>
            {t.notes && <p className="text-muted-foreground">Note: {t.notes}</p>}
          </div>
        ))}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="Create Stock Transfer Request">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium">Source Store</label>
              <Select value={sourceStoreId} onChange={(e) => setSourceStoreId(e.target.value)}>
                {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
            <div>
              <label className="font-medium">Destination Store</label>
              <Select value={destinationStoreId} onChange={(e) => setDestinationStoreId(e.target.value)}>
                {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
          </div>
          <div>
            <label className="font-medium">Product (Source Available Shown)</label>
            <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (Avail: {data.stock[sourceStoreId]?.[p.id] ?? 0})</option>
              ))}
            </Select>
          </div>
          <div><label className="font-medium">Transfer Quantity</label><Input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
          <div><label className="font-medium">Dispatch Notes</label><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Urgent restock, vehicle number..." /></div>
          <Button className="w-full" onClick={handleCreate}>Submit Transfer Request</Button>
        </div>
      </Dialog>
    </div>
  );
}
