import crypto from "crypto";
import { PrismaClient, RoleType } from "../../../generated/prisma/client.js";
import hashUtil from "../../../src/utils/hashPassword.js";

export async function seedBootstrapAdmin(
  prisma: PrismaClient,
  ctx: { organizationId: number; roleMap: Map<RoleType, number> }
) {
  const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!bootstrapEmail || !bootstrapPassword) {
    throw new Error(
      "BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set when running with --bootstrap-admin."
    );
  }

  if (bootstrapPassword.length < 6) {
    throw new Error("BOOTSTRAP_ADMIN_PASSWORD must be at least 6 characters.");
  }

  const bootstrapName = (process.env.BOOTSTRAP_ADMIN_NAME || "FreshMart Super Admin").trim();
  const bootstrapPhone = (process.env.BOOTSTRAP_ADMIN_PHONE || "+919800000001").trim();
  const superAdminRoleId = ctx.roleMap.get("SUPER_ADMIN")!;

  const existingByContact = await prisma.admin.findFirst({
    where: {
      OR: [{ email: bootstrapEmail }, { phone: bootstrapPhone }],
    },
    select: { id: true, email: true },
  });

  if (existingByContact) {
    console.log(
      `ℹ️  Bootstrap admin already exists (${existingByContact.email}); skipped (create-only).`
    );
    return null;
  }

  const existingSuperAdminGrant = await prisma.organizationRoleAssignment.findFirst({
    where: {
      organizationId: ctx.organizationId,
      roleId: superAdminRoleId,
    },
    select: { adminId: true },
  });

  if (existingSuperAdminGrant) {
    console.log(
      `ℹ️  Bootstrap Super Admin already provisioned for organization ${ctx.organizationId}; skipped (create-only).`
    );
    return null;
  }

  const passwordHash = await hashUtil.hashPassword(bootstrapPassword);

  const created = await prisma.$transaction(async (tx) => {
    const admin = await tx.admin.create({
      data: {
        organizationId: ctx.organizationId,
        email: bootstrapEmail,
        phone: bootstrapPhone,
        name: bootstrapName,
        password: passwordHash,
        isActive: true,
        isDeleted: false,
        isVerified: true,
        mustChangePassword: false,
        tokenVersion: crypto.randomUUID(),
      },
    });

    await tx.organizationRoleAssignment.create({
      data: {
        organizationId: ctx.organizationId,
        adminId: admin.id,
        roleId: superAdminRoleId,
        isActive: true,
      },
    });

    return admin;
  });

  console.log(`✅ Bootstrap Super Admin created: ${bootstrapEmail}`);
  return created;
}
