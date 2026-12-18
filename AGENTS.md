# Repository Agent Rules (`store-erp`)

## 1. Workspace Structure & Reference Policy

- `static-ui/` — **Read-only UI/UX reference.** Never edit or delete files inside `static-ui/`.
- `dashboard/` — Active frontend application (FreshMart Grocery ERP & POS).
- `backend/` — Active backend REST API (Fastify + TypeScript + Prisma + PostgreSQL).

## 2. Strict Folder & Coding Conventions

**Do NOT add new top-level folders, invent new architectural layers, or change the existing folder structure.** Always follow the existing folder layout and coding flow in `backend/` and `dashboard/`.

### Before writing or generating code

- Read the relevant plan and find the nearest existing feature first. Reuse its types, helpers, authentication, commands and folder conventions. Add feature folders under the existing parent path when needed. Keep one implementation of each business rule.
- Use descriptive names and normal formatting. Use `camelCase` for TypeScript identifiers and ordinary modules, `PascalCase` for types and React components, `SCREAMING_SNAKE_CASE` for Prisma enum members and stable error codes, and lowercase or kebab-case for route URL segments. Follow the local convention when extending an existing file.
- Keep changes limited to the requested feature. Preserve existing tests, API behavior, migrations and unrelated working changes. Keep extra dependencies, configuration changes and formatting churn outside the patch unless the task calls for them.
- Edit source files. Regenerate derived artifacts using the existing commands. Never hand-edit `backend/generated/prisma/` or either application's `dist/` output. Keep incidental generated output out of the patch, including files already tracked under `backend/dist/`, unless updating the committed build is explicitly requested.

### Backend folders and filenames

| Path | What belongs there |
| --- | --- |
| `src/bin/www.ts`, `src/app.ts` | Runtime entry point and Fastify app setup. |
| `src/plugins/`, `src/types/` | Fastify plugins such as `authPlugin.ts` and their `.d.ts` augmentations. Keep an existing augmentation in its current location. |
| `src/routes/<scope>/index.ts` | Scope registration, such as `admin/index.ts` or `common/index.ts`. |
| `src/routes/<scope>/<feature>/index.ts` | Feature registration and action prefixes. Use `read.ts` for reads, `write.ts` for related CRUD writes, named subfeature files such as `assignments.ts` and `shifts.ts`, and named auth files such as `login.ts` and `changePassword.ts`. |
| `src/schemas/<scope>/<feature>/<feature>.schema.ts` | Zod request schemas for query, path params and body. Use names such as `createProductSchema` and `productListQuerySchema`. |
| `src/services/<domain>/` | Shared or transaction-heavy domain logic in files such as `inventory/stockService.ts` and `auth/sessionService.ts`. Keep HTTP response handling in routes. |
| `src/lib/`, `src/utils/`, `src/views/`, `src/middleware/` | Existing infrastructure, small shared utilities, templates and middleware respectively. Keep mail and context logging under their existing `src/services/` domains. Keep queues and workers in the existing paths when they enter scope. |
| `src/test/smoke/`, `src/test/integration/<feature>/`, `src/test/unit/<feature>/` | Executable startup, integration and unit tests. Follow names such as `startup.ts`, `passwordFlow.ts`, and `decimalAndDate.ts`. Create a test directory when its first test is needed. |
| `prisma/schema.prisma`, `prisma/migrations/` | Model source and migration history. Use an additive migration with a descriptive snake_case suffix for schema changes. Preserve applied migrations. |
| `prisma/seed/index.ts`, `prisma/seed/<domain>/index.ts` | One orchestrator with seed files under `organization/`, `rbac/`, `admin/`, and `demo/`. Follow the same domain layout for additions. |

### Backend API and database rules

- Use TypeScript ESM with the existing `NodeNext` configuration. Use `.js` extensions for relative runtime imports in backend TypeScript and `import type` for type-only imports.
- Keep the `<scope>/<feature>/<action>` URL pattern. For example, stores use `GET /admin/stores/read`, `GET /admin/stores/read/:id`, `POST /admin/stores/create`, `PATCH /admin/stores/update/:id`, and `POST /admin/stores/archive/:id`. Nested features follow the same order, such as `/admin/inventory/movements/create/:storeId`. Use `PUT` where the existing contract replaces or upserts a resource. Auth keeps `/admin/auth/<action>`.
- Use `verifySession` and `authorizeAction` in protected route pre-handlers. Enforce organization and authorized outlet scope on list/search, detail, exports, writes and all referenced IDs. Scope the query and related records before returning data. Keep Swagger annotations and dashboard callers in sync with route changes.
- Validate input with Zod, expose explicit response fields, use the feature's established response shape, and log through `fastify.adminLogger`, `userLogger` or `commonLogger`. Keep credentials, tokens and unnecessary personal fields out of logs and response bodies.
- Keep authoritative pricing, totals, stock, permissions and business dates in the backend. Use existing decimal helpers for quantities and money, preserve the existing wire format, and serialize `BigInt` IDs as strings. Use the established transaction, audit, locking and idempotency flows for posted stock or POS changes. Correct posted records through the documented reversal or adjustment workflow.
- Generate Prisma with `npm run db:generate` after changing the schema. Align constraints in the schema and migration SQL. Verify migration and seed changes against disposable PostgreSQL, including an upgrade fixture when existing records are affected.
- Use `npm run db:seed` for master data only. The explicit `--bootstrap-admin` option is create-only and leaves existing credentials, account status and grants as they are. Load sample data only with `--demo`. Both options use the same package command.

### Dashboard folders and filenames

| Path | What belongs there |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Bootstrap and app providers, including TanStack Query, router and toaster. |
| `src/router/router.tsx` | TanStack route definitions and access guards. |
| `src/pages/<Feature>Page.tsx` | Screen and feature composition, such as `InventoryPage.tsx`. |
| `src/components/layout/` | App-wide layout components such as `AppShell.tsx` and `CommandPalette.tsx`. |
| `src/components/ui/` | Shared primitives in kebab-case files, such as `button.tsx` and `data-table.tsx`. Keep reusable feature components in `src/components/<feature>/` with `PascalCase.tsx` filenames when needed. |
| `src/services/apiClient.ts`, `src/services/erpApi.ts` | Shared transport and session handling in `apiClient.ts`, typed endpoint functions in `erpApi.ts` or a domain module under `src/services/` if the feature needs it. |
| `src/types/api.ts`, `src/types/erp.ts` | Live request and response contracts in `api.ts`, dashboard domain and legacy demo types in `erp.ts`. |
| `src/store/useErpStore.ts`, `src/lib/`, `src/data/` | Zustand session/UI state, shared utilities and permissions, and legacy demo fixtures respectively. |

### Dashboard integration rules

- Use strict TypeScript, the `@/` import alias, existing UI components and Tailwind semantic tokens. Follow existing React Hook Form + Zod and TanStack Router/Query/Table patterns.
- Use `VITE_BASE_URL` as the only dashboard API origin setting. Give it the ERP origin, with `/admin/...` in endpoint paths. Keep its declaration in `src/vite-env.d.ts` and example in `.env.example`. The existing local Vite proxy and production reverse proxy forward `/admin` to Fastify. Surface a missing base URL as a configuration error.
- Route live requests through `apiClient.ts` and typed API callers. Reuse cookie-based refresh, concurrent refresh coordination, first-login password change handling, and the existing access-token storage behavior.
- Keep server data in TanStack Query. Include relevant outlet, filters and pagination in query keys, invalidate affected data after writes, and clear protected cached data on session or identity change. Use Zustand for session and UI state. Keep mock data limited to screens still explicitly in demo mode.
- Render authorized actions from backend permissions and handle loading, empty, validation, conflict and access-denied states. Verify route and screen changes through their normal entry points. A dashboard permission check guides the UI. Fastify enforces access.

## 3. Memory, Task Tracking & Planning Rules

1. **Project Memory (`AI_MEMORY.md`)**
   - Read `AI_MEMORY.md` at the start of work.
   - Update `AI_MEMORY.md` whenever persistent facts change (architecture decisions, API contracts, RBAC mapping, env requirements, resolved bugs/gotchas).

2. **Completed Task Log (`current-task.md`) with Timestamp**
   - For **any** change in `backend/`, append/update an entry with an explicit timestamp in `backend/docs/ai/current-task.md`.
   - For **any** change in `dashboard/`, append/update an entry with an explicit timestamp in `dashboard/docs/ai/current-task.md`.
   - Required format: `[YYYY-MM-DD HH:MM TZ]` + concise summary of what was done, files touched, and verification result.

3. **Major Changes Plan (`plan.md`) with Mention**
   - For **major changes** (new Prisma models/migrations, new ERP API modules, auth/RBAC changes, replacing `mockApi` with live backend APIs, cross-module refactors), document and mention the plan first in:
     - `backend/docs/ai/plan.md` (for backend major changes)
     - `dashboard/docs/ai/plan.md` (for dashboard major changes)
   - Link/mention the plan entry from the corresponding `current-task.md` when executed.

## 4. Safety & Verification

- Never commit or expose `.env` secrets; keep `.env.example` synchronized with required env vars.
- Do not install unnecessary dependencies or alter existing build/tsconfig structure unless explicitly planned.
- Verify backend changes with `cd backend && ./node_modules/.bin/tsc --noEmit` (or `npm run build`) and dashboard changes with `npm run build`.
- Run `npm run test:smoke` after a backend build when startup or deployment behavior changes. Run the affected suites under `src/test/` for changed domain behavior. Use a disposable database for tests that seed or mutate records.
- Review `git diff --check` and the changed file list before handoff. State what was verified and any checks still pending.
