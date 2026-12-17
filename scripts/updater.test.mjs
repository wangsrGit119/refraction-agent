import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { build } from "esbuild";

const root = globalThis.process.cwd();
const children = new EventEmitter();
const calls = { checks: 0, downloads: 0, installs: 0, opened: [] };
children.checkForUpdates = async () => { calls.checks++; return null; };
children.downloadUpdate = async () => { calls.downloads++; return []; };
children.quitAndInstall = () => { calls.installs++; };
children.autoDownload = true;
children.autoInstallOnAppQuit = true;
children.allowPrerelease = true;

const bundled = await build({
  entryPoints: ["src/main/updater.ts"], bundle: true, write: false, platform: "node", format: "esm",
  alias: { "@shared": path.resolve(root, "src/shared") },
  plugins: [{ name: "updater-test-double", setup(builder) {
    builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "test-electron" }));
    builder.onLoad({ filter: /.*/, namespace: "test-electron" }, () => ({
      contents: "export const app = globalThis.__updateElectron.app; export const net = globalThis.__updateElectron.net; export const shell = globalThis.__updateElectron.shell;",
      loader: "js",
    }));
    builder.onResolve({ filter: /^electron-updater$/ }, () => ({ path: "electron-updater", namespace: "test-updater" }));
    builder.onLoad({ filter: /.*/, namespace: "test-updater" }, () => ({
      contents: "export const autoUpdater = globalThis.__updateElectron.updater;",
      loader: "js",
    }));
  } }],
});
globalThis.__updateElectron = {
  updater: children,
  app: { isPackaged: true, getVersion: () => "0.1.7" },
  net: { fetch: async () => { throw new Error("A mock release fetcher should be used"); } },
  shell: { openExternal: async (url) => { calls.opened.push(url); } },
};
const fixtureDir = await mkdtemp(path.join(tmpdir(), "refraction-updater-test-"));
const fixtureFile = path.join(fixtureDir, "updater.mjs");
await writeFile(fixtureFile, bundled.outputFiles[0].contents);
const { UpdateManager } = await import(pathToFileURL(fixtureFile).href);

test("constructing the updater never checks for updates automatically", () => {
  calls.checks = 0;
  const manager = new UpdateManager({ updater: children, packaged: true, platform: "linux", version: "0.1.7" });
  assert.equal(calls.checks, 0);
  assert.equal(manager.getStatus().phase, "idle");
  manager.dispose();
  assert.equal(calls.checks, 0);
});

test("Windows checks updates without auto-downloading or installing on quit", async () => {
  const statuses = [];
  const manager = new UpdateManager({ updater: children, packaged: true, platform: "win32", version: "0.1.7", emit: (status) => statuses.push(status) });
  assert.equal(children.autoDownload, false);
  assert.equal(children.autoInstallOnAppQuit, false);
  assert.equal(children.allowPrerelease, false);
  assert.equal((await manager.check()).phase, "checking");
  assert.equal(calls.downloads, 0, "A startup or manual check must never download an update automatically");
  assert.equal(calls.installs, 0, "An update check must never install or restart the app");
  children.emit("update-available", { version: "0.1.8" });
  assert.equal(manager.getStatus().phase, "available");
  await manager.download();
  assert.equal(calls.downloads, 1);
  children.emit("download-progress", { percent: 42.7 });
  assert.equal(manager.getStatus().percent, 42.7);
  children.emit("update-downloaded", { version: "0.1.8" });
  assert.equal(manager.getStatus().phase, "downloaded");
  manager.install();
  assert.equal(calls.installs, 1);
  assert.ok(statuses.length >= 4);
  manager.dispose();
  const sent = statuses.length;
  children.emit("update-available", { version: "0.1.9" });
  assert.equal(statuses.length, sent, "Disposed manager must ignore updater events");
});

test("unsigned macOS only checks and directs users to the official Release page", async () => {
  calls.checks = 0; calls.downloads = 0; calls.installs = 0; calls.opened = [];
  const manager = new UpdateManager({ packaged: true, platform: "darwin", version: "0.1.7", fetchLatestRelease: async () => "0.1.8" });
  await manager.check();
  assert.equal(manager.getStatus().phase, "available");
  assert.equal(manager.getStatus().manualDownload, true);
  await manager.download();
  manager.install();
  await manager.openRelease();
  assert.equal(calls.downloads, 0);
  assert.equal(calls.installs, 0);
  assert.deepEqual(calls.opened, ["https://github.com/wangsrGit119/refraction-agent/releases/latest"]);
  manager.dispose();
});

test("development builds are marked unsupported and never contact the update service", async () => {
  const manager = new UpdateManager({ updater: children, packaged: false, platform: "linux", version: "0.1.7" });
  assert.equal(manager.getStatus().phase, "unsupported");
  await manager.check();
  assert.equal(calls.checks, 0);
  manager.dispose();
});

test("macOS stable version comparison ignores tags and does not announce same or older releases", async () => {
  for (const releaseVersion of ["0.1.7", "0.1.6"]) {
    const manager = new UpdateManager({ packaged: true, platform: "darwin", version: "0.1.7", fetchLatestRelease: async () => releaseVersion });
    await manager.check();
    assert.equal(manager.getStatus().phase, "up-to-date");
    manager.dispose();
  }
});

test.after(async () => { await rm(fixtureDir, { recursive: true, force: true }); });
