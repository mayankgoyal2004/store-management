# Phase 1 Database Design & Migration Review (`backend`)

> Status: **Design reviewed. Migration pending the account inventory and approval.**  
> References: [Master plan](plan.md) · [Prisma schema](../../prisma/schema.prisma) · [Starter migration](../../prisma/migrations/20260801143405_init/migration.sql)

## Review disposition

| Decision | Proposed Phase 1 approach |
| --- | --- |
| IDs | Keep integer primary keys for business tables. Serialize them as opaque strings at the API boundary to fit dashboard types, with separate business codes for stores, employees and SKUs. Keep the existing draft's UUID for sessions and serialize any exposed audit BigInt IDs as strings. |
| Existing accounts | Run an authorized, read-only inventory for counts, status and legacy roles before choosing the upgrade path. Preserve approved accounts and explicitly confirm their new role and outlet grants. Accounts without a confirmed mapping receive no live ERP grant. Disable the starter demo account for the ERP rollout. |
| Outlet defaults | Use INR and Asia/Kolkata for dev fixtures. Collect actual outlet codes from the client. Use a nullable outlet cutoff override in minutes after midnight, with the organization as the fallback. Treat 04:00 as a dev example and agree the production cutoff before POS and business-date reporting go live. |
| Catalog | Reserve normalized SKUs and present barcodes after archival. Keep barcode values as strings to preserve leading zeroes. Check nonnegative prices and quantities in Phase 1. Review MRP and tax rules before implementing price comparisons or a rate cap, including outlet overrides and items with no applicable MRP. |
| Contacts and staff | Start with a basic org-owned customer and supplier directory. Limit cashier access to the fields and lookup actions required for billing, and limit supplier detail to approved operations or finance roles. Defer Udhaar, promotions, salary, and personal addresses. Obtain client sign-off on who may see and edit staff and contact fields across outlets. |

Resolve these design details before writing the migration:

1. Treat roles as shared templates and scope each grant by organization or outlet. Define which scope each template accepts and reject invalid assignments, including an organization-wide Store Manager grant. Scope or validate actor references for assignment and audit rows as well as the grant subject. Include a second organization in the verification fixtures to exercise those cross-organization constraints.
2. Define **staff placement** independently of login permissions. A staff member without a login still needs outlet assignments so managers can list and schedule their own staff. Use an employee-to-outlet assignment with organization-scoped foreign keys. A primary outlet is a default, and a role grant is authorization. Verify a staff member scheduled at both outlets with no login account.
3. Specify when a missing `StoreProduct` record means unavailable and how onboarding enables products. Proposed launch rule is explicit opt-in per outlet. Verify that POS later applies both product activity and outlet availability.
4. Use a stable session ID for access-token validation. Store refresh-token rotation history against that session and agree expiry and revocation behavior before the auth endpoints are implemented. Put revocation and cross-outlet list/detail/write tests in Phase 2. Phase 1 verifies the schema, fixtures and scope constraints.

---

## 1. Review of Existing `schema.prisma` & Starter Migration

Inspection of `backend/prisma/schema.prisma`, `backend/prisma/migrations/20260801143405_init/migration.sql`, `backend/prisma.config.ts`, and `backend/prisma/seed/`:

1. **Starter Models Present:** `Admin`, `Role`, `Permission`, `RolePermission`, `AdminPermission` — all using `Int @id @default(autoincrement())` (`SERIAL` in PostgreSQL).
2. **Missing Tenant / Outlet Scoping:**
   - No `Organization` or `Store` model exists.
   - `Admin` has a single global `roleId` (`ON DELETE RESTRICT`) with no outlet assignment table, so a user cannot be a `Store Manager` at Outlet A and unauthorized at Outlet B.
   - `Admin` combines auth credentials with basic profile fields; there is no `Employee` directory record for staff without login accounts or shift scheduling.
3. **RBAC Enum Mismatch:**
   - `RoleType` has starter values (`SYSTEM_ADMIN`, `INTERNAL_ADMIN`, `OPERATIONS_MANAGER`, `FINANCE_MANAGER`, `PRODUCT_MANAGER`, `SUPPORT_EXECUTIVE`, `VIEWER`) instead of the 6 ERP roles (`SUPER_ADMIN`, `STORE_OWNER`, `STORE_MANAGER`, `CASHIER`, `INVENTORY_MANAGER`, `ACCOUNTANT`).
   - `Resource` contains 30 unrelated CRM/MLM/CMS values (`DIRECT_SELLER`, `PREFERRED_CUSTOMER`, `LEAD`, `TICKET`, `CMS_PAGE`, etc.) and lacks ERP domains (`STORE`, `EMPLOYEE`, `SHIFT`, `CATEGORY`, `BRAND`, `PRODUCT`, `STORE_PRODUCT`, `SUPPLIER`, `CUSTOMER`, `STOCK`, `POS`, `PURCHASE_ORDER`, `TRANSFER`, `EXPENSE`, `AUDIT_LOG`, `SETTING`).
   - `AdminPermission` exists in the starter schema; per `plan.md`, per-user overrides remain inactive in the first release.
4. **Session & Audit Gaps:**
   - `Admin.tokenVersion` (`uuid()`) only supports coarse "revoke all tokens" if checked against DB (currently `authPlugin.ts` does not even query DB on JWT verify). There is no `AuthSession` table for per-device refresh token rotation, expiry, or targeted revocation.
   - No `AuditLog` table exists.
5. **Seed & Script Alignment:**
   - The starter `package.json` pointed its seed command at a missing file. The current command and `prisma.config.ts` both use `prisma/seed/index.ts`.
   - The starter `admin/index.ts` hardcoded a demo `SYSTEM_ADMIN`. The current bootstrap seed reads credentials from the environment.

---

## 2. Phase 1 Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    Organization ||--o{ Store : owns
    Organization ||--o{ Admin : scopes
    Organization ||--o{ Employee : employs
    Organization ||--o{ Category : owns
    Organization ||--o{ Brand : owns
    Organization ||--o{ Product : owns
    Organization ||--o{ Supplier : owns
    Organization ||--o{ Customer : owns
    Organization ||--o{ ShiftTemplate : defines
    Organization ||--o{ AuditLog : records

    Admin ||--o| Employee : links_to_profile
    Store |o--o{ Employee : primary_branch
    Store ||--o{ EmployeeStoreAssignment : hosts
    Employee ||--o{ EmployeeStoreAssignment : placed_at
    Store ||--o{ StaffShift : schedules
    Employee ||--o{ StaffShift : works
    ShiftTemplate |o--o{ StaffShift : template

    Admin ||--o{ AuthSession : holds
    AuthSession ||--o{ AuthRefreshToken : rotates
    Admin ||--o{ OrganizationRoleAssignment : org_grants
    Role ||--o{ OrganizationRoleAssignment : assigned_org

    Admin ||--o{ StoreRoleAssignment : outlet_grants
    Store ||--o{ StoreRoleAssignment : scoped_to
    Role ||--o{ StoreRoleAssignment : assigned_outlet

    Role ||--o{ RolePermission : has
    Permission ||--o{ RolePermission : granted_by

    Category ||--o{ Product : categorizes
    Brand ||--o{ Product : brands
    Store ||--o{ StoreProduct : overrides
    Product ||--o{ StoreProduct : outlet_config

    Store |o--o{ AuditLog : optional_outlet_scope
    Admin |o--o{ AuditLog : actor
```

---

## 3. Field & Constraint Specification (First Migration)

> **Tenant Boundary Rule:** Shared entities carry `organizationId` and expose `@@unique([organizationId, id])` so child/join tables (`StoreRoleAssignment`, `StoreProduct`, `StaffShift`, `Employee`) use **composite foreign keys** `(organizationId, <entityId>)`. This guarantees at the PostgreSQL level that an outlet, product, employee, or role grant from one organization can never link to another.

### 3.1 Organization & Outlets

#### `Organization`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `code` | `String` | `@unique` (e.g., `FRESHMART`) |
| `name` | `String` | Legal/brand display name |
| `tagline` | `String?` | Optional receipt/UI subtitle |
| `gstin` | `String?` | Optional HQ GSTIN |
| `phone` | `String?` | Contact phone |
| `email` | `String?` | Contact email |
| `currency` | `String @default("INR")` | ISO 4217 code |
| `timezone` | `String @default("Asia/Kolkata")` | Default IANA timezone |
| `businessDayCutoffMinute` | `Int?` | Organization's approved cutoff, in local minutes after midnight (`0–1439`). Required before enabling business-date reporting. |
| `isActive` | `Boolean @default(true)` | Active status |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

#### `Store` (Outlets)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `code` | `String` | Outlet code (e.g., `FM-CHD-01`) |
| `name` | `String` | Outlet display name |
| `city` | `String` | City |
| `address` | `String` | Full address |
| `phone` | `String` | Outlet phone |
| `email` | `String?` | Outlet contact email |
| `gstin` | `String?` | Outlet GSTIN (if state-specific) |
| `timezone` | `String?` | Store-local IANA override. Fall back to the organization time zone. |
| `businessDayCutoffMinute` | `Int?` | Store-local override (`0–1439`). Fall back to the organization cutoff. |
| `is24x7` | `Boolean @default(true)` | Operating mode flag |
| `openedAt` | `DateTime?` | Launch date |
| `isActive` | `Boolean @default(true)` | Soft operational disable without breaking FKs |
| `archivedAt` | `DateTime?` | Set when deactivated/archived |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Constraints & Indexes:**
  - `@@unique([organizationId, id])` (composite FK target)
  - `@@unique([organizationId, code])`
  - `@@index([organizationId, isActive])`

---

### 3.2 Identity, Staff & Shifts

#### `Admin` (Extended Starter Auth Identity)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Preserved starter PK |
| `organizationId` | `Int` | Added, backfilled, FK -> `Organization(id)` |
| `userName` | `String?` | Preserved `@unique` (or normalized org-unique) |
| `email` | `String` | Preserved `@unique` (store lowercase) |
| `phone` | `String` | Preserved `@unique` |
| `name` | `String` | Display name |
| `imageId` | `Int?` | Preserved starter field |
| `password` | `String` | bcrypt hash |
| `tokenVersion` | `String @default(uuid())` | Preserved for global invalidation |
| `isActive` | `Boolean @default(true)` | Disabled staff immediately blocked |
| `isDeleted` | `Boolean @default(false)` | Soft delete |
| `isVerified` | `Boolean @default(false)` | Account verification state |
| `mustChangePassword` | `Boolean @default(false)` | Forces password rotation on first bootstrap login |
| `lastLoginAt` | `DateTime?` | Updated on successful auth |
| `roleId` | `Int?` | **Transitional nullable** during migration; retired after backfill |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Constraints & Indexes:**
  - `@@unique([organizationId, id])` (composite FK target)
  - `@@index([organizationId, isActive, isDeleted])`

#### `Employee` (Staff Directory Profile — exists with or without `Admin` login)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `adminId` | `Int?` | `@unique` optional link to `Admin` (null until portal access enabled) |
| `primaryStoreId` | `Int?` | Optional home branch; composite FK `(organizationId, primaryStoreId)` -> `Store` |
| `employeeCode` | `String` | Staff code (e.g., `FM-EMP-101`) |
| `name` | `String` | Full name |
| `email` | `String?` | Work/contact email |
| `phone` | `String` | Contact phone |
| `designation` | `String?` | Display title (e.g., `Senior Cashier`) |
| `joinedAt` | `DateTime` | Join date |
| `isActive` | `Boolean @default(true)` | Employment active flag |
| `archivedAt` | `DateTime?` | Offboarding timestamp |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Constraints & Indexes:**
  - `@@unique([organizationId, id])`
  - `@@unique([organizationId, employeeCode])`
  - `@@unique([organizationId, phone])`
  - Composite FK `(organizationId, adminId)` -> `Admin(organizationId, id)` (when `adminId` is non-null)
  - Composite FK `(organizationId, primaryStoreId)` -> `Store(organizationId, id)` (when `primaryStoreId` is non-null)
  - `@@index([organizationId, primaryStoreId, isActive])`

#### `EmployeeStoreAssignment`

- `organizationId`, `employeeId`, `storeId`, `isActive`, `createdAt`, `updatedAt`. Use composite foreign keys to `Employee` and `Store` and a unique `(organizationId, employeeId, storeId)` key. Index `(organizationId, storeId, isActive)` for the staff directory.
- Schedule against an active placement. Keep prior shifts linked to the original staff and outlet after placement ends.

#### `ShiftTemplate` & `StaffShift`
- **`ShiftTemplate`:** `id`, `organizationId`, `name` (`Morning`, `Evening`, `Night`), `startTime` (`String`, `"HH:MM"`), `endTime` (`String`, `"HH:MM"`), `crossesMidnight` (`Boolean @default(false)`), `isActive` (`Boolean @default(true)`), `createdAt`, `updatedAt`.
  - `@@unique([organizationId, id])`, `@@unique([organizationId, name])`.
- **`StaffShift`:** `id`, `organizationId`, `storeId`, `employeeId`, `shiftTemplateId?`, `businessDate` (`DateTime @db.Date`), `startsAt` (`DateTime` UTC), `endsAt` (`DateTime` UTC), `status` (`ShiftStatus`: `SCHEDULED | COMPLETED | ABSENT | CANCELLED`), `notes?`, `createdAt`, `updatedAt`.
  - Composite FKs: `(organizationId, storeId)` -> `Store`, `(organizationId, employeeId)` -> `Employee`, `(organizationId, shiftTemplateId)` -> `ShiftTemplate`.
  - Check constraint (SQL): `"endsAt" > "startsAt"`.
  - `@@index([storeId, businessDate])`, `@@index([employeeId, startsAt])`.

---

### 3.3 Outlet-Scoped & Org-Scoped RBAC

#### Enums
- **`RoleType` (updated):**
  - `SUPER_ADMIN` (organization/system bootstrap & support)
  - `STORE_OWNER` (organization-wide executive owner)
  - `STORE_MANAGER` (assigned outlet operations)
  - `CASHIER` (assigned outlet POS & billing)
  - `INVENTORY_MANAGER` (assigned/org inventory, batches, POs, transfers)
  - `ACCOUNTANT` (finance, expenses, reconciliation, reports)
  - *(Transitional mapping: legacy starter `RoleType` values mapped during backfill before retirement)*
- **`RoleScope`:** `ORGANIZATION` | `STORE`
- **`Resource` (ERP domains):**
  - Phase 1 active: `ORGANIZATION`, `STORE`, `EMPLOYEE`, `SHIFT`, `ROLE`, `PERMISSION`, `CATEGORY`, `BRAND`, `PRODUCT`, `STORE_PRODUCT`, `SUPPLIER`, `CUSTOMER`, `AUDIT_LOG`, `SETTING`, `REPORT`, `DASHBOARD`
  - Later phases ready: `STOCK`, `POS_REGISTER`, `SALE`, `RETURN`, `PURCHASE_ORDER`, `TRANSFER`, `EXPENSE`
- **`Action` (preserved + aligned):** `CREATE`, `READ`, `UPDATE`, `DELETE`, `APPROVE`, `REJECT`, `EXPORT`, `ARCHIVE`

#### `Role`, `Permission`, `RolePermission`
- **`Role`:** `id`, `name @unique`, `roleType @unique`, `scope` (`RoleScope`), `priority`, `isSystem @default(true)`, `isActive`, `isDeleted`, `createdAt`, `updatedAt`.
- **`Permission`:** `id`, `resource`, `action`, `name @unique` (e.g., `store:read`, `product:update`), `description?`, `createdAt`. `@@unique([resource, action])`.
- **`RolePermission`:** `roleId`, `permissionId`, `scope` (`PermissionScope`), `effect` (`PermissionEffect`). `@@id([roleId, permissionId])`.

#### `OrganizationRoleAssignment` (Org-wide grants)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `adminId` | `Int` | Composite FK `(organizationId, adminId)` -> `Admin(organizationId, id)` |
| `roleId` | `Int` | FK -> `Role(id)` |
| `isActive` | `Boolean @default(true)` | Revocable without deleting audit history |
| `assignedByAdminId` | `Int?` | Composite FK `(organizationId, assignedByAdminId)` -> `Admin(organizationId, id)` |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- `@@unique([organizationId, adminId, roleId])`
- `@@index([adminId, isActive])`

#### `StoreRoleAssignment` (Outlet-scoped grants)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Composite FK `(organizationId, storeId)` -> `Store(organizationId, id)` |
| `adminId` | `Int` | Composite FK `(organizationId, adminId)` -> `Admin(organizationId, id)` |
| `roleId` | `Int` | FK -> `Role(id)` |
| `isPrimary` | `Boolean @default(false)` | Default landing outlet in UI |
| `isActive` | `Boolean @default(true)` | Revocable branch access |
| `assignedByAdminId` | `Int?` | Composite FK `(organizationId, assignedByAdminId)` -> `Admin(organizationId, id)` |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- `@@unique([storeId, adminId, roleId])`
- `@@index([adminId, isActive])`
- `@@index([storeId, isActive])`

---

### 3.4 Sessions & Audit Records

#### `AuthSession`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `String @id @default(uuid())` | Stable session ID (`sid` in access JWT) |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `adminId` | `Int` | Composite FK `(organizationId, adminId)` -> `Admin(organizationId, id)` |
| `userAgent` | `String?` | Device/browser info |
| `ipAddress` | `String?` | Client IP |
| `expiresAt` | `DateTime` | Absolute session expiry |
| `lastUsedAt` | `DateTime @default(now())` | Last refresh/activity |
| `revokedAt` | `DateTime?` | Set on logout, disable, or reuse detection |
| `revokeReason` | `String?` | `LOGOUT`, `TOKEN_REUSE`, `ADMIN_DISABLED`, or `EXPIRED` |
| `createdAt` | `DateTime @default(now())` | Issued timestamp |

- `@@index([adminId, revokedAt, expiresAt])`

#### `AuthRefreshToken`

- `sessionId` (FK to `AuthSession`), `tokenHash` (unique hash of the opaque credential), `createdAt`, `expiresAt`, and `consumedAt?`. Keep consumed hashes until session expiry for reuse detection. The browser receives the opaque credential in the refresh cookie.
- Rotation consumes one active token and issues its successor in the same transaction. Define and test the policy for concurrent refresh requests in Phase 2. Logout and offboarding revoke the logical session, covering its access and refresh credentials.

#### `AuditLog` (Append-only)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | High-volume sequential audit ID |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `storeId` | `Int?` | Nullable for org-wide actions; composite FK `(organizationId, storeId)` -> `Store` |
| `actorAdminId` | `Int?` | Nullable for system/seed. Composite FK `(organizationId, actorAdminId)` -> `Admin(organizationId, id)`. |
| `actorRole` | `String` | Role snapshot at time of action |
| `resource` | `String` | Target domain (`STORE`, `PRODUCT`, `AUTH`, etc.) |
| `action` | `String` | Verb (`CREATE`, `UPDATE`, `ARCHIVE`, `LOGIN`, `ASSIGN_ROLE`, etc.) |
| `entityType` | `String` | Model name |
| `entityId` | `String` | Target record ID as string |
| `requestId` | `String` | Fastify correlation `req.id` |
| `ipAddress` | `String?` | Caller IP |
| `summary` | `String` | Human-readable summary (no PII/secrets) |
| `changes` | `Json?` | Allowlisted before/after metadata (never passwords/tokens) |
| `createdAt` | `DateTime @default(now())` | Immutable UTC timestamp |

- `@@index([organizationId, createdAt])`
- `@@index([storeId, createdAt])`
- `@@index([entityType, entityId])`
- `@@index([requestId])`

---

### 3.5 Catalog & Contacts (Phase 1 Master Data)

#### `Category`
- `id`, `organizationId`, `name`, `slug`, `defaultGstRate` (`Decimal @db.Decimal(5, 2) @default(0)`), `description?`, `isActive @default(true)`, `archivedAt?`, `createdAt`, `updatedAt`.
- `@@unique([organizationId, id])`, `@@unique([organizationId, slug])`, `@@unique([organizationId, name])`.

#### `Brand`
- `id`, `organizationId`, `name`, `country?`, `isActive @default(true)`, `archivedAt?`, `createdAt`, `updatedAt`.
- `@@unique([organizationId, id])`, `@@unique([organizationId, name])`.

#### `Product`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `categoryId` | `Int` | Composite FK `(organizationId, categoryId)` -> `Category` |
| `brandId` | `Int` | Composite FK `(organizationId, brandId)` -> `Brand` |
| `sku` | `String` | Normalized uppercase SKU |
| `barcode` | `String?` | Nullable EAN-13/CODE-128 (required unique when present) |
| `name` | `String` | Product name |
| `variant` | `String?` | e.g., `500ml`, `1kg` |
| `baseUnit` | `ProductUnit` | `PCS | KG | G | L | ML | PACK | BOX | DOZEN` |
| `isWeightBased` | `Boolean @default(false)` | Loose produce/bulk weight flag |
| `purchasePrice` | `Decimal @db.Decimal(12, 2)` | Check `>= 0` |
| `sellingPrice` | `Decimal @db.Decimal(12, 2)` | Check `>= 0` |
| `mrp` | `Decimal? @db.Decimal(12, 2)` | Nonnegative when present. Confirm pricing policy before imposing a cross-field comparison. |
| `taxRate` | `Decimal @db.Decimal(5, 2)` | Nonnegative percentage. Confirm supported rates before the POS pilot. |
| `minStockLevel` | `Decimal @db.Decimal(12, 3) @default(0)` | Default reorder threshold |
| `imageUrl` | `String?` | Optional catalog image |
| `isActive` | `Boolean @default(true)` | Soft disable |
| `archivedAt` | `DateTime?` | Archive timestamp (keeps invoice/ledger history intact) |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Constraints & Indexes:**
  - `@@unique([organizationId, id])`
  - `@@unique([organizationId, sku])`
  - Partial unique index (SQL migration): `CREATE UNIQUE INDEX "Product_org_barcode_unique" ON "Product"("organizationId", "barcode") WHERE "barcode" IS NOT NULL;`
  - `@@index([organizationId, isActive, categoryId])`

#### `StoreProduct` (Outlet Availability, Price & Reorder Override)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Composite FK `(organizationId, storeId)` -> `Store` |
| `productId` | `Int` | Composite FK `(organizationId, productId)` -> `Product` |
| `isAvailable` | `Boolean @default(true)` | Outlet sells this SKU |
| `sellingPriceOverride` | `Decimal? @db.Decimal(12, 2)` | Optional branch price override (`>= 0`) |
| `minStockLevelOverride` | `Decimal? @db.Decimal(12, 3)` | Optional branch reorder override (`>= 0`) |
| `updatedAt` | `DateTime @updatedAt` | Last change |

- `@@unique([storeId, productId])`
- `@@index([storeId, isAvailable])`

#### `Supplier` & `Customer` (Org-scoped Master Contacts)
- **`Supplier`:** `id`, `organizationId`, `code`, `name`, `contactPerson?`, `phone`, `email?`, `address?`, `gstin?`, `paymentTerms?`, `isActive @default(true)`, `archivedAt?`, `createdAt`, `updatedAt`.
  - `@@unique([organizationId, id])`, `@@unique([organizationId, code])`, `@@index([organizationId, isActive])`.
- **`Customer`:** `id`, `organizationId`, `code`, `name`, `phone`, `email?`, `address?`, `membershipTier` (`REGULAR | SILVER | GOLD | PLATINUM`), `isActive @default(true)`, `archivedAt?`, `createdAt`, `updatedAt`.
  - `@@unique([organizationId, id])`, `@@unique([organizationId, code])`, `@@unique([organizationId, phone])`.

---

## 4. Existing Account Migration Plan (Safe Two-Step Upgrade)

To preserve `20260801143405_init` and safely upgrade existing databases:

1. **Pre-Migration Inspection (if upgrading an existing DB):**
   - Count accounts by legacy role and activity state, then inventory individual account identifiers only as needed to approve mappings. Flag the starter demo account for deactivation before the ERP rollout.
2. **Migration 1A — Additive Schema & In-Migration SQL Backfill:**
   - Create `Organization`, `Store`, `Employee`, `OrganizationRoleAssignment`, `StoreRoleAssignment`, `AuthSession`, `AuditLog`, catalog, contact, and shift tables.
   - Insert default `Organization` row (only if needed to backfill existing `Admin` rows; for clean fresh DBs, seeds create the `Organization`).
   - Add `Admin.organizationId` as nullable -> backfill existing `Admin` rows to default `Organization.id` -> `ALTER COLUMN "organizationId" SET NOT NULL`.
   - Make `Admin.roleId` nullable (`DROP NOT NULL`).
   - Add new `RoleType` values (`SUPER_ADMIN`, `STORE_OWNER`, `STORE_MANAGER`, `CASHIER`, `INVENTORY_MANAGER`, `ACCOUNTANT`) and `Role.scope`. Legacy role rows can keep a null scope during the transition. New grants must reference a role with a scope matching the grant table.
   - Seed the new role templates, then backfill organization and outlet grants from an explicit, owner-approved mapping. Outlet-only grants require named outlets. Keep the legacy roles available for rollback until the new authorization is verified. ERP access starts with the new grants at cutover.
   - Verify each retained account has its approved grants, and verify every unapproved or unmapped account has zero active ERP grants before cutover.
3. **Migration 1B — Retire Legacy Fields (Post-Phase 2 Switchover):**
   - Once Fastify auth reads `OrganizationRoleAssignment` / `StoreRoleAssignment` exclusively, drop `Admin.roleId` FK and column and retire legacy `RoleType`/`Resource` enum values.
4. **Legacy Collision Note & Pre-Upgrade Recovery (Verified 2026-12-14):**
   - Already-applied `20261214173000_phase1_erp_foundation` maps both `SUPPORT_EXECUTIVE` and `VIEWER` to `CASHIER`, and maps `Action` values `PUBLISH` / `RESTORE` to `UPDATE`. On a starter DB containing both `SUPPORT_EXECUTIVE` and `VIEWER` (or both `SETTING:UPDATE` and `SETTING:PUBLISH`), PostgreSQL raises `23505` unique violation.
   - Follow-up migration `20261214190000_require_explicit_legacy_grant_review` deactivates (`isActive = false`) all `OrganizationRoleAssignment` rows referencing non-`ORGANIZATION` roles or legacy accounts where `Admin.roleId IS NOT NULL`, preventing `INTERNAL_ADMIN` accounts from silently gaining chain-wide `STORE_OWNER` access before explicit cutover review.
   - **Recovery for any DB still on `20260801143405_init`:** Consolidate/remap `Admin.roleId` and remove colliding `Role` / `Permission` rows before running `prisma migrate deploy` (tested on `store_erp_legacy_collision_test`), then explicitly review and approve grants for retained legacy accounts.
   - **Legacy passwords over 72 UTF-8 bytes:** Sign-in and password-change schemas enforce bcrypt's 72-byte UTF-8 ceiling. Before cutover, issue compliant temporary passwords (`mustChangePassword = true`) for any retained legacy accounts via `POST /admin/staff/accounts/:adminId/reset-password` (or `POST /admin/staff/:id/reset-password` for linked staff) so affected users can sign in and set a new password via `POST /admin/auth/change-password`.
5. **Implemented Seed Layout:** `npm run db:seed` runs `prisma/seed/index.ts` (`organization/index.ts` -> `rbac/index.ts` -> `admin/index.ts`), and `npm run db:seed -- --demo` adds `prisma/seed/demo/index.ts`.

---

## 5. Two-Outlet Verification Matrix

We will verify Phase 1 on **both** (a) a fresh database and (b) an upgrade from `20260801143405_init`:

1. **Seed Two Outlets + Representative Shared Catalog:**
   - `Store A`: `FM-CHD-01` (Chandigarh Sector 17)
   - `Store B`: `FM-MOH-02` (Mohali Phase 7)
   - Shared `Category`, `Brand`, `Product` records + `StoreProduct` overrides (e.g., `SKU-1001` available in Store A at ₹52, unavailable in Store B; `SKU-1002` available in both with Store B override ₹98).
2. **Seed Four Scoped Identities:**
   - **Owner (`org_owner`):** `OrganizationRoleAssignment` = `STORE_OWNER` (no store-specific rows needed).
   - **Manager A (`mgr_chd`):** `StoreRoleAssignment` = `STORE_MANAGER` on `FM-CHD-01` only.
   - **Multi-Outlet Cashier (`cashier_both`):** `StoreRoleAssignment` = `CASHIER` on `FM-CHD-01` and `FM-MOH-02`.
   - **Disabled Staff (`disabled_mgr`):** `Admin.isActive = false` with an unexpired `AuthSession`. Use a separate active account with a revoked outlet grant to verify branch-only revocation in Phase 2.
3. **Database & Access Assertions:**
   - **Owner:** Querying `Store` / `StoreProduct` by `organizationId` returns both `FM-CHD-01` and `FM-MOH-02`.
   - **Manager A:** Scoped query `WHERE storeId IN (activeStoreAssignments)` returns **only** `FM-CHD-01`; direct lookup on `FM-MOH-02` yields empty/denied.
   - **Multi-Outlet Cashier:** Returns both outlets for `STORE_PRODUCT:READ`, denies `PRODUCT:UPDATE` / `STORE:CREATE`.
   - **Disabled Staff:** Active session check rejects access when `Admin.isActive = false` or `AuthSession.revokedAt IS NOT NULL`.
   - **Negative Constraint Tests:**
     - Cross-organization `StoreRoleAssignment` or `StoreProduct` insert fails PostgreSQL composite FK check.
     - Duplicate `(organizationId, sku)` or duplicate `(organizationId, barcode)` (non-null) fails unique index.
     - Duplicate `(storeId, productId)` in `StoreProduct` fails unique constraint.
     - Two `Employee` rows pointing to the same `adminId` fails `@unique`.

---

## 6. Client Decisions Needed Before Writing the Migration

1. **Primary Key Convention (`Int` vs `UUID`):** Keep `Int` autoincrement PKs across Phase 1 tables (consistent with starter `Admin`/`Role`/`Permission` + human-readable unique `code`s), or add external `uuid` columns on API-exposed entities?
2. **Existing Starter Database Rows:** Are there any real `Admin`/`Role` records in PostgreSQL to retain, or is the current database empty/starter-only? If real records exist, confirm the starter `RoleType` -> ERP role mapping.
3. **24/7 Business-Day Cutoff & Store Codes:** Confirm `currency = INR`, `timezone = Asia/Kolkata`, daily cutoff hour (e.g., `04:00` vs `00:00`), and outlet code format (`FM-CHD-01`).
4. **Catalog Uniqueness & MRP Rule:**
   - Confirm whether SKU and barcode remain permanently reserved on archived products (recommended to protect historical receipts/audit logs).
   - Confirm whether `sellingPrice <= mrp` should be enforced as a DB `CHECK` constraint or only a warning.
5. **Contact Visibility Scope:** Confirm whether `Customer` and `Supplier` master lists are readable across all outlets or restricted (e.g., Cashiers limited to customer search by phone/name for billing, and Suppliers restricted to Managers/Inventory/Accountants).
6. **Employee PII Fields:** Confirm whether fields like `salary` or personal address belong in Phase 1 `Employee` (with field-level read restrictions) or can wait until payroll/HR scope.
