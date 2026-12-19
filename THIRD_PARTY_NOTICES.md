# Third-party notices / 第三方致谢

Zheguang uses the open-source projects below. Their names, copyrights, and license terms remain with their respective authors. The repository does not claim affiliation with any listed project. This file records direct runtime and build dependencies plus bundled third-party Skills; transitive dependencies may have their own notices in `node_modules` and in published package archives.

Zheguang 使用了下列开源项目和随应用提供的第三方 Skills。项目名称、版权和许可证条款仍归各自作者所有；本项目不代表与这些项目存在官方关联。本文件记录直接运行时、构建依赖和内置 Skills；传递依赖可能有自己的 notices，发布时应同时保留依赖包中的许可文件。

| Component | Use in Zheguang | License | Source |
| --- | --- | --- | --- |
| [Pi coding agent](https://github.com/earendil-works/pi) (`@earendil-works/pi-coding-agent`) | Agent session/runtime, streaming model calls, tools, and Skills loading | MIT | [source](https://github.com/earendil-works/pi/tree/main/packages/coding-agent) |
| [OpenCode Browse](https://github.com/anomalyco/browse) (`@opencode/browse`, optional user-installed MCP server and browser extension) | Optional local MCP service for controlled access to a user's paired browser | MIT | [source](https://github.com/anomalyco/browse); downloaded on demand from npm and not bundled with Zheguang |
| [Anthropic frontend-design Skill](https://github.com/anthropics/skills/tree/c82f95b/skills/frontend-design) | Bundled UI design guidance | Apache-2.0 | [source at c82f95b](https://github.com/anthropics/skills/tree/c82f95b/skills/frontend-design); license included beside the Skill |
| [Vercel web-design-guidelines Skill](https://github.com/vercel-labs/agent-skills/tree/18e8440/skills/web-design-guidelines) | Bundled offline UI and accessibility review guidance | MIT (declared in upstream README) | [source at 18e8440](https://github.com/vercel-labs/agent-skills/tree/18e8440/skills/web-design-guidelines); local MIT text is included because upstream has no standalone license file; guidelines snapshot pinned to [434b7f9](https://github.com/vercel-labs/web-interface-guidelines/tree/434b7f91364665f2f733b310ec54809bf8f37937) |
| [Superpowers verification-before-completion Skill](https://github.com/obra/superpowers/tree/522986d/skills/verification-before-completion) | Bundled verification workflow | MIT | [source at 522986d](https://github.com/obra/superpowers/tree/522986d/skills/verification-before-completion); license included beside the Skill |
| Personal library Skill | Locally authored guidance for saving user-requested conversation content into the workspace library | MIT, under this repository's license | `resources/builtin-skills/personal-library/SKILL.md` |
| [Electron](https://github.com/electron/electron) | Desktop shell and secure IPC boundary | MIT | [source](https://github.com/electron/electron) |
| [React](https://github.com/facebook/react) / React DOM | Renderer UI | MIT | [source](https://github.com/facebook/react) |
| [Zustand](https://github.com/pmndrs/zustand) | Renderer state management | MIT | [source](https://github.com/pmndrs/zustand) |
| [React Markdown](https://github.com/remarkjs/react-markdown), [remark-gfm](https://github.com/remarkjs/remark-gfm), [rehype-sanitize](https://github.com/rehypejs/rehype-sanitize) | Markdown rendering, tables, and HTML sanitization | MIT | Linked project repositories |
| [react-doc-viewer](https://github.com/cyntler/react-doc-viewer) | Local document preview adapters | Apache-2.0 | [source](https://github.com/cyntler/react-doc-viewer) |
| [PDF.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | Offline PDF rendering | Apache-2.0 | [source](https://github.com/mozilla/pdf.js) |
| [Zod](https://github.com/colinhacks/zod) | IPC input validation | MIT | [source](https://github.com/colinhacks/zod) |
| [TypeBox](https://github.com/sinclairzx81/typebox) | Tool and schema definitions | MIT | [source](https://github.com/sinclairzx81/sinclair-typebox) |
| [Vite](https://github.com/vitejs/vite), [electron-vite](https://github.com/alex8088/electron-vite), [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | Development server and bundling | MIT | Linked project repositories |
| [TypeScript](https://github.com/microsoft/TypeScript) | Type checking and compilation | Apache-2.0 | [source](https://github.com/microsoft/TypeScript) |
| [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) type packages | Type definitions for Node.js and React | MIT | [source](https://github.com/DefinitelyTyped/DefinitelyTyped) |
| [esbuild](https://github.com/evanw/esbuild) | Build tooling used by electron-vite and workspace preview checks | MIT | [source](https://github.com/evanw/esbuild) |

## Pi attribution / Pi 致谢

Pi is the central agent engine used by this application. Zheguang supplies the Electron shell, workspace UI, local file and memory integration, approval settings, and project-specific wiring around that engine. We thank the Pi maintainers and contributors for releasing and maintaining the runtime under the MIT License. Please see the linked Pi repository for its current copyright and license text.

Pi 是Zheguang 使用的核心 Agent 引擎。折光在其基础上提供 Electron 桌面壳、工作区界面、本地文件和记忆集成、授权设置以及项目专属连接逻辑。感谢 Pi 的维护者和贡献者在 MIT 许可证下发布并维护该运行时；具体版权和许可证文本请以 Pi 仓库中的最新内容为准。

## License handling / 许可证说明

Third-party licenses above apply to the corresponding dependencies. Zheguang itself is released under the MIT License (see `LICENSE`). When distributing builds, keep the dependency licenses and notices required by their terms.

上表许可证只适用于对应依赖。折光本身采用 MIT 许可证，见根目录 `LICENSE`。发布版本时，请按依赖许可证要求一并保留许可文本和 notices。
