import { create } from "zustand";
import { buildPromptWithAttachments, presentUserMessage } from "./attachments";
import type {
  AgentPayload,
  Envelope,
  ModelInfo,
  ProbeResult,
  PermissionMode,
  ProviderInfo,
  ProviderModelDraft,
  RequestDebugState,
  SessionState,
  SessionSnapshot,
  SessionSummary,
  SkillInfo,
  SkillListResult,
  PickedAttachment,
  AttachmentReference,
  ThinkingLevel,
  WorkspaceInfo,
  WorkspaceResult,
  UiLanguage,
  UpdateStatus,
  McpBrowseStatus,
  McpBrowseUpdateInfo,
  McpServerSummary,
} from "@shared/ipc";
import { setCurrentLanguage } from "./i18n";

export interface ProviderDraft {
  id: string;
  name: string;
  baseUrl: string;
  api: string;
  apiKey?: string;
  models: ProviderModelDraft[];
}

export interface ChatMessage {
  id: string;
  role: string;
  content: unknown;
  ts: number;
  /** 本轮以失败告终（pi 会发一条 content 为空的 assistant 消息） */
  stopReason?: string;
  /** 本地先回显的用户消息，等 pi 回放同一条时替换掉，避免重复 */
  local?: boolean;
  /** File references shown as attachment chips without rendering their contents. */
  attachments?: AttachmentReference[];
  /** Selected Pi Skills shown by name without rendering their instructions. */
  skills?: string[];
  /** Pi session entry used to create a new branch when editing this message. */
  sessionEntryId?: string;
  taskMetrics?: { durationMs: number; inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

interface EditingMessageState {
  entryId: string;
  messageId: string;
  attachments?: AttachmentReference[];
  skills?: string[];
}

export interface ToolState {
  toolCallId: string;
  /** assistant 消息归属，保证流式消息落入历史列表时工具卡片不换位 */
  messageId?: string;
  messageTs?: number;
  toolName: string;
  args: unknown;
  status: "preparing" | "running" | "done" | "error";
  progress?: string;
  result?: unknown;
  startedAt: number;
  endedAt?: number;
}

export interface FileChange {
  path: string;
  action: "write" | "edit";
  lines?: number;
  edits?: number;
}

export interface ApprovalState {
  requestId: string;
  toolCallId: string;
  toolName: string;
  args: unknown;
  risk: "low" | "medium" | "high";
  summary: string;
}

interface Store {
  ready: boolean;
  workspace: string;
  defaultWorkspace: string;
  fontScale: number;
  language: UiLanguage;
  workspaces: WorkspaceInfo[];
  navigationBusy: boolean;
  sessions: SessionSummary[];
  session: SessionState | null;
  messages: ChatMessage[];
  streaming: ChatMessage | null;
  tools: Record<string, ToolState>;
  fileChanges: FileChange[];
  approval: ApprovalState | null;
  models: ModelInfo[];
  providers: ProviderInfo[];
  credentials: string[];
  notice: string | null;
  /** 正在自动重试时的文案，比通用通知更贴近「还没回应」这件事 */
  retryNotice: string | null;
  error: string | null;
  settingsOpen: boolean;
  view: "dashboard" | "chat" | "models" | "logs" | "agent" | "skills" | "library" | "workspace-settings" | "appearance-settings";
  globalSkills: SkillInfo[];
  skillDirectory: string;
  skillDiagnostics: string[];
  browseStatus: McpBrowseStatus | null;
  browseUpdate: McpBrowseUpdateInfo | null;
  mcpServers: McpServerSummary[];
  agentName: string;
  agentLogo: string | null;
  composerText: string;
  attachments: PickedAttachment[];
  editingMessage: EditingMessageState | null;
  requestDebug: RequestDebugState;
  permissionMode: PermissionMode;
  workspacePreviewOpen: boolean;
  workspacePreviewFile: string | null;
  workspacePreviewFileWorkspace: string | null;
  workspacePreviewWidth: number;
  updateStatus: UpdateStatus | null;

  handleEnvelope: (env: Envelope) => void;
  bootstrap: () => Promise<void>;
  setRequestDebug: (enabled: boolean) => Promise<void>;
  clearRequestDebug: () => Promise<void>;
  openRequestLogFolder: () => Promise<void>;
  send: (text: string, attachments?: PickedAttachment[], skillName?: string) => Promise<boolean>;
  editMessage: (message: ChatMessage) => void;
  cancelEditMessage: () => void;
  sendEditedMessage: (text: string) => Promise<boolean>;
  copyText: (text: string) => Promise<boolean>;
  pickAttachments: () => Promise<void>;
  addDroppedAttachments: (files: File[]) => Promise<void>;
  removeAttachment: (index: number) => void;
  availableSkills: () => Promise<{ name: string; description: string }[]>;
  abort: () => Promise<void>;
  openSession: (path: string) => Promise<void>;
  deleteSession: (path: string) => Promise<boolean>;
  newSession: (workspace?: string) => Promise<void>;
  switchWorkspace: (path: string) => Promise<void>;
  removeWorkspace: (path: string) => Promise<void>;
  setDefaultWorkspace: (path: string) => Promise<void>;
  pickDefaultWorkspace: () => Promise<void>;
  resetDefaultWorkspace: () => Promise<void>;
  setFontScale: (value: number) => Promise<void>;
  setLanguage: (language: UiLanguage) => Promise<void>;
  openWorkspaceFolder: (path: string) => Promise<void>;
  openWorkspaceFile: (path: string) => Promise<void>;
  revealWorkspaceFile: (path: string) => Promise<void>;
  openAttachment: (message: ChatMessage, index: number) => Promise<void>;
  openLibraryFolder: () => Promise<void>;
  resolveApproval: (decision: "allow_once" | "allow_session" | "deny") => Promise<void>;
  setModel: (provider: string, id: string) => Promise<void>;
  setThinking: (level: ThinkingLevel) => Promise<void>;
  setPermissionMode: (mode: PermissionMode) => Promise<void>;
  toggleWorkspacePreview: () => void;
  closeWorkspacePreview: () => void;
  previewWorkspaceFile: (path: string) => void;
  selectWorkspacePreviewFile: (path: string | null) => void;
  setWorkspacePreviewWidth: (width: number) => void;
  saveKey: (provider: string, key: string) => Promise<void>;
  saveProvider: (draft: ProviderDraft) => Promise<ProviderInfo[]>;
  removeProvider: (id: string) => Promise<ProviderInfo[]>;
  toggleProvider: (id: string, enabled: boolean) => Promise<ProviderInfo[]>;
  probeProvider: (draft: {
    baseUrl: string;
    api: string;
    apiKey?: string;
  }) => Promise<ProbeResult>;
  pickWorkspace: () => Promise<void>;
  setSettingsOpen: (open: boolean) => void;
  setView: (view: Store["view"]) => void;
  refreshSkills: () => Promise<void>;
  importSkill: () => Promise<void>;
  setSkillEnabled: (name: string, enabled: boolean) => Promise<void>;
  removeSkill: (name: string) => Promise<void>;
  refreshBrowse: () => Promise<void>;
  installBrowse: () => Promise<void>;
  checkBrowseUpdate: () => Promise<void>;
  setBrowseEnabled: (enabled: boolean) => Promise<void>;
  startBrowsePair: () => Promise<void>;
  stopBrowsePair: () => Promise<void>;
  openBrowseExtension: () => Promise<void>;
  uninstallBrowse: () => Promise<void>;
  refreshMcpServers: () => Promise<void>;
  importMcpServers: () => Promise<void>;
  setMcpServerEnabled: (name: string, enabled: boolean) => Promise<void>;
  removeMcpServer: (name: string) => Promise<void>;
  saveAgentName: (name: string) => Promise<boolean>;
  pickAgentLogo: () => Promise<boolean>;
  resetAgentLogo: () => Promise<void>;
  setComposerText: (text: string) => void;
  clearNotice: () => void;
  setUpdateStatus: (status: UpdateStatus) => void;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  openLatestRelease: () => Promise<void>;
}

let lastSeq = 0;
let runtimeGeneration = 0;
let runtimeNeedsRecovery = false;

function initialWorkspacePreviewWidth(): number {
  try {
    const stored = window.localStorage.getItem("refraction-agent.workspacePreviewWidth");
    if (stored === null) return 360;
    const saved = Number(stored);
    return Number.isFinite(saved) ? Math.round(Math.max(280, Math.min(620, saved))) : 360;
  } catch {
    return 360;
  }
}

/** zustand 的 set 既能收对象也能收 updater，这里要都支持 */
type SetFn = (
  partial: Partial<Store> | ((state: Store) => Partial<Store>),
  replace?: false,
) => void;

export const useStore = create<Store>((set, get) => ({
  ready: false,
  workspace: "",
  defaultWorkspace: "",
  fontScale: 100,
  language: "zh-CN",
  workspaces: [],
  navigationBusy: false,
  sessions: [],
  session: null,
  messages: [],
  streaming: null,
  tools: {},
  fileChanges: [],
  approval: null,
  models: [],
  providers: [],
  credentials: [],
  notice: null,
  retryNotice: null,
  error: null,
  settingsOpen: false,
  view: "chat",
  globalSkills: [],
  skillDirectory: "",
  skillDiagnostics: [],
  browseStatus: null,
  browseUpdate: null,
  mcpServers: [],
  agentName: "Zheguang",
  agentLogo: null,
  composerText: "",
  attachments: [],
  editingMessage: null,
  requestDebug: { enabled: false, entries: [], limit: 200 },
  permissionMode: "default",
  workspacePreviewOpen: false,
  workspacePreviewFile: null,
  workspacePreviewFileWorkspace: null,
  workspacePreviewWidth: initialWorkspacePreviewWidth(),
  updateStatus: null,

  handleEnvelope: (env) => {
    // The main process numbers events across Worker generations.
    if (env.seq <= lastSeq) return;
    lastSeq = env.seq;

    const event = env.event;
    const activeSessionId = get().session?.sessionId;
    const sessionScoped = event.kind === "agent" || event.kind === "session_state" || event.kind === "approval_request" || event.kind === "retry" || event.kind === "compaction" || event.kind === "error";
    if (sessionScoped && env.sessionId && env.sessionId !== activeSessionId) return;

    switch (event.kind) {
      case "request_debug":
        set({ requestDebug: event.state });
        return;
      case "ready":
        if (runtimeNeedsRecovery) {
          const generation = runtimeGeneration;
          const crashMessage = get().error;
          void get().bootstrap().then(() => {
            if (generation !== runtimeGeneration) return;
            runtimeNeedsRecovery = false;
            set((state) => ({
              ...(state.error === crashMessage ? { error: null } : {}),
              notice: "运行时已恢复。上次任务已中断，请先检查文件变更。",
            }));
          }).catch((reason: unknown) => {
            if (generation === runtimeGeneration) set({ ready: false, error: cleanIpcError(reason) });
          });
          return;
        }
        set({ ready: true });
        return;

      case "session_state":
        set((state) => ({
          session: event.state,
          ...(Array.isArray((event.state as SessionSnapshot).messages) ? { messages: (event.state as SessionSnapshot).messages.map(normalizeMessage) } : {}),
          ...("workspace" in event.state ? { workspace: (event.state as SessionSnapshot).workspace } : {}),
          ...(("workspace" in event.state && (event.state as SessionSnapshot).workspace !== state.workspace) ? { workspacePreviewFile: null, workspacePreviewFileWorkspace: null } : {}),
          ...(event.state.isStreaming ? {} : { approval: null }),
        }));
        return;

      case "sessions_changed":
        set({ sessions: event.sessions });
        return;

      case "models":
        set({ models: event.models });
        return;

      case "providers":
        set({ providers: event.providers });
        return;

      case "approval_request":
        set({
          approval: {
            requestId: event.requestId,
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            args: event.args,
            risk: event.risk,
            summary: event.summary,
          },
        });
        return;

      case "retry":
        set({
          notice: `请求失败，${Math.round(event.delayMs / 1000)}s 后重试（${event.attempt}/${event.maxAttempts}）：${event.message}`,
          retryNotice: `请求失败，${Math.round(event.delayMs / 1000)}s 后重试（${event.attempt}/${event.maxAttempts}）`,
        });
        return;

      case "compaction":
        set({
          notice: event.phase === "start" ? "上下文超限，正在压缩…" : "上下文已压缩",
        });
        return;

      case "error":
        // 「没有凭据」不是一个错误状态，而是一个正常的空状态：
        // 空状态页已经把话说清楚了，再叠一条红条只会让人以为程序坏了
        if (event.code === "E_NO_CREDENTIAL") return;
        if (event.code === "E_WORKER_CRASH") {
          runtimeGeneration += 1;
          runtimeNeedsRecovery = true;
          set((state) => ({
            ready: false,
            streaming: null,
            approval: null,
            retryNotice: null,
            notice: null,
            error: event.message,
            session: state.session ? { ...state.session, isStreaming: false } : null,
            sessions: state.sessions.map((session) => ({ ...session, isStreaming: false })),
            tools: Object.fromEntries(Object.entries(state.tools).map(([id, tool]) => [id,
              tool.status === "running" || tool.status === "preparing"
                ? { ...tool, status: "error" as const, endedAt: Date.now() }
                : tool,
            ])),
          }));
          return;
        }
        set({ error: event.message });
        return;

      case "agent":
        applyAgentEvent(event.payload, set, get);
        return;
    }
  },

  bootstrap: async () => {
    const generation = runtimeGeneration;
    const data = (await window.refractionAgent.invoke({ type: "bootstrap" })) as {
      workspace: string;
      agentName: string;
      agentLogo: string | null;
      defaultWorkspace: string;
      fontScale?: number;
      language?: UiLanguage;
      workspaces: WorkspaceInfo[];
      state: SessionSnapshot;
      sessions: SessionSummary[];
      models: ModelInfo[];
      providers: ProviderInfo[];
      credentials: string[];
      requestDebug: RequestDebugState;
      permissionMode?: PermissionMode;
    };
    if (generation !== runtimeGeneration) return;
    setCurrentLanguage(data.language ?? "zh-CN");
    set({
      ready: true,
      workspace: data.workspace,
      agentName: data.agentName || "Zheguang",
      agentLogo: data.agentLogo ?? null,
      defaultWorkspace: data.defaultWorkspace,
      fontScale: data.fontScale ?? 100,
      language: data.language ?? "zh-CN",
      workspaces: data.workspaces ?? [],
      session: data.state,
      sessions: data.sessions,
      models: data.models,
      providers: data.providers ?? [],
      credentials: data.credentials ?? [],
      requestDebug: data.requestDebug ?? { enabled: false, entries: [], limit: 200 },
      permissionMode: data.permissionMode ?? "default",
      ...(runtimeNeedsRecovery ? { streaming: null, approval: null, retryNotice: null, notice: null, fileChanges: [] } : {}),
      ...(data.state.isStreaming ? {} : transcriptPatch(data.state)),
    });
  },

  setRequestDebug: async (enabled) => {
    await window.refractionAgent.invoke({ type: "debug.set", enabled });
  },

  clearRequestDebug: async () => {
    await window.refractionAgent.invoke({ type: "debug.clear" });
  },

  openRequestLogFolder: async () => {
    await window.refractionAgent.invoke({ type: "debug.openFolder" });
  },

  send: async (text, attachments = [], skillName) => {
    if (get().navigationBusy || !get().ready) return false;
    const beforeSessions = get().sessions;
    set({ error: null, attachments: [] });
    // 先本地回显：用户消息本来要等 pi 跑完第一趟才随事件流回来，
    // 网络差时会有几秒「点了发送却什么都没发生」的空白期
    const local: ChatMessage = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "user",
      content: text,
      ts: Date.now(),
      local: true,
      attachments: attachments.map((item) => ({ name: item.name, path: item.path })),
      skills: skillName ? [skillName] : [],
    };
    const sentAt = Date.now();
    set((s) => ({
      messages: [...s.messages, local],
      session: s.session ? { ...s.session, isStreaming: true } : s.session,
      // Move the active conversation to the front immediately. The worker will
      // publish the authoritative title/count shortly after the prompt starts.
      sessions: touchSessionSummary(s.sessions, s.session, s.workspace, text, sentAt),
    }));
    try {
      const prompt = buildPromptWithAttachments(text, attachments, skillName);
      await window.refractionAgent.invoke({ type: "prompt.send", ...prompt });
      return true;
    } catch (err) {
      // 连命令都没发出去，撤掉乐观回显，别留一条永远不会有回应的消息
      set((s) => ({
        messages: s.messages.filter((m) => m.id !== local.id),
        attachments,
        session: s.session ? { ...s.session, isStreaming: false } : s.session,
        sessions: beforeSessions,
        error: cleanIpcError(err),
      }));
      return false;
    }
  },

  editMessage: (message) => {
    const entryId = message.sessionEntryId;
    if (!entryId || get().navigationBusy || get().session?.isStreaming) return;
    set({
      editingMessage: {
        entryId,
        messageId: message.id,
        attachments: message.attachments,
        skills: message.skills,
      },
      view: "chat",
    });
  },

  cancelEditMessage: () => set({ editingMessage: null }),

  sendEditedMessage: async (text) => {
    const editingMessage = get().editingMessage;
    if (!editingMessage || get().navigationBusy || !get().ready || get().session?.isStreaming) return false;
    const originalMessages = get().messages;
    const beforeSessions = get().sessions;
    const targetIndex = originalMessages.findIndex((message) => message.sessionEntryId === editingMessage.entryId);
    if (targetIndex < 0) {
      set({ error: "找不到要编辑的消息，请重新打开对话后再试" });
      return false;
    }
    const local: ChatMessage = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "user",
      content: text,
      ts: Date.now(),
      local: true,
      attachments: editingMessage.attachments,
      skills: editingMessage.skills,
    };
    set((state) => ({
      messages: [...state.messages.slice(0, targetIndex), local],
      tools: {},
      fileChanges: [],
      session: state.session ? { ...state.session, isStreaming: true } : state.session,
      sessions: touchSessionSummary(state.sessions, state.session, state.workspace, text, Date.now()),
      error: null,
    }));
    try {
      await window.refractionAgent.invoke({ type: "prompt.editSend", entryId: editingMessage.entryId, text });
      set({ editingMessage: null });
      return true;
    } catch (err) {
      set({
        messages: originalMessages,
        session: get().session ? { ...get().session!, isStreaming: false } : null,
        sessions: beforeSessions,
        error: cleanIpcError(err),
      });
      return false;
    }
  },

  copyText: async (text) => {
    try {
      await window.refractionAgent.invoke({ type: "clipboard.writeText", text });
      return true;
    } catch (err) {
      set({ error: cleanIpcError(err) });
      return false;
    }
  },

  pickAttachments: async () => {
    try {
      const picked = await window.refractionAgent.invoke({ type: "attachment.pick" }) as PickedAttachment[];
      if (!picked.length) return;
      set((state) => ({
        attachments: [...state.attachments, ...picked].slice(0, 8),
        ...(state.attachments.length + picked.length > 8 ? { notice: "一次最多附加 8 个文件" } : {}),
      }));
    } catch (err) {
      set({ error: cleanIpcError(err) });
    }
  },
  addDroppedAttachments: async (files) => {
    try {
      const picked = await window.refractionAgent.addDroppedFiles(files) as PickedAttachment[];
      if (!picked.length) return;
      set((state) => ({
        attachments: [...state.attachments, ...picked].slice(0, 8),
        ...(state.attachments.length + picked.length > 8 ? { notice: "一次最多附加 8 个文件" } : {}),
      }));
    } catch (err) {
      set({ error: cleanIpcError(err) });
    }
  },
  removeAttachment: (index) => set((state) => ({ attachments: state.attachments.filter((_, itemIndex) => itemIndex !== index) })),

  availableSkills: async () => await window.refractionAgent.invoke({ type: "skill.available" }) as { name: string; description: string }[],

  abort: async () => {
    await guarded(() => window.refractionAgent.invoke({ type: "prompt.abort" }));
  },

  openSession: async (path) => {
    await navigateSession({ type: "session.open", path });
  },

  deleteSession: async (path) => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "session.delete", path })) as
      | { deleted: boolean; active: boolean; state: SessionSnapshot }
      | null;
    if (!result?.deleted) return false;
    set((s) => ({
      sessions: s.sessions.filter((item) => item.path !== path),
      ...(result.active ? {
        session: result.state, ...transcriptPatch(result.state), streaming: null,
        approval: null, composerText: "", attachments: [], editingMessage: null, error: null, notice: null, retryNotice: null,
        view: "chat" as const, settingsOpen: false,
      } : {}),
    }));
    return true;
  },

  newSession: async (workspace) => {
    await navigateSession({ type: "session.create", workspace });
  },

  switchWorkspace: async (path) => {
    await navigateWorkspace({ type: "workspace.switch", path });
  },

  removeWorkspace: async (path) => {
    if (useStore.getState().navigationBusy) return;
    useStore.setState({ navigationBusy: true });
    try {
      const result = await guarded(() => window.refractionAgent.invoke({ type: "workspace.remove", path })) as WorkspaceResult | WorkspaceInfo[] | null;
      if (!result) return;
      if (Array.isArray(result)) {
        useStore.setState({ workspaces: result });
        return;
      }
      applySession(result.state);
      useStore.setState({ defaultWorkspace: result.defaultWorkspace, workspaces: result.workspaces, sessions: result.sessions });
    } finally { useStore.setState({ navigationBusy: false }); }
  },

  setDefaultWorkspace: async (path) => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "workspace.default.set", path })) as { defaultWorkspace: string; workspaces: WorkspaceInfo[] } | null;
    if (result) set({ defaultWorkspace: result.defaultWorkspace, workspaces: result.workspaces });
  },

  pickDefaultWorkspace: async () => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "workspace.default.pick" })) as { defaultWorkspace: string; workspaces: WorkspaceInfo[] } | null;
    if (result) set({ defaultWorkspace: result.defaultWorkspace, workspaces: result.workspaces });
  },

  resetDefaultWorkspace: async () => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "workspace.default.reset" })) as { defaultWorkspace: string; workspaces: WorkspaceInfo[] } | null;
    if (result) set({ defaultWorkspace: result.defaultWorkspace, workspaces: result.workspaces });
  },

  setFontScale: async (value) => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "ui.font-scale.set", value })) as { fontScale: number } | null;
    if (result) set({ fontScale: result.fontScale });
  },

  setLanguage: async (language) => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "ui.language.set", language })) as { language: UiLanguage } | null;
    if (result) {
      setCurrentLanguage(result.language);
      set({ language: result.language });
    }
  },

  openWorkspaceFolder: async (path) => {
    await guarded(() => window.refractionAgent.invoke({ type: "workspace.open", path }));
  },

  openWorkspaceFile: async (path) => {
    await guarded(() => window.refractionAgent.invoke({ type: "workspace.file.open", path }));
  },

  revealWorkspaceFile: async (path) => {
    await guarded(() => window.refractionAgent.invoke({ type: "workspace.file.reveal", path }));
  },

  openAttachment: async (message, index) => {
    const sessionId = get().session?.sessionId;
    const attachment = message.attachments?.[index];
    if (!sessionId || !attachment?.path) return;
    await guarded(() => window.refractionAgent.invoke({
      type: "attachment.open", sessionId, timestamp: message.ts, index,
      ...(message.local ? { pickedPath: attachment.path } : {}),
    }));
  },

  openLibraryFolder: async () => {
    await guarded(() => window.refractionAgent.invoke({ type: "library.open" }));
  },

  resolveApproval: async (decision) => {
    const approval = get().approval;
    if (!approval) return;
    set({ approval: null });
    await window.refractionAgent.invoke({
      type: "approval.resolve",
      requestId: approval.requestId,
      decision,
    });
  },

  setModel: async (provider, id) => {
    const state = (await guarded(() =>
      window.refractionAgent.invoke({ type: "model.set", provider, id }),
    )) as SessionState | null;
    if (state) set({ session: state });
  },

  setThinking: async (level) => {
    const state = (await guarded(() =>
      window.refractionAgent.invoke({ type: "thinking.set", level }),
    )) as SessionState | null;
    if (state) set({ session: state });
  },

  setPermissionMode: async (mode) => {
    const result = (await guarded(() =>
      window.refractionAgent.invoke({ type: "permission.set", mode }),
    )) as { permissionMode: PermissionMode } | null;
    if (result) set({ permissionMode: result.permissionMode, ...(mode === "full" ? { approval: null } : {}) });
  },

  toggleWorkspacePreview: () => set((state) => ({ workspacePreviewOpen: !state.workspacePreviewOpen, workspacePreviewFile: null, workspacePreviewFileWorkspace: null })),
  closeWorkspacePreview: () => set({ workspacePreviewOpen: false, workspacePreviewFile: null, workspacePreviewFileWorkspace: null }),
  previewWorkspaceFile: (path) => set({ workspacePreviewOpen: true, workspacePreviewFile: path, workspacePreviewFileWorkspace: get().workspace }),
  selectWorkspacePreviewFile: (workspacePreviewFile) => set({ workspacePreviewFile, workspacePreviewFileWorkspace: workspacePreviewFile ? get().workspace : null }),
  setWorkspacePreviewWidth: (width) => {
    const workspacePreviewWidth = Math.round(Math.max(280, Math.min(620, width)));
    try { window.localStorage.setItem("refraction-agent.workspacePreviewWidth", String(workspacePreviewWidth)); } catch { /* Keep this session usable when storage is unavailable. */ }
    set({ workspacePreviewWidth });
  },

  saveKey: async (provider, key) => {
    await guarded(() => window.refractionAgent.invoke({ type: "credential.set", provider, key }));
    const credentials = (await window.refractionAgent.invoke({ type: "credential.status" })) as Record<
      string,
      boolean
    >;
    set({ credentials: Object.keys(credentials) });
    await get().bootstrap();
  },

  saveProvider: async (draft) => {
    const providers = (await window.refractionAgent.invoke({
      type: "provider.save",
      ...draft,
    })) as ProviderInfo[];
    set({ providers });
    // 新渠道可能带来新的可用模型，bootstrap 一次把 models/session 对齐
    await get().bootstrap();
    return providers;
  },

  removeProvider: async (id) => {
    const providers = (await window.refractionAgent.invoke({ type: "provider.remove", id })) as ProviderInfo[];
    set({ providers });
    await get().bootstrap();
    return providers;
  },

  toggleProvider: async (id, enabled) => {
    const providers = (await window.refractionAgent.invoke({
      type: "provider.toggle",
      id,
      enabled,
    })) as ProviderInfo[];
    set({ providers });
    // 禁用/启用会改变可选模型，bootstrap 一次把 models 和会话当前模型对齐
    await get().bootstrap();
    return providers;
  },

  probeProvider: async (draft) => {
    return (await window.refractionAgent.invoke({ type: "provider.probe", ...draft })) as ProbeResult;
  },

  pickWorkspace: async () => {
    await navigateWorkspace({ type: "workspace.pick" });
  },

  saveAgentName: async (name) => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "agent.name.set", name })) as { agentName: string } | null;
    if (result) set({ agentName: result.agentName });
    return !!result;
  },

  pickAgentLogo: async () => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "agent.logo.pick" })) as { agentLogo: string } | null;
    if (!result) return false;
    set({ agentLogo: result.agentLogo });
    return true;
  },

  resetAgentLogo: async () => {
    const result = await guarded(() => window.refractionAgent.invoke({ type: "agent.logo.reset" })) as { agentLogo: null } | null;
    if (result) set({ agentLogo: null });
  },

  setSettingsOpen: (open) => set({ settingsOpen: open, view: open ? "models" : "chat" }),
  setView: (view) => set({ view, settingsOpen: view === "models" }),
  refreshSkills: async () => {
    const result = await window.refractionAgent.invoke({ type: "skill.list" }) as SkillListResult;
    set({ globalSkills: result.skills, skillDirectory: result.directory, skillDiagnostics: result.diagnostics });
  },
  importSkill: async () => {
    const result = await window.refractionAgent.invoke({ type: "skill.import" }) as SkillListResult | null;
    if (result) set({ globalSkills: result.skills, skillDirectory: result.directory, skillDiagnostics: result.diagnostics });
  },
  setSkillEnabled: async (name, enabled) => {
    const result = await window.refractionAgent.invoke({ type: "skill.setEnabled", name, enabled }) as SkillListResult;
    set({ globalSkills: result.skills, skillDirectory: result.directory, skillDiagnostics: result.diagnostics });
  },
  removeSkill: async (name) => {
    const result = await window.refractionAgent.invoke({ type: "skill.remove", name }) as SkillListResult;
    set({ globalSkills: result.skills, skillDirectory: result.directory, skillDiagnostics: result.diagnostics });
  },
  refreshBrowse: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.browse.status" }) as McpBrowseStatus;
    set({ browseStatus: result });
  },
  installBrowse: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.browse.install" }) as McpBrowseStatus;
    set({ browseStatus: result, browseUpdate: null });
  },
  checkBrowseUpdate: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.browse.checkUpdate" }) as McpBrowseUpdateInfo;
    set({ browseUpdate: result });
  },
  setBrowseEnabled: async (enabled) => {
    const result = await window.refractionAgent.invoke({ type: "mcp.browse.setEnabled", enabled }) as McpBrowseStatus;
    set({ browseStatus: result });
  },
  startBrowsePair: async () => {
    await window.refractionAgent.invoke({ type: "mcp.browse.pair.start" });
    await get().refreshBrowse();
  },
  stopBrowsePair: async () => {
    await window.refractionAgent.invoke({ type: "mcp.browse.pair.stop" });
    await get().refreshBrowse();
  },
  openBrowseExtension: async () => {
    await window.refractionAgent.invoke({ type: "mcp.browse.openExtension" });
  },
  uninstallBrowse: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.browse.uninstall" }) as McpBrowseStatus;
    set({ browseStatus: result, browseUpdate: null });
  },
  refreshMcpServers: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.servers.list" }) as McpServerSummary[];
    set({ mcpServers: result });
  },
  importMcpServers: async () => {
    const result = await window.refractionAgent.invoke({ type: "mcp.servers.import" }) as McpServerSummary[] | null;
    if (result) set({ mcpServers: result });
  },
  setMcpServerEnabled: async (name, enabled) => {
    const result = await window.refractionAgent.invoke({ type: "mcp.servers.setEnabled", name, enabled }) as McpServerSummary[];
    set({ mcpServers: result });
  },
  removeMcpServer: async (name) => {
    const result = await window.refractionAgent.invoke({ type: "mcp.servers.remove", name }) as McpServerSummary[];
    set({ mcpServers: result });
  },
  setComposerText: (composerText) => set({ composerText, view: "chat" }),
  clearNotice: () => set({ notice: null }),
  setUpdateStatus: (updateStatus) => set({ updateStatus }),
  checkForUpdates: async () => {
    try {
      const status = await window.refractionAgent.invoke({ type: "update.check" }) as UpdateStatus | null;
      if (status) set({ updateStatus: status });
    } catch (err) { set({ error: cleanIpcError(err) }); }
  },
  downloadUpdate: async () => {
    try {
      const status = await window.refractionAgent.invoke({ type: "update.download" }) as UpdateStatus | null;
      if (status) set({ updateStatus: status });
    } catch (err) { set({ error: cleanIpcError(err) }); }
  },
  installUpdate: async () => {
    try {
      const status = await window.refractionAgent.invoke({ type: "update.install" }) as UpdateStatus | null;
      if (status) set({ updateStatus: status });
    } catch (err) { set({ error: cleanIpcError(err) }); }
  },
  openLatestRelease: async () => {
    try { await window.refractionAgent.invoke({ type: "update.openRelease" }); }
    catch (err) { set({ error: cleanIpcError(err) }); }
  },
}));

function transcriptPatch(state: SessionSnapshot): Pick<Store, "messages" | "tools"> {
  const messages = (state.messages ?? []).map(normalizeMessage);
  const tools: Record<string, ToolState> = {};
  for (const [index, raw] of (state.messages ?? []).entries()) {
    for (const part of Array.isArray(raw.content) ? raw.content : []) {
      if (part.type === "toolCall") tools[part.id] = {
        toolCallId: part.id, messageId: messages[index]?.id, messageTs: Number(raw.timestamp ?? 0), toolName: part.name, args: part.arguments,
        status: state.isStreaming ? "running" : "error", startedAt: raw.timestamp ?? 0,
      };
    }
    if (raw.role === "toolResult" && tools[raw.toolCallId]) {
      Object.assign(tools[raw.toolCallId], { result: raw, status: raw.isError ? "error" : "done", endedAt: raw.timestamp });
    }
  }
  return { messages, tools };
}

function applySession(state: SessionSnapshot) {
  const workspaceChanged = useStore.getState().workspace !== state.workspace;
  useStore.setState({
    session: state, workspace: state.workspace, ...transcriptPatch(state),
    streaming: null, approval: null, composerText: "", attachments: [], editingMessage: null, error: null,
    notice: null, retryNotice: null, fileChanges: [], view: "chat", settingsOpen: false,
    ...(workspaceChanged ? { workspacePreviewFile: null, workspacePreviewFileWorkspace: null } : {}),
  });
}

async function navigateSession(command: { type: "session.create"; workspace?: string } | { type: "session.open"; path: string }) {
  if (useStore.getState().navigationBusy) return;
  useStore.setState({ navigationBusy: true });
  try {
    const state = await guarded(() => window.refractionAgent.invoke(command)) as SessionSnapshot | null;
    if (state) applySession(state);
  } finally { useStore.setState({ navigationBusy: false }); }
}

async function navigateWorkspace(command: { type: "workspace.switch"; path: string } | { type: "workspace.pick" }) {
  if (useStore.getState().navigationBusy) return;
  useStore.setState({ navigationBusy: true });
  try {
    const result = await guarded(() => window.refractionAgent.invoke(command)) as WorkspaceResult | null;
    if (result) {
      applySession(result.state);
      useStore.setState({ defaultWorkspace: result.defaultWorkspace, workspaces: result.workspaces, sessions: result.sessions });
    }
  } finally { useStore.setState({ navigationBusy: false }); }
}

/** IPC 失败不该把 React 树炸掉，统一收敛到 error banner */
async function guarded<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    useStore.setState({ error: cleanIpcError(err) });
    return null;
  }
}

/** Electron 会把主进程异常包成 "Error invoking remote method ..." */
function cleanIpcError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const marker = /Error invoking remote method '[^']+':\s*(?:Error:\s*)?/;
  return raw.replace(marker, "").trim() || raw;
}

/**
 * 把底层报错翻译成一句能照着修的话。
 * 自定义渠道最常见的三种死法：地址写错、Key 不对、网关不认 tools。
 */
/**
 * pi 的重试会为每一次失败尝试各发一条空助手消息（content 为空、stopReason 为 error/aborted）。
 * 这类消息是「同一件事的多次尝试」，渲染时应视为同一条，否则失败时会刷出一排重复气泡。
 */
function isBlankFailure(m: ChatMessage): boolean {
  return (
    m.role === "assistant" &&
    !extractText(m.content).trim() &&
    (m.stopReason === "error" || m.stopReason === "aborted")
  );
}

function explainFailure(raw?: string): string {
  const msg = (raw ?? "").trim();
  if (!msg) return "模型调用失败，没有更多信息。";
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) {
    return `连不上这个渠道的地址，检查 Base URL 是否可达。原始错误：${msg}`;
  }
  if (/certificate|self.signed|SSL|TLS/i.test(msg)) {
    return `HTTPS 证书校验失败，检查 Base URL 的证书。原始错误：${msg}`;
  }
  if (/401|403|invalid.api.key|unauthorized|authentication/i.test(msg)) {
    return `鉴权失败，检查这个渠道的 API Key。原始错误：${msg}`;
  }
  if (/404|not found/i.test(msg)) {
    return `接口不存在，Base URL 可能少了或多了 /v1 这类前缀。原始错误：${msg}`;
  }
  if (/tools|tool_choice|function/i.test(msg)) {
    return `这个网关不支持工具调用（tools），Agent 需要它才能读写文件。原始错误：${msg}`;
  }
  if (/timeout|ETIMEDOUT|aborted/i.test(msg)) {
    return `请求超时，检查网络或网关负载。原始错误：${msg}`;
  }
  return msg;
}

function applyAgentEvent(
  payload: AgentPayload,
  set: SetFn,
  get: () => Store,
): void {
  switch (payload.type) {
    case "agent_start": {
      const session = get().session;
      set({ ...(session ? { session: { ...session, isStreaming: true } } : {}), fileChanges: [] });
      return;
    }

    case "message_start": {
      const msg = normalizeMessage(payload.message);
      if (msg.role !== "assistant") return;
      const blank = !extractText(msg.content).trim();
      // 空的 assistant 消息不能当成「已经出字了」：一旦把它塞进 streaming，
      // 「思考中」的判定就会失效，界面上只会剩一个几乎看不见的空气泡。
      // 重试时上一轮留下的空失败气泡也顺手撤掉，别在重试提示旁边杵着。
      set((s) => ({
        streaming: blank ? null : msg,
        retryNotice: null,
        messages: blank ? s.messages.filter((m) => !isBlankFailure(m)) : s.messages,
      }));
      return;
    }

    case "message_update": {
      const msg = normalizeMessage(payload.message);
      if (msg.role !== "assistant") return;
      const tools = { ...get().tools };
      let hasPartialTool = false;
      for (const part of Array.isArray(msg.content) ? msg.content : []) {
        if (part?.type !== "toolCall" || typeof part.id !== "string" || typeof part.name !== "string") continue;
        const current = tools[part.id];
        tools[part.id] = {
          toolCallId: part.id,
          messageId: msg.id,
          messageTs: msg.ts,
          toolName: part.name,
          args: part.arguments ?? {},
          status: current?.status === "running" ? "running" : "preparing",
          startedAt: current?.startedAt ?? Date.now(),
          ...(current?.progress ? { progress: current.progress } : {}),
          ...(current?.result ? { result: current.result } : {}),
          ...(current?.endedAt ? { endedAt: current.endedAt } : {}),
        };
        hasPartialTool = true;
      }
      const text = extractText(msg.content).trim();
      set({
        ...(hasPartialTool ? { tools } : {}),
        ...(text ? { streaming: msg } : {}),
        retryNotice: null,
      });
      return;
    }

    case "message_end": {
      const msg = normalizeMessage(payload.message);

      // 用户消息：pi 会把我们刚发的那条回放一遍，用真的替换掉本地乐观回显
      if (msg.role === "user") {
        set((s) => {
          const echoed = s.messages.some((m) => m.id === msg.id);
          const withoutLocal = s.messages.filter((m) => !m.local);
          return { messages: echoed ? withoutLocal : [...withoutLocal, msg] };
        });
        return;
      }

      /**
       * 助手消息收尾。失败的空消息（content 为空、stopReason 是 error/aborted）
       * 每次重试都会来一条，直接 append 就会堆出三个一模一样的失败气泡，
       * 所以这里整体只保留最后一条。
       */
      set((s) => {
        let list = s.messages.filter((m) => m.id !== msg.id);
        if (isBlankFailure(msg)) list = list.filter((m) => !isBlankFailure(m));
        return { messages: [...list, msg], streaming: null };
      });
      return;
    }

    case "tool_execution_start": {
      const tools = { ...get().tools };
      tools[payload.toolCallId] = {
        ...tools[payload.toolCallId],
        toolCallId: payload.toolCallId,
        toolName: payload.toolName,
        args: payload.args,
        status: "running",
        startedAt: tools[payload.toolCallId]?.startedAt ?? Date.now(),
      };
      set({ tools });
      return;
    }

    case "tool_execution_update": {
      const tools = { ...get().tools };
      const tool = tools[payload.toolCallId];
      if (tool) {
        tools[payload.toolCallId] = {
          ...tool,
          progress: extractText(payload.partialResult) || tool.progress,
        };
        set({ tools });
      }
      return;
    }

    case "tool_execution_end": {
      const tools = { ...get().tools };
      const tool = tools[payload.toolCallId];
      if (tool) {
        const completed = {
          ...tool,
          status: payload.isError ? "error" : "done",
          result: payload.result,
          endedAt: Date.now(),
        } satisfies ToolState;
        const fileChange = !payload.isError ? fileChangeFromTool(completed) : null;
        set((state) => ({
          tools: { ...state.tools, [payload.toolCallId]: completed },
          ...(fileChange ? { fileChanges: upsertFileChange(state.fileChanges, fileChange) } : {}),
        }));
      }
      return;
    }

    case "agent_settled": {
      const session = get().session;
      // notice 也要一起收：它是重试/压缩这类「进行中」的提示，
      // 本轮已经结束了还挂着，看起来就像程序卡在那一步
      set({
        streaming: null,
        retryNotice: null,
        notice: null,
        session: session ? { ...session, isStreaming: false } : session,
      });
      return;
    }

    /**
     * 重试全部失败的收尾。pi 在耗尽重试后：
     *   - 助手消息 content 是空数组、stopReason 是 "error"（渲染出来是个空气泡）
     *   - 不会发 error 事件，只会发这个 auto_retry_end
     * 不处理它，用户看到的就是「一直静默」——这正是自定义渠道填错地址时的表现。
     */
    case "auto_retry_end": {
      const session = get().session;
      if (!payload.success) {
        set({
          error: explainFailure(payload.finalError),
          streaming: null,
          retryNotice: null,
          // 重试已经放弃了，那条「8s 后重试（3/3）」就不该继续留着
          notice: null,
          session: session ? { ...session, isStreaming: false } : session,
        });
      }
      return;
    }

    default:
      return;
  }
}

function normalizeMessage(raw: any): ChatMessage {
  // Parse once for live echoes and history, never on each assistant token.
  const user = raw?.role === "user" ? presentUserMessage(extractText(raw.content)) : undefined;
  return {
    id: String(raw?.id ?? `${raw?.role ?? "msg"}-${raw?.timestamp ?? Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    role: String(raw?.role ?? "assistant"),
    content: user?.text ?? raw?.content ?? "",
    attachments: user?.attachments,
    skills: user?.skills,
    sessionEntryId: typeof raw?.sessionEntryId === "string" ? raw.sessionEntryId : undefined,
    taskMetrics: raw?.taskMetrics && typeof raw.taskMetrics.durationMs === "number" ? raw.taskMetrics : undefined,
    ts: Number(raw?.timestamp ?? Date.now()),
    stopReason: typeof raw?.stopReason === "string" ? raw.stopReason : undefined,
  };
}

function touchSessionSummary(
  sessions: SessionSummary[],
  session: SessionState | null,
  workspace: string,
  text: string,
  updatedAt: number,
): SessionSummary[] {
  const sessionPath = session?.sessionPath;
  if (!sessionPath) return sessions;
  const existing = sessions.find((item) => item.path === sessionPath);
  const fallbackTitle = text.trim().split(/\r?\n/, 1)[0]?.trim().slice(0, 60) || "未命名会话";
  const title = existing && existing.title !== "未命名会话" ? existing.title : fallbackTitle;
  const next: SessionSummary = {
    path: sessionPath,
    id: existing?.id ?? session.sessionId,
    title,
    cwd: existing?.cwd ?? workspace,
    updatedAt,
    messageCount: (existing?.messageCount ?? 0) + 1,
    isStreaming: true,
  };
  return [next, ...sessions.filter((item) => item.path !== sessionPath)];
}

export function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => {
        if (typeof part === "string") return part;
        if (part?.type === "text") return part.text ?? "";
        if (part?.type === "toolResult") return extractText(part.content);
        return "";
      })
      .join("");
  }
  if (content && typeof content === "object") {
    const obj = content as any;
    if (typeof obj.text === "string") return obj.text;
    if (Array.isArray(obj.content)) return extractText(obj.content);
  }
  return "";
}

function fileChangeFromTool(tool: ToolState): FileChange | null {
  if (tool.toolName !== "write" && tool.toolName !== "edit") return null;
  const args = tool.args && typeof tool.args === "object" ? tool.args as Record<string, unknown> : {};
  const filePath = typeof args.path === "string" ? args.path : typeof args.file_path === "string" ? args.file_path : "";
  if (!filePath) return null;
  if (tool.toolName === "write") {
    const content = typeof args.content === "string" ? args.content : "";
    return { path: filePath, action: "write", lines: lineCount(content) };
  }
  const edits = Array.isArray(args.edits) ? args.edits.length : 1;
  return { path: filePath, action: "edit", edits };
}

function lineCount(content: string): number {
  if (!content) return 0;
  const lines = content.split(/\r\n|\r|\n/).length;
  return /(?:\r\n|\r|\n)$/.test(content) ? lines - 1 : lines;
}

function upsertFileChange(changes: FileChange[], next: FileChange): FileChange[] {
  const index = changes.findIndex((change) => change.path === next.path);
  if (index < 0) return [...changes, next];
  const updated = [...changes];
  updated[index] = next;
  return updated;
}
