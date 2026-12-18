import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Printer, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiReturnDisposition, ApiSale } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { exportCsvTextToExcel, exportToExcel, formatDateTime, formatINR } from '@/lib/utils';

export function SalesReturnsPage({
  initialTab = 'sales',
  salesModule = 'ALL',
}: {
  initialTab?: 'sales' | 'returns' | 'sessions';
  salesModule?: 'ALL' | 'GROCERY' | 'CAFE';
}) {
  const queryClient = useQueryClient();
  const { authUser, accessibleStores, hasApiPermission } = useErpStore();
  const {
    scopedStoreId: shellStoreId,
    isAllOutlets,
    scopeLabel,
    isOrgWide,
    activeStoreId,
  } = useOutletScope();

  const canReadSales = hasApiPermission('SALE:READ');
  const canExportSales = hasApiPermission('SALE:EXPORT');
  const canReadReturns = hasApiPermission('RETURN:READ');
  const canReadRegisters = hasApiPermission('POS_REGISTER:READ');
  const canApproveReturn = hasApiPermission('RETURN:APPROVE');

  const [tab, setTab] = React.useState<'sales' | 'returns' | 'sessions'>(initialTab);
  const [search, setSearch] = React.useState('');
  const [outletFilter, setOutletFilter] = React.useState('');
  const [registerFilter, setRegisterFilter] = React.useState('');
  const [sessionStatusFilter, setSessionStatusFilter] = React.useState<
    'ALL' | 'OPEN' | 'CLOSED' | 'FORCE_CLOSED'
  >('ALL');
  const [page, setPage] = React.useState(1);

  const [receiptSale, setReceiptSale] = React.useState<ApiSale | null>(null);
  const [returnSale, setReturnSale] = React.useState<ApiSale | null>(null);
  const [retSessionId, setRetSessionId] = React.useState('');
  const [retItemId, setRetItemId] = React.useState('');
  const [retQty, setRetQty] = React.useState('1');
  const [retDisposition, setRetDisposition] = React.useState<ApiReturnDisposition>('RESTOCKABLE');
  const [retReason, setRetReason] = React.useState('Customer returned at counter');

  React.useEffect(() => {
    setTab(initialTab);
    setPage(1);
  }, [initialTab]);

  React.useEffect(() => {
    setPage(1);
    setRegisterFilter('');
    if (activeStoreId && activeStoreId !== 'ALL') {
      setOutletFilter(activeStoreId);
    }
  }, [activeStoreId]);

  React.useEffect(() => {
    setPage(1);
  }, [search, outletFilter, registerFilter, sessionStatusFilter, tab]);

  const showOutletFilter = isAllOutlets && (isOrgWide || accessibleStores.length > 1);
  const scopedStoreId = shellStoreId || outletFilter || undefined;

  const registersQuery = useQuery({
    queryKey: ['pos-registers', authUser?.id, scopedStoreId],
    queryFn: () => erpApi.listPosRegisters(scopedStoreId),
    enabled: Boolean(authUser?.id && canReadSales),
  });

  const salesQuery = useQuery({
    queryKey: ['pos-sales', authUser?.id, scopedStoreId, registerFilter, search, page, salesModule],
    queryFn: () =>
      erpApi.listPosSales({
        storeId: scopedStoreId,
        registerId: registerFilter || undefined,
        module: salesModule,
        search: search.trim() || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && canReadSales),
    placeholderData: (prev) => prev,
  });

  const returnsQuery = useQuery({
    queryKey: ['pos-returns', authUser?.id, scopedStoreId, search, page],
    queryFn: () =>
      erpApi.listPosReturns({
        storeId: scopedStoreId,
        search: search.trim() || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && canReadReturns),
    placeholderData: (prev) => prev,
  });

  const sessionsQuery = useQuery({
    queryKey: [
      'pos-sessions',
      authUser?.id,
      scopedStoreId,
      registerFilter,
      sessionStatusFilter,
      search,
      page,
    ],
    queryFn: () =>
      erpApi.listPosSessions({
        storeId: scopedStoreId,
        registerId: registerFilter || undefined,
        status: sessionStatusFilter,
        search: search.trim() || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && canReadRegisters),
    placeholderData: (prev) => prev,
  });

  const returnRegistersQuery = useQuery({
    queryKey: ['pos-registers', authUser?.id, returnSale?.storeId, 'return'],
    queryFn: () => erpApi.listPosRegisters(returnSale!.storeId),
    enabled: Boolean(authUser?.id && returnSale?.storeId),
  });

  const openSessionsForReturn = returnRegistersQuery.data?.data.openSessions ?? [];
  const openSessionForReturn =
    openSessionsForReturn.find((s) => s.id === retSessionId) ||
    openSessionsForReturn.find((s) => s.registerId === returnSale?.registerId) ||
    openSessionsForReturn[0] ||
    null;

  React.useEffect(() => {
    if (!returnSale) {
      setRetSessionId('');
      return;
    }
    const preferred =
      openSessionsForReturn.find((s) => s.registerId === returnSale.registerId) ||
      openSessionsForReturn[0];
    setRetSessionId(preferred?.id || '');
  }, [returnSale?.id, returnRegistersQuery.dataUpdatedAt]);

  const openReturnModal = (sale: ApiSale) => {
    setReturnSale(sale);
    const returnable = sale.items.find((i) => i.quantity - i.returnedQty > 0);
    setRetItemId(returnable?.id || '');
    setRetQty('1');
    setRetDisposition('RESTOCKABLE');
    setRetReason('Customer returned at counter');
  };

  const createReturnMut = useMutation({
    mutationFn: () => {
      const sessionId = retSessionId || openSessionForReturn?.id;
      if (!returnSale || !sessionId) {
        throw new Error('An open register session at this outlet is required to process a refund.');
      }
      return erpApi.createPosReturn(
        returnSale.storeId,
        {
          registerSessionId: Number(sessionId),
          originalSaleId: Number(returnSale.id),
          reason: retReason.trim(),
          items: [
            {
              originalSaleItemId: Number(retItemId),
              quantity: Number(retQty) || 1,
              disposition: retDisposition,
            },
          ],
        },
        crypto.randomUUID()
      );
    },
    onSuccess: (res) => {
      toast.success(`Return ${res.data.documentNo} processed (${formatINR(res.data.totalRefundAmount)}).`);
      setReturnSale(null);
      void queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-returns'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err: any) =>
      toast.error(err instanceof ApiError ? err.message : err?.message || 'Failed to process return'),
  });

  const handleExportExcel = async () => {
    try {
      const csv = await erpApi.exportPosSalesCsv({ storeId: scopedStoreId });
      exportCsvTextToExcel(
        `freshmart-sales-${new Date().toISOString().slice(0, 10)}.xlsx`,
        csv,
        'Sales'
      );
      toast.success('Sales Excel exported.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed');
    }
  };

  const sales = salesQuery.data?.data ?? [];
  const returns = returnsQuery.data?.data ?? [];
  const sessions = sessionsQuery.data?.data ?? [];
  const registers = registersQuery.data?.data.registers ?? [];
  const salesTotal = salesQuery.data?.pagination.total ?? sales.length;
  const returnsTotal = returnsQuery.data?.pagination.total ?? returns.length;
  const sessionsTotal = sessionsQuery.data?.pagination.total ?? sessions.length;
  const activePagination =
    tab === 'sales'
      ? salesQuery.data?.pagination
      : tab === 'returns'
        ? returnsQuery.data?.pagination
        : sessionsQuery.data?.pagination;

  const handleExportSessionsExcel = () => {
    if (sessions.length === 0) {
      toast.error('No register sessions to export.');
      return;
    }
    exportToExcel(
      `freshmart-register-sessions-${new Date().toISOString().slice(0, 10)}.xlsx`,
      sessions.map((s) => ({
        Counter: s.register ? `${s.register.code} (${s.register.name})` : s.registerId,
        Outlet: s.store ? `${s.store.name} (${s.store.code})` : s.storeId,
        Status: s.status,
        OpenedBy: s.openedByName || s.openedByAdminId,
        OpenedAt: formatDateTime(s.openedAt),
        ClosedBy: s.closedByName || s.closedByAdminId || '',
        ClosedAt: s.closedAt ? formatDateTime(s.closedAt) : '',
        OpeningFloat: s.openingFloat,
        CashSales: s.cashSalesTotal,
        CashRefunds: s.cashRefundsTotal,
        PaidIn: s.paidInTotal,
        PaidOut: s.paidOutTotal,
        SafeDrop: s.safeDropTotal ?? 0,
        ExpectedCash: s.expectedClosingCash ?? s.liveDrawerCash,
        CountedCash: s.actualClosingCash ?? '',
        Variance: s.varianceAmount ?? '',
        CloseNotes: s.closeNotes || '',
      })),
      'Register Sessions'
    );
    toast.success('Register shift report exported to Excel.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">
            {salesModule === 'CAFE'
              ? 'Cafe Sales'
              : salesModule === 'GROCERY'
                ? 'Grocery Sales'
                : 'Sales History'}{' '}
            &amp; Returns
          </h1>
          <p className="text-xs text-muted-foreground">
            Complete POS invoice ledger and restock-aware linked customer returns. Follows header
            outlet filter.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          {tab === 'sessions' ? (
            canReadRegisters && (
              <Button variant="outline" size="sm" onClick={handleExportSessionsExcel}>
                <Download className="h-3.5 w-3.5" /> Export Shift Excel
              </Button>
            )
          ) : (
            canExportSales && (
              <Button variant="outline" size="sm" onClick={handleExportExcel}>
                <Download className="h-3.5 w-3.5" /> Export Excel
              </Button>
            )
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          {canReadSales && (
            <button
              type="button"
              onClick={() => setTab('sales')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'sales' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
              }`}
            >
              Sales Invoices ({salesTotal})
            </button>
          )}
          {canReadReturns && (
            <button
              type="button"
              onClick={() => setTab('returns')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'returns' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
              }`}
            >
              Returns &amp; Refunds ({returnsTotal})
            </button>
          )}
          {canReadRegisters && (
            <button
              type="button"
              onClick={() => setTab('sessions')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'sessions' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
              }`}
            >
              Register Shifts ({sessionsTotal})
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showOutletFilter && (
            <Select
              value={outletFilter}
              onChange={(e) => {
                setOutletFilter(e.target.value);
                setRegisterFilter('');
              }}
              className="w-56"
            >
              <option value="">All outlets</option>
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          )}
          {(tab === 'sales' || tab === 'sessions') && registers.length > 0 && (
            <Select
              value={registerFilter}
              onChange={(e) => setRegisterFilter(e.target.value)}
              className="w-44"
            >
              <option value="">All counters</option>
              {registers.map((r) => (
                <option key={r.id} value={r.id}>
                  {showOutletFilter && !outletFilter && r.store?.code
                    ? `${r.store.code} · ${r.code}`
                    : `${r.code} — ${r.name}`}
                </option>
              ))}
            </Select>
          )}
          {tab === 'sessions' && (
            <Select
              value={sessionStatusFilter}
              onChange={(e) =>
                setSessionStatusFilter(
                  e.target.value as 'ALL' | 'OPEN' | 'CLOSED' | 'FORCE_CLOSED'
                )
              }
              className="w-36"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
              <option value="FORCE_CLOSED">Force Closed</option>
            </Select>
          )}
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, credit note, or customer..."
            className="w-64"
          />
        </div>
      </div>

      {tab === 'sales' ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Invoice #</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Counter</th>
                <th className="px-3 py-2.5">Employee</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Items</th>
                <th className="px-3 py-2.5">GST</th>
                <th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Payment</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {salesQuery.isLoading ? (
                <tr>
                  <td colSpan={11} className="px-3 py-6 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading sales invoices...
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-3 py-6 text-center text-muted-foreground">
                    No POS sales invoices found. Complete a sale from the POS Terminal.
                  </td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2 font-mono font-semibold">
                      {s.documentNo}
                      {s.status !== 'COMPLETED' && (
                        <div className="mt-0.5">
                          <Badge tone="amber">{s.status}</Badge>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{formatDateTime(s.occurredAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{s.store?.name || '—'}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">
                        {[s.store?.code, s.store?.city].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {s.register?.code || '—'}
                      {s.register?.name ? (
                        <div className="text-[10px] text-muted-foreground font-sans">{s.register.name}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-medium">{s.cashierNameSnapshot || '—'}</td>
                    <td className="px-3 py-2">{s.customer?.name || 'Walk-in Customer'}</td>
                    <td className="px-3 py-2">{s.items.length}</td>
                    <td className="px-3 py-2">{formatINR(s.taxTotal)}</td>
                    <td className="px-3 py-2 font-semibold text-emerald-600">{formatINR(s.grandTotal)}</td>
                    <td className="px-3 py-2">
                      <Badge tone="slate">{s.payments.map((p) => p.method).join(' + ')}</Badge>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setReceiptSale(s)}
                          title="View / Print Receipt"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        {canApproveReturn &&
                          s.status !== 'RETURNED' &&
                          hasApiPermission('RETURN:APPROVE', s.storeId) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openReturnModal(s)}
                            >
                              <RotateCcw className="h-3 w-3" /> Return
                            </Button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : tab === 'returns' ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Credit Note #</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Original Invoice</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Employee</th>
                <th className="px-3 py-2.5">Reason</th>
                <th className="px-3 py-2.5">Refund</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {returnsQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading returns...
                  </td>
                </tr>
              ) : returns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                    No customer returns recorded yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2 font-mono font-semibold">{r.documentNo}</td>
                    <td className="px-3 py-2 text-muted-foreground">{formatDateTime(r.occurredAt)}</td>
                    <td className="px-3 py-2 font-mono">{r.originalDocumentNo || r.originalSaleId}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.store?.name || '—'}</div>
                      {r.store?.code ? (
                        <div className="text-[10px] text-muted-foreground font-mono">{r.store.code}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-medium">{r.processedByName || '—'}</td>
                    <td className="px-3 py-2">{r.reason}</td>
                    <td className="px-3 py-2 font-semibold text-red-600">{formatINR(r.totalRefundAmount)}</td>
                    <td className="px-3 py-2">
                      <Badge tone="emerald">{r.status}</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'sessions' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Counter</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Shift Window</th>
                <th className="px-3 py-2.5">Cashier</th>
                <th className="px-3 py-2.5 text-right">Opening Float</th>
                <th className="px-3 py-2.5 text-right">Cash In / Out</th>
                <th className="px-3 py-2.5 text-right">Expected</th>
                <th className="px-3 py-2.5 text-right">Counted</th>
                <th className="px-3 py-2.5 text-right">Variance</th>
                <th className="px-3 py-2.5">Status &amp; Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {sessionsQuery.isLoading ? (
                <tr>
                  <td colSpan={10} className="px-3 py-6 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading register shifts...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-6 text-center text-muted-foreground">
                    No register shifts recorded yet.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const expected = s.expectedClosingCash ?? s.liveDrawerCash;
                  const netCashFlow =
                    s.cashSalesTotal -
                    s.cashRefundsTotal +
                    s.paidInTotal -
                    s.paidOutTotal -
                    (s.safeDropTotal ?? 0);
                  const variance = s.varianceAmount;
                  return (
                    <tr key={s.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2">
                        <div className="font-mono font-semibold">{s.register?.code || s.registerId}</div>
                        <div className="text-[10px] text-muted-foreground">{s.register?.name || '—'}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{s.store?.name || '—'}</div>
                        {s.store?.code ? (
                          <div className="text-[10px] text-muted-foreground font-mono">{s.store.code}</div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        <div>Open: {formatDateTime(s.openedAt)}</div>
                        <div className="text-muted-foreground">
                          Close: {s.closedAt ? formatDateTime(s.closedAt) : 'Active'}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        <div className="font-medium">{s.openedByName || s.openedByAdminId}</div>
                        {s.closedByName && s.closedByName !== s.openedByName ? (
                          <div className="text-muted-foreground">Closed by {s.closedByName}</div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{formatINR(s.openingFloat)}</td>
                      <td className="px-3 py-2 text-right font-mono text-[11px]">
                        <div className={netCashFlow >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                          {netCashFlow >= 0 ? '+' : ''}
                          {formatINR(netCashFlow)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Sales {formatINR(s.cashSalesTotal)} · Ref {formatINR(s.cashRefundsTotal)}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {formatINR(expected)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {s.actualClosingCash !== null ? formatINR(s.actualClosingCash) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {variance === null ? (
                          '—'
                        ) : (
                          <span
                            className={
                              variance === 0
                                ? 'text-emerald-600'
                                : variance > 0
                                  ? 'text-blue-600'
                                  : 'text-red-600'
                            }
                          >
                            {variance > 0 ? '+' : ''}
                            {formatINR(variance)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={s.status === 'OPEN' ? 'emerald' : s.status === 'CLOSED' ? 'slate' : 'amber'}>
                          {s.status}
                        </Badge>
                        {s.closeNotes ? (
                          <div className="mt-1 max-w-[180px] truncate text-[10px] text-muted-foreground" title={s.closeNotes}>
                            {s.closeNotes}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activePagination && activePagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {activePagination.page} of {activePagination.totalPages} ({activePagination.total} records)
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= activePagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Linked Return Modal */}
      <Dialog
        open={Boolean(returnSale)}
        onClose={() => setReturnSale(null)}
        title={`Process Linked Return — ${returnSale?.documentNo || ''}`}
      >
        {returnSale && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createReturnMut.mutate();
            }}
            className="space-y-3 text-xs"
          >
            {!openSessionsForReturn.length ? (
              <div className="rounded-md bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-400">
                No open register session at{' '}
                {accessibleStores.find((s) => s.id === returnSale.storeId)?.code || 'this outlet'}. Open a
                billing counter in POS Terminal before issuing a refund.
              </div>
            ) : (
              <div>
                <label className="font-medium">Refund via open counter *</label>
                <Select value={retSessionId} onChange={(e) => setRetSessionId(e.target.value)} required>
                  {openSessionsForReturn.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.register?.code || 'TILL'} — {s.register?.name || 'Counter'}
                      {s.registerId === returnSale.registerId ? ' (original)' : ''}
                      {' · '}
                      {formatINR(s.liveDrawerCash)}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <label className="font-medium">Item to Return *</label>
              <Select value={retItemId} onChange={(e) => setRetItemId(e.target.value)} required>
                {returnSale.items
                  .filter((it) => it.quantity - it.returnedQty > 0)
                  .map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nameSnapshot} (Max returnable: {it.quantity - it.returnedQty} {it.unitSnapshot})
                    </option>
                  ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-medium">Return Quantity *</label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={retQty}
                  onChange={(e) => setRetQty(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="font-medium">Inventory Disposition</label>
                <Select
                  value={retDisposition}
                  onChange={(e) => setRetDisposition(e.target.value as ApiReturnDisposition)}
                >
                  <option value="RESTOCKABLE">Restockable (Return to shelf)</option>
                  <option value="DAMAGED_DISPOSE">Damaged (Dispose, no restock)</option>
                  <option value="EXPIRED_DISPOSE">Expired (Dispose, no restock)</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="font-medium">Reason *</label>
              <Input value={retReason} onChange={(e) => setRetReason(e.target.value)} required />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={!retSessionId || createReturnMut.isPending}
            >
              {createReturnMut.isPending ? 'Processing Return...' : 'Confirm Return & Refund'}
            </Button>
          </form>
        )}
      </Dialog>

      {/* Receipt Reprint Modal */}
      <Dialog
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        title={`Invoice Receipt — ${receiptSale?.documentNo || ''}`}
      >
        {receiptSale && (
          <div className="space-y-3 text-xs font-mono">
            <div className="text-center border-b border-dashed border-border pb-2">
              <div className="text-sm font-bold">{receiptSale.sellerNameSnapshot}</div>
              <div className="text-[11px]">{receiptSale.sellerAddressSnapshot}</div>
              {receiptSale.sellerGstinSnapshot && (
                <div className="text-[11px]">GSTIN: {receiptSale.sellerGstinSnapshot}</div>
              )}
              <div className="text-[11px]">
                {receiptSale.documentNo} · {formatDateTime(receiptSale.occurredAt)}
                {receiptSale.register?.code ? ` · ${receiptSale.register.code}` : ''}
              </div>
              {receiptSale.cashierNameSnapshot && (
                <div className="text-[11px]">Cashier: {receiptSale.cashierNameSnapshot}</div>
              )}
            </div>
            <div className="divide-y divide-dashed divide-border">
              {receiptSale.items.map((it) => (
                <div key={it.id} className="flex justify-between py-1">
                  <span>
                    {it.nameSnapshot} × {it.quantity} {it.unitSnapshot}
                  </span>
                  <span>{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed border-border pt-2 space-y-1">
              <div className="flex justify-between">
                <span>Included GST</span>
                <span>{formatINR(receiptSale.taxTotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>GRAND TOTAL</span>
                <span>{formatINR(receiptSale.grandTotal)}</span>
              </div>
            </div>
            <Button className="w-full no-print" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print Receipt
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
