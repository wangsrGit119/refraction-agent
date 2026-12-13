import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, shell } from "electron";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export function createWindow(title = "折光", iconPath?: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 920,
    minHeight: 620,
    show: false,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    backgroundColor: "#fafafa",
    title,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(dirname, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once("ready-to-show", () => win.show());

  if (!app.isPackaged) attachDevDiagnostics(win);

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(dirname, "../renderer/index.html"));
  }

  return win;
}

/**
 * 开发期诊断：渲染进程的 console 与加载失败默认只在 DevTools 里可见，
 * 命令行启动时看不到。这里统一打到主进程 stdout。
 */
function attachDevDiagnostics(win: BrowserWindow): void {
  const wc = win.webContents;

  wc.on("console-message" as any, (...args: any[]) => {
    // Electron 37+ 传单个 details 对象，之前是 (event, level, message, line, sourceId)
    const d = args[0];
    const message = typeof d === "object" && d?.message !== undefined ? d.message : args[2];
    const level = typeof d === "object" && d?.level !== undefined ? d.level : args[1];
    if (level === "debug" || level === 0) return;
    console.log(`[renderer:${level}] ${message}`);
  });

  wc.on("did-fail-load", (_e, code, desc, url) => {
    console.error(`[renderer] 加载失败 ${code} ${desc} ${url}`);
  });

  wc.on("render-process-gone", (_e, details) => {
    console.error(`[renderer] 进程异常退出：${details.reason} (exitCode=${details.exitCode})`);
  });
}
