import crypto from "crypto";
import { PrismaClient, RoleType } from "../../../generated/prisma/client.js";
import hashUtil from "../../../src/utils/hashPassword.js";

export async function seedDemo(
  prisma: PrismaClient,
  ctx: {
    organization: { id: number; code: string };
    roleMap: Map<RoleType, number>;
  },
) {
  const { organization, roleMap } = ctx;
  const hasExplicitDevPass = Boolean(process.env.DEV_SEED_PASSWORD);
  const rawDevSecret =
    process.env.DEV_SEED_PASSWORD || crypto.randomBytes(16).toString("hex");
  const hashedDevPassword = await hashUtil.hashPassword(rawDevSecret);

  // 1. Two Representative Outlets under primary org
  const storeA = await prisma.store.upsert({
    where: {
      organizationId_code: {
        organizationId: organization.id,
        code: "FM-CHD-01",
      },
    },
    update: { isActive: true, archivedAt: null, groceryEnabled: true, cafeEnabled: true },
    create: {
      organizationId: organization.id,
      code: "FM-CHD-01",
      name: "FreshMart Sector 17 (Flagship)",
      city: "Chandigarh",
      address: "SCO 42-43, Sector 17-E, Chandigarh 160017",
      phone: "+91 172 4012201",
      email: "sector17@freshmarterp.in",
      gstin: "04AABCF4512K1Z5",
      timezone: "Asia/Kolkata",
      businessDayCutoffMinute: 240,
      is24x7: true,
      groceryEnabled: true,
      cafeEnabled: true,
      openedAt: new Date("2022-04-12T00:00:00.000Z"),
    },
  });

  const storeB = await prisma.store.upsert({
    where: {
      organizationId_code: {
        organizationId: organization.id,
        code: "FM-MOH-02",
      },
    },
    update: { isActive: true, archivedAt: null },
    create: {
      organizationId: organization.id,
      code: "FM-MOH-02",
      name: "FreshMart Mohali Phase 7",
      city: "Mohali",
      address: "SCF 18, Phase 7 Market, SAS Nagar, Mohali 160062",
      phone: "+91 172 4012202",
      email: "mohali7@freshmarterp.in",
      gstin: "03AABCF4512K1Z8",
      timezone: "Asia/Kolkata",
      businessDayCutoffMinute: 240,
      is24x7: true,
      openedAt: new Date("2023-08-05T00:00:00.000Z"),
    },
  });

  // 1b. Default POS Registers for demo outlets (multiple counters per store)
  for (const st of [storeA, storeB]) {
    await prisma.register.upsert({
      where: { storeId_code: { storeId: st.id, code: "TILL-01" } },
      update: { isActive: true, archivedAt: null },
      create: {
        organizationId: organization.id,
        storeId: st.id,
        code: "TILL-01",
        name: "Front Counter 1",
      },
    });
    await prisma.register.upsert({
      where: { storeId_code: { storeId: st.id, code: "TILL-02" } },
      update: { isActive: true, archivedAt: null, registerKind: "GROCERY" },
      create: {
        organizationId: organization.id,
        storeId: st.id,
        code: "TILL-02",
        name: "Front Counter 2",
        registerKind: "GROCERY",
      },
    });
  }

  await prisma.register.upsert({
    where: { storeId_code: { storeId: storeA.id, code: "CAFE-01" } },
    update: { isActive: true, archivedAt: null, registerKind: "CAFE" },
    create: {
      organizationId: organization.id,
      storeId: storeA.id,
      code: "CAFE-01",
      name: "Cafe Counter 1",
      registerKind: "CAFE",
    },
  });

  // 2. Shift Templates (including overnight shift crossing midnight)
  const morningShift = await prisma.shiftTemplate.upsert({
    where: {
      organizationId_name: { organizationId: organization.id, name: "Morning" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Morning",
      startTime: "07:00",
      endTime: "15:00",
      crossesMidnight: false,
    },
  });

  await prisma.shiftTemplate.upsert({
    where: {
      organizationId_name: { organizationId: organization.id, name: "Evening" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Evening",
      startTime: "15:00",
      endTime: "23:00",
      crossesMidnight: false,
    },
  });

  const nightShift = await prisma.shiftTemplate.upsert({
    where: {
      organizationId_name: { organizationId: organization.id, name: "Night" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Night",
      startTime: "23:00",
      endTime: "07:00",
      crossesMidnight: true,
    },
  });

  // 3. Shared Catalog (Categories, Brands, Products + StoreProduct overrides)
  const catDairy = await prisma.category.upsert({
    where: {
      organizationId_slug: {
        organizationId: organization.id,
        slug: "dairy-bakery",
      },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Dairy & Bakery",
      slug: "dairy-bakery",
      defaultGstRate: "5.00",
      description: "Milk, curd, butter, and daily bakery items",
    },
  });

  const catProduce = await prisma.category.upsert({
    where: {
      organizationId_slug: {
        organizationId: organization.id,
        slug: "fresh-produce",
      },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Fresh Produce",
      slug: "fresh-produce",
      defaultGstRate: "0.00",
      description: "Loose fruits and vegetables sold by weight",
    },
  });

  const brandAmul = await prisma.brand.upsert({
    where: {
      organizationId_name: { organizationId: organization.id, name: "Amul" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Amul",
      country: "India",
    },
  });

  const brandFarmFresh = await prisma.brand.upsert({
    where: {
      organizationId_name: {
        organizationId: organization.id,
        name: "FreshMart Farms",
      },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "FreshMart Farms",
      country: "India",
    },
  });

  const prodMilk = await prisma.product.upsert({
    where: {
      organizationId_sku: {
        organizationId: organization.id,
        sku: "FM-DRY-1001",
      },
    },
    update: {
      name: "Amul Taaza Toned Milk 1L",
      variant: "1L Tetra",
      baseUnit: "PCS",
      isWeightBased: false,
      purchasePrice: "64.00",
      sellingPrice: "72.00",
      mrp: "74.00",
      taxRate: "0.00",
      minStockLevel: "24.000",
      isActive: true,
      archivedAt: null,
    },
    create: {
      organizationId: organization.id,
      categoryId: catDairy.id,
      brandId: brandAmul.id,
      sku: "FM-DRY-1001",
      barcode: "8901262010016",
      name: "Amul Taaza Toned Milk 1L",
      variant: "1L Tetra",
      baseUnit: "PCS",
      isWeightBased: false,
      purchasePrice: "64.00",
      sellingPrice: "72.00",
      mrp: "74.00",
      taxRate: "0.00",
      minStockLevel: "24.000",
    },
  });

  const prodButter = await prisma.product.upsert({
    where: {
      organizationId_sku: {
        organizationId: organization.id,
        sku: "FM-DRY-1002",
      },
    },
    update: {
      name: "Amul Pasteurised Butter 500g",
      variant: "500g Pack",
      baseUnit: "PACK",
      isWeightBased: false,
      purchasePrice: "252.00",
      sellingPrice: "280.00",
      mrp: "285.00",
      taxRate: "12.00",
      minStockLevel: "15.000",
      isActive: true,
      archivedAt: null,
    },
    create: {
      organizationId: organization.id,
      categoryId: catDairy.id,
      brandId: brandAmul.id,
      sku: "FM-DRY-1002",
      barcode: "8901262010023",
      name: "Amul Pasteurised Butter 500g",
      variant: "500g Pack",
      baseUnit: "PACK",
      isWeightBased: false,
      purchasePrice: "252.00",
      sellingPrice: "280.00",
      mrp: "285.00",
      taxRate: "12.00",
      minStockLevel: "15.000",
    },
  });

  const prodTomato = await prisma.product.upsert({
    where: {
      organizationId_sku: {
        organizationId: organization.id,
        sku: "FM-PRD-2001",
      },
    },
    update: {
      name: "Farm Tomatoes (Loose)",
      variant: "Per Kg",
      baseUnit: "KG",
      isWeightBased: true,
      purchasePrice: "28.00",
      sellingPrice: "40.00",
      mrp: null,
      taxRate: "0.00",
      minStockLevel: "10.000",
      isActive: true,
      archivedAt: null,
    },
    create: {
      organizationId: organization.id,
      categoryId: catProduce.id,
      brandId: brandFarmFresh.id,
      sku: "FM-PRD-2001",
      barcode: null,
      name: "Farm Tomatoes (Loose)",
      variant: "Per Kg",
      baseUnit: "KG",
      isWeightBased: true,
      purchasePrice: "28.00",
      sellingPrice: "40.00",
      mrp: null,
      taxRate: "0.00",
      minStockLevel: "10.000",
    },
  });

  // Outlet-specific product overrides across the two outlets
  await prisma.storeProduct.upsert({
    where: {
      storeId_productId: { storeId: storeA.id, productId: prodMilk.id },
    },
    update: { isAvailable: true, sellingPriceOverride: null },
    create: {
      organizationId: organization.id,
      storeId: storeA.id,
      productId: prodMilk.id,
      isAvailable: true,
    },
  });

  await prisma.storeProduct.upsert({
    where: {
      storeId_productId: { storeId: storeB.id, productId: prodMilk.id },
    },
    update: { isAvailable: true, sellingPriceOverride: "70.00" },
    create: {
      organizationId: organization.id,
      storeId: storeB.id,
      productId: prodMilk.id,
      isAvailable: true,
      sellingPriceOverride: "70.00",
    },
  });

  await prisma.storeProduct.upsert({
    where: {
      storeId_productId: { storeId: storeB.id, productId: prodButter.id },
    },
    update: { isAvailable: false },
    create: {
      organizationId: organization.id,
      storeId: storeB.id,
      productId: prodButter.id,
      isAvailable: false,
    },
  });

  await prisma.storeProduct.upsert({
    where: {
      storeId_productId: { storeId: storeA.id, productId: prodTomato.id },
    },
    update: { isAvailable: true, minStockLevelOverride: "20.000" },
    create: {
      organizationId: organization.id,
      storeId: storeA.id,
      productId: prodTomato.id,
      isAvailable: true,
      minStockLevelOverride: "20.000",
    },
  });

  // Opening stock balances so Products table Stock column has live qty
  const demoStockRows: {
    storeId: number;
    productId: number;
    onHandQty: string;
    averageCost: string;
  }[] = [
    { storeId: storeA.id, productId: prodMilk.id, onHandQty: "66.000", averageCost: "64.0000" },
    { storeId: storeA.id, productId: prodButter.id, onHandQty: "40.000", averageCost: "252.0000" },
    { storeId: storeA.id, productId: prodTomato.id, onHandQty: "85.500", averageCost: "28.0000" },
    { storeId: storeB.id, productId: prodMilk.id, onHandQty: "48.000", averageCost: "64.0000" },
    { storeId: storeB.id, productId: prodButter.id, onHandQty: "12.000", averageCost: "252.0000" },
    { storeId: storeB.id, productId: prodTomato.id, onHandQty: "30.000", averageCost: "28.0000" },
  ];

  for (const row of demoStockRows) {
    await prisma.stockBalance.upsert({
      where: {
        storeId_productId: { storeId: row.storeId, productId: row.productId },
      },
      update: {
        onHandQty: row.onHandQty,
        reservedQty: "0.000",
        averageCost: row.averageCost,
        lastMovementAt: new Date(),
      },
      create: {
        organizationId: organization.id,
        storeId: row.storeId,
        productId: row.productId,
        onHandQty: row.onHandQty,
        reservedQty: "0.000",
        averageCost: row.averageCost,
        lastMovementAt: new Date(),
      },
    });
  }

  // 4. Org-level Suppliers (customers/offers run via seedDemo domain auto-discovery)
  await prisma.supplier.upsert({
    where: {
      organizationId_code: {
        organizationId: organization.id,
        code: "SUP-AMUL-01",
      },
    },
    update: {},
    create: {
      organizationId: organization.id,
      code: "SUP-AMUL-01",
      name: "Tricity Dairy Distributors",
      contactPerson: "Rajesh Sharma",
      phone: "+91 9814011122",
      email: "orders@tricitydairy.in",
      gstin: "04AAACT1234A1Z9",
      paymentTerms: "Net 15 Days",
    },
  });

  // 5. Scoped Identities (Owner, Single-Outlet Manager, Multi-Outlet Cashier, Disabled, Revoked)
  const ownerAdmin = await prisma.admin.upsert({
    where: { email: "owner.demo@freshmarterp.in" },
    update: {
      isActive: true,
      isDeleted: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: organization.id,
      userName: "owner_demo",
      email: "owner.demo@freshmarterp.in",
      phone: "+919811100001",
      name: "Vikram Malhotra",
      password: hashedDevPassword,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  await prisma.organizationRoleAssignment.upsert({
    where: {
      organizationId_adminId_roleId: {
        organizationId: organization.id,
        adminId: ownerAdmin.id,
        roleId: roleMap.get("STORE_OWNER")!,
      },
    },
    update: { isActive: true },
    create: {
      organizationId: organization.id,
      adminId: ownerAdmin.id,
      roleId: roleMap.get("STORE_OWNER")!,
      isActive: true,
    },
  });

  const mgrChdAdmin = await prisma.admin.upsert({
    where: { email: "mgr.chd@freshmarterp.in" },
    update: {
      isActive: true,
      isDeleted: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: organization.id,
      userName: "mgr_chd",
      email: "mgr.chd@freshmarterp.in",
      phone: "+919811100002",
      name: "Ananya Verma",
      password: hashedDevPassword,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  await prisma.storeRoleAssignment.upsert({
    where: {
      storeId_adminId_roleId: {
        storeId: storeA.id,
        adminId: mgrChdAdmin.id,
        roleId: roleMap.get("STORE_MANAGER")!,
      },
    },
    update: { isActive: true, isPrimary: true },
    create: {
      organizationId: organization.id,
      storeId: storeA.id,
      adminId: mgrChdAdmin.id,
      roleId: roleMap.get("STORE_MANAGER")!,
      isPrimary: true,
      isActive: true,
      assignedByAdminId: ownerAdmin.id,
    },
  });

  const cashierBothAdmin = await prisma.admin.upsert({
    where: { email: "cashier.rohan@freshmarterp.in" },
    update: {
      isActive: true,
      isDeleted: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: organization.id,
      userName: "cashier_rohan",
      email: "cashier.rohan@freshmarterp.in",
      phone: "+919811100003",
      name: "Rohan Mehta",
      password: hashedDevPassword,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  for (const [idx, st] of [storeA, storeB].entries()) {
    await prisma.storeRoleAssignment.upsert({
      where: {
        storeId_adminId_roleId: {
          storeId: st.id,
          adminId: cashierBothAdmin.id,
          roleId: roleMap.get("CASHIER")!,
        },
      },
      update: { isActive: true, isPrimary: idx === 0 },
      create: {
        organizationId: organization.id,
        storeId: st.id,
        adminId: cashierBothAdmin.id,
        roleId: roleMap.get("CASHIER")!,
        isPrimary: idx === 0,
        isActive: true,
        assignedByAdminId: ownerAdmin.id,
      },
    });
  }

  const disabledAdmin = await prisma.admin.upsert({
    where: { email: "disabled.staff@freshmarterp.in" },
    update: {
      isActive: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: organization.id,
      userName: "disabled_staff",
      email: "disabled.staff@freshmarterp.in",
      phone: "+919811100004",
      name: "Former Staff",
      password: hashedDevPassword,
      isActive: false,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  await prisma.storeRoleAssignment.upsert({
    where: {
      storeId_adminId_roleId: {
        storeId: storeB.id,
        adminId: disabledAdmin.id,
        roleId: roleMap.get("STORE_MANAGER")!,
      },
    },
    update: { isActive: false },
    create: {
      organizationId: organization.id,
      storeId: storeB.id,
      adminId: disabledAdmin.id,
      roleId: roleMap.get("STORE_MANAGER")!,
      isPrimary: true,
      isActive: false,
      assignedByAdminId: ownerAdmin.id,
    },
  });

  // Active account whose branch grant for Store B was revoked (active at Store A only)
  const revokedGrantAdmin = await prisma.admin.upsert({
    where: { email: "revoked.moh@freshmarterp.in" },
    update: {
      isActive: true,
      isDeleted: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: organization.id,
      userName: "revoked_moh",
      email: "revoked.moh@freshmarterp.in",
      phone: "+919811100006",
      name: "Sonia Kapoor",
      password: hashedDevPassword,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  await prisma.storeRoleAssignment.upsert({
    where: {
      storeId_adminId_roleId: {
        storeId: storeA.id,
        adminId: revokedGrantAdmin.id,
        roleId: roleMap.get("CASHIER")!,
      },
    },
    update: { isActive: true, isPrimary: true },
    create: {
      organizationId: organization.id,
      storeId: storeA.id,
      adminId: revokedGrantAdmin.id,
      roleId: roleMap.get("CASHIER")!,
      isPrimary: true,
      isActive: true,
      assignedByAdminId: ownerAdmin.id,
    },
  });

  await prisma.storeRoleAssignment.upsert({
    where: {
      storeId_adminId_roleId: {
        storeId: storeB.id,
        adminId: revokedGrantAdmin.id,
        roleId: roleMap.get("CASHIER")!,
      },
    },
    update: { isActive: false },
    create: {
      organizationId: organization.id,
      storeId: storeB.id,
      adminId: revokedGrantAdmin.id,
      roleId: roleMap.get("CASHIER")!,
      isPrimary: false,
      isActive: false,
      assignedByAdminId: ownerAdmin.id,
    },
  });

  // 6. Employees & Placements (including unactivated staff placed & scheduled at both outlets!)
  const empMgr = await prisma.employee.upsert({
    where: {
      organizationId_employeeCode: {
        organizationId: organization.id,
        employeeCode: "FM-EMP-101",
      },
    },
    update: { adminId: mgrChdAdmin.id, primaryStoreId: storeA.id },
    create: {
      organizationId: organization.id,
      adminId: mgrChdAdmin.id,
      primaryStoreId: storeA.id,
      employeeCode: "FM-EMP-101",
      name: "Ananya Verma",
      email: "mgr.chd@freshmarterp.in",
      phone: "+919811100002",
      designation: "Store Manager",
    },
  });

  const empCashier = await prisma.employee.upsert({
    where: {
      organizationId_employeeCode: {
        organizationId: organization.id,
        employeeCode: "FM-EMP-102",
      },
    },
    update: { adminId: cashierBothAdmin.id, primaryStoreId: storeA.id },
    create: {
      organizationId: organization.id,
      adminId: cashierBothAdmin.id,
      primaryStoreId: storeA.id,
      employeeCode: "FM-EMP-102",
      name: "Rohan Mehta",
      email: "cashier.rohan@freshmarterp.in",
      phone: "+919811100003",
      designation: "Senior Cashier",
    },
  });

  const empNoLogin = await prisma.employee.upsert({
    where: {
      organizationId_employeeCode: {
        organizationId: organization.id,
        employeeCode: "FM-EMP-103",
      },
    },
    update: { adminId: null, primaryStoreId: storeB.id },
    create: {
      organizationId: organization.id,
      adminId: null,
      primaryStoreId: storeB.id,
      employeeCode: "FM-EMP-103",
      name: "Karan Gill (Store Floor Associate)",
      phone: "+919811100005",
      designation: "Shelf & Packing Associate",
    },
  });

  // Placements independent of login grants
  await prisma.employeeStoreAssignment.upsert({
    where: {
      organizationId_employeeId_storeId: {
        organizationId: organization.id,
        employeeId: empMgr.id,
        storeId: storeA.id,
      },
    },
    update: { isActive: true },
    create: {
      organizationId: organization.id,
      employeeId: empMgr.id,
      storeId: storeA.id,
    },
  });

  for (const st of [storeA, storeB]) {
    await prisma.employeeStoreAssignment.upsert({
      where: {
        organizationId_employeeId_storeId: {
          organizationId: organization.id,
          employeeId: empCashier.id,
          storeId: st.id,
        },
      },
      update: { isActive: true },
      create: {
        organizationId: organization.id,
        employeeId: empCashier.id,
        storeId: st.id,
      },
    });

    await prisma.employeeStoreAssignment.upsert({
      where: {
        organizationId_employeeId_storeId: {
          organizationId: organization.id,
          employeeId: empNoLogin.id,
          storeId: st.id,
        },
      },
      update: { isActive: true },
      create: {
        organizationId: organization.id,
        employeeId: empNoLogin.id,
        storeId: st.id,
      },
    });
  }

  // Assign demo cashier to every active billing counter at each outlet
  for (const st of [storeA, storeB]) {
    const tills = await prisma.register.findMany({
      where: {
        organizationId: organization.id,
        storeId: st.id,
        isActive: true,
        archivedAt: null,
      },
    });
    for (const till of tills) {
      await prisma.registerAssignment.upsert({
        where: {
          registerId_adminId: { registerId: till.id, adminId: cashierBothAdmin.id },
        },
        update: {
          isActive: true,
          archivedAt: null,
          isPrimary: till.code === "TILL-01",
        },
        create: {
          organizationId: organization.id,
          storeId: st.id,
          registerId: till.id,
          adminId: cashierBothAdmin.id,
          isPrimary: till.code === "TILL-01",
          isActive: true,
        },
      });
    }
  }

  // Schedule empNoLogin at both outlets (with no login account)
  const todayStr = new Date().toISOString().slice(0, 10);
  for (const [st, tpl, startIso, endIso] of [
    [
      storeA,
      morningShift,
      `${todayStr}T01:30:00.000Z`,
      `${todayStr}T09:30:00.000Z`,
    ],
    [
      storeB,
      nightShift,
      `${todayStr}T17:30:00.000Z`,
      new Date(
        Date.parse(`${todayStr}T17:30:00.000Z`) + 8 * 3600_000,
      ).toISOString(),
    ],
  ] as const) {
    const existing = await prisma.staffShift.findFirst({
      where: {
        organizationId: organization.id,
        storeId: st.id,
        employeeId: empNoLogin.id,
        businessDate: new Date(`${todayStr}T00:00:00.000Z`),
      },
    });
    if (!existing) {
      await prisma.staffShift.create({
        data: {
          organizationId: organization.id,
          storeId: st.id,
          employeeId: empNoLogin.id,
          shiftTemplateId: tpl.id,
          businessDate: new Date(`${todayStr}T00:00:00.000Z`),
          startsAt: new Date(startIso),
          endsAt: new Date(endIso),
          status: "SCHEDULED",
        },
      });
    }
  }

  // 6b. Offers — handled by prisma/seed/offers via seedDemo auto-discovery

  // 7. Second Organization fixture for cross-organization isolation checks
  const org2 = await prisma.organization.upsert({
    where: { code: "NORTHMART" },
    update: {},
    create: {
      code: "NORTHMART",
      name: "NorthMart Grocers",
      currency: "INR",
      timezone: "Asia/Kolkata",
    },
  });

  await prisma.store.upsert({
    where: {
      organizationId_code: { organizationId: org2.id, code: "NM-DEL-01" },
    },
    update: {},
    create: {
      organizationId: org2.id,
      code: "NM-DEL-01",
      name: "NorthMart Connaught Place",
      city: "New Delhi",
      address: "Block B, Connaught Place, New Delhi 110001",
      phone: "+91 11 40001100",
    },
  });

  const org2Owner = await prisma.admin.upsert({
    where: { email: "owner@northmart.example" },
    update: {
      isActive: true,
      isDeleted: false,
      ...(hasExplicitDevPass ? { password: hashedDevPassword } : {}),
    },
    create: {
      organizationId: org2.id,
      userName: "nm_owner",
      email: "owner@northmart.example",
      phone: "+919822200001",
      name: "Aarav Sethi",
      password: hashedDevPassword,
      isVerified: true,
      tokenVersion: crypto.randomUUID(),
    },
  });

  await prisma.organizationRoleAssignment.upsert({
    where: {
      organizationId_adminId_roleId: {
        organizationId: org2.id,
        adminId: org2Owner.id,
        roleId: roleMap.get("STORE_OWNER")!,
      },
    },
    update: { isActive: true },
    create: {
      organizationId: org2.id,
      adminId: org2Owner.id,
      roleId: roleMap.get("STORE_OWNER")!,
      isActive: true,
    },
  });

  console.log(
    `✅ Demo core complete: orgs=[${organization.code}, ${org2.code}], outlets=[${storeA.code}, ${storeB.code}, NM-DEL-01], products=3, stockBalances=${demoStockRows.length} (domain modules run next)`,
  );
}
