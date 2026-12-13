import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { debugUrl, requestDebugOptions, installRequestDebugLogging } from "../src/worker/request-debug.ts";
import { RequestLogFile } from "../src/worker/request-log-file.ts";

const model = { provider: "mock", id: "mock-1", api: "openai-responses", baseUrl: "https://example.test/v1" };

test("logs HTTP attempts without exposing credentials/content or consuming the response", async () => {
  const entries = [];
  const response = new Response("private streamed response", { headers: { "content-type": "text/event-stream" } });
  const request = new Request("https://example.test/v1/responses?api_key=synthetic-secret", {
    method: "POST", headers: { authorization: "Bearer synthetic-auth" }, body: "private request content",
  });
  let payloadCalled = false;
  const options = requestDebugOptions(model, {
    onPayload: (payload) => { payloadCalled = true; return { ...payload, max_output_tokens: 100 }; },
    fetch: async (input, init) => {
      assert.equal(input, request);
      assert.equal(init?.signal, controller.signal);
      return response;
    },
  }, (entry) => entries.push(entry));
  const controller = new AbortController();
  const payload = { input: [{ content: "private message" }], tools: [{ name: "write" }], api_key: "synthetic-body-key" };
  const replacement = await options.onPayload(payload, model);
  assert.equal(payloadCalled, true);
  assert.equal(replacement.max_output_tokens, 100);
  assert.equal(await options.fetch(request, { signal: controller.signal }), response);
  assert.equal(response.bodyUsed, false);
  assert.equal(request.bodyUsed, false);
  assert.deepEqual(entries.map((entry) => entry.phase), ["prepare", "payload", "send", "response"]);
  assert.equal(entries[1].messages, 1);
  assert.equal(entries[1].tools, 1);
  assert.equal(entries[2].method, "POST");
  assert.equal(entries[3].status, 200);
  assert.equal(new Set(entries.map((entry) => entry.id)).size, 1);
  assert.doesNotMatch(JSON.stringify(entries), /synthetic-secret|synthetic-auth|private|synthetic-body-key/);
  assert.equal(await response.text(), "private streamed response");
});

test("preserves HTTP failures and network errors, with attempt correlation", async () => {
  const entries = [];
  const failure = new TypeError("secret query must not be logged", { cause: { code: "ECONNREFUSED" } });
  let calls = 0;
  const options = requestDebugOptions(model, {
    fetch: async () => {
      if (++calls === 1) return new Response("private failure", { status: 401 });
      throw failure;
    },
  }, (entry) => entries.push(entry));
  assert.equal((await options.fetch(model.baseUrl)).status, 401);
  await assert.rejects(options.fetch(model.baseUrl), (error) => error === failure);
  assert.equal(entries.find((entry) => entry.phase === "response").ok, false);
  const error = entries.find((entry) => entry.phase === "error");
  assert.equal(error.attempt, 2);
  assert.equal(error.code, "ECONNREFUSED");
  assert.doesNotMatch(JSON.stringify(entries), /secret query|private failure/);
});

test("sanitizes URLs and leaves the runtime untouched when logging is disabled", () => {
  const url = debugUrl("https://synthetic-user:synthetic-pass@example.test/v1?token=synthetic-token#synthetic-fragment");
  assert.doesNotMatch(url, /synthetic-/);
  assert.equal(debugUrl("invalid synthetic-secret"), "[invalid URL]");
  const previous = process.env.REFRACTION_AGENT_DEBUG_REQUESTS;
  delete process.env.REFRACTION_AGENT_DEBUG_REQUESTS;
  try {
    const streamSimple = () => {};
    const runtime = { streamSimple };
    installRequestDebugLogging(runtime);
    assert.equal(runtime.streamSimple, streamSimple);
  } finally {
    if (previous === undefined) delete process.env.REFRACTION_AGENT_DEBUG_REQUESTS;
    else process.env.REFRACTION_AGENT_DEBUG_REQUESTS = previous;
  }
});

test("a failing log sink cannot break a request", async () => {
  const response = new Response("ok");
  const options = requestDebugOptions(model, { fetch: async () => response }, () => { throw new Error("sink failed"); });
  assert.equal(await options.fetch(model.baseUrl), response);
});

test("the runtime checks the settings switch for every new request", () => {
  let enabled = false;
  const entries = [];
  const calls = [];
  const result = {};
  const runtime = { streamSimple: (_model, _context, options) => { calls.push(options); return result; } };
  installRequestDebugLogging(runtime, { enabled: () => enabled, write: (entry) => entries.push(entry) });
  const original = { reasoning: "medium" };
  assert.equal(runtime.streamSimple(model, {}, original), result);
  assert.equal(calls.at(-1), original);
  assert.equal(entries.length, 0);
  enabled = true;
  runtime.streamSimple(model, {}, original);
  assert.equal(typeof calls.at(-1).fetch, "function");
  assert.equal(entries.at(-1).phase, "prepare");
  enabled = false;
  runtime.streamSimple(model, {}, original);
  assert.equal(calls.at(-1), original);
  assert.equal(entries.length, 1);
});

test("writes JSONL, rotates old files, restores recent entries and clears all rotations", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "refraction-agent-request-log-"));
  const errors = [];
  const log = new RequestLogFile(root, (error) => errors.push(error), 220);
  try {
    const entries = Array.from({ length: 8 }, (_, index) => ({ ts: new Date(index).toISOString(), id: `request-${index}`, phase: "send", url: `https://example.test/${index}` }));
    for (const entry of entries) log.append(entry);
    await log.flush();
    const rotated = await readFile(`${log.file}.1`, "utf8");
    assert.ok(rotated.length > 0);
    const recent = await log.recent(5);
    assert.deepEqual(recent.map((entry) => entry.id), entries.slice(-5).map((entry) => entry.id));
    await log.clear();
    assert.equal(await readFile(log.file, "utf8"), "");
    assert.equal((await log.recent(5)).length, 0);
    assert.ok(errors.every((error) => error === undefined));
  } finally { await rm(root, { recursive: true, force: true }); }
});
