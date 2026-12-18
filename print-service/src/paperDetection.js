const { execFile } = require("node:child_process");

const MIN_THERMAL_WIDTH_MM = 38;
const MAX_THERMAL_WIDTH_MM = 120;
const CACHE_TTL_MS = 300_000;

const capabilityCache = new Map();
const inFlightQueries = new Map();
let inFlightWarmup = null;

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function isThermalWidthMm(value) {
  return Number.isFinite(value) && value >= MIN_THERMAL_WIDTH_MM && value <= MAX_THERMAL_WIDTH_MM;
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
    return 80;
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
  return 80;
}

function extractXmlValue(xml, propertyName) {
  if (typeof xml !== "string" || !xml) return null;
  const localName = String(propertyName).replace(/^[^:]+:/, "");
  const escaped = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `<(?:[a-z0-9_]+:)?(?:Scored)?Property\\s+[^>]*name=["'](?:[^"':]+:)?${escaped}["'][^>]*>\\s*<(?:[a-z0-9_]+:)?Value[^>]*>([^<]+)</(?:[a-z0-9_]+:)?Value>`,
    "i",
  );
  const match = regex.exec(xml);
  if (!match) return null;
  const num = Number(match[1].trim());
  return Number.isFinite(num) ? num : null;
}

function extractPageMediaSizeOptionName(xml) {
  if (typeof xml !== "string" || !xml) return null;
  const featureMatch =
    /<(?:[a-z0-9_]+:)?Feature\s+[^>]*name=["'](?:[^"':]+:)?PageMediaSize["'][^>]*>[\s\S]*?<(?:[a-z0-9_]+:)?Option\s+[^>]*name=["']([^"']+)["']/i.exec(
      xml,
    );
  return featureMatch ? featureMatch[1] : null;
}

function parseWidthHintFromText(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const mmMatch = /(?:^|[^0-9])(48|53|57|58|72|76|80|104|110)\s*(?:mm|[x×*]\s*\d+\s*mm)(?:[^a-z0-9]|$)/i.exec(text);
  if (mmMatch) {
    return Number(mmMatch[1]);
  }
  const modelMatch = /(?:pos|xp|rp|tvs|tm|mpt|gp|zj|hs|sp|ep|roll)[-_ ]?(53|58|80)(?:[^0-9]|$)/i.exec(
    text,
  );
  if (modelMatch) {
    return Number(modelMatch[1]);
  }
  if (/retsol|rtp[-_ ]?8[01]/i.test(text)) {
    return 72;
  }
  return null;
}

function parsePrintCapabilitiesXml(ticketXml, capabilitiesXml) {
  const imageableMicrons =
    extractXmlValue(capabilitiesXml, "psk:ImageableSizeWidth") ??
    extractXmlValue(capabilitiesXml, "psk:ExtentWidth");
  const originMicrons = extractXmlValue(capabilitiesXml, "psk:OriginWidth");
  const mediaMicrons = extractXmlValue(ticketXml, "psk:MediaSizeWidth");
  const optionName = extractPageMediaSizeOptionName(ticketXml);

  const imageableMm = imageableMicrons ? roundOne(imageableMicrons / 1000) : null;
  const originMm =
    originMicrons != null && originMicrons >= 0 && originMicrons <= 15000
      ? roundOne(originMicrons / 1000)
      : null;
  const mediaMm = mediaMicrons ? roundOne(mediaMicrons / 1000) : null;

  if (isThermalWidthMm(imageableMm)) {
    const pageSizeWidthMm = isThermalWidthMm(mediaMm) ? mediaMm : imageableMm;
    return {
      paperWidthMm: imageableMm,
      pageSizeWidthMm,
      originWidthMm: originMm,
      driverIncludesMargin: mediaMm == null || Math.abs(mediaMm - imageableMm) < 4,
      source: "windows-imageable-size",
      optionName,
    };
  }

  if (isThermalWidthMm(mediaMm)) {
    return {
      paperWidthMm: mediaMm,
      pageSizeWidthMm: mediaMm,
      originWidthMm: originMm,
      driverIncludesMargin: false,
      source: "windows-media-size",
      optionName,
    };
  }

  if (!mediaMm && !imageableMm && optionName) {
    const optionWidth = parseWidthHintFromText(optionName);
    if (optionWidth) {
      return {
        paperWidthMm: optionWidth,
        pageSizeWidthMm: optionWidth,
        originWidthMm: originMm,
        driverIncludesMargin: false,
        source: "windows-media-option",
        optionName,
      };
    }
  }

  return null;
}

function parseGdiPrinterMetrics(gdi) {
  if (!gdi || typeof gdi !== "object") return null;
  const paperRaw = Number(gdi.paperW_mm ?? gdi.paperWidthMm);
  const printableRaw = Number(gdi.printableW_mm ?? gdi.printableWidthMm);
  const hardMarginRaw = Number(gdi.hardMarginX_mm ?? gdi.hardMarginXMm);

  const paperMm = isThermalWidthMm(paperRaw) ? roundOne(paperRaw) : null;
  const printableMm = isThermalWidthMm(printableRaw) ? roundOne(printableRaw) : null;
  const originMm =
    Number.isFinite(hardMarginRaw) && hardMarginRaw >= 0 && hardMarginRaw <= 15
      ? roundOne(hardMarginRaw)
      : null;

  if (!printableMm && !paperMm) {
    return null;
  }

  const effectivePaper = printableMm ?? paperMm;
  const effectivePage = paperMm ?? printableMm;
  return {
    paperWidthMm: effectivePaper,
    pageSizeWidthMm: effectivePage,
    originWidthMm: originMm,
    driverIncludesMargin: paperMm == null || printableMm == null || Math.abs(paperMm - printableMm) < 4,
    source: "windows-gdi",
  };
}

function mergeWindowsProbeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const xmlProfile = parsePrintCapabilitiesXml(entry.ticket, entry.caps);
  const gdiProfile = parseGdiPrinterMetrics(entry);

  if (xmlProfile && gdiProfile) {
    const narrowPaper = Math.min(xmlProfile.paperWidthMm, gdiProfile.paperWidthMm);
    return {
      paperWidthMm: narrowPaper,
      pageSizeWidthMm: xmlProfile.pageSizeWidthMm || gdiProfile.pageSizeWidthMm || narrowPaper,
      originWidthMm: gdiProfile.originWidthMm ?? xmlProfile.originWidthMm ?? 0,
      driverIncludesMargin: xmlProfile.driverIncludesMargin && gdiProfile.driverIncludesMargin,
      source: `${xmlProfile.source}+${gdiProfile.source}`,
      optionName: xmlProfile.optionName,
    };
  }

  return xmlProfile || gdiProfile || null;
}

function parsePrinterOptionsWidth(options) {
  if (!options || typeof options !== "object") return null;
  const candidates = [options.media, options.PageSize, options.pageSize, options["media-size"]];
  for (const entry of candidates) {
    if (typeof entry === "string") {
      const hint = parseWidthHintFromText(entry);
      if (hint) return hint;
    }
  }
  return null;
}

const PS_PROBE_HELPER = [
  "function Probe-Printer([string]$n) {",
  "  $ticket = $null; $caps = $null; $paperW = $null; $printW = $null; $hmX = $null",
  "  try { $c = Get-PrintConfiguration -PrinterName $n -ErrorAction SilentlyContinue; if ($c) { $ticket = $c.PrintTicketXML; $caps = $c.PrintCapabilitiesXML } } catch {}",
  "  try { $ps = New-Object System.Drawing.Printing.PrinterSettings; $ps.PrinterName = $n; if ($ps.IsValid) { $d = $ps.DefaultPageSettings; $paperW = [math]::Round($d.PaperSize.Width * 0.254, 1); $printW = [math]::Round($d.PrintableArea.Width * 0.254, 1); $hmX = [math]::Round($d.HardMarginX * 0.254, 1) } } catch {}",
  "  [PSCustomObject]@{ name = $n; ticket = $ticket; caps = $caps; paperW_mm = $paperW; printableW_mm = $printW; hardMarginX_mm = $hmX }",
  "}",
].join("; ");

function queryWindowsPrintConfig(printerName, timeoutMs = 5000) {
  if (process.platform !== "win32" || !printerName) {
    return Promise.resolve(null);
  }
  const now = Date.now();
  const cached = capabilityCache.get(printerName);
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return Promise.resolve(cached.value);
  }
  if (inFlightQueries.has(printerName)) {
    return inFlightQueries.get(printerName);
  }

  const escapedName = String(printerName).replace(/'/g, "''");
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    "Add-Type -AssemblyName System.Drawing",
    PS_PROBE_HELPER,
    `Probe-Printer '${escapedName}' | ConvertTo-Json -Compress`,
  ].join("; ");

  const promise = (async () => {
    if (inFlightWarmup) {
      await inFlightWarmup;
      const afterWarmup = capabilityCache.get(printerName);
      if (afterWarmup && Date.now() - afterWarmup.timestamp < CACHE_TTL_MS) {
        return afterWarmup.value;
      }
    }

    return new Promise((resolve) => {
      execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
        { timeout: timeoutMs, windowsHide: true },
        (err, stdout) => {
          inFlightQueries.delete(printerName);
          if (err || !stdout || !stdout.trim()) {
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(stdout.trim());
            const result = mergeWindowsProbeEntry(parsed);
            if (result) {
              capabilityCache.set(printerName, { timestamp: Date.now(), value: result });
            }
            resolve(result);
          } catch {
            resolve(null);
          }
        },
      );
    });
  })();

  inFlightQueries.set(printerName, promise);
  return promise;
}

function warmWindowsPrinterProfiles(printerNames = [], timeoutMs = 8000) {
  if (process.platform !== "win32") {
    return Promise.resolve();
  }
  const unique = [...new Set((Array.isArray(printerNames) ? printerNames : []).filter(Boolean))];
  if (unique.length === 0) {
    return Promise.resolve();
  }
  const now = Date.now();
  const uncached = unique.filter((name) => {
    const cached = capabilityCache.get(name);
    return !cached || now - cached.timestamp >= CACHE_TTL_MS;
  });
  if (uncached.length === 0) {
    return Promise.resolve();
  }
  if (inFlightWarmup) {
    return inFlightWarmup;
  }

  const quotedList = uncached.map((n) => `'${String(n).replace(/'/g, "''")}'`).join(",");
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    "Add-Type -AssemblyName System.Drawing",
    PS_PROBE_HELPER,
    `$results = @()`,
    `foreach ($n in @(${quotedList})) { $results += (Probe-Printer $n) }`,
    "$results | ConvertTo-Json -Compress",
  ].join("; ");

  inFlightWarmup = new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        inFlightWarmup = null;
        if (!err && stdout && stdout.trim()) {
          try {
            const raw = JSON.parse(stdout.trim());
            const list = Array.isArray(raw) ? raw : [raw];
            const ts = Date.now();
            for (const entry of list) {
              if (entry?.name) {
                const parsedProfile = mergeWindowsProbeEntry(entry);
                if (parsedProfile) {
                  capabilityCache.set(entry.name, {
                    timestamp: ts,
                    value: parsedProfile,
                  });
                }
              }
            }
          } catch {
            // Ignore warm-up parse failure; individual queries fall back safely
          }
        }
        resolve();
      },
    );
  });

  return inFlightWarmup;
}

async function detectPrinterPaperProfile(printerInfo, { queryConfig = queryWindowsPrintConfig } = {}) {
  const printerName =
    typeof printerInfo === "string"
      ? printerInfo
      : printerInfo?.name || "";

  if (printerName) {
    const winProfile = await queryConfig(printerName);
    if (winProfile) {
      return winProfile;
    }
  }

  if (printerInfo && typeof printerInfo === "object") {
    const optionWidth = parsePrinterOptionsWidth(printerInfo.options);
    if (optionWidth) {
      return {
        paperWidthMm: optionWidth,
        pageSizeWidthMm: optionWidth,
        originWidthMm: 0,
        driverIncludesMargin: false,
        source: "electron-printer-options",
      };
    }
    const descWidth = parseWidthHintFromText(printerInfo.description || printerInfo.displayName || "");
    if (descWidth) {
      return {
        paperWidthMm: descWidth,
        pageSizeWidthMm: descWidth,
        originWidthMm: 0,
        driverIncludesMargin: false,
        source: "printer-description",
      };
    }
  }

  const nameWidth = parseWidthHintFromText(printerName);
  if (nameWidth) {
    return {
      paperWidthMm: nameWidth,
      pageSizeWidthMm: nameWidth,
      originWidthMm: 0,
      driverIncludesMargin: false,
      source: "printer-name",
    };
  }

  return {
    paperWidthMm: 80,
    pageSizeWidthMm: 80,
    originWidthMm: 0,
    driverIncludesMargin: false,
    source: "default-fallback",
  };
}

async function resolvePaperProfileForPrinter(printerInfo, paperSizeSetting, deps = {}) {
  const detected = await detectPrinterPaperProfile(printerInfo, deps);

  if (isAutoPaperSetting(paperSizeSetting)) {
    if (detected.paperWidthMm >= 78 && detected.paperWidthMm <= 82) {
      return {
        ...detected,
        paperWidthMm: 72,
        pageSizeWidthMm: detected.pageSizeWidthMm || 80,
        driverIncludesMargin: false,
      };
    }
    if (detected.paperWidthMm >= 68 && detected.paperWidthMm <= 76) {
      return {
        ...detected,
        driverIncludesMargin: false,
      };
    }
    return detected;
  }

  const requestedMm = normalizePaperWidthMm(paperSizeSetting);
  const hasDriverBounds = detected && detected.source !== "default-fallback";

  // Clamp fixed roll settings (like default 80mm) if the physical driver reports narrower printable bounds (e.g. 58mm/72mm)
  if (hasDriverBounds && detected.paperWidthMm < requestedMm - 1) {
    return {
      paperWidthMm: detected.paperWidthMm,
      pageSizeWidthMm: detected.pageSizeWidthMm || detected.paperWidthMm,
      originWidthMm: detected.originWidthMm || 0,
      driverIncludesMargin: false,
      source: `receipt-settings+${detected.source}`,
    };
  }

  if (requestedMm >= 78 && requestedMm <= 82) {
    return {
      paperWidthMm: 72,
      pageSizeWidthMm: 80,
      originWidthMm: detected?.originWidthMm || 0,
      driverIncludesMargin: false,
      source: "receipt-settings-80mm-safe",
    };
  }

  return {
    paperWidthMm: requestedMm,
    pageSizeWidthMm: requestedMm,
    originWidthMm: detected?.originWidthMm || 0,
    driverIncludesMargin: false,
    source: "receipt-settings",
  };
}

module.exports = {
  detectPrinterPaperProfile,
  mergeWindowsProbeEntry,
  parseGdiPrinterMetrics,
  parsePrintCapabilitiesXml,
  parseWidthHintFromText,
  queryWindowsPrintConfig,
  resolvePaperProfileForPrinter,
  warmWindowsPrinterProfiles,
};
