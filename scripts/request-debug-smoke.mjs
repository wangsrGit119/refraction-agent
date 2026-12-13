import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = await mkdtemp(path.join(tmpdir(), "refraction-agent-debug-ui-"));
const agentDir = path.join(root, "pi");
const workspace = path.join(root, "workspace");
await mkdir(agentDir);
await mkdir(workspace);
const server = createServer(async (req, res) => {
  for await (const _chunk of req) { /* drain request */ }
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const [delta, finish] of [[{ role: "assistant", content: "ok" }, null], [{}, "stop"]]) {
    res.write(`data: ${JSON.stringify({ id: "debug-smoke", object: "chat.completion.chunk", model: "mock-1", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  }
  res.end("data: [DONE]\n\n");
});

let child;
let replies = new Map();
let events = [];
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
async function start() {
  events = [];
  replies = new Map();
  const env = { ...process.env };
  delete env.REFRACTION_AGENT_DEBUG_REQUESTS;
  child = fork(path.resolve("out/main/worker.js"), [], { env, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  child.on("message", (msg) => {
    if (msg.kind === "reply") replies.get(msg.id)?.(msg);
    if (msg.kind === "event") events.push(msg.envelope.event);
  });
  child.send({ kind: "init", agentDir, workspace, apiKeys: {} });
  await waitFor(() => events.some((event) => event.kind === "sessions_changed"));
}
async function prompt() {
  const begin = events.length;
  await request({ type: "prompt.send", text: "hello" });
  await waitFor(() => events.slice(begin).some((event) => event.kind === "agent" && event.payload.type === "agent_settled"));
}

try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: { mock: {
    baseUrl: `http://127.0.0.1:${port}/v1`, api: "openai-completions", apiKey: "synthetic-test-key",
    models: [{ id: "mock-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  await start();
  assert.equal((await request({ type: "debug.get" })).enabled, false);
  await request({ type: "debug.set", enabled: true });
  await prompt();
  const state = await request({ type: "debug.get" });
  assert.ok(state.entries.some((entry) => entry.phase === "send"));
  assert.ok(state.entries.some((entry) => entry.phase === "response" && entry.status === 200));
  assert.ok(events.some((event) => event.kind === "request_debug" && event.state.entries.length > 0));
  assert.doesNotMatch(JSON.stringify(state), /synthetic-test-key/);
  assert.ok(state.logFile.endsWith(path.join("logs", "requests.jsonl")));
  const logContents = await readFile(state.logFile, "utf8");
  assert.match(logContents, /"phase":"send"/);
  assert.doesNotMatch(logContents, /synthetic-test-key/);
  assert.ok((await stat(state.logFile)).mode & 0o400);
  assert.deepEqual((await request({ type: "bootstrap" })).requestDebug, state);
  await request({ type: "debug.set", enabled: true });
  child.kill();
  await once(child, "exit");
  await start();
  const restored = await request({ type: "debug.get" });
  assert.equal(restored.enabled, true);
  assert.ok(restored.entries.some((entry) => entry.phase === "send"));
  await request({ type: "debug.clear" });
  assert.equal((await request({ type: "debug.get" })).entries.length, 0);
  assert.equal(await readFile(state.logFile, "utf8"), "");
  await request({ type: "debug.set", enabled: false });
  await prompt();
  assert.equal((await request({ type: "debug.get" })).entries.length, 0);
  await request({ type: "debug.set", enabled: true });
  child.kill();
  await once(child, "exit");
  await start();
  const restarted = await request({ type: "debug.get" });
  assert.equal(restarted.enabled, true);
  assert.equal(restarted.entries.length, 0);
  console.log("PASS UI command/event chain: live logs, bootstrap, clear, disable, credential omission and saved switch after restart.");
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill();
    await once(child, "exit");
  }
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
