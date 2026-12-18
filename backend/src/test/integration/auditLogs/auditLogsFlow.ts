import "dotenv/config";
import assert from "node:assert/strict";
import buildApp from "../../../app.js";

async function main() {
  const app = await buildApp();
  await app.ready();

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

    const listRes = await app.inject({
      method: "GET",
      url: "/admin/audit-logs/read?limit=10",
      headers,
    });
    assert.equal(listRes.statusCode, 200, `List failed: ${listRes.body}`);
    const listBody = JSON.parse(listRes.body);
    assert.equal(listBody.success, true);
    assert.ok(Array.isArray(listBody.data));

    if (listBody.data.length > 0) {
      const firstId = listBody.data[0].id;
      const detailRes = await app.inject({
        method: "GET",
        url: `/admin/audit-logs/read/${firstId}`,
        headers,
      });
      assert.equal(detailRes.statusCode, 200, `Detail failed: ${detailRes.body}`);
      assert.equal(JSON.parse(detailRes.body).data.id, firstId);
    }

    console.log("✅ Audit logs integration flow passed");
  } finally {
    if (headers.authorization) {
      await app.inject({ method: "POST", url: "/admin/auth/logout", headers });
    }
    await app.close();
  }
}

main().catch((err) => {
  console.error("❌ Audit logs integration test failed:", err);
  process.exit(1);
});
