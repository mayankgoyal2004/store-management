import { FastifyInstance, FastifyReply } from "fastify";
import loginSchema from "../../../schemas/admin/auth/auth.schema.js";
import hashUtil from "../../../utils/hashPassword.js";
import {
  createLoginSession,
  REFRESH_COOKIE_NAME,
  resolveEffectiveAuth,
} from "../../../services/auth/sessionService.js";

const FAILED_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 15;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + FAILED_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function setRefreshCookie(
  reply: FastifyReply,
  rawToken: string,
  isProduction: boolean
) {
  reply.setCookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/admin/auth",
    secure: isProduction,
    maxAge: 7 * 24 * 60 * 60,
  });
}

async function adminLoginRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      schema: {
        tags: ["Auth"],
        summary: "Sign in with email and password",
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 6 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const parsed = loginSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid credentials format",
          });
        }

        const email = parsed.data.email.toLowerCase();
        const password = parsed.data.password;
        const rateKey = `${request.ip}:${email}`;

        if (!checkLoginRateLimit(rateKey)) {
          return reply.status(429).send({
            success: false,
            message: "Too many login attempts. Please try again later.",
          });
        }

        const existingAdmin = await fastify.prisma.admin.findUnique({
          where: { email },
          include: { organization: true },
        });

        if (
          !existingAdmin ||
          !existingAdmin.isActive ||
          existingAdmin.isDeleted ||
          !existingAdmin.organization.isActive
        ) {
          recordFailedAttempt(rateKey);
          return reply.status(401).send({
            success: false,
            message: "Invalid email or password",
          });
        }

        const isMatch = await hashUtil.comparePassword(password, existingAdmin.password);
        if (!isMatch) {
          recordFailedAttempt(rateKey);
          return reply.status(401).send({
            success: false,
            message: "Invalid email or password",
          });
        }

        failedAttempts.delete(rateKey);

        const { session, rawRefreshToken, accessToken } = await createLoginSession(fastify, {
          adminId: existingAdmin.id,
          organizationId: existingAdmin.organizationId,
          tokenVersion: existingAdmin.tokenVersion,
          userAgent: request.headers["user-agent"],
          ipAddress: request.ip,
          requestId: request.id,
        });

        const resolved = await resolveEffectiveAuth(
          fastify.prisma,
          existingAdmin.id,
          session.id,
          existingAdmin.tokenVersion
        );

        if (!resolved.ok) {
          return reply.status(401).send({
            success: false,
            message: "Unable to initialize session",
          });
        }

        setRefreshCookie(reply, rawRefreshToken, fastify.config.NODE_ENV === "production");

        fastify.adminLogger.info(`Admin signed in`, {
          requestId: request.id,
          adminId: existingAdmin.id,
          organizationId: existingAdmin.organizationId,
        });

        return reply.send({
          success: true,
          message: "Login successful",
          data: {
            accessToken,
            tokenType: "Bearer",
            expiresIn: fastify.config.JWT_EXPIRATION,
            user: {
              id: String(existingAdmin.id),
              name: existingAdmin.name,
              email: existingAdmin.email,
              mustChangePassword: existingAdmin.mustChangePassword,
            },
            organization: {
              id: String(existingAdmin.organization.id),
              code: existingAdmin.organization.code,
              name: existingAdmin.organization.name,
              brandName:
                existingAdmin.organization.brandName?.trim() || existingAdmin.organization.name,
              brandLogoUrl: existingAdmin.organization.brandLogoUrl,
              tagline: existingAdmin.organization.tagline,
              phone: existingAdmin.organization.phone,
              currency: existingAdmin.organization.currency,
              timezone: existingAdmin.organization.timezone,
              businessDayCutoffMinute: existingAdmin.organization.businessDayCutoffMinute,
              receiptHeader: existingAdmin.organization.receiptHeader,
              receiptFooter: existingAdmin.organization.receiptFooter,
              printerWidth: existingAdmin.organization.printerWidth as "58mm" | "80mm",
              printCopies: existingAdmin.organization.printCopies,
              autoPrintReceipt: existingAdmin.organization.autoPrintReceipt,
            },
            isOrgWide: resolved.auth.isOrgWide,
            orgRoles: resolved.auth.orgRoles,
            orgPermissions: [...resolved.auth.orgPermissions].sort(),
            accessibleStores: resolved.auth.accessibleStores.map((s) => ({
              ...s,
              id: String(s.id),
            })),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`Login failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({
          success: false,
          message: "Server error during login.",
        });
      }
    }
  );
}

export default adminLoginRoutes;
