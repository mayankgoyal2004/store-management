import ExcelJS from 'exceljs';
import type { ApiProductUnit } from '@/types/api';

export const PRODUCT_UNIT_OPTIONS: ApiProductUnit[] = [
  'PCS',
  'KG',
  'G',
  'L',
  'ML',
  'PACK',
  'BOX',
  'DOZEN',
];

export type ProductExcelRow = {
  name: string;
  sku?: string;
  barcode?: string;
  hsnCode?: string;
  category: string;
  brand: string;
  unit: string;
  label?: string;
  purchasePrice?: number | null;
  sellingPrice: number;
  mrp?: number | null;
  taxRate?: number | null;
  minStockLevel?: number | null;
  currentStock?: number | null;
  batchNumber?: string;
  expiryDate?: string;
  storeSellingPrice?: number | null;
  status?: string;
};

export const PRODUCT_EXCEL_HEADERS = [
  'name',
  'sku',
  'barcode',
  'hsnCode',
  'category',
  'brand',
  'unit',
  'label',
  'purchasePrice',
  'sellingPrice',
  'mrp',
  'taxRate',
  'minStockLevel',
  'currentStock',
  'batchNumber',
  'expiryDate',
  'storeSellingPrice',
] as const;

const EXPORT_HEADERS = [...PRODUCT_EXCEL_HEADERS, 'status'] as const;

/** 1-based column for `unit` in PRODUCT_EXCEL_HEADERS. */
const UNIT_COL = PRODUCT_EXCEL_HEADERS.indexOf('unit') + 1;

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

function applyUnitDropdown(sheet: ExcelJS.Worksheet, startRow: number, endRow: number) {
  const list = `"${PRODUCT_UNIT_OPTIONS.join(',')}"`;
  for (let row = startRow; row <= endRow; row += 1) {
    sheet.getCell(row, UNIT_COL).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [list],
      showErrorMessage: true,
      errorTitle: 'Invalid unit',
      error: `Choose one of: ${PRODUCT_UNIT_OPTIONS.join(', ')}`,
      promptTitle: 'Unit',
      prompt: 'Select product unit',
      showInputMessage: true,
    };
  }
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

function rowToValues(row: ProductExcelRow, includeStatus: boolean) {
  const values: (string | number | null | undefined)[] = [
    row.name,
    row.sku ?? '',
    row.barcode ?? '',
    row.hsnCode ?? '',
    row.category,
    row.brand,
    row.unit,
    row.label ?? '',
    row.purchasePrice ?? '',
    row.sellingPrice,
    row.mrp ?? '',
    row.taxRate ?? 0,
    row.minStockLevel ?? '',
    row.currentStock ?? '',
    row.batchNumber ?? '',
    row.expiryDate ?? '',
    row.storeSellingPrice ?? '',
  ];
  if (includeStatus) values.push(row.status ?? '');
  return values;
}

function sampleGroceryRows(category: string, brand: string): ProductExcelRow[] {
  return [
    {
      name: 'Organic Brown Rice',
      sku: 'FM-IMP-001',
      barcode: '8909999000001',
      hsnCode: '1006',
      category,
      brand,
      unit: 'KG',
      label: '1kg pack',
      purchasePrice: 110,
      sellingPrice: 135,
      mrp: 150,
      taxRate: 0,
      minStockLevel: 15,
      currentStock: 50,
      batchNumber: 'LOT-RICE-01',
      expiryDate: '2027-06-30',
      storeSellingPrice: null,
    },
    {
      name: 'Cold Pressed Mustard Oil',
      sku: 'FM-IMP-002',
      barcode: '8909999000002',
      hsnCode: '1514',
      category,
      brand,
      unit: 'L',
      label: '1L bottle',
      purchasePrice: 165,
      sellingPrice: 195,
      mrp: 215,
      taxRate: 0,
      minStockLevel: 10,
      currentStock: 24,
      batchNumber: 'LOT-OIL-01',
      expiryDate: '2027-03-15',
      storeSellingPrice: 189,
    },
    {
      name: 'Farm Tomatoes',
      sku: 'FM-IMP-003',
      barcode: '8909999000003',
      hsnCode: '0702',
      category,
      brand,
      unit: 'KG',
      label: '',
      purchasePrice: 40,
      sellingPrice: 55,
      mrp: 60,
      taxRate: 0,
      minStockLevel: 20,
      currentStock: 35,
      batchNumber: '',
      expiryDate: '',
      storeSellingPrice: null,
    },
  ];
}

/** Import template with unit dropdown (Excel data validation). */
export async function downloadProductImportTemplate(
  filename: string,
  opts?: { category?: string; brand?: string },
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '24Seven ERP';
  const sheet = workbook.addWorksheet('Products', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  writeHeaderRow(sheet, PRODUCT_EXCEL_HEADERS);

  const rows = sampleGroceryRows(
    opts?.category || 'Dairy & Bakery',
    opts?.brand || 'Amul',
  );
  for (const row of rows) {
    sheet.addRow(rowToValues(row, false));
  }

  const blankEnd = Math.max(rows.length + 50, 100);
  applyUnitDropdown(sheet, 2, blankEnd + 1);

  sheet.columns = PRODUCT_EXCEL_HEADERS.map((key) => ({
    key,
    width:
      key === 'name'
        ? 28
        : key === 'barcode' || key === 'batchNumber'
          ? 16
          : key === 'label' || key === 'category'
            ? 14
            : 12,
  }));

  await downloadWorkbook(workbook, filename);
}

/** Export current product list with unit dropdown for re-import edits. */
export async function downloadProductExport(filename: string, rows: ProductExcelRow[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '24Seven ERP';
  const sheet = workbook.addWorksheet('Products', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  writeHeaderRow(sheet, EXPORT_HEADERS);

  for (const row of rows) {
    sheet.addRow(rowToValues(row, true));
  }

  const endRow = Math.max(rows.length + 1, 2);
  applyUnitDropdown(sheet, 2, Math.max(endRow, 100));

  sheet.columns = EXPORT_HEADERS.map((key) => ({
    key,
    width: key === 'name' ? 28 : key === 'barcode' ? 16 : 12,
  }));

  await downloadWorkbook(workbook, filename);
}

export function parseProductUnit(raw: string): ApiProductUnit {
  const key = raw.trim().toUpperCase();
  return (PRODUCT_UNIT_OPTIONS.includes(key as ApiProductUnit) ? key : 'PACK') as ApiProductUnit;
}

export function formatUnitLabel(unit: string, fallbackLabel?: string | null) {
  const label = fallbackLabel?.trim();
  return label ? `${unit} · ${label}` : unit || '—';
}
