/**
 * 失败姿态冒烟：把渠道指向一个「会失败」的端点，验证
 *   用户消息是否落进界面、是否给出可见反馈、是否留下悬空状态。
 *
 * 用法：node scripts/failure-smoke.mjs <port> <mode>
 *   mode: 401 | 500 | reject-tools | hang
 */
import { fork } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = Number(process.argv[2] ?? 8899);
const root = mkdtempSync(path.join(tmpdir(), "refraction-agent-fail-"));
const agentDir = path.join(root, "pi");
const workspace = path.join(root, "ws");
mkdirSync(agentDir, { recursive: true });
mkdirSync(workspace, { recursive: true });

writeFileSync(
  path.join(agentDir, "models.json"),
  JSON.stringify({
    providers: {
      bad: {
        name: "Bad",
        baseUrl: `http://127.0.0.1:${PORT}/v1`,
        apiKey: "sk-bad",
        api: "openai-completions",
        models: [
          {
            id: "bad-1",
            name: "Bad 1",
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
let seq = 0;
const t0 = Date.now();

child.on("message", (msg) => {
  if (msg.kind === "event") {
    const e = msg.envelope.event;
    events.push({ t: Date.now() - t0, e });
    const brief =
      e.kind === "agent"
        ? `agent/${e.payload.type}${e.payload.toolName ? " " + e.payload.toolName : ""}`
        : e.kind;
    if (!/^(sessions_changed|providers|models)$/.test(e.kind)) {
      console.log(`  +${String(Date.now() - t0).padStart(5)}ms  ${brief}`);
    }
  } else if (msg.kind === "reply") {
    replies.get(msg.id)?.(msg);
  }
});

function request(command, timeout = 30000) {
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  child.send({ kind: "init", agentDir, workspace, apiKeys: {} });
  await sleep(4000);

  console.log("\n== 发送 prompt ==");
  await request({ type: "prompt.send", text: "hi" });

  // 观察 12 秒内发生了什么
  await sleep(12000);

  const userMsg = events.find(
    (x) => x.e.kind === "agent" && x.e.payload.type === "message_end" && x.e.payload.message?.role === "user",
  );
  const assistant = events.find(
    (x) => x.e.kind === "agent" && x.e.payload.type === "message_end" && x.e.payload.message?.role === "assistant",
  );
  const settled = events.find((x) => x.e.kind === "agent" && x.e.payload.type === "agent_settled");
  const errEvent = events.find((x) => x.e.kind === "error");
  const stateEvents = events.filter((x) => x.e.kind === "session_state");
  const lastState = stateEvents.at(-1)?.e.state;

  console.log("\n== 结论 ==");
  console.log("  用户消息进事件流:", userMsg ? `是 (+${userMsg.t}ms)` : "否");
  console.log("  助手消息:", assistant ? `有 (+${assistant.t}ms)` : "无");
  if (assistant) {
    const m = assistant.e.payload.message;
    console.log("    角色/停止原因:", m.role, "/", m.stopReason ?? "(无)");
    console.log("    内容块:", JSON.stringify(m.content)?.slice(0, 300));
    console.log("    usage:", JSON.stringify(m.usage));
  }
  const retries = events.filter((x) => x.e.kind === "retry");
  console.log("  retry 次数:", retries.length);
  for (const r of retries) {
    console.log(`    +${r.t}ms  ${r.e.attempt}/${r.e.maxAttempts}  ${Math.round(r.e.delayMs / 1000)}s  ${r.e.message?.slice(0, 140)}`);
  }
  console.log("  agent_settled:", settled ? `有 (+${settled.t}ms)` : "无");
  console.log("  error 事件:", errEvent ? `${errEvent.e.code}: ${errEvent.e.message.slice(0, 90)}` : "无");
  console.log("  最后一次 isStreaming:", lastState?.isStreaming);
  console.log("  lastState.usage:", JSON.stringify(lastState?.usage));
  process.exitCode = 0;
} catch (err) {
  console.error("\n失败冒烟中断：", err.message);
  process.exitCode = 1;
} finally {
  child.kill();
}
