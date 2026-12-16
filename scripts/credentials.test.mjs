import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

let directory;
let encrypt;
globalThis.__credentialElectron = {
  app: { getPath: () => directory },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (value) => encrypt(value),
    decryptStringAsync: async (buffer) => ({ result: buffer.toString().slice("synthetic-cipher:".length) }),
  },
};
const bundled = await build({ entryPoints: ["src/main/store.ts"], bundle: true, platform: "node", format: "esm", write: false, alias: { "@shared": path.resolve("src/shared") }, plugins: [{ name: "credential-electron-fixture", setup(builder) { builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "fixture" })); builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export const { app, safeStorage } = globalThis.__credentialElectron;", loader: "js" })); } }] });
const { Store } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
async function fixture(t) {
  directory = await mkdtemp(path.join(tmpdir(), "refraction-credential-test-"));
  const root = directory;
  t.after(() => rm(root, { recursive: true, force: true }));
  encrypt = async (text) => Buffer.from(`synthetic-cipher:${text}`);
  const store = new Store();
  await store.load();
  return { store, root };
}
async function persisted() { const loaded = new Store(); await loaded.load(); return loaded.getCredentials(); }

test("concurrent saves and deletion are serialized without lost keys or premature in-memory updates", async (t) => {
  const { store } = await fixture(t);
  let release;
  let entered;
  const encryptStarted = new Promise((resolve) => { entered = resolve; });
  encrypt = async (text) => { await new Promise((resolve) => { release = resolve; entered(); }); return Buffer.from(`synthetic-cipher:${text}`); };
  const first = store.setCredential("alpha", "synthetic-alpha");
  const second = store.setCredential("beta", "synthetic-beta");
  const removed = store.deleteCredential("alpha");
  const third = store.setCredential("gamma", "synthetic-gamma");
  await encryptStarted;
  assert.deepEqual(store.getCredentials(), {});
  encrypt = async (text) => Buffer.from(`synthetic-cipher:${text}`);
  release();
  await Promise.all([first, second, removed, third]);
  assert.deepEqual(store.getCredentials(), { beta: "synthetic-beta", gamma: "synthetic-gamma" });
  assert.deepEqual(await persisted(), store.getCredentials());
});

test("encryption failure preserves the last persisted keyring and permits a later successful operation", async (t) => {
  const { store, root } = await fixture(t);
  await store.setCredential("existing", "synthetic-existing");
  const before = await readFile(path.join(root, "credentials.bin"));
  encrypt = async () => { throw new Error("Synthetic encryption failure"); };
  await assert.rejects(store.setCredential("failed", "synthetic-failed"), /encryption failure/);
  assert.deepEqual(store.getCredentials(), { existing: "synthetic-existing" });
  assert.deepEqual(await readFile(path.join(root, "credentials.bin")), before);
  encrypt = async (text) => Buffer.from(`synthetic-cipher:${text}`);
  await store.setCredential("later", "synthetic-later");
  assert.deepEqual(await persisted(), { existing: "synthetic-existing", later: "synthetic-later" });
});

test("atomic replacement failure leaves memory and the previous file intact and cleans temporary files", async (t) => {
  const { store, root } = await fixture(t);
  await store.setCredential("keep", "synthetic-keep");
  const file = path.join(root, "credentials.bin");
  const backup = path.join(root, "previous.bin");
  const before = await readFile(file);
  await rename(file, backup);
  await mkdir(file);
  await assert.rejects(store.deleteCredential("keep"));
  assert.deepEqual(store.getCredentials(), { keep: "synthetic-keep" });
  assert.deepEqual(await readFile(backup), before);
  assert.equal((await readdir(root)).some((name) => name.endsWith(".tmp")), false);
  await rm(file, { recursive: true });
  await rename(backup, file);
  await store.setCredential("next", "synthetic-next");
  assert.deepEqual(await persisted(), store.getCredentials());
});
