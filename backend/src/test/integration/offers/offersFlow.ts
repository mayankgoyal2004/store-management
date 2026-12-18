import "dotenv/config";
import assert from "node:assert/strict";
import buildApp from "../../../app.js";

async function main() {
  const app = await buildApp();
  await app.ready();

  let createdOfferId: number | null = null;
  let headers: Record<string, string> = {};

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

    const code = `TEST_OFFER_${Date.now()}`;
    const createRes = await app.inject({
      method: "POST",
      url: "/admin/offers/create",
      headers,
      payload: {
        code,
        name: "Integration Test 10% Off",
        type: "PERCENTAGE",
        value: 10,
        scope: "ALL",
        minOrderAmount: 250,
        startDate: "2026-12-15",
        endDate: "2026-12-31",
      },
    });
    assert.equal(createRes.statusCode, 201, `Create failed: ${createRes.body}`);
    const created = JSON.parse(createRes.body).data;
    createdOfferId = Number(created.id);
    assert.equal(created.code, code);
    assert.equal(created.isActive, true);

    const listRes = await app.inject({
      method: "GET",
      url: `/admin/offers/read?search=${encodeURIComponent(code)}`,
      headers,
    });
    assert.equal(listRes.statusCode, 200);
    const listData = JSON.parse(listRes.body).data;
    assert.equal(listData.length, 1);

    const detailRes = await app.inject({
      method: "GET",
      url: `/admin/offers/read/${createdOfferId}`,
      headers,
    });
    assert.equal(detailRes.statusCode, 200);

    const toggleRes = await app.inject({
      method: "PATCH",
      url: `/admin/offers/update/${createdOfferId}`,
      headers,
      payload: { isActive: false },
    });
    assert.equal(toggleRes.statusCode, 200, `Toggle failed: ${toggleRes.body}`);
    const toggled = JSON.parse(toggleRes.body).data;
    assert.equal(toggled.isActive, false);
    assert.equal(toggled.value, 10);

    const updateRes = await app.inject({
      method: "PATCH",
      url: `/admin/offers/update/${createdOfferId}`,
      headers,
      payload: { isActive: true, value: 15 },
    });
    assert.equal(updateRes.statusCode, 200, `Update failed: ${updateRes.body}`);
    const updated = JSON.parse(updateRes.body).data;
    assert.equal(updated.isActive, true);
    assert.equal(updated.value, 15);

    const archiveRes = await app.inject({
      method: "POST",
      url: `/admin/offers/archive/${createdOfferId}`,
      headers,
    });
    assert.equal(archiveRes.statusCode, 200, `Archive failed: ${archiveRes.body}`);
    assert.ok(JSON.parse(archiveRes.body).data.archivedAt);

    console.log("✅ Offers integration flow (create/read/update/archive) passed");
  } finally {
    if (createdOfferId !== null) {
      await app.prisma.auditLog.deleteMany({
        where: { entityType: "Offer", entityId: String(createdOfferId) },
      });
      await app.prisma.offer.deleteMany({ where: { id: createdOfferId } });
    }
    if (headers.authorization) {
      await app.inject({ method: "POST", url: "/admin/auth/logout", headers });
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("❌ Offers integration test failed:", err);
  process.exit(1);
});
