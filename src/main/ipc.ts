import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { CommandSchema, DEFAULT_DASHBOARD_FILE, type Command, type SessionSnapshot, type SessionSummary } from "@shared/ipc";
import type { Store } from "./store.js";
import type { Supervisor } from "./supervisor.js";
import type { UpdateController } from "./updater.js";

export function registerIpc(
  store: Store,
  supervisor: Supervisor,
  getWindow: () => BrowserWindow | null,
  updater?: UpdateController,
): void {
  let dashboardDataQueue: Promise<void> = Promise.resolve();
  const pickedAttachments = new Set<string>();
  ipcMain.handle("refraction-agent:cmd", async (_event, raw: unknown) => {
    const parsed = CommandSchema.safeParse(raw);
    if (!parsed.success) throw new Error("非法命令");
    return route(parsed.data);
  });

  async function route(cmd: Command): Promise<unknown> {
    switch (cmd.type) {
      case "debug.openFolder": {
        const state = await supervisor.request({ type: "debug.get" }) as { logFile?: string };
        if (!state.logFile) throw new Error("日志目录尚未就绪");
        const dir = path.dirname(state.logFile);
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        const error = await shell.openPath(dir);
        if (error) throw new Error(error);
        return { ok: true };
      }
      case "update.status":
        return updater?.getStatus() ?? null;
      case "update.check":
        return updater?.check() ?? null;
      case "update.download":
        return updater?.download() ?? null;
      case "update.install":
        if (updater?.getStatus().phase !== "downloaded") return updater?.getStatus() ?? null;
        await supervisor.prepareForUpdate();
        try {
          const status = updater.install();
          if (status.phase !== "installing") supervisor.cancelUpdatePreparation();
          return status;
        } catch (error) {
          supervisor.cancelUpdatePreparation();
          throw error;
        }
      case "update.openRelease":
        await updater?.openRelease();
        return { ok: true };
      case "runtime.checkIdle":
        throw new Error("只能由应用内部检查更新安装状态");
      case "skill.import": {
        const win = getWindow();
        if (!win) return null;
        const selected = await dialog.showOpenDialog(win, {
          title: store.language === "en" ? "Import Skill folder (containing SKILL.md)" : "导入 Skill 文件夹（包含 SKILL.md）",
          properties: ["openDirectory"],
        });
        const source = selected.filePaths[0];
        if (selected.canceled || !source) return null;
        return supervisor.request({ type: "skill.importFromPath", path: source });
      }
      case "skill.importFromPath":
        throw new Error("只能通过导入对话框添加 Skill");
      case "attachment.pick": {
        const win = getWindow();
        if (!win) return [];
        const selected = await dialog.showOpenDialog(win, {
          title: store.language === "en" ? "Add files to chat" : "添加文件到对话",
          properties: ["openFile", "multiSelections"],
        });
        if (selected.canceled) return [];
        const attachments = [];
        let imageBytes = 0;
        for (const selectedFile of selected.filePaths.slice(0, 8)) {
          const file = await fs.realpath(selectedFile);
          const stat = await fs.stat(file);
          if (!stat.isFile()) continue;
          const name = path.basename(file);
          const extension = path.extname(file).toLowerCase();
          if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension)) {
            if (stat.size > 8 * 1024 * 1024) throw new Error(`${name} 超过 8 MB，暂不支持作为图片添加`);
            imageBytes += stat.size;
            if (imageBytes > 16 * 1024 * 1024) throw new Error("单次添加的图片总大小不能超过 16 MB");
            const mimeType = extension === ".jpg" ? "image/jpeg" : extension === ".jpeg" ? "image/jpeg" : `image/${extension.slice(1)}`;
            attachments.push({ name, path: file, image: { type: "image", data: (await fs.readFile(file)).toString("base64"), mimeType } });
          } else if (stat.size <= 1024 * 1024 && ![".pdf", ".docx", ".xlsx", ".pptx", ".zip"].includes(extension)) {
            const data = await fs.readFile(file);
            if (!data.includes(0)) {
              try { attachments.push({ name, path: file, text: new TextDecoder("utf-8", { fatal: true }).decode(data) }); }
              catch { attachments.push({ name, path: file }); }
            }
            else attachments.push({ name, path: file });
          } else attachments.push({ name, path: file });
        }
        for (const attachment of attachments) pickedAttachments.add(attachment.path);
        return attachments;
      }
      case "clipboard.writeText":
        clipboard.writeText(cmd.text);
        return { copied: true };
      case "attachment.open": {
        if (cmd.pickedPath && !pickedAttachments.has(cmd.pickedPath)) {
          throw new Error(store.language === "en" ? "This file is not an attachment in the current chat." : "这个文件不是当前对话中可打开的附件。");
        }
        const resolved = await supervisor.request({ type: "attachment.resolve", sessionId: cmd.sessionId, timestamp: cmd.timestamp, index: cmd.index, ...(cmd.pickedPath ? { pickedPath: cmd.pickedPath } : {}) });
        const reference = typeof (resolved as { path?: unknown })?.path === "string" ? (resolved as { path: string }).path : undefined;
        if (!reference || !path.isAbsolute(reference)) {
          throw new Error(store.language === "en" ? "This file is not an attachment in the current chat." : "这个文件不是当前对话中可打开的附件。");
        }
        let target: string;
        try {
          target = await fs.realpath(reference);
          // The picker stores canonical paths. Reject links introduced after a file was sent.
          const normalized = process.platform === "darwin" ? reference.replace(/^\/(tmp|var)(\/|$)/, "/private/$1$2") : reference;
          if (path.resolve(normalized) !== target) {
            throw new Error(store.language === "en" ? "The attachment path now points to a different location. Add the file again." : "附件路径已指向其他位置，请重新添加文件。");
          }
          if (!(await fs.stat(target)).isFile()) {
            throw new Error(store.language === "en" ? "The attachment path is no longer a file." : "附件路径已经不是文件。");
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new Error(store.language === "en" ? "The attachment was moved or deleted." : "找不到这个附件，可能已移动或删除。");
          }
          throw error;
        }
        const error = await shell.openPath(target);
        if (error) throw new Error(error);
        return { ok: true };
      }
      case "attachment.resolve":
        throw new Error("只能由应用内部解析附件");
      case "bootstrap": {
        const data = (await supervisor.request(cmd)) as Record<string, unknown>;
        return {
          ...data,
          ...workspaceDirectory(data.sessions as SessionSummary[]),
          agentName: store.agentName,
          agentLogo: store.agentLogoDataUrl,
          credentials: Object.keys(store.getCredentials()),
          fontScale: store.fontScale,
          language: store.language,
        };
      }

      case "ui.font-scale.set": {
        const fontScale = store.setFontScale(cmd.value);
        getWindow()?.webContents.setZoomFactor(fontScale / 100);
        return { fontScale };
      }

      case "ui.language.set":
        return { language: store.setLanguage(cmd.language) };

      case "agent.name.set": {
        const agentName = store.setAgentName(cmd.name);
        app.setName(agentName);
        getWindow()?.setTitle(agentName);
        return { agentName };
      }

      case "agent.logo.pick": {
        const win = getWindow();
        if (!win) return null;
        const selected = await dialog.showOpenDialog(win, {
          title: store.language === "en" ? "Choose agent logo" : "选择智能体 Logo",
          properties: ["openFile"],
          filters: [{ name: store.language === "en" ? "Images" : "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
        });
        const picked = selected.filePaths[0];
        if (selected.canceled || !picked) return null;
        const stats = await fs.stat(picked);
        if (stats.size > 4 * 1024 * 1024) throw new Error("图片不能超过 4 MB");
        const source = nativeImage.createFromPath(picked);
        const size = source.getSize();
        if (source.isEmpty() || !size.width || !size.height) throw new Error("无法读取这张图片");
        if (size.width > 4096 || size.height > 4096) throw new Error("图片尺寸不能超过 4096 × 4096");
        const side = Math.min(size.width, size.height);
        const square = source.crop({
          x: Math.floor((size.width - side) / 2),
          y: Math.floor((size.height - side) / 2),
          width: side,
          height: side,
        }).resize({ width: 512, height: 512, quality: "best" });
        const png = square.toPNG();
        if (png.length > 4 * 1024 * 1024) throw new Error("Logo 转换后超过 4 MB");
        await fs.mkdir(path.dirname(store.agentLogoPath), { recursive: true, mode: 0o700 });
        await fs.writeFile(`${store.agentLogoPath}.tmp`, png, { mode: 0o600 });
        await fs.rename(`${store.agentLogoPath}.tmp`, store.agentLogoPath);
        const icon = nativeImage.createFromBuffer(png);
        win.setIcon(icon);
        if (app.dock) app.dock.setIcon(icon);
        return { agentLogo: `data:image/png;base64,${png.toString("base64")}` };
      }

      case "agent.logo.reset": {
        await fs.rm(store.agentLogoPath, { force: true });
        const defaultIconPath = app.isPackaged
          ? path.join(process.resourcesPath, "agent-icon.png")
          : path.join(app.getAppPath(), "resources", "agent-icon.png");
        const icon = nativeImage.createFromPath(defaultIconPath);
        getWindow()?.setIcon(icon);
        if (app.dock && !icon.isEmpty()) app.dock.setIcon(icon);
        return { agentLogo: null };
      }

      case "credential.status":
        return Object.fromEntries(Object.keys(store.getCredentials()).map((p) => [p, true]));

      case "credential.set": {
        await store.setCredential(cmd.provider, cmd.key);
        supervisor.setCredentials(store.getCredentials());
        return supervisor.request(cmd);
      }

      case "provider.save": {
        // Key 留在主进程加密存储里，models.json 不写明文
        const apiKey = cmd.apiKey?.trim() || undefined;
        if (apiKey) await store.setCredential(cmd.id, apiKey);
        supervisor.setCredentials(store.getCredentials());
        return supervisor.request({ ...cmd, apiKey });
      }

      case "provider.remove": {
        const result = await supervisor.request(cmd);
        await store.deleteCredential(cmd.id);
        supervisor.setCredentials(store.getCredentials());
        return result;
      }

      case "workspace.pick": {
        const win = getWindow();
        if (!win) return null;
        const result = await dialog.showOpenDialog(win, {
          title: store.language === "en" ? "Choose workspace folder" : "选择工作目录",
          properties: ["openDirectory", "createDirectory"],
        });
        const picked = result.filePaths[0];
        if (result.canceled || !picked) return null;
        return switchWorkspace(await fs.realpath(picked));
      }

      case "workspace.switch":
        if (!store.workspacePaths.includes(path.resolve(cmd.path))) throw new Error("请先添加这个工作区");
        return switchWorkspace(cmd.path);

      case "workspace.default.set": {
        const dir = path.resolve(cmd.path);
        if (!store.workspacePaths.includes(dir)) throw new Error("请先添加这个工作区");
        const info = await fs.stat(dir);
        if (!info.isDirectory()) throw new Error("默认工作区必须是文件夹");
        store.setDefaultWorkspace(dir);
        return { defaultWorkspace: store.defaultWorkspace, workspaces: workspaceInfos() };
      }

      case "workspace.default.pick": {
        const win = getWindow();
        if (!win) return null;
        const result = await dialog.showOpenDialog(win, {
          title: store.language === "en" ? "Choose default workspace for new chats" : "选择新对话的默认工作区",
          properties: ["openDirectory", "createDirectory"],
        });
        const picked = result.filePaths[0];
        if (result.canceled || !picked) return null;
        const dir = await fs.realpath(picked);
        if (!(await fs.stat(dir)).isDirectory()) throw new Error("默认工作区必须是文件夹");
        store.setDefaultWorkspace(dir);
        return { defaultWorkspace: store.defaultWorkspace, workspaces: workspaceInfos() };
      }

      case "workspace.default.reset": {
        const dir = store.builtInWorkspace;
        await fs.mkdir(dir, { recursive: true });
        store.setDefaultWorkspace(dir);
        return { defaultWorkspace: store.defaultWorkspace, workspaces: workspaceInfos() };
      }

      case "workspace.remove": {
        const dir = path.resolve(cmd.path);
        if (!store.workspacePaths.includes(dir)) throw new Error("这个工作区已不在列表中");
        if (dir === store.defaultWorkspace) throw new Error("不能移除默认工作区");
        const switched = store.workspace === dir ? await switchWorkspace(store.defaultWorkspace) : null;
        store.removeWorkspace(dir);
        const workspaces = workspaceInfos();
        return switched ? { ...switched, workspaces } : workspaces;
      }

      case "workspace.open": {
        const dir = path.resolve(cmd.path);
        if (!store.workspacePaths.includes(dir)) throw new Error("这个目录不属于已添加的工作区");
        const info = await fs.stat(dir);
        if (!info.isDirectory()) throw new Error("工作区路径不是文件夹");
        const error = await shell.openPath(dir);
        if (error) throw new Error(error);
        return { ok: true };
      }

      case "workspace.files.list":
        return listWorkspaceFiles(store.workspace, cmd.path ?? ".");

      case "workspace.file.read":
        return readLocalFile(cmd.workspace ?? store.workspace, cmd.path);

      case "library.files.list": {
        const root = await ensureLibraryDirectory();
        return { ...await listWorkspaceFiles(root, cmd.path ?? "."), root };
      }

      case "library.file.read": {
        const root = await ensureLibraryDirectory();
        return readWorkspaceFile(root, cmd.path);
      }

      case "library.open": {
        const root = await ensureLibraryDirectory();
        const error = await shell.openPath(root);
        if (error) throw new Error(error);
        return { ok: true };
      }

      case "dashboard.file.read": {
        try {
          await fs.access(path.join(store.defaultWorkspace, DEFAULT_DASHBOARD_FILE));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
          throw error;
        }
        return readWorkspaceFile(store.defaultWorkspace, DEFAULT_DASHBOARD_FILE);
      }

      case "dashboard.data.get":
      case "dashboard.data.keys":
      case "dashboard.data.set":
      case "dashboard.data.delete": {
        if (path.resolve(cmd.workspace) !== path.resolve(store.defaultWorkspace)) throw new Error("默认工作区已切换，请刷新工作台");
        const previous = dashboardDataQueue;
        let release!: () => void;
        dashboardDataQueue = new Promise<void>((resolve) => { release = resolve; });
        await previous;
        try {
          if (path.resolve(cmd.workspace) !== path.resolve(store.defaultWorkspace)) throw new Error("默认工作区已切换，请刷新工作台");
          const file = await dashboardDataFile(cmd.workspace);
          const data = await readDashboardData(file);
          if (cmd.type === "dashboard.data.keys") return Object.keys(data);
          if (cmd.type === "dashboard.data.get") return Object.hasOwn(data, cmd.key) ? data[cmd.key] : null;
          if (cmd.type === "dashboard.data.delete") {
            delete data[cmd.key];
            await writeDashboardData(file, data);
            return { deleted: true };
          }

          let encoded: string;
          try { encoded = JSON.stringify(cmd.value); }
          catch { throw new Error("工作台数据必须是可保存的 JSON 值"); }
          if (encoded === undefined || Buffer.byteLength(encoded, "utf8") > 256 * 1024) {
            throw new Error("单条工作台数据不能超过 256 KB，且必须是 JSON 值");
          }
          if (!Object.hasOwn(data, cmd.key) && Object.keys(data).length >= 2000) throw new Error("工作台最多保存 2000 条数据");
          data[cmd.key] = JSON.parse(encoded) as unknown;
          await writeDashboardData(file, data);
          return { saved: true };
        } finally {
          release();
        }
      }

      case "workspace.file.open": {
        const target = await resolveLocalFilePath(cmd.workspace ?? store.workspace, cmd.path);
        if (!(await fs.stat(target)).isFile()) throw new Error("选择的路径不是文件");
        const error = await shell.openPath(target);
        if (error) throw new Error(error);
        return { ok: true };
      }

      case "session.create":
      case "session.open": {
        const command = cmd.type === "session.create" ? { ...cmd, workspace: cmd.workspace ?? store.defaultWorkspace } : cmd;
        if (command.type === "session.create" && !store.workspacePaths.includes(path.resolve(command.workspace))) throw new Error("请先添加这个工作区");
        const state = await supervisor.request(command) as SessionSnapshot;
        store.setWorkspace(state.workspace);
        supervisor.setWorkspace(state.workspace);
        return state;
      }

      default:
        return supervisor.request(cmd);
    }
  }

  function workspaceDirectory(sessions: SessionSummary[]) {
    store.rememberWorkspaces(sessions.map((session) => session.cwd));
    return {
      defaultWorkspace: store.defaultWorkspace,
      workspaces: workspaceInfos(),
    };
  }

  function workspaceInfos() {
    return store.workspacePaths.map((dir) => ({ path: dir, name: path.basename(dir) || dir, isDefault: dir === store.defaultWorkspace }));
  }

  async function switchWorkspace(dir: string) {
    const state = await supervisor.request({ type: "workspace.switch", path: dir }) as SessionSnapshot;
    store.setWorkspace(state.workspace);
    supervisor.setWorkspace(state.workspace);
    const sessions = await supervisor.request({ type: "session.list" }) as SessionSummary[];
    return { workspace: state.workspace, state, sessions, ...workspaceDirectory(sessions) };
  }
}

async function resolveWorkspacePath(workspace: string, requested: string): Promise<{ root: string; target: string }> {
  const root = await fs.realpath(workspace);
  const target = await fs.realpath(path.resolve(root, requested));
  const relative = path.relative(root, target);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("只能预览当前工作区内的文件");
  }
  return { root, target };
}

// Explicit file previews and user-clicked links may refer to any local file.
// Directory browsing, dashboard/library reads and writes keep their own scoped resolvers.
async function resolveLocalFilePath(workspace: string, requested: string): Promise<string> {
  return fs.realpath(path.resolve(workspace, requested));
}

async function ensureLibraryDirectory(): Promise<string> {
  const documents = await fs.realpath(app.getPath("documents"));
  const appFolder = path.join(documents, "折光");
  try { await fs.mkdir(appFolder, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const appFolderInfo = await fs.lstat(appFolder);
  if (!appFolderInfo.isDirectory() || appFolderInfo.isSymbolicLink()) throw new Error("折光资料目录必须是普通文件夹");
  const library = path.join(appFolder, "资料库");
  try { await fs.mkdir(library, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const info = await fs.lstat(library);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("资料库目录必须是普通文件夹");
  return await fs.realpath(library);
}

const DASHBOARD_DATA_LIMIT = 5 * 1024 * 1024;
const DASHBOARD_DATA_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

async function dashboardDataFile(workspace: string): Promise<string> {
  const root = await fs.realpath(workspace);
  const rootInfo = await fs.stat(root);
  if (!rootInfo.isDirectory()) throw new Error("默认工作区必须是文件夹");
  let parent = root;
  for (const name of [".refraction-agent", "dashboard"]) {
    const child = path.join(parent, name);
    try { await fs.mkdir(child, { mode: 0o700 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    const info = await fs.lstat(child);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("工作台数据目录不能是符号链接");
    parent = child;
  }
  return path.join(parent, "data.json");
}

async function readDashboardData(file: string): Promise<Record<string, unknown>> {
  let info;
  try { info = await fs.lstat(file); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return Object.create(null) as Record<string, unknown>;
    throw error;
  }
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("工作台数据文件必须是普通文件");
  if (info.size > DASHBOARD_DATA_LIMIT) throw new Error("工作台数据文件超过 5 MB");
  let parsed: unknown;
  try { parsed = JSON.parse(await fs.readFile(file, "utf8")); }
  catch { throw new Error("工作台数据文件格式损坏，请检查 .refraction-agent/dashboard/data.json"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || (parsed as { version?: unknown }).version !== 1) {
    throw new Error("工作台数据文件格式不受支持");
  }
  const values = (parsed as { values?: unknown }).values;
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("工作台数据文件缺少数据对象");
  const result = Object.create(null) as Record<string, unknown>;
  for (const [key, value] of Object.entries(values)) {
    if (!DASHBOARD_DATA_KEY.test(key)) throw new Error("工作台数据包含无效键名");
    result[key] = value;
  }
  if (Object.keys(result).length > 2000) throw new Error("工作台数据条目超过 2000 条");
  return result;
}

async function writeDashboardData(file: string, values: Record<string, unknown>): Promise<void> {
  const content = JSON.stringify({ version: 1, values }, null, 2);
  if (Buffer.byteLength(content, "utf8") > DASHBOARD_DATA_LIMIT) throw new Error("工作台数据总量不能超过 5 MB");
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, `${content}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

async function listWorkspaceFiles(workspace: string, requested: string) {
  let resolved: { root: string; target: string };
  try {
    resolved = await resolveWorkspacePath(workspace, requested);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { directory: requested, entries: [], error: "找不到这个文件夹，可能已移动或路径无效。" };
    }
    throw error;
  }
  const { root, target } = resolved;
  const stat = await fs.stat(target);
  if (!stat.isDirectory()) throw new Error("选择的路径不是文件夹");
  const children = await fs.readdir(target, { withFileTypes: true });
  const entries = [];
  for (const child of children.slice(0, 1000)) {
    try {
      const { target: childPath } = await resolveWorkspacePath(root, path.join(target, child.name));
      const childStat = await fs.stat(childPath);
      if (!childStat.isFile() && !childStat.isDirectory()) continue;
      entries.push({
        name: child.name,
        path: path.relative(root, childPath).split(path.sep).join("/") || ".",
        kind: childStat.isDirectory() ? "directory" as const : "file" as const,
        size: childStat.size,
      });
    } catch { /* Ignore broken links, inaccessible entries, and links outside this workspace. */ }
  }
  entries.sort((a, b) => Number(b.kind === "directory") - Number(a.kind === "directory") || a.name.localeCompare(b.name));
  return { directory: path.relative(root, target).split(path.sep).join("/") || ".", entries };
}

async function readWorkspaceFile(workspace: string, requested: string) {
  let resolved: { root: string; target: string };
  try {
    resolved = await resolveWorkspacePath(workspace, requested);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return missingFilePreview(requested);
    }
    throw error;
  }
  const { root, target } = resolved;
  return readFilePreview(target, path.relative(root, target).split(path.sep).join("/"));
}

async function readLocalFile(workspace: string, requested: string) {
  let target: string;
  try {
    target = await resolveLocalFilePath(workspace, requested);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missingFilePreview(requested);
    throw error;
  }
  return readFilePreview(target, target);
}

function missingFilePreview(requested: string) {
  return {
    path: requested, name: path.basename(requested), kind: "unsupported" as const,
    message: "找不到这个文件，可能已移动或路径编码无效。",
  };
}

async function readFilePreview(target: string, displayPath: string) {
  const stat = await fs.stat(target);
  const name = path.basename(target);
  if (!stat.isFile()) throw new Error("选择的路径不是文件");
  if (stat.size > 8 * 1024 * 1024) {
    return { path: displayPath, name, kind: "unsupported" as const, message: "文件超过 8 MB，暂不支持预览。" };
  }
  const buffer = await fs.readFile(target);
  const extension = path.extname(target).toLowerCase();
  const mimeTypes: Record<string, string> = {
    ".bmp": "image/bmp", ".csv": "text/csv", ".gif": "image/gif",
    ".htm": "text/html", ".html": "text/html", ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg", ".md": "text/plain", ".pdf": "application/pdf",
    ".png": "image/png", ".tif": "image/tiff", ".tiff": "image/tiff",
    ".txt": "text/plain", ".webp": "image/webp", ".mp4": "video/mp4",
    ".doc": "application/msword", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  const mime = mimeTypes[extension];
  if (!mime && buffer.includes(0)) {
    return { path: displayPath, name, kind: "unsupported" as const, message: "这是二进制文件，暂不支持预览。" };
  }
  if (!mime && stat.size > 2 * 1024 * 1024) {
    return { path: displayPath, name, kind: "unsupported" as const, message: "文本文件超过 2 MB，暂不支持预览。" };
  }
  return { path: displayPath, name, kind: "document" as const, dataUrl: `data:${mime ?? "text/plain"};base64,${buffer.toString("base64")}` };
}
