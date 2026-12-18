import { FastifyInstance } from "fastify";
import { dashboardReportQuerySchema } from "../../../schemas/admin/reports/reports.schema.js";

function toNum(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

async function adminReportReadRouteGroup(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("REPORT", "READ")],
      schema: {
        tags: ["Report"],
        description: "Get summary report status",
      },
    },
    async (request, reply) => {
      try {
        return reply.send({
          success: true,
          message: "Report data fetched",
          data: {
            organizationId: request.auth!.organizationId,
            accessibleStoreCount: request.auth!.accessibleStores.length,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`Report API failed: ${error?.message}`);
        return reply.status(500).send({
          success: false,
          message: "Server error while fetching report.",
        });
      }
    }
  );

  fastify.get(
    "/dashboard",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("REPORT", "READ")],
      schema: {
        tags: ["Report"],
        summary: "Get executive dashboard KPIs, charts, and operational alerts",
      },
    },
    async (request, reply) => {
      try {
        const auth = request.auth!;
        const parsed = dashboardReportQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const { storeId, rangeDays } = parsed.data;
        if (storeId !== undefined && !auth.hasPermission("REPORT", "READ", storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }

        const allowedStoreIds = auth
          .authorizedStoreIdsFor("REPORT", "READ")
          .filter((id): id is number => id !== null);
        const targetStoreIds = storeId !== undefined ? [storeId] : allowedStoreIds;

        if (targetStoreIds.length === 0) {
          return reply.send({
            success: true,
            message: "Dashboard summary fetched",
            data: {
              rangeDays,
              kpis: {
                todayRevenue: 0,
                totalSales: 0,
                invoiceCount: 0,
                grossProfit: 0,
                totalReturns: 0,
                inventoryValuation: 0,
                totalProducts: 0,
                lowStockCount: 0,
                expiringCount: 0,
                activeStores: 0,
                activeEmployees: 0,
              },
              trend: [],
              paymentMix: [],
              storePerformance: [],
              categorySales: [],
              topProducts: [],
              recentTransactions: [],
              lowStockAlerts: [],
            },
          });
        }

        const now = new Date();
        const cutoff = new Date(now.getTime() - rangeDays * 86_400_000);
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);
        const expiryCutoff = new Date(now.getTime() + 30 * 86_400_000);

        const [
          stores,
          salesInRange,
          returnsInRange,
          balances,
          totalProducts,
          expiringCount,
          activeEmployees,
          recentSales,
        ] = await Promise.all([
          fastify.prisma.store.findMany({
            where: {
              organizationId: auth.organizationId,
              id: { in: targetStoreIds },
              isActive: true,
              archivedAt: null,
            },
            select: { id: true, code: true, name: true, city: true },
            orderBy: { name: "asc" },
          }),
          fastify.prisma.sale.findMany({
            where: {
              organizationId: auth.organizationId,
              storeId: { in: targetStoreIds },
              status: "COMPLETED",
              occurredAt: { gte: cutoff },
            },
            select: {
              id: true,
              storeId: true,
              grandTotal: true,
              occurredAt: true,
              payments: { select: { method: true, amount: true } },
              items: {
                select: {
                  productId: true,
                  nameSnapshot: true,
                  skuSnapshot: true,
                  quantity: true,
                  lineTotal: true,
                  product: {
                    select: {
                      category: { select: { name: true } },
                    },
                  },
                  allocations: {
                    select: { allocatedQty: true, unitCost: true },
                  },
                },
              },
            },
          }),
          fastify.prisma.salesReturn.findMany({
            where: {
              organizationId: auth.organizationId,
              storeId: { in: targetStoreIds },
              status: "COMPLETED",
              occurredAt: { gte: cutoff },
            },
            select: { storeId: true, totalRefundAmount: true },
          }),
          fastify.prisma.stockBalance.findMany({
            where: {
              organizationId: auth.organizationId,
              storeId: { in: targetStoreIds },
              product: { isActive: true, archivedAt: null },
            },
            select: {
              storeId: true,
              productId: true,
              onHandQty: true,
              reservedQty: true,
              averageCost: true,
              store: { select: { code: true, name: true, city: true } },
              product: {
                select: {
                  name: true,
                  sku: true,
                  baseUnit: true,
                  minStockLevel: true,
                },
              },
            },
          }),
          fastify.prisma.product.count({
            where: {
              organizationId: auth.organizationId,
              isActive: true,
              archivedAt: null,
            },
          }),
          fastify.prisma.stockBatch.count({
            where: {
              organizationId: auth.organizationId,
              storeId: { in: targetStoreIds },
              status: "ACTIVE",
              remainingQty: { gt: 0 },
              expiryDate: { not: null, lte: expiryCutoff },
            },
          }),
          storeId !== undefined
            ? fastify.prisma.employeeStoreAssignment.count({
                where: {
                  organizationId: auth.organizationId,
                  storeId,
                  isActive: true,
                  employee: { isActive: true, archivedAt: null },
                },
              })
            : fastify.prisma.employee.count({
                where: {
                  organizationId: auth.organizationId,
                  isActive: true,
                  archivedAt: null,
                },
              }),
          fastify.prisma.sale.findMany({
            where: {
              organizationId: auth.organizationId,
              storeId: { in: targetStoreIds },
              status: "COMPLETED",
            },
            orderBy: { occurredAt: "desc" },
            take: 6,
            select: {
              id: true,
              documentNo: true,
              grandTotal: true,
              occurredAt: true,
              store: { select: { name: true, city: true } },
              customer: { select: { name: true } },
              payments: { select: { method: true }, take: 2 },
            },
          }),
        ]);

        let todayRevenue = 0;
        let totalSales = 0;
        let totalCogs = 0;
        const paymentTotals: Record<string, number> = {};
        const storeRevenueTotals: Record<number, number> = {};
        const storeReturnTotals: Record<number, number> = {};
        const categoryTotals: Record<string, number> = {};
        const productTotals: Record<
          number,
          { productId: string; name: string; sku: string; qty: number; rev: number }
        > = {};
        const dailyTotals: Record<string, { revenue: number; invoices: number }> = {};

        for (const s of salesInRange) {
          const grand = toNum(s.grandTotal);
          totalSales += grand;
          if (s.occurredAt >= startOfToday) {
            todayRevenue += grand;
          }
          storeRevenueTotals[s.storeId] = (storeRevenueTotals[s.storeId] || 0) + grand;

          const dayKey = s.occurredAt.toISOString().slice(0, 10);
          if (!dailyTotals[dayKey]) dailyTotals[dayKey] = { revenue: 0, invoices: 0 };
          dailyTotals[dayKey].revenue += grand;
          dailyTotals[dayKey].invoices += 1;

          for (const p of s.payments) {
            paymentTotals[p.method] = (paymentTotals[p.method] || 0) + toNum(p.amount);
          }

          for (const it of s.items) {
            const qty = toNum(it.quantity);
            const rev = toNum(it.lineTotal);
            for (const alloc of it.allocations) {
              totalCogs += toNum(alloc.allocatedQty) * toNum(alloc.unitCost);
            }

            const catName = (it.product?.category?.name || "Other").split("&")[0].trim();
            categoryTotals[catName] = (categoryTotals[catName] || 0) + rev;

            if (!productTotals[it.productId]) {
              productTotals[it.productId] = {
                productId: String(it.productId),
                name: it.nameSnapshot,
                sku: it.skuSnapshot,
                qty: 0,
                rev: 0,
              };
            }
            productTotals[it.productId].qty += qty;
            productTotals[it.productId].rev += rev;
          }
        }

        let totalReturns = 0;
        for (const ret of returnsInRange) {
          const amt = toNum(ret.totalRefundAmount);
          totalReturns += amt;
          storeReturnTotals[ret.storeId] = (storeReturnTotals[ret.storeId] || 0) + amt;
        }

        const trendDays = Math.min(rangeDays, 14);
        const trend: Array<{ date: string; day: string; revenue: number; invoices: number }> = [];
        for (let i = trendDays - 1; i >= 0; i--) {
          const d = new Date(now);
          d.setDate(d.getDate() - i);
          const key = d.toISOString().slice(0, 10);
          const entry = dailyTotals[key] || { revenue: 0, invoices: 0 };
          trend.push({
            date: key,
            day: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
            revenue: Math.round(entry.revenue * 100) / 100,
            invoices: entry.invoices,
          });
        }

        let inventoryValuation = 0;
        let lowStockCount = 0;
        const lowAlerts: Array<{
          productId: string;
          productName: string;
          sku: string;
          storeCode: string;
          storeName: string;
          qty: number;
          min: number;
          unit: string;
        }> = [];

        for (const b of balances) {
          const onHand = toNum(b.onHandQty);
          const sellable = Math.max(0, onHand - toNum(b.reservedQty));
          const min = toNum(b.product.minStockLevel);
          inventoryValuation += onHand * toNum(b.averageCost);
          if (sellable <= min) {
            lowStockCount += 1;
            lowAlerts.push({
              productId: String(b.productId),
              productName: b.product.name,
              sku: b.product.sku,
              storeCode: b.store.code,
              storeName: b.store.city || b.store.name,
              qty: sellable,
              min,
              unit: b.product.baseUnit,
            });
          }
        }
        lowAlerts.sort((a, b) => a.qty - b.qty);

        const paymentMix = Object.entries(paymentTotals).map(([name, value]) => ({
          name,
          value: Math.round(value * 100) / 100,
        }));

        const storePerformance = stores.map((st) => ({
          storeId: String(st.id),
          code: st.code,
          name: st.city || st.name,
          revenue: Math.round((storeRevenueTotals[st.id] || 0) * 100) / 100,
          returns: Math.round((storeReturnTotals[st.id] || 0) * 100) / 100,
        }));

        const categorySales = Object.entries(categoryTotals)
          .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 6);

        const topProducts = Object.values(productTotals)
          .sort((a, b) => b.rev - a.rev)
          .slice(0, 6)
          .map((tp) => ({ ...tp, rev: Math.round(tp.rev * 100) / 100 }));

        const recentTransactions = recentSales.map((s) => ({
          id: s.id.toString(),
          documentNo: s.documentNo,
          storeName: s.store.city || s.store.name,
          customerName: s.customer?.name || "Walk-in Customer",
          grandTotal: toNum(s.grandTotal),
          paymentMethod:
            s.payments.length > 1 ? "SPLIT" : s.payments[0]?.method || "CASH",
          completedAt: s.occurredAt.toISOString(),
        }));

        return reply.send({
          success: true,
          message: "Dashboard summary fetched",
          data: {
            rangeDays,
            kpis: {
              todayRevenue: Math.round(todayRevenue * 100) / 100,
              totalSales: Math.round(totalSales * 100) / 100,
              invoiceCount: salesInRange.length,
              grossProfit: Math.round((totalSales - totalCogs) * 100) / 100,
              totalReturns: Math.round(totalReturns * 100) / 100,
              inventoryValuation: Math.round(inventoryValuation * 100) / 100,
              totalProducts,
              lowStockCount,
              expiringCount,
              activeStores: stores.length,
              activeEmployees,
            },
            trend,
            paymentMix,
            storePerformance,
            categorySales,
            topProducts,
            recentTransactions,
            lowStockAlerts: lowAlerts.slice(0, 7),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`Dashboard report API failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while fetching dashboard summary.",
        });
      }
    }
  );
}

export default adminReportReadRouteGroup;
