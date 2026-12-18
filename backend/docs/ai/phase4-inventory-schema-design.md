# Phase 4A Inventory Database Design & Reconciliation Specification (`backend`)

> Status: **Reviewed draft. Production policy confirmation and implementation are pending.**  
> References: [Master plan](plan.md) · [Phase 1 schema design](phase1-schema-design.md) · [Prisma schema](../../prisma/schema.prisma) · [RBAC seed](../../prisma/seed/rbac/index.ts)

## Review disposition for Agy

Use these recommendations for implementation and tests after the design is approved. The production policies below need client confirmation.

| Decision | Phase 4A recommendation |
| --- | --- |
| Tracking | Default both flags to `false` for existing and new products. Enable them explicitly on the catalog before opening stock. Review sample packaged and perishable SKUs with the client and require the labeled expiry/use-by date wherever `requiresExpiry` is set. |
| Expiry | Calculate sellability from the outlet's **local calendar date**. Until the client signs off on label handling, use the conservative pilot default of blocking expiry/use-by lots from the start of the labeled date. Keep `bestBeforeDate` separate if captured. An overnight reporting cutoff must never extend sellability. Preserve the label meaning and confirm any month-only or time-specific interpretation with the client. [FSSAI date-marking definitions](https://www.fssai.gov.in/docs/food-law/regulations/Comp_Labelling%20Display_Version%20VIII_09_09_2025.pdf#page=3) |
| Business date | Use `00:00` as the development fallback and test a separate outlet at `04:00`. Get the actual production reporting cutoff before pilot opening stock and reporting are posted. Persist the derived business date at posting time. |
| Quantities | Require whole quantities for count-based `PCS`, `PACK`, `BOX`, and `DOZEN`. Permit up to three decimal places for supported measured units. Validate decimal scale before writing and reject units configured inconsistently with how they are sold. |
| Write-offs and count corrections | Inventory managers can receive stock and quarantine batches. Require a Store Manager or Owner with `stock.approve` to post write-offs and count corrections directly for the pilot. If the client needs formal submission and separate approval or threshold rules, specify that workflow before granting broader write access. |
| Held carts and reservations | Held carts should leave stock available and revalidate on resume and checkout. Keep reservations unused in 4A. If a later workflow needs them, design expiry and batch allocation first. |

### Required design corrections before migration

1. **Claim the idempotency key first.** Authorize the request, then claim/check the scoped key inside the transaction before validating mutable stock or taking balance locks. Store the actor and a canonical fingerprint consistently. A successful twin request must replay the original result even when its first execution sold the last unit. Persist the final response in the same transaction as the ledger and audit. Keep the key or a durable source-operation uniqueness guard after any response retention period so a delayed retry cannot post stock again.
2. **Allow one opening posting per outlet and SKU.** Include all opening lots for that SKU in the same operation, lock the balance row, and check for any prior movement for that outlet/SKU. A new key must not let an operator post the same opening stock twice. Correct subsequent counts through a named adjustment. Add a separate stable import-line identity later if the client needs to split one opening count across multiple files or requests.
3. **Define batch costing before merging receipts.** A repeated lot code with the same expiry can arrive at a different cost. If 4A uses pooled lot cost, blend the incoming cost with the cost of the lot's *remaining* units and use that cost for later lot depletion. Keep receipt cost in each inflow movement, use higher internal unit-cost precision than receipt currency display, and define the rounding and outlet-average rules. Verify the remaining value after a partial depletion and a second receipt at a different cost.
4. **Make nullable checks explicit.** In the batch-movement SQL `CHECK`, explicitly require both quantity snapshots to be non-null when `batchId` exists. Numeric comparisons alone can evaluate to SQL `UNKNOWN`, which does not reject the row. Use the same physical/sellable formula on reads and allocation, return zero sellable quantity when no lot qualifies, and validate the tracked/untracked movement rules under the product/outlet lock.

Extend the verification matrix with midnight expiry independent of a `04:00` reporting cutoff, a stocked SKU with no qualifying lots, concurrent same-key last-unit replay, repeat opening with a different idempotency key, missing batch snapshots, and repeated-lot valuation. Include an inventory manager's attempted write-off and the authorized manager's posting.

## Scope Split Within Phase 4

Per [plan.md](plan.md), Phase 4 rolls out in two database stages so inventory posting, FEFO batch rules, concurrency locking, idempotency, and midnight reconciliation are verified before cash registers and POS checkout depend on them:

| Stage | Scope | Models Covered |
| --- | --- | --- |
| **Phase 4A (This Design)** | Opening stock, outlet balances, tracked lots/expiry, append-only ledger, idempotency, inventory RBAC | `Product` tracking flags, `StockBalance`, `StockBatch`, `StockMovement`, `IdempotencyRecord` |
| **Phase 4B (Follows 4A Verification)** | Registers, till sessions, document sequences, POS checkout, receipts, linked returns | `Register`, `RegisterSession`, `DocumentSequence`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, `SalesReturnItem` |

Stage 4A establishes ledger references and stock allocation rules for later POS checkout, goods receipts and inter-outlet transfers.

---

## 1. Phase 4A Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    Organization ||--o{ StockBalance : scopes
    Store ||--o{ StockBalance : holds
    Product ||--o{ StockBalance : stocked_at

    StockBalance ||--o{ StockBatch : tracks_lots
    StockBalance ||--o{ StockMovement : records_ledger
    StockBatch |o--o{ StockMovement : lot_movements

    Organization ||--o{ StockBatch : scopes
    Organization ||--o{ StockMovement : scopes
    Admin ||--o{ StockMovement : actor

    Organization ||--o{ IdempotencyRecord : scopes
    Store |o--o{ IdempotencyRecord : optional_outlet
    Admin ||--o{ IdempotencyRecord : initiated_by
```

> **Composite Tenant & Outlet Integrity Rule (Continued from Phase 1):**  
> `StockBalance` exposes `@@unique([organizationId, storeId, productId])`, and `StockBatch` exposes `@@unique([organizationId, storeId, productId, id])`. Both `StockBatch` and `StockMovement` enforce composite foreign keys back to `StockBalance` and `StockBatch` so a batch or movement row can never reference a different organization, outlet, or product at the PostgreSQL level.

---

## 2. Field, Constraint & Index Specification

### 2.1 Additive `Product` Tracking Fields (`backend/prisma/schema.prisma`)

Add two inventory policy columns to `Product`:

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `trackBatches` | `Boolean @default(false)` | `false` = unbatched balance-only SKU (e.g., loose bulk produce); `true` = lot-tracked SKU requiring `StockBatch` records for every stock inflow/outflow. |
| `requiresExpiry` | `Boolean @default(false)` | When `true`, inflows (`OPENING`, `STOCK_IN`, `PURCHASE_GRN`, `TRANSFER_IN`) must supply `expiryDate`. |

- **Database Check Constraint (SQL migration):**
  - `CONSTRAINT "Product_requiresExpiry_requires_trackBatches" CHECK (NOT "requiresExpiry" OR "trackBatches")`
- **Mode-Change Guard (Application Rule):**
  - Reject updating `Product.trackBatches` (or disabling `requiresExpiry`) once any `StockMovement` or `StockBatch` with `remainingQty > 0` exists for that product, unless migrated through a dedicated zero-out and re-opening adjustment workflow.
- **Additive Relations on Existing Models:**
  - `Organization`: `stockBalances`, `stockBatches`, `stockMovements`, `idempotencyRecords`
  - `Store`: `stockBalances`, `stockBatches`, `stockMovements`, `idempotencyRecords`
  - `Product`: `stockBalances`, `stockBatches`, `stockMovements`
  - `Admin`: `stockMovements`, `idempotencyRecords`

---

### 2.2 New Phase 4A Enums

#### `StockBatchStatus`
| Value | Meaning | Eligible for Sale / Outbound Dispatch? |
| --- | --- | --- |
| `ACTIVE` | Physical stock in active sellable lot | **Yes**, provided `remainingQty > 0` and `(expiryDate IS NULL OR expiryDate > outletCalendarDate)` under the proposed pilot policy |
| `QUARANTINED` | Temporarily held for quality/expiry inspection | **No** (excluded from sellable allocation until released to `ACTIVE` or written off) |
| `DEPLETED` | Lot has `remainingQty = 0` after sales, transfers, or write-offs | **No** |

> **Why Expiry Is Evaluated Against `expiryDate` Instead of a Stored `EXPIRED` Batch Status:**  
> Evaluate expiry/use-by eligibility from the outlet-local calendar date inside the allocation transaction. Under the proposed pilot policy the lot is blocked from local midnight at the start of its labeled expiry date. The reporting cutoff only determines the movement's `businessDate`. Posting an `EXPIRED` movement reduces both lot quantity and physical on-hand stock.

#### `StockMovementType`
Matches planned ERP flows and dashboard ledger types:

| Value | Direction / Sign Rule (SQL `CHECK`) | Batch Rule (when `trackBatches = true`) | Purpose |
| --- | --- | --- | --- |
| `OPENING` | `movementQty > 0` | Creates/increments batch | Opening balance import during store/catalog onboarding |
| `STOCK_IN` | `movementQty > 0` | Creates/increments batch | Authorized manual stock addition / replenishment |
| `PURCHASE_GRN` | `movementQty > 0` | Creates/increments batch | Phase 5 goods receipt against supplier PO |
| `TRANSFER_IN` | `movementQty > 0` | Creates/increments destination batch | Phase 5 inter-outlet transfer receipt |
| `RETURN_IN` | `movementQty > 0` | Restores/creates batch (if restockable) | Stage 4B sellable customer return |
| `STOCK_OUT` | `movementQty < 0` | Deducts specified/FEFO batch | Authorized manual stock removal |
| `SALE` | `movementQty < 0` | Deducts FEFO batches | Stage 4B POS checkout deduction |
| `TRANSFER_OUT` | `movementQty < 0` | Deducts specified/FEFO batch | Phase 5 inter-outlet transfer dispatch |
| `RETURN_OUT` | `movementQty < 0` | Deducts specified batch | Phase 5 supplier return dispatch |
| `DAMAGED` | `movementQty < 0` | Deducts specified batch (FEFO fallback only if unbatched) | Physical damage write-off |
| `EXPIRED` | `movementQty < 0` | Deducts expired batch (ignores active expiry guard!) | Physical removal/write-off of expired lot |
| `MISSING` | `movementQty < 0` | Deducts specified/FEFO batch | Shrinkage / pilferage cycle-count write-off |
| `ADJUSTMENT` | `movementQty <> 0` | Increases or deducts specified batch | Audited physical count reconciliation variance |

#### `StockReferenceType`
| Value | Usage |
| --- | --- |
| `OPENING_IMPORT` | Opening stock load or batch import |
| `MANUAL_ADJUSTMENT` | Inventory screen Stock IN / Stock OUT / Cycle Count / Batch Quarantine write-off |
| `POS_SALE` | Stage 4B committed `Sale` |
| `SALES_RETURN` | Stage 4B committed `SalesReturn` |
| `GOODS_RECEIPT` | Phase 5 committed `GoodsReceipt` |
| `SUPPLIER_RETURN` | Phase 5 committed `SupplierReturn` |
| `STOCK_TRANSFER` | Phase 5 `StockTransfer` dispatch or receipt |

---

### 2.3 `StockBalance` (Outlet-Product Stock Snapshot)

One row per `(storeId, productId)`. Holds the authoritative outlet-level physical on-hand count and lock point for concurrent stock mutations.

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `storeId` | `Int` | Composite FK `(organizationId, storeId)` -> `Store(organizationId, id)` `ON DELETE RESTRICT` |
| `productId` | `Int` | Composite FK `(organizationId, productId)` -> `Product(organizationId, id)` `ON DELETE RESTRICT` |
| `onHandQty` | `Decimal @default(0) @db.Decimal(12, 3)` | Physical non-written-off quantity in the outlet (`>= 0`) |
| `reservedQty` | `Decimal @default(0) @db.Decimal(12, 3)` | Reserved for pending outbound dispatches/holds (`>= 0`, `<= onHandQty`) |
| `averageCost` | `Decimal @default(0) @db.Decimal(14, 4)` | Weighted moving average unit cost at this outlet (`>= 0`) |
| `version` | `Int @default(1)` | Monotonically incremented on each atomic mutation (`>= 1`) |
| `lastMovementAt` | `DateTime?` | UTC timestamp of latest movement |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Unique Constraints & Indexes:**
  - `@@unique([storeId, productId])`
  - `@@unique([organizationId, storeId, productId])` (composite parent key for `StockBatch` & `StockMovement`)
  - `@@index([organizationId, storeId, onHandQty])`
  - `@@index([organizationId, productId])`
- **SQL CHECK Constraints:**
  - `"onHandQty" >= 0`
  - `"reservedQty" >= 0`
  - `"reservedQty" <= "onHandQty"`
  - `"averageCost" >= 0`
  - `"version" >= 1`

---

### 2.4 `StockBatch` (Tracked Lots & Expiry)

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `storeId` | `Int` | Store ID |
| `productId` | `Int` | Product ID; composite FK `(organizationId, storeId, productId)` -> `StockBalance(organizationId, storeId, productId)` `ON DELETE RESTRICT` |
| `batchNumber` | `String` | Normalized trimmed uppercase lot code (unique per `(storeId, productId)`) |
| `mfgDate` | `DateTime? @db.Date` | Optional manufacturing date |
| `expiryDate` | `DateTime? @db.Date` | Labeled expiry/use-by date (mandatory when `Product.requiresExpiry = true`). A best-before date, if captured, is separate. |
| `receivedQty` | `Decimal @db.Decimal(12, 3)` | Cumulative quantity received into this batch (`> 0`) |
| `remainingQty` | `Decimal @db.Decimal(12, 3)` | Current physical quantity remaining in this batch (`>= 0`, `<= receivedQty`) |
| `costPrice` | `Decimal @db.Decimal(14, 4)` | Weighted unit cost of the remaining stock in this lot (`>= 0`) |
| `status` | `StockBatchStatus @default(ACTIVE)` | `ACTIVE | QUARANTINED | DEPLETED` |
| `quarantineReason` | `String?` | Required when `status = QUARANTINED` |
| `receivedAt` | `DateTime @default(now())` | UTC receipt timestamp (FEFO tie-breaker for equal/null `expiryDate`) |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Unique Constraints & Indexes:**
  - `@@unique([storeId, productId, batchNumber])`
  - `@@unique([organizationId, storeId, productId, id])` (composite FK target for `StockMovement`)
  - `@@index([storeId, productId, status, expiryDate, receivedAt, id])` — FEFO lock & allocation index
  - `@@index([organizationId, storeId, expiryDate])` — Expiry alert queries
- **SQL CHECK Constraints:**
  - `"receivedQty" > 0`
  - `"remainingQty" >= 0`
  - `"remainingQty" <= "receivedQty"`
  - `"costPrice" >= 0`
  - `"mfgDate" IS NULL OR "expiryDate" IS NULL OR "expiryDate" >= "mfgDate"`
  - `("status" <> 'DEPLETED' OR "remainingQty" = 0)`
  - `("status" <> 'QUARANTINED' OR ("quarantineReason" IS NOT NULL AND length(btrim("quarantineReason")) > 0))`

> **Duplicate `batchNumber` Handling:**  
> If a subsequent receipt reuses the lot with matching expiry metadata, increment both quantities and apply the weighted-cost rule. A depleted lot can return to `ACTIVE` if it passes eligibility checks. A quarantined lot stays quarantined. On conflicting expiry dates return `409 BATCH_EXPIRY_MISMATCH`.

---

### 2.5 `StockMovement` (Append-Only Audit Ledger)

`StockMovement` rows are strictly **append-only**: application code must never execute `UPDATE` or `DELETE` against `StockMovement`. Any human error is corrected by posting a compensating reversal/adjustment movement with an explicit actor and reason.

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Monotonic ledger sequence ID (serialized as string in JSON API) |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `storeId` | `Int` | Store ID |
| `productId` | `Int` | Product ID; composite FK `(organizationId, storeId, productId)` -> `StockBalance` `ON DELETE RESTRICT` |
| `batchId` | `Int?` | Nullable FK; when present, composite FK `(organizationId, storeId, productId, batchId)` -> `StockBatch` `ON DELETE RESTRICT` |
| `movementType` | `StockMovementType` | Event classification |
| `previousQty` | `Decimal @db.Decimal(12, 3)` | Outlet `StockBalance.onHandQty` immediately prior to this entry (`>= 0`) |
| `movementQty` | `Decimal @db.Decimal(12, 3)` | Signed delta (`<> 0`) |
| `updatedQty` | `Decimal @db.Decimal(12, 3)` | Outlet `StockBalance.onHandQty` immediately after this entry (`= previousQty + movementQty`, `>= 0`) |
| `batchPreviousQty` | `Decimal? @db.Decimal(12, 3)` | Batch `remainingQty` before this entry (required when `batchId IS NOT NULL`) |
| `batchUpdatedQty` | `Decimal? @db.Decimal(12, 3)` | Batch `remainingQty` after this entry (`= batchPreviousQty + movementQty`) |
| `unitCost` | `Decimal @db.Decimal(14, 4)` | Incoming unit cost on inflows or cost allocated on outflows (`>= 0`) |
| `reason` | `String` | Mandatory non-empty human/system reason (`length(btrim("reason")) > 0`) |
| `referenceType` | `StockReferenceType?` | Source workflow domain (`OPENING_IMPORT`, `MANUAL_ADJUSTMENT`, `POS_SALE`, etc.) |
| `referenceId` | `String?` | Opaque source transaction ID (e.g., `Sale.id`, `GoodsReceipt.id`, `StockTransfer.id`) |
| `referenceNo` | `String?` | Human-readable voucher/invoice/import ref (e.g., `OPEN-CHD-2612-001`, `INV-...`) |
| `idempotencyKey` | `String?` | Request key when triggered by an idempotent mutation endpoint |
| `actorAdminId` | `Int` | Composite FK `(organizationId, actorAdminId)` -> `Admin(organizationId, id)` `ON DELETE RESTRICT` |
| `actorName` | `String` | Actor name snapshot at posting time |
| `occurredAt` | `DateTime @default(now())` | Authoritative UTC instant |
| `businessDate` | `DateTime @db.Date` | Store-local business date derived from `occurredAt` + effective cutoff |
| `createdAt` | `DateTime @default(now())` | Insert timestamp (no `updatedAt` — immutable) |

- **Indexes:**
  - `@@index([storeId, productId, id])` — Ordered ledger chain per outlet SKU
  - `@@index([storeId, businessDate, id])` — Daily/shift reconciliation queries
  - `@@index([organizationId, storeId, movementType, occurredAt])` — Filtered ledger views & exports
  - `@@index([batchId, id])` — Lot movement trace
  - `@@index([referenceType, referenceId])` — Trace source document to stock entries
- **SQL CHECK Constraints:**
  - `"movementQty" <> 0`
  - `"previousQty" >= 0`
  - `"updatedQty" >= 0`
  - `"updatedQty" = "previousQty" + "movementQty"`
  - `"unitCost" >= 0`
  - `length(btrim("reason")) > 0`
  - Direction checks:
    - `("movementType" NOT IN ('OPENING', 'STOCK_IN', 'PURCHASE_GRN', 'TRANSFER_IN', 'RETURN_IN') OR "movementQty" > 0)`
    - `("movementType" NOT IN ('STOCK_OUT', 'SALE', 'TRANSFER_OUT', 'RETURN_OUT', 'DAMAGED', 'EXPIRED', 'MISSING') OR "movementQty" < 0)`
  - Batch snapshot consistency check:
    - `("batchId" IS NULL AND "batchPreviousQty" IS NULL AND "batchUpdatedQty" IS NULL) OR ("batchId" IS NOT NULL AND "batchPreviousQty" IS NOT NULL AND "batchUpdatedQty" IS NOT NULL AND "batchPreviousQty" >= 0 AND "batchUpdatedQty" >= 0 AND "batchUpdatedQty" = "batchPreviousQty" + "movementQty")`

---

### 2.6 `IdempotencyRecord` (Transaction-Scoped Retry & Conflict Guard)

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `storeId` | `Int?` | Optional composite FK `(organizationId, storeId)` -> `Store(organizationId, id)` `ON DELETE RESTRICT` |
| `scopeKey` | `String` | Deterministic non-null key: `"store:" + storeId` when outlet-scoped, else `"org:" + organizationId` |
| `operation` | `String` | e.g., `STOCK_OPENING`, `STOCK_ADJUSTMENT`, `STOCK_BATCH_STATUS`, `POS_CHECKOUT`, `SALES_RETURN` |
| `idempotencyKey` | `String` | Client-supplied UUID/key (`Idempotency-Key` header or body key, validated non-empty, `<= 128` chars) |
| `requestHash` | `String` | Lowercase SHA-256 hex digest of canonicalized request payload + actor/store scope |
| `actorAdminId` | `Int` | Composite FK `(organizationId, actorAdminId)` -> `Admin(organizationId, id)` `ON DELETE RESTRICT` |
| `responseStatus` | `Int?` | Null during the uncommitted claim. Required before successful commit. |
| `responseBody` | `Json?` | Null during the uncommitted claim. Write the exact replay response before successful commit. |
| `createdAt` | `DateTime @default(now())` | Creation timestamp |
| `expiresAt` | `DateTime?` | Optional response retention marker. Keep posting keys for 4A. Later cleanup requires durable uniqueness for the source operation. |

- **Unique Constraints & Indexes:**
  - `@@unique([organizationId, scopeKey, operation, idempotencyKey])`
  - `@@index([expiresAt])`

---

## 3. Core Algorithms, Concurrency & Reconciliation Invariants

### 3.1 Reconciling Unbatched vs. Batch-Tracked Products

Every `(storeId, productId)` must satisfy two strict invariants at the end of every committed transaction:

1. **Ledger Conservation (All Products):**
   ```
   StockBalance.onHandQty == SUM(StockMovement.movementQty) for (storeId, productId)
   ```
   And for consecutive movements `M[k-1], M[k]` ordered by `id`:
   ```
   M[k].previousQty == M[k-1].updatedQty   (with M[0].previousQty == 0)
   ```
2. **Batch Conservation (`Product.trackBatches = true` vs. `false`):**
   - **When `Product.trackBatches = false` (Unbatched):**
     - `StockBatch` count for `(storeId, productId)` MUST equal `0`, and `StockMovement.batchId` MUST be `NULL`.
     - **Sellable Quantity:** `StockBalance.onHandQty - StockBalance.reservedQty`.
   - **When `Product.trackBatches = true` (Batch-Tracked):**
     - Every `StockMovement` for `(storeId, productId)` MUST reference a non-null `batchId`.
     - Physical balance equals the sum of all lots:
       ```
       StockBalance.onHandQty == SUM(StockBatch.remainingQty) for (storeId, productId)
       ```
     - **Sellable Quantity (at `outletCalendarDate`, with `reservedQty = 0` in Phase 4A):**
       ```
       sellableQty = COALESCE(SUM(
         StockBatch.remainingQty
         WHERE storeId = $1 AND productId = $2
           AND status = 'ACTIVE'
           AND remainingQty > 0
           AND ("expiryDate" IS NULL OR "expiryDate" > outletCalendarDate)
       ), 0)
       ```

Because `onHandQty` includes both sellable lots and yet-to-be-written-off expired/quarantined physical lots, **a midnight expiry rollover never causes `StockBalance` and `SUM(StockBatch.remainingQty)` to drift apart**, while sellable allocation immediately excludes expired and quarantined stock!

---

### 3.2 FEFO Allocation & Write-Off Rules

1. **Eligible Batch Selection (Outbound Sales / Transfers / General Stock OUT):**
   - Lock eligible batches inside the transaction using:
     ```sql
     SELECT id, "batchNumber", "expiryDate", "remainingQty", "costPrice"
     FROM "StockBatch"
     WHERE "organizationId" = $1
       AND "storeId" = $2
       AND "productId" = $3
       AND "status" = 'ACTIVE'
       AND "remainingQty" > 0
       AND ("expiryDate" IS NULL OR "expiryDate" > $4::date)
     ORDER BY "expiryDate" ASC NULLS LAST, "receivedAt" ASC, "id" ASC
     FOR UPDATE;
     ```
   - Bind `$4` to the outlet-local calendar date. Allocate across locked FEFO batches and write **one `StockMovement` row per deducted lot** in allocation order to preserve both balance chains.
2. **Explicit Lot Selection (`EXPIRED`, `DAMAGED`, `QUARANTINED` release, targeted `ADJUSTMENT`):**
   - **`EXPIRED` write-off:** Validate that the explicit batch or automatically selected batch has `expiryDate <= outletCalendarDate` under the pilot policy. Check physical quantity for write-offs and use sellable eligibility for ordinary outflows.
   - **`QUARANTINED` stock:** Excluded from FEFO `SALE` / `TRANSFER_OUT` allocation; can only be un-quarantined (`ACTIVE`) or written off via `DAMAGED` / `EXPIRED`.
3. **Negative Stock Prevention:**
   - Before writing any negative movement, verify `sellableQty >= requestedOutQty` (or `batch.remainingQty >= requestedBatchQty` for targeted write-offs). If insufficient, roll back the transaction and return `409 Conflict` (`INSUFFICIENT_STOCK`).

---

### 3.3 Concurrency, Line Aggregation & Idempotent Retry Flow

Every stock-changing mutation (`OPENING`, `ADJUSTMENT`, future `POS_CHECKOUT`, `GRN_RECEIVE`, `TRANSFER_*`) runs in a **single PostgreSQL transaction** in this deterministic order:

1. **Authorize and normalize.** Reject a missing key with `400 IDEMPOTENCY_KEY_REQUIRED`. Canonicalize the validated request with operation, scope, payload and actor in its fingerprint.
2. **Claim `IdempotencyRecord`.** Insert the scoped key with `ON CONFLICT DO NOTHING` before checking mutable stock. On conflict, read the committed record and replay the matching response or return `409 IDEMPOTENCY_KEY_CONFLICT` on a fingerprint mismatch. A failed posting rolls back its claim so an authorized caller can retry.
3. **Aggregate & Sort Product Lines:**
   - Combine duplicate `productId` entries in the request payload **before** locking (unless targeting distinct explicit `batchId` lines, which still sort deterministically by `(productId ASC, batchId ASC NULLS LAST)`).
   - Validate all `productId`s belong to `organizationId`, are active (for inflows/sales as policy requires), and verify outlet `StoreProduct` availability for `SALE` (`Product.isActive = true` AND `StoreProduct.isAvailable = true`).
4. **Deadlock-Free Balance Lock (`ORDER BY productId ASC`):**
   - For inflows that may touch new SKUs at an outlet, run `INSERT INTO "StockBalance" ("organizationId", "storeId", "productId", ...) VALUES (...) ON CONFLICT ("storeId", "productId") DO NOTHING` for each distinct `productId` sorted ascending.
   - Lock all target `StockBalance` rows in ascending `productId` order (`SELECT ... FROM "StockBalance" WHERE "storeId" = $1 AND "productId" = ANY($2) ORDER BY "productId" ASC FOR UPDATE`).
5. **Lock `StockBatch` Rows & Validate Quantities:**
   - Lock FEFO or explicit `StockBatch` rows (`ORDER BY ... FOR UPDATE`), verify `sellableQty >= needed`, apply `StockBalance` + `StockBatch` updates, and append ordered `StockMovement` rows.
6. **Persist the result and audit.** Write the response into the claimed record, append the audit entry, and commit these with balances, batches and movements.

---

### 3.4 Opening Stock Rules

- **Workflow:** `POST /admin/stores/:storeId/stock/opening` accepts one or more SKU/lot lines with `Idempotency-Key`, `referenceNo` (optional), and `reason` (e.g., `"Initial physical count import"`).
- **Guard Against Double Opening Import:**
  - `OPENING` is permitted for `(storeId, productId)` only when no movement exists for that outlet/SKU under its balance lock. Include all opening lots for that SKU in the same posting. Use a named adjustment for a later correction.
- **Valuation Initialization:** Sets/updates weighted `StockBalance.averageCost` from opening line `costPrice` (defaulting to `Product.purchasePrice` if omitted in dev/quick entry, or requiring explicit cost on import).

---

### 3.5 UTC Storage, Store-Local `businessDate` & Decimal Precision

1. **Business Date Derivation:**
   - Effective timezone: `COALESCE(Store.timezone, Organization.timezone)` (validated IANA TZ, e.g., `'Asia/Kolkata'`).
   - Effective cutoff: `COALESCE(Store.businessDayCutoffMinute, Organization.businessDayCutoffMinute, 0)` minutes after midnight (`0..1439`).
   - Formula given UTC instant `occurredAt`:
     1. Convert `occurredAt` to wall-clock date/time in the outlet's IANA timezone.
     2. Subtract `cutoffMinute` minutes.
     3. Take the calendar date (`YYYY-MM-DD`) as `businessDate`.
   - **Example (`Asia/Kolkata`, cutoff `240` = `04:00 AM`):**
     - `2026-12-14T21:00:00Z` (`2026-12-15 02:30 IST`) -> minus `4h` = `2026-12-14 22:30` -> `businessDate = 2026-12-14`.
     - `2026-12-14T22:35:00Z` (`2026-12-15 04:05 IST`) -> minus `4h` = `2026-12-15 00:05` -> `businessDate = 2026-12-15`.
2. **Numeric Precision & Validation:**
   - **Quantities (`Decimal(12, 3)`):** Matches `Product.minStockLevel`. Supports gram/milliliter fractions (`0.250 kg`, `1.500 L`) cleanly. For discrete units (`PCS`, `PACK`, `BOX`, `DOZEN`) when `Product.isWeightBased = false`, reject non-integer quantities (`qty % 1 !== 0`) in Zod schemas and service validation.
   - **Unit costs:** Use four decimal places for lot cost, outlet average cost and ledger cost snapshots. Use decimal arithmetic and round weighted costs to four places after each receipt. Use currency rounding for receipt and report amounts. For tracked products, compute the outlet average from remaining lot quantities and values. For unbatched products, use the outlet's weighted moving average and apply it on deduction.

---

## 4. Phase 4A RBAC Permissions (`backend/prisma/seed/rbac/index.ts`)

`Resource` and `Action` enums already include `STOCK` and `CREATE | READ | UPDATE | APPROVE | EXPORT`. Phase 4A seeds these permissions and role assignments:

| Permission | Scope (`STORE_*` roles) | `SUPER_ADMIN` / `STORE_OWNER` | `STORE_MANAGER` | `INVENTORY_MANAGER` | `ACCOUNTANT` | `CASHIER` |
| --- | --- | --- | --- | --- | --- | --- |
| `stock.read` | `ASSIGNED` (`ALL` for org roles) | Yes | Yes | Yes | Yes | Yes |
| `stock.create` | `ASSIGNED` (`ALL` for org roles) | Yes | Yes | Yes | No | No |
| `stock.update` | `ASSIGNED` (`ALL` for org roles) | Yes | Yes | Yes | No | No |
| `stock.approve` | `ASSIGNED` (`ALL` for org roles) | Yes | Yes | No | No | No |
| `stock.export` | `ASSIGNED` (`ALL` for org roles) | Yes | Yes | Yes | Yes | No |

- `stock.create`: `OPENING` stock, `STOCK_IN` replenishment.
- `stock.update`: Ordinary `STOCK_OUT` and batch quarantine/release. Require `stock.approve` to post write-offs (`DAMAGED`, `EXPIRED`, `MISSING`) or cycle-count `ADJUSTMENT` under the proposed pilot policy.
- `stock.read`: Balances, batches/expiry alerts, and immutable stock ledger reads scoped strictly to the caller's authorized outlets.

---

## 5. Two-Outlet Phase 4A Verification Matrix (Before POS Migration)

Once the Phase 4A Prisma migration and stock routes are built, PostgreSQL + Fastify integration tests (`src/test/integration/inventory/`) will verify:

1. **Opening Import & Multi-Lot Conservation:**
   - Unbatched SKU (`isWeightBased = true`, `trackBatches = false`) opening stock creates `StockBalance` + `StockMovement(OPENING, batchId = null)` with `0` batch rows.
   - Batch-tracked SKU (`trackBatches = true, requiresExpiry = true`) opening stock with 2 lots (Lot A expiring in 5 days, Lot B in 60 days) creates 2 `StockBatch` rows whose `SUM(remainingQty) == StockBalance.onHandQty == 20`.
   - Re-attempting `OPENING` with a new key after any posted movement fails with `409 Conflict`. Conflicting `expiryDate` on the same lot code fails with `409 Conflict`.
2. **FEFO Allocation & Expiry / Quarantine Exclusions:**
   - An outbound deduction exceeding Lot A splits automatically (`Lot A -> 0 (DEPLETED)`, remainder from `Lot B`), appending two ordered `StockMovement` rows with exact `previousQty -> updatedQty` and `batchPreviousQty -> batchUpdatedQty`.
   - Batch with `expiryDate <= outletCalendarDate` is excluded from sellable quantity under the pilot policy. Physical stock reconciles until the expiry write-off posts.
   - `QUARANTINED` batch is excluded from `sellableQty` and outbound allocation until released or written off.
3. **24/7 Business-Date Rollover Test:**
   - At `02:30 IST` with a `04:00` reporting cutoff, the movement reports against the prior business date and the allocation guard already uses the new local calendar date.
4. **Concurrency & Last-Unit Race:**
   - Two parallel deduction requests (`Promise.all`) competing for the last `1` unit of the same SKU at `FM-CHD-01`: exactly **one** succeeds (`200`), **one** fails (`409 INSUFFICIENT_STOCK`), and `onHandQty` stays `0` (`>= 0`).
   - Two parallel multi-item requests locking SKUs in opposite payload order (`[P1, P2]` vs `[P2, P1]`) both succeed without PostgreSQL deadlock (`40P01`) because locking sorts by `productId ASC`.
5. **Idempotency Replay & Conflict:**
   - Replaying the same `Idempotency-Key` + same payload returns the identical cached result without creating duplicate `StockMovement` rows.
   - Reusing the same `Idempotency-Key` with a different quantity/payload returns `409 Conflict`.
6. **Outlet Isolation & RBAC:**
   - Manager/Inventory Manager of `FM-CHD-01` cannot read or mutate stock at `FM-MOH-02` (`403`).
   - `CASHIER` and `ACCOUNTANT` can read scoped `stock.read` balances but are denied `stock.create` / `stock.update` (`403`).
   - Cross-organization `StockMovement` or `StockBatch` insert fails PostgreSQL composite FK constraint directly.

---

## 6. Client Decisions Before Production Inventory

- Confirm which SKUs require batch tracking and which labels need an expiry/use-by or a separate best-before field. Provide sample labels to finalize sellability boundaries and date precision.
- Confirm the reporting cutoff for each pilot outlet and which issued reports use the resulting business date.
- Confirm who can post write-offs and physical count corrections, and whether thresholds or independent approval are required. Confirm the receiving and valuation assumptions with the client before using inventory values in finance reports.
