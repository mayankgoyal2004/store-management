import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Barcode,
  CheckCircle2,
  Grid,
  Keyboard,
  List,
  Loader2,
  Lock,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  Scale,
  Search,
  Tag,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import {
  ApiCustomer,
  ApiListResponse,
  ApiSale,
  ApiStoreProduct,
  ApiTenderMethod,
} from '@/types/api';
import { BarcodeScanInput } from '@/components/barcode/BarcodeScanInput';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { VegBadge } from '@/components/ui/veg-badge';
import { cn, formatDateTime, formatINR, formatPhoneMask, useDebouncedValue } from '@/lib/utils';

/** Tax-inclusive cart math aligned with backend POS allocation. */
function computePosTotals(
  cart: CartLine[],
  manualInvoiceDiscount: number,
  couponDiscount: number
) {
  const subtotal = cart.reduce((acc, l) => acc + l.unitPrice * l.quantity, 0);
  const itemDiscounts = cart.reduce((acc, l) => acc + l.discountAmount, 0);
  const netAfterItem = Math.max(0, subtotal - itemDiscounts);
  const couponPortion = Math.min(Math.max(0, couponDiscount), netAfterItem);
  const manualPortion = Math.min(
    Math.max(0, manualInvoiceDiscount),
    Math.max(0, netAfterItem - couponPortion)
  );
  const totalInvoiceDiscount = Number((couponPortion + manualPortion).toFixed(2));
  const payableTotal = Math.max(0, Number((netAfterItem - totalInvoiceDiscount).toFixed(2)));

  let remainingDisc = totalInvoiceDiscount;
  let taxIncluded = 0;
  cart.forEach((l, idx) => {
    const afterItem = l.unitPrice * l.quantity - l.discountAmount;
    let lineInv = 0;
    if (netAfterItem > 0 && totalInvoiceDiscount > 0) {
      if (idx === cart.length - 1) {
        lineInv = remainingDisc;
      } else {
        lineInv = Number(((totalInvoiceDiscount * afterItem) / netAfterItem).toFixed(2));
        remainingDisc = Number((remainingDisc - lineInv).toFixed(2));
      }
    }
    const lineTotal = Math.max(0, afterItem - lineInv);
    const rate = l.product.taxRate || 0;
    if (rate > 0) {
      taxIncluded += (lineTotal * rate) / (100 + rate);
    }
  });
  taxIncluded = Number(taxIncluded.toFixed(2));
  const half = Number((taxIncluded / 2).toFixed(2));

  return {
    subtotal: Number(subtotal.toFixed(2)),
    itemDiscounts: Number(itemDiscounts.toFixed(2)),
    couponPortion: Number(couponPortion.toFixed(2)),
    manualPortion: Number(manualPortion.toFixed(2)),
    totalInvoiceDiscount,
    payableTotal,
    taxIncluded,
    cgst: half,
    sgst: Number((taxIncluded - half).toFixed(2)),
  };
}

interface CartLine {
  product: ApiStoreProduct['product'];
  unitPrice: number;
  sellableQty: number;
  quantity: number;
  discountAmount: number;
}

interface HeldCart {
  id: string;
  heldAt: string;
  customerId: string;
  customer: ApiCustomer | null;
  lines: CartLine[];
  couponCode: string;
  invoiceDiscount: number;
}

type PaymentMode = ApiTenderMethod | 'SPLIT';

/** POS keyboard shortcuts — keep in sync with the F1 help dialog. */
const POS_SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'F1', action: 'Show this shortcuts list' },
  { keys: 'F2', action: 'Focus barcode / scanner input' },
  { keys: 'F3', action: 'Focus product search' },
  { keys: 'F4', action: 'Hold current bill' },
  { keys: 'F5', action: 'Open held bills' },
  { keys: 'F6', action: 'Focus promo / coupon code' },
  { keys: 'F7', action: 'Quick-add walk-in customer' },
  { keys: 'F8', action: 'Checkout / collect payment' },
  { keys: 'F9', action: 'Open cash register panel' },
  { keys: 'Esc', action: 'Close top dialog / cancel' },
  { keys: 'Ctrl + Delete', action: 'Clear entire cart' },
  { keys: '+ / =', action: 'Increase qty of last cart line' },
  { keys: '− / _', action: 'Decrease qty of last cart line' },
  { keys: 'Enter', action: 'Confirm scan / apply promo (in field)' },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<ApiListResponse<T>>
): Promise<ApiListResponse<T>> {
  const first = await fetchPage(1);
  const totalPages = first.pagination?.totalPages ?? 1;
  if (totalPages <= 1) return first;
  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => fetchPage(i + 2))
  );
  return {
    ...first,
    data: [...first.data, ...rest.flatMap((r) => r.data)],
  };
}

export function PosTerminalPage() {
  const queryClient = useQueryClient();
  const { authUser, accessibleStores, activeStoreId, setActiveStore, hasApiPermission } = useErpStore();

  const storeId =
    activeStoreId && activeStoreId !== 'ALL' ? activeStoreId : accessibleStores[0]?.id || '';
  const activeStore = accessibleStores.find((s) => s.id === storeId);

  const canManageRegister = hasApiPermission('POS_REGISTER:UPDATE', storeId);
  const canCreateRegister = hasApiPermission('POS_REGISTER:CREATE', storeId);
  const canCreateSale = hasApiPermission('SALE:CREATE', storeId);
  const canCreateCustomer = hasApiPermission('CUSTOMER:CREATE');
  const canReadCustomers = hasApiPermission('CUSTOMER:READ');

  const [barcodeScanLoading, setBarcodeScanLoading] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [selectedCat, setSelectedCat] = React.useState('ALL');
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [customerId, setCustomerId] = React.useState<string>('');
  const [selectedCustomer, setSelectedCustomer] = React.useState<ApiCustomer | null>(null);
  const [customerQuery, setCustomerQuery] = React.useState('');
  const [customerMenuOpen, setCustomerMenuOpen] = React.useState(false);
  const [invoiceDiscount, setInvoiceDiscount] = React.useState<number>(0);
  const [couponCode, setCouponCode] = React.useState('');
  const [appliedCoupon, setAppliedCoupon] = React.useState<{ code: string; discountAmount: number } | null>(
    null
  );
  const [heldOrders, setHeldOrders] = React.useState<HeldCart[]>([]);
  const [quickCustomerOpen, setQuickCustomerOpen] = React.useState(false);
  const [quickCustomerName, setQuickCustomerName] = React.useState('');
  const [quickCustomerPhone, setQuickCustomerPhone] = React.useState('');
  const [quickCustomerError, setQuickCustomerError] = React.useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);

  // Modals
  const [weightItem, setWeightItem] = React.useState<{
    product: ApiStoreProduct['product'];
    unitPrice: number;
    sellableQty: number;
  } | null>(null);
  const [weightValue, setWeightValue] = React.useState('1.0');
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [checkoutKey, setCheckoutKey] = React.useState<string>(() => crypto.randomUUID());
  const [heldOpen, setHeldOpen] = React.useState(false);
  const [registerModalOpen, setRegisterModalOpen] = React.useState(false);
  const [selectedRegisterId, setSelectedRegisterId] = React.useState<string>('');
  const [openingCash, setOpeningCash] = React.useState('10000');
  const [closingCash, setClosingCash] = React.useState('');
  const [closeNotes, setCloseNotes] = React.useState('');
  const [cashEventType, setCashEventType] = React.useState<'PAID_IN' | 'PAID_OUT' | 'SAFE_DROP'>('PAID_IN');
  const [cashEventAmt, setCashEventAmt] = React.useState('');
  const [cashEventReason, setCashEventReason] = React.useState('');
  const [receiptSale, setReceiptSale] = React.useState<ApiSale | null>(null);

  // Payment state
  const [payMethod, setPayMethod] = React.useState<PaymentMode>('CASH');
  const [cashReceived, setCashReceived] = React.useState('');
  const [payRef, setPayRef] = React.useState('');
  const [splitCash, setSplitCash] = React.useState('0');
  const [splitUpi, setSplitUpi] = React.useState('0');
  const [splitCard, setSplitCard] = React.useState('0');

  const barcodeRef = React.useRef<HTMLInputElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const couponRef = React.useRef<HTMLInputElement | null>(null);
  const customerPickerRef = React.useRef<HTMLDivElement | null>(null);
  const customerInputRef = React.useRef<HTMLInputElement | null>(null);
  const debouncedCustomerQuery = useDebouncedValue(customerQuery, 250);

  // Live queries
  const storeProductsQuery = useQuery({
    queryKey: ['pos-store-products', authUser?.id, storeId],
    queryFn: () =>
      fetchAllPages((page) =>
        erpApi.listStoreProducts(storeId, { availableOnly: 'true', page, limit: 100 })
      ),
    enabled: Boolean(authUser?.id && storeId),
  });

  const balancesQuery = useQuery({
    queryKey: ['pos-stock-balances', authUser?.id, storeId],
    queryFn: () =>
      fetchAllPages((page) => erpApi.listStockBalances({ storeId, page, limit: 100 })),
    enabled: Boolean(authUser?.id && storeId),
  });

  const categoriesQuery = useQuery({
    queryKey: ['pos-categories', authUser?.id],
    queryFn: () => erpApi.listCategories({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id),
  });

  const customersQuery = useQuery({
    queryKey: [
      'pos-customers',
      authUser?.id,
      debouncedCustomerQuery.trim() || 'RECENT',
    ],
    queryFn: () =>
      erpApi.listCustomers({
        isActive: 'true',
        sortBy: debouncedCustomerQuery.trim() ? 'name' : 'newest',
        search: debouncedCustomerQuery.trim() || undefined,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && canReadCustomers),
  });

  const registersQuery = useQuery({
    queryKey: ['pos-registers', authUser?.id, storeId, 'GROCERY'],
    queryFn: () => erpApi.listPosRegisters(storeId, 'GROCERY'),
    enabled: Boolean(authUser?.id && storeId && hasApiPermission('POS_REGISTER:READ', storeId)),
  });

  const registers = registersQuery.data?.data.registers ?? [];
  const openSessions = registersQuery.data?.data.openSessions ?? [];
  const openSession =
    openSessions.find((s) => s.registerId === selectedRegisterId) ?? null;
  const selectedRegister = registers.find((r) => r.id === selectedRegisterId) ?? null;

  React.useEffect(() => {
    if (registers.length === 0) return;
    if (selectedRegisterId && registers.some((r) => r.id === selectedRegisterId)) return;
    const preferred =
      registers.find((r) => openSessions.some((s) => s.registerId === r.id)) ||
      registers.find((r) => r.assignedToMe) ||
      registers[0];
    if (preferred) setSelectedRegisterId(preferred.id);
  }, [registers, selectedRegisterId, openSessions]);

  React.useEffect(() => {
    if (registerModalOpen && openSession) {
      setClosingCash(String(openSession.liveDrawerCash));
    }
  }, [registerModalOpen, openSession?.id, openSession?.liveDrawerCash]);

  const sellableMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const b of balancesQuery.data?.data ?? []) {
      map.set(b.productId, b.sellableQty);
    }
    return map;
  }, [balancesQuery.data]);

  const catalogItems = React.useMemo(() => {
    return (storeProductsQuery.data?.data ?? [])
      .filter((sp) => sp.isAvailable && sp.product.isActive)
      .map((sp) => ({
        sp,
        product: sp.product,
        unitPrice: sp.effectiveSellingPrice,
        sellableQty: sellableMap.get(sp.productId) ?? 0,
      }));
  }, [storeProductsQuery.data, sellableMap]);

  const addToCart = React.useCallback(
    (item: { product: ApiStoreProduct['product']; unitPrice: number; sellableQty: number }, qtyOverride?: number) => {
      if (item.sellableQty <= 0) {
        toast.error(`${item.product.name} is out of stock at ${activeStore?.code || 'this outlet'}.`);
        return;
      }
      if (item.product.isWeightBased && qtyOverride === undefined) {
        setWeightItem(item);
        setWeightValue('1.0');
        return;
      }
      const qtyToAdd = qtyOverride ?? 1;
      setCart((prev) => {
        const existing = prev.find((l) => l.product.id === item.product.id);
        if (existing) {
          const nextQty = Number((existing.quantity + qtyToAdd).toFixed(3));
          if (nextQty > item.sellableQty) {
            toast.error(`Only ${item.sellableQty} ${item.product.baseUnit} sellable.`);
            return prev;
          }
          return prev.map((l) =>
            l.product.id === item.product.id ? { ...l, quantity: nextQty, sellableQty: item.sellableQty } : l
          );
        }
        if (qtyToAdd > item.sellableQty) {
          toast.error(`Only ${item.sellableQty} ${item.product.baseUnit} sellable.`);
          return prev;
        }
        return [
          ...prev,
          {
            product: item.product,
            unitPrice: item.unitPrice,
            sellableQty: item.sellableQty,
            quantity: qtyToAdd,
            discountAmount: 0,
          },
        ];
      });
    },
    [activeStore?.code]
  );

  const handleBarcodeScan = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;

    const localMatch = catalogItems.find(
      (i) =>
        i.product.barcode === trimmed || i.product.sku.toLowerCase() === trimmed.toLowerCase()
    );
    if (localMatch) {
      addToCart(localMatch);
      return;
    }

    setBarcodeScanLoading(true);
    try {
      const res = await erpApi.getProductByBarcode(trimmed);
      const match = catalogItems.find((i) => i.product.id === res.data.id);
      if (match) {
        addToCart(match);
        return;
      }
      toast.error(
        `"${res.data.name}" is not available for sale at this outlet (inactive or not listed).`
      );
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : `No active product found for barcode / SKU "${trimmed}".`;
      toast.error(msg);
    } finally {
      setBarcodeScanLoading(false);
    }
  };

  const cartFingerprint = cart.map((l) => `${l.product.id}:${l.quantity}:${l.discountAmount}`).join('|');
  const totals = computePosTotals(cart, invoiceDiscount, appliedCoupon?.discountAmount ?? 0);
  const {
    subtotal,
    couponPortion,
    manualPortion,
    payableTotal,
    taxIncluded,
    cgst,
    sgst,
  } = totals;

  const filteredProducts = catalogItems.filter((i) => {
    const matchesCat = selectedCat === 'ALL' || i.product.categoryName === selectedCat;
    const q = search.toLowerCase();
    const matchesQ =
      !q ||
      i.product.name.toLowerCase().includes(q) ||
      i.product.sku.toLowerCase().includes(q) ||
      (i.product.barcode || '').toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  // Mutations
  const createDefaultTillMut = useMutation({
    mutationFn: () =>
      erpApi.createPosRegister(storeId, {
        code: 'TILL-01',
        name: 'Front Counter 1',
        registerKind: 'GROCERY',
      }),
    onSuccess: (res) => {
      toast.success('Billing counter TILL-01 created.');
      setSelectedRegisterId(res.data.id);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to create billing counter'),
  });

  const openSessionMut = useMutation({
    mutationFn: () => {
      const registerId = selectedRegisterId || registers[0]?.id;
      if (!registerId) throw new Error('Select a billing counter first');
      return erpApi.openRegisterSession(
        storeId,
        { registerId: Number(registerId), openingFloat: Number(openingCash) || 0 },
        crypto.randomUUID()
      );
    },
    onSuccess: () => {
      toast.success('Register session opened.');
      setRegisterModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to open register'),
  });

  const closeSessionMut = useMutation({
    mutationFn: () =>
      erpApi.closeRegisterSession(
        storeId,
        openSession!.id,
        {
          actualClosingCash:
            closingCash.trim() === '' ? openSession!.liveDrawerCash : Number(closingCash),
          closeNotes: closeNotes.trim() || null,
        },
        crypto.randomUUID()
      ),
    onSuccess: (res) => {
      const v = res.data.varianceAmount ?? 0;
      toast.success(`Register closed. Variance: ${formatINR(v)}`);
      setClosingCash('');
      setCloseNotes('');
      setRegisterModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to close register'),
  });

  const cashEventMut = useMutation({
    mutationFn: () =>
      erpApi.postCashDrawerEvent(
        storeId,
        openSession!.id,
        {
          eventType: cashEventType,
          amount: Number(cashEventAmt) || 0,
          reason: cashEventReason.trim(),
        },
        crypto.randomUUID()
      ),
    onSuccess: () => {
      toast.success('Drawer cash event recorded.');
      setCashEventAmt('');
      setCashEventReason('');
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Cash event failed'),
  });

  const couponMut = useMutation({
    mutationFn: (vars: { code: string; silent?: boolean }) =>
      erpApi.validatePosCoupon(storeId, {
        couponCode: vars.code.trim().toUpperCase(),
        items: cart.map((l) => ({ productId: Number(l.product.id), quantity: l.quantity })),
      }),
    onSuccess: (res, vars) => {
      setAppliedCoupon({ code: res.data.code, discountAmount: res.data.discountAmount });
      setCouponCode(res.data.code);
      if (!vars.silent) {
        toast.success(`Applied ${res.data.code}: -${formatINR(res.data.discountAmount)}`);
      }
    },
    onError: (err, vars) => {
      setAppliedCoupon(null);
      if (!vars.silent) {
        toast.error(err instanceof ApiError ? err.message : 'Invalid coupon code');
      } else {
        toast.error(
          err instanceof ApiError
            ? `Promo removed: ${err.message}`
            : 'Promo removed — cart no longer qualifies'
        );
      }
    },
  });

  // Re-validate / clear promo when cart contents change after a coupon was applied.
  React.useEffect(() => {
    if (!appliedCoupon?.code || cart.length === 0) {
      if (cart.length === 0 && appliedCoupon) setAppliedCoupon(null);
      return;
    }
    const code = appliedCoupon.code;
    const timer = window.setTimeout(() => {
      couponMut.mutate({ code, silent: true });
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when cart fingerprint changes
  }, [cartFingerprint]);

  const selectCustomer = React.useCallback((customer: ApiCustomer | null) => {
    setCustomerId(customer?.id ?? '');
    setSelectedCustomer(customer);
    setCustomerQuery('');
    setCustomerMenuOpen(false);
  }, []);

  const createCustomerMut = useMutation({
    mutationFn: () =>
      erpApi.createCustomer({
        name: quickCustomerName.trim(),
        phone: quickCustomerPhone.trim(),
      }),
    onSuccess: (res) => {
      selectCustomer(res.data);
      setQuickCustomerOpen(false);
      setQuickCustomerName('');
      setQuickCustomerPhone('');
      setQuickCustomerError(null);
      toast.success(`Customer ${res.data.name} added to this bill`);
      void queryClient.invalidateQueries({ queryKey: ['pos-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to create customer';
      setQuickCustomerError(msg);
      toast.error(msg);
    },
  });

  const checkoutMut = useMutation({
    mutationFn: () => {
      const payments: Array<{ method: ApiTenderMethod; amount: number; referenceNo?: string | null }> =
        payMethod === 'SPLIT'
          ? [
              ...(Number(splitCash) > 0 ? [{ method: 'CASH' as const, amount: Number(splitCash) }] : []),
              ...(Number(splitUpi) > 0
                ? [{ method: 'UPI' as const, amount: Number(splitUpi), referenceNo: payRef.trim() || null }]
                : []),
              ...(Number(splitCard) > 0
                ? [{ method: 'CARD' as const, amount: Number(splitCard), referenceNo: payRef.trim() || null }]
                : []),
            ]
          : [
              {
                method: payMethod,
                amount: payMethod === 'CASH' ? Number(cashReceived) || payableTotal : payableTotal,
                referenceNo: payMethod !== 'CASH' ? payRef.trim() || null : null,
              },
            ];

      return erpApi.createPosSale(
        storeId,
        {
          registerSessionId: Number(openSession!.id),
          customerId: customerId ? Number(customerId) : null,
          couponCode: appliedCoupon?.code || null,
          invoiceDiscount,
          items: cart.map((l) => ({
            productId: Number(l.product.id),
            quantity: l.quantity,
            discountAmount: l.discountAmount,
          })),
          payments,
        },
        checkoutKey
      );
    },
    onSuccess: (res) => {
      setReceiptSale(res.data);
      setCart([]);
      setInvoiceDiscount(0);
      setCouponCode('');
      setAppliedCoupon(null);
      selectCustomer(null);
      setPayRef('');
      setCheckoutOpen(false);
      toast.success(`Invoice ${res.data.documentNo} completed!`);
      void queryClient.invalidateQueries({ queryKey: ['pos-stock-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Checkout failed — you can safely retry with the same key.');
    },
  });

  const holdCurrentBill = React.useCallback(() => {
    if (cart.length === 0) return;
    setHeldOrders((prev) => [
      {
        id: crypto.randomUUID(),
        heldAt: new Date().toISOString(),
        customerId,
        customer: selectedCustomer,
        lines: cart,
        couponCode: appliedCoupon?.code || '',
        invoiceDiscount,
      },
      ...prev,
    ]);
    setCart([]);
    setAppliedCoupon(null);
    setCouponCode('');
    setInvoiceDiscount(0);
    selectCustomer(null);
    toast.info('Order placed on hold.');
  }, [appliedCoupon, cart, customerId, invoiceDiscount, selectCustomer, selectedCustomer]);

  const openCheckout = React.useCallback(() => {
    if (cart.length === 0) return;
    if (!openSession) {
      toast.error('Please open a Cash Register session first.');
      setRegisterModalOpen(true);
      return;
    }
    if (!canCreateSale) {
      toast.error('You do not have permission to create sales.');
      return;
    }
    setCheckoutKey(crypto.randomUUID());
    setCashReceived(String(payableTotal));
    setCheckoutOpen(true);
  }, [cart.length, openSession, canCreateSale, payableTotal]);

  const adjustLastCartQty = React.useCallback((delta: number) => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const step = last.product.isWeightBased ? 0.5 : 1;
      const nextQty = Number((last.quantity + delta * step).toFixed(3));
      if (nextQty <= 0) return prev.slice(0, -1);
      if (nextQty > last.sellableQty) {
        toast.error(`Only ${last.sellableQty} ${last.product.baseUnit} available.`);
        return prev;
      }
      return prev.map((line, idx) =>
        idx === prev.length - 1 ? { ...line, quantity: nextQty } : line
      );
    });
  }, []);

  const customerResults = customersQuery.data?.data ?? [];
  const customerDisplay =
    selectedCustomer != null
      ? `${selectedCustomer.name} (${selectedCustomer.phone})${
          selectedCustomer.membershipTier ? ` · ${selectedCustomer.membershipTier}` : ''
        }`
      : 'Walk-in Customer';

  React.useEffect(() => {
    if (!customerId || selectedCustomer?.id === customerId) return;
    const match = customerResults.find((c) => c.id === customerId);
    if (match) setSelectedCustomer(match);
  }, [customerId, customerResults, selectedCustomer?.id]);

  React.useEffect(() => {
    if (!customerMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!customerPickerRef.current?.contains(event.target as Node)) {
        setCustomerMenuOpen(false);
        setCustomerQuery('');
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [customerMenuOpen]);

  const anyBlockingModal =
    shortcutsOpen ||
    Boolean(weightItem) ||
    checkoutOpen ||
    quickCustomerOpen ||
    heldOpen ||
    registerModalOpen ||
    Boolean(receiptSale);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key;

      if (key === 'F1' || (key === '?' && e.shiftKey && !isTypingTarget(e.target))) {
        e.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }

      if (key === 'Escape') {
        if (customerMenuOpen) {
          e.preventDefault();
          setCustomerMenuOpen(false);
          setCustomerQuery('');
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (weightItem) {
          e.preventDefault();
          setWeightItem(null);
          return;
        }
        if (checkoutOpen) {
          e.preventDefault();
          setCheckoutOpen(false);
          return;
        }
        if (quickCustomerOpen) {
          e.preventDefault();
          setQuickCustomerOpen(false);
          return;
        }
        if (heldOpen) {
          e.preventDefault();
          setHeldOpen(false);
          return;
        }
        if (registerModalOpen) {
          e.preventDefault();
          setRegisterModalOpen(false);
          return;
        }
        if (receiptSale) {
          e.preventDefault();
          setReceiptSale(null);
          return;
        }
        return;
      }

      // Function keys work even from inputs (cashier flow).
      if (key === 'F2') {
        e.preventDefault();
        if (!anyBlockingModal) barcodeRef.current?.focus();
        return;
      }
      if (key === 'F3') {
        e.preventDefault();
        if (!anyBlockingModal) searchRef.current?.focus();
        return;
      }
      if (key === 'F4') {
        e.preventDefault();
        if (!anyBlockingModal && cart.length > 0) holdCurrentBill();
        return;
      }
      if (key === 'F5') {
        e.preventDefault();
        if (!anyBlockingModal) setHeldOpen(true);
        return;
      }
      if (key === 'F6') {
        e.preventDefault();
        if (!anyBlockingModal) couponRef.current?.focus();
        return;
      }
      if (key === 'F7') {
        e.preventDefault();
        if (!anyBlockingModal && canCreateCustomer) {
          setQuickCustomerError(null);
          setQuickCustomerOpen(true);
        }
        return;
      }
      if (key === 'F8') {
        e.preventDefault();
        if (!anyBlockingModal) openCheckout();
        return;
      }
      if (key === 'F9') {
        e.preventDefault();
        if (!anyBlockingModal) setRegisterModalOpen(true);
        return;
      }

      if (anyBlockingModal || isTypingTarget(e.target)) return;

      if ((key === 'Delete' || key === 'Backspace') && e.ctrlKey) {
        e.preventDefault();
        if (cart.length === 0) return;
        setCart([]);
        setAppliedCoupon(null);
        setCouponCode('');
        setInvoiceDiscount(0);
        toast.info('Cart cleared.');
        return;
      }

      if (key === '+' || key === '=') {
        e.preventDefault();
        adjustLastCartQty(1);
        return;
      }
      if (key === '-' || key === '_') {
        e.preventDefault();
        adjustLastCartQty(-1);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    anyBlockingModal,
    adjustLastCartQty,
    canCreateCustomer,
    cart.length,
    checkoutOpen,
    heldOpen,
    holdCurrentBill,
    openCheckout,
    customerMenuOpen,
    quickCustomerOpen,
    receiptSale,
    registerModalOpen,
    shortcutsOpen,
    weightItem,
  ]);

  if (!storeId) {
    return (
      <div className="flex h-screen items-center justify-center p-6 text-xs text-muted-foreground">
        No authorized outlets assigned to this account.
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Top POS Bar */}
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2 no-print">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Exit POS
          </Link>
          {accessibleStores.length > 1 ? (
            <Select
              value={storeId}
              onChange={(e) => {
                setActiveStore(e.target.value);
                setCart([]);
                setAppliedCoupon(null);
              }}
              className="h-8 w-56 text-xs font-semibold"
            >
              {accessibleStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          ) : (
            <div className="text-xs font-semibold">{activeStore?.name}</div>
          )}
          {registers.length > 0 && (
            <Select
              value={selectedRegisterId}
              onChange={(e) => {
                setSelectedRegisterId(e.target.value);
                setCart([]);
                setAppliedCoupon(null);
              }}
              className="h-8 w-52 text-xs font-semibold"
            >
              {registers.map((r) => {
                const isOpen = openSessions.some((s) => s.registerId === r.id);
                return (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                    {isOpen ? ' · Open' : ''}
                  </option>
                );
              })}
            </Select>
          )}
          <Badge tone={openSession ? 'emerald' : 'red'}>
            {openSession
              ? `${openSession.register?.code || selectedRegister?.code || 'TILL'} Open · ${formatINR(openSession.liveDrawerCash)}`
              : selectedRegister
                ? `${selectedRegister.code} Closed`
                : 'Register Closed'}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden lg:inline text-[11px] text-muted-foreground">
            <kbd className="rounded border px-1">F2</kbd> Scan ·{' '}
            <kbd className="rounded border px-1">F4</kbd> Hold ·{' '}
            <kbd className="rounded border px-1">F8</kbd> Pay ·{' '}
            <kbd className="rounded border px-1">F1</kbd> All
          </span>
          <Button
            variant="outline"
            size="sm"
            title="Keyboard shortcuts (F1)"
            onClick={() => setShortcutsOpen(true)}
          >
            <Keyboard className="h-3.5 w-3.5" /> Shortcuts
          </Button>
          <Button variant="outline" size="sm" onClick={() => setHeldOpen(true)}>
            <PlayCircle className="h-3.5 w-3.5" /> Held ({heldOrders.length})
          </Button>
          <Button variant="outline" size="sm" onClick={() => setRegisterModalOpen(true)}>
            {openSession ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />} Cash Register
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden no-print">
        {/* Left: Product Catalog */}
        <div className="flex flex-1 flex-col overflow-hidden border-r border-border p-3 gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <BarcodeScanInput
              inputRef={barcodeRef}
              loading={barcodeScanLoading}
              autoFocus
              placeholder="Scan EAN barcode or SKU & press Enter (F2)…"
              onScan={(code) => handleBarcodeScan(code)}
            />
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products… (F3)"
                className="pl-8"
              />
            </div>
            <div className="flex rounded-md border border-border">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-2 ${viewMode === 'grid' ? 'bg-muted' : ''}`}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-2 ${viewMode === 'list' ? 'bg-muted' : ''}`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCat('ALL')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                selectedCat === 'ALL' ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'
              }`}
            >
              All ({catalogItems.length})
            </button>
            {(categoriesQuery.data?.data ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCat(c.name)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                  selectedCat === c.name ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto">
            {storeProductsQuery.isLoading || balancesQuery.isLoading ? (
              <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Loading outlet catalog &amp; live stock...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
                No available products at this outlet. Enable products under Stores → Details &amp; Products.
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((item) => {
                  const { product: p, unitPrice, sellableQty } = item;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => addToCart(item)}
                      disabled={sellableQty <= 0}
                      className="flex flex-col justify-between rounded-lg border border-border bg-card p-3 text-left transition hover:border-emerald-500 disabled:opacity-50"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-mono text-muted-foreground">{p.sku}</span>
                          {p.isWeightBased && (
                            <Badge tone="blue" className="text-[10px]">
                              <Scale className="h-2.5 w-2.5 mr-0.5" />
                              {p.baseUnit}
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1.5">
                          <div className="text-xs font-semibold line-clamp-2">{p.name}</div>
                          {p.catalogKind === 'CAFE' && <VegBadge isVeg={p.isVeg !== false} />}
                        </div>
                      </div>
                      <div className="mt-3 flex items-end justify-between">
                        <div>
                          <div className="text-sm font-bold text-emerald-600">{formatINR(unitPrice)}</div>
                          {p.mrp && p.mrp > unitPrice && (
                            <div className="text-[10px] text-muted-foreground line-through">
                              {formatINR(p.mrp)}
                            </div>
                          )}
                        </div>
                        <Badge tone={sellableQty <= 0 ? 'red' : sellableQty <= 15 ? 'amber' : 'slate'}>
                          {sellableQty} {p.baseUnit}
                        </Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-card">
                {filteredProducts.map((item) => {
                  const { product: p, unitPrice, sellableQty } = item;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => addToCart(item)}
                      disabled={sellableQty <= 0}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-muted/50 disabled:opacity-50"
                    >
                      <div>
                        <span className="font-medium">{p.name}</span>{' '}
                        <span className="text-muted-foreground font-mono">({p.sku})</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-muted-foreground">
                          {sellableQty} {p.baseUnit}
                        </span>
                        <span className="font-bold text-emerald-600">{formatINR(unitPrice)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Cart & Billing */}
        <div className="flex w-full max-w-[400px] flex-col bg-card">
          <div
            className={cn(
              'relative border-b border-border p-3 space-y-2',
              customerMenuOpen && 'z-30',
            )}
          >
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-muted-foreground shrink-0" />
              <div ref={customerPickerRef} className="relative z-10 min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={customerInputRef}
                  value={customerMenuOpen ? customerQuery : customerDisplay}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    setCustomerMenuOpen(true);
                  }}
                  onFocus={() => {
                    setCustomerMenuOpen(true);
                    setCustomerQuery('');
                  }}
                  placeholder="Search name / phone…"
                  className="pl-7 pr-7 text-xs"
                  disabled={!canReadCustomers && !customerId}
                  aria-expanded={customerMenuOpen}
                  aria-autocomplete="list"
                  autoComplete="off"
                />
                {(customerId || customerMenuOpen) && (
                  <button
                    type="button"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                    title={customerId ? 'Clear to walk-in' : 'Close'}
                    onClick={() => {
                      if (customerId) selectCustomer(null);
                      else {
                        setCustomerMenuOpen(false);
                        setCustomerQuery('');
                      }
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
                {customerMenuOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-56 overflow-auto rounded-md border border-border bg-background shadow-lg">
                    <button
                      type="button"
                      className={cn(
                        'flex w-full items-center bg-background px-2.5 py-2 text-left text-xs hover:bg-muted',
                        !customerId && 'bg-muted font-medium',
                      )}
                      onClick={() => selectCustomer(null)}
                    >
                      Walk-in Customer
                    </button>
                    {customersQuery.isFetching && (
                      <div className="flex items-center gap-2 bg-background px-2.5 py-2 text-[11px] text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" /> Searching…
                      </div>
                    )}
                    {!customersQuery.isFetching && customerResults.length === 0 && (
                      <div className="bg-background px-2.5 py-2 text-[11px] text-muted-foreground">
                        {debouncedCustomerQuery.trim()
                          ? 'No customer matched name or phone.'
                          : 'No recent customers.'}
                      </div>
                    )}
                    {customerResults.map((c) => (
                      <button
                        type="button"
                        key={c.id}
                        className={cn(
                          'flex w-full flex-col items-start gap-0.5 bg-background px-2.5 py-2 text-left text-xs hover:bg-muted',
                          customerId === c.id && 'bg-muted',
                        )}
                        onClick={() => selectCustomer(c)}
                      >
                        <span className="font-medium text-foreground">{c.name}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {c.phone}
                          {c.membershipTier ? ` · ${c.membershipTier}` : ''}
                          {c.code ? ` · ${c.code}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {canCreateCustomer && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title="Add walk-in customer"
                  onClick={() => {
                    setQuickCustomerError(null);
                    setQuickCustomerOpen(true);
                  }}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                ref={couponRef}
                value={couponCode}
                onChange={(e) => {
                  setCouponCode(e.target.value.toUpperCase());
                  if (appliedCoupon) setAppliedCoupon(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (cart.length && couponCode.trim()) {
                      couponMut.mutate({ code: couponCode });
                    }
                  }
                }}
                placeholder="Promo code (F6) e.g. FRESH10"
                className="text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={cart.length === 0 || !couponCode.trim() || couponMut.isPending}
                onClick={() => couponMut.mutate({ code: couponCode })}
              >
                {couponMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Tag className="h-3.5 w-3.5" />
                )}{' '}
                Apply
              </Button>
            </div>
            {appliedCoupon && (
              <div className="flex items-center justify-between rounded bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                <span>
                  Coupon <strong>{appliedCoupon.code}</strong> (-
                  {formatINR(appliedCoupon.discountAmount)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null);
                    setCouponCode('');
                  }}
                  className="underline"
                >
                  Remove
                </button>
              </div>
            )}
            {!appliedCoupon && (
              <p className="text-[10px] text-muted-foreground leading-snug">
                Demo promos: <span className="font-mono">FRESH10</span> (10%, min ₹500),{' '}
                <span className="font-mono">DAIRY50</span> (₹50 dairy, min ₹400 at flagship).
              </p>
            )}
          </div>

          <div className="relative z-0 flex-1 overflow-y-auto divide-y divide-border p-3">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted-foreground">
                <Barcode className="h-8 w-8 mb-2 opacity-40" />
                <p>Cart is empty</p>
                <p className="text-[11px]">Scan a barcode or click any grocery item to begin billing.</p>
              </div>
            ) : (
              cart.map((l) => (
                <div key={l.product.id} className="py-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium">{l.product.name}</div>
                    <button
                      type="button"
                      onClick={() => setCart((p) => p.filter((x) => x.product.id !== l.product.id))}
                      className="text-muted-foreground hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((p) =>
                            p
                              .map((x) =>
                                x.product.id === l.product.id
                                  ? { ...x, quantity: Number((x.quantity - (l.product.isWeightBased ? 0.5 : 1)).toFixed(3)) }
                                  : x
                              )
                              .filter((x) => x.quantity > 0)
                          )
                        }
                        className="rounded border border-border p-1 hover:bg-muted"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-16 text-center font-mono">
                        {l.quantity} {l.product.baseUnit}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart({ product: l.product, unitPrice: l.unitPrice, sellableQty: l.sellableQty }, l.product.isWeightBased ? 0.5 : 1)}
                        className="rounded border border-border p-1 hover:bg-muted"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">{formatINR(l.unitPrice * l.quantity)}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {formatINR(l.unitPrice)} / {l.product.baseUnit}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-border p-3 space-y-2 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal (tax-inclusive)</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            {couponPortion > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Promo ({appliedCoupon?.code})</span>
                <span>-{formatINR(couponPortion)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Extra Discount (₹)</span>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={invoiceDiscount}
                onChange={(e) => setInvoiceDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-24 text-right text-xs"
              />
            </div>
            {manualPortion > 0 && manualPortion !== invoiceDiscount && (
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>Applied extra discount</span>
                <span>-{formatINR(manualPortion)}</span>
              </div>
            )}
            <div className="rounded-md bg-muted/40 px-2 py-1.5 space-y-1">
              <div className="flex justify-between text-muted-foreground">
                <span>Included GST (CGST + SGST)</span>
                <span>{formatINR(taxIncluded)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>CGST</span>
                <span>{formatINR(cgst)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>SGST</span>
                <span>{formatINR(sgst)}</span>
              </div>
              <p className="text-[10px] text-muted-foreground leading-snug pt-0.5">
                Selling prices already include GST — tax is extracted, not added on top.
              </p>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
              <span>Payable Total</span>
              <span className="text-emerald-600">{formatINR(payableTotal)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button variant="outline" disabled={cart.length === 0} onClick={holdCurrentBill}>
                <PauseCircle className="h-4 w-4" /> Hold (F4)
              </Button>
              <Button disabled={cart.length === 0 || !canCreateSale} onClick={openCheckout}>
                <Wallet className="h-4 w-4" /> Checkout (F8)
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Weight Entry Modal */}
      <Dialog
        open={Boolean(weightItem)}
        onClose={() => setWeightItem(null)}
        title={`Enter Weight (${weightItem?.product.baseUnit || 'kg'})`}
      >
        {weightItem && (
          <div className="space-y-3 text-xs">
            <div className="font-medium">
              {weightItem.product.name} — {formatINR(weightItem.unitPrice)} / {weightItem.product.baseUnit}
            </div>
            <div className="flex gap-1.5">
              {['0.25', '0.5', '1', '2', '5'].map((preset) => (
                <Button key={preset} variant="outline" size="sm" onClick={() => setWeightValue(preset)}>
                  {preset} {weightItem.product.baseUnit}
                </Button>
              ))}
            </div>
            <Input
              type="number"
              step="0.05"
              value={weightValue}
              onChange={(e) => setWeightValue(e.target.value)}
            />
            <Button
              className="w-full"
              onClick={() => {
                const q = Number(weightValue);
                if (!q || q <= 0) return;
                addToCart(weightItem, q);
                setWeightItem(null);
              }}
            >
              Add {weightValue} {weightItem.product.baseUnit} (
              {formatINR((Number(weightValue) || 0) * weightItem.unitPrice)})
            </Button>
          </div>
        )}
      </Dialog>

      {/* Checkout Modal */}
      <Dialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title={`Collect Payment — ${formatINR(payableTotal)}`}
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-1.5">
            {(['CASH', 'UPI', 'CARD', 'SPLIT'] as PaymentMode[]).map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setPayMethod(m)}
                className={`rounded-md border py-2 font-semibold ${
                  payMethod === m
                    ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'border-border'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {payMethod === 'CASH' && (
            <div className="space-y-1.5">
              <label className="font-medium">Cash Tendered (₹)</label>
              <Input type="number" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} />
              <div className="flex justify-between text-emerald-600 font-semibold">
                <span>Change to Return:</span>
                <span>{formatINR(Math.max(0, (Number(cashReceived) || 0) - payableTotal))}</span>
              </div>
            </div>
          )}
          {(payMethod === 'UPI' || payMethod === 'CARD') && (
            <div>
              <label className="font-medium">{payMethod} Reference / Auth Code (Optional)</label>
              <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UTR / Auth Ref" />
            </div>
          )}
          {payMethod === 'SPLIT' && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-medium">Cash</label>
                <Input type="number" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
              </div>
              <div>
                <label className="font-medium">UPI</label>
                <Input type="number" value={splitUpi} onChange={(e) => setSplitUpi(e.target.value)} />
              </div>
              <div>
                <label className="font-medium">Card</label>
                <Input type="number" value={splitCard} onChange={(e) => setSplitCard(e.target.value)} />
              </div>
            </div>
          )}
          <Button
            className="w-full"
            disabled={checkoutMut.isPending}
            onClick={() => checkoutMut.mutate()}
          >
            {checkoutMut.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Completing Sale...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" /> Complete Sale &amp; Print Receipt
              </>
            )}
          </Button>
        </div>
      </Dialog>

      {/* Held Orders Modal */}
      <Dialog open={heldOpen} onClose={() => setHeldOpen(false)} title="Held / Parked Orders">
        <div className="space-y-2 text-xs">
          {heldOrders.length === 0 ? (
            <p className="text-muted-foreground">No held orders in queue.</p>
          ) : (
            heldOrders.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-md border border-border p-2.5">
                <div>
                  <div className="font-semibold">{h.lines.length} items parked</div>
                  <div className="text-[11px] text-muted-foreground">{formatDateTime(h.heldAt)}</div>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setCart(h.lines);
                    setCustomerId(h.customerId);
                    setSelectedCustomer(h.customer);
                    setCustomerQuery('');
                    setCustomerMenuOpen(false);
                    setInvoiceDiscount(h.invoiceDiscount);
                    setCouponCode(h.couponCode);
                    setHeldOrders((prev) => prev.filter((x) => x.id !== h.id));
                    setHeldOpen(false);
                    toast.success('Held order resumed.');
                  }}
                >
                  Resume
                </Button>
              </div>
            ))
          )}
        </div>
      </Dialog>

      {/* Cash Register Modal */}
      <Dialog open={registerModalOpen} onClose={() => setRegisterModalOpen(false)} title="Cash Register Management">
        <div className="mb-3 space-y-1 text-xs">
          <label className="font-medium">Billing counter</label>
          {registersQuery.isLoading ? (
            <div className="rounded-md border border-border px-2.5 py-2 text-muted-foreground">
              <Loader2 className="inline h-3.5 w-3.5 animate-spin mr-1.5" />
              Loading counters…
            </div>
          ) : registers.length === 0 ? (
            <div className="rounded-md bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-400 space-y-2">
              <p>No billing counters for this outlet yet.</p>
              {canCreateRegister ? (
                <Button
                  size="sm"
                  disabled={createDefaultTillMut.isPending}
                  onClick={() => createDefaultTillMut.mutate()}
                >
                  {createDefaultTillMut.isPending ? 'Creating…' : 'Create TILL-01'}
                </Button>
              ) : (
                <p className="text-[11px]">Ask a store manager to add a counter under Billing Counters.</p>
              )}
            </div>
          ) : (
            <Select
              value={selectedRegisterId || registers[0]?.id || ''}
              onChange={(e) => setSelectedRegisterId(e.target.value)}
            >
              {registers.map((r) => {
                const isOpen = openSessions.some((s) => s.registerId === r.id);
                const assignees =
                  r.assignments?.length
                    ? ` · ${r.assignments.map((a) => a.adminName.split(' ')[0]).join(', ')}`
                    : '';
                return (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                    {isOpen ? ' (Open)' : ' (Closed)'}
                    {assignees}
                  </option>
                );
              })}
            </Select>
          )}
        </div>
        {openSession ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-md bg-muted/50 p-3 space-y-1">
              <div className="flex justify-between">
                <span>Register</span>
                <span className="font-mono font-semibold">{openSession.register?.code}</span>
              </div>
              <div className="flex justify-between">
                <span>Opening Float</span>
                <span className="font-semibold">{formatINR(openSession.openingFloat)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cash Sales</span>
                <span className="font-semibold text-emerald-600">+{formatINR(openSession.cashSalesTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cash Refunds</span>
                <span className="font-semibold text-red-600">-{formatINR(openSession.cashRefundsTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Paid In / Out</span>
                <span className="font-semibold">
                  +{formatINR(openSession.paidInTotal)} / -{formatINR(openSession.paidOutTotal)}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-1 font-bold">
                <span>Expected Drawer Cash</span>
                <span>{formatINR(openSession.liveDrawerCash)}</span>
              </div>
            </div>

            {canManageRegister && (
              <>
                <div className="rounded-md border border-border p-2.5 space-y-2">
                  <div className="font-medium">Drawer Cash Event (Paid In / Paid Out / Safe Drop)</div>
                  <div className="grid grid-cols-3 gap-2">
                    <Select value={cashEventType} onChange={(e) => setCashEventType(e.target.value as any)}>
                      <option value="PAID_IN">Paid In</option>
                      <option value="PAID_OUT">Paid Out</option>
                      <option value="SAFE_DROP">Safe Drop</option>
                    </Select>
                    <Input
                      type="number"
                      placeholder="Amount"
                      value={cashEventAmt}
                      onChange={(e) => setCashEventAmt(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={cashEventMut.isPending || !cashEventAmt || !cashEventReason.trim()}
                      onClick={() => cashEventMut.mutate()}
                    >
                      Post
                    </Button>
                  </div>
                  <Input
                    placeholder="Reason (required)"
                    value={cashEventReason}
                    onChange={(e) => setCashEventReason(e.target.value)}
                  />
                </div>

                <div className="space-y-2 border-t border-border pt-2">
                  <label className="font-medium">Close Register — Counted Cash (₹)</label>
                  <Input
                    type="number"
                    value={closingCash}
                    onChange={(e) => setClosingCash(e.target.value)}
                    placeholder={String(openSession.liveDrawerCash)}
                  />
                  <Input
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Close notes (required if variance != 0)"
                  />
                  <Button
                    variant="destructive"
                    className="w-full"
                    disabled={closeSessionMut.isPending}
                    onClick={() => closeSessionMut.mutate()}
                  >
                    {closeSessionMut.isPending ? 'Closing...' : 'Close Cash Register'}
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            {selectedRegister?.assignments && selectedRegister.assignments.length > 0 && (
              <div className="rounded-md border border-border bg-muted/30 p-2.5 space-y-1">
                <div className="font-medium">Assigned cashiers</div>
                {selectedRegister.assignments.map((a) => (
                  <div key={a.adminId} className="flex justify-between text-muted-foreground">
                    <span>
                      {a.adminName}
                      {a.isPrimary ? ' (primary)' : ''}
                      {a.designation ? ` · ${a.designation}` : ''}
                    </span>
                    <span className="font-mono text-[10px]">{a.employeeCode || a.adminEmail}</span>
                  </div>
                ))}
              </div>
            )}
            <div>
              <label className="font-medium">Opening Cash Float (₹)</label>
              <Input type="number" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
            </div>
            <Button
              className="w-full"
              disabled={
                !canManageRegister ||
                !(selectedRegisterId || registers[0]?.id) ||
                openSessionMut.isPending
              }
              onClick={() => openSessionMut.mutate()}
            >
              {openSessionMut.isPending ? 'Opening...' : 'Open Cash Register'}
            </Button>
          </div>
        )}
      </Dialog>

      {/* Keyboard shortcuts help */}
      <Dialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="POS keyboard shortcuts">
        <div className="space-y-3 text-xs">
          <p className="text-muted-foreground">
            Use these keys for faster billing. Function keys work even while a scan/search field is focused.
          </p>
          <div className="rounded-md border border-border divide-y divide-border overflow-hidden">
            {POS_SHORTCUTS.map((row) => (
              <div key={row.keys} className="flex items-center justify-between gap-3 px-3 py-2 bg-card">
                <kbd className="shrink-0 rounded border border-border bg-muted/50 px-2 py-0.5 font-mono text-[11px]">
                  {row.keys}
                </kbd>
                <span className="flex-1 text-right text-foreground">{row.action}</span>
              </div>
            ))}
          </div>
          <Button className="w-full" variant="outline" onClick={() => setShortcutsOpen(false)}>
            Close (Esc)
          </Button>
        </div>
      </Dialog>

      {/* Quick add walk-in customer */}
      <Dialog
        open={quickCustomerOpen}
        onClose={() => {
          if (createCustomerMut.isPending) return;
          setQuickCustomerOpen(false);
        }}
        title="Add customer"
      >
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            setQuickCustomerError(null);
            if (quickCustomerName.trim().length < 2) {
              setQuickCustomerError('Enter customer name (min 2 characters)');
              return;
            }
            if (!/^\d{3}-\d{3}-\d{4}$/.test(quickCustomerPhone.trim())) {
              setQuickCustomerError('Enter phone as 222-222-2222');
              return;
            }
            createCustomerMut.mutate();
          }}
        >
          {quickCustomerError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-destructive">
              {quickCustomerError}
            </div>
          )}
          <div>
            <label className="font-medium">Name *</label>
            <Input
              autoFocus
              value={quickCustomerName}
              onChange={(e) => setQuickCustomerName(e.target.value)}
              placeholder="Walk-in customer name"
              disabled={createCustomerMut.isPending}
            />
          </div>
          <div>
            <label className="font-medium">Phone *</label>
            <Input
              value={quickCustomerPhone}
              onChange={(e) => setQuickCustomerPhone(formatPhoneMask(e.target.value))}
              placeholder="222-222-2222"
              inputMode="numeric"
              disabled={createCustomerMut.isPending}
            />
          </div>
          <Button type="submit" className="w-full" disabled={createCustomerMut.isPending}>
            {createCustomerMut.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
              </>
            ) : (
              <>
                <UserPlus className="h-3.5 w-3.5" /> Save &amp; attach to bill
              </>
            )}
          </Button>
        </form>
      </Dialog>

      {/* Thermal Receipt Preview & Print */}
      <Dialog
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        title={`Tax Invoice — ${receiptSale?.documentNo || ''}`}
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
                Inv: {receiptSale.documentNo} · {formatDateTime(receiptSale.occurredAt)}
              </div>
              <div className="text-[11px]">Cashier: {receiptSale.cashierNameSnapshot}</div>
              {receiptSale.customer && (
                <div className="text-[11px]">
                  Customer: {receiptSale.customer.name} ({receiptSale.customer.phone})
                </div>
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
                <span>Subtotal (incl. GST)</span>
                <span>{formatINR(receiptSale.subtotal)}</span>
              </div>
              {receiptSale.invoiceDiscount > 0 && (
                <div className="flex justify-between">
                  <span>Discount {receiptSale.couponCode ? `(${receiptSale.couponCode})` : ''}</span>
                  <span>-{formatINR(receiptSale.invoiceDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Included GST</span>
                <span>{formatINR(receiptSale.taxTotal)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>CGST</span>
                <span>{formatINR(Number((receiptSale.taxTotal / 2).toFixed(2)))}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>SGST</span>
                <span>
                  {formatINR(
                    Number((receiptSale.taxTotal - Number((receiptSale.taxTotal / 2).toFixed(2))).toFixed(2))
                  )}
                </span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>GRAND TOTAL</span>
                <span>{formatINR(receiptSale.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Paid ({receiptSale.payments.map((p) => p.method).join('+')})</span>
                <span>
                  {formatINR(receiptSale.paidTotal)}
                  {receiptSale.changeGiven > 0 ? ` (Change ${formatINR(receiptSale.changeGiven)})` : ''}
                </span>
              </div>
            </div>
            <div className="text-center text-[10px] text-muted-foreground pt-2 border-t border-dashed border-border">
              Thank you for shopping at 24 Seven!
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
