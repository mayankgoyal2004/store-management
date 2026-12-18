import assert from "node:assert/strict";
import {
  formatIsoDateUtc,
  getOutletBusinessDate,
  getOutletCalendarDateStr,
} from "../../../services/inventory/businessDate.js";
import {
  COST_SCALE,
  QTY_SCALE,
  blendWeightedCost4,
  computeValueMoney2,
  formatScaledDecimal,
  parseScaledDecimal,
  validateProductQuantityScale,
} from "../../../services/inventory/decimal.js";

function run() {
  // 1. Fixed-point half-up weighted cost blending:
  // Remaining: 6.000 @ 100.0000 + Incoming: 4.000 @ 120.0000 => 108.0000
  const blended = blendWeightedCost4(
    parseScaledDecimal("6.000", QTY_SCALE),
    parseScaledDecimal("100.0000", COST_SCALE),
    parseScaledDecimal("4.000", QTY_SCALE),
    parseScaledDecimal("120.0000", COST_SCALE)
  );
  assert.equal(formatScaledDecimal(blended, COST_SCALE), "108.0000");

  // Half-up tie break: 1 @ 10.0001 + 1 @ 10.0002 -> 10.00015 -> rounds HALF UP to 10.0002
  const tie = blendWeightedCost4(
    parseScaledDecimal("1", QTY_SCALE),
    parseScaledDecimal("10.0001", COST_SCALE),
    parseScaledDecimal("1", QTY_SCALE),
    parseScaledDecimal("10.0002", COST_SCALE)
  );
  assert.equal(formatScaledDecimal(tie, COST_SCALE), "10.0002");

  // Currency rounding from 3-decimal qty & 4-decimal cost:
  // 0.333 * 100.0005 = 33.3001665 -> 33.30
  assert.equal(
    computeValueMoney2(
      parseScaledDecimal("0.333", QTY_SCALE),
      parseScaledDecimal("100.0005", COST_SCALE)
    ),
    "33.30"
  );

  // 2. Unit scale enforcement
  assert.equal(
    validateProductQuantityScale(2, { baseUnit: "PCS", isWeightBased: false, sku: "A" }).ok,
    true
  );
  assert.equal(
    validateProductQuantityScale(2.5, { baseUnit: "PCS", isWeightBased: false, sku: "A" }).ok,
    false
  );
  assert.equal(
    validateProductQuantityScale("1.255", { baseUnit: "KG", isWeightBased: true, sku: "B" }).ok,
    true
  );
  assert.equal(
    validateProductQuantityScale("1.2554", { baseUnit: "KG", isWeightBased: true, sku: "B" }).ok,
    false
  );

  // 3. Calendar date vs reporting cutoff across month boundary (2026-03-01 02:30 IST = 2026-02-28T21:00:00Z)
  const marchFirst230amIst = new Date("2026-02-28T21:00:00.000Z");
  assert.equal(getOutletCalendarDateStr(marchFirst230amIst, "Asia/Kolkata"), "2026-03-01");
  assert.equal(
    formatIsoDateUtc(getOutletBusinessDate(marchFirst230amIst, "Asia/Kolkata", 0)),
    "2026-03-01"
  );
  assert.equal(
    formatIsoDateUtc(getOutletBusinessDate(marchFirst230amIst, "Asia/Kolkata", 240)),
    "2026-02-28"
  );

  // Exact cutoff instant 04:00 IST (2026-02-28T22:30:00Z) -> flips to 2026-03-01
  const marchFirst400amIst = new Date("2026-02-28T22:30:00.000Z");
  assert.equal(
    formatIsoDateUtc(getOutletBusinessDate(marchFirst400amIst, "Asia/Kolkata", 240)),
    "2026-03-01"
  );

  console.log("✅ Phase 4A decimal & timezone boundary unit tests passed");
}

run();
