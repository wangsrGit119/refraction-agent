import assert from "node:assert/strict";
import test from "node:test";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { build } from "esbuild";

const handlers = new Map();
let selectedFile;
let confirmation = 0;
const confirmations = [];
globalThis.__mcpTestElectron = {
  app: {}, BrowserWindow: class {}, clipboard: {}, nativeImage: {}, shell: {},
  ipcMain: { handle: (channel, callback) => { handlers.set(channel, callback); } },
  dialog: {
    showOpenDialog: async () => ({ canceled: !selectedFile, filePaths: selectedFile ? [selectedFile] : [] }),
    showMessageBox: async (_window, options) => { confirmations.push(options); return { response: confirmation }; },
  },
};
const commandCalls = [];
const fakeExecFile = () => { throw new Error("The test must not launch a real process"); };
fakeExecFile[promisify.custom] = async (file, args, options) => {
  commandCalls.push({ file, args, options });
  throw Object.assign(new Error("Synthetic upstream uninstall exit 1"), { code: 1, stderr: "Remove the browser extension to finish" });
};
globalThis.__mcpTestExecFile = fakeExecFile;

async function bundle(entryPoint, processMock = false) {
  const result = await build({
    entryPoints: [entryPoint], bundle: true, write: false, platform: "node", format: "esm",
    alias: { "@shared": path.resolve("src/shared") },
    plugins: [{ name: "mcp-fixtures", setup(builder) {
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "mcp-test" }));
      builder.onLoad({ filter: /^electron$/, namespace: "mcp-test" }, () => ({ contents: "export const {app,BrowserWindow,clipboard,dialog,ipcMain,nativeImage,shell}=globalThis.__mcpTestElectron;", loader: "js" }));
      if (processMock) {
        builder.onResolve({ filter: /^node:child_process$/ }, () => ({ path: "process", namespace: "mcp-test" }));
        builder.onLoad({ filter: /^process$/, namespace: "mcp-test" }, () => ({ contents: "export const execFile=globalThis.__mcpTestExecFile;", loader: "js" }));
      }
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
}
const { registerIpc } = await bundle("src/main/ipc.ts");
const { BrowseManager } = await bundle("src/main/browse.ts", true);
delete globalThis.__mcpTestElectron;
delete globalThis.__mcpTestExecFile;

async function fixture(t, initial = []) {
  const root = await mkdtemp(path.join(tmpdir(), "zheguang-mcp-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  confirmations.length = 0;
  confirmation = 0;
  selectedFile = path.join(root, "mcp.json");
  let servers = structuredClone(initial);
  let runtimeServers = structuredClone(initial);
  const applied = [];
  const state = { idle: true, failConfigure: false, browseUninstalled: false };
  const store = {
    language: "en", browseEnabled: true,
    getMcpServers: () => structuredClone(servers),
    setMcpServers: async (value) => { servers = structuredClone(value); },
    setBrowseEnabled: (value) => { store.browseEnabled = value; },
  };
  const supervisor = {
    request: async (command) => { assert.equal(command.type, "runtime.checkIdle"); return { idle: state.idle }; },
    configureMcpServers: async (value) => {
      applied.push(structuredClone(value));
      if (state.failConfigure) throw new Error("Synthetic Worker configuration failure");
      runtimeServers = structuredClone(value);
    },
    configureBrowse: async (enabled) => {
      assert.equal(enabled, false);
      if (state.failConfigure) throw new Error("Synthetic Worker configuration failure");
    },
  };
  const browse = {
    uninstall: async () => { assert.equal(store.browseEnabled, false); state.browseUninstalled = true; },
    status: async () => ({ installed: !state.browseUninstalled, enabled: store.browseEnabled }),
  };
  registerIpc(store, supervisor, () => ({}), undefined, browse);
  return {
    root, store, state, applied, runtimeServers: () => structuredClone(runtimeServers),
    writeConfig: (value) => writeFile(selectedFile, Buffer.isBuffer(value) || typeof value === "string" ? value : JSON.stringify(value)),
    invoke: (command) => handlers.get("refraction-agent:cmd")({}, command),
  };
}

test("MCP JSON import keeps stdio and HTTP servers disabled and hides remote credentials", async (t) => {
  const f = await fixture(t);
  await f.writeConfig({ mcpServers: {
    local: { command: "node", args: ["server.mjs"], env: { ACCESS_TOKEN: "synthetic-env-secret" }, enabled: true },
    remote: { type: "streamable-http", url: "https://account:synthetic-password@example.com/mcp/private?token=synthetic-query-secret", headers: { Authorization: "Bearer synthetic-header-secret" } },
    loopback: { url: "http://127.0.0.1:8090/mcp" },
  } });
  const result = await f.invoke({ type: "mcp.servers.import" });
  assert.equal(result.length, 3);
  assert.ok(result.every((server) => server.enabled === false));
  assert.ok(f.store.getMcpServers().every((server) => server.enabled === false));
  assert.deepEqual(f.runtimeServers(), f.store.getMcpServers());
  assert.equal(result.find((server) => server.name === "remote").url, "https://example.com");
  assert.equal(confirmations.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-|account|\/private/);
  assert.doesNotMatch(JSON.stringify(confirmations), /synthetic-/);
});

test("MCP JSON import accepts UTF-8 BOM and UTF-16 BOM files", async (t) => {
  const json = JSON.stringify({ mcpServers: { local: { command: "node", args: ["server.mjs"] } } });
  const utf16le = Buffer.from(json, "utf16le");
  const utf16be = Buffer.from(utf16le);
  utf16be.swap16();
  const files = [
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json, "utf8")]),
    Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le]),
    Buffer.concat([Buffer.from([0xfe, 0xff]), utf16be]),
  ];

  for (const content of files) {
    const f = await fixture(t);
    await f.writeConfig(content);
    const result = await f.invoke({ type: "mcp.servers.import" });
    assert.equal(result.length, 1);
    assert.equal(result[0].name, "local");
    assert.equal(result[0].enabled, false);
  }
});

test("MCP JSON import rejects non-JSON files without changing configuration", async (t) => {
  const f = await fixture(t);
  await f.writeConfig(Buffer.from("bplist00synthetic plist payload", "ascii"));
  await assert.rejects(f.invoke({ type: "mcp.servers.import" }), (error) => {
    assert.match(error.message, /编码无效|JSON/);
    assert.doesNotMatch(error.message, /plist/i);
    return true;
  });
  assert.deepEqual(f.store.getMcpServers(), []);
  assert.equal(f.applied.length, 0);
});

test("MCP JSON import rejects truncated UTF-16 files as encoding errors", async (t) => {
  const f = await fixture(t);
  await f.writeConfig(Buffer.from([0xff, 0xfe, 0x7b]));
  await assert.rejects(f.invoke({ type: "mcp.servers.import" }), /编码无效/);
  assert.deepEqual(f.store.getMcpServers(), []);
});

test("MCP JSON syntax errors report a line and column without echoing file contents", async (t) => {
  const f = await fixture(t);
  await f.writeConfig('{\n  "mcpServers": {,\n}');
  await assert.rejects(f.invoke({ type: "mcp.servers.import" }), /第 2 行，第 \d+ 列/);
  assert.deepEqual(f.store.getMcpServers(), []);
});

test("unsafe MCP transports, shell values, OAuth and malformed JSON shapes never reach persistence", async (t) => {
  const f = await fixture(t);
  for (const [config, expected] of [
    [{ url: "http://remote.example/mcp" }, /HTTPS/],
    [{ command: "!echo unsafe" }, /!command/],
    [{ command: "node", env: { TOKEN: "!echo unsafe" } }, /!command/],
    [{ url: "https://example.com/mcp", oauth: {} }, /OAuth/],
    [{ url: "https://example.com/mcp", auth: { provider: "existing-provider" } }, /OAuth/],
    [{ command: "node", url: "https://example.com/mcp" }, /command.*url/],
    [{ command: "node", type: "http" }, /type/],
    [{ command: "node", args: [42] }, /args/],
  ]) {
    await f.writeConfig({ mcpServers: { unsafe: config } });
    await assert.rejects(f.invoke({ type: "mcp.servers.import" }), expected);
    assert.deepEqual(f.store.getMcpServers(), []);
  }
  await f.writeConfig({ servers: {} });
  await assert.rejects(f.invoke({ type: "mcp.servers.import" }), /mcpServers/);
  assert.equal(confirmations.length, 0);
  assert.equal(f.applied.length, 0);
});

test("reserved and equivalent MCP names cannot shadow Browse or another imported server", async (t) => {
  const f = await fixture(t, [{ name: "my-server", enabled: false, config: { command: "node" } }]);
  for (const name of ["browse", "Browse", "my_server"]) {
    await f.writeConfig({ mcpServers: { [name]: { command: "node" } } });
    await assert.rejects(f.invoke({ type: "mcp.servers.import" }), /占用/);
  }
  assert.equal(f.store.getMcpServers().length, 1);
  assert.equal(f.applied.length, 0);
});

test("cancelling trust confirmation leaves MCP configuration unchanged", async (t) => {
  const f = await fixture(t);
  await f.writeConfig({ mcpServers: { local: { command: "node" } } });
  confirmation = 1;
  assert.equal(await f.invoke({ type: "mcp.servers.import" }), null);
  assert.deepEqual(f.store.getMcpServers(), []);
  assert.equal(f.applied.length, 0);
});

test("MCP enable, disable and removal update runtime and roll back on Worker failure", async (t) => {
  const f = await fixture(t, [{ name: "local", enabled: false, config: { command: "node" } }]);
  const enable = { type: "mcp.servers.setEnabled", name: "local", enabled: true };
  await f.invoke(enable);
  assert.equal(f.store.getMcpServers()[0].enabled, true);
  assert.equal(f.runtimeServers()[0].config.enabled, true);
  const before = f.store.getMcpServers();
  f.state.failConfigure = true;
  await assert.rejects(f.invoke({ ...enable, enabled: false }), /configuration failure/);
  assert.deepEqual(f.store.getMcpServers(), before);
  assert.deepEqual(f.runtimeServers(), before);
  await assert.rejects(f.invoke({ type: "mcp.servers.remove", name: "local" }), /configuration failure/);
  assert.deepEqual(f.store.getMcpServers(), before);
  f.state.failConfigure = false;
  await f.invoke({ ...enable, enabled: false });
  assert.equal(f.store.getMcpServers()[0].enabled, false);
  assert.equal(f.runtimeServers()[0].config.enabled, false);
  await f.invoke({ type: "mcp.servers.remove", name: "local" });
  assert.deepEqual(f.store.getMcpServers(), []);
  assert.deepEqual(f.runtimeServers(), []);
});

test("Browse uninstall requires idle sessions and successful disable before local deletion", async (t) => {
  const f = await fixture(t);
  f.state.idle = false;
  await assert.rejects(f.invoke({ type: "mcp.browse.uninstall" }), /对话任务/);
  assert.equal(f.store.browseEnabled, true);
  assert.equal(f.state.browseUninstalled, false);
  f.state.idle = true;
  f.state.failConfigure = true;
  await assert.rejects(f.invoke({ type: "mcp.browse.uninstall" }), /configuration failure/);
  assert.equal(f.store.browseEnabled, true);
  assert.equal(f.state.browseUninstalled, false);
  f.state.failConfigure = false;
  assert.deepEqual(await f.invoke({ type: "mcp.browse.uninstall" }), { installed: false, enabled: false });
  assert.equal(f.state.browseUninstalled, true);
});

test("Browse non-zero uninstall still removes only its application-owned files and is repeatable", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "zheguang-browse-uninstall-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const userData = path.join(root, "app-data");
  const manager = new BrowseManager(userData, () => false);
  const install = path.join(manager.dataDirectory, "0.5.1");
  await mkdir(install, { recursive: true });
  const executable = path.join(install, process.platform === "win32" ? "browse.exe" : "browse");
  await writeFile(executable, "synthetic, never executable");
  await writeFile(path.join(manager.dataDirectory, "current.json"), JSON.stringify({ version: "0.5.1", executable }));
  const external = path.join(root, "other-agent-browse.txt");
  await writeFile(external, "keep this unrelated Browse installation");
  commandCalls.length = 0;
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try { await manager.uninstall(); }
  finally { console.warn = originalWarn; }
  assert.equal(commandCalls.length, 1);
  assert.deepEqual(commandCalls[0].args, ["uninstall"]);
  assert.equal(commandCalls[0].options.env.HOME, manager.dataDirectory);
  assert.equal(commandCalls[0].options.env.XDG_DATA_HOME, path.join(manager.dataDirectory, ".local", "share"));
  assert.equal(commandCalls[0].options.env.OPENCODE_BROWSER_AUTO_UPDATE, "off");
  assert.equal(warnings.length, 1);
  await assert.rejects(access(manager.dataDirectory), { code: "ENOENT" });
  assert.equal(await readFile(external, "utf8"), "keep this unrelated Browse installation");
  await manager.uninstall();
  assert.equal(commandCalls.length, 1, "An already removed installation must not launch another process");
  assert.equal((await manager.status()).installed, false);
});
