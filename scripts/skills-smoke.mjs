import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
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
  await writeFile(path.join(agentDir, "skill-preferences.json"), JSON.stringify({ enabled: ["frontend-design", "personal-library", "verification-before-completion"] }));
  await writeFile(path.join(agentDir, "models.json"), JSON.stringify({ providers: { mock: {
    baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "synthetic-test-key",
    models: [{ id: "mock-1", input: ["text"], contextWindow: 32000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  const builtinSkillsDir = path.resolve("resources/builtin-skills");
  const packageConfig = JSON.parse(await readFile("package.json", "utf8"));
  assert.ok(packageConfig.build.extraResources.some((resource) => resource.from === "resources/builtin-skills" && resource.to === "builtin-skills"), "Packaged apps must ship the offline built-in Skills directory");
  const referenceSnapshot = await readFile(path.join(builtinSkillsDir, "web-design-guidelines/references/command.md"));
  assert.equal(createHash("sha256").update(referenceSnapshot).digest("hex"), "d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234");
  await access(path.join(builtinSkillsDir, "frontend-design/LICENSE.txt"));
  await access(path.join(builtinSkillsDir, "web-design-guidelines/LICENSE"));
  await access(path.join(builtinSkillsDir, "verification-before-completion/LICENSE"));
  await access(path.join(builtinSkillsDir, "personal-library/SKILL.md"));
  const options = { agentDir, workspace, apiKeys: {}, builtinSkillsDir, send() {} };
  host = new AgentHost(options);
  await host.init();
  assert.ok(host.session, "Use a real idle session to verify hot reload");
  let listed = (await host.handle({ type: "skill.list" })).skills;
  assert.deepEqual(listed.map((skill) => skill.name), ["frontend-design", "personal-library", "verification-before-completion", "web-design-guidelines"]);
  assert.ok(listed.every((skill) => skill.source === "builtin"), "Bundled Skills must be visible in the Skills page");
  assert.equal(listed.find((skill) => skill.name === "personal-library").enabled, true, "The library Skill can be enabled in the current Skills configuration");
  assert.equal(listed.find((skill) => skill.name === "frontend-design").enabled, true, "Existing enabled Skill preferences must be preserved");
  assert.equal(listed.find((skill) => skill.name === "web-design-guidelines").enabled, false, "Existing disabled Skill preferences must be preserved");
  const guidelinePath = listed.find((skill) => skill.name === "web-design-guidelines").path;
  assert.match(await readFile(path.join(path.dirname(guidelinePath), "references/command.md"), "utf8"), /Web Interface Guidelines/);
  assert.match(host.session._expandSkillCommand("/skill:frontend-design"), /For Refraction Agent, default to a restrained black, white, and gray palette/);
  const skillSettings = JSON.parse(await readFile(path.join(agentDir, "skill-preferences.json"), "utf8"));
  assert.deepEqual(Object.keys(skillSettings), ["enabled"], "Skills preferences use the current direct configuration format");
  await assert.rejects(host.handle({ type: "skill.remove", name: "frontend-design" }), /内置 Skill 不能删除/);
  const nameCollision = path.join(root, "frontend-design-import");
  await mkdir(nameCollision);
  await writeFile(path.join(nameCollision, "SKILL.md"), "---\nname: frontend-design\ndescription: Duplicate name.\n---\nDuplicate.\n");
  await assert.rejects(host.handle({ type: "skill.importFromPath", path: nameCollision }), /是内置 Skill/);
  let result = await host.handle({ type: "skill.importFromPath", path: source });
  assert.equal(result.skills.find((skill) => skill.name === "example-skill").enabled, true);
  assert.equal(await readFile(path.join(agentDir, "skills/example-skill/scripts/example.txt"), "utf8"), "supporting asset");
  const loaded = (instance) => instance.services.resourceLoader.getSkills().skills;
  assert.equal(loaded(host).find((skill) => skill.name === "example-skill")?.description, "Example skill for local regression checks.");
  assert.match(host.session._expandSkillCommand("/skill:example-skill Inspect report.txt"), /Follow the example instructions\.[\s\S]*Inspect report\.txt/);
  await assert.rejects(host.handle({ type: "skill.importFromPath", path: source }), /已经导入/);
  await host.handle({ type: "skill.setEnabled", name: "web-design-guidelines", enabled: false });
  assert.equal(loaded(host).some((skill) => skill.name === "web-design-guidelines"), false);
  listed = (await host.handle({ type: "skill.list" })).skills;
  assert.equal(listed.find((skill) => skill.name === "web-design-guidelines").enabled, false);
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: false });
  assert.equal(loaded(host).some((skill) => skill.name === "example-skill"), false);
  restarted = new AgentHost({ ...options });
  await restarted.init();
  listed = (await restarted.handle({ type: "skill.list" })).skills;
  assert.equal(listed.find((skill) => skill.name === "example-skill").enabled, false);
  assert.equal(listed.find((skill) => skill.name === "web-design-guidelines").enabled, false, "Built-in Skill state must persist after restart");
  assert.equal(listed.find((skill) => skill.name === "personal-library").enabled, true, "The library Skill preference must persist after restart");
  assert.equal(loaded(restarted).some((skill) => skill.name === "example-skill"), false);
  assert.equal(loaded(restarted).some((skill) => skill.name === "web-design-guidelines"), false);
  await host.handle({ type: "skill.setEnabled", name: "web-design-guidelines", enabled: true });
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: true });
  assert.ok(loaded(host).some((skill) => skill.name === "example-skill"));
  const projectSkill = path.join(workspace, ".refraction-agent/skills/example-skill");
  await mkdir(projectSkill, { recursive: true });
  await writeFile(path.join(projectSkill, "SKILL.md"), "---\nname: example-skill\ndescription: Project version.\n---\nProject instructions.\n");
  await host.handle({ type: "skill.setEnabled", name: "example-skill", enabled: true });
  assert.equal(loaded(host).find((skill) => skill.name === "example-skill").description, "Project version.");
  result = await host.handle({ type: "skill.remove", name: "example-skill" });
  assert.equal(result.skills.some((skill) => skill.name === "example-skill"), false);
  assert.equal(result.skills.filter((skill) => skill.source === "builtin").length, 4);
  await access(source);
  assert.ok(loaded(host).some((skill) => skill.description === "Project version."));
  console.log("PASS Skills: bundled offline entries and references, preference persistence, enable/disable, non-removable built-ins, import collisions, hot reload, restart persistence, workspace precedence, and removal preserving original files.");
} finally {
  host?.session?.dispose();
  restarted?.session?.dispose();
  await rm(root, { recursive: true, force: true });
  await rm(bundle, { force: true });
}
