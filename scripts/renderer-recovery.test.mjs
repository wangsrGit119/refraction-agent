import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

const root = await mkdtemp(path.join(tmpdir(), "refraction-renderer-recovery-"));
const bundle = path.join(root, "store.cjs");
await build({ entryPoints: ["src/renderer/src/store.ts"], outfile: bundle,
  bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
const require = createRequire(import.meta.url);
after(async () => { delete globalThis.window; await rm(root, { recursive: true, force: true }); });

const snapshot = (id) => ({ sessionId: id, sessionPath: `/temporary/${id}.jsonl`, workspace: "/temporary/workspace",
  isStreaming: false, thinkingLevel: "off", availableThinkingLevels: ["off"], messages: [],
  usage: { input: 0, output: 0, total: 0, cost: 0, contextTokens: null, contextWindow: 32000, contextPercent: null } });
const boot = (id) => ({ workspace: "/temporary/workspace", defaultWorkspace: "/temporary/workspace",
  state: snapshot(id), sessions: [], models: [], providers: [], workspaces: [], credentials: [] });

function fixture(invoke) {
  globalThis.window = { localStorage: { getItem: () => null }, refractionAgent: { invoke } };
  delete require.cache[require.resolve(bundle)];
  const { useStore } = require(bundle);
  useStore.setState({ ready: true, session: { ...snapshot("before-crash"), isStreaming: true },
    composerText: "Keep my unsent question", view: "chat",
    streaming: { id: "partial", role: "assistant", content: "partial output", ts: 1 },
    approval: { requestId: "old", toolCallId: "old", toolName: "write", args: {}, summary: "old", risk: "medium" },
    retryNotice: "old retry", notice: "old retry", sessions: [{ path: "old", isStreaming: true }],
    tools: { running: { toolCallId: "running", toolName: "write", args: {}, status: "running", startedAt: 1 },
      completed: { toolCallId: "completed", toolName: "read", args: {}, status: "done", startedAt: 1 } } });
  let seq = 0;
  const emit = (event, sessionId = "") => useStore.getState().handleEnvelope({ seq: ++seq, sessionId, ts: Date.now(), event });
  const crash = () => emit({ kind: "error", code: "E_WORKER_CRASH", message: "Runtime disconnected, recovering", retryable: true });
  const ready = () => emit({ kind: "ready", version: "test", pid: 1 });
  return { store: useStore, emit, crash, ready };
}

async function flush() { await new Promise((resolve) => setImmediate(resolve)); }

test("crash stops obsolete execution indicators, preserves draft and blocks a new send", async () => {
  const calls = [];
  const { store, crash } = fixture(async (command) => { calls.push(command); });
  crash();
  const state = store.getState();
  assert.equal(state.ready, false);
  assert.equal(state.session.isStreaming, false);
  assert.equal(state.sessions[0].isStreaming, false);
  assert.equal(state.streaming, null);
  assert.equal(state.approval, null);
  assert.equal(state.retryNotice, null);
  assert.equal(state.tools.running.status, "error");
  assert.equal(state.tools.completed.status, "done");
  assert.equal(state.composerText, "Keep my unsent question");
  assert.equal(await state.send("Do not run while disconnected"), false);
  assert.deepEqual(calls, []);
});

test("ready after a crash restores authoritative history while keeping draft and selected page", async () => {
  let calls = 0;
  const restored = boot("restored-session");
  restored.state.messages = [
    { id: "old-tool-call", role: "assistant", timestamp: 1, content: [{ type: "toolCall", id: "unfinished", name: "write", arguments: { path: "result.txt" } }] },
    { id: "question", role: "user", timestamp: 2, content: [{ type: "text", text: "Saved user question" }] },
  ];
  const { store, crash, ready, emit } = fixture(async (command) => { assert.equal(command.type, "bootstrap"); calls++; return restored; });
  crash();
  ready();
  await flush();
  assert.equal(calls, 1);
  assert.equal(store.getState().session.sessionId, "restored-session");
  assert.equal(store.getState().messages.at(-1).content, "Saved user question");
  assert.equal(store.getState().tools.unfinished.status, "error", "A call without a result must not claim completion");
  assert.equal(store.getState().ready, true);
  assert.equal(store.getState().error, null);
  assert.match(store.getState().notice, /上次任务已中断/);
  assert.equal(store.getState().view, "chat");
  assert.equal(store.getState().composerText, "Keep my unsent question");
  emit({ kind: "session_state", state: { ...snapshot("restored-session"), isStreaming: true } }, "restored-session");
  assert.equal(store.getState().session.isStreaming, true);
  emit({ kind: "session_state", state: snapshot("background-session") }, "background-session");
  assert.equal(store.getState().session.sessionId, "restored-session");
});

test("a delayed bootstrap from the previous generation cannot replace a newer recovery", async () => {
  let resolveFirst;
  let calls = 0;
  const { store, crash, ready } = fixture(async () => {
    calls++;
    if (calls === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    return boot("newest-session");
  });
  crash(); ready();
  crash(); ready();
  await flush();
  resolveFirst(boot("obsolete-session"));
  await flush();
  assert.equal(store.getState().session.sessionId, "newest-session");
  assert.equal(store.getState().ready, true);
  assert.equal(store.getState().error, null);
});

test("failed recovery stays visible and another ready event can retry it", async () => {
  let calls = 0;
  const { store, crash, ready } = fixture(async () => {
    if (++calls === 1) throw new Error("Temporary bootstrap failure");
    return boot("retry-session");
  });
  crash(); ready();
  await flush();
  assert.equal(store.getState().ready, false);
  assert.match(store.getState().error, /Temporary bootstrap failure/);
  ready();
  await flush();
  assert.equal(store.getState().ready, true);
  assert.equal(store.getState().session.sessionId, "retry-session");
});
