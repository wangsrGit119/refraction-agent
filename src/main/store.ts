import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { app, safeStorage } from "electron";
import { DEFAULT_AGENT_NAME } from "@shared/ipc";

interface Persisted {
  workspace?: string;
  defaultWorkspace?: string;
  workspaces?: string[];
  excludedWorkspaces?: string[];
  lastModel?: string;
  agentName?: string;
  fontScale?: number;
  language?: "zh-CN" | "en";
}

/**
 * 应用配置 + 凭据。
 * 凭据走 safeStorage 加密；系统钥匙串不可用时降级为明文并打警告（仅开发环境可接受）。
 */
export class Store {
  private readonly dir = app.getPath("userData");
  private readonly configPath = path.join(this.dir, "config.json");
  private readonly credPath = path.join(this.dir, "credentials.bin");

  config: Persisted = {};
  private credentials: Record<string, string> = {};
  private credentialQueue: Promise<void> = Promise.resolve();

  async load(): Promise<void> {
    try {
      this.config = JSON.parse(fs.readFileSync(this.configPath, "utf8")) as Persisted;
      // Migrate the former built-in Chinese display name while preserving custom names.
      if (this.config.agentName === "折光") {
        this.config.agentName = DEFAULT_AGENT_NAME;
        this.saveConfig();
      }
    } catch {
      this.config = {};
    }

    try {
      const raw = fs.readFileSync(this.credPath);
      const text = await safeStorage.isAsyncEncryptionAvailable()
        ? (await safeStorage.decryptStringAsync(raw)).result
        : raw.toString("utf8").replace(/^plain:/, "");
      this.credentials = JSON.parse(text) as Record<string, string>;
    } catch {
      this.credentials = {};
    }
  }

  get workspace(): string {
    return this.config.workspace ?? this.builtInWorkspace;
  }

  get builtInWorkspace(): string {
    return path.join(app.getPath("documents"), "my-agent-workspace");
  }

  setWorkspace(dir: string): void {
    this.config.workspace = path.resolve(dir);
    this.config.excludedWorkspaces = (this.config.excludedWorkspaces ?? []).filter((item) => path.resolve(item) !== this.config.workspace);
    this.config.workspaces = [...new Set([...this.workspacePaths, this.config.workspace])];
    this.saveConfig();
  }

  initializeWorkspaces(initial: string): void {
    this.config.defaultWorkspace ??= path.resolve(initial);
    this.setWorkspace(initial);
  }

  get defaultWorkspace(): string {
    return this.config.defaultWorkspace ?? this.workspace;
  }

  setDefaultWorkspace(dir: string): void {
    const resolved = path.resolve(dir);
    this.config.excludedWorkspaces = (this.config.excludedWorkspaces ?? []).filter((item) => path.resolve(item) !== resolved);
    this.config.workspaces = [...new Set([...this.workspacePaths, resolved])];
    this.config.defaultWorkspace = resolved;
    this.saveConfig();
  }

  get fontScale(): number {
    const value = Number(this.config.fontScale ?? 100);
    return Number.isFinite(value) ? Math.min(130, Math.max(80, value)) : 100;
  }

  setFontScale(value: number): number {
    this.config.fontScale = Math.min(130, Math.max(80, Math.round(value)));
    this.saveConfig();
    return this.fontScale;
  }

  get language(): "zh-CN" | "en" {
    return this.config.language === "en" ? "en" : "zh-CN";
  }

  setLanguage(language: "zh-CN" | "en"): "zh-CN" | "en" {
    this.config.language = language;
    this.saveConfig();
    return this.language;
  }

  get workspacePaths(): string[] {
    const excluded = new Set((this.config.excludedWorkspaces ?? []).map((dir) => path.resolve(dir)));
    return [...new Set([this.defaultWorkspace, ...(this.config.workspaces ?? []), this.workspace].map((dir) => path.resolve(dir)))].filter((dir) => !excluded.has(dir));
  }

  rememberWorkspaces(paths: string[]): void {
    const excluded = new Set((this.config.excludedWorkspaces ?? []).map((dir) => path.resolve(dir)));
    const next = [...new Set([...this.workspacePaths, ...paths.map((dir) => path.resolve(dir)).filter((dir) => !excluded.has(dir))])];
    if (JSON.stringify(next) === JSON.stringify(this.config.workspaces)) return;
    this.config.workspaces = next;
    this.saveConfig();
  }

  removeWorkspace(dir: string): void {
    const resolved = path.resolve(dir);
    if (resolved === this.defaultWorkspace) throw new Error("不能移除默认工作区");
    this.config.workspaces = (this.config.workspaces ?? []).filter((item) => path.resolve(item) !== resolved);
    this.config.excludedWorkspaces = [...new Set([...(this.config.excludedWorkspaces ?? []).map((item) => path.resolve(item)), resolved])];
    this.saveConfig();
  }

  get agentName(): string {
    return this.config.agentName?.trim() || DEFAULT_AGENT_NAME;
  }

  get agentLogoPath(): string {
    return path.join(this.dir, "agent-assets", "logo.png");
  }

  get agentLogoDataUrl(): string | null {
    try {
      return `data:image/png;base64,${fs.readFileSync(this.agentLogoPath).toString("base64")}`;
    } catch {
      return null;
    }
  }

  setAgentName(value: string): string {
    const name = value.trim().slice(0, 32) || DEFAULT_AGENT_NAME;
    this.config.agentName = name;
    this.saveConfig();
    return name;
  }

  getCredentials(): Record<string, string> {
    return { ...this.credentials };
  }

  hasCredential(provider: string): boolean {
    return Boolean(this.credentials[provider]);
  }

  async setCredential(provider: string, key: string): Promise<void> {
    return this.updateCredentials((credentials) => { credentials[provider] = key; });
  }

  async deleteCredential(provider: string): Promise<void> {
    return this.updateCredentials((credentials) => { delete credentials[provider]; });
  }

  private updateCredentials(update: (credentials: Record<string, string>) => void): Promise<void> {
    const operation = this.credentialQueue.then(async () => {
      const credentials = { ...this.credentials };
      update(credentials);
      await this.persistCredentials(credentials);
      // A failed encryption or disk write must leave the live keyring unchanged.
      this.credentials = credentials;
    });
    this.credentialQueue = operation.catch(() => {});
    return operation;
  }

  private async persistCredentials(credentials: Record<string, string>): Promise<void> {
    const text = JSON.stringify(credentials);
    const encrypted = await safeStorage.isAsyncEncryptionAvailable();
    const buf = encrypted
      ? await safeStorage.encryptStringAsync(text)
      : Buffer.from(`plain:${text}`, "utf8");
    if (!encrypted) {
      console.warn("[agent] safeStorage 不可用，凭据以明文保存");
    }
    fs.mkdirSync(path.dirname(this.credPath), { recursive: true });
    const temporary = `${this.credPath}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, buf, { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, this.credPath);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }

  private saveConfig(): void {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.configPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), "utf8");
    fs.renameSync(tmp, this.configPath);
  }
}
