import * as React from 'react';
import * as XLSX from 'xlsx';
import { ColumnDef } from '@tanstack/react-table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Archive,
  Download,
  Edit2,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Store as StoreIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiProduct, ApiProductUnit } from '@/types/api';
import { BarcodeLabel } from '@/components/barcode/BarcodeLabel';
import { BarcodeScanInput } from '@/components/barcode/BarcodeScanInput';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { DataTable } from '@/components/ui/data-table';
import { VegBadge } from '@/components/ui/veg-badge';
import { formatINR, useDebouncedValue } from '@/lib/utils';
import {
  PRODUCT_UNIT_OPTIONS,
  downloadProductExport,
  downloadProductImportTemplate,
  formatUnitLabel,
  parseProductUnit,
} from '@/lib/productExcel';

function optionalNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

type CsvImportRow = {
  name: string;
  sku?: string;
  barcode: string;
  hsnCode: string;
  category: string;
  brand: string;
  unit: string;
  label: string;
  purchasePrice?: number;
  sellingPrice: number;
  mrp: number;
  taxRate: number;
  minStockLevel?: number;
  currentStock: number | null;
  batchNumber: string;
  expiryDate: string;
  storeSellingPrice: number | null;
};

function excelDateToIso(raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed) return '';
    const mm = String(parsed.m).padStart(2, '0');
    const dd = String(parsed.d).padStart(2, '0');
    return `${parsed.y}-${mm}-${dd}`;
  }
  const text = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return '';
}

function parseProductExcel(buffer: ArrayBuffer): CsvImportRow[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
    raw: true,
  });
  const rows: CsvImportRow[] = [];
  for (const raw of rawRows) {
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      norm[k.trim().toLowerCase()] = v;
    }
    const name = String(norm.name ?? '').trim();
    if (!name) continue;
    const sku = String(norm.sku ?? '').trim().toUpperCase();
    const purchasePrice = optionalNumber(norm.purchaseprice ?? norm['purchase price']);
    const sellingPrice = optionalNumber(norm.sellingprice ?? norm['selling price']) ?? 0;
    const mrp = optionalNumber(norm.mrp) ?? sellingPrice;
    const taxRate = optionalNumber(norm.taxrate ?? norm['tax rate'] ?? norm.gst) ?? 0;
    const minStockLevel = optionalNumber(norm.minstocklevel ?? norm['min stock level']);
    const label = String(
      norm.label ?? norm.packsize ?? norm['pack size'] ?? norm.variant ?? '',
    ).trim();
    const currentStock =
      optionalNumber(
        norm.currentstock ??
          norm['current stock'] ??
          norm.openingqty ??
          norm['opening qty'] ??
          norm.stock,
      ) ?? null;
    const storeSellingPrice =
      optionalNumber(
        norm.storesellingprice ??
          norm['store selling price'] ??
          norm.sellingpriceoverride ??
          norm['selling price override'],
      ) ?? null;
    rows.push({
      name,
      ...(sku ? { sku } : {}),
      barcode: String(norm.barcode ?? '').trim(),
      hsnCode: String(norm.hsncode ?? norm.hsn ?? norm['hsn code'] ?? '').trim(),
      category: String(norm.category ?? '').trim(),
      brand: String(norm.brand ?? '').trim(),
      unit: String(norm.unit ?? norm.baseunit ?? norm['base unit'] ?? 'PACK').trim() || 'PACK',
      label,
      ...(purchasePrice !== undefined ? { purchasePrice } : {}),
      sellingPrice,
      mrp,
      taxRate,
      ...(minStockLevel !== undefined ? { minStockLevel } : {}),
      currentStock: currentStock != null && currentStock >= 0 ? currentStock : null,
      batchNumber: String(norm.batchnumber ?? norm['batch number'] ?? norm.batch ?? '').trim(),
      expiryDate: excelDateToIso(norm.expirydate ?? norm['expiry date'] ?? norm.expiry),
      storeSellingPrice,
    });
  }
  return rows;
}

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name is required').max(160, 'Name is too long'),
    sku: z
      .string()
      .trim()
      .max(60, 'SKU is too long')
      .optional()
      .or(z.literal(''))
      .refine(
        (v) => !v || (v.length >= 2 && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v)),
        'SKU must be at least 2 chars using letters, numbers, - and _',
      ),
    barcode: z
      .string()
      .trim()
      .max(64, 'Barcode is too long')
      .optional()
      .or(z.literal('')),
    hsnCode: z.string().trim().max(16, 'HSN is too long').optional().or(z.literal('')),
    categoryId: z.string().min(1, 'Category is required'),
    brandId: z.string().min(1, 'Brand is required'),
    baseUnit: z.enum(['PCS', 'KG', 'G', 'L', 'ML', 'PACK', 'BOX', 'DOZEN']),
    variant: z.string().trim().max(80, 'Pack size / label is too long').optional().or(z.literal('')),
    catalogKind: z.enum(['GROCERY', 'CAFE']).default('GROCERY'),
    isVeg: z.boolean().default(true),
    purchasePrice: z
      .union([z.literal(''), z.coerce.number({ invalid_type_error: 'Enter a valid purchase price' }).min(0, 'Must be non-negative')])
      .optional(),
    sellingPrice: z.coerce
      .number({ invalid_type_error: 'Enter a valid selling price' })
      .positive('Selling price must be greater than 0'),
    mrp: z.union([z.literal(''), z.coerce.number().min(0, 'MRP must be non-negative')]).optional(),
    taxRate: z
      .union([z.literal(''), z.coerce.number({ invalid_type_error: 'Enter a valid tax rate' }).min(0).max(100, 'Tax rate max is 100%')])
      .optional(),
    minStockLevel: z
      .union([
        z.literal(''),
        z.coerce.number({ invalid_type_error: 'Enter a valid min stock' }).min(0, 'Must be non-negative'),
      ])
      .optional(),
    openingQty: z
      .union([
        z.literal(''),
        z.coerce.number({ invalid_type_error: 'Enter a valid stock qty' }).min(0, 'Must be non-negative'),
      ])
      .optional(),
    batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
    expiryDate: z.string().optional().or(z.literal('')),
    storeSellingPrice: z
      .union([
        z.literal(''),
        z.coerce.number({ invalid_type_error: 'Enter a valid store price' }).min(0, 'Must be non-negative'),
      ])
      .optional(),
    trackBatches: z.boolean().default(true),
    requiresExpiry: z.boolean().default(false),
  })
  .superRefine((vals, ctx) => {
    if (vals.mrp !== '' && vals.mrp !== undefined && Number(vals.mrp) < vals.sellingPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'MRP should be greater than or equal to selling price',
        path: ['mrp'],
      });
    }
  });

type ProductFormValues = z.infer<typeof productSchema>;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-[11px] text-destructive">{message}</p>;
}

export function ProductsPage() {
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission } = useErpStore();
  const { scopedStoreId, isAllOutlets, scopeLabel, accessibleStores } = useOutletScope();
  const locationSearch = useRouterState({ select: (s) => s.location.searchStr || '' });
  const catalogKindFromUrl = React.useMemo(() => {
    const params = new URLSearchParams(
      locationSearch.startsWith('?') ? locationSearch.slice(1) : locationSearch
    );
    const kind = params.get('catalogKind');
    return kind === 'CAFE' || kind === 'GROCERY' ? kind : 'GROCERY';
  }, [locationSearch]);

  const canCreate = hasApiPermission('PRODUCT:CREATE');
  const canUpdate = hasApiPermission('PRODUCT:UPDATE');
  const canArchive = hasApiPermission('PRODUCT:ARCHIVE');
  const canReadStoreProducts = hasApiPermission('STORE_PRODUCT:READ');
  const canUpdateStoreProducts = hasApiPermission('STORE_PRODUCT:UPDATE');

  const [search, setSearch] = React.useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [catFilter, setCatFilter] = React.useState('ALL');
  const [brandFilter, setBrandFilter] = React.useState('ALL');
  const [catalogKindFilter, setCatalogKindFilter] = React.useState<'GROCERY' | 'CAFE'>(catalogKindFromUrl);
  const [includeArchived, setIncludeArchived] = React.useState(false);

  React.useEffect(() => {
    setCatalogKindFilter(catalogKindFromUrl);
  }, [catalogKindFromUrl]);
  const [skuGenerating, setSkuGenerating] = React.useState(false);
  const [barcodeGenerating, setBarcodeGenerating] = React.useState(false);
  const [labelProduct, setLabelProduct] = React.useState<ApiProduct | null>(null);
  const [preparingImport, setPreparingImport] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<ApiProduct | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [selectedRows, setSelectedRows] = React.useState<ApiProduct[]>([]);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importPreview, setImportPreview] = React.useState<CsvImportRow[]>([]);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApiProduct | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  /** Outlet used for StoreProduct link (POS catalog). Header scope wins; picker used when All Outlets. */
  const [formLinkStoreId, setFormLinkStoreId] = React.useState('');

  // Outlet Override Dialog
  const [overrideProduct, setOverrideProduct] = React.useState<ApiProduct | null>(null);
  const [overrideStoreId, setOverrideStoreId] = React.useState('');
  const [overrideAvailable, setOverrideAvailable] = React.useState(true);
  const [overridePrice, setOverridePrice] = React.useState('');
  const [overrideMinStock, setOverrideMinStock] = React.useState('');
  const [overrideError, setOverrideError] = React.useState<string | null>(null);
  const [overrideConfigured, setOverrideConfigured] = React.useState(false);

  const productsQuery = useQuery({
    queryKey: [
      'products',
      authUser?.id,
      scopedStoreId ?? 'ALL',
      catFilter,
      brandFilter,
      catalogKindFilter,
      includeArchived,
      debouncedSearch.trim(),
    ],
    queryFn: () =>
      erpApi.listProducts({
        page: 1,
        limit: 100,
        storeId: scopedStoreId,
        categoryId: catFilter !== 'ALL' ? catFilter : undefined,
        brandId: brandFilter !== 'ALL' ? brandFilter : undefined,
        catalogKind: catalogKindFilter,
        search: debouncedSearch.trim() || undefined,
        isActive: includeArchived ? undefined : 'true',
      }),
    enabled: Boolean(authUser?.id),
    staleTime: 0,
    refetchOnMount: 'always',
    placeholderData: (prev) => prev,
  });

  /** Outlet that receives the StoreProduct link so the SKU appears in POS. */
  const createOutletId = scopedStoreId || formLinkStoreId || '';

  const invalidateProductQueries = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['store-products'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['pos-store-products'] });
    void queryClient.invalidateQueries({ queryKey: ['pos-stock-balances'] });
  }, [queryClient]);

  const ensureOutletLink = React.useCallback(
    async (
      storeId: string,
      productId: string,
      opts: {
        isAvailable?: boolean;
        sellingPriceOverride?: number | null;
        minStockLevelOverride?: number | null;
      } = {},
    ) => {
      await erpApi.upsertStoreProduct(storeId, productId, {
        isAvailable: opts.isAvailable ?? true,
        sellingPriceOverride: opts.sellingPriceOverride ?? null,
        minStockLevelOverride: opts.minStockLevelOverride ?? null,
      });
    },
    [],
  );

  const categoriesQuery = useQuery({
    queryKey: ['categories', authUser?.id, 'active'],
    queryFn: () => erpApi.listCategories({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id && hasApiPermission('CATEGORY:READ')),
  });

  const brandsQuery = useQuery({
    queryKey: ['brands', authUser?.id, 'active'],
    queryFn: () => erpApi.listBrands({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id && hasApiPermission('BRAND:READ')),
  });

  const storeOverrideQuery = useQuery({
    queryKey: ['store-products', authUser?.id, overrideStoreId, overrideProduct?.id],
    queryFn: () =>
      erpApi.listStoreProducts(overrideStoreId, {
        productId: overrideProduct!.id,
        limit: 1,
      }),
    enabled: Boolean(
      authUser?.id &&
        overrideProduct &&
        overrideStoreId &&
        (canReadStoreProducts || canUpdateStoreProducts),
    ),
    staleTime: 0,
  });

  const categories = categoriesQuery.data?.data ?? [];
  const brands = brandsQuery.data?.data ?? [];
  const overrideStores = accessibleStores.filter(
    (s) =>
      hasApiPermission('STORE_PRODUCT:READ', s.id) ||
      hasApiPermission('STORE_PRODUCT:UPDATE', s.id),
  );
  const canEditOverride = Boolean(
    overrideStoreId && hasApiPermission('STORE_PRODUCT:UPDATE', overrideStoreId),
  );

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      sku: '',
      barcode: '',
      hsnCode: '',
      categoryId: '',
      brandId: '',
      baseUnit: 'PACK',
      variant: '',
      catalogKind: 'GROCERY',
      isVeg: true,
      purchasePrice: 0,
      sellingPrice: 0,
      mrp: '',
      taxRate: 0,
      minStockLevel: 0,
      openingQty: '',
      batchNumber: '',
      expiryDate: '',
      storeSellingPrice: '',
      trackBatches: false,
      requiresExpiry: false,
    },
  });

  const watchedCategoryId = form.watch('categoryId');
  const watchedBarcode = form.watch('barcode');

  const canReadSettings = hasApiPermission('SETTING:READ');
  const settingsQuery = useQuery({
    queryKey: ['settings', authUser?.id],
    queryFn: () => erpApi.getSettings(),
    enabled: Boolean(authUser?.id && canReadSettings),
    staleTime: 60_000,
  });
  const barcodeFormat = settingsQuery.data?.data.barcodeFormat ?? 'EAN-13';

  const openCreate = () => {
    const defaultOutlet =
      scopedStoreId ||
      accessibleStores.find((s) => hasApiPermission('PRODUCT:CREATE', s.id))?.id ||
      accessibleStores[0]?.id ||
      '';
    if (!defaultOutlet) {
      toast.error('No outlet available. Assign a store before creating a product.');
      return;
    }
    if (categories.length === 0 || brands.length === 0) {
      toast.error('Add at least one category and brand before creating products.');
      return;
    }
    setEditing(null);
    setFormError(null);
    setFormLinkStoreId(defaultOutlet);
    form.reset({
      name: '',
      sku: '',
      barcode: '',
      hsnCode: '',
      categoryId: categories[0]?.id || '',
      brandId: brands[0]?.id || '',
      baseUnit: catalogKindFilter === 'CAFE' ? 'PCS' : 'PACK',
      variant: '',
      catalogKind: catalogKindFilter,
      isVeg: true,
      purchasePrice: 0,
      sellingPrice: 0,
      mrp: '',
      taxRate: 0,
      minStockLevel: 0,
      openingQty: '',
      batchNumber: '',
      expiryDate: '',
      storeSellingPrice: '',
      trackBatches: catalogKindFilter !== 'CAFE',
      requiresExpiry: false,
    });
    setFormOpen(true);
  };

  const generateSku = async () => {
    const categoryId = form.getValues('categoryId');
    if (!categoryId) {
      form.setError('categoryId', { message: 'Select a category before generating SKU' });
      return;
    }
    setSkuGenerating(true);
    setFormError(null);
    try {
      const res = await erpApi.suggestProductSku(categoryId);
      form.setValue('sku', res.data.sku, { shouldValidate: true, shouldDirty: true });
      form.clearErrors('sku');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to generate SKU';
      toast.error(msg);
    } finally {
      setSkuGenerating(false);
    }
  };

  const generateBarcode = async () => {
    setBarcodeGenerating(true);
    setFormError(null);
    try {
      const res = await erpApi.suggestProductBarcode();
      form.setValue('barcode', res.data.barcode, { shouldValidate: true, shouldDirty: true });
      form.clearErrors('barcode');
      toast.success(`Generated ${res.data.format} barcode`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to generate barcode';
      toast.error(msg);
    } finally {
      setBarcodeGenerating(false);
    }
  };

  const openEdit = (p: ApiProduct) => {
    setEditing(p);
    setFormError(null);
    setFormLinkStoreId(
      scopedStoreId ||
        accessibleStores.find((s) => hasApiPermission('STORE_PRODUCT:UPDATE', s.id))?.id ||
        accessibleStores[0]?.id ||
        '',
    );
    form.reset({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode ?? '',
      hsnCode: p.hsnCode ?? '',
      categoryId: p.categoryId,
      brandId: p.brandId,
      baseUnit: p.baseUnit,
      variant: p.variant ?? '',
      catalogKind: p.catalogKind ?? 'GROCERY',
      isVeg: p.isVeg ?? true,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      mrp: p.mrp ?? '',
      taxRate: p.taxRate,
      minStockLevel: p.minStockLevel,
      openingQty: '',
      batchNumber: '',
      expiryDate: '',
      storeSellingPrice: p.storeAvailability?.sellingPriceOverride ?? '',
      trackBatches: p.trackBatches,
      requiresExpiry: p.requiresExpiry,
    });
    setFormOpen(true);
  };

  const resetOverrideFields = (defaults?: {
    isAvailable?: boolean;
    sellingPriceOverride?: number | null;
    minStockLevelOverride?: number | null;
    configured?: boolean;
  }) => {
    setOverrideAvailable(defaults?.isAvailable ?? true);
    setOverridePrice(
      defaults?.sellingPriceOverride != null ? String(defaults.sellingPriceOverride) : '',
    );
    setOverrideMinStock(
      defaults?.minStockLevelOverride != null ? String(defaults.minStockLevelOverride) : '',
    );
    setOverrideConfigured(Boolean(defaults?.configured));
    setOverrideError(null);
  };

  const openOverrideDialog = (p: ApiProduct) => {
    const stores = accessibleStores.filter(
      (s) =>
        hasApiPermission('STORE_PRODUCT:READ', s.id) ||
        hasApiPermission('STORE_PRODUCT:UPDATE', s.id),
    );
    if (stores.length === 0) {
      toast.error('No outlets available for product availability overrides.');
      return;
    }
    const preferred =
      scopedStoreId && stores.some((s) => s.id === scopedStoreId)
        ? scopedStoreId
        : stores[0].id;
    setOverrideProduct(p);
    setOverrideStoreId(preferred);
    resetOverrideFields();
  };

  React.useEffect(() => {
    if (!overrideProduct || !overrideStoreId) return;
    if (storeOverrideQuery.isFetching) return;
    if (storeOverrideQuery.isError) {
      setOverrideError(
        storeOverrideQuery.error instanceof ApiError
          ? storeOverrideQuery.error.message
          : 'Failed to load outlet availability',
      );
      return;
    }
    if (!storeOverrideQuery.data) return;
    const match = storeOverrideQuery.data.data.find(
      (item) => item.productId === overrideProduct.id && item.storeId === overrideStoreId,
    );
    if (match) {
      resetOverrideFields({
        isAvailable: match.isAvailable,
        sellingPriceOverride: match.sellingPriceOverride,
        minStockLevelOverride: match.minStockLevelOverride,
        configured: true,
      });
    } else {
      resetOverrideFields({ isAvailable: true, configured: false });
    }
  }, [
    overrideProduct,
    overrideStoreId,
    storeOverrideQuery.data,
    storeOverrideQuery.isFetching,
    storeOverrideQuery.isError,
    storeOverrideQuery.error,
  ]);

  const saveMut = useMutation({
    mutationFn: async (vals: ProductFormValues) => {
      const batchNumber = vals.batchNumber?.trim() ? vals.batchNumber.trim() : null;
      const expiryDate = vals.expiryDate?.trim() ? vals.expiryDate.trim() : null;
      const trackBatches =
        vals.trackBatches || vals.requiresExpiry || Boolean(batchNumber) || Boolean(expiryDate);
      const openingQty =
        vals.openingQty === '' || vals.openingQty === undefined
          ? null
          : Number(vals.openingQty);
      const storeSellingPrice =
        vals.storeSellingPrice === '' || vals.storeSellingPrice === undefined
          ? null
          : Number(vals.storeSellingPrice);

      if (!editing && openingQty != null && openingQty > 0 && trackBatches && !batchNumber) {
        throw new ApiError(
          400,
          'Batch number is required when Track Batches is on and current stock is set',
        );
      }

      const payload = {
        categoryId: Number(vals.categoryId),
        brandId: Number(vals.brandId),
        sku: vals.sku?.trim() ? vals.sku.trim().toUpperCase() : undefined,
        barcode: vals.barcode?.trim() ? vals.barcode.trim() : null,
        hsnCode: vals.hsnCode?.trim() ? vals.hsnCode.trim() : null,
        name: vals.name.trim(),
        variant: vals.variant?.trim() ? vals.variant.trim() : null,
        catalogKind: vals.catalogKind,
        unitQuantity: null as number | null,
        isVeg: vals.isVeg,
        baseUnit: vals.baseUnit,
        isWeightBased: vals.baseUnit === 'KG' || vals.baseUnit === 'G',
        trackBatches,
        requiresExpiry: vals.requiresExpiry || Boolean(expiryDate),
        purchasePrice:
          vals.purchasePrice === '' || vals.purchasePrice === undefined
            ? 0
            : Number(vals.purchasePrice),
        sellingPrice: Number(vals.sellingPrice),
        mrp: vals.mrp === '' || vals.mrp === undefined ? null : Number(vals.mrp),
        taxRate:
          vals.taxRate === '' || vals.taxRate === undefined ? 0 : Number(vals.taxRate),
        minStockLevel:
          vals.minStockLevel === '' || vals.minStockLevel === undefined
            ? 0
            : Number(vals.minStockLevel),
      };

      const linkStoreId = scopedStoreId || formLinkStoreId || '';
      if (!linkStoreId) {
        throw new ApiError(400, 'Select an outlet to link this product for POS');
      }
      if (!hasApiPermission('PRODUCT:CREATE', linkStoreId) && !editing) {
        throw new ApiError(403, 'You do not have permission to create products at this outlet');
      }

      if (editing) {
        const updated = await erpApi.updateProduct(editing.id, payload);
        // Keep / create StoreProduct so the SKU stays visible in POS for this outlet.
        if (canUpdateStoreProducts || !editing.storeAvailability) {
          try {
            await ensureOutletLink(linkStoreId, editing.id, {
              isAvailable: editing.storeAvailability?.isAvailable ?? true,
              sellingPriceOverride: storeSellingPrice,
              minStockLevelOverride:
                editing.storeAvailability?.minStockLevelOverride ?? null,
            });
          } catch (linkErr) {
            if (!(linkErr instanceof ApiError && linkErr.status === 403)) throw linkErr;
          }
        }
        return updated;
      }

      const created = await erpApi.createProduct({
        ...payload,
        storeId: Number(linkStoreId),
        sellingPriceOverride: storeSellingPrice,
        openingQty,
        batchNumber,
        expiryDate,
      });

      // Backend create already inserts StoreProduct; upsert keeps isAvailable=true for POS.
      try {
        await ensureOutletLink(linkStoreId, created.data.id, {
          isAvailable: true,
          sellingPriceOverride: storeSellingPrice,
        });
      } catch {
        // PRODUCT:CREATE already linked the outlet; STORE_PRODUCT:UPDATE may be missing.
      }

      return created;
    },
    onSuccess: (res) => {
      const sku = res.data?.sku;
      const stockOpening =
        res && typeof res === 'object' && 'stockOpening' in res
          ? (res.stockOpening as { posted?: boolean; message?: string } | undefined)
          : undefined;
      const outletName =
        accessibleStores.find((s) => s.id === (scopedStoreId || formLinkStoreId))?.name ||
        'outlet';
      if (editing) {
        toast.success('Product updated.');
      } else if (stockOpening && stockOpening.posted === false && stockOpening.message) {
        toast.warning(stockOpening.message);
      } else if (stockOpening?.posted) {
        toast.success(
          sku
            ? `Product linked to ${outletName} with stock (${sku}).`
            : `Product linked to ${outletName} with stock.`,
        );
      } else {
        toast.success(
          sku
            ? `Product linked to ${outletName} for POS (${sku}).`
            : `Product linked to ${outletName} for POS.`,
        );
      }
      setFormOpen(false);
      invalidateProductQueries();
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to save product';
      setFormError(msg);
      if (err instanceof ApiError && err.errors) {
        for (const [field, messages] of Object.entries(err.errors)) {
          const message = messages?.[0];
          if (!message) continue;
          if (field in form.getValues()) {
            form.setError(field as keyof ProductFormValues, { message });
          }
        }
      }
      toast.error(msg);
    },
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveProduct(id),
    onSuccess: () => {
      toast.success('Product archived.');
      setIncludeArchived(true);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Archive failed'),
  });

  const restoreMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreProduct(id),
    onSuccess: () => {
      toast.success('Product restored.');
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Restore failed'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => erpApi.deleteProduct(id),
    onSuccess: (res) => {
      toast.success(res.message || 'Product permanently deleted.');
      setDeleteTarget(null);
      invalidateProductQueries();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Delete failed'),
  });

  const bulkArchiveMut = useMutation({
    mutationFn: (ids: string[]) => erpApi.bulkArchiveProducts(ids),
    onSuccess: (res) => {
      toast.success(`Archived ${res.data.archived} product(s)${res.data.skipped ? ` (${res.data.skipped} already archived)` : ''}.`);
      setSelectedRows([]);
      setIncludeArchived(true);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Bulk archive failed'),
  });

  const bulkDeleteMut = useMutation({
    mutationFn: (ids: string[]) => erpApi.bulkDeleteProducts(ids),
    onSuccess: (res) => {
      const skipped = res.data.skipped ?? [];
      if (res.data.deleted > 0) {
        toast.success(`Permanently deleted ${res.data.deleted} product(s).`);
      }
      if (skipped.length > 0) {
        toast.message(
          `${skipped.length} skipped: ${skipped
            .slice(0, 3)
            .map((s) => `${s.sku} (${s.message})`)
            .join('; ')}${skipped.length > 3 ? '…' : ''}`,
        );
      }
      if (res.data.deleted === 0 && skipped.length === 0) {
        toast.message('No products deleted.');
      }
      setBulkDeleteOpen(false);
      setSelectedRows([]);
      invalidateProductQueries();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Bulk delete failed'),
  });

  const importMut = useMutation({
    mutationFn: (items: Parameters<typeof erpApi.importProducts>[0]['items']) => {
      if (!createOutletId) {
        throw new ApiError(400, 'Select an outlet to link imported products for POS');
      }
      return erpApi.importProducts({ storeId: Number(createOutletId), items });
    },
    onSuccess: (res) => {
      const outletName =
        accessibleStores.find((s) => s.id === createOutletId)?.name || 'outlet';
      toast.success(
        `Imported ${res.data.imported} product(s) linked to ${outletName} (${res.data.skipped} skipped).`,
      );
      if (res.data.errors?.length) {
        toast.message(`First issue: ${res.data.errors[0].sku} — ${res.data.errors[0].message}`);
      }
      setImportPreview([]);
      setImportOpen(false);
      invalidateProductQueries();
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Excel import failed'),
  });

  const overrideMut = useMutation({
    mutationFn: () => {
      const priceRaw = overridePrice.trim();
      const minStockRaw = overrideMinStock.trim();
      if (priceRaw !== '') {
        const n = Number(priceRaw);
        if (!Number.isFinite(n) || n < 0) {
          throw new ApiError(400, 'Selling price override must be a non-negative number');
        }
      }
      if (minStockRaw !== '') {
        const n = Number(minStockRaw);
        if (!Number.isFinite(n) || n < 0) {
          throw new ApiError(400, 'Min stock override must be a non-negative number');
        }
      }
      return erpApi.upsertStoreProduct(overrideStoreId, overrideProduct!.id, {
        isAvailable: overrideAvailable,
        sellingPriceOverride: priceRaw === '' ? null : Number(priceRaw),
        minStockLevelOverride: minStockRaw === '' ? null : Number(minStockRaw),
      });
    },
    onSuccess: (res) => {
      const status = res.data.isAvailable ? 'available' : 'unavailable';
      toast.success(`Saved: ${status} at selected outlet.`);
      setOverrideConfigured(true);
      setOverrideError(null);
      void queryClient.invalidateQueries({ queryKey: ['store-products'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to update outlet override';
      setOverrideError(msg);
      toast.error(msg);
    },
  });

  const products = productsQuery.data?.data ?? [];
  const pagination = productsQuery.data?.pagination;
  const tableProducts = products;

  const handleExcelFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseProductExcel(reader.result as ArrayBuffer);
        setImportPreview(parsed);
        if (parsed.length === 0) toast.error('No valid Excel rows found.');
      } catch {
        toast.error('Unable to read Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const downloadImportTemplate = () => {
    void downloadProductImportTemplate('24seven-product-import-template.xlsx', {
      category: categories[0]?.name || 'Dairy & Bakery',
      brand: brands[0]?.name || 'Amul',
    }).catch(() => toast.error('Unable to download Excel template.'));
  };

  const confirmCsvImport = async () => {
    if (!createOutletId) {
      toast.error('Select an outlet to link imported products for POS.');
      return;
    }

    const catByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
    const brandByName = new Map(brands.map((b) => [b.name.trim().toLowerCase(), b]));

    setPreparingImport(true);
    try {
      let createdCats = 0;
      let createdBrands = 0;

      for (const row of importPreview) {
        const catName = row.category.trim();
        const catKey = catName.toLowerCase();
        if (catName && !catByName.has(catKey)) {
          const baseSlug =
            catName
              .toLowerCase()
              .replace(/[^a-z0-9-]+/g, '-')
              .replace(/^-+|-+$/g, '') || 'category';
          const res = await erpApi.createCategory({
            name: catName,
            slug: baseSlug.length >= 2 ? baseSlug : `${baseSlug}-cat`,
            defaultGstRate: row.taxRate ?? 0,
          });
          catByName.set(catKey, res.data);
          createdCats += 1;
        }

        const brandName = row.brand.trim();
        const brandKey = brandName.toLowerCase();
        if (brandName && !brandByName.has(brandKey)) {
          const res = await erpApi.createBrand({
            name: brandName,
            country: null,
          });
          brandByName.set(brandKey, res.data);
          createdBrands += 1;
        }
      }

      if (createdCats > 0 || createdBrands > 0) {
        toast.success(
          `Created ${createdCats} new categor${createdCats === 1 ? 'y' : 'ies'} and ${createdBrands} new brand${createdBrands === 1 ? '' : 's'}.`,
        );
      }

      const fallbackCat = catByName.values().next().value;
      const fallbackBrand = brandByName.values().next().value;
      if (!fallbackCat || !fallbackBrand) {
        toast.error('Each product needs a category and brand (or add one first).');
        return;
      }

      const items = importPreview.map((row) => {
        const cat = catByName.get(row.category.trim().toLowerCase()) ?? fallbackCat;
        const brand = brandByName.get(row.brand.trim().toLowerCase()) ?? fallbackBrand;
        const unit = parseProductUnit(row.unit);
        const hasBatch = Boolean(row.batchNumber) || Boolean(row.expiryDate);
        return {
          categoryId: Number(cat.id),
          brandId: Number(brand.id),
          sku: row.sku || null,
          barcode: row.barcode || null,
          hsnCode: row.hsnCode || null,
          name: row.name,
          variant: row.label.trim() ? row.label.trim() : null,
          catalogKind: catalogKindFilter,
          unitQuantity: null,
          isVeg: true,
          baseUnit: unit,
          isWeightBased: unit === 'KG' || unit === 'G',
          trackBatches: catalogKindFilter === 'CAFE' ? false : hasBatch,
          requiresExpiry: Boolean(row.expiryDate),
          purchasePrice: row.purchasePrice ?? 0,
          sellingPrice: row.sellingPrice > 0 ? row.sellingPrice : 1,
          mrp: row.mrp > 0 ? row.mrp : null,
          taxRate: row.taxRate ?? 0,
          minStockLevel: row.minStockLevel ?? 0,
          sellingPriceOverride: row.storeSellingPrice,
          openingQty: row.currentStock,
          batchNumber: row.batchNumber || null,
          expiryDate: row.expiryDate || null,
        };
      });
      importMut.mutate(items);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Failed to create missing categories or brands',
      );
    } finally {
      setPreparingImport(false);
    }
  };

  const columns = React.useMemo<ColumnDef<ApiProduct>[]>(
    () => [
      {
        id: 'select',
        meta: { label: 'Select' },
        enableSorting: false,
        enableHiding: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            className="accent-emerald-600"
            aria-label="Select all products on page"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onChange={row.getToggleSelectedHandler()}
            className="accent-emerald-600"
            aria-label={`Select ${row.original.name}`}
          />
        ),
      },
      {
        id: 'name',
        accessorKey: 'name',
        meta: { label: 'Product' },
        header: 'Product',
        cell: ({ row }) => (
          <div>
            <div className="font-medium flex items-center gap-1.5">
              {row.original.catalogKind === 'CAFE' && (
                <VegBadge isVeg={row.original.isVeg !== false} />
              )}
              <span>{row.original.name}</span>
            </div>
            <div className="text-[11px] text-muted-foreground font-mono">
              {row.original.sku}
              {row.original.catalogKind === 'CAFE'
                ? row.original.variant
                  ? ` · ${row.original.variant}`
                  : ''
                : `${row.original.barcode ? ` · ${row.original.barcode}` : ''}${
                    row.original.hsnCode ? ` · HSN ${row.original.hsnCode}` : ''
                  }`}
            </div>
          </div>
        ),
      },
      {
        id: 'unit',
        accessorFn: (row) => formatUnitLabel(row.baseUnit, row.variant),
        meta: { label: 'Unit' },
        header: 'Unit',
        cell: ({ row }) => (
          <div className="text-xs font-medium">
            {formatUnitLabel(row.original.baseUnit, row.original.variant)}
          </div>
        ),
      },
      {
        id: 'category',
        accessorFn: (row) => row.categoryName || '',
        meta: { label: 'Category' },
        header: 'Category',
        cell: ({ row }) => row.original.categoryName || '—',
      },
      {
        id: 'brand',
        accessorFn: (row) => row.brandName || '',
        meta: { label: 'Brand' },
        header: 'Brand',
        cell: ({ row }) => row.original.brandName || '—',
      },
      {
        id: 'purchasePrice',
        accessorKey: 'purchasePrice',
        meta: { label: 'Cost' },
        header: 'Cost',
        cell: ({ row }) => formatINR(row.original.purchasePrice),
      },
      {
        id: 'sellingPrice',
        accessorKey: 'sellingPrice',
        meta: { label: 'Selling' },
        header: 'Selling',
        cell: ({ row }) => {
          const override = row.original.storeAvailability?.sellingPriceOverride;
          const price = override != null ? override : row.original.sellingPrice;
          return (
            <div>
              <span className="font-semibold text-emerald-600">{formatINR(price)}</span>
              {override != null ? (
                <div className="text-[10px] text-muted-foreground">Outlet override</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'mrp',
        accessorKey: 'mrp',
        meta: { label: 'MRP' },
        header: 'MRP',
        cell: ({ row }) => (row.original.mrp != null ? formatINR(row.original.mrp) : '—'),
      },
      {
        id: 'taxRate',
        accessorKey: 'taxRate',
        meta: { label: 'GST' },
        header: 'GST',
        cell: ({ row }) => `${row.original.taxRate}%`,
      },
      {
        id: 'minStockLevel',
        accessorKey: 'minStockLevel',
        meta: { label: 'Min stock' },
        header: 'Min',
        cell: ({ row }) => {
          const override = row.original.storeAvailability?.minStockLevelOverride;
          return override != null ? override : row.original.minStockLevel;
        },
      },
      {
        id: 'status',
        accessorKey: 'isActive',
        meta: { label: 'Status' },
        header: 'Status',
        cell: ({ row }) => (
          <Badge tone={row.original.isActive ? 'emerald' : 'slate'}>
            {row.original.isActive ? 'Active' : 'Archived'}
          </Badge>
        ),
      },
      ...(scopedStoreId
        ? [
            {
              id: 'stock',
              meta: { label: 'Stock' },
              enableSorting: false,
              header: 'Stock',
              cell: ({ row }: { row: { original: ApiProduct } }) => {
                const qty = row.original.storeStockOnHand;
                return qty != null ? (
                  <span className="font-medium">{qty}</span>
                ) : (
                  <span className="text-muted-foreground">0</span>
                );
              },
            } as ColumnDef<ApiProduct>,
            {
              id: 'outlet',
              meta: { label: 'Outlet' },
              enableSorting: false,
              header: 'Outlet',
              cell: ({ row }: { row: { original: ApiProduct } }) => {
                const avail = row.original.storeAvailability;
                if (!avail) return <span className="text-muted-foreground">—</span>;
                return (
                  <Badge tone={avail.isAvailable ? 'emerald' : 'amber'}>
                    {avail.isAvailable ? 'Available' : 'Hidden'}
                  </Badge>
                );
              },
            } as ColumnDef<ApiProduct>,
          ]
        : []),
      {
        id: 'actions',
        meta: { label: 'Actions' },
        enableSorting: false,
        enableHiding: false,
        header: 'Actions',
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex items-center gap-1">
              {(canReadStoreProducts || canUpdateStoreProducts) &&
                overrideStores.length > 0 &&
                p.isActive && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => openOverrideDialog(p)}
                    title="Outlet availability & price override"
                  >
                    <StoreIcon className="h-3.5 w-3.5" />
                  </Button>
                )}
              {canUpdate && p.isActive && (
                <Button variant="ghost" size="icon" onClick={() => openEdit(p)} title="Edit product">
                  <Edit2 className="h-3.5 w-3.5" />
                </Button>
              )}
              {p.barcode && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setLabelProduct(p)}
                  title="Print barcode label"
                >
                  <Printer className="h-3.5 w-3.5" />
                </Button>
              )}
              {canArchive && p.isActive && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={archiveMut.isPending}
                  onClick={() => archiveMut.mutate(p.id)}
                  title="Archive product"
                >
                  <Archive className="h-3.5 w-3.5" />
                </Button>
              )}
              {canArchive && !p.isActive && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={restoreMut.isPending}
                  onClick={() => restoreMut.mutate(p.id)}
                  title="Restore product"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                </Button>
              )}
              {canArchive && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={deleteMut.isPending}
                  onClick={() => setDeleteTarget(p)}
                  title="Delete product permanently"
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [
      archiveMut,
      canArchive,
      canReadStoreProducts,
      canUpdate,
      canUpdateStoreProducts,
      overrideStores.length,
      restoreMut,
      scopedStoreId,
    ],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">
            {catalogKindFilter === 'CAFE' ? 'Cafe Products' : 'Grocery Products'} (
            {pagination?.total ?? tableProducts.length} SKUs)
          </h1>
          <p className="text-xs text-muted-foreground">
            {scopedStoreId
              ? `Showing products linked to ${scopeLabel}. New products are linked to this outlet for POS.`
              : 'All Outlets shows the full org catalog. Pick an outlet when creating so the product appears in POS.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          {canArchive && selectedRows.length > 0 && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={bulkArchiveMut.isPending || bulkDeleteMut.isPending}
                onClick={() => {
                  const ids = selectedRows.filter((r) => r.isActive).map((r) => r.id);
                  if (ids.length === 0) {
                    toast.message('Selected products are already archived.');
                    return;
                  }
                  bulkArchiveMut.mutate(ids);
                }}
              >
                <Archive className="h-3.5 w-3.5" /> Archive ({selectedRows.filter((r) => r.isActive).length})
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={bulkDeleteMut.isPending || bulkArchiveMut.isPending}
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete ({selectedRows.length})
              </Button>
            </>
          )}
          {canCreate && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const defaultOutlet =
                  scopedStoreId ||
                  accessibleStores.find((s) => hasApiPermission('PRODUCT:CREATE', s.id))?.id ||
                  accessibleStores[0]?.id ||
                  '';
                if (!defaultOutlet) {
                  toast.error('No outlet available for product import.');
                  return;
                }
                setFormLinkStoreId(defaultOutlet);
                setImportOpen(true);
              }}
            >
              <Upload className="h-3.5 w-3.5" /> Bulk Excel Import
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void downloadProductExport(
                '24seven-products.xlsx',
                tableProducts.map((p) => ({
                  name: p.name,
                  sku: p.sku,
                  barcode: p.barcode || '',
                  hsnCode: p.hsnCode || '',
                  category: p.categoryName || '',
                  brand: p.brandName || '',
                  unit: p.baseUnit,
                  label: p.variant || '',
                  purchasePrice: p.purchasePrice,
                  sellingPrice: p.sellingPrice,
                  mrp: p.mrp,
                  taxRate: p.taxRate,
                  minStockLevel: p.minStockLevel,
                  currentStock: p.storeStockOnHand ?? null,
                  batchNumber: '',
                  expiryDate: '',
                  storeSellingPrice: p.storeAvailability?.sellingPriceOverride ?? null,
                  status: p.isActive ? 'Active' : 'Archived',
                })),
              )
                .then(() => toast.success(`Exported ${tableProducts.length} product(s) to Excel.`))
                .catch(() => toast.error('Unable to export Excel.'));
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </Button>
          {canCreate && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Add Product
            </Button>
          )}
        </div>
      </div>

      {productsQuery.isLoading ? (
        <div className="rounded-lg border border-border bg-card px-3 py-10 text-center text-xs text-muted-foreground">
          <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading products...
        </div>
      ) : (
        <DataTable
          data={tableProducts}
          columns={columns}
          enableRowSelection={canArchive}
          onSelectionChange={setSelectedRows}
          searchPlaceholder="Search by name, SKU, or EAN barcode..."
          searchValue={search}
          onSearchChange={setSearch}
          pageSize={12}
          toolbarExtra={
            <>
              <Select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-44"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-40"
              >
                <option value="ALL">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="accent-emerald-600"
                />
                Show archived
              </label>
            </>
          }
        />
      )}

      {/* Bulk Excel Import Dialog */}
      <Dialog
        open={importOpen}
        onClose={() => {
          if (importMut.isPending) return;
          setImportOpen(false);
          setImportPreview([]);
        }}
        title="Bulk Product Excel Import"
      >
        <div className="space-y-3 text-xs">
          {!scopedStoreId && (
            <div className="space-y-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-2">
              <label className="font-medium">Link imported products to outlet (POS)</label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={formLinkStoreId}
                onChange={(e) => setFormLinkStoreId(e.target.value)}
              >
                {accessibleStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}
          {scopedStoreId && (
            <p className="rounded-md border border-border bg-muted/40 px-2.5 py-2 text-muted-foreground">
              Import will link products to{' '}
              <span className="font-medium text-foreground">
                {accessibleStores.find((s) => s.id === scopedStoreId)?.name || scopedStoreId}
              </span>{' '}
              for POS.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3">
            <span>
              Columns: name, sku, barcode, hsnCode, category, brand, unit (dropdown), label,
              prices, taxRate, minStockLevel, currentStock, batchNumber, expiryDate,
              storeSellingPrice
            </span>
            <Button variant="outline" size="sm" onClick={downloadImportTemplate}>
              <Download className="h-3.5 w-3.5" /> Download Template
            </Button>
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleExcelFile}
            className="block w-full text-xs"
          />
          {importPreview.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">Preview ({importPreview.length} rows parsed):</p>
              <div className="max-h-48 overflow-y-auto rounded border border-border divide-y divide-border">
                {importPreview.map((r, i) => (
                  <div key={`${r.sku ?? r.name}-${i}`} className="flex justify-between gap-2 px-2.5 py-1.5">
                    <span>
                      {r.name}{' '}
                      <span className="font-mono text-muted-foreground">
                        ({r.sku || 'auto-sku'}) ·{' '}
                        {formatUnitLabel(r.unit, r.label)}
                        {r.currentStock != null ? ` · stock ${r.currentStock}` : ''}
                      </span>
                    </span>
                    <span>{formatINR(r.sellingPrice)}</span>
                  </div>
                ))}
              </div>
              <Button
                className="w-full"
                disabled={preparingImport || importMut.isPending}
                onClick={() => void confirmCsvImport()}
              >
                {preparingImport || importMut.isPending
                  ? 'Importing...'
                  : `Confirm Import (${importPreview.length} Products)`}
              </Button>
            </div>
          )}
        </div>
      </Dialog>

      {/* Create / Edit Product Dialog */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? form.watch('catalogKind') === 'CAFE'
              ? 'Edit Cafe Product'
              : 'Edit Product'
            : catalogKindFilter === 'CAFE'
              ? 'Create Cafe Product'
              : 'Create Product'
        }
      >
        {(() => {
          const isCafeForm = (editing ? form.watch('catalogKind') : catalogKindFilter) === 'CAFE';
          return (
            <form
              onSubmit={form.handleSubmit((vals) => {
                setFormError(null);
                saveMut.mutate(vals);
              })}
              className="grid grid-cols-2 gap-3 text-xs"
              noValidate
            >
              {!editing && (
                <div className="col-span-2 space-y-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
                  {scopedStoreId ? (
                    <p>
                      Will be linked to outlet for POS:{' '}
                      <span className="font-medium text-foreground">
                        {accessibleStores.find((s) => s.id === scopedStoreId)?.name || scopedStoreId}
                      </span>
                    </p>
                  ) : (
                    <>
                      <label className="font-medium text-foreground">Link to outlet (required for POS)</label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        value={formLinkStoreId}
                        onChange={(e) => setFormLinkStoreId(e.target.value)}
                      >
                        {accessibleStores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              )}
              {editing && (scopedStoreId || formLinkStoreId) && (
                <div className="col-span-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
                  Saving keeps this product available at{' '}
                  <span className="font-medium text-foreground">
                    {accessibleStores.find((s) => s.id === (scopedStoreId || formLinkStoreId))?.name ||
                      scopedStoreId ||
                      formLinkStoreId}
                  </span>{' '}
                  for POS.
                </div>
              )}
              {formError && (
                <div className="col-span-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
                  {formError}
                </div>
              )}
              <div className={isCafeForm ? 'col-span-1' : 'col-span-2'}>
                <label className="font-medium">
                  {isCafeForm ? 'Item Name *' : 'Product Name *'}
                </label>
                <Input
                  {...form.register('name')}
                  placeholder={isCafeForm ? 'e.g. Paneer Tikka Sandwich' : undefined}
                  autoComplete="off"
                />
                <FieldError message={form.formState.errors.name?.message} />
              </div>
              {isCafeForm && (
                <div>
                  <label className="font-medium">Dietary Type *</label>
                  <div className="mt-1 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => form.setValue('isVeg', true)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-md border text-xs font-medium transition-colors ${
                        form.watch('isVeg')
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <VegBadge isVeg /> Veg
                    </button>
                    <button
                      type="button"
                      onClick={() => form.setValue('isVeg', false)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-md border text-xs font-medium transition-colors ${
                        !form.watch('isVeg')
                          ? 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <VegBadge isVeg={false} /> Non-Veg
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label className="font-medium">SKU (optional)</label>
                <div className="flex gap-1.5">
                  <Input
                    {...form.register('sku')}
                    className="font-mono uppercase"
                    placeholder="Leave blank to auto-generate"
                    autoComplete="off"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={skuGenerating || !watchedCategoryId}
                    onClick={() => void generateSku()}
                    title="Generate next SKU for selected category"
                  >
                    {skuGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Generate'}
                  </Button>
                </div>
                <FieldError message={form.formState.errors.sku?.message} />
                {!isCafeForm && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Enter a SKU manually or generate the next <span className="font-mono">FM-XXX-####</span> for the
                    selected category.
                  </p>
                )}
              </div>
              {!isCafeForm && (
                <div>
                  <label className="font-medium">Barcode (optional — scanner)</label>
                  <div className="flex gap-1.5">
                    <BarcodeScanInput
                      value={watchedBarcode}
                      onChange={(v) => form.setValue('barcode', v, { shouldDirty: true, shouldValidate: true })}
                      onScan={(code) => {
                        form.setValue('barcode', code, { shouldDirty: true, shouldValidate: true });
                        form.clearErrors('barcode');
                      }}
                      clearOnScan={false}
                      placeholder="Scan barcode or type, then Enter"
                      className="min-w-0 flex-1"
                      inputClassName="font-mono w-full"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={barcodeGenerating}
                      onClick={() => void generateBarcode()}
                      title={`Generate next ${barcodeFormat} from organization settings`}
                    >
                      {barcodeGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Generate'}
                    </Button>
                  </div>
                  <FieldError message={form.formState.errors.barcode?.message} />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    USB wedge scanner supported ({barcodeFormat}
                    {settingsQuery.data?.data.barcodePrefix
                      ? `, prefix ${settingsQuery.data.data.barcodePrefix}`
                      : ''}
                    ).
                  </p>
                  {watchedBarcode?.trim() ? (
                    <BarcodeLabel
                      className="mt-2"
                      value={watchedBarcode.trim()}
                      format={barcodeFormat}
                      productName={form.watch('name') || undefined}
                      sku={form.watch('sku') || undefined}
                      priceLabel={
                        form.watch('sellingPrice')
                          ? formatINR(Number(form.watch('sellingPrice')))
                          : undefined
                      }
                      showPrint
                    />
                  ) : null}
                </div>
              )}
              {!isCafeForm && (
                <div>
                  <label className="font-medium">HSN code (optional)</label>
                  <Input {...form.register('hsnCode')} placeholder="e.g. 1006" className="font-mono" />
                  <FieldError message={form.formState.errors.hsnCode?.message} />
                </div>
              )}
              <div>
                <label className="font-medium">Category *</label>
                <Select
                  {...form.register('categoryId', {
                    onChange: (e) => {
                      const cat = categories.find((c) => c.id === e.target.value);
                      if (cat && !editing) {
                        form.setValue('taxRate', cat.defaultGstRate ?? 0);
                      }
                    },
                  })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <FieldError message={form.formState.errors.categoryId?.message} />
              </div>
              <div>
                <label className="font-medium">Brand *</label>
                <Select {...form.register('brandId')}>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
                <FieldError message={form.formState.errors.brandId?.message} />
              </div>
              {!isCafeForm && (
                <div>
                  <label className="font-medium">Catalog</label>
                  <Select {...form.register('catalogKind')}>
                    <option value="GROCERY">Grocery</option>
                    <option value="CAFE">Cafe</option>
                  </Select>
                  <FieldError message={form.formState.errors.catalogKind?.message} />
                </div>
              )}
              <div>
                <label className="font-medium">{isCafeForm ? 'Base Unit' : 'Unit *'}</label>
                <Select {...form.register('baseUnit')}>
                  {PRODUCT_UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
                <FieldError message={form.formState.errors.baseUnit?.message} />
              </div>
              <div>
                <label className="font-medium">
                  {isCafeForm ? 'Portion / Variant (optional)' : 'Pack size / Label'}
                </label>
                <Input
                  {...form.register('variant')}
                  placeholder={isCafeForm ? 'e.g. Regular / 250ml' : 'e.g. 1kg pack, Family pack'}
                />
                <FieldError message={form.formState.errors.variant?.message} />
              </div>
              <div>
                <label className="font-medium">
                  {isCafeForm ? 'Prep Cost (optional)' : 'Purchase Price (optional)'}
                </label>
                <Input type="number" step="0.01" min={0} placeholder="0" {...form.register('purchasePrice')} />
                <FieldError message={form.formState.errors.purchasePrice?.message} />
              </div>
              <div>
                <label className="font-medium">Selling Price *</label>
                <Input type="number" step="0.01" min={0} {...form.register('sellingPrice')} />
                <FieldError message={form.formState.errors.sellingPrice?.message} />
              </div>
              {!isCafeForm && (
                <div>
                  <label className="font-medium">MRP (optional)</label>
                  <Input type="number" step="0.01" min={0} {...form.register('mrp')} />
                  <FieldError message={form.formState.errors.mrp?.message} />
                </div>
              )}
              <div>
                <label className="font-medium">
                  {isCafeForm ? 'Tax Rate % (optional)' : 'GST Rate % (optional)'}
                </label>
                <Input type="number" step="0.01" min={0} max={100} placeholder="0" {...form.register('taxRate')} />
                <FieldError message={form.formState.errors.taxRate?.message} />
              </div>
              {!isCafeForm && (
                <>
                  <div>
                    <label className="font-medium">Min stock quantity</label>
                    <Input type="number" step="any" min={0} placeholder="0" {...form.register('minStockLevel')} />
                    <FieldError message={form.formState.errors.minStockLevel?.message} />
                  </div>
                  <div>
                    <label className="font-medium">Store selling price (optional)</label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder="Leave blank for catalog price"
                      {...form.register('storeSellingPrice')}
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Optional price override at the linked outlet (POS uses this when set).
                    </p>
                    <FieldError message={form.formState.errors.storeSellingPrice?.message} />
                  </div>
                  {!editing ? (
                    <>
                      <div>
                        <label className="font-medium">Current stock (this outlet)</label>
                        <Input type="number" step="any" min={0} placeholder="0" {...form.register('openingQty')} />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Posts opening stock at create. Leave 0 if you will stock later from Inventory.
                        </p>
                        <FieldError message={form.formState.errors.openingQty?.message} />
                      </div>
                      <div>
                        <label className="font-medium">Batch number</label>
                        <Input {...form.register('batchNumber')} placeholder="Required if Track Batches is on" />
                        <FieldError message={form.formState.errors.batchNumber?.message} />
                      </div>
                      <div>
                        <label className="font-medium">Expiry date (optional)</label>
                        <Input type="date" {...form.register('expiryDate')} />
                        <FieldError message={form.formState.errors.expiryDate?.message} />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="font-medium">Current stock (this outlet)</label>
                      <Input
                        value={
                          editing.storeStockOnHand != null ? String(editing.storeStockOnHand) : '0'
                        }
                        disabled
                        readOnly
                      />
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Adjust stock from Inventory → Stock IN / Opening.
                      </p>
                    </div>
                  )}
                  <div className="col-span-2 flex flex-wrap items-center gap-4 rounded-md border border-border bg-muted/30 px-3 py-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.watch('trackBatches')}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          form.setValue('trackBatches', checked);
                          if (!checked) form.setValue('requiresExpiry', false);
                        }}
                      />
                      <span className="font-medium">Track Batches / Lots</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.watch('requiresExpiry')}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          form.setValue('requiresExpiry', checked);
                          if (checked) form.setValue('trackBatches', true);
                        }}
                      />
                      <span className="font-medium">Require Expiry Date on Stock IN</span>
                    </label>
                  </div>
                </>
              )}
              <div className="col-span-2 pt-1">
                <Button type="submit" className="w-full" disabled={saveMut.isPending}>
                  {saveMut.isPending
                    ? 'Saving...'
                    : editing
                      ? 'Save Changes'
                      : isCafeForm
                        ? 'Create Cafe Product'
                        : 'Create Product'}
                </Button>
              </div>
            </form>
          );
        })()}

      </Dialog>

      {/* Outlet Price & Availability Override Dialog */}
      <Dialog
        open={Boolean(overrideProduct)}
        onClose={() => {
          if (overrideMut.isPending) return;
          setOverrideProduct(null);
          setOverrideError(null);
        }}
        title={`Outlet Override — ${overrideProduct?.name || ''}`}
      >
        <div className="space-y-3 text-xs">
          {overrideProduct && (
            <p className="text-muted-foreground">
              SKU <span className="font-mono">{overrideProduct.sku}</span>
              {' · '}
              Catalog selling {formatINR(overrideProduct.sellingPrice)}
              {' · '}
              Min stock {overrideProduct.minStockLevel}
            </p>
          )}
          <div>
            <label className="font-medium">Outlet</label>
            <Select
              value={overrideStoreId}
              disabled={overrideMut.isPending || storeOverrideQuery.isFetching}
              onChange={(e) => {
                setOverrideStoreId(e.target.value);
                resetOverrideFields();
              }}
            >
              {overrideStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>

          {storeOverrideQuery.isFetching ? (
            <div className="flex items-center gap-2 py-2 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading outlet settings...
            </div>
          ) : (
            <>
              {!overrideConfigured && (
                <p className="rounded-md border border-border bg-muted/40 px-2.5 py-2 text-muted-foreground">
                  No outlet row yet — defaults to <span className="font-medium text-foreground">available</span>{' '}
                  at catalog price until you save.
                </p>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideAvailable}
                  onChange={(e) => setOverrideAvailable(e.target.checked)}
                  disabled={!canEditOverride || overrideMut.isPending}
                  className="accent-emerald-600"
                />
                <span>
                  Available for sale at this outlet
                  <span className="ml-1.5 text-muted-foreground">
                    ({overrideAvailable ? 'On' : 'Off'})
                  </span>
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-medium">
                    Selling Price Override (Base:{' '}
                    {overrideProduct ? formatINR(overrideProduct.sellingPrice) : ''})
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={overridePrice}
                    onChange={(e) => setOverridePrice(e.target.value)}
                    placeholder="Default catalog price"
                    disabled={!canEditOverride || overrideMut.isPending}
                  />
                </div>
                <div>
                  <label className="font-medium">
                    Min Stock Override (Base: {overrideProduct?.minStockLevel ?? '—'})
                  </label>
                  <Input
                    type="number"
                    step="0.001"
                    min={0}
                    value={overrideMinStock}
                    onChange={(e) => setOverrideMinStock(e.target.value)}
                    placeholder="Default threshold"
                    disabled={!canEditOverride || overrideMut.isPending}
                  />
                </div>
              </div>
              {overrideError && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
                  {overrideError}
                </div>
              )}
              {canEditOverride ? (
                <Button
                  className="w-full"
                  disabled={overrideMut.isPending || !overrideStoreId || storeOverrideQuery.isFetching}
                  onClick={() => overrideMut.mutate()}
                >
                  {overrideMut.isPending ? 'Saving...' : 'Save Outlet Override'}
                </Button>
              ) : (
                <p className="text-muted-foreground">
                  You can view this outlet setting but do not have permission to change it.
                </p>
              )}
            </>
          )}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        title="Barcode label"
      >
        {labelProduct?.barcode ? (
          <BarcodeLabel
            value={labelProduct.barcode}
            format={barcodeFormat}
            productName={labelProduct.name}
            sku={labelProduct.sku}
            priceLabel={formatINR(labelProduct.sellingPrice)}
            showPrint
            height={56}
          />
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleteMut.isPending) return;
          setDeleteTarget(null);
        }}
        title={`Delete Product — ${deleteTarget?.name || ''}`}
      >
        {deleteTarget && (
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Permanently delete <span className="font-medium text-foreground">{deleteTarget.name}</span>{' '}
              (<span className="font-mono">{deleteTarget.sku}</span>)? This cannot be undone.
            </p>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
              This permanently removes the SKU plus linked stock, batches, POS sale/return lines,
              cafe menu listing, and offer links. This cannot be undone.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleteMut.isPending}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              {deleteTarget.isActive && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleteMut.isPending || archiveMut.isPending}
                  onClick={() => {
                    const id = deleteTarget.id;
                    setDeleteTarget(null);
                    archiveMut.mutate(id);
                  }}
                >
                  <Archive className="h-3.5 w-3.5" /> Archive Instead
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate(deleteTarget.id)}
              >
                {deleteMut.isPending ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={bulkDeleteOpen}
        onClose={() => {
          if (bulkDeleteMut.isPending) return;
          setBulkDeleteOpen(false);
        }}
        title={`Delete ${selectedRows.length} Product(s) Permanently`}
      >
        <div className="space-y-3 text-xs">
          <p className="text-muted-foreground">
            Permanently delete{' '}
            <span className="font-medium text-foreground">{selectedRows.length}</span> selected
            product(s)? This cannot be undone.
          </p>
          <div className="max-h-40 overflow-y-auto rounded border border-border divide-y divide-border">
            {selectedRows.slice(0, 20).map((p) => (
              <div key={p.id} className="flex justify-between gap-2 px-2.5 py-1.5">
                <span className="truncate">
                  {p.name}{' '}
                  <span className="font-mono text-muted-foreground">({p.sku})</span>
                </span>
                {!p.isActive && (
                  <Badge tone="amber" className="shrink-0 text-[10px]">
                    Archived
                  </Badge>
                )}
              </div>
            ))}
            {selectedRows.length > 20 && (
              <div className="px-2.5 py-1.5 text-muted-foreground">
                …and {selectedRows.length - 20} more
              </div>
            )}
          </div>
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
            Each selected SKU is removed with its stock, batches, POS sale/return lines, cafe menu
            listing, and offer links. This cannot be undone.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkDeleteMut.isPending}
              onClick={() => setBulkDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkDeleteMut.isPending || bulkArchiveMut.isPending}
              onClick={() => {
                const ids = selectedRows.filter((r) => r.isActive).map((r) => r.id);
                if (ids.length === 0) {
                  toast.message('Selected products are already archived.');
                  return;
                }
                setBulkDeleteOpen(false);
                bulkArchiveMut.mutate(ids);
              }}
            >
              <Archive className="h-3.5 w-3.5" /> Archive Instead
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMut.isPending || selectedRows.length === 0}
              onClick={() => bulkDeleteMut.mutate(selectedRows.map((r) => r.id))}
            >
              {bulkDeleteMut.isPending
                ? 'Deleting...'
                : `Delete Permanently (${selectedRows.length})`}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
