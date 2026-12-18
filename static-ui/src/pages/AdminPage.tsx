import * as React from 'react';
import { RotateCcw, Save, AlertTriangle, Clock, ShoppingBag, ArrowLeftRight } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Select } from '@/components/ui/input';
import { daysUntil, formatDateTime } from '@/lib/utils';

export function AdminPage({ initialTab = 'settings' }: { initialTab?: 'notifications' | 'audit' | 'settings' }) {
  const { data, updateSettings, resetDemoData, theme, toggleTheme } = useErpStore();
  const [tab, setTab] = React.useState<'notifications' | 'audit' | 'settings'>(initialTab);
  const [form, setForm] = React.useState(data.settings);

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);
  React.useEffect(() => { setForm(data.settings); }, [data.settings]);

  const lowStock = data.stores.flatMap((st) =>
    data.products
      .filter((p) => (data.stock[st.id]?.[p.id] ?? 0) <= p.minStockLevel)
      .map((p) => ({ store: st.city, product: p.name, qty: data.stock[st.id]?.[p.id] ?? 0 }))
  );
  const expiring = data.batches.filter((b) => daysUntil(b.expiryDate) <= form.expiryWarningDays);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Administration, Alerts & Settings</h1>
        <p className="text-xs text-muted-foreground">Live operational alerts, immutable staff audit trail, and store configuration.</p>
      </div>

      <div className="flex gap-1.5 border-b border-border pb-2">
        {([['notifications', 'Notifications'], ['audit', `Audit Logs (${data.auditLogs.length})`], ['settings', 'System Settings']] as const).map(([k, lbl]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === k ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>{lbl}</button>
        ))}
      </div>

      {tab === 'notifications' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-600" /> Low & Out-of-Stock ({lowStock.length})</CardTitle></CardHeader>
            <CardContent className="max-h-72 overflow-y-auto divide-y divide-border p-0 text-xs">
              {lowStock.slice(0, 20).map((item, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-2">
                  <span>{item.product} <span className="text-muted-foreground">({item.store})</span></span>
                  <Badge tone={item.qty === 0 ? 'red' : 'amber'}>{item.qty === 0 ? 'OUT' : `${item.qty} left`}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Clock className="h-4 w-4 text-amber-600" /> Expiring & Expired Batches ({expiring.length})</CardTitle></CardHeader>
            <CardContent className="max-h-72 overflow-y-auto divide-y divide-border p-0 text-xs">
              {expiring.slice(0, 20).map((b) => {
                const d = daysUntil(b.expiryDate);
                return (
                  <div key={b.id} className="flex items-center justify-between px-4 py-2">
                    <span>Batch {b.batchNumber} · Qty {b.quantity}</span>
                    <Badge tone={d < 0 ? 'red' : 'amber'}>{d < 0 ? 'Expired' : `${d}d left`}</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-blue-600" /> Pending Purchase Orders</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.purchaseOrders.filter((p) => p.status !== 'COMPLETED').map((p) => (
                <div key={p.id} className="flex justify-between"><span>{p.poNumber}</span><Badge tone="amber">{p.status}</Badge></div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ArrowLeftRight className="h-4 w-4 text-emerald-600" /> Active Stock Transfers</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.transfers.filter((t) => t.status !== 'RECEIVED' && t.status !== 'CANCELLED').map((t) => (
                <div key={t.id} className="flex justify-between"><span>{t.transferNo}</span><Badge tone="blue">{t.status}</Badge></div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr><th className="px-3 py-2.5">Timestamp</th><th className="px-3 py-2.5">Actor</th><th className="px-3 py-2.5">Module</th><th className="px-3 py-2.5">Action</th><th className="px-3 py-2.5">Details</th></tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 text-muted-foreground">{formatDateTime(l.timestamp)}</td>
                  <td className="px-3 py-2 font-medium">{l.actor} <Badge tone="slate">{l.role}</Badge></td>
                  <td className="px-3 py-2">{l.module}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{l.action}</td>
                  <td className="px-3 py-2">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'settings' && (
        <Card className="max-w-2xl">
          <CardHeader><CardTitle>Business, GST & POS Configuration</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div><label className="font-medium">Business Name</label><Input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} /></div>
            <div><label className="font-medium">GSTIN</label><Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
            <div><label className="font-medium">Invoice Prefix</label><Input value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} /></div>
            <div><label className="font-medium">Default GST (%)</label><Select value={String(form.defaultGstRate)} onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}>{[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}</Select></div>
            <div><label className="font-medium">Barcode Format</label><Select value={form.barcodeFormat} onChange={(e) => setForm({ ...form, barcodeFormat: e.target.value as any })}><option value="EAN-13">EAN-13</option><option value="CODE-128">CODE-128</option></Select></div>
            <div><label className="font-medium">Thermal Printer Width</label><Select value={form.printerWidth} onChange={(e) => setForm({ ...form, printerWidth: e.target.value as any })}><option value="80mm">80mm</option><option value="58mm">58mm</option></Select></div>
            <div className="col-span-2"><label className="font-medium">Receipt Footer Note</label><Input value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} /></div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={toggleTheme}>Theme: {theme === 'dark' ? 'Dark' : 'Light'}</Button>
                <Button variant="destructive" size="sm" onClick={() => { resetDemoData(); toast.success('LocalStorage reset to fresh Indian grocery demo data.'); }}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
                </Button>
              </div>
              <Button size="sm" onClick={() => { updateSettings(form); toast.success('Settings saved.'); }}>
                <Save className="h-3.5 w-3.5" /> Save Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
