# Refraction Agent（折光）

**English:** [README.en.md](README.en.md)

Refraction Agent 是一个本地运行的桌面 AI 工作台，适用于 macOS、Windows 和 Linux。它把多工作区对话、文件预览、项目记忆和 Agent Skills 放在一起；你可以连接兼容 OpenAI 或 Anthropic 协议的模型，并查看模型请求日志。

> 项目处于早期开发阶段，配置格式和功能可能继续调整。推送版本 tag 后，GitHub Actions 会构建 macOS、Windows 和 Linux 安装包；当前安装包尚未配置代码签名或公证。

## 功能

- 多工作区、多会话管理；切换对话后，其他对话中的 Agent 任务继续在后台运行。
- 右键可在系统文件管理器中打开工作区目录。
- 流式回答和工具执行进度，显示正在生成或修改的文件及行数。
- 右侧工作区浏览器和文件预览；本地 HTML 在禁用网络访问的沙箱中运行。
- 全局 Skills 管理：导入、启用、停用和移除；工作区 Skills 放在 `.refraction-agent/skills/`。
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

`npm run build` 生成 Electron 主进程、预加载脚本和渲染界面。可用 `npm run dist:mac`、`npm run dist:win`、`npm run dist:linux` 在对应系统制作安装包。推送与 `package.json` 版本相同的 `v*` tag 后，GitHub Actions 会运行完整检查、构建各平台安装包并创建 GitHub Release。详细流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。目前未配置代码签名、公证或自动更新。

## 模型配置

启动应用后打开“设置 → 模型与渠道”，配置兼容 OpenAI 或 Anthropic API 的服务端和 API Key。凭据通过 Electron `safeStorage` 加密存入本机应用数据目录；若操作系统不提供安全存储，应用会退回本地明文存储并在日志中提示。

也可以运行本地 mock 服务进行开发：

```sh
npm run mock-llm
```

然后在应用中把渠道 URL 指向 `http://127.0.0.1:8787/v1`，API 协议选 OpenAI 兼容，并配置任意测试 Key。

## 工作区与 Skills

工作台固定读取默认工作区根目录中的 `personal-dashboard.html`。文件不存在时会显示生成引导，可点击“去对话中生成”在默认工作区新建对话并填入参考提示词，修改后发送。也可以自行要求 Agent 创建或修改这个文件。返回工作台或点击“刷新面板”即可查看，HTML 支持离线脚本交互，浏览器持久化存储和网络访问不可用。

每个工作区初始化时会创建 `.refraction-agent/`。目录结构如下：

可在“设置 → 工作区”选择系统中的任意文件夹作为新建对话的默认目录，也可以恢复到应用默认目录；现有对话和文件不会移动。“设置 → 显示与字体”可调节应用整体字号。Windows 安装向导提供安装目录选择页。

```text
your-workspace/
└── .refraction-agent/
    ├── MEMORY.md
    └── skills/
        └── skill-name/
            └── SKILL.md
```

Skill 使用 Agent Skills 格式：在独立目录中放置带 YAML frontmatter 的 `SKILL.md`，至少包含 `name` 和 `description`。全局 Skills 可在应用的“设置 → Skills”中导入；工作区中同名 Skill 优先。项目记忆与 Skills 是普通文件，可以自行检查、备份或纳入版本控制。只有你信任其内容时才使用第三方 Skill。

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

对话历史、工作区记忆、模型配置和日志保存在本机。模型请求会发送到你配置的模型服务提供方。完全授权模式会自动允许工具调用，请只在你了解工作区内容和工具影响时开启。工作区文件预览限制在工作区根目录中；HTML 预览禁用网络连接并使用隔离 iframe。

漏洞报告方式见 [SECURITY.md](SECURITY.md)，贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。第三方依赖许可证和致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## License

本项目采用 [MIT 许可证](LICENSE)。
