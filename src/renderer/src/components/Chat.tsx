import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { defaultSchema } from "rehype-sanitize";
import { extractText, useStore, type ChatMessage, type FileChange, type ToolState } from "../store";
import { currentUiLanguage, t } from "../i18n";
import { Icon } from "./Icon";
import { localFilePath, normalizeLocalFileLinks } from "@shared/file-links";

type Item =
  | { kind: "msg"; ts: number; message: ChatMessage }
  | { kind: "tool"; ts: number; tool: ToolState };

const markdownSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), "file"],
  },
};

export function Chat() {
  const messages = useStore((s) => s.messages);
  const streaming = useStore((s) => s.streaming);
  const tools = useStore((s) => s.tools);
  const fileChanges = useStore((s) => s.fileChanges);
  const isStreaming = useStore((s) => s.session?.isStreaming ?? false);
  const retryNotice = useStore((s) => s.retryNotice);

  const items = useMemo<Item[]>(() => {
    const messagesById = new Map<string, ChatMessage>();
    for (const m of messages) {
      // toolResult 由工具卡片承载，避免重复渲染
      if (m.role === "toolResult") continue;
      messagesById.set(m.id, m);
    }
    // 流式中的回复也参与同一次排序；它落入 messages 后仍使用同一个 id 和时间位置。
    if (streaming && streaming.role !== "toolResult") messagesById.set(streaming.id, streaming);

    const orderedMessages = [...messagesById.values()].sort((a, b) => a.ts - b.ts);
    const toolsByMessage = new Map<string, ToolState[]>();
    const toolsByPendingMessage = new Map<number, ToolState[]>();
    const unownedTools: ToolState[] = [];
    for (const tool of Object.values(tools)) {
      if (tool.messageId && !messagesById.has(tool.messageId) && tool.messageTs !== undefined) {
        const group = toolsByPendingMessage.get(tool.messageTs) ?? [];
        group.push(tool);
        toolsByPendingMessage.set(tool.messageTs, group);
        continue;
      }
      if (!tool.messageId || !messagesById.has(tool.messageId)) {
        unownedTools.push(tool);
        continue;
      }
      const group = toolsByMessage.get(tool.messageId) ?? [];
      group.push(tool);
      toolsByMessage.set(tool.messageId, group);
    }

    const groups: { ts: number; items: Item[] }[] = [];
    for (const message of orderedMessages) {
      const items: Item[] = [{ kind: "msg", ts: message.ts, message }];
      // 将工具卡片固定在发起它的 assistant 回复下面，避免流式状态切换时按时间戳换位。
      for (const tool of toolsByMessage.get(message.id) ?? []) {
        items.push({ kind: "tool", ts: message.ts, tool });
      }
      groups.push({ ts: message.ts, items });
    }
    // 工具调用可能先于首个文本 token 到达。此时用其 assistant 消息时间占住位置，
    // 等正文出现后工具卡自然接到该回复下面，不会从用户消息一侧跳过去。
    for (const [ts, pendingTools] of toolsByPendingMessage) groups.push({
      ts,
      items: pendingTools.map((tool) => ({ kind: "tool", ts, tool })),
    });
    for (const tool of unownedTools) groups.push({
      ts: tool.startedAt,
      items: [{ kind: "tool", ts: tool.startedAt, tool }],
    });
    return groups.sort((a, b) => a.ts - b.ts).flatMap((group) => group.items);
  }, [messages, streaming, tools]);

  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [items.length, streaming, isStreaming, retryNotice, fileChanges, tools]);

  const lastItem = [...items].reverse().find((item) => item.kind === "msg");
  const lastIsUser = lastItem?.kind === "msg" && lastItem.message.role === "user";
  // 空 assistant 气泡会在 message_end 后短暂留在末尾，这时不能接着显示「思考中」
  const lastIsEmptyAssistant =
    lastItem?.kind === "msg" &&
    lastItem.message.role === "assistant" &&
    !extractText(lastItem.message.content).trim();
  // 一旦真的开始出字，就不该再显示「思考中」了。
  // 重试期间也必须显示：retryNotice 的唯一渲染处就在这个指示器里，
  // 若这里把它排除掉，重试的那几秒界面会完全静默——正是「发了没反应」的观感来源。
  const waiting =
    isStreaming &&
    !streaming &&
    (retryNotice !== null || lastIsUser || lastIsEmptyAssistant);
  const waitingIndex = waiting ? items.reduce((index, item, current) => item.kind === "msg" ? current + 1 : index, 0) : -1;

  return (
    <div
      className="chat"
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      {items.length === 0 && !streaming && !waiting && (
        <div className="chat-hint">
          <p>{t("描述一个任务，Agent 会读写文件、执行命令来把它做完。", "Describe a task. Your agent can read and write files, run commands, and get it done.")}</p>
          <p className="muted">{t("写操作与命令执行都会先征求你的同意。", "File changes and commands ask for your approval first.")}</p>
        </div>
      )}

      {waitingIndex === 0 && <Thinking retry={retryNotice} />}
      {items.map((item, index) => (
        <Fragment key={item.kind === "msg" ? item.message.id : item.tool.toolCallId}>
          {waitingIndex === index && <Thinking retry={retryNotice} />}
          {item.kind === "msg" ? (
            <MessageBubble message={item.message} streaming={item.message.id === streaming?.id} />
          ) : (
            <ToolCard tool={item.tool} />
          )}
        </Fragment>
      ))}

      {waitingIndex === items.length && waitingIndex !== 0 && <Thinking retry={retryNotice} />}
      {fileChanges.length > 0 && <FileChanges changes={fileChanges} />}
    </div>
  );
}

/** 首个 token 到达前的占位。模型越慢、渠道越可疑，这个提示越重要 */
function Thinking({ retry }: { retry: string | null }) {
  return (
    <div className="msg assistant thinking">
      <div className="avatar"><AgentFace /></div>
      <div className="body">
        <span className="dots">
          <i />
          <i />
          <i />
        </span>
        <span className="thinking-text">{retry ? t(retry) : t("思考中…", "Thinking…")}</span>
      </div>
    </div>
  );
}

function MessageBubble({ message, streaming }: { message: ChatMessage; streaming?: boolean }) {
  const artifactMenu = useArtifactMenu();
  const isUser = message.role === "user";
  const text = extractText(message.content);
  const attachmentNames = message.attachments ?? [];
  const skillNames = message.skills ?? [];
  const previewWorkspaceFile = useStore((s) => s.previewWorkspaceFile);
  const openAttachment = useStore((s) => s.openAttachment);
  const editMessage = useStore((s) => s.editMessage);
  const editingMessage = useStore((s) => s.editingMessage);
  const copyText = useStore((s) => s.copyText);
  const isStreaming = useStore((s) => s.session?.isStreaming ?? false);
  const [copied, setCopied] = useState(false);
  const failed = !isUser && (message.stopReason === "error" || message.stopReason === "aborted");

  if (isUser && editingMessage?.messageId === message.id) {
    return <InlineMessageEditor message={message} onCancel={() => useStore.getState().cancelEditMessage()} />;
  }

  async function copyMessage() {
    if (!text) return;
    const copied = await copyText(text);
    if (!copied) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  // 出错时 pi 发的是一条 content 为空的 assistant 消息。
  // 直接 return null 的话界面上什么都没有，用户只会觉得「发了没反应」。
  if (!text.trim() && !attachmentNames.length && !skillNames.length && !streaming && !message.taskMetrics) {
    if (failed) {
      return (
        <div className="msg assistant failed">
          <div className="avatar"><AgentFace /></div>
          <div className="body">
            <p className="plain">
              {message.stopReason === "aborted" ? t("本轮已中止。", "This turn was stopped.") : t("这轮没有产出内容（模型调用失败）。", "No content was produced (the model call failed).")}
            </p>
            {message.taskMetrics && <TaskMetricsFooter metrics={message.taskMetrics} />}
          </div>
        </div>
      );
    }
    return null;
  }

  return (
    <div className={`msg ${isUser ? "user" : "assistant"}`}>
      <div className="avatar">{isUser ? t("你", "You") : <AgentFace />}</div>
      <div className="msg-content-column">
        <div className="body">
        {isUser ? (
          <>
            {text && <p className="plain">{text}</p>}
            {attachmentNames.length > 0 && (
              <div className="msg-attachments">
                {attachmentNames.map((attachment, index) => (
                  <button type="button" className="msg-attachment msg-attachment-open" key={`${attachment.name}-${index}`}
                    title={t(`使用系统应用打开 ${attachment.name}`, `Open ${attachment.name} with the default application`)}
                    onClick={() => void openAttachment(message, index)}>
                    <Icon name="file" size={12} /><span>{attachment.name}</span>
                  </button>
                ))}
              </div>
            )}
            {skillNames.map((name, index) => (
              <div className="msg-attachments msg-skills" key={`${name}-${index}`}>
                <span className="msg-attachment msg-skill" title={t(`已使用技能：${name}`, `Skill used: ${name}`)}>
                  <Icon name="spark" size={12} /><span>{t("技能：", "Skill: ")}{name}</span>
                </span>
              </div>
            ))}
          </>
        ) : (
          <div className="markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[normalizeLocalFileLinks, [rehypeSanitize, markdownSchema]]}
              urlTransform={(value, key) => key === "href" && localFilePath(value) !== null ? value : defaultUrlTransform(value)} components={{
              a: ({ href, children }) => {
                const external = !!href && /^(https?:|mailto:)/i.test(href);
                const filePath = href ? localFilePath(href) : null;
                return <a className={filePath ? "workspace-file-link" : undefined} href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}
                  onContextMenu={(event) => { if (filePath) artifactMenu.open(event, filePath); }}
                  onClick={(event) => {
                    if (!filePath) return;
                    event.preventDefault();
                    previewWorkspaceFile(filePath);
                  }}>{children}</a>;
              },
            }}>
              {text}
            </ReactMarkdown>
            {streaming && <span className="caret" />}
          </div>
        )}
        {artifactMenu.menu && <ArtifactContextMenu menu={artifactMenu.menu} menuRef={artifactMenu.menuRef} onClose={artifactMenu.close} />}
        </div>
        {!isUser && message.taskMetrics && !streaming && <TaskMetricsFooter metrics={message.taskMetrics} />}
        <MessageActions
          copied={copied}
          onCopy={() => void copyMessage()}
          onEdit={isUser && message.sessionEntryId && !isStreaming ? () => editMessage(message) : undefined}
        />
      </div>
    </div>
  );
}

function TaskMetricsFooter({ metrics }: { metrics: NonNullable<ChatMessage["taskMetrics"]> }) {
  const duration = formatTaskDuration(metrics.durationMs);
  const totalTokens = metrics.totalTokens;
  const tokenLabel = totalTokens === undefined
    ? t("Token 用量暂不可用", "Token usage unavailable")
    : t(`约 ${formatTaskTokens(totalTokens)} tokens`, `~${formatTaskTokens(totalTokens)} tokens`);
  const detail = metrics.inputTokens !== undefined && metrics.outputTokens !== undefined
    ? t(`输入 ${formatTaskTokens(metrics.inputTokens)} · 输出 ${formatTaskTokens(metrics.outputTokens)} · 总量含缓存`, `Input ${formatTaskTokens(metrics.inputTokens)} · output ${formatTaskTokens(metrics.outputTokens)} · total includes cache`)
    : tokenLabel;
  return <div className="task-metrics" title={detail}>
    <Icon name="clock" size={12} />
    <span>{duration}</span>
    <span className="task-metrics-separator">·</span>
    <span>{tokenLabel}</span>
  </div>;
}

function formatTaskDuration(durationMs: number): string {
  const seconds = Math.max(0, durationMs) / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}m ${remainder}s`;
}

function formatTaskTokens(tokens: number): string {
  const rounded = Math.max(0, Math.round(tokens));
  const locale = currentUiLanguage() === "en" ? "en-US" : "zh-CN";
  if (rounded >= 1000) {
    const compact = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(rounded / 1000);
    return `${compact}k`;
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(rounded);
}

function InlineMessageEditor({ message, onCancel }: { message: ChatMessage; onCancel: () => void }) {
  const sendEditedMessage = useStore((s) => s.sendEditedMessage);
  const openAttachment = useStore((s) => s.openAttachment);
  const [text, setText] = useState(extractText(message.content));
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
  }, []);

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    const accepted = await sendEditedMessage(value);
    if (!accepted) setBusy(false);
  }

  return <div className="msg user message-editing">
    <div className="avatar">{t("你", "You")}</div>
    <div className="msg-content-column">
      <div className="inline-message-editor">
        <textarea
          ref={input}
          value={text}
          rows={Math.min(6, Math.max(2, text.split(/\r\n|\r|\n/).length))}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); onCancel(); }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); }
          }}
        />
        {message.attachments?.length ? <div className="inline-edit-attachments">
          {message.attachments.map((attachment, index) => <button type="button" className="msg-attachment msg-attachment-open" key={`${attachment.path}-${index}`} onClick={() => void openAttachment(message, index)} title={t(`使用系统应用打开 ${attachment.name}`, `Open ${attachment.name} with the default application`)}><Icon name="file" size={12} /><span>{attachment.name}</span></button>)}
        </div> : null}
        <div className="inline-edit-footer">
          <span>{t("编辑后将从此处重新开始对话，产物也将回退至此信息前版本", "Editing restarts the conversation here and restores artifacts to the version before this message.")}</span>
          <button type="button" className="inline-edit-cancel" disabled={busy} onClick={onCancel}>{t("取消", "Cancel")}</button>
          <button type="button" className="inline-edit-submit" disabled={busy || !text.trim()} onClick={() => void submit()}>{busy ? t("发送中…", "Sending…") : t("重新发送", "Resend")}</button>
        </div>
      </div>
    </div>
  </div>;
}

function MessageActions({ copied, onCopy, onEdit }: { copied: boolean; onCopy: () => void; onEdit?: () => void }) {
  return <div className="message-actions">
    <button type="button" className="message-action" onClick={onCopy} title={copied ? t("已复制", "Copied") : t("复制消息", "Copy message")} aria-label={copied ? t("已复制", "Copied") : t("复制消息", "Copy message")}>
      <Icon name={copied ? "check" : "copy"} size={13} />
    </button>
    {onEdit && <button type="button" className="message-action" onClick={onEdit} title={t("编辑并重新发送", "Edit and resend")} aria-label={t("编辑并重新发送", "Edit and resend")}><Icon name="edit" size={13} /></button>}
  </div>;
}

function AgentFace() {
  const logo = useStore((s) => s.agentLogo);
  return logo ? <img src={logo} alt="" /> : <Icon name="spark" size={17} />;
}

function ToolCard({ tool }: { tool: ToolState }) {
  const [open, setOpen] = useState(false);
  const duration = tool.endedAt ? `${((tool.endedAt - tool.startedAt) / 1000).toFixed(1)}s` : "…";
  const resultText = extractText(tool.result);
  const resultImages = extractImages(tool.result);
  const details = fileToolDetails(tool);
  const summary = details ? `${details.path} · ${details.progress}` : summarize(tool.args);

  return (
    <div className={`tool ${tool.status}`}>
      <button className="tool-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className={`status-dot ${tool.status}`} />
        <span className="tool-name">{tool.toolName}</span>
        <span className={`tool-summary ${details ? "file-artifact" : ""}`}>{summary}</span>
        <span className="tool-time">{duration}</span>
        <span className="chev">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="tool-body">
          {details && <div className="tool-file-progress"><strong>{details.progress}</strong><span>{details.count}</span></div>}
          {details?.preview && <pre className="tool-live-code">{details.preview}</pre>}
          {!details && <pre className="tool-args">{safeJson(tool.args)}</pre>}
          {tool.progress && <pre className="tool-out">{tool.progress}</pre>}
          {resultText && <pre className="tool-out">{resultText.slice(0, 8000)}</pre>}
          {resultImages.map((image, index) => <img className="tool-result-image" key={index} src={`data:${image.mimeType};base64,${image.data}`} alt={t("浏览器工具截图", "Browser tool screenshot")} />)}
        </div>
      )}
    </div>
  );
}

function extractImages(value: unknown): { data: string; mimeType: string }[] {
  if (!Array.isArray(value)) {
    if (!value || typeof value !== "object") return [];
    const object = value as Record<string, unknown>;
    if (Array.isArray(object.content)) return extractImages(object.content);
    return [];
  }
  const images: { data: string; mimeType: string }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const part = item as Record<string, unknown>;
    if (part.type === "image" && typeof part.data === "string" && part.data.length <= 16_000_000 && typeof part.mimeType === "string" && /^image\/(?:png|jpeg|webp|gif)$/.test(part.mimeType)) {
      images.push({ data: part.data, mimeType: part.mimeType });
      if (images.length >= 4) break;
    } else if (Array.isArray(part.content)) {
      images.push(...extractImages(part.content).slice(0, 4 - images.length));
      if (images.length >= 4) break;
    }
  }
  return images;
}

function fileToolDetails(tool: ToolState): { path: string; progress: string; count: string; preview?: string } | null {
  if (tool.toolName !== "write" && tool.toolName !== "edit") return null;
  const args = tool.args && typeof tool.args === "object" ? tool.args as Record<string, unknown> : {};
  const path = typeof args.path === "string" ? args.path : typeof args.file_path === "string" ? args.file_path : t("正在确定文件路径…", "Finding file path…");
  if (tool.toolName === "write") {
    const content = typeof args.content === "string" ? args.content : "";
    const lines = content ? content.split(/\r\n|\r|\n/) : [];
    if (/(?:\r\n|\r|\n)$/.test(content)) lines.pop();
    const progress = tool.status === "preparing" ? t("正在生成内容", "Generating content") : tool.status === "running" ? t("正在写入文件", "Writing file") : tool.status === "error" ? t("写入失败", "Write failed") : t("已写入文件", "File written");
    return { path, progress, count: t(`约 ${lines.length} 行`, `~${lines.length} lines`), ...(tool.status === "preparing" || tool.status === "running" ? { preview: lines.slice(-12).join("\n") } : {}) };
  }
  const edits = Array.isArray(args.edits) ? args.edits.length : 0;
  const progress = tool.status === "preparing" ? t("正在生成修改", "Preparing changes") : tool.status === "running" ? t("正在应用修改", "Applying changes") : tool.status === "error" ? t("修改失败", "Edit failed") : t("已修改文件", "File updated");
  return { path, progress, count: t(`${edits} 处修改`, `${edits} edits`) };
}

function FileChanges({ changes }: { changes: FileChange[] }) {
  const artifactMenu = useArtifactMenu();

  return <section className="chat-file-changes" aria-label={t("本轮文件变更", "Files changed this turn")}>
    <strong>{t("本轮文件变更", "Files changed this turn")}</strong>
    {changes.map((change) => <div key={change.path} className="chat-file-change" onContextMenu={(event) => artifactMenu.open(event, change.path)}>
      <Icon name="file" size={14} />
      <span title={change.path}>{change.path}</span>
      <small>{change.action === "write" ? t(`写入 · ${change.lines ?? 0} 行`, `Wrote · ${change.lines ?? 0} lines`) : t(`修改 · ${change.edits ?? 0} 处`, `Edited · ${change.edits ?? 0} changes`)}</small>
      <button type="button" className="chat-file-change-menu" title={t("文件操作", "File actions")} aria-label={t(`文件操作：${change.path}`, `File actions: ${change.path}`)} onClick={(event) => artifactMenu.open(event, change.path)}><Icon name="more" size={15} /></button>
    </div>)}
    {artifactMenu.menu && <ArtifactContextMenu menu={artifactMenu.menu} menuRef={artifactMenu.menuRef} onClose={artifactMenu.close} />}
  </section>;
}

function useArtifactMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("pointerdown", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOnOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [menu]);

  return {
    menu,
    menuRef,
    close: () => setMenu(null),
    open: (event: MouseEvent, path: string) => {
      event.preventDefault();
      setMenu({
        x: Math.max(8, Math.min(event.clientX, window.innerWidth - 228)),
        y: Math.max(8, Math.min(event.clientY, window.innerHeight - 108)),
        path,
      });
    },
  };
}

function ArtifactContextMenu({ menu, menuRef, onClose }: {
  menu: { x: number; y: number; path: string };
  menuRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const openWorkspaceFile = useStore((s) => s.openWorkspaceFile);
  const revealWorkspaceFile = useStore((s) => s.revealWorkspaceFile);
  return <div ref={menuRef} className="artifact-context-menu" role="menu" aria-label={t("产物文件操作", "Artifact file actions")} style={{ left: menu.x, top: menu.y }}>
    <div className="context-menu-title" title={menu.path}>{menu.path}</div>
    <button type="button" role="menuitem" onClick={() => { onClose(); void revealWorkspaceFile(menu.path); }}><Icon name="folder" size={15} />{t("在所在目录中显示", "Show in containing folder")}</button>
    <button type="button" role="menuitem" onClick={() => { onClose(); void openWorkspaceFile(menu.path); }}><Icon name="file" size={15} />{t("用默认应用打开", "Open with default app")}</button>
  </div>;
}

function summarize(args: unknown): string {
  try {
    const s = typeof args === "string" ? args : JSON.stringify(args);
    return s.length > 90 ? `${s.slice(0, 87)}…` : s;
  } catch {
    return "";
  }
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}
