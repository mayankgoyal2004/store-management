import * as React from 'react';
import { Loader2, Printer, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { printThermalKot, printThermalReceipt, type KotLineInput } from '@/lib/printService';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { ApiOrganization, ApiSale } from '@/types/api';

interface SaleReceiptDialogProps {
  sale: ApiSale | null;
  organization?: ApiOrganization | null;
  onClose: () => void;
  titlePrefix?: string;
  showKotButton?: boolean;
  kotItems?: KotLineInput[];
}

export function SaleReceiptDialog({
  sale,
  organization,
  onClose,
  titlePrefix = 'Tax Invoice',
  showKotButton = false,
  kotItems,
}: SaleReceiptDialogProps) {
  const receiptRef = React.useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = React.useState<'receipt' | 'kot' | null>(null);

  const brandHeader =
    organization?.receiptHeader?.trim() ||
    sale?.sellerNameSnapshot ||
    organization?.brandName ||
    'FreshMart Retail';
  const footerNote =
    organization?.receiptFooter?.trim() ||
    `Thank you for shopping at ${organization?.brandName?.trim() || 'FreshMart'}!`;

  const handlePrintReceipt = async () => {
    if (!sale) return;
    setPrinting('receipt');
    try {
      const res = await printThermalReceipt({
        sale,
        organization,
        printElement: receiptRef.current,
      });
      toast.success(
        res.tier === 'electron'
          ? `Sent ${sale.documentNo} to thermal printer`
          : 'Opened browser print dialog (Print Service offline)'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to print receipt');
    } finally {
      setPrinting(null);
    }
  };

  const handlePrintKot = async () => {
    if (!sale) return;
    setPrinting('kot');
    try {
      const res = await printThermalKot({
        sale,
        organization,
        kotItems: kotItems && kotItems.length > 0 ? kotItems : undefined,
      });
      toast.success(
        res.tier === 'electron'
          ? `Sent KOT for ${sale.documentNo} to kitchen printer`
          : 'Opened browser print dialog for KOT'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to print KOT');
    } finally {
      setPrinting(null);
    }
  };

  const cgst = sale ? Number((sale.taxTotal / 2).toFixed(2)) : 0;
  const sgst = sale ? Number((sale.taxTotal - cgst).toFixed(2)) : 0;

  return (
    <Dialog
      open={Boolean(sale)}
      onClose={onClose}
      title={`${titlePrefix} — ${sale?.documentNo || ''}`}
    >
      {sale && (
        <div className="space-y-3">
          <div ref={receiptRef} className="space-y-3 text-xs font-mono">
            <div className="text-center border-b border-dashed border-border pb-2">
              {organization?.receiptHeader?.trim() &&
                organization.receiptHeader.trim() !== sale.sellerNameSnapshot && (
                  <div className="text-[11px] font-semibold uppercase tracking-wide">
                    {brandHeader}
                  </div>
                )}
              <div className="text-sm font-bold">{sale.sellerNameSnapshot}</div>
              {sale.sellerAddressSnapshot && (
                <div className="text-[11px]">{sale.sellerAddressSnapshot}</div>
              )}
              {sale.sellerGstinSnapshot && (
                <div className="text-[11px]">GSTIN: {sale.sellerGstinSnapshot}</div>
              )}
              <div className="text-[11px]">
                Inv: {sale.documentNo} · {formatDateTime(sale.occurredAt)}
                {sale.register?.code ? ` · ${sale.register.code}` : ''}
              </div>
              {sale.serviceMode && (
                <div className="text-[11px] font-semibold uppercase">
                  Mode: {sale.serviceMode.replace('_', ' ')}
                </div>
              )}
              {sale.cashierNameSnapshot && (
                <div className="text-[11px]">Cashier: {sale.cashierNameSnapshot}</div>
              )}
              {sale.customer && (
                <div className="text-[11px]">
                  Customer: {sale.customer.name} ({sale.customer.phone})
                </div>
              )}
            </div>

            <div className="divide-y divide-dashed divide-border">
              {sale.items.map((it) => (
                <div key={it.id} className="flex justify-between py-1 gap-2">
                  <span>
                    {it.nameSnapshot} × {it.quantity} {it.unitSnapshot}
                  </span>
                  <span className="shrink-0">{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-border pt-2 space-y-1">
              <div className="flex justify-between">
                <span>{sale.isTaxInclusive ? 'Subtotal (incl. GST)' : 'Subtotal'}</span>
                <span>{formatINR(sale.subtotal)}</span>
              </div>
              {sale.invoiceDiscount > 0 && (
                <div className="flex justify-between">
                  <span>Discount {sale.couponCode ? `(${sale.couponCode})` : ''}</span>
                  <span>-{formatINR(sale.invoiceDiscount)}</span>
                </div>
              )}
              {(sale.packagingTotal ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>Packaging</span>
                  <span>{formatINR(sale.packagingTotal ?? 0)}</span>
                </div>
              )}
              {sale.roundOff !== 0 && (
                <div className="flex justify-between">
                  <span>Round Off</span>
                  <span>
                    {sale.roundOff > 0 ? '+' : ''}
                    {formatINR(sale.roundOff)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{sale.isTaxInclusive ? 'Included GST' : 'GST'}</span>
                <span>{formatINR(sale.taxTotal)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>CGST</span>
                <span>{formatINR(cgst)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pl-1">
                <span>SGST</span>
                <span>{formatINR(sgst)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>GRAND TOTAL</span>
                <span>{formatINR(sale.grandTotal)}</span>
              </div>
              {sale.payments.length > 0 && (
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Paid ({sale.payments.map((p) => p.method).join('+')})</span>
                  <span>
                    {formatINR(sale.paidTotal)}
                    {sale.changeGiven > 0 ? ` (Change ${formatINR(sale.changeGiven)})` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="text-center text-[10px] text-muted-foreground pt-2 border-t border-dashed border-border">
              {footerNote}
            </div>
          </div>

          <div className="flex gap-2 no-print">
            <Button
              type="button"
              className="flex-1"
              disabled={printing !== null}
              onClick={() => void handlePrintReceipt()}
            >
              {printing === 'receipt' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              Print Receipt
            </Button>
            {showKotButton && (
              <Button
                type="button"
                variant="outline"
                disabled={printing !== null}
                onClick={() => void handlePrintKot()}
              >
                {printing === 'kot' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Utensils className="h-4 w-4" />
                )}
                Print KOT
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
