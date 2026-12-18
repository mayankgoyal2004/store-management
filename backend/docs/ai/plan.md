# FreshMart ERP and POS Master Execution Plan

Drafted 2026-12-14 for one retail business operating 20+ outlets around the clock. This plan sets the implementation order for both applications. The [dashboard plan](../../../dashboard/docs/ai/plan.md) maps the phases to screens and existing frontend files.

## 1. Current state

| Area | What exists | What implementation needs to address |
| --- | --- | --- |
| PostgreSQL and Prisma | Phase 1 added the ERP foundation in `20261214173000_phase1_erp_foundation`. Reported PostgreSQL checks cover a fresh install, repeatable demo seeding, core constraints, and an upgrade fixture with one legacy `SYSTEM_ADMIN`. | Reconcile the remaining access and session design gaps and verify representative legacy accounts before enabling the ERP authorization layer. |
| Fastify | Email/password login at `/admin/auth/login`, a protected starter report, and a public test route. JWT verification uses token claims and the role allowlist. `auth/verify.ts` has no implementation. | Add real session validation, revocation and outlet authorization. Remove the public test route, replace the demo bootstrap credentials, require configured secrets, and fix env loading, the seed command, CORS and Swagger metadata before exposing auth. |
| Dashboard | Routes cover stores, staff, catalog, inventory, POS, transfers, purchasing, sales and returns, customers, finance and settings. `mockApi.ts` and `useErpStore.ts` persist the demo dataset in the browser. | Replace client-owned stock, invoice numbers, payment totals and user identities with API responses. Existing demo behaviors are useful for tracing workflows. |
| Dashboard login | The active dashboard has an added login screen and route guard. Email/password, PIN and demo role selection create local session state. | Wire password sign-in to Fastify and derive navigation, outlet selection and permissions from the authenticated session. |
| Static reference | The core page source matches the dashboard. The active dashboard adds login and changes the shell, command palette, router and store to support it. POS uses browser printing. | Consult `static-ui/` for layouts and interactions. Keep it read-only. |
| Other JS project | The supplied tree shows domain services, thin action routes, Kafka topics/consumers and separate queues, workers and dead-letter queues. | Use the domain and action naming conventions where they fit. Keep the existing TypeScript layout, including `src/routes/<scope>/<feature>/` and `src/schemas/<scope>/<feature>/`. Add domain services in the existing `src/services/` only when workflows need shared business logic. |

### Where each phase belongs

| Work | Repository paths |
| --- | --- |
| Database design and migrations | Document the design in `backend/docs/ai/`. Implement it in `backend/prisma/schema.prisma`, add migrations under `backend/prisma/migrations/`, and register domain seeds through `backend/prisma/seed/index.ts` using the existing `prisma/seed/<domain>/index.ts` pattern. Generate the Prisma client into `backend/generated/prisma/`. |
| Fastify bootstrap and auth | Keep startup in `backend/src/bin/www.ts` and `backend/src/app.ts`. Use `backend/src/plugins/authPlugin.ts` and `backend/src/types/` for auth hooks and relevant Fastify request types. Keep auth actions under `backend/src/routes/admin/auth/`. |
| CRUD and later ERP workflows | Register each privileged feature from `backend/src/routes/admin/index.ts`. The feature's `index.ts` registers action files such as `read.ts` and `create.ts`. Put Zod schemas under `backend/src/schemas/admin/<feature>/`. Place shared business logic in `backend/src/services/<domain>/` when needed. Keep route permissions in Fastify pre-handlers and endpoint contracts in Swagger annotations. |
| Dashboard integration | Use `dashboard/src/router/router.tsx` for routing, `dashboard/src/pages/` for screens, and `dashboard/src/components/layout/` and `dashboard/src/components/ui/` for shared UI. Put HTTP modules under `dashboard/src/services/`, API-facing types under `dashboard/src/types/`, and shared presentation permissions under `dashboard/src/lib/`. Keep Zustand UI state in `dashboard/src/store/useErpStore.ts`. |
| Reference and deferred infrastructure | Use `static-ui/` as a read-only design reference. Reserve `backend/src/queues/` and `backend/src/workers/` for the future background work. Confirm Kafka and print integration placement when those phases are planned. |

Add feature files inside these existing project paths. Preserve the workspace's top-level layout and architectural layers.

### Backend test folders

**Implementation owner: Agy.** Keep application entry points such as `src/bin/www.ts` in `src/bin/`. Put backend tests under the singular `src/test/` directory with these names:

| Folder | Purpose |
| --- | --- |
| `src/test/smoke/` | Startup and health checks against the compiled application. The startup check lives at `src/test/smoke/startup.ts`. |
| `src/test/integration/<feature>/` | Tests that exercise Fastify routes and PostgreSQL together, such as `src/test/integration/auth/`. |
| `src/test/unit/<feature>/` | Isolated tests for a function or module in the named feature. |

Create each folder as its first test is added. `npm run test:smoke` runs `dist/src/test/smoke/startup.js` against the compiled server at `dist/src/bin/www.js` and checks the HTTP 200 health response.

## 2. Release order

| Phase | Deliverable | Exit condition |
| --- | --- | --- |
| 1 · Database design and foundation | Review model relationships and client data, then implement the first Prisma migration and seeds. | Fresh install and upgrade from the starter migration both succeed on staging copies. Two outlets, scoped users, and representative shared catalog data prove the core relationships and constraints. |
| 2 · API authentication and basic CRUD | Real sessions, permission checks, audit entries, and CRUD for the first set of master records. | Owner can manage both outlets. An assigned manager sees only their outlets. Disabled staff lose access. API tests cover cross-outlet reads and writes. |
| 3 · Dashboard integration | Switch login, stores, staff and catalog to the live API. | Two browsers see the same authorized records after refresh. Signed-out users and users lacking a grant cannot read or change them. The first auth and CRUD release can ship here. |
| 4 · Inventory and POS pilot | Opening stock, batch movements, tills, checkout, receipts and basic linked returns. | Pilot outlets reconcile tills, invoices, payments and stock through a full operating cycle including a midnight handover and concurrent checkouts. |
| 5 · Multi-outlet operations and rollout | Purchasing and receiving, inter-outlet transfers, basic operational reports, and rollout to the remaining outlets. | Opening balances and nightly reconciliation agree for each rollout wave. The owner can review outlet and chain totals with the same access rules as the transaction APIs. |
| Later | Queues, workers, Kafka, silent printing and other deferred features. | Each has a documented business need and an independent rollout. |

## 3. Database design before routes

### First migration

Use the [reviewed Phase 1 schema design](phase1-schema-design.md) for the relationship diagram, field constraints, account cutover and verification fixtures.

Start with one `Organization` row for the client. Store the organization explicitly on shared records and the outlet on operational records. Preserve the existing starter migration. Inspect real data first, map any accounts the client wants to retain, and use additive migrations and verified backfills before removing legacy fields. Seed role templates and use one-time bootstrap credentials supplied through environment configuration. Keep demo data in a separate development seed.

### Seed entry point and domain folders

**Implementation owner: Agy.** The current seed layout and package scripts are the starting point for this change.

Keep `npm run db:seed` as the single package seed command (alias `db:seed:demo` for `--demo`). Use `prisma/seed/index.ts` only for orchestration. Default master run: `organization` → `rbac` → create-only Super Admin when `BOOTSTRAP_ADMIN_EMAIL`/`PASSWORD` are set (or require them with `--bootstrap-admin`) → auto-discover every sibling `prisma/seed/<domain>/index.ts` that exports `seedMaster`. `npm run db:seed -- --demo` then runs core `demo/index.ts` and every domain exporting `seedDemo` (optional `demoOrder` / `demoName`). New domains opt in by exporting `seedMaster` and/or `seedDemo` — no orchestrator edit. Preserve the existing migration and Prisma configuration entry point.

Verify all seed imports and run the default command twice on a disposable PostgreSQL database. Check that master data counts stay stable and that the default run creates no demo outlets/products (owner only when bootstrap env is set). Repeat with the explicit demo option and verify that the sample records appear once.

| Model group | First migration design |
| --- | --- |
| Business and outlets | `Organization` owns `Store` records. Outlet code is unique within the organization. Each outlet has activity status, time zone, address and contact details. Deactivate outlets while preserving references. |
| Identity and staff | Extend the starter `Admin` as the login identity to avoid a second credential store. Link it optionally to an `Employee` profile with a unique employee code per organization and active status. Staff can exist in the directory before account activation. Multiple outlet assignments represent staff who work across branches. |
| RBAC | Retain `Role`, `Permission` and `RolePermission`. Model organization-level grants separately from outlet-scoped grants and make each assignment unique at its scope. Backfill and retire the starter global `Admin.roleId` after mapping. Keep starter per-user overrides inactive in the first release. Authorize using explicit actions and the assigned scope. |
| Sessions and audit | `AuthSession` tracks the account, expiry and revocation. `AuditLog` records the actor, outlet where applicable, action, entity, timestamp and request ID. Record successful high-value changes in the same database transaction as their writes. Exclude credentials, tokens, and unnecessary personal data. |
| Catalog | `Category`, `Brand`, `Product` and `StoreProduct`. Products have unique normalized SKU and, when present, barcode within the organization. Store-product links carry availability and an optional price/reorder override. Specify base units and weighted-item behavior. Preserve references to archived records. |
| Contacts and staff schedules | Organization-level `Supplier` and `Customer` master records, with access limited by role. Add assignable `ShiftTemplate` records and dated `StaffShift` records for basic scheduling. Confirm rules for which outlet staff may search customer contacts before enabling access. |

Use database foreign keys and appropriate composite constraints for organization/outlet boundaries, including cross-entity references such as a staff assignment or store-product link. Verify activation and unique-code policies, including archived rows. Index outlet-scoped filters, active master lookups and joins. Define external API IDs and decimal/date serialization before writing route schemas. Keep report and list indexes aligned with actual query plans.

### Design now, migrate before each later API phase

For Stage 4A inventory models, constraints, FEFO/reconciliation rules, concurrency flow, and open decisions, review the [Phase 4A inventory schema design](phase4-inventory-schema-design.md) before writing the migration. For Stage 4B registers, till sessions, sales, payments, and linked returns, review the [Phase 4B POS schema design](phase4b-pos-schema-design.md) before writing its migration.

| Domain | Proposed records and invariants |
| --- | --- |
| Stock | `StockBalance` per outlet/product, `StockBatch` for tracked lots, and append-only `StockMovement` with actor, reason, batch and source transaction. Opening import and adjustments post movements. Update balances and movement entries atomically. Allocate eligible lots by earliest expiry where applicable, block expired/damaged stock from sale, and prevent negative sellable stock. Define how unbatched and batch-tracked products are reconciled. |
| POS | `Register`, `RegisterSession`, `Sale`, `SaleItem`, tender rows, batch allocations and a document-number counter or sequence by approved numbering scope. One open session per physical till. Record opening float, cash changes, refunds, close count and variance. Keep line-level product, price, discount and tax snapshots. A checkout transaction commits sale, tenders, inventory and audit together. |
| Returns | `Return` and line records link to original sale lines or supplier receipt lines. Track returned quantity, refund and stock disposition separately. Prevent duplicate or excess refunds and put items back into sellable stock only after the applicable condition check. |
| Purchasing | `PurchaseOrder` and lines, plus `GoodsReceipt` and receipt lines that hold actual accepted quantities, batch and expiry. Partial receipts post their own inventory movements. A retry must never add stock twice. Supplier payable accounting can follow the agreed purchasing scope. |
| Transfers | `StockTransfer` and lines with source and destination, dispatch and receipt quantities, and lot allocations. Request and approve, dispatch from the source, then receive at the destination. Preserve discrepancy and transit quantities per transfer line. Source and destination actions require grants at the respective outlet. |
| Finance and reports | Derive outlet sales, tender totals, stock, and till variance reports from posted records. Add `Expense` and `CustomerLedgerEntry` when those workflows are approved. Udhaar collection, split tender, loyalty and promotion rules each need separate decisions and reconciliation examples before launch. |

Store money and quantities at explicit decimal precision and define rounding, tax allocation and display rules with example receipts. Record timestamps in UTC and persist a store-local business date on posted transactions using the approved cutoff. Carry overnight shifts and till sessions across midnight, with an explicit rule for how activity rolls up by business date versus register session. Test this using the client’s actual time zone and shift patterns.

Each inventory-affecting action uses database concurrency controls and a single transaction. Aggregate repeated product lines before allocation, handle competing checkouts against the same stock, and make the last-unit case deterministic. Require an idempotency key for checkout, stock posting, goods receipt, dispatch, transfer receipt and returns. Scope keys to the organization, operation and outlet as applicable, persist the request fingerprint with the result, and return a conflict when a key is reused with a different payload. Posted records are corrected through explicit reversal or adjustment actions with a reason and actor.

## 4. API first, then connect the dashboard

1. **Auth and setup.** Keep password sign-in at `POST /admin/auth/login`. Add `POST /admin/auth/refresh`, `GET /admin/auth/me` and `POST /admin/auth/logout`. Proposed browser session flow uses a short-lived access token in memory and a rotating session credential in a secure HTTP-only cookie, with refresh and logout revocation. Use the required Fastify auth hooks, validate current account/session status and apply database-backed action and outlet grants on each protected request. Reject unauthorized outlet selections on the server. Use generic login errors and rate limits, and validate cookie, CORS and CSRF handling for the deployed origins.
2. **First CRUD.** Under `/admin`, add `/stores`, `/staff`, `/staff/:id/assignments`, `/staff/shifts`, `/categories`, `/brands`, `/products`, `/stores/:id/products`, `/suppliers` and `/customers`. Use list, detail, create and update routes. Provide archive/offboarding actions where applicable. Filters, paging, field validation, response shapes and stable error codes belong in the documented contract. Use explicit field allowlists for updates and responses, especially for staff and supplier data.
3. **Pilot workflows.** Define stock movement reads and adjustments, register open/close, sale checkout/receipt, and linked returns as action endpoints. Validate the outlet, register and allowed transition on the server. The dashboard submits selections and tender inputs. The API returns authoritative prices, final totals, invoice and receipt data.
4. **Operational workflows.** Add purchase order/GRN, transfer request/approval/dispatch/receipt, and reporting endpoints. Each endpoint should declare its action, outlet scope, transition rules and failure response in Swagger. Use request IDs to link errors, audit entries and support incidents.

| Role template | Initial scope and powers |
| --- | --- |
| Super Admin | Restricted system bootstrap and support administration with audit. |
| Store Owner | Organization-wide outlet oversight, staff and catalog management, consolidated reporting. |
| Store Manager | Assigned outlets, staff schedules and day-to-day operations. Which approvals and refunds they can perform is a client policy. |
| Cashier | Assigned outlets and authorized till, POS and limited customer lookup for billing. No role or catalog management. |
| Inventory Manager | Assigned outlets for stock, receiving and approved transfer actions. |
| Accountant | Scoped financial reports and reconciliation. Expense and payment writes require separate permissions. |

Enforce permission checks on both list results and single-record routes, including exports, receipt lookup, and records referenced in mutation bodies. Treat “all outlets” as the outlets the caller may access. Restrict authority to assign roles so a branch manager cannot grant organization-wide privileges. Include the exact permission matrix and allowed fields in the first API contract review.

### Phase 2 backend handoff for Agy

1. **Close the Phase 1 gaps.** Complete the [seed layout](#seed-entry-point-and-domain-folders). Inventory retained accounts and their approved grants before cutover. Test an upgrade fixture with multiple legacy roles and permission rows, including both roles mapped to `CASHIER` by the original migration and duplicate target actions under the same resource. Treat an observed collision as an upgrade blocker. Keep already-applied migrations intact and document the recovery approach for installations still on the starter migration. For databases already on Phase 1, use a follow-up migration where schema changes are needed. Reject role grants in the wrong scope and verify unapproved accounts have zero effective grants. Resolve the stable session and refresh-token model before the auth routes, and add staff placement independent of login grants before staff CRUD.
2. **Ship auth with a read-only outlet slice.** Fix starter config and route registration, then implement the four auth endpoints and `GET /admin/stores` plus `GET /admin/stores/:id`. Resolve permissions from grants and check the account and session on protected requests. Remove the starter role allowlist from the ERP routes during cutover. Keep the old `Admin.roleId` column through verification and retire it in a later migration. `/me` returns identity, accessible outlets and effective actions scoped by outlet or organization.
3. **Extend the same authorization to writes.** Add outlet writes, staff and assignments, then catalog and contacts. Check each permission against the resource's actual organization and outlet, including referenced IDs in request bodies. Document write and archive behavior in Swagger. Keep product catalog writes distinct from outlet availability and price overrides. Use the approved restricted customer lookup for cashiers.
4. **Verify the live backend.** Exercise the real Fastify routes with PostgreSQL, two outlets and a second organization. Verify owner, single-outlet manager, multi-outlet cashier and disabled account behavior. Cover login, refresh, logout, revoked grants, cross-outlet and cross-organization list/detail/write requests, and attempts to grant a role at the wrong scope. Release the documented contract for dashboard integration after these checks pass.

### Phase 3 dashboard handoff for Agy

1. **Live login and outlet selection.** Use the existing dashboard login and shell with `/login`, `/refresh`, `/me`, `/change-password` and `/logout` under `/admin/auth`. Keep access tokens in memory, send refresh cookies with credentialed requests, and share one in-flight refresh across concurrent requests in a tab. Coordinate session changes across tabs and verify the refresh behavior in the deployed browser configuration. Route `PASSWORD_CHANGE_REQUIRED` to the first-login password form. Load the authorized outlets from `/me` and use live `GET /admin/stores` and `GET /admin/stores/:id` as the first read-only screens. Remove demo sign-in and role switching from the live flow.
2. **Stores and staff.** Wire store CRUD, staff profiles, placements, account activation, scoped role assignments and shifts. Use `POST /admin/staff/:id/reset-password` for authorized linked-staff resets. Keep the unlinked-account reset route as an authorized cutover operation. Key cached data by identity and outlet where applicable, and clear it on logout or identity change.
3. **Catalog and contacts.** Wire categories, brands, products, outlet price and availability, suppliers and customer lookup. Honor API paging, archive behavior and the caller's returned fields and permissions. Surface validation and conflicts in the forms and refresh affected queries after successful writes.
4. **Browser acceptance before POS.** Verify the deployed browser/API origins and two outlets using two browser sessions. Exercise owner and manager access, cashier lookup restrictions, a first-login password change, a master-data write visible after refresh in the second session, revoked access, branch switching, and sign-out. Treat this as the first auth and master CRUD milestone. Begin Phase 4 inventory and POS design after the milestone is accepted.

## 5. Verification and rollout for 24/7 outlets

- **First release.** Verify fresh and upgrade migrations on disposable/staging databases, repeatable seeds, login/logout/expiry, offboarding and grant changes, validation and duplicate handling. Build the dashboard and type-check the backend. Verify owner, manager and cashier behavior against two outlets through both API and UI, including unauthorized list, detail and write requests.
- **Pilot.** Import only reviewed client master records and reconciled opening stock. Start with one outlet and bring in a second to exercise transfers. Rehearse weighted sales, expiry exclusions, two terminals selling the last unit, request retries, partial returns, till handover and reporting across midnight. Cross-check tender totals and stock movements against physical counts and till close.
- **Rollout.** Agree peak checkout concurrency, response-time target, backup expectations, and downtime tolerance with the client. Load-test with a representative catalog and 20+ outlets. Rehearse restore, monitor API readiness, checkout failures, database connections and reconciliation differences, and expand in waves after each outlet signs off. Keep migrations compatible with the preceding application version during rollout so application rollback preserves posted receipts and movements. Define the operational fallback for outlet network or service outages before going live. Estimated dates depend on client decisions, hardware, sample data and pilot results.

## 6. Future scope

| Capability | When to add it |
| --- | --- |
| Queues and workers | Use for bounded background jobs such as reports, exports, notifications or bulk imports when synchronous processing produces measurable delays. Reuse the reference project's domain-based queue conventions where useful. Add job IDs, retry/backoff, idempotent handlers, metrics, dead-letter handling and replay ownership. |
| Kafka | Adopt once independently deployed applications need durable event delivery or multiple consumers need the same events. Use a transactional outbox for committed changes, versioned event contracts, and idempotent consumption. PostgreSQL remains authoritative for stock, sale and cash state. |
| Silent printing | Keep browser receipt preview/printing for the pilot. Later validate printer models, 58/80 mm layout, kiosk/browser support or a managed local print agent, till-to-printer pairing, retry visibility and audited reprints. A print failure does not change a committed sale. |
| Additional features | Confirm separate scope for offline POS/sync, staff PIN and SSO, self-serve password reset, attendance devices, payroll, advanced offers and loyalty, accounting integrations, and automated payment settlement. |

## 7. Decisions needed before the corresponding phase

- **Before the first migration:** Confirm the outlet and organization list, location codes, seller registrations, currency/time zones, master data ownership, who can view customer and staff records, and which existing staff/accounts and catalog records should be imported.
- **Before the POS pilot:** Obtain sample receipts and sign off on tax and numbering rules, business-day cutoff, register counts, shift handovers, permitted tenders, refunds and outage fallback.
- **Before wider rollout:** Sign off on goods receipt and transfer discrepancy rules, reporting definitions, operating targets and the rollout schedule.

The first implementation deliverable is a reviewed relationship diagram and field/constraint list for Phase 1, followed by the Prisma migration, seed and two-outlet database verification.

---

## [2026-12-15] Customers recycle bin + server-generated codes

- `POST /admin/customers/create` allocates immutable sequential codes `CUST-1001`, `CUST-1002`, … (`allocateNextCustomerCode` in `src/utils/customerCode.ts`); create body is `{ name, phone, email?, address? }` only.
- Recycle bin: `POST /admin/customers/archive/:id` soft-deletes (`isActive=false`, `archivedAt`); `POST /admin/customers/restore/:id` reactivates. Both require `CUSTOMER:ARCHIVE` (`customer.archive` in RBAC seed).
- List/detail continue under `/admin/customers/read` with `isActive` filter for active vs archived views.

## [2026-12-15] Audit Logs Module Plan

- Add Zod query schema (`src/schemas/admin/auditLogs/auditLogs.schema.ts`) for `search`, `resource`, `action`, `storeId`, `startDate`, `endDate`, `page`, and `limit`.
- Register `/admin/audit-logs/read` and `/admin/audit-logs/read/:id` (`src/routes/admin/auditLogs/{index,read}.ts`) guarded by `verifySession` + `authorizeAction("AUDIT_LOG", "READ")`, enforcing organization and outlet scope (`storeId` in `authorizedStoreIdsFor("AUDIT_LOG", "READ")` for branch-scoped callers) and serializing `BigInt` IDs as strings.

## [2026-12-15] Organization System Settings Plan

- Store branding + POS/GST config on `Organization` (`brandName`, `brandLogoUrl`, `defaultGstRate`, `invoicePrefix`, `receiptFooter`, `barcodeFormat`, `printerWidth`, alerts).
- Expose `GET /admin/settings/read` and `PATCH /admin/settings/update` with `SETTING:READ` / `SETTING:UPDATE`; audit updates; return brand fields from auth `login`/`me` for the dashboard shell.
- Settings module preferences (`20261215160000_settings_module_preferences`): `nextInvoiceNumber`, `receiptHeader`, `barcodePrefix`, `printCopies`, `expiryAlertEnabled`. Currency locked to **INR**.

## [2026-12-16] Employee management completeness (Super Admin)

- Profile CRUD already on `/admin/staff/*`; add `joinedAt` to `updateStaffSchema` + PATCH write path.
- Dashboard Staff tab is the employee module: name/phone/email, designation, joining date, assigned stores, then Activate Login → Roles → Shifts.
- No separate Employees page — extend `StoresStaffPage` (nav label **Employees & Roles**).

## [2026-12-16] Product Barcode System

- Org-scoped unique `Product.barcode` (`20261216103000_product_barcode_unique`).
- Allocator `allocateNextProductBarcode` reads `Organization.barcodeFormat` / `barcodePrefix`:
  - **EAN-13** — numeric prefix (default `890`) + sequence + check digit
  - **CODE-128** — alphanumeric prefix (default `FM`) + 6-digit sequence
- APIs: `GET /admin/products/read/next-barcode` (`PRODUCT:CREATE`), `GET /admin/products/read/by-barcode?code=` exact barcode/SKU lookup (`PRODUCT:READ`) for USB keyboard-wedge scanners.
- Dashboard: generate/print labels (JsBarcode), scan-to-select on Inventory stock-in/opening, scan-to-cart on POS.

## [2026-12-16] Products create/filter by outlet

- Keep org-level `Product` SKUs; outlet membership via required `StoreProduct` on create/import.
- `POST /admin/products/create` and bulk import require `storeId` (permission + store existence checked); always insert `StoreProduct(isAvailable=true)`.
- `GET /admin/products/read?storeId=` filters `storeProducts.some`; when `storeId` set, serialize that outlet’s availability as `storeAvailability`.
- Dashboard header outlet drives list filter and gates create/import (All Outlets = catalog view only).

## [2026-12-16] Multi-counter billing (POS registers + assignments)

- Migration `20261216124000_register_assignments`: `RegisterAssignment` links cashiers (`Admin`) to a store till with optional `isPrimary`.
- Register list returns assignments + `assignedToMe`; cashiers without `POS_REGISTER:CREATE`/`APPROVE` only see assigned tills; open session requires assignment (managers/org-wide bypass).
- APIs: `PATCH /admin/pos/registers/update/:storeId/:registerId`, `POST .../archive/...`, `PUT .../assignments/...` (`POS_REGISTER:CREATE`).
- Sales list/detail serialize counter via `session.register`; filter `registerId` on `GET /admin/pos/sales/read`.
- Demo seed: `TILL-01` + `TILL-02` per outlet; cashier Rohan assigned (primary on TILL-01).

## [2026-12-17] Counter cafe (hybrid grocery + cafe) — Phase C1

**Scope:** Counter cafe only (menu + dine-in/takeaway bill at counter). No tables/KOT. Hybrid modules on `Store`. Architecture ready for Swiggy/Zomato channel prices (ingest later).

### Data

- Migration `20261217120000_cafe_counter_hybrid`
- `Store.groceryEnabled` (default true) + `Store.cafeEnabled` (default false); at least one module required
- `CafeMenuCategory` / `CafeMenuItem` (linked to `Product` for stock+tax) / `CafeMenuItemPrice` keyed by `SalesChannel` × `CafeServiceMode`
- `Sale.salesChannel`, `serviceMode`, `packagingTotal`, `externalOrderId`, `externalChannelRef`
- `SaleItem.menuItemId`, `packagingCharge`
- RBAC resource `CAFE_MENU` (create/read/update/archive)

### APIs (`/admin/cafe/...`)

- Categories/items CRUD + archive
- `GET /board/read` — priced menu board for counter billing
- `POST /sales/create` — resolves menu prices, then posts via `createPosSale` (idempotent, FEFO stock)
- Grocery POS unchanged; cafe path supplies `unitPriceOverride` + packaging

### Marketplace path (deferred)

- Price book already holds `SWIGGY`/`ZOMATO` + `DELIVERY`
- Future: webhook/order ingest writing `externalOrderId` and calling the same sale pipeline with channel ≠ `COUNTER`
- Not in C1: modifiers/BOM, tables, KOT, live aggregator APIs

## [2026-12-18] Dynamic User Roles & Permissions Management

- **RBAC Catalog (`prisma/seed/rbac/index.ts`):** Ensure all 26 `Resource` modules and module actions are represented in `PERMISSION_CATALOG`, including missing `ROLE:UPDATE` (`role.update`), `PRODUCT:DELETE`, `PRODUCT:EXPORT`, `CATEGORY:DELETE`, `BRAND:DELETE`, plus `PURCHASE_ORDER`, `TRANSFER`, and `EXPENSE` permissions.
- **Super Admin Guarantee (`sessionService.ts` + `roles` update):** `SUPER_ADMIN` always holds all permissions and is locked against modification (`403` on update attempt).
- **APIs (`/admin/staff`):**
  - `GET /admin/staff/permissions/read` (`PERMISSION:READ`) — returns full permission catalog (`id`, `resource`, `action`, `name`, `key`, `description`).
  - `GET /admin/staff/roles/read` (`ROLE:READ`) — returns active roles with `isLocked` (`roleType === "SUPER_ADMIN"`) and granted permissions.
  - `PUT /admin/staff/roles/update/:id` (`ROLE:UPDATE`) — updates non-locked role's `RolePermission` mappings transactionally with audit logging.

## [2026-12-18] Auth Session Receipt/Printer Preferences + Print Service Alignment

- Expose non-sensitive receipt/printer preferences (`tagline`, `phone`, `receiptHeader`, `receiptFooter`, `printerWidth`, `printCopies`, `autoPrintReceipt`) on `organization` in `GET /admin/auth/me` and `POST /admin/auth/login` so store cashiers (who do not hold `SETTING:READ`) receive org receipt/printer configuration (`printerWidth`, `printCopies`, `autoPrintReceipt`, `receiptHeader`, `receiptFooter`) for the local `print-service/` thermal print integration.
