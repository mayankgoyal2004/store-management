import crypto from "crypto";
import { FastifyInstance, FastifyRequest } from "fastify";
import {
  Action,
  PrismaClient,
  Resource,
} from "../../../generated/prisma/client.js";
import {
  AccessibleStoreSummary,
  AuthRoleSummary,
  RequestAuthContext,
} from "../../plugins/fastify-auth.d.js";
import hashUtil from "../../utils/hashPassword.js";
import { recordAudit } from "../../utils/audit.js";

export const REFRESH_COOKIE_NAME = "fm_refresh_token";
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

function permKey(resource: Resource, action: Action): string {
  return `${resource}:${action}`;
}

export async function resolveEffectiveAuth(
  prisma: PrismaClient,
  adminId: number,
  sessionId: string,
  expectedTokenVersion?: string,
): Promise<
  { ok: true; auth: RequestAuthContext } | { ok: false; reason: string }
> {
  const session = await prisma.authSession.findUnique({
    where: { id: sessionId },
    include: {
      admin: {
        include: {
          orgRoleAssignments: {
            where: { isActive: true },
            include: {
              role: {
                include: {
                  permissions: {
                    where: { effect: "ALLOW" },
                    include: { permission: true },
                  },
                },
              },
            },
          },
          storeRoleAssignments: {
            where: { isActive: true },
            include: {
              store: true,
              role: {
                include: {
                  permissions: {
                    where: { effect: "ALLOW" },
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session) return { ok: false, reason: "SESSION_NOT_FOUND" };
  if (session.revokedAt) return { ok: false, reason: "SESSION_REVOKED" };
  if (session.expiresAt <= new Date())
    return { ok: false, reason: "SESSION_EXPIRED" };

  const admin = session.admin;
  if (!admin || admin.id !== adminId || !admin.isActive || admin.isDeleted) {
    return { ok: false, reason: "ADMIN_INACTIVE" };
  }
  if (expectedTokenVersion && admin.tokenVersion !== expectedTokenVersion) {
    return { ok: false, reason: "TOKEN_VERSION_MISMATCH" };
  }

  const orgRoles: AuthRoleSummary[] = [];
  const orgPermissions = new Set<string>();

  for (const grant of admin.orgRoleAssignments) {
    if (
      !grant.role.isActive ||
      grant.role.isDeleted ||
      grant.role.scope !== "ORGANIZATION"
    ) {
      continue;
    }
    orgRoles.push({
      roleId: grant.role.id,
      roleType: grant.role.roleType,
      roleName: grant.role.name,
      scope: "ORGANIZATION",
    });
    for (const rp of grant.role.permissions) {
      orgPermissions.add(permKey(rp.permission.resource, rp.permission.action));
    }
  }

  const hasSuperAdminRole = orgRoles.some((r) => r.roleType === "SUPER_ADMIN");
  if (hasSuperAdminRole) {
    const allPerms = await prisma.permission.findMany({
      select: { resource: true, action: true },
    });
    for (const p of allPerms) {
      orgPermissions.add(permKey(p.resource, p.action));
    }
  }

  const isOrgWide = orgRoles.length > 0;
  const storePermissions = new Map<number, Set<string>>();
  const storeMap = new Map<number, AccessibleStoreSummary>();

  if (isOrgWide) {
    const activeOrgStores = await prisma.store.findMany({
      where: {
        organizationId: admin.organizationId,
        isActive: true,
        archivedAt: null,
      },
      orderBy: { id: "asc" },
    });
    const orgPermList = [...orgPermissions].sort();
    for (const st of activeOrgStores) {
      storeMap.set(st.id, {
        id: st.id,
        code: st.code,
        name: st.name,
        city: st.city,
        timezone: st.timezone,
        groceryEnabled: st.groceryEnabled,
        cafeEnabled: st.cafeEnabled,
        isPrimary: false,
        roles: [...orgRoles],
        permissions: orgPermList,
      });
    }
  }

  for (const grant of admin.storeRoleAssignments) {
    if (
      !grant.store.isActive ||
      grant.store.archivedAt ||
      !grant.role.isActive ||
      grant.role.isDeleted ||
      grant.role.scope !== "STORE"
    ) {
      continue;
    }

    const permSet = storePermissions.get(grant.storeId) ?? new Set<string>();
    for (const rp of grant.role.permissions) {
      permSet.add(permKey(rp.permission.resource, rp.permission.action));
    }
    storePermissions.set(grant.storeId, permSet);

    const roleSummary: AuthRoleSummary = {
      roleId: grant.role.id,
      roleType: grant.role.roleType,
      roleName: grant.role.name,
      scope: "STORE",
    };

    const existing = storeMap.get(grant.storeId);
    if (existing) {
      if (!existing.roles.some((r) => r.roleId === roleSummary.roleId)) {
        existing.roles.push(roleSummary);
      }
      if (grant.isPrimary) existing.isPrimary = true;
      existing.permissions = [
        ...new Set([...existing.permissions, ...permSet]),
      ].sort();
    } else {
      storeMap.set(grant.storeId, {
        id: grant.store.id,
        code: grant.store.code,
        name: grant.store.name,
        city: grant.store.city,
        timezone: grant.store.timezone,
        groceryEnabled: grant.store.groceryEnabled,
        cafeEnabled: grant.store.cafeEnabled,
        isPrimary: grant.isPrimary,
        roles: [roleSummary],
        permissions: [...permSet].sort(),
      });
    }
  }

  const accessibleStores = [...storeMap.values()].sort((a, b) => a.id - b.id);

  const hasPermission = (
    resource: Resource,
    action: Action,
    storeId?: number | null,
  ): boolean => {
    const key = permKey(resource, action);
    if (orgPermissions.has(key)) return true;
    if (storeId != null) {
      return storePermissions.get(storeId)?.has(key) ?? false;
    }
    for (const perms of storePermissions.values()) {
      if (perms.has(key)) return true;
    }
    return false;
  };

  const authorizedStoreIdsFor = (
    resource: Resource,
    action: Action,
  ): number[] => {
    const key = permKey(resource, action);
    if (orgPermissions.has(key)) {
      return accessibleStores.map((s) => s.id);
    }
    const ids: number[] = [];
    for (const [sid, perms] of storePermissions.entries()) {
      if (perms.has(key)) ids.push(sid);
    }
    return ids.sort((a, b) => a - b);
  };

  return {
    ok: true,
    auth: {
      sessionId: session.id,
      adminId: admin.id,
      organizationId: admin.organizationId,
      email: admin.email,
      name: admin.name,
      mustChangePassword: admin.mustChangePassword,
      isOrgWide,
      orgRoles,
      orgPermissions,
      storePermissions,
      accessibleStores,
      hasPermission,
      authorizedStoreIdsFor,
    },
  };
}

export async function createLoginSession(
  fastify: FastifyInstance,
  params: {
    adminId: number;
    organizationId: number;
    tokenVersion: string;
    userAgent?: string;
    ipAddress?: string;
    requestId: string;
  },
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TTL_MS);
  const rawRefreshToken = generateRawRefreshToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);

  const session = await fastify.prisma.$transaction(async (tx) => {
    const created = await tx.authSession.create({
      data: {
        organizationId: params.organizationId,
        adminId: params.adminId,
        userAgent: params.userAgent?.slice(0, 255),
        ipAddress: params.ipAddress,
        expiresAt,
      },
    });

    await tx.authRefreshToken.create({
      data: {
        sessionId: created.id,
        tokenHash,
        expiresAt,
      },
    });

    await tx.admin.update({
      where: { id: params.adminId },
      data: { lastLoginAt: now },
    });

    await tx.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorAdminId: params.adminId,
        actorRole: "AUTHENTICATED",
        resource: "AUTH",
        action: "LOGIN",
        entityType: "AuthSession",
        entityId: created.id,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        summary: "User signed in",
      },
    });

    return created;
  });

  const accessToken = fastify.jwt.sign(
    {
      sid: session.id,
      sub: params.adminId,
      orgId: params.organizationId,
      tv: params.tokenVersion,
    },
    { expiresIn: fastify.config.JWT_EXPIRATION },
  );

  return { session, rawRefreshToken, accessToken };
}

export async function rotateRefreshSession(
  fastify: FastifyInstance,
  params: {
    rawRefreshToken: string;
    ipAddress?: string;
    requestId: string;
  },
): Promise<
  | {
      ok: true;
      accessToken: string;
      rawRefreshToken: string;
      sessionId: string;
      adminId: number;
    }
  | { ok: false; reason: string }
> {
  const tokenHash = hashRefreshToken(params.rawRefreshToken);
  const tokenRecord = await fastify.prisma.authRefreshToken.findUnique({
    where: { tokenHash },
    include: {
      session: {
        include: { admin: true },
      },
    },
  });

  if (!tokenRecord) {
    return { ok: false, reason: "INVALID_REFRESH_TOKEN" };
  }

  const { session } = tokenRecord;
  const { admin } = session;
  const now = new Date();

  if (tokenRecord.consumedAt) {
    await fastify.prisma.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokeReason: "TOKEN_REUSE" },
      });
      await tx.auditLog.create({
        data: {
          organizationId: session.organizationId,
          actorAdminId: admin.id,
          actorRole: "AUTHENTICATED",
          resource: "AUTH",
          action: "TOKEN_REUSE_DETECTED",
          entityType: "AuthSession",
          entityId: session.id,
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          summary: "Revoked session after consumed refresh token reuse",
        },
      });
    });
    return { ok: false, reason: "TOKEN_REUSE" };
  }

  if (
    session.revokedAt ||
    session.expiresAt <= now ||
    tokenRecord.expiresAt <= now
  ) {
    return { ok: false, reason: "SESSION_EXPIRED_OR_REVOKED" };
  }

  if (!admin.isActive || admin.isDeleted) {
    await fastify.prisma.authSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now, revokeReason: "ADMIN_DISABLED" },
    });
    return { ok: false, reason: "ADMIN_DISABLED" };
  }

  const nextRawRefreshToken = generateRawRefreshToken();
  const nextTokenHash = hashRefreshToken(nextRawRefreshToken);
  const nextExpiresAt = new Date(
    Math.min(session.expiresAt.getTime(), now.getTime() + REFRESH_TTL_MS),
  );

  const rotated = await fastify.prisma.$transaction(async (tx) => {
    const claimed = await tx.authRefreshToken.updateMany({
      where: { id: tokenRecord.id, consumedAt: null },
      data: { consumedAt: now },
    });

    if (claimed.count === 0) {
      await tx.authSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokeReason: "TOKEN_REUSE" },
      });
      return false;
    }

    await tx.authRefreshToken.create({
      data: {
        sessionId: session.id,
        tokenHash: nextTokenHash,
        expiresAt: nextExpiresAt,
      },
    });

    await tx.authSession.update({
      where: { id: session.id },
      data: { lastUsedAt: now },
    });

    return true;
  });

  if (!rotated) {
    return { ok: false, reason: "CONCURRENT_REFRESH_CONFLICT" };
  }

  const accessToken = fastify.jwt.sign(
    {
      sid: session.id,
      sub: admin.id,
      orgId: admin.organizationId,
      tv: admin.tokenVersion,
    },
    { expiresIn: fastify.config.JWT_EXPIRATION },
  );

  return {
    ok: true,
    accessToken,
    rawRefreshToken: nextRawRefreshToken,
    sessionId: session.id,
    adminId: admin.id,
  };
}

export async function performAdminPasswordReset(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    targetAdminId: number;
    newPassword: string;
    mustChangePassword: boolean;
    storeId?: number | null;
    summary: string;
  }
) {
  const passwordHash = await hashUtil.hashPassword(params.newPassword);
  const nextTokenVersion = crypto.randomUUID();
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.admin.update({
      where: { id: params.targetAdminId },
      data: {
        password: passwordHash,
        mustChangePassword: params.mustChangePassword,
        tokenVersion: nextTokenVersion,
      },
    });

    await tx.authSession.updateMany({
      where: { adminId: params.targetAdminId, revokedAt: null },
      data: { revokedAt: now, revokeReason: "ADMIN_PASSWORD_RESET" },
    });

    await recordAudit(tx, request, {
      storeId: params.storeId ?? null,
      resource: "ADMIN",
      action: "RESET_PASSWORD",
      entityType: "Admin",
      entityId: params.targetAdminId,
      summary: params.summary,
    });
  });
}
