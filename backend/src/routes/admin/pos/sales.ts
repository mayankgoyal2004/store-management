import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Prisma } from "../../../../generated/prisma/client.js";
import {
  createSaleSchema,
  posSaleListQuerySchema,
  validateCouponSchema,
} from "../../../schemas/admin/pos/pos.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";
import {
  PosServiceError,
  createPosSale,
  serializeSale,
  validateCouponPreview,
} from "../../../services/pos/posService.js";

function handlePosError(fastify: FastifyInstance, request: FastifyRequest, reply: FastifyReply, err: any) {
  if (err instanceof PosServiceError) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  if (err?.statusCode && err?.code) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  fastify.adminLogger.error(`POS sales route error: ${err?.message}`, { requestId: request.id });
  return reply.status(500).send({ success: false, message: "Server error processing POS sale" });
}

function getIdempotencyKey(request: FastifyRequest): string | null {
  const raw = request.headers["idempotency-key"];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === "string" && val.trim().length >= 8 ? val.trim() : null;
}

function parsePositiveBigIntId(raw: unknown): bigint | null {
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const v = BigInt(raw.trim());
    return v > 0n ? v : null;
  }
  if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return BigInt(raw);
  return null;
}

async function posSalesRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SALE", "READ")],
      schema: { tags: ["POS", "Sales"], summary: "List POS sales invoices scoped by authorized outlets" },
    },
    async (request, reply) => {
      const parsed = posSaleListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const auth = request.auth!;
      const { storeId, registerId, registerSessionId, module, status, search, page, limit } = parsed.data;
      const allowedStoreIds = auth.authorizedStoreIdsFor("SALE", "READ").filter((id): id is number => id !== null);

      if (storeId !== undefined && !allowedStoreIds.includes(storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const andFilters: Prisma.SaleWhereInput[] = [];
      if (module === "GROCERY") {
        andFilters.push({ serviceMode: null, salesChannel: "COUNTER" });
      } else if (module === "CAFE") {
        andFilters.push({
          OR: [{ serviceMode: { not: null } }, { salesChannel: { in: ["SWIGGY", "ZOMATO"] } }],
        });
      }
      if (search) {
        andFilters.push({
          OR: [
            { documentNo: { contains: search, mode: "insensitive" } },
            { cashierNameSnapshot: { contains: search, mode: "insensitive" } },
            { customer: { name: { contains: search, mode: "insensitive" } } },
            { customer: { phone: { contains: search, mode: "insensitive" } } },
          ],
        });
      }

      const where: Prisma.SaleWhereInput = {
        organizationId: auth.organizationId,
        storeId: storeId !== undefined ? storeId : { in: allowedStoreIds },
        ...(registerId !== undefined ? { registerId } : {}),
        ...(registerSessionId !== undefined ? { registerSessionId } : {}),
        ...(status !== "ALL" ? { status } : {}),
        ...(andFilters.length ? { AND: andFilters } : {}),
      };

      const [total, items] = await Promise.all([
        fastify.prisma.sale.count({ where }),
        fastify.prisma.sale.findMany({
          where,
          include: {
            store: { select: { id: true, code: true, name: true, city: true } },
            session: { include: { register: { select: { id: true, code: true, name: true } } } },
            customer: { select: { id: true, code: true, name: true, phone: true } },
            items: { orderBy: { id: "asc" } },
            payments: { orderBy: { id: "asc" } },
          },
          orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        data: items.map(serializeSale),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/read/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SALE", "READ")],
      schema: { tags: ["POS", "Sales"], summary: "Get POS sale receipt detail" },
    },
    async (request, reply) => {
      const id = parsePositiveBigIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid sale ID" });

      const auth = request.auth!;
      const sale = await fastify.prisma.sale.findFirst({
        where: { id, organizationId: auth.organizationId },
        include: {
          store: { select: { id: true, code: true, name: true, city: true } },
          session: { include: { register: { select: { id: true, code: true, name: true } } } },
          customer: { select: { id: true, code: true, name: true, phone: true } },
          items: { orderBy: { id: "asc" } },
          payments: { orderBy: { id: "asc" } },
        },
      });
      if (!sale) return reply.status(404).send({ success: false, message: "Sale not found" });

      if (!auth.hasPermission("SALE", "READ", sale.storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }
      return reply.send({ success: true, data: serializeSale(sale) });
    }
  );

  fastify.get(
    "/export",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SALE", "EXPORT")],
      schema: { tags: ["POS", "Sales"], summary: "Export POS sales CSV" },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const storeIdParam = (request.query as { storeId?: unknown }).storeId;
      const storeId = storeIdParam !== undefined ? parsePositiveIntId(storeIdParam) ?? undefined : undefined;
      const allowedStoreIds = auth.authorizedStoreIdsFor("SALE", "EXPORT").filter((id): id is number => id !== null);

      if (storeId !== undefined && !allowedStoreIds.includes(storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const rows = await fastify.prisma.sale.findMany({
        where: {
          organizationId: auth.organizationId,
          storeId: storeId !== undefined ? storeId : { in: allowedStoreIds },
        },
        include: {
          store: { select: { code: true, name: true } },
          customer: { select: { name: true } },
          payments: true,
        },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: 1000,
      });

      const header = "InvoiceNo,OccurredAt,BusinessDate,Store,Customer,Status,Subtotal,Discount,Tax,GrandTotal,PaymentMethods\n";
      const csvRows = rows.map((s) => {
        const methods = s.payments.map((p) => p.method).join("+");
        const cust = (s.customer?.name || "Walk-in Customer").replace(/"/g, '""');
        return `"${s.documentNo}","${s.occurredAt.toISOString()}","${s.businessDate.toISOString().slice(0, 10)}","${s.store.code}","${cust}","${s.status}",${s.subtotal},${s.invoiceDiscount},${s.taxTotal},${s.grandTotal},"${methods}"`;
      });

      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="freshmart-sales.csv"');
      return reply.send(header + csvRows.join("\n"));
    }
  );

  fastify.post(
    "/validate-coupon/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("SALE", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS", "Sales"], summary: "Validate and preview coupon discount for a POS cart" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const parsed = validateCouponSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid coupon preview payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const data = await validateCouponPreview(fastify.prisma, {
          organizationId: request.auth!.organizationId,
          storeId,
          couponCode: parsed.data.couponCode,
          items: parsed.data.items,
        });
        return reply.send({ success: true, data });
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/create/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("SALE", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS", "Sales"], summary: "Complete POS checkout with FEFO stock deduction & invoice numbering" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({ success: false, message: "Idempotency-Key header is required" });
        }
        const parsed = createSaleSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid checkout payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const result = await createPosSale(fastify.prisma, request, {
          storeId,
          registerSessionId: parsed.data.registerSessionId,
          customerId: parsed.data.customerId,
          couponCode: parsed.data.couponCode,
          invoiceDiscount: parsed.data.invoiceDiscount,
          items: parsed.data.items,
          payments: parsed.data.payments,
          idempotencyKey,
        });
        return reply.status(result.statusCode).send(result.body);
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );
}

export default posSalesRoutes;
