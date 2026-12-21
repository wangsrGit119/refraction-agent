# Zheguang（折光）

**English:** [README.md](README.md)

Zheguang 是一个本地运行的桌面 AI 工作台，适用于 macOS、Windows 和 Linux。它把多工作区对话、文件预览、项目记忆和 Agent Skills 放在一起；你可以连接兼容 OpenAI 或 Anthropic 协议的模型，并查看模型请求日志。

> 项目处于早期开发阶段，配置格式和功能可能继续调整。推送版本 tag 后，GitHub Actions 会构建 macOS、Windows 和 Linux 安装包；当前安装包尚未配置代码签名或公证。

## 截图

**对话与工作区文件预览**

![对话与工作区文件预览](docs/screenshots/chat.png)

**工作台**

![个人工作台](docs/screenshots/dashboard.png)

| 模型与渠道 | Skills 与 MCP |
| --- | --- |
| ![模型与渠道](docs/screenshots/models.png) | ![Skills 与 MCP](docs/screenshots/skills.png) |

## 功能

- 多工作区、多会话管理；切换对话后，其他对话中的 Agent 任务继续在后台运行。
- 对话会根据第一个问题生成简短标题；每条回答显示耗时和约计 tokens，应用在后台时任务完成会发送桌面通知。
- 右键可在系统文件管理器中打开工作区目录。
- 流式回答和工具执行进度，显示正在生成或修改的文件及行数。
- 右侧工作区浏览器和文件预览；本地 HTML 在禁用网络访问的沙箱中运行。
- 全局 Skills 管理：导入、启用、停用和移除；工作区 Skills 放在 `.refraction-agent/skills/`。
- 内置 Skills：界面设计、UI 规范检查、完成前验证；支持离线使用，可单独停用。
- 可选 MCP 管理：内置 OpenCode Browse 连接项，默认关闭；安装本地服务和浏览器扩展并完成配对后，可使用浏览器现有登录状态。
- 资料库：按工作、学习、生活、健康、财务和其他分类浏览本地 Markdown；表达保存意图时由内置 Skill 自动归档。
- 简体中文和 English 界面切换，选择即时生效并保存在本机。
- 在设置中手动检查 GitHub 上的新版本。Windows/Linux 可下载更新并在你选择重启后安装；未签名的 macOS 版本会打开发布页供手动安装。
- 可选的项目记忆，保存在 `.refraction-agent/MEMORY.md`；全局凭据保存在应用数据目录。
- 风险分级的工具操作确认，可切换默认确认与完全授权模式。
- 请求诊断日志默认关闭，开启后不记录聊天正文、API Key 或请求头。
- 附加不超过 1 MiB 的 UTF-8 文本文件和图片；其他文件作为路径上下文交给 Agent 读取。每次最多 8 个文件，图片总大小上限 16 MiB。

## 开源组件与致谢

本项目内部使用 [Pi coding agent](https://github.com/earendil-works/pi) 作为 Agent 运行时，负责会话、模型流式调用、工具和 Skills 加载；Electron、React、PDF.js、Markdown 渲染和其他依赖也为本项目提供了桌面界面与本地预览能力。感谢 Pi 维护者及所有开源项目贡献者。完整的直接依赖、用途、许可证和源码链接见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 环境要求

- Node.js 22.19 或更新版本
- npm（使用仓库中的 `package-lock.json`）
- macOS、Windows 或 Linux 桌面环境

## 开发

```sh
npm ci
npm run dev
```

生产构建并预览：

```sh
npm run build
npm start
```

构建后可重新生成 README 截图（英文界面，使用示例数据）：

```sh
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/readme-screenshots.cjs
```

`npm run build` 生成 Electron 主进程、预加载脚本和渲染界面。可用 `npm run dist:mac`、`npm run dist:win`、`npm run dist:linux` 在对应系统制作安装包。推送与 `package.json` 版本相同的 `v*` tag 后，GitHub Actions 会运行完整检查、构建各平台安装包及更新清单，并创建 GitHub Release。更新不会自动检查：用户在设置中点击“检查更新”后，Windows/Linux 可下载新版本，安装前再由用户确认重启；当前未签名的 macOS 客户端会打开发布页，安装包需要手动安装。由于 `v0.1.6` 尚无更新器，从该版本升级到首个带更新器的版本需要先手动下载安装一次。详细流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。目前未配置代码签名或 macOS 公证。

## 模型配置

启动应用后打开“设置 → 模型与渠道”，配置兼容 OpenAI 或 Anthropic API 的服务端和 API Key。凭据通过 Electron `safeStorage` 加密存入本机应用数据目录；若操作系统不提供安全存储，应用会退回本地明文存储并在日志中提示。

也可以运行本地 mock 服务进行开发：

```sh
npm run mock-llm
```

然后在应用中把渠道 URL 指向 `http://127.0.0.1:8787/v1`，API 协议选 OpenAI 兼容，并配置任意测试 Key。

## 工作区与 Skills

工作台固定读取默认工作区根目录中的 `personal-dashboard.html`。文件不存在时会显示生成引导，可点击“生成我的工作台”在默认工作区新建对话并填入参考提示词；已有工作台可点击“调整”，让 Agent 先读取并保留现有布局和数据后再修改。HTML 支持离线脚本交互，不能访问网络或浏览器存储；应用注入 `window.dashboardData` 异步接口用于持久化数据：`get(key)`、`set(key, value)`、`delete(key)` 和 `keys()`。数据以 JSON 保存在 `.refraction-agent/dashboard/data.json`，刷新或重启后仍保留。键名仅支持字母、数字及 `._:-`，单项上限 256 KB，总量上限 5 MB，最多 2000 项。

可在“设置 → 工作区”选择系统中的任意文件夹作为新建对话的默认目录，也可以恢复到应用默认目录；现有对话和文件不会移动。“设置 → 显示与字体”可调节应用整体字号，也可在简体中文与 English 之间切换，重启后会保留选择。Windows 安装向导提供安装目录选择页。

每个工作区初始化时会创建 `.refraction-agent/`；资料库独立保存在应用数据目录中，在本机的所有工作区共享。目录结构如下：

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

资料库位于系统“文稿”目录下的 `折光/资料库/<类别>/YYYY-MM-DD-short-title.md`，使用 UTF-8 Markdown。它在本机所有工作区共享，方便查找和备份。类别包括工作、学习、生活、健康、财务和其他。对话中表达加入或保存到资料库的意图时，Agent 会根据上下文自动选择资料库 Skill。点击回答中的工作区文件引用会使用系统默认应用打开文件。

Skill 使用 Agent Skills 格式：在独立目录中放置带 YAML frontmatter 的 `SKILL.md`，至少包含 `name` 和 `description`。首批随应用离线提供 Anthropic 的界面设计 Skill、Vercel 的 UI 规范检查 Skill、Superpowers 的完成前验证 Skill，以及自动整理对话内容的资料库 Skill；可在侧栏独立的“Skills”页面中启用或停用，内置项不可删除。你也可以导入其他全局 Skills；工作区中同名 Skill 优先。项目记忆与 Skills 是普通文件，可以自行检查、备份或纳入版本控制。只有你信任其内容时才使用第三方 Skill。技能来源与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

打开“Skills → MCP”可安装可选的 Browse 服务，也可导入 Pi 和其他 MCP 客户端使用的 `mcp.json`。导入的服务默认停用，需要逐个主动启用；本机 stdio 服务会以当前用户权限启动程序，请只导入你信任的服务。MCP 请求头和环境变量会通过 Electron `safeStorage` 加密保存（若操作系统不支持安全存储则会退回本机明文）。可在同一页面移除导入的服务。应用会从 npm 下载 Browse 当前版本到 Zheguang 专属的数据目录，并校验软件包的 SHA-512 完整性；不会修改系统 PATH 或其他 Agent 配置。请在支持的浏览器中安装 Browse 扩展，从本页完成配对，再主动启用 MCP。卸载 Browse 会移除 Zheguang 的本地服务及其 relay 状态，浏览器扩展仍保留。Browse 会操作真实浏览器标签页和已登录的网站；网页交互遵循 Zheguang 的工具权限设置。Agent 读取的网页内容和截图可能会发送给你配置的模型服务提供方。Browse 采用 MIT 许可证，由 [Anomaly](https://github.com/anomalyco/browse) 维护；Zheguang 是独立 MCP 客户端，与 OpenCode 没有关联。安装和浏览网页都需要联网。Browse 的 Windows 二进制目前未签名，部分系统的 Smart App Control 可能会拦截。服务自动安装更新已关闭；你可以在 MCP 页面手动检查并选择安装更新。

Pi SDK 默认启用上下文自动压缩。当前 SDK 设置在估算上下文超过模型上限减去 16,384 tokens 时触发压缩，并尽量保留最近 20,000 tokens；压缩摘要写入当前会话记录。它与长期记忆分开：工作区记忆保存在 `.refraction-agent/MEMORY.md`，全局记忆保存在应用数据目录的 `memory/MEMORY.md`，两者作为背景加入系统提示词，每份最多注入 6,000 个字符。工作区记忆优先于全局记忆，用户当前指令优先级最高。

仓库提供了一个可导入的[代码审查 Skill 示例](examples/skills/code-review/SKILL.md)。

## 验证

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

`smoke:session-delete` 使用本机回环网络 mock 服务；`smoke:workspace-preview` 会启动 Electron 窗口。受限容器可能禁止监听本地端口或启动 GUI，因此这些环境中相应冒烟测试无法运行。

## 隐私与安全

对话历史、工作区记忆、模型配置和日志保存在本机。模型请求会发送到你配置的模型服务提供方。只有用户手动检查更新时才会访问 GitHub Releases；安装包下载只包含应用文件，不会上传对话、凭据或工作区内容。完全授权模式会自动允许工具调用，请只在你了解工作区内容和工具影响时开启。工作区文件预览限制在工作区根目录中；HTML 预览禁用网络连接并使用隔离 iframe。

漏洞报告方式见 [SECURITY.md](SECURITY.md)，贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。第三方依赖许可证和致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## License

本项目采用 [MIT 许可证](LICENSE)。
