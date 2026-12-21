import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Every file and conversation used here belongs to an isolated temporary agent.
const root = await mkdtemp(path.join(tmpdir(), "refraction-agent-session-delete-"));
const agentDir = path.join(root, "pi");
const workspace = path.join(root, "workspace");
await mkdir(agentDir);
await mkdir(workspace);
function legacyMemoryPath(dir) {
  let hash = 0;
  for (let i = 0; i < dir.length; i++) hash = (Math.imul(31, hash) + dir.charCodeAt(i)) | 0;
  return path.join(agentDir, "..", "memory", `ws-${Math.abs(hash).toString(36)}`, "MEMORY.md");
}
const legacyMemory = legacyMemoryPath(workspace);
await mkdir(path.dirname(legacyMemory), { recursive: true });
await writeFile(legacyMemory, "- [legacy-project-rule] Keep existing workspace memory\n");
let holdNext = false;
let heldResponse;
function finishResponse(res) {
  res.write(`data: ${JSON.stringify({ id: "delete-smoke", object: "chat.completion.chunk", model: "mock-1", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
  res.end("data: [DONE]\n\n");
}
const server = createServer(async (req, res) => {
  for await (const _chunk of req) { /* drain request */ }
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ id: "delete-smoke", object: "chat.completion.chunk", model: "mock-1", choices: [{ index: 0, delta: { role: "assistant", content: "ok" }, finish_reason: null }] })}\n\n`);
  if (holdNext) { holdNext = false; heldResponse = res; }
  else finishResponse(res);
});

let child;
const replies = new Map();
const events = [];
let seq = 0;
function request(command) {
  return new Promise((resolve, reject) => {
    const id = `req-${++seq}`;
    const timer = setTimeout(() => { replies.delete(id); reject(new Error(`Timeout: ${command.type}`)); }, 10000);
    replies.set(id, (reply) => {
      clearTimeout(timer);
      replies.delete(id);
      reply.ok ? resolve(reply.data) : reject(new Error(reply.error));
    });
    child.send({ kind: "cmd", id, command });
  });
}
async function waitFor(predicate) {
  for (let i = 0; i < 400; i++) {
    if (predicate()) return;
    await delay(25);
  }
  throw new Error("Timed out waiting for worker events");
}
const settledSince = (start) => events.slice(start).some((event) => event.kind === "agent" && event.payload.type === "agent_settled");
function startWorker() {
  const env = { ...process.env };
  delete env.REFRACTION_AGENT_DEBUG_REQUESTS;
  const worker = fork(path.resolve("out/main/worker.js"), [], { env, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  worker.on("message", (msg) => {
    if (msg.kind === "reply") replies.get(msg.id)?.(msg);
    if (msg.kind === "event") events.push(msg.envelope.event);
  });
  worker.on("exit", (code) => { if (code !== 0) console.error(`[worker] exited with code ${code}`); });
  worker.send({ kind: "init", agentDir, workspace, apiKeys: {} });
  return worker;
}
async function prompt() {
  const start = events.length;
  await request({ type: "prompt.send", text: "hello" });
  await waitFor(() => settledSince(start));
  return (await request({ type: "bootstrap" })).state;
}

try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: { mock: {
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`, api: "openai-completions", apiKey: "synthetic-test-key",
    models: [{ id: "mock-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  child = startWorker();
  await waitFor(() => events.some((event) => event.kind === "sessions_changed"));
  const freshStartup = (await request({ type: "bootstrap" })).state;
  assert.ok(freshStartup.sessionId, "A fresh startup should open a new conversation");
  assert.equal(freshStartup.messages.length, 0, "A fresh startup should show an empty conversation");
  const workspaceMemoryFile = path.join(workspace, ".refraction-agent", "MEMORY.md");
  assert.match(await readFile(workspaceMemoryFile, "utf8"), /legacy-project-rule/, "Existing workspace memory should migrate into the project directory");

  const first = await prompt();
  await request({ type: "session.create" });
  const second = await prompt();
  assert.equal((await request({ type: "session.list" })).length, 2);

  const inactive = await request({ type: "session.delete", path: first.sessionPath });
  assert.equal(inactive.active, false);
  assert.equal(inactive.state.sessionId, second.sessionId);
  await assert.rejects(access(first.sessionPath));
  assert.deepEqual((await request({ type: "session.list" })).map((item) => item.path), [second.sessionPath]);
  await waitFor(() => events.some((event) => event.kind === "sessions_changed" && event.sessions.length === 1 && event.sessions[0].path === second.sessionPath));

  const outside = path.join(root, "keep.jsonl");
  await writeFile(outside, "keep");
  await assert.rejects(request({ type: "session.delete", path: outside }), /只能删除/);
  assert.equal(await readFile(outside, "utf8"), "keep");
  await assert.rejects(request({ type: "session.delete", path: first.sessionPath }), /会话不存在/);

  holdNext = true;
  const streamingStart = events.length;
  await request({ type: "prompt.send", text: "hold this response" });
  await waitFor(() => !!heldResponse);
  assert.deepEqual(await request({ type: "runtime.checkIdle" }), { idle: false }, "The Worker must block updates while a foreground response is active");
  await assert.rejects(request({ type: "session.delete", path: second.sessionPath }), /请结束或停止/);
  await access(second.sessionPath);
  finishResponse(heldResponse);
  await waitFor(() => settledSince(streamingStart));
  assert.deepEqual(await request({ type: "runtime.checkIdle" }), { idle: true }, "The Worker may permit updates after the response settles");

  const active = await request({ type: "session.delete", path: second.sessionPath });
  assert.equal(active.active, true);
  assert.ok(active.state.sessionId);
  assert.notEqual(active.state.sessionId, second.sessionId);
  assert.equal(active.state.isStreaming, false);
  assert.equal(active.state.usage.total, 0);
  await assert.rejects(access(second.sessionPath));
  assert.deepEqual(await request({ type: "session.list" }), []);
  const third = await prompt();
  assert.notEqual(third.sessionPath, second.sessionPath);
  await assert.rejects(access(second.sessionPath));

  const otherWorkspace = path.join(root, "other-workspace");
  await mkdir(otherWorkspace);
  const otherDraft = await request({ type: "session.create", workspace: otherWorkspace });
  assert.equal(otherDraft.workspace, otherWorkspace);
  assert.equal(otherDraft.messages.length, 0);
  const otherState = await prompt();
  assert.equal(otherState.workspace, otherWorkspace);

  const blankDefault = await request({ type: "session.create", workspace });
  assert.equal(blankDefault.workspace, workspace);
  assert.equal(blankDefault.messages.length, 0);
  const switched = await request({ type: "workspace.switch", path: otherWorkspace });
  assert.equal(switched.workspace, otherWorkspace);
  assert.equal(switched.isStreaming, false);
  assert.equal(switched.messages.length, 0, "Switching workspace from a new chat must preserve the blank conversation");
  assert.notEqual(switched.sessionPath, otherState.sessionPath, "Switching workspace must not silently reopen an existing conversation");
  assert.ok((await request({ type: "session.list" })).some((item) => item.path === otherState.sessionPath), "Existing conversations remain available in the workspace list");
  await access(path.join(otherWorkspace, ".refraction-agent"));
  const restoredOther = await request({ type: "session.open", path: otherState.sessionPath });
  assert.equal(restoredOther.workspace, otherWorkspace);
  assert.ok(restoredOther.messages.length >= 2, "An existing conversation remains explicitly reopenable");
  const inOther = (await request({ type: "session.list" })).find((item) => item.path === otherState.sessionPath);
  assert.equal(inOther.cwd, otherWorkspace);
  assert.ok((await request({ type: "session.list" })).some((item) => item.path === third.sessionPath && item.cwd === workspace));
  const restoredWorkspace = await request({ type: "session.open", path: third.sessionPath });
  assert.equal(restoredWorkspace.workspace, workspace);
  assert.equal(restoredWorkspace.sessionPath, third.sessionPath);
  assert.ok(restoredWorkspace.messages.length >= 2);
  const defaultSession = await request({ type: "session.create", workspace });
  assert.equal(defaultSession.workspace, workspace);
  assert.notEqual(defaultSession.sessionId, restoredWorkspace.sessionId);

  const remembered = await prompt();
  child.kill();
  await once(child, "exit");
  events.length = 0;
  child = startWorker();
  await waitFor(() => events.some((event) => event.kind === "sessions_changed"));
  const startupState = (await request({ type: "bootstrap" })).state;
  assert.equal(startupState.sessionPath, remembered.sessionPath, "Startup should restore the most recently used conversation");
  assert.ok(startupState.messages.length >= 2, "Startup should restore the conversation transcript");

  await request({ type: "session.delete", path: remembered.sessionPath });
  await request({ type: "provider.remove", id: "mock" });
  await request({ type: "session.delete", path: third.sessionPath });
  const readOnly = await request({ type: "session.open", path: otherState.sessionPath });
  assert.equal(readOnly.workspace, otherWorkspace);
  assert.ok(readOnly.messages.length >= 2);
  await request({ type: "session.delete", path: otherState.sessionPath });
  assert.deepEqual(await request({ type: "session.list" }), []);
  console.log("PASS session deletion: inactive/active sessions, fresh session persists, busy rejection, invalid/outside paths, list events, no-credential history cleanup, workspace switching, session restoration and explicit workspace creation.");
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill();
    await once(child, "exit");
  }
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
