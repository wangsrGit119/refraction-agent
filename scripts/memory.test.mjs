import assert from "node:assert/strict";
import test, { after } from "node:test";
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = await mkdtemp(path.join(tmpdir(), "refraction-memory-test-"));
const bundle = path.resolve("out/main/memory-test-" + process.pid + ".mjs");
await build({ stdin: { contents: 'export * from "./src/worker/memory.ts"; export * from "./src/worker/workspace-resources.ts";', resolveDir: process.cwd() },
  outfile: bundle, bundle: true, platform: "node", format: "esm", external: ["@earendil-works/pi-coding-agent"], logLevel: "silent" });
const { memoryTool, loadMemoryBlock, workspaceResources, workspaceSkillsDirectory, memoryContextExtension } = await import(pathToFileURL(bundle).href);
after(async () => { await rm(root, { recursive: true, force: true }); await rm(bundle, { force: true }); });

async function fixture(name) {
  const directory = path.join(root, name);
  const workspace = path.join(directory, "workspace");
  const outside = path.join(directory, "outside");
  await mkdir(workspace, { recursive: true });
  await mkdir(outside);
  const paths = { workspaceFile: path.join(workspace, ".refraction-agent/MEMORY.md"), globalFile: path.join(directory, "memory/MEMORY.md") };
  return { directory, workspace, outside, paths };
}
const execute = (tool, scope, key, content = key, action = "add") => tool.execute(key, { scope, action, key, content });

test("parallel memory writes from separate sessions preserve every key and exact updates", async () => {
  const { workspace, paths } = await fixture("concurrency");
  await workspaceResources(workspace);
  const first = memoryTool(paths);
  const second = memoryTool(paths);
  await Promise.all(Array.from({ length: 40 }, (_, index) => execute(index % 2 ? first : second, "workspace", "key-" + index)));
  const lines = (await readFile(paths.workspaceFile, "utf8")).trim().split("\n");
  assert.equal(lines.length, 40);
  for (let index = 0; index < 40; index++) assert.ok(lines.includes(`- [key-${index}] key-${index}`));
  await execute(first, "workspace", "mention", "mentions [target] without owning that key");
  await execute(first, "workspace", "target", "before");
  await Promise.all([execute(first, "workspace", "target", "after", "update"), execute(second, "workspace", "key-0", "", "remove")]);
  const body = await readFile(paths.workspaceFile, "utf8");
  assert.match(body, /- \[mention\] mentions \[target\] without owning that key/);
  assert.match(body, /- \[target\] after/);
  assert.doesNotMatch(body, /- \[key-0\]/);
  assert.deepEqual((await readdir(path.dirname(paths.workspaceFile))).filter((name) => name.endsWith(".tmp")), []);
});

test("fixed old temporary-file links cannot redirect memory writes", async () => {
  const { workspace, outside, paths } = await fixture("temporary-link");
  await workspaceResources(workspace);
  const target = path.join(outside, "keep.txt");
  await writeFile(target, "untouched");
  await symlink(target, paths.workspaceFile + ".tmp");
  await execute(memoryTool(paths), "workspace", "safe");
  assert.equal(await readFile(target, "utf8"), "untouched");
  assert.match(await readFile(paths.workspaceFile, "utf8"), /\[safe\]/);
});

test("workspace metadata and skills roots reject external links before creating anything", async () => {
  for (const location of [".refraction-agent", ".refraction-agent/skills"]) {
    const { workspace, outside } = await fixture("root-link-" + location.replaceAll("/", "-"));
    const linked = path.join(workspace, location);
    await mkdir(path.dirname(linked), { recursive: true });
    await symlink(outside, linked, "dir");
    await assert.rejects(workspaceResources(workspace), /符号链接/);
    assert.deepEqual(await readdir(outside), []);
  }
});

test("nested Skills and SKILL.md links are rejected before Pi follows them", async () => {
  for (const linkedName of ["linked-skill", "ordinary/SKILL.md"]) {
    const { workspace, outside } = await fixture("skill-link-" + linkedName.replaceAll("/", "-"));
    const { skillsDir } = await workspaceResources(workspace);
    const target = path.join(outside, "SKILL.md");
    await writeFile(target, "secret instructions");
    const linked = path.join(skillsDir, linkedName);
    await mkdir(path.dirname(linked), { recursive: true });
    await symlink(linkedName.endsWith(".md") ? target : outside, linked, linkedName.endsWith(".md") ? "file" : "dir");
    assert.throws(() => workspaceSkillsDirectory(workspace), /符号链接/);
    assert.equal(await readFile(target, "utf8"), "secret instructions");
  }
});

test("memory file links and directory replacement cannot read or overwrite external content", async () => {
  const { workspace, outside, paths } = await fixture("replaced");
  await workspaceResources(workspace);
  const target = path.join(outside, "MEMORY.md");
  await writeFile(target, "private external memory");
  await symlink(target, paths.workspaceFile);
  await assert.rejects(loadMemoryBlock(paths), /符号链接/);
  await assert.rejects(execute(memoryTool(paths), "workspace", "overwrite"), /符号链接/);
  await rm(paths.workspaceFile);
  await rename(path.dirname(paths.workspaceFile), path.join(workspace, "saved-resources"));
  await symlink(outside, path.dirname(paths.workspaceFile), "dir");
  await assert.rejects(execute(memoryTool(paths), "workspace", "overwrite"), /符号链接/);
  assert.equal(await readFile(target, "utf8"), "private external memory");
});

test("global memory rejects linked directories and malformed files, then recovers after repair", async () => {
  const { workspace, outside, paths } = await fixture("global");
  await workspaceResources(workspace);
  await symlink(outside, path.dirname(paths.globalFile), "dir");
  await assert.rejects(loadMemoryBlock(paths), /符号链接/);
  await assert.rejects(execute(memoryTool(paths), "global", "key"), /符号链接/);
  assert.deepEqual(await readdir(outside), []);
  await rm(path.dirname(paths.globalFile));
  await mkdir(paths.globalFile, { recursive: true });
  await assert.rejects(execute(memoryTool(paths), "global", "key"), /普通文件/);
  await rm(paths.globalFile, { recursive: true });
  await execute(memoryTool(paths), "global", "key", "recovered");
  assert.match(await loadMemoryBlock(paths), /recovered/);
});

test("request-time memory injection refreshes content without reloading or mutating stored history", async () => {
  const { workspace, paths } = await fixture("request-context");
  await workspaceResources(workspace);
  let handler;
  let aborted = false;
  let reported;
  memoryContextExtension(paths, workspace, (error) => { reported = error; }).factory({ on(name, fn) { assert.equal(name, "context_with_system"); handler = fn; } });
  const stored = [{ role: "system", content: "base", sections: { tools: "tool instructions" }, timestamp: 1 }, { role: "user", content: "hello", timestamp: 2 }];
  const call = () => handler({ messages: stored }, { abort() { aborted = true; } });
  await execute(memoryTool(paths), "global", "shared", "first");
  assert.match(JSON.stringify((await call()).messages), /first/);
  await execute(memoryTool(paths), "global", "shared", "second", "update");
  const latest = JSON.stringify((await call()).messages);
  assert.match(latest, /second/);
  assert.doesNotMatch(latest, /first/);
  assert.equal(JSON.stringify(stored).includes("refraction_memory"), false);
  assert.equal(aborted, false);
  await rm(paths.workspaceFile, { force: true });
  await symlink(paths.globalFile, paths.workspaceFile);
  await assert.rejects(call(), /符号链接/);
  assert.equal(aborted, true);
  assert.match(reported.message, /符号链接/);
});
