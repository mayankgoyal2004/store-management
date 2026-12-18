import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import type { ApiStockBalance } from '@/types/api';

export type StockExcelExportRow = {
  storeCode: string;
  storeName: string;
  sku: string;
  barcode: string;
  productName: string;
  unit: string;
  onHandQty: number;
  sellableQty: number;
  reservedQty: number;
  minStockLevel: number;
  averageCost: number;
  stockStatus: string;
};

export type StockExcelImportRow = {
  sku: string;
  barcode: string;
  productName: string;
  quantity: number;
  unitCost: number | null;
  batchNumber: string;
  expiryDate: string;
};

const EXPORT_HEADERS = [
  'storeCode',
  'storeName',
  'sku',
  'barcode',
  'productName',
  'unit',
  'onHandQty',
  'sellableQty',
  'reservedQty',
  'minStockLevel',
  'averageCost',
  'stockStatus',
] as const;

/** sku / batchNumber / expiryDate are optional; identify product by barcode or sku or name. */
const IMPORT_HEADERS = [
  'sku',
  'barcode',
  'productName',
  'quantity',
  'unitCost',
  'batchNumber',
  'expiryDate',
] as const;

async function downloadWorkbook(workbook: ExcelJS.Workbook, filename: string) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function writeHeaderRow(sheet: ExcelJS.Worksheet, headers: readonly string[]) {
  const header = sheet.addRow([...headers]);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE8F5E9' },
    };
  });
}

export function balanceToExcelRow(b: ApiStockBalance): StockExcelExportRow {
  return {
    storeCode: b.storeCode,
    storeName: b.storeName,
    sku: b.sku,
    barcode: b.barcode || '',
    productName: b.productName,
    unit: b.baseUnit,
    onHandQty: b.onHandQty,
    sellableQty: b.sellableQty,
    reservedQty: b.reservedQty,
    minStockLevel: b.effectiveMinStockLevel,
    averageCost: b.averageCost,
    stockStatus: b.stockStatus,
  };
}

export async function downloadStockBalancesExport(
  filename: string,
  rows: StockExcelExportRow[],
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '24Seven ERP';
  const sheet = workbook.addWorksheet('Current Stock', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  writeHeaderRow(sheet, EXPORT_HEADERS);
  for (const row of rows) {
    sheet.addRow([
      row.storeCode,
      row.storeName,
      row.sku,
      row.barcode,
      row.productName,
      row.unit,
      row.onHandQty,
      row.sellableQty,
      row.reservedQty,
      row.minStockLevel,
      row.averageCost,
      row.stockStatus,
    ]);
  }
  sheet.columns = EXPORT_HEADERS.map((key) => ({
    key,
    width: key === 'productName' || key === 'storeName' ? 28 : key === 'barcode' ? 16 : 12,
  }));
  await downloadWorkbook(workbook, filename);
}

export async function downloadStockImportTemplate(filename: string) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '24Seven ERP';
  const sheet = workbook.addWorksheet('Stock IN', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  writeHeaderRow(sheet, IMPORT_HEADERS);
  // Row 1: full optional fields filled
  sheet.addRow(['FM-IMP-001', '8909999000001', 'Organic Brown Rice', 25, 110, 'LOT-RICE-01', '2027-06-30']);
  // Row 2: sku optional (barcode + name), batch/expiry optional
  sheet.addRow(['', '8909999000002', 'Cold Pressed Mustard Oil', 12, 165, '', '']);
  // Row 3: barcode-only identity; batch/expiry left blank (auto-batch if product is tracked)
  sheet.addRow(['', '8909999000003', '', 40, 40, '', '']);
  sheet.getCell('A1').note = 'Optional — leave blank if barcode is provided';
  sheet.getCell('F1').note = 'Optional — auto-generated for batch-tracked products when blank';
  sheet.getCell('G1').note = 'Optional — required only when product requires expiry';
  sheet.columns = IMPORT_HEADERS.map((key) => ({
    key,
    width: key === 'productName' ? 28 : key === 'barcode' || key === 'batchNumber' ? 16 : 12,
  }));
  await downloadWorkbook(workbook, filename);
}

/** Excel often stores barcodes as numbers → scientific notation; keep full digits. */
export function cellToBarcode(raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw.toFixed(0);
  }
  const text = String(raw).trim();
  if (/e\+/i.test(text)) {
    const n = Number(text);
    if (Number.isFinite(n)) return n.toFixed(0);
  }
  return text;
}

/** Auto lot code when Excel omits batchNumber for a batch-tracked SKU. */
export function autoStockImportBatchNumber(productSku: string, rowIndex: number): string {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const skuPart = (productSku || 'SKU').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || 'SKU';
  return `AUTO-${day}-${skuPart}-${rowIndex + 1}`;
}

function excelDateToIso(raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed) return '';
    const mm = String(parsed.m).padStart(2, '0');
    const dd = String(parsed.d).padStart(2, '0');
    return `${parsed.y}-${mm}-${dd}`;
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return '';
}

export function parseStockImportExcel(buffer: ArrayBuffer): StockExcelImportRow[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
    raw: true,
  });
  const rows: StockExcelImportRow[] = [];
  for (const raw of rawRows) {
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      norm[k.trim().toLowerCase()] = v;
    }
    const sku = String(norm.sku ?? '').trim().toUpperCase();
    const barcode = cellToBarcode(norm.barcode);
    const productName = String(norm.productname ?? norm['product name'] ?? norm.name ?? '').trim();
    const qtyRaw =
      norm.quantity ??
      norm.qty ??
      norm.stockqty ??
      norm['stock qty'] ??
      norm.currentstock ??
      norm['current stock'];
    const quantity = Number(qtyRaw);
    // Identity: any of sku / barcode / productName (all optional individually)
    if ((!sku && !barcode && !productName) || !Number.isFinite(quantity) || quantity <= 0) {
      continue;
    }
    const costRaw = norm.unitcost ?? norm['unit cost'] ?? norm.cost ?? norm.purchaseprice;
    let unitCost: number | null = null;
    if (costRaw !== undefined && String(costRaw).trim() !== '') {
      const n = Number(costRaw);
      unitCost = Number.isFinite(n) ? n : null;
    }
    rows.push({
      sku,
      barcode,
      productName,
      quantity,
      unitCost,
      batchNumber: String(norm.batchnumber ?? norm['batch number'] ?? norm.batch ?? '').trim(),
      expiryDate: excelDateToIso(norm.expirydate ?? norm['expiry date'] ?? norm.expiry),
    });
  }
  return rows;
}
