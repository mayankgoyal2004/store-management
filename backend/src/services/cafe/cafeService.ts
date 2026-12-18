import type { FastifyRequest } from "fastify";
import type {
  CafeServiceMode,
  PrismaClient,
  SalesChannel,
  TenderMethod,
} from "../../../generated/prisma/client.js";
import { PosServiceError, createPosSale } from "../pos/posService.js";

export class CafeServiceError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = "CafeServiceError";
  }
}

function money(n: number | string | { toString(): string }): number {
  return Number(n);
}

export function serializeCafeMenuCategory(c: {
  id: number;
  organizationId: number;
  storeId: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { items: number };
}) {
  return {
    id: String(c.id),
    organizationId: String(c.organizationId),
    storeId: String(c.storeId),
    name: c.name,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    archivedAt: c.archivedAt ? c.archivedAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    itemCount: c._count?.items ?? undefined,
  };
}

export function serializeCafeMenuItemPrice(p: {
  id: number;
  channel: SalesChannel;
  serviceMode: CafeServiceMode;
  unitPrice: { toString(): string } | number;
  packagingCharge: { toString(): string } | number;
  isActive: boolean;
}) {
  return {
    id: String(p.id),
    channel: p.channel,
    serviceMode: p.serviceMode,
    unitPrice: money(p.unitPrice),
    packagingCharge: money(p.packagingCharge),
    isActive: p.isActive,
  };
}

export function serializeCafeMenuVariant(v: {
  id: number;
  name: string;
  priceDelta: { toString(): string } | number;
  sortOrder: number;
  isDefault: boolean;
  isActive: boolean;
}) {
  return {
    id: String(v.id),
    name: v.name,
    priceDelta: money(v.priceDelta),
    sortOrder: v.sortOrder,
    isDefault: v.isDefault,
    isActive: v.isActive,
  };
}

export function serializeCafeMenuAddon(a: {
  id: number;
  name: string;
  priceDelta: { toString(): string } | number;
  maxQuantity: number;
  sortOrder: number;
  isActive: boolean;
}) {
  return {
    id: String(a.id),
    name: a.name,
    priceDelta: money(a.priceDelta),
    maxQuantity: a.maxQuantity,
    sortOrder: a.sortOrder,
    isActive: a.isActive,
  };
}

export function serializeCafeMenuItem(item: {
  id: number;
  organizationId: number;
  storeId: number;
  menuCategoryId: number;
  productId: number;
  displayName: string;
  description: string | null;
  sortOrder: number;
  isAvailable: boolean;
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  category?: { id: number; name: string } | null;
  product?: {
    id: number;
    sku: string;
    name: string;
    catalogKind?: string;
    isVeg?: boolean;
    taxRate: { toString(): string } | number;
    baseUnit: string;
    isActive: boolean;
  } | null;
  prices?: Array<{
    id: number;
    channel: SalesChannel;
    serviceMode: CafeServiceMode;
    unitPrice: { toString(): string } | number;
    packagingCharge: { toString(): string } | number;
    isActive: boolean;
  }>;
  variants?: Array<{
    id: number;
    name: string;
    priceDelta: { toString(): string } | number;
    sortOrder: number;
    isDefault: boolean;
    isActive: boolean;
  }>;
  addons?: Array<{
    id: number;
    name: string;
    priceDelta: { toString(): string } | number;
    maxQuantity: number;
    sortOrder: number;
    isActive: boolean;
  }>;
}) {
  return {
    id: String(item.id),
    organizationId: String(item.organizationId),
    storeId: String(item.storeId),
    menuCategoryId: String(item.menuCategoryId),
    productId: String(item.productId),
    displayName: item.displayName,
    description: item.description,
    sortOrder: item.sortOrder,
    isAvailable: item.isAvailable,
    isVeg: Boolean(item.product?.isVeg ?? true),
    isActive: item.isActive,
    archivedAt: item.archivedAt ? item.archivedAt.toISOString() : null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    category: item.category
      ? { id: String(item.category.id), name: item.category.name }
      : null,
    product: item.product
      ? {
          id: String(item.product.id),
          sku: item.product.sku,
          name: item.product.name,
          catalogKind: item.product.catalogKind ?? "GROCERY",
          isVeg: Boolean(item.product.isVeg ?? true),
          taxRate: money(item.product.taxRate),
          baseUnit: item.product.baseUnit,
          isActive: item.product.isActive,
        }
      : null,
    prices: (item.prices ?? []).map(serializeCafeMenuItemPrice),
    variants: (item.variants ?? []).map(serializeCafeMenuVariant),
    addons: (item.addons ?? []).map(serializeCafeMenuAddon),
  };
}

export async function assertCafeEnabledStore(
  prisma: PrismaClient,
  organizationId: number,
  storeId: number
) {
  const store = await prisma.store.findFirst({
    where: { id: storeId, organizationId, isActive: true, archivedAt: null },
    select: { id: true, code: true, name: true, cafeEnabled: true, groceryEnabled: true },
  });
  if (!store) {
    throw new CafeServiceError(404, "STORE_NOT_FOUND", "Outlet not found");
  }
  if (!store.cafeEnabled) {
    throw new CafeServiceError(
      409,
      "CAFE_MODULE_DISABLED",
      `Cafe module is not enabled for outlet ${store.code}`
    );
  }
  return store;
}

export async function createCafeCounterSale(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    registerSessionId: number;
    channel: SalesChannel;
    serviceMode: CafeServiceMode;
    customerId?: number | null;
    couponCode?: string | null;
    invoiceDiscount: number;
    externalOrderId?: string | null;
    externalChannelRef?: string | null;
    items: Array<{
      menuItemId: number;
      quantity: number;
      discountAmount?: number;
      variantId?: number | null;
      addons?: Array<{ addonId: number; quantity: number }>;
    }>;
    payments: Array<{ method: TenderMethod; amount: number; referenceNo?: string | null }>;
    idempotencyKey: string;
  }
) {
  const auth = request.auth!;
  await assertCafeEnabledStore(prisma, auth.organizationId, params.storeId);

  if (params.channel !== "COUNTER") {
    throw new CafeServiceError(
      400,
      "CHANNEL_NOT_ENABLED",
      "Swiggy/Zomato ingest is not enabled yet; use COUNTER channel for cafe billing"
    );
  }
  if (params.serviceMode !== "DINE_IN" && params.serviceMode !== "TAKEAWAY") {
    throw new CafeServiceError(
      400,
      "INVALID_SERVICE_MODE",
      "Counter cafe billing supports DINE_IN or TAKEAWAY"
    );
  }

  const menuItemIds = [...new Set(params.items.map((i) => i.menuItemId))];
  const menuItems = await prisma.cafeMenuItem.findMany({
    where: {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      id: { in: menuItemIds },
      isActive: true,
      archivedAt: null,
    },
    include: {
      product: true,
      prices: {
        where: {
          channel: params.channel,
          serviceMode: params.serviceMode,
          isActive: true,
        },
      },
      variants: { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      addons: { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
    },
  });
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));

  let packagingTotal = 0;
  const resolvedItems: Array<{
    productId: number;
    quantity: number;
    discountAmount: number;
    unitPriceOverride: number;
    menuItemId: number;
    nameSnapshotOverride: string;
    packagingCharge: number;
  }> = [];

  for (const line of params.items) {
    const menuItem = menuMap.get(line.menuItemId);
    if (!menuItem) {
      throw new CafeServiceError(
        404,
        "MENU_ITEM_NOT_FOUND",
        `Menu item ${line.menuItemId} not found at this outlet`
      );
    }
    if (!menuItem.isAvailable) {
      throw new CafeServiceError(
        409,
        "MENU_ITEM_UNAVAILABLE",
        `${menuItem.displayName} is currently unavailable`
      );
    }
    if (!menuItem.product.isActive || menuItem.product.catalogKind !== "CAFE") {
      throw new CafeServiceError(
        409,
        "PRODUCT_NOT_CAFE",
        `Linked product for ${menuItem.displayName} must be an active cafe catalog product`
      );
    }
    const price = menuItem.prices[0];
    if (!price) {
      throw new CafeServiceError(
        409,
        "MENU_PRICE_MISSING",
        `No ${params.channel}/${params.serviceMode} price for ${menuItem.displayName}`
      );
    }

    let unitPrice = money(price.unitPrice);
    const nameParts = [menuItem.displayName];

    if (menuItem.variants.length > 0) {
      const variant =
        (line.variantId
          ? menuItem.variants.find((v) => v.id === line.variantId)
          : null) ??
        menuItem.variants.find((v) => v.isDefault) ??
        menuItem.variants[0];
      if (line.variantId && !variant) {
        throw new CafeServiceError(
          400,
          "VARIANT_NOT_FOUND",
          `Variant not found for ${menuItem.displayName}`
        );
      }
      if (variant) {
        unitPrice += money(variant.priceDelta);
        nameParts.push(variant.name);
      }
    } else if (line.variantId) {
      throw new CafeServiceError(
        400,
        "VARIANT_NOT_FOUND",
        `${menuItem.displayName} has no variants`
      );
    }

    const addonSelections = line.addons ?? [];
    for (const sel of addonSelections) {
      const addon = menuItem.addons.find((a) => a.id === sel.addonId);
      if (!addon) {
        throw new CafeServiceError(
          400,
          "ADDON_NOT_FOUND",
          `Addon not found for ${menuItem.displayName}`
        );
      }
      if (sel.quantity > addon.maxQuantity) {
        throw new CafeServiceError(
          400,
          "ADDON_QTY_EXCEEDED",
          `${addon.name} max quantity is ${addon.maxQuantity}`
        );
      }
      unitPrice += money(addon.priceDelta) * sel.quantity;
      nameParts.push(
        sel.quantity > 1 ? `${addon.name} x${sel.quantity}` : addon.name
      );
    }

    const packagingCharge = money(price.packagingCharge);
    packagingTotal += packagingCharge * line.quantity;

    resolvedItems.push({
      productId: menuItem.productId,
      quantity: line.quantity,
      discountAmount: line.discountAmount ?? 0,
      unitPriceOverride: Number(unitPrice.toFixed(2)),
      menuItemId: menuItem.id,
      nameSnapshotOverride: nameParts.join(" · "),
      packagingCharge,
    });
  }

  packagingTotal = Number(packagingTotal.toFixed(2));

  try {
    return await createPosSale(prisma, request, {
      storeId: params.storeId,
      registerSessionId: params.registerSessionId,
      customerId: params.customerId,
      couponCode: params.couponCode,
      invoiceDiscount: params.invoiceDiscount,
      items: resolvedItems,
      payments: params.payments,
      idempotencyKey: params.idempotencyKey,
      salesChannel: params.channel,
      serviceMode: params.serviceMode,
      packagingTotal,
      externalOrderId: params.externalOrderId ?? null,
      externalChannelRef: params.externalChannelRef ?? null,
    });
  } catch (err) {
    if (err instanceof PosServiceError) throw err;
    throw err;
  }
}
