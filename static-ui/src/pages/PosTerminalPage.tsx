import * as React from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft, Barcode, Search, Grid, List, Plus, Minus, Trash2, PauseCircle,
  PlayCircle, Printer, CheckCircle2, Wallet, Scale, Tag, UserCheck, Lock, Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { PaymentMethod, Product, Sale } from '@/types/erp';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { formatDateTime, formatINR } from '@/lib/utils';

interface CartLine {
  product: Product;
  quantity: number;
  discount: number;
}

export function PosTerminalPage() {
  const {
    data, activeStoreId, activeUser, completeSale, holdOrder, resumeHeldOrder, openRegister, closeRegister,
  } = useErpStore();

  const storeId = activeStoreId === 'ALL' ? data.stores[0].id : activeStoreId;
  const activeStore = data.stores.find((s) => s.id === storeId) || data.stores[0];
  const openSession = data.registerSessions.find((r) => r.storeId === storeId && r.status === 'OPEN');

  const [barcodeInput, setBarcodeInput] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [selectedCat, setSelectedCat] = React.useState('ALL');
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [customerId, setCustomerId] = React.useState<string>('');
  const [invoiceDiscount, setInvoiceDiscount] = React.useState<number>(0);
  const [couponCode, setCouponCode] = React.useState('');
  const [appliedCoupon, setAppliedCoupon] = React.useState<string>('');

  // Modals
  const [weightProduct, setWeightProduct] = React.useState<Product | null>(null);
  const [weightValue, setWeightValue] = React.useState('1.0');
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [heldOpen, setHeldOpen] = React.useState(false);
  const [registerOpen, setRegisterOpen] = React.useState(false);
  const [openingCash, setOpeningCash] = React.useState('10000');
  const [closingCash, setClosingCash] = React.useState('');
  const [receiptSale, setReceiptSale] = React.useState<Sale | null>(null);

  // Payment state
  const [payMethod, setPayMethod] = React.useState<PaymentMethod>('UPI');
  const [cashReceived, setCashReceived] = React.useState('');
  const [splitCash, setSplitCash] = React.useState('0');
  const [splitUpi, setSplitUpi] = React.useState('0');
  const [splitCard, setSplitCard] = React.useState('0');

  const barcodeRef = React.useRef<HTMLInputElement>(null);

  const getPrice = (p: Product) => p.storePrices?.[storeId] ?? p.sellingPrice;
  const getStock = (p: Product) => data.stock[storeId]?.[p.id] ?? 0;

  const addToCart = React.useCallback((product: Product, qtyOverride?: number) => {
    const avail = data.stock[storeId]?.[product.id] ?? 0;
    if (avail <= 0) {
      toast.error(`${product.name} is out of stock at ${activeStore.city}.`);
      return;
    }
    if (product.isWeightBased && qtyOverride === undefined) {
      setWeightProduct(product);
      setWeightValue('1');
      return;
    }
    const qtyToAdd = qtyOverride ?? 1;
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        const nextQty = Number((existing.quantity + qtyToAdd).toFixed(2));
        if (nextQty > avail) {
          toast.error(`Only ${avail} ${product.unit} available.`);
          return prev;
        }
        return prev.map((l) => (l.product.id === product.id ? { ...l, quantity: nextQty } : l));
      }
      if (qtyToAdd > avail) {
        toast.error(`Only ${avail} ${product.unit} available.`);
        return prev;
      }
      return [...prev, { product, quantity: qtyToAdd, discount: 0 }];
    });
  }, [data.stock, storeId, activeStore.city]);

  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;
    const match = data.products.find(
      (p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()
    );
    if (match) {
      addToCart(match);
      toast.success(`Scanned: ${match.name}`);
      setBarcodeInput('');
    } else {
      toast.error(`No product found for barcode/SKU "${code}"`);
    }
  };

  // Totals calculation
  const totals = React.useMemo(() => {
    let subtotal = 0;
    let itemDiscount = 0;
    let taxTotal = 0;
    cart.forEach((line) => {
      const price = getPrice(line.product);
      const gross = price * line.quantity;
      const net = Math.max(0, gross - line.discount);
      const tax = (net * line.product.taxRate) / (100 + line.product.taxRate);
      subtotal += gross;
      itemDiscount += line.discount;
      taxTotal += tax;
    });
    const grandTotal = Math.max(0, Number((subtotal - itemDiscount - invoiceDiscount).toFixed(2)));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      itemDiscount: Number(itemDiscount.toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal,
    };
  }, [cart, invoiceDiscount, storeId]);

  const applyCoupon = () => {
    const offer = data.offers.find((o) => o.active && o.code.toLowerCase() === couponCode.trim().toLowerCase());
    if (!offer) {
      toast.error('Invalid or expired coupon code.');
      return;
    }
    if (totals.subtotal < offer.minOrderAmount) {
      toast.error(`Minimum order ${formatINR(offer.minOrderAmount)} required for ${offer.code}.`);
      return;
    }
    const disc = offer.type === 'PERCENTAGE' ? Math.round((totals.subtotal * offer.value) / 100) : offer.value;
    setInvoiceDiscount(disc);
    setAppliedCoupon(offer.code);
    toast.success(`Coupon ${offer.code} applied (-${formatINR(disc)})`);
  };

  const handleHoldOrder = () => {
    if (!cart.length) return;
    holdOrder({
      label: `Order #${data.heldOrders.length + 1} (${cart.length} items)`,
      storeId,
      customerId: customerId || null,
      items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity, discount: l.discount })),
      invoiceDiscount,
      couponCode: appliedCoupon,
    });
    setCart([]);
    setInvoiceDiscount(0);
    setAppliedCoupon('');
    toast.info('Order placed on hold.');
  };

  const handleResume = (id: string) => {
    const held = resumeHeldOrder(id);
    if (!held) return;
    const restored: CartLine[] = [];
    held.items.forEach((it) => {
      const p = data.products.find((x) => x.id === it.productId);
      if (p) restored.push({ product: p, quantity: it.quantity, discount: it.discount });
    });
    setCart(restored);
    setCustomerId(held.customerId || '');
    setInvoiceDiscount(held.invoiceDiscount);
    setAppliedCoupon(held.couponCode);
    setHeldOpen(false);
    toast.success('Held order resumed.');
  };

  const handleCompleteCheckout = () => {
    if (!cart.length) return;
    if (payMethod === 'UDHAAR' && !customerId) {
      toast.error('Please select a registered customer for Udhaar / Credit billing.');
      return;
    }
    const cashNum = Number(cashReceived) || totals.grandTotal;
    if (payMethod === 'CASH' && cashNum < totals.grandTotal) {
      toast.error('Cash received is less than invoice total.');
      return;
    }
    const cust = data.customers.find((c) => c.id === customerId);
    const res = completeSale({
      storeId,
      customerId: cust?.id ?? null,
      customerName: cust?.name ?? 'Walk-in Customer',
      cashierId: 'EMP-001',
      cashierName: activeUser,
      items: cart.map((l) => {
        const up = getPrice(l.product);
        const lineNet = Math.max(0, up * l.quantity - l.discount);
        const tax = Number(((lineNet * l.product.taxRate) / (100 + l.product.taxRate)).toFixed(2));
        return {
          productId: l.product.id,
          productName: l.product.name,
          sku: l.product.sku,
          unit: l.product.unit,
          quantity: l.quantity,
          unitPrice: up,
          costPrice: l.product.purchasePrice,
          discount: l.discount,
          taxRate: l.product.taxRate,
          taxAmount: tax,
          total: Number(lineNet.toFixed(2)),
        };
      }),
      subtotal: totals.subtotal,
      itemDiscount: totals.itemDiscount,
      invoiceDiscount,
      couponCode: appliedCoupon || undefined,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      paymentMethod: payMethod,
      paymentBreakdown:
        payMethod === 'SPLIT'
          ? { cash: Number(splitCash) || 0, upi: Number(splitUpi) || 0, card: Number(splitCard) || 0 }
          : undefined,
      cashReceived: payMethod === 'CASH' ? cashNum : undefined,
      changeGiven: payMethod === 'CASH' ? Number((cashNum - totals.grandTotal).toFixed(2)) : undefined,
      status: 'COMPLETED',
    });

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setCheckoutOpen(false);
    setReceiptSale(res.sale!);
    setCart([]);
    setInvoiceDiscount(0);
    setAppliedCoupon('');
    setCouponCode('');
    setCashReceived('');
    toast.success(`Invoice ${res.sale!.invoiceNo} completed! Inventory & revenue updated.`);
  };

  // Keyboard shortcuts: F2 focus barcode, F4 hold, F8 checkout
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') { e.preventDefault(); barcodeRef.current?.focus(); }
      if (e.key === 'F4') { e.preventDefault(); handleHoldOrder(); }
      if (e.key === 'F8' && cart.length > 0) { e.preventDefault(); setCheckoutOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const filteredProducts = React.useMemo(() => {
    const q = search.toLowerCase();
    return data.products.filter(
      (p) =>
        p.active &&
        (selectedCat === 'ALL' || p.categoryId === selectedCat) &&
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q))
    );
  }, [data.products, selectedCat, search]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {/* Top POS Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-card px-3 no-print">
        <div className="flex items-center gap-2.5">
          <Link to="/">
            <Button variant="outline" size="sm"><ArrowLeft className="h-3.5 w-3.5" /> Exit POS</Button>
          </Link>
          <div className="h-5 w-px bg-border" />
          <div className="text-xs font-semibold">{activeStore.name}</div>
          <Badge tone={openSession ? 'emerald' : 'amber'}>
            {openSession ? `Register Open · ${formatINR(openSession.expectedClosingCash)}` : 'Register Closed'}
          </Badge>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="hidden lg:inline">Shortcuts: <kbd className="rounded bg-muted px-1">F2</kbd> Scan · <kbd className="rounded bg-muted px-1">F4</kbd> Hold · <kbd className="rounded bg-muted px-1">F8</kbd> Pay</span>
          <Button variant="outline" size="sm" onClick={() => setHeldOpen(true)}>
            <PlayCircle className="h-3.5 w-3.5" /> Held ({data.heldOrders.length})
          </Button>
          <Button variant="outline" size="sm" onClick={() => setRegisterOpen(true)}>
            {openSession ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />} Cash Register
          </Button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden no-print">
        {/* Left: Product Picker */}
        <div className="flex flex-1 flex-col overflow-hidden border-r border-border p-3 gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleBarcodeScan} className="relative flex-1 min-w-[200px]">
              <Barcode className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-emerald-600" />
              <Input
                ref={barcodeRef}
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Scan EAN barcode or SKU & press Enter (F2)..."
                className="pl-8 border-emerald-500/40"
              />
            </form>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products..." className="pl-8" />
            </div>
            <div className="flex rounded-md border border-border">
              <button onClick={() => setViewMode('grid')} className={`p-1.5 ${viewMode === 'grid' ? 'bg-muted text-foreground' : 'text-muted-foreground'}`}><Grid className="h-4 w-4" /></button>
              <button onClick={() => setViewMode('list')} className={`p-1.5 ${viewMode === 'list' ? 'bg-muted text-foreground' : 'text-muted-foreground'}`}><List className="h-4 w-4" /></button>
            </div>
          </div>

          {/* Categories */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 shrink-0">
            <button
              onClick={() => setSelectedCat('ALL')}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium border ${selectedCat === 'ALL' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-card border-border hover:bg-muted'}`}
            >
              All ({data.products.length})
            </button>
            {data.categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCat(c.id)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium border ${selectedCat === c.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-card border-border hover:bg-muted'}`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* Product Grid/List */}
          <div className="flex-1 overflow-y-auto pr-1">
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((p) => {
                  const qty = getStock(p);
                  return (
                    <button
                      key={p.id}
                      onClick={() => addToCart(p)}
                      disabled={qty <= 0}
                      className="flex flex-col justify-between rounded-lg border border-border bg-card p-2.5 text-left transition hover:border-emerald-500/60 hover:shadow-sm disabled:opacity-45"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono text-muted-foreground">{p.sku}</span>
                          {p.isWeightBased && <Badge tone="blue"><Scale className="h-2.5 w-2.5 mr-0.5" />kg</Badge>}
                        </div>
                        <div className="mt-1 line-clamp-2 text-xs font-medium leading-snug">{p.name}</div>
                      </div>
                      <div className="mt-2.5 flex items-end justify-between">
                        <div>
                          <div className="text-sm font-bold text-emerald-600">{formatINR(getPrice(p))}</div>
                          <div className="text-[10px] text-muted-foreground line-through">{formatINR(p.mrp)}</div>
                        </div>
                        <Badge tone={qty === 0 ? 'red' : qty <= p.minStockLevel ? 'amber' : 'slate'}>
                          {qty} {p.unit}
                        </Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-card">
                {filteredProducts.map((p) => {
                  const qty = getStock(p);
                  return (
                    <button
                      key={p.id}
                      onClick={() => addToCart(p)}
                      disabled={qty <= 0}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-muted/50 disabled:opacity-45"
                    >
                      <div>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-[11px] text-muted-foreground">{p.sku} · Barcode: {p.barcode}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge tone={qty <= p.minStockLevel ? 'amber' : 'slate'}>{qty} {p.unit}</Badge>
                        <span className="w-16 text-right font-bold text-emerald-600">{formatINR(getPrice(p))}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Cart & Checkout */}
        <div className="flex w-full max-w-[400px] shrink-0 flex-col bg-card">
          <div className="border-b border-border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-muted-foreground shrink-0" />
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Walk-in Customer</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.phone}) {c.udhaarBalance > 0 ? `· Udhaar ₹${c.udhaarBalance}` : ''}</option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-1.5">
              <Input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Promo code (FRESH10 / RATION150)" />
              <Button variant="outline" size="sm" onClick={applyCoupon}><Tag className="h-3.5 w-3.5" /> Apply</Button>
            </div>
          </div>

          {/* Cart Items */}
          <div className="flex-1 overflow-y-auto divide-y divide-border px-3">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted-foreground">
                <Barcode className="mb-2 h-8 w-8 opacity-30" />
                <p className="font-medium">Cart is empty</p>
                <p>Scan a barcode or click any grocery item to begin billing.</p>
              </div>
            ) : (
              cart.map((line) => {
                const up = getPrice(line.product);
                const net = Math.max(0, up * line.quantity - line.discount);
                return (
                  <div key={line.product.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div className="font-medium leading-tight">{line.product.name}</div>
                      <button
                        onClick={() => setCart((c) => c.filter((x) => x.product.id !== line.product.id))}
                        className="text-muted-foreground hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() =>
                            setCart((c) =>
                              c.map((x) =>
                                x.product.id === line.product.id
                                  ? { ...x, quantity: Math.max(0.25, Number((x.quantity - (x.product.isWeightBased ? 0.5 : 1)).toFixed(2))) }
                                  : x
                              )
                            )
                          }
                          className="rounded border border-border p-1 hover:bg-muted"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-12 text-center font-mono font-semibold">{line.quantity} {line.product.unit}</span>
                        <button
                          onClick={() => addToCart(line.product, line.product.isWeightBased ? 0.5 : 1)}
                          className="rounded border border-border p-1 hover:bg-muted"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={line.discount}
                          onChange={(e) =>
                            setCart((c) =>
                              c.map((x) => (x.product.id === line.product.id ? { ...x, discount: Math.max(0, Number(e.target.value)) } : x))
                            )
                          }
                          title="Item discount (₹)"
                          className="w-14 rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-right"
                          placeholder="Disc"
                        />
                        <span className="w-16 text-right font-semibold">{formatINR(net)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Summary Footer */}
          <div className="border-t border-border bg-muted/30 p-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Invoice Discount (₹)</span>
              <input
                type="number"
                min={0}
                value={invoiceDiscount}
                onChange={(e) => setInvoiceDiscount(Math.max(0, Number(e.target.value)))}
                className="w-20 rounded border border-border bg-background px-1.5 py-0.5 text-right text-xs"
              />
            </div>
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Included GST (CGST + SGST)</span>
              <span>{formatINR(totals.taxTotal)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
              <span>Payable Total</span>
              <span className="text-emerald-600">{formatINR(totals.grandTotal)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <Button variant="outline" onClick={handleHoldOrder} disabled={!cart.length}>
                <PauseCircle className="h-3.5 w-3.5" /> Hold
              </Button>
              <Button className="col-span-2" size="lg" onClick={() => setCheckoutOpen(true)} disabled={!cart.length}>
                <Wallet className="h-4 w-4" /> Checkout (F8)
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Weight Billing Dialog */}
      <Dialog open={!!weightProduct} onClose={() => setWeightProduct(null)} title="Weight-Based Item Entry" maxWidth="max-w-sm">
        {weightProduct && (
          <div className="space-y-3 text-xs">
            <p className="font-medium">{weightProduct.name} — {formatINR(getPrice(weightProduct))} / {weightProduct.unit}</p>
            <Input type="number" step="0.05" min="0.05" value={weightValue} onChange={(e) => setWeightValue(e.target.value)} autoFocus />
            <div className="flex gap-1.5">
              {['0.25', '0.5', '1', '2', '5'].map((w) => (
                <Button key={w} variant="outline" size="sm" onClick={() => setWeightValue(w)}>{w} kg</Button>
              ))}
            </div>
            <Button className="w-full" onClick={() => { addToCart(weightProduct, Number(weightValue) || 1); setWeightProduct(null); }}>
              Add {weightValue} {weightProduct.unit} ({formatINR(getPrice(weightProduct) * (Number(weightValue) || 0))})
            </Button>
          </div>
        )}
      </Dialog>

      {/* Checkout Payment Dialog */}
      <Dialog open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title="Complete Checkout" subtitle={`Total Payable: ${formatINR(totals.grandTotal)}`} maxWidth="max-w-md">
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-5 gap-1.5">
            {(['UPI', 'CASH', 'CARD', 'SPLIT', 'UDHAAR'] as PaymentMethod[]).map((m) => (
              <button
                key={m}
                onClick={() => setPayMethod(m)}
                className={`rounded-md border py-2 text-center font-semibold ${payMethod === m ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-border hover:bg-muted'}`}
              >
                {m}
              </button>
            ))}
          </div>

          {payMethod === 'CASH' && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <label className="font-medium">Cash Received (₹)</label>
              <Input type="number" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} placeholder={String(totals.grandTotal)} />
              <div className="flex justify-between pt-1 text-sm font-bold">
                <span>Change to Return:</span>
                <span className="text-emerald-600">
                  {formatINR(Math.max(0, (Number(cashReceived) || totals.grandTotal) - totals.grandTotal))}
                </span>
              </div>
            </div>
          )}

          {payMethod === 'UPI' && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-center">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">UPI Collect / QR Ready</p>
              <p className="text-muted-foreground mt-1">UPI ID: freshmart.{activeStore.city.toLowerCase()}@okaxis</p>
              <p className="mt-1 text-base font-bold">{formatINR(totals.grandTotal)}</p>
            </div>
          )}

          {payMethod === 'SPLIT' && (
            <div className="grid grid-cols-3 gap-2">
              <div><label className="text-[11px]">Cash (₹)</label><Input type="number" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} /></div>
              <div><label className="text-[11px]">UPI (₹)</label><Input type="number" value={splitUpi} onChange={(e) => setSplitUpi(e.target.value)} /></div>
              <div><label className="text-[11px]">Card (₹)</label><Input type="number" value={splitCard} onChange={(e) => setSplitCard(e.target.value)} /></div>
            </div>
          )}

          {payMethod === 'UDHAAR' && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-amber-800 dark:text-amber-300">
              {customerId ? 'Amount will be added to selected customer Udhaar Khata.' : 'Select a registered customer in the cart before using Udhaar.'}
            </div>
          )}

          <Button className="w-full" size="lg" onClick={handleCompleteCheckout}>
            <CheckCircle2 className="h-4 w-4" /> Confirm & Print Invoice
          </Button>
        </div>
      </Dialog>

      {/* Held Orders Dialog */}
      <Dialog open={heldOpen} onClose={() => setHeldOpen(false)} title="Held Orders">
        <div className="space-y-2 text-xs">
          {data.heldOrders.length === 0 ? (
            <p className="text-muted-foreground">No orders currently on hold.</p>
          ) : (
            data.heldOrders.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-md border border-border p-2.5">
                <div>
                  <div className="font-medium">{h.label}</div>
                  <div className="text-[11px] text-muted-foreground">{formatDateTime(h.createdAt)}</div>
                </div>
                <Button size="sm" onClick={() => handleResume(h.id)}>Resume</Button>
              </div>
            ))
          )}
        </div>
      </Dialog>

      {/* Cash Register Dialog */}
      <Dialog open={registerOpen} onClose={() => setRegisterOpen(false)} title="Cash Register Shift">
        <div className="space-y-3 text-xs">
          {openSession ? (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border p-3">
                <div><span className="text-muted-foreground">Opening Cash:</span> <div className="font-bold">{formatINR(openSession.openingCash)}</div></div>
                <div><span className="text-muted-foreground">Cash Sales:</span> <div className="font-bold text-emerald-600">{formatINR(openSession.cashSales)}</div></div>
                <div className="col-span-2 border-t border-border pt-2">
                  <span className="text-muted-foreground">Expected Drawer Cash:</span>
                  <div className="text-base font-bold">{formatINR(openSession.expectedClosingCash)}</div>
                </div>
              </div>
              <Input type="number" value={closingCash} onChange={(e) => setClosingCash(e.target.value)} placeholder="Counted closing cash (₹)" />
              <Button variant="destructive" className="w-full" onClick={() => { closeRegister(openSession.id, Number(closingCash) || openSession.expectedClosingCash); setRegisterOpen(false); toast.success('Register closed.'); }}>
                Close Cash Register
              </Button>
            </>
          ) : (
            <>
              <label className="font-medium">Opening Cash Float (₹)</label>
              <Input type="number" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
              <Button className="w-full" onClick={() => { openRegister(storeId, Number(openingCash) || 0); setRegisterOpen(false); toast.success('Cash register opened.'); }}>
                Open Register Session
              </Button>
            </>
          )}
        </div>
      </Dialog>

      {/* Printable Thermal Receipt Modal */}
      <Dialog open={!!receiptSale} onClose={() => setReceiptSale(null)} title="Tax Invoice / Thermal Receipt" maxWidth="max-w-sm">
        {receiptSale && (
          <div className="space-y-3 text-xs font-mono">
            <div className="text-center border-b border-dashed border-border pb-2">
              <div className="text-sm font-bold">{data.settings.businessName}</div>
              <div>{activeStore.address}</div>
              <div>GSTIN: {activeStore.gstin}</div>
              <div className="mt-1 font-semibold">Invoice: {receiptSale.invoiceNo}</div>
              <div>{formatDateTime(receiptSale.createdAt)} · {receiptSale.customerName}</div>
            </div>
            <div className="space-y-1 border-b border-dashed border-border pb-2">
              {receiptSale.items.map((it, i) => (
                <div key={i} className="flex justify-between">
                  <span className="truncate pr-2">{it.productName} x{it.quantity}</span>
                  <span>{formatINR(it.total)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(receiptSale.subtotal)}</span></div>
              {receiptSale.invoiceDiscount > 0 && <div className="flex justify-between"><span>Discount</span><span>-{formatINR(receiptSale.invoiceDiscount)}</span></div>}
              <div className="flex justify-between"><span>GST Included</span><span>{formatINR(receiptSale.taxTotal)}</span></div>
              <div className="flex justify-between text-sm font-bold border-t border-border pt-1">
                <span>TOTAL ({receiptSale.paymentMethod})</span>
                <span>{formatINR(receiptSale.grandTotal)}</span>
              </div>
            </div>
            <p className="text-center text-[10px] text-muted-foreground pt-2">{data.settings.receiptFooter}</p>
            <Button className="w-full no-print" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print Receipt
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
