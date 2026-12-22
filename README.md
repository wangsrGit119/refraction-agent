# Zheguang

**简体中文：** [README.zh-CN.md](README.zh-CN.md)

Zheguang is a local-first desktop workspace for working with an AI agent. The agent can build and adjust a personal dashboard, retain project context, produce files you can continue editing, and save useful conversation content in a Markdown library shared across workspaces. Chats, project files, and previews come together in one place.

Available for macOS, Windows, and Linux. Connect a model service compatible with the OpenAI or Anthropic APIs.

> This project is in early development. Installers are unsigned, and macOS notarization is not configured.

## Screenshots

**Chat and workspace file preview**

![Chat and workspace file preview](docs/screenshots/chat.png)

**Personal dashboard**

![Personal dashboard](docs/screenshots/dashboard.png)

| Models & Providers | Skills & MCP |
| --- | --- |
| ![Models and providers](docs/screenshots/models.png) | ![Skills and MCP](docs/screenshots/skills.png) |

## What sets it apart

- **A workspace of your own.** Ask the agent to create or adjust `personal-dashboard.html` in the default workspace. Dashboard data stays on your device across restarts. It runs offline and cannot access the network.
- **Project context stays with the workspace.** Project memory and Skills are ordinary files you can inspect, back up, or move with the project.
- **Chats stay connected to their artifacts.** Generated and edited files can be previewed beside the conversation, including PDFs offline. Editing an earlier message also restores files to the version from before that turn.
- **Keep the useful parts.** Ask the agent to save something to the library and it becomes a dated, categorized Markdown file. The library is shared across workspaces on this device and is easy to back up or move.

## Get started

Requires Node.js 22.19 or later and a desktop environment on macOS, Windows, or Linux.

```sh
npm ci
npm run dev
```

After launch, open **Settings → Models & Providers** to configure an OpenAI or Anthropic API-compatible service and API key. Credentials are stored in the local app data directory. Model requests go to the provider you configure.

## Local files

Project memory, workspace Skills, and dashboard data live in each workspace's `.refraction-agent/` directory. They are ordinary files you can inspect, back up, and put under version control:

```text
your-workspace/
└── .refraction-agent/
    ├── MEMORY.md
    ├── dashboard/data.json
    └── skills/
```

The library lives in the system Documents folder at `折光/资料库/`. It uses UTF-8 Markdown and is shared across workspaces on this device. Model configuration and conversation history are stored in local app data.

## Skills and MCP

Skills follow the Agent Skills format. Built-in Skills work offline, and you can import global Skills. Project Skills live with project files; use third-party Skills only when you trust their contents. Sources and licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

MCP is optional. Imported servers stay disabled until enabled; local stdio servers run with your user permissions, so only enable servers you trust. Browse operates real browser tabs, and page contents may be sent to your configured model provider. Browse is maintained by [Anomaly](https://github.com/anomalyco/browse) under the MIT License. Zheguang is an independent MCP client and is not affiliated with OpenCode.

## Development

```sh
npm ci
npm run dev
npm run typecheck
npm run build
```

Build installers on the corresponding operating system with `npm run dist:mac`, `npm run dist:win`, or `npm run dist:linux`. Pushing a `v*` tag matching `package.json` triggers GitHub Actions to verify and publish installers for each platform. See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines.

## Privacy and security

Chats, memory, configuration, and logs are stored locally. The HTML dashboard and workspace HTML previews run in isolated environments with network access disabled. Full authorization automatically approves tool calls; enable it only when you understand their effects.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for dependency licenses and acknowledgements.

## License

Released under the [MIT License](LICENSE).
