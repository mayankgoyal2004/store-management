import "dotenv/config";
import assert from "node:assert/strict";
import buildApp from "../../../app.js";
import { prisma } from "../../../lib/prisma.js";
import hashUtil from "../../../utils/hashPassword.js";
import {
  postOpeningStock,
  postStockMovements,
} from "../../../services/inventory/stockService.js";

async function loginAs(
  app: Awaited<ReturnType<typeof buildApp>>,
  email: string,
  password: string
) {
  const res = await app.inject({
    method: "POST",
    url: "/admin/auth/login",
    payload: { email, password },
  });
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`);
  const parsed = res.json();
  return parsed.data.accessToken as string;
}

async function main() {
  const app = await buildApp();
  await app.ready();

  const suffix = String(Date.now()).slice(-6);
  const password = "InvTest#Pass123";
  const passwordHash = await hashUtil.hashPassword(password);

  // Create isolated test organization with two outlets (00:00 and 04:00 cutoff) and scoped roles
  const org = await prisma.organization.create({
    data: {
      code: `INVTEST_${suffix}`,
      name: `Inventory Pilot Test ${suffix}`,
      currency: "INR",
      timezone: "Asia/Kolkata",
      businessDayCutoffMinute: null, // fallback 00:00
    },
  });

  const otherOrg = await prisma.organization.create({
    data: {
      code: `INVOTHER_${suffix}`,
      name: `Other Org ${suffix}`,
      currency: "INR",
      timezone: "Asia/Kolkata",
    },
  });

  try {
    const [ownerRole, managerRole, invMgrRole, cashierRole, accountantRole] =
      await Promise.all([
        prisma.role.findUniqueOrThrow({ where: { roleType: "STORE_OWNER" } }),
        prisma.role.findUniqueOrThrow({ where: { roleType: "STORE_MANAGER" } }),
        prisma.role.findUniqueOrThrow({ where: { roleType: "INVENTORY_MANAGER" } }),
        prisma.role.findUniqueOrThrow({ where: { roleType: "CASHIER" } }),
        prisma.role.findUniqueOrThrow({ where: { roleType: "ACCOUNTANT" } }),
      ]);

    const storeMidnight = await prisma.store.create({
      data: {
        organizationId: org.id,
        code: `CHD00-${suffix}`,
        name: "Outlet 00:00 Cutoff",
        city: "Chandigarh",
        address: "Sector 17",
        phone: `+91 172 9000${suffix.slice(0, 3)}`,
        timezone: "Asia/Kolkata",
        businessDayCutoffMinute: null, // tests 00:00 fallback
      },
    });

    const storeFourAm = await prisma.store.create({
      data: {
        organizationId: org.id,
        code: `MOH04-${suffix}`,
        name: "Outlet 04:00 Cutoff",
        city: "Mohali",
        address: "Phase 7",
        phone: `+91 172 9001${suffix.slice(0, 3)}`,
        timezone: "Asia/Kolkata",
        businessDayCutoffMinute: 240, // tests 04:00 cutoff
      },
    });

    const otherStore = await prisma.store.create({
      data: {
        organizationId: otherOrg.id,
        code: `OTH-${suffix}`,
        name: "Other Org Store",
        city: "Delhi",
        address: "CP",
        phone: `+91 11 9002${suffix.slice(0, 3)}`,
      },
    });

    const [ownerAdmin, mgrAdmin, invMgrAdmin, cashierAdmin, accountantAdmin] =
      await Promise.all([
        prisma.admin.create({
          data: {
            organizationId: org.id,
            email: `owner.${suffix}@test.in`,
            phone: `98001${suffix}`,
            name: "Pilot Owner",
            password: passwordHash,
            isActive: true,
          },
        }),
        prisma.admin.create({
          data: {
            organizationId: org.id,
            email: `mgr.${suffix}@test.in`,
            phone: `98002${suffix}`,
            name: "Outlet Store Manager",
            password: passwordHash,
            isActive: true,
          },
        }),
        prisma.admin.create({
          data: {
            organizationId: org.id,
            email: `invmgr.${suffix}@test.in`,
            phone: `98003${suffix}`,
            name: "Outlet Inventory Manager",
            password: passwordHash,
            isActive: true,
          },
        }),
        prisma.admin.create({
          data: {
            organizationId: org.id,
            email: `cashier.${suffix}@test.in`,
            phone: `98004${suffix}`,
            name: "Outlet Cashier",
            password: passwordHash,
            isActive: true,
          },
        }),
        prisma.admin.create({
          data: {
            organizationId: org.id,
            email: `acct.${suffix}@test.in`,
            phone: `98005${suffix}`,
            name: "Outlet Accountant",
            password: passwordHash,
            isActive: true,
          },
        }),
      ]);

    await prisma.organizationRoleAssignment.create({
      data: {
        organizationId: org.id,
        adminId: ownerAdmin.id,
        roleId: ownerRole.id,
        isActive: true,
      },
    });

    await prisma.storeRoleAssignment.createMany({
      data: [
        {
          organizationId: org.id,
          storeId: storeMidnight.id,
          adminId: mgrAdmin.id,
          roleId: managerRole.id,
          isPrimary: true,
          isActive: true,
        },
        {
          organizationId: org.id,
          storeId: storeFourAm.id,
          adminId: mgrAdmin.id,
          roleId: managerRole.id,
          isPrimary: false,
          isActive: true,
        },
        // Inventory Manager, Cashier, Accountant scoped ONLY to storeMidnight!
        {
          organizationId: org.id,
          storeId: storeMidnight.id,
          adminId: invMgrAdmin.id,
          roleId: invMgrRole.id,
          isPrimary: true,
          isActive: true,
        },
        {
          organizationId: org.id,
          storeId: storeMidnight.id,
          adminId: cashierAdmin.id,
          roleId: cashierRole.id,
          isPrimary: true,
          isActive: true,
        },
        {
          organizationId: org.id,
          storeId: storeMidnight.id,
          adminId: accountantAdmin.id,
          roleId: accountantRole.id,
          isPrimary: true,
          isActive: true,
        },
      ],
    });

    const cat = await prisma.category.create({
      data: { organizationId: org.id, name: `Cat-${suffix}`, slug: `cat-${suffix}` },
    });
    const brand = await prisma.brand.create({
      data: { organizationId: org.id, name: `Brand-${suffix}` },
    });

    const [looseWeightProd, trackedDairyProd, discretePcsProd, expiredOnlyProd, valProd] =
      await Promise.all([
        prisma.product.create({
          data: {
            organizationId: org.id,
            categoryId: cat.id,
            brandId: brand.id,
            sku: `LOOSE-${suffix}`,
            name: "Loose Onions (Weight)",
            baseUnit: "KG",
            isWeightBased: true,
            trackBatches: false,
            requiresExpiry: false,
            purchasePrice: "30.00",
            sellingPrice: "45.00",
            taxRate: "0.00",
            minStockLevel: "5.000",
          },
        }),
        prisma.product.create({
          data: {
            organizationId: org.id,
            categoryId: cat.id,
            brandId: brand.id,
            sku: `MILK-${suffix}`,
            name: "Fresh Milk 500ml",
            baseUnit: "PCS",
            isWeightBased: false,
            trackBatches: true,
            requiresExpiry: true,
            purchasePrice: "24.00",
            sellingPrice: "28.00",
            taxRate: "0.00",
            minStockLevel: "10.000",
          },
        }),
        prisma.product.create({
          data: {
            organizationId: org.id,
            categoryId: cat.id,
            brandId: brand.id,
            sku: `BISCUIT-${suffix}`,
            name: "Parle-G Pack",
            baseUnit: "PACK",
            isWeightBased: false,
            trackBatches: false,
            requiresExpiry: false,
            purchasePrice: "8.00",
            sellingPrice: "10.00",
            taxRate: "5.00",
            minStockLevel: "5.000",
          },
        }),
        prisma.product.create({
          data: {
            organizationId: org.id,
            categoryId: cat.id,
            brandId: brand.id,
            sku: `CURD-${suffix}`,
            name: "Fresh Curd 200g",
            baseUnit: "PCS",
            isWeightBased: false,
            trackBatches: true,
            requiresExpiry: true,
            purchasePrice: "18.00",
            sellingPrice: "22.00",
            taxRate: "0.00",
            minStockLevel: "5.000",
          },
        }),
        prisma.product.create({
          data: {
            organizationId: org.id,
            categoryId: cat.id,
            brandId: brand.id,
            sku: `OIL-${suffix}`,
            name: "Cooking Oil 1L",
            baseUnit: "PCS",
            isWeightBased: false,
            trackBatches: true,
            requiresExpiry: false,
            purchasePrice: "100.00",
            sellingPrice: "140.00",
            taxRate: "5.00",
            minStockLevel: "5.000",
          },
        }),
      ]);

    const otherProduct = await prisma.product.create({
      data: {
        organizationId: otherOrg.id,
        categoryId: (
          await prisma.category.create({
            data: { organizationId: otherOrg.id, name: "OtherCat", slug: `other-${suffix}` },
          })
        ).id,
        brandId: (
          await prisma.brand.create({
            data: { organizationId: otherOrg.id, name: `OtherBrand-${suffix}` },
          })
        ).id,
        sku: `OTH-SKU-${suffix}`,
        name: "Other Org Item",
        baseUnit: "PCS",
        purchasePrice: "10.00",
        sellingPrice: "15.00",
        taxRate: "0.00",
      },
    });

    const [ownerToken, mgrToken, invMgrToken, cashierToken, acctToken] = await Promise.all([
      loginAs(app, ownerAdmin.email, password),
      loginAs(app, mgrAdmin.email, password),
      loginAs(app, invMgrAdmin.email, password),
      loginAs(app, cashierAdmin.email, password),
      loginAs(app, accountantAdmin.email, password),
    ]);

    // 1. Validate discrete vs fractional scale & Idempotency-Key requirement
    const badScale = await app.inject({
      method: "POST",
      url: `/admin/inventory/opening/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `bad-scale-${suffix}`,
      },
      payload: {
        reason: "Bad discrete fraction test",
        lines: [{ productId: discretePcsProd.id, quantity: 1.5 }],
      },
    });
    assert.equal(badScale.statusCode, 400);
    assert.equal(badScale.json().code, "INVALID_QUANTITY");

    const missingKey = await app.inject({
      method: "POST",
      url: `/admin/inventory/opening/create/${storeMidnight.id}`,
      headers: { authorization: `Bearer ${invMgrToken}` },
      payload: {
        reason: "No idempotency key",
        lines: [{ productId: discretePcsProd.id, quantity: 1 }],
      },
    });
    assert.equal(missingKey.statusCode, 400);
    assert.equal(missingKey.json().code, "IDEMPOTENCY_KEY_REQUIRED");

    // 2. Post opening stock (multi-lot tracked + weight unbatched + discrete unbatched + expired-today lot)
    // Pick future and today dates in Asia/Kolkata
    const nowUtc = new Date();
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(nowUtc);
    const tomorrowIst = new Date(Date.parse(`${todayIst}T00:00:00.000Z`) + 2 * 86400000)
      .toISOString()
      .slice(0, 10);
    const farFutureIst = new Date(Date.parse(`${todayIst}T00:00:00.000Z`) + 30 * 86400000)
      .toISOString()
      .slice(0, 10);

    const openingKey1 = `open-chd-${suffix}`;
    const openRes = await app.inject({
      method: "POST",
      url: `/admin/inventory/opening/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": openingKey1,
      },
      payload: {
        reason: "Pilot opening count",
        referenceNo: `OPEN-TEST-${suffix}`,
        lines: [
          { productId: looseWeightProd.id, quantity: 12.5, unitCost: 30 },
          { productId: discretePcsProd.id, quantity: 1, unitCost: 8 },
          {
            productId: trackedDairyProd.id,
            quantity: 10,
            unitCost: 23.5,
            batchNumber: "MILK-LOT-A",
            expiryDate: tomorrowIst,
            bestBeforeDate: tomorrowIst,
          },
          {
            productId: trackedDairyProd.id,
            quantity: 10,
            unitCost: 24.5,
            batchNumber: "MILK-LOT-B",
            expiryDate: farFutureIst,
          },
          {
            productId: expiredOnlyProd.id,
            quantity: 5,
            unitCost: 18,
            batchNumber: "CURD-EXP-TODAY",
            expiryDate: todayIst, // blocked from start of labeled date!
          },
          {
            productId: valProd.id,
            quantity: 10,
            unitCost: 100,
            batchNumber: "OIL-V1",
          },
        ],
      },
    });
    assert.equal(openRes.statusCode, 201, openRes.body);
    assert.equal(openRes.json().data.movements.length, 6);

    // 3. Re-attempt OPENING with a DIFFERENT key must fail with 409 OPENING_ALREADY_POSTED
    const secondOpen = await app.inject({
      method: "POST",
      url: `/admin/inventory/opening/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `open-chd-duplicate-${suffix}`,
      },
      payload: {
        reason: "Duplicate opening attempt",
        lines: [{ productId: looseWeightProd.id, quantity: 5 }],
      },
    });
    assert.equal(secondOpen.statusCode, 409);
    assert.equal(secondOpen.json().code, "OPENING_ALREADY_POSTED");

    // 4. Attempting to change Product.trackBatches after movements exist fails with 409
    const lockTrackChange = await app.inject({
      method: "PATCH",
      url: `/admin/products/update/${looseWeightProd.id}`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { trackBatches: true },
    });
    assert.equal(lockTrackChange.statusCode, 409);
    assert.equal(lockTrackChange.json().code, "PRODUCT_TRACKING_MODE_LOCKED");

    // 5. Stocked SKU with NO qualifying lots (expiryDate == todayIst -> blocked!) reports 0 sellableQty
    const balCheck = await app.inject({
      method: "GET",
      url: `/admin/inventory/balances/read?storeId=${storeMidnight.id}&productId=${expiredOnlyProd.id}`,
      headers: { authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(balCheck.statusCode, 200);
    const curdRow = balCheck.json().data[0];
    assert.equal(curdRow.onHandQty, 5);
    assert.equal(curdRow.sellableQty, 0);
    assert.equal(curdRow.expiredQty, 5);
    assert.equal(curdRow.stockStatus, "OUT_OF_STOCK");

    // Attempting STOCK_OUT on expiredOnlyProd returns 409 INSUFFICIENT_STOCK
    const sellExpiredAttempt = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `sell-exp-${suffix}`,
      },
      payload: {
        reason: "Attempt pick expired curd",
        lines: [{ productId: expiredOnlyProd.id, movementType: "STOCK_OUT", quantity: 1 }],
      },
    });
    assert.equal(sellExpiredAttempt.statusCode, 409);
    assert.equal(sellExpiredAttempt.json().code, "INSUFFICIENT_STOCK");

    // 6. RBAC: Inventory Manager denied EXPIRED write-off (403); Store Manager succeeds!
    const invWriteOffDeny = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `invmgr-writeoff-${suffix}`,
      },
      payload: {
        reason: "Expired today pull",
        lines: [{ productId: expiredOnlyProd.id, movementType: "EXPIRED", quantity: 5 }],
      },
    });
    assert.equal(invWriteOffDeny.statusCode, 403);

    const mgrWriteOffOk = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${mgrToken}`,
        "idempotency-key": `mgr-writeoff-${suffix}`,
      },
      payload: {
        reason: "Store Manager verified expired curd write-off",
        lines: [{ productId: expiredOnlyProd.id, movementType: "EXPIRED", quantity: 5 }],
      },
    });
    assert.equal(mgrWriteOffOk.statusCode, 201, mgrWriteOffOk.body);

    // 7. FEFO split deduction across MILK-LOT-A (10) -> MILK-LOT-B (10): deduct 14 -> A=0 DEPLETED, B=6
    const fefoRes = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `fefo-split-${suffix}`,
      },
      payload: {
        reason: "FEFO multi-lot pick",
        lines: [{ productId: trackedDairyProd.id, movementType: "STOCK_OUT", quantity: 14 }],
      },
    });
    assert.equal(fefoRes.statusCode, 201, fefoRes.body);
    const fefoMovs = fefoRes.json().data.movements;
    assert.equal(fefoMovs.length, 2);
    assert.equal(fefoMovs[0].batchNumber, "MILK-LOT-A");
    assert.equal(fefoMovs[0].previousQty, 20);
    assert.equal(fefoMovs[0].movementQty, -10);
    assert.equal(fefoMovs[0].updatedQty, 10);
    assert.equal(fefoMovs[0].batchPreviousQty, 10);
    assert.equal(fefoMovs[0].batchUpdatedQty, 0);
    assert.equal(fefoMovs[1].batchNumber, "MILK-LOT-B");
    assert.equal(fefoMovs[1].previousQty, 10);
    assert.equal(fefoMovs[1].movementQty, -4);
    assert.equal(fefoMovs[1].updatedQty, 6);
    assert.equal(fefoMovs[1].batchPreviousQty, 10);
    assert.equal(fefoMovs[1].batchUpdatedQty, 6);

    // 8. Quarantine Batch & verify sellable drops to 0 until released
    const milkBatchB = await prisma.stockBatch.findUniqueOrThrow({
      where: {
        storeId_productId_batchNumber: {
          storeId: storeMidnight.id,
          productId: trackedDairyProd.id,
          batchNumber: "MILK-LOT-B",
        },
      },
    });
    const quarRes = await app.inject({
      method: "PATCH",
      url: `/admin/inventory/batches/update/${storeMidnight.id}/${milkBatchB.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `quar-${suffix}`,
      },
      payload: { status: "QUARANTINED", quarantineReason: "Chiller temperature spike check" },
    });
    assert.equal(quarRes.statusCode, 200);

    const quarBal = await app.inject({
      method: "GET",
      url: `/admin/inventory/balances/read?storeId=${storeMidnight.id}&productId=${trackedDairyProd.id}`,
      headers: { authorization: `Bearer ${invMgrToken}` },
    });
    assert.equal(quarBal.json().data[0].onHandQty, 6);
    assert.equal(quarBal.json().data[0].sellableQty, 0);
    assert.equal(quarBal.json().data[0].quarantinedQty, 6);

    // Release quarantine back to ACTIVE
    const relRes = await app.inject({
      method: "PATCH",
      url: `/admin/inventory/batches/update/${storeMidnight.id}/${milkBatchB.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `rel-${suffix}`,
      },
      payload: { status: "ACTIVE" },
    });
    assert.equal(relRes.statusCode, 200);

    // 9. Repeated lot partial depletion + 2nd receipt at different cost (exact 4-decimal blending)
    // valProd starts at 10 @ 100.0000 -> deduct 4 @ 100 -> receive 4 @ 120 -> blended = (6*100 + 4*120)/10 = 108.0000
    const deductOil = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `oil-out-${suffix}`,
      },
      payload: {
        reason: "Partial oil dispatch",
        lines: [{ productId: valProd.id, movementType: "STOCK_OUT", quantity: 4 }],
      },
    });
    assert.equal(deductOil.statusCode, 201);
    assert.equal(deductOil.json().data.movements[0].unitCost, 100);

    const recvOil = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `oil-in-${suffix}`,
      },
      payload: {
        reason: "Second receipt into OIL-V1 at higher cost",
        lines: [
          {
            productId: valProd.id,
            movementType: "STOCK_IN",
            quantity: 4,
            unitCost: 120,
            batchNumber: "OIL-V1",
          },
        ],
      },
    });
    assert.equal(recvOil.statusCode, 201);
    assert.equal(recvOil.json().data.movements[0].unitCost, 120); // receipt cost stored on inflow

    const oilAfter = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `oil-deplete-${suffix}`,
      },
      payload: {
        reason: "Verify blended lot cost on depletion",
        lines: [{ productId: valProd.id, movementType: "STOCK_OUT", quantity: 3 }],
      },
    });
    assert.equal(oilAfter.statusCode, 201);
    assert.equal(oilAfter.json().data.movements[0].unitCost, 108); // blended lot cost!

    const oilBal = await app.inject({
      method: "GET",
      url: `/admin/inventory/balances/read?storeId=${storeMidnight.id}&productId=${valProd.id}`,
      headers: { authorization: `Bearer ${invMgrToken}` },
    });
    assert.equal(oilBal.json().data[0].onHandQty, 7);
    assert.equal(oilBal.json().data[0].averageCost, 108);
    assert.equal(oilBal.json().data[0].valuation, 756);

    // Conflicting expiryDate on existing batch MILK-LOT-B -> 409 BATCH_EXPIRY_MISMATCH
    const mismatchRes = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `exp-mismatch-${suffix}`,
      },
      payload: {
        reason: "Attempt wrong expiry on MILK-LOT-B",
        lines: [
          {
            productId: trackedDairyProd.id,
            movementType: "STOCK_IN",
            quantity: 2,
            batchNumber: "MILK-LOT-B",
            expiryDate: tomorrowIst,
          },
        ],
      },
    });
    assert.equal(mismatchRes.statusCode, 409);
    assert.equal(mismatchRes.json().code, "BATCH_EXPIRY_MISMATCH");

    // 10. Concurrent same-key twin replay on LAST unit of discretePcsProd (starts at 1)
    const lastUnitSameKey = `last-unit-same-${suffix}`;
    const [twinA, twinB] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": lastUnitSameKey,
        },
        payload: {
          reason: "Last unit checkout/pick",
          lines: [{ productId: discretePcsProd.id, movementType: "STOCK_OUT", quantity: 1 }],
        },
      }),
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": lastUnitSameKey,
        },
        payload: {
          reason: "Last unit checkout/pick",
          lines: [{ productId: discretePcsProd.id, movementType: "STOCK_OUT", quantity: 1 }],
        },
      }),
    ]);
    assert.equal(twinA.statusCode, 201, twinA.body);
    assert.equal(twinB.statusCode, 201, twinB.body);
    assert.equal(
      twinA.json().data.movements[0].movementId,
      twinB.json().data.movements[0].movementId
    );

    // Reusing same key with different payload -> 409 IDEMPOTENCY_KEY_CONFLICT
    const keyConflict = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": lastUnitSameKey,
      },
      payload: {
        reason: "Last unit checkout/pick WITH DIFFERENT QTY",
        lines: [{ productId: discretePcsProd.id, movementType: "STOCK_OUT", quantity: 2 }],
      },
    });
    assert.equal(keyConflict.statusCode, 409);
    assert.equal(keyConflict.json().code, "IDEMPOTENCY_KEY_CONFLICT");

    // Replenish discretePcsProd back to 1, then test competing DIFFERENT keys on last unit
    await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `replenish-last-${suffix}`,
      },
      payload: {
        reason: "Restock 1 unit for race test",
        lines: [{ productId: discretePcsProd.id, movementType: "STOCK_IN", quantity: 1 }],
      },
    });

    const [raceA, raceB] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": `race-a-${suffix}`,
        },
        payload: {
          reason: "Concurrent pick A",
          lines: [{ productId: discretePcsProd.id, movementType: "STOCK_OUT", quantity: 1 }],
        },
      }),
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": `race-b-${suffix}`,
        },
        payload: {
          reason: "Concurrent pick B",
          lines: [{ productId: discretePcsProd.id, movementType: "STOCK_OUT", quantity: 1 }],
        },
      }),
    ]);
    const statuses = [raceA.statusCode, raceB.statusCode].sort();
    assert.deepEqual(statuses, [201, 409]);

    // 11. Deadlock-free concurrent opposite product orderings
    const [oppA, oppB] = await Promise.all([
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": `opp-a-${suffix}`,
        },
        payload: {
          reason: "Order 1",
          lines: [
            { productId: looseWeightProd.id, movementType: "STOCK_OUT", quantity: 0.25 },
            { productId: trackedDairyProd.id, movementType: "STOCK_OUT", quantity: 1 },
          ],
        },
      }),
      app.inject({
        method: "POST",
        url: `/admin/inventory/movements/create/${storeMidnight.id}`,
        headers: {
          authorization: `Bearer ${invMgrToken}`,
          "idempotency-key": `opp-b-${suffix}`,
        },
        payload: {
          reason: "Order 2",
          lines: [
            { productId: trackedDairyProd.id, movementType: "STOCK_OUT", quantity: 1 },
            { productId: looseWeightProd.id, movementType: "STOCK_OUT", quantity: 0.25 },
          ],
        },
      }),
    ]);
    assert.equal(oppA.statusCode, 201);
    assert.equal(oppB.statusCode, 201);

    // 12. Outlet Isolation, Cashier, and Accountant checks
    const crossStoreWrite = await app.inject({
      method: "POST",
      url: `/admin/inventory/opening/create/${storeFourAm.id}`,
      headers: {
        authorization: `Bearer ${invMgrToken}`,
        "idempotency-key": `cross-outlet-${suffix}`,
      },
      payload: {
        reason: "Unauthorized outlet attempt",
        lines: [{ productId: looseWeightProd.id, quantity: 5 }],
      },
    });
    assert.equal(crossStoreWrite.statusCode, 403);

    const cashierCreateDeny = await app.inject({
      method: "POST",
      url: `/admin/inventory/movements/create/${storeMidnight.id}`,
      headers: {
        authorization: `Bearer ${cashierToken}`,
        "idempotency-key": `cashier-post-${suffix}`,
      },
      payload: {
        reason: "Cashier forbidden",
        lines: [{ productId: looseWeightProd.id, movementType: "STOCK_IN", quantity: 1 }],
      },
    });
    assert.equal(cashierCreateDeny.statusCode, 403);

    const acctExport = await app.inject({
      method: "GET",
      url: `/admin/inventory/ledger/export?storeId=${storeMidnight.id}&format=csv`,
      headers: { authorization: `Bearer ${acctToken}` },
    });
    assert.equal(acctExport.statusCode, 200);
    assert.ok(acctExport.body.includes("Movement ID,Business Date"));

    // 13. Midnight expiry independent of 04:00 reporting cutoff!
    // At 2026-12-15 02:30 IST (= 2026-12-14T21:00:00Z):
    // - storeFourAm (cutoff 240) has businessDate = 2026-12-14, while outletCalendarDate = 2026-12-15!
    // - Lot expiring on 2026-12-15 is STILL blocked from STOCK_OUT at 02:30 IST!
    const fakeReq = {
      id: `req-${suffix}`,
      ip: "127.0.0.1",
      auth: {
        adminId: mgrAdmin.id,
        organizationId: org.id,
        orgRoles: [],
        accessibleStores: [{ id: storeFourAm.id, roles: [{ roleType: "STORE_MANAGER" }] }],
      },
    } as any;

    const ist230am = new Date("2026-12-14T21:00:00.000Z"); // 2026-12-15 02:30 IST
    const cutOpen = await postOpeningStock(prisma, fakeReq, {
      organizationId: org.id,
      storeId: storeFourAm.id,
      actorAdminId: mgrAdmin.id,
      actorName: mgrAdmin.name,
      idempotencyKey: `cutoff-open-${suffix}`,
      reason: "04:00 cutoff midnight boundary test",
      nowOverride: ist230am,
      lines: [
        {
          productId: trackedDairyProd.id,
          quantity: 5,
          batchNumber: "EXP-DEC15",
          expiryDate: "2026-12-15",
        },
        {
          productId: looseWeightProd.id,
          quantity: 10,
        },
      ],
    });
    assert.equal(cutOpen.statusCode, 201);
    assert.equal((cutOpen.body.data as any).businessDate, "2026-12-14"); // prior business date!
    assert.equal((cutOpen.body.data as any).outletCalendarDate, "2026-12-15");

    // Attempt to pick EXP-DEC15 at 02:30 IST -> MUST fail because calendar date is already 2026-12-15!
    await assert.rejects(
      () =>
        postStockMovements(prisma, fakeReq, {
          organizationId: org.id,
          storeId: storeFourAm.id,
          actorAdminId: mgrAdmin.id,
          actorName: mgrAdmin.name,
          idempotencyKey: `cutoff-sell-exp-${suffix}`,
          reason: "Should be blocked on local calendar expiry date",
          nowOverride: ist230am,
          lines: [
            { productId: trackedDairyProd.id, movementType: "STOCK_OUT", quantity: 1 },
          ],
        }),
      (err: any) => err?.code === "INSUFFICIENT_STOCK"
    );

    // But EXPIRED write-off at 02:30 IST succeeds and records businessDate = 2026-12-14!
    const cutWriteOff = await postStockMovements(prisma, fakeReq, {
      organizationId: org.id,
      storeId: storeFourAm.id,
      actorAdminId: mgrAdmin.id,
      actorName: mgrAdmin.name,
      idempotencyKey: `cutoff-writeoff-${suffix}`,
      reason: "Write-off expired lot during 02:30 IST night shift",
      nowOverride: ist230am,
      lines: [
        { productId: trackedDairyProd.id, movementType: "EXPIRED", quantity: 5 },
      ],
    });
    assert.equal(cutWriteOff.statusCode, 201);
    assert.equal((cutWriteOff.body.data as any).businessDate, "2026-12-14");

    // 14. PostgreSQL Constraint Tests (missing batch snapshots, negative balance, cross-org FK)
    // 14a: Tracked StockMovement missing batchUpdatedQty must be rejected by StockMovement_batch_snapshots_consistency
    const someBatch = await prisma.stockBatch.findFirstOrThrow({
      where: { storeId: storeMidnight.id, productId: trackedDairyProd.id },
    });
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          INSERT INTO "StockMovement" (
            "organizationId", "storeId", "productId", "batchId", "movementType",
            "previousQty", "movementQty", "updatedQty", "batchPreviousQty", "batchUpdatedQty",
            "unitCost", "reason", "actorAdminId", "actorName", "businessDate"
          ) VALUES (
            ${org.id}, ${storeMidnight.id}, ${trackedDairyProd.id}, ${someBatch.id}, 'STOCK_IN',
            0, 1, 1, 0, NULL,
            10, 'Test missing batchUpdatedQty', ${ownerAdmin.id}, 'Tester', '2026-12-15'::date
          )
        `
    );

    // 14b: Negative StockBalance must be rejected by StockBalance_non_negative_quantities
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          UPDATE "StockBalance" SET "onHandQty" = -1
          WHERE "storeId" = ${storeMidnight.id} AND "productId" = ${looseWeightProd.id}
        `
    );

    // 14c: Cross-org FK on StockBalance must fail
    await assert.rejects(
      () =>
        prisma.$executeRaw`
          INSERT INTO "StockBalance" ("organizationId", "storeId", "productId")
          VALUES (${org.id}, ${otherStore.id}, ${otherProduct.id})
        `
    );

    // 15. Reconcile both outlets cleanly via API
    for (const sid of [storeMidnight.id, storeFourAm.id]) {
      const recRes = await app.inject({
        method: "GET",
        url: `/admin/inventory/reconcile/read/${sid}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(recRes.statusCode, 200, recRes.body);
      assert.equal(recRes.json().data.ok, true);
      assert.equal(recRes.json().data.discrepancyCount, 0);
    }

    console.log("✅ Phase 4A PostgreSQL + Fastify inventory integration suite passed all checks");
  } finally {
    // Cleanup synthetic test orgs (in FK dependency order)
    await prisma.auditLog.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.idempotencyRecord.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.stockMovement.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.stockBatch.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.stockBalance.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.storeProduct.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.product.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.brand.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.category.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.storeRoleAssignment.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.organizationRoleAssignment.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.authSession.deleteMany({
      where: { organizationId: { in: [org.id, otherOrg.id] } },
    });
    await prisma.store.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.admin.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
    await app.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("❌ Phase 4A inventory integration suite failed:", err);
  process.exit(1);
});
