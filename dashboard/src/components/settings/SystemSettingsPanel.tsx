import * as React from 'react';
import { Link } from '@tanstack/react-router';
import {
  Building2,
  ImagePlus,
  IndianRupee,
  Loader2,
  Moon,
  Percent,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  ScanBarcode,
  Shield,
  Sun,
  Trash2,
  Bell,
  FileText,
  MonitorSmartphone,
  Palette,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { SilentPrintSetup } from '@/components/settings/SilentPrintSetup';
import { useErpStore } from '@/store/useErpStore';
import type { ApiSystemSettings } from '@/types/api';

export type SettingsFormState = {
  businessName: string;
  brandName: string;
  brandLogoUrl: string;
  tagline: string;
  gstin: string;
  phone: string;
  email: string;
  currency: 'INR';
  timezone: string;
  defaultGstRate: 0 | 5 | 12 | 18;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  receiptHeader: string;
  receiptFooter: string;
  barcodeFormat: 'EAN-13' | 'CODE-128';
  barcodePrefix: string;
  printerWidth: '58mm' | '80mm';
  printCopies: number;
  autoPrintReceipt: boolean;
  lowStockAlertEnabled: boolean;
  expiryAlertEnabled: boolean;
  expiryWarningDays: number;
};

export const EMPTY_SETTINGS_FORM: SettingsFormState = {
  businessName: '',
  brandName: '',
  brandLogoUrl: '',
  tagline: '',
  gstin: '',
  phone: '',
  email: '',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  defaultGstRate: 0,
  invoicePrefix: 'FM-INV',
  nextInvoiceNumber: 1,
  receiptHeader: '',
  receiptFooter: '',
  barcodeFormat: 'EAN-13',
  barcodePrefix: '',
  printerWidth: '80mm',
  printCopies: 1,
  autoPrintReceipt: false,
  lowStockAlertEnabled: true,
  expiryAlertEnabled: true,
  expiryWarningDays: 30,
};

export function toSettingsForm(data: ApiSystemSettings): SettingsFormState {
  const gst = data.defaultGstRate;
  const defaultGstRate: 0 | 5 | 12 | 18 =
    gst === 0 || gst === 5 || gst === 12 || gst === 18 ? gst : 5;
  return {
    businessName: data.businessName,
    brandName: data.brandName,
    brandLogoUrl: data.brandLogoUrl ?? '',
    tagline: data.tagline ?? '',
    gstin: data.gstin ?? '',
    phone: data.phone ?? '',
    email: data.email ?? '',
    currency: 'INR',
    timezone: data.timezone || 'Asia/Kolkata',
    defaultGstRate,
    invoicePrefix: data.invoicePrefix,
    nextInvoiceNumber: data.nextInvoiceNumber || 1,
    receiptHeader: data.receiptHeader ?? '',
    receiptFooter: data.receiptFooter ?? '',
    barcodeFormat: data.barcodeFormat,
    barcodePrefix: data.barcodePrefix ?? '',
    printerWidth: data.printerWidth,
    printCopies: data.printCopies || 1,
    autoPrintReceipt: data.autoPrintReceipt,
    lowStockAlertEnabled: data.lowStockAlertEnabled,
    expiryAlertEnabled: data.expiryAlertEnabled,
    expiryWarningDays: data.expiryWarningDays,
  };
}

const NAV_SECTIONS = [
  { id: 'business', label: 'Business profile', icon: Building2 },
  { id: 'branding', label: 'Company branding', icon: Palette },
  { id: 'currency', label: 'Currency', icon: IndianRupee },
  { id: 'tax', label: 'Tax', icon: Percent },
  { id: 'invoice', label: 'Invoice', icon: FileText },
  { id: 'receipt', label: 'Receipt', icon: Receipt },
  { id: 'pos', label: 'POS', icon: MonitorSmartphone },
  { id: 'barcode', label: 'Barcode', icon: ScanBarcode },
  { id: 'printer', label: 'Printer', icon: Printer },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'roles', label: 'Roles & access', icon: Shield },
  { id: 'theme', label: 'Theme', icon: Sun },
  { id: 'danger', label: 'Demo reset', icon: RotateCcw },
] as const;

function brandInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'FM'
  );
}

function SectionShell({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-28 rounded-xl border border-border/80 bg-card shadow-sm"
    >
      <div className="flex items-start gap-3 border-b border-border/70 bg-muted/20 px-5 py-4">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 p-5 text-xs sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[10px] leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label
      className={cn(
        'col-span-full flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors',
        checked
          ? 'border-emerald-500/30 bg-emerald-500/5'
          : 'border-border bg-background hover:bg-muted/40',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="min-w-0">
        <span className="block text-xs font-medium text-foreground">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

type Props = {
  form: SettingsFormState;
  setForm: React.Dispatch<React.SetStateAction<SettingsFormState>>;
  canUpdate: boolean;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  isSaving: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onResetDemo: () => void;
  onSave: () => void;
  canManageRoles: boolean;
};

export function SystemSettingsPanel({
  form,
  setForm,
  canUpdate,
  isLoading,
  isError,
  errorMessage,
  isSaving,
  theme,
  onToggleTheme,
  onResetDemo,
  onSave,
  canManageRoles,
}: Props) {
  const organization = useErpStore((s) => s.organization);
  const logoInputRef = React.useRef<HTMLInputElement>(null);
  const [activeSection, setActiveSection] = React.useState<string>('business');

  React.useEffect(() => {
    const ids = NAV_SECTIONS.map((s) => s.id);
    const nodes = ids
      .map((id) => document.getElementById(id))
      .filter((n): n is HTMLElement => Boolean(n));
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) setActiveSection(visible[0].target.id);
      },
      { rootMargin: '-20% 0px -55% 0px', threshold: [0.15, 0.4, 0.7] },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [isLoading, isError]);

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file for the brand logo.');
      return;
    }
    if (file.size > 200 * 1024) {
      toast.error('Brand logo must be 200 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setForm((prev) => ({ ...prev, brandLogoUrl: result }));
    };
    reader.onerror = () => toast.error('Could not read logo file.');
    reader.readAsDataURL(file);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-dashed border-border bg-card/60">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Loading workspace settings…
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
        {errorMessage || 'Failed to load settings.'}
      </div>
    );
  }

  return (
    <div className="space-y-0">
      <div className="mb-5 overflow-hidden rounded-xl border border-border bg-gradient-to-br from-emerald-50/80 via-card to-card dark:from-emerald-950/30 dark:via-card dark:to-card">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {form.brandLogoUrl ? (
              <img
                src={form.brandLogoUrl}
                alt=""
                className="h-11 w-11 rounded-xl border border-border object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-sm">
                {brandInitials(form.brandName || form.businessName)}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">
                {form.brandName || form.businessName || 'Workspace settings'}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {form.businessName || 'Business profile'} · {form.currency} · {form.timezone}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-border bg-background/80 px-2.5 py-1 font-medium text-muted-foreground">
              GST {form.defaultGstRate}%
            </span>
            <span className="rounded-full border border-border bg-background/80 px-2.5 py-1 font-medium text-muted-foreground">
              {form.invoicePrefix}-{String(form.nextInvoiceNumber).padStart(4, '0')}
            </span>
            <span className="rounded-full border border-border bg-background/80 px-2.5 py-1 font-medium text-muted-foreground">
              {form.printerWidth} · {form.barcodeFormat}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block">
          <div className="sticky top-16 space-y-0.5 rounded-xl border border-border bg-card p-2 shadow-sm">
            <div className="px-2.5 pb-2 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Jump to
            </div>
            {NAV_SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => scrollToSection(id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors',
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-90" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {NAV_SECTIONS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => scrollToSection(id)}
                className={cn(
                  'shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium',
                  activeSection === id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-border bg-card text-muted-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <SectionShell
            id="business"
            icon={Building2}
            title="Business profile"
            description="Legal identity, contact details, and operating timezone for this organization."
          >
            <Field label="Business Name">
              <Input
                value={form.businessName}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              />
            </Field>
            <Field label="Tagline">
              <Input
                value={form.tagline}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={form.phone}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <Input
                value={form.email}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="Timezone" className="sm:col-span-2">
              <Select
                value={form.timezone}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="Asia/Dubai">Asia/Dubai</option>
                <option value="UTC">UTC</option>
              </Select>
            </Field>
          </SectionShell>

          <SectionShell
            id="branding"
            icon={Palette}
            title="Company branding"
            description="Sidebar mark and display name shown across the ERP shell."
          >
            <div className="col-span-full flex flex-col gap-4 rounded-lg border border-dashed border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              {form.brandLogoUrl ? (
                <img
                  src={form.brandLogoUrl}
                  alt={form.brandName || 'Brand logo'}
                  className="h-16 w-16 rounded-xl border border-border object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-emerald-600 text-base font-bold text-white shadow-sm">
                  {brandInitials(form.brandName)}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-xs font-medium text-foreground">Logo preview</div>
                <p className="text-[11px] text-muted-foreground">
                  Square PNG/JPG up to 200 KB, or paste a public image URL below.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleLogoFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canUpdate}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" /> Upload Logo
                  </Button>
                  {form.brandLogoUrl ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canUpdate}
                      onClick={() => setForm({ ...form, brandLogoUrl: '' })}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
            <Field label="Brand Name">
              <Input
                value={form.brandName}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                placeholder="24 Seven Retail"
              />
            </Field>
            <Field
              label="Brand Logo URL"
              hint={
                form.brandLogoUrl.startsWith('data:')
                  ? 'Uploaded image ready — save to apply in the sidebar.'
                  : undefined
              }
            >
              <Input
                value={form.brandLogoUrl.startsWith('data:') ? '' : form.brandLogoUrl}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, brandLogoUrl: e.target.value })}
                placeholder="https://…"
              />
            </Field>
          </SectionShell>

          <SectionShell
            id="currency"
            icon={IndianRupee}
            title="Currency settings"
            description="Workspace monetary unit. This deployment is configured for India."
          >
            <Field
              label="Default Currency"
              className="sm:col-span-2"
              hint="Currency is locked to INR for pricing, invoices, and reports."
            >
              <Select value="INR" disabled>
                <option value="INR">INR — Indian Rupee (₹)</option>
              </Select>
            </Field>
          </SectionShell>

          <SectionShell
            id="tax"
            icon={Percent}
            title="Tax configuration"
            description="GSTIN and the default GST slab used for catalog and POS defaults."
          >
            <Field label="GSTIN">
              <Input
                value={form.gstin}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                placeholder="04AABCF4512K1Z5"
              />
            </Field>
            <Field label="Default GST (%)">
              <Select
                value={String(form.defaultGstRate)}
                disabled={!canUpdate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultGstRate: Number(e.target.value) as 0 | 5 | 12 | 18,
                  })
                }
              >
                {[0, 5, 12, 18].map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </Select>
            </Field>
          </SectionShell>

          <SectionShell
            id="invoice"
            icon={FileText}
            title="Invoice settings"
            description="Document prefix and next sequence number for sales invoices."
          >
            <Field label="Invoice Prefix">
              <Input
                value={form.invoicePrefix}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              />
            </Field>
            <Field label="Next Invoice Number">
              <Input
                type="number"
                min={1}
                value={form.nextInvoiceNumber}
                disabled={!canUpdate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    nextInvoiceNumber: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />
            </Field>
          </SectionShell>

          <SectionShell
            id="receipt"
            icon={Receipt}
            title="Receipt customization"
            description="Header and footer text printed on thermal customer receipts."
          >
            <Field label="Receipt Header" className="sm:col-span-2">
              <Input
                value={form.receiptHeader}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
              />
            </Field>
            <Field label="Receipt Footer Note" className="sm:col-span-2">
              <Input
                value={form.receiptFooter}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              />
            </Field>
          </SectionShell>

          <SectionShell
            id="pos"
            icon={MonitorSmartphone}
            title="POS preferences"
            description="Checkout behaviour for the point-of-sale terminal."
          >
            <ToggleRow
              label="Auto-print receipt after sale"
              hint="Sends the receipt to the configured thermal printer when a sale completes."
              checked={form.autoPrintReceipt}
              disabled={!canUpdate}
              onChange={(autoPrintReceipt) => setForm({ ...form, autoPrintReceipt })}
            />
          </SectionShell>

          <SectionShell
            id="barcode"
            icon={ScanBarcode}
            title="Barcode settings"
            description="Symbology and optional country or company prefix for labels."
          >
            <Field label="Barcode Format">
              <Select
                value={form.barcodeFormat}
                disabled={!canUpdate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    barcodeFormat: e.target.value as 'EAN-13' | 'CODE-128',
                  })
                }
              >
                <option value="EAN-13">EAN-13</option>
                <option value="CODE-128">CODE-128</option>
              </Select>
            </Field>
            <Field label="Barcode Prefix">
              <Input
                value={form.barcodePrefix}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, barcodePrefix: e.target.value })}
                placeholder="890"
              />
            </Field>
          </SectionShell>

          <SectionShell
            id="printer"
            icon={Printer}
            title="Printer configuration"
            description="Thermal printer paper width and copy count for receipts."
          >
            <Field label="Thermal Printer Width">
              <Select
                value={form.printerWidth}
                disabled={!canUpdate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerWidth: e.target.value as '58mm' | '80mm',
                  })
                }
              >
                <option value="80mm">80mm</option>
                <option value="58mm">58mm</option>
              </Select>
            </Field>
            <Field label="Print Copies">
              <Select
                value={String(form.printCopies)}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, printCopies: Number(e.target.value) || 1 })}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <SilentPrintSetup organization={organization} />
          </SectionShell>

          <SectionShell
            id="notifications"
            icon={Bell}
            title="Notification preferences"
            description="Operational alerts for stock levels and batch expiry windows."
          >
            <ToggleRow
              label="Low-stock alerts"
              hint="Surface products at or below their min stock level in Notifications."
              checked={form.lowStockAlertEnabled}
              disabled={!canUpdate}
              onChange={(lowStockAlertEnabled) => setForm({ ...form, lowStockAlertEnabled })}
            />
            <ToggleRow
              label="Expiry alerts"
              hint="Surface batches approaching or past expiry in Notifications."
              checked={form.expiryAlertEnabled}
              disabled={!canUpdate}
              onChange={(expiryAlertEnabled) => setForm({ ...form, expiryAlertEnabled })}
            />
            <Field label="Expiry warning window (days)" className="sm:col-span-2">
              <Input
                type="number"
                min={1}
                max={365}
                value={form.expiryWarningDays}
                disabled={!canUpdate || !form.expiryAlertEnabled}
                onChange={(e) =>
                  setForm({
                    ...form,
                    expiryWarningDays: Math.min(365, Math.max(1, Number(e.target.value) || 30)),
                  })
                }
              />
            </Field>
          </SectionShell>

          <SectionShell
            id="roles"
            icon={Shield}
            title="Roles and permissions"
            description="RBAC templates and staff grants are managed from Staff & Roles."
          >
            <div className="col-span-full flex flex-col gap-3 rounded-lg border border-border bg-muted/15 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Assign organization and outlet roles, reset passwords, and review permission grants.
              </p>
              {canManageRoles ? (
                <Link
                  to="/staff"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Open Staff &amp; Roles
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <span className="text-[11px] text-muted-foreground">You do not have staff access.</span>
              )}
            </div>
          </SectionShell>

          <SectionShell
            id="theme"
            icon={theme === 'dark' ? Moon : Sun}
            title="Theme preferences"
            description="Personal UI theme for this browser only — does not affect other users."
          >
            <div className="col-span-full flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={theme === 'light' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  if (theme !== 'light') onToggleTheme();
                }}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </Button>
              <Button
                type="button"
                variant={theme === 'dark' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  if (theme !== 'dark') onToggleTheme();
                }}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </Button>
            </div>
          </SectionShell>

          <SectionShell
            id="danger"
            icon={RotateCcw}
            title="Mock data reset"
            description="Clears the browser demo dataset only. Live Fastify and PostgreSQL data is never deleted."
          >
            <div className="col-span-full rounded-lg border border-red-200/80 bg-red-50/50 px-4 py-3 dark:border-red-900/40 dark:bg-red-950/20">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  onResetDemo();
                  toast.success('Local demo dataset reset to defaults.');
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
              </Button>
            </div>
          </SectionShell>
        </div>
      </div>

      <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-md backdrop-blur">
        <div className="min-w-0 text-[11px] text-muted-foreground">
          {canUpdate
            ? 'Changes apply organization-wide after you save.'
            : 'You have read-only access to system settings.'}
        </div>
        <Button
          size="sm"
          className="min-w-[132px]"
          disabled={!canUpdate || isSaving}
          onClick={() => {
            if (!form.businessName.trim() || !form.brandName.trim() || !form.invoicePrefix.trim()) {
              toast.error('Business name, brand name, and invoice prefix are required.');
              return;
            }
            onSave();
          }}
        >
          {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Settings
        </Button>
      </div>
    </div>
  );
}
