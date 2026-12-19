import fs from "node:fs/promises";
import path from "node:path";
import { execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { shell } from "electron";
import {
  browseTarget,
  downloadBrowseBinary,
  getLatestBrowseVersion,
  isMuslLinux,
} from "./browse-package.js";

const execFileAsync = promisify(execFile);
const BROWSE_EXTENSION_URL = "https://chromewebstore.google.com/detail/mfnicocicmmlkpjnaffgihfjhdgjkdjg";

interface BrowseInstallRecord {
  version: string;
  executable: string;
}

export interface BrowseStatus {
  installed: boolean;
  version?: string;
  enabled: boolean;
  busy: boolean;
  relayRunning: boolean;
  pairedBrowsers: string[];
  pairingActive?: boolean;
  pairingCode?: string;
  diagnostic?: string;
}

export class BrowseManager {
  private busy = false;
  private readonly root: string;
  private readonly recordPath: string;
  private pairProcess?: ChildProcess;
  private pairingOutput = "";

  constructor(private readonly userData: string, private enabled: () => boolean) {
    this.root = path.join(userData, "mcp", "browse");
    this.recordPath = path.join(this.root, "current.json");
  }

  get dataDirectory(): string { return this.root; }

  async executable(): Promise<string | undefined> {
    const record = await this.readRecord();
    if (!record?.executable) return undefined;
    try {
      const stat = await fs.lstat(record.executable);
      return stat.isFile() && !stat.isSymbolicLink() ? record.executable : undefined;
    } catch { return undefined; }
  }

  async status(): Promise<BrowseStatus> {
    const record = await this.readRecord();
    const executable = await this.executable();
    if (!executable) {
      return { installed: false, enabled: this.enabled(), busy: this.busy, relayRunning: false, pairedBrowsers: [] };
    }
    try {
      const output = await this.run(executable, ["status", "--json"], 15_000);
      const parsed = JSON.parse(output.stdout) as { relay?: { running?: boolean }; setup?: { version?: string } };
      return {
        installed: true,
        version: record?.version ?? parsed.setup?.version,
        enabled: this.enabled(),
        busy: this.busy,
        relayRunning: parsed.relay?.running === true,
        pairedBrowsers: await this.pairedBrowsers(executable),
        pairingActive: Boolean(this.pairProcess && !this.pairProcess.killed),
        pairingCode: this.pairProcess && !this.pairProcess.killed ? this.pairingOutput.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0] : undefined,
      };
    } catch (error) {
      return {
        installed: true,
        version: record?.version,
        enabled: this.enabled(),
        busy: this.busy,
        relayRunning: false,
        pairedBrowsers: [],
        pairingActive: Boolean(this.pairProcess && !this.pairProcess.killed),
        pairingCode: this.pairProcess && !this.pairProcess.killed ? this.pairingOutput.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0] : undefined,
        diagnostic: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async install(): Promise<BrowseStatus> {
    if (this.busy) return this.status();
    this.busy = true;
    try {
      const target = browseTarget(process.platform, process.arch, isMuslLinux());
      const version = await getLatestBrowseVersion();
      const downloaded = await downloadBrowseBinary(target.packageName, version, target.executableName);
      const versionDir = path.join(this.root, version);
      const executable = path.join(versionDir, target.executableName);
      const previous = await this.readRecord();
      if (previous?.version === version && await fileExists(executable)) return this.completedStatus();
      const tempDir = path.join(this.root, `.install-${process.pid}-${Date.now()}`);
      const tempExecutable = path.join(tempDir, target.executableName);
      await fs.rm(tempDir, { recursive: true, force: true });
      try {
        await fs.mkdir(tempDir, { recursive: true, mode: 0o700 });
        await fs.writeFile(tempExecutable, downloaded.binary, { mode: 0o700 });
        await fs.writeFile(path.join(tempDir, "LICENSE"), downloaded.license, { mode: 0o600 });
        if (process.platform !== "win32") await fs.chmod(tempExecutable, 0o700);
        await fs.rm(versionDir, { recursive: true, force: true });
        await fs.rename(tempDir, versionDir);
        await fs.writeFile(`${this.recordPath}.tmp`, `${JSON.stringify({ version, executable })}\n`, { mode: 0o600 });
        await fs.rename(`${this.recordPath}.tmp`, this.recordPath);
      } catch (error) {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        await fs.rm(`${this.recordPath}.tmp`, { force: true }).catch(() => {});
        throw error;
      }
      if (!this.enabled()) await this.cleanupOldVersions();
      return this.completedStatus();
    } finally {
      this.busy = false;
    }
  }

  async checkUpdate(): Promise<{ installedVersion?: string; latestVersion: string; updateAvailable: boolean }> {
    const latestVersion = await getLatestBrowseVersion();
    const record = await this.readRecord();
    return { installedVersion: record?.version, latestVersion, updateAvailable: Boolean(record?.version && record.version !== latestVersion) };
  }

  async restartRelay(): Promise<void> {
    const executable = await this.executable();
    if (!executable) throw new Error("请先安装 Browse");
    await this.run(executable, ["restart"], 20_000);
  }

  async uninstall(): Promise<void> {
    this.stopPair();
    const executable = await this.executable();
    if (executable) {
      // Scope upstream's relay token and state to Zheguang. Its cleanup must not
      // affect a separate Browse installation used by another agent.
      // Browse returns a non-zero exit status when its browser extension is still
      // installed. That extension intentionally remains after a Zheguang-only
      // uninstall, so the local cleanup must continue in that case.
      try {
        await this.run(executable, ["uninstall"], 30_000);
      } catch (error) {
        console.warn("[agent] Browse upstream uninstall did not finish cleanly; removing Zheguang-local files anyway", error);
      }
    }
    await fs.rm(this.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }

  async cleanupOldVersions(): Promise<void> {
    const current = await this.readRecord();
    if (!current) return;
    let entries: string[];
    try { entries = await fs.readdir(this.root); }
    catch { return; }
    for (const entry of entries) {
      if (entry === current.version || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(entry)) continue;
      await fs.rm(path.join(this.root, entry), { recursive: true, force: true }).catch(() => {});
    }
  }

  async openExtension(): Promise<void> {
    await shell.openExternal(BROWSE_EXTENSION_URL);
  }

  async startPair(): Promise<{ started: boolean }> {
    const executable = await this.executable();
    if (!executable) throw new Error("请先安装 Browse");
    if (this.pairProcess && !this.pairProcess.killed) return { started: true };
    this.pairingOutput = "";
    this.pairProcess = execFile(executable, ["pair", "--wait-seconds", "600"], { windowsHide: true, env: this.env() });
    this.pairProcess.stdout?.on("data", (data: Buffer) => { this.pairingOutput = `${this.pairingOutput}${data.toString()}`.slice(-4000); });
    this.pairProcess.stderr?.on("data", (data: Buffer) => { this.pairingOutput = `${this.pairingOutput}${data.toString()}`.slice(-4000); });
    this.pairProcess.once("error", (error) => { this.pairingOutput = error.message; this.pairProcess = undefined; });
    this.pairProcess.once("exit", () => { this.pairProcess = undefined; });
    return { started: true };
  }

  stopPair(): void {
    if (this.pairProcess && !this.pairProcess.killed) this.pairProcess.kill();
    this.pairProcess = undefined;
    this.pairingOutput = "";
  }

  dispose(): void { this.stopPair(); }

  private env(): NodeJS.ProcessEnv {
    return {
      ...process.env,
      OPENCODE_BROWSER_AUTO_UPDATE: "off",
      HOME: this.root,
      USERPROFILE: this.root,
      APPDATA: path.join(this.root, "AppData", "Roaming"),
      LOCALAPPDATA: path.join(this.root, "AppData", "Local"),
      XDG_CONFIG_HOME: path.join(this.root, ".config"),
      XDG_DATA_HOME: path.join(this.root, ".local", "share"),
      XDG_STATE_HOME: path.join(this.root, ".local", "state"),
    };
  }

  private run(file: string, args: string[], timeout: number) {
    return execFileAsync(file, args, { timeout, windowsHide: true, env: this.env(), maxBuffer: 2 * 1024 * 1024 });
  }

  private async completedStatus(): Promise<BrowseStatus> {
    const status = await this.status();
    return { ...status, busy: false };
  }

  private async pairedBrowsers(executable: string): Promise<string[]> {
    try {
      const output = await this.run(executable, ["pair", "--list"], 5_000);
      return output.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^No paired browsers?\./i.test(line) && !/^Run /i.test(line) && !/^Paired browsers?:?$/i.test(line));
    } catch { return []; }
  }

  private async readRecord(): Promise<BrowseInstallRecord | undefined> {
    try {
      const parsed = JSON.parse(await fs.readFile(this.recordPath, "utf8")) as Partial<BrowseInstallRecord>;
      if (typeof parsed.version !== "string" || typeof parsed.executable !== "string" || !path.isAbsolute(parsed.executable)) return undefined;
      if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(parsed.version)) return undefined;
      const target = browseTarget(process.platform, process.arch, isMuslLinux());
      if (path.resolve(parsed.executable) !== path.resolve(this.root, parsed.version, target.executableName)) return undefined;
      return { version: parsed.version, executable: parsed.executable };
    } catch { return undefined; }
  }
}

async function fileExists(file: string): Promise<boolean> {
  try { return (await fs.stat(file)).isFile(); }
  catch { return false; }
}
