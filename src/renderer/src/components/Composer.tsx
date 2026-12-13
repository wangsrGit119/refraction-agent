import { useEffect, useMemo, useRef, useState } from "react";
import type { ThinkingLevel } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";

const THINKING_LABELS: Record<ThinkingLevel, string> = {
  off: "快速", low: "轻量", medium: "均衡", high: "深度",
};

export function Composer({ disabled }: { disabled: boolean }) {
  const text = useStore((s) => s.composerText);
  const setText = useStore((s) => s.setComposerText);
  const send = useStore((s) => s.send);
  const abort = useStore((s) => s.abort);
  const isStreaming = useStore((s) => s.session?.isStreaming ?? false);
  const workspace = useStore((s) => s.workspace);
  const agentName = useStore((s) => s.agentName);
  const workspaces = useStore((s) => s.workspaces);
  const switchWorkspace = useStore((s) => s.switchWorkspace);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const pickWorkspace = useStore((s) => s.pickWorkspace);
  const models = useStore((s) => s.models);
  const current = useStore((s) => s.session?.model);
  const setModel = useStore((s) => s.setModel);
  const setThinking = useStore((s) => s.setThinking);
  const permissionMode = useStore((s) => s.permissionMode);
  const setPermissionMode = useStore((s) => s.setPermissionMode);
  const attachments = useStore((s) => s.attachments);
  const pickAttachments = useStore((s) => s.pickAttachments);
  const removeAttachment = useStore((s) => s.removeAttachment);
  const availableSkills = useStore((s) => s.availableSkills);
  const thinking = useStore((s) => s.session?.thinkingLevel ?? "off");
  const thinkingLevels = useStore((s) => s.session?.availableThinkingLevels);
  const canChangeThinking = !!thinkingLevels && thinkingLevels.length > 1;
  const input = useRef<HTMLTextAreaElement>(null);
  const availableModels = useMemo(() => models.filter((model) => model.available), [models]);
  const currentKey = current ? `${current.provider}/${current.id}` : "";
  const [menuOpen, setMenuOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [skills, setSkills] = useState<{ name: string; description: string }[]>([]);
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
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

  return <div className="composer-shell">
    <div className="composer-box">
      {attachments.length > 0 && <div className="composer-attachments">{attachments.map((item, index) => <span className="composer-attachment" key={`${item.path}-${index}`} title={item.path}><Icon name={item.image ? "file" : "code"} size={13} />{item.name}<button onClick={() => removeAttachment(index)} aria-label={`移除 ${item.name}`}>×</button></span>)}</div>}
      {selectedSkill && <div className="composer-skill-pill"><Icon name="spark" size={13} />技能：{selectedSkill}<button onClick={() => setSelectedSkill(null)} aria-label="移除当前技能">×</button></div>}
      <textarea ref={input} value={text} rows={1} placeholder={disabled ? "先连接一个模型，开始你的工作" : `给${agentName}一个任务，或者问任何问题…`} disabled={disabled} onChange={(event) => { setText(event.target.value); event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 180)}px`; }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }} />
      <div className="composer-tools">
        <div className="composer-add-wrap">
          <button className={`composer-add ${menuOpen ? "active" : ""}`} disabled={disabled || navigationBusy} onClick={() => { setMenuOpen((open) => !open); setSkillMenuOpen(false); }} title="添加文件或技能" aria-label="添加文件或技能">+</button>
          {menuOpen && <div className="composer-add-menu" role="menu">
            <button role="menuitem" onClick={() => { setMenuOpen(false); void pickAttachments(); }}><Icon name="file" size={15} /><span>添加文件</span><small>›</small></button>
            <button role="menuitem" onClick={() => setSkillMenuOpen((open) => !open)}><Icon name="spark" size={15} /><span>选择技能</span><small>›</small></button>
            {skillMenuOpen && <div className="composer-skill-menu">{skills.length ? skills.map((skill) => <button key={skill.name} title={skill.description} onClick={() => { setSelectedSkill(skill.name); setMenuOpen(false); setSkillMenuOpen(false); }}>{skill.name}</button>) : <span>暂无可用技能</span>}</div>}
          </div>}
        </div>
        <select className="composer-chip workspace-chip" value={workspace} disabled={navigationBusy} title={workspace} aria-label="切换工作区" onChange={(event) => { if (event.target.value === "__add_workspace__") void pickWorkspace(); else void switchWorkspace(event.target.value); }}>
          {workspaces.map((item) => <option key={item.path} value={item.path}>{item.isDefault ? "默认工作区" : item.name}</option>)}
          {!workspaces.length && <option value={workspace}>{shortPath(workspace)}</option>}
          <option value="__add_workspace__">＋ 添加工作区…</option>
        </select>
        <select className="composer-chip model-chip" value={currentKey} disabled={!availableModels.length} onChange={(event) => { const [provider, ...rest] = event.target.value.split("/"); void setModel(provider, rest.join("/")); }} title="选择模型">{!currentKey && <option value="">选择模型</option>}{availableModels.map((model) => <option key={`${model.provider}/${model.id}`} value={`${model.provider}/${model.id}`}>{model.name}</option>)}</select>
        <select className="composer-chip thinking-chip" value={thinking} disabled={navigationBusy || !canChangeThinking} onChange={(event) => void setThinking(event.target.value as ThinkingLevel)} title={canChangeThinking ? "思考强度" : "当前模型未启用可调思考能力，可在设置中编辑模型"} aria-label="思考强度">{(thinkingLevels?.length ? thinkingLevels : [thinking]).map((level) => <option key={level} value={level}>{THINKING_LABELS[level]}</option>)}</select>
        <select className="composer-chip permission-chip" value={permissionMode} onChange={(event) => void setPermissionMode(event.target.value as "default" | "full")} title={permissionMode === "full" ? "完全授权：自动允许所有工具操作" : "默认授权：按风险确认工具操作"} aria-label="工具授权模式"><option value="default">默认授权</option><option value="full">完全授权</option></select>
        <span className="composer-spacer" />
        {isStreaming && <button className="stop-button" onClick={() => void abort()} title="停止生成"><Icon name="stop" size={16} /></button>}
        <button className="send-button" disabled={!text.trim() || disabled || navigationBusy} onClick={() => void submit()} title={isStreaming ? "发送并排队" : "发送消息"}><Icon name="arrow" size={18} /></button>
      </div>
    </div>
    <div className="composer-caption"><span><Icon name="shield" size={12} />{permissionMode === "full" ? "完全授权：工具操作会自动执行" : "有风险的操作会请求确认"}</span><span>Enter 发送 · Shift + Enter 换行</span></div>
  </div>;
}

function shortPath(value: string): string { const parts = value.split(/[\\/]/).filter(Boolean); return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : value || "选择工作区"; }
