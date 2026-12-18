import "fastify";
import { Action, Resource, RoleScope, RoleType } from "../../generated/prisma/client.js";

export interface AuthRoleSummary {
  roleId: number;
  roleType: RoleType;
  roleName: string;
  scope: RoleScope;
}

export interface AccessibleStoreSummary {
  id: number;
  code: string;
  name: string;
  city: string;
  timezone: string | null;
  groceryEnabled: boolean;
  cafeEnabled: boolean;
  isPrimary: boolean;
  roles: AuthRoleSummary[];
  permissions: string[];
}

export interface RequestAuthContext {
  sessionId: string;
  adminId: number;
  organizationId: number;
  email: string;
  name: string;
  mustChangePassword: boolean;
  isOrgWide: boolean;
  orgRoles: AuthRoleSummary[];
  orgPermissions: Set<string>;
  storePermissions: Map<number, Set<string>>;
  accessibleStores: AccessibleStoreSummary[];
  hasPermission: (resource: Resource, action: Action, storeId?: number | null) => boolean;
  authorizedStoreIdsFor: (resource: Resource, action: Action) => number[];
}

declare module "fastify" {
  interface FastifyInstance {
    verifySession: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorizeAction: (
      resource: Resource,
      action: Action,
      resolveStoreId?: (request: FastifyRequest) => number | null | undefined
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }

  interface FastifyRequest {
    auth?: RequestAuthContext;
  }
}
