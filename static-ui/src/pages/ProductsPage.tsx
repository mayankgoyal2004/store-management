import * as React from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Upload, Download, Trash2, Edit2, Barcode as BarcodeIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { Product } from '@/types/erp';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { exportToCSV, formatINR } from '@/lib/utils';

const productSchema = z.object({
  name: z.string().min(2, 'Product name is required'),
  sku: z.string().min(2, 'SKU is required'),
  barcode: z.string().min(6, 'Barcode must be at least 6 digits'),
  categoryId: z.string().min(1),
  brandId: z.string().min(1),
  unit: z.enum(['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'box', 'dozen']),
  isWeightBased: z.boolean(),
  purchasePrice: z.coerce.number().min(1),
  sellingPrice: z.coerce.number().min(1),
  mrp: z.coerce.number().min(1),
  taxRate: z.coerce.number().min(0).max(28),
  minStockLevel: z.coerce.number().min(0),
  active: z.boolean(),
});

type ProductFormValues = z.infer<typeof productSchema>;

export function ProductsPage() {
  const { data, activeStoreId, addProduct, updateProduct, deleteProducts, bulkImportProducts } = useErpStore();
  const [catFilter, setCatFilter] = React.useState('ALL');
  const [selectedRows, setSelectedRows] = React.useState<Product[]>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Product | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importPreview, setImportPreview] = React.useState<Omit<Product, 'id' | 'createdAt'>[]>([]);
  const [labelProd, setLabelProd] = React.useState<Product | null>(null);

  const catMap = React.useMemo(() => Object.fromEntries(data.categories.map((c) => [c.id, c.name])), [data.categories]);
  const brandMap = React.useMemo(() => Object.fromEntries(data.brands.map((b) => [b.id, b.name])), [data.brands]);

  const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      unit: 'pack', isWeightBased: false, taxRate: 5, minStockLevel: 15, active: true,
      categoryId: data.categories[0]?.id, brandId: data.brands[0]?.id,
    },
  });

  const openCreate = () => {
    setEditing(null);
    reset({
      name: '', sku: `FM-NEW-${Math.floor(100 + Math.random() * 899)}`,
      barcode: `8901234${Math.floor(100000 + Math.random() * 899999)}`,
      categoryId: data.categories[0]?.id, brandId: data.brands[0]?.id,
      unit: 'pack', isWeightBased: false, purchasePrice: 80, sellingPrice: 100, mrp: 110,
      taxRate: 5, minStockLevel: 15, active: true,
    });
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    reset({
      name: p.name, sku: p.sku, barcode: p.barcode, categoryId: p.categoryId, brandId: p.brandId,
      unit: p.unit, isWeightBased: p.isWeightBased, purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice, mrp: p.mrp, taxRate: p.taxRate, minStockLevel: p.minStockLevel, active: p.active,
    });
    setFormOpen(true);
  };

  const onSubmit = (vals: ProductFormValues) => {
    const res = editing ? updateProduct(editing.id, vals) : addProduct(vals);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(editing ? 'Product updated.' : 'Product added to catalog.');
    setFormOpen(false);
  };

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || '').split(/\r?\n/).filter(Boolean);
      const parsed: Omit<Product, 'id' | 'createdAt'>[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
        if (cols.length < 6) continue;
        parsed.push({
          name: cols[0],
          sku: cols[1],
          barcode: cols[2],
          categoryId: data.categories[0].id,
          brandId: data.brands[0].id,
          unit: (cols[3] as Product['unit']) || 'pack',
          isWeightBased: cols[3] === 'kg',
          purchasePrice: Number(cols[4]) || 50,
          sellingPrice: Number(cols[5]) || 65,
          mrp: Number(cols[6]) || Number(cols[5]) || 70,
          taxRate: Number(cols[7]) || 5,
          minStockLevel: 15,
          active: true,
        });
      }
      setImportPreview(parsed);
    };
    reader.readAsText(file);
  };

  const downloadTemplate = () => {
    exportToCSV('freshmart-product-import-template.csv', [
      { name: 'Organic Brown Rice 1kg', sku: 'FM-IMP-001', barcode: '8909999000001', unit: 'pack', purchasePrice: 110, sellingPrice: 135, mrp: 150, taxRate: 5 },
      { name: 'Cold Pressed Mustard Oil 1L', sku: 'FM-IMP-002', barcode: '8909999000002', unit: 'L', purchasePrice: 165, sellingPrice: 195, mrp: 215, taxRate: 5 },
    ]);
  };

  const getStoreStock = (pid: string) => {
    if (activeStoreId === 'ALL') {
      return data.stores.reduce((sum, s) => sum + (data.stock[s.id]?.[pid] ?? 0), 0);
    }
    return data.stock[activeStoreId]?.[pid] ?? 0;
  };

  const filtered = React.useMemo(
    () => data.products.filter((p) => catFilter === 'ALL' || p.categoryId === catFilter),
    [data.products, catFilter]
  );

  const columns: ColumnDef<Product>[] = [
    {
      id: 'select',
      header: ({ table }) => (
        <input type="checkbox" checked={table.getIsAllPageRowsSelected()} onChange={table.getToggleAllPageRowsSelectedHandler()} className="accent-emerald-600" />
      ),
      cell: ({ row }) => (
        <input type="checkbox" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} className="accent-emerald-600" />
      ),
      enableSorting: false,
    },
    {
      accessorKey: 'name',
      header: 'Product',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.name}</div>
          <div className="text-[11px] text-muted-foreground font-mono">{row.original.sku} · {row.original.barcode}</div>
        </div>
      ),
    },
    { accessorKey: 'categoryId', header: 'Category', cell: ({ row }) => catMap[row.original.categoryId] || '—' },
    { accessorKey: 'brandId', header: 'Brand', cell: ({ row }) => brandMap[row.original.brandId] || '—' },
    { accessorKey: 'purchasePrice', header: 'Cost', cell: ({ row }) => formatINR(row.original.purchasePrice) },
    { accessorKey: 'sellingPrice', header: 'Selling', cell: ({ row }) => <span className="font-semibold text-emerald-600">{formatINR(row.original.sellingPrice)}</span> },
    { accessorKey: 'mrp', header: 'MRP', cell: ({ row }) => formatINR(row.original.mrp) },
    { accessorKey: 'taxRate', header: 'GST', cell: ({ row }) => `${row.original.taxRate}%` },
    {
      id: 'stock',
      header: 'Stock',
      cell: ({ row }) => {
        const qty = getStoreStock(row.original.id);
        return <Badge tone={qty === 0 ? 'red' : qty <= row.original.minStockLevel ? 'amber' : 'emerald'}>{qty} {row.original.unit}</Badge>;
      },
    },
    {
      id: 'actions',
      header: 'Actions',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setLabelProd(row.original)} title="Barcode Label"><BarcodeIcon className="h-3.5 w-3.5" /></Button>
          <Button variant="ghost" size="icon" onClick={() => openEdit(row.original)} title="Edit"><Edit2 className="h-3.5 w-3.5" /></Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Product Catalog ({data.products.length} SKUs)</h1>
          <p className="text-xs text-muted-foreground">Centralized grocery catalog with duplicate SKU/barcode protection & bulk CSV tools.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedRows.length > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                deleteProducts(selectedRows.map((r) => r.id));
                toast.success(`Deleted ${selectedRows.length} product(s).`);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete ({selectedRows.length})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5" /> Bulk CSV Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              exportToCSV('freshmart-products.csv', filtered.map((p) => ({
                sku: p.sku, barcode: p.barcode, name: p.name, category: catMap[p.categoryId],
                purchasePrice: p.purchasePrice, sellingPrice: p.sellingPrice, mrp: p.mrp, gst: p.taxRate,
              })));
              toast.success('Products exported to CSV.');
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> Add Product</Button>
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        enableRowSelection
        onSelectionChange={setSelectedRows}
        searchPlaceholder="Search by name, SKU, or EAN barcode..."
        toolbarExtra={
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-44">
            <option value="ALL">All Categories</option>
            {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        }
      />

      {/* Add / Edit Product Dialog */}
      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Product' : 'Create Product'}>
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3 text-xs">
          <div className="col-span-2">
            <label className="font-medium">Product Name *</label>
            <Input {...register('name')} />
            {errors.name && <p className="text-red-500 text-[11px]">{errors.name.message}</p>}
          </div>
          <div>
            <label className="font-medium">SKU *</label>
            <Input {...register('sku')} />
          </div>
          <div>
            <label className="font-medium">Barcode (EAN-13) *</label>
            <div className="flex gap-1">
              <Input {...register('barcode')} />
              <Button type="button" variant="outline" size="sm" onClick={() => setValue('barcode', `8901234${Math.floor(100000 + Math.random() * 899999)}`)}>Gen</Button>
            </div>
          </div>
          <div>
            <label className="font-medium">Category</label>
            <Select {...register('categoryId')}>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div>
            <label className="font-medium">Brand</label>
            <Select {...register('brandId')}>
              {data.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </div>
          <div>
            <label className="font-medium">Unit</label>
            <Select {...register('unit')}>
              {['pack', 'kg', 'g', 'L', 'ml', 'pcs', 'box', 'dozen'].map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </div>
          <div>
            <label className="font-medium">GST Rate (%)</label>
            <Select {...register('taxRate')}>
              {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}% GST</option>)}
            </Select>
          </div>
          <div><label className="font-medium">Purchase Price (₹)</label><Input type="number" step="0.01" {...register('purchasePrice')} /></div>
          <div><label className="font-medium">Selling Price (₹)</label><Input type="number" step="0.01" {...register('sellingPrice')} /></div>
          <div><label className="font-medium">MRP (₹)</label><Input type="number" step="0.01" {...register('mrp')} /></div>
          <div><label className="font-medium">Min Stock Alert</label><Input type="number" {...register('minStockLevel')} /></div>
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" {...register('isWeightBased')} className="accent-emerald-600" /> Weight-based loose item (prompts scale in POS)
          </label>
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Save Changes' : 'Create Product'}</Button>
          </div>
        </form>
      </Dialog>

      {/* Bulk CSV Import Dialog */}
      <Dialog open={importOpen} onClose={() => setImportOpen(false)} title="Bulk Product CSV Import">
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 p-3">
            <span>Need the exact CSV column layout?</span>
            <Button variant="outline" size="sm" onClick={downloadTemplate}><Download className="h-3.5 w-3.5" /> Download Template</Button>
          </div>
          <input type="file" accept=".csv" onChange={handleCSVUpload} className="block w-full text-xs" />
          {importPreview.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">Preview ({importPreview.length} rows parsed):</p>
              <div className="max-h-48 overflow-y-auto rounded border border-border divide-y divide-border">
                {importPreview.map((r, i) => (
                  <div key={i} className="flex justify-between px-2.5 py-1.5">
                    <span>{r.name} ({r.sku})</span>
                    <span>{formatINR(r.sellingPrice)}</span>
                  </div>
                ))}
              </div>
              <Button
                className="w-full"
                onClick={() => {
                  const res = bulkImportProducts(importPreview);
                  toast.success(`Imported ${res.imported} products (${res.skipped} duplicate/invalid skipped).`);
                  setImportPreview([]);
                  setImportOpen(false);
                }}
              >
                Confirm Import ({importPreview.length} Products)
              </Button>
            </div>
          )}
        </div>
      </Dialog>

      {/* Barcode Label Preview */}
      <Dialog open={!!labelProd} onClose={() => setLabelProd(null)} title="Shelf Barcode Label Preview" maxWidth="max-w-xs">
        {labelProd && (
          <div className="space-y-3 text-center">
            <div className="rounded-md border-2 border-dashed border-border p-4 bg-white text-black">
              <div className="text-xs font-bold">{data.settings.businessName}</div>
              <div className="text-xs mt-1 font-medium">{labelProd.name}</div>
              <div className="my-2 font-mono text-lg tracking-[0.25em] border-y border-black py-1">|||| ||| || ||||</div>
              <div className="font-mono text-xs">{labelProd.barcode}</div>
              <div className="mt-1 flex justify-between text-xs font-bold">
                <span>MRP: {formatINR(labelProd.mrp)}</span>
                <span>OUR PRICE: {formatINR(labelProd.sellingPrice)}</span>
              </div>
            </div>
            <Button className="w-full no-print" onClick={() => window.print()}>Print Label</Button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
