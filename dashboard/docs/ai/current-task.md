# Dashboard Current Tasks

> Rule: Log every completed dashboard task with a timestamp (`YYYY-MM-DD HH:MM +05:30`) and reference `dashboard/docs/ai/plan.md` for major changes. Keep `static-ui/` untouched as reference and follow existing `dashboard/` folder structure (`AGENTS.md`).

## Completed Log

- **[2026-12-18 13:02 +05:30] Fixed first-print thermal paper detection & left-edge clipping in `print-service/`**
  - Updated `print-service/src/paperDetection.js`: added `.NET System.Drawing.Printing.PrinterSettings` GDI probe (`parseGdiPrinterMetrics`, `mergeWindowsProbeEntry`), increased PowerShell timeouts (`5000ms` / `8000ms`), shared `inFlightWarmup` across first-print queries, and added `resolvePaperProfileForPrinter` to clamp fixed `80mm` settings to narrower driver printable bounds.
  - Updated `print-service/src/main.js` and `print-service/src/templates.js`: forward `originWidthMm` (`HardMarginX` / `psk:OriginWidth`), apply safe `margin-left` when hardware left margin is reported, and center narrower `body` (`margin: 0 auto`) inside wider `@page` bounds instead of pinning at `x = 0`.
  - Verified with `node --check` and `cd print-service && npm test` (4/4 passed).

- **[2026-12-18 12:28 +05:30] Updated `print-service` branding icon/logo**
  - Converted user-provided logo (`WhatsApp Image 2026-12-18 at 12.18.08 PM.jpeg`) to `print-service/assets/icon.png` (`256x256`) and multi-size `print-service/assets/icon.ico` (`16, 32, 48, 64, 128, 256`) for Windows tray, installer, and `print-service/src/settings.html` header.

- **[2026-12-18 12:25 +05:30] User Roles & Permissions matrix page (`/roles`)**
  - Plan: `dashboard/docs/ai/plan.md` § User Roles & Permissions Page (`/roles`).
  - Created `src/pages/RolesPermissionsPage.tsx` with global search, 3-column role card grid, per-role search, `Collapse all` / `Expand all`, module groups with `partial` badge + group-level toggle, individual permission toggles, and locked `Super Admin` (`86/86` all permissions enabled, no modifications).
  - Wired `erpApi.listPermissions` / `erpApi.updateRolePermissions`, `/roles` route in `router.tsx`, `User Roles & Permissions` in `AppShell.tsx` under Business Management, and replaced the old read-only Roles tab in `StoresStaffPage.tsx`.
  - Verified `cd dashboard && npm run build` (`tsc && vite build`) exited with code `0`.

- **[2026-12-18 12:13 +05:30] Silent thermal print service (`print-service/`) & dashboard POS/Cafe/Settings integration (`@mention: dashboard/docs/ai/plan.md#2026-12-18-silent-thermal-print-service-print-service--dashboard-integration`)**
  - Created `print-service/` adapted from `Churi-House/churi-print-service` (Electron tray HTTP service on `http://127.0.0.1:7676` with `/status`, `/printers`, `/print`, `/config`, Windows thermal paper detection, Grocery/Cafe receipt + KOT templates, and multi-copy silent print). Verified `cd print-service && npm test` (3/3 passed).
  - Added `src/lib/printService.ts` (Electron silent print -> browser iframe thermal fallback, no QZ Tray), `src/components/pos/SaleReceiptDialog.tsx`, and `src/components/settings/SilentPrintSetup.tsx`, plus optional `VITE_PRINT_SERVICE_URL` / `VITE_PRINT_SERVICE_DOWNLOAD_URL` in `.env.example` & `src/vite-env.d.ts`.
  - Wired `PosTerminalPage.tsx` (auto-print + receipt dialog), `CafeCounterPage.tsx` (receipt + KOT + auto-print), `SalesReturnsPage.tsx` (receipt/KOT reprint), `SystemSettingsPanel.tsx` (Printer Setup UI), and `AdminPage.tsx` / `types/api.ts` (synced org receipt/printer prefs).
  - Verified with `cd dashboard && npm run build` (`tsc && vite build`, exit `0`).

- **[2026-12-18 12:05 +05:30] Cafe Counter independent Cash Register management**
  - Replaced the grocery POS redirect in `src/pages/CafeCounterPage.tsx` with full Cafe till management: live drawer breakdown (`Opening Float`, `Cash Sales`, `Cash Refunds`, `Paid In / Out`, `Expected Drawer Cash`), `Paid In / Paid Out / Safe Drop` drawer events (`erpApi.postCashDrawerEvent`), and `Close Cash Register` (`erpApi.closeRegisterSession`) with pre-filled editable `Counted Cash (₹)` and `Close notes`.
  - Verified `cd dashboard && npm run build` (`tsc && vite build`) exited with code `0`.

- **[2026-12-17 18:20 +05:30] Product delete: no POS-history skip**
  - Confirm dialogs warn that sale/return lines + menu/offers are removed with the SKU.

- **[2026-12-17 18:15 +05:30] Product delete copy: stock clears with SKU**
  - Dialog text updated to match backend (inventory purged; sales/menu/offers still block).

- **[2026-12-17 16:45 +05:30] Categories & Brands permanent delete**
  - `CatalogMetaPage` trash + confirm dialogs; `erpApi.deleteCategory` / `deleteBrand`.

- **[2026-12-17 16:40 +05:30] Permanent bulk product delete**
  - Selection toolbar: Archive + Delete; confirm dialog; `erpApi.bulkDeleteProducts` → `POST /admin/products/delete/bulk`.

- **[2026-12-17 16:25 +05:30] Product create → outlet StoreProduct link for POS**
  - `ProductsPage` always resolves a link outlet (header or form picker when All Outlets), creates with `storeId`, upserts `StoreProduct` (`isAvailable: true`), and invalidates `pos-store-products` / stock queries so new SKUs show in POS.

- **[2026-12-17 16:15 +05:30] Stock Excel: optional sku/batch/expiry**
  - Import resolves by barcode/sku/name; blank batch auto-generates `AUTO-…` for tracked SKUs; barcode scientific-notation parse fix.

- **[2026-12-17 15:55 +05:30] Fix product create stock + edit fields**
  - Opening stock failed silently when Track Batches defaulted on without batch #; default off + surface `stockOpening`.
  - Edit form: store price, min stock, read-only current stock; upsert outlet override on save.

- **[2026-12-17 15:50 +05:30] Drop product quantity; inventory stock Excel I/O**
  - Removed grocery `unitQuantity`/Excel `quantity`; stock via `currentStock` only.
  - Inventory Current Stock: Export Stock Excel + Import Stock Excel (STOCK IN), template in `inventoryExcel.ts`.

- **[2026-12-17 15:35 +05:30] Grocery Excel/form: label, HSN, stock, batch, store price**
  - Template columns: hsnCode, label, currentStock, batchNumber, expiryDate, storeSellingPrice + unit dropdown.
  - Form: scanner barcode, HSN, pack label, min/opening stock, batch/expiry, outlet price; list stock + override.

- **[2026-12-17 15:25 +05:30] Excel unit dropdown + quantity field**
  - `exceljs` template/export with unit data-validation list; columns `quantity` + `unit`.
  - Form Quantity + Unit; list Qty/Unit; import maps to `unitQuantity`. Verified `npm run build`.

- **[2026-12-17 15:20 +05:30] Product tax 0 + unit/pack size on grocery CRUD/Excel**
  - Create form tax default `0`; Unit + Pack size/Qty labels; list **Unit / Qty** column.
  - Excel import/export/template include `unit` + `packSize` (aliases: variant, quantity); import preview shows unit.
  - Verified via `npm run build`.

- **[2026-12-17 12:45 +05:30] Separate Grocery/Cafe nav + menu fixes**
  - Sidebar Grocery vs Cafe groups; Cafe Sales `/cafe/sales`; products filtered by `catalogKind`.
  - Cafe menu: cafe-only product picker, variants/addons UI; counter customize dialog.
  - Why grocery showed: demo linked grocery SKUs — seed + API now cafe-catalog only.

- **[2026-12-17 12:15 +05:30] Counter cafe UI (hybrid)**
  - Plan: `dashboard/docs/ai/plan.md` § Counter cafe UI.
  - `CafeMenuPage`, `CafeCounterPage`, store module toggles, `erpApi` cafe callers, router/nav/command palette.
  - Verified `npm run build`.

- **[2026-12-16 15:35 +05:30] POS customer searchable picker (name / phone)**
  - Replaced cart customer `<Select>` with typeahead; debounced `listCustomers?search=` (backend already matches name/phone/code).
  - Walk-in clear, held-bill customer snapshot, Esc/outside close. Verified `tsc --noEmit`.

- **[2026-12-16 15:30 +05:30] Products create + filter by header outlet**
  - `ProductsPage`: list query passes `storeId`; create/import require selected outlet (not All Outlets); Outlet availability column when scoped; form shows target outlet.
  - `erpApi.createProduct` / `importProducts` require `storeId`. Verified `tsc --noEmit`.

- **[2026-12-16 15:20 +05:30] Global outlet filter across dashboard pages**
  - Added `useOutletScope` + `OutletScopeHint`; Dashboard, Sales, Inventory, Finance, Staff, Customers/Offers, Procurement, Products, Audit follow header `activeStoreId`.
  - Verified `tsc --noEmit`.

- **[2026-12-16 13:15 +05:30] Sales outlet column + Super Admin outlet filter**
  - Outlet column shows name + code/city (not city-only). When shell is All Outlets, page filter lists accessible outlets for sales/returns/counters.

- **[2026-12-16 13:10 +05:30] Sales/Returns employee (cashier) column**
  - Sales Invoices: Employee from `cashierNameSnapshot`; Returns: Employee from `processedByName`; receipt shows cashier.

- **[2026-12-16 13:00 +05:30] Fix empty POS billing-counter dropdown**
  - Cash Register modal: loading/empty states + Create TILL-01 when no counters; open uses selected or first till.

- **[2026-12-16 13:15 +05:30] Multi-counter POS UI (counters, POS, sales)**
  - Plan: `dashboard/docs/ai/plan.md` § Multi-counter POS.
  - `/counters` + Billing Counters tab (create/assign/archive); POS till selector + session per counter; Sales counter column/filter + return session picker.
  - erpApi: update/archive/assignments + `listPosSales.registerId`. Verified: `npm run build`.

- **[2026-12-16 12:40 +05:30] Complete employee management UX (Super Admin)**
  - `StoresStaffPage` Employees tab: name/phone/email, designation, joining date, assigned stores; post-create onboarding (Activate → Roles → Shifts).
  - Nav/command: **Employees & Roles**; erpApi create/update pass `joinedAt`.

- **[2026-12-16 11:55 +05:30] Finance & Reports live + sidebar**
  - Plan: `dashboard/docs/ai/plan.md` § Finance & Reports.
  - Rewired `FinanceReportsPage` off mock store onto report/sales/inventory APIs; `/finance` + `/reports` routes; AppShell + CommandPalette.

- **[2026-12-16 11:20 +05:30] POS keyboard shortcuts**
  - F1–F9, Esc, Ctrl+Delete, +/- ; F1 / Shortcuts button opens full list dialog.
  - Focus targets: barcode (F2), search (F3), promo (F6); hold/checkout/register/customer/held wired.

- **[2026-12-16 10:55 +05:30] POS GST + walk-in customer + promo**
  - Tax-inclusive GST after coupon/extra discount with CGST/SGST split (matches backend allocation).
  - Quick-add customer dialog (`UserPlus`) from POS cart header.
  - Promo Apply + Enter; silent revalidate when cart changes; demo code hints (FRESH10 / DAIRY50).

- **[2026-12-16 10:45 +05:30] Fix barcode Print label no-op**
  - `BarcodeLabel` used `window.open(..., 'noopener')` which returns `null` in modern browsers, so Print did nothing.
  - Open writable print window, write SVG label, call `print()`; toast if pop-ups blocked.

- **[2026-12-16 10:30 +05:30] Barcode system across Products / Inventory / POS**
  - Plan: `dashboard/docs/ai/plan.md` § Barcode System.
  - Added `jsbarcode`; `BarcodeScanInput`, `BarcodeLabel`; erpApi `suggestProductBarcode` / `getProductByBarcode`.
  - Products generate + print; Inventory scan stock-in/opening; POS scan-to-cart with API fallback.

- **[2026-12-15 16:35 +05:30] Suppliers list — backend search + pagination**
  - Debounced search (300ms) + page/limit via `/admin/suppliers/read`; Previous/Next footer.
  - Backend search also matches contactPerson, email, GSTIN.

- **[2026-12-15 16:30 +05:30] Supplier code Generate**
  - Add Supplier: manual code + **Generate** (`suggestSupplierCode` → `SUP-####`); edit keeps code read-only.

- **[2026-12-15 16:25 +05:30] Procurement (PO/GRN + Suppliers) from static-ui**
  - Nav group **Procurement**: `/procurement` (PO & GRN) + `/suppliers` (live supplier CRUD).
  - `ProcurementPage`: static-ui tabs; suppliers via `/admin/suppliers/*`; PO create uses live suppliers/products/outlets; GRN posts live `STOCK_IN` then updates local PO state.
  - Note: dedicated PO/GRN REST module remains Phase 5 — PO records persist in local ERP dataset until then.

- **[2026-12-15 16:15 +05:30] Settings UI polish**
  - `SystemSettingsPanel`: workspace summary header, sticky jump nav, refined section cards, segmented tabs, sticky save bar.
  - `AdminPage` settings title/copy + wider max width.

- **[2026-12-15 16:05 +05:30] Product form — remove weight/batch/expiry checkboxes**
  - Removed Weight-based, Track lots/batches, Require expiry from create/update dialog.
  - Save derives `isWeightBased` from KG/G; preserves existing batch/expiry flags on edit.

- **[2026-12-15 15:40 +05:30] Settings module sections**
  - `SystemSettingsPanel`: business profile, branding, INR currency, tax, invoice, receipt, POS, barcode, printer, notifications, roles → `/staff`, theme, mock reset.
  - Wired through `AdminPage` settings tab; plan `dashboard/docs/ai/plan.md`.

- **[2026-12-15 15:30 +05:30] Administration → Settings + brand identity**
  - Sidebar/CommandPalette `/settings` (`SETTING:READ`); `AdminPage` System Settings tab live via `getSettings`/`updateSettings`.
  - Brand name + logo (upload ≤200KB data URL or URL) update AppShell logo/title immediately via `patchOrganization`.
  - Plan: `dashboard/docs/ai/plan.md`. Verified: `npm run build`.

- **[2026-12-15 14:20 +05:30] Products table Stock column**
  - Stock from `/admin/inventory/balances/read` (selected outlet or summed All); 0 / low / in-stock badges vs min stock alert.
  - Page: `ProductsPage.tsx` (requires demo stock balances).

- **[2026-12-15 14:15 +05:30] Create product — Min Stock Alert**
  - Form label `Min Stock Alert *`, default `15`, helper text; CSV default 15.
  - Demo seed product upserts now refresh `minStockLevel` on re-seed (`demo/index.ts`).

- **[2026-12-15 14:10 +05:30] Products DataTable: columns, bulk delete, filters, CSV**
  - `ProductsPage` uses `DataTable` (column visibility, selection, search/sort); category/brand/archived filters; bulk archive; Bulk CSV Import + Export CSV; stock badges from balances.
  - APIs: `bulkArchiveProducts`, `importProducts`. Files: `ProductsPage.tsx`, `erpApi.ts`, `data-table.tsx`.

- **[2026-12-15 14:00 +05:30] Outlet availability override dialog**
  - Loads override via `productId` filter; availability checkbox + price/min-stock save; loading/error/default hints; scoped outlet list.
  - Page: `ProductsPage.tsx`; `erpApi.listStoreProducts({ productId })`.

- **[2026-12-15 13:55 +05:30] Products archive / unarchive**
  - Active rows: Archive; archived rows: Restore (`restoreProduct`). Show archived stays available to find restored items.
  - Page: `ProductsPage.tsx`; API: `erpApi.restoreProduct`.

- **[2026-12-15 13:50 +05:30] Products create + SKU generate + validations**
  - `ProductsPage`: create/update via `erpApi`; SKU manual or **Generate** (`suggestProductSku` → `next-sku`); red field errors; debounced search; table from list API (newest first).
  - Files: `ProductsPage.tsx`, `erpApi.ts`.

- **[2026-12-15 13:45 +05:30] Customers list filters + newest-first**
  - Sort select (Newest / Name / Code), Clear filters; create lands on top via `sortBy=newest` + search clear.
  - Page: `CustomersOffersPage.tsx`; API query via `erpApi.listCustomers`.

- **[2026-12-15 13:40 +05:30] Add Customer — sequential `CUST-####` UX**
  - Add form always shows Customer Code (auto hint); create toast includes server-assigned code (`CUST-1001`…).
  - Backend allocates sequential codes; page: `CustomersOffersPage.tsx`.


- **[2026-12-15 12:35 +05:30] Resolved dashboard merge conflicts (live auth + Customers feature)**
  - Cleared conflict markers in `useErpStore.ts`, `apiClient.ts`, `LoginPage.tsx`, `CustomersOffersPage.tsx`, `vite-env.d.ts`, `vite.config.ts`, `.env.example`, and `docs/ai/plan.md`.
  - Kept `VITE_BASE_URL` + `/admin` → `localhost:3010` proxy, credentialed `apiClient` refresh, and Zustand `clearSession` / `authUser` / `hasApiPermission`.
  - Restored Customers directory feature set: RHF+Zod, `formatPhoneMask` (`222-222-2222`), debounced server pagination, Active/Recycle tabs, `RowActionsMenu` (Edit/Archive/Restore); helpers in `lib/utils.ts`, `components/ui/row-actions-menu.tsx`, `erpApi` archive/restore.
  - Verified: no `<<<<<<<` / `=======` / `>>>>>>>` markers remain in the listed files. No commit.

- **[2026-12-15 10:55 +05:30] Customers Module Live API Integration**
  - Plan: `dashboard/docs/ai/plan.md` → `[2026-12-15] Customers Module Live API Integration`.
  - Added `apiClient` / `authApi` / `customersApi`, Vite `/api` proxy, `.env` + `vite-env.d.ts`.
  - Login now fetches JWT from `/admin/auth/login` (demo `*@store.com` / `Admin@123`).
  - `CustomersOffersPage` customers tab wired to list/search/create/collect-udhaar via React Query; offers still mock.
  - Verified: `npm run build` OK; backend smoke list customers returned 50 rows.

- **[2026-12-14 15:21 +05:30] Baseline Review & AI Docs Setup (No Code Changes)**
  - Confirmed `dashboard/` matches `static-ui/` (only difference is `dashboard/docs/`).
  - Reviewed `dashboard/package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `src/router/router.tsx`, `src/services/mockApi.ts`, `src/store/useErpStore.ts`, `src/lib/permissions.ts`, and `src/types/erp.ts`.
  - Noted `dashboard/node_modules` is not installed yet.
  - Documented baseline conventions and integration gaps in `AGENTS.md` and `AI_MEMORY.md`.

- **[2026-12-14 16:23 +05:30] SaaS Split-Screen Login Page & Client Auth Session (`@mention: dashboard/docs/ai/plan.md#phase-2`)**
  - Created `dashboard/src/pages/LoginPage.tsx` with a responsive split-screen SaaS layout:
    - **Left panel:** FreshMart ERP branding, live store uptime status pill, hero copy, interactive 3-tab telemetry preview (`POS & Billing`, `Batch & Expiry`, `Multi-Store Sync`) backed by live `useErpStore` dataset metrics, security/compliance badges, and customer quote.
    - **Right panel:** Theme toggle, workspace indicator, `Email & Password` vs `Staff PIN` mode tabs, Google/Microsoft SSO buttons, React Hook Form + Zod validated inputs with show/hide password toggle, Caps Lock warning, target branch selector, Remember Me, inline Forgot Password recovery view, 1-click Quick Demo Role sign-in presets, and login help popover.
  - Added `isAuthenticated`, `activeEmail`, `login()`, and `logout()` persisted to `freshmart_auth_v1` in `dashboard/src/store/useErpStore.ts` with `Auth` audit logging.
  - Registered `/login` in `dashboard/src/router/router.tsx`, added unauthenticated `/login` redirect, full-bleed `/login` rendering, and header Sign Out button in `dashboard/src/components/layout/AppShell.tsx`, and gated `Ctrl+K` in `dashboard/src/components/layout/CommandPalette.tsx`.
  - Verified with `cd dashboard && npm run build` (`tsc && vite build`, exit code `0`).

- **[2026-12-14 22:45 +05:30] Dashboard review and live API integration plan**
  - Updated [the dashboard plan](plan.md) to map the master plan to login, stores, staff and catalog first, then POS and operational workflows. Compared `dashboard/src` with `static-ui/src` and captured demo-session and data-integration gaps.
  - Verified `npm run build` successfully. Vite flagged a bundle over 500 kB. Dashboard source and the static reference were kept as reviewed.

- **[2026-12-15 00:16 +05:30] Phase 3 Live Backend Integration — Auth, Stores, Staff, Catalog & Contacts (`@mention: dashboard/docs/ai/plan.md#phase-3--auth-and-master-data`)**
  - **API Foundation & Vite Proxy:** Added `/admin` dev proxy in `dashboard/vite.config.ts`, `dashboard/.env.example`, `dashboard/src/vite-env.d.ts`, API types in `dashboard/src/types/api.ts`, credentialed `apiClient.ts` (in-memory `accessToken`, single in-flight `/admin/auth/refresh` deduplication, `BroadcastChannel` + `storage` cross-tab session sync, `PASSWORD_CHANGE_REQUIRED` handling), and typed wrappers in `dashboard/src/services/erpApi.ts`.
  - **Live Auth, First-Login Password Change & Scoped Shell:** Wired `App.tsx` session bootstrap (`refresh` -> `/admin/auth/me` + `queryClient.clear()` on sign-out/identity change), removed demo credentials/SSO/PIN/role-switching from `LoginPage.tsx` and `AppShell.tsx`, added forced first-login password change UI (`POST /admin/auth/change-password`), populated the outlet switcher strictly from `/admin/auth/me`, and gated sidebar/routes/CommandPalette on server permissions.
  - **Master Data Screens:** Wired `DashboardPage.tsx` (`GET /admin/stores` + `GET /admin/stores/:id`), `StoresStaffPage.tsx` (outlet CRUD + catalog overrides, staff profiles, placements, account activation, password reset, scope-checked role assignments, overnight shifts, read-only roles matrix), `ProductsPage.tsx` (server pagination, filters, nullable barcode/MRP, archive, outlet price/availability overrides), `CatalogMetaPage.tsx` (categories & brands CRUD/archive), `ProcurementPage.tsx` (suppliers CRUD/archive, hiding Phase 5 POs), and `CustomersOffersPage.tsx` (customers CRUD with Cashier restricted-field support, hiding Phase 5 Udhaar/offers).
  - **Verification:** `cd dashboard && npm run build` (`tsc && vite build`, `0` errors), and `verify_phase3_vite_proxy.ts` against live Vite proxy (`127.0.0.1:5173`) + compiled Fastify (`39010`) + PostgreSQL (`store_erp`) verifying two independent cookie-jar sessions, refresh rotation, cross-session edit visibility, Cashier restricted fields, and sign-out revocation. Real interactive browser rendering remains pending (no browser binary installed on host).
- **[2026-12-15 00:20 +05:30] Phase 3 Real-Browser Two-Window Acceptance Verification (`@mention: dashboard/docs/ai/plan.md#phase-3--auth-and-master-data`)**
  - Executed an automated two-window walkthrough in two isolated headless `Mozilla Firefox 162.0` instances (WebDriver BiDi) connected through the live Vite dev server (`127.0.0.1:5173`) to compiled Fastify + PostgreSQL (`store_erp`) after resetting `npm run db:seed -- --demo`.
  - **Checks Passed:** First-login temporary password change (`mustChangePassword: true` blocked until `POST /admin/auth/change-password`), reload session restoration, and sign-out; Owner vs. single-outlet Manager outlet visibility (`FM-CHD-01` + `FM-MOH-02` vs. `FM-CHD-01` only); Owner edit in Window 1 appearing in Manager Window 2 after refresh; and cross-tab sign-out synchronization across two tabs in the same Firefox window.
- **[2026-12-15 00:42 +05:30] Simplified Dashboard API Config & Removed Vite Dev Proxy**
  - Removed the `/admin` proxy and `VITE_DEV_PROXY_TARGET` from `dashboard/vite.config.ts`.
  - Standardized on `VITE_API_BASE_URL=http://localhost:3010` in `dashboard/.env.example` (and `dashboard/.env`), updated `src/services/apiClient.ts` (`API_CONFIG_ERROR` check preventing missing or duplicated `/admin` base URLs, `credentials: "include"`) and `src/App.tsx` (clear configuration error screen when `VITE_API_BASE_URL` is missing).
  - Verified `npm run build` and direct cross-origin browser auth (`http://localhost:5173` -> `http://localhost:3010`, `CORS_ORIGINS` allowing `http://localhost:5173`) in headless Firefox covering missing-config error UI, login, cookie-based refresh on reload, and sign-out.
- **[2026-12-15 00:55 +05:30] Reverse Proxy (`VITE_BASE_URL`) & Feature/Action Route Alignment**
  - Replaced `VITE_API_BASE_URL` with `VITE_BASE_URL` across `dashboard/.env.example`, `dashboard/.env`, `src/vite-env.d.ts`, `src/services/apiClient.ts`, and `src/App.tsx` (set to `http://localhost:5173` locally, `https://erp.example.com` in production; fails with clear configuration error when missing or `/admin`-suffixed, with no fallback URLs).
  - Configured Vite's `/admin` reverse proxy in `dashboard/vite.config.ts` to forward `/admin/...` directly to `http://localhost:3010` with paths unchanged and no `VITE_DEV_PROXY_TARGET`.
  - Updated all dashboard CRUD callers in `src/services/erpApi.ts` to `/admin/<feature>/<action>` paths (`read`, `read/:id`, `create`, `update/:id`, `archive/:id`, plus staff/store-product sub-actions) while keeping `/admin/auth/*` unchanged.
  - Verified in headless Firefox (`verify_reverse_proxy_routes.ts`): Network Tab confirmed all auth, refresh-cookie, and CRUD calls went strictly to the ERP origin proxy (`http://localhost:5173/admin/...`) with zero direct `:3010` calls.
- **[2026-12-15 10:39 +05:30] Connected Live `InventoryPage.tsx` & Two-Session Firefox Acceptance (`@mention: dashboard/docs/ai/plan.md#phase-4--inventory-and-pos-pilot`)**
  - Extended `src/services/apiClient.ts` (`headers` option + `apiTextRequest` for CSV downloads), `src/types/api.ts`, and `src/services/erpApi.ts` with live `/admin/inventory/*` callers using `VITE_BASE_URL` and `Idempotency-Key` headers.
  - Enabled `/inventory` (plus `/batches` and `/ledger` aliases) in `AppShell.tsx`, `CommandPalette.tsx`, and `router.tsx` gated on `STOCK:READ`, and added `trackBatches` / `requiresExpiry` checkboxes in `ProductsPage.tsx`.
  - Wired `InventoryPage.tsx` to live outlet-scoped balances, lots & expiry, stock ledger, CSV export, reconciliation, idempotent opening stock & movement modals (blocking write-offs/adjustments without `STOCK:APPROVE`), and batch quarantine/release.
  - Verified in two real headless Firefox sessions (`verify_inventory_two_browsers.ts`, `task-925`, exit `0`): confirmed outlet isolation (`FM-CHD-01` vs `FM-MOH-02`), Inventory Manager blocked from write-offs, Quarantine/Release, Store Manager `DAMAGED` write-off reflected in balances & ledger across both sessions, and same-key retry producing zero duplicate movements.

- **[2026-12-15 12:15 +05:30] Wired Live Offers & Discounts UI Matching `static-ui` (`@mention: dashboard/docs/ai/plan.md#offers--discounts-integration`)**
  - Added `ApiOffer`, `ApiOfferType`, `ApiOfferScope` in `src/types/api.ts` and `listOffers`, `getOffer`, `createOffer`, `updateOffer`, `archiveOffer` in `src/services/erpApi.ts`.
  - Registered `/offers` route in `src/router/router.tsx`, `Offers & Discounts` nav item in `src/components/layout/AppShell.tsx`, and command entry in `src/components/layout/CommandPalette.tsx` gated on `OFFER:READ`.
  - Updated `src/pages/CustomersOffersPage.tsx` with `Customers` / `Offers & Coupons` tabs, 3-column offer card grid, Activate/Deactivate toggle, Edit/Archive actions, and Create/Edit Offer dialog matching `static-ui/src/pages/CustomersOffersPage.tsx`.
  - Verified with `cd dashboard && npm run build` (`tsc && vite build`, exit `0`).

- **[2026-12-15 13:30 +05:30] Added Store & Staff Restore Actions & Expandable Role Permissions in `StoresStaffPage.tsx`**
  - Added `restoreStore` and `restoreStaff` in `src/services/erpApi.ts` and wired Restore buttons for archived outlets and offboarded staff in `src/pages/StoresStaffPage.tsx`, plus a placement-sync helper note in the Outlet Placements dialog and clickable `+N more` / `Show less` permission expansion on the Roles & Permissions cards.
  - Wired `activeStoreId` outlet switcher filtering into `Offers & Coupons` in `src/pages/CustomersOffersPage.tsx` (passing `storeId` to `erpApi.listOffers` and defaulting `New Offer` to the selected outlet).
  - Unified Outlet Placements, Primary Outlet, and RBAC Role Grants into a single `Access & Roles` modal in `src/pages/StoresStaffPage.tsx` for staff with login accounts (keeping `Outlet Placements` for directory-only staff).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-15 14:15 +05:30] Wired Live Audit Logs (`/audit`) in Dashboard (`@mention: dashboard/docs/ai/plan.md#audit-logs-integration`)**
  - Added `ApiAuditLog` in `src/types/api.ts`, `listAuditLogs`/`getAuditLog` in `src/services/erpApi.ts`, `/audit` route in `src/router/router.tsx`, and `Audit Logs` entries in `AppShell.tsx` and `CommandPalette.tsx` gated by `AUDIT_LOG:READ`.
  - Wired `src/pages/AdminPage.tsx` Audit Logs tab to `/admin/audit-logs/read` with `activeStoreId` outlet filtering, module filter, search, and pagination matching `static-ui`.
  - Fixed desktop sidebar scrolling in `src/components/layout/AppShell.tsx` (`lg:sticky lg:top-0 lg:h-screen lg:shrink-0`) so the sidebar stays pinned while long tables scroll.
  - Split Inventory navigation into `Current Stock` (`/inventory`), `Batch & Expiry` (`/batches`), and `Stock Ledger` (`/ledger`) in `AppShell.tsx` and `CommandPalette.tsx` matching `static-ui`.
  - Added `Batches & Expiry` column in `InventoryPage.tsx` Current Stock tab showing active batch chips, next expiry date, and a `View lots →` shortcut to Lots & Expiry.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-15 16:25 +05:30] Wired Live POS Terminal (`/pos`), Sales History (`/sales`) & Linked Returns (`/returns`) (`@mention: dashboard/docs/ai/plan.md#phase-4b--pos-terminal-sales-history--linked-returns-integration`)**
  - Added Phase 4B POS, Sale, Return, and Coupon Preview contracts in `src/types/api.ts` and endpoints (`listPosRegisters`, `createPosRegister`, `openRegisterSession`, `closeRegisterSession`, `postCashDrawerEvent`, `validatePosCoupon`, `createPosSale`, `listPosSales`, `getPosSale`, `exportPosSalesCsv`, `listPosReturns`, `createPosReturn`) in `src/services/erpApi.ts`.
  - Registered `/pos`, `/sales`, `/returns` in `src/router/router.tsx` and added `Retail Operations` (`POS Terminal`, `Sales`, `Returns & Refunds`) in `AppShell.tsx` and `CommandPalette.tsx`, with `/pos` rendered full-screen.
  - Implemented live `src/pages/PosTerminalPage.tsx` (barcode/SKU scan `F2`, category tabs, grid/list toggle, loose-weight `kg` modal, customer lookup, coupon validation, hold/recall `F4`, split/single tender checkout `F8`, cash drawer open/in/out/close, receipt preview) and `src/pages/SalesReturnsPage.tsx` (Sales Invoices & Returns tabs, invoice detail, linked partial/full return modal with `RESTOCKABLE` / `DAMAGED_DISPOSE` / `EXPIRED_DISPOSE`, CSV export).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-15 16:30 +05:30] Fixed POS Query `limit` <= 100 Validation Error (`400 Invalid query parameters`)**
  - Updated `src/pages/PosTerminalPage.tsx` to use `fetchAllPages` with `limit: 100` for `listStoreProducts` and `listStockBalances` (replacing `limit: 200` which exceeded backend Zod `.max(100)`), and removed duplicate `ApiTenderMethod`/`ApiReturnDisposition` blocks in `src/types/api.ts`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 10:35 +05:30] Added Restore (Unarchive) Buttons for Categories & Brands**
  - Added `restoreCategory` and `restoreBrand` in `src/services/erpApi.ts`.
  - Wired `Restore category` and `Restore brand` (`RotateCcw`) action buttons for archived items (`!isActive`) in `src/pages/CatalogMetaPage.tsx` gated by `CATEGORY:ARCHIVE` / `BRAND:ARCHIVE`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 11:25 +05:30] Built Live Executive Dashboard UI (`/`) Matching `static-ui`**
  - Added `ApiDashboardSummary` in `src/types/api.ts` and `getDashboardSummary` in `src/services/erpApi.ts`.
  - Replaced the Phase 1 placeholder in `src/pages/DashboardPage.tsx` with the live `static-ui` Executive Dashboard (10 KPI cards, `7d/14d/30d/90d` range selector, outlet-scoped `activeStoreId` filtering, Recharts Sales Trend AreaChart, Payment Method PieChart, Store Revenue vs. Returns BarChart, Top Categories horizontal BarChart, Top-Selling Products, Recent Transactions, Inventory Alerts, and a quick-links fallback for roles without `REPORT:READ`).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 11:40 +05:30] Removed Redundant Opening Stock Button from `InventoryPage.tsx`**
  - Removed the **Opening Stock** header button (`Stock IN` already handles adding stock and batches/expiry lots) and unused `PackagePlus` import in `src/pages/InventoryPage.tsx`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 11:47 +05:30] Added Global Thin Scrollbar Styles**
  - Added `scrollbar-width: thin` and `6px` rounded WebKit scrollbar rules using `--muted-foreground` tokens in `src/index.css` so light/dark mode scrollbars stay compact across sidebar, tables, POS, and modals.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 11:51 +05:30] Enabled Optional Expiry & Batch Tracking Controls Across Products & Stock IN**
  - Added `trackBatches` (default `true`) and `requiresExpiry` (default `false`) form fields and checkboxes in `src/pages/ProductsPage.tsx` (and defaulted CSV imports to `trackBatches: true, requiresExpiry: false`), so new products support optional Batch # + Expiry Date on Stock IN.
  - Updated `src/pages/InventoryPage.tsx` inbound Stock Movement UI to label optional expiry dates clearly (`Expiry Date (optional)`) and show a helpful note for legacy unbatched products.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:02 +05:30] Reordered Sidebar Sequence & Added Eye Toggle to Password Fields**
  - Reordered `NAV_GROUPS` in `src/components/layout/AppShell.tsx` to match `static-ui` (`Overview`, `Retail Operations` including `Customers` & `Offers & Discounts`, `Inventory` starting with `Products` & `Categories & Brands` then `Current Stock`, `Batch & Expiry`, `Stock Ledger`, `Procurement`, `Business Management`, `Administration`).
  - Added reusable `PasswordInput` with `Eye`/`EyeOff` toggle in `src/components/ui/input.tsx` and wired it into `StoresStaffPage.tsx` (Activate Portal Login & Reset Password modals) and `LoginPage.tsx` (New Password & Confirm New Password fields).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:20 +05:30] Switched Products Import, Template & Export from CSV to Excel (`.xlsx`)**
  - Installed `xlsx` in `dashboard/package.json` and updated `src/pages/ProductsPage.tsx` (`Bulk Excel Import`, `Export Excel`, `.xlsx` template download, `.xlsx`/`.xls` workbook parsing via `XLSX.read` & `XLSX.writeFile`).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:33 +05:30] Converted All Remaining CSV Exports to Excel (`.xlsx`)**
  - Added `exportToExcel` and `exportCsvTextToExcel` helpers in `src/lib/utils.ts` powered by `xlsx`.
  - Switched **Stock Ledger** (`src/pages/InventoryPage.tsx` -> `Export Ledger Excel`), **Sales** (`src/pages/SalesReturnsPage.tsx` -> `Export Excel`), and **Reports** (`src/pages/FinanceReportsPage.tsx` -> `Export Excel`) to download `.xlsx` workbooks instead of `.csv`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:45 +05:30] Added Register Shifts / Cash Close Report Tab in `SalesReturnsPage.tsx`**
  - Updated `ApiRegisterSession` in `src/types/api.ts` and added `listPosSessions` in `src/services/erpApi.ts`.
  - Added **Register Shifts** tab in `src/pages/SalesReturnsPage.tsx` showing open/closed till shifts with outlet, counter, and status filters, opening float, net cash flow, expected vs. counted cash, variance highlighting, close notes, and **Export Shift Excel** (`.xlsx`).
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:50 +05:30] Fixed Returns Table Rendering Inside Register Shifts Tab**
  - Narrowed the `tab === 'sales' ? ... : ...` fallback in `src/pages/SalesReturnsPage.tsx` to `tab === 'returns' ? ... : null` so the Returns table no longer renders above the Register Shifts table.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:53 +05:30] Pre-Filled Editable Counted Cash on Close Cash Register**
  - Updated `src/pages/PosTerminalPage.tsx` to pre-fill `closingCash` with `openSession.liveDrawerCash` when the Cash Register dialog opens (and default empty input to `liveDrawerCash` rather than `0`) while remaining fully editable.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 13:55 +05:30] Closed Cash Register Modal Automatically After Opening a Session**
  - Added `setRegisterModalOpen(false)` in `openSessionMut.onSuccess` in `src/pages/PosTerminalPage.tsx` so opening a register returns straight to billing instead of immediately switching to the close-register form.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 15:45 +05:30] Increment Quantity on Repeated Barcode Scan in Stock Movement Modal**
  - Updated `applyScannedProductToMovement` in `src/pages/InventoryPage.tsx` so scanning the same barcode/SKU again increments `Quantity` (`1 -> 2 -> 3...`), while scanning a different product switches to it and resets `Quantity` to `1`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 16:04 +05:30] Fixed Product Barcode Label Printing (`BarcodeLabel.tsx`)**
  - Replaced `window.open` popup printing in `src/components/barcode/BarcodeLabel.tsx` with a hidden `<iframe>` print flow that reuses the already-rendered DOM SVG (`svgRef.current.outerHTML`), preventing popup-blocker failures and blank detached-SVG previews.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 16:07 +05:30] Fixed Walk-in Customer Display in POS Terminal (`PosTerminalPage.tsx`)**
  - Updated `customerDisplay` in `src/pages/PosTerminalPage.tsx` to show `'Walk-in Customer'` when `selectedCustomer` is `null` instead of an empty string, so selecting or clearing back to **Walk-in Customer** visibly displays it in the billing panel while still switching to the search prompt on focus.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 16:12 +05:30] Wired Backend Search & Brand Filtering in Product Catalog (`ProductsPage.tsx`)**
  - Added optional controlled `searchValue` / `onSearchChange` props to `src/components/ui/data-table.tsx` so server-side search bypasses TanStack's client-side `globalFilter`.
  - Updated `src/pages/ProductsPage.tsx` to pass debounced `search` (name, SKU, EAN barcode), `brandId`, and `categoryId` directly to `GET /admin/products/read` (`erpApi.listProducts`) instead of filtering only client-side.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 18:07 +05:30] Added Permanent Product Delete Action & Confirmation Dialog (`ProductsPage.tsx`)**
  - Added `deleteProduct` in `src/services/erpApi.ts`.
  - Added a row-level **Delete product permanently** (`Trash2`) button and confirmation modal in `src/pages/ProductsPage.tsx` (with an **Archive Instead** option and clear history guard notice), and renamed the bulk action button to **Archive (N)**.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-16 18:12 +05:30] Wired Dynamic Organization Branding on Login Page (`LoginPage.tsx`)**
  - Added `getPublicBranding` in `src/services/erpApi.ts` calling `GET /admin/auth/branding` (`skipAuthRefresh: true`).
  - Updated desktop and mobile brand headers in `src/pages/LoginPage.tsx` to render the active organization's `brandLogoUrl` (or 2-letter initials fallback) and `brandName` matching `AppShell.tsx`.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-17 12:45 +05:30] Made `sku`, `purchasePrice`, `taxRate`, and `minStockLevel` Optional in Product Form & Excel Import**
  - Updated `productSchema`, form labels, `saveMut`, `parseProductExcel`, and `confirmCsvImport` in `src/pages/ProductsPage.tsx` (plus `erpApi.ts` types) so only `name`, `category`, `brand`, `unit`, and `sellingPrice` are required; blank `sku` auto-generates on the backend, `purchasePrice`/`minStockLevel` default to `0`, and blank `taxRate` uses the category default GST.
  - Verified with `cd dashboard && npm run build`.

- **[2026-12-17 12:55 +05:30] Auto-Create Missing Categories & Brands During Excel Product Import (`ProductsPage.tsx`)**
  - Updated `confirmCsvImport` in `src/pages/ProductsPage.tsx` to automatically create any non-existent category (`erpApi.createCategory`) or brand (`erpApi.createBrand`) found in the uploaded Excel rows before calling `importProducts`, and invalidate `['categories']` & `['brands']` queries on success.
  - Verified with `cd dashboard && npm run build`.
