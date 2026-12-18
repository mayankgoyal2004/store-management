import { isoDaysAgo, type SeedClient } from "../utils.js";
import { BRAND_NAMES, CATEGORIES, RAW_CATALOG } from "./data.js";

export type SeedProduct = {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  unit: string;
  isWeightBased: boolean;
  purchasePrice: number;
  sellingPrice: number;
  taxRate: number;
};

export async function seedCatalog(prisma: SeedClient): Promise<SeedProduct[]> {
  for (const cat of CATEGORIES) {
    await prisma.category.upsert({
      where: { id: cat.id },
      update: {
        name: cat.name,
        slug: cat.slug,
        gstRate: cat.gstRate,
        description: cat.description,
      },
      create: {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        gstRate: cat.gstRate,
        description: cat.description,
      },
    });
  }

  for (let i = 0; i < BRAND_NAMES.length; i++) {
    const id = `BRD-${String(i + 1).padStart(2, "0")}`;
    const name = BRAND_NAMES[i];
    await prisma.brand.upsert({
      where: { id },
      update: { name, country: "India", active: true },
      create: { id, name, country: "India", active: true },
    });
  }

  const gstByCat = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.gstRate]));
  const products: SeedProduct[] = [];

  for (let idx = 0; idx < RAW_CATALOG.length; idx++) {
    const row = RAW_CATALOG[idx];
    const num = idx + 1;
    const id = `PRD-${String(num).padStart(3, "0")}`;
    const categoryId = row[1];
    const taxRate = gstByCat[categoryId] ?? 5;
    const sellingPrice = row[6];
    const sku = `FM-${categoryId.slice(4)}-${String(num).padStart(3, "0")}`;
    const barcode = `8901234${String(100000 + num * 7).slice(0, 6)}`;
    const minStockLevel = categoryId === "CAT-04" || categoryId === "CAT-05" ? 15 : 20;

    await prisma.product.upsert({
      where: { id },
      update: {
        sku,
        barcode,
        name: row[0],
        categoryId,
        brandId: row[2],
        unit: row[3],
        isWeightBased: row[4],
        purchasePrice: row[5],
        sellingPrice,
        mrp: row[7],
        taxRate,
        minStockLevel,
        active: true,
      },
      create: {
        id,
        sku,
        barcode,
        name: row[0],
        categoryId,
        brandId: row[2],
        unit: row[3],
        isWeightBased: row[4],
        purchasePrice: row[5],
        sellingPrice,
        mrp: row[7],
        taxRate,
        minStockLevel,
        active: true,
        createdAt: isoDaysAgo(120 - (idx % 90)),
      },
    });

    const storePrices: [string, number][] = [
      ["STR-CHD", sellingPrice],
      ["STR-MOH", sellingPrice],
      ["STR-PKL", Math.round(sellingPrice * 1.01)],
    ];
    for (const [storeId, price] of storePrices) {
      await prisma.productStorePrice.upsert({
        where: { productId_storeId: { productId: id, storeId } },
        update: { price },
        create: { productId: id, storeId, price },
      });
    }

    products.push({
      id,
      sku,
      name: row[0],
      categoryId,
      unit: row[3],
      isWeightBased: row[4],
      purchasePrice: row[5],
      sellingPrice,
      taxRate,
    });
  }

  console.log(`✅ Catalog seeded: ${CATEGORIES.length} categories, ${BRAND_NAMES.length} brands, ${products.length} products`);
  return products;
}
