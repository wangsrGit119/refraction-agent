# Zheguang

**简体中文：** [README.zh-CN.md](README.zh-CN.md)

Zheguang is a locally running desktop AI workspace for macOS, Windows, and Linux. It brings multi-workspace chat, file previews, project memory, and Agent Skills together. Connect a model service compatible with the OpenAI or Anthropic APIs and inspect optional request diagnostics.

> This project is in early development, and configuration or features may change. Pushing a version tag triggers GitHub Actions to build macOS, Windows, and Linux installers. The installers are currently unsigned and macOS notarization is not configured.

## Screenshots

**Chat with workspace file preview**

![Chat with workspace file preview](docs/screenshots/chat.png)

**Dashboard**

![Personal dashboard](docs/screenshots/dashboard.png)

| Models & Providers | Skills & MCP |
| --- | --- |
| ![Models and providers](docs/screenshots/models.png) | ![Skills and MCP](docs/screenshots/skills.png) |

## Features

- Manage conversations across workspaces. Agent tasks continue in the background when you switch to another conversation.
- Give conversations a concise title based on the first request, and show elapsed time and approximate token usage for each answer. A desktop notification appears when a task finishes while the app is in the background.
- Open a workspace in the system file manager.
- Stream responses and tool activity, including files being generated or edited and line counts.
- Browse and preview workspace files in a resizable side panel. Local HTML runs in a sandbox with network access disabled.
- Manage global Skills: import, enable, disable, or remove them. Workspace Skills live in `.refraction-agent/skills/`.
- Built-in Skills for interface design, UI guideline reviews, and completion checks. They work offline and can be disabled individually.
- Optional MCP management for OpenCode Browse. It is off by default and can use your paired browser and its existing logins after you install the local service and browser extension.
- A Library page for local Markdown organized by work, learning, life, health, finance, and other. The built-in library Skill files content when you ask to save it.
- Switch the interface between Simplified Chinese and English. Changes apply immediately and are saved locally.
- Manually check GitHub for new versions in Settings. Windows/Linux can download an update and install it after you choose to restart; unsigned macOS builds open the release page for manual installation.
- Keep optional project memory in `.refraction-agent/MEMORY.md`; global credentials stay in the app data directory.
- Review risk-based tool approvals, with default confirmation and full authorization modes.
- Optional request diagnostics are off by default and omit chat content, API keys, and request headers.
- Attach UTF-8 text files up to 1 MiB and images. Other files are passed as path context for the Agent to read. Up to 8 files can be attached at once, with a 16 MiB combined image limit.

## Open-source acknowledgements

This project uses the [Pi coding agent](https://github.com/earendil-works/pi) as its Agent runtime for sessions, streaming model calls, tools, and Skills loading. Electron, React, PDF.js, Markdown tooling, and the other dependencies provide the desktop UI and local preview pieces around it. We thank the Pi maintainers and all open-source contributors. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the direct dependency list, roles, licenses, and source links.

## Requirements

- Node.js 22.19 or later
- npm (use the repository's `package-lock.json`)
- A desktop environment on macOS, Windows, or Linux

## Development

```sh
npm ci
npm run dev
```

Build and preview the production app:

```sh
npm run build
npm start
```

Regenerate the README screenshots (sample data, English UI) after a build:

```sh
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/readme-screenshots.cjs
```

`npm run build` creates the Electron main process, preload script, and renderer. Run `npm run dist:mac`, `npm run dist:win`, or `npm run dist:linux` on the corresponding operating system to build installers. Push a `v*` tag matching the version in `package.json` to run verification, build platform installers and update metadata, and create a GitHub Release. Updates are never checked automatically: click “Check for updates” in Settings. Windows/Linux users can then download an update and choose when to restart and install. Unsigned macOS clients open the release page for manual installation. Since `v0.1.6` does not include an updater, upgrading from it to the first updater-enabled version requires a manual download. See [CONTRIBUTING.md](CONTRIBUTING.md) for details. Code signing and macOS notarization are not configured.

## Model setup

Open **Settings → Models & Providers** and configure a service compatible with the OpenAI or Anthropic APIs. Credentials are encrypted with Electron `safeStorage` in the local app data directory. If the operating system does not provide secure storage, the app falls back to local plaintext storage and logs a notice.

For local development, start the mock provider:

```sh
npm run mock-llm
```

Set the provider URL to `http://127.0.0.1:8787/v1`, choose the OpenAI-compatible API, and enter any test key.

## Workspaces and Skills

The dashboard always reads `personal-dashboard.html` from the default workspace root. If the file is missing, the dashboard offers a generation guide that opens a conversation with a suggested prompt. When a dashboard exists, **Adjust** opens a prompt that asks the Agent to read and preserve the existing layout and data before changing it. Dashboard HTML supports offline scripts, but cannot access the network or browser storage. The app injects an async `window.dashboardData` API with `get(key)`, `set(key, value)`, `delete(key)`, and `keys()` for persistent data. JSON is stored in `.refraction-agent/dashboard/data.json` and survives refreshes and restarts. Keys may contain ASCII letters, digits, and `._:-`; each value is limited to 256 KB, total storage to 5 MB, and 2,000 keys.

Choose any system folder as the default directory for new conversations in **Settings → Workspaces**, or restore the app's default directory. Existing conversations and files are not moved. In **Settings → Display & Font**, adjust the overall app text size or switch between Simplified Chinese and English. Your language choice is retained after a restart. The Windows installer includes a page for choosing the installation directory.

The app creates `.refraction-agent/` in each workspace. The personal library lives separately in Documents and is shared across workspaces on this device:

```text
your-workspace/
└── .refraction-agent/
    ├── MEMORY.md
    ├── dashboard/
    │   └── data.json
    └── skills/
        └── skill-name/
            └── SKILL.md
```

The personal library is stored in the system Documents folder at `折光/资料库/<category>/YYYY-MM-DD-short-title.md`, using UTF-8 Markdown. It is shared across workspaces on this device and easy to find and back up. Categories are 工作, 学习, 生活, 健康, 财务, and 其他. When you ask to save conversation content, the agent can select the library Skill from context without adding it manually. Clicking a workspace file reference in an answer opens it with the system's default application.

Skills follow the Agent Skills format: put a `SKILL.md` with YAML frontmatter in its own directory and include at least `name` and `description`. Built-ins include Anthropic's interface design Skill, Vercel's UI guideline review, Superpowers' verification-before-completion, and an automatic personal library Skill. They work offline and can be enabled or disabled individually on the standalone **Skills** page; built-in entries cannot be removed. You can also import global Skills. A workspace Skill takes precedence over a global Skill with the same name. Project memory and Skills are ordinary files that you can inspect, back up, or commit. Only use third-party Skills you trust. Sources and licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Open **Skills → MCP** to install the optional Browse server or import an `mcp.json` file used by Pi and other MCP clients. Imported servers remain disabled until you enable each one; local stdio servers can run programs with your user permissions, so only import servers you trust. MCP headers and environment values are stored with Electron `safeStorage` when the OS supports it. Remove imported servers from the same page. The app downloads the current Browse binary from npm into its own application data folder and verifies the package's SHA-512 integrity. It does not edit your shell PATH or other Agent configurations. Install the Browse extension in a supported browser, pair it from this page, then enable the MCP. Uninstalling Browse removes Zheguang's local service and relay state; the browser extension remains installed. Browser actions use real tabs and signed-in sessions; interactive actions follow Zheguang's tool permission setting. Page contents and screenshots the Agent reads may be sent to your configured model provider. Browse is MIT-licensed and maintained by [Anomaly](https://github.com/anomalyco/browse); Zheguang is an independent MCP client and is not affiliated with OpenCode. Browse requires internet access for installation and web browsing. Its Windows binary is currently unsigned and Smart App Control may block it on some Windows systems. Automatic binary updates are disabled; use **Check for updates** on the MCP page and choose when to install.

The Pi SDK enables automatic context compaction by default. With the current SDK settings, it compacts when estimated context exceeds the model limit minus 16,384 tokens and aims to keep the latest 20,000 tokens. The summary is stored in that conversation's history. This differs from long-term memory: workspace memory lives in `.refraction-agent/MEMORY.md`, while global memory lives in `memory/MEMORY.md` under the app data directory. Both are added to the system prompt as background, up to 6,000 characters each. Workspace memory takes precedence over global memory, and the current user instruction takes precedence over both.

The repository includes an importable [code review Skill example](examples/skills/code-review/SKILL.md).

## Checks

```sh
npm run typecheck
npm run build
npm run test:request-debug
npm run test:composer-prompt
npm run worker:smoke
npm run smoke:skills
npm run smoke:session-delete
npm run smoke:workspace-preview
```

`smoke:session-delete` starts a loopback mock server; `smoke:workspace-preview` launches an Electron window. Restricted containers may block local ports or GUI processes, preventing those smoke checks from running there.

## Privacy and security

Conversation history, workspace memory, model configuration, and logs are stored locally. Model requests are sent to the model provider you configure. GitHub Releases is contacted only when you manually check for updates; downloaded installers contain app files only and do not upload chats, credentials, or workspace contents. Full authorization automatically approves tool calls; enable it only when you understand the workspace and the effect of those tools. Workspace previews are confined to the workspace root. HTML previews use an isolated iframe with network connections disabled.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines. Third-party licenses and acknowledgements are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

Released under the [MIT License](LICENSE).
