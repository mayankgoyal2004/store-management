import {
  Action,
  PermissionScope,
  PrismaClient,
  Resource,
  RoleScope,
  RoleType,
} from "../../../generated/prisma/client.js";

interface RoleTemplateSpec {
  name: string;
  roleType: RoleType;
  scope: RoleScope;
  priority: number;
}

const ROLE_TEMPLATES: RoleTemplateSpec[] = [
  { name: "Super Admin", roleType: "SUPER_ADMIN", scope: "ORGANIZATION", priority: 100 },
  { name: "Store Owner", roleType: "STORE_OWNER", scope: "ORGANIZATION", priority: 90 },
  { name: "Store Manager", roleType: "STORE_MANAGER", scope: "STORE", priority: 70 },
  { name: "Inventory Manager", roleType: "INVENTORY_MANAGER", scope: "STORE", priority: 60 },
  { name: "Accountant", roleType: "ACCOUNTANT", scope: "STORE", priority: 50 },
  { name: "Cashier", roleType: "CASHIER", scope: "STORE", priority: 30 },
];

interface PermissionSpec {
  resource: Resource;
  action: Action;
  name: string;
  description: string;
}

const PERMISSION_CATALOG: PermissionSpec[] = [
  { resource: "ORGANIZATION", action: "READ", name: "organization.read", description: "View organization profile" },
  { resource: "ORGANIZATION", action: "UPDATE", name: "organization.update", description: "Update organization settings" },

  { resource: "STORE", action: "CREATE", name: "store.create", description: "Create store outlets" },
  { resource: "STORE", action: "READ", name: "store.read", description: "View assigned or organization outlets" },
  { resource: "STORE", action: "UPDATE", name: "store.update", description: "Update outlet details" },
  { resource: "STORE", action: "ARCHIVE", name: "store.archive", description: "Deactivate or archive outlets" },

  { resource: "ADMIN", action: "CREATE", name: "admin.create", description: "Activate portal login accounts" },
  { resource: "ADMIN", action: "READ", name: "admin.read", description: "View portal account status" },
  { resource: "ADMIN", action: "UPDATE", name: "admin.update", description: "Update account activation or role grants" },

  { resource: "EMPLOYEE", action: "CREATE", name: "employee.create", description: "Create staff profiles" },
  { resource: "EMPLOYEE", action: "READ", name: "employee.read", description: "View staff directory" },
  { resource: "EMPLOYEE", action: "UPDATE", name: "employee.update", description: "Update staff profiles" },
  { resource: "EMPLOYEE", action: "ARCHIVE", name: "employee.archive", description: "Offboard staff profiles" },

  { resource: "SHIFT", action: "CREATE", name: "shift.create", description: "Schedule staff shifts" },
  { resource: "SHIFT", action: "READ", name: "shift.read", description: "View staff shift schedules" },
  { resource: "SHIFT", action: "UPDATE", name: "shift.update", description: "Update staff shifts" },

  { resource: "ROLE", action: "READ", name: "role.read", description: "View role templates and permissions" },
  { resource: "ROLE", action: "UPDATE", name: "role.update", description: "Modify role permissions" },
  { resource: "PERMISSION", action: "READ", name: "permission.read", description: "View permission catalog" },

  { resource: "CATEGORY", action: "CREATE", name: "category.create", description: "Create categories" },
  { resource: "CATEGORY", action: "READ", name: "category.read", description: "View categories" },
  { resource: "CATEGORY", action: "UPDATE", name: "category.update", description: "Update categories" },
  { resource: "CATEGORY", action: "ARCHIVE", name: "category.archive", description: "Archive categories" },
  { resource: "CATEGORY", action: "DELETE", name: "category.delete", description: "Permanently delete categories" },

  { resource: "BRAND", action: "CREATE", name: "brand.create", description: "Create brands" },
  { resource: "BRAND", action: "READ", name: "brand.read", description: "View brands" },
  { resource: "BRAND", action: "UPDATE", name: "brand.update", description: "Update brands" },
  { resource: "BRAND", action: "ARCHIVE", name: "brand.archive", description: "Archive brands" },
  { resource: "BRAND", action: "DELETE", name: "brand.delete", description: "Permanently delete brands" },

  { resource: "PRODUCT", action: "CREATE", name: "product.create", description: "Create products" },
  { resource: "PRODUCT", action: "READ", name: "product.read", description: "View products" },
  { resource: "PRODUCT", action: "UPDATE", name: "product.update", description: "Update products" },
  { resource: "PRODUCT", action: "ARCHIVE", name: "product.archive", description: "Archive products" },
  { resource: "PRODUCT", action: "DELETE", name: "product.delete", description: "Permanently delete products" },
  { resource: "PRODUCT", action: "EXPORT", name: "product.export", description: "Export product catalog" },

  { resource: "STORE_PRODUCT", action: "READ", name: "store_product.read", description: "View outlet availability and overrides" },
  { resource: "STORE_PRODUCT", action: "UPDATE", name: "store_product.update", description: "Update outlet availability and overrides" },

  { resource: "SUPPLIER", action: "CREATE", name: "supplier.create", description: "Create suppliers" },
  { resource: "SUPPLIER", action: "READ", name: "supplier.read", description: "View suppliers" },
  { resource: "SUPPLIER", action: "UPDATE", name: "supplier.update", description: "Update suppliers" },
  { resource: "SUPPLIER", action: "ARCHIVE", name: "supplier.archive", description: "Archive suppliers" },

  { resource: "CUSTOMER", action: "CREATE", name: "customer.create", description: "Create customers" },
  { resource: "CUSTOMER", action: "READ", name: "customer.read", description: "View customers" },
  { resource: "CUSTOMER", action: "UPDATE", name: "customer.update", description: "Update customers" },
  { resource: "CUSTOMER", action: "ARCHIVE", name: "customer.archive", description: "Move customers to recycle bin or restore them" },

  { resource: "OFFER", action: "CREATE", name: "offer.create", description: "Create offers and coupon campaigns" },
  { resource: "OFFER", action: "READ", name: "offer.read", description: "View offers and coupon campaigns" },
  { resource: "OFFER", action: "UPDATE", name: "offer.update", description: "Update or toggle offers and coupons" },
  { resource: "OFFER", action: "ARCHIVE", name: "offer.archive", description: "Archive offers and coupons" },

  { resource: "STOCK", action: "READ", name: "stock.read", description: "View outlet stock balances, batches, and ledger" },
  { resource: "STOCK", action: "CREATE", name: "stock.create", description: "Post opening stock and stock receipts" },
  { resource: "STOCK", action: "UPDATE", name: "stock.update", description: "Post stock removals and quarantine/release batches" },
  { resource: "STOCK", action: "APPROVE", name: "stock.approve", description: "Approve and post write-offs and stock count adjustments" },
  { resource: "STOCK", action: "EXPORT", name: "stock.export", description: "Export inventory balances and stock ledger" },

  { resource: "POS_REGISTER", action: "READ", name: "pos_register.read", description: "View POS registers and till sessions" },
  { resource: "POS_REGISTER", action: "CREATE", name: "pos_register.create", description: "Create POS registers" },
  { resource: "POS_REGISTER", action: "UPDATE", name: "pos_register.update", description: "Open, close, and post cash events on POS registers" },
  { resource: "POS_REGISTER", action: "APPROVE", name: "pos_register.approve", description: "Force-close or override POS till sessions" },

  { resource: "SALE", action: "READ", name: "sale.read", description: "View POS sales invoices and receipts" },
  { resource: "SALE", action: "CREATE", name: "sale.create", description: "Complete POS checkout and issue invoices" },
  { resource: "SALE", action: "EXPORT", name: "sale.export", description: "Export POS sales history" },

  { resource: "CAFE_MENU", action: "CREATE", name: "cafe_menu.create", description: "Create cafe menu categories and items" },
  { resource: "CAFE_MENU", action: "READ", name: "cafe_menu.read", description: "View cafe menu and channel prices" },
  { resource: "CAFE_MENU", action: "UPDATE", name: "cafe_menu.update", description: "Update cafe menu, availability, and channel prices" },
  { resource: "CAFE_MENU", action: "ARCHIVE", name: "cafe_menu.archive", description: "Archive cafe menu categories and items" },

  { resource: "RETURN", action: "READ", name: "return.read", description: "View linked customer returns and credit notes" },
  { resource: "RETURN", action: "CREATE", name: "return.create", description: "Initiate linked customer returns" },
  { resource: "RETURN", action: "APPROVE", name: "return.approve", description: "Approve and post linked customer returns and refunds" },

  { resource: "PURCHASE_ORDER", action: "CREATE", name: "purchase_order.create", description: "Create purchase orders" },
  { resource: "PURCHASE_ORDER", action: "READ", name: "purchase_order.read", description: "View purchase orders" },
  { resource: "PURCHASE_ORDER", action: "UPDATE", name: "purchase_order.update", description: "Update purchase orders" },
  { resource: "PURCHASE_ORDER", action: "APPROVE", name: "purchase_order.approve", description: "Approve and receive purchase orders" },

  { resource: "TRANSFER", action: "CREATE", name: "transfer.create", description: "Create inter-store stock transfers" },
  { resource: "TRANSFER", action: "READ", name: "transfer.read", description: "View stock transfers" },
  { resource: "TRANSFER", action: "UPDATE", name: "transfer.update", description: "Update stock transfers" },
  { resource: "TRANSFER", action: "APPROVE", name: "transfer.approve", description: "Approve and receive stock transfers" },

  { resource: "EXPENSE", action: "CREATE", name: "expense.create", description: "Record store expenses" },
  { resource: "EXPENSE", action: "READ", name: "expense.read", description: "View store expenses" },
  { resource: "EXPENSE", action: "UPDATE", name: "expense.update", description: "Update store expenses" },
  { resource: "EXPENSE", action: "APPROVE", name: "expense.approve", description: "Approve store expenses" },

  { resource: "DASHBOARD", action: "READ", name: "dashboard.read", description: "View operational dashboard" },
  { resource: "REPORT", action: "READ", name: "report.read", description: "View reports" },
  { resource: "REPORT", action: "EXPORT", name: "report.export", description: "Export reports" },
  { resource: "AUDIT_LOG", action: "READ", name: "audit_log.read", description: "View audit trail" },
  { resource: "SETTING", action: "READ", name: "setting.read", description: "View settings" },
  { resource: "SETTING", action: "UPDATE", name: "setting.update", description: "Update settings" },
];

const ROLE_PERMISSION_NAMES: Record<RoleType, { scope: PermissionScope; permissions: string[] }> = {
  SUPER_ADMIN: {
    scope: "ALL",
    permissions: PERMISSION_CATALOG.map((p) => p.name),
  },
  STORE_OWNER: {
    scope: "ALL",
    permissions: PERMISSION_CATALOG.map((p) => p.name),
  },
  STORE_MANAGER: {
    scope: "ASSIGNED",
    permissions: [
      "organization.read",
      "store.read",
      "store.update",
      "employee.create",
      "employee.read",
      "employee.update",
      "shift.create",
      "shift.read",
      "shift.update",
      "role.read",
      "category.read",
      "brand.read",
      "product.read",
      "store_product.read",
      "store_product.update",
      "supplier.read",
      "customer.create",
      "customer.read",
      "customer.update",
      "customer.archive",
      "offer.create",
      "offer.read",
      "offer.update",
      "offer.archive",
      "stock.read",
      "stock.create",
      "stock.update",
      "stock.approve",
      "stock.export",
      "pos_register.read",
      "pos_register.create",
      "pos_register.update",
      "pos_register.approve",
      "sale.read",
      "sale.create",
      "sale.export",
      "cafe_menu.create",
      "cafe_menu.read",
      "cafe_menu.update",
      "cafe_menu.archive",
      "return.read",
      "return.create",
      "return.approve",
      "dashboard.read",
      "report.read",
      "audit_log.read",
    ],
  },
  INVENTORY_MANAGER: {
    scope: "ASSIGNED",
    permissions: [
      "store.read",
      "category.create",
      "category.read",
      "category.update",
      "brand.create",
      "brand.read",
      "brand.update",
      "product.create",
      "product.read",
      "product.update",
      "store_product.read",
      "store_product.update",
      "supplier.create",
      "supplier.read",
      "supplier.update",
      "stock.read",
      "stock.create",
      "stock.update",
      "stock.export",
      "dashboard.read",
      "report.read",
    ],
  },
  ACCOUNTANT: {
    scope: "ASSIGNED",
    permissions: [
      "store.read",
      "supplier.read",
      "customer.read",
      "offer.read",
      "stock.read",
      "stock.export",
      "pos_register.read",
      "sale.read",
      "sale.export",
      "return.read",
      "dashboard.read",
      "report.read",
      "report.export",
      "audit_log.read",
    ],
  },
  CASHIER: {
    scope: "ASSIGNED",
    permissions: [
      "store.read",
      "category.read",
      "brand.read",
      "product.read",
      "store_product.read",
      "customer.create",
      "customer.read",
      "offer.read",
      "stock.read",
      "pos_register.read",
      "pos_register.update",
      "sale.read",
      "sale.create",
      "cafe_menu.read",
      "return.read",
      "dashboard.read",
    ],
  },
};

export async function seedRbac(prisma: PrismaClient) {
  const roleMap = new Map<RoleType, number>();
  for (const r of ROLE_TEMPLATES) {
    const role = await prisma.role.upsert({
      where: { roleType: r.roleType },
      update: { name: r.name, scope: r.scope, priority: r.priority, isSystem: true, isActive: true },
      create: { name: r.name, roleType: r.roleType, scope: r.scope, priority: r.priority, isSystem: true },
    });
    roleMap.set(r.roleType, role.id);
  }

  const permMap = new Map<string, number>();
  for (const p of PERMISSION_CATALOG) {
    const perm = await prisma.permission.upsert({
      where: { resource_action: { resource: p.resource, action: p.action } },
      update: { name: p.name, description: p.description },
      create: { resource: p.resource, action: p.action, name: p.name, description: p.description },
    });
    permMap.set(p.name, perm.id);
  }

  for (const [roleType, config] of Object.entries(ROLE_PERMISSION_NAMES) as Array<
    [RoleType, { scope: PermissionScope; permissions: string[] }]
  >) {
    const roleId = roleMap.get(roleType)!;
    for (const permName of config.permissions) {
      const permissionId = permMap.get(permName);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: { scope: config.scope, effect: "ALLOW" },
        create: { roleId, permissionId, scope: config.scope, effect: "ALLOW" },
      });
    }
  }

  console.log(`✅ RBAC ensured: roles=${roleMap.size}, permissions=${permMap.size}`);
  return { roleMap, permMap };
}
