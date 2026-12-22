# Zheguang（折光）

**English:** [README.md](README.md)

折光是一款本地优先的桌面 AI 工作空间。Agent 可以创建和调整你的个人工作台、记住项目背景、生成可继续编辑的成果文件，并把值得保留的内容归档到跨工作区共享的 Markdown 资料库。对话、项目文件和预览在同一个界面里衔接起来。

支持 macOS、Windows 和 Linux，可连接兼容 OpenAI 或 Anthropic API 的模型服务。

> 项目仍处于早期开发阶段。当前安装包未签名，macOS 未配置公证。

## 截图

**对话与工作区文件预览**

![对话与工作区文件预览](docs/screenshots/chat.png)

**个人工作台**

![个人工作台](docs/screenshots/dashboard.png)

| 模型与渠道 | Skills 与 MCP |
| --- | --- |
| ![模型与渠道](docs/screenshots/models.png) | ![Skills 与 MCP](docs/screenshots/skills.png) |

## 产品特点

- **属于你的工作台。** Agent 可以按你的描述生成或调整默认工作区中的 `personal-dashboard.html`；工作台数据保存在本机，重启后仍在。它离线运行，不能访问网络。
- **项目知识随工作区保存。** 项目记忆和 Skills 都是工作区里的普通文件，可以检查、备份，也能跟项目一起迁移。
- **对话与文件产物相连。** 生成或修改的文件可在对话旁预览，PDF 支持离线查看；编辑较早的消息时，文件也会回退到该消息之前的版本。
- **对话成果可以留下来。** 让 Agent 把有用内容整理进资料库后，会以普通 Markdown 文件按日期和类别保存。本机所有工作区都能访问，也方便自行备份和迁移。

## 开始使用

需要 Node.js 22.19 或更新版本，以及 macOS、Windows 或 Linux 桌面环境。

```sh
npm ci
npm run dev
```

启动后在“设置 → 模型与渠道”配置兼容 OpenAI 或 Anthropic API 的服务和 API Key。凭据保存在本机应用数据目录；模型请求会发送到你配置的服务提供方。

## 本地文件

项目记忆、工作区 Skills 和工作台数据保存在各自工作区的 `.refraction-agent/` 目录中。它们都是可以检查、备份和纳入版本控制的普通文件：

```text
your-workspace/
└── .refraction-agent/
    ├── MEMORY.md
    ├── dashboard/data.json
    └── skills/
```

资料库位于系统“文稿”目录的 `折光/资料库/`，采用 UTF-8 Markdown，并在本机的工作区之间共享。模型配置和对话记录保存在本机应用数据目录。

## Skills 与 MCP

Skills 使用 Agent Skills 格式，内置 Skills 可离线使用，也可以导入自己的全局 Skills。项目级 Skills 跟项目文件一起保存；只有信任其内容时才使用第三方 Skill。来源与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

MCP 管理是可选功能。导入的 MCP 服务默认停用；本机 stdio 服务会以当前用户权限运行，请只启用你信任的服务。Browse 会操作真实浏览器标签页，网页内容可能会发送给你配置的模型服务。Browse 由 [Anomaly](https://github.com/anomalyco/browse) 维护，采用 MIT 许可证；折光是独立 MCP 客户端，与 OpenCode 无关联。

## 开发

```sh
npm ci
npm run dev
npm run typecheck
npm run build
```

可在对应操作系统构建安装包：`npm run dist:mac`、`npm run dist:win` 或 `npm run dist:linux`。推送与 `package.json` 版本一致的 `v*` tag 会触发 GitHub Actions 验证并发布各平台安装包。贡献指南见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 隐私与安全

对话、记忆、配置和日志保存在本机。HTML 工作台和工作区 HTML 预览在禁用网络访问的隔离环境中运行。完全授权模式会自动允许工具调用，请在了解其影响后再启用。

漏洞报告见 [SECURITY.md](SECURITY.md)，依赖许可证和致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## License

本项目采用 [MIT 许可证](LICENSE)。
