import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { useOutletScope } from '@/hooks/useOutletScope';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { OutletScopeHint } from '@/components/ui/outlet-scope-hint';
import {
  ApiBatchStatus,
  ApiProduct,
  ApiStockBatch,
  ApiStockMovementType,
} from '@/types/api';
import { BarcodeScanInput } from '@/components/barcode/BarcodeScanInput';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { exportCsvTextToExcel, formatDate, formatDateTime, formatINR } from '@/lib/utils';
import {
  autoStockImportBatchNumber,
  balanceToExcelRow,
  downloadStockBalancesExport,
  downloadStockImportTemplate,
  parseStockImportExcel,
  type StockExcelImportRow,
} from '@/lib/inventoryExcel';

type TabKey = 'stock' | 'batches' | 'ledger';
type MovementActionType =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'MISSING'
  | 'ADJUSTMENT';

interface OpeningDraftLine {
  productId: string;
  quantity: string;
  unitCost: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  bestBeforeDate: string;
}

const ALL_MOVEMENT_TYPES: ApiStockMovementType[] = [
  'OPENING',
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT',
  'DAMAGED',
  'EXPIRED',
  'MISSING',
  'SALE',
  'PURCHASE_GRN',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'RETURN_IN',
  'RETURN_OUT',
];

function createEmptyOpeningLine(defaultProduct?: ApiProduct): OpeningDraftLine {
  return {
    productId: defaultProduct?.id || '',
    quantity: '10',
    unitCost: defaultProduct ? String(defaultProduct.purchasePrice) : '',
    batchNumber: '',
    mfgDate: '',
    expiryDate: '',
    bestBeforeDate: '',
  };
}

export function InventoryPage({ initialTab = 'stock' }: { initialTab?: TabKey }) {
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission } = useErpStore();
  const { scopedStoreId, isAllOutlets, scopeLabel, accessibleStores } = useOutletScope();

  const canCreateAny = React.useMemo(
    () =>
      scopedStoreId
        ? hasApiPermission('STOCK:CREATE', scopedStoreId)
        : accessibleStores.some((s) => hasApiPermission('STOCK:CREATE', s.id)),
    [scopedStoreId, accessibleStores, hasApiPermission]
  );

  const canUpdateAny = React.useMemo(
    () =>
      scopedStoreId
        ? hasApiPermission('STOCK:UPDATE', scopedStoreId)
        : accessibleStores.some((s) => hasApiPermission('STOCK:UPDATE', s.id)),
    [scopedStoreId, accessibleStores, hasApiPermission]
  );

  const canApproveAny = React.useMemo(
    () =>
      scopedStoreId
        ? hasApiPermission('STOCK:APPROVE', scopedStoreId)
        : accessibleStores.some((s) => hasApiPermission('STOCK:APPROVE', s.id)),
    [scopedStoreId, accessibleStores, hasApiPermission]
  );

  const canExportAny = React.useMemo(
    () =>
      scopedStoreId
        ? hasApiPermission('STOCK:EXPORT', scopedStoreId)
        : accessibleStores.some((s) => hasApiPermission('STOCK:EXPORT', s.id)),
    [scopedStoreId, accessibleStores, hasApiPermission]
  );

  const [tab, setTab] = React.useState<TabKey>(initialTab);
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [stockStatusFilter, setStockStatusFilter] = React.useState<
    'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'
  >('ALL');
  const [batchStatusFilter, setBatchStatusFilter] = React.useState<'ALL' | ApiBatchStatus>('ALL');
  const [expiryStatusFilter, setExpiryStatusFilter] = React.useState<
    'ALL' | 'EXPIRED' | 'EXPIRING_SOON' | 'HEALTHY'
  >('ALL');
  const [ledgerTypeFilter, setLedgerTypeFilter] = React.useState<'ALL' | ApiStockMovementType>(
    'ALL'
  );

  // Opening Stock Dialog State
  const [openingOpen, setOpeningOpen] = React.useState(false);
  const [openingStoreId, setOpeningStoreId] = React.useState('');
  const [openingReason, setOpeningReason] = React.useState('Initial physical stock count');
  const [openingRefNo, setOpeningRefNo] = React.useState('');
  const [openingKey, setOpeningKey] = React.useState<string>(() => crypto.randomUUID());
  const [openingLines, setOpeningLines] = React.useState<OpeningDraftLine[]>([]);
  const [openingError, setOpeningError] = React.useState<string | null>(null);

  // Stock Movement Dialog State
  const [movementOpen, setMovementOpen] = React.useState(false);
  const [moveStoreId, setMoveStoreId] = React.useState('');
  const [moveType, setMoveType] = React.useState<MovementActionType>('STOCK_IN');
  const [adjustDirection, setAdjustDirection] = React.useState<'IN' | 'OUT'>('OUT');
  const [moveProductId, setMoveProductId] = React.useState('');
  const [moveBatchId, setMoveBatchId] = React.useState('');
  const [moveBatchNo, setMoveBatchNo] = React.useState('');
  const [moveExpiryDate, setMoveExpiryDate] = React.useState('');
  const [moveQty, setMoveQty] = React.useState('1');
  const [moveUnitCost, setMoveUnitCost] = React.useState('');
  const [moveReason, setMoveReason] = React.useState('Stock replenishment');
  const [moveRefNo, setMoveRefNo] = React.useState('');
  const [moveKey, setMoveKey] = React.useState<string>(() => crypto.randomUUID());
  const [moveError, setMoveError] = React.useState<string | null>(null);
  const [moveScanLoading, setMoveScanLoading] = React.useState(false);
  const [openingScanLoading, setOpeningScanLoading] = React.useState(false);
  const [stockImportOpen, setStockImportOpen] = React.useState(false);
  const [stockImportPreview, setStockImportPreview] = React.useState<StockExcelImportRow[]>([]);
  const [stockImportPending, setStockImportPending] = React.useState(false);
  const [stockExportPending, setStockExportPending] = React.useState(false);
  const [scannedProducts, setScannedProducts] = React.useState<ApiProduct[]>([]);

  // Quarantine Dialog State
  const [quarantineTarget, setQuarantineTarget] = React.useState<ApiStockBatch | null>(null);
  const [quarantineReason, setQuarantineReason] = React.useState('');
  const [quarantineKey, setQuarantineKey] = React.useState<string>(() => crypto.randomUUID());
  const [quarantineError, setQuarantineError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setTab(initialTab);
    setPage(1);
  }, [initialTab]);

  // Queries
  const balancesQuery = useQuery({
    queryKey: ['inventory', 'balances', authUser?.id, scopedStoreId, stockStatusFilter, search, page],
    queryFn: () =>
      erpApi.listStockBalances({
        storeId: scopedStoreId,
        stockStatus: stockStatusFilter,
        search: search || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && tab === 'stock'),
  });

  const batchesQuery = useQuery({
    queryKey: [
      'inventory',
      'batches',
      authUser?.id,
      scopedStoreId,
      batchStatusFilter,
      expiryStatusFilter,
      search,
      page,
    ],
    queryFn: () =>
      erpApi.listStockBatches({
        storeId: scopedStoreId,
        status: batchStatusFilter === 'ALL' ? undefined : batchStatusFilter,
        expiryStatus: expiryStatusFilter,
        search: search || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && tab === 'batches'),
  });

  const ledgerQuery = useQuery({
    queryKey: ['inventory', 'ledger', authUser?.id, scopedStoreId, ledgerTypeFilter, search, page],
    queryFn: () =>
      erpApi.listStockLedger({
        storeId: scopedStoreId,
        movementType: ledgerTypeFilter === 'ALL' ? undefined : ledgerTypeFilter,
        search: search || undefined,
        page,
        limit: 25,
      }),
    enabled: Boolean(authUser?.id && tab === 'ledger'),
  });

  const productsQuery = useQuery({
    queryKey: ['products', authUser?.id, 'inventory-options'],
    queryFn: () => erpApi.listProducts({ isActive: 'true', limit: 100 }),
    enabled: Boolean(authUser?.id && hasApiPermission('PRODUCT:READ')),
  });

  const products = React.useMemo(() => {
    const byId = new Map<string, ApiProduct>();
    for (const p of productsQuery.data?.data ?? []) byId.set(p.id, p);
    for (const p of scannedProducts) byId.set(p.id, p);
    return Array.from(byId.values());
  }, [productsQuery.data?.data, scannedProducts]);
  const productMap = React.useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const rememberScannedProduct = (product: ApiProduct) => {
    setScannedProducts((prev) =>
      prev.some((p) => p.id === product.id) ? prev : [...prev, product]
    );
  };

  const resolveScannedProduct = async (code: string): Promise<ApiProduct | null> => {
    const local =
      products.find((p) => p.barcode === code) ||
      products.find((p) => p.sku.toLowerCase() === code.toLowerCase());
    if (local) return local;
    try {
      const res = await erpApi.getProductByBarcode(code);
      rememberScannedProduct(res.data);
      return res.data;
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : `No product found for barcode / SKU "${code}"`;
      toast.error(msg);
      return null;
    }
  };

  const applyScannedProductToMovement = async (code: string) => {
    setMoveScanLoading(true);
    setMoveError(null);
    try {
      const product = await resolveScannedProduct(code);
      if (!product) return;
      rememberScannedProduct(product);
      if (moveProductId === product.id) {
        const nextQty = Number(moveQty || 0) + 1;
        setMoveQty(String(nextQty));
        toast.success(`${product.name} · Quantity: ${nextQty}`);
      } else {
        setMoveProductId(product.id);
        setMoveQty('1');
        setMoveBatchId('');
        setMoveUnitCost(String(product.purchasePrice));
        toast.success(`Selected ${product.name} (${product.sku})`);
      }
    } finally {
      setMoveScanLoading(false);
    }
  };

  const applyScannedProductToOpening = async (code: string) => {
    setOpeningScanLoading(true);
    try {
      const product = await resolveScannedProduct(code);
      if (!product) return;
      rememberScannedProduct(product);
      setOpeningLines((prev) => {
        const existingIdx = prev.findIndex((row) => row.productId === product.id);
        if (existingIdx >= 0) {
          return prev.map((row, i) =>
            i === existingIdx
              ? {
                  ...row,
                  quantity: String(Math.max(1, Number(row.quantity || 0) + 1)),
                }
              : row
          );
        }
        const emptyIdx = prev.findIndex((row) => !row.productId);
        const nextLine = {
          ...createEmptyOpeningLine(product),
          quantity: '1',
          unitCost: String(product.purchasePrice),
        };
        if (emptyIdx >= 0) {
          return prev.map((row, i) => (i === emptyIdx ? nextLine : row));
        }
        return [...prev, nextLine];
      });
      toast.success(`Added ${product.name} to opening stock`);
    } finally {
      setOpeningScanLoading(false);
    }
  };

  // Batch options for selected (store, product) inside Stock Movement dialog
  const selectedMoveProduct = productMap.get(moveProductId);
  const moveBatchesQuery = useQuery({
    queryKey: ['inventory', 'modal-batches', authUser?.id, moveStoreId, moveProductId],
    queryFn: () =>
      erpApi.listStockBatches({
        storeId: moveStoreId,
        productId: moveProductId,
        limit: 100,
      }),
    enabled: Boolean(
      authUser?.id && movementOpen && moveStoreId && moveProductId && selectedMoveProduct?.trackBatches
    ),
  });

  const availableBatchesForMove = (moveBatchesQuery.data?.data ?? []).filter(
    (b) => b.remainingQty > 0
  );

  const invalidateInventory = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  };

  // Opening stock dialog opener
  const openOpeningModal = () => {
    const allowedStores = accessibleStores.filter((s) =>
      hasApiPermission('STOCK:CREATE', s.id)
    );
    const defaultStore =
      scopedStoreId && allowedStores.some((s) => s.id === scopedStoreId)
        ? scopedStoreId
        : allowedStores[0]?.id || '';
    setOpeningStoreId(defaultStore);
    setOpeningReason('Initial physical stock count');
    setOpeningRefNo('');
    setOpeningKey(crypto.randomUUID());
    setOpeningLines([createEmptyOpeningLine(products[0])]);
    setOpeningError(null);
    setOpeningOpen(true);
  };

  React.useEffect(() => {
    if (openingOpen && products.length > 0 && openingLines.length === 1 && !openingLines[0].productId) {
      setOpeningLines([createEmptyOpeningLine(products[0])]);
    }
  }, [openingOpen, products, openingLines]);

  // Stock Movement dialog opener
  const openMovementModal = (preset: 'IN' | 'OUT') => {
    const permToCheck = preset === 'IN' ? 'STOCK:CREATE' : 'STOCK:UPDATE';
    const allowedStores = accessibleStores.filter(
      (s) =>
        hasApiPermission(permToCheck, s.id) || hasApiPermission('STOCK:APPROVE', s.id)
    );
    const defaultStore =
      scopedStoreId && allowedStores.some((s) => s.id === scopedStoreId)
        ? scopedStoreId
        : allowedStores[0]?.id || accessibleStores[0]?.id || '';
    const firstProd = products[0];

    setMoveStoreId(defaultStore);
    setMoveType(preset === 'IN' ? 'STOCK_IN' : 'STOCK_OUT');
    setAdjustDirection(preset === 'IN' ? 'IN' : 'OUT');
    setMoveProductId(firstProd?.id || '');
    setMoveBatchId('');
    setMoveBatchNo('');
    setMoveExpiryDate('');
    setMoveQty('1');
    setMoveUnitCost(firstProd ? String(firstProd.purchasePrice) : '');
    setMoveReason(preset === 'IN' ? 'Manual replenishment' : 'Authorized stock removal');
    setMoveRefNo('');
    setMoveKey(crypto.randomUUID());
    setMoveError(null);
    setMovementOpen(true);
  };

  React.useEffect(() => {
    if (movementOpen && products.length > 0 && !moveProductId) {
      setMoveProductId(products[0].id);
      setMoveUnitCost(String(products[0].purchasePrice));
    }
  }, [movementOpen, products, moveProductId]);

  const openingMut = useMutation({
    mutationFn: () => {
      if (!openingStoreId) {
        throw new Error('Select an outlet first.');
      }
      const payloadLines = openingLines.map((line) => {
        const prod = productMap.get(line.productId);
        return {
          productId: Number(line.productId),
          quantity: line.quantity.trim(),
          unitCost: line.unitCost.trim() ? line.unitCost.trim() : null,
          ...(prod?.trackBatches
            ? {
                batchNumber: line.batchNumber.trim() || null,
                mfgDate: line.mfgDate || null,
                expiryDate: line.expiryDate || null,
                bestBeforeDate: line.bestBeforeDate || null,
              }
            : {}),
        };
      });
      return erpApi.postOpeningStock(
        openingStoreId,
        {
          reason: openingReason.trim(),
          referenceNo: openingRefNo.trim() ? openingRefNo.trim() : null,
          lines: payloadLines,
        },
        openingKey.trim()
      );
    },
    onSuccess: (res) => {
      toast.success(
        `Opening stock posted (${res.data.movements.length} entry/entries, ref ${res.data.referenceNo}).`
      );
      setOpeningOpen(false);
      invalidateInventory();
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Failed to post opening stock';
      setOpeningError(msg);
      toast.error(msg);
    },
  });

  const movementMut = useMutation({
    mutationFn: () => {
      if (!moveStoreId) throw new Error('Select an outlet first.');
      if (!moveProductId) throw new Error('Select a product first.');

      const prod = productMap.get(moveProductId);
      const isInflow =
        moveType === 'STOCK_IN' || (moveType === 'ADJUSTMENT' && adjustDirection === 'IN');

      return erpApi.postStockMovements(
        moveStoreId,
        {
          reason: moveReason.trim(),
          referenceNo: moveRefNo.trim() ? moveRefNo.trim() : null,
          lines: [
            {
              productId: Number(moveProductId),
              movementType: moveType,
              quantity: moveQty.trim(),
              ...(moveType === 'ADJUSTMENT' ? { direction: adjustDirection } : {}),
              ...(isInflow && moveUnitCost.trim() ? { unitCost: moveUnitCost.trim() } : {}),
              ...(prod?.trackBatches && isInflow
                ? {
                    batchNumber: moveBatchNo.trim() || null,
                    expiryDate: moveExpiryDate || null,
                  }
                : {}),
              ...(prod?.trackBatches && !isInflow && moveBatchId
                ? { batchId: Number(moveBatchId) }
                : {}),
            },
          ],
        },
        moveKey.trim()
      );
    },
    onSuccess: (res) => {
      toast.success(
        `Posted ${res.data.movements.length} stock movement(s) (ref ${res.data.referenceNo}).`
      );
      setMovementOpen(false);
      invalidateInventory();
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Failed to post stock movement';
      setMoveError(msg);
      toast.error(msg);
    },
  });

  const batchStatusMut = useMutation({
    mutationFn: (args: {
      storeId: string;
      batchId: string;
      status: 'ACTIVE' | 'QUARANTINED';
      quarantineReason?: string | null;
      key: string;
    }) =>
      erpApi.updateBatchStatus(
        args.storeId,
        args.batchId,
        { status: args.status, quarantineReason: args.quarantineReason ?? null },
        args.key
      ),
    onSuccess: (res) => {
      toast.success(res.message);
      setQuarantineTarget(null);
      setQuarantineReason('');
      invalidateInventory();
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to update batch status';
      setQuarantineError(msg);
      toast.error(msg);
    },
  });

  const reconcileMut = useMutation({
    mutationFn: (storeId: string) => erpApi.reconcileStoreInventory(storeId),
    onSuccess: (res) => {
      if (res.data.ok) {
        toast.success(`Reconciliation passed: ${res.data.checkedSkus} SKU(s), 0 discrepancies.`);
      } else {
        toast.error(`Reconciliation found ${res.data.discrepancyCount} discrepancy(ies)!`);
      }
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Reconciliation failed'),
  });

  const handleExportLedgerExcel = async () => {
    try {
      const csv = await erpApi.exportStockLedgerCsv({
        storeId: scopedStoreId,
        movementType: ledgerTypeFilter === 'ALL' ? undefined : ledgerTypeFilter,
        search: search || undefined,
      });
      exportCsvTextToExcel('24seven-stock-ledger.xlsx', csv, 'Stock Ledger');
      toast.success('Stock ledger Excel exported.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed');
    }
  };

  const handleExportCurrentStockExcel = async () => {
    if (!scopedStoreId) {
      toast.error('Select an outlet in the header before exporting current stock.');
      return;
    }
    setStockExportPending(true);
    try {
      const allRows = [];
      let pageNo = 1;
      let totalPages = 1;
      do {
        const res = await erpApi.listStockBalances({
          storeId: scopedStoreId,
          stockStatus: stockStatusFilter,
          search: search || undefined,
          page: pageNo,
          limit: 100,
        });
        allRows.push(...res.data.map(balanceToExcelRow));
        totalPages = res.pagination?.totalPages ?? 1;
        pageNo += 1;
      } while (pageNo <= totalPages);

      await downloadStockBalancesExport('24seven-current-stock.xlsx', allRows);
      toast.success(`Exported ${allRows.length} stock balance row(s).`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Current stock export failed');
    } finally {
      setStockExportPending(false);
    }
  };

  const handleStockImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseStockImportExcel(reader.result as ArrayBuffer);
        setStockImportPreview(parsed);
        if (parsed.length === 0) toast.error('No valid stock rows found in Excel.');
      } catch {
        toast.error('Unable to read Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const confirmStockImport = async () => {
    if (!scopedStoreId) {
      toast.error('Select an outlet in the header before importing stock.');
      return;
    }
    if (!hasApiPermission('STOCK:CREATE', scopedStoreId)) {
      toast.error('You do not have permission to post stock at this outlet.');
      return;
    }
    if (stockImportPreview.length === 0) return;

    setStockImportPending(true);
    try {
      const catalog = await erpApi.listProducts({
        storeId: scopedStoreId,
        isActive: 'true',
        catalogKind: 'GROCERY',
        limit: 100,
      });
      const bySku = new Map(catalog.data.map((p) => [p.sku.toUpperCase(), p]));
      const byBarcode = new Map(
        catalog.data.filter((p) => p.barcode).map((p) => [p.barcode!.trim(), p]),
      );
      const byName = new Map(
        catalog.data.map((p) => [p.name.trim().toLowerCase(), p]),
      );

      const lines: Array<{
        productId: number;
        movementType: 'STOCK_IN';
        quantity: number;
        unitCost?: number | null;
        batchNumber?: string | null;
        expiryDate?: string | null;
      }> = [];
      const skipped: string[] = [];

      for (let rowIndex = 0; rowIndex < stockImportPreview.length; rowIndex += 1) {
        const row = stockImportPreview[rowIndex];
        let product =
          (row.sku ? bySku.get(row.sku) : undefined) ||
          (row.barcode ? byBarcode.get(row.barcode) : undefined) ||
          (row.productName ? byName.get(row.productName.trim().toLowerCase()) : undefined);

        if (!product && row.barcode) {
          try {
            const res = await erpApi.getProductByBarcode(row.barcode);
            product = res.data;
          } catch {
            /* resolve below */
          }
        }
        if (!product && (row.sku || row.productName)) {
          try {
            const res = await erpApi.listProducts({
              storeId: scopedStoreId,
              search: row.sku || row.productName,
              isActive: 'true',
              limit: 10,
            });
            product =
              res.data.find((p) => row.sku && p.sku.toUpperCase() === row.sku) ||
              res.data.find(
                (p) =>
                  row.productName &&
                  p.name.trim().toLowerCase() === row.productName.trim().toLowerCase(),
              );
          } catch {
            /* resolve below */
          }
        }
        if (!product) {
          skipped.push(row.sku || row.barcode || row.productName || `row ${rowIndex + 1}`);
          continue;
        }

        if (product.requiresExpiry && !row.expiryDate) {
          skipped.push(
            `${product.sku}: expiryDate required (product requires expiry)`,
          );
          continue;
        }

        // batchNumber optional — auto-generate for batch-tracked products when blank
        const batchNumber = product.trackBatches
          ? row.batchNumber || autoStockImportBatchNumber(product.sku, rowIndex)
          : null;

        lines.push({
          productId: Number(product.id),
          movementType: 'STOCK_IN',
          quantity: row.quantity,
          unitCost: row.unitCost,
          ...(product.trackBatches
            ? {
                batchNumber,
                expiryDate: row.expiryDate || null,
              }
            : {}),
        });
      }

      if (lines.length === 0) {
        toast.error(
          skipped.length
            ? `No matching products. Skipped: ${skipped.slice(0, 5).join(', ')}`
            : 'No stock lines to import.',
        );
        return;
      }

      // API allows max 200 lines per posting.
      let posted = 0;
      for (let i = 0; i < lines.length; i += 200) {
        const chunk = lines.slice(i, i + 200);
        await erpApi.postStockMovements(
          scopedStoreId,
          {
            reason: 'Bulk Excel stock import',
            referenceNo: `XLS-STOCK-${Date.now()}`,
            lines: chunk,
          },
          crypto.randomUUID(),
        );
        posted += chunk.length;
      }

      toast.success(
        `Posted STOCK IN for ${posted} line(s)${
          skipped.length ? `; skipped ${skipped.length}` : ''
        }.`,
      );
      setStockImportOpen(false);
      setStockImportPreview([]);
      invalidateInventory();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Stock Excel import failed');
    } finally {
      setStockImportPending(false);
    }
  };

  const canApproveInSelectedMoveStore = Boolean(
    moveStoreId && hasApiPermission('STOCK:APPROVE', moveStoreId)
  );
  const canCreateInSelectedMoveStore = Boolean(
    moveStoreId && hasApiPermission('STOCK:CREATE', moveStoreId)
  );
  const canUpdateInSelectedMoveStore = Boolean(
    moveStoreId && hasApiPermission('STOCK:UPDATE', moveStoreId)
  );

  const balances = balancesQuery.data?.data ?? [];
  const batches = batchesQuery.data?.data ?? [];
  const ledgerRows = ledgerQuery.data?.data ?? [];
  const activePagination =
    tab === 'stock'
      ? balancesQuery.data?.pagination
      : tab === 'batches'
      ? batchesQuery.data?.pagination
      : ledgerQuery.data?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Inventory & Stock Control</h1>
          <p className="text-xs text-muted-foreground">
            Live outlet-scoped stock balances, FEFO expiry batches, quarantine controls, and append-only
            stock ledger. Uses the header outlet filter.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OutletScopeHint label={scopeLabel} isAllOutlets={isAllOutlets} />
          {(canCreateAny || canUpdateAny || canApproveAny) && (
            <>
              {canCreateAny && (
                <Button size="sm" onClick={() => openMovementModal('IN')}>
                  <ArrowDownToLine className="h-3.5 w-3.5" /> Stock IN
                </Button>
              )}
              {(canUpdateAny || canApproveAny) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openMovementModal('OUT')}
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" /> Stock OUT / Write-Off
                </Button>
              )}
            </>
          )}
          {scopedStoreId && (
            <Button
              variant="outline"
              size="sm"
              disabled={reconcileMut.isPending}
              onClick={() => reconcileMut.mutate(scopedStoreId)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Reconcile
            </Button>
          )}
          {tab === 'stock' && canExportAny && (
            <Button
              variant="outline"
              size="sm"
              disabled={stockExportPending}
              onClick={() => void handleExportCurrentStockExcel()}
            >
              {stockExportPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}{' '}
              Export Stock Excel
            </Button>
          )}
          {tab === 'stock' && canCreateAny && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!scopedStoreId) {
                  toast.error('Select an outlet in the header before importing stock.');
                  return;
                }
                setStockImportOpen(true);
              }}
            >
              <Upload className="h-3.5 w-3.5" /> Import Stock Excel
            </Button>
          )}
          {tab === 'ledger' && canExportAny && (
            <Button variant="outline" size="sm" onClick={() => void handleExportLedgerExcel()}>
              <Download className="h-3.5 w-3.5" /> Export Ledger Excel
            </Button>
          )}
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-1.5">
          {([
            ['stock', 'Current Stock'],
            ['batches', 'Lots & Expiry'],
            ['ledger', 'Stock Ledger'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => {
                setTab(k);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === k
                  ? 'bg-emerald-600 text-white'
                  : 'bg-card border border-border hover:bg-muted'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'stock' && (
            <Select
              value={stockStatusFilter}
              onChange={(e) => {
                setStockStatusFilter(e.target.value as any);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_STOCK">In Stock</option>
              <option value="LOW_STOCK">Low Stock</option>
              <option value="OUT_OF_STOCK">Out of Stock</option>
            </Select>
          )}
          {tab === 'batches' && (
            <>
              <Select
                value={batchStatusFilter}
                onChange={(e) => {
                  setBatchStatusFilter(e.target.value as any);
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="ALL">All Lot Status</option>
                <option value="ACTIVE">Active</option>
                <option value="QUARANTINED">Quarantined</option>
                <option value="DEPLETED">Depleted</option>
              </Select>
              <Select
                value={expiryStatusFilter}
                onChange={(e) => {
                  setExpiryStatusFilter(e.target.value as any);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="ALL">All Expiry Health</option>
                <option value="EXPIRED">Expired</option>
                <option value="EXPIRING_SOON">Expiring Soon</option>
                <option value="HEALTHY">Healthy</option>
              </Select>
            </>
          )}
          {tab === 'ledger' && (
            <Select
              value={ledgerTypeFilter}
              onChange={(e) => {
                setLedgerTypeFilter(e.target.value as any);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="ALL">All Movement Types</option>
              {ALL_MOVEMENT_TYPES.map((mt) => (
                <option key={mt} value={mt}>
                  {mt}
                </option>
              ))}
            </Select>
          )}
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search SKU, product, batch, ref..."
            className="w-60"
          />
        </div>
      </div>

      {/* Tab 1: Current Stock */}
      {tab === 'stock' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">On-Hand</th>
                <th className="px-3 py-2.5">Sellable</th>
                <th className="px-3 py-2.5">Batches &amp; Expiry</th>
                <th className="px-3 py-2.5">Blocked (Exp / Quar)</th>
                <th className="px-3 py-2.5">Avg Cost</th>
                <th className="px-3 py-2.5">Valuation</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {balancesQuery.isLoading ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading stock balances...
                  </td>
                </tr>
              ) : balances.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                    No stock balances found for the selected outlet or filters.
                  </td>
                </tr>
              ) : (
                balances.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <div className="font-medium">{b.productName}</div>
                      <div className="text-[11px] font-mono text-muted-foreground">
                        {b.sku} · {b.trackBatches ? 'Batch-tracked' : 'Unbatched'}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{b.storeCode}</div>
                      <div className="text-[11px] text-muted-foreground">{b.storeName}</div>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {b.onHandQty} {b.baseUnit}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">
                      {b.sellableQty} {b.baseUnit}
                    </td>
                    <td className="px-3 py-2">
                      {b.trackBatches ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            {(b.batchesPreview ?? []).map((lot) => (
                              <Badge
                                key={lot.batchNumber}
                                tone={lot.status === 'QUARANTINED' ? 'amber' : 'slate'}
                                className="font-mono text-[10px]"
                              >
                                {lot.batchNumber} ({lot.remainingQty})
                              </Badge>
                            ))}
                            {(b.activeBatchCount ?? 0) > (b.batchesPreview?.length ?? 0) && (
                              <span className="text-[10px] text-muted-foreground">
                                +{(b.activeBatchCount ?? 0) - (b.batchesPreview?.length ?? 0)} more
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSearch(b.sku);
                                setTab('batches');
                                setPage(1);
                              }}
                              className="text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              View lots →
                            </button>
                          </div>
                          {b.earliestActiveExpiryDate && (
                            <div className="text-[11px] text-muted-foreground">
                              Next exp: {formatDate(b.earliestActiveExpiryDate)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Unbatched</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-muted-foreground">
                      {b.expiredQty > 0 || b.quarantinedQty > 0
                        ? `${b.expiredQty} exp / ${b.quarantinedQty} quar`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 font-mono">{formatINR(b.averageCost)}</td>
                    <td className="px-3 py-2 font-medium">{formatINR(b.valuation)}</td>
                    <td className="px-3 py-2">
                      <Badge
                        tone={
                          b.stockStatus === 'OUT_OF_STOCK'
                            ? 'red'
                            : b.stockStatus === 'LOW_STOCK'
                            ? 'amber'
                            : 'emerald'
                        }
                      >
                        {b.stockStatus === 'OUT_OF_STOCK'
                          ? 'Out of Stock'
                          : b.stockStatus === 'LOW_STOCK'
                          ? 'Low Stock'
                          : 'Healthy'}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Lots & Expiry */}
      {tab === 'batches' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Batch #</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Expiry / Best-Before</th>
                <th className="px-3 py-2.5">Remaining / Recv</th>
                <th className="px-3 py-2.5">Lot Cost</th>
                <th className="px-3 py-2.5">Status & Health</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {batchesQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading stock lots...
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                    No tracked stock lots found.
                  </td>
                </tr>
              ) : (
                batches.map((b) => {
                  const canUpdateBatch = hasApiPermission('STOCK:UPDATE', b.storeId);
                  return (
                    <tr key={b.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2 font-mono font-medium">{b.batchNumber}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{b.productName}</div>
                        <div className="text-[11px] font-mono text-muted-foreground">{b.sku}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{b.storeCode}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div>{b.expiryDate ? `Exp: ${formatDate(b.expiryDate)}` : 'No expiry'}</div>
                        {b.bestBeforeDate && (
                          <div className="text-[11px] text-muted-foreground">
                            BB: {formatDate(b.bestBeforeDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        <span className="font-semibold">{b.remainingQty}</span> / {b.receivedQty}{' '}
                        {b.baseUnit}
                      </td>
                      <td className="px-3 py-2 font-mono">{formatINR(b.costPrice)}</td>
                      <td className="px-3 py-2 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            tone={
                              b.status === 'ACTIVE'
                                ? 'emerald'
                                : b.status === 'QUARANTINED'
                                ? 'amber'
                                : 'slate'
                            }
                          >
                            {b.status}
                          </Badge>
                          {b.expiryDate && (
                            <Badge
                              tone={
                                b.isExpired
                                  ? 'red'
                                  : b.expiryHealth === 'EXPIRING_SOON'
                                  ? 'amber'
                                  : 'emerald'
                              }
                            >
                              {b.isExpired
                                ? 'Expired'
                                : b.daysUntilExpiry !== null
                                ? `${b.daysUntilExpiry}d left`
                                : 'Healthy'}
                            </Badge>
                          )}
                        </div>
                        {b.quarantineReason && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400">
                            {b.quarantineReason}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canUpdateBatch && b.status === 'ACTIVE' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setQuarantineTarget(b);
                              setQuarantineReason('');
                              setQuarantineKey(crypto.randomUUID());
                              setQuarantineError(null);
                            }}
                          >
                            <ShieldAlert className="h-3.5 w-3.5" /> Quarantine
                          </Button>
                        )}
                        {canUpdateBatch && b.status === 'QUARANTINED' && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={batchStatusMut.isPending}
                            onClick={() =>
                              batchStatusMut.mutate({
                                storeId: b.storeId,
                                batchId: b.id,
                                status: 'ACTIVE',
                                key: crypto.randomUUID(),
                              })
                            }
                          >
                            <ShieldCheck className="h-3.5 w-3.5" /> Release
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Stock Ledger */}
      {tab === 'ledger' && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Business Date / Time</th>
                <th className="px-3 py-2.5">Product / Lot</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Prev → New</th>
                <th className="px-3 py-2.5">Delta</th>
                <th className="px-3 py-2.5">Unit Cost</th>
                <th className="px-3 py-2.5">Reason / Ref</th>
                <th className="px-3 py-2.5">Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {ledgerQuery.isLoading ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-1.5" /> Loading stock ledger...
                  </td>
                </tr>
              ) : ledgerRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                    No ledger movements found.
                  </td>
                </tr>
              ) : (
                ledgerRows.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <div className="font-mono font-medium">{m.businessDate}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatDateTime(m.occurredAt)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{m.productName}</div>
                      <div className="text-[11px] font-mono text-muted-foreground">
                        {m.sku}
                        {m.batchNumber ? ` · Lot ${m.batchNumber}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2">{m.storeCode}</td>
                    <td className="px-3 py-2">
                      <Badge tone={m.movementQty > 0 ? 'emerald' : 'amber'}>
                        {m.movementType}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      <div>
                        {m.previousQty} → {m.updatedQty}
                      </div>
                      {m.batchPreviousQty !== null && m.batchUpdatedQty !== null && (
                        <div className="text-[11px] text-muted-foreground">
                          Lot: {m.batchPreviousQty} → {m.batchUpdatedQty}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-3 py-2 font-mono font-bold ${
                        m.movementQty > 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {m.movementQty > 0 ? `+${m.movementQty}` : m.movementQty}
                    </td>
                    <td className="px-3 py-2 font-mono">{formatINR(m.unitCost)}</td>
                    <td className="px-3 py-2">
                      <div>{m.reason}</div>
                      {m.referenceNo && (
                        <div className="text-[11px] font-mono text-muted-foreground">
                          {m.referenceNo}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{m.actorName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {activePagination && activePagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {activePagination.page} of {activePagination.totalPages} ({activePagination.total}{' '}
            records)
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= activePagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Opening Stock Dialog */}
      <Dialog
        open={openingOpen}
        onClose={() => setOpeningOpen(false)}
        title="Post Opening Stock (Once Per Outlet & SKU)"
      >
        <div className="space-y-3 text-xs">
          {openingError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
              {openingError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium">Outlet *</label>
              <Select
                value={openingStoreId}
                onChange={(e) => setOpeningStoreId(e.target.value)}
              >
                {accessibleStores
                  .filter((s) => hasApiPermission('STOCK:CREATE', s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <label className="font-medium">Reference No (optional)</label>
              <Input
                value={openingRefNo}
                onChange={(e) => setOpeningRefNo(e.target.value)}
                placeholder="e.g. OPEN-CHD-001"
              />
            </div>
          </div>
          <div>
            <label className="font-medium">Reason *</label>
            <Input value={openingReason} onChange={(e) => setOpeningReason(e.target.value)} />
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <label className="font-medium">Scan barcode to add line</label>
              <BarcodeScanInput
                autoFocus
                loading={openingScanLoading}
                placeholder="Scan product barcode / SKU for opening stock…"
                onScan={(code) => applyScannedProductToOpening(code)}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Opening Lines / Lots</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setOpeningLines((prev) => [...prev, createEmptyOpeningLine(products[0])])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Line
              </Button>
            </div>

            {openingLines.map((line, idx) => {
              const prod = productMap.get(line.productId);
              return (
                <div
                  key={idx}
                  className="rounded-md border border-border bg-muted/20 p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <Select
                      value={line.productId}
                      onChange={(e) => {
                        const nextProd = productMap.get(e.target.value);
                        setOpeningLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productId: e.target.value,
                                  unitCost: nextProd ? String(nextProd.purchasePrice) : row.unitCost,
                                }
                              : row
                          )
                        );
                      }}
                      className="flex-1"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku}) · {p.baseUnit}
                          {p.trackBatches ? ' [Tracked]' : ''}
                        </option>
                      ))}
                    </Select>
                    {openingLines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setOpeningLines((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-medium">
                        Quantity ({prod?.baseUnit || 'unit'}) *
                      </label>
                      <Input
                        type="number"
                        step={prod?.isWeightBased ? '0.001' : '1'}
                        value={line.quantity}
                        onChange={(e) =>
                          setOpeningLines((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantity: e.target.value } : row
                            )
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium">Unit Cost (INR)</label>
                      <Input
                        type="number"
                        step="0.0001"
                        value={line.unitCost}
                        onChange={(e) =>
                          setOpeningLines((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, unitCost: e.target.value } : row
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                  {prod?.trackBatches && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[11px] font-medium">Batch # *</label>
                        <Input
                          value={line.batchNumber}
                          onChange={(e) =>
                            setOpeningLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, batchNumber: e.target.value } : row
                              )
                            )
                          }
                          placeholder="LOT-01"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium">
                          Expiry Date {prod.requiresExpiry ? '*' : '(opt)'}
                        </label>
                        <Input
                          type="date"
                          value={line.expiryDate}
                          onChange={(e) =>
                            setOpeningLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, expiryDate: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium">Best Before (opt)</label>
                        <Input
                          type="date"
                          value={line.bestBeforeDate}
                          onChange={(e) =>
                            setOpeningLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, bestBeforeDate: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-md bg-muted/40 px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Idempotency-Key (reused on retry)</span>
              <button
                type="button"
                className="underline hover:text-foreground"
                onClick={() => setOpeningKey(crypto.randomUUID())}
              >
                New key
              </button>
            </div>
            <Input
              value={openingKey}
              onChange={(e) => setOpeningKey(e.target.value)}
              className="font-mono text-[11px]"
              aria-label="Opening Idempotency Key"
            />
          </div>

          <Button
            className="w-full"
            disabled={openingMut.isPending}
            onClick={() => {
              setOpeningError(null);
              openingMut.mutate();
            }}
          >
            {openingMut.isPending ? 'Posting Opening Stock...' : 'Confirm Opening Stock'}
          </Button>
        </div>
      </Dialog>

      {/* Stock Movement Dialog */}
      <Dialog
        open={movementOpen}
        onClose={() => setMovementOpen(false)}
        title="Record Stock Movement"
      >
        <div className="space-y-3 text-xs">
          {moveError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
              {moveError}
            </div>
          )}

          {!canApproveInSelectedMoveStore && moveStoreId && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Write-offs (Damaged, Expired, Missing) and Count Adjustments require Store Manager or Owner approval (`STOCK:APPROVE`).
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium">Outlet *</label>
              <Select value={moveStoreId} onChange={(e) => setMoveStoreId(e.target.value)}>
                {accessibleStores
                  .filter(
                    (s) =>
                      hasApiPermission('STOCK:CREATE', s.id) ||
                      hasApiPermission('STOCK:UPDATE', s.id) ||
                      hasApiPermission('STOCK:APPROVE', s.id)
                  )
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <label className="font-medium">Movement Type *</label>
              <Select
                value={moveType}
                onChange={(e) => {
                  const next = e.target.value as MovementActionType;
                  setMoveType(next);
                  setMoveBatchId('');
                  setMoveError(null);
                  if (next === 'STOCK_IN') setMoveReason('Manual replenishment');
                  else if (next === 'STOCK_OUT') setMoveReason('Authorized stock removal');
                  else if (next === 'DAMAGED') setMoveReason('Damaged stock write-off');
                  else if (next === 'EXPIRED') setMoveReason('Expired stock write-off');
                  else if (next === 'MISSING') setMoveReason('Cycle-count shrinkage write-off');
                  else setMoveReason('Physical audit adjustment');
                }}
              >
                {canCreateInSelectedMoveStore && (
                  <option value="STOCK_IN">Stock IN (Replenishment)</option>
                )}
                {canUpdateInSelectedMoveStore && (
                  <option value="STOCK_OUT">Stock OUT (FEFO Removal)</option>
                )}
                <option value="DAMAGED" disabled={!canApproveInSelectedMoveStore}>
                  Damaged Write-Off {!canApproveInSelectedMoveStore ? '(Requires Approval)' : ''}
                </option>
                <option value="EXPIRED" disabled={!canApproveInSelectedMoveStore}>
                  Expired Write-Off {!canApproveInSelectedMoveStore ? '(Requires Approval)' : ''}
                </option>
                <option value="MISSING" disabled={!canApproveInSelectedMoveStore}>
                  Missing / Shrinkage {!canApproveInSelectedMoveStore ? '(Requires Approval)' : ''}
                </option>
                <option value="ADJUSTMENT" disabled={!canApproveInSelectedMoveStore}>
                  Count Adjustment {!canApproveInSelectedMoveStore ? '(Requires Approval)' : ''}
                </option>
              </Select>
            </div>
          </div>

          {moveType === 'ADJUSTMENT' && (
            <div>
              <label className="font-medium">Adjustment Direction</label>
              <Select
                value={adjustDirection}
                onChange={(e) => setAdjustDirection(e.target.value as 'IN' | 'OUT')}
              >
                <option value="OUT">Decrease Stock (OUT)</option>
                <option value="IN">Increase Stock (IN)</option>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-medium">Scan barcode to select product</label>
            <BarcodeScanInput
              autoFocus={moveType === 'STOCK_IN'}
              loading={moveScanLoading}
              placeholder="Scan barcode / SKU to stock in…"
              onScan={(code) => applyScannedProductToMovement(code)}
            />
          </div>

          <div>
            <label className="font-medium">Product *</label>
            <Select
              value={moveProductId}
              onChange={(e) => {
                const nextProd = productMap.get(e.target.value);
                setMoveProductId(e.target.value);
                setMoveBatchId('');
                if (nextProd) setMoveUnitCost(String(nextProd.purchasePrice));
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) · {p.baseUnit}
                  {p.trackBatches ? ' [Tracked]' : ''}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium">
                Quantity ({selectedMoveProduct?.baseUnit || 'unit'}) *
              </label>
              <Input
                type="number"
                step={selectedMoveProduct?.isWeightBased ? '0.001' : '1'}
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
              />
            </div>
            {(moveType === 'STOCK_IN' ||
              (moveType === 'ADJUSTMENT' && adjustDirection === 'IN')) ? (
              <div>
                <label className="font-medium">Unit Cost (INR)</label>
                <Input
                  type="number"
                  step="0.0001"
                  value={moveUnitCost}
                  onChange={(e) => setMoveUnitCost(e.target.value)}
                />
              </div>
            ) : (
              <div>
                <label className="font-medium">Reference No (optional)</label>
                <Input
                  value={moveRefNo}
                  onChange={(e) => setMoveRefNo(e.target.value)}
                  placeholder="Optional voucher ref"
                />
              </div>
            )}
          </div>

          {selectedMoveProduct &&
            (moveType === 'STOCK_IN' ||
              (moveType === 'ADJUSTMENT' && adjustDirection === 'IN')) &&
            (selectedMoveProduct.trackBatches ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium">Batch Number *</label>
                  <Input
                    value={moveBatchNo}
                    onChange={(e) => setMoveBatchNo(e.target.value)}
                    placeholder="LOT-2612"
                  />
                </div>
                <div>
                  <label className="font-medium">
                    Expiry Date {selectedMoveProduct.requiresExpiry ? '*' : '(optional)'}
                  </label>
                  <Input
                    type="date"
                    value={moveExpiryDate}
                    onChange={(e) => setMoveExpiryDate(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                Batch &amp; expiry tracking is disabled for this legacy product. Enable{' '}
                <span className="font-medium text-foreground">Track Batches / Lots</span> on the
                Products page to record optional expiry dates.
              </div>
            ))}

          {selectedMoveProduct?.trackBatches &&
            moveType !== 'STOCK_IN' &&
            !(moveType === 'ADJUSTMENT' && adjustDirection === 'IN') && (
              <div>
                <label className="font-medium">Target Lot (optional; blank = Auto FEFO)</label>
                <Select value={moveBatchId} onChange={(e) => setMoveBatchId(e.target.value)}>
                  <option value="">Auto-allocate (FEFO / Expired)</option>
                  {availableBatchesForMove.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} · Rem: {b.remainingQty} ({b.status}
                      {b.expiryDate ? `, Exp ${b.expiryDate}` : ''})
                    </option>
                  ))}
                </Select>
              </div>
            )}

          <div>
            <label className="font-medium">Reason *</label>
            <Input value={moveReason} onChange={(e) => setMoveReason(e.target.value)} />
          </div>

          <div className="rounded-md bg-muted/40 px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Idempotency-Key (reused on retry)</span>
              <button
                type="button"
                className="underline hover:text-foreground"
                onClick={() => setMoveKey(crypto.randomUUID())}
              >
                New key
              </button>
            </div>
            <Input
              value={moveKey}
              onChange={(e) => setMoveKey(e.target.value)}
              className="font-mono text-[11px]"
              aria-label="Movement Idempotency Key"
            />
          </div>

          <Button
            className="w-full"
            disabled={movementMut.isPending}
            onClick={() => {
              setMoveError(null);
              movementMut.mutate();
            }}
          >
            {movementMut.isPending ? 'Posting Stock Movement...' : 'Confirm Stock Movement'}
          </Button>
        </div>
      </Dialog>

      {/* Quarantine Reason Dialog */}
      <Dialog
        open={Boolean(quarantineTarget)}
        onClose={() => setQuarantineTarget(null)}
        title={`Quarantine Lot — ${quarantineTarget?.batchNumber || ''}`}
      >
        <div className="space-y-3 text-xs">
          {quarantineError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
              {quarantineError}
            </div>
          )}
          <p className="text-muted-foreground">
            Quarantined lots remain in physical on-hand stock but are immediately excluded from sellable quantity until released or written off.
          </p>
          <div>
            <label className="font-medium">Quarantine Reason *</label>
            <Input
              value={quarantineReason}
              onChange={(e) => setQuarantineReason(e.target.value)}
              placeholder="e.g., Damaged packaging / Quality hold"
            />
          </div>
          <Button
            className="w-full"
            disabled={batchStatusMut.isPending}
            onClick={() => {
              setQuarantineError(null);
              if (!quarantineTarget) return;
              batchStatusMut.mutate({
                storeId: quarantineTarget.storeId,
                batchId: quarantineTarget.id,
                status: 'QUARANTINED',
                quarantineReason: quarantineReason.trim(),
                key: quarantineKey,
              });
            }}
          >
            {batchStatusMut.isPending ? 'Quarantining...' : 'Confirm Quarantine'}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={stockImportOpen}
        onClose={() => {
          if (stockImportPending) return;
          setStockImportOpen(false);
          setStockImportPreview([]);
        }}
        title="Bulk Stock Excel Import"
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3">
            <span>
              Columns: sku (optional), barcode, productName, quantity, unitCost, batchNumber
              (optional), expiryDate (optional). Identify by barcode and/or sku and/or name.
              Blank batch → auto lot for tracked products. Posts{' '}
              <span className="font-medium">STOCK IN</span> at the header outlet.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void downloadStockImportTemplate('24seven-stock-import-template.xlsx').catch(() =>
                  toast.error('Unable to download template.'),
                )
              }
            >
              <Download className="h-3.5 w-3.5" /> Download Template
            </Button>
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleStockImportFile}
            className="block w-full text-xs"
          />
          {stockImportPreview.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">Preview ({stockImportPreview.length} rows):</p>
              <div className="max-h-48 overflow-y-auto rounded border border-border divide-y divide-border">
                {stockImportPreview.map((r, i) => (
                  <div
                    key={`${r.sku || r.barcode}-${i}`}
                    className="flex justify-between gap-2 px-2.5 py-1.5"
                  >
                    <span>
                      {r.productName || r.sku || r.barcode}{' '}
                      <span className="font-mono text-muted-foreground">
                        ({r.sku || r.barcode || '—'})
                      </span>
                    </span>
                    <span className="font-medium">+{r.quantity}</span>
                  </div>
                ))}
              </div>
              <Button
                className="w-full"
                disabled={stockImportPending}
                onClick={() => void confirmStockImport()}
              >
                {stockImportPending
                  ? 'Posting stock…'
                  : `Confirm Import (${stockImportPreview.length} lines)`}
              </Button>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
