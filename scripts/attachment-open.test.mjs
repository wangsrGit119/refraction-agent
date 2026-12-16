import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

let handler;
const opened = [];
let selectedFiles = [];
let state;
const mocks = {
  app: {}, BrowserWindow: class {}, nativeImage: {},
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: selectedFiles }) },
  shell: { openPath: async (file) => { opened.push(file); return ""; } },
  ipcMain: { handle: (_channel, callback) => { handler = callback; } },
};
globalThis.__refractionAttachmentElectron = mocks;
const bundled = await build({
  entryPoints: ["src/main/ipc.ts"], bundle: true, write: false, platform: "node", format: "esm",
  alias: { "@shared": path.resolve("src/shared") },
  plugins: [{ name: "electron-test-double", setup(builder) {
    builder.onResolve({ filter: /^electron$/ }, () => ({ path: "electron", namespace: "test-electron" }));
    builder.onLoad({ filter: /.*/, namespace: "test-electron" }, () => ({ contents: "export const {app,BrowserWindow,dialog,ipcMain,nativeImage,shell}=globalThis.__refractionAttachmentElectron;", loader: "js" }));
  } }],
});
const { registerIpc } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`);
const helper = await build({ entryPoints: ["src/shared/attachments.ts"], bundle: true, write: false, platform: "node", format: "esm" });
const { buildPromptWithAttachments, presentUserMessage } = await import(`data:text/javascript;base64,${Buffer.from(helper.outputFiles[0].contents).toString("base64")}`);
delete globalThis.__refractionAttachmentElectron;

function install(workspace) {
  opened.length = 0;
  registerIpc({ workspace, language: "zh-CN" }, {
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
  }, () => ({}));
}
function invoke(command) { return handler({}, command); }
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
    selectedFiles = [html, image, pdf];
    const picked = await invoke({ type: "attachment.pick" });
    assert.deepEqual(picked.map((item) => item.path), [html, image, pdf]);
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
    await assert.rejects(invoke({ type: "workspace.file.open", path: html }), /当前工作区/);
    assert.deepEqual(opened, [], "Arbitrary paths, another chat and invalid message references must never reach the system app");

    await rm(html);
    await assert.rejects(open(0), /移动或删除/);
    await symlink(unrelated, html);
    await assert.rejects(open(0), /已指向其他位置/);
    assert.deepEqual(opened, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
