const path = require("node:path");
const {
  app,
  BrowserWindow,
  ipcMain,
  Notification,
  Tray,
  Menu,
  nativeImage
} = require("electron");
const { getEvaluatedSnapshot } = require("./services/monitorService");

const POLL_INTERVAL_MS = 2000;
const APP_TITLE = "PC Status Checker";

let mainWindow = null;
let tray = null;
let monitorInterval = null;
let wasCritical = false;

function iconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "icon.ico")
    : path.join(__dirname, "../../build/icon.ico");
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 980,
    minHeight: 680,
    title: APP_TITLE,
    autoHideMenuBar: true,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));

  mainWindow.on("close", (event) => {
    if (!app.isQuiting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const trayIcon = nativeImage.createFromPath(iconPath());
  tray = new Tray(trayIcon);
  tray.setToolTip(APP_TITLE);

  const trayMenu = Menu.buildFromTemplate([
    {
      label: "Open Dashboard",
      click: () => {
        mainWindow.show();
        mainWindow.focus();
      }
    },
    {
      label: "Quit",
      click: () => {
        app.isQuiting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(trayMenu);
  tray.on("double-click", () => {
    mainWindow.show();
    mainWindow.focus();
  });
}

function notifyCriticalIssues(issues) {
  const criticalMessages = issues
    .filter((issue) => issue.severity === "critical")
    .map((issue) => issue.message);

  if (criticalMessages.length === 0) {
    return;
  }

  if (Notification.isSupported()) {
    const notification = new Notification({
      title: "SYSTEM AT RISK",
      body: criticalMessages.join("\n")
    });

    notification.show();
  }
}

async function broadcastHealthUpdate() {
  try {
    const payload = await getEvaluatedSnapshot();

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("health:update", payload);
    }

    if (payload.evaluation.hasCritical && !wasCritical) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("health:danger", payload.evaluation);
      }
      notifyCriticalIssues(payload.evaluation.issues);
    }

    wasCritical = payload.evaluation.hasCritical;
  } catch (error) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("health:update", {
        error: "Failed to collect hardware telemetry. Retrying..."
      });
    }
  }
}

function startMonitoringLoop() {
  if (monitorInterval) {
    clearInterval(monitorInterval);
  }

  broadcastHealthUpdate();
  monitorInterval = setInterval(broadcastHealthUpdate, POLL_INTERVAL_MS);
}

ipcMain.handle("health:get-initial", async () => {
  return getEvaluatedSnapshot();
});

ipcMain.handle("settings:auto-start", async (_event, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    path: process.execPath
  });

  return { success: true, enabled: Boolean(enabled) };
});

app.whenReady().then(() => {
  createMainWindow();
  createTray();
  startMonitoringLoop();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on("before-quit", () => {
  app.isQuiting = true;
  if (monitorInterval) {
    clearInterval(monitorInterval);
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    // Keep app alive in tray on Windows/Linux unless user quits explicitly.
  }
});
