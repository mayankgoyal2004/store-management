# Dashboard Execution Plan

Drafted 2026-12-14. The [master execution plan](../../../backend/docs/ai/plan.md) owns the database design, API sequence, and release gates. Dashboard work starts once the database and the corresponding API contract are ready.

## Phase 3 · Auth and master data

| Existing screen or module | Integration |
| --- | --- |
| `LoginPage`, `AppShell`, router, and `CommandPalette` | Replace the local sign-in with server login, session restoration and sign-out. Use `/admin/auth/me` to load permitted outlets and actions. Apply those actions to navigation, direct routes and command search. Remove demo credentials, role switching, fake recovery, SSO and PIN controls from the live build until they have real flows. |
| `StoresStaffPage` | Wire outlet CRUD, staff profiles, outlet/role assignments, deactivation and shift scheduling. Support overnight shifts and separate profile, assignment and activation updates. Show assignment options and personal fields according to the API permissions. |
| `ProductsPage` and `CatalogMetaPage` | Wire product, category, brand and outlet-specific price/availability forms. Use API pagination, duplicate-code errors and archive actions. |
| Contacts in `ProcurementPage` and `CustomersOffersPage` | Wire supplier and customer master records. Hide transactional sections until their endpoints are ready. |
| `src/services/`, TanStack Query and `useErpStore` | Place HTTP integration in `src/services/`. Key API cache entries by scope and filters, invalidate related queries after writes, and clear protected cache on sign-out or identity change. Keep Zustand for UI state such as theme and selected outlet. Keep demo fixtures outside the live data flow. |

Acceptance uses two distinct browser sessions with overlapping and disjoint outlet grants. Verify refresh, deep links, session expiry, sign-out, branch switching, validation, empty states, retries and visibility of recent edits. On API failure, show the live error and preserve unsaved input where practical.

## Phase 4 · Inventory and POS pilot

- Connect the inventory, batches and stock ledger views to live reads and adjustment actions. Show scoped balances, actor, reason, and the associated batch and source transaction.
- Use the authorized outlet and physical register session on the POS. Keep a cart in local UI state, validate against the API, and attach one checkout key to each intended submission. Handle uncertain checkout responses by reusing the key or retrieving the sale before initiating a fresh checkout.
- Render the receipt from the posted sale, provide browser printing and reprint, and integrate register close, variance and linked sales returns. Reconcile overnight operation and the last-unit checkout case before wider rollout.

## Phase 5 · Operations and wider rollout

Connect purchase orders and goods receipts, inter-outlet transfers and outlet-scoped reports in the order their backend contracts are verified. Replace demo dashboard metrics with live aggregates. Enable each screen for the pilot only when its required actions and reports are backed by the API. Defer silent printing and other future scope to the master plan milestones.

## Offers & Discounts Integration

Added 2026-12-15 to wire live Offers & Discounts management matching the `static-ui` `CustomersOffersPage` layout:

- Add `ApiOffer`, `ApiOfferType`, `ApiOfferScope` in `src/types/api.ts` and `listOffers`, `getOffer`, `createOffer`, `updateOffer`, `archiveOffer` in `src/services/erpApi.ts`.
- Add `/offers` route in `src/router/router.tsx`, `Offers & Discounts` sidebar item in `src/components/layout/AppShell.tsx`, and command palette entry in `src/components/layout/CommandPalette.tsx` gated by `OFFER:READ`.
- Update `src/pages/CustomersOffersPage.tsx` with the `Customers` / `Offers & Coupons` tabs, 3-column offer card grid, Activate/Deactivate toggle, and Create/Edit Offer dialog using live API queries and mutations.

## Audit Logs Integration

Added 2026-12-15 to wire live `AuditLog` viewing in `AdminPage.tsx` matching `static-ui`:

- Add `ApiAuditLog` in `src/types/api.ts` and `listAuditLogs` / `getAuditLog` in `src/services/erpApi.ts`.
- Register `/audit` in `src/router/router.tsx`, `Audit Logs` in `src/components/layout/AppShell.tsx`, and `CommandPalette.tsx` gated by `AUDIT_LOG:READ`.
- Wire `AdminPage.tsx` Audit Logs tab to live `/admin/audit-logs/read` with `activeStoreId` outlet filtering, search, resource filter, and pagination.

## System Settings Integration

Added 2026-12-15 to wire live System Settings matching `static-ui` `AdminPage` settings tab:

- Add `ApiSystemSettings` in `src/types/api.ts` and `getSettings` / `updateSettings` in `src/services/erpApi.ts` against `/admin/settings/{read,update}`.
- Register `/settings` in `src/router/router.tsx`, `Settings` under Administration in `AppShell.tsx`, and Command Palette entry gated by `SETTING:READ`.
- `AdminPage` System Settings: business/GST/POS fields plus brand name + logo (URL or image upload); save patches session organization so the sidebar logo/name update immediately.

## Settings Module Sections

Expanded 2026-12-15 into a sectioned Settings module (`SystemSettingsPanel`):

- Business profile, company branding, currency (INR locked), tax, invoice, receipt, POS preferences, barcode, printer, notifications, roles link → `/staff`, theme, mock data reset.
- Extra persisted fields: `nextInvoiceNumber`, `receiptHeader`, `barcodePrefix`, `printCopies`, `expiryAlertEnabled`.

## Procurement UI (static-ui parity)

Added 2026-12-15:

- Sidebar **Procurement** group matching `static-ui`: Purchase Orders & GRN (`/procurement`) and Suppliers (`/suppliers`).
- Suppliers remain live Fastify CRUD. PO/GRN UI matches static-ui; create uses live master data; GRN posts inventory `STOCK_IN`. Full PO domain API is still Phase 5.

## Finance & Reports (live)

Added 2026-12-16:

- Routes `/finance` and `/reports` → `FinanceReportsPage` gated by `REPORT:READ` (+ `SALE:READ` / `STOCK:READ`).
- Sidebar group **Finance & Insights**; Command Palette entries.
- Finance tab: `/admin/report/read/dashboard` KPIs + recent `/admin/pos/sales/read`.
- Reports Center: live sales/GST/P&L/store/top products/category/payment mix/valuation/ledger/damaged/expiry/low-stock/returns; deferred reports marked pending (PO, expenses, udhaar, payables, staff, slow-movers).

## Multi-counter POS (billing counters)

- Route `/counters` → `StoresStaffPage` tab **Billing Counters** (`POS_REGISTER:READ`); create/assign/archive with `POS_REGISTER:CREATE`.
- Assign portal-login employees placed at the outlet; primary cashier flag; managers bypass till assignment on open.
- POS Terminal: counter selector in header + cash drawer modal; open session bound to selected register (not first open session).
- Sales History: Counter column, filter by register, returns use selectable open session (prefers original sale’s till).

## [2026-12-17] Counter cafe UI (hybrid modules)

- Stores form: Grocery / Cafe module toggles (`groceryEnabled`, `cafeEnabled`).
- `/cafe/menu` — categories + items with COUNTER dine-in/takeaway and SWIGGY/ZOMATO delivery price rows (`CAFE_MENU:*`).
- `/cafe/counter` — fullscreen counter billing from menu board (dine-in vs takeaway), shared till sessions with grocery POS (`SALE:CREATE` + `CAFE_MENU:READ`).
- Nav + command palette entries; AppShell hides chrome on cafe counter like `/pos`.

## Barcode System (Products / Inventory / POS)

Added 2026-12-16:

- Package: `jsbarcode` for SVG label preview + browser print (USB HID scanners need no camera package).
- Shared: `BarcodeScanInput` (wedge Enter submit), `BarcodeLabel` (preview/print), `lib/barcode.ts`.
- Products: Generate next barcode from org settings, live preview, row print action.
- Inventory: scan barcode to select product for stock movements / opening lines via `getProductByBarcode`.
- POS: scan field uses shared input; local catalog match first, API exact lookup fallback before cart add.

The existing demo login implementation is recorded in the [dashboard task log](current-task.md).

## [2026-12-15] Customers Module Live API Integration

- `CustomersOffersPage` customers directory: React Hook Form + Zod validation, `222-222-2222` phone mask, server `page`/`limit`/`search` with debounce, Active / Recycle Bin tabs, and `RowActionsMenu` (Edit / Move to Recycle Bin / Restore). Customer code is server-generated; membership tier is not shown on create/edit. Offers remain deferred until their endpoints are ready.

## [2026-12-18] User Roles & Permissions Page (`/roles`)

- **New Page (`RolesPermissionsPage.tsx`) & Route (`/roles`):** Dedicated card-grid RBAC management view matching the reference layout:
  - Global search bar (`Search roles or permissions...`).
  - 3-column responsive grid of Role cards (`Super Admin`, `Store Owner`, `Store Manager`, `Inventory Manager`, `Accountant`, `Cashier`).
  - Per-card header with enabled count (`X / Y permissions enabled`), per-role permission search, `Collapse all` / `Expand all`, and grouped collapsible modules.
  - Group-level toggle switch (with `partial` badge when partially enabled) and individual permission toggle switches showing label + `permission.name` / `RESOURCE:ACTION`.
  - **Super Admin** card shows all permissions enabled and is locked (no toggles/modifications allowed).
  - Live mutation via `erpApi.updateRolePermissions` (`PUT /admin/staff/roles/update/:id`) with optimistic/immediate query invalidation (`['roles']`, `['auth-me']`).
- **Sidebar & Navigation (`AppShell.tsx`, `router.tsx`, `StoresStaffPage.tsx`):** Add `Roles & Permissions` under Business Management (`/roles`, `ROLE:READ`) and link from `StoresStaffPage` Roles tab.

## [2026-12-18] Silent Thermal Print Service (`print-service/`) & Dashboard Integration

- **Desktop print service (`print-service/`):** Adapted from `Churi-House/churi-print-service` (Electron tray app listening on `http://127.0.0.1:7676` with `/status`, `/printers`, `/print`, `/config`, PNA/CORS headers, and Windows thermal paper capability detection). Rebranded for FreshMart / 24Seven ERP and enhanced to support:
  - Grocery & Cafe Tax Invoice receipts (`buildReceiptHtml`) with inclusive/exclusive GST breakdown (CGST/SGST), item units/discounts, packaging charges, round-off, split tenders, paid/change amounts, receipt header/footer, logo, and multi-copy silent printing (`copies` 1–5).
  - Cafe KOT (`buildKOTHtml`) for DINE-IN / TAKEAWAY counter orders with variants/add-ons and notes.
- **Dashboard integration (`dashboard/`):**
  - Env & config: optional `VITE_PRINT_SERVICE_URL` (default `http://127.0.0.1:7676`) and `VITE_PRINT_SERVICE_DOWNLOAD_URL` in `.env.example` and `src/vite-env.d.ts`.
  - Print client (`src/lib/printService.ts`): 2-tier fallback (**Electron silent print** on port 7676 -> **browser iframe print dialog fallback**, no QZ Tray) plus `ApiSale` & Cafe KOT payload builders.
  - Shared receipt & KOT dialog (`src/components/pos/SaleReceiptDialog.tsx`): replaces duplicated receipt modals in `PosTerminalPage.tsx` and `SalesReturnsPage.tsx`, adds receipt + KOT printing to `CafeCounterPage.tsx`, and honors `printerWidth` (`58mm`/`80mm`), `printCopies`, `autoPrintReceipt`, `receiptHeader`, and `receiptFooter`.
  - Settings UI (`src/components/settings/SystemSettingsPanel.tsx`): adds a Silent Print Service card inside `#printer` for live status check, receipt/KOT printer selection, save config, test Receipt/KOT print, and offline/HTTPS PNA setup instructions.
  - Auth session org prefs (`backend/src/routes/admin/auth/{login,me}.ts` + `ApiOrganization`): exposes non-sensitive receipt/printer preferences (`tagline`, `phone`, `receiptHeader`, `receiptFooter`, `printerWidth`, `printCopies`, `autoPrintReceipt`) on `organization` so cashiers without `SETTING:READ` also honor org print settings.
