# Backend Current Tasks

> Rule: Log every completed backend task with a timestamp (`YYYY-MM-DD HH:MM +05:30`) and reference `backend/docs/ai/plan.md` for major changes. Follow existing `backend/` folder structure (`AGENTS.md`).

## Completed Log

- **[2026-12-18 12:25 +05:30] Dynamic Roles & Permissions catalog + role update API**
  - Plan: `backend/docs/ai/plan.md` § Dynamic User Roles & Permissions Management.
  - Added missing RBAC permissions (`ROLE:UPDATE`, `CATEGORY:DELETE`, `BRAND:DELETE`, `PRODUCT:DELETE`, `PRODUCT:EXPORT`, `PURCHASE_ORDER:*`, `TRANSFER:*`, `EXPENSE:*`) in `prisma/seed/rbac/index.ts` (86 total permissions across 26 modules) and updated `productDeleteRoutes` to require `PRODUCT:DELETE`.
  - Added `GET /admin/staff/permissions/read` (`PERMISSION:READ`) and `PUT /admin/staff/roles/update/:id` (`ROLE:UPDATE`, with `403` lock on `SUPER_ADMIN` + audit logging) in `src/routes/admin/staff/roles.ts`; guaranteed `SUPER_ADMIN` always resolves all catalog permissions in `src/services/auth/sessionService.ts`.
  - Verified: `./node_modules/.bin/tsc --noEmit` exited with `0` and `npm run db:seed` ensured `roles=6, permissions=86`.

- **[2026-12-18 12:13 +05:30] Expose receipt/printer preferences in auth session organization (`@mention: backend/docs/ai/plan.md#2026-12-18-auth-session-receiptprinter-preferences--print-service-alignment`)**
  - Updated `src/routes/admin/auth/login.ts` and `src/routes/admin/auth/me.ts` to include `tagline`, `phone`, `receiptHeader`, `receiptFooter`, `printerWidth`, `printCopies`, and `autoPrintReceipt` on `organization` so cashiers without `SETTING:READ` receive receipt/print config.
  - Verified with `./node_modules/.bin/tsc.cmd --noEmit` (exit `0`).

- **[2026-12-17 18:20 +05:30] Product hard-delete cascades everything**
  - Permanent/bulk delete purges return lines, sale allocations/items, cafe menu, offer links, then inventory + SKU. No more skip for POS history.

- **[2026-12-17 18:15 +05:30] Product hard-delete clears inventory**
  - Permanent delete no longer blocked by stock/batches/movements; cascades purge then deletes SKU. Still 409 on POS sales/returns, cafe menu, or offers.

- **[2026-12-17 16:45 +05:30] Permanent delete for categories & brands**
  - `POST /admin/categories/delete/:id` and `POST /admin/brands/delete/:id` (`CATEGORY|BRAND:ARCHIVE`); 409 if products/offers still reference them.

- **[2026-12-17 16:40 +05:30] Bulk permanent product delete**
  - `POST /admin/products/delete/bulk` (`ids[]` max 100); skips SKUs with stock/batch/sales/cafe menu/offer history; shared blocker helper with single delete.

- **[2026-12-17 15:55 +05:30] Product create returns stockOpening status**
  - Opening stock no longer fails silently when batches required without batch #; response includes `stockOpening`.

- **[2026-12-17 15:35 +05:30] Grocery product fields complete (HSN/stock/batch/price)**
  - `hsnCode` on create/update/import/serialize; list includes outlet `storeStockOnHand`.
  - Import/create accept `sellingPriceOverride`, `openingQty`, `batchNumber`, `expiryDate` → opening stock via `postOpeningStock`.

- **[2026-12-17 15:25 +05:30] Product.unitQuantity for grocery qty/unit**
  - Added `Product.unitQuantity` (Decimal?); create/update/import + serialize. Migration `20261217155000_product_unit_quantity`. `tsc --noEmit` OK.

- **[2026-12-17 15:20 +05:30] Product tax default 0 + unit/qty wiring**
  - Create/import tax falls back to `0` (not category GST); Zod coerce null→0; org `defaultGstRate` DB default 0.
  - Migration `20261217154500_org_default_gst_zero`. `tsc --noEmit` OK.

- **[2026-12-17 12:54 +05:30] Fix cafe menu item create nested prices too**
  - Same Prisma composite-FK issue on nested `prices.create`; create bare item then `createMany` for prices/variants/addons. `tsc --noEmit` OK.

- **[2026-12-17 12:50 +05:30] Fix cafe menu item create with variants/addons**
  - Nested Prisma create rejected `organizationId` on variants/addons; create item+prices then `createMany` options. `tsc --noEmit` OK.

- **[2026-12-17 12:40 +05:30] Fix cafe demo seed FK on SaleItem.menuItemId**
  - Null `SaleItem.menuItemId` for the outlet before wiping menu rows (RESTRICT). `npm run db:seed -- --demo` OK.

- **[2026-12-17 12:45 +05:30] Cafe/grocery catalog split + variants/addons**
  - `Product.catalogKind` (GROCERY|CAFE); cafe menu links only CAFE products; store-product list filter.
  - `CafeMenuItemVariant` / `CafeMenuItemAddon`; sale list `module=GROCERY|CAFE`.
  - Demo cafe seed recreates cafe SKUs (not grocery milk/tomatoes). Verified `tsc --noEmit`.

- **[2026-12-17 12:15 +05:30] Counter cafe hybrid (C1)**
  - Plan: `backend/docs/ai/plan.md` § Counter cafe.
  - Migration `20261217120000_cafe_counter_hybrid`: store modules, cafe menu + channel prices, sale channel/packaging metadata.
  - Routes `/admin/cafe/*`, `cafeService` + POS `unitPriceOverride`/packaging; RBAC `CAFE_MENU`; demo cafe seed on FM-CHD-01.
  - Verified `tsc --noEmit` / `npm run build`.

- **[2026-12-16 15:30 +05:30] Products create/import require outlet (`storeId`)**
  - `createProductSchema` + `bulkImportProductsSchema` require `storeId`; always create `StoreProduct` link.
  - List already filters via `?storeId=` → `storeProducts.some`. Verified `tsc --noEmit`.

- **[2026-12-16 13:25 +05:30] Master `db:seed` includes org login + seedMaster discovery**
  - `npm run db:seed` runs organization → RBAC → create-only bootstrap Super Admin when env credentials exist → every domain exporting `seedMaster`.
  - `--bootstrap-admin` still forces credentials; `--demo` unchanged. Added `runMasterModules.ts` + types.

- **[2026-12-16 13:05 +05:30] Allow shared open-till checkout**
  - Sale create no longer requires being the exact session opener; managers (`CREATE`/`APPROVE`/org-wide) and cashiers assigned to that counter (or unassigned tills) can ring.
  - Close still limited to opener or till managers. `tsc --noEmit` OK.

- **[2026-12-16 13:00 +05:30] Fix empty POS billing-counter dropdown**
  - List `/registers/read` returns all outlet tills (assignment no longer hides options).
  - Open session: unassigned tills usable by any `POS_REGISTER:UPDATE`; assigned tills still require assignment (or manager bypass).
  - Verified `tsc --noEmit`.

- **[2026-12-16 13:15 +05:30] Multi-counter POS registers + cashier assignments**
  - Plan: `backend/docs/ai/plan.md` § Multi-counter billing.
  - Migration `20261216124000_register_assignments`; open-session assignment gate; register update/archive/assignments routes; sales `registerId` filter + `session.register` on serialize.
  - Demo: TILL-01/TILL-02 + cashier assignments. Verified: migrate deploy + `tsc --noEmit`.

- **[2026-12-16 12:40 +05:30] Employee `joinedAt` on update**
  - `updateStaffSchema` + PATCH `/admin/staff/update/:id` accept joining date (ISO or `YYYY-MM-DD`).
  - Plan: employee management completeness (Super Admin).

- **[2026-12-16 10:30 +05:30] Product barcode system (allocate + lookup)**
  - Plan: `backend/docs/ai/plan.md` § Product Barcode System.
  - Migration `20261216103000_product_barcode_unique`; util `productBarcode.ts`; routes `next-barcode`, `by-barcode`.
  - Unit: `src/test/unit/products/productBarcode.ts` (EAN-13 check digits).

- **[2026-12-15 16:30 +05:30] Supplier next-code suggest**
  - `GET /admin/suppliers/read/next-code` (`SUPPLIER:CREATE`) via `allocateNextSupplierCode` → `SUP-1001`, `SUP-1002`, …
  - Files: `utils/supplierCode.ts`, `suppliers/read.ts`. `tsc --noEmit` OK.

- **[2026-12-15 15:40 +05:30] Settings module preferences**
  - Migration `20261215160000_settings_module_preferences`: `nextInvoiceNumber`, `receiptHeader`, `barcodePrefix`, `printCopies`, `expiryAlertEnabled`.
  - Settings API/schema locked to currency **INR**; timezone + new fields on read/update.
  - Verified: migrate deploy + `tsc --noEmit`.

- **[2026-12-15 15:30 +05:30] Organization system settings API**
  - Migration `20261215154500_organization_system_settings`: branding (`brandName`, `brandLogoUrl`) + POS/GST columns on `Organization`.
  - Routes: `GET /admin/settings/read`, `PATCH /admin/settings/update` (`SETTING:READ`/`UPDATE`); auth `login`/`me` expose brand fields.
  - Seed org defaults invoice/receipt/GST. Plan: `backend/docs/ai/plan.md`. Verified: migrate deploy + `tsc --noEmit`.

- **[2026-12-15 14:20 +05:30] Demo seed — StockBalance for product table**
  - Seeded 6 `StockBalance` rows (3 SKUs × FM-CHD-01 / FM-MOH-02) so Products Stock column has live qty.
  - Verified `npm run db:seed:demo` OK.

- **[2026-12-15 14:15 +05:30] Demo seed — product minStockLevel on update**
  - `demo/index.ts` product upserts now set `minStockLevel` (and core catalog fields) on update, not only create.

- **[2026-12-15 14:10 +05:30] Products bulk archive + CSV import APIs**
  - `POST /admin/products/archive/bulk` (`ids[]` max 100); `POST /admin/products/import` (`items[]` create payloads, max 100).
  - Schemas in `products.schema.ts`; routes in `products/write.ts` + `index.ts`. `tsc --noEmit` OK.

- **[2026-12-15 14:00 +05:30] Outlet product availability load-by-productId**
  - `GET /admin/stores/products/read/:storeId` accepts `productId`; serialize fixes `0` override falsy bug.
  - File: `stores/products.ts`. `tsc --noEmit` OK.

- **[2026-12-15 13:55 +05:30] Product archive / restore**
  - Added `POST /admin/products/restore/:id` (`PRODUCT:ARCHIVE`); archive idempotent when already archived.
  - Dashboard: Archive + Restore (RotateCcw) on Products table; `erpApi.restoreProduct`. Files: `products/write.ts`, `index.ts`, `ProductsPage.tsx`, `erpApi.ts`.

- **[2026-12-15 13:50 +05:30] Product SKU suggest + newest list order**
  - Added `allocateNextProductSku` + `GET /admin/products/read/next-sku?categoryId=` (`FM-{CAT}-####` per category slug).
  - Product list order: active first, then `createdAt desc`. Files: `utils/productSku.ts`, `products/read.ts`. `tsc --noEmit` OK.

- **[2026-12-15 13:45 +05:30] Customers list: newest-first + sort filter**
  - `GET /admin/customers/read` default `sortBy=newest` (`createdAt desc`); also `name` / `code`. Phone search matches digit-only fragments.
  - Dashboard: sort select, Clear filters, create resets to newest/page 1/clears search. Files: `customers.schema.ts`, `customers/read.ts`, `erpApi.ts`, `CustomersOffersPage.tsx`.

- **[2026-12-15 13:40 +05:30] Sequential customer codes `CUST-####`**
  - Replaced nanoid `CUST-<8>` with `allocateNextCustomerCode` (org max numeric suffix + 1, floor → `CUST-1001`); create retries on unique race.
  - Dashboard Add Customer shows auto `CUST-####` hint; toast includes assigned code.
  - Files: `src/utils/customerCode.ts`, `routes/admin/customers/write.ts`, `CustomersOffersPage.tsx`. Verified: backend + dashboard `tsc --noEmit` OK.

- **[2026-12-15 13:30 +05:30] Demo seed auto-discovers all domain modules**
  - Plan note: keep `npm run db:seed -- --demo` as the single demo entry; domain folders opt in via `seedDemo`.
  - Added `prisma/seed/types.ts` + `runDemoModules.ts`; `index.ts` runs core `demo/` then every `<domain>/` exporting `seedDemo`.
  - `customers` + `offers` export `seedDemo` (offers rewritten to current Offer model); removed inline customer/offer upserts from `demo/index.ts`.
  - Added `package.json` script `db:seed:demo`. Verified `tsc --noEmit` OK.

- **[2026-12-15 12:30 +05:30] Resolved merge conflicts → Phase 1–4A + customer recycle bin**
  - Plan: `backend/docs/ai/plan.md` → `[2026-12-15] Customers recycle bin + server-generated codes`.
  - Kept Phase 1–4A Fastify admin route groups, Prisma ERP schema, and seed layout `organization/rbac/admin/demo` with `--bootstrap-admin` / `--demo`.
  - Customers register `/read`, `/create`, `/update`, `/archive`, `/restore`; create codes via `nanoid` (`CUST-<8>`); RBAC adds `customer.archive`.
  - `package.json` keeps scripts (`db:seed`, `db:generate`, `test:smoke`, …) and `nanoid` dependency. Verified listed source files have no conflict markers.

- **[2026-12-15 10:55 +05:30] Phase 3a — Customers Module APIs**
  - Plan: `backend/docs/ai/plan.md` → `[2026-12-15] Phase 3a`.
  - Added `src/routes/admin/customers/` (`list`, `create`, `collectUdhaar`) + Zod schemas; registered under `/admin/customers` with JWT + `SUPER_ADMIN|STORE_OWNER|STORE_MANAGER|CASHIER`.
  - CORS `origin: true` for Vite credentialed calls. `tsc --noEmit` OK; smoke: login + `GET /admin/customers` returned seeded data.

- **[2026-12-15 10:36 +05:30] Seed — Demo credentials per role (`*@store.com`)**
  - Updated `prisma/seed/admin/index.ts`: `seedAdmins` creates 6 logins — `admin|owner|manager|cashier|inventory|accountant@store.com`, password `Admin@123`; removed legacy `admin@gmail.com`.
  - Linked each admin to primary employee (`EMP-001/002/003/008/006/007`); `seed/index.ts` + `employees` accept `adminIdByEmployeeId` map.

- **[2026-12-15 10:40 +05:30] Phase 2b — Full ERP Seed Modules**
  - Plan: `backend/docs/ai/plan.md` → `[2026-12-15] Phase 2b — ERP Prisma Seed Data`.
  - Added domain seeders under `prisma/seed/{admin,stores,catalog,employees,inventory,suppliers,customers,sales,procurement,transfers,finance,offers,settings}/` + `utils.ts` (clear + date/RNG helpers).
  - Expanded `admin` seed: 6 ERP roles, 11 PermissionKeys, role↔permission links; Super Admin linked to `EMP-001`.
  - Fixed `package.json` `db:seed` → `tsx prisma/seed/index.ts`.
  - Verification: `npm run db:seed` completed successfully against local Postgres (3 stores, 106 products, 200 sales, etc.).

- **[2026-12-15 10:55 +05:30] Phase 2 — ERP Prisma Schema Models (from dashboard UI/types)**
  - Plan: `backend/docs/ai/plan.md` → `[2026-12-15] Phase 2 Execution`.
  - Analyzed `dashboard/src/types/erp.ts`, `permissions.ts`, modules/sidebar (Dashboard KPIs, POS, Inventory, Procurement, Transfers, Finance, etc.).
  - Rewrote `prisma/schema.prisma`: aligned RBAC enums + added full ERP model graph; kept `Admin` auth for existing login.
  - Added migration `prisma/migrations/20261215050000_erp_domain_models/migration.sql` (safe RoleType remap; clears incompatible Permission rows before Resource/Action swap).
  - Updated seed `roleType` → `SUPER_ADMIN`; `prisma validate` + `prisma generate` OK.
  - Verification: schema valid; client generated. DB migrate not applied on this machine (no live Postgres confirm). Next: Phase 3 route groups / ERP seed.

- **[2026-12-14 15:21 +05:30] Baseline Review & AI Docs Setup (No Code Changes)**
  - Reviewed `backend/` Fastify + Prisma 7 starter (`package.json`, `tsconfig.json`, `prisma.config.ts`, `prisma/schema.prisma`, `src/app.ts`, plugins, routes, schemas, seed, `.env` keys).
  - Verified `backend/node_modules` installed and `./node_modules/.bin/tsc --noEmit` exits `0`.
  - Documented baseline architecture, conventions, and known starter gaps in `AGENTS.md` and `AI_MEMORY.md`.

- **[2026-12-14 22:50 +05:30] Phase 1 Schema Design & Migration Review Drafted (`@mention: backend/docs/ai/plan.md#phase-1`)**
  - Reviewed `backend/prisma/schema.prisma`, `backend/prisma/migrations/20260801143405_init/migration.sql`, `backend/prisma.config.ts`, and `backend/prisma/seed/admin/index.ts`.
  - Drafted the Phase 1 relationship diagram, model field/constraint/index specifications (outlets, staff/shifts, org & outlet-scoped roles, sessions, audit logs, catalog, and contacts), additive two-step existing-account migration plan, two-outlet verification matrix, and flagged client schema decisions in `backend/docs/ai/phase1-schema-design.md` for review before writing any Prisma migration.

- **[2026-12-14 23:06 +05:30] Phase 1 Database Schema, Migration, Seeds & Two-Outlet Verification (`@mention: backend/docs/ai/plan.md#phase-1`)**
  - Implemented `backend/prisma/schema.prisma` for Phase 1 (`Organization`, `Store`, extended `Admin` with `organizationId` & transitional nullable `roleId`, `Employee`, `ShiftTemplate`, `StaffShift`, `OrganizationRoleAssignment`, `StoreRoleAssignment`, `AuthSession`, `AuditLog`, `Category`, `Brand`, `Product`, `StoreProduct`, `Supplier`, `Customer`, plus ERP `RoleType`, `RoleScope`, `Resource`, `Action`, `ShiftStatus`, `ProductUnit`, `MembershipTier` enums).
  - Created and applied migration `backend/prisma/migrations/20261214173000_phase1_erp_foundation/migration.sql` (including safe enum mappings, `Admin.organizationId` backfill, `OrganizationRoleAssignment` backfill, composite tenant FKs, check constraints, case-insensitive SKU unique index, and partial non-null barcode unique index) and regenerated Prisma Client (`./node_modules/.bin/prisma generate`).
  - Split seeds into `backend/prisma/seed/bootstrap.ts` (6 roles, 45 permissions, role-permission defaults, org, env-driven bootstrap admin) and `backend/prisma/seed/dev.ts` (2 outlets `FM-CHD-01` & `FM-MOH-02`, 3 shift templates, 3 products + `StoreProduct` overrides, 4 scoped verification identities, suppliers, customers), updated `backend/prisma/seed/index.ts` and `backend/prisma/seed/admin/index.ts`, fixed `"db:seed"` / added `"db:seed:demo"` in `backend/package.json`, and updated `backend/.env.example`.
  - Verified: `prisma validate`, `prisma migrate status` (up to date on `store_erp`), repeatable `npm run db:seed:demo` (ran twice idempotently), `./node_modules/.bin/tsc --noEmit` (exit `0`), upgrade-from-`20260801143405_init` test on disposable `store_erp_upgrade_test` (starter `Admin` + `SYSTEM_ADMIN` backfilled cleanly to `Organization` + `SUPER_ADMIN` grant), and two-outlet + negative DB constraint verification suite (all checks passed).

- **[2026-12-14 22:45 +05:30] Multi-outlet ERP and POS review and master plan**
  - Reviewed the starter Prisma schema and migration, Fastify routes and auth hooks, dashboard demo data and login, and the read-only static UI. Used the supplied JS project tree as a reference for module boundaries and future background work.
  - Updated [the master plan](plan.md) with database-first delivery, scoped auth and CRUD, inventory and POS pilot, multi-outlet rollout, and deferred Kafka, queues, workers and silent printing. Updated `AI_MEMORY.md` and linked the dashboard execution plan.
  - Verified `./node_modules/.bin/tsc --noEmit` after restoring lockfile dependencies from the npm cache. Planning changes only. No database migrations were run.

- **[2026-12-14 22:49 +05:30] Repository path map for implementation**
  - Added the database, Fastify feature, dashboard, and deferred infrastructure paths to the [master plan](plan.md#where-each-phase-belongs), following `AGENTS.md`.
  - Verified `./node_modules/.bin/tsc --noEmit` and `git diff --check`. Documentation changes only.

- **[2026-12-14 22:55 +05:30] Phase 1 schema design review**
  - Updated [the schema design](phase1-schema-design.md#review-disposition) with scoped legacy grants, separate staff placements, session rotation, and recommendations on IDs, outlet defaults, catalog and contact privacy. Linked it from [the master plan](plan.md#first-migration) and updated project memory.
  - Verified `./node_modules/.bin/tsc --noEmit` and documentation links. No database inspection or migrations were run.

- **[2026-12-14 23:36 +05:30] Seed layout plan for Agy**
  - Documented the [single-command seed layout](plan.md#seed-entry-point-and-domain-folders) and linked the Phase 1 design to it. Restored the pre-review seed implementation, package scripts and environment example. Agy owns implementation.
  - Verified backend TypeScript compilation and `git diff --check`.

- **[2026-12-14 23:37 +05:30] Phase 2 backend handoff for Agy**
  - Updated [the master plan](plan.md#phase-2-backend-handoff-for-agy) with Phase 1 verification scope, remaining migration and access checks, the auth and outlet-read milestone, and the CRUD acceptance criteria.
  - Backend type-check and `git diff --check` passed. Planning documents only.

- **[2026-12-14 23:50 +05:30] Phase 1 Seed/Schema Alignment & Phase 2 Auth + Master CRUD (`@mention: backend/docs/ai/plan.md#phase-2-backend-handoff-for-agy`)**
  - **Step 1 (Phase 1 gaps & single-command seed layout):** Added follow-up migration `20261214180000_phase1_handoff_alignment` (`EmployeeStoreAssignment`, `AuthRefreshToken`, `Organization.businessDayCutoffMinute`, nullable `Store.timezone` / `Store.businessDayCutoffMinute`, nullable `Role.scope`, org-scoped actor FKs on role grants & `AuditLog`, nullable `Product.mrp`). Refactored seeds to single `npm run db:seed` (`organization/index.ts`, `rbac/index.ts`, `admin/index.ts`) plus `npm run db:seed -- --demo` (`demo/index.ts` including a second org `NORTHMART` and unactivated staff placed at two outlets). Tested `npm run db:seed` (x2) and `-- --demo` (x2) idempotency plus multi-role/permission legacy upgrade collision (`23505`) and pre-upgrade consolidation recovery.
  - **Step 2 (Starter fixes, auth & read-only outlet slice):** Fixed `app.ts` (env path resolution, required `JWT_SECRET`, explicit `CORS_ORIGINS` with `credentials: true`, `@fastify/cookie`, Swagger title), `tsconfig.json`, `reports/read.ts`, and removed public `/test`. Implemented `src/services/auth/sessionService.ts`, `verifySession` & `authorizeAction` in `src/plugins/authPlugin.ts`, `POST /admin/auth/login`, `POST /admin/auth/refresh` (with rotation & reuse revocation), `POST /admin/auth/logout`, `GET /admin/auth/me`, and `GET /admin/stores` + `GET /admin/stores/:id`. Verified owner, single-outlet manager, multi-outlet cashier, revoked grant, unapproved zero-grant account, token reuse revocation, logout, and mid-session deactivation.
  - **Step 3 (Master CRUD & live integration):** Implemented `src/utils/audit.ts`, outlet writes & `GET/PUT /admin/stores/:id/products`, `/admin/staff` (profile CRUD, offboarding revocation, `activate-account`, `placements`, scope-checked `assignments`, placement-checked `shifts`), `/admin/categories`, `/admin/brands`, `/admin/products`, `/admin/suppliers`, and `/admin/customers` (with restricted lookup fields for cashiers).
  - **Verification:** `./node_modules/.bin/tsc --noEmit`, `npm run build`, `git diff --check`, and live Fastify + PostgreSQL integration suites all passed (`0` failures).

- **[2026-12-14 23:59 +05:30] P1/P2 Security, ESM Startup, Legacy Grant & First-Login Fixes (`@mention: backend/docs/ai/plan.md#phase-2-backend-handoff-for-agy`)**
  - **P1 Staff Search Outlet Filter (`src/routes/admin/staff/read.ts`):** Combined `scopedStoreFilter` and `search` inside `AND: [...]` so branch managers searching by name/SKU/phone cannot retrieve staff outside their assigned outlets.
  - **P1 Legacy Grant Hardening (`prisma/migrations/20261214190000_require_explicit_legacy_grant_review`):** Deactivated (`isActive = false`) `OrganizationRoleAssignment` rows pointing to non-`ORGANIZATION` roles or legacy accounts (`Admin.roleId IS NOT NULL`) so migrated `INTERNAL_ADMIN` / store-scoped accounts cannot silently obtain chain-wide or invalid grants without explicit cutover review.
  - **P1 Compiled ESM Startup (`tsconfig.json`, `src/bin/www.ts`, `src/bin/smoke.ts`, `package.json`):** Switched `tsconfig.json` to `NodeNext`/`NodeNext`, regenerated Prisma Client with `.js` import specifiers, added explicit `.js` extensions across all relative imports in `src/` and `prisma/seed/`, removed unused `src/routes/common/test/`, and added `npm run test:smoke` (`node ./dist/src/bin/smoke.js`).
  - **P2 First-Login Password Change (`src/plugins/authPlugin.ts`, `src/schemas/admin/auth/auth.schema.ts`, `src/routes/admin/auth/changePassword.ts`, `src/routes/admin/auth/index.ts`):** Implemented `POST /admin/auth/change-password` (validates current password, clears `mustChangePassword`, rotates `tokenVersion` + `AuthRefreshToken`, revokes other sessions, logs `AuditLog`) and blocked workspace routes with `403 PASSWORD_CHANGE_REQUIRED` while `mustChangePassword` is `true` (allowing `/me`, `/logout`, `/refresh`, and `/change-password`).
  - **Verification:** `tsc --noEmit`, `npm run build`, `npm run test:smoke` (compiled `dist/src/bin/www.js` healthy on ephemeral port), `git diff --check`, `verify_fixes_p1_p2.ts`, `verify_step2_auth_stores.ts`, and `verify_step3_full_crud.ts` all passed.

- **[2026-12-15 00:04 +05:30] Password-Change Concurrency & 72-Byte UTF-8 Hardening (`@mention: backend/docs/ai/plan.md#phase-2-backend-handoff-for-agy`)**
  - **Conditional update (`src/routes/admin/auth/changePassword.ts`):** Guarded `tx.admin.updateMany` on `{ id, tokenVersion, password, isActive: true, isDeleted: false }` so concurrent password-change requests cannot overwrite a winning update; stale requests abort and return `409`.
  - **72-byte UTF-8 bcrypt limit & stored-hash check (`src/utils/hashPassword.ts`, `src/schemas/admin/auth/auth.schema.ts`, `src/schemas/admin/staff/staff.schema.ts`, `src/routes/admin/auth/changePassword.ts`):** Enforced `Buffer.byteLength(password, "utf8") <= 72` in schemas and `hashPassword()`/`comparePassword()`, and compared `newPassword` against the stored hash so effectively identical passwords cannot clear `mustChangePassword`.
  - **Verification:** `tsc --noEmit`, `npm run build`, `npm run test:smoke`, `git diff --check`, and `verify_fixes_p1_p2.ts` (including >72-byte ASCII/emoji rejections and concurrent `Promise.all` race returning one `200` and one `409`) all passed.

- **[2026-12-15 00:05 +05:30] Moved Startup Smoke Test Under `src/test/smoke/startup.ts` (`@mention: backend/docs/ai/plan.md#backend-test-folders`)**
  - Moved `src/bin/smoke.ts` to `src/test/smoke/startup.ts` (resolving `../../bin/www.js`) and updated `backend/package.json` `"test:smoke"` to `"node ./dist/src/test/smoke/startup.js"`.
  - Clean rebuilt (`rm -rf dist && ./node_modules/.bin/tsc --noEmit && npm run build`) and verified `npm run test:smoke` (healthy on port `33967`) and `git diff --check` (`exit 0`).

- **[2026-12-15 00:07 +05:30] Admin Password-Reset Path for Legacy/Staff Accounts & Auth Integration Suite (`@mention: backend/docs/ai/plan.md#phase-2-backend-handoff-for-agy`)**
  - Added `performAdminPasswordReset()` in `src/services/auth/sessionService.ts` and `resetAccountPasswordSchema` in `src/schemas/admin/staff/staff.schema.ts` (enforcing `<= 72` UTF-8 bytes, rotating `tokenVersion`, setting `mustChangePassword`, revoking all active `AuthSession`s, and writing `AuditLog`).
  - Added `POST /admin/staff/:id/reset-password` (outlet/org scope enforced) and `POST /admin/staff/accounts/:adminId/reset-password` (org-wide admins only, supporting unlinked legacy accounts) in `src/routes/admin/staff/write.ts`, and documented the cutover reset path in `backend/docs/ai/phase1-schema-design.md`.
  - Added live PostgreSQL + Fastify integration test `src/test/integration/auth/passwordFlow.ts` covering >72-byte legacy login rejection, unlinked & linked password resets, cross-outlet reset denial (`403`), session revocation (`401`), `mustChangePassword` enforcement (`403 PASSWORD_CHANGE_REQUIRED`), and concurrent `POST /admin/auth/change-password` (`200` + `409`).
  - Verified: `tsc --noEmit`, `npm run build`, `npm run test:smoke` (port `44563`), `git diff --check`, and `tsx ./src/test/integration/auth/passwordFlow.ts` all passed.

- **[2026-12-15 00:16 +05:30] Added Staff Role & Shift-Template Metadata Endpoints for Dashboard Phase 3 (`@mention: backend/docs/ai/plan.md#phase-3-dashboard-handoff-for-agy`)**
  - Added `GET /admin/staff/roles` (`ROLE:READ`) and `GET /admin/staff/shift-templates` (`SHIFT:READ`) to `src/routes/admin/staff/read.ts`.
  - Verified: `tsc --noEmit`, `npm run build`, `npm run test:smoke` (port `46307`), and live Vite proxy integration check passed.

- **[2026-12-15 00:04 +05:30] Backend test folder plan**
  - Documented the [test folder names and smoke-test move](plan.md#backend-test-folders) for Agy. The planned smoke path is `src/test/smoke/startup.ts`, with the existing package command targeting its compiled output.
  - Backend type-check and `git diff --check` passed. Planning documents only.

- **[2026-12-15 00:09 +05:30] Phase 3 dashboard handoff plan**
  - Added the [live dashboard handoff for Agy](plan.md#phase-3-dashboard-handoff-for-agy) to the backend master plan. Sequenced browser auth and outlet reads, staff and store CRUD, catalog and contacts, and browser acceptance before the POS pilot.
- **[2026-12-15 00:23 +05:30] Phase 4A Inventory Schema Design Draft (`@mention: backend/docs/ai/plan.md#design-now-migrate-before-each-later-api-phase`)**
  - Drafted [phase4-inventory-schema-design.md](phase4-inventory-schema-design.md) and linked it from [plan.md](plan.md) for review prior to writing Prisma migrations.
  - Covers `Product` batch/expiry tracking flags (`trackBatches`, `requiresExpiry`), `StockBalance`, `StockBatch`, append-only `StockMovement`, `IdempotencyRecord`, SQL `CHECK` + composite tenant/outlet foreign keys, unbatched vs. batch-tracked reconciliation invariants, FEFO + expiry cutoff handling, deadlock-free `SELECT ... FOR UPDATE` locking, Phase 4A `STOCK` RBAC permissions, two-outlet verification matrix, and 6 open client policy decisions.
- **[2026-12-15 00:37 +05:30] Phase 4A Inventory Migration, RBAC, Services & API Implementation (`@mention: backend/docs/ai/phase4-inventory-schema-design.md`)**
  - **Schema & Migration (`prisma/schema.prisma`, `prisma/migrations/20261215010000_phase4a_inventory_foundation/migration.sql`):** Added `StockBatchStatus`, `StockMovementType`, `StockReferenceType`, `Product.trackBatches`/`requiresExpiry` (default `false`), `StockBalance`, `StockBatch` (with separate nullable `bestBeforeDate` and `Decimal(14,4)` `costPrice`/`averageCost`), append-only `StockMovement` (requiring explicit non-null `batchPreviousQty` and `batchUpdatedQty` whenever `batchId IS NOT NULL`), and `IdempotencyRecord` with tenant/outlet composite FKs and PostgreSQL `CHECK` constraints.
  - **RBAC (`prisma/seed/rbac/index.ts`):** Seeded `stock.read`, `stock.create`, `stock.update`, `stock.approve`, `stock.export` (`roles=6, permissions=50`), reserving write-offs (`DAMAGED`, `EXPIRED`, `MISSING`) and `ADJUSTMENT` postings for `STOCK:APPROVE` (`STORE_MANAGER`, `STORE_OWNER`, `SUPER_ADMIN`).
  - **Inventory Domain Services (`src/services/inventory/{decimal,businessDate,idempotency,stockService}.ts`):** Implemented BigInt fixed-point rounding (`roundHalfUpDiv` to 4dp lot/average costs, whole counts on discrete units), outlet-local calendar date expiry blocking (`expiryDate > outletCalendarDate`) independent of `businessDate` reporting cutoff, claim-first `IdempotencyRecord` (`ON CONFLICT DO NOTHING` before checking stock + canonical actor/payload fingerprint), single `OPENING` posting guard per outlet/SKU, deadlock-free ascending `productId` row locking + FEFO lot allocation, and `reconcileOutletInventory`.
  - **Routes & Catalog Guard (`src/routes/admin/inventory/*`, `src/schemas/admin/inventory/inventory.schema.ts`, `src/routes/admin/products/*`, `src/routes/admin/index.ts`):** Added `/admin/inventory/{balances,batches,ledger,ledger/export,reconcile/:storeId,stores/:storeId/opening,stores/:storeId/movements,stores/:storeId/batches/:batchId/status}` and locked `Product` tracking/unit mode updates (`409 PRODUCT_TRACKING_MODE_LOCKED`) once stock movements exist.
  - **Tests (`src/test/unit/inventory/decimalAndDate.ts`, `src/test/integration/inventory/inventoryFlow.ts`):** Verified decimal scaling/blending, timezone cutoffs, FEFO multi-lot splits, pilot expiry boundary at `02:30 IST` vs `04:00` cutoff, blocked write-offs by `INVENTORY_MANAGER`, batch quarantine, repeated-lot cost blending, concurrent last-unit + twin same-key replay + conflict, PostgreSQL constraint checks, and zero reconciliation discrepancies.
- **[2026-12-15 00:42 +05:30] Simplified Seed Flow & Create-Only `--bootstrap-admin`**
  - Updated `prisma/seed/index.ts`, `prisma/seed/admin/index.ts`, and `.env.example` so `npm run db:seed` seeds master data only (organization, roles, permissions — zero admin accounts), `npm run db:seed -- --bootstrap-admin` creates the first Super Admin (`mustChangePassword: false`) strictly create-only (never resetting password, reactivating account, or restoring revoked roles on rerun), and `--demo` keeps demo fixtures isolated.
  - Verified on disposable PostgreSQL (`store_erp_seed_test`): default seed creates zero admins, first `--bootstrap-admin` creates owner with `mustChangePassword: false`, and rerunning `--bootstrap-admin` after password rotation, account deactivation, and role revocation leaves all three unchanged. Also verified direct CORS browser auth with `http://localhost:5173` in `CORS_ORIGINS`.
  - Backend type-check and `git diff --check` passed. Planning documents only.

- **[2026-12-15 00:27 +05:30] Phase 4A inventory design review**
  - Updated the [inventory design](phase4-inventory-schema-design.md#review-disposition-for-agy) linked from the [master plan](plan.md#design-now-migrate-before-each-later-api-phase). Recorded proposed defaults, client decisions, and corrections for expiry, idempotency, opening stock, costing and nullable quantity checks.
  - Backend type-check and `git diff --check` passed. No Prisma or route changes.
- **[2026-12-15 00:55 +05:30] Feature/Action Route Refactor Across Master CRUD Modules**
  - Refactored `stores`, `staff`, `products`, `categories`, `brands`, `suppliers`, and `customers` route plugins in `src/routes/admin/<feature>/` to register explicit action prefixes (`/read`, `/read/:id`, `/create`, `/update/:id`, `/archive/:id`, plus store-product and staff sub-action prefixes) while preserving `/admin/auth/*` and `/admin/report/read`.
  - Updated `src/test/integration/auth/passwordFlow.ts` and `src/test/integration/inventory/inventoryFlow.ts` callers and verified Swagger `/docs/json` paths, `tsc --noEmit`, `npm run build`, `npm run test:smoke`, PostgreSQL integration suites, and headless Firefox proxy CRUD verification.
- **[2026-12-15 10:39 +05:30] Aligned `/admin/inventory` Routes to Action Convention & Drafted Phase 4B POS Schema Design (`@mention: backend/docs/ai/phase4b-pos-schema-design.md`)**
  - Updated `src/routes/admin/inventory/{read,write}.ts` and `src/test/integration/inventory/inventoryFlow.ts` to `/admin/inventory/{balances/read,batches/read,batches/update/:storeId/:batchId,ledger/read,ledger/export,reconcile/read/:storeId,opening/create/:storeId,movements/create/:storeId}`.
  - Drafted [phase4b-pos-schema-design.md](phase4b-pos-schema-design.md) and linked it from [plan.md](plan.md#design-now-migrate-before-each-later-api-phase) covering `Register`, `RegisterSession` (partial unique `OPEN` index), `RegisterCashEvent`, `DocumentSequence`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, `SalesReturnItem`, `ReturnPayment`, checkout/return concurrency, overnight reconciliation, RBAC, and open client decisions before migration.

- **[2026-12-15 11:03 +05:30] Phase 4B POS database design review**
  - Updated the [Phase 4B draft](phase4b-pos-schema-design.md#review-disposition-for-agy) with required document scope constraints, drawer lock order, per-lot and per-tender return rules, receipt numbering checks and proposed pilot defaults.
  - Backend type-check and `git diff --check` passed. Planning documents only.
- **[2026-12-15 11:08 +05:30] Resolved Phase 4B Review Disposition in Schema Design (`@mention: backend/docs/ai/phase4b-pos-schema-design.md`)**
  - Resolved all five review points in [phase4b-pos-schema-design.md](phase4b-pos-schema-design.md): expanded composite parent foreign keys across `RegisterSession`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, `SalesReturnItem`, and `ReturnPayment`; locked a single global lock order sharing `RegisterSession FOR UPDATE` across checkout, returns, cash events, and till close with explicit SQL `IS NOT NULL` close checks; specified lot-attributed returns, cumulative rounding, and `originalSalePaymentId` refund caps; narrowed pilot tenders to cash-first; and added seller/tax receipt snapshot columns plus 14-char `<= 16` CBIC-compliant numbering (`C01-26-0000001` / `R01-26-0000001`).
  - Documented the 4 remaining client sign-off items (tax-inclusive pricing, approved series/sample receipt, outage procedure, pilot defaults) before writing the Phase 4B migration.

- **[2026-12-15 12:15 +05:30] Implemented Offers & Discounts Backend Module (`@mention: backend/docs/ai/plan.md#8-offers--discounts-module-plan`)**
  - Added `OfferType`, `OfferScope`, `Resource.OFFER`, and `Offer` model in `prisma/schema.prisma` with migration `20261215063834_add_offers_and_discounts` and regenerated Prisma Client.
  - Added `offer.{create,read,update,archive}` permissions to `prisma/seed/rbac/index.ts` (total 54 permissions) and 4 demo coupons (`FRESH10`, `DAIRY50`, `BOGO-TOMATO`, `MOHALI15`) to `prisma/seed/demo/index.ts`.
  - Implemented Zod schemas (`src/schemas/admin/offers/offers.schema.ts`), routes (`src/routes/admin/offers/{index,read,write}.ts`) registered at `/admin/offers/{read,read/:id,create,update/:id,archive/:id}` with outlet-scope enforcement and `AuditLog` entries, and integration test `src/test/integration/offers/offersFlow.ts`.
  - Fixed `updateOfferSchema` in `offers.schema.ts` so `.partial()` does not inherit `.default(0)` values on `PATCH` payloads (e.g. `{ isActive: false }` status toggles).
  - Verified with `npm run db:seed`, `npm run db:seed -- --demo`, `./node_modules/.bin/tsc --noEmit`, and `offersFlow.ts` against PostgreSQL.

- **[2026-12-15 14:15 +05:30] Implemented Audit Logs Backend Module (`@mention: backend/docs/ai/plan.md#2026-12-15-audit-logs-module-plan`)**
  - Added `src/schemas/admin/auditLogs/auditLogs.schema.ts`, `src/routes/admin/auditLogs/{index,read}.ts` (`GET /admin/audit-logs/read`, `GET /admin/audit-logs/read/:id`) registered in `src/routes/admin/index.ts`, with `verifySession`, `authorizeAction("AUDIT_LOG", "READ")`, outlet-scope filtering, and `BigInt` string serialization.
  - Added `activeBatchCount` and `batchesPreview` (top 3 active/quarantined lots) to `GET /admin/inventory/balances/read` in `src/routes/admin/inventory/read.ts`.
  - Added `src/test/integration/auditLogs/auditLogsFlow.ts` and verified with `./node_modules/.bin/tsc --noEmit` and `auditLogsFlow.ts`.

- **[2026-12-15 13:30 +05:30] Hardened Staff, RBAC & Store Lifecycle Flows**
  - Added outlet-scope authorization checks to `POST /admin/staff/archive/:id` and `POST /admin/staff/activate-account/:id`, self-archive guard, and last-`SUPER_ADMIN` protection in `src/routes/admin/staff/{write,assignments}.ts`.
  - Rejected staff placements and store role assignments targeting archived stores (`isActive: true, archivedAt: null`), and revoked active `AuthSession`s when all roles are removed from an admin.
  - Added `POST /admin/stores/restore/:id` and `POST /admin/staff/restore/:id` endpoints (`stores/{index,write}.ts`, `staff/{index,write}.ts`).
  - Synced `EmployeeStoreAssignment` and `StoreRoleAssignment` in `src/routes/admin/staff/assignments.ts` (removing a placement revokes its store role grant and revokes sessions if zero roles remain; assigning a store role grant ensures the outlet placement is active).
  - Updated `GET /admin/offers/read` in `src/routes/admin/offers/read.ts` so filtering by `storeId` returns `All Outlets` (`storeId: null`) plus that specific outlet's offers.
  - Verified with `./node_modules/.bin/tsc --noEmit` and `npm run db:seed -- --demo`.

- **[2026-12-15 13:10 +05:30] Fixed customer demo seed for current Prisma Customer model**
  - Rewrote `prisma/seed/customers/index.ts` to upsert via `organizationId_code` with `membershipTier` (`REGULAR`…`PLATINUM`); removed legacy string ids, `membership`, `loyaltyPoints`, `totalSpent`, `udhaarBalance`, `joinedAt`, and ledger writes.
  - Wired `seedCustomers` into `prisma/seed/demo/index.ts` (`npm run db:seed -- --demo`); removed the inline single-customer upsert.

- **[2026-12-15 16:25 +05:30] Implemented Phase 4B POS, Registers, Sales & Linked Returns (`@mention: backend/docs/ai/plan.md#2026-12-15-phase-4b-pos-registers-sales--linked-returns-implementation-plan`)**
  - Added Phase 4B enums/models (`Register`, `RegisterSession`, `RegisterCashEvent`, `DocumentSequence`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, `SalesReturnItem`, `ReturnPayment`, `Product.hsnCode`) in `prisma/schema.prisma` and applied migration `20261215103000_phase4b_pos_sales` with partial unique `RegisterSession_one_open_per_register` and SQL CHECK constraints.
  - Added `POS_REGISTER`, `SALE`, and `RETURN` permissions in `prisma/seed/rbac/index.ts` (`permissions=65`) and seeded `TILL-01` registers in `prisma/seed/demo/index.ts`.
  - Implemented `src/schemas/admin/pos/pos.schema.ts`, `src/services/pos/posService.ts` (FEFO batch deduction, CBIC `<= 16`-char fiscal `DocumentSequence`, `Idempotency-Key` replay, GST breakdown, linked partial/full returns with cumulative rounding), and routes in `src/routes/admin/pos/{index,registers,sales,returns}.ts` registered in `src/routes/admin/index.ts`.
  - Verified with `./node_modules/.bin/prisma validate`, `npm run db:generate`, `npm run db:seed -- --demo`, `./node_modules/.bin/tsc --noEmit`, and `./node_modules/.bin/tsx ./src/test/integration/pos/posFlow.ts`.

- **[2026-12-15 16:45 +05:30] Resolved Failed `20261215095109_auditlogs` Migration & Deployed Pending Migrations**
  - Added `IF EXISTS` to the 7 `DROP CONSTRAINT` statements in `prisma/migrations/20261215095109_auditlogs/migration.sql` (those constraints did not exist in `store_erp`, causing `42704` / `P3009`).
  - Marked `20261215095109_auditlogs` as rolled back via `prisma migrate resolve --rolled-back` and ran `npm run db:deploy`, applying `20261215095109_auditlogs`, `20261215154500_organization_system_settings`, and `20261215160000_settings_module_preferences` cleanly.

- **[2026-12-15 17:22 +05:30] Store ERP PM2 and deployment workflow alignment**
  - Replaced the starter `ecosystem.config.js` with the CommonJS `ecosystem.config.cjs` and aligned `package.json` and `.github/workflows/deploy.yml` on the same PM2 command and compiled `.deploy` entry point. The workflow now includes the existing POS, offers, and audit integration suites and their isolated CI bootstrap account.
  - Verified workflow YAML and shell syntax, PM2 config loading, Prisma generation and migrations, backend and dashboard builds, both compiled startup paths, and all existing backend unit and integration suites on temporary PostgreSQL. VPS deployment was not run.

- **[2026-12-16 10:35 +05:30] Added Restore Endpoints for Archived Categories & Brands**
  - Added `POST /admin/categories/restore/:id` (`src/routes/admin/categories/{index,write}.ts`) and `POST /admin/brands/restore/:id` (`src/routes/admin/brands/{index,write}.ts`) guarded by `CATEGORY:ARCHIVE` / `BRAND:ARCHIVE` with `RESTORE` audit logging.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.

- **[2026-12-16 10:48 +05:30] Untracked backend build artifacts**
  - Removed compiled `dist/` artifacts from the Git index and added ignore rules for `dist/`, `.deploy/`, and `.pm2-logs/` in `backend/.gitignore`.
  - Prisma generation, the backend build, and the compiled startup smoke test passed. Verified that Git ignores the rebuilt output and that no `backend/dist/` paths remain in the index.

- **[2026-12-16 11:25 +05:30] Implemented Live Executive Dashboard Analytics Endpoint (`/admin/report/read/dashboard`)**
  - Added `dashboardReportQuerySchema` in `src/schemas/admin/reports/reports.schema.ts` and `GET /admin/report/read/dashboard` in `src/routes/admin/reports/read.ts` (`REPORT:READ`, outlet-scoped) returning KPIs, 14-day revenue trend, payment method mix, store revenue vs. returns, top categories, top products, recent transactions, and low-stock alerts.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.

- **[2026-12-16 13:45 +05:30] Added Register Shifts / Cash Close History Endpoint (`GET /admin/pos/sessions/read`)**
  - Added `posSessionListQuerySchema` in `src/schemas/admin/pos/pos.schema.ts`, `store`/`closedByName`/`safeDropTotal` fields in `serializeSession` (`src/services/pos/posService.ts`), and `GET /admin/pos/sessions/read` in `src/routes/admin/pos/registers.ts` (`POS_REGISTER:READ`, outlet-scoped, status & counter filters, pagination).
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.

- **[2026-12-16 18:06 +05:30] Added Permanent Product Delete Endpoint (`POST /admin/products/delete/:id`)**
  - Added `productDeleteRoutes` in `src/routes/admin/products/{index,write}.ts` (`PRODUCT:ARCHIVE`) that blocks deletion with `409 Conflict` if stock movements, batches, non-zero balances, sales, or returns exist, and otherwise removes `StoreProduct` / zero `StockBalance` rows and deletes the `Product` with a `DELETE` audit log entry.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.

- **[2026-12-16 18:11 +05:30] Added Public Organization Branding Endpoint (`GET /admin/auth/branding`)**
  - Added `src/routes/admin/auth/branding.ts` and registered it at `/branding` in `src/routes/admin/auth/index.ts`, returning `{ name, brandName, brandLogoUrl }` for the active organization so `/login` renders dynamic branding matching the sidebar.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.

- **[2026-12-16 18:19 +05:30] Added Dedicated Production Seed (`db:seed:prod`)**
  - Added `--prod` mode in `prisma/seed/index.ts` (rejects `--demo`, runs only organization + RBAC + create-only Super Admin + `seedMaster` modules, zero demo data) and `"db:seed:prod": "tsx ./prisma/seed/index.ts --prod --bootstrap-admin"` in `package.json`.
  - Updated `prisma/seed/organization/index.ts` (`update: {}`) so re-seeding in production never overwrites customized organization branding or settings.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit && npm run db:seed:prod`.

- **[2026-12-17 12:45 +05:30] Made Product `sku`, `purchasePrice`, `taxRate`, and `minStockLevel` Optional on Create & Excel Import**
  - Updated `createProductSchema` / `productImportItemSchema` in `src/schemas/admin/products/products.schema.ts` and handlers in `src/routes/admin/products/write.ts` so omitted/blank `sku` auto-generates via `allocateNextProductSku`, `purchasePrice` & `minStockLevel` default to `0`, and `taxRate` defaults to the category's `defaultGstRate`.
  - Verified with `cd backend && ./node_modules/.bin/tsc --noEmit`.
