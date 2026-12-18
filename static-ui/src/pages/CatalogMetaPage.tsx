import * as React from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CatalogMetaPage() {
  const { data, addCategory, addBrand } = useErpStore();
  const [catName, setCatName] = React.useState('');
  const [catGst, setCatGst] = React.useState('5');
  const [brandName, setBrandName] = React.useState('');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Categories & Brands</h1>
        <p className="text-xs text-muted-foreground">Manage tax slabs by grocery category and brand directory.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Product Categories ({data.categories.length})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="New category name..." />
              <Select value={catGst} onChange={(e) => setCatGst(e.target.value)} className="w-28">
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}% GST</option>)}
              </Select>
              <Button
                size="sm"
                onClick={() => {
                  if (!catName.trim()) return;
                  addCategory({ name: catName.trim(), slug: catName.toLowerCase().replace(/\s+/g, '-'), gstRate: Number(catGst), description: 'Custom grocery category' });
                  setCatName('');
                  toast.success('Category added.');
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
            <div className="divide-y divide-border rounded-md border border-border text-xs">
              {data.categories.map((c) => {
                const count = data.products.filter((p) => p.categoryId === c.id).length;
                return (
                  <div key={c.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-[11px] text-muted-foreground">{count} products</div>
                    </div>
                    <Badge tone="emerald">{c.gstRate}% GST</Badge>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Brands ({data.brands.length})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="New brand name..." />
              <Button
                size="sm"
                onClick={() => {
                  if (!brandName.trim()) return;
                  addBrand({ name: brandName.trim(), country: 'India', active: true });
                  setBrandName('');
                  toast.success('Brand added.');
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {data.brands.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span className="font-medium">{b.name}</span>
                  <Badge tone="slate">{data.products.filter((p) => p.brandId === b.id).length} SKUs</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
