import { FastifyInstance } from "fastify";
import {
  createShiftSchema,
  updateShiftSchema,
} from "../../../schemas/admin/staff/staff.schema.js";
import { parsePositiveIntId, recordAudit } from "../../../utils/audit.js";

async function staffShiftsRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/create",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("SHIFT", "CREATE", (req) =>
          parsePositiveIntId((req.body as { storeId?: unknown } | undefined)?.storeId)
        ),
      ],
      schema: {
        tags: ["Staff", "Shifts"],
        summary: "Schedule a staff shift at an authorized outlet",
      },
    },
    async (request, reply) => {
      try {
        const parsed = createShiftSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid shift payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;
        const startsAt = new Date(input.startsAt);
        const endsAt = new Date(input.endsAt);

        if (endsAt <= startsAt) {
          return reply.status(400).send({
            success: false,
            message: "Shift endsAt must be after startsAt",
          });
        }

        const [store, placement] = await Promise.all([
          fastify.prisma.store.findFirst({
            where: { id: input.storeId, organizationId: auth.organizationId, isActive: true },
          }),
          fastify.prisma.employeeStoreAssignment.findFirst({
            where: {
              organizationId: auth.organizationId,
              storeId: input.storeId,
              employeeId: input.employeeId,
              isActive: true,
              employee: { isActive: true },
            },
          }),
        ]);

        if (!store) {
          return reply.status(404).send({ success: false, message: "Active outlet not found" });
        }
        if (!placement) {
          return reply.status(400).send({
            success: false,
            message: "Staff member must have an active placement at this outlet to schedule a shift",
          });
        }

        if (input.shiftTemplateId) {
          const tpl = await fastify.prisma.shiftTemplate.findFirst({
            where: { id: input.shiftTemplateId, organizationId: auth.organizationId, isActive: true },
          });
          if (!tpl) {
            return reply.status(400).send({ success: false, message: "Shift template not found" });
          }
        }

        const created = await fastify.prisma.$transaction(async (tx) => {
          const shift = await tx.staffShift.create({
            data: {
              organizationId: auth.organizationId,
              storeId: input.storeId,
              employeeId: input.employeeId,
              shiftTemplateId: input.shiftTemplateId ?? null,
              businessDate: new Date(`${input.businessDate}T00:00:00.000Z`),
              startsAt,
              endsAt,
              notes: input.notes ?? null,
            },
          });

          await recordAudit(tx, request, {
            storeId: shift.storeId,
            resource: "SHIFT",
            action: "CREATE",
            entityType: "StaffShift",
            entityId: shift.id,
            summary: `Scheduled shift for employee ${shift.employeeId} at store ${store.code}`,
          });

          return shift;
        });

        return reply.status(201).send({
          success: true,
          message: "Shift scheduled",
          data: {
            id: String(created.id),
            storeId: String(created.storeId),
            employeeId: String(created.employeeId),
            businessDate: created.businessDate.toISOString().slice(0, 10),
            startsAt: created.startsAt.toISOString(),
            endsAt: created.endsAt.toISOString(),
            status: created.status,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/staff/shifts/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while scheduling shift." });
      }
    }
  );

  fastify.patch(
    "/update/:shiftId",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SHIFT", "UPDATE")],
      schema: {
        tags: ["Staff", "Shifts"],
        summary: "Update a scheduled shift",
      },
    },
    async (request, reply) => {
      try {
        const shiftId = parsePositiveIntId((request.params as { shiftId?: unknown }).shiftId);
        if (!shiftId) {
          return reply.status(400).send({ success: false, message: "Invalid shift ID" });
        }

        const bodyParsed = updateShiftSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty shift update payload" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.staffShift.findFirst({
          where: { id: shiftId, organizationId: auth.organizationId },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Shift not found" });
        }

        if (!auth.hasPermission("SHIFT", "UPDATE", existing.storeId)) {
          return reply.status(403).send({
            success: false,
            message: "Access denied for shifts at this outlet",
          });
        }

        const patch = bodyParsed.data;
        const nextStarts = patch.startsAt ? new Date(patch.startsAt) : existing.startsAt;
        const nextEnds = patch.endsAt ? new Date(patch.endsAt) : existing.endsAt;
        if (nextEnds <= nextStarts) {
          return reply.status(400).send({
            success: false,
            message: "Shift endsAt must be after startsAt",
          });
        }

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const shift = await tx.staffShift.update({
            where: { id: existing.id },
            data: {
              ...(patch.status !== undefined ? { status: patch.status } : {}),
              ...(patch.startsAt !== undefined ? { startsAt: nextStarts } : {}),
              ...(patch.endsAt !== undefined ? { endsAt: nextEnds } : {}),
              ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
            },
          });

          await recordAudit(tx, request, {
            storeId: shift.storeId,
            resource: "SHIFT",
            action: "UPDATE",
            entityType: "StaffShift",
            entityId: shift.id,
            summary: `Updated shift ${shift.id}`,
          });

          return shift;
        });

        return reply.send({
          success: true,
          message: "Shift updated",
          data: {
            id: String(updated.id),
            storeId: String(updated.storeId),
            employeeId: String(updated.employeeId),
            businessDate: updated.businessDate.toISOString().slice(0, 10),
            startsAt: updated.startsAt.toISOString(),
            endsAt: updated.endsAt.toISOString(),
            status: updated.status,
            notes: updated.notes,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`PATCH /admin/staff/shifts/update/:shiftId failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating shift." });
      }
    }
  );
}

export default staffShiftsRoutes;
