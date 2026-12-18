# Phase 4B POS, Registers, Checkout & Linked Returns Database Design (`backend`)

> Status: **Review corrections resolved. Awaiting final client sign-off (pricing tax mode, approved <=16-char series, outage procedure) before migration.**  
> References: [Master plan](plan.md) · [Phase 4A inventory design](phase4-inventory-schema-design.md) · [Phase 1 schema design](phase1-schema-design.md) · [Prisma schema](../../prisma/schema.prisma)

## Review Disposition & Resolved Corrections

Phase 4A inventory behavior and `InventoryPage.tsx` workflows passed two-session Firefox verification. This specification resolves all five review disposition items before writing the Phase 4B Prisma migration:

1. **Composite Parent Foreign Keys Across All Phase 4B Tables:** Every child table uses composite foreign keys back to its stated `Store`, `RegisterSession`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, and `DocumentSequence` so cross-outlet, cross-session, cross-sale, and cross-product mismatches fail at the PostgreSQL constraint layer. Pilot returns are scoped strictly to `originalSale.storeId`.
2. **Unified `RegisterSession` Lock Order & Close Checks:** Checkout, linked returns, drawer cash events (`PAID_IN`/`PAID_OUT`/`SAFE_DROP`), and till close all acquire row locks in one strict global order (`IdempotencyRecord` -> `RegisterSession FOR UPDATE` -> original `Sale` & child rows -> `Product FOR SHARE` -> `StockBalance FOR UPDATE` -> `StockBatch FOR UPDATE` -> `DocumentSequence`). Refunds and paid-outs check available drawer cash under that lock; close computes `expectedClosingCash` and `varianceAmount` atomically with explicit SQL `IS NOT NULL` and `closedAt >= openedAt` checks.
3. **Exact Partial Return Attribution, Cumulative Rounding & Tender Caps:** Multi-lot returns map one `SalesReturnItem` per `SaleItemBatchAllocation` (`id ASC` deterministic allocation or explicit lot selection), track `refundedAmount` on both `SaleItem` and `SalePayment`, use cumulative rounding so repeated partial returns sum to `lineTotal + allocatedRoundOff` with zero paise drift, link every `ReturnPayment` to its `originalSalePaymentId` capped at `SalePayment.amount - refundedAmount`, and restore only eligible original lots (re-activating `DEPLETED` -> `ACTIVE` when unexpired).
4. **Cash-First Pilot & Confirmed Tenders Only:** Start the POS pilot with `CASH` (deferring `UDHAAR` and `STORE_CREDIT` to Phase 5 `CustomerLedgerEntry`, and keeping `UPI`/`CARD` behind manual externally-confirmed reference approval without payment-gateway orchestration inside DB transactions). Standalone `VOID` is kept out of the 4B pilot.
5. **Receipt Snapshot Columns & CBIC `<= 16`-Char Numbering (`CGST Rules 46 & 53`):** `Sale` and `SalesReturn` snapshot seller trade name, GSTIN, outlet address, currency, pricing tax mode, `documentSequenceId`, and `documentNo`. Series format uses a **14-character** compact code (e.g., `C01-26-0000001` for invoices, `R01-26-0000001` for credit notes/returns) checked with `char_length("documentNo") <= 16` per [CBIC CGST Rules 46 & 53](https://cbic-gst.gov.in/pdf/amended-01012022-CGST-Rules-2017-Part-A.pdf#page=56). Fiscal year boundaries (`April 1`) use the outlet-local calendar date, independent of any `04:00` overnight reporting cutoff.

**Proposed Pilot Defaults (Pending Client Confirmation):** Cash-only initial pilot (optional manual UPI/card once reconciled), no automatic rupee rounding, no cashier price overrides or unapproved discounts/refunds, one accountable cashier per till session (`openedByAdminId === cashierAdminId` unless `pos_register.approve` handover override), and non-reserving held carts (revalidated at resume/checkout).

---

## Scope Split & Prerequisite

- **Covered in Phase 4B:** `Register`, `RegisterSession`, `RegisterCashEvent`, `DocumentSequence`, `Sale`, `SaleItem`, `SaleItemBatchAllocation`, `SalePayment`, `SalesReturn`, `SalesReturnItem`, `ReturnPayment`, optional `Product.hsnCode`, and `POS_REGISTER` / `SALE` / `RETURN` RBAC permissions.
- **Deferred to Phase 5 / Future Scope:** `PurchaseOrder` / `GoodsReceipt`, `StockTransfer`, `CustomerLedgerEntry` (Udhaar & store credit), `Expense`, automated payment-gateway settlement, and silent thermal print agents.

---

## 1. Phase 4B Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    Organization ||--o{ Register : scopes
    Store ||--o{ Register : houses
    Register ||--o{ RegisterSession : opens
    Admin ||--o{ RegisterSession : opens_and_closes

    RegisterSession ||--o{ RegisterCashEvent : logs_drawer
    RegisterSession ||--o{ Sale : processes
    RegisterSession ||--o{ SalesReturn : processes_refunds

    Store ||--o{ DocumentSequence : allocates_numbers
    DocumentSequence ||--o{ Sale : sequences
    DocumentSequence ||--o{ SalesReturn : sequences

    Customer |o--o{ Sale : optional_buyer
    Admin ||--o{ Sale : cashier

    Sale ||--o{ SaleItem : contains
    Product ||--o{ SaleItem : snapshots
    SaleItem ||--o{ SaleItemBatchAllocation : allocates_lots
    StockBatch |o--o{ SaleItemBatchAllocation : tracks_lot
    StockMovement ||--o{ SaleItemBatchAllocation : records_movement
    Sale ||--o{ SalePayment : settled_by

    Sale ||--o{ SalesReturn : linked_original_sale
    SalesReturn ||--o{ SalesReturnItem : returns
    SaleItem ||--o{ SalesReturnItem : references_line
    SaleItemBatchAllocation |o--o{ SalesReturnItem : attributes_allocation
    StockBatch |o--o{ SalesReturnItem : restock_lot
    StockMovement |o--o{ SalesReturnItem : return_movement
    SalesReturn ||--o{ ReturnPayment : refunds_via
    SalePayment ||--o{ ReturnPayment : caps_refund_on
```

---

## 2. Field, Constraint & Index Specification

### 2.1 New Phase 4B Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `RegisterSessionStatus` | `OPEN`, `CLOSED`, `FORCE_CLOSED` | Partial unique index guarantees at most **one `OPEN` session per `Register`** |
| `CashDrawerEventType` | `PAID_IN`, `PAID_OUT`, `SAFE_DROP` | Explicit non-sale drawer cash movements |
| `DocumentSequenceType` | `SALE_INVOICE`, `SALES_RETURN` | Distinct outlet numbering series |
| `SaleStatus` | `COMPLETED`, `PARTIAL_RETURN`, `RETURNED` | Updated monotonically as linked returns commit |
| `TenderMethod` | `CASH`, `UPI`, `CARD` | Pilot runs `CASH` first; `UPI`/`CARD` disabled by config until manual reference reconciliation is approved |
| `PaymentStatus` | `CAPTURED` | Committed settled tender (`CAPTURED`) |
| `SalesReturnStatus` | `COMPLETED` | Posted immutable customer return |
| `ReturnDisposition` | `RESTOCKABLE`, `DAMAGED_DISPOSE`, `EXPIRED_DISPOSE` | Separates physical shelf restock (`RETURN_IN`) from unsellable write-off disposal |

---

### 2.2 Additive `Product` Field (Receipt / GST Classification)

| Field | Type / Default | Notes |
| --- | --- | --- |
| `hsnCode` | `String?` | Optional HSN/SAC code printed & snapshotted on `SaleItem` when required on GST receipts |

---

### 2.3 Registers & Till Sessions

#### `Register` (Physical Till Terminal)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` `ON DELETE RESTRICT` |
| `storeId` | `Int` | Composite FK `(organizationId, storeId)` -> `Store(organizationId, id)` `ON DELETE RESTRICT` |
| `code` | `String` | Normalized uppercase terminal code (e.g., `TILL-01`) |
| `name` | `String` | Display label (e.g., `Front Counter 1`) |
| `isActive` | `Boolean @default(true)` | Soft disable |
| `archivedAt` | `DateTime?` | Archive timestamp |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Unique & Indexes:** `@@unique([organizationId, storeId, id])`, `@@unique([storeId, code])`, `@@index([storeId, isActive])`.

#### `RegisterSession` (Till Shift Session)
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `storeId` | `Int` | Outlet ID |
| `registerId` | `Int` | Composite FK `(organizationId, storeId, registerId)` -> `Register(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `openedByAdminId` | `Int` | Composite FK `(organizationId, openedByAdminId)` -> `Admin(organizationId, id)` `ON DELETE RESTRICT` |
| `closedByAdminId` | `Int?` | Composite FK `(organizationId, closedByAdminId)` -> `Admin(organizationId, id)` `ON DELETE RESTRICT` |
| `status` | `RegisterSessionStatus @default(OPEN)` | `OPEN | CLOSED | FORCE_CLOSED` |
| `openingBusinessDate` | `DateTime @db.Date` | Store-local business date at open |
| `closingBusinessDate` | `DateTime? @db.Date` | Store-local business date at close |
| `openedAt` | `DateTime @default(now())` | UTC instant |
| `closedAt` | `DateTime?` | UTC close instant |
| `openingFloat` | `Decimal @db.Decimal(12, 2)` | Starting drawer cash (`>= 0`) |
| `cashSalesTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Net cash collected (`>= 0`) |
| `cashRefundsTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Cash refunded (`>= 0`) |
| `paidInTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Non-sale cash additions (`>= 0`) |
| `paidOutTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Safe drops / paid-outs (`>= 0`) |
| `expectedClosingCash` | `Decimal? @db.Decimal(12, 2)` | Persisted on close: `openingFloat + cashSalesTotal - cashRefundsTotal + paidInTotal - paidOutTotal` |
| `actualClosingCash` | `Decimal? @db.Decimal(12, 2)` | Physical counted cash (`>= 0`) |
| `varianceAmount` | `Decimal? @db.Decimal(12, 2)` | `actualClosingCash - expectedClosingCash` |
| `closeNotes` | `String?` | Required when `varianceAmount <> 0` or `status = 'FORCE_CLOSED'` |
| `openIdempotencyKey` | `String` | `@@unique([storeId, openIdempotencyKey])` |
| `closeIdempotencyKey` | `String?` | `@@unique([storeId, closeIdempotencyKey])` |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

- **Unique & Indexes:**
  - `@@unique([organizationId, storeId, id])`
  - `@@unique([organizationId, storeId, registerId, id])` (composite parent key for `Sale` & `SalesReturn`)
  - Partial unique index (SQL migration):
    ```sql
    CREATE UNIQUE INDEX "RegisterSession_one_open_per_register"
      ON "RegisterSession"("registerId")
      WHERE "status" = 'OPEN';
    ```
- **SQL CHECK Constraints:**
  - `"openingFloat" >= 0 AND "cashSalesTotal" >= 0 AND "cashRefundsTotal" >= 0 AND "paidInTotal" >= 0 AND "paidOutTotal" >= 0`
  - `("actualClosingCash" IS NULL OR "actualClosingCash" >= 0)`
  - Live cash solvency check: `("openingFloat" + "cashSalesTotal" - "cashRefundsTotal" + "paidInTotal" - "paidOutTotal") >= 0`
  - Open vs. closed nullability & consistency check:
    ```sql
    (
      "status" = 'OPEN'
      AND "closedAt" IS NULL
      AND "closedByAdminId" IS NULL
      AND "closingBusinessDate" IS NULL
      AND "expectedClosingCash" IS NULL
      AND "actualClosingCash" IS NULL
      AND "varianceAmount" IS NULL
    )
    OR (
      "status" IN ('CLOSED', 'FORCE_CLOSED')
      AND "closedAt" IS NOT NULL
      AND "closedAt" >= "openedAt"
      AND "closedByAdminId" IS NOT NULL
      AND "closingBusinessDate" IS NOT NULL
      AND "expectedClosingCash" IS NOT NULL
      AND "actualClosingCash" IS NOT NULL
      AND "varianceAmount" IS NOT NULL
      AND "expectedClosingCash" = ("openingFloat" + "cashSalesTotal" - "cashRefundsTotal" + "paidInTotal" - "paidOutTotal")
      AND "varianceAmount" = ("actualClosingCash" - "expectedClosingCash")
      AND (("varianceAmount" = 0 AND "status" <> 'FORCE_CLOSED') OR ("closeNotes" IS NOT NULL AND length(btrim("closeNotes")) > 0))
    )
    ```

#### `RegisterCashEvent`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `storeId` | `Int` | Outlet boundary |
| `registerSessionId` | `Int` | Composite FK `(organizationId, storeId, registerSessionId)` -> `RegisterSession(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `eventType` | `CashDrawerEventType` | `PAID_IN | PAID_OUT | SAFE_DROP` |
| `amount` | `Decimal @db.Decimal(12, 2)` | `> 0` |
| `reason` | `String` | Non-empty reason (`length(btrim("reason")) > 0`) |
| `actorAdminId` | `Int` | Composite FK `(organizationId, actorAdminId)` -> `Admin(organizationId, id)` |
| `idempotencyKey` | `String` | `@@unique([storeId, idempotencyKey])` |
| `occurredAt` | `DateTime @default(now())` | UTC instant |
| `businessDate` | `DateTime @db.Date` | Store-local business date |

---

### 2.4 Atomic Numbering (`DocumentSequence`, <= 16-Char CBIC Format)

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `storeId` | `Int` | Composite FK `(organizationId, storeId)` -> `Store(organizationId, id)` `ON DELETE RESTRICT` |
| `docType` | `DocumentSequenceType` | `SALE_INVOICE | SALES_RETURN` |
| `seriesKey` | `String` | Fiscal year key (e.g., `"FY26-27"` derived from `outletCalendarDateStr`, resetting April 1) |
| `prefix` | `String` | Short prefix `<= 8` chars (e.g., `"C01-26-"`, `"R01-26-"`) |
| `padWidth` | `Int @default(7)` | Zero-padded counter width (`prefix.length + padWidth <= 16`, yielding e.g. `C01-26-0000001` = **14 chars**) |
| `nextSeq` | `BigInt @default(1)` | Atomic counter (`>= 1`) |
| `isActive` | `Boolean @default(true)` | Active series flag |
| `updatedAt` | `DateTime @updatedAt` | Timestamp |

- **Unique & SQL CHECK:** `@@unique([organizationId, storeId, id])`, `@@unique([storeId, docType, seriesKey])`, `CHECK (char_length("prefix") >= 2 AND "padWidth" BETWEEN 5 AND 10 AND char_length("prefix") + "padWidth" <= 16 AND "nextSeq" >= 1)`.

---

### 2.5 POS Sales, Snapshots, Lot Allocations & Payments

#### `Sale`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | FK -> `Organization(id)` |
| `storeId` | `Int` | Outlet ID |
| `registerId` | `Int` | Physical till ID |
| `registerSessionId` | `Int` | Composite FK `(organizationId, storeId, registerId, registerSessionId)` -> `RegisterSession(organizationId, storeId, registerId, id)` `ON DELETE RESTRICT` |
| `documentSequenceId` | `Int` | Composite FK `(organizationId, storeId, documentSequenceId)` -> `DocumentSequence(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `documentNo` | `String` | Allocated `<= 16`-char invoice no (`CHECK (char_length("documentNo") BETWEEN 1 AND 16)`) |
| `customerId` | `Int?` | Optional composite FK `(organizationId, customerId)` -> `Customer(organizationId, id)` |
| `cashierAdminId` | `Int` | Composite FK `(organizationId, cashierAdminId)` -> `Admin(organizationId, id)` |
| `cashierNameSnapshot` | `String` | Actor name snapshot |
| `sellerNameSnapshot` | `String` | Issuing trade/organization name snapshot |
| `sellerGstinSnapshot` | `String?` | Outlet or organization GSTIN snapshot at issue time |
| `sellerAddressSnapshot` | `String` | Outlet address + city + phone snapshot |
| `currencyCode` | `String @default("INR")` | ISO 4217 code snapshot |
| `isTaxInclusive` | `Boolean @default(true)` | Documents whether unit prices included GST at issue time |
| `status` | `SaleStatus @default(COMPLETED)` | `COMPLETED | PARTIAL_RETURN | RETURNED` |
| `subtotal` | `Decimal @db.Decimal(12, 2)` | Gross or net line base sum (`>= 0`) |
| `itemDiscountTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Sum of line discounts (`>= 0`) |
| `invoiceDiscount` | `Decimal @default(0) @db.Decimal(12, 2)` | Bill-level discount allocated across lines (`>= 0`) |
| `taxTotal` | `Decimal @default(0) @db.Decimal(12, 2)` | Sum of `SaleItem.taxAmount` (`>= 0`) |
| `roundOff` | `Decimal @default(0) @db.Decimal(12, 2)` | `0` under pilot default |
| `grandTotal` | `Decimal @db.Decimal(12, 2)` | Final payable bill total (`>= 0`) |
| `paidTotal` | `Decimal @db.Decimal(12, 2)` | Sum of settled `SalePayment.amount` (`= grandTotal`) |
| `changeGiven` | `Decimal @default(0) @db.Decimal(12, 2)` | Cash change given (`>= 0`) |
| `idempotencyKey` | `String` | `@@unique([storeId, idempotencyKey])` |
| `occurredAt` | `DateTime @default(now())` | Authoritative UTC instant |
| `businessDate` | `DateTime @db.Date` | Store-local business date |
| `notes` | `String?` | Optional receipt note |
| `createdAt` | `DateTime @default(now())` | Immutable creation timestamp |

- **Unique & Indexes:** `@@unique([organizationId, id])`, `@@unique([organizationId, storeId, id])`, `@@unique([organizationId, documentNo])`, `@@unique([storeId, idempotencyKey])`, `@@index([storeId, businessDate, id])`, `@@index([registerSessionId, id])`, `@@index([organizationId, customerId, occurredAt])`.

#### `SaleItem`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary |
| `saleId` | `BigInt` | Composite FK `(organizationId, storeId, saleId)` -> `Sale(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `lineNumber` | `Int` | 1-based receipt line (`@@unique([saleId, lineNumber])`) |
| `productId` | `Int` | Composite FK `(organizationId, productId)` -> `Product(organizationId, id)` `ON DELETE RESTRICT` |
| `skuSnapshot` | `String` | SKU at sale time |
| `productNameSnapshot` | `String` | Product name at sale time |
| `hsnCodeSnapshot` | `String?` | HSN/SAC snapshot at sale time |
| `baseUnitSnapshot` | `ProductUnit` | Unit snapshot |
| `isWeightBasedSnapshot` | `Boolean` | Weight flag snapshot |
| `quantity` | `Decimal @db.Decimal(12, 3)` | Sold quantity (`> 0`) |
| `returnedQty` | `Decimal @default(0) @db.Decimal(12, 3)` | Cumulative returned qty (`0 .. quantity`) |
| `unitPrice` | `Decimal @db.Decimal(12, 2)` | Authoritative outlet price (`StoreProduct.sellingPriceOverride ?? Product.sellingPrice`) |
| `mrpSnapshot` | `Decimal? @db.Decimal(12, 2)` | Optional MRP snapshot |
| `lineDiscount` | `Decimal @default(0) @db.Decimal(12, 2)` | Direct line discount (`>= 0`) |
| `allocatedInvoiceDiscount` | `Decimal @default(0) @db.Decimal(12, 2)` | Proportional share of `Sale.invoiceDiscount` (`>= 0`) |
| `taxableAmount` | `Decimal @db.Decimal(12, 2)` | Net taxable base (`>= 0`) |
| `taxRateSnapshot` | `Decimal @db.Decimal(5, 2)` | GST % (`>= 0`) |
| `taxAmount` | `Decimal @db.Decimal(12, 2)` | Computed GST (`>= 0`) |
| `lineTotal` | `Decimal @db.Decimal(12, 2)` | Net line total (`taxableAmount + taxAmount`, `>= 0`) |
| `allocatedRoundOff` | `Decimal @default(0) @db.Decimal(12, 2)` | Allocated share of `Sale.roundOff` |
| `refundedAmount` | `Decimal @default(0) @db.Decimal(12, 2)` | Cumulative refunded value (`>= 0`, `<= lineTotal + allocatedRoundOff`) |
| `unitCostSnapshot` | `Decimal @db.Decimal(14, 4)` | Weighted unit COGS across allocated lots (`>= 0`) |

- **Unique & CHECK Constraints:**
  - `@@unique([saleId, lineNumber])`
  - `@@unique([organizationId, storeId, saleId, productId, id])` (parent key for `SaleItemBatchAllocation` & `SalesReturnItem`)
  - `CHECK ("quantity" > 0 AND "returnedQty" >= 0 AND "returnedQty" <= "quantity")`
  - `CHECK ("refundedAmount" >= 0 AND "refundedAmount" <= ("lineTotal" + "allocatedRoundOff"))`
  - `CHECK ("unitPrice" >= 0 AND "lineDiscount" >= 0 AND "allocatedInvoiceDiscount" >= 0 AND "taxableAmount" >= 0 AND "taxRateSnapshot" >= 0 AND "taxAmount" >= 0 AND "lineTotal" >= 0 AND "unitCostSnapshot" >= 0)`

#### `SaleItemBatchAllocation`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary |
| `saleId` | `BigInt` | Sale ID |
| `saleItemId` | `BigInt` | Composite FK `(organizationId, storeId, saleId, productId, saleItemId)` -> `SaleItem(organizationId, storeId, saleId, productId, id)` `ON DELETE RESTRICT` |
| `productId` | `Int` | Product ID |
| `batchId` | `Int?` | Nullable composite FK `(organizationId, storeId, productId, batchId)` -> `StockBatch(organizationId, storeId, productId, id)`; non-null when `Product.trackBatches = true` |
| `stockMovementId` | `BigInt` | FK -> `StockMovement(id)` `ON DELETE RESTRICT` (`@unique` so 1:1 with movement line) |
| `allocatedQty` | `Decimal @db.Decimal(12, 3)` | Lot quantity drawn (`> 0`) |
| `returnedQty` | `Decimal @default(0) @db.Decimal(12, 3)` | Cumulative returned qty against this allocation (`0 .. allocatedQty`) |
| `unitCost` | `Decimal @db.Decimal(14, 4)` | Lot cost or outlet average cost at sale (`>= 0`) |

- **Unique & CHECK:** `@@unique([organizationId, storeId, saleId, saleItemId, productId, id])`, `@@unique([stockMovementId])`, `CHECK ("allocatedQty" > 0 AND "returnedQty" >= 0 AND "returnedQty" <= "allocatedQty" AND "unitCost" >= 0)`.

#### `SalePayment`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary |
| `saleId` | `BigInt` | Composite FK `(organizationId, storeId, saleId)` -> `Sale(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `registerSessionId` | `Int` | Composite FK `(organizationId, storeId, registerSessionId)` -> `RegisterSession(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `method` | `TenderMethod` | `CASH | UPI | CARD` (`CASH` in pilot) |
| `amount` | `Decimal @db.Decimal(12, 2)` | Net settled tender (`> 0`) |
| `refundedAmount` | `Decimal @default(0) @db.Decimal(12, 2)` | Cumulative refunded against this tender (`>= 0`, `<= amount`) |
| `tenderedAmount` | `Decimal? @db.Decimal(12, 2)` | Cash handed by customer (`>= amount` for cash) |
| `changeAmount` | `Decimal @default(0) @db.Decimal(12, 2)` | Change returned (`>= 0`; `0` for non-cash) |
| `referenceNo` | `String?` | Optional externally-confirmed UTR / EDC auth code |
| `status` | `PaymentStatus @default(CAPTURED)` | `CAPTURED` |
| `receivedAt` | `DateTime @default(now())` | UTC instant |

- **Unique & CHECK:** `@@unique([organizationId, storeId, saleId, id])`, `CHECK ("amount" > 0 AND "refundedAmount" >= 0 AND "refundedAmount" <= "amount" AND "changeAmount" >= 0 AND ("tenderedAmount" IS NULL OR "tenderedAmount" >= "amount"))`.

---

### 2.6 Linked Customer Returns

#### `SalesReturn`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary (must equal `originalSale.storeId`) |
| `originalSaleId` | `BigInt` | Composite FK `(organizationId, storeId, originalSaleId)` -> `Sale(organizationId, storeId, id)` `ON DELETE RESTRICT` |
| `registerId` | `Int` | Terminal ID |
| `registerSessionId` | `Int` | Composite FK `(organizationId, storeId, registerId, registerSessionId)` -> `RegisterSession(organizationId, storeId, registerId, id)` `ON DELETE RESTRICT` |
| `documentSequenceId` | `Int` | Composite FK `(organizationId, storeId, documentSequenceId)` -> `DocumentSequence(organizationId, storeId, id)` |
| `documentNo` | `String` | `@@unique([organizationId, documentNo])`, `CHECK (char_length("documentNo") BETWEEN 1 AND 16)` |
| `processedByAdminId` | `Int` | Composite FK `(organizationId, processedByAdminId)` -> `Admin(organizationId, id)` |
| `approvedByAdminId` | `Int` | Composite FK `(organizationId, approvedByAdminId)` -> `Admin(organizationId, id)` (`RETURN:APPROVE` manager for pilot) |
| `sellerNameSnapshot` | `String` | Credit note / return receipt header snapshot |
| `sellerGstinSnapshot` | `String?` | GSTIN snapshot |
| `sellerAddressSnapshot` | `String` | Outlet address snapshot |
| `currencyCode` | `String @default("INR")` | Currency snapshot |
| `status` | `SalesReturnStatus @default(COMPLETED)` | `COMPLETED` |
| `reason` | `String` | Mandatory non-empty reason |
| `totalRefundAmount` | `Decimal @db.Decimal(12, 2)` | Sum of `SalesReturnItem.refundAmount` (`> 0`) |
| `idempotencyKey` | `String` | `@@unique([storeId, idempotencyKey])` |
| `occurredAt` | `DateTime @default(now())` | UTC instant |
| `businessDate` | `DateTime @db.Date` | Store-local business date |
| `createdAt` | `DateTime @default(now())` | Timestamp |

- **Unique & Indexes:** `@@unique([organizationId, storeId, originalSaleId, id])`, `@@unique([organizationId, documentNo])`, `@@unique([storeId, idempotencyKey])`, `@@index([storeId, businessDate, id])`.

#### `SalesReturnItem`
One row per attributed `SaleItemBatchAllocation` (or single unbatched `SaleItem` allocation):

| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary |
| `salesReturnId` | `BigInt` | Return ID |
| `originalSaleId` | `BigInt` | Composite FK `(organizationId, storeId, originalSaleId, salesReturnId)` -> `SalesReturn(organizationId, storeId, originalSaleId, id)` |
| `originalSaleItemId` | `BigInt` | Composite FK `(organizationId, storeId, originalSaleId, productId, originalSaleItemId)` -> `SaleItem(organizationId, storeId, saleId, productId, id)` |
| `originalAllocationId` | `BigInt?` | Composite FK `(organizationId, storeId, originalSaleId, originalSaleItemId, productId, originalAllocationId)` -> `SaleItemBatchAllocation(organizationId, storeId, saleId, saleItemId, productId, id)` |
| `productId` | `Int` | Product ID |
| `quantity` | `Decimal @db.Decimal(12, 3)` | Returned qty (`> 0`) |
| `refundAmount` | `Decimal @db.Decimal(12, 2)` | Exact cumulative-rounded refund share (`>= 0`) |
| `unitCostSnapshot` | `Decimal @db.Decimal(14, 4)` | Original allocation cost preserved for COGS/write-off reporting (`>= 0`) |
| `disposition` | `ReturnDisposition` | `RESTOCKABLE | DAMAGED_DISPOSE | EXPIRED_DISPOSE` |
| `restockedBatchId` | `Int?` | Restored `StockBatch.id` ONLY when `disposition = 'RESTOCKABLE'` and tracked |
| `stockMovementId` | `BigInt?` | `StockMovement(RETURN_IN)` ID ONLY when `disposition = 'RESTOCKABLE'` |

- **SQL CHECK Constraints:**
  - `"quantity" > 0 AND "refundAmount" >= 0 AND "unitCostSnapshot" >= 0`
  - `("disposition" = 'RESTOCKABLE') OR ("restockedBatchId" IS NULL AND "stockMovementId" IS NULL)`
  - `("disposition" <> 'RESTOCKABLE' OR "stockMovementId" IS NOT NULL)`

#### `ReturnPayment`
| Field | Type / Default | Constraints & Notes |
| --- | --- | --- |
| `id` | `BigInt @id @default(autoincrement())` | Primary key |
| `organizationId` | `Int` | Tenant boundary |
| `storeId` | `Int` | Outlet boundary |
| `salesReturnId` | `BigInt` | Return ID |
| `originalSaleId` | `BigInt` | Composite FK `(organizationId, storeId, originalSaleId, salesReturnId)` -> `SalesReturn(organizationId, storeId, originalSaleId, id)` |
| `originalSalePaymentId` | `BigInt` | Composite FK `(organizationId, storeId, originalSaleId, originalSalePaymentId)` -> `SalePayment(organizationId, storeId, saleId, id)` `ON DELETE RESTRICT` |
| `registerSessionId` | `Int` | Composite FK `(organizationId, storeId, registerSessionId)` -> `RegisterSession` `ON DELETE RESTRICT` |
| `method` | `TenderMethod` | Must equal `originalSalePayment.method` (`CASH` in pilot) |
| `amount` | `Decimal @db.Decimal(12, 2)` | `> 0`; `SUM(ReturnPayment.amount) = SalesReturn.totalRefundAmount` |
| `referenceNo` | `String?` | Optional refund UTR / ref |
| `refundedAt` | `DateTime @default(now())` | UTC instant |

---

## 3. Checkout, Lock Order, Partial Return & Numbering Algorithms

### 3.1 Strict Global Lock Acquisition Order (Deadlock-Free Across Till Close, Checkout & Returns)

Every till-affecting transaction (`CHECKOUT`, `SALES_RETURN`, `CASH_EVENT`, `TILL_CLOSE`) acquires locks in this fixed sequence:

1. **Authorize & Verify Accountable Cashier / Manager:** Check `SALE:CREATE` / `RETURN:APPROVE` / `POS_REGISTER:*` at `storeId`. Verify `session.openedByAdminId === auth.adminId` (one accountable cashier per till session; `FORCE_CLOSED` or handover requires `POS_REGISTER:APPROVE`).
2. **Claim `IdempotencyRecord` First:** `INSERT INTO "IdempotencyRecord" ... ON CONFLICT DO NOTHING` inside the transaction before inspecting mutable session, sale, or stock state.
3. **Lock `RegisterSession` (`FOR UPDATE`):**
   - Check `status === 'OPEN'` (else `409 REGISTER_SESSION_NOT_OPEN`).
   - Capture `now = new Date()`, `outletCalendarDateStr`, and `businessDate` once and carry consistently through all writes.
   - For **`CASH` refund or `PAID_OUT`/`SAFE_DROP`**: compute `drawerCash = openingFloat + cashSalesTotal - cashRefundsTotal + paidInTotal - paidOutTotal` and reject if `< outgoingCash` (`409 INSUFFICIENT_DRAWER_CASH`).
   - For **`TILL_CLOSE`**: finalize `expectedClosingCash`, `actualClosingCash`, `varianceAmount`, `closedByAdminId`, `closedAt`, `closingBusinessDate`, `closeNotes`, `status = CLOSED | FORCE_CLOSED` under this lock. Because checkout and refunds also lock `RegisterSession FOR UPDATE`, **a checkout or refund either commits cleanly before close counts them, or fails after close**.
4. **Lock Original Sale Rows (Returns Only):** Lock `Sale FOR UPDATE` (`storeId === return.storeId`), then lock target `SaleItem`s (`ORDER BY id ASC FOR UPDATE`), `SaleItemBatchAllocation`s (`ORDER BY id ASC FOR UPDATE`), and `SalePayment`s (`ORDER BY id ASC FOR UPDATE`).
5. **Lock Inventory (`Product FOR SHARE` -> `StockBalance` `productId ASC FOR UPDATE` -> `StockBatch FOR UPDATE`):**
   - For checkout: aggregate duplicate `productId` quantities before FEFO allocation; require `Product.isActive = true` AND explicit `StoreProduct.isAvailable = true` (`409 PRODUCT_UNAVAILABLE_AT_OUTLET`).
   - For returns: only `RESTOCKABLE` lines lock `StockBalance` and original `StockBatch` (verifying `batch.expiryDate === null || batch.expiryDate > outletCalendarDateStr` and `batch.status !== 'QUARANTINED'`; reactivates `DEPLETED` -> `ACTIVE` cleanly!). Unconfirmed lots or expired/damaged items stay `DAMAGED_DISPOSE` / `EXPIRED_DISPOSE` (never re-entering sellable stock).
6. **Lock & Increment `DocumentSequence` Last:** `UPDATE "DocumentSequence" SET "nextSeq" = "nextSeq" + 1 WHERE "storeId" = $1 AND "docType" = $2 AND "seriesKey" = $3 RETURNING ...`.
7. **Commit Sale/Return, Movements, Allocations, Payments, RegisterSession Totals, AuditLog & Idempotency Response Together.**

---

### 3.2 Exact Partial Return Allocation & Cumulative Rounding Math

1. **Quantity & Money Cap Guard:**
   - Lock `SaleItem`: require `saleItem.returnedQty + returnQty <= saleItem.quantity` (`409 EXCESS_RETURN_QUANTITY`).
   - Let `itemNetCap = saleItem.lineTotal + saleItem.allocatedRoundOff`.
   - Cumulative rounding formula (guarantees partial returns sum to `itemNetCap` with zero paise drift):
     ```
     newCumulativeQty = saleItem.returnedQty + returnQty
     targetCumulativeRefund = ROUND_HALF_UP((itemNetCap * newCumulativeQty) / saleItem.quantity, 2)
     lineRefundAmount = targetCumulativeRefund - saleItem.refundedAmount
     ```
     Update `saleItem.returnedQty = newCumulativeQty` and `saleItem.refundedAmount = targetCumulativeRefund`.
2. **Batch Allocation Attribution (When `SaleItem` Spans Lots):**
   - Lock all `SaleItemBatchAllocation` rows for `saleItem` (`ORDER BY id ASC FOR UPDATE`) where `allocatedQty - returnedQty > 0`.
   - Attribute `returnQty` sequentially across eligible allocations (unless caller selects specific `originalAllocationId`s that match `saleItemId`), creating **one `SalesReturnItem` per attributed allocation** and incrementing `allocation.returnedQty += attrQty`.
   - If `disposition === 'RESTOCKABLE'` and `allocation.batchId` is non-null: lock `StockBatch`, check `!expired && status !== 'QUARANTINED'` (else return `409 RETURN_LOT_NOT_ELIGIBLE_FOR_RESTOCK`), increment `remainingQty`, set `status = 'ACTIVE'` if it was `DEPLETED`, post `StockMovement(RETURN_IN)` using `allocation.unitCost`, and recompute outlet `averageCost`.
3. **Tender Cap & Mapping (`ReturnPayment` -> `SalePayment`):**
   - Require every `ReturnPayment` row to specify `originalSalePaymentId` (or allocate across original cash tenders up to `amount - refundedAmount`), verify `origPayment.refundedAmount + refundAmount <= origPayment.amount` (`409 EXCESS_TENDER_REFUND`), and verify `method === origPayment.method` (`CASH` in pilot).

---

### 3.3 Retry & Uncertain-Checkout Recovery

- Dashboard attaches a single stable `Idempotency-Key` per intended checkout attempt.
- On timeout or uncertain response, the till offers **"Retry Same Checkout"** (re-sending the exact same key + payload to `POST /admin/pos/sales/create/:storeId` -> replaying the committed receipt or completing cleanly) AND a lookup query (`GET /admin/pos/sales/read?storeId=...&registerSessionId=...`) before clearing the cart or initiating a new key!

---

## 4. Phase 4B Verification Matrix (Before Pilot Cutover)

1. **Register Lifecycle & Concurrent Close vs. Checkout:**
   - Partial unique index rejects opening a second `OPEN` session on the same `Register` (`23505` -> `409`).
   - Parallel `CHECKOUT` + `TILL_CLOSE` on the same `RegisterSession`: serialized by `RegisterSession FOR UPDATE`. Either checkout commits first (`expectedClosingCash` includes it) or close commits first and checkout fails cleanly (`409 REGISTER_SESSION_NOT_OPEN`).
   - Insufficient drawer cash check blocks cash refund or paid-out exceeding drawer cash (`409 INSUFFICIENT_DRAWER_CASH`).
2. **Mixed-Lot Partial Returns & Concurrent Return Contention:**
   - Checkout spanning Lot A + Lot B (`1` + `3` units), followed by two concurrent partial returns requesting `3` units each: exactly one succeeds (`4 - 3 = 1` remaining) and one fails (`409 EXCESS_RETURN_QUANTITY`).
   - Cumulative rounding across `3` equal partial returns of a `₹100.00` line pays `33.33 + 33.34 + 33.33 = 100.00` (`refundedAmount == lineTotal`).
   - Attempting `RESTOCKABLE` return on a now-expired lot is rejected (`409`), while `DAMAGED_DISPOSE` / `EXPIRED_DISPOSE` succeeds without increasing `StockBalance.onHandQty` or leaving `StockBatch` untouched.
   - Re-activating a `DEPLETED` unexpired lot via `RESTOCKABLE` return transitions batch `status = 'ACTIVE'` cleanly and reconciles `StockBalance.onHandQty == SUM(StockBatch.remainingQty)`.
3. **Receipts, CBIC Length & Midnight Operation:**
   - `Sale.documentNo` and `SalesReturn.documentNo` match `<= 16` chars (e.g. `C01-26-0000001`), snapshot seller GSTIN/address/prices/taxes, and remain identical on reprint after editing `Product.sellingPrice` or `Store.address`.
   - Night-shift `RegisterSession` spanning `22:00 IST -> 07:00 IST` (across `04:00` business-date cutoff) reconciles all cash sales/refunds into one session variance while daily sales reports split accurately by `Sale.businessDate`, and fiscal year resets cleanly on April 1 in `outletCalendarDateStr`.
4. **Same-Key Checkout Replay & Cross-Outlet Guard:**
   - Replaying the same `Idempotency-Key` on a committed checkout (even after selling the last unit of an item) returns the identical `Sale` and `documentNo` without deducting stock twice or incrementing `DocumentSequence` twice.
   - Cashier scoped to Outlet A cannot checkout/refund on Outlet B's register or return an Outlet B sale at Outlet A (`403` / `404`).

---

## 5. Client Sign-Off Needed Before Writing Phase 4B Migration

1. **Tax Pricing Mode:** Confirm whether approved catalog prices (`Product.sellingPrice` / `StoreProduct.sellingPriceOverride`) are **tax-inclusive (recommended for grocery retail)** vs. tax-exclusive, and whether GST breakdown requires `hsnCode` printed on pilot B2C receipts.
2. **Approved Numbering Series & Sample Receipt:** Confirm the `<= 16`-character outlet invoice/credit-note prefixes per GSTIN registration (`C01-26-0000001` / `R01-26-0000001` format) with the client accountant and provide a sample receipt & return credit-note layout.
3. **Authorized Outage Procedure:** Confirm manual pre-printed emergency bill-book and delayed entry reconciliation procedures when an outlet loses connectivity during 24/7 operation.
4. **Pilot Policy Confirmation:** Confirm pilot defaults: cash-only start (`UPI`/`CARD` deferred until EDC/UTR reconciliation rules are approved), no automatic rupee rounding, manager-only refunds (`RETURN:APPROVE`), one accountable cashier per till session, and non-reserving held carts.
