import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coffee, Loader2, Plus, Archive, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { erpApi } from '@/services/erpApi';
import { ApiError } from '@/services/apiClient';
import {
  ApiCafeMenuCategory,
  ApiCafeMenuItem,
  ApiCafeServiceMode,
  ApiSalesChannel,
  ApiStoreProduct,
} from '@/types/api';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { VegBadge } from '@/components/ui/veg-badge';
import { formatINR } from '@/lib/utils';

type PriceDraft = {
  channel: ApiSalesChannel;
  serviceMode: ApiCafeServiceMode;
  unitPrice: string;
  packagingCharge: string;
};

const DEFAULT_PRICES: PriceDraft[] = [
  { channel: 'COUNTER', serviceMode: 'DINE_IN', unitPrice: '', packagingCharge: '0' },
  { channel: 'COUNTER', serviceMode: 'TAKEAWAY', unitPrice: '', packagingCharge: '5' },
  { channel: 'SWIGGY', serviceMode: 'DELIVERY', unitPrice: '', packagingCharge: '10' },
  { channel: 'ZOMATO', serviceMode: 'DELIVERY', unitPrice: '', packagingCharge: '10' },
];

export function CafeMenuPage() {
  const queryClient = useQueryClient();
  const { accessibleStores, activeStoreId, hasApiPermission } = useErpStore();
  const cafeStores = accessibleStores.filter((s) => s.cafeEnabled);
  const storeId =
    activeStoreId && activeStoreId !== 'ALL' && cafeStores.some((s) => s.id === activeStoreId)
      ? activeStoreId
      : cafeStores[0]?.id || '';

  const canWrite = hasApiPermission('CAFE_MENU:CREATE') || hasApiPermission('CAFE_MENU:UPDATE');

  const categoriesQuery = useQuery({
    queryKey: ['cafe-categories', storeId],
    enabled: Boolean(storeId),
    queryFn: () => erpApi.listCafeMenuCategories({ storeId }),
  });

  const itemsQuery = useQuery({
    queryKey: ['cafe-items', storeId],
    enabled: Boolean(storeId),
    queryFn: () => erpApi.listCafeMenuItems({ storeId }),
  });

  const productsQuery = useQuery({
    queryKey: ['store-products-cafe', storeId],
    enabled: Boolean(storeId) && canWrite,
    queryFn: () =>
      erpApi.listStoreProducts(storeId, {
        catalogKind: 'CAFE',
        availableOnly: 'true',
        limit: 100,
      }),
  });

  const categories = categoriesQuery.data?.data ?? [];
  const items = itemsQuery.data?.data ?? [];
  const products = (productsQuery.data?.data ?? []) as ApiStoreProduct[];
  const linkedProductIds = new Set(items.map((i) => i.productId));
  const linkableProducts = products.filter((p) => !linkedProductIds.has(p.productId));
  const alreadyOnMenuCount = products.filter((p) => linkedProductIds.has(p.productId)).length;

  const [catModalOpen, setCatModalOpen] = React.useState(false);
  const [catName, setCatName] = React.useState('');
  const [editingCat, setEditingCat] = React.useState<ApiCafeMenuCategory | null>(null);

  const [itemModalOpen, setItemModalOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<ApiCafeMenuItem | null>(null);
  const [menuCategoryId, setMenuCategoryId] = React.useState('');
  const [productId, setProductId] = React.useState('');
  const [displayName, setDisplayName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [isAvailable, setIsAvailable] = React.useState(true);
  const [isVeg, setIsVeg] = React.useState(true);
  const [prices, setPrices] = React.useState<PriceDraft[]>(DEFAULT_PRICES);
  const [variants, setVariants] = React.useState<
    Array<{ name: string; priceDelta: string; isDefault: boolean }>
  >([]);
  const [addons, setAddons] = React.useState<
    Array<{ name: string; priceDelta: string; maxQuantity: string }>
  >([]);

  const saveCategoryMut = useMutation({
    mutationFn: async () => {
      if (editingCat) {
        return erpApi.updateCafeMenuCategory(editingCat.id, { name: catName.trim() });
      }
      return erpApi.createCafeMenuCategory({
        storeId: Number(storeId),
        name: catName.trim(),
      });
    },
    onSuccess: async () => {
      toast.success(editingCat ? 'Category updated' : 'Category created');
      setCatModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['cafe-categories', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save category'),
  });

  const archiveCategoryMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveCafeMenuCategory(id),
    onSuccess: async () => {
      toast.success('Category archived');
      await queryClient.invalidateQueries({ queryKey: ['cafe-categories', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive'),
  });

  const saveItemMut = useMutation({
    mutationFn: async () => {
      const pricePayload = prices
        .filter((p) => p.unitPrice.trim() !== '')
        .map((p) => ({
          channel: p.channel,
          serviceMode: p.serviceMode,
          unitPrice: Number(p.unitPrice),
          packagingCharge: Number(p.packagingCharge || 0),
          isActive: true,
        }));
      if (pricePayload.length === 0) {
        throw new ApiError(400, 'Add at least one channel price');
      }
      const variantPayload = variants
        .filter((v) => v.name.trim())
        .map((v, idx) => ({
          name: v.name.trim(),
          priceDelta: Number(v.priceDelta || 0),
          sortOrder: idx * 10,
          isDefault: v.isDefault,
          isActive: true,
        }));
      const addonPayload = addons
        .filter((a) => a.name.trim())
        .map((a, idx) => ({
          name: a.name.trim(),
          priceDelta: Number(a.priceDelta || 0),
          maxQuantity: Math.max(1, Number(a.maxQuantity || 1)),
          sortOrder: idx * 10,
          isActive: true,
        }));
      if (editingItem) {
        return erpApi.updateCafeMenuItem(editingItem.id, {
          menuCategoryId: Number(menuCategoryId),
          displayName: displayName.trim(),
          description: description.trim() || null,
          isAvailable,
          isVeg,
          prices: pricePayload,
          variants: variantPayload,
          addons: addonPayload,
        });
      }
      return erpApi.createCafeMenuItem({
        storeId: Number(storeId),
        menuCategoryId: Number(menuCategoryId),
        productId: Number(productId),
        displayName: displayName.trim(),
        description: description.trim() || null,
        isAvailable,
        isVeg,
        prices: pricePayload,
        variants: variantPayload,
        addons: addonPayload,
      });
    },
    onSuccess: async () => {
      toast.success(editingItem ? 'Menu item updated' : 'Menu item created');
      setItemModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['cafe-items', storeId] });
      await queryClient.invalidateQueries({ queryKey: ['cafe-categories', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to save menu item'),
  });

  const archiveItemMut = useMutation({
    mutationFn: (id: string) => erpApi.archiveCafeMenuItem(id),
    onSuccess: async () => {
      toast.success('Menu item archived');
      await queryClient.invalidateQueries({ queryKey: ['cafe-items', storeId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to archive'),
  });

  const openCreateCategory = () => {
    setEditingCat(null);
    setCatName('');
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: ApiCafeMenuCategory) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatModalOpen(true);
  };

  const openCreateItem = () => {
    setEditingItem(null);
    setMenuCategoryId(categories[0]?.id || '');
    setProductId('');
    setDisplayName('');
    setDescription('');
    setIsAvailable(true);
    setIsVeg(true);
    setPrices(DEFAULT_PRICES);
    setVariants([]);
    setAddons([]);
    setItemModalOpen(true);
  };

  const openEditItem = (item: ApiCafeMenuItem) => {
    setEditingItem(item);
    setMenuCategoryId(item.menuCategoryId);
    setProductId(item.productId);
    setDisplayName(item.displayName);
    setDescription(item.description || '');
    setIsAvailable(item.isAvailable);
    setIsVeg(item.isVeg ?? item.product?.isVeg ?? true);
    setPrices(
      DEFAULT_PRICES.map((d) => {
        const existing = item.prices.find(
          (p) => p.channel === d.channel && p.serviceMode === d.serviceMode
        );
        return existing
          ? {
              ...d,
              unitPrice: String(existing.unitPrice),
              packagingCharge: String(existing.packagingCharge),
            }
          : d;
      })
    );
    setVariants(
      (item.variants ?? []).map((v) => ({
        name: v.name,
        priceDelta: String(v.priceDelta),
        isDefault: v.isDefault,
      }))
    );
    setAddons(
      (item.addons ?? []).map((a) => ({
        name: a.name,
        priceDelta: String(a.priceDelta),
        maxQuantity: String(a.maxQuantity),
      }))
    );
    setItemModalOpen(true);
  };

  if (!cafeStores.length) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-2">
        <Coffee className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="text-lg font-semibold">No cafe-enabled outlets</h2>
        <p className="text-sm text-muted-foreground">
          Enable the Cafe module on a store under Stores, then manage the menu here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Cafe Menu</h1>
          <p className="text-sm text-muted-foreground">
            Link only Cafe catalog products. Add sizes/variants and add-ons, plus channel prices.
          </p>
        </div>
        <div className="flex gap-2">
          {canWrite && (
            <>
              <Button variant="outline" onClick={openCreateCategory}>
                <Plus className="h-4 w-4" /> Category
              </Button>
              <Button onClick={openCreateItem} disabled={!categories.length}>
                <Plus className="h-4 w-4" /> Menu item
              </Button>
            </>
          )}
        </div>
      </div>

      {!storeId ? (
        <p className="text-sm text-muted-foreground">Select a cafe outlet from the header filter.</p>
      ) : categoriesQuery.isLoading || itemsQuery.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading menu…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Categories</div>
            {categories.length === 0 && (
              <p className="text-xs text-muted-foreground">No categories yet.</p>
            )}
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5"
              >
                <div>
                  <div className="text-sm font-medium">{cat.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {cat.itemCount ?? items.filter((i) => i.menuCategoryId === cat.id).length} items
                  </div>
                </div>
                {canWrite && (
                  <div className="flex gap-1">
                    <button type="button" className="p-1 text-muted-foreground hover:text-foreground" onClick={() => openEditCategory(cat)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="p-1 text-muted-foreground hover:text-red-600"
                      onClick={() => archiveCategoryMut.mutate(cat.id)}
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Counter</th>
                  <th className="px-3 py-2">Marketplace</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const dineIn = item.prices.find((p) => p.channel === 'COUNTER' && p.serviceMode === 'DINE_IN');
                  const takeaway = item.prices.find((p) => p.channel === 'COUNTER' && p.serviceMode === 'TAKEAWAY');
                  const swiggy = item.prices.find((p) => p.channel === 'SWIGGY');
                  const zomato = item.prices.find((p) => p.channel === 'ZOMATO');
                  return (
                    <tr key={item.id} className="border-t border-border/70">
                      <td className="px-3 py-2 font-medium">
                        <div className="flex items-center gap-2">
                          <VegBadge isVeg={item.isVeg ?? item.product?.isVeg ?? true} />
                          <span>{item.displayName}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{item.category?.name || '—'}</td>
                      <td className="px-3 py-2 font-mono text-xs">{item.product?.sku || item.productId}</td>
                      <td className="px-3 py-2 text-xs">
                        {dineIn ? `In ${formatINR(dineIn.unitPrice)}` : '—'}
                        {takeaway ? ` · Out ${formatINR(takeaway.unitPrice)}` : ''}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {swiggy ? `S ${formatINR(swiggy.unitPrice)}` : '—'}
                        {zomato ? ` · Z ${formatINR(zomato.unitPrice)}` : ''}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={item.isAvailable ? 'emerald' : 'red'}>
                          {item.isAvailable ? 'Available' : 'Hidden'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canWrite && (
                          <div className="inline-flex gap-1">
                            <Button variant="ghost" size="sm" onClick={() => openEditItem(item)}>
                              Edit
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => archiveItemMut.mutate(item.id)}>
                              Archive
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!items.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      No menu items yet. Create a category, then add items linked to outlet products.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit category' : 'New category'}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveCategoryMut.mutate();
          }}
        >
          <Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Beverages" required />
          <Button type="submit" className="w-full" disabled={saveCategoryMut.isPending}>
            {saveCategoryMut.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Dialog>

      <Dialog
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Edit menu item' : 'New menu item'}
      >
        <form
          className="space-y-3 max-h-[70vh] overflow-y-auto pr-1"
          onSubmit={(e) => {
            e.preventDefault();
            saveItemMut.mutate();
          }}
        >
          <div>
            <label className="text-xs font-medium">Category</label>
            <Select value={menuCategoryId} onChange={(e) => setMenuCategoryId(e.target.value)} required>
              <option value="">Select…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          {!editingItem && (
            <div>
              <label className="text-xs font-medium">Linked cafe product (stock + tax)</label>
              <Select
                value={productId}
                onChange={(e) => {
                  const id = e.target.value;
                  setProductId(id);
                  const sp = linkableProducts.find((p) => p.productId === id);
                  if (sp) setDisplayName(sp.product.name);
                }}
                required
              >
                <option value="">Select cafe product…</option>
                {linkableProducts.map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.product.sku} — {p.product.name}
                  </option>
                ))}
                {alreadyOnMenuCount > 0 &&
                  products
                    .filter((p) => linkedProductIds.has(p.productId))
                    .map((p) => (
                      <option key={`used-${p.productId}`} value="" disabled>
                        {p.product.sku} — {p.product.name} (already on menu)
                      </option>
                    ))}
              </Select>
              {!productsQuery.isLoading && linkableProducts.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  {products.length === 0
                    ? 'No cafe products linked to this outlet. Create them under Cafe → Cafe Products (catalog kind Cafe), then return here.'
                    : `All ${products.length} cafe product(s) at this outlet are already on the menu (one product = one menu row). Create another Cafe Product, or edit an existing menu item.`}
                </p>
              )}
            </div>
          )}
          <div>
            <label className="text-xs font-medium">Display name</label>
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          </div>
          <div>
            <label className="text-xs font-medium">Description</label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="accent-emerald-600"
              />
              Available on menu board
            </label>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border p-1">
              <button
                type="button"
                onClick={() => setIsVeg(true)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${
                  isVeg ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                <VegBadge isVeg /> Veg
              </button>
              <button
                type="button"
                onClick={() => setIsVeg(false)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${
                  !isVeg ? 'bg-red-600 text-white' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                <VegBadge isVeg={false} /> Non-Veg
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Variants / sizes</div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    { name: '', priceDelta: '0', isDefault: prev.length === 0 },
                  ])
                }
              >
                + Variant
              </Button>
            </div>
            {variants.length === 0 && (
              <p className="text-[11px] text-muted-foreground">Optional — e.g. Regular / Large</p>
            )}
            {variants.map((v, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_90px_auto_auto] gap-2 items-center">
                <Input
                  placeholder="Name"
                  value={v.name}
                  onChange={(e) => {
                    const next = [...variants];
                    next[idx] = { ...v, name: e.target.value };
                    setVariants(next);
                  }}
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Δ ₹"
                  value={v.priceDelta}
                  onChange={(e) => {
                    const next = [...variants];
                    next[idx] = { ...v, priceDelta: e.target.value };
                    setVariants(next);
                  }}
                />
                <label className="text-[11px] flex items-center gap-1">
                  <input
                    type="radio"
                    name="default-variant"
                    checked={v.isDefault}
                    onChange={() =>
                      setVariants((prev) =>
                        prev.map((row, i) => ({ ...row, isDefault: i === idx }))
                      )
                    }
                  />
                  Default
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Add-ons</div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setAddons((prev) => [...prev, { name: '', priceDelta: '0', maxQuantity: '1' }])
                }
              >
                + Addon
              </Button>
            </div>
            {addons.map((a, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_80px_70px_auto] gap-2 items-center">
                <Input
                  placeholder="Name"
                  value={a.name}
                  onChange={(e) => {
                    const next = [...addons];
                    next[idx] = { ...a, name: e.target.value };
                    setAddons(next);
                  }}
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="₹"
                  value={a.priceDelta}
                  onChange={(e) => {
                    const next = [...addons];
                    next[idx] = { ...a, priceDelta: e.target.value };
                    setAddons(next);
                  }}
                />
                <Input
                  type="number"
                  min={1}
                  placeholder="Max"
                  value={a.maxQuantity}
                  onChange={(e) => {
                    const next = [...addons];
                    next[idx] = { ...a, maxQuantity: e.target.value };
                    setAddons(next);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Channel prices</div>
            {prices.map((p, idx) => (
              <div key={`${p.channel}-${p.serviceMode}`} className="grid grid-cols-[1fr_1fr_1fr] gap-2 items-end">
                <div className="text-xs self-center">
                  {p.channel} / {p.serviceMode.replace('_', ' ')}
                </div>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Price"
                  value={p.unitPrice}
                  onChange={(e) => {
                    const next = [...prices];
                    next[idx] = { ...p, unitPrice: e.target.value };
                    setPrices(next);
                  }}
                />
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Packaging"
                  value={p.packagingCharge}
                  onChange={(e) => {
                    const next = [...prices];
                    next[idx] = { ...p, packagingCharge: e.target.value };
                    setPrices(next);
                  }}
                />
              </div>
            ))}
          </div>
          <Button type="submit" className="w-full" disabled={saveItemMut.isPending}>
            {saveItemMut.isPending ? 'Saving…' : 'Save menu item'}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
