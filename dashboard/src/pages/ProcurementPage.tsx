import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Archive,
  Edit2,
  Loader2,
  PackageCheck,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import type { ApiProduct, ApiSupplier } from '@/types/api';
import type { PurchaseOrder } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { formatDate, formatINR, uid, useDebouncedValue } from '@/lib/utils';

const SUPPLIER_PAGE_SIZE = 20;

export function ProcurementPage({ initialTab = 'po' }: { initialTab?: 'po' | 'suppliers' }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission, data, createPurchaseOrder, receivePOGoods } = useErpStore();
  const {
    scopedStoreId,
    isAllOutlets,
    scopeLabel,
    accessibleStores,
    activeStoreId,
  } = useOutletScope();

  const [tab, setTab] = React.useState<'po' | 'suppliers'>(initialTab);

  const canCreateSupplier = hasApiPermission('SUPPLIER:CREATE');
  const canUpdateSupplier = hasApiPermission('SUPPLIER:UPDATE');
  const canArchiveSupplier = hasApiPermission('SUPPLIER:ARCHIVE');
  const canPostStock = hasApiPermission('STOCK:CREATE');
  const canReadProducts = hasApiPermission('PRODUCT:READ');

  const [search, setSearch] = React.useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [supplierPage, setSupplierPage] = React.useState(1);
  const [supFormOpen, setSupFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApiSupplier | null>(null);
  const [code, setCode] = React.useState('');
  const [codeGenerating, setCodeGenerating] = React.useState(false);
  const [name, setName] = React.useState('');
  const [contactPerson, setContactPerson] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [gstin, setGstin] = React.useState('');
  const [paymentTerms, setPaymentTerms] = React.useState('Net 15 Days');

  const [poOpen, setPoOpen] = React.useState(false);
  const [grnPo, setGrnPo] = React.useState<PurchaseOrder | null>(null);
  const [grnQtys, setGrnQtys] = React.useState<Record<string, number>>({});
  const [grnPosting, setGrnPosting] = React.useState(false);

  const outletOptions =
    accessibleStores.length > 0
      ? accessibleStores
      : [];

  const defaultStoreId =
    activeStoreId && activeStoreId !== 'ALL'
      ? activeStoreId
      : outletOptions[0]?.id || '';

  const [supplierId, setSupplierId] = React.useState('');
  const [storeId, setStoreId] = React.useState(defaultStoreId);
  const [prodId, setProdId] = React.useState('');
  const [orderQty, setOrderQty] = React.useState('40');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    if (scopedStoreId) setStoreId(scopedStoreId);
    else if (!storeId && defaultStoreId) setStoreId(defaultStoreId);
  }, [scopedStoreId, defaultStoreId, storeId]);

  const selectTab = (next: 'po' | 'suppliers') => {
    setTab(next);
    navigate({ to: next === 'po' ? '/procurement' : '/suppliers' });
  };

  React.useEffect(() => {
    setSupplierPage(1);
  }, [debouncedSearch]);

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', authUser?.id, debouncedSearch, supplierPage],
    queryFn: () =>
      erpApi.listSuppliers({
        search: debouncedSearch.trim() || undefined,
        isActive: 'true',
        page: supplierPage,
        limit: SUPPLIER_PAGE_SIZE,
      }),
    enabled: Boolean(authUser?.id && tab === 'suppliers'),
    placeholderData: (prev) => prev,
  });

  const supplierPickerQuery = useQuery({
    queryKey: ['suppliers', 'po-picker', authUser?.id],
    queryFn: () => erpApi.listSuppliers({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id && (tab === 'po' || poOpen)),
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'procurement-picker', authUser?.id],
    queryFn: () => erpApi.listProducts({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id && canReadProducts && (tab === 'po' || poOpen)),
  });

  const liveSuppliers = suppliersQuery.data?.data ?? [];
  const supplierPagination = suppliersQuery.data?.pagination ?? {
    page: 1,
    limit: SUPPLIER_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  };
  const pickerSuppliers = supplierPickerQuery.data?.data ?? [];
  const liveProducts = productsQuery.data?.data ?? [];

  React.useEffect(() => {
    if (!supplierId && pickerSuppliers[0]?.id) setSupplierId(pickerSuppliers[0].id);
  }, [pickerSuppliers, supplierId]);

  React.useEffect(() => {
    if (!prodId && liveProducts[0]?.id) setProdId(liveProducts[0].id);
  }, [liveProducts, prodId]);

  const storeNameById = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of outletOptions) map[s.id] = `${s.name} (${s.code})`;
    for (const s of data.stores) {
      if (!map[s.id]) map[s.id] = s.name || s.city;
    }
    return map;
  }, [outletOptions, data.stores]);

  const supplierNameById = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of pickerSuppliers) map[s.id] = s.name;
    for (const s of liveSuppliers) map[s.id] = s.name;
    for (const s of data.suppliers) {
      if (!map[s.id]) map[s.id] = s.name;
    }
    return map;
  }, [pickerSuppliers, liveSuppliers, data.suppliers]);

  const purchaseOrders = data.purchaseOrders;

  const openCreateSupplier = () => {
    setEditing(null);
    setCode('');
    setName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setGstin('');
    setPaymentTerms('Net 15 Days');
    setSupFormOpen(true);
  };

  const generateSupplierCode = async () => {
    setCodeGenerating(true);
    try {
      const res = await erpApi.suggestSupplierCode();
      setCode(res.data.code);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to generate supplier code');
    } finally {
      setCodeGenerating(false);
    }
  };

  const openEditSupplier = (s: ApiSupplier) => {
    setEditing(s);
    setCode(s.code);
    setName(s.name);
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone);
    setEmail(s.email || '');
    setGstin(s.gstin || '');
    setPaymentTerms(s.paymentTerms || '');
    setSupFormOpen(true);
  };

  const saveSupplierMut = useMutation({
    mutationFn: () => {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        contactPerson: contactPerson.trim() || null,
        phone: phone.trim(),
        email: email.trim() || null,
        gstin: gstin.trim() || null,
        paymentTerms: paymentTerms.trim() || null,
      };
      return editing
        ? erpApi.updateSupplier(editing.id, payload)
        : erpApi.createSupplier(payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated.' : 'Supplier created.');
      setSupFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to save supplier'),
  });

  const archiveSupplierMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveSupplier(id),
    onSuccess: () => {
      toast.success('Supplier archived.');
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to archive supplier'),
  });

  const selectedProduct: ApiProduct | undefined = liveProducts.find((p) => p.id === prodId);

  const handleCreatePO = () => {
    if (!supplierId) {
      toast.error('Select a supplier.');
      return;
    }
    if (!storeId) {
      toast.error('Select a destination outlet.');
      return;
    }
    if (!selectedProduct) {
      toast.error('Select a product.');
      return;
    }
    const qty = Math.max(1, Number(orderQty) || 1);
    const unitCost = Number(selectedProduct.purchasePrice) || 0;
    const taxRate = Number(selectedProduct.taxRate) || 0;
    const sub = Number((qty * unitCost).toFixed(2));
    const tax = Number(((sub * taxRate) / 100).toFixed(2));
    createPurchaseOrder({
      supplierId,
      storeId,
      status: 'ORDERED',
      paymentStatus: 'UNPAID',
      paidAmount: 0,
      items: [
        {
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          orderedQty: qty,
          receivedQty: 0,
          unitCost,
          taxRate,
        },
      ],
      subtotal: sub,
      taxTotal: tax,
      grandTotal: Number((sub + tax).toFixed(2)),
      expectedDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    });
    toast.success('Purchase Order created.');
    setPoOpen(false);
  };

  const openGRN = (po: PurchaseOrder) => {
    const init: Record<string, number> = {};
    po.items.forEach((i) => {
      init[i.productId] = Math.max(0, i.orderedQty - i.receivedQty);
    });
    setGrnQtys(init);
    setGrnPo(po);
  };

  const confirmGRN = async () => {
    if (!grnPo) return;
    const lines = grnPo.items
      .map((it) => {
        const rem = it.orderedQty - it.receivedQty;
        const qty = Math.max(0, Math.min(rem, grnQtys[it.productId] ?? 0));
        return { item: it, qty };
      })
      .filter((x) => x.qty > 0);

    if (lines.length === 0) {
      toast.error('Enter at least one received quantity.');
      return;
    }

    setGrnPosting(true);
    try {
      if (canPostStock) {
        const idempotencyKey = `grn-${grnPo.id}-${uid('k')}`;
        await erpApi.postStockMovements(
          grnPo.storeId,
          {
            reason: `GRN against ${grnPo.poNumber}`,
            referenceNo: `GRN-${grnPo.poNumber}`,
            lines: lines.map(({ item, qty }) => ({
              productId: Number(item.productId),
              movementType: 'STOCK_IN' as const,
              quantity: qty,
              unitCost: item.unitCost,
              reason: `PO ${grnPo.poNumber} receipt`,
            })),
          },
          idempotencyKey,
        );
        void queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
        void queryClient.invalidateQueries({ queryKey: ['stock-batches'] });
        void queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
      }

      const receivedMap: Record<string, number> = {};
      lines.forEach(({ item, qty }) => {
        receivedMap[item.productId] = qty;
      });
      receivePOGoods(grnPo.id, receivedMap);
      toast.success(
        canPostStock
          ? 'GRN processed — live inventory updated.'
          : 'GRN recorded locally (no STOCK:CREATE permission for live stock).',
      );
      setGrnPo(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to post GRN stock movements.');
    } finally {
      setGrnPosting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Procurement &amp; Suppliers</h1>
          <p className="text-xs text-muted-foreground">
            Purchase orders, goods received notes (GRN), and live supplier master data. New POs
            default to the header outlet.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          {tab === 'suppliers' && canCreateSupplier && (
            <Button size="sm" onClick={openCreateSupplier}>
              <Plus className="h-3.5 w-3.5" /> Add Supplier
            </Button>
          )}
          {tab === 'po' && (
            <Button
              size="sm"
              onClick={() => {
                if (pickerSuppliers.length === 0) {
                  toast.error('Add a supplier before creating a purchase order.');
                  return;
                }
                if (!storeId) {
                  toast.error('No authorized outlet available for PO destination.');
                  return;
                }
                setPoOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Create PO
            </Button>
          )}
        </div>
      </div>

      <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
        <button
          type="button"
          onClick={() => selectTab('po')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'po'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-muted-foreground hover:bg-background hover:text-foreground'
          }`}
        >
          Purchase Orders &amp; GRN ({purchaseOrders.length})
        </button>
        <button
          type="button"
          onClick={() => selectTab('suppliers')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'suppliers'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-muted-foreground hover:bg-background hover:text-foreground'
          }`}
        >
          Suppliers (
          {tab === 'suppliers' ? supplierPagination.total : pickerSuppliers.length || '…'}
          {suppliersQuery.isFetching || supplierPickerQuery.isFetching ? '…' : ''})
        </button>
      </div>

      {tab === 'po' ? (
        <div className="space-y-3">
          {purchaseOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-xs text-muted-foreground">
              No purchase orders yet. Create a PO against a live supplier and outlet.
            </div>
          ) : (
            purchaseOrders.map((po) => (
              <div key={po.id} className="space-y-2 rounded-lg border border-border bg-card p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold">{po.poNumber}</span>
                    <Badge
                      tone={
                        po.status === 'COMPLETED' || po.status === 'RECEIVED' ? 'emerald' : 'amber'
                      }
                    >
                      {po.status}
                    </Badge>
                    <span className="text-muted-foreground">
                      {supplierNameById[po.supplierId] || po.supplierId} →{' '}
                      {storeNameById[po.storeId] || po.storeId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{formatINR(po.grandTotal)}</span>
                    {po.status !== 'RECEIVED' && po.status !== 'COMPLETED' && (
                      <Button size="sm" onClick={() => openGRN(po)}>
                        <PackageCheck className="h-3.5 w-3.5" /> Receive GRN
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {po.items.map((it, idx) => (
                    <Badge key={idx} tone="slate">
                      {it.productName}: {it.receivedQty}/{it.orderedQty} rcvd
                    </Badge>
                  ))}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Expected: {formatDate(po.expectedDate)} · GRNs:{' '}
                  {po.grnNumbers.length ? po.grnNumbers.join(', ') : 'None yet'}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              {supplierPagination.total} supplier{supplierPagination.total === 1 ? '' : 's'}
              {debouncedSearch.trim() ? ` matching “${debouncedSearch.trim()}”` : ''}
            </p>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, phone, GSTIN..."
              className="w-64"
            />
          </div>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5">Contact</th>
                  <th className="px-3 py-2.5">GSTIN</th>
                  <th className="px-3 py-2.5">Payment Terms</th>
                  <th className="px-3 py-2.5">Status</th>
                  {(canUpdateSupplier || canArchiveSupplier) && (
                    <th className="px-3 py-2.5">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {suppliersQuery.isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" /> Loading suppliers...
                    </td>
                  </tr>
                ) : liveSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      No suppliers found.
                    </td>
                  </tr>
                ) : (
                  liveSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2 font-medium">
                        {s.name}
                        <div className="font-mono text-[11px] text-muted-foreground">{s.code}</div>
                      </td>
                      <td className="px-3 py-2">
                        {s.contactPerson || '—'}
                        <div className="text-[11px] text-muted-foreground">
                          {s.phone}
                          {s.email ? ` · ${s.email}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono">{s.gstin || '—'}</td>
                      <td className="px-3 py-2">{s.paymentTerms || '—'}</td>
                      <td className="px-3 py-2">
                        <Badge tone={s.isActive ? 'emerald' : 'slate'}>
                          {s.isActive ? 'Active' : 'Archived'}
                        </Badge>
                      </td>
                      {(canUpdateSupplier || canArchiveSupplier) && (
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            {canUpdateSupplier && s.isActive && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditSupplier(s)}
                                title="Edit"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canArchiveSupplier && s.isActive && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => archiveSupplierMut.mutate(s.id)}
                                title="Archive"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {supplierPagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {supplierPagination.page} of {supplierPagination.totalPages} (
                {supplierPagination.total} suppliers)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={supplierPage <= 1 || suppliersQuery.isFetching}
                  onClick={() => setSupplierPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    supplierPage >= supplierPagination.totalPages || suppliersQuery.isFetching
                  }
                  onClick={() => setSupplierPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={poOpen} onClose={() => setPoOpen(false)} title="Create Purchase Order">
        <div className="space-y-3 text-xs">
          <div>
            <label className="font-medium">Supplier</label>
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              {pickerSuppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="font-medium">Destination Store</label>
            <Select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              {outletOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="font-medium">Product</label>
            {productsQuery.isLoading ? (
              <div className="flex h-8 items-center gap-2 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading products…
              </div>
            ) : (
              <Select value={prodId} onChange={(e) => setProdId(e.target.value)}>
                {liveProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Cost: {formatINR(p.purchasePrice)})
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <label className="font-medium">Order Quantity</label>
            <Input
              type="number"
              min={1}
              value={orderQty}
              onChange={(e) => setOrderQty(e.target.value)}
            />
          </div>
          <Button className="w-full" onClick={handleCreatePO} disabled={!selectedProduct || !storeId}>
            Submit Purchase Order
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={!!grnPo}
        onClose={() => !grnPosting && setGrnPo(null)}
        title={`Goods Received Note — ${grnPo?.poNumber ?? ''}`}
      >
        {grnPo && (
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Enter received quantities (supports partial receiving). Live stock will increase via{' '}
              <span className="font-mono">STOCK_IN</span> when you have permission.
            </p>
            {grnPo.items.map((it) => {
              const rem = it.orderedQty - it.receivedQty;
              return (
                <div
                  key={it.productId}
                  className="flex items-center justify-between gap-2 rounded border border-border p-2.5"
                >
                  <div>
                    <div className="font-medium">{it.productName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Remaining: {rem} of {it.orderedQty}
                    </div>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={rem}
                    value={grnQtys[it.productId] ?? 0}
                    disabled={grnPosting}
                    onChange={(e) =>
                      setGrnQtys((g) => ({ ...g, [it.productId]: Number(e.target.value) }))
                    }
                    className="w-24"
                  />
                </div>
              );
            })}
            <Button className="w-full" onClick={() => void confirmGRN()} disabled={grnPosting}>
              {grnPosting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Posting GRN…
                </>
              ) : (
                'Confirm Goods Receipt'
              )}
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog
        open={supFormOpen}
        onClose={() => setSupFormOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSupplierMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Supplier Code *</label>
              <div className="flex gap-1.5">
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="SUP-1001 or custom"
                  required
                  disabled={Boolean(editing)}
                  className="flex-1 font-mono"
                />
                {!editing && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={codeGenerating || !canCreateSupplier}
                    onClick={() => void generateSupplierCode()}
                    title="Generate next SUP-#### code"
                  >
                    {codeGenerating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Generate'
                    )}
                  </Button>
                )}
              </div>
              {!editing && (
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Enter a code manually or generate the next <span className="font-mono">SUP-####</span>.
                </p>
              )}
            </div>
            <div>
              <label className="font-medium">Phone *</label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="font-medium">Company Name *</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Contact Person</label>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
            </div>
            <div>
              <label className="font-medium">Email</label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">GSTIN</label>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value)} />
            </div>
            <div>
              <label className="font-medium">Payment Terms</label>
              <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={saveSupplierMut.isPending}>
            {saveSupplierMut.isPending
              ? 'Saving...'
              : editing
                ? 'Save Supplier'
                : 'Create Supplier'}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
