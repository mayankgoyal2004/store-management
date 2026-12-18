import * as React from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { ALL_ROLES, PERMISSION_LABELS, PermissionKey, hasPermission } from '@/lib/permissions';
import { RoleName } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { formatINR } from '@/lib/utils';

export function StoresStaffPage({ initialTab = 'stores' }: { initialTab?: 'stores' | 'staff' | 'roles' }) {
  const { data, activeRole, setActiveRole, addStore, addEmployee } = useErpStore();
  const [tab, setTab] = React.useState<'stores' | 'staff' | 'roles'>(initialTab);
  const [storeOpen, setStoreOpen] = React.useState(false);
  const [empOpen, setEmpOpen] = React.useState(false);

  // Store form
  const [sname, setSname] = React.useState('');
  const [scity, setScity] = React.useState('');
  const [saddr, setSaddr] = React.useState('');

  // Employee form
  const [ename, setEname] = React.useState('');
  const [erole, setErole] = React.useState<RoleName>('Cashier');
  const [estore, setEstore] = React.useState(data.stores[0].id);
  const [esalary, setEsalary] = React.useState('22000');

  React.useEffect(() => { setTab(initialTab); }, [initialTab]);

  const storeMap = Object.fromEntries(data.stores.map((s) => [s.id, s.city]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Multi-Store, Staff & RBAC Permissions</h1>
          <p className="text-xs text-muted-foreground">Manage branches, employee shifts/salaries, and role-based access control.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setStoreOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Store</Button>
          <Button size="sm" onClick={() => setEmpOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Staff</Button>
        </div>
      </div>

      <div className="flex gap-1.5 border-b border-border pb-2">
        {([['stores', `Stores (${data.stores.length})`], ['staff', `Employees (${data.employees.length})`], ['roles', 'Roles & Permissions']] as const).map(([k, lbl]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === k ? 'bg-emerald-600 text-white' : 'bg-card border border-border'}`}>{lbl}</button>
        ))}
      </div>

      {tab === 'stores' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {data.stores.map((st) => {
            const rev = data.sales.filter((s) => s.storeId === st.id).reduce((a, s) => a + s.grandTotal, 0);
            const exp = data.expenses.filter((e) => e.storeId === st.id).reduce((a, e) => a + e.amount, 0);
            const staffCount = data.employees.filter((e) => e.storeId === st.id).length;
            return (
              <div key={st.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <Badge tone="emerald" className="font-mono">{st.code}</Badge>
                  <Badge tone={st.active ? 'emerald' : 'slate'}>{st.active ? 'Active' : 'Inactive'}</Badge>
                </div>
                <div className="text-sm font-semibold">{st.name}</div>
                <div className="text-muted-foreground">{st.address}</div>
                <div className="text-[11px] font-mono text-muted-foreground">GSTIN: {st.gstin}</div>
                <div className="grid grid-cols-3 gap-2 border-t border-border pt-2.5 text-center">
                  <div><div className="text-[10px] text-muted-foreground">Sales</div><div className="font-bold text-emerald-600">{formatINR(rev)}</div></div>
                  <div><div className="text-[10px] text-muted-foreground">Expenses</div><div className="font-bold">{formatINR(exp)}</div></div>
                  <div><div className="text-[10px] text-muted-foreground">Staff</div><div className="font-bold">{staffCount}</div></div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'staff' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Employee</th>
                <th className="px-3 py-2.5">Branch</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Shift</th>
                <th className="px-3 py-2.5">Attendance</th>
                <th className="px-3 py-2.5">Salary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.employees.map((e) => (
                <tr key={e.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2 font-medium">{e.name}<div className="text-[11px] text-muted-foreground">{e.employeeCode} · {e.phone}</div></td>
                  <td className="px-3 py-2">{storeMap[e.storeId]}</td>
                  <td className="px-3 py-2"><Badge tone="blue">{e.role}</Badge></td>
                  <td className="px-3 py-2">{e.shift}</td>
                  <td className="px-3 py-2 font-mono">{e.attendancePercent}%</td>
                  <td className="px-3 py-2 font-semibold">{formatINR(e.salary)}/mo</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'roles' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Active Preview Role: <strong>{activeRole}</strong></span>
            </div>
            <Select value={activeRole} onChange={(e) => { setActiveRole(e.target.value as RoleName); toast.info(`Switched demo role to ${e.target.value}`); }} className="w-48">
              {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Permission</th>
                  {ALL_ROLES.map((r) => <th key={r} className="px-3 py-2.5 text-center">{r}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(Object.keys(PERMISSION_LABELS) as PermissionKey[]).map((pk) => (
                  <tr key={pk}>
                    <td className="px-3 py-2 font-medium">{PERMISSION_LABELS[pk]}</td>
                    {ALL_ROLES.map((r) => (
                      <td key={r} className="px-3 py-2 text-center">
                        {hasPermission(r, pk) ? <Badge tone="emerald">Yes</Badge> : <span className="text-muted-foreground">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={storeOpen} onClose={() => setStoreOpen(false)} title="Add Grocery Branch">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Store Name *</label><Input value={sname} onChange={(e) => setSname(e.target.value)} placeholder="FreshMart Zirakpur VIP Road" /></div>
          <div><label className="font-medium">City *</label><Input value={scity} onChange={(e) => setScity(e.target.value)} placeholder="Zirakpur" /></div>
          <div><label className="font-medium">Address</label><Input value={saddr} onChange={(e) => setSaddr(e.target.value)} /></div>
          <Button className="w-full" onClick={() => { if (!sname || !scity) return; addStore({ code: `FM-${scity.slice(0, 3).toUpperCase()}-0${data.stores.length + 1}`, name: sname, city: scity, address: saddr || scity, phone: '+91 172 4012299', email: 'branch@freshmarterp.in', gstin: '03AABCF4512K1Z9', managerId: 'EMP-001', active: true }); toast.success('New branch added!'); setStoreOpen(false); setSname(''); }}>Create Store</Button>
        </div>
      </Dialog>

      <Dialog open={empOpen} onClose={() => setEmpOpen(false)} title="Add Employee">
        <div className="space-y-3 text-xs">
          <div><label className="font-medium">Full Name *</label><Input value={ename} onChange={(e) => setEname(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="font-medium">Role</label><Select value={erole} onChange={(e) => setErole(e.target.value as RoleName)}>{ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</Select></div>
            <div><label className="font-medium">Store</label><Select value={estore} onChange={(e) => setEstore(e.target.value)}>{data.stores.map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}</Select></div>
          </div>
          <div><label className="font-medium">Monthly Salary (₹)</label><Input type="number" value={esalary} onChange={(e) => setEsalary(e.target.value)} /></div>
          <Button className="w-full" onClick={() => { if (!ename.trim()) return; addEmployee({ name: ename, email: `${ename.toLowerCase().replace(/\s+/g, '.')}@freshmarterp.in`, phone: '+91 9876543210', storeId: estore, role: erole, shift: 'Morning (7AM–3PM)', salary: Number(esalary) || 20000, attendancePercent: 98, active: true }); toast.success('Employee onboarded.'); setEmpOpen(false); setEname(''); }}>Add Employee</Button>
        </div>
      </Dialog>
    </div>
  );
}
