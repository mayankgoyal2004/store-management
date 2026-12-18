import * as React from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Utensils,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import {
  getPrintServiceStatus,
  listPrintServicePrinters,
  PRINT_SERVICE_DOWNLOAD_URL,
  PRINT_SERVICE_URL,
  savePrintServiceConfig,
  sendTestPrint,
  type PrintServicePrinter,
} from '@/lib/printService';
import type { ApiOrganization } from '@/types/api';

interface SilentPrintSetupProps {
  organization?: ApiOrganization | null;
}

export function SilentPrintSetup({ organization }: SilentPrintSetupProps) {
  const [status, setStatus] = React.useState<'checking' | 'online' | 'offline'>('checking');
  const [printers, setPrinters] = React.useState<PrintServicePrinter[]>([]);
  const [receiptPrinter, setReceiptPrinter] = React.useState('');
  const [kotPrinter, setKotPrinter] = React.useState('');
  const [refreshing, setRefreshing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState<'receipt' | 'kot' | null>(null);

  const checkService = React.useCallback(async (quiet = false) => {
    if (!quiet) setStatus('checking');
    const data = await getPrintServiceStatus();
    if (!data) {
      setStatus('offline');
      return;
    }
    setStatus('online');
    setPrinters(data.availablePrinters || []);
    setReceiptPrinter(data.receiptPrinter === '(OS default)' ? '' : data.receiptPrinter);
    setKotPrinter(data.kotPrinter === '(same as receipt)' ? '' : data.kotPrinter);
  }, []);

  React.useEffect(() => {
    void checkService();
  }, [checkService]);

  const handleRefreshPrinters = async () => {
    setRefreshing(true);
    try {
      const list = await listPrintServicePrinters();
      setPrinters(list);
      toast.success('Printer list refreshed');
    } catch {
      toast.error('Could not reach local print service');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await savePrintServiceConfig({ receiptPrinter, kotPrinter });
      toast.success('Desktop thermal printer settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save printer settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (type: 'receipt' | 'kot') => {
    setTesting(type);
    try {
      await sendTestPrint(type, organization);
      toast.success(`Test ${type.toUpperCase()} sent to thermal printer`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Test ${type} failed`);
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="sm:col-span-2 rounded-lg border border-border bg-muted/30 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-foreground">
            Silent Desktop Print Service
          </div>
          <p className="text-[11px] text-muted-foreground">
            1-click thermal printing via local tray service ({PRINT_SERVICE_URL}). Falls back to
            browser print dialog when offline.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void checkService()}
          disabled={status === 'checking'}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
          Check status
        </Button>
      </div>

      {status === 'checking' && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking local print service…
        </div>
      )}

      {status === 'offline' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>
              Desktop print service offline on {PRINT_SERVICE_URL}. Browser print fallback stays
              active.
            </span>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11px] text-muted-foreground">
            <li>
              Run <strong>FreshMart Print Service</strong> on this POS terminal (or{' '}
              <code>npm start</code> inside <code>print-service/</code>).
            </li>
            <li>Verify the tray icon is running, then click Check status.</li>
          </ol>
          {PRINT_SERVICE_DOWNLOAD_URL && (
            <a
              href={PRINT_SERVICE_DOWNLOAD_URL}
              download
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              Download FreshMart Print Service (Windows)
            </a>
          )}
          {typeof window !== 'undefined' && window.location.protocol === 'https:' && (
            <div className="rounded-md border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground space-y-1">
              <div className="font-semibold text-foreground">HTTPS Site Permission</div>
              <p>
                If the tray app is running on this PC but shows offline over HTTPS, allow{' '}
                <strong>Insecure content</strong> in browser Site Settings for this domain and
                reload.
              </p>
            </div>
          )}
        </div>
      )}

      {status === 'online' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Online · Connected to local print service ({printers.length} printers found)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-muted-foreground">
                Receipt Printer
              </label>
              <Select
                value={receiptPrinter}
                onChange={(e) => setReceiptPrinter(e.target.value)}
              >
                <option value="">OS Default / Auto-detect Thermal</option>
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                    {p.isDefault ? ' (default)' : ''}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-muted-foreground">
                Cafe KOT Printer
              </label>
              <Select value={kotPrinter} onChange={(e) => setKotPrinter(e.target.value)}>
                <option value="">Same as Receipt Printer</option>
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                    {p.isDefault ? ' (default)' : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={() => void handleRefreshPrinters()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Printers
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Save Printer Mapping
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing !== null}
              onClick={() => void handleTest('receipt')}
            >
              {testing === 'receipt' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
              Test Receipt
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing !== null}
              onClick={() => void handleTest('kot')}
            >
              {testing === 'kot' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Utensils className="h-3.5 w-3.5" />
              )}
              Test KOT
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
