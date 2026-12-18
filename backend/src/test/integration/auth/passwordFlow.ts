import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import buildApp from "../../../app.js";

const BASE_PASS = `ResetTest-${crypto.randomBytes(8).toString("hex")}!`;
const TEMP_PASS = `TempReset-${crypto.randomBytes(8).toString("hex")}!`;
const FINAL_PASS = `FinalPass-${crypto.randomBytes(8).toString("hex")}!`;

async function main() {
  const app = await buildApp();
  let legacyAdminId: number | null = null;
  let staffEmpId: number | null = null;
  let staffAdminId: number | null = null;

  try {
    const org = await app.prisma.organization.findFirstOrThrow({ where: { code: "FRESHMART" } });
    const storeA = await app.prisma.store.findFirstOrThrow({ where: { code: "FM-CHD-01" } });
    const storeB = await app.prisma.store.findFirstOrThrow({ where: { code: "FM-MOH-02" } });
    const ownerRole = await app.prisma.role.findUniqueOrThrow({ where: { roleType: "STORE_OWNER" } });
    const mgrRole = await app.prisma.role.findUniqueOrThrow({ where: { roleType: "STORE_MANAGER" } });

    // Create an org-owner caller + a branch manager caller for authz assertions
    const callerHash = await bcrypt.hash(BASE_PASS, 10);
    const [ownerCaller, mgrCaller] = await Promise.all([
      app.prisma.admin.create({
        data: {
          organizationId: org.id,
          email: `test.owner.${Date.now()}@freshmarterp.in`,
          phone: `+9199100${Math.floor(10000 + Math.random() * 89999)}`,
          name: "Test Owner Caller",
          password: callerHash,
          isActive: true,
        },
      }),
      app.prisma.admin.create({
        data: {
          organizationId: org.id,
          email: `test.mgr.${Date.now()}@freshmarterp.in`,
          phone: `+9199200${Math.floor(10000 + Math.random() * 89999)}`,
          name: "Test Mgr Caller",
          password: callerHash,
          isActive: true,
        },
      }),
    ]);

    await app.prisma.organizationRoleAssignment.create({
      data: { organizationId: org.id, adminId: ownerCaller.id, roleId: ownerRole.id, isActive: true },
    });
    await app.prisma.storeRoleAssignment.create({
      data: {
        organizationId: org.id,
        storeId: storeA.id,
        adminId: mgrCaller.id,
        roleId: mgrRole.id,
        isPrimary: true,
        isActive: true,
      },
    });

    const login = async (email: string, password: string) =>
      app.inject({ method: "POST", url: "/admin/auth/login", payload: { email, password } });

    const ownerTok = (await login(ownerCaller.email, BASE_PASS)).json().data.accessToken as string;
    const mgrTok = (await login(mgrCaller.email, BASE_PASS)).json().data.accessToken as string;

    // 1. Legacy unlinked Admin with >72-byte password hash (cannot log in directly)
    const legacyLongPass = "L".repeat(80);
    const legacyHash = await bcrypt.hash(legacyLongPass, 10);
    const legacyAdmin = await app.prisma.admin.create({
      data: {
        organizationId: org.id,
        email: `legacy.long.${Date.now()}@freshmarterp.in`,
        phone: `+9199300${Math.floor(10000 + Math.random() * 89999)}`,
        name: "Legacy Long Password Account",
        password: legacyHash,
        isActive: true,
      },
    });
    legacyAdminId = legacyAdmin.id;
    await app.prisma.storeRoleAssignment.create({
      data: {
        organizationId: org.id,
        storeId: storeB.id,
        adminId: legacyAdmin.id,
        roleId: mgrRole.id,
        isPrimary: true,
        isActive: true,
      },
    });

    // Old >72-byte password is rejected by login validation
    assert.equal((await login(legacyAdmin.email, legacyLongPass)).statusCode, 400);

    // Branch manager cannot reset unlinked org accounts
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/admin/staff/accounts/reset-password/${legacyAdmin.id}`,
          headers: { authorization: `Bearer ${mgrTok}` },
          payload: { newPassword: TEMP_PASS },
        })
      ).statusCode,
      403
    );

    // Org owner resets the legacy account with a compliant temporary password (mustChangePassword=true)
    const resetLegacyRes = await app.inject({
      method: "POST",
      url: `/admin/staff/accounts/reset-password/${legacyAdmin.id}`,
      headers: { authorization: `Bearer ${ownerTok}` },
      payload: { newPassword: TEMP_PASS, mustChangePassword: true },
    });
    assert.equal(resetLegacyRes.statusCode, 200);
    assert.equal(resetLegacyRes.json().data.mustChangePassword, true);

    // Legacy user logs in with TEMP_PASS -> blocked on /admin/stores until password changed
    const legacyLogin = await login(legacyAdmin.email, TEMP_PASS);
    assert.equal(legacyLogin.statusCode, 200);
    assert.equal(legacyLogin.json().data.user.mustChangePassword, true);
    const tempTok = legacyLogin.json().data.accessToken as string;

    const blockedRes = await app.inject({
      method: "GET",
      url: "/admin/stores/read",
      headers: { authorization: `Bearer ${tempTok}` },
    });
    assert.equal(blockedRes.statusCode, 403);
    assert.equal(blockedRes.json().code, "PASSWORD_CHANGE_REQUIRED");

    // Concurrent change-password race: exactly one 200 and one 409
    const [race1, race2] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/admin/auth/change-password",
        headers: { authorization: `Bearer ${tempTok}` },
        payload: { currentPassword: TEMP_PASS, newPassword: FINAL_PASS },
      }),
      app.inject({
        method: "POST",
        url: "/admin/auth/change-password",
        headers: { authorization: `Bearer ${tempTok}` },
        payload: { currentPassword: TEMP_PASS, newPassword: `${FINAL_PASS}-alt` },
      }),
    ]);
    const codes = [race1.statusCode, race2.statusCode].sort();
    assert.deepEqual(codes, [200, 409]);

    const winner = race1.statusCode === 200 ? race1 : race2;
    const unlockedRes = await app.inject({
      method: "GET",
      url: "/admin/stores/read",
      headers: { authorization: `Bearer ${winner.json().data.accessToken}` },
    });
    assert.equal(unlockedRes.statusCode, 200);
    assert.deepEqual(unlockedRes.json().data.map((s: any) => s.code), ["FM-MOH-02"]);

    // 2. Staff-linked password reset revokes active session and respects outlet boundaries
    const empRes = await app.inject({
      method: "POST",
      url: "/admin/staff/create",
      headers: { authorization: `Bearer ${ownerTok}` },
      payload: {
        employeeCode: `FM-RST-${Date.now().toString().slice(-5)}`,
        name: "Store B Staff",
        phone: `+9199400${Math.floor(10000 + Math.random() * 89999)}`,
        primaryStoreId: storeB.id,
        storeIds: [storeB.id],
      },
    });
    assert.equal(empRes.statusCode, 201);
    staffEmpId = Number(empRes.json().data.id);

    const actRes = await app.inject({
      method: "POST",
      url: `/admin/staff/activate-account/${staffEmpId}`,
      headers: { authorization: `Bearer ${ownerTok}` },
      payload: {
        email: `staff.b.${Date.now()}@freshmarterp.in`,
        password: TEMP_PASS,
        mustChangePassword: false,
      },
    });
    assert.equal(actRes.statusCode, 201);
    staffAdminId = Number(actRes.json().data.adminId);
    await app.prisma.storeRoleAssignment.create({
      data: {
        organizationId: org.id,
        storeId: storeB.id,
        adminId: staffAdminId,
        roleId: mgrRole.id,
        isPrimary: true,
        isActive: true,
      },
    });

    const staffEmail = actRes.json().data.email as string;
    const activeStaffTok = (await login(staffEmail, TEMP_PASS)).json().data.accessToken as string;

    // Store A manager cannot reset Store B staff password (403)
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/admin/staff/reset-password/${staffEmpId}`,
          headers: { authorization: `Bearer ${mgrTok}` },
          payload: { newPassword: FINAL_PASS },
        })
      ).statusCode,
      403
    );

    // Org owner resets Store B staff password -> revokes activeStaffTok (401)
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/admin/staff/reset-password/${staffEmpId}`,
          headers: { authorization: `Bearer ${ownerTok}` },
          payload: { newPassword: FINAL_PASS, mustChangePassword: true },
        })
      ).statusCode,
      200
    );
    assert.equal(
      (
        await app.inject({
          method: "GET",
          url: "/admin/auth/me",
          headers: { authorization: `Bearer ${activeStaffTok}` },
        })
      ).statusCode,
      401
    );

    console.log("✅ Integration test src/test/integration/auth/passwordFlow.ts passed");

    // Clean up temporary caller records
    const cleanupAdmins = [ownerCaller.id, mgrCaller.id, legacyAdminId, staffAdminId].filter(
      (x): x is number => x !== null
    );
    await app.prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorAdminId: { in: cleanupAdmins } },
          { entityType: "Admin", entityId: { in: cleanupAdmins.map(String) } },
          ...(staffEmpId ? [{ entityType: "Employee", entityId: String(staffEmpId) }] : []),
        ],
      },
    });
    if (staffEmpId) {
      await app.prisma.employeeStoreAssignment.deleteMany({ where: { employeeId: staffEmpId } });
      await app.prisma.employee.deleteMany({ where: { id: staffEmpId } });
    }
    await app.prisma.storeRoleAssignment.deleteMany({ where: { adminId: { in: cleanupAdmins } } });
    await app.prisma.organizationRoleAssignment.deleteMany({
      where: { adminId: { in: cleanupAdmins } },
    });
    await app.prisma.authSession.deleteMany({ where: { adminId: { in: cleanupAdmins } } });
    await app.prisma.admin.deleteMany({ where: { id: { in: cleanupAdmins } } });
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error("❌ Auth passwordFlow integration test failed:", err);
  process.exit(1);
});
