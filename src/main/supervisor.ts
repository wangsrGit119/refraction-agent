import path from "node:path";
import { randomUUID } from "node:crypto";
import { utilityProcess } from "electron";
import type { UtilityProcess } from "electron";
import type { Command, Envelope, WorkerInbound, WorkerOutbound } from "@shared/ipc";

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

const REQUEST_TIMEOUT = 30_000;
const MAX_RESTARTS = 3;

/**
 * agent worker 的生命周期管理：启停、请求-响应、事件转发、崩溃退避重启。
 * 只做进程与消息编排，不解析 agent 事件语义。
 */
export class Supervisor {
  private child: UtilityProcess | null = null;
  private pending = new Map<string, Pending>();
  private listeners = new Set<(env: Envelope) => void>();
  private restarts = 0;
  private disposed = false;
  private seq = 0;

  constructor(
    private readonly workerPath: string,
    private readonly init: { agentDir: string; workspace: string; apiKeys: Record<string, string>; builtinSkillsDir?: string; libraryDir?: string; version?: string },
  ) {}

  start(): void {
    if (this.disposed) return;

    const child = utilityProcess.fork(this.workerPath, [], {
      serviceName: "refraction-agent-worker",
      stdio: "pipe",
    });
    this.child = child;

    child.stdout?.on("data", (d: Buffer) => process.stdout.write(`[worker] ${d}`));
    child.stderr?.on("data", (d: Buffer) => process.stderr.write(`[worker] ${d}`));

    child.on("message", (msg: WorkerOutbound) => this.onMessage(msg));

    child.on("exit", (code) => {
      this.child = null;
      this.rejectAll(new Error(`agent worker 退出（code=${code}）`));
      this.emit({
        seq: ++this.seq,
        sessionId: "",
        ts: Date.now(),
        event: {
          kind: "error",
          code: "E_WORKER_CRASH",
          message: `agent 运行时已断开（code=${code}），正在恢复…`,
          retryable: true,
        },
      });
      this.scheduleRestart();
    });

    child.once("spawn", () => {
      const boot: WorkerInbound = { kind: "init", ...this.init };
      child.postMessage(boot);
    });
  }

  request(command: Command): Promise<unknown> {
    const child = this.child;
    if (!child) return Promise.reject(new Error("agent 运行时未就绪"));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("请求超时"));
      }, REQUEST_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      child.postMessage({ kind: "cmd", id, command } satisfies WorkerInbound);
    });
  }

  resolveApproval(requestId: string, decision: "allow_once" | "allow_session" | "deny"): void {
    this.child?.postMessage({
      kind: "approval",
      requestId,
      decision,
    } satisfies WorkerInbound);
  }

  onEvent(cb: (env: Envelope) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setWorkspace(workspace: string): void {
    this.init.workspace = workspace;
  }

  dispose(): void {
    this.disposed = true;
    this.rejectAll(new Error("应用正在退出"));
    this.child?.kill();
    this.child = null;
  }

  private onMessage(msg: WorkerOutbound): void {
    if (msg.kind === "event") {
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
    for (const cb of this.listeners) cb(env);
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
        seq: ++this.seq,
        sessionId: "",
        ts: Date.now(),
        event: {
          kind: "error",
          code: "E_WORKER_CRASH",
          message: "多次重启失败，已进入只读模式（仅可浏览历史）。",
          retryable: false,
        },
      });
      return;
    }
    const delay = [200, 500, 1000][this.restarts] ?? 1000;
    this.restarts += 1;
    setTimeout(() => {
      if (!this.disposed) this.start();
    }, delay);
  }
}

export function resolveWorkerPath(dirname: string): string {
  return path.join(dirname, "worker.js");
}
