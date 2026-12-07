import { app, BrowserWindow, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;
let tray: Tray | null = null;

function resolveAsset(...parts: string[]): string {
  const candidates = [
    path.join(__dirname, "..", "assets", ...parts),
    path.join(process.cwd(), "assets", ...parts),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

const BACKEND_PORT = 43110;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

async function isBackendHealthy(): Promise<boolean> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureBackendRunning() {
  if (await isBackendHealthy()) return;

  const prodServerEntry = path.join(__dirname, "..", "dist-server", "index.js");
  if (!fs.existsSync(prodServerEntry)) return;

  const userDataDir = path.join(app.getPath("userData"), "dabot-data");
  const nodeBin = process.platform === "win32" ? "node.exe" : "node";
  serverProcess = spawn(nodeBin, [prodServerEntry], {
    env: {
      ...process.env,
      DABOT_PORT: String(BACKEND_PORT),
      DABOT_DATA_DIR: userDataDir,
    },
    stdio: "inherit",
    windowsHide: true,
  });

  for (let i = 0; i < 40; i++) {
    if (await isBackendHealthy()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function createWindow() {
  await ensureBackendRunning();

  const windowIconPath = resolveAsset(process.platform === "win32" ? "icon.ico" : "icon.png");

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    show: true,
    frame: false,
    titleBarStyle: "hidden",
    backgroundColor: "#F8F8F6",
    title: "OutboxAgents (Dabot)",
    ...(fs.existsSync(windowIconPath) ? { icon: windowIconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  const devUrl = "http://127.0.0.1:5173";
  let useDev = false;
  try {
    const res = await fetch(devUrl);
    useDev = res.ok;
  } catch {
    useDev = false;
  }

  if (useDev) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadURL(BACKEND_URL);
  }

  mainWindow.show();
  mainWindow.restore();
  mainWindow.focus();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("window:minimize", () => mainWindow?.minimize());
ipcMain.handle("window:maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  } else {
    mainWindow.maximize();
    return true;
  }
});
ipcMain.handle("window:close", () => mainWindow?.close());
ipcMain.handle("window:isMaximized", () => mainWindow?.isMaximized() ?? false);
ipcMain.handle("app:getBackendUrl", () => BACKEND_URL);

function createTray() {
  if (tray) return;
  const trayPath = resolveAsset("tray-icon.png");
  const fallbackPath = resolveAsset("icon.png");
  const iconPath = fs.existsSync(trayPath) ? trayPath : fallbackPath;
  if (!fs.existsSync(iconPath)) return;

  const img = nativeImage.createFromPath(iconPath);
  tray = new Tray(img);
  tray.setToolTip("OutboxAgents (Dabot)");

  const showWindow = () => {
    if (!mainWindow) {
      void createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  };

  const contextMenu = Menu.buildFromTemplate([
    { label: "Open OutboxAgents (Dabot)", click: showWindow },
    {
      label: "Show / Hide Window",
      click: () => {
        if (!mainWindow) return showWindow();
        if (mainWindow.isVisible()) mainWindow.hide();
        else showWindow();
      },
    },
    { type: "separator" },
    {
      label: "Quit OutboxAgents",
      click: () => {
        tray?.destroy();
        tray = null;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", showWindow);
  tray.on("double-click", showWindow);
}

app.whenReady().then(() => {
  if (process.platform === "win32") {
    app.setAppUserModelId("com.outboxagents.dabot");
  }
  createTray();
  void createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (tray) {
    tray.destroy();
    tray = null;
  }
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
