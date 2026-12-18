import * as React from 'react';
import { Plus, IndianRupee, Tag } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { formatINR } from '@/lib/utils';

export function CustomersOffersPage({ initialTab = 'customers' }: { initialTab?: 'customers' | 'offers' }) {
  const { data, addCustomer, recordUdhaarRepayment, addOffer, toggleOffer } = useErpStore();
  const [tab, setTab] = React.useState<'customers' | 'offers'>(initialTab);
  const [custOpen, setCustOpen] = React.useState(false);
  const [offerOpen, setOfferOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');

  // Customer form
  const [cname, setCname] = React.useState('');
  const [cphone, setCphone] = React.useState('');
  const [cemail, setCemail] = React.useState('');

  // Offer form
  const [oname, setOname] = React.useState('');
  const [ocode, setOcode] = React.useState('');
  const [otype, setOtype] = React.useState<'PERCENTAGE' | 'FIXED' | 'BOGO'>('PERCENTAGE');
  const [oval, setOval] = React.useState('10');

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const customers = data.customers.filter(
    (c) => !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Customers, Udhaar & Offers</h1>
          <p className="text-xs text-muted-foreground">Loyalty memberships, Udhaar/Credit repayment tracking, and store-wide coupon campaigns.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setOfferOpen(true)}><Tag className="h-3.5 w-3.5" /> New Offer</Button>
          <Button size="sm" onClick={() => setCustOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Customer</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          <button onClick={() => setTab('customers')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'customers' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Customers ({data.customers.length})</button>
          <button onClick={() => setTab('offers')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'offers' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>Offers & Coupons ({data.offers.length})</button>
        </div>
        {tab === 'customers' && <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer..." className="w-60" />}
      </div>

      {tab === 'customers' ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Phone</th>
                <th className="px-3 py-2.5">Tier</th>
                <th className="px-3 py-2.5">Loyalty Pts</th>
                <th className="px-3 py-2.5">Total Spent</th>
                <th className="px-3 py-2.5">Udhaar Balance</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2 font-medium">{c.name}<div className="text-[11px] text-muted-foreground">{c.address}</div></td>
                  <td className="px-3 py-2">{c.phone}</td>
                  <td className="px-3 py-2"><Badge tone={c.membership === 'Platinum' ? 'emerald' : 'slate'}>{c.membership}</Badge></td>
                  <td className="px-3 py-2 font-mono">{c.loyaltyPoints}</td>
                  <td className="px-3 py-2">{formatINR(c.totalSpent)}</td>
                  <td className="px-3 py-2 font-semibold text-red-600">{c.udhaarBalance > 0 ? formatINR(c.udhaarBalance) : '₹0'}</td>
                  <td className="px-3 py-2">
                    {c.udhaarBalance > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const amt = Math.min(c.udhaarBalance, 500);
                          recordUdhaarRepayment(c.id, amt, 'Counter UPI repayment');
                          toast.success(`Received ₹${amt} Udhaar repayment from ${c.name}.`);
                        }}
                      >
                        <IndianRupee className="h-3 w-3" /> Collect ₹500
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {data.offers.map((o) => (
            <div key={o.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <Badge tone="emerald" className="font-mono">{o.code}</Badge>
                <Badge tone={o.active ? 'emerald' : 'slate'}>{o.active ? 'Active' : 'Paused'}</Badge>
              </div>
              <div className="font-semibold text-sm">{o.name}</div>
              <div className="text-muted-foreground">
                {o.type === 'PERCENTAGE' ? `${o.value}% Off` : o.type === 'FIXED' ? `Flat ${formatINR(o.value)} Off` : 'Buy 1 Get 1'} · Min order {formatINR(o.minOrderAmount)}
              </div>
              <div className="text-[11px] text-muted-foreground">Valid: {o.startDate} to {o.endDate}</div>
              <Button variant="outline" size="sm" className="w-full" onClick={() => { toggleOffer(o.id); toast.info('Offer status updated.'); }}>
                {o.active ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          ))}
        </div>
      )}

      <Dialog open={custOpen} onClose={() => setCustOpen(false)} title="Add Customer">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Full Name *</label><Input value={cname} onChange={(e) => setCname(e.target.value)} /></div>
          <div><label className="font-medium">Phone *</label><Input value={cphone} onChange={(e) => setCphone(e.target.value)} /></div>
          <div><label className="font-medium">Email</label><Input value={cemail} onChange={(e) => setCemail(e.target.value)} /></div>
          <Button className="w-full" onClick={() => { if (!cname.trim()) return; addCustomer({ name: cname, phone: cphone || '+91 9815000000', email: cemail, address: 'Chandigarh', membership: 'Regular' }); toast.success('Customer created.'); setCustOpen(false); setCname(''); }}>Save Customer</Button>
        </div>
      </Dialog>

      <Dialog open={offerOpen} onClose={() => setOfferOpen(false)} title="Create Offer / Coupon">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Offer Title</label><Input value={oname} onChange={(e) => setOname(e.target.value)} placeholder="Weekend Mega Saver" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="font-medium">Coupon Code</label><Input value={ocode} onChange={(e) => setOcode(e.target.value.toUpperCase())} placeholder="SAVE15" /></div>
            <div><label className="font-medium">Discount Type</label><Select value={otype} onChange={(e) => setOtype(e.target.value as any)}><option value="PERCENTAGE">Percentage (%)</option><option value="FIXED">Fixed (₹)</option><option value="BOGO">BOGO</option></Select></div>
          </div>
          <div><label className="font-medium">Value</label><Input type="number" value={oval} onChange={(e) => setOval(e.target.value)} /></div>
          <Button className="w-full" onClick={() => { if (!oname || !ocode) return; addOffer({ name: oname, code: ocode, type: otype, value: Number(oval) || 10, scope: 'ALL', storeId: 'ALL', minOrderAmount: 300, startDate: new Date().toISOString().slice(0, 10), endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), active: true }); toast.success('Offer created.'); setOfferOpen(false); }}>Create Offer</Button>
        </div>
      </Dialog>
    </div>
  );
}
