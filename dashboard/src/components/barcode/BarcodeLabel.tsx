import * as React from 'react';
import JsBarcode from 'jsbarcode';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { toJsBarcodeFormat, type BarcodeSymbology } from '@/lib/barcode';
import { cn } from '@/lib/utils';

export interface BarcodeLabelProps {
  value: string;
  format?: 'EAN-13' | 'CODE-128' | string | null;
  productName?: string;
  sku?: string;
  priceLabel?: string;
  className?: string;
  /** Show print button that opens a label window. */
  showPrint?: boolean;
  height?: number;
  displayValue?: boolean;
}

function renderBarcodeSvg(
  svg: SVGSVGElement,
  value: string,
  format: BarcodeSymbology,
  height: number,
  displayValue: boolean
) {
  JsBarcode(svg, value, {
    format,
    width: 1.6,
    height,
    displayValue,
    fontSize: 12,
    margin: 4,
    background: '#ffffff',
    lineColor: '#111827',
  });
}

export function BarcodeLabel({
  value,
  format,
  productName,
  sku,
  priceLabel,
  className,
  showPrint = false,
  height = 48,
  displayValue = true,
}: BarcodeLabelProps) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const symbology = toJsBarcodeFormat(format);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!svgRef.current || !value.trim()) return;
    try {
      renderBarcodeSvg(svgRef.current, value.trim(), symbology, height, displayValue);
      setError(null);
    } catch {
      setError('Cannot render this barcode for the selected symbology');
      svgRef.current.innerHTML = '';
    }
  }, [value, symbology, height, displayValue]);

  const handlePrint = () => {
    const code = value.trim();
    if (!code) return;

    // Prefer the already-laid-out DOM SVG so bar widths and text positions are exact.
    let svgHtml = svgRef.current?.outerHTML ?? '';
    if (!svgHtml) {
      try {
        const temp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        renderBarcodeSvg(temp, code, symbology, 64, true);
        svgHtml = temp.outerHTML;
      } catch {
        svgHtml = '';
      }
    }

    if (!svgHtml) {
      toast.error('Could not render barcode for printing');
      return;
    }

    const title = productName || 'Product label';
    const meta = [sku && `SKU ${sku}`, priceLabel].filter(Boolean).join(' · ');
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #111; background: #fff; }
    .label { text-align: center; max-width: 280px; margin: 0 auto; padding: 8px; }
    .name { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
    .meta { font-size: 11px; color: #444; margin-bottom: 8px; }
    svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
    @media print {
      body { margin: 0; }
      .label { max-width: none; }
    }
  </style>
</head>
<body>
  <div class="label">
    ${productName ? `<div class="name">${escapeHtml(productName)}</div>` : ''}
    ${meta ? `<div class="meta">${escapeHtml(meta)}</div>` : ''}
    ${svgHtml}
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove();
      }, 1000);
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      toast.error('Could not initialize print frame');
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        toast.error('Print dialog could not be opened');
      } finally {
        cleanup();
      }
    }, 100);
  };

  if (!value.trim()) {
    return (
      <p className={cn('text-[11px] text-muted-foreground', className)}>No barcode to preview</p>
    );
  }

  return (
    <div className={cn('rounded-md border bg-white p-3 space-y-2', className)}>
      {(productName || sku) && (
        <div className="text-[11px] text-slate-700">
          {productName && <div className="font-medium truncate">{productName}</div>}
          {sku && <div className="font-mono text-muted-foreground">SKU {sku}</div>}
        </div>
      )}
      <div className="flex justify-center overflow-x-auto">
        <svg ref={svgRef} />
      </div>
      {error && <p className="text-[11px] text-destructive">{error}</p>}
      {showPrint && !error && (
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={handlePrint}>
          <Printer className="h-3.5 w-3.5 mr-1.5" />
          Print label
        </Button>
      )}
    </div>
  );
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
