const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { app, BrowserWindow, clipboard, shell } = require("electron");
const { build } = require("esbuild");

// Exercise the production renderer and real file IPC against temporary workspaces.
// No user conversations, settings, credentials or Downloads files are accessed.
let root;
let win;
const openedPaths = [];
const originalOpenPath = shell.openPath;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timeout = setTimeout(() => { console.error("Workspace preview test timed out after 90 seconds"); app.exit(1); }, 90000);

async function run() {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "refraction-agent-preview-"));
  const profile = path.join(root, "profile");
  await fs.mkdir(profile);
  app.setPath("userData", profile);
  const documents = path.join(root, "Documents");
  await fs.mkdir(documents);
  app.setPath("documents", documents);
  // Exercise real path validation without launching user applications on CI.
  shell.openPath = async (file) => { openedPaths.push(file); return ""; };
  const downloads = path.join(root, "Downloads");
  const other = path.join(root, "other-workspace");
  await fs.mkdir(path.join(downloads, "子目录"), { recursive: true });
  const downloadsReal = await fs.realpath(downloads);
  await fs.mkdir(other);
  await fs.writeFile(path.join(root, "outside.txt"), "跨工作区文件预览");
  await fs.writeFile(path.join(downloads, "下载说明.md"), "本地预览测试");
  await fs.writeFile(path.join(downloads, "自适应页面.html"), `<!doctype html><html><head><style>html,body{width:1600px;height:1500px}.fixed-content{width:1400px;height:1200px}</style></head><body><main class="fixed-content">宽高自适应测试</main><button id="interactive">运行脚本</button><form id="offline-form"><button type="submit">提交本地表单</button></form><script>
    window.addEventListener('load',()=>requestAnimationFrame(()=>parent.postMessage({type:'preview-ready',origin:location.origin,innerHeight,bodyHeight:document.body.getBoundingClientRect().height},'*')));
    document.querySelector('#interactive').addEventListener('click',()=>parent.postMessage({type:'preview-clicked'},'*'));
    document.querySelector('#offline-form').addEventListener('submit',event=>parent.postMessage({type:'form-submit',defaultPrevented:event.defaultPrevented},'*'));
    document.querySelector('#offline-form').requestSubmit();
    setTimeout(()=>document.querySelector('#interactive').click(),50);
  </script></body></html>`);
  await fs.writeFile(path.join(downloads, "子目录", "子目录文件.txt"), "nested");
  await fs.writeFile(path.join(other, "其他工作区.txt"), "other");
  const sourceRoot = path.resolve(__dirname, "..");
  const ipcBundle = path.join(root, "ipc.cjs");
  await build({ entryPoints: [path.join(sourceRoot, "src/main/ipc.ts")], outfile: ipcBundle,
    bundle: true, platform: "node", format: "cjs", external: ["electron"],
    alias: { "@shared": path.join(sourceRoot, "src/shared") }, logLevel: "silent" });
  const storeBundle = path.join(root, "store.cjs");
  await build({ entryPoints: [path.join(sourceRoot, "src/main/store.ts")], outfile: storeBundle,
    bundle: true, platform: "node", format: "cjs", external: ["electron"],
    alias: { "@shared": path.join(sourceRoot, "src/shared") }, logLevel: "silent" });
  const attachmentBundle = path.join(root, "attachments.cjs");
  await build({ entryPoints: [path.join(sourceRoot, "src/shared/attachments.ts")], outfile: attachmentBundle,
    bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  const preload = path.join(root, "preload.cjs");
  await fs.writeFile(preload, `const {contextBridge,ipcRenderer}=require('electron');
const eventListeners=new Set();
const maximizeListeners=new Set();
const windowControlCalls=[];
let maximized=false;
contextBridge.exposeInMainWorld('refractionAgent', {
 isWindows:true,
 invoke: command => ipcRenderer.invoke('refraction-agent:cmd', command),
 onEvent: callback => { const listener=(_event,data)=>callback(data); eventListeners.add(listener); ipcRenderer.on('refraction-agent:event',listener); return ()=>{eventListeners.delete(listener);ipcRenderer.removeListener('refraction-agent:event',listener);} },
 onUpdateStatus: callback => { const listener=(_event,data)=>callback(data); ipcRenderer.on('refraction-agent:update',listener); return ()=>ipcRenderer.removeListener('refraction-agent:update',listener); },
 minimizeWindow:()=>windowControlCalls.push('minimize'),
 toggleMaximizeWindow:()=>{windowControlCalls.push('toggle-maximize');maximized=!maximized;for(const callback of maximizeListeners)callback(maximized)},
 closeWindow:()=>windowControlCalls.push('close'),
 onWindowMaximized:callback=>{maximizeListeners.add(callback);return()=>maximizeListeners.delete(callback)}
});
contextBridge.exposeInMainWorld('refractionAgentTest', { emit: envelope => { for (const listener of eventListeners) listener(null,envelope); }, windowControlCalls:()=>windowControlCalls });`);

  await app.whenReady();
  const { Store } = require(storeBundle);
  const { buildPromptWithAttachments, presentUserMessage } = require(attachmentBundle);
  let preferences = new Store();
  await preferences.load();
  win = new BrowserWindow({ width: 1280, height: 840, show: false,
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const failures = [];
  win.webContents.on("render-process-gone", (_event, details) => failures.push(details.reason));
  const workspaces = [downloads, other].map((dir, index) => ({ path: dir, name: path.basename(dir), isDefault: !index }));
  const usage = { input: 0, output: 0, total: 0, cost: 0, contextTokens: 82800, contextWindow: 300000, contextPercent: 27.6 };
  const columns = Array.from({ length: 36 }, (_, index) => `列${index}`);
  const table = `| ${columns.join(" | ")} |\n| ${columns.map(() => "---").join(" | ")} |\n| ${columns.map(() => "测试内容").join(" | ")} |`;
  const messages = [{ role: "assistant", timestamp: 1, content: [{ type: "text", text: `${table}\n\n[下载说明](下载说明.md)\n\n[跨工作区文件](../outside.txt)\n\n\`\`\`text\n${"long-code-".repeat(200)}\n\`\`\`` }] }];
  let seq = 0;
  const deletedSessions = [];
  let slowLists = false;
  const requests = [];
  let activeSession = null;
  const snapshot = (dir, history = true) => ({ workspace: dir, sessionId: dir, sessionPath: `${dir}/session.jsonl`,
    title: dir === downloads ? "下载目录对话" : "其他对话", messages: history && dir === downloads ? messages : [],
    thinkingLevel: "off", availableThinkingLevels: ["off", "low", "medium", "high"], isStreaming: false, usage });
  const store = { workspace: downloads, defaultWorkspace: downloads, workspacePaths: [downloads, other],
    agentName: "预览回归测试", agentLogoDataUrl: null,
    get language() { return preferences.language; },
    setLanguage: (language) => preferences.setLanguage(language),
    getCredentials: () => ({}), rememberWorkspaces: () => {},
    setWorkspace: (dir) => { store.workspace = dir; } };
  const supervisor = { setWorkspace: () => {}, request: async (command) => {
    if (command.type === "session.create") {
      activeSession = { ...snapshot(command.workspace, false), sessionId: "dashboard-generation", sessionPath: path.join(command.workspace, "dashboard-generation.jsonl"), messages: [] };
      return activeSession;
    }
    if (command.type === "bootstrap") return { workspace: downloads, state: snapshot(downloads, false), sessions: [
      { path: path.join(downloads, "older-session.jsonl"), id: "older-download", title: "旧下载目录对话", cwd: downloads, updatedAt: 1000, messageCount: 1 },
      { path: path.join(other, "newer-session.jsonl"), id: "newer-other", title: "较新的其他工作区对话", cwd: other, updatedAt: 2000, messageCount: 1 },
    ], models: [{ provider: "mock", id: "mock-1", name: "Mock", contextWindow: 300000, reasoning: false, available: true }], providers: [], credentials: ["mock"], permissionMode: "default" };
    if (command.type === "attachment.resolve") {
      if (!activeSession || activeSession.sessionId !== command.sessionId) throw new Error("当前对话已切换");
      const match = activeSession.messages.find((message) => message.role === "user" && message.timestamp === command.timestamp);
      const reference = match && presentUserMessage(match.content.map((block) => block.text ?? "").join("" )).attachments[command.index];
      if (!reference?.path) throw new Error("不是当前对话中的附件");
      return { path: reference.path };
    }
    if (command.type === "session.list") return [];
    if (command.type === "skill.available") return [];
    if (command.type === "skill.list") return { skills: [], diagnostics: [] };
    if (command.type === "workspace.switch") {
      const state = snapshot(command.path);
      activeSession = state;
      // The real worker flushes session_state before its command reply. Make that
      // ordering deterministic, keeping the main-process workspace old until ack.
      win.webContents.send("refraction-agent:event", { seq: ++seq, sessionId: state.sessionId, ts: Date.now(), event: { kind: "session_state", state } });
      await sleep(120);
      return state;
    }
    throw new Error(`Unexpected test command: ${command.type}`);
  } };
  const { registerIpc } = require(ipcBundle);
  registerIpc(store, supervisor, () => win);
  const { ipcMain } = require("electron");
  const handle = ipcMain._invokeHandlers.get("refraction-agent:cmd");
  ipcMain.removeHandler("refraction-agent:cmd");
  ipcMain.handle("refraction-agent:cmd", async (event, command) => {
    if (command.type === "session.delete") {
      deletedSessions.push(command.path);
      return { deleted: true, active: false, state: snapshot(downloads, false) };
    }
    if (command.type === "thinking.set") {
      activeSession = { ...snapshot(store.workspace), thinkingLevel: command.level };
      return activeSession;
    }
    if (command.type === "permission.set") return { permissionMode: command.mode };
    if (command.type === "prompt.editSend") {
      requests.push({ type: command.type, entryId: command.entryId, text: command.text });
      return { accepted: true };
    }
    if (command.type === "prompt.send") {
      requests.push({ type: command.type, text: command.text });
      return { accepted: true };
    }
    if (command.type === "workspace.files.list") {
      requests.push({ workspace: store.workspace, path: command.path });
      if (slowLists) { slowLists = false; await sleep(300); return { entries: [{ name: "过期目录结果.txt", path: "stale.txt", kind: "file", size: 1 }] }; }
    }
    return handle(event, command);
  });

  const evaluate = (body, ...args) => win.webContents.executeJavaScript(`(${body})(${args.map((arg) => JSON.stringify(arg)).join(",")})`)
    .catch((error) => { throw new Error(`Renderer evaluation failed: ${body}`, { cause: error }); });
  async function waitFor(body, ...args) {
    for (let i = 0; i < 400; i++) { if (await evaluate(body, ...args)) return; await sleep(25); }
    throw new Error(`Condition timed out after 10 seconds: ${body}\n${await evaluate(() => document.body.innerText)}`);
  }
  const panelHas = (name) => Array.from(document.querySelectorAll(".workspace-preview-entry")).some((entry) => entry.textContent.includes(name));
  const clickEntry = (name) => Array.from(document.querySelectorAll(".workspace-preview-entry")).find((entry) => entry.textContent.includes(name))?.click();
  async function switchTo(dir, expected) {
    const before = requests.length;
    await evaluate((dir) => document.querySelector(`.workspace-group-label[title="${dir}"]`).click(), dir);
    await waitFor((dir) => document.querySelector(".workspace-preview-path")?.textContent === dir && !document.querySelector(".workspace-group-label[disabled]"), dir);
    await waitFor(panelHas, expected);
    assert.ok(requests.length > before, "Switching must reload the directory");
    assert.deepEqual(requests.slice(before), [{ workspace: dir, path: "." }], "Read the target root only after the workspace switch is committed");
  }
  async function assertVisible() {
    const bounds = await evaluate(() => {
      const panel = document.querySelector(".workspace-preview").getBoundingClientRect();
      return { left: panel.left, right: panel.right, width: panel.width, viewport: window.innerWidth };
    });
    assert.ok(bounds.left >= 0 && bounds.width >= 279 && bounds.right <= bounds.viewport + 1, `Panel must fit inside the window: ${JSON.stringify(bounds)}`);
  }

  await win.loadFile(path.join(sourceRoot, "out/renderer/index.html"));
  await waitFor(() => document.querySelector(".dashboard-generation-guide") !== null);
  await waitFor(() => document.querySelector(".window-controls") !== null);
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector(".titlebar")).webkitAppRegion), "drag", "The Windows titlebar should remain draggable");
  await evaluate(() => document.querySelector('.window-control[aria-label="最小化"]').click());
  await evaluate(() => document.querySelector('.window-control[aria-label="最大化"]').click());
  await waitFor(() => document.querySelector('.window-control[aria-label="还原"]') !== null);
  await evaluate(() => document.querySelector('.window-control[aria-label="还原"]').click());
  await waitFor(() => document.querySelector('.window-control[aria-label="最大化"]') !== null);
  await evaluate(() => document.querySelector('.window-control[aria-label="关闭"]').click());
  assert.deepEqual(await evaluate(() => window.refractionAgentTest.windowControlCalls()), ["minimize", "toggle-maximize", "toggle-maximize", "close"], "Window controls should invoke minimize, maximize/restore, and close in order");
  assert.equal(await evaluate(() => document.querySelector(".primary-nav button.active")?.textContent), "工作台", "App must open on the dashboard");
  assert.equal(await evaluate(() => document.querySelector(".workspace-card") === null), true, "Sidebar must not duplicate the workspace indicator");
  assert.equal(await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).some((button) => button.textContent === "对话")), false, "Conversation history already lives under each workspace");
  await evaluate(() => document.querySelector(".sidebar-profile").click());
  await evaluate(() => Array.from(document.querySelectorAll(".settings-popover button")).find((button) => button.textContent.includes("显示与字体")).click());
  await waitFor(() => document.querySelector(".appearance-language-card select") !== null);
  await evaluate(() => { const select = document.querySelector(".appearance-language-card select"); select.value = "en"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  await waitFor(() => document.querySelector(".appearance-language-card strong")?.textContent === "Interface language");
  assert.equal(await evaluate(() => document.documentElement.lang), "en");
  assert.equal(await evaluate(() => document.querySelector(".new-session")?.textContent), "New chat", "Language changes must update existing navigation immediately");
  preferences = new Store();
  await preferences.load();
  assert.equal(preferences.language, "en", "Language preference must survive a fresh Store instance");
  await win.loadFile(path.join(sourceRoot, "out/renderer/index.html"));
  await waitFor(() => document.querySelector(".primary-nav button.active")?.textContent === "Dashboard");
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "Skills").click());
  await waitFor(() => document.querySelector(".skill-empty strong")?.textContent === "No Skills imported yet");
  await evaluate(() => document.querySelector(".new-session").click());
  await waitFor(() => document.querySelector(".composer-shell textarea")?.placeholder.startsWith("Give "));
  assert.equal(await evaluate(() => document.querySelector(".thinking-chip > span")?.textContent), "Fast", "Reasoning labels must follow the selected language");
  assert.equal(await evaluate(() => document.querySelector(".permission-chip > span")?.textContent), "Default access");
  await evaluate(() => document.querySelector(".thinking-chip").click());
  await waitFor(() => document.querySelector(".thinking-picker .composer-choice-menu") !== null);
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector(".thinking-picker .composer-choice-menu")).borderRadius), "14px", "Thinking choices should use the rounded model-menu surface");
  assert.equal(await evaluate(() => document.querySelector('.thinking-picker [role="option"][aria-selected="true"] > span')?.textContent), "Fast");
  await evaluate(() => Array.from(document.querySelectorAll(".thinking-picker [role=option]")).find((option) => option.textContent.includes("Light")).click());
  await waitFor(() => document.querySelector(".thinking-chip > span")?.textContent === "Light");
  await evaluate(() => document.querySelector(".permission-chip").click());
  await waitFor(() => document.querySelector(".permission-picker .composer-choice-menu") !== null);
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector(".permission-picker .composer-choice-menu")).borderRadius), "14px", "Permission choices should use the rounded model-menu surface");
  assert.equal(await evaluate(() => document.querySelector('.permission-picker [role="option"][aria-selected="true"] > span')?.textContent), "Default access");
  await evaluate(() => Array.from(document.querySelectorAll(".permission-picker [role=option]")).find((option) => option.textContent.includes("Full access")).click());
  await waitFor(() => document.querySelector(".permission-chip > span")?.textContent === "Full access");
  await evaluate(() => document.querySelector(".permission-chip").click());
  await evaluate(() => Array.from(document.querySelectorAll(".permission-picker [role=option]")).find((option) => option.textContent.includes("Default access")).click());
  await waitFor(() => document.querySelector(".permission-chip > span")?.textContent === "Default access");
  await evaluate(() => document.querySelector(".sidebar-profile").click());
  await evaluate(() => Array.from(document.querySelectorAll(".settings-popover button")).find((button) => button.textContent.includes("Display & Font")).click());
  await waitFor(() => document.querySelector(".appearance-language-card select")?.value === "en");
  await evaluate(() => { const select = document.querySelector(".appearance-language-card select"); select.value = "zh-CN"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  await waitFor(() => document.querySelector(".new-session")?.textContent === "新建对话");
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "工作台").click());
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "Skills")?.click());
  await waitFor(() => document.querySelector(".skill-settings-page") !== null);
  assert.equal(await evaluate(() => document.querySelector(".settings-directory") === null), true, "Skills management must open outside the settings directory");
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "工作台")?.click());
  await waitFor(() => document.querySelector(".dashboard-generation-guide") !== null);
  await evaluate(() => document.querySelector(".new-session")?.click());
  await waitFor(() => document.querySelector(".preview-toggle") !== null);
  assert.equal(await evaluate(() => document.querySelector(".workspace-preview") === null), true, "Workspace preview must start closed");
  await evaluate(() => {
    const input = document.querySelector(".composer-shell textarea");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(input, "立即刷新排序测试");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".send-button").click();
  });
  await waitFor(() => document.querySelector(".workspace-group .session-item .session-title")?.textContent.includes("立即刷新排序测试"));
  assert.equal(await evaluate(() => document.querySelector(".workspace-group .workspace-group-label span")?.textContent), "默认工作区", "Sending a prompt should immediately move its workspace group ahead of groups with older activity");
  assert.match(await evaluate(() => document.querySelector(".workspace-group .session-item .session-meta")?.textContent), /后台运行中/);
  const meterPlacement = await evaluate(() => {
    const meter = document.querySelector(".context-meter-wrap");
    const picker = meter?.nextElementSibling;
    return !!picker && picker.classList.contains("model-picker") && !!picker.querySelector(".model-chip");
  });
  assert.equal(meterPlacement, true, "Context meter must sit immediately before model selection");
  await evaluate(() => document.querySelector(".model-chip").click());
  await waitFor(() => document.querySelector(".model-menu") !== null);
  const modelMenu = await evaluate(() => ({
    chip: document.querySelector(".model-chip").textContent.trim(),
    label: document.querySelector(".model-group-label").textContent.trim(),
    option: document.querySelector(".model-option").textContent.trim(),
  }));
  assert.equal(modelMenu.chip, "选择模型", "The collapsed model chip must not include the channel name");
  assert.equal(modelMenu.label, "mock", "The channel name appears as the group header when the menu is open");
  assert.equal(modelMenu.option, "Mock", "Models are listed under their channel");
  await evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await waitFor(() => document.querySelector(".model-menu") === null);
  await evaluate(() => document.querySelector(".context-meter").click());
  await waitFor(() => document.querySelector(".context-meter-popover") !== null);
  assert.match(await evaluate(() => document.querySelector(".context-meter-popover").textContent.replace(/\s+/g, " ")), /28%82\.8k \/ 300\.0k tokens/);
  await evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await waitFor(() => document.querySelector(".context-meter-popover") === null);
  await evaluate(() => document.querySelector(".context-meter").click());
  await evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await waitFor(() => document.querySelector(".context-meter-popover") === null);
  await evaluate(() => document.querySelector(".preview-toggle")?.click());
  await waitFor(panelHas, "下载说明.md");
  const emitAgent = async (seq, payload) => evaluate((seq, payload, sessionId) => window.refractionAgentTest.emit({ seq, sessionId, ts: Date.now(), event: { kind: "agent", payload } }), seq, payload, "dashboard-generation");
  await emitAgent(1, { type: "agent_start" });
  const assistantTimestamp = Date.now();
  await emitAgent(2, { type: "message_end", message: { id: "streamed-user", role: "user", timestamp: assistantTimestamp - 1, content: [{ type: "text", text: "请生成一个贪吃蛇游戏。" }] } });
  const assistantText = { type: "text", text: "现在开始写入贪吃蛇游戏。" };
  const firstDraft = { type: "toolCall", id: "streamed-write", name: "write", arguments: { path: "snake.html", content: "<!doctype html>\n<html>" } };
  await emitAgent(3, { type: "message_update", message: { id: "streamed-assistant", role: "assistant", timestamp: assistantTimestamp, content: [firstDraft] }, assistantMessageEvent: { type: "toolcall_delta" } });
  await waitFor(() => document.querySelector(".tool.preparing .tool-summary")?.textContent.includes("snake.html"));
  assert.equal(await evaluate(() => {
    const user = Array.from(document.querySelectorAll(".msg.user")).find((node) => node.textContent.includes("请生成一个贪吃蛇游戏。"));
    const tool = document.querySelector(".tool");
    return !!user && !!tool && !!(user.compareDocumentPosition(tool) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), true, "A tool card received before the first text token must follow its user turn");
  await emitAgent(4, { type: "message_update", message: { id: "streamed-assistant", role: "assistant", timestamp: assistantTimestamp, content: [assistantText, firstDraft] }, assistantMessageEvent: { type: "text_delta" } });
  const assertToolUnderAssistant = () => evaluate(() => {
    const assistant = Array.from(document.querySelectorAll(".msg.assistant")).find((node) => node.textContent.includes("现在开始写入贪吃蛇游戏。"));
    const tool = document.querySelector(".tool");
    return !!assistant && !!tool && !!(assistant.compareDocumentPosition(tool) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  assert.equal(await assertToolUnderAssistant(), true, "Streaming write card must stay below its assistant reply");
  const finalDraft = { ...firstDraft, arguments: { path: "snake.html", content: "<!doctype html>\n<html>\n<body>" } };
  await emitAgent(5, { type: "message_update", message: { id: "streamed-assistant", role: "assistant", timestamp: assistantTimestamp, content: [assistantText, finalDraft] }, assistantMessageEvent: { type: "toolcall_delta" } });
  assert.equal(await evaluate(() => document.querySelector(".tool.preparing .tool-body") === null), true, "Tool details must stay collapsed by default while the tool is preparing");
  await evaluate(() => document.querySelector(".tool.preparing .tool-head")?.click());
  await waitFor(() => document.querySelector(".tool.preparing .tool-file-progress") !== null);
  assert.equal(await evaluate(() => document.querySelector(".tool.preparing .tool-file-progress")?.textContent.replace(/\s+/g, " ").trim()), "正在生成内容约 3 行");
  assert.match(await evaluate(() => document.querySelector(".tool.preparing .tool-live-code")?.textContent), /<body>/);
  await emitAgent(6, { type: "tool_execution_start", toolCallId: "streamed-write", toolName: "write", args: finalDraft.arguments });
  await waitFor(() => document.querySelector(".tool.running .tool-summary")?.textContent.includes("正在写入文件"));
  await emitAgent(7, { type: "tool_execution_end", toolCallId: "streamed-write", toolName: "write", result: { content: [{ type: "text", text: "Successfully wrote to snake.html" }] }, isError: false });
  await waitFor(() => document.querySelector(".chat-file-changes")?.textContent.includes("snake.html"));
  await emitAgent(8, { type: "message_end", message: { id: "streamed-assistant", role: "assistant", timestamp: assistantTimestamp, content: [assistantText, finalDraft] } });
  await waitFor(() => document.querySelector(".msg.assistant")?.textContent.includes("现在开始写入贪吃蛇游戏。"));
  assert.equal(await assertToolUnderAssistant(), true, "Write card must keep its position after the assistant reply is settled");
  assert.match(await evaluate(() => document.querySelector(".chat-file-changes")?.textContent.replace(/\s+/g, " ").trim()), /snake\.html.*写入 · 3 行/);
  await emitAgent(9, { type: "agent_settled", aborted: false });
  await emitAgent(10, { type: "message_end", message: { id: "editable-user", role: "user", timestamp: Date.now(), sessionEntryId: "entry-editable-user", content: [{ type: "text", text: "请解释这个生成结果。" }] } });
  await waitFor(() => !!Array.from(document.querySelectorAll(".msg.user")).find((node) => node.textContent.includes("请解释这个生成结果。")));
  await evaluate(() => Array.from(document.querySelectorAll(".msg.user")).find((node) => node.textContent.includes("请解释这个生成结果。")).querySelector('button[aria-label="复制消息"]').click());
  assert.equal(await clipboard.readText(), "请解释这个生成结果。", "User message copy should write visible text to the system clipboard");
  await evaluate(() => Array.from(document.querySelectorAll(".msg.user")).find((node) => node.textContent.includes("请解释这个生成结果。")).querySelector('button[aria-label="编辑并重新发送"]').click());
  await waitFor(() => document.querySelector(".message-editing textarea") !== null);
  assert.equal(await evaluate(() => document.querySelector(".message-editing textarea").value), "请解释这个生成结果。");
  assert.match(await evaluate(() => document.querySelector(".inline-edit-footer").textContent), /编辑后将从此处重新开始对话/);
  await evaluate(() => {
    const input = document.querySelector(".message-editing textarea");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(input, "请解释修改后的生成结果。");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await evaluate(() => document.querySelector(".inline-edit-submit").click());
  for (let i = 0; i < 160 && !requests.some((request) => request.type === "prompt.editSend"); i++) await sleep(25);
  assert.ok(requests.some((request) => request.type === "prompt.editSend"), "Editing a user message should send the edit command to the worker");
  assert.deepEqual(requests.findLast((request) => request.type === "prompt.editSend"), { type: "prompt.editSend", entryId: "entry-editable-user", text: "请解释修改后的生成结果。" });
  const attachmentTimestamp = Date.now();
  const attachmentPrompt = buildPromptWithAttachments("查看这个文件", [{ name: "下载说明.md", path: path.join(downloadsReal, "下载说明.md") }]).text;
  activeSession.messages.push({ role: "user", timestamp: attachmentTimestamp, content: [{ type: "text", text: attachmentPrompt }] });
  await emitAgent(11, { type: "message_end", message: { id: "sent-file-reference", role: "user", timestamp: attachmentTimestamp, content: [{ type: "text", text: attachmentPrompt }] } });
  await waitFor(() => document.querySelector(".msg-attachment-open")?.textContent.includes("下载说明.md"));
  openedPaths.length = 0;
  await evaluate(() => document.querySelector(".msg-attachment-open").click());
  for (let i = 0; i < 160 && !openedPaths.includes(path.join(downloadsReal, "下载说明.md")); i++) await sleep(25);
  assert.ok(openedPaths.includes(path.join(downloadsReal, "下载说明.md")), "A sent attachment in a user message must open through the system application");
  await evaluate(clickEntry, "子目录");
  await waitFor(panelHas, "子目录文件.txt");
  await switchTo(other, "其他工作区.txt");
  await switchTo(downloads, "下载说明.md");
  await assertVisible();
  const initialPreviewWidth = 360;
  assert.equal(await evaluate(() => Number(document.querySelector(".workspace-preview").getBoundingClientRect().width)), initialPreviewWidth);
  await evaluate(() => {
    const separator = document.querySelector('[aria-label="调整文件预览面板宽度"]');
    const bounds = separator.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    separator.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 9, clientX: x }));
  });
  await sleep(50);
  assert.equal(await evaluate(() => document.querySelector(".workspace-preview-resize-overlay") !== null), true, "Dragging should put a transparent input shield above embedded preview iframes");
  await evaluate(() => {
    const overlay = document.querySelector(".workspace-preview-resize-overlay");
    overlay.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 9, clientX: document.querySelector(".workspace-preview").getBoundingClientRect().left - 110 }));
    overlay.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 9 }));
  });
  await waitFor((expected) => Math.round(document.querySelector(".workspace-preview").getBoundingClientRect().width) === expected, initialPreviewWidth + 110);
  assert.equal(await evaluate(() => document.querySelector(".workspace-preview-resize-overlay") === null), true, "The temporary iframe shield should be removed when resizing ends");
  assert.equal(await evaluate(() => localStorage.getItem("refraction-agent.workspacePreviewWidth")), String(initialPreviewWidth + 110));
  await evaluate(() => {
    window.__htmlPreviewMessages = [];
    window.addEventListener("message", (event) => {
      if (event.source === document.querySelector("#workspace-html-preview")?.contentWindow) window.__htmlPreviewMessages.push({ origin: event.origin, data: event.data });
    });
  });
  await evaluate(clickEntry, "自适应页面.html");
  await waitFor(() => !!document.querySelector("#workspace-html-preview"));
  await waitFor(() => window.__htmlPreviewMessages?.some((message) => message.data?.type === "preview-clicked"));
  await waitFor(() => window.__htmlPreviewMessages?.some((message) => message.data?.type === "preview-ready"));
  await waitFor(() => window.__htmlPreviewMessages?.some((message) => message.data?.type === "form-submit"));
  const htmlBounds = await evaluate(() => {
    const iframe = document.querySelector("#workspace-html-preview");
    const content = document.querySelector(".workspace-preview-content");
    const ready = window.__htmlPreviewMessages.find((message) => message.data?.type === "preview-ready");
    const clicked = window.__htmlPreviewMessages.find((message) => message.data?.type === "preview-clicked");
    const formSubmit = window.__htmlPreviewMessages.find((message) => message.data?.type === "form-submit");
    return { iframeWidth: iframe.clientWidth, iframeHeight: iframe.clientHeight,
      contentHeight: content.clientHeight, sandbox: iframe.getAttribute("sandbox"),
      readyOrigin: ready?.origin, documentOrigin: ready?.data.origin,
      documentHeight: ready?.data.bodyHeight, documentViewport: ready?.data.innerHeight,
      clickedOrigin: clicked?.origin,
      formDefaultPrevented: formSubmit?.data.defaultPrevented,
      csp: iframe.srcdoc.match(/default-src 'none'[^\"]+/)?.[0] };
  });
  assert.ok(htmlBounds.documentOrigin === "null", `Sandboxed HTML must have an opaque origin: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.sandbox.includes("allow-scripts") && htmlBounds.sandbox.includes("allow-forms") && !htmlBounds.sandbox.includes("allow-same-origin"), `HTML sandbox must allow local script/form handlers without same-origin access: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.csp?.includes("connect-src 'none'"), `Offline HTML must not connect to network resources: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.csp?.includes("form-action 'none'"), `Native form submission must stay disabled: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.clickedOrigin === "null", `Interactive script should run inside the opaque sandbox: ${JSON.stringify(htmlBounds)}`);
  assert.equal(htmlBounds.formDefaultPrevented, true, `Offline form handlers should run while their default navigation is blocked: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.iframeHeight >= htmlBounds.contentHeight - 2, `HTML iframe must fill the preview container: ${JSON.stringify(htmlBounds)}`);
  assert.ok(htmlBounds.documentHeight >= htmlBounds.documentViewport - 2, `HTML document must fill the iframe viewport: ${JSON.stringify(htmlBounds)}`);
  await evaluate(() => document.querySelector('[aria-label="返回文件列表"]').click());
  await waitFor(panelHas, "下载说明.md");
  for (let i = 0; i < 3; i++) {
    await evaluate(() => document.querySelector(".preview-toggle").click());
    await waitFor(() => !document.querySelector(".workspace-preview"));
    await evaluate(() => document.querySelector(".preview-toggle").click());
    await waitFor(panelHas, "下载说明.md");
    await assertVisible();
  }
  await evaluate(() => document.querySelector(".preview-toggle").click());
  await waitFor(() => !document.querySelector(".workspace-preview"));
  openedPaths.length = 0;
  await evaluate(() => Array.from(document.querySelectorAll(".markdown a")).find((link) => link.textContent === "下载说明").click());
  await waitFor(() => document.querySelector(".workspace-preview-file-title")?.textContent.includes("下载说明.md"));
  await waitFor(() => document.querySelector(".workspace-preview-content")?.textContent.includes("本地预览测试"));
  assert.deepEqual(openedPaths, [], "Answer file links should preview in the right panel without launching an app");
  await evaluate(() => Array.from(document.querySelectorAll(".markdown a")).find((link) => link.textContent === "跨工作区文件").click());
  await waitFor(() => document.querySelector(".workspace-preview-file-title")?.textContent.includes("outside.txt"));
  await waitFor(() => document.querySelector(".workspace-preview-content")?.textContent.includes("跨工作区文件预览"));
  assert.equal(await evaluate(() => document.querySelector(".workspace-preview-path")?.textContent), downloads, "Cross-workspace previews must keep the active workspace unchanged");
  await evaluate(() => document.querySelector('[aria-label="返回文件列表"]').click());
  await waitFor(panelHas, "下载说明.md");
  const outsideFile = path.join(root, "outside.txt");
  await evaluate(async (file) => window.refractionAgent.invoke({ type: "workspace.file.read", path: file }), outsideFile);
  await evaluate(async (file) => window.refractionAgent.invoke({ type: "workspace.file.open", path: file }), outsideFile);
  assert.ok(openedPaths.includes(await fs.realpath(outsideFile)), "An explicitly opened local file can reach the system application from any workspace");

  slowLists = true;
  await evaluate(() => document.querySelector('[aria-label="刷新文件列表"]').click());
  await switchTo(other, "其他工作区.txt");
  await sleep(350);
  assert.equal(await evaluate(panelHas, "过期目录结果.txt"), false, "Late results from the old workspace must be ignored");
  await switchTo(downloads, "下载说明.md");
  win.setSize(920, 620);
  await sleep(50);
  await assertVisible();
  // The dashboard always reads the default workspace, even while another workspace is active.
  await switchTo(other, "其他工作区.txt");
  const openDashboard = () => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "工作台")?.click();
  await evaluate(openDashboard);
  await waitFor(() => document.querySelector(".dashboard-generation-guide") !== null);
  assert.equal(await evaluate(() => document.querySelector(".workspace-indicator")?.title), downloads, "Dashboard header must show the default workspace");
  assert.match(await evaluate(() => document.querySelector(".dashboard-generation-guide").textContent), /personal-dashboard\.html/);
  assert.equal(await evaluate(() => document.querySelector(".dashboard-fixed-preview iframe") === null), true, "Other HTML files must not replace the fixed dashboard");
  await evaluate(() => document.querySelector(".dashboard-generation-guide .primary")?.click());
  await waitFor(() => document.querySelector(".composer-shell textarea")?.value.includes("personal-dashboard.html"));
  assert.equal(store.workspace, downloads, "Generation must start a conversation in the default workspace");
  assert.match(await evaluate(() => document.querySelector(".composer-shell textarea").value), /完全离线运行/);
  await evaluate(() => {
    window.__dashboardDataResults = [];
    window.addEventListener("message", (event) => {
      if (event.source === document.querySelector(".dashboard-fixed-preview iframe")?.contentWindow && event.data?.type === "dashboard-data-smoke") window.__dashboardDataResults.push(event.data);
    });
  });
  const dashboardFixture = `<!doctype html><html><head><title>My dashboard</title></head><body>Personal dashboard fixture<form id="save-form"><input name="title" value="Persisted dashboard item"><button type="submit">保存</button></form><script>
    document.querySelector('#save-form').addEventListener('submit',async(event)=>{try{let value=await dashboardData.get('smoke-task');if(!value){value={title:new FormData(event.target).get('title')};await dashboardData.set('smoke-task',value)};await dashboardData.set('smoke-temporary',{discard:true});await dashboardData.delete('smoke-temporary');const removed=await dashboardData.get('smoke-temporary');const keys=await dashboardData.keys();parent.postMessage({type:'dashboard-data-smoke',value,removed,keys,defaultPrevented:event.defaultPrevented},'*')}catch(error){parent.postMessage({type:'dashboard-data-smoke',error:error.message},'*')}});
    document.querySelector('#save-form').requestSubmit();
  </script></body></html>`;
  await fs.writeFile(path.join(downloads, "personal-dashboard.html"), dashboardFixture);
  await evaluate(openDashboard);
  await waitFor(() => document.querySelector(".dashboard-fixed-preview iframe") !== null);
  assert.ok(await evaluate(() => document.querySelector('[aria-label="在对话中调整工作台"]') !== null), "An existing dashboard should offer a quiet edit action");
  await waitFor(() => window.__dashboardDataResults?.length === 1);
  const firstDashboardData = await evaluate(() => window.__dashboardDataResults[0]);
  assert.equal(firstDashboardData.error, undefined, `Dashboard data API should be available: ${JSON.stringify(firstDashboardData)}`);
  assert.deepEqual(firstDashboardData.value, { title: "Persisted dashboard item" });
  assert.equal(firstDashboardData.removed, null, "Dashboard data API should remove persisted values");
  assert.equal(firstDashboardData.defaultPrevented, true, "Dashboard form submission should run its local save handler without navigating");
  assert.ok(firstDashboardData.keys.includes("smoke-task"));
  const storedDashboardData = JSON.parse(await fs.readFile(path.join(downloads, ".refraction-agent", "dashboard", "data.json"), "utf8"));
  assert.deepEqual(storedDashboardData.values["smoke-task"], firstDashboardData.value, "Dashboard data must be written under the workspace's private app directory");
  assert.equal(await evaluate(async (workspace) => {
    try { await window.refractionAgent.invoke({ type: "dashboard.data.get", workspace, key: "smoke-task" }); return false; }
    catch { return true; }
  }, other), true, "Dashboard data IPC must reject requests bound to another workspace");
  await evaluate(() => document.querySelector('[aria-label="重新载入工作台"]')?.click());
  await waitFor(() => window.__dashboardDataResults?.length === 2);
  assert.deepEqual(await evaluate(() => window.__dashboardDataResults[1].value), firstDashboardData.value, "Dashboard data must survive preview reloads");
  assert.equal(await evaluate(() => document.querySelector(".dashboard-generation-guide") === null), true);
  assert.match(await evaluate(() => document.querySelector(".dashboard-fixed-preview iframe").srcdoc), /Personal dashboard fixture/);
  await fs.writeFile(path.join(downloads, "personal-dashboard.html"), "<!doctype html><head></head><body>Updated personal dashboard</body>");
  await evaluate(() => document.querySelector('[aria-label="重新载入工作台"]')?.click());
  await waitFor(() => document.querySelector(".dashboard-fixed-preview iframe")?.srcdoc.includes("Updated personal dashboard"));
  const dashboardBounds = await evaluate(() => {
    const page = document.querySelector(".dashboard-page").getBoundingClientRect();
    const frame = document.querySelector(".dashboard-fixed-preview iframe").getBoundingClientRect();
    return { pageWidth: page.width, pageHeight: page.height, frameWidth: frame.width, frameHeight: frame.height };
  });
  assert.ok(dashboardBounds.frameWidth >= dashboardBounds.pageWidth - 28, "Dashboard HTML should fill the available width");
  assert.ok(dashboardBounds.frameHeight >= dashboardBounds.pageHeight - 60, "Dashboard HTML should occupy the content area below the compact toolbar");
  const deletableSession = { path: path.join(downloads, "deletable-session.jsonl"), cwd: downloads, title: "右键删除测试对话", updatedAt: Date.now(), messageCount: 2, isStreaming: false };
  seq = Math.max(seq, 11);
  await evaluate((sessions, seq) => window.refractionAgentTest.emit({ seq, ts: Date.now(), event: { kind: "sessions_changed", sessions } }), [deletableSession], seq + 1);
  await waitFor(() => Array.from(document.querySelectorAll(".session-item .session-title")).some((item) => item.textContent.includes("右键删除测试对话")));
  await evaluate(() => {
    window.confirm = () => true;
    const row = Array.from(document.querySelectorAll(".session-item")).find((item) => item.textContent.includes("右键删除测试对话"));
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 160, clientY: 410 }));
  });
  await waitFor(() => Array.from(document.querySelectorAll(".session-context-menu button")).some((button) => button.textContent.includes("删除对话")));
  await evaluate(() => Array.from(document.querySelectorAll(".session-context-menu button")).find((button) => button.textContent.includes("删除对话")).click());
  await waitFor(() => !Array.from(document.querySelectorAll(".session-item .session-title")).some((item) => item.textContent.includes("右键删除测试对话")));
  assert.deepEqual(deletedSessions, [deletableSession.path], "Conversation context menu should delete only the selected session");
  await evaluate(() => document.querySelector('[aria-label="在对话中调整工作台"]')?.click());
  await waitFor(() => document.querySelector(".composer-shell textarea")?.value.includes("我的调整需求："));
  assert.ok((await evaluate(() => document.querySelector(".composer-shell textarea").value)).includes(path.join(downloads, "personal-dashboard.html")), "The edit prompt must target the existing dashboard in the default workspace");
  await fs.rm(path.join(downloads, "personal-dashboard.html"));
  await evaluate((seq) => window.refractionAgentTest.emit({ seq, ts: Date.now(), event: { kind: "models", models: [] } }), seq + 2);
  await evaluate(openDashboard);
  await waitFor(() => document.querySelector(".dashboard-generation-guide .primary")?.textContent.includes("先连接模型"));
  await evaluate(() => document.querySelector(".dashboard-generation-guide .primary").click());
  await waitFor(() => document.querySelector(".settings-directory button.active")?.textContent === "模型与渠道");
  assert.deepEqual(failures, []);
  console.log("PASS workspace preview and chat progress: language switching/persistence, nested-folder navigation, repeated workspace switches, file links, streamed write args/line counts, completed file-change summary, dashboard persistence, conversation context deletion, HTML sandbox/fit, and 1280/920px layout.");
}

run().then(() => app.exit(0)).catch((error) => { console.error(error); app.exit(1); }).finally(async () => {
  clearTimeout(timeout);
  shell.openPath = originalOpenPath;
  if (win && !win.isDestroyed()) win.destroy();
  if (root) await fs.rm(root, { recursive: true, force: true });
});
