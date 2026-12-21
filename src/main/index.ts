import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, nativeImage, Notification } from "electron";
import { registerIpc } from "./ipc.js";
import { BrowseManager } from "./browse.js";
import { Store } from "./store.js";
import { createTaskNotificationHandler } from "./task-notifications.js";
import { resolveWorkerPath, Supervisor } from "./supervisor.js";
import { UpdateManager } from "./updater.js";
import { createWindow } from "./window.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Keep existing provider credentials and workspace settings in the original
// app-data folder after changing the visible application name.
if (app.isPackaged) app.setPath("userData", path.join(app.getPath("appData"), "refraction-agent"));

const store = new Store();
const browseManager = new BrowseManager(app.getPath("userData"), () => store.browseEnabled);
let supervisor: Supervisor | null = null;
let updateManager: UpdateManager | null = null;
let win: BrowserWindow | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    await store.load();
    const browseExecutable = await browseManager.executable();
    if (store.browseEnabled && !browseExecutable) store.setBrowseEnabled(false);
    app.setName(store.agentName);

    // REFRACTION_AGENT_DIR / REFRACTION_AGENT_WORKSPACE 用于端到端测试与多套配置隔离，
    // 平时留空即走 userData 与设置里选的工作区。
    const agentDir = process.env["REFRACTION_AGENT_DIR"] ?? path.join(app.getPath("userData"), "pi");
    const workspace = process.env["REFRACTION_AGENT_WORKSPACE"] ?? store.workspace;
    const libraryDir = path.join(app.getPath("documents"), "折光", "资料库");
    const builtinSkillsDir = app.isPackaged
      ? path.join(process.resourcesPath, "builtin-skills")
      : path.resolve(dirname, "../../resources/builtin-skills");
    store.initializeWorkspaces(workspace);

    supervisor = new Supervisor(resolveWorkerPath(dirname), {
      // agentDir 指向 userData/pi，隔离于用户全局 ~/.pi
      agentDir,
      workspace,
      builtinSkillsDir,
      libraryDir,
      apiKeys: store.getCredentials(),
      version: app.getVersion(),
      browseEnabled: store.browseEnabled,
      browseExecutable,
      browseDataDir: browseManager.dataDirectory,
      mcpServers: store.getMcpServers(),
    });

    const handleTaskNotification = createTaskNotificationHandler((content) => {
      if (!Notification.isSupported()) return;
      try {
        new Notification(content).show();
      } catch (error) {
        console.warn("[agent] 桌面通知无法显示", error);
      }
    }, () => store.language);
    supervisor.onEvent((envelope) => {
      handleTaskNotification(envelope, !!win && !win.isDestroyed() && win.isFocused());
      if (win && !win.isDestroyed()) win.webContents.send("refraction-agent:event", envelope);
    });
    supervisor.start();

    const defaultIcon = app.isPackaged
      ? path.join(process.resourcesPath, "agent-icon.png")
      : path.resolve(dirname, "../../resources/agent-icon.png");
    const iconPath = store.agentLogoPath && store.agentLogoDataUrl ? store.agentLogoPath : defaultIcon;
    const icon = nativeImage.createFromPath(iconPath);
    if (!icon.isEmpty() && app.dock) app.dock.setIcon(icon);
    win = createWindow(store.agentName, iconPath);
    win.webContents.setZoomFactor(store.fontScale / 100);
    win.on("closed", () => {
      win = null;
    });

    updateManager = new UpdateManager({ emit: (status) => {
      if (status.phase === "error") supervisor?.cancelUpdatePreparation();
      if (win && !win.isDestroyed()) win.webContents.send("refraction-agent:update", status);
    } });
    registerIpc(store, supervisor, () => win, updateManager, browseManager);
    // Startup check only announces availability; downloads and installation stay user-triggered.
    void updateManager.check();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    updateManager?.dispose();
    browseManager.dispose();
    supervisor?.dispose();
  });
}
