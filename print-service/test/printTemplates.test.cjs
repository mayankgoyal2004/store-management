const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildKOTHtml,
  buildReceiptHtml,
  computePaperLayout,
  isAutoPaperSetting,
  normalizePaperWidthMm,
} = require(path.join(__dirname, "..", "src", "templates.js"));

const {
  detectPrinterPaperProfile,
  mergeWindowsProbeEntry,
  parsePrintCapabilitiesXml,
  parseWidthHintFromText,
  resolvePaperProfileForPrinter,
} = require(path.join(__dirname, "..", "src", "paperDetection.js"));

test("paper detection parses Windows XML and falls back across printer hints", async () => {
  const ticket = `<psf:PrintTicket><psf:Feature name="psk:PageMediaSize"><psf:Option name="ns0000:CUSTOMSIZE"><psf:ScoredProperty name="psk:MediaSizeWidth"><psf:Value>72249</psf:Value></psf:ScoredProperty></psf:Option></psf:Feature></psf:PrintTicket>`;
  const caps = `<psf:PrintCapabilities><psf:Property name="psk:PageImageableSize"><psf:Property name="psk:ImageableSizeWidth"><psf:Value>72196</psf:Value></psf:Property></psf:Property></psf:PrintCapabilities>`;

  const profile = parsePrintCapabilitiesXml(ticket, caps);
  assert.equal(profile.paperWidthMm, 72.2);
  assert.equal(profile.pageSizeWidthMm, 72.2);
  assert.equal(profile.driverIncludesMargin, true);

  const xp58 = await detectPrinterPaperProfile(
    { name: "Xprinter XP-58 Series", options: {} },
    { queryConfig: async () => null },
  );
  assert.equal(xp58.paperWidthMm, 58);
  assert.equal(parseWidthHintFromText("RETSOL RTP-81"), 72);
});

test("buildReceiptHtml renders grocery inclusive GST, units, split tenders, and escapes HTML", () => {
  assert.equal(isAutoPaperSetting("auto"), true);
  assert.equal(normalizePaperWidthMm("58mm"), 58);
  assert.equal(computePaperLayout(58).compact, true);

  const html = buildReceiptHtml(
    {
      order_number: "FM-2026-0001",
      register_code: "TILL-01",
      billed_by: "Rohan Mehta",
      customer_name: "A & B <Grocers>",
      customer_phone: "+919800000010",
      is_tax_inclusive: true,
      subtotal: 250,
      discount: 10,
      coupon_code: "FRESH10",
      tax: 11.43,
      total: 240,
      paid_amount: 250,
      change_given: 10,
      payments: [
        { method: "CASH", amount: 150 },
        { method: "UPI", amount: 100 },
      ],
      items: [
        {
          name: "Sugar & Spice",
          quantity: 1.5,
          unit: "kg",
          price: 100,
          line_total: 150,
        },
        {
          name: "Whole Milk",
          quantity: 2,
          unit: "pcs",
          price: 50,
          line_total: 100,
        },
      ],
      branch_name: "FreshMart Sector 17",
      branch_address: "SCO 42, Chandigarh",
      settings: {
        paper_size: "58mm",
        receipt_header: "FreshMart Retail",
        receipt_footer: "Visit again!",
        gstin: "04AABCF4512K1Z5",
      },
    },
    { paperWidthMm: 58 },
  );

  assert.match(html, /@page \{ size: 58mm auto; margin: 0; \}/);
  assert.match(html, /A &amp; B &lt;Grocers&gt;/);
  assert.match(html, /Sugar &amp; Spice/);
  assert.match(html, /1\.5 kg/);
  assert.match(html, /Subtotal \(incl\. GST\)/);
  assert.match(html, /Included GST/);
  assert.match(html, /CASH ₹150\.00 \+ UPI ₹100\.00/);
  assert.match(html, /Discount \(FRESH10\)/);
  assert.match(html, /Visit again!/);
});

test("buildKOTHtml renders cafe counter KOT with variants, addons, and notes", () => {
  const kot = buildKOTHtml(
    {
      order_number: "FM-CAFE-009",
      order_type: "takeaway",
      register_code: "CAFE-01",
      branch_name: "FreshMart Sector 17",
      notes: "Less ice",
      kot_items: [
        {
          name: "Cold Coffee",
          qty: 2,
          is_veg: true,
          variantName: "Large",
          addons: [{ name: "Extra Shot", quantity: 1 }],
        },
      ],
    },
    { paperWidthMm: 80 },
  );

  assert.match(kot, /KITCHEN ORDER TICKET/);
  assert.match(kot, /TAKEAWAY/);
  assert.match(kot, /Cold Coffee \(Large\)/);
  assert.match(kot, /\+ 1× Extra Shot/);
  assert.match(kot, /Less ice/);
});

test("centers narrower body inside wider page and applies driver HardMarginX/OriginWidth left offset", async () => {
  const centered = buildReceiptHtml(
    { order_number: "FM-80", subtotal: 100, tax: 0, total: 100, items: [{ name: "Item", quantity: 1, price: 100 }] },
    { paperWidthMm: 72, pageWidthMm: 80 },
  );
  assert.match(centered, /@page \{ size: 80mm auto; margin: 0; \}/);
  assert.match(centered, /width: 72mm;\s+margin: 0 auto;/);

  const offset = buildReceiptHtml(
    { order_number: "FM-OFF", subtotal: 100, tax: 0, total: 100, items: [{ name: "Item", quantity: 1, price: 100 }] },
    { paperWidthMm: 72, pageWidthMm: 72, originWidthMm: 3.5 },
  );
  assert.match(offset, /width: 68\.5mm;\s+margin: 0 0 0 3\.5mm;/);

  const merged = mergeWindowsProbeEntry({
    name: "Generic Thermal",
    paperW_mm: 58,
    printableW_mm: 48,
    hardMarginX_mm: 3,
  });
  assert.equal(merged.paperWidthMm, 48);
  assert.equal(merged.pageSizeWidthMm, 58);
  assert.equal(merged.originWidthMm, 3);

  const resolved = await resolvePaperProfileForPrinter(
    { name: "Generic Thermal", options: {} },
    "80mm",
    { queryConfig: async () => merged },
  );
  assert.equal(resolved.paperWidthMm, 48);
  assert.equal(resolved.pageSizeWidthMm, 58);
  assert.equal(resolved.originWidthMm, 3);
});
