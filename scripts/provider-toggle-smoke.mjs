import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Exercises provider enable/disable against the real host: persistence, model filtering,
// session fallback, and model.set rejection. No network requests are made.
const root = await mkdtemp(path.join(tmpdir(), "refraction-provider-toggle-"));
const bundle = path.resolve("out/main/provider-toggle-test-host.mjs");
let host;
let restarted;
try {
  await build({
    entryPoints: ["src/worker/host.ts"],
    outfile: bundle,
    platform: "node",
    format: "esm",
    bundle: true,
    external: ["@earendil-works/pi-coding-agent"],
    alias: { "@shared": path.resolve("src/shared") },
    logLevel: "silent",
  });
  const { AgentHost } = await import(pathToFileURL(bundle).href);
  const agentDir = path.join(root, "agent");
  const workspace = path.join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(workspace);
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: {
    "mock-a": {
      name: "Mock A", baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "synthetic-test-key",
      models: [{ id: "mock-a-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    },
    "mock-b": {
      name: "Mock B", baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "synthetic-test-key",
      models: [{ id: "mock-b-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    },
  } }));
  const options = { agentDir, workspace, apiKeys: {}, builtinSkillsDir: path.resolve("resources/builtin-skills"), send() {} };
  host = new AgentHost(options);
  await host.init();
  assert.ok(host.session, "A real session should open with synthetic credentials");

  const initial = await host.handle({ type: "provider.list" });
  const customIds = initial.filter((p) => p.custom).map((p) => p.id);
  assert.deepEqual(customIds, ["mock-a", "mock-b"], "Both custom providers are listed");
  assert.ok(initial.filter((p) => p.custom).every((p) => p.enabled === true), "Providers are enabled by default");
  assert.equal((await host.handle({ type: "model.list" })).length, 2, "Both providers' models are selectable initially");

  await host.handle({ type: "model.set", provider: "mock-a", id: "mock-a-1" });
  assert.equal(host.session.model.provider, "mock-a");

  const afterDisable = await host.handle({ type: "provider.toggle", id: "mock-a", enabled: false });
  assert.equal(afterDisable.find((p) => p.id === "mock-a").enabled, false, "provider.toggle returns the updated list");
  assert.equal(afterDisable.find((p) => p.id === "mock-a").available, true, "Disabling must not claim the key is invalid");
  const modelsAfterDisable = await host.handle({ type: "model.list" });
  assert.deepEqual(modelsAfterDisable.map((m) => m.provider), ["mock-b"], "Disabled provider models disappear from model.list");
  assert.equal(host.session.model.provider, "mock-b", "The active session falls back to another enabled provider");
  await assert.rejects(host.handle({ type: "model.set", provider: "mock-a", id: "mock-a-1" }), /渠道已禁用/);

  const state = JSON.parse(await readFile(path.join(agentDir, "provider-state.json"), "utf8"));
  assert.deepEqual(state, { disabled: ["mock-a"] });
  const modelsConfig = JSON.parse(await readFile(path.join(agentDir, "models.json"), "utf8"));
  assert.ok(modelsConfig.providers["mock-a"], "Disabling keeps the provider configuration in models.json");

  restarted = new AgentHost({ ...options });
  await restarted.init();
  assert.equal((await restarted.handle({ type: "provider.list" })).find((p) => p.id === "mock-a").enabled, false, "Disabled state persists across restarts");
  assert.deepEqual((await restarted.handle({ type: "model.list" })).map((m) => m.provider), ["mock-b"]);

  const afterEnable = await host.handle({ type: "provider.toggle", id: "mock-a", enabled: true });
  assert.equal(afterEnable.find((p) => p.id === "mock-a").enabled, true);
  assert.equal((await host.handle({ type: "model.list" })).length, 2, "Re-enabling restores the models");
  await host.handle({ type: "model.set", provider: "mock-a", id: "mock-a-1" });
  assert.equal(host.session.model.provider, "mock-a");
  assert.deepEqual(JSON.parse(await readFile(path.join(agentDir, "provider-state.json"), "utf8")), { disabled: [] });

  await assert.rejects(host.handle({ type: "provider.toggle", id: "missing", enabled: false }), /没有这个渠道/);

  // Disabling the only remaining provider must not crash session handling.
  await host.handle({ type: "provider.toggle", id: "mock-a", enabled: false });
  await host.handle({ type: "provider.toggle", id: "mock-b", enabled: false });
  assert.deepEqual(await host.handle({ type: "model.list" }), [], "No selectable models remain when every provider is disabled");

  console.log("PASS Providers: enable/disable toggle, persistence, model filtering, session fallback, model.set rejection, and re-enable.");
} finally {
  host?.session?.dispose();
  restarted?.session?.dispose();
  await rm(root, { recursive: true, force: true });
  await rm(bundle, { force: true });
}
