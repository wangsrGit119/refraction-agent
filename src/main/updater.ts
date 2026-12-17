import { app, net, shell } from "electron";
import { createRequire } from "node:module";
import type { AppUpdater } from "electron-updater";
import type { UpdateStatus } from "@shared/ipc";

const require = createRequire(import.meta.url);

const RELEASE_URL = "https://github.com/wangsrGit119/refraction-agent/releases/latest";
const RELEASE_API_URL = "https://api.github.com/repos/wangsrGit119/refraction-agent/releases/latest";
export interface UpdateController {
  getStatus(): UpdateStatus;
  check(): Promise<UpdateStatus>;
  download(): Promise<UpdateStatus>;
  install(): UpdateStatus;
  openRelease(): Promise<void>;
  dispose(): void;
}

/** Checks GitHub Releases on startup and when the user requests it. */
export class UpdateManager implements UpdateController {
  private readonly updater?: AppUpdater;
  private readonly packaged: boolean;
  private readonly manualDownload: boolean;
  private readonly emit: (status: UpdateStatus) => void;
  private checkPromise?: Promise<UpdateStatus>;
  private downloadPromise?: Promise<UpdateStatus>;
  private disposed = false;
  private status: UpdateStatus;
  private readonly fetchLatestRelease: () => Promise<string>;

  private readonly onChecking = () => this.publish({ phase: "checking", availableVersion: undefined, percent: undefined });
  private readonly onAvailable = (info: { version: string }) => this.publish({
    phase: "available", availableVersion: info.version, percent: undefined,
  });
  private readonly onNotAvailable = () => this.publish({ phase: "up-to-date", availableVersion: undefined, percent: undefined });
  private readonly onDownloadProgress = (progress: { percent: number }) => this.publish({
    phase: "downloading", percent: Math.max(0, Math.min(100, progress.percent)),
  });
  private readonly onDownloaded = (info: { version: string }) => this.publish({
    phase: "downloaded", availableVersion: info.version, percent: 100,
  });
  private readonly onCancelled = (info: { version: string }) => this.publish({
    phase: "available", availableVersion: info.version, percent: undefined,
  });
  private readonly onError = () => this.publish({ phase: "error", availableVersion: undefined, percent: undefined });

  constructor(options: {
    updater?: AppUpdater;
    packaged?: boolean;
    platform?: NodeJS.Platform;
    version?: string;
    emit?: (status: UpdateStatus) => void;
    fetchLatestRelease?: () => Promise<string>;
  } = {}) {
    this.packaged = options.packaged ?? app.isPackaged;
    const platform = options.platform ?? process.platform;
    this.manualDownload = platform === "darwin";
    this.updater = options.updater ?? (!this.packaged || this.manualDownload ? undefined : defaultAutoUpdater());
    this.emit = options.emit ?? (() => {});
    this.fetchLatestRelease = options.fetchLatestRelease ?? fetchLatestReleaseVersion;
    this.status = {
      phase: this.packaged ? "idle" : "unsupported",
      currentVersion: options.version ?? app.getVersion(),
      manualDownload: this.manualDownload,
    };

    if (this.updater) {
      this.updater.autoDownload = false;
      this.updater.autoInstallOnAppQuit = false;
      this.updater.allowPrerelease = false;
      this.updater.allowDowngrade = false;
      this.updater.disableWebInstaller = true;
      this.updater.on("checking-for-update", this.onChecking);
      this.updater.on("update-available", this.onAvailable);
      this.updater.on("update-not-available", this.onNotAvailable);
      this.updater.on("download-progress", this.onDownloadProgress);
      this.updater.on("update-downloaded", this.onDownloaded);
      this.updater.on("update-cancelled", this.onCancelled);
      this.updater.on("error", this.onError);
    }
  }

  getStatus(): UpdateStatus {
    return { ...this.status };
  }

  check(): Promise<UpdateStatus> {
    if (!this.packaged) return Promise.resolve(this.getStatus());
    if (this.disposed) return Promise.resolve(this.getStatus());
    if (this.status.phase === "downloading" || this.status.phase === "downloaded" || this.status.phase === "installing") return Promise.resolve(this.getStatus());
    if (this.checkPromise) return this.checkPromise;
    this.publish({ phase: "checking", availableVersion: undefined, percent: undefined });
    const check = this.manualDownload
      ? this.fetchLatestRelease().then((version) => {
        if (compareVersions(version, this.status.currentVersion) > 0) {
          this.publish({ phase: "available", availableVersion: version, percent: undefined });
        } else {
          this.publish({ phase: "up-to-date", availableVersion: undefined, percent: undefined });
        }
      })
      : this.updater?.checkForUpdates();
    this.checkPromise = Promise.resolve(check)
      .then(() => this.getStatus())
      .catch(() => {
        this.publish({ phase: "error", availableVersion: undefined, percent: undefined });
        return this.getStatus();
      })
      .finally(() => { this.checkPromise = undefined; });
    return this.checkPromise;
  }

  download(): Promise<UpdateStatus> {
    if (this.downloadPromise) return this.downloadPromise;
    if (this.disposed || !this.packaged || this.manualDownload || !this.updater || this.status.phase !== "available") return Promise.resolve(this.getStatus());
    this.publish({ phase: "downloading", percent: 0 });
    this.downloadPromise = this.updater.downloadUpdate()
      .catch(() => { this.publish({ phase: "error", percent: undefined }); })
      .then(() => this.getStatus())
      .finally(() => { this.downloadPromise = undefined; });
    return this.downloadPromise;
  }

  install(): UpdateStatus {
    if (!this.disposed && this.packaged && !this.manualDownload && this.updater && this.status.phase === "downloaded") {
      this.publish({ phase: "installing" });
      try { this.updater.quitAndInstall(false, true); }
      catch { this.onError(); }
    }
    return this.getStatus();
  }

  async openRelease(): Promise<void> {
    await shell.openExternal(RELEASE_URL);
  }

  dispose(): void {
    this.disposed = true;
    this.updater?.removeListener("checking-for-update", this.onChecking);
    this.updater?.removeListener("update-available", this.onAvailable);
    this.updater?.removeListener("update-not-available", this.onNotAvailable);
    this.updater?.removeListener("download-progress", this.onDownloadProgress);
    this.updater?.removeListener("update-downloaded", this.onDownloaded);
    this.updater?.removeListener("update-cancelled", this.onCancelled);
    this.updater?.removeListener("error", this.onError);
  }

  private publish(patch: Partial<UpdateStatus>): void {
    if (this.disposed) return;
    this.status = { ...this.status, ...patch };
    this.emit(this.getStatus());
  }
}

function defaultAutoUpdater(): AppUpdater {
  return (require("electron-updater") as typeof import("electron-updater")).autoUpdater;
}

async function fetchLatestReleaseVersion(): Promise<string> {
  const response = await net.fetch(RELEASE_API_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Refraction-Agent-Updater" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub release lookup failed (${response.status})`);
  const release = await response.json() as { tag_name?: unknown; draft?: unknown; prerelease?: unknown };
  if (release.draft || release.prerelease || typeof release.tag_name !== "string") throw new Error("No stable GitHub release found");
  const version = release.tag_name.replace(/^v/, "");
  if (!parseVersion(version)) throw new Error("GitHub returned an invalid release version");
  return version;
}

function parseVersion(version: string): [number, number, number] | null {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const parts = match.slice(1, 4).map(Number);
  return parts.every(Number.isSafeInteger) ? parts as [number, number, number] : null;
}

function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) throw new Error("Cannot compare invalid app versions");
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return a[index] - b[index];
  return 0;
}
