import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";

// Capture real SDK requests using isolated data and a local deterministic model.
const root = await mkdtemp(path.join(tmpdir(), "refraction-memory-smoke-"));
const bundle = path.resolve("out/main/memory-smoke-host-" + process.pid + ".mjs");
const agentDir = path.join(root, "agent");
const workspaceA = path.join(root, "workspace-a");
const workspaceB = path.join(root, "workspace-b");
const requests = [];
const events = [];
let host;
let held;
let reloads = 0;
let sequence = 0;
const chunk = (delta, finish = null) => ({ id: "memory-smoke", object: "chat.completion.chunk", model: "mock-1", choices: [{ index: 0, delta, finish_reason: finish }] });
const send = (response, delta, finish) => response.write(`data: ${JSON.stringify(chunk(delta, finish))}\n\n`);
const finish = (response) => { send(response, {}, "stop"); response.end("data: [DONE]\n\n"); };
const server = createServer(async (request, response) => {
  let raw = "";
  for await (const part of request) raw += part;
  const body = JSON.parse(raw);
  requests.push(body);
  const lastUser = [...body.messages].reverse().find((message) => message.role === "user");
  const text = typeof lastUser?.content === "string" ? lastUser.content : JSON.stringify(lastUser?.content);
  response.writeHead(200, { "content-type": "text/event-stream" });
  send(response, { role: "assistant" });
  if (text.includes("update-memory") && !body.messages.some((message) => message.role === "tool")) {
    send(response, { tool_calls: [
      { index: 0, id: "global-memory-update", type: "function", function: { name: "memory", arguments: JSON.stringify({ scope: "global", action: "update", key: "global-rule", content: "shared-after" }) } },
      { index: 1, id: "workspace-memory-update", type: "function", function: { name: "memory", arguments: JSON.stringify({ scope: "workspace", action: "update", key: "workspace-rule", content: "only-a-after" }) } },
    ] });
    send(response, {}, "tool_calls");
    response.end("data: [DONE]\n\n");
  } else if (text.includes("background") && !held) {
    send(response, { content: "Working in B" });
    held = response;
  } else {
    send(response, { content: "done" });
    finish(response);
  }
});

async function waitFor(predicate) {
  for (let index = 0; index < 400; index++) { if (predicate()) return; await delay(25); }
  throw new Error("Timed out waiting for memory regression");
}
async function runPrompt(text) {
  const start = events.length;
  await host.handle({ type: "prompt.send", text });
  await waitFor(() => events.slice(start).some((envelope) => envelope.event.kind === "agent" && envelope.event.payload.type === "agent_settled"));
}
const systemText = (request) => JSON.stringify(request.messages.filter((message) => message.role === "system" || message.role === "developer"));
const promptRequest = (text, from = 0) => requests.slice(from).find((request) => request.messages.some((message) => {
  if (message.role !== "user") return false;
  const content = typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content.filter((part) => typeof part?.text === "string").map((part) => part.text).join("\n")
      : "";
  return content === text;
}));
function trackReloads(session) {
  const original = session.reload.bind(session);
  session.reload = (...args) => { reloads++; return original(...args); };
}

try {
  await mkdir(agentDir);
  await mkdir(path.join(root, "memory"));
  for (const [workspace, value] of [[workspaceA, "only-a-before"], [workspaceB, "only-b"]]) {
    await mkdir(path.join(workspace, ".refraction-agent/skills"), { recursive: true });
    await writeFile(path.join(workspace, ".refraction-agent/MEMORY.md"), `- [workspace-rule] ${value}\n`);
  }
  await writeFile(path.join(root, "memory/MEMORY.md"), "- [global-rule] shared-before\n");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: { mock: {
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`, api: "openai-completions", apiKey: "synthetic-test-key",
    models: [{ id: "mock-1", input: ["text"], contextWindow: 32000, maxTokens: 4096, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  await build({ entryPoints: ["src/worker/host.ts"], outfile: bundle, bundle: true, platform: "node", format: "esm",
    external: ["@earendil-works/pi-coding-agent"], alias: { "@shared": path.resolve("src/shared") }, logLevel: "silent" });
  const { AgentHost } = await import(pathToFileURL(bundle).href);
  host = new AgentHost({ agentDir, workspace: workspaceA, apiKeys: {}, send(message) {
    if (message.kind !== "event") return;
    events.push(message.envelope);
    if (message.envelope.event.kind === "approval_request") queueMicrotask(() => host.resolveApproval(message.envelope.event.requestId, "allow_once"));
  } });
  await host.init();
  trackReloads(host.session);
  await runPrompt("check-a");
  const pathA = (await host.handle({ type: "bootstrap" })).state.sessionPath;
  assert.match(systemText(promptRequest("check-a")), /shared-before/);
  assert.match(systemText(promptRequest("check-a")), /only-a-before/);

  await host.handle({ type: "workspace.switch", path: workspaceB });
  const sessionB = host.session;
  trackReloads(sessionB);
  await host.handle({ type: "prompt.send", text: "background" });
  await waitFor(() => !!held);
  const pathB = (await host.handle({ type: "bootstrap" })).state.sessionPath;
  await host.handle({ type: "session.open", path: pathA });
  assert.equal(sessionB.isStreaming, true);
  const updateStart = requests.length;
  await runPrompt("update-memory");
  assert.equal(sessionB.isStreaming, true, "Updating shared memory must not stop a background session");
  assert.equal(reloads, 0, "Memory changes must never reload an active SDK session");
  const continuation = requests.slice(updateStart).find((request) => request.messages.some((message) => message.role === "tool"));
  assert.ok(continuation, "The model must continue after memory tools finish");
  assert.match(systemText(continuation), /shared-after/, JSON.stringify(continuation.messages.filter((message) => message.role === "tool")));
  assert.match(systemText(continuation), /only-a-after/);
  assert.doesNotMatch(systemText(continuation), /shared-before|only-a-before/);
  assert.match(await readFile(path.join(root, "memory/MEMORY.md"), "utf8"), /shared-after/);

  await host.handle({ type: "session.open", path: pathB });
  assert.equal(host.session, sessionB, "Resume the pre-existing background session without rebuilding it");
  finish(held);
  await waitFor(() => sessionB.isIdle);
  await runPrompt("check-b");
  assert.match(systemText(promptRequest("check-b")), /shared-after/);
  assert.match(systemText(promptRequest("check-b")), /only-b/);
  assert.doesNotMatch(systemText(promptRequest("check-b")), /shared-before|only-a-after|only-a-before/);
  assert.equal(reloads, 0);

  // A linked metadata directory must be rejected before initialization follows it.
  const unsafeWorkspace = path.join(root, "unsafe-workspace");
  const outside = path.join(root, "outside");
  await mkdir(unsafeWorkspace);
  await mkdir(outside);
  await symlink(outside, path.join(unsafeWorkspace, ".refraction-agent"), "dir");
  await assert.rejects(host.handle({ type: "workspace.switch", path: unsafeWorkspace }), /符号链接/);
  assert.deepEqual(await readdir(outside), [], "Rejected workspace switches must leave external directories untouched");
  assert.equal(host.session, sessionB, "Rejecting an unsafe workspace must keep the current chat active");
  assert.equal(host.opts.workspace, workspaceB, "Rejecting an unsafe workspace must preserve the current workspace");
  await runPrompt("check-b-after-rejection");
  assert.match(systemText(promptRequest("check-b-after-rejection")), /only-b/);
  console.log("PASS memory: parallel sessions retain global/workspace boundaries, active runs continue after memory writes, requests use fresh memory, and rejected symlink workspace switches preserve the active chat.");
} finally {
  for (const session of new Set([host?.session, ...[...(host?.suspendedSessions?.values() ?? [])].map((context) => context.session)])) {
    if (session) { await session.abort(); session.dispose(); }
  }
  if (host?.flushTimer) clearTimeout(host.flushTimer);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
  await rm(bundle, { force: true });
}
