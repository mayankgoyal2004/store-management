// KOT + Tax Invoice Receipt HTML builders for FreshMart / 24Seven ERP

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtMoney(n) {
  return Number(n || 0).toFixed(2);
}

function fmtQty(q) {
  const num = Number(q || 0);
  if (!Number.isFinite(num)) return "0";
  return Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, "");
}

function cleanBrandName(value) {
  if (typeof value !== "string") return "";
  return value.replace(/^welcome\s+to\s+/i, "").replace(/\s+/g, " ").trim();
}

function orderTypeBadge(type) {
  const normalized = String(type || "").toLowerCase();
  const map = {
    dine_in: {
      label: "DINE-IN",
      style: "background:#000;color:#fff;border:2px solid #000;",
    },
    takeaway: {
      label: "TAKEAWAY",
      style: "background:#fff;color:#000;border:2px solid #000;",
    },
    delivery: {
      label: "DELIVERY",
      style: "background:#fff;color:#000;border:2px dashed #000;",
    },
    swiggy: {
      label: "SWIGGY",
      style: "background:#fff;color:#000;border:2px dashed #000;",
    },
    zomato: {
      label: "ZOMATO",
      style: "background:#fff;color:#000;border:2px dotted #000;",
    },
    counter: {
      label: "COUNTER",
      style: "background:#fff;color:#000;border:2px solid #000;",
    },
  };
  return (
    map[normalized] || {
      label: (type || "ORDER").toUpperCase(),
      style: "background:#fff;color:#000;border:2px solid #000;",
    }
  );
}

const DEFAULT_PAPER_WIDTH_MM = 80;
const MIN_THERMAL_WIDTH_MM = 38;
const MAX_THERMAL_WIDTH_MM = 120;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundHalf(value) {
  return Math.round(value * 2) / 2;
}

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function isAutoPaperSetting(value) {
  if (typeof value !== "string") return false;
  const compact = value.trim().toUpperCase().replace(/\s+/g, "");
  return compact === "AUTO" || compact === "DYNAMIC";
}

function normalizePaperWidthMm(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value >= MIN_THERMAL_WIDTH_MM && value <= MAX_THERMAL_WIDTH_MM) {
      return roundOne(value);
    }
    return DEFAULT_PAPER_WIDTH_MM;
  }
  if (typeof value === "string") {
    const compact = value.trim().toUpperCase().replace(/\s+/g, "");
    const match =
      /^(\d+(?:\.\d+)?)(?:MM)?$/.exec(compact) ||
      /^MM_(\d+(?:\.\d+)?)$/.exec(compact);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed >= MIN_THERMAL_WIDTH_MM && parsed <= MAX_THERMAL_WIDTH_MM) {
        return roundOne(parsed);
      }
    }
  }
  return DEFAULT_PAPER_WIDTH_MM;
}

function computePaperLayout(paperWidthMm = DEFAULT_PAPER_WIDTH_MM, { driverIncludesMargin = false } = {}) {
  const widthMm = normalizePaperWidthMm(paperWidthMm);
  const paddingXMm = driverIncludesMargin
    ? roundHalf(clamp(widthMm * 0.022, 1, 2.5))
    : roundHalf(clamp((widthMm - 36) * 0.055 + 1.1, 1.5, 5));
  const paddingYMm = roundHalf(clamp(paddingXMm + 0.8, 2.5, 5));
  const contentWidthMm = roundOne(Math.max(30, widthMm - paddingXMm * 2));
  const scale = clamp(contentWidthMm / 73, 0.66, 1.22);

  const compact = contentWidthMm < 60;
  return {
    widthMm,
    contentWidthMm,
    paddingCss: `${paddingYMm}mm ${paddingXMm}mm`,
    compact,
    fontPx: {
      body: Math.round(clamp(13 * scale, 9.5, 16)),
      xs: Math.round(clamp(10.5 * scale, 8.5, 13)),
      sm: Math.round(clamp(12 * scale, 9, 14)),
      md: Math.round(clamp(13.5 * scale, 10, 16)),
      lg: Math.round(clamp(16 * scale, 11.5, 19)),
      xl: Math.round(clamp(18 * scale, 13, 22)),
      header: Math.round(clamp(18 * scale, 13, 22)),
      invoiceTitle: Math.round(clamp(17 * scale, 12.5, 21)),
      total: Math.round(clamp(18 * scale, 13, 22)),
      kotOrderNo: Math.round(clamp(13 * scale, 10, 16)),
      kotItem: Math.round(clamp(14 * scale, 11, 17)),
      kotQty: Math.round(clamp(24 * scale, 17, 28)),
      kotQtyMinWidth: Math.round(clamp(36 * scale, 26, 42)),
      kotBadge: Math.round(clamp(12 * scale, 9.5, 14)),
      huge: Math.round(clamp(48 * scale, 30, 56)),
    },
    logoHeightPx: Math.round(clamp(36 * scale, 24, 46)),
    qrSizePx: Math.round(clamp(56 * scale, 40, 72)),
    dashedMarginPx: Math.round(clamp(7 * scale, 4, 9)),
    doubleMarginPx: Math.round(clamp(9 * scale, 5, 11)),
    itemCols: compact
      ? { qtyWidth: "15%", rateWidth: "22%", amtWidth: "25%", padPx: 2 }
      : { qtyWidth: "16%", rateWidth: "22%", amtWidth: "25%", padPx: 4 },
  };
}

function wrap(body, extraCss = "", paperWidthMm = 80, options = {}) {
  const layout = options.layout || computePaperLayout(paperWidthMm, options);
  const width = layout.widthMm;
  const pageWidth = options.pageWidthMm !== undefined
    ? normalizePaperWidthMm(options.pageWidthMm)
    : width;
  const rawOrigin = Number(options.originWidthMm || 0);
  const safeOrigin = Number.isFinite(rawOrigin) && rawOrigin > 0
    ? roundOne(Math.min(rawOrigin, 12))
    : 0;
  const effectiveBodyWidth = safeOrigin > 0
    ? roundOne(Math.max(30, Math.min(width, pageWidth - safeOrigin)))
    : width;
  const bodyMarginCss = safeOrigin > 0
    ? `margin: 0 0 0 ${safeOrigin}mm;`
    : width < pageWidth
      ? "margin: 0 auto;"
      : "margin: 0;";
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  @page { size: ${pageWidth}mm auto; margin: 0; }
  * { margin:0; padding:0; box-sizing:border-box; font-family:'Consolas','Courier New',Courier,monospace; }
  body {
    font-family: 'Consolas', 'Courier New', Courier, monospace;
    width: ${effectiveBodyWidth}mm;
    ${bodyMarginCss}
    max-width: 100%;
    overflow-x: hidden;
    padding: ${layout.paddingCss};
    font-size: ${layout.fontPx.body}px;
    color: #000;
    background: #fff;
    font-weight: normal;
  }
  .center { text-align: center; overflow-wrap: anywhere; word-break: break-word; }
  .right  { text-align: right; }
  .dashed { border-top: 1px dashed #000; margin: ${layout.dashedMarginPx}px 0; }
  .double { border-top: 3px double #000; margin: ${layout.doubleMarginPx}px 0; }
  .row    { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; }
  .row > span { min-width: 0; overflow-wrap: anywhere; }
  .xs     { font-size: ${layout.fontPx.xs}px; }
  .sm     { font-size: ${layout.fontPx.sm}px; }
  .md     { font-size: ${layout.fontPx.md}px; }
  .lg     { font-size: ${layout.fontPx.lg}px; }
  .xl     { font-size: ${layout.fontPx.xl}px; }
  .huge   { font-size: ${layout.fontPx.huge}px; line-height: 1; }
  .muted  { color: #333; font-weight: normal; }
  ${extraCss}
</style>
</head>
<body>${body}</body>
</html>`;
}

function buildKOTHtml(data, options = {}) {
  const {
    order_number = "---",
    order_type,
    table_num,
    table_label,
    register_code = "",
    customer_name_display = "",
    created_at,
    notes = "",
    branch_name = "FreshMart Cafe",
    branch_address = "",
    branch_phone = "",
    kot_items = [],
  } = data;

  const layout = computePaperLayout(options.paperWidthMm, {
    driverIncludesMargin: Boolean(options.driverIncludesMargin),
  });
  const badge = orderTypeBadge(order_type);
  const orderDate = created_at ? new Date(created_at) : new Date();
  const dateStr = orderDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
  const timeStr = orderDate.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  const itemRows = kot_items
    .map((item) => {
      const vegColor = item.is_veg ? "#15803d" : "#b91c1c";
      const vegLabel = item.is_veg ? "VEG" : "NON-VEG";
      const addonsList = Array.isArray(item.addons) ? item.addons : [];
      const addonsHtml = addonsList.length
        ? addonsList
            .map(
              (a) =>
                `<div style="font-size:${layout.fontPx.xs}px;font-weight:700;margin-top:2px;padding-left:10px;">+ ${escapeHtml(a.quantity ?? 1)}× ${escapeHtml(a.name || "")}</div>`,
            )
            .join("")
        : "";
      const comboParts = Array.isArray(item.combo?.items) ? item.combo.items : [];
      const comboHtml = comboParts.length
        ? comboParts
            .map(
              (ci) => `
          <div style="font-size:${layout.fontPx.xs}px;font-weight:700;margin-top:2px;padding-left:10px;">
            - ${(Number(ci.quantity) || 1) * (Number(item.qty) || 1)}× ${escapeHtml(ci.menuItem?.name || ci.name || "")}
          </div>`,
            )
            .join("")
        : "";
      const variantLabel = item.variantName || item.variant?.name || "";
      return `
      <div style="display:flex;align-items:baseline;margin:${layout.compact ? 8 : 12}px 0;gap:${layout.compact ? 6 : 8}px;">
        <div style="flex-shrink:0;font-size:${layout.fontPx.kotQty}px;font-weight:900;min-width:${layout.fontPx.kotQtyMinWidth}px;text-align:right;">${fmtQty(item.qty)}×</div>
        <div style="flex:1;min-width:0;overflow-wrap:anywhere;">
          <div style="font-size:${layout.fontPx.kotItem}px;font-weight:900;text-transform:uppercase;letter-spacing:.5px;word-wrap:break-word;">${escapeHtml(item.name)}${variantLabel ? ` (${escapeHtml(variantLabel)})` : ""}</div>
          ${addonsHtml}
          ${comboHtml}
          ${
            item.is_veg !== undefined
              ? `<div style="display:inline-flex;align-items:center;gap:3px;margin-top:2px;">
                  <div style="width:12px;height:12px;border:2px solid ${vegColor};border-radius:2px;display:flex;align-items:center;justify-content:center;">
                    <div style="width:6px;height:6px;border-radius:50%;background:${vegColor};"></div>
                  </div>
                  <span style="font-size:8px;font-weight:900;color:${vegColor};">${vegLabel}</span>
                </div>`
              : ""
          }
        </div>
      </div>`;
    })
    .join("");

  const body = `
    <div class="center">
      <div class="xl" style="font-weight:900;line-height:1.2;word-wrap:break-word;">${escapeHtml(branch_name)}</div>
      ${branch_address ? `<div class="sm" style="margin-top:2px;line-height:1.3;word-wrap:break-word;">${escapeHtml(branch_address)}</div>` : ""}
      ${branch_phone ? `<div class="sm" style="margin-top:2px;">Ph: ${escapeHtml(branch_phone)}</div>` : ""}
    </div>

    <div class="double"></div>

    <div class="center" style="margin:6px 0 2px;">
      <div class="xs muted" style="text-transform:uppercase;letter-spacing:1px;">KITCHEN ORDER TICKET</div>
      <div class="md" style="font-weight:900;word-wrap:break-word;margin-top:2px;">#${escapeHtml(order_number)}</div>
      ${register_code ? `<div class="xs muted">Counter: ${escapeHtml(register_code)}</div>` : ""}
    </div>

    <div class="center" style="margin:4px 0;">
      <span style="display:inline-block;padding:${layout.compact ? "3px 8px" : "4px 12px"};font-weight:900;text-transform:uppercase;letter-spacing:${layout.compact ? "1px" : "2px"};font-size:${layout.fontPx.kotBadge}px;${badge.style}">${escapeHtml(badge.label)}</span>
    </div>

    <div class="dashed"></div>

    ${
      table_num != null
        ? `<div class="center" style="margin:8px 0;">
            <div class="sm muted" style="text-transform:uppercase;">Table</div>
            <div class="huge" style="font-weight:900;">${escapeHtml(table_num)}</div>
            ${table_label ? `<div class="md" style="font-weight:bold;">${escapeHtml(table_label)}</div>` : ""}
           </div>`
        : ""
    }

    ${
      customer_name_display
        ? `<div class="center" style="margin:6px 0;">
            <div class="sm muted" style="text-transform:uppercase;">Customer</div>
            <div style="font-size:${layout.fontPx.kotItem}px;font-weight:900;margin-top:2px;word-wrap:break-word;">${escapeHtml(customer_name_display)}</div>
           </div>`
        : ""
    }

    <div class="row sm">
      <span>${escapeHtml(dateStr)}</span>
      <span style="font-weight:900;">${escapeHtml(timeStr)}</span>
    </div>

    <div class="double"></div>

    ${itemRows}

    ${
      notes
        ? `<div class="dashed"></div>
           <div class="sm muted" style="text-transform:uppercase;margin-bottom:4px;">Notes / Special Instructions</div>
           <div style="font-size:${layout.fontPx.sm}px;padding:4px 0;border-left:3px solid #000;padding-left:6px;word-wrap:break-word;">${escapeHtml(notes)}</div>`
        : ""
    }

    <div class="double"></div>
    <div class="center xs muted">Printed: ${escapeHtml(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }))}</div>
  `;

  return wrap(body, "", layout.widthMm, {
    layout,
    pageWidthMm: options.pageWidthMm,
    originWidthMm: options.originWidthMm,
  });
}

function buildReceiptHtml(data, options = {}) {
  const s = data.settings || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const requestedWidth =
    options.paperWidthMm !== undefined ? options.paperWidthMm : s.paper_size;
  const layout = computePaperLayout(requestedWidth, {
    driverIncludesMargin: Boolean(options.driverIncludesMargin),
  });

  const branchName = cleanBrandName(data.branch_name || s.branch_name || "");
  const brandName = cleanBrandName(
    data.brand_name || s.restaurant_name || s.restaurantName || s.store_name || "",
  );
  const header =
    (typeof s.receipt_header === "string" && s.receipt_header.trim()) ||
    branchName ||
    brandName ||
    "FreshMart Retail";

  const tagline = s.tagline || "";
  const address = data.branch_address || s.address || "";
  const phone = data.branch_phone || s.phone || "";
  const gstNumber = s.gst_number || s.gstin || "";
  const fssaiNumber = s.fssai_number || "";
  const footer =
    (typeof s.receipt_footer === "string" && s.receipt_footer.trim()) ||
    "Thank you for shopping with us!";
  const note = s.receipt_note || "";
  const showLogo = s.show_logo !== false;
  const logoUrl = s.receipt_logo_url || s.logo_url || "";
  const qrUrl = s.receipt_qr_url || "";

  const orderTypeRaw = data.type || data.order_type || "";
  const orderTypeLabel =
    {
      dine_in: "Dine-in",
      takeaway: "Takeaway",
      delivery: "Delivery",
      swiggy: "Swiggy",
      zomato: "Zomato",
      counter: "Counter",
    }[String(orderTypeRaw).toLowerCase()] || orderTypeRaw;

  const isTaxInclusive = data.is_tax_inclusive !== false;
  const subtotal = Number(data.subtotal || 0);
  const itemDiscount = Number(data.item_discount_total || 0);
  const discount = Number(data.discount || 0);
  const packagingTotal = Number(data.packaging_total || 0);
  const roundOff = Number(data.round_off || 0);
  const tax = Number(data.tax || 0);
  const total = Number(data.total || 0);

  const showGst = s.show_gst !== false && data.gst_enabled !== false && tax > 0;
  const showDiscount = s.show_discount !== false && discount > 0;
  const billedBy = data.billed_by || "—";

  const cgst = Number((tax / 2).toFixed(2));
  const sgst = Number((tax - cgst).toFixed(2));
  const taxable = Math.max(0, subtotal - itemDiscount - discount);

  const paymentsList = Array.isArray(data.payments) ? data.payments : [];
  const paymentSummary =
    paymentsList.length > 0
      ? paymentsList.map((p) => `${String(p.method || "").toUpperCase()} ₹${fmtMoney(p.amount)}`).join(" + ")
      : data.payment_method
        ? String(data.payment_method).toUpperCase()
        : "";

  const paid = data.paid_amount ?? data.amount_paid ?? data.paidAmount;
  const change =
    data.change_given != null
      ? Number(data.change_given)
      : paid != null
        ? Number(paid) - total
        : null;
  const orderDate = data.created_at ? new Date(data.created_at) : new Date();
  const billNo = String(data.order_number || "---").replace(/^#/, "");
  const website = s.website || s.website_url || "";
  const poweredBy = s.powered_by || "";

  const COL = {
    qty: `width:${layout.itemCols.qtyWidth};text-align:center;flex-shrink:0;white-space:nowrap;`,
    rate: `width:${layout.itemCols.rateWidth};text-align:right;padding-right:${layout.itemCols.padPx}px;flex-shrink:0;white-space:nowrap;`,
    amt: `width:${layout.itemCols.amtWidth};text-align:right;flex-shrink:0;white-space:nowrap;`,
  };

  const itemRows = items
    .map((item) => {
      const qty = Number(item.quantity ?? item.qty ?? 1);
      const price = Number(item.price ?? 0);
      const lineTotal =
        item.line_total != null ? Number(item.line_total) : qty * price;
      const unitLabel = item.unit ? ` ${escapeHtml(item.unit)}` : "";
      const qtyText = `${fmtQty(qty)}${unitLabel}`;
      const variantLabel = item.variantName || item.variant?.name || "";

      const addonsList = Array.isArray(item.addons) ? item.addons : [];
      const addonsHtml = addonsList.length
        ? `<div style="font-size:${Math.max(8, layout.fontPx.xs - 1)}px;padding-left:${layout.itemCols.padPx}px;">${addonsList
            .map((a) => `<div>+ ${escapeHtml(a.quantity ?? 1)}× ${escapeHtml(a.name || "")}</div>`)
            .join("")}</div>`
        : "";

      const comboParts = Array.isArray(item.combo?.items) ? item.combo.items : [];
      const comboHtml = comboParts.length
        ? `<div style="font-size:${Math.max(8, layout.fontPx.xs - 1)}px;padding-left:${layout.itemCols.padPx}px;">
            ${comboParts
              .map(
                (ci) =>
                  `<div>- ${(Number(ci.quantity) || 1) * qty}× ${escapeHtml(ci.menuItem?.name || ci.name || "")}</div>`,
              )
              .join("")}
          </div>`
        : "";

      const itemDiscountAmt = Number(item.discount_amount || 0);
      const discountLine =
        itemDiscountAmt > 0
          ? `<div style="font-size:${Math.max(8, layout.fontPx.xs - 1)}px;color:#333;">Disc: -₹${fmtMoney(itemDiscountAmt)}</div>`
          : "";

      return `
  <div style="display:flex;align-items:baseline;margin:3px 0;">
    <span style="flex:1;min-width:0;overflow-wrap:anywhere;word-break:break-word;padding-right:${layout.itemCols.padPx}px;">${escapeHtml(item.name)}${variantLabel ? ` (${escapeHtml(variantLabel)})` : ""}${addonsHtml}${comboHtml}${discountLine}</span>
    <span style="${COL.qty}">${qtyText}</span>
    <span style="${COL.rate}">${fmtMoney(price)}</span>
    <span style="${COL.amt}">${fmtMoney(lineTotal)}</span>
  </div>`;
    })
    .join("");

  const body = `
    ${showLogo && logoUrl ? `<img src="${escapeHtml(logoUrl)}" style="max-width:100%;width:auto;max-height:${layout.logoHeightPx}px;height:auto;display:block;margin:0 auto 6px;object-fit:contain;" alt="logo"/>` : ""}

    <div class="center" style="font-size:${layout.fontPx.header}px;font-weight:900;letter-spacing:${layout.compact ? "0.5px" : "1px"};">${escapeHtml(header)}</div>
    ${brandName && brandName !== header ? `<div class="center sm" style="font-weight:700;">${escapeHtml(brandName)}</div>` : ""}
    ${tagline ? `<div class="center xs muted">${escapeHtml(tagline)}</div>` : ""}
    ${s.show_branch_address !== false && address ? `<div class="center sm">${escapeHtml(address)}</div>` : ""}
    ${s.show_phone !== false && phone ? `<div class="center sm">Ph: ${escapeHtml(phone)}</div>` : ""}
    ${s.show_gst_number !== false && gstNumber ? `<div class="center sm">GSTIN: ${escapeHtml(gstNumber)}</div>` : ""}
    ${s.show_fssai_number !== false && fssaiNumber ? `<div class="center sm">FSSAI: ${escapeHtml(fssaiNumber)}</div>` : ""}

    <div class="dashed"></div>
    <div class="center" style="font-size:${layout.fontPx.invoiceTitle}px;font-weight:900;letter-spacing:${layout.compact ? "1px" : "2px"};">TAX INVOICE</div>
    <div class="dashed"></div>

    <div class="sm">
      <div style="display:flex;justify-content:space-between;gap:4px;">
        <span style="min-width:0;overflow-wrap:anywhere;">Inv: ${escapeHtml(billNo)}</span>
        <span style="flex-shrink:0;white-space:nowrap;">${escapeHtml(orderDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }))}</span>
      </div>
      <div style="display:flex;justify-content:space-between;gap:4px;">
        <span style="flex-shrink:0;white-space:nowrap;">Time: ${escapeHtml(orderDate.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }))}</span>
        ${data.register_code ? `<span style="min-width:0;overflow-wrap:anywhere;text-align:right;">Till: ${escapeHtml(data.register_code)}</span>` : data.table_number ? `<span style="min-width:0;overflow-wrap:anywhere;text-align:right;">Table: ${escapeHtml(data.table_number)}</span>` : ""}
      </div>
      ${s.show_order_type !== false && orderTypeLabel ? `<div style="overflow-wrap:anywhere;">Mode: ${escapeHtml(String(orderTypeLabel).toUpperCase())}</div>` : ""}
      <div style="overflow-wrap:anywhere;">Cashier: ${escapeHtml(billedBy)}</div>
      ${data.customer_name ? `<div style="overflow-wrap:anywhere;">Customer: ${escapeHtml(data.customer_name)}${data.customer_phone ? ` (${escapeHtml(data.customer_phone)})` : ""}</div>` : data.customer_phone ? `<div style="overflow-wrap:anywhere;">Phone: ${escapeHtml(data.customer_phone)}</div>` : ""}
    </div>

    <div class="dashed"></div>
    <div class="sm" style="display:flex;font-weight:900;">
      <span style="flex:1;min-width:0;">ITEM</span>
      <span style="${COL.qty}">QTY</span>
      <span style="${COL.rate}">RATE</span>
      <span style="${COL.amt}">AMT</span>
    </div>
    <div class="dashed"></div>

    <div class="sm">${itemRows}</div>

    <div class="dashed"></div>
    <div class="row sm"><span>${isTaxInclusive ? "Subtotal (incl. GST)" : "SUBTOTAL"}</span><span>${fmtMoney(subtotal)}</span></div>
    ${itemDiscount > 0 ? `<div class="row sm"><span>Item Discount</span><span>-${fmtMoney(itemDiscount)}</span></div>` : ""}
    ${showDiscount ? `<div class="row sm"><span>Discount${data.coupon_code ? ` (${escapeHtml(data.coupon_code)})` : ""}</span><span>-${fmtMoney(discount)}</span></div>` : ""}
    ${packagingTotal > 0 ? `<div class="row sm"><span>Packaging</span><span>${fmtMoney(packagingTotal)}</span></div>` : ""}
    ${roundOff !== 0 ? `<div class="row sm"><span>Round Off</span><span>${roundOff > 0 ? "+" : ""}${fmtMoney(roundOff)}</span></div>` : ""}

    ${
      showGst
        ? `<div class="dashed"></div>
           ${!isTaxInclusive ? `<div class="row sm"><span>Taxable Amount</span><span>${fmtMoney(taxable)}</span></div>` : `<div class="row sm"><span>Included GST</span><span>${fmtMoney(tax)}</span></div>`}
           <div class="row xs muted"><span>CGST</span><span>${fmtMoney(cgst)}</span></div>
           <div class="row xs muted"><span>SGST</span><span>${fmtMoney(sgst)}</span></div>`
        : ""
    }

    <div class="dashed"></div>
    <div class="row" style="font-size:${layout.fontPx.total}px;font-weight:900;">
      <span>GRAND TOTAL</span><span>₹${fmtMoney(total)}</span>
    </div>
    <div class="double"></div>

    ${s.show_payment_method !== false && paymentSummary ? `<div class="row sm"><span>Payment:</span><span style="text-align:right;">${escapeHtml(paymentSummary)}</span></div>` : ""}
    ${paid != null ? `<div class="row sm"><span>Paid:</span><span>₹${fmtMoney(paid)}</span></div>` : ""}
    ${change != null && change > 0 ? `<div class="row sm"><span>Change:</span><span>₹${fmtMoney(change)}</span></div>` : ""}

    <div class="dashed"></div>
    <div class="center md">${escapeHtml(footer)}</div>
    ${note ? `<div class="center xs muted">${escapeHtml(note)}</div>` : ""}

    ${
      s.show_upi_qr !== false && (qrUrl || s.upi_id)
        ? `<div class="center xs" style="margin-top:6px;">Scan QR</div>
           ${
             qrUrl
               ? `<img src="${escapeHtml(qrUrl)}" style="width:${layout.qrSizePx}px;height:${layout.qrSizePx}px;display:block;margin:4px auto;border:1px solid #ccc;border-radius:4px;padding:2px;object-fit:contain;" alt="QR"/>`
               : `<div style="width:${layout.qrSizePx}px;height:${layout.qrSizePx}px;margin:4px auto;border:1px solid #ccc;border-radius:4px;background:#f9f9f9;display:flex;align-items:center;justify-content:center;"><span style="font-size:7px;color:#666;text-align:center;">QR<br/>${escapeHtml(s.upi_id)}</span></div>`
           }`
        : ""
    }

    ${website ? `<div class="center sm">${escapeHtml(website)}</div>` : ""}
    ${poweredBy ? `<div class="dashed"></div><div class="center xs muted">${escapeHtml(poweredBy)}</div>` : ""}
  `;

  return wrap(body, "", layout.widthMm, {
    layout,
    pageWidthMm: options.pageWidthMm,
    originWidthMm: options.originWidthMm,
  });
}

module.exports = {
  buildKOTHtml,
  buildReceiptHtml,
  computePaperLayout,
  escapeHtml,
  isAutoPaperSetting,
  normalizePaperWidthMm,
};
