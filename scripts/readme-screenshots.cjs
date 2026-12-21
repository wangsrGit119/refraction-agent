// Regenerates the README screenshots in docs/screenshots using realistic sample
// data and the production renderer. Run after `npm run build`:
//   ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/readme-screenshots.cjs
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { app, BrowserWindow } = require("electron");

const WIDTH = 1440;
const HEIGHT = 1040;

const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Personal dashboard</title>
<style>
  :root { color-scheme: light; --bg:#fafafa; --card:#ffffff; --line:#e7e7e7; --fg:#1f1f1f; --muted:#737373; --soft:#f3f3f3; }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; background: var(--bg); color: var(--fg); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "PingFang SC", "Microsoft YaHei UI", sans-serif; }
  body { padding: 34px 40px 40px; font-size: 15px; line-height: 1.5; font-weight: 500; }
  .wrap { max-width: 1040px; margin: 0 auto; }
  header { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin-bottom: 26px; }
  .eyebrow { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); font-weight: 600; margin-bottom: 6px; }
  h1 { margin: 0; font-size: 30px; line-height: 1.2; font-weight: 650; letter-spacing: -.02em; }
  .date { color: var(--muted); font-size: 14px; white-space: nowrap; }
  .grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 18px; align-items: start; }
  .col { display: grid; gap: 18px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 20px 22px; }
  .card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .card-head h2 { margin: 0; font-size: 14px; font-weight: 650; letter-spacing: .01em; }
  .card-head span { color: var(--muted); font-size: 12.5px; }
  .task { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; border-top: 1px solid var(--soft); }
  .task:first-of-type { border-top: 0; padding-top: 2px; }
  .check { flex: 0 0 auto; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px; border: 1.5px solid #bdbdbd; display: grid; place-items: center; font-size: 12px; color: #fff; }
  .task.done .check { background: #262626; border-color: #262626; }
  .task.done .label { color: var(--muted); text-decoration: line-through; }
  .task .label { flex: 1; min-width: 0; font-size: 14.5px; }
  .task small { display: block; margin-top: 2px; color: var(--muted); font-size: 12.5px; font-weight: 500; }
  .add { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 9px 12px; border: 1px dashed #d4d4d4; border-radius: 9px; color: var(--muted); font-size: 13.5px; }
  .note { margin: 0; color: #3f3f3f; font-size: 14px; line-height: 1.75; }
  .note strong { color: var(--fg); font-weight: 650; }
  .note-meta { margin-top: 12px; color: var(--muted); font-size: 12px; }
  .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin-top: 4px; }
  .day { display: grid; gap: 6px; justify-items: center; color: var(--muted); font-size: 11.5px; }
  .bar { width: 100%; height: 46px; border-radius: 7px; background: var(--soft); display: flex; align-items: flex-end; overflow: hidden; }
  .bar i { display: block; width: 100%; background: #2f2f2f; border-radius: 7px 7px 0 0; }
  .bar.quiet i { background: #bdbdbd; }
  .rows { display: grid; gap: 9px; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13.5px; color: #3f3f3f; }
  .row span:last-child { color: var(--muted); font-variant-numeric: tabular-nums; }
  @media (max-width: 760px) { body { padding: 22px; } .grid { grid-template-columns: 1fr; } header { flex-direction: column; align-items: flex-start; gap: 6px; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <div class="eyebrow">Personal dashboard</div>
      <h1>Good evening, Alex</h1>
    </div>
    <div class="date">Monday, December 21</div>
  </header>
  <div class="grid">
    <div class="col">
      <section class="card">
        <div class="card-head"><h2>Today</h2><span>2 of 4 done</span></div>
        <div class="task done"><span class="check">✓</span><div class="label">Review the pricing page hero on mobile<small>atlas-web · reviewed at 16:20</small></div></div>
        <div class="task done"><span class="check">✓</span><div class="label">Send the weekly update to the team<small>Studio notes · sent at 11:05</small></div></div>
        <div class="task"><span class="check"></span><div class="label">Prepare questions for tomorrow's design review<small>atlas-web · 30 min</small></div></div>
        <div class="task"><span class="check"></span><div class="label">Book the dentist appointment<small>Personal · before Friday</small></div></div>
        <div class="add">＋ Add a task</div>
      </section>
      <section class="card">
        <div class="card-head"><h2>This week</h2><span>Focus time</span></div>
        <div class="week">
          <div class="day"><div class="bar"><i style="height:62%"></i></div>Mon</div>
          <div class="day"><div class="bar"><i style="height:88%"></i></div>Tue</div>
          <div class="day"><div class="bar quiet"><i style="height:40%"></i></div>Wed</div>
          <div class="day"><div class="bar"><i style="height:74%"></i></div>Thu</div>
          <div class="day"><div class="bar"><i style="height:96%"></i></div>Fri</div>
          <div class="day"><div class="bar quiet"><i style="height:18%"></i></div>Sat</div>
          <div class="day"><div class="bar quiet"><i style="height:12%"></i></div>Sun</div>
        </div>
      </section>
    </div>
    <div class="col">
      <section class="card">
        <div class="card-head"><h2>Notes</h2><span>Updated today</span></div>
        <p class="note">Ask Maya to confirm the new annual plan copy before <strong>Thursday's launch review</strong>. Keep the trust badges below the CTA on small screens.</p>
        <div class="note-meta">Saved locally · atlas-web</div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Quick links</h2><span>Workspace</span></div>
        <div class="rows">
          <div class="row"><span>Pricing page source</span><span>src/pages/Pricing.tsx</span></div>
          <div class="row"><span>Design tokens</span><span>src/styles/pricing.css</span></div>
          <div class="row"><span>Release notes draft</span><span>docs/release-0.2.md</span></div>
        </div>
      </section>
    </div>
  </div>
</div>
</body>
</html>`;

const README_FIXTURE = `# Atlas Web

Marketing site for Atlas, built with React, Vite and Tailwind CSS.

## Getting started

\`\`\`sh
npm install
npm run dev
\`\`\`

## Project structure

- \`src/pages\` — route-level pages
- \`src/components\` — shared UI components
- \`src/styles\` — design tokens and Tailwind layers

## Scripts

- \`npm run dev\` — start the local dev server
- \`npm run build\` — build for production
- \`npm run test\` — run the Vitest suite
`;

const dataUrl = (mime, text) => `data:${mime};base64,${Buffer.from(text, "utf8").toString("base64")}`;

function buildData() {
  const now = Date.now();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const atlas = "/Users/alex/Projects/atlas-web";
  const notes = "/Users/alex/Projects/studio-notes";
  const documents = "/Users/alex/Documents";
  const activeSession = `${atlas}/.refraction-agent/sessions/pricing-hero.jsonl`;
  const base = now - 14 * minute;

  const assistantReply = `Fixed the hero layout on small screens in \`src/pages/Pricing.tsx\`:

- Stacked the headline, plan toggle, and CTA below 640px so nothing overflows.
- Reduced the hero padding from 96px to 48px on mobile; desktop spacing is unchanged.
- Moved the trust badges under the CTA to keep the primary action above the fold.

The 641–1024px breakpoint now uses a single column with a 64px gap, and wider screens are unchanged.

Want me to run the visual snapshot tests next?`;

  const messages = [
    {
      id: "msg-user-1",
      role: "user",
      timestamp: base,
      content: [{ type: "text", text: "Fix the pricing page hero on mobile. Keep the copy and the current visual style." }],
    },
    {
      id: "msg-assistant-1",
      role: "assistant",
      timestamp: base + 1200,
      stopReason: "stop",
      content: [
        { type: "text", text: "I'll check the pricing page markup and its styles first." },
        {
          type: "toolCall",
          id: "call-edit-1",
          name: "edit",
          arguments: { path: "src/pages/Pricing.tsx", edits: [{ oldText: "hero", newText: "hero-mobile" }, {}, {}] },
        },
      ],
    },
    {
      id: "msg-tool-1",
      role: "toolResult",
      toolCallId: "call-edit-1",
      timestamp: base + 4000,
      isError: false,
      content: [{ type: "text", text: "Successfully replaced 3 blocks in src/pages/Pricing.tsx." }],
    },
    {
      id: "msg-assistant-2",
      role: "assistant",
      timestamp: base + 9000,
      stopReason: "stop",
      taskMetrics: { durationMs: 18200, inputTokens: 18450, outputTokens: 1180, totalTokens: 19630 },
      content: [{ type: "text", text: assistantReply }],
    },
  ];

  return {
    bootstrap: {
      workspace: atlas,
      agentName: "Zheguang",
      agentLogo: null,
      defaultWorkspace: documents,
      fontScale: 100,
      language: "en",
      workspaces: [
        { path: atlas, name: "atlas-web", isDefault: false },
        { path: notes, name: "studio-notes", isDefault: false },
        { path: documents, name: "Documents", isDefault: true },
      ],
      state: {
        workspace: atlas,
        sessionId: "sess-pricing",
        sessionPath: activeSession,
        title: "Fix pricing page on mobile",
        model: { provider: "anthropic", id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
        messages,
        thinkingLevel: "off",
        availableThinkingLevels: ["off", "low", "medium", "high"],
        isStreaming: false,
        usage: { input: 27570, output: 1592, total: 19630, cost: 0.14, contextTokens: 68400, contextWindow: 200000, contextPercent: 34.2 },
      },
      sessions: [
        { path: activeSession, id: "sess-pricing", title: "Fix pricing page on mobile", cwd: atlas, updatedAt: now - 12 * minute, messageCount: 8 },
        { path: `${atlas}/.refraction-agent/sessions/billing-toggle.jsonl`, id: "sess-billing", title: "Add annual billing toggle", cwd: atlas, updatedAt: now - 5 * hour, messageCount: 12 },
        { path: `${atlas}/.refraction-agent/sessions/webhook-retries.jsonl`, id: "sess-webhook", title: "Fix checkout webhook retries", cwd: atlas, updatedAt: now - 26 * hour, messageCount: 16 },
        { path: `${notes}/.refraction-agent/sessions/release-notes.jsonl`, id: "sess-notes", title: "Draft release notes for v0.2", cwd: notes, updatedAt: now - 3 * hour, messageCount: 6 },
        { path: `${notes}/.refraction-agent/sessions/content-calendar.jsonl`, id: "sess-calendar", title: "Outline Q1 content calendar", cwd: notes, updatedAt: now - 49 * hour, messageCount: 10 },
        { path: `${documents}/.refraction-agent/sessions/quarterly-planning.jsonl`, id: "sess-planning", title: "Quarterly planning notes", cwd: documents, updatedAt: now - 30 * hour, messageCount: 4 },
        { path: `${documents}/.refraction-agent/sessions/offsite-ideas.jsonl`, id: "sess-offsite", title: "Ideas for the team offsite", cwd: documents, updatedAt: now - 72 * hour, messageCount: 7 },
      ],
      models: [
        { provider: "local-gateway", id: "llama-3.3-70b", name: "Llama 3.3 70B", contextWindow: 131072, reasoning: false, available: true },
        { provider: "anthropic", id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", contextWindow: 200000, reasoning: true, available: true },
        { provider: "anthropic", id: "claude-opus-4-1", name: "Claude Opus 4.1", contextWindow: 200000, reasoning: true, available: true },
        { provider: "openai", id: "gpt-5.1", name: "GPT-5.1", contextWindow: 400000, reasoning: true, available: true },
        { provider: "openai", id: "gpt-5.1-mini", name: "GPT-5.1 mini", contextWindow: 400000, reasoning: true, available: true },
      ],
      providers: [
        { id: "local-gateway", name: "Local Gateway", baseUrl: "https://llm.studio.internal/v1", api: "openai-completions", custom: true, modelCount: 2, available: true, hasKey: true, enabled: true },
        { id: "anthropic", name: "Anthropic", baseUrl: "https://api.anthropic.com", custom: false, modelCount: 3, available: true, hasKey: true, enabled: true },
        { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", custom: false, modelCount: 4, available: true, hasKey: true, enabled: true },
        { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", custom: false, modelCount: 3, available: false, hasKey: false, enabled: false },
      ],
      credentials: ["local-gateway", "anthropic", "openai"],
      requestDebug: { enabled: false, entries: [], limit: 200 },
      permissionMode: "default",
    },
    dashboard: {
      path: "personal-dashboard.html",
      name: "personal-dashboard.html",
      kind: "document",
      dataUrl: dataUrl("text/html", DASHBOARD_HTML),
    },
    files: {
      ".": {
        entries: [
          { name: "src", path: "src", kind: "directory", size: 0 },
          { name: "docs", path: "docs", kind: "directory", size: 0 },
          { name: "public", path: "public", kind: "directory", size: 0 },
          { name: "README.md", path: "README.md", kind: "file", size: 4180 },
          { name: "package.json", path: "package.json", kind: "file", size: 1264 },
          { name: "tailwind.config.ts", path: "tailwind.config.ts", kind: "file", size: 892 },
        ],
      },
    },
    previews: {
      "README.md": {
        path: "README.md",
        name: "README.md",
        kind: "document",
        dataUrl: dataUrl("text/plain", README_FIXTURE),
      },
    },
    skills: {
      directory: "/Users/alex/.zheguang/skills",
      diagnostics: [],
      skills: [
        { name: "frontend-design", description: "", path: "/app/skills/frontend-design", enabled: true, source: "builtin" },
        { name: "web-design-guidelines", description: "", path: "/app/skills/web-design-guidelines", enabled: true, source: "builtin" },
        { name: "verification-before-completion", description: "", path: "/app/skills/verification-before-completion", enabled: true, source: "builtin" },
        { name: "code-review", description: "Review a diff for bugs, edge cases, and missing tests before merging.", path: "/Users/alex/.zheguang/skills/code-review", enabled: true, source: "imported" },
        { name: "release-checklist", description: "Verify changelog, version, and build artifacts before tagging a release.", path: "/Users/alex/.zheguang/skills/release-checklist", enabled: false, source: "imported" },
      ],
    },
    browse: { installed: false, enabled: false, busy: false, relayRunning: false, pairedBrowsers: [] },
  };
}

function buildPreload(data) {
  return `const { contextBridge } = require("electron");
const DATA = ${JSON.stringify(data)};
const listeners = new Set();
const updateListeners = new Set();
const maximizeListeners = new Set();
contextBridge.exposeInMainWorld("refractionAgent", {
  isWindows: false,
  invoke: async (command) => {
    switch (command.type) {
      case "bootstrap": return DATA.bootstrap;
      case "update.status": return null;
      case "dashboard.file.read": return DATA.dashboard;
      case "workspace.files.list": return DATA.files[command.path || "."] || { entries: [] };
      case "workspace.file.read": return DATA.previews[command.path] || { path: command.path, name: command.path.split("/").pop(), kind: "unsupported", message: "This file type has no built-in preview." };
      case "skill.list": return DATA.skills;
      case "mcp.browse.status": return DATA.browse;
      case "mcp.servers.list": return [];
      default: return null;
    }
  },
  onEvent: (callback) => { listeners.add(callback); return () => listeners.delete(callback); },
  onUpdateStatus: (callback) => { updateListeners.add(callback); return () => updateListeners.delete(callback); },
  minimizeWindow: () => {},
  toggleMaximizeWindow: () => {},
  closeWindow: () => {},
  onWindowMaximized: (callback) => { maximizeListeners.add(callback); return () => maximizeListeners.delete(callback); },
});
contextBridge.exposeInMainWorld("refractionAgentTest", {
  emit: (envelope) => { for (const listener of listeners) listener(envelope); },
});
`;
}

async function run() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "zheguang-readme-shots-"));
  const profile = path.join(root, "profile");
  await fs.mkdir(profile);
  app.setPath("userData", profile);

  const data = buildData();
  const preload = path.join(root, "preload.cjs");
  await fs.writeFile(preload, buildPreload(data));
  const outputDir = path.resolve(__dirname, "..", "docs", "screenshots");
  await fs.mkdir(outputDir, { recursive: true });

  await app.whenReady();
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    backgroundColor: "#fafafa",
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  const evaluate = (body, ...args) => win.webContents.executeJavaScript(`(${body})(${args.map((arg) => JSON.stringify(arg)).join(",")})`);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function waitFor(body, ...args) {
    for (let i = 0; i < 400; i++) {
      if (await evaluate(body, ...args)) return;
      await sleep(25);
    }
    throw new Error(`Timed out waiting for ${body}`);
  }
  async function capture(name) {
    await sleep(500);
    const image = await win.webContents.capturePage();
    const size = image.getSize();
    const file = path.join(outputDir, name);
    await fs.writeFile(file, image.toPNG());
    const stat = await fs.stat(file);
    console.log(`${name}: ${size.width}x${size.height}, ${(stat.size / 1024).toFixed(0)} KB`);
  }

  await win.loadFile(path.resolve(__dirname, "..", "out", "renderer", "index.html"));
  await waitFor(() => document.querySelector(".msg.user") !== null);
  await waitFor(() => document.querySelector(".model-chip")?.textContent.includes("Claude Sonnet 4.5"));

  // Populate this turn's file changes the same way live tool events do.
  await evaluate(() => {
    const emit = (seq, payload) => window.refractionAgentTest.emit({ seq, sessionId: "sess-pricing", ts: Date.now(), event: { kind: "agent", payload } });
    emit(1, { type: "tool_execution_end", toolCallId: "call-edit-1", toolName: "edit", args: { path: "src/pages/Pricing.tsx", edits: [{}, {}, {}] }, result: { content: [{ type: "text", text: "Successfully replaced 3 blocks in src/pages/Pricing.tsx." }] }, isError: false });
  });
  await waitFor(() => document.querySelector(".chat-file-changes") !== null);

  // 1. Chat with workspace file preview open on README.md.
  await evaluate(() => document.querySelector(".preview-toggle").click());
  await waitFor(() => document.querySelector(".workspace-preview-entry") !== null);
  await evaluate(() => Array.from(document.querySelectorAll(".workspace-preview-entry")).find((entry) => entry.textContent.includes("README.md")).click());
  await waitFor(() => document.querySelector(".workspace-markdown-preview") !== null);
  await capture("chat.png");

  // 2. Dashboard.
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "Dashboard").click());
  await waitFor(() => document.querySelector(".dashboard-fixed-preview iframe") !== null);
  await sleep(700);
  await capture("dashboard.png");

  // 3. Models & Providers.
  await evaluate(() => document.querySelector(".sidebar-profile").click());
  await evaluate(() => Array.from(document.querySelectorAll(".settings-popover button")).find((button) => button.textContent.includes("Models & Providers")).click());
  await waitFor(() => document.querySelector(".provider-row") !== null);
  await capture("models.png");

  // 4. Skills & MCP.
  await evaluate(() => Array.from(document.querySelectorAll(".primary-nav button")).find((button) => button.textContent === "Skills").click());
  await waitFor(() => document.querySelector(".skill-card") !== null);
  await capture("skills.png");

  win.destroy();
  app.quit();
}

app.whenReady().then(run).catch((error) => {
  console.error(error);
  app.exit(1);
});
