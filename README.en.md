# Refraction Agent

**简体中文：** [README.md](README.md)

Refraction Agent is a locally running desktop AI workspace for macOS, Windows, and Linux. It brings multi-workspace chat, file previews, project memory, and Agent Skills together. Connect a model service compatible with the OpenAI or Anthropic APIs and inspect optional request diagnostics.

> This project is in early development, and configuration or features may change. Pushing a version tag triggers GitHub Actions to build macOS, Windows, and Linux installers. The installers are currently unsigned and macOS notarization is not configured.

## Features

- Manage conversations across workspaces. Agent tasks continue in the background when you switch to another conversation.
- Open a workspace in the system file manager.
- Stream responses and tool activity, including files being generated or edited and line counts.
- Browse and preview workspace files in a resizable side panel. Local HTML runs in a sandbox with network access disabled.
- Manage global Skills: import, enable, disable, or remove them. Workspace Skills live in `.refraction-agent/skills/`.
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

`npm run build` creates the Electron main process, preload script, and renderer. Run `npm run dist:mac`, `npm run dist:win`, or `npm run dist:linux` on the corresponding operating system to build installers. Push a `v*` tag matching the version in `package.json` to run verification, build installers for each platform, and create a GitHub Release. See [CONTRIBUTING.md](CONTRIBUTING.md) for details. Code signing, notarization, and automatic updates are not configured yet.

## Model setup

Open **Settings → Models & Providers** and configure a service compatible with the OpenAI or Anthropic APIs. Credentials are encrypted with Electron `safeStorage` in the local app data directory. If the operating system does not provide secure storage, the app falls back to local plaintext storage and logs a notice.

For local development, start the mock provider:

```sh
npm run mock-llm
```

Set the provider URL to `http://127.0.0.1:8787/v1`, choose the OpenAI-compatible API, and enter any test key.

## Workspaces and Skills

The dashboard always reads `personal-dashboard.html` from the default workspace root. If the file is missing, the dashboard offers a generation guide. Its action creates a conversation in the default workspace and fills in a suggested prompt for you to edit and send. You can also ask the Agent to create or update this file yourself. Return to the dashboard or refresh it to load the result. HTML supports offline script interaction, with network access and browser persistent storage unavailable.

The app creates `.refraction-agent/` in each workspace:

Choose any system folder as the default directory for new conversations in **Settings → Workspaces**, or restore the app's default directory. Existing conversations and files are not moved. Adjust the overall app text size in **Settings → Display & Font**. The Windows installer includes a page for choosing the installation directory.

```text
your-workspace/
└── .refraction-agent/
    ├── MEMORY.md
    └── skills/
        └── skill-name/
            └── SKILL.md
```

Skills follow the Agent Skills format: put a `SKILL.md` with YAML frontmatter in its own directory and include at least `name` and `description`. Import global Skills from **Settings → Skills**. A workspace Skill takes precedence over a global Skill with the same name. Project memory and Skills are ordinary files that you can inspect, back up, or commit. Only use third-party Skills you trust.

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

Conversation history, workspace memory, model configuration, and logs are stored locally. Model requests are sent to the model provider you configure. Full authorization automatically approves tool calls; enable it only when you understand the workspace and the effect of those tools. Workspace previews are confined to the workspace root. HTML previews use an isolated iframe with network connections disabled.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines. Third-party licenses and acknowledgements are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

Released under the [MIT License](LICENSE).
