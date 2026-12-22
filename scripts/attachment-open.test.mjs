import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

const handlers = new Map();
let mainWindow;
const opened = [];
const revealed = [];
let clipboardText = "";
let selectedFiles = [];
let state;
let documentsPath;
const mocks = {
  app: { getPath: (name) => { assert.equal(name, "documents"); return documentsPath; } }, BrowserWindow: class {}, nativeImage: {},
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: selectedFiles }) },
  shell: { openPath: async (file) => { opened.push(file); return ""; }, showItemInFolder: (file) => { revealed.push(file); } },
  clipboard: { writeText: (text) => { clipboardText = text; } },
  ipcMain: { handle: (channel, callback) => { handlers.set(channel, callback); } },
};
globalThis.__refractionAttachmentElectron = mocks;
const bundled = await build({
  entryPoints: ["src/main/ipc.ts"], bundle: true, write: false, platform: "node", format: "esm",
  alias: { "@shared": path.resolve("src/shared") },
  plugins: [{ name: "electron-test-double", setup(builder) {
    builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "test-electron" }));
    builder.onLoad({ filter: /.*/, namespace: "test-electron" }, () => ({ contents: "export const {app,BrowserWindow,clipboard,dialog,ipcMain,nativeImage,shell}=globalThis.__refractionAttachmentElectron;", loader: "js" }));
  } }],
});
const { registerIpc } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`);
const helper = await build({ entryPoints: ["src/shared/attachments.ts"], bundle: true, write: false, platform: "node", format: "esm" });
const { buildPromptWithAttachments, presentUserMessage, replacePresentedUserMessageText } = await import(`data:text/javascript;base64,${Buffer.from(helper.outputFiles[0].contents).toString("base64")}`);
delete globalThis.__refractionAttachmentElectron;

function install(workspace) {
  opened.length = 0;
  revealed.length = 0;
  const store = { workspace, language: "zh-CN" };
  mainWindow = { webContents: {} };
  registerIpc(store, {
    request: async (command) => {
      assert.equal(command.type, "attachment.resolve");
      if (command.sessionId !== state.sessionId) throw new Error("当前对话已切换");
      if (command.pickedPath) return { path: command.pickedPath };
      const matches = state.messages.filter((message) => message.role === "user" && message.timestamp === command.timestamp);
      if (matches.length !== 1) throw new Error("不是当前对话");
      const text = typeof matches[0].content === "string" ? matches[0].content : matches[0].content.filter((block) => block?.type === "text").map((block) => block.text ?? "").join("");
      const path = presentUserMessage(text).attachments[command.index]?.path;
      if (!path) throw new Error("不是当前对话");
      return { path };
    },
  }, () => mainWindow);
  return store;
}
function invoke(command) { return handlers.get("refraction-agent:cmd")({}, command); }
function invokeDrop(paths, sender = mainWindow.webContents) { return handlers.get("refraction-agent:attachment-drop")({ sender }, paths); }
const open = (index, extra = {}) => invoke({ type: "attachment.open", sessionId: "current-chat", timestamp: 100, index, ...extra });

test("sent attachments open through the default app with picker and replay authorization", async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), "refraction-attachment-open-"));
  const root = await realpath(temporary);
  try {
    const workspace = path.join(root, "workspace");
    await mkdir(workspace);
    const html = path.join(root, '辅食 & "计划" 100%.html');
    const image = path.join(root, "图、片.png");
    const pdf = path.join(root, "报告.pdf");
    const unrelated = path.join(root, "unrelated.txt");
    await Promise.all([writeFile(html, "<main>计划</main>"), writeFile(image, "synthetic image"), writeFile(pdf, Buffer.from([0, 1, 2])), writeFile(unrelated, "untouched")]);
    state = { sessionId: "current-chat", workspace, messages: [] };
    install(workspace);
    await invoke({ type: "clipboard.writeText", text: "复制回归" });
    assert.equal(clipboardText, "复制回归", "Clipboard IPC should write text through Electron");
    selectedFiles = [html, image, pdf];
    const picked = await invoke({ type: "attachment.pick" });
    assert.deepEqual(picked.map((item) => item.path), [html, image, pdf]);
    const dropped = await invokeDrop([html, image]);
    assert.deepEqual(dropped.map((item) => item.path), [html, image]);
    await assert.rejects(invokeDrop([unrelated], {}), /只能从应用窗口/);
    await assert.rejects(invokeDrop(Array.from({ length: 65 }, () => html)), /列表无效/);
    assert.deepEqual((await invokeDrop(Array.from({ length: 8 }, () => html))).map((item) => item.path), Array(8).fill(html));
    for (const [index, attachment] of picked.entries()) await open(index, { pickedPath: attachment.path });
    assert.deepEqual(opened, [html, image, pdf], "Every picked file must open before the worker echoes its user message");

    const prompt = buildPromptWithAttachments("分析这些附件", picked);
    state.messages = [{ role: "user", timestamp: 100, content: [{ type: "text", text: prompt.text }] }];
    install(workspace); // A new main-process registration has no remembered picker grants.
    for (let index = 0; index < 3; index++) await open(index);
    assert.deepEqual(opened, [html, image, pdf], "Paths must be recovered from the current authoritative user message after restart");

    opened.length = 0;
    await assert.rejects(open(0, { pickedPath: unrelated }), /不是当前对话/);
    await assert.rejects(open(0, { timestamp: 999 }), /不是当前对话/);
    await assert.rejects(open(0, { sessionId: "other-chat" }), /当前对话已切换/);
    await assert.rejects(open(7), /不是当前对话/);
    await assert.rejects(invoke({ type: "attachment.open", path: unrelated }), /非法命令/);
    await assert.rejects(invoke({ type: "attachment.resolve", sessionId: "current-chat", timestamp: 100, index: 0 }), /应用内部/);
    assert.deepEqual(opened, [], "Another chat and invalid attachment references must never reach the system app");

    await rm(html);
    await assert.rejects(open(0), /移动或删除/);
    await symlink(unrelated, html);
    await assert.rejects(open(0), /已指向其他位置/);
    assert.deepEqual(opened, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("editing a presented prompt keeps its hidden attachment context", () => {
  const original = buildPromptWithAttachments("原始问题", [{ name: "说明.txt", path: "/tmp/说明.txt", text: "附件内容" }]).text;
  const edited = replacePresentedUserMessageText(original, "修改后的问题");
  const presented = presentUserMessage(edited);
  assert.equal(presented.text, "修改后的问题");
  assert.deepEqual(presented.attachments, [{ name: "说明.txt", path: "/tmp/说明.txt" }]);
  assert.match(edited, /附件内容/);
});

test("explicit local file previews and links work across workspaces without widening directory browsing", async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), "refraction-file-preview-"));
  const root = await realpath(temporary);
  try {
    const workspace = path.join(root, "workspace");
    const otherWorkspace = path.join(root, "other-workspace");
    documentsPath = path.join(root, "Documents");
    const library = path.join(documentsPath, "折光", "资料库");
    const category = path.join(library, "工作");
    await Promise.all([mkdir(workspace), mkdir(otherWorkspace), mkdir(category, { recursive: true })]);
    const name = "辅食 #计划? 100%.txt";
    const localFile = path.join(workspace, name);
    const otherFile = path.join(otherWorkspace, name);
    const libraryFile = path.join(category, "2026-12-17-project-notes.md");
    const externalFile = path.join(root, "external.log");
    await Promise.all([
      writeFile(localFile, "current workspace"), writeFile(otherFile, "other workspace"),
      writeFile(libraryFile, "# Shared library entry"), writeFile(externalFile, "external text"),
    ]);
    const localLink = path.join(workspace, "outside-link.txt");
    const libraryLink = path.join(category, "outside-link.txt");
    await Promise.all([symlink(otherFile, localLink), symlink(otherFile, libraryLink)]);
    const store = install(workspace);
    for (const file of [localFile, otherFile, libraryFile, externalFile, localLink]) {
      await invoke({ type: "workspace.file.open", path: file });
      const preview = await invoke({ type: "workspace.file.read", path: file });
      assert.equal(preview.kind, "document");
      assert.equal(preview.path, await realpath(file));
      assert.match(preview.dataUrl, /^data:text\/plain;base64,/);
    }
    assert.deepEqual(opened, [localFile, otherFile, libraryFile, externalFile, otherFile]);
    await invoke({ type: "workspace.file.reveal", path: localFile });
    await invoke({ type: "workspace.file.reveal", path: name });
    assert.deepEqual(revealed, [localFile, localFile], "Relative artifact paths are resolved in the active workspace before revealing");
    await invoke({ type: "workspace.file.open", path: name, workspace: otherWorkspace });
    assert.equal(opened.at(-1), otherFile, "Relative links use the conversation workspace captured on click");
    const relativePreview = await invoke({ type: "workspace.file.read", path: name, workspace: otherWorkspace });
    assert.equal(Buffer.from(relativePreview.dataUrl.split(",")[1], "base64").toString(), "other workspace");
    assert.equal((await invoke({ type: "workspace.file.read", path: name })).path, localFile);
    assert.equal(store.workspace, workspace, "Opening or reading files must never switch the active workspace");

    const entries = await invoke({ type: "workspace.files.list" });
    assert.equal(entries.entries.some((entry) => entry.name === "outside-link.txt"), false);
    await assert.rejects(invoke({ type: "workspace.files.list", path: otherWorkspace }), /当前工作区/);
    await assert.rejects(invoke({ type: "library.files.list", path: otherWorkspace }), /当前工作区/);
    await assert.rejects(invoke({ type: "library.file.read", path: libraryLink }), /当前工作区/);
    await assert.rejects(invoke({ type: "workspace.file.read", path: otherWorkspace }), /不是文件/);
    const openedBeforeFailure = opened.length;
    await assert.rejects(invoke({ type: "workspace.file.open", path: otherWorkspace }), /不是文件/);
    const missing = path.join(otherWorkspace, "missing.txt");
    await assert.rejects(invoke({ type: "workspace.file.open", path: missing }), /ENOENT/);
    await assert.rejects(invoke({ type: "workspace.file.reveal", path: otherWorkspace }), /不是文件/);
    await assert.rejects(invoke({ type: "workspace.file.reveal", path: missing }), /ENOENT/);
    const preview = await invoke({ type: "workspace.file.read", path: missing });
    assert.equal(preview.kind, "unsupported");
    assert.match(preview.message, /找不到这个文件/);
    assert.equal(opened.length, openedBeforeFailure, "Missing files and directories must not reach the system app");
    assert.deepEqual(revealed, [localFile, localFile], "Missing files and directories must not be revealed in the system file manager");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
