import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { build } from "esbuild";

// Bundle the production supervisor with only Electron's process factory replaced.
const children = [];
let nextHandler;
const state = (id, workspace = "/fixture/workspace") => ({ sessionId: id, sessionPath: `/fixture/agent/sessions/${id}.jsonl`, workspace, messages: [{ role: "user", content: "fixture" }], thinkingLevel: "off", availableThinkingLevels: [], isStreaming: false, usage: {} });
class Worker extends EventEmitter {
  messages = [];
  killed = false;
  constructor() { super(); this.snapshot = state(`fresh-${children.length}`); this.handler = nextHandler; }
  postMessage(message) {
    this.messages.push(structuredClone(message));
    if (message.kind !== "cmd") return;
    queueMicrotask(() => {
      if (this.killed) return;
      if (this.handler?.(message, this)) return;
      let data;
      if (message.command.type === "bootstrap") {
        this.event({ kind: "ready", pid: 100 + children.length, version: "fixture" });
        this.event({ kind: "session_state", state: this.snapshot }, this.snapshot.sessionId);
        data = { state: this.snapshot };
      } else if (message.command.type === "session.open") {
        this.snapshot = state(message.command.path.split("/").at(-1).replace(".jsonl", ""));
        data = this.snapshot;
      } else if (message.command.type === "session.create") {
        this.snapshot = state("chosen-session", message.command.workspace);
        data = this.snapshot;
      } else if (message.command.type === "runtime.checkIdle") data = { idle: true };
      else data = { ok: true };
      this.emit("message", { kind: "reply", id: message.id, ok: true, data });
    });
  }
  event(event, sessionId = "") { this.emit("message", { kind: "event", envelope: { seq: 1, ts: Date.now(), sessionId, event } }); }
  kill() { if (!this.killed) { this.killed = true; this.emit("exit", 1); } }
}
globalThis.__supervisorElectron = { utilityProcess: { fork() { const child = new Worker(); children.push(child); return child; } } };
const bundled = await build({ entryPoints: ["src/main/supervisor.ts"], bundle: true, platform: "node", format: "esm", write: false, plugins: [{ name: "electron-fixture", setup(builder) { builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "fixture" })); builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export const utilityProcess = globalThis.__supervisorElectron.utilityProcess;", loader: "js" })); } }] });
const { Supervisor } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
const settle = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
function fixture(t) {
  children.length = 0;
  nextHandler = undefined;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const supervisor = new Supervisor("/fixture/worker.js", { agentDir: "/fixture/agent", workspace: "/fixture/workspace", apiKeys: { first: "synthetic-old" } });
  const events = [];
  supervisor.onEvent((event) => events.push(event));
  t.after(() => { supervisor.dispose(); t.mock.timers.reset(); });
  return { supervisor, events };
}
async function boot(supervisor) { supervisor.start(); const child = children.at(-1); child.emit("spawn"); await settle(); return child; }

test("restores the last foreground conversation before publishing ready, without replaying prompts", async (t) => {
  const { supervisor, events } = fixture(t);
  let child = await boot(supervisor);
  await supervisor.request({ type: "session.create", workspace: "/fixture/second" });
  // A background session update must not replace the selected foreground snapshot.
  child.event({ kind: "session_state", state: state("background", "/fixture/background") }, "background");
  child.kill();
  const crashEventCount = events.length;
  t.mock.timers.tick(200);
  child = children.at(-1);
  child.emit("spawn");
  await settle();
  assert.equal(child.messages[0].workspace, "/fixture/second");
  assert.deepEqual(child.messages.filter((message) => message.kind === "cmd").map((message) => message.command.type), ["bootstrap", "session.open"]);
  assert.equal(child.messages.find((message) => message.command?.type === "session.open").command.path, "/fixture/agent/sessions/chosen-session.jsonl");
  const recovered = events.slice(crashEventCount);
  assert.equal(recovered.find((event) => event.event.kind === "session_state").event.state.sessionId, "chosen-session");
  assert.equal(recovered[0].event.kind, "ready");
  assert.equal(child.messages.some((message) => message.command?.type === "prompt.send"), false);
  assert.ok(events.every((event, index) => event.seq === index + 1), "Every event across worker restarts must have a unique increasing sequence");
});

test("update installation locks new prompts and can be cancelled after a failed check", async (t) => {
  const { supervisor } = fixture(t);
  await boot(supervisor);
  await supervisor.prepareForUpdate();
  await assert.rejects(supervisor.request({ type: "prompt.send", text: "blocked during update" }), /安装应用更新/);
  supervisor.cancelUpdatePreparation();
  await supervisor.request({ type: "prompt.send", text: "allowed after update is cancelled" });
});

test("update installation rejects any foreground or background activity reported by the worker", async (t) => {
  const { supervisor } = fixture(t);
  nextHandler = (message, child) => {
    if (message.command.type !== "runtime.checkIdle") return false;
    queueMicrotask(() => child.emit("message", { kind: "reply", id: message.id, ok: true, data: { idle: false } }));
    return true;
  };
  await boot(supervisor);
  await assert.rejects(supervisor.prepareForUpdate(), /正在运行/);
  await supervisor.request({ type: "prompt.send", text: "allowed after busy install was rejected" });
});

test("restart initialization uses copied, up-to-date credentials and forgets removed keys", async (t) => {
  const { supervisor } = fixture(t);
  let child = await boot(supervisor);
  const credentials = { replacement: "synthetic-current" };
  supervisor.setCredentials(credentials);
  credentials.replacement = "external-mutation";
  child.kill();
  t.mock.timers.tick(200);
  child = children.at(-1);
  child.emit("spawn");
  await settle();
  assert.deepEqual(child.messages[0].apiKeys, { replacement: "synthetic-current" });
});

test("repeated short-lived ready workers exhaust the restart budget", async (t) => {
  const { supervisor, events } = fixture(t);
  let child = await boot(supervisor);
  for (const delay of [200, 500, 1000]) {
    child.kill();
    t.mock.timers.tick(delay);
    child = children.at(-1);
    child.emit("spawn");
    await settle();
  }
  child.kill();
  t.mock.timers.tick(60_000);
  assert.equal(children.length, 4);
  assert.equal(events.at(-1).event.code, "E_WORKER_CRASH");
  assert.equal(events.at(-1).event.retryable, false);
});

test("a stable recovery resets the budget for a later independent crash", async (t) => {
  const { supervisor } = fixture(t);
  let child = await boot(supervisor);
  for (const delay of [200, 500, 1000]) {
    child.kill(); t.mock.timers.tick(delay); child = children.at(-1); child.emit("spawn"); await settle();
  }
  t.mock.timers.tick(30_000);
  child.kill();
  t.mock.timers.tick(200);
  assert.equal(children.length, 5);
  children.at(-1).emit("spawn");
  await settle();
});

test("disposal cancels scheduled restarts and ignores stale worker events", async (t) => {
  const { supervisor, events } = fixture(t);
  const child = await boot(supervisor);
  child.kill();
  const before = events.length;
  child.event({ kind: "ready", pid: 999, version: "stale" });
  supervisor.dispose();
  t.mock.timers.tick(60_000);
  assert.equal(children.length, 1);
  assert.equal(events.length, before);
});

test("a worker which exits before spawn rejects waiting callers", async (t) => {
  const { supervisor } = fixture(t);
  supervisor.start();
  const waiting = supervisor.request({ type: "bootstrap" });
  const rejected = assert.rejects(waiting, /退出/);
  children[0].kill();
  await rejected;
});

test("missing foreground history falls back visibly without restarting healthy workers", async (t) => {
  const { supervisor, events } = fixture(t);
  let child = await boot(supervisor);
  await supervisor.request({ type: "session.create" });
  nextHandler = (message, worker) => {
    if (message.command.type !== "session.open") return false;
    worker.emit("message", { kind: "reply", id: message.id, ok: false, error: "会话不存在或已经删除" });
    return true;
  };
  child.kill(); t.mock.timers.tick(200); child = children.at(-1); child.emit("spawn"); await settle();
  assert.equal(child.killed, false);
  assert.ok(events.some((event) => event.event.kind === "error" && /无法恢复刚才的对话/.test(event.event.message)));
  const current = await supervisor.request({ type: "bootstrap" });
  assert.match(current.state.sessionId, /^fresh-/);
});

test("a synchronous send failure rejects and clears its timeout", async (t) => {
  const { supervisor } = fixture(t);
  const child = await boot(supervisor);
  child.postMessage = () => { throw new Error("Port closed"); };
  await assert.rejects(supervisor.request({ type: "session.list" }), /Port closed/);
  t.mock.timers.tick(30_000);
});

test("an unused empty conversation does not produce a missing-history recovery warning", async (t) => {
  const { supervisor, events } = fixture(t);
  let child = await boot(supervisor);
  child.snapshot = { ...state("unused-empty"), messages: [] };
  await supervisor.request({ type: "bootstrap" });
  child.kill(); t.mock.timers.tick(200); child = children.at(-1); child.emit("spawn"); await settle();
  assert.equal(child.messages.some((message) => message.command?.type === "session.open"), false);
  assert.equal(events.some((event) => event.event.kind === "error" && /无法恢复刚才的对话/.test(event.event.message)), false);
});

test("an accepted first prompt retains its history if the worker dies before the final snapshot", async (t) => {
  const { supervisor } = fixture(t);
  let child = await boot(supervisor);
  child.snapshot = { ...state("first-running"), messages: [] };
  await supervisor.request({ type: "bootstrap" });
  await supervisor.request({ type: "prompt.send", text: "fixture request" });
  child.kill(); t.mock.timers.tick(200); child = children.at(-1); child.emit("spawn"); await settle();
  assert.equal(child.messages.find((message) => message.command?.type === "session.open").command.path, "/fixture/agent/sessions/first-running.jsonl");
});
