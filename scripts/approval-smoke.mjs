/**
 * 审批链路冒烟：worker + mock LLM，验证
 *   prompt → 流式 → 工具调用 → approval_request → 批准 → 工具执行 → 收尾文本 → agent_settled
 *
 * 需要先起 mock：node scripts/mock-llm.mjs 8787
 * 用法：node scripts/approval-smoke.mjs
 */
import { fork } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const MOCK_PORT = process.env.MOCK_PORT ?? "8787";
const root = mkdtempSync(path.join(tmpdir(), "refraction-agent-approval-"));
const agentDir = path.join(root, "pi");
const workspace = path.join(root, "ws");
mkdirSync(agentDir, { recursive: true });
mkdirSync(workspace, { recursive: true });

writeFileSync(
  path.join(agentDir, "models.json"),
  JSON.stringify({
    providers: {
      mock: {
        name: "Mock",
        baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`,
        apiKey: "sk-mock",
        api: "openai-completions",
        models: [
          {
            id: "mock-1",
            name: "Mock 1",
            contextWindow: 32000,
            maxTokens: 4096,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            input: ["text"],
          },
        ],
      },
    },
  }),
);

const child = fork(path.resolve("out/main/worker.js"), [], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});

const events = [];
const replies = new Map();
const checks = [];
let seq = 0;

child.on("message", (msg) => {
  if (msg.kind === "event") {
    const e = msg.envelope.event;
    events.push(e);
    if (e.kind === "agent") {
      const p = e.payload;
      if (/^(message_start|message_end|tool_execution_start|tool_execution_end|agent_start|agent_settled)$/.test(p.type)) {
        console.log(`  [agent] ${p.type}${p.toolName ? ` ${p.toolName}` : ""}`);
      }
      return;
    }
    console.log(`[event] ${e.kind} ${JSON.stringify(e).slice(0, 140)}`);
  } else if (msg.kind === "reply") {
    replies.get(msg.id)?.(msg);
  }
});

function request(command, timeout = 20000) {
  const id = `req-${++seq}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${command.type}`)), timeout);
    replies.set(id, (msg) => {
      clearTimeout(timer);
      replies.delete(id);
      msg.ok ? resolve(msg.data) : reject(new Error(msg.error));
    });
    child.send({ kind: "cmd", id, command });
  });
}

function check(name, ok, detail) {
  checks.push({ name, ok });
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function waitFor(predicate, timeout = 20000, label = "事件") {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = setInterval(() => {
      const hit = predicate();
      if (hit) {
        clearInterval(tick);
        resolve(hit);
      } else if (Date.now() - started > timeout) {
        clearInterval(tick);
        reject(new Error(`等待${label}超时`));
      }
    }, 50);
  });
}

try {
  child.send({ kind: "init", agentDir, workspace, apiKeys: {} });
  await waitFor(() => events.find((e) => e.kind === "session_state" && e.state.sessionId), 30000, "会话就绪");
  check("有 mock 模型时自动建会话", true);

  console.log("\n== 发送 prompt ==");
  await request({ type: "prompt.send", text: "把这个结论写进 mock-note.md" });

  const approval = await waitFor(() => events.find((e) => e.kind === "approval_request"), 20000, "审批请求");
  check("触发审批请求", true, `${approval.toolName} risk=${approval.risk}`);

  const streamingBefore = events.some(
    (e) => e.kind === "agent" && e.payload.type === "message_update",
  );
  check("审批前已有流式增量", streamingBefore);

  console.log("\n== 批准 ==");
  child.send({ kind: "approval", requestId: approval.requestId, decision: "allow_once" });

  await waitFor(
    () => events.some((e) => e.kind === "agent" && e.payload.type === "tool_execution_end"),
    20000,
    "工具执行结束",
  );
  const toolEnd = events.find((e) => e.kind === "agent" && e.payload.type === "tool_execution_end");
  check("工具执行完成", true, `isError=${toolEnd.payload.isError}`);

  await waitFor(
    () => events.some((e) => e.kind === "agent" && e.payload.type === "agent_settled"),
    25000,
    "agent_settled",
  );
  check("本轮正常收尾（agent_settled）", true);

  check("文件确实写入工作区", existsSync(path.join(workspace, "mock-note.md")));

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n== 结论 ==\n${checks.length - failed.length}/${checks.length} 项通过`);
  process.exitCode = failed.length ? 1 : 0;
} catch (err) {
  console.error("\n审批冒烟失败：", err.message);
  process.exitCode = 1;
} finally {
  child.kill();
}
