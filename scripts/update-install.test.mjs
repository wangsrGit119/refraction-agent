import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { build } from "esbuild";

let route;
let prepareError;
let prepared = 0;
let cancelled = 0;
let installs = 0;
let phase = "downloaded";
const electron = {
  app: {}, BrowserWindow: class {}, clipboard: { writeText: () => {} }, dialog: {}, nativeImage: {}, shell: {},
  ipcMain: { handle: (name, callback) => { if (name === "refraction-agent:cmd") route = callback; } },
};
globalThis.__updateIpcElectron = electron;
const bundle = await build({
  entryPoints: ["src/main/ipc.ts"], bundle: true, write: false, platform: "node", format: "esm",
  alias: { "@shared": path.resolve("src/shared") },
  plugins: [{ name: "electron-test-double", setup(builder) {
    builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "test-electron" }));
    builder.onLoad({ filter: /.*/, namespace: "test-electron" }, () => ({
      contents: "export const {app,BrowserWindow,clipboard,dialog,ipcMain,nativeImage,shell}=globalThis.__updateIpcElectron;",
      loader: "js",
    }));
  } }],
});
const { registerIpc } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);
const supervisor = {
  request: async () => ({}),
  prepareForUpdate: async () => { prepared++; if (prepareError) { cancelled++; throw prepareError; } },
  cancelUpdatePreparation: () => { cancelled++; },
};
const updater = {
  getStatus: () => ({ phase, currentVersion: "0.1.7", manualDownload: false }),
  install: () => { installs++; return { phase: "installing", currentVersion: "0.1.7", manualDownload: false }; },
  check: async () => null, download: async () => null, openRelease: async () => {},
};
registerIpc({ workspace: "/workspace", language: "en" }, supervisor, () => null, updater);
delete globalThis.__updateIpcElectron;

test("install IPC waits for a Worker idle check and never installs over a running task", async () => {
  prepareError = new Error("有对话正在运行，请等待任务完成后再安装更新");
  await assert.rejects(route({}, { type: "update.install" }), /正在运行/);
  assert.equal(prepared, 1);
  assert.equal(installs, 0);
  assert.equal(cancelled, 1);
});

test("idle sessions install only a downloaded update and freeze new prompts until quit", async () => {
  prepareError = null;
  const result = await route({}, { type: "update.install" });
  assert.equal(result.phase, "installing");
  assert.equal(prepared, 2);
  assert.equal(installs, 1);
  assert.equal(cancelled, 1, "the app stays locked while quitAndInstall is running");
});

test("renderer cannot call the internal runtime idle check directly", async () => {
  await assert.rejects(route({}, { type: "runtime.checkIdle" }), /只能由应用内部/);
});

test("updates that are not downloaded cannot start installation", async () => {
  phase = "available";
  assert.equal((await route({}, { type: "update.install" })).phase, "available");
  assert.equal(prepared, 2);
  assert.equal(installs, 1);
});
