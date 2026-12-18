import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Archive, Edit2, Loader2, Plus, RotateCcw, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiCustomer, ApiOffer, ApiOfferScope, ApiOfferType } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { cn, formatINR, formatPhoneMask, useDebouncedValue } from '@/lib/utils';

const PAGE_SIZE = 20;

const customerSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required'),
  phone: z
    .string()
    .trim()
    .regex(/^\d{3}-\d{3}-\d{4}$/, 'Enter phone as 222-222-2222'),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Enter a valid email')
    .optional(),
  address: z.string().trim().max(300, 'Address is too long').optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;
type ListView = 'active' | 'recycle';

function defaultStartDate() {
  return new Date().toISOString().slice(0, 10);
}

function defaultEndDate() {
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
}

export function CustomersOffersPage({ initialTab = 'customers' }: { initialTab?: 'customers' | 'offers' }) {
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission } = useErpStore();
  const {
    scopedStoreId: scopedStoreFilter,
    isAllOutlets,
    scopeLabel,
    isOrgWide,
    accessibleStores,
  } = useOutletScope();

  const canReadCustomers = hasApiPermission('CUSTOMER:READ');
  const canCreateCustomer = hasApiPermission('CUSTOMER:CREATE');
  const canUpdateCustomer = hasApiPermission('CUSTOMER:UPDATE');
  const canArchiveCustomer = hasApiPermission('CUSTOMER:ARCHIVE');
  const showCustomerActions = canUpdateCustomer || canArchiveCustomer;

  const canReadOffers = hasApiPermission('OFFER:READ');
  const canCreateOffer = hasApiPermission('OFFER:CREATE');
  const canUpdateOffer = hasApiPermission('OFFER:UPDATE');
  const canArchiveOffer = hasApiPermission('OFFER:ARCHIVE');

  const [tab, setTab] = React.useState<'customers' | 'offers'>(initialTab);
  const [search, setSearch] = React.useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [listView, setListView] = React.useState<ListView>('active');
  const [sortBy, setSortBy] = React.useState<'newest' | 'name' | 'code'>('newest');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    if (initialTab === 'offers' && canReadOffers) {
      setTab('offers');
    } else if (initialTab === 'customers' && canReadCustomers) {
      setTab('customers');
    } else if (!canReadCustomers && canReadOffers) {
      setTab('offers');
    }
  }, [initialTab, canReadCustomers, canReadOffers]);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedSearch, listView, sortBy]);

  // Customer dialog state
  const [custFormOpen, setCustFormOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<ApiCustomer | null>(null);

  const customerForm = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: '',
      phone: '',
      email: '',
      address: '',
    },
  });

  // Offer dialog state
  const [offerFormOpen, setOfferFormOpen] = React.useState(false);
  const [editingOffer, setEditingOffer] = React.useState<ApiOffer | null>(null);
  const [offerName, setOfferName] = React.useState('');
  const [offerCode, setOfferCode] = React.useState('');
  const [offerType, setOfferType] = React.useState<ApiOfferType>('PERCENTAGE');
  const [offerValue, setOfferValue] = React.useState('10');
  const [offerMinOrder, setOfferMinOrder] = React.useState('300');
  const [offerScope, setOfferScope] = React.useState<ApiOfferScope>('ALL');
  const [offerCategoryId, setOfferCategoryId] = React.useState('');
  const [offerProductId, setOfferProductId] = React.useState('');
  const [offerStoreId, setOfferStoreId] = React.useState<string>('');
  const [offerStartDate, setOfferStartDate] = React.useState(defaultStartDate);
  const [offerEndDate, setOfferEndDate] = React.useState(defaultEndDate);

  const customersQuery = useQuery({
    queryKey: ['customers', authUser?.id, listView, debouncedSearch, sortBy, page],
    queryFn: () =>
      erpApi.listCustomers({
        isActive: listView === 'active' ? 'true' : 'false',
        search: debouncedSearch.trim() || undefined,
        sortBy,
        page,
        limit: PAGE_SIZE,
      }),
    enabled: Boolean(authUser?.id) && canReadCustomers,
    staleTime: 0,
    refetchOnMount: 'always',
    placeholderData: (prev) => prev,
  });

  const offersQuery = useQuery({
    queryKey: ['offers', authUser?.id, scopedStoreFilter, tab === 'offers' ? debouncedSearch : ''],
    queryFn: () =>
      erpApi.listOffers({
        storeId: scopedStoreFilter,
        search: tab === 'offers' && debouncedSearch.trim() ? debouncedSearch.trim() : undefined,
        limit: 50,
      }),
    enabled: Boolean(authUser?.id) && canReadOffers,
  });

  const categoriesQuery = useQuery({
    queryKey: ['offer-categories', authUser?.id],
    queryFn: () => erpApi.listCategories({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id) && offerFormOpen && offerScope === 'CATEGORY',
  });

  const productsQuery = useQuery({
    queryKey: ['offer-products', authUser?.id],
    queryFn: () => erpApi.listProducts({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id) && offerFormOpen && offerScope === 'PRODUCT',
  });

  const openCreateCustomer = () => {
    setEditingCustomer(null);
    customerForm.reset({ name: '', phone: '', email: '', address: '' });
    setCustFormOpen(true);
  };

  const openEditCustomer = (c: ApiCustomer) => {
    setEditingCustomer(c);
    customerForm.reset({
      name: c.name,
      phone: formatPhoneMask(c.phone),
      email: c.email || '',
      address: c.address || '',
    });
    setCustFormOpen(true);
  };

  const saveCustomerMut = useMutation({
    mutationFn: (vals: CustomerFormValues) => {
      const payload = {
        name: vals.name.trim(),
        phone: vals.phone.trim(),
        ...(canUpdateCustomer || !editingCustomer
          ? {
              email: vals.email?.trim() ? vals.email.trim() : null,
              address: vals.address?.trim() ? vals.address.trim() : null,
            }
          : {}),
      };
      return editingCustomer
        ? erpApi.updateCustomer(editingCustomer.id, payload)
        : erpApi.createCustomer(payload);
    },
    onSuccess: (res) => {
      const code = res.data?.code;
      toast.success(
        editingCustomer
          ? 'Customer updated.'
          : code
            ? `Customer created as ${code}.`
            : 'Customer created.',
      );
      setCustFormOpen(false);
      setListView('active');
      setSortBy('newest');
      setSearch('');
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save customer'),
  });

  const archiveCustomerMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveCustomer(id),
    onSuccess: () => {
      toast.success('Customer moved to recycle bin.');
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to move customer to recycle bin'),
  });

  const restoreCustomerMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreCustomer(id),
    onSuccess: () => {
      toast.success('Customer restored.');
      setListView('active');
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to restore customer'),
  });

  const openCreateOffer = () => {
    setEditingOffer(null);
    setOfferName('');
    setOfferCode('');
    setOfferType('PERCENTAGE');
    setOfferValue('10');
    setOfferMinOrder('300');
    setOfferScope('ALL');
    setOfferCategoryId('');
    setOfferProductId('');
    setOfferStoreId(scopedStoreFilter ?? (isOrgWide ? '' : (accessibleStores[0]?.id ?? '')));
    setOfferStartDate(defaultStartDate());
    setOfferEndDate(defaultEndDate());
    setOfferFormOpen(true);
  };

  const openEditOffer = (o: ApiOffer) => {
    setEditingOffer(o);
    setOfferName(o.name);
    setOfferCode(o.code);
    setOfferType(o.type);
    setOfferValue(String(o.value));
    setOfferMinOrder(String(o.minOrderAmount));
    setOfferScope(o.scope);
    setOfferCategoryId(o.categoryId ?? '');
    setOfferProductId(o.productId ?? '');
    setOfferStoreId(o.storeId ?? '');
    setOfferStartDate(o.startDate);
    setOfferEndDate(o.endDate);
    setOfferFormOpen(true);
  };

  const saveOfferMut = useMutation({
    mutationFn: () => {
      const payload = {
        name: offerName.trim(),
        code: offerCode.trim().toUpperCase(),
        type: offerType,
        value: offerType === 'BOGO' ? 0 : Number(offerValue) || 0,
        minOrderAmount: Number(offerMinOrder) || 0,
        scope: offerScope,
        categoryId: offerScope === 'CATEGORY' ? offerCategoryId || null : null,
        productId: offerScope === 'PRODUCT' ? offerProductId || null : null,
        storeId: offerStoreId ? offerStoreId : null,
        startDate: offerStartDate,
        endDate: offerEndDate,
      };
      return editingOffer
        ? erpApi.updateOffer(editingOffer.id, payload)
        : erpApi.createOffer({ ...payload, isActive: true });
    },
    onSuccess: () => {
      toast.success(editingOffer ? 'Offer updated.' : 'Offer created.');
      setOfferFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save offer'),
  });

  const toggleOfferMut = useMutation({
    mutationFn: (o: ApiOffer) => erpApi.updateOffer(o.id, { isActive: !o.isActive }),
    onSuccess: () => {
      toast.info('Offer status updated.');
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to update offer status'),
  });

  const archiveOfferMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveOffer(id),
    onSuccess: () => {
      toast.success('Offer archived.');
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive offer'),
  });

  const customers = customersQuery.data?.data ?? [];
  const offers = offersQuery.data?.data ?? [];
  const pagination = customersQuery.data?.pagination;
  const customersTotal = pagination?.total ?? customers.length;
  const offersTotal = offersQuery.data?.pagination.total ?? offers.length;
  // Server omits email/address for Cashiers (restricted lookup)
  const showFullContactFields = canUpdateCustomer;
  const customerColSpan = 3 + (showFullContactFields ? 1 : 0) + (showCustomerActions ? 1 : 0);
  const inRecycleBin = listView === 'recycle';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">
            {tab === 'customers' && inRecycleBin ? 'Customer Recycle Bin' : 'Customers & Offers'}
          </h1>
          <p className="text-xs text-muted-foreground">
            {tab === 'customers' && inRecycleBin
              ? 'Soft-deleted customers. Restore them to bring them back into the directory.'
              : showFullContactFields
                ? 'Customer directory (org-wide) and outlet-scoped coupon campaigns via header filter.'
                : 'Restricted billing lookup view and active outlet coupon campaigns.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint
            label={tab === 'offers' ? scopeLabel : isAllOutlets ? 'Customers: all outlets' : scopeLabel}
            isAllOutlets={tab === 'customers' ? true : isAllOutlets}
          />
          {canCreateOffer && (
            <Button variant="outline" size="sm" onClick={openCreateOffer}>
              <Tag className="h-3.5 w-3.5" /> New Offer
            </Button>
          )}
          {canCreateCustomer && (
            <Button size="sm" onClick={openCreateCustomer}>
              <Plus className="h-3.5 w-3.5" /> Add Customer
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          {canReadCustomers && (
            <button
              type="button"
              onClick={() => {
                setTab('customers');
                setSearch('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'customers' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
              }`}
            >
              Customers ({customersTotal})
            </button>
          )}
          {canReadOffers && (
            <button
              type="button"
              onClick={() => {
                setTab('offers');
                setSearch('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'offers' ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
              }`}
            >
              Offers &amp; Coupons ({offersTotal})
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'customers' && (
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'code')}
              className="w-40"
              aria-label="Sort customers"
            >
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="code">Code</option>
            </Select>
          )}
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'customers'
                ? 'Search by name, phone, or code...'
                : 'Search offers or coupon code...'
            }
            className="w-60"
          />
        </div>
      </div>

      {tab === 'customers' && (
        <div className="flex flex-wrap items-center gap-2">
          {canArchiveCustomer && (
            <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                className={cn(
                  'rounded px-3 py-1.5 font-medium transition-colors',
                  listView === 'active' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                )}
                onClick={() => setListView('active')}
              >
                Active
              </button>
              <button
                type="button"
                className={cn(
                  'rounded px-3 py-1.5 font-medium transition-colors',
                  listView === 'recycle' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                )}
                onClick={() => setListView('recycle')}
              >
                Recycle Bin
              </button>
            </div>
          )}
          {(search.trim() || sortBy !== 'newest' || listView !== 'active') && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              onClick={() => {
                setSearch('');
                setSortBy('newest');
                setListView('active');
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}

      {tab === 'customers' ? (
        <>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Phone</th>
                  {showFullContactFields && <th className="px-3 py-2.5">Email &amp; Address</th>}
                  <th className="px-3 py-2.5">Status</th>
                  {showCustomerActions && (
                    <th className="w-14 min-w-[3.5rem] px-2 py-2.5 text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {customersQuery.isLoading ? (
                  <tr>
                    <td colSpan={customerColSpan} className="px-3 py-6 text-center text-muted-foreground">
                      <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading customers...
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={customerColSpan} className="px-3 py-6 text-center text-muted-foreground">
                      {inRecycleBin ? 'Recycle bin is empty.' : 'No customers found.'}
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => {
                    const actionItems = [
                      ...(canUpdateCustomer && !inRecycleBin
                        ? [
                            {
                              label: 'Edit',
                              icon: <Edit2 className="h-3.5 w-3.5" />,
                              onClick: () => openEditCustomer(c),
                            },
                          ]
                        : []),
                      ...(canArchiveCustomer && !inRecycleBin
                        ? [
                            {
                              label: 'Move to Recycle Bin',
                              icon: <Trash2 className="h-3.5 w-3.5" />,
                              destructive: true,
                              disabled: archiveCustomerMut.isPending,
                              onClick: () => archiveCustomerMut.mutate(c.id),
                            },
                          ]
                        : []),
                      ...(canArchiveCustomer && inRecycleBin
                        ? [
                            {
                              label: 'Restore',
                              icon: <RotateCcw className="h-3.5 w-3.5" />,
                              disabled: restoreCustomerMut.isPending,
                              onClick: () => restoreCustomerMut.mutate(c.id),
                            },
                          ]
                        : []),
                    ];

                    return (
                      <tr key={c.id} className="hover:bg-muted/40">
                        <td className="px-3 py-2 font-medium">
                          {c.name}
                          <div className="text-[11px] text-muted-foreground font-mono">{c.code}</div>
                        </td>
                        <td className="px-3 py-2">{c.phone}</td>
                        {showFullContactFields && (
                          <td className="px-3 py-2 text-muted-foreground">
                            <div>{c.email || '—'}</div>
                            <div className="text-[11px]">{c.address || ''}</div>
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <Badge tone={c.isActive ? 'emerald' : 'slate'}>
                            {c.isActive ? 'Active' : 'Recycled'}
                          </Badge>
                        </td>
                        {showCustomerActions && (
                          <td className="w-14 min-w-[3.5rem] px-2 py-2 text-right align-middle">
                            <div className="flex justify-end">
                              <RowActionsMenu items={actionItems} label={`Actions for ${c.name}`} />
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} items)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || customersQuery.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages || customersQuery.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      ) : offersQuery.isLoading ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading offers &amp; coupons...
        </div>
      ) : offers.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          No offers or coupon campaigns found.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {offers.map((o) => {
            const canModifyThisOffer = o.storeId === null ? isOrgWide : true;
            return (
              <div key={o.id} className="rounded-lg border border-border bg-card p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <Badge tone="emerald" className="font-mono">{o.code}</Badge>
                  <Badge tone={o.isActive ? 'emerald' : 'slate'}>{o.isActive ? 'Active' : 'Paused'}</Badge>
                </div>
                <div className="font-semibold text-sm">{o.name}</div>
                <div className="text-muted-foreground">
                  {o.type === 'PERCENTAGE'
                    ? `${o.value}% Off`
                    : o.type === 'FIXED'
                    ? `Flat ${formatINR(o.value)} Off`
                    : 'Buy 1 Get 1'}{' '}
                  · Min order {formatINR(o.minOrderAmount)}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {o.store ? `${o.store.name} (${o.store.code})` : 'All Outlets'} ·{' '}
                  {o.scope === 'CATEGORY' && o.category
                    ? `Category: ${o.category.name}`
                    : o.scope === 'PRODUCT' && o.product
                    ? `Product: ${o.product.name}`
                    : 'All Products'}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Valid: {o.startDate} to {o.endDate}
                </div>
                {(canUpdateOffer || canArchiveOffer) && canModifyThisOffer && (
                  <div className="flex items-center gap-1.5 pt-1">
                    {canUpdateOffer && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        disabled={toggleOfferMut.isPending}
                        onClick={() => toggleOfferMut.mutate(o)}
                      >
                        {o.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                    {canUpdateOffer && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditOffer(o)}
                        title="Edit offer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canArchiveOffer && (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={archiveOfferMut.isPending}
                        onClick={() => archiveOfferMut.mutate(o.id)}
                        title="Archive offer"
                      >
                        <Archive className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={custFormOpen}
        onClose={() => setCustFormOpen(false)}
        title={editingCustomer ? 'Edit Customer' : 'Add Customer'}
      >
        <form
          onSubmit={customerForm.handleSubmit((vals) => saveCustomerMut.mutate(vals))}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Customer Code</label>
            <Input
              value={editingCustomer?.code ?? 'Auto (CUST-1001, CUST-1002, …)'}
              disabled
              readOnly
              className="bg-muted/40 font-mono"
            />
            {!editingCustomer && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Assigned on save as the next free <span className="font-mono">CUST-####</span> number.
              </p>
            )}
          </div>
          <div>
            <label className="font-medium">Full Name *</label>
            <Input {...customerForm.register('name')} />
            {customerForm.formState.errors.name && (
              <p className="mt-1 text-[11px] text-destructive">{customerForm.formState.errors.name.message}</p>
            )}
          </div>
          <div>
            <label className="font-medium">Phone *</label>
            <Input
              inputMode="numeric"
              autoComplete="tel"
              placeholder="222-222-2222"
              maxLength={12}
              {...customerForm.register('phone', {
                onChange: (e) => {
                  e.target.value = formatPhoneMask(e.target.value);
                },
              })}
            />
            {customerForm.formState.errors.phone && (
              <p className="mt-1 text-[11px] text-destructive">{customerForm.formState.errors.phone.message}</p>
            )}
          </div>
          {showFullContactFields && (
            <>
              <div>
                <label className="font-medium">Email</label>
                <Input type="email" {...customerForm.register('email')} />
                {customerForm.formState.errors.email && (
                  <p className="mt-1 text-[11px] text-destructive">{customerForm.formState.errors.email.message}</p>
                )}
              </div>
              <div>
                <label className="font-medium">Address</label>
                <Input {...customerForm.register('address')} />
                {customerForm.formState.errors.address && (
                  <p className="mt-1 text-[11px] text-destructive">{customerForm.formState.errors.address.message}</p>
                )}
              </div>
            </>
          )}
          <Button type="submit" className="w-full" disabled={saveCustomerMut.isPending}>
            {saveCustomerMut.isPending ? 'Saving...' : editingCustomer ? 'Save Customer' : 'Create Customer'}
          </Button>
        </form>
      </Dialog>

      <Dialog
        open={offerFormOpen}
        onClose={() => setOfferFormOpen(false)}
        title={editingOffer ? 'Edit Offer / Coupon' : 'Create Offer / Coupon'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveOfferMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Offer Title *</label>
            <Input
              value={offerName}
              onChange={(e) => setOfferName(e.target.value)}
              placeholder="Weekend Mega Saver"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Coupon Code *</label>
              <Input
                value={offerCode}
                onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                placeholder="SAVE15"
                required
              />
            </div>
            <div>
              <label className="font-medium">Discount Type</label>
              <Select value={offerType} onChange={(e) => setOfferType(e.target.value as ApiOfferType)}>
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed (₹)</option>
                <option value="BOGO">BOGO</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Value</label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={offerType === 'BOGO' ? '0' : offerValue}
                onChange={(e) => setOfferValue(e.target.value)}
                disabled={offerType === 'BOGO'}
                required={offerType !== 'BOGO'}
              />
            </div>
            <div>
              <label className="font-medium">Min Order Amount (₹)</label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={offerMinOrder}
                onChange={(e) => setOfferMinOrder(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Scope</label>
              <Select value={offerScope} onChange={(e) => setOfferScope(e.target.value as ApiOfferScope)}>
                <option value="ALL">All Products</option>
                <option value="CATEGORY">Category Specific</option>
                <option value="PRODUCT">Product Specific</option>
              </Select>
            </div>
            <div>
              <label className="font-medium">Outlet</label>
              <Select value={offerStoreId} onChange={(e) => setOfferStoreId(e.target.value)}>
                {isOrgWide && <option value="">All Outlets</option>}
                {accessibleStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {offerScope === 'CATEGORY' && (
            <div>
              <label className="font-medium">Category *</label>
              <Select
                value={offerCategoryId}
                onChange={(e) => setOfferCategoryId(e.target.value)}
                required
              >
                <option value="">Select category...</option>
                {(categoriesQuery.data?.data ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {offerScope === 'PRODUCT' && (
            <div>
              <label className="font-medium">Product *</label>
              <Select
                value={offerProductId}
                onChange={(e) => setOfferProductId(e.target.value)}
                required
              >
                <option value="">Select product...</option>
                {(productsQuery.data?.data ?? []).map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} ({prod.sku})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-medium">Start Date *</label>
              <Input
                type="date"
                value={offerStartDate}
                onChange={(e) => setOfferStartDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="font-medium">End Date *</label>
              <Input
                type="date"
                value={offerEndDate}
                onChange={(e) => setOfferEndDate(e.target.value)}
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={saveOfferMut.isPending}>
            {saveOfferMut.isPending ? 'Saving...' : editingOffer ? 'Save Offer' : 'Create Offer'}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
