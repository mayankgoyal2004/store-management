const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  shell,
} = require("electron");
const path = require("path");
const http = require("http");
const Store = require("electron-store");
const {
  buildKOTHtml,
  buildReceiptHtml,
} = require("./templates");
const {
  resolvePaperProfileForPrinter,
  warmWindowsPrinterProfiles,
} = require("./paperDetection");

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("REJECTION:", err);
});

const store = new Store({
  name: "config",
  defaults: {
    port: 7676,
    receiptPrinter: "",
    kotPrinter: "",
    autoStart: true,
  },
});

let tray = null;
let settingsWin = null;
let httpServer = null;
let printerListCache = { timestamp: 0, list: null };
let inFlightPrinterList = null;
const PRINTER_LIST_TTL_MS = 5000;
const isDev = process.argv.includes("--dev");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

function syncAutoStart() {
  const enabled = store.get("autoStart");
  app.setLoginItemSettings({
    openAtLogin: enabled,
    name: "FreshMart Print Service",
    path: process.execPath,
    args: [],
  });
}

const THERMAL_PRINTER_NAME_RE = /80mm|58mm|53mm|pos|thermal|receipt|xp-|rp-|tvs|epson|retsol|rtp/i;

async function resolveTargetPrinterInfo(webContents, printerName) {
  const targetDevice = (printerName && printerName.trim()) || "";
  let matchedPrinter = null;
  try {
    const availablePrinters = await webContents.getPrintersAsync();
    if (targetDevice) {
      const match = availablePrinters.find(
        (p) => p.name.toLowerCase() === targetDevice.toLowerCase(),
      );
      if (match) {
        matchedPrinter = match;
      } else {
        console.warn(
          `[Print] Configured printer "${targetDevice}" not found. Searching available printers...`,
        );
        const thermal = availablePrinters.find((p) =>
          THERMAL_PRINTER_NAME_RE.test(p.name),
        );
        const defaultP = availablePrinters.find((p) => p.isDefault);
        matchedPrinter = thermal || defaultP || null;
      }
    } else {
      const thermal = availablePrinters.find((p) =>
        THERMAL_PRINTER_NAME_RE.test(p.name),
      );
      const defaultP = availablePrinters.find((p) => p.isDefault);
      matchedPrinter = thermal || defaultP || null;
    }
  } catch (err) {
    console.warn("[Print] Could not query printers list:", err.message);
  }
  return matchedPrinter;
}

function silentPrint(htmlOrBuilder, printerName, paperSizeSetting = 80) {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    let resolvedTargetInfo = null;
    let resolvedProfile = null;

    win.webContents.once("did-finish-load", () => {
      const dispatchPrint = () => {
        const profile = resolvedProfile || { paperWidthMm: 80, pageSizeWidthMm: 80 };
        const printOptions = {
          silent: true,
          printBackground: true,
          margins: { marginType: "none" },
          pageSize: {
            width: Math.round((profile.pageSizeWidthMm || profile.paperWidthMm || 80) * 1000),
            height: 297000,
          },
        };

        if (resolvedTargetInfo?.name) {
          printOptions.deviceName = resolvedTargetInfo.name;
        }

        win.webContents.print(printOptions, (success, errorType) => {
          if (success) {
            win.destroy();
            resolve(profile);
          } else if (printOptions.deviceName) {
            console.warn(
              `[Print] Print failed with device "${printOptions.deviceName}": ${errorType}. Retrying with OS default...`,
            );
            const fallbackOptions = { ...printOptions };
            delete fallbackOptions.deviceName;
            win.webContents.print(fallbackOptions, (retrySuccess, retryError) => {
              win.destroy();
              if (retrySuccess) {
                resolve(profile);
              } else {
                reject(new Error(`Print failed: ${retryError || errorType}`));
              }
            });
          } else {
            win.destroy();
            reject(new Error(`Print failed: ${errorType}`));
          }
        });
      };

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        dispatchPrint();
      };
      const safetyTimer = setTimeout(done, 40);
      win.webContents
        .executeJavaScript("document.fonts ? document.fonts.ready.then(() => true) : true")
        .then(() => {
          clearTimeout(safetyTimer);
          done();
        })
        .catch(() => {
          clearTimeout(safetyTimer);
          done();
        });
    });

    win.webContents.once("did-fail-load", (_e, _code, desc) => {
      win.destroy();
      reject(new Error(`Page load failed: ${desc}`));
    });

    (async () => {
      try {
        resolvedTargetInfo = await resolveTargetPrinterInfo(win.webContents, printerName);
        resolvedProfile = await resolvePaperProfileForPrinter(resolvedTargetInfo, paperSizeSetting);
        const htmlContent =
          typeof htmlOrBuilder === "function"
            ? htmlOrBuilder(resolvedProfile)
            : htmlOrBuilder;
        win.loadURL(
          "data:text/html;charset=utf-8," + encodeURIComponent(htmlContent),
        );
      } catch (err) {
        win.destroy();
        reject(err);
      }
    })();
  });
}

function buildResponse(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Access-Control-Request-Private-Network, *",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Private-Network": "true",
  });
  res.end(json);
}

async function handleRequest(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Access-Control-Request-Private-Network, *",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Private-Network": "true",
    });
    return res.end();
  }

  const url = req.url.split("?")[0];

  if (req.method === "GET" && url === "/status") {
    const printers = await getPrinterList();
    return buildResponse(res, 200, {
      running: true,
      service: "FreshMart Print Service",
      version: app.getVersion(),
      port: store.get("port"),
      receiptPrinter: store.get("receiptPrinter") || "(OS default)",
      kotPrinter: store.get("kotPrinter") || "(same as receipt)",
      autoStart: store.get("autoStart") !== false,
      availablePrinters: printers,
    });
  }

  if (req.method === "GET" && url === "/printers") {
    const list = await getPrinterList({ forceRefresh: true });
    warmPrinterCapabilitiesCache();
    return buildResponse(res, 200, { printers: list });
  }

  if (req.method === "POST" && url === "/print") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        return buildResponse(res, 400, {
          success: false,
          error: "Invalid JSON",
        });
      }
      const { type, data } = payload;
      if (!type || !data) {
        return buildResponse(res, 400, {
          success: false,
          error: "Missing type or data",
        });
      }

      const rawCopies = Number(payload.copies ?? data.copies ?? 1);
      const copies = Number.isFinite(rawCopies)
        ? Math.max(1, Math.min(5, Math.trunc(rawCopies)))
        : 1;

      const receiptPrinter = store.get("receiptPrinter") || "";
      const kotPrinter = store.get("kotPrinter") || receiptPrinter;
      try {
        const paperSetting = data.settings?.paper_size;
        const runReceipt = async () => {
          for (let i = 0; i < copies; i += 1) {
            await silentPrint(
              (profile) =>
                buildReceiptHtml(data, {
                  paperWidthMm: profile.paperWidthMm,
                  pageWidthMm: profile.pageSizeWidthMm || profile.paperWidthMm,
                  originWidthMm: profile.originWidthMm || 0,
                  driverIncludesMargin: profile.driverIncludesMargin,
                }),
              receiptPrinter,
              paperSetting,
            );
          }
        };
        const runKot = () =>
          silentPrint(
            (profile) =>
              buildKOTHtml(data, {
                paperWidthMm: profile.paperWidthMm,
                pageWidthMm: profile.pageSizeWidthMm || profile.paperWidthMm,
                originWidthMm: profile.originWidthMm || 0,
                driverIncludesMargin: profile.driverIncludesMargin,
              }),
            kotPrinter,
            paperSetting,
          );

        if (type === "both") {
          const sameTarget = receiptPrinter.toLowerCase() === kotPrinter.toLowerCase();
          if (sameTarget) {
            await runReceipt();
            await runKot();
          } else {
            await Promise.all([runReceipt(), runKot()]);
          }
        } else if (type === "receipt") {
          await runReceipt();
        } else if (type === "kot") {
          await runKot();
        } else {
          return buildResponse(res, 400, {
            success: false,
            error: `Unsupported print job type: ${type}`,
          });
        }
        return buildResponse(res, 200, { success: true, copies });
      } catch (err) {
        console.error("[Print error]", err.message);
        return buildResponse(res, 500, { success: false, error: err.message });
      }
    });
    return;
  }

  if (req.method === "POST" && url === "/config") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const cfg = JSON.parse(body);
        if (cfg.receiptPrinter !== undefined) {
          store.set("receiptPrinter", cfg.receiptPrinter);
        }
        if (cfg.kotPrinter !== undefined) {
          store.set("kotPrinter", cfg.kotPrinter);
        }
        if (cfg.autoStart !== undefined) {
          store.set("autoStart", Boolean(cfg.autoStart));
          syncAutoStart();
        }
        warmPrinterCapabilitiesCache();
        return buildResponse(res, 200, { success: true });
      } catch {
        return buildResponse(res, 400, {
          success: false,
          error: "Invalid JSON",
        });
      }
    });
    return;
  }

  buildResponse(res, 404, { error: "Not found" });
}

function startHttpServer() {
  const port = store.get("port");
  httpServer = http.createServer(handleRequest);
  httpServer.listen(port, "127.0.0.1", () => {
    console.log(`[FreshMart Print Service] HTTP server on http://127.0.0.1:${port}`);
  });
  httpServer.on("error", (err) => {
    console.error("[HTTP server error]", err.message);
  });
}

async function getPrinterList({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && printerListCache.list && now - printerListCache.timestamp < PRINTER_LIST_TTL_MS) {
    return printerListCache.list;
  }
  if (inFlightPrinterList) {
    return inFlightPrinterList;
  }

  inFlightPrinterList = (async () => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    });
    win.loadURL("about:blank");
    try {
      const printers = await win.webContents.getPrintersAsync();
      win.destroy();
      const mapped = printers.map((p) => ({
        name: p.name,
        isDefault: p.isDefault === true,
      }));
      printerListCache = { timestamp: Date.now(), list: mapped };
      return mapped;
    } catch {
      win.destroy();
      return printerListCache.list || [];
    } finally {
      inFlightPrinterList = null;
    }
  })();

  return inFlightPrinterList;
}

async function warmPrinterCapabilitiesCache() {
  try {
    const list = await getPrinterList({ forceRefresh: true });
    const configured = [store.get("receiptPrinter"), store.get("kotPrinter")].filter(Boolean);
    const thermal = list
      .filter((p) => THERMAL_PRINTER_NAME_RE.test(p.name) || p.isDefault)
      .map((p) => p.name);
    await warmWindowsPrinterProfiles([...configured, ...thermal]);
  } catch {
    // Non-fatal background warm-up
  }
}

function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 480,
    height: 540,
    resizable: false,
    title: "FreshMart Print Service — Settings",
    icon: getIconPath(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  settingsWin.loadFile(path.join(__dirname, "settings.html"));
  settingsWin.setMenu(null);

  if (isDev) settingsWin.webContents.openDevTools({ mode: "detach" });

  settingsWin.on("closed", () => {
    settingsWin = null;
  });
}

function getIconPath() {
  const iconFile = process.platform === "win32" ? "icon.ico" : "icon.png";
  return path.join(__dirname, "..", "assets", iconFile);
}

function buildTrayMenu() {
  const port = store.get("port");
  return Menu.buildFromTemplate([
    { label: "FreshMart Print Service", enabled: false },
    { label: `Listening on port ${port}`, enabled: false },
    { type: "separator" },
    { label: "Settings", click: openSettingsWindow },
    {
      label: "Open Status in Browser",
      click: () => shell.openExternal(`http://127.0.0.1:${port}/status`),
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        app.isQuiting = true;
        app.quit();
      },
    },
  ]);
}

function createTray() {
  const iconPath = getIconPath();
  let img;
  try {
    img = nativeImage.createFromPath(iconPath);
  } catch {
    img = nativeImage.createEmpty();
  }

  tray = new Tray(img);
  tray.setToolTip("FreshMart Print Service");
  tray.setContextMenu(buildTrayMenu());
  tray.on("double-click", openSettingsWindow);
}

ipcMain.handle("get-config", () => ({
  receiptPrinter: store.get("receiptPrinter"),
  kotPrinter: store.get("kotPrinter"),
  autoStart: store.get("autoStart"),
  port: store.get("port"),
}));

ipcMain.handle("get-printers", async () => getPrinterList());

ipcMain.handle("save-config", (_e, cfg) => {
  if (cfg.receiptPrinter !== undefined) {
    store.set("receiptPrinter", cfg.receiptPrinter);
  }
  if (cfg.kotPrinter !== undefined) {
    store.set("kotPrinter", cfg.kotPrinter);
  }
  warmPrinterCapabilitiesCache();
  if (cfg.autoStart !== undefined) {
    store.set("autoStart", Boolean(cfg.autoStart));
    syncAutoStart();
  }
  if (tray) tray.setContextMenu(buildTrayMenu());
  return { success: true };
});

ipcMain.handle("test-print", async (_e, { type }) => {
  const receiptPrinter = store.get("receiptPrinter") || "";
  const kotPrinter = store.get("kotPrinter") || receiptPrinter;

  const testData = {
    order_number: "FM-TEST-001",
    order_type: "dine_in",
    register_code: "TILL-01",
    customer_name: "Walk-in Customer",
    created_at: new Date().toISOString(),
    payment_method: "CASH",
    paid_amount: 270,
    change_given: 8,
    is_tax_inclusive: true,
    subtotal: 262,
    tax: 12.48,
    total: 262,
    items: [
      { name: "Organic Basmati Rice", quantity: 1, unit: "kg", price: 180, line_total: 180 },
      { name: "Masala Cold Coffee", quantity: 1, unit: "cup", price: 82, line_total: 82 },
    ],
    kot_items: [
      { name: "Masala Cold Coffee", qty: 1, is_veg: true, variantName: "Regular" },
      { name: "Grilled Paneer Sandwich", qty: 2, is_veg: true },
    ],
    branch_name: "FreshMart Sector 17 (Flagship)",
    branch_address: "SCO 42-43, Sector 17-E, Chandigarh",
    branch_phone: "+91 172 4012201",
    settings: {
      receipt_header: "FreshMart Retail",
      receipt_footer: "Thank you for shopping at FreshMart!",
    },
  };

  try {
    if (type === "receipt") {
      await silentPrint(
        (profile) =>
          buildReceiptHtml(testData, {
            paperWidthMm: profile.paperWidthMm,
            pageWidthMm: profile.pageSizeWidthMm || profile.paperWidthMm,
            originWidthMm: profile.originWidthMm || 0,
            driverIncludesMargin: profile.driverIncludesMargin,
          }),
        receiptPrinter,
        "auto",
      );
    } else {
      await silentPrint(
        (profile) =>
          buildKOTHtml(testData, {
            paperWidthMm: profile.paperWidthMm,
            pageWidthMm: profile.pageSizeWidthMm || profile.paperWidthMm,
            originWidthMm: profile.originWidthMm || 0,
            driverIncludesMargin: profile.driverIncludesMargin,
          }),
        kotPrinter,
        "auto",
      );
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  syncAutoStart();
  createTray();
  startHttpServer();
  warmPrinterCapabilitiesCache();
  console.log("[FreshMart Print Service] Ready");
});

app.on("window-all-closed", (e) => {
  e.preventDefault();
});

app.on("before-quit", () => {
  if (httpServer) httpServer.close();
});
