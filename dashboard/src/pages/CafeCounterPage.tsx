import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Coffee,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  Trash2,
  Unlock,
  Utensils,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiCafeBoardItem, ApiCafeServiceMode, ApiSale, ApiTenderMethod } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { VegBadge } from '@/components/ui/veg-badge';
import { SaleReceiptDialog } from '@/components/pos/SaleReceiptDialog';
import {
  isPrintServiceRunning,
  printThermalKot,
  printThermalReceipt,
  type KotLineInput,
} from '@/lib/printService';
import { cn, formatINR } from '@/lib/utils';

interface CafeCartLine {
  item: ApiCafeBoardItem;
  quantity: number;
  variantId: string | null;
  addons: Array<{ addonId: string; quantity: number }>;
}

function lineUnitPrice(line: CafeCartLine) {
  const variant = line.item.variants?.find((v) => v.id === line.variantId);
  const variantDelta = variant?.priceDelta ?? 0;
  const addonDelta = line.addons.reduce((acc, a) => {
    const addon = line.item.addons?.find((x) => x.id === a.addonId);
    return acc + (addon?.priceDelta ?? 0) * a.quantity;
  }, 0);
  return line.item.unitPrice + variantDelta + addonDelta;
}

function lineLabel(line: CafeCartLine) {
  const parts = [line.item.displayName];
  const variant = line.item.variants?.find((v) => v.id === line.variantId);
  if (variant) parts.push(variant.name);
  for (const a of line.addons) {
    const addon = line.item.addons?.find((x) => x.id === a.addonId);
    if (!addon) continue;
    parts.push(a.quantity > 1 ? `${addon.name} x${a.quantity}` : addon.name);
  }
  return parts.join(' · ');
}

function newIdempotencyKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CafeCounterPage() {
  const queryClient = useQueryClient();
  const { organization, accessibleStores, activeStoreId, hasApiPermission } = useErpStore();
  const cafeStores = accessibleStores.filter((s) => s.cafeEnabled);
  const storeId =
    activeStoreId && activeStoreId !== 'ALL' && cafeStores.some((s) => s.id === activeStoreId)
      ? activeStoreId
      : cafeStores[0]?.id || '';

  const canCreateSale = hasApiPermission('SALE:CREATE');
  const canCreateRegister = hasApiPermission('POS_REGISTER:CREATE', storeId);
  const [serviceMode, setServiceMode] = React.useState<ApiCafeServiceMode>('TAKEAWAY');
  const [dietaryFilter, setDietaryFilter] = React.useState<'ALL' | 'VEG' | 'NON_VEG'>('ALL');
  const [selectedRegisterId, setSelectedRegisterId] = React.useState('');
  const [cart, setCart] = React.useState<CafeCartLine[]>([]);
  const [payMethod, setPayMethod] = React.useState<ApiTenderMethod>('UPI');
  const [payAmount, setPayAmount] = React.useState('');
  const [openingFloat, setOpeningFloat] = React.useState('500');
  const [closingCash, setClosingCash] = React.useState('');
  const [closeNotes, setCloseNotes] = React.useState('');
  const [cashEventType, setCashEventType] = React.useState<'PAID_IN' | 'PAID_OUT' | 'SAFE_DROP'>('PAID_OUT');
  const [cashEventAmount, setCashEventAmount] = React.useState('');
  const [cashEventReason, setCashEventReason] = React.useState('');
  const [registerModalOpen, setRegisterModalOpen] = React.useState(false);
  const [lastSale, setLastSale] = React.useState<ApiSale | null>(null);
  const [receiptSale, setReceiptSale] = React.useState<ApiSale | null>(null);
  const [lastKotLines, setLastKotLines] = React.useState<KotLineInput[]>([]);
  const [customizeItem, setCustomizeItem] = React.useState<ApiCafeBoardItem | null>(null);
  const [pickVariantId, setPickVariantId] = React.useState<string>('');
  const [pickAddons, setPickAddons] = React.useState<Record<string, number>>({});

  const registersQuery = useQuery({
    queryKey: ['pos-registers', storeId, 'CAFE'],
    enabled: Boolean(storeId),
    queryFn: () => erpApi.listPosRegisters(storeId, 'CAFE'),
  });

  const createCafeCounterMut = useMutation({
    mutationFn: () =>
      erpApi.createPosRegister(storeId, {
        code: 'CAFE-01',
        name: 'Cafe Counter 1',
        registerKind: 'CAFE',
      }),
    onSuccess: (res) => {
      toast.success('Cafe counter CAFE-01 created.');
      setSelectedRegisterId(res.data.id);
      void queryClient.invalidateQueries({ queryKey: ['pos-registers'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Failed to create cafe counter'),
  });

  const boardQuery = useQuery({
    queryKey: ['cafe-board', storeId, serviceMode],
    enabled: Boolean(storeId),
    queryFn: () =>
      erpApi.getCafeBoard({
        storeId,
        channel: 'COUNTER',
        serviceMode,
      }),
  });

  const registers = registersQuery.data?.data.registers ?? [];
  const openSessions = registersQuery.data?.data.openSessions ?? [];
  const openSession = openSessions.find((s) => s.registerId === selectedRegisterId) ?? null;
  const board = boardQuery.data?.data;

  React.useEffect(() => {
    if (!selectedRegisterId && registers.length) {
      const preferred =
        registers.find((r) => openSessions.some((s) => s.registerId === r.id)) || registers[0];
      if (preferred) setSelectedRegisterId(preferred.id);
    }
  }, [registers, selectedRegisterId, openSessions]);

  const subtotal = cart.reduce((acc, l) => acc + lineUnitPrice(l) * l.quantity, 0);
  const packagingTotal = cart.reduce((acc, l) => acc + l.item.packagingCharge * l.quantity, 0);
  const payableTotal = Number((subtotal + packagingTotal).toFixed(2));

  React.useEffect(() => {
    setPayAmount(payableTotal > 0 ? String(payableTotal) : '');
  }, [payableTotal]);

  const pushCartLine = (
    item: ApiCafeBoardItem,
    variantId: string | null,
    addons: Array<{ addonId: string; quantity: number }>
  ) => {
    const key = `${item.id}:${variantId ?? ''}:${addons
      .map((a) => `${a.addonId}x${a.quantity}`)
      .sort()
      .join(',')}`;
    setCart((prev) => {
      const existingIdx = prev.findIndex((l) => {
        const k = `${l.item.id}:${l.variantId ?? ''}:${l.addons
          .map((a) => `${a.addonId}x${a.quantity}`)
          .sort()
          .join(',')}`;
        return k === key;
      });
      if (existingIdx >= 0) {
        return prev.map((l, i) =>
          i === existingIdx ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { item, quantity: 1, variantId, addons }];
    });
  };

  const addItem = (item: ApiCafeBoardItem) => {
    const hasOptions =
      (item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0);
    if (hasOptions) {
      const defaultVariant =
        item.variants.find((v) => v.isDefault)?.id || item.variants[0]?.id || '';
      setPickVariantId(defaultVariant);
      setPickAddons({});
      setCustomizeItem(item);
      return;
    }
    pushCartLine(item, null, []);
  };

  const openSessionMut = useMutation({
    mutationFn: () =>
      erpApi.openRegisterSession(
        storeId,
        { registerId: Number(selectedRegisterId), openingFloat: Number(openingFloat) || 0 },
        newIdempotencyKey('cafe-open')
      ),
    onSuccess: async () => {
      toast.success('Till opened');
      setRegisterModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['pos-registers', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to open till'),
  });

  React.useEffect(() => {
    if (registerModalOpen && openSession) {
      setClosingCash(String(openSession.liveDrawerCash));
    }
  }, [registerModalOpen, openSession]);

  const closeSessionMut = useMutation({
    mutationFn: () =>
      erpApi.closeRegisterSession(
        storeId,
        openSession!.id,
        {
          actualClosingCash: closingCash.trim() === '' ? openSession!.liveDrawerCash : Number(closingCash),
          closeNotes: closeNotes.trim() || null,
        },
        newIdempotencyKey('cafe-close')
      ),
    onSuccess: async () => {
      toast.success('Cafe cash register closed');
      setClosingCash('');
      setCloseNotes('');
      setRegisterModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['pos-registers', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to close till'),
  });

  const cashEventMut = useMutation({
    mutationFn: () =>
      erpApi.postCashDrawerEvent(
        storeId,
        openSession!.id,
        {
          eventType: cashEventType,
          amount: Number(cashEventAmount),
          reason: cashEventReason.trim() || cashEventType.replace('_', ' '),
        },
        newIdempotencyKey('cafe-drawer')
      ),
    onSuccess: async () => {
      toast.success('Cash drawer event posted');
      setCashEventAmount('');
      setCashEventReason('');
      await queryClient.invalidateQueries({ queryKey: ['pos-registers', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to post drawer event'),
  });

  const checkoutMut = useMutation({
    mutationFn: () => {
      if (!openSession) throw new ApiError(400, 'Open a till session first');
      const amount = Number(payAmount);
      if (!Number.isFinite(amount) || amount < payableTotal) {
        throw new ApiError(400, 'Payment must cover the payable total');
      }
      return erpApi.createCafeSale(
        {
          storeId: Number(storeId),
          registerSessionId: Number(openSession.id),
          channel: 'COUNTER',
          serviceMode,
          items: cart.map((l) => ({
            menuItemId: Number(l.item.id),
            quantity: l.quantity,
            variantId: l.variantId ? Number(l.variantId) : null,
            addons: l.addons.map((a) => ({
              addonId: Number(a.addonId),
              quantity: a.quantity,
            })),
          })),
          payments: [{ method: payMethod, amount }],
        },
        newIdempotencyKey('cafe-sale')
      );
    },
    onSuccess: async (res) => {
      toast.success(`Invoice ${res.data.documentNo}`);
      const kotLines: KotLineInput[] = cart.map((l) => ({
        name: l.item.displayName,
        qty: l.quantity,
        is_veg: l.item.isVeg !== false,
        variantName: l.item.variants?.find((v) => v.id === l.variantId)?.name,
        addons: l.addons.map((a) => ({
          name: l.item.addons?.find((x) => x.id === a.addonId)?.name || 'Addon',
          quantity: a.quantity,
        })),
      }));
      setLastKotLines(kotLines);
      setLastSale(res.data);
      setReceiptSale(res.data);
      setCart([]);
      if (organization?.autoPrintReceipt) {
        if (await isPrintServiceRunning()) {
          try {
            await printThermalReceipt({ sale: res.data, organization });
            await printThermalKot({ sale: res.data, organization, kotItems: kotLines });
            toast.success(`Printed receipt & KOT for ${res.data.documentNo}`);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Auto-print failed');
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['pos-registers', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Checkout failed'),
  });

  if (!cafeStores.length) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-3">
          <Coffee className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="text-xl font-semibold">Cafe counter unavailable</h1>
          <p className="text-sm text-muted-foreground">
            Enable Cafe on an outlet under Stores, configure the menu, then return here.
          </p>
          <Link
            to="/stores"
            className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted"
          >
            Go to Stores
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border px-4 py-3 flex flex-wrap items-center gap-3 justify-between">
        <div className="flex items-center gap-3">
          <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div>
            <div className="font-semibold flex items-center gap-2">
              <Coffee className="h-4 w-4" /> Cafe Counter
            </div>
            <div className="text-xs text-muted-foreground">
              {board?.store.code || cafeStores.find((s) => s.id === storeId)?.code} · {serviceMode.replace('_', ' ')}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={serviceMode}
            onChange={(e) => {
              setServiceMode(e.target.value as ApiCafeServiceMode);
              setCart([]);
            }}
            className="w-36"
          >
            <option value="DINE_IN">Dine-in</option>
            <option value="TAKEAWAY">Takeaway</option>
          </Select>
          <Select
            value={selectedRegisterId}
            onChange={(e) => setSelectedRegisterId(e.target.value)}
            className="w-40"
          >
            {registers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <Badge tone={openSession ? 'emerald' : 'red'}>
            {openSession ? 'Till open' : 'Till closed'}
          </Badge>
          <Button variant="outline" size="sm" onClick={() => setRegisterModalOpen(true)}>
            {openSession ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            Register
          </Button>
        </div>
      </header>

      <div className="flex-1 grid lg:grid-cols-[1fr_360px] min-h-0">
        <div className="overflow-y-auto p-4 space-y-4">
          <div className="flex items-center gap-1.5">
            {(['ALL', 'VEG', 'NON_VEG'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDietaryFilter(f)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  dietaryFilter === f
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-border bg-card text-foreground hover:bg-muted'
                )}
              >
                {f === 'VEG' && <VegBadge isVeg />}
                {f === 'NON_VEG' && <VegBadge isVeg={false} />}
                <span>{f === 'ALL' ? 'All Items' : f === 'VEG' ? 'Veg Only' : 'Non-Veg'}</span>
              </button>
            ))}
          </div>
          {boardQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading menu board…
            </div>
          ) : !board?.categories.length ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-2">
              <p className="font-medium">No priced items for {serviceMode.replace('_', ' ')}</p>
              <p className="text-sm text-muted-foreground">Add COUNTER prices in Cafe Menu.</p>
              <Link
                to="/cafe/menu"
                className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted"
              >
                Open Cafe Menu
              </Link>
            </div>
          ) : (
            board.categories
              .map((cat) => ({
                ...cat,
                items: cat.items.filter((it) =>
                  dietaryFilter === 'ALL'
                    ? true
                    : dietaryFilter === 'VEG'
                      ? it.isVeg !== false
                      : it.isVeg === false
                ),
              }))
              .filter((cat) => cat.items.length > 0)
              .map((cat) => (
              <section key={cat.id} className="space-y-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {cat.name}
                </h2>
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  {cat.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!openSession || !canCreateSale}
                      onClick={() => addItem(item)}
                      className={cn(
                        'rounded-lg border border-border bg-card p-3 text-left hover:border-emerald-500 transition-colors',
                        (!openSession || !canCreateSale) && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium truncate">{item.displayName}</div>
                        <VegBadge isVeg={item.isVeg !== false} />
                      </div>
                      {item.description && (
                        <div className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                          {item.description}
                        </div>
                      )}
                      <div className="mt-2 text-sm font-semibold text-emerald-700">
                        {formatINR(item.unitPrice)}
                        {item.packagingCharge > 0 && (
                          <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                            +{formatINR(item.packagingCharge)} pack
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>

        <aside className="border-l border-border bg-card flex flex-col min-h-0">
          <div className="p-3 border-b border-border font-semibold flex items-center gap-2">
            <Wallet className="h-4 w-4" /> Order
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {cart.length === 0 && (
              <p className="text-sm text-muted-foreground">Tap menu items to build the bill.</p>
            )}
            {cart.map((line, lineIdx) => (
              <div key={`${line.item.id}-${lineIdx}`} className="rounded-md border border-border p-2 space-y-1">
                <div className="flex justify-between gap-2">
                  <div className="font-medium text-sm">{lineLabel(line)}</div>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-red-600"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== lineIdx))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((l, i) =>
                              i === lineIdx ? { ...l, quantity: Math.max(1, l.quantity - 1) } : l
                            )
                            .filter((l) => l.quantity > 0)
                        )
                      }
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-8 text-center text-sm">{line.quantity}</span>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((l, i) =>
                            i === lineIdx ? { ...l, quantity: l.quantity + 1 } : l
                          )
                        )
                      }
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="text-sm font-medium">
                    {formatINR(
                      lineUnitPrice(line) * line.quantity +
                        line.item.packagingCharge * line.quantity
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border p-3 space-y-2">
            <div className="flex justify-between text-sm">
              <span>Subtotal</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Packaging</span>
              <span>{formatINR(packagingTotal)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Payable</span>
              <span>{formatINR(payableTotal)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as ApiTenderMethod)}>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
              </Select>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <Button
              className="w-full"
              disabled={!cart.length || !openSession || !canCreateSale || checkoutMut.isPending}
              onClick={() => checkoutMut.mutate()}
            >
              {checkoutMut.isPending ? 'Charging…' : `Charge ${formatINR(payableTotal)}`}
            </Button>
            {lastSale && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] text-muted-foreground text-center">
                  Last: {lastSale.documentNo} · {formatINR(lastSale.grandTotal)}
                  {lastSale.serviceMode ? ` · ${lastSale.serviceMode}` : ''}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReceiptSale(lastSale)}
                  >
                    <Printer className="h-3.5 w-3.5" /> Receipt
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void printThermalKot({
                        sale: lastSale,
                        organization,
                        kotItems: lastKotLines.length ? lastKotLines : undefined,
                      })
                        .then((r) =>
                          toast.success(
                            r.tier === 'electron'
                              ? `Sent KOT for ${lastSale.documentNo}`
                              : 'Opened browser print dialog for KOT'
                          )
                        )
                        .catch((err) =>
                          toast.error(err instanceof Error ? err.message : 'KOT print failed')
                        )
                    }
                  >
                    <Utensils className="h-3.5 w-3.5" /> Print KOT
                  </Button>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <Dialog
        open={Boolean(customizeItem)}
        onClose={() => setCustomizeItem(null)}
        title={customizeItem?.displayName || 'Customize'}
      >
        {customizeItem && (
          <div className="space-y-3">
            {customizeItem.variants.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase text-muted-foreground">Size / variant</div>
                {customizeItem.variants.map((v) => (
                  <label key={v.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="cafe-variant"
                      checked={pickVariantId === v.id}
                      onChange={() => setPickVariantId(v.id)}
                    />
                    {v.name}
                    {v.priceDelta !== 0 && (
                      <span className="text-muted-foreground">
                        ({v.priceDelta > 0 ? '+' : ''}
                        {formatINR(v.priceDelta)})
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}
            {customizeItem.addons.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase text-muted-foreground">Add-ons</div>
                {customizeItem.addons.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {a.name}{' '}
                      <span className="text-muted-foreground">+{formatINR(a.priceDelta)}</span>
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={a.maxQuantity}
                      className="w-16"
                      value={String(pickAddons[a.id] ?? 0)}
                      onChange={(e) => {
                        const qty = Math.max(
                          0,
                          Math.min(a.maxQuantity, Number(e.target.value) || 0)
                        );
                        setPickAddons((prev) => ({ ...prev, [a.id]: qty }));
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
            <Button
              className="w-full"
              onClick={() => {
                pushCartLine(
                  customizeItem,
                  pickVariantId || null,
                  Object.entries(pickAddons)
                    .filter(([, qty]) => qty > 0)
                    .map(([addonId, quantity]) => ({ addonId, quantity }))
                );
                setCustomizeItem(null);
              }}
            >
              Add to order
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog open={registerModalOpen} onClose={() => setRegisterModalOpen(false)} title="Cash register">
        {openSession ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Register</div>
                <div className="font-mono font-semibold">{openSession.register?.code ?? 'CAFE-01'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Opening Float</div>
                <div className="font-mono font-semibold">{formatINR(openSession.openingFloat)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cash Sales</div>
                <div className="font-mono font-semibold text-emerald-700">{formatINR(openSession.cashSalesTotal)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cash Refunds</div>
                <div className="font-mono font-semibold text-rose-700">{formatINR(openSession.cashRefundsTotal)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Paid In / Out</div>
                <div className="font-mono text-xs">
                  +{formatINR(openSession.paidInTotal)} / -{formatINR(openSession.paidOutTotal + (openSession.safeDropTotal ?? 0))}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Expected Drawer Cash</div>
                <div className="font-mono font-bold">{formatINR(openSession.liveDrawerCash)}</div>
              </div>
            </div>

            <div className="border-t border-border pt-3 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Drawer Cash Event</div>
              <div className="grid grid-cols-3 gap-2">
                <Select
                  value={cashEventType}
                  onChange={(e) => setCashEventType(e.target.value as 'PAID_IN' | 'PAID_OUT' | 'SAFE_DROP')}
                >
                  <option value="PAID_IN">Paid In (+)</option>
                  <option value="PAID_OUT">Paid Out (-)</option>
                  <option value="SAFE_DROP">Safe Drop (-)</option>
                </Select>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Amount"
                  value={cashEventAmount}
                  onChange={(e) => setCashEventAmount(e.target.value)}
                />
                <Input
                  placeholder="Reason"
                  value={cashEventReason}
                  onChange={(e) => setCashEventReason(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => cashEventMut.mutate()}
                disabled={cashEventMut.isPending || !cashEventAmount || Number(cashEventAmount) <= 0}
              >
                {cashEventMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Post Cash Event
              </Button>
            </div>

            <div className="border-t border-border pt-3 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Close Register</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Counted Cash (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder={String(openSession.liveDrawerCash)}
                    value={closingCash}
                    onChange={(e) => setClosingCash(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Close notes</label>
                  <Input
                    placeholder="End of shift…"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                  />
                </div>
              </div>
              <Button
                variant="destructive"
                className="w-full"
                onClick={() => closeSessionMut.mutate()}
                disabled={closeSessionMut.isPending || (closingCash.trim() !== '' && Number(closingCash) < 0)}
              >
                {closeSessionMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                Close Cash Register
              </Button>
            </div>
          </div>
        ) : registers.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              No cafe billing counter exists for this outlet yet. Create <span className="font-mono font-semibold">CAFE-01</span> to start billing.
            </p>
            {canCreateRegister ? (
              <Button
                className="w-full"
                disabled={createCafeCounterMut.isPending}
                onClick={() => createCafeCounterMut.mutate()}
              >
                {createCafeCounterMut.isPending ? 'Creating…' : 'Create Cafe Counter (CAFE-01)'}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Ask a manager with register permissions to create a Cafe counter.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium">Opening float</label>
              <Input
                type="number"
                min={0}
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
              />
            </div>
            <Button
              className="w-full"
              disabled={!selectedRegisterId || openSessionMut.isPending}
              onClick={() => openSessionMut.mutate()}
            >
              {openSessionMut.isPending ? 'Opening…' : 'Open till'}
            </Button>
          </div>
        )}
      </Dialog>
      <SaleReceiptDialog
        sale={receiptSale}
        organization={organization}
        onClose={() => setReceiptSale(null)}
        titlePrefix="Cafe Invoice"
        showKotButton
        kotItems={receiptSale?.id === lastSale?.id ? lastKotLines : undefined}
      />
    </div>
  );
}
