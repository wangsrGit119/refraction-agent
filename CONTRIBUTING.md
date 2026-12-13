# Contributing / 参与贡献

## English

Issues and pull requests are welcome. Before making a large change, open an issue to discuss its scope. Keep changes focused, describe user-visible behavior, and include verification steps.

### Local checks

```sh
npm ci
npm run typecheck
npm run build
npm run test:request-debug
npm run test:composer-prompt
npm run smoke:skills
```

The session-delete and workspace-preview smoke checks use loopback networking or a GUI and may need to run on a normal desktop rather than in a restricted container.

Do not include API keys, credentials, conversation histories, workspace contents, or personal logs in issues or pull requests. By contributing, you agree that your changes are distributed under the project's MIT License (see `LICENSE`).

## 简体中文

欢迎提交 Issue 和 Pull Request。较大的改动请先通过 Issue 讨论范围。每个改动尽量聚焦，说明用户可见的行为，并附上验证步骤。

### 本地检查

```sh
npm ci
npm run typecheck
npm run build
npm run test:request-debug
npm run test:composer-prompt
npm run smoke:skills
```

会话删除和工作区预览冒烟检查需要本机回环网络或桌面 GUI，受限容器中可能无法运行。

请勿在 Issue 或 Pull Request 中提交 API Key、凭据、对话历史、工作区文件或个人日志。提交贡献即表示你同意贡献内容按项目 MIT 许可证（见 `LICENSE`）分发。
