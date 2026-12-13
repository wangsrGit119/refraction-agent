import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Exercise the real SDK resource loader with a local model configuration; no model requests.
const root = await mkdtemp(path.join(tmpdir(), "refraction-skills-"));
const bundle = path.resolve("out/main/skills-test-host.mjs");
let host;
let restarted;
try {
  await build({ entryPoints: ["src/worker/host.ts"], outfile: bundle, platform: "node", format: "esm", bundle: true,
    external: ["@earendil-works/pi-coding-agent"], alias: { "@shared": path.resolve("src/shared") }, logLevel: "silent" });
  const { AgentHost } = await import(pathToFileURL(bundle).href);
  const agentDir = path.join(root, "agent");
  const workspace = path.join(root, "workspace");
  const source = path.join(root, "example-skill");
  await mkdir(agentDir);
  await mkdir(source);
  await writeFile(path.join(source, "SKILL.md"), "---\nname: example-skill\ndescription: Example skill for local regression checks.\n---\nFollow the example instructions.\n");
  await mkdir(path.join(source, "scripts"));
  await writeFile(path.join(source, "scripts", "example.txt"), "supporting asset");
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: { mock: {
    baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "synthetic-test-key",
    models: [{ id: "mock-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  const options = { agentDir, workspace, apiKeys: {}, send() {} };
  host = new AgentHost(options);
  await host.init();
  assert.ok(host.session, "Use a real idle session to verify hot reload");
  assert.deepEqual((await host.handle({ type: "skill.list" })).skills, []);
  let result = await host.handle({ type: "skill.importFromPath", path: source });
  assert.equal(result.skills[0].enabled, true);
  assert.equal(await readFile(path.join(agentDir, "skills/example-skill/scripts/example.txt"), "utf8"), "supporting asset");
  const loaded = (instance) => instance.services.resourceLoader.getSkills().skills;
  assert.equal(loaded(host).find((skill) => skill.name === "example-skill")?.description, "Example skill for local regression checks.");
  assert.match(host.session._expandSkillCommand("/skill:example-skill Inspect report.txt"), /Follow the example instructions\.[\s\S]*Inspect report\.txt/);
  await assert.rejects(host.handle({ type: "skill.importFromPath", path: source }), /已经导入/);
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: false });
  assert.equal(loaded(host).some((skill) => skill.name === "example-skill"), false);
  restarted = new AgentHost({ ...options });
  await restarted.init();
  assert.equal((await restarted.handle({ type: "skill.list" })).skills[0].enabled, false);
  assert.equal(loaded(restarted).some((skill) => skill.name === "example-skill"), false);
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: true });
  assert.ok(loaded(host).some((skill) => skill.name === "example-skill"));
  const projectSkill = path.join(workspace, ".refraction-agent/skills/example-skill");
  await mkdir(projectSkill, { recursive: true });
  await writeFile(path.join(projectSkill, "SKILL.md"), "---\nname: example-skill\ndescription: Project version.\n---\nProject instructions.\n");
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: true });
  assert.equal(loaded(host).find((skill) => skill.name === "example-skill").description, "Project version.");
  result = await host.handle({ type: "skill.remove", name: "example-skill" });
  assert.equal(result.skills.length, 0);
  await access(source);
  assert.ok(loaded(host).some((skill) => skill.description === "Project version."));
  console.log("PASS global Skills: import with assets, duplicate rejection, enable/disable, live session reload, restart persistence, workspace precedence, and removal preserving original files.");
} finally {
  host?.session?.dispose();
  restarted?.session?.dispose();
  await rm(root, { recursive: true, force: true });
  await rm(bundle, { force: true });
}
