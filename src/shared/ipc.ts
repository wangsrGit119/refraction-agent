import { z } from "zod";

/**
 * 渲染进程 → 主进程 → worker 的命令契约。
 * 所有跨进程输入都过 zod，渲染层视为不可信来源。
 */

/** 自定义渠道里的一条模型声明 */
export const ProviderModelSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200).optional(),
  contextWindow: z.number().int().positive().max(10_000_000).optional(),
  maxTokens: z.number().int().positive().max(10_000_000).optional(),
  reasoning: z.boolean().optional(),
});

export type ProviderModelDraft = z.infer<typeof ProviderModelSchema>;

export const CommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bootstrap") }),
  z.object({ type: z.literal("debug.get") }),
  z.object({ type: z.literal("debug.set"), enabled: z.boolean() }),
  z.object({ type: z.literal("debug.clear") }),
  z.object({ type: z.literal("debug.openFolder") }),
  z.object({ type: z.literal("update.status") }),
  z.object({ type: z.literal("update.check") }),
  z.object({ type: z.literal("update.download") }),
  z.object({ type: z.literal("update.install") }),
  z.object({ type: z.literal("update.openRelease") }),
  // Main-only handshake that checks every session before installing an app update.
  z.object({ type: z.literal("runtime.checkIdle") }),
  z.object({ type: z.literal("mcp.browse.status") }),
  z.object({ type: z.literal("mcp.browse.setEnabled"), enabled: z.boolean() }),
  z.object({ type: z.literal("mcp.browse.install") }),
  z.object({ type: z.literal("mcp.browse.checkUpdate") }),
  z.object({ type: z.literal("mcp.browse.pair.start") }),
  z.object({ type: z.literal("mcp.browse.pair.stop") }),
  z.object({ type: z.literal("mcp.browse.openExtension") }),
  z.object({ type: z.literal("mcp.browse.uninstall") }),
  z.object({ type: z.literal("mcp.servers.list") }),
  z.object({ type: z.literal("mcp.servers.import") }),
  z.object({ type: z.literal("mcp.servers.setEnabled"), name: z.string().min(1), enabled: z.boolean() }),
  z.object({ type: z.literal("mcp.servers.remove"), name: z.string().min(1) }),
  // Main-to-worker control; renderer calls are rejected in the main process.
  z.object({ type: z.literal("mcp.browse.configure"), enabled: z.boolean(), executable: z.string().optional() }),
  z.object({ type: z.literal("mcp.servers.configure"), servers: z.array(z.object({ name: z.string(), config: z.record(z.string(), z.unknown()), enabled: z.boolean() })).max(100) }),
  z.object({ type: z.literal("skill.list") }),
  z.object({ type: z.literal("skill.available") }),
  z.object({ type: z.literal("skill.import") }),
  z.object({ type: z.literal("skill.setEnabled"), name: z.string().min(1), enabled: z.boolean() }),
  z.object({ type: z.literal("skill.remove"), name: z.string().min(1) }),
  // Internal command sent by main after the user picks a local skill directory.
  z.object({ type: z.literal("skill.importFromPath"), path: z.string().min(1) }),
  z.object({ type: z.literal("attachment.pick") }),
  z.object({ type: z.literal("clipboard.writeText"), text: z.string().max(20_000_000) }),
  z.object({ type: z.literal("attachment.open"), sessionId: z.string().min(1), timestamp: z.number().finite(), index: z.number().int().min(0).max(7), pickedPath: z.string().min(1).optional() }),
  z.object({ type: z.literal("agent.name.set"), name: z.string().trim().min(1).max(32) }),
  z.object({ type: z.literal("agent.logo.pick") }),
  z.object({ type: z.literal("agent.logo.reset") }),
  z.object({ type: z.literal("workspace.pick") }),
  z.object({ type: z.literal("workspace.switch"), path: z.string().min(1) }),
  z.object({ type: z.literal("workspace.default.set"), path: z.string().min(1) }),
  z.object({ type: z.literal("workspace.default.pick") }),
  z.object({ type: z.literal("workspace.default.reset") }),
  z.object({ type: z.literal("workspace.remove"), path: z.string().min(1) }),
  z.object({ type: z.literal("workspace.open"), path: z.string().min(1) }),
  z.object({ type: z.literal("ui.font-scale.set"), value: z.number().int().min(80).max(130) }),
  z.object({ type: z.literal("ui.language.set"), language: z.enum(["zh-CN", "en"]) }),
  z.object({ type: z.literal("workspace.files.list"), path: z.string().optional() }),
  z.object({ type: z.literal("workspace.file.read"), path: z.string().min(1), workspace: z.string().min(1).optional() }),
  z.object({ type: z.literal("workspace.file.open"), path: z.string().min(1), workspace: z.string().min(1).optional() }),
  z.object({ type: z.literal("workspace.file.reveal"), path: z.string().min(1), workspace: z.string().min(1).optional() }),
  z.object({ type: z.literal("library.files.list"), path: z.string().optional() }),
  z.object({ type: z.literal("library.file.read"), path: z.string().min(1) }),
  z.object({ type: z.literal("library.open") }),
  z.object({ type: z.literal("dashboard.file.read") }),
  z.object({ type: z.literal("dashboard.data.get"), workspace: z.string().min(1), key: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/) }),
  z.object({ type: z.literal("dashboard.data.keys"), workspace: z.string().min(1) }),
  z.object({ type: z.literal("dashboard.data.set"), workspace: z.string().min(1), key: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/), value: z.unknown() }),
  z.object({ type: z.literal("dashboard.data.delete"), workspace: z.string().min(1), key: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/) }),
  z.object({ type: z.literal("session.list") }),
  // Internal request used by main to resolve a sent file against the current user message.
  z.object({ type: z.literal("attachment.resolve"), sessionId: z.string().min(1), timestamp: z.number().finite(), index: z.number().int().min(0).max(7), pickedPath: z.string().min(1).optional() }),
  z.object({ type: z.literal("session.create"), workspace: z.string().min(1).optional() }),
  z.object({ type: z.literal("session.open"), path: z.string() }),
  z.object({ type: z.literal("session.delete"), path: z.string() }),
  z.object({ type: z.literal("session.rename"), name: z.string().min(1).max(120) }),
  z.object({ type: z.literal("prompt.send"), text: z.string().min(1), images: z.array(z.object({ type: z.literal("image"), data: z.string().max(12_000_000), mimeType: z.string().max(100) })).max(8).optional() }),
  z.object({ type: z.literal("prompt.editSend"), entryId: z.string().min(1).max(200), text: z.string().min(1), images: z.array(z.object({ type: z.literal("image"), data: z.string().max(12_000_000), mimeType: z.string().max(100) })).max(8).optional() }),
  z.object({ type: z.literal("prompt.steer"), text: z.string().min(1) }),
  z.object({ type: z.literal("prompt.abort") }),
  z.object({ type: z.literal("model.list") }),
  z.object({ type: z.literal("model.set"), provider: z.string(), id: z.string() }),
  z.object({ type: z.literal("thinking.set"), level: z.enum(["off", "low", "medium", "high"]) }),
  z.object({ type: z.literal("permission.set"), mode: z.enum(["default", "full"]) }),
  z.object({
    type: z.literal("approval.resolve"),
    requestId: z.string(),
    decision: z.enum(["allow_once", "allow_session", "deny"]),
  }),
  z.object({ type: z.literal("credential.set"), provider: z.string(), key: z.string().min(1) }),
  z.object({ type: z.literal("credential.status") }),
  z.object({ type: z.literal("provider.list") }),
  z.object({
    type: z.literal("provider.save"),
    id: z
      .string()
      .min(1)
      .max(64)
      // 这个 id 会进 models.json 当 key、也当凭据的 providerId，限制成安全字符
      .regex(/^[a-z0-9][a-z0-9._-]*$/i, "只能用字母、数字、点、下划线、连字符"),
    name: z.string().min(1).max(80),
    baseUrl: z.string().url().max(500),
    api: z.string().min(1).max(80),
    apiKey: z.string().max(500).optional(),
    models: z.array(ProviderModelSchema).min(1).max(200),
  }),
  z.object({ type: z.literal("provider.remove"), id: z.string().min(1) }),
  z.object({ type: z.literal("provider.toggle"), id: z.string().min(1), enabled: z.boolean() }),
  z.object({
    type: z.literal("provider.probe"),
    baseUrl: z.string().url().max(500),
    api: z.string().min(1).max(80),
    apiKey: z.string().max(500).optional(),
  }),
]);

export type Command = z.infer<typeof CommandSchema>;

export type ThinkingLevel = "off" | "low" | "medium" | "high";
export type PermissionMode = "default" | "full";

export interface UpdateStatus {
  phase: "unsupported" | "idle" | "checking" | "available" | "downloading" | "downloaded" | "installing" | "up-to-date" | "error";
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  /** macOS packages are unsigned, so updates must be downloaded and installed manually. */
  manualDownload: boolean;
}

export interface RequestDebugEntry {
  ts: string;
  id: string;
  phase: string;
  [key: string]: unknown;
}

export interface RequestDebugState {
  enabled: boolean;
  entries: RequestDebugEntry[];
  limit: number;
  logFile?: string;
  writeError?: string;
}

export interface ModelInfo {
  provider: string;
  id: string;
  name: string;
  contextWindow: number;
  reasoning: boolean;
  available: boolean;
}

/** 一个渠道（provider）：内置的 + 用户自建的 */
export interface ProviderInfo {
  id: string;
  name: string;
  baseUrl?: string;
  api?: string;
  /** 是否由用户在设置里自建（存在 models.json） */
  custom: boolean;
  /** 该渠道下声明/已知的模型数 */
  modelCount: number;
  /** 该渠道当前是否可用（有凭据且模型可用） */
  available: boolean;
  /** 是否已保存凭据 */
  hasKey: boolean;
  /** 是否启用；禁用后该渠道下的模型不出现在可选模型里，但配置与凭据都保留 */
  enabled: boolean;
}

/** 探测远端 /models 的结果 */
export interface ProbeResult {
  ok: boolean;
  models: { id: string; name?: string }[];
  message?: string;
}

export interface SessionSummary {
  path: string;
  id: string;
  title: string;
  cwd: string;
  updatedAt: number;
  messageCount: number;
  isStreaming?: boolean;
}

export interface WorkspaceInfo {
  path: string;
  name: string;
  isDefault: boolean;
}

export interface SkillInfo {
  name: string;
  description: string;
  path: string;
  enabled: boolean;
  source: "builtin" | "imported";
}

export interface SkillListResult {
  skills: SkillInfo[];
  diagnostics: string[];
  directory: string;
}

export interface McpBrowseStatus {
  installed: boolean;
  version?: string;
  enabled: boolean;
  busy: boolean;
  relayRunning: boolean;
  pairedBrowsers: string[];
  pairingActive?: boolean;
  pairingCode?: string;
  diagnostic?: string;
}

export interface McpBrowseUpdateInfo {
  installedVersion?: string;
  latestVersion: string;
  updateAvailable: boolean;
}

export interface McpServerDefinition {
  name: string;
  config: Record<string, unknown>;
  enabled: boolean;
}

export interface McpServerSummary {
  name: string;
  transport: "stdio" | "http";
  enabled: boolean;
  description?: string;
  command?: string;
  url?: string;
}

export interface PickedAttachment {
  name: string;
  path: string;
  text?: string;
  image?: { type: "image"; data: string; mimeType: string };
}

export interface AttachmentReference {
  name: string;
  path: string;
}

export interface SessionSnapshot extends SessionState {
  workspace: string;
  messages: Record<string, any>[];
}

export interface WorkspaceResult {
  workspace: string;
  defaultWorkspace: string;
  workspaces: WorkspaceInfo[];
  state: SessionSnapshot;
  sessions: SessionSummary[];
}

export interface WorkspaceFileEntry {
  name: string;
  path: string;
  kind: "file" | "directory";
  size: number;
}

export interface WorkspaceFilePreview {
  path: string;
  name: string;
  kind: "document" | "unsupported";
  dataUrl?: string;
  message?: string;
}

export const DEFAULT_AGENT_NAME = "Zheguang";
export type UiLanguage = "zh-CN" | "en";
export const DEFAULT_DASHBOARD_FILE = "personal-dashboard.html";

export interface UsageInfo {
  input: number;
  output: number;
  total: number;
  cost: number;
  /** Estimated live context usage. Null while the SDK cannot provide a current estimate. */
  contextTokens: number | null;
  contextWindow: number;
  contextPercent: number | null;
}

export interface SessionState {
  sessionId: string;
  sessionPath?: string;
  title?: string;
  model?: { provider: string; id: string; name: string };
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
  isStreaming: boolean;
  usage: UsageInfo;
}

/** pi 的 AgentEvent 在共享层只保留"是个对象 + 有 type"的最小结构，避免把 node 类型带进渲染进程 */
export type AgentPayload = { type: string } & Record<string, any>;

export type RuntimeEvent =
  | { kind: "ready"; version: string; pid: number }
  | { kind: "request_debug"; state: RequestDebugState }
  | { kind: "session_state"; state: SessionState }
  | { kind: "agent"; payload: AgentPayload }
  | { kind: "retry"; attempt: number; maxAttempts: number; delayMs: number; message: string }
  | { kind: "compaction"; phase: "start" | "end"; ok?: boolean; reason?: string }
  | {
      kind: "approval_request";
      requestId: string;
      toolCallId: string;
      toolName: string;
      args: unknown;
      risk: "low" | "medium" | "high";
      summary: string;
    }
  | { kind: "sessions_changed"; sessions: SessionSummary[] }
  | { kind: "models"; models: ModelInfo[]; current?: string }
  | { kind: "providers"; providers: ProviderInfo[] }
  | { kind: "error"; code: ErrorCode; message: string; retryable: boolean };

export type ErrorCode =
  | "E_NO_CREDENTIAL"
  | "E_CONFIG"
  | "E_RATE_LIMIT"
  | "E_CONTEXT_OVERFLOW"
  | "E_NETWORK"
  | "E_TOOL_DENIED"
  | "E_WORKER_CRASH"
  | "E_UNKNOWN";

export interface Envelope {
  seq: number;
  sessionId: string;
  ts: number;
  event: RuntimeEvent;
}

/** worker ←→ main 的内部消息 */
export type WorkerInbound =
  | { kind: "init"; agentDir: string; workspace: string; apiKeys: Record<string, string>; builtinSkillsDir?: string; libraryDir?: string; version?: string; browseEnabled?: boolean; browseExecutable?: string; browseDataDir?: string; mcpServers?: McpServerDefinition[] }
  | { kind: "cmd"; id: string; command: Command; payload?: unknown }
  | { kind: "approval"; requestId: string; decision: "allow_once" | "allow_session" | "deny" };

export type WorkerOutbound =
  | { kind: "reply"; id: string; ok: true; data?: unknown }
  | { kind: "reply"; id: string; ok: false; error: string }
  | { kind: "event"; envelope: Envelope }
  | { kind: "boot"; payload: unknown };
