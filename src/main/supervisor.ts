import path from "node:path";
import { randomUUID } from "node:crypto";
import { utilityProcess } from "electron";
import type { UtilityProcess } from "electron";
import type { Command, Envelope, McpServerDefinition, SessionSnapshot, WorkerInbound, WorkerOutbound } from "@shared/ipc";

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

const REQUEST_TIMEOUT = 30_000;
const MAX_RESTARTS = 3;
// A worker which briefly reaches ready and crashes again must still exhaust its budget.
const STABLE_RUN_MS = 30_000;

interface SupervisorInit {
  agentDir: string;
  workspace: string;
  apiKeys: Record<string, string>;
  builtinSkillsDir?: string;
  libraryDir?: string;
  version?: string;
  browseEnabled?: boolean;
  browseExecutable?: string;
  browseDataDir?: string;
  mcpServers?: McpServerDefinition[];
}

/** Owns worker startup, foreground-session restoration and bounded crash recovery. */
export class Supervisor {
  private child: UtilityProcess | null = null;
  private pending = new Map<string, Pending>();
  private listeners = new Set<(env: Envelope) => void>();
  private restarts = 0;
  private disposed = false;
  private seq = 0;
  private restartTimer?: NodeJS.Timeout;
  private stableTimer?: NodeJS.Timeout;
  private booting: Promise<void> | null = null;
  private rejectBoot?: (error: Error) => void;
  private foregroundSessionId?: string;
  private foregroundSessionPath?: string;
  private foregroundHasMessages = false;
  private preparingUpdate = false;
  private readonly init: SupervisorInit;

  constructor(
    private readonly workerPath: string,
    init: SupervisorInit,
  ) {
    this.init = { ...init };
    this.init.apiKeys = { ...init.apiKeys };
  }

  async configureBrowse(enabled: boolean, executable?: string): Promise<void> {
    const status = await this.request({ type: "runtime.checkIdle" }) as { idle: boolean };
    if (!status.idle) throw new Error("请等所有对话任务完成后再更改 MCP 设置");
    const previous = { enabled: this.init.browseEnabled === true, executable: this.init.browseExecutable };
    this.init.browseEnabled = enabled;
    this.init.browseExecutable = executable;
    try {
      await this.request({ type: "mcp.browse.configure", enabled, ...(executable ? { executable } : {}) });
    } catch (error) {
      this.init.browseEnabled = previous.enabled;
      this.init.browseExecutable = previous.executable;
      throw error;
    }
  }

  async configureMcpServers(servers: McpServerDefinition[]): Promise<void> {
    const status = await this.request({ type: "runtime.checkIdle" }) as { idle: boolean };
    if (!status.idle) throw new Error("请等所有对话任务完成后再更改 MCP 设置");
    const previous = this.init.mcpServers ?? [];
    this.init.mcpServers = structuredClone(servers);
    try {
      await this.request({ type: "mcp.servers.configure", servers });
    } catch (error) {
      this.init.mcpServers = previous;
      throw error;
    }
  }

  start(): void {
    if (this.disposed || this.child) return;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = undefined;

    const child = utilityProcess.fork(this.workerPath, [], {
      serviceName: "refraction-agent-worker",
      stdio: "pipe",
    });
    this.child = child;
    let readyEvent: Envelope | undefined;
    const bootEvents: Envelope[] = [];

    child.stdout?.on("data", (d: Buffer) => process.stdout.write(`[worker] ${d}`));
    child.stderr?.on("data", (d: Buffer) => process.stderr.write(`[worker] ${d}`));

    child.on("message", (msg: WorkerOutbound) => {
      if (this.disposed || this.child !== child) return;
      if (msg.kind === "event" && this.booting) {
        if (msg.envelope.event.kind === "ready") readyEvent = msg.envelope;
        else bootEvents.push(msg.envelope);
        return;
      }
      this.onMessage(msg);
    });

    child.on("exit", (code) => {
      if (this.disposed || this.child !== child) return;
      this.child = null;
      this.booting = null;
      this.rejectBoot?.(new Error(`agent worker 退出（code=${code}）`));
      this.rejectBoot = undefined;
      if (this.stableTimer) clearTimeout(this.stableTimer);
      this.stableTimer = undefined;
      this.rejectAll(new Error(`agent worker 退出（code=${code}）`));
      this.emit({
        seq: 0, sessionId: "", ts: Date.now(),
        event: { kind: "error", code: "E_WORKER_CRASH", message: `agent 运行时已断开（code=${code}），正在恢复…`, retryable: true },
      });
      this.scheduleRestart();
    });

    this.booting = new Promise<void>((resolve, reject) => {
      this.rejectBoot = reject;
      child.once("spawn", () => {
        if (this.disposed || this.child !== child) { resolve(); return; }
        const boot: WorkerInbound = { kind: "init", ...this.init, apiKeys: { ...this.init.apiKeys } };
        try { child.postMessage(boot); }
        catch (error) { reject(error); return; }
        // The worker serializes commands after initialization. Do not advertise ready
        // until credentials/resources have loaded and the foreground history is restored.
        void this.sendRequest(child, { type: "bootstrap" }).then(async (data) => {
          if (this.disposed || this.child !== child) return;
          const bootstrap = data as { state: SessionSnapshot };
          let state = bootstrap.state;
          if (this.foregroundSessionPath && this.foregroundHasMessages) {
            try {
              state = await this.sendRequest(child, { type: "session.open", path: this.foregroundSessionPath }) as SessionSnapshot;
            } catch (error) {
              if (this.disposed || this.child !== child) return;
              bootEvents.push({ seq: 0, sessionId: "", ts: Date.now(), event: {
                kind: "error", code: "E_UNKNOWN", retryable: false,
                message: `无法恢复刚才的对话：${error instanceof Error ? error.message : String(error)}`,
              } });
            }
          }
          if (this.disposed || this.child !== child) return;
          this.rememberForeground(state);
          this.booting = null;
          this.rejectBoot = undefined;
          this.stableTimer = setTimeout(() => {
            if (this.child === child && !this.disposed) this.restarts = 0;
          }, STABLE_RUN_MS);
          if (readyEvent) this.emit(readyEvent);
          for (const envelope of bootEvents) {
            // Startup creates a temporary session. Publish the restored foreground only.
            if (envelope.event.kind === "session_state") continue;
            if (envelope.event.kind === "agent" || envelope.event.kind === "approval_request" || envelope.event.kind === "retry" || envelope.event.kind === "compaction") continue;
            this.emit(envelope);
          }
          this.emit({ seq: 0, sessionId: state.sessionId, ts: Date.now(), event: { kind: "session_state", state } });
        }).then(resolve, reject);
      });
    });
    void this.booting.catch((error: unknown) => {
      if (this.disposed || this.child !== child) return;
      this.emit({ seq: 0, sessionId: "", ts: Date.now(), event: {
        kind: "error", code: "E_WORKER_CRASH", retryable: true,
        message: `agent 运行时初始化失败：${error instanceof Error ? error.message : String(error)}`,
      } });
      child.kill();
    });
  }

  async request(command: Command): Promise<unknown> {
    if (this.preparingUpdate && (command.type === "prompt.send" || command.type === "prompt.editSend" || command.type === "prompt.steer")) {
      throw new Error("正在安装应用更新，请稍后再发送消息");
    }
    const child = this.child;
    if (!child || this.disposed) throw new Error("agent 运行时未就绪");
    await this.booting;
    if (this.child !== child || this.disposed) throw new Error("agent 运行时已断开");
    const result = await this.sendRequest(child, command);
    if (command.type === "session.open" || command.type === "session.create" || command.type === "workspace.switch" || command.type === "bootstrap") {
      this.rememberForeground(command.type === "bootstrap" ? (result as { state: SessionSnapshot }).state : result as SessionSnapshot);
    } else if (command.type === "session.delete") {
      this.rememberForeground((result as { state: SessionSnapshot }).state);
    } else if (command.type === "prompt.send" || command.type === "prompt.editSend") {
      // Pi persists a new conversation once the first prompt arrives. Retain that
      // history if the worker dies before it emits the final session snapshot.
      this.foregroundHasMessages = true;
    }
    return result;
  }

  private sendRequest(child: UtilityProcess, command: Command): Promise<unknown> {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("请求超时"));
      }, REQUEST_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      try { child.postMessage({ kind: "cmd", id, command } satisfies WorkerInbound); }
      catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  resolveApproval(requestId: string, decision: "allow_once" | "allow_session" | "deny"): void {
    if (!this.disposed && !this.booting) this.child?.postMessage({ kind: "approval", requestId, decision } satisfies WorkerInbound);
  }

  onEvent(cb: (env: Envelope) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setWorkspace(workspace: string): void {
    this.init.workspace = workspace;
  }

  setCredentials(apiKeys: Record<string, string>): void {
    this.init.apiKeys = { ...apiKeys };
  }

  async prepareForUpdate(): Promise<void> {
    this.preparingUpdate = true;
    try {
      const result = await this.request({ type: "runtime.checkIdle" }) as { idle: boolean };
      if (result.idle !== true) throw new Error("有对话正在运行，请等待任务完成后再安装更新");
    } catch (error) {
      this.preparingUpdate = false;
      throw error;
    }
  }

  cancelUpdatePreparation(): void {
    this.preparingUpdate = false;
  }

  dispose(): void {
    this.disposed = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.rejectAll(new Error("应用正在退出"));
    this.rejectBoot?.(new Error("应用正在退出"));
    this.rejectBoot = undefined;
    const child = this.child;
    this.child = null;
    this.booting = null;
    child?.kill();
  }

  private rememberForeground(state: SessionSnapshot): void {
    this.foregroundSessionId = state.sessionId;
    this.foregroundSessionPath = state.sessionPath;
    this.foregroundHasMessages = (state.messages?.length ?? 0) > 0;
    this.init.workspace = state.workspace;
  }

  private onMessage(msg: WorkerOutbound): void {
    if (msg.kind === "event") {
      if (msg.envelope.event.kind === "session_state" && msg.envelope.sessionId === this.foregroundSessionId) {
        this.rememberForeground(msg.envelope.event.state as SessionSnapshot);
      }
      this.emit(msg.envelope);
      return;
    }
    if (msg.kind === "reply") {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.ok) pending.resolve(msg.data);
      else pending.reject(new Error(msg.error));
    }
  }

  private emit(env: Envelope): void {
    const envelope = { ...env, seq: ++this.seq };
    for (const cb of this.listeners) cb(envelope);
  }

  private rejectAll(err: Error): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  private scheduleRestart(): void {
    if (this.disposed) return;
    if (this.restarts >= MAX_RESTARTS) {
      this.emit({
        seq: 0, sessionId: "", ts: Date.now(),
        event: { kind: "error", code: "E_WORKER_CRASH", message: "运行时多次恢复失败，请重新启动应用。", retryable: false },
      });
      return;
    }
    const delay = [200, 500, 1000][this.restarts] ?? 1000;
    this.restarts += 1;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined;
      if (!this.disposed) this.start();
    }, delay);
  }
}

export function resolveWorkerPath(dirname: string): string {
  return path.join(dirname, "worker.js");
}
