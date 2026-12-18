import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import buildApp from "../../../app.js";

async function main() {
  const app = await buildApp();
  await app.ready();

  let headers: Record<string, string> = {};
  let sessionId: number | null = null;
  let saleId: bigint | null = null;
  let returnId: bigint | null = null;
  let storeId: number | null = null;
  let productId: number | null = null;
  let prevOnHand: any = null;

  try {
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    assert.ok(email && password, "BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set");

    const loginRes = await app.inject({
      method: "POST",
      url: "/admin/auth/login",
      payload: { email, password },
    });
    assert.equal(loginRes.statusCode, 200, `Login failed: ${loginRes.body}`);
    const { accessToken } = JSON.parse(loginRes.body).data;
    headers = { authorization: `Bearer ${accessToken}` };

    const store = await app.prisma.store.findFirstOrThrow({ where: { code: "FM-CHD-01", isActive: true } });
    storeId = store.id;

    // Ensure a register exists and has no OPEN session before test
    const reg = await app.prisma.register.findFirstOrThrow({ where: { storeId: store.id, isActive: true } });
    const existingOpen = await app.prisma.registerSession.findFirst({
      where: { registerId: reg.id, status: "OPEN" },
    });
    assert.equal(existingOpen, null, "Expected no pre-existing OPEN session on TILL-01 during test");

    // Pick a product with available stock at FM-CHD-01
    const bal = await app.prisma.stockBalance.findFirstOrThrow({
      where: { storeId: store.id, onHandQty: { gte: 5 } },
      include: { product: true },
    });
    productId = bal.productId;
    prevOnHand = bal.onHandQty;

    // 1. Open Register Session
    const openKey = crypto.randomUUID();
    const openRes = await app.inject({
      method: "POST",
      url: `/admin/pos/sessions/open/${store.id}`,
      headers: { ...headers, "idempotency-key": openKey },
      payload: { registerId: reg.id, openingFloat: 5000 },
    });
    assert.equal(openRes.statusCode, 201, `Open session failed: ${openRes.body}`);
    sessionId = Number(JSON.parse(openRes.body).data.id);

    // Duplicate open must fail with 409 REGISTER_ALREADY_OPEN
    const dupOpenRes = await app.inject({
      method: "POST",
      url: `/admin/pos/sessions/open/${store.id}`,
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      payload: { registerId: reg.id, openingFloat: 1000 },
    });
    assert.equal(dupOpenRes.statusCode, 409);

    // 2. Checkout Sale + Idempotent Replay
    const saleKey = crypto.randomUUID();
    const checkoutPayload = {
      registerSessionId: sessionId,
      items: [{ productId: bal.productId, quantity: 2 }],
      payments: [{ method: "CASH", amount: 5000 }],
    };
    const saleRes = await app.inject({
      method: "POST",
      url: `/admin/pos/sales/create/${store.id}`,
      headers: { ...headers, "idempotency-key": saleKey },
      payload: checkoutPayload,
    });
    assert.equal(saleRes.statusCode, 201, `Checkout failed: ${saleRes.body}`);
    const saleData = JSON.parse(saleRes.body).data;
    saleId = BigInt(saleData.id);
    assert.ok(saleData.documentNo.length <= 16, "CBIC <=16 char invoice number violated");
    assert.equal(saleData.items.length, 1);

    // Same-key replay returns identical sale without double deduction
    const replayRes = await app.inject({
      method: "POST",
      url: `/admin/pos/sales/create/${store.id}`,
      headers: { ...headers, "idempotency-key": saleKey },
      payload: checkoutPayload,
    });
    assert.equal(replayRes.statusCode, 201);
    assert.equal(JSON.parse(replayRes.body).data.documentNo, saleData.documentNo);

    const balAfterSale = await app.prisma.stockBalance.findFirstOrThrow({
      where: { storeId: store.id, productId: bal.productId },
    });
    assert.equal(Number(balAfterSale.onHandQty), Number(prevOnHand) - 2);

    // 3. Partial Linked Return (RESTOCKABLE)
    const retRes = await app.inject({
      method: "POST",
      url: `/admin/pos/returns/create/${store.id}`,
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      payload: {
        registerSessionId: sessionId,
        originalSaleId: Number(saleData.id),
        reason: "Integration test partial return",
        items: [
          {
            originalSaleItemId: Number(saleData.items[0].id),
            quantity: 1,
            disposition: "RESTOCKABLE",
          },
        ],
      },
    });
    assert.equal(retRes.statusCode, 201, `Return failed: ${retRes.body}`);
    const retData = JSON.parse(retRes.body).data;
    returnId = BigInt(retData.id);
    assert.ok(retData.documentNo.length <= 16);

    const balAfterReturn = await app.prisma.stockBalance.findFirstOrThrow({
      where: { storeId: store.id, productId: bal.productId },
    });
    assert.equal(Number(balAfterReturn.onHandQty), Number(prevOnHand) - 1);

    // 4. Close Register Session with exact expected cash
    const listRegRes = await app.inject({
      method: "GET",
      url: `/admin/pos/registers/read?storeId=${store.id}`,
      headers,
    });
    assert.equal(listRegRes.statusCode, 200);
    const liveCash = JSON.parse(listRegRes.body).data.openSessions[0].liveDrawerCash;

    const closeRes = await app.inject({
      method: "POST",
      url: `/admin/pos/sessions/close/${store.id}/${sessionId}`,
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      payload: { actualClosingCash: liveCash },
    });
    assert.equal(closeRes.statusCode, 200, `Close session failed: ${closeRes.body}`);
    assert.equal(JSON.parse(closeRes.body).data.varianceAmount, 0);

    console.log("✅ Phase 4B POS & Sales integration flow passed");
  } finally {
    // Cleanup test POS records & restore exact balance
    if (returnId !== null) {
      await app.prisma.returnPayment.deleteMany({ where: { salesReturnId: returnId } });
      await app.prisma.salesReturnItem.deleteMany({ where: { salesReturnId: returnId } });
      await app.prisma.salesReturn.deleteMany({ where: { id: returnId } });
    }
    if (saleId !== null) {
      await app.prisma.salePayment.deleteMany({ where: { saleId } });
      await app.prisma.saleItemBatchAllocation.deleteMany({ where: { saleId } });
      await app.prisma.saleItem.deleteMany({ where: { saleId } });
      await app.prisma.sale.deleteMany({ where: { id: saleId } });
      await app.prisma.stockMovement.deleteMany({
        where: {
          OR: [
            { referenceType: "POS_SALE", referenceId: String(saleId) },
            ...(returnId !== null ? [{ referenceType: "SALES_RETURN" as const, referenceId: String(returnId) }] : []),
          ],
        },
      });
    }
    if (storeId !== null && productId !== null && prevOnHand !== null) {
      await app.prisma.stockBalance.updateMany({
        where: { storeId, productId },
        data: { onHandQty: prevOnHand },
      });
    }
    if (sessionId !== null) {
      await app.prisma.registerCashEvent.deleteMany({ where: { registerSessionId: sessionId } });
      await app.prisma.registerSession.deleteMany({ where: { id: sessionId } });
    }
    if (headers.authorization) {
      await app.inject({ method: "POST", url: "/admin/auth/logout", headers });
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("❌ POS integration test failed:", err);
  process.exit(1);
});
