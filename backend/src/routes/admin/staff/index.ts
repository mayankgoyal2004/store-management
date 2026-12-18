import { FastifyInstance } from "fastify";
import staffReadRoutes, {
  staffRolesReadRoutes,
  staffShiftTemplatesReadRoutes,
  staffShiftsReadRoutes,
} from "./read.js";
import {
  staffAccountResetPasswordRoutes,
  staffActivateAccountRoutes,
  staffArchiveRoutes,
  staffCreateRoutes,
  staffResetPasswordRoutes,
  staffRestoreRoutes,
  staffUpdateRoutes,
} from "./write.js";
import {
  staffPlacementsRoutes,
  staffRoleAssignmentsRoutes,
} from "./assignments.js";
import staffShiftsRoutes from "./shifts.js";
import {
  staffPermissionsReadRoutes,
  staffRolesUpdateRoutes,
} from "./roles.js";

async function adminStaffRouteGroup(fastify: FastifyInstance) {
  fastify.register(staffReadRoutes, { prefix: "/read" });
  fastify.register(staffCreateRoutes, { prefix: "/create" });
  fastify.register(staffUpdateRoutes, { prefix: "/update" });
  fastify.register(staffArchiveRoutes, { prefix: "/archive" });
  fastify.register(staffRestoreRoutes, { prefix: "/restore" });
  fastify.register(staffActivateAccountRoutes, { prefix: "/activate-account" });
  fastify.register(staffResetPasswordRoutes, { prefix: "/reset-password" });
  fastify.register(staffAccountResetPasswordRoutes, { prefix: "/accounts" });
  fastify.register(staffPlacementsRoutes, { prefix: "/placements" });
  fastify.register(staffRoleAssignmentsRoutes, { prefix: "/assignments" });
  fastify.register(staffRolesReadRoutes, { prefix: "/roles" });
  fastify.register(staffRolesUpdateRoutes, { prefix: "/roles" });
  fastify.register(staffPermissionsReadRoutes, { prefix: "/permissions" });
  fastify.register(staffShiftTemplatesReadRoutes, { prefix: "/shift-templates" });
  fastify.register(staffShiftsReadRoutes, { prefix: "/shifts" });
  fastify.register(staffShiftsRoutes, { prefix: "/shifts" });
}

export default adminStaffRouteGroup;
