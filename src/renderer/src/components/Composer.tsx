import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import type { ThinkingLevel } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

const THINKING_LABELS: Record<ThinkingLevel, string> = {
  off: "快速", low: "轻量", medium: "均衡", high: "深度",
};
const THINKING_LABELS_EN: Record<ThinkingLevel, string> = {
  off: "Fast", low: "Light", medium: "Balanced", high: "Deep",
};

export function Composer({ disabled }: { disabled: boolean }) {
  const text = useStore((s) => s.composerText);
  const setText = useStore((s) => s.setComposerText);
  const send = useStore((s) => s.send);
  const abort = useStore((s) => s.abort);
  const isStreaming = useStore((s) => s.session?.isStreaming ?? false);
  const workspace = useStore((s) => s.workspace);
  const hasConversation = useStore((s) => s.messages.length > 0);
  const agentName = useStore((s) => s.agentName);
  const workspaces = useStore((s) => s.workspaces);
  const switchWorkspace = useStore((s) => s.switchWorkspace);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const pickWorkspace = useStore((s) => s.pickWorkspace);
  const models = useStore((s) => s.models);
  const providers = useStore((s) => s.providers);
  const current = useStore((s) => s.session?.model);
  const sessionId = useStore((s) => s.session?.sessionId ?? "");
  const usage = useStore((s) => s.session?.usage);
  const setModel = useStore((s) => s.setModel);
  const setThinking = useStore((s) => s.setThinking);
  const permissionMode = useStore((s) => s.permissionMode);
  const setPermissionMode = useStore((s) => s.setPermissionMode);
  const attachments = useStore((s) => s.attachments);
  const pickAttachments = useStore((s) => s.pickAttachments);
  const addDroppedAttachments = useStore((s) => s.addDroppedAttachments);
  const removeAttachment = useStore((s) => s.removeAttachment);
  const availableSkills = useStore((s) => s.availableSkills);
  const thinking = useStore((s) => s.session?.thinkingLevel ?? "off");
  const thinkingLevels = useStore((s) => s.session?.availableThinkingLevels);
  const canChangeThinking = !!thinkingLevels && thinkingLevels.length > 1;
  const input = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const availableModels = useMemo(() => models.filter((model) => model.available), [models]);
  // 下拉展开时按渠道分组（渠道名作分组标题，模型列在下面），收起时只显示模型名
  const modelGroups = useMemo(() => {
    const order = new Map(providers.map((provider, index) => [provider.id, index]));
    const nameOf = new Map(providers.map((provider) => [provider.id, provider.name]));
    const groups = new Map<string, { provider: string; label: string; models: typeof availableModels }>();
    for (const model of availableModels) {
      let group = groups.get(model.provider);
      if (!group) {
        group = { provider: model.provider, label: nameOf.get(model.provider) ?? model.provider, models: [] };
        groups.set(model.provider, group);
      }
      group.models.push(model);
    }
    return [...groups.values()].sort(
      (a, b) => (order.get(a.provider) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.provider) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [availableModels, providers]);
  const currentKey = current ? `${current.provider}/${current.id}` : "";
  const currentModelName = current
    ? models.find((model) => model.provider === current.provider && model.id === current.id)?.name ?? current.id
    : "";
  const contextWindow = current ? models.find((model) => model.provider === current.provider && model.id === current.id)?.contextWindow ?? 0 : 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelWrap = useRef<HTMLDivElement>(null);
  const [skills, setSkills] = useState<{ name: string; description: string }[]>([]);
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  useEffect(() => {
    if (!modelMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !modelWrap.current?.contains(event.target)) setModelMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setModelMenuOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [modelMenuOpen]);
  useEffect(() => {
    let current = true;
    void availableSkills().then((items) => { if (current) setSkills(items); }).catch(() => { if (current) setSkills([]); });
    return () => { current = false; };
  }, [availableSkills, workspace]);

  async function submit() {
    const value = text.trim();
    if (!value || disabled || navigationBusy) return;
    setText("");
    if (input.current) input.current.style.height = "auto";
    const accepted = await send(value, attachments, selectedSkill ?? undefined);
    if (accepted) setSelectedSkill(null);
    else {
      setText(value);
      if (input.current) {
        input.current.style.height = "auto";
        input.current.style.height = `${Math.min(input.current.scrollHeight, 180)}px`;
      }
    }
  }

  function isFileDrag(event: DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    if (disabled || navigationBusy) return;
    dragDepth.current += 1;
    setDraggingFiles(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDraggingFiles(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDraggingFiles(false);
    if (disabled || navigationBusy) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length) void addDroppedAttachments(files);
  }

  return <div className="composer-shell">
    <div
      className={`composer-box ${draggingFiles ? "is-file-dragging" : ""}`}
      onDragEnter={handleDragEnter}
      onDragOver={(event) => { if (isFileDrag(event)) { event.preventDefault(); event.dataTransfer.dropEffect = disabled || navigationBusy ? "none" : "copy"; } }}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {draggingFiles && <div className="composer-drop-overlay" aria-live="polite">{t("松开鼠标，将文件添加到对话", "Drop files to attach them to this chat")}</div>}
      {attachments.length > 0 && <div className="composer-attachments">{attachments.map((item, index) => <span className="composer-attachment" key={`${item.path}-${index}`} title={item.path}><Icon name={item.image ? "file" : "code"} size={13} />{item.name}<button onClick={() => removeAttachment(index)} aria-label={t(`移除 ${item.name}`, `Remove ${item.name}`)}>×</button></span>)}</div>}
      {selectedSkill && <div className="composer-skill-pill"><Icon name="spark" size={13} />{t("技能", "Skill")}：{selectedSkill}<button onClick={() => setSelectedSkill(null)} aria-label={t("移除当前技能")}>×</button></div>}
      <textarea ref={input} value={text} rows={1} placeholder={disabled ? t("连接一个模型，开始你的工作") : t(`给${agentName}一个任务，或者问任何问题…`, `Give ${agentName} a task or ask anything…`)} disabled={disabled} onChange={(event) => { setText(event.target.value); event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 180)}px`; }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }} />
      <div className="composer-tools">
        <div className="composer-add-wrap">
          <button className={`composer-add ${menuOpen ? "active" : ""}`} disabled={disabled || navigationBusy} onClick={() => { setMenuOpen((open) => !open); setSkillMenuOpen(false); }} title={t("添加文件或技能")} aria-label={t("添加文件或技能")}>+</button>
          {menuOpen && <div className="composer-add-menu" role="menu">
            <button role="menuitem" onClick={() => { setMenuOpen(false); void pickAttachments(); }}><Icon name="file" size={15} /><span>{t("添加文件")}</span><small>›</small></button>
            <button role="menuitem" onClick={() => setSkillMenuOpen((open) => !open)}><Icon name="skills" size={15} /><span>{t("选择技能")}</span><small>›</small></button>
            {skillMenuOpen && <div className="composer-skill-menu">{skills.length ? skills.map((skill) => <button key={skill.name} title={skill.description} onClick={() => { setSelectedSkill(skill.name); setMenuOpen(false); setSkillMenuOpen(false); }}>{skill.name}</button>) : <span>{t("暂无可用技能")}</span>}</div>}
          </div>}
        </div>
        {!hasConversation && <select className="composer-chip workspace-chip" value={workspace} disabled={navigationBusy} title={workspace} aria-label={t("切换工作区")} onChange={(event) => { if (event.target.value === "__add_workspace__") void pickWorkspace(); else void switchWorkspace(event.target.value); }}>
          {workspaces.map((item) => <option key={item.path} value={item.path}>{item.isDefault ? t("默认工作区") : item.name}</option>)}
          {!workspaces.length && <option value={workspace}>{shortPath(workspace)}</option>}
          <option value="__add_workspace__">＋ {t("添加工作区")}…</option>
        </select>}
        <ContextMeter key={`${sessionId}/${currentKey}`} used={usage?.contextTokens ?? null} percent={usage?.contextPercent ?? null} limit={usage?.contextWindow || contextWindow} />
        <div className="model-picker" ref={modelWrap}>
          <button
            type="button"
            className={`composer-chip model-chip ${modelMenuOpen ? "active" : ""}`}
            disabled={!availableModels.length}
            onClick={() => setModelMenuOpen((open) => !open)}
            title={t("选择模型")}
            aria-haspopup="listbox"
            aria-expanded={modelMenuOpen}
          >
            <span>{currentModelName || t("选择模型")}</span>
            <Icon name="down" size={12} />
          </button>
          {modelMenuOpen && <div className="model-menu" role="listbox" aria-label={t("选择模型")}>
            {modelGroups.map((group) => <div className="model-group" key={group.provider}>
              <div className="model-group-label">{group.label}</div>
              {group.models.map((model) => {
                const active = currentKey === `${model.provider}/${model.id}`;
                return <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  key={`${model.provider}/${model.id}`}
                  className={`model-option ${active ? "active" : ""}`}
                  onClick={() => { setModelMenuOpen(false); void setModel(model.provider, model.id); }}
                >
                  <span>{model.name}</span>
                  {active && <Icon name="check" size={13} />}
                </button>;
              })}
            </div>)}
          </div>}
        </div>
        <ComposerChoicePicker
          className="thinking-picker"
          chipClassName="thinking-chip"
          label={t("思考强度", "Reasoning effort")}
          title={canChangeThinking ? t("思考强度", "Reasoning effort") : t("当前模型未启用可调思考能力，可在设置中编辑模型")}
          value={thinking}
          disabled={navigationBusy || !canChangeThinking}
          options={(thinkingLevels?.length ? thinkingLevels : [thinking]).map((level) => ({ value: level, label: t(THINKING_LABELS[level], THINKING_LABELS_EN[level]) }))}
          onChange={(level) => void setThinking(level as ThinkingLevel)}
        />
        <ComposerChoicePicker
          className="permission-picker"
          chipClassName="permission-chip"
          label={t("工具授权模式")}
          title={permissionMode === "full" ? t("完全授权：自动允许所有工具操作") : t("默认授权：按风险确认工具操作")}
          value={permissionMode}
          options={[{ value: "default", label: t("默认授权") }, { value: "full", label: t("完全授权") }]}
          onChange={(mode) => void setPermissionMode(mode as "default" | "full")}
        />
        <span className="composer-spacer" />
        {isStreaming && <button className="stop-button" onClick={() => void abort()} title={t("停止生成")}><Icon name="stop" size={16} /></button>}
        <button className="send-button" disabled={!text.trim() || disabled || navigationBusy} onClick={() => void submit()} title={isStreaming ? t("发送并排队") : t("发送消息")}><Icon name="arrow" size={18} /></button>
      </div>
    </div>
    <div className="composer-caption"><span><Icon name="shield" size={12} />{permissionMode === "full" ? t("完全授权：工具操作会自动执行") : t("有风险的操作会请求确认")}</span><span>{t("Enter 发送 · Shift + Enter 换行", "Enter to send · Shift + Enter for a new line")}</span></div>
  </div>;
}

function ComposerChoicePicker({
  className,
  chipClassName,
  label,
  title,
  value,
  options,
  disabled = false,
  onChange,
}: {
  className: string;
  chipClassName: string;
  label: string;
  title: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return <div className={`composer-choice-picker ${className}`} ref={wrap}>
    <button
      type="button"
      className={`composer-chip choice-chip ${chipClassName} ${open ? "active" : ""}`}
      disabled={disabled}
      onClick={() => setOpen((current) => !current)}
      title={title}
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={open}
    >
      <span>{options.find((option) => option.value === value)?.label ?? value}</span>
      <Icon name="down" size={12} />
    </button>
    {open && <div className="composer-choice-menu" role="listbox" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={selected}
          className={`model-option ${selected ? "active" : ""}`}
          onClick={() => { setOpen(false); onChange(option.value); }}
        >
          <span>{option.label}</span>
          {selected && <Icon name="check" size={13} />}
        </button>;
      })}
    </div>}
  </div>;
}

function ContextMeter({ used, percent, limit }: { used: number | null; percent: number | null; limit: number }) {
  const hasEstimate = used !== null && percent !== null && Number.isFinite(percent);
  const safePercent = hasEstimate ? Math.max(0, Math.min(100, percent!)) : 0;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  return <div className="context-meter-wrap" ref={wrap}>
    <button className={`context-meter ${open ? "active" : ""}`} style={{ "--context-progress": `${safePercent}%` } as CSSProperties} onClick={() => setOpen((value) => !value)} aria-label={t(`上下文已使用 ${hasEstimate ? formatPercent(safePercent) : "未知"}`, `Context used ${hasEstimate ? formatPercent(safePercent) : "unknown"}`)} aria-expanded={open} title={t("查看本轮上下文用量")}>
      <span>{hasEstimate ? formatPercent(safePercent) : "—"}</span>
    </button>
    {open && <div className="context-meter-popover">
      <div className="context-meter-heading"><strong>{t("本轮上下文")}</strong><button className="ghost" onClick={() => setOpen(false)} aria-label={t("关闭上下文详情")}>×</button></div>
      <div className="context-meter-value"><b>{hasEstimate ? formatPercent(safePercent) : "—"}</b><span>{used === null ? t("等待模型更新上下文用量") : `${formatTokens(used)} / ${limit > 0 ? formatTokens(limit) : "?"} tokens`}</span></div>
      <div className="context-meter-track"><i style={{ width: `${safePercent}%` }} /></div>
      <small>{!hasEstimate ? t("上下文估算暂不可用") : limit > 0 ? t(`剩余约 ${formatTokens(Math.max(0, limit - used!))} tokens`, `About ${formatTokens(Math.max(0, limit - used!))} tokens remaining`) : t("当前模型未提供上下文上限")}</small>
    </div>}
  </div>;
}

function formatTokens(value: number): string { return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.max(0, Math.round(value))); }
function formatPercent(value: number): string { return value === 0 ? "0%" : value < 1 ? "<1%" : `${Math.round(value)}%`; }

function shortPath(value: string): string { const parts = value.split(/[\\/]/).filter(Boolean); return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : value || t("选择工作区", "Choose workspace"); }
