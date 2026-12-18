import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit2, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import { ApiBrand, ApiCategory } from '@/types/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';

export function CatalogMetaPage() {
  const queryClient = useQueryClient();
  const { authUser, hasApiPermission } = useErpStore();
  // Categories & brands are organization-wide; header outlet filter does not apply.

  const canReadCat = hasApiPermission('CATEGORY:READ');
  const canCreateCat = hasApiPermission('CATEGORY:CREATE');
  const canUpdateCat = hasApiPermission('CATEGORY:UPDATE');
  const canArchiveCat = hasApiPermission('CATEGORY:ARCHIVE');

  const canReadBrand = hasApiPermission('BRAND:READ');
  const canCreateBrand = hasApiPermission('BRAND:CREATE');
  const canUpdateBrand = hasApiPermission('BRAND:UPDATE');
  const canArchiveBrand = hasApiPermission('BRAND:ARCHIVE');

  const [catName, setCatName] = React.useState('');
  const [catGst, setCatGst] = React.useState('5');
  const [brandName, setBrandName] = React.useState('');
  const [brandCountry, setBrandCountry] = React.useState('India');

  const [editCat, setEditCat] = React.useState<ApiCategory | null>(null);
  const [editCatName, setEditCatName] = React.useState('');
  const [editCatGst, setEditCatGst] = React.useState('5');

  const [editBrand, setEditBrand] = React.useState<ApiBrand | null>(null);
  const [editBrandName, setEditBrandName] = React.useState('');
  const [editBrandCountry, setEditBrandCountry] = React.useState('');

  const [deleteCat, setDeleteCat] = React.useState<ApiCategory | null>(null);
  const [deleteBrand, setDeleteBrand] = React.useState<ApiBrand | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['categories', authUser?.id],
    queryFn: () => erpApi.listCategories({ limit: 100 }),
    enabled: Boolean(authUser?.id && canReadCat),
  });

  const brandsQuery = useQuery({
    queryKey: ['brands', authUser?.id],
    queryFn: () => erpApi.listBrands({ limit: 100 }),
    enabled: Boolean(authUser?.id && canReadBrand),
  });

  const createCatMut = useMutation({
    mutationFn: () =>
      erpApi.createCategory({
        name: catName.trim(),
        slug: catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        defaultGstRate: Number(catGst) || 0,
      }),
    onSuccess: () => {
      toast.success('Category created.');
      setCatName('');
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to create category'),
  });

  const updateCatMut = useMutation({
    mutationFn: () =>
      erpApi.updateCategory(editCat!.id, {
        name: editCatName.trim(),
        slug: editCatName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        defaultGstRate: Number(editCatGst) || 0,
      }),
    onSuccess: () => {
      toast.success('Category updated.');
      setEditCat(null);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to update category'),
  });

  const archiveCatMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveCategory(id),
    onSuccess: () => {
      toast.success('Category archived.');
      setDeleteCat(null);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive category'),
  });

  const restoreCatMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreCategory(id),
    onSuccess: () => {
      toast.success('Category restored.');
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to restore category'),
  });

  const deleteCatMut = useMutation({
    mutationFn: (id: string) => erpApi.deleteCategory(id),
    onSuccess: (res) => {
      toast.success(res.message || 'Category permanently deleted.');
      setDeleteCat(null);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to delete category'),
  });

  const createBrandMut = useMutation({
    mutationFn: () =>
      erpApi.createBrand({
        name: brandName.trim(),
        country: brandCountry.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Brand created.');
      setBrandName('');
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to create brand'),
  });

  const updateBrandMut = useMutation({
    mutationFn: () =>
      erpApi.updateBrand(editBrand!.id, {
        name: editBrandName.trim(),
        country: editBrandCountry.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Brand updated.');
      setEditBrand(null);
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to update brand'),
  });

  const archiveBrandMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveBrand(id),
    onSuccess: () => {
      toast.success('Brand archived.');
      setDeleteBrand(null);
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive brand'),
  });

  const restoreBrandMut = useMutation({
    mutationFn: (id: string) => erpApi.restoreBrand(id),
    onSuccess: () => {
      toast.success('Brand restored.');
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to restore brand'),
  });

  const deleteBrandMut = useMutation({
    mutationFn: (id: string) => erpApi.deleteBrand(id),
    onSuccess: (res) => {
      toast.success(res.message || 'Brand permanently deleted.');
      setDeleteBrand(null);
      void queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to delete brand'),
  });

  const categories = categoriesQuery.data?.data ?? [];
  const brands = brandsQuery.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Categories &amp; Brands</h1>
        <p className="text-xs text-muted-foreground">
          Manage organization-wide product categories, GST defaults, and brand directory.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {canReadCat && (
          <Card>
            <CardHeader>
              <CardTitle>Product Categories ({categories.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {canCreateCat && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (catName.trim()) createCatMut.mutate();
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="New category name..."
                  />
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={catGst}
                    onChange={(e) => setCatGst(e.target.value)}
                    className="w-24"
                    title="Default GST %"
                  />
                  <Button type="submit" size="sm" disabled={createCatMut.isPending || !catName.trim()}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </Button>
                </form>
              )}

              {categoriesQuery.isLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading categories...
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border text-xs">
                  {categories.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2 gap-2">
                      <div className="min-w-0">
                        <div className="font-medium flex items-center gap-2">
                          <span className="truncate">{c.name}</span>
                          {!c.isActive && <Badge tone="slate">Archived</Badge>}
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono">{c.slug}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone="emerald">{c.defaultGstRate}% GST</Badge>
                        {canUpdateCat && c.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditCat(c);
                              setEditCatName(c.name);
                              setEditCatGst(String(c.defaultGstRate));
                            }}
                            title="Edit category"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canArchiveCat && c.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => archiveCatMut.mutate(c.id)}
                            title="Archive category"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canArchiveCat && !c.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={restoreCatMut.isPending}
                            onClick={() => restoreCatMut.mutate(c.id)}
                            title="Restore category"
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>
                        )}
                        {canArchiveCat && (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={deleteCatMut.isPending}
                            onClick={() => setDeleteCat(c)}
                            title="Delete category permanently"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {categories.length === 0 && (
                    <div className="p-4 text-center text-muted-foreground">No categories found.</div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {canReadBrand && (
          <Card>
            <CardHeader>
              <CardTitle>Brands ({brands.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {canCreateBrand && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (brandName.trim()) createBrandMut.mutate();
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="New brand name..."
                  />
                  <Input
                    value={brandCountry}
                    onChange={(e) => setBrandCountry(e.target.value)}
                    placeholder="Country"
                    className="w-28"
                  />
                  <Button type="submit" size="sm" disabled={createBrandMut.isPending || !brandName.trim()}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </Button>
                </form>
              )}

              {brandsQuery.isLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading brands...
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border text-xs">
                  {brands.map((b) => (
                    <div key={b.id} className="flex items-center justify-between px-3 py-2 gap-2">
                      <div className="min-w-0">
                        <div className="font-medium flex items-center gap-2">
                          <span className="truncate">{b.name}</span>
                          {!b.isActive && <Badge tone="slate">Archived</Badge>}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{b.country || '—'}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canUpdateBrand && b.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditBrand(b);
                              setEditBrandName(b.name);
                              setEditBrandCountry(b.country || '');
                            }}
                            title="Edit brand"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canArchiveBrand && b.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => archiveBrandMut.mutate(b.id)}
                            title="Archive brand"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canArchiveBrand && !b.isActive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={restoreBrandMut.isPending}
                            onClick={() => restoreBrandMut.mutate(b.id)}
                            title="Restore brand"
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>
                        )}
                        {canArchiveBrand && (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={deleteBrandMut.isPending}
                            onClick={() => setDeleteBrand(b)}
                            title="Delete brand permanently"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {brands.length === 0 && (
                    <div className="p-4 text-center text-muted-foreground">No brands found.</div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={Boolean(editCat)} onClose={() => setEditCat(null)} title="Edit Category">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateCatMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Name *</label>
            <Input value={editCatName} onChange={(e) => setEditCatName(e.target.value)} />
          </div>
          <div>
            <label className="font-medium">Default GST %</label>
            <Input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={editCatGst}
              onChange={(e) => setEditCatGst(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={updateCatMut.isPending}>
            Save Changes
          </Button>
        </form>
      </Dialog>

      <Dialog open={Boolean(editBrand)} onClose={() => setEditBrand(null)} title="Edit Brand">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateBrandMut.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-medium">Brand Name *</label>
            <Input value={editBrandName} onChange={(e) => setEditBrandName(e.target.value)} />
          </div>
          <div>
            <label className="font-medium">Country</label>
            <Input value={editBrandCountry} onChange={(e) => setEditBrandCountry(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={updateBrandMut.isPending}>
            Save Changes
          </Button>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteCat)}
        onClose={() => {
          if (deleteCatMut.isPending) return;
          setDeleteCat(null);
        }}
        title={`Delete Category — ${deleteCat?.name || ''}`}
      >
        {deleteCat && (
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Permanently delete{' '}
              <span className="font-medium text-foreground">{deleteCat.name}</span>{' '}
              (<span className="font-mono">({deleteCat.slug})</span>)? This cannot be undone.
            </p>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
              Categories linked to products or offers cannot be deleted permanently — use{' '}
              <span className="font-medium text-foreground">Archive</span> instead.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleteCatMut.isPending}
                onClick={() => setDeleteCat(null)}
              >
                Cancel
              </Button>
              {deleteCat.isActive && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleteCatMut.isPending || archiveCatMut.isPending}
                  onClick={() => archiveCatMut.mutate(deleteCat.id)}
                >
                  <Archive className="h-3.5 w-3.5" /> Archive Instead
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deleteCatMut.isPending}
                onClick={() => deleteCatMut.mutate(deleteCat.id)}
              >
                {deleteCatMut.isPending ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(deleteBrand)}
        onClose={() => {
          if (deleteBrandMut.isPending) return;
          setDeleteBrand(null);
        }}
        title={`Delete Brand — ${deleteBrand?.name || ''}`}
      >
        {deleteBrand && (
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Permanently delete{' '}
              <span className="font-medium text-foreground">{deleteBrand.name}</span>? This cannot
              be undone.
            </p>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
              Brands linked to products cannot be deleted permanently — use{' '}
              <span className="font-medium text-foreground">Archive</span> instead.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleteBrandMut.isPending}
                onClick={() => setDeleteBrand(null)}
              >
                Cancel
              </Button>
              {deleteBrand.isActive && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleteBrandMut.isPending || archiveBrandMut.isPending}
                  onClick={() => archiveBrandMut.mutate(deleteBrand.id)}
                >
                  <Archive className="h-3.5 w-3.5" /> Archive Instead
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deleteBrandMut.isPending}
                onClick={() => deleteBrandMut.mutate(deleteBrand.id)}
              >
                {deleteBrandMut.isPending ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
