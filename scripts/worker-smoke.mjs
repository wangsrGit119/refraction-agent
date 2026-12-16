/**
 * M0 冒烟测试：用 child_process.fork 拉起 out/main/worker.js（不依赖 Electron），
 * 验证 pi 运行时能初始化、IPC 命令通路正常、无凭据时给出明确错误。
 *
 * 用法：npm run build && npm run worker:smoke
 */
import { fork } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = mkdtempSync(path.join(tmpdir(), "refraction-agent-smoke-"));
const agentDir = path.join(root, "pi");
const workspace = path.join(root, "ws");
mkdirSync(agentDir, { recursive: true });
mkdirSync(workspace, { recursive: true });
writeFileSync(path.join(agentDir, "debug-settings.json"), JSON.stringify({ enabled: true }));

const child = fork(path.resolve("out/main/worker.js"), [], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});

const events = [];
const replies = new Map();
const checks = [];
let seq = 0;

child.on("message", (msg) => {
  if (msg.kind === "event") {
    events.push(msg.envelope.event);
    const e = msg.envelope.event;
    if (e.kind === "agent") return;
    console.log(`[event] ${e.kind}`, JSON.stringify(e).slice(0, 180));
  } else if (msg.kind === "reply") {
    replies.get(msg.id)?.(msg);
  }
});

child.on("exit", (code) => {
  if (code !== 0) console.error(`[worker] 异常退出 code=${code}`);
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
  checks.push({ name, ok, detail });
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function waitFor(predicate, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = setInterval(() => {
      const hit = predicate();
      if (hit) {
        clearInterval(tick);
        resolve(hit);
      } else if (Date.now() - started > timeout) {
        clearInterval(tick);
        reject(new Error("等待事件超时"));
      }
    }, 50);
  });
}

try {
  console.log("\n== init ==");
  child.send({ kind: "init", agentDir, workspace, apiKeys: {}, version: "smoke-test" });
  // Real windows can request bootstrap immediately after spawning the worker.
  // A reply must wait until initialization has loaded preferences and resources.
  const initialBootstrap = await request({ type: "bootstrap" });
  check("初始化中的 bootstrap 等待设置和工作区资源就绪", initialBootstrap.requestDebug.enabled === true && existsSync(path.join(workspace, ".refraction-agent", "skills")));

  const ready = await waitFor(() => events.find((e) => e.kind === "ready"));
  check("ready 事件到达并返回启动版本", ready.version === "smoke-test", `version=${ready.version}`);

  // init 结束的标志：收到 session_state 且 models 已发出
  await waitFor(
    () => events.some((e) => e.kind === "session_state") && events.some((e) => e.kind === "models"),
    30000,
  );
  check("init 完整跑完（session_state + models）", true);

  const noCred = events.find((e) => e.kind === "error" && e.code === "E_NO_CREDENTIAL");
  const hasSession = events.some((e) => e.kind === "session_state" && e.state.sessionId);
  check(
    "无凭据时不建会话且给出 E_NO_CREDENTIAL",
    Boolean(noCred) && !hasSession,
    noCred ? noCred.message : "未触发（本机可能已有环境变量凭据）",
  );

  console.log("\n== IPC 命令 ==");
  const boot = await request({ type: "bootstrap" });
  check("bootstrap 返回结构完整", Boolean(boot.workspace && boot.state && boot.sessions && boot.models),
    `workspace=${boot.workspace} models=${boot.models.length}`);

  const sessions = await request({ type: "session.list" });
  check("session.list 可调用", Array.isArray(sessions), `${sessions.length} 条`);

  const cred = await request({ type: "credential.status" });
  check("credential.status 可调用", typeof cred === "object");

  let promptErr = null;
  try {
    await request({ type: "prompt.send", text: "hello" });
  } catch (err) {
    promptErr = err.message;
  }
  check("无会话时 prompt.send 报错而不是静默", Boolean(promptErr), promptErr ?? "");

  let badCmdRejected = false;
  try {
    await request({ type: "model.set", provider: "nope", id: "nope" });
  } catch {
    badCmdRejected = true;
  }
  check("未知模型被拒绝", badCmdRejected);

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n== 结论 ==\n${checks.length - failed.length}/${checks.length} 项通过`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed) console.log(`  - ${f.name}`);
  }
  process.exitCode = failed.length ? 1 : 0;
} catch (err) {
  console.error("\n冒烟测试中断：", err);
  process.exitCode = 1;
} finally {
  child.kill();
}
