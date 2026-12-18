import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, Clock, ShoppingBag, ArrowLeftRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Input, Select } from '@/components/ui/input';
import { daysUntil, formatDateTime } from '@/lib/utils';
import {
  EMPTY_SETTINGS_FORM,
  SystemSettingsPanel,
  toSettingsForm,
  type SettingsFormState,
} from '@/components/settings/SystemSettingsPanel';

const AUDIT_RESOURCES = [
  'ALL',
  'STORE',
  'EMPLOYEE',
  'ADMIN',
  'SHIFT',
  'CATEGORY',
  'BRAND',
  'PRODUCT',
  'STORE_PRODUCT',
  'SUPPLIER',
  'CUSTOMER',
  'OFFER',
  'STOCK',
  'SETTING',
] as const;

export function AdminPage({ initialTab = 'audit' }: { initialTab?: 'notifications' | 'audit' | 'settings' }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    authUser,
    hasApiPermission,
    data,
    patchOrganization,
    resetDemoData,
    theme,
    toggleTheme,
  } = useErpStore();
  const {
    scopedStoreId: scopedStoreFilter,
    isAllOutlets,
    scopeLabel,
  } = useOutletScope();
  const [tab, setTab] = React.useState<'notifications' | 'audit' | 'settings'>(initialTab);
  const [form, setForm] = React.useState<SettingsFormState>(EMPTY_SETTINGS_FORM);

  const canReadAudit = hasApiPermission('AUDIT_LOG:READ');
  const canReadSettings = hasApiPermission('SETTING:READ');
  const canUpdateSettings = hasApiPermission('SETTING:UPDATE');
  const canManageRoles =
    hasApiPermission('EMPLOYEE:READ') ||
    hasApiPermission('ROLE:READ') ||
    hasApiPermission('SHIFT:READ');

  const [auditSearch, setAuditSearch] = React.useState('');
  const [auditResource, setAuditResource] = React.useState<string>('ALL');
  const [auditPage, setAuditPage] = React.useState(1);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  React.useEffect(() => {
    setAuditPage(1);
  }, [auditSearch, auditResource, scopedStoreFilter]);

  const settingsQuery = useQuery({
    queryKey: ['system-settings', authUser?.id],
    queryFn: () => erpApi.getSettings(),
    enabled: Boolean(authUser?.id && canReadSettings && tab === 'settings'),
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) {
      setForm(toSettingsForm(settingsQuery.data.data));
    }
  }, [settingsQuery.data]);

  const saveSettingsMut = useMutation({
    mutationFn: () =>
      erpApi.updateSettings({
        businessName: form.businessName.trim(),
        brandName: form.brandName.trim(),
        brandLogoUrl: form.brandLogoUrl.trim() || null,
        tagline: form.tagline.trim() || null,
        gstin: form.gstin.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        currency: 'INR',
        timezone: form.timezone.trim() || 'Asia/Kolkata',
        defaultGstRate: form.defaultGstRate,
        invoicePrefix: form.invoicePrefix.trim(),
        nextInvoiceNumber: form.nextInvoiceNumber,
        receiptHeader: form.receiptHeader.trim() || null,
        receiptFooter: form.receiptFooter.trim() || null,
        barcodeFormat: form.barcodeFormat,
        barcodePrefix: form.barcodePrefix.trim() || null,
        printerWidth: form.printerWidth,
        printCopies: form.printCopies,
        autoPrintReceipt: form.autoPrintReceipt,
        lowStockAlertEnabled: form.lowStockAlertEnabled,
        expiryAlertEnabled: form.expiryAlertEnabled,
        expiryWarningDays: form.expiryWarningDays,
      }),
    onSuccess: (res) => {
      const saved = res.data;
      queryClient.setQueryData(['system-settings', authUser?.id], res);
      patchOrganization({
        name: saved.businessName,
        brandName: saved.brandName,
        brandLogoUrl: saved.brandLogoUrl,
        tagline: saved.tagline,
        phone: saved.phone,
        receiptHeader: saved.receiptHeader,
        receiptFooter: saved.receiptFooter,
        printerWidth: saved.printerWidth,
        printCopies: saved.printCopies,
        autoPrintReceipt: saved.autoPrintReceipt,
      });
      setForm(toSettingsForm(saved));
      toast.success('System settings saved.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to save settings.');
    },
  });

  const selectTab = (next: 'notifications' | 'audit' | 'settings') => {
    setTab(next);
    if (next === 'audit') navigate({ to: '/audit' });
    if (next === 'settings') navigate({ to: '/settings' });
  };

  const auditQuery = useQuery({
    queryKey: ['audit-logs', authUser?.id, scopedStoreFilter, auditResource, auditSearch, auditPage],
    queryFn: () =>
      erpApi.listAuditLogs({
        storeId: scopedStoreFilter,
        resource: auditResource !== 'ALL' ? auditResource : undefined,
        search: auditSearch.trim() || undefined,
        page: auditPage,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && canReadAudit),
    placeholderData: (prev) => prev,
  });

  const auditLogs = auditQuery.data?.data ?? [];
  const auditPagination = auditQuery.data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 };

  const lowStockEnabled = form.lowStockAlertEnabled ?? data.settings.lowStockAlertEnabled;
  const expiryEnabled = form.expiryAlertEnabled ?? data.settings.expiryAlertEnabled ?? true;
  const lowStock = lowStockEnabled
    ? data.stores.flatMap((st) =>
        data.products
          .filter((p) => (data.stock[st.id]?.[p.id] ?? 0) <= p.minStockLevel)
          .map((p) => ({ store: st.city, product: p.name, qty: data.stock[st.id]?.[p.id] ?? 0 }))
      )
    : [];
  const expiryWindow = form.expiryWarningDays || data.settings.expiryWarningDays || 30;
  const expiring = expiryEnabled
    ? data.batches.filter((b) => daysUntil(b.expiryDate) <= expiryWindow)
    : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">
          {tab === 'settings'
            ? 'System Settings'
            : tab === 'audit'
              ? 'Audit Logs'
              : 'Administration, Alerts & Settings'}
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {tab === 'settings'
            ? 'Configure business identity, branding, tax, invoices, POS, and workspace preferences.'
            : tab === 'audit'
              ? 'Immutable staff activity trail — scoped by header outlet filter when set.'
              : 'Live operational alerts, immutable staff audit trail, and store configuration.'}
        </p>
        {tab === 'audit' && (
          <div className="mt-2">
            <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          {(
            [
              ['notifications', 'Notifications'],
              ...(canReadAudit
                ? ([['audit', `Audit Logs (${auditPagination.total})`]] as const)
                : []),
              ...(canReadSettings ? ([['settings', 'System Settings']] as const) : []),
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => selectTab(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === k
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:bg-background hover:text-foreground'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {tab === 'audit' && canReadAudit && (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={auditResource}
              onChange={(e) => setAuditResource(e.target.value)}
              className="w-40"
            >
              {AUDIT_RESOURCES.map((res) => (
                <option key={res} value={res}>
                  {res === 'ALL' ? 'All Modules' : res}
                </option>
              ))}
            </Select>
            <Input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search actor, summary, entity..."
              className="w-60"
            />
          </div>
        )}
      </div>

      {tab === 'notifications' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-600" /> Low &amp; Out-of-Stock ({lowStock.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-72 overflow-y-auto divide-y divide-border p-0 text-xs">
              {lowStock.slice(0, 20).map((item, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-2">
                  <span>
                    {item.product} <span className="text-muted-foreground">({item.store})</span>
                  </span>
                  <Badge tone={item.qty === 0 ? 'red' : 'amber'}>
                    {item.qty === 0 ? 'OUT' : `${item.qty} left`}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" /> Expiring &amp; Expired Batches ({expiring.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-72 overflow-y-auto divide-y divide-border p-0 text-xs">
              {expiring.slice(0, 20).map((b) => {
                const d = daysUntil(b.expiryDate);
                return (
                  <div key={b.id} className="flex items-center justify-between px-4 py-2">
                    <span>
                      Batch {b.batchNumber} · Qty {b.quantity}
                    </span>
                    <Badge tone={d < 0 ? 'red' : 'amber'}>{d < 0 ? 'Expired' : `${d}d left`}</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-blue-600" /> Pending Purchase Orders
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.purchaseOrders
                .filter((p) => p.status !== 'COMPLETED')
                .map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>{p.poNumber}</span>
                    <Badge tone="amber">{p.status}</Badge>
                  </div>
                ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-emerald-600" /> Active Stock Transfers
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.transfers
                .filter((t) => t.status !== 'RECEIVED' && t.status !== 'CANCELLED')
                .map((t) => (
                  <div key={t.id} className="flex justify-between">
                    <span>{t.transferNo}</span>
                    <Badge tone="blue">{t.status}</Badge>
                  </div>
                ))}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'audit' && canReadAudit && (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Module</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {auditQuery.isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                      <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading audit trail...
                    </td>
                  </tr>
                ) : auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                      No audit log entries found.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(l.createdAt)}
                      </td>
                      <td className="px-3 py-2 font-medium">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{l.actor?.name || 'System'}</span>
                          <Badge tone="slate">{l.actorRole}</Badge>
                        </div>
                        {l.actor?.email && (
                          <div className="text-[11px] text-muted-foreground">{l.actor.email}</div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{l.resource}</div>
                        {l.store && (
                          <div className="text-[11px] text-muted-foreground font-mono">{l.store.code}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">{l.action}</td>
                      <td className="px-3 py-2">
                        <div>{l.summary}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">
                          {l.entityType} #{l.entityId}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {auditPagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {auditPagination.page} of {auditPagination.totalPages} ({auditPagination.total} entries)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditPage >= auditPagination.totalPages}
                  onClick={() => setAuditPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && canReadSettings && (
        <div className="max-w-5xl">
          <SystemSettingsPanel
            form={form}
            setForm={setForm}
            canUpdate={canUpdateSettings}
            isLoading={settingsQuery.isLoading}
            isError={settingsQuery.isError}
            errorMessage={(settingsQuery.error as Error | null)?.message}
            isSaving={saveSettingsMut.isPending}
            theme={theme}
            onToggleTheme={toggleTheme}
            onResetDemo={resetDemoData}
            onSave={() => saveSettingsMut.mutate()}
            canManageRoles={canManageRoles}
          />
        </div>
      )}
    </div>
  );
}
