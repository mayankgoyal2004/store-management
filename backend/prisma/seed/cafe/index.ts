import type { PrismaClient } from "../../../generated/prisma/client.js";
import type { DemoSeedContext } from "../types.js";

export const demoOrder = 80;
export const demoName = "cafe";

/** Cafe-only catalog + menu on the flagship hybrid outlet (clears grocery-linked leftovers). */
export async function seedDemo(prisma: PrismaClient, ctx: DemoSeedContext) {
  const store = await prisma.store.findFirst({
    where: { organizationId: ctx.organization.id, code: "FM-CHD-01" },
  });
  if (!store) return;

  await prisma.store.update({
    where: { id: store.id },
    data: { cafeEnabled: true, groceryEnabled: true },
  });

  // Detach sale lines first — SaleItem.menuItemId is ON DELETE RESTRICT.
  await prisma.saleItem.updateMany({
    where: { storeId: store.id, menuItemId: { not: null } },
    data: { menuItemId: null },
  });

  // Remove previous demo menu rows that linked grocery SKUs.
  await prisma.cafeMenuItemPrice.deleteMany({ where: { storeId: store.id } });
  await prisma.cafeMenuItemVariant.deleteMany({ where: { storeId: store.id } });
  await prisma.cafeMenuItemAddon.deleteMany({ where: { storeId: store.id } });
  await prisma.cafeMenuItem.deleteMany({ where: { storeId: store.id } });

  const category =
    (await prisma.category.findFirst({
      where: { organizationId: ctx.organization.id, isActive: true },
      orderBy: { id: "asc" },
    })) ??
    (await prisma.category.create({
      data: {
        organizationId: ctx.organization.id,
        name: "Cafe",
        slug: "cafe",
        defaultGstRate: "5.00",
      },
    }));

  const brand =
    (await prisma.brand.findFirst({
      where: { organizationId: ctx.organization.id, isActive: true },
      orderBy: { id: "asc" },
    })) ??
    (await prisma.brand.create({
      data: { organizationId: ctx.organization.id, name: "House Cafe" },
    }));

  const cafeProductsSpec = [
    { sku: "CF-BEV-1001", name: "Masala Chai", price: 40, tax: 5 },
    { sku: "CF-BEV-1002", name: "Filter Coffee", price: 60, tax: 5 },
    { sku: "CF-SNK-2001", name: "Veg Sandwich", price: 80, tax: 5 },
    { sku: "CF-SNK-2002", name: "Samosa Plate", price: 50, tax: 5 },
  ];

  const cafeProducts = [];
  for (const spec of cafeProductsSpec) {
    const product = await prisma.product.upsert({
      where: {
        organizationId_sku: { organizationId: ctx.organization.id, sku: spec.sku },
      },
      update: {
        name: spec.name,
        catalogKind: "CAFE",
        isActive: true,
        archivedAt: null,
        sellingPrice: spec.price.toFixed(2),
        taxRate: spec.tax.toFixed(2),
      },
      create: {
        organizationId: ctx.organization.id,
        categoryId: category.id,
        brandId: brand.id,
        sku: spec.sku,
        name: spec.name,
        catalogKind: "CAFE",
        baseUnit: "PCS",
        purchasePrice: (spec.price * 0.4).toFixed(2),
        sellingPrice: spec.price.toFixed(2),
        taxRate: spec.tax.toFixed(2),
        minStockLevel: "10.000",
      },
    });

    await prisma.storeProduct.upsert({
      where: { storeId_productId: { storeId: store.id, productId: product.id } },
      update: { isAvailable: true },
      create: {
        organizationId: ctx.organization.id,
        storeId: store.id,
        productId: product.id,
        isAvailable: true,
      },
    });

    const balance = await prisma.stockBalance.findFirst({
      where: { storeId: store.id, productId: product.id },
    });
    if (!balance) {
      await prisma.stockBalance.create({
        data: {
          organizationId: ctx.organization.id,
          storeId: store.id,
          productId: product.id,
          onHandQty: "100.000",
          reservedQty: "0.000",
          averageCost: (spec.price * 0.4).toFixed(4),
        },
      });
    }

    cafeProducts.push(product);
  }

  const beverages = await prisma.cafeMenuCategory.upsert({
    where: { storeId_name: { storeId: store.id, name: "Beverages" } },
    update: { isActive: true, archivedAt: null, sortOrder: 10 },
    create: {
      organizationId: ctx.organization.id,
      storeId: store.id,
      name: "Beverages",
      sortOrder: 10,
    },
  });

  const snacks = await prisma.cafeMenuCategory.upsert({
    where: { storeId_name: { storeId: store.id, name: "Snacks" } },
    update: { isActive: true, archivedAt: null, sortOrder: 20 },
    create: {
      organizationId: ctx.organization.id,
      storeId: store.id,
      name: "Snacks",
      sortOrder: 20,
    },
  });

  const menuSpecs = [
    {
      product: cafeProducts[0]!,
      categoryId: beverages.id,
      dineIn: 40,
      takeaway: 45,
      swiggy: 55,
      zomato: 55,
      pack: 5,
      variants: [
        { name: "Regular", priceDelta: 0, isDefault: true },
        { name: "Large", priceDelta: 15, isDefault: false },
      ],
      addons: [{ name: "Extra ginger", priceDelta: 5, maxQuantity: 2 }],
    },
    {
      product: cafeProducts[1]!,
      categoryId: beverages.id,
      dineIn: 60,
      takeaway: 65,
      swiggy: 80,
      zomato: 78,
      pack: 5,
      variants: [
        { name: "Regular", priceDelta: 0, isDefault: true },
        { name: "Large", priceDelta: 20, isDefault: false },
      ],
      addons: [{ name: "Extra shot", priceDelta: 20, maxQuantity: 3 }],
    },
    {
      product: cafeProducts[2]!,
      categoryId: snacks.id,
      dineIn: 80,
      takeaway: 85,
      swiggy: 99,
      zomato: 95,
      pack: 10,
      variants: [],
      addons: [
        { name: "Cheese", priceDelta: 20, maxQuantity: 1 },
        { name: "Mayo", priceDelta: 10, maxQuantity: 1 },
      ],
    },
    {
      product: cafeProducts[3]!,
      categoryId: snacks.id,
      dineIn: 50,
      takeaway: 55,
      swiggy: 70,
      zomato: 68,
      pack: 8,
      variants: [],
      addons: [{ name: "Chutney extra", priceDelta: 5, maxQuantity: 2 }],
    },
  ];

  for (const [idx, spec] of menuSpecs.entries()) {
    const item = await prisma.cafeMenuItem.create({
      data: {
        organizationId: ctx.organization.id,
        storeId: store.id,
        menuCategoryId: spec.categoryId,
        productId: spec.product.id,
        displayName: spec.product.name,
        description: `House cafe — ${spec.product.name}`,
        sortOrder: idx * 10,
        isAvailable: true,
      },
    });

    const priceRows: Array<{
      channel: "COUNTER" | "SWIGGY" | "ZOMATO";
      serviceMode: "DINE_IN" | "TAKEAWAY" | "DELIVERY";
      unitPrice: string;
      packagingCharge: string;
    }> = [
      {
        channel: "COUNTER",
        serviceMode: "DINE_IN",
        unitPrice: spec.dineIn.toFixed(2),
        packagingCharge: "0.00",
      },
      {
        channel: "COUNTER",
        serviceMode: "TAKEAWAY",
        unitPrice: spec.takeaway.toFixed(2),
        packagingCharge: spec.pack.toFixed(2),
      },
      {
        channel: "SWIGGY",
        serviceMode: "DELIVERY",
        unitPrice: spec.swiggy.toFixed(2),
        packagingCharge: spec.pack.toFixed(2),
      },
      {
        channel: "ZOMATO",
        serviceMode: "DELIVERY",
        unitPrice: spec.zomato.toFixed(2),
        packagingCharge: spec.pack.toFixed(2),
      },
    ];

    for (const p of priceRows) {
      await prisma.cafeMenuItemPrice.create({
        data: {
          organizationId: ctx.organization.id,
          storeId: store.id,
          menuItemId: item.id,
          channel: p.channel,
          serviceMode: p.serviceMode,
          unitPrice: p.unitPrice,
          packagingCharge: p.packagingCharge,
          isActive: true,
        },
      });
    }

    for (const [vIdx, v] of spec.variants.entries()) {
      await prisma.cafeMenuItemVariant.create({
        data: {
          organizationId: ctx.organization.id,
          storeId: store.id,
          menuItemId: item.id,
          name: v.name,
          priceDelta: v.priceDelta.toFixed(2),
          sortOrder: vIdx * 10,
          isDefault: v.isDefault,
          isActive: true,
        },
      });
    }

    for (const [aIdx, a] of spec.addons.entries()) {
      await prisma.cafeMenuItemAddon.create({
        data: {
          organizationId: ctx.organization.id,
          storeId: store.id,
          menuItemId: item.id,
          name: a.name,
          priceDelta: a.priceDelta.toFixed(2),
          maxQuantity: a.maxQuantity,
          sortOrder: aIdx * 10,
          isActive: true,
        },
      });
    }
  }
}
