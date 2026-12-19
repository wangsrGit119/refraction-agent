import type { WorkerInbound, WorkerOutbound } from "@shared/ipc";
import { AgentHost } from "./host.js";

/**
 * 传输层：Electron utilityProcess 用 process.parentPort，
 * 普通 child_process.fork（冒烟测试）用 process.send/on。
 */
const parentPort = (process as any).parentPort as
  | { on: (ev: "message", cb: (e: { data: WorkerInbound }) => void) => void; postMessage: (m: unknown) => void }
  | undefined;

const transport = parentPort
  ? {
      onMessage: (cb: (m: WorkerInbound) => void) =>
        parentPort.on("message", (e) => cb(e.data)),
      post: (m: WorkerOutbound) => parentPort.postMessage(m),
    }
  : {
      onMessage: (cb: (m: WorkerInbound) => void) =>
        process.on("message", (m) => cb(m as WorkerInbound)),
      post: (m: WorkerOutbound) => process.send?.(m),
    };

let host: AgentHost | null = null;
let initialization: Promise<void> | null = null;
let seq = 0;

function fail(message: string): void {
  transport.post({
    kind: "event",
    envelope: {
      seq: ++seq,
      sessionId: "",
      ts: Date.now(),
      event: { kind: "error", code: "E_UNKNOWN", message, retryable: false },
    },
  });
}

transport.onMessage(async (msg) => {
  try {
    if (msg.kind === "init") {
      host = new AgentHost({
        agentDir: msg.agentDir,
        workspace: msg.workspace,
        apiKeys: msg.apiKeys,
        builtinSkillsDir: msg.builtinSkillsDir,
        libraryDir: msg.libraryDir,
        version: msg.version,
        browseEnabled: msg.browseEnabled,
        browseExecutable: msg.browseExecutable,
        browseDataDir: msg.browseDataDir,
        mcpServers: msg.mcpServers,
        send: transport.post,
      });
      initialization = host.init();
      await initialization;
      return;
    }

    if (msg.kind === "approval") {
      host?.resolveApproval(msg.requestId, msg.decision);
      return;
    }

    if (msg.kind === "cmd") {
      if (!host) throw new Error("worker 尚未初始化");
      await initialization;
      const result = await host.handle(msg.command);
      transport.post({ kind: "reply", id: msg.id, ok: true, data: result });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (msg.kind === "cmd") {
      transport.post({ kind: "reply", id: msg.id, ok: false, error: message });
    } else {
      fail(message);
    }
  }
});
