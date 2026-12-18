import type { ApiOrganization, ApiSale } from '@/types/api';

export const PRINT_SERVICE_URL = (
  import.meta.env.VITE_PRINT_SERVICE_URL?.trim() || 'http://127.0.0.1:7676'
).replace(/\/+$/, '');

export const PRINT_SERVICE_DOWNLOAD_URL =
  import.meta.env.VITE_PRINT_SERVICE_DOWNLOAD_URL?.trim() || '';

const TIMEOUT_MS = 4000;

export interface PrintServicePrinter {
  name: string;
  isDefault: boolean;
}

export interface PrintServiceStatus {
  running: boolean;
  service?: string;
  version?: string;
  port?: number;
  receiptPrinter: string;
  kotPrinter: string;
  autoStart?: boolean;
  availablePrinters: PrintServicePrinter[];
}

export interface KotLineInput {
  name: string;
  qty: number;
  is_veg?: boolean;
  variantName?: string;
  addons?: Array<{ name: string; quantity: number }>;
}

export type PrintTier = 'electron' | 'browser';

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(id);
  }
}

function isNetworkOrOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /failed to fetch|networkerror|econnrefused|aborted|load failed|timeout/i.test(msg);
}

export async function getPrintServiceStatus(): Promise<PrintServiceStatus | null> {
  try {
    const res = await fetchWithTimeout(`${PRINT_SERVICE_URL}/status`);
    if (!res.ok) return null;
    const data = (await res.json()) as PrintServiceStatus;
    return data.running ? data : null;
  } catch {
    return null;
  }
}

export async function isPrintServiceRunning(): Promise<boolean> {
  const status = await getPrintServiceStatus();
  return Boolean(status?.running);
}

export async function listPrintServicePrinters(): Promise<PrintServicePrinter[]> {
  const res = await fetchWithTimeout(`${PRINT_SERVICE_URL}/printers`);
  if (!res.ok) {
    throw new Error(`Print service returned ${res.status}`);
  }
  const data = (await res.json()) as { printers?: PrintServicePrinter[] };
  return data.printers ?? [];
}

export async function savePrintServiceConfig(config: {
  receiptPrinter?: string;
  kotPrinter?: string;
  autoStart?: boolean;
}): Promise<void> {
  const res = await fetchWithTimeout(`${PRINT_SERVICE_URL}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to save printer configuration');
  }
}

async function sendPrintJob(
  type: 'receipt' | 'kot' | 'both',
  data: Record<string, unknown>,
  copies = 1
): Promise<void> {
  const res = await fetchWithTimeout(`${PRINT_SERVICE_URL}/print`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, data, copies }),
  });

  const body = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
  if (!res.ok || !body.success) {
    throw new Error(body.error || `Print service returned ${res.status}`);
  }
}

export function buildSalePrintPayload(
  sale: ApiSale,
  organization?: ApiOrganization | null
): Record<string, unknown> {
  const paperWidth = organization?.printerWidth || '80mm';
  const brandName =
    organization?.brandName?.trim() || organization?.name || sale.sellerNameSnapshot;
  const orderType = sale.serviceMode
    ? sale.serviceMode.toLowerCase()
    : sale.salesChannel && sale.salesChannel !== 'COUNTER'
      ? sale.salesChannel.toLowerCase()
      : undefined;

  return {
    order_number: sale.documentNo,
    order_type: orderType,
    register_code: sale.register?.code || undefined,
    customer_name: sale.customer?.name || undefined,
    customer_phone: sale.customer?.phone || undefined,
    billed_by: sale.cashierNameSnapshot,
    created_at: sale.occurredAt,
    is_tax_inclusive: sale.isTaxInclusive,
    subtotal: sale.subtotal,
    item_discount_total: sale.itemDiscountTotal,
    discount: sale.invoiceDiscount,
    coupon_code: sale.couponCode || undefined,
    packaging_total: sale.packagingTotal ?? 0,
    round_off: sale.roundOff,
    tax: sale.taxTotal,
    total: sale.grandTotal,
    paid_amount: sale.paidTotal,
    change_given: sale.changeGiven,
    payment_method: sale.payments.map((p) => p.method).join(' + '),
    payments: sale.payments.map((p) => ({
      method: p.method,
      amount: p.amount,
    })),
    items: sale.items.map((it) => ({
      name: it.nameSnapshot,
      quantity: it.quantity,
      unit: it.unitSnapshot,
      price: it.unitPrice,
      line_total: it.lineTotal,
      discount_amount: it.discountAmount,
      packaging_charge: it.packagingCharge ?? 0,
    })),
    brand_name: brandName,
    branch_name: sale.sellerNameSnapshot || sale.store?.name || brandName,
    branch_address: sale.sellerAddressSnapshot || '',
    branch_phone: organization?.phone || '',
    settings: {
      paper_size: paperWidth,
      receipt_header: organization?.receiptHeader?.trim() || sale.sellerNameSnapshot,
      receipt_footer:
        organization?.receiptFooter?.trim() || `Thank you for shopping at ${brandName}!`,
      tagline: organization?.tagline || '',
      gst_number: sale.sellerGstinSnapshot || '',
      receipt_logo_url: organization?.brandLogoUrl || '',
      show_gst: sale.taxTotal > 0,
      show_gst_number: Boolean(sale.sellerGstinSnapshot),
      show_discount: sale.invoiceDiscount > 0,
      show_payment_method: sale.payments.length > 0,
      show_order_type: Boolean(orderType),
      show_branch_address: Boolean(sale.sellerAddressSnapshot),
      show_phone: Boolean(organization?.phone),
    },
  };
}

export function buildKotPrintPayload(
  sale: ApiSale,
  organization?: ApiOrganization | null,
  options?: { kotItems?: KotLineInput[]; notes?: string }
): Record<string, unknown> {
  const kotItems: KotLineInput[] =
    options?.kotItems && options.kotItems.length > 0
      ? options.kotItems
      : sale.items.map((it) => ({
          name: it.nameSnapshot,
          qty: it.quantity,
        }));

  const orderType = sale.serviceMode
    ? sale.serviceMode.toLowerCase()
    : sale.salesChannel
      ? sale.salesChannel.toLowerCase()
      : 'takeaway';

  return {
    order_number: sale.documentNo,
    order_type: orderType,
    register_code: sale.register?.code || undefined,
    customer_name_display: sale.customer?.name || undefined,
    created_at: sale.occurredAt,
    notes: options?.notes || '',
    branch_name: sale.sellerNameSnapshot || sale.store?.name || organization?.brandName || 'Cafe',
    branch_address: sale.sellerAddressSnapshot || '',
    branch_phone: organization?.phone || '',
    kot_items: kotItems,
    settings: {
      paper_size: organization?.printerWidth || '80mm',
    },
  };
}

function buildThermalIframeStyles(widthMm: '58mm' | '80mm' = '80mm'): string {
  return `
    @page { size: ${widthMm} auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      width: ${widthMm};
      padding: 3mm;
      color: #000;
      background: #fff;
      font-size: ${widthMm === '58mm' ? '10px' : '11.5px'};
      line-height: 1.35;
    }
    .no-print { display: none !important; }
    .text-center { text-align: center; }
    .font-bold, .font-semibold { font-weight: 700; }
    .flex { display: flex; }
    .justify-between { justify-content: space-between; gap: 6px; }
    .border-b { border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; }
    .border-t { border-top: 1px dashed #000; padding-top: 4px; margin-top: 4px; }
    .divide-y > * + * { border-top: 1px dashed #ccc; padding-top: 3px; margin-top: 3px; }
    .space-y-1 > * + * { margin-top: 3px; }
    .space-y-3 > * + * { margin-top: 6px; }
    .py-1 { padding-top: 2px; padding-bottom: 2px; }
    .pt-2 { padding-top: 4px; }
    .pb-2 { padding-bottom: 4px; }
    .pl-1 { padding-left: 6px; }
    .text-sm { font-size: ${widthMm === '58mm' ? '11.5px' : '13px'}; }
    .text-xs { font-size: ${widthMm === '58mm' ? '10px' : '11px'}; }
    .text-\\[11px\\] { font-size: ${widthMm === '58mm' ? '9.5px' : '10.5px'}; }
    .text-\\[10px\\] { font-size: ${widthMm === '58mm' ? '8.5px' : '9.5px'}; }
    .text-muted-foreground { color: #333; }
  `;
}

export function printHtmlViaIframe(htmlContent: string, widthMm: '58mm' | '80mm' = '80mm'): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      iframe.remove();
      reject(new Error('Could not initialize browser print frame'));
      return;
    }

    doc.open();
    doc.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${buildThermalIframeStyles(
        widthMm
      )}</style></head><body>${htmlContent}</body></html>`
    );
    doc.close();

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(() => {
          iframe.remove();
          resolve();
        }, 1200);
      } catch (err) {
        iframe.remove();
        reject(err instanceof Error ? err : new Error('Browser print dialog failed'));
      }
    }, 150);
  });
}

export async function printThermalReceipt(params: {
  sale: ApiSale;
  organization?: ApiOrganization | null;
  printElement?: HTMLElement | null;
}): Promise<{ tier: PrintTier }> {
  const { sale, organization, printElement } = params;
  const copies = Math.max(1, Math.min(5, organization?.printCopies ?? 1));
  const widthMm = organization?.printerWidth === '58mm' ? '58mm' : '80mm';
  const payload = buildSalePrintPayload(sale, organization);

  try {
    await sendPrintJob('receipt', payload, copies);
    return { tier: 'electron' };
  } catch (err) {
    if (!isNetworkOrOfflineError(err)) {
      throw err instanceof Error ? err : new Error('Thermal print failed');
    }
  }

  if (printElement) {
    await printHtmlViaIframe(printElement.innerHTML, widthMm);
    return { tier: 'browser' };
  }

  window.print();
  return { tier: 'browser' };
}

function escapeHtmlBasic(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function printThermalKot(params: {
  sale: ApiSale;
  organization?: ApiOrganization | null;
  kotItems?: KotLineInput[];
  notes?: string;
}): Promise<{ tier: PrintTier }> {
  const { sale, organization, kotItems, notes } = params;
  const widthMm = organization?.printerWidth === '58mm' ? '58mm' : '80mm';
  const payload = buildKotPrintPayload(sale, organization, { kotItems, notes });

  try {
    await sendPrintJob('kot', payload, 1);
    return { tier: 'electron' };
  } catch (err) {
    if (!isNetworkOrOfflineError(err)) {
      throw err instanceof Error ? err : new Error('KOT print failed');
    }
  }

  const lines = (payload.kot_items as KotLineInput[]) || [];
  const kotHtml = `
    <div class="text-center border-b">
      <div class="font-bold text-sm">${escapeHtmlBasic(String(payload.branch_name || 'Cafe'))}</div>
      <div class="font-bold">KITCHEN ORDER TICKET</div>
      <div>#${escapeHtmlBasic(sale.documentNo)} · ${escapeHtmlBasic((sale.serviceMode || 'TAKEAWAY').replace('_', ' '))}</div>
      ${sale.register?.code ? `<div>Counter: ${escapeHtmlBasic(sale.register.code)}</div>` : ''}
    </div>
    <div class="divide-y">
      ${lines
        .map(
          (l) =>
            `<div class="py-1 font-bold">${l.qty}× ${escapeHtmlBasic(l.name)}${l.variantName ? ` (${escapeHtmlBasic(l.variantName)})` : ''}</div>`
        )
        .join('')}
    </div>
    ${notes ? `<div class="border-t">Note: ${escapeHtmlBasic(notes)}</div>` : ''}
  `;
  await printHtmlViaIframe(kotHtml, widthMm);
  return { tier: 'browser' };
}

export async function sendTestPrint(
  type: 'receipt' | 'kot',
  organization?: ApiOrganization | null
): Promise<void> {
  const brandName = organization?.brandName?.trim() || organization?.name || 'FreshMart Retail';
  const width = organization?.printerWidth || '80mm';
  const samplePayload: Record<string, unknown> = {
    order_number: 'FM-TEST-001',
    order_type: 'dine_in',
    register_code: 'TILL-01',
    customer_name: 'Walk-in Customer',
    billed_by: 'Cashier',
    created_at: new Date().toISOString(),
    is_tax_inclusive: true,
    subtotal: 262,
    discount: 0,
    tax: 12.48,
    total: 262,
    paid_amount: 270,
    change_given: 8,
    payment_method: 'CASH',
    payments: [{ method: 'CASH', amount: 270 }],
    items: [
      { name: 'Organic Basmati Rice', quantity: 1, unit: 'kg', price: 180, line_total: 180 },
      { name: 'Masala Cold Coffee', quantity: 1, unit: 'cup', price: 82, line_total: 82 },
    ],
    kot_items: [
      { name: 'Masala Cold Coffee', qty: 1, is_veg: true, variantName: 'Regular' },
      { name: 'Grilled Paneer Sandwich', qty: 2, is_veg: true },
    ],
    brand_name: brandName,
    branch_name: `${brandName} (Test Outlet)`,
    branch_address: 'SCO 42-43, Sector 17-E, Chandigarh',
    branch_phone: organization?.phone || '+91 9800000001',
    settings: {
      paper_size: width,
      receipt_header: organization?.receiptHeader?.trim() || brandName,
      receipt_footer: organization?.receiptFooter?.trim() || `Thank you for shopping at ${brandName}!`,
      tagline: organization?.tagline || '',
      receipt_logo_url: organization?.brandLogoUrl || '',
    },
  };
  await sendPrintJob(type, samplePayload, 1);
}
