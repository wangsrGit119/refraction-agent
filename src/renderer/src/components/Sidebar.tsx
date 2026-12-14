import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { SessionSummary, WorkspaceInfo } from "@shared/ipc";
import { useStore } from "../store";
import { BrandMark, Icon } from "./Icon";

type ContextMenu = ({ kind: "session"; session: SessionSummary } | { kind: "workspace"; workspace: WorkspaceInfo }) & { x: number; y: number };

export function Sidebar() {
  const sessions = useStore((s) => s.sessions);
  const activePath = useStore((s) => s.session?.sessionPath);
  const openSession = useStore((s) => s.openSession);
  const deleteSession = useStore((s) => s.deleteSession);
  const newSession = useStore((s) => s.newSession);
  const session = useStore((s) => s.session);
  const view = useStore((s) => s.view);
  const agentName = useStore((s) => s.agentName);
  const agentLogo = useStore((s) => s.agentLogo);
  const setView = useStore((s) => s.setView);
  const models = useStore((s) => s.models);
  const workspace = useStore((s) => s.workspace);
  const workspaces = useStore((s) => s.workspaces);
  const switchWorkspace = useStore((s) => s.switchWorkspace);
  const removeWorkspace = useStore((s) => s.removeWorkspace);
  const openWorkspaceFolder = useStore((s) => s.openWorkspaceFolder);
  const pickWorkspace = useStore((s) => s.pickWorkspace);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenu | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return workspaces.map((group) => {
      const children = sessions.filter((item) => item.cwd === group.path);
      const matchesGroup = group.name.toLowerCase().includes(query) || (group.isDefault && "默认工作区".includes(query));
      return { ...group, sessions: query && !matchesGroup ? children.filter((item) => item.title.toLowerCase().includes(query)) : children, visible: !query || matchesGroup || children.some((item) => item.title.toLowerCase().includes(query)) };
    }).filter((group) => group.visible);
  }, [workspaces, sessions, search]);
  const available = models.filter((model) => model.available).length;

  useEffect(() => {
    if (!settingsMenuOpen && !contextMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (settingsMenuOpen && !settingsMenuRef.current?.contains(target)) setSettingsMenuOpen(false);
      if (contextMenu && !contextMenuRef.current?.contains(target)) setContextMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setSettingsMenuOpen(false); setContextMenu(null); } };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => { document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [settingsMenuOpen, contextMenu]);

  function showContext(event: MouseEvent, target: { kind: "session"; session: SessionSummary } | { kind: "workspace"; workspace: WorkspaceInfo }) {
    event.preventDefault();
    setSettingsMenuOpen(false);
    setContextMenu({ ...target, x: Math.max(8, Math.min(event.clientX, window.innerWidth - 216)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - (target.kind === "workspace" ? 156 : 76))) });
  }

  function toggleGroup(dir: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(dir)) next.delete(dir); else next.add(dir);
      return next;
    });
  }
  function openSettingsSection(section: "models" | "logs" | "agent" | "skills" | "workspace-settings" | "appearance-settings") {
    setView(section);
    setSettingsMenuOpen(false);
    setContextMenu(null);
  }

  async function removeSession() {
    const target = contextMenu?.kind === "session" ? contextMenu.session : undefined;
    setContextMenu(null);
    if (!target || !window.confirm(`删除对话“${target.title}”？此操作无法撤销。`)) return;
    await deleteSession(target.path);
  }

  async function removeWorkspaceFromList() {
    const target = contextMenu?.kind === "workspace" ? contextMenu.workspace : undefined;
    setContextMenu(null);
    if (!target || target.isDefault || !window.confirm(`从列表移除工作区“${target.name}”？工作区文件和对话记录不会删除。`)) return;
    await removeWorkspace(target.path);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand"><BrandMark logoUrl={agentLogo} /><span>{agentName}<small>YOUR PERSONAL AGENT</small></span></div>
      <button className="new-session" disabled={navigationBusy} onClick={() => { setContextMenu(null); setSettingsMenuOpen(false); void newSession(); }} title="在默认工作区新建对话"><Icon name="plus" size={17} /><span>新建对话</span></button>
      <nav className="primary-nav" aria-label="主导航">
        <button className={view === "chat" ? "active" : ""} onClick={() => { setSettingsMenuOpen(false); setView("chat"); }}><Icon name="chat" /><span>工作台</span></button>
      </nav>
      <div className="sidebar-section-title workspace-section-title"><span>工作区</span><button className="icon-button" disabled={navigationBusy} onClick={() => void pickWorkspace()} title="添加工作区" aria-label="添加工作区"><Icon name="plus" size={14} /></button></div>
      <label className="session-search"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索工作区或对话" /></label>
      <div className="sidebar-list workspace-groups">
        {groups.length === 0 && <div className="sidebar-empty">没有匹配的工作区或对话</div>}
        {groups.map((group) => {
          const expanded = !!search || !collapsed.has(group.path);
          const active = workspace === group.path;
          const blankActive = active && !!session?.sessionId && !sessions.some((item) => item.path === activePath);
          return <section className={`workspace-group ${active ? "current" : ""}`} key={group.path}>
            <div className="workspace-group-head" onContextMenu={(event) => showContext(event, { kind: "workspace", workspace: group })}>
              <button className={`workspace-toggle ${expanded ? "expanded" : ""}`} aria-label={`${expanded ? "收起" : "展开"}${group.name}`} aria-expanded={expanded} onClick={() => toggleGroup(group.path)}><Icon name="chevron" size={12} /></button>
              <button className="workspace-group-label" title={group.path} disabled={navigationBusy} onClick={() => { setCollapsed((previous) => { const next = new Set(previous); next.delete(group.path); return next; }); void switchWorkspace(group.path); }}><Icon name="folder" size={15} /><span>{group.isDefault ? "默认工作区" : group.name}</span>{group.isDefault ? <small>默认</small> : <small>{group.sessions.length}</small>}</button>
              <button className="workspace-group-add" aria-label={`在${group.name}新建对话`} title="新建对话" disabled={navigationBusy} onClick={() => { setCollapsed((previous) => { const next = new Set(previous); next.delete(group.path); return next; }); void newSession(group.path); }}><Icon name="plus" size={13} /></button>
            </div>
            {expanded && <div className="workspace-children">
              {blankActive && !search && <div className={`session-item blank-session ${view === "chat" ? "active" : ""}`}><span className="session-title">新对话</span><span className="session-meta">等待你的想法</span></div>}
              {group.sessions.map((item) => <button key={item.path} disabled={navigationBusy} className={`session-item ${item.path === activePath && view === "chat" ? "active" : ""}`} onClick={() => { setSettingsMenuOpen(false); setContextMenu(null); void openSession(item.path); }} onContextMenu={(event) => showContext(event, { kind: "session", session: item })} title={item.title}><span className="session-title">{item.title}</span><span className="session-meta">{formatDay(item.updatedAt)}</span></button>)}
              {!group.sessions.length && !blankActive && <div className="workspace-empty">{search ? "没有匹配的对话" : "右键工作区，新建对话"}</div>}
            </div>}
          </section>;
        })}
      </div>
      <div className="sidebar-bottom">
        <div className="workspace-card"><span className="workspace-card-icon"><Icon name="folder" size={15} /></span><span><strong>当前工作区</strong><small>{shortPath(workspace)}</small></span><i className="workspace-dot" /></div>
        <div className="sidebar-usage"><div><span>本轮上下文</span><strong>{formatPercent(session?.usage.contextPercent ?? 0)}</strong></div><div className="usage-track"><i style={{ width: `${Math.min(100, session?.usage.contextPercent ?? 0)}%` }} /></div><small>{formatTokens(session?.usage.total ?? 0)} tokens <span>{available ? `${available} 个模型可用` : "未连接模型"}</span></small></div>
        <div className="settings-menu-anchor" ref={settingsMenuRef}>
          {settingsMenuOpen && <div id="settings-menu" className="settings-popover" role="menu" aria-label="设置目录">
            <div className="settings-popover-heading">设置</div>
            <button role="menuitem" className={view === "models" ? "selected" : ""} onClick={() => openSettingsSection("models")}><span className="settings-popover-icon"><Icon name="models" size={16} /></span><span><strong>模型与渠道</strong><small>全局连接、模型管理</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "agent" ? "selected" : ""} onClick={() => openSettingsSection("agent")}><span className="settings-popover-icon"><Icon name="spark" size={16} /></span><span><strong>智能体资料</strong><small>名称与个性化信息</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "skills" ? "selected" : ""} onClick={() => openSettingsSection("skills")}><span className="settings-popover-icon"><Icon name="spark" size={16} /></span><span><strong>Skills</strong><small>全局技能与本地导入</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "workspace-settings" ? "selected" : ""} onClick={() => openSettingsSection("workspace-settings")}><span className="settings-popover-icon"><Icon name="folder" size={16} /></span><span><strong>工作区</strong><small>新对话的默认目录</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "appearance-settings" ? "selected" : ""} onClick={() => openSettingsSection("appearance-settings")}><span className="settings-popover-icon"><Icon name="settings" size={16} /></span><span><strong>显示与字体</strong><small>调整界面字号</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "logs" ? "selected" : ""} onClick={() => openSettingsSection("logs")}><span className="settings-popover-icon"><Icon name="logs" size={16} /></span><span><strong>请求日志</strong><small>调试记录与日志文件</small></span><Icon name="chevron" size={14} /></button>
          </div>}
          <button className={`sidebar-profile ${view !== "chat" || settingsMenuOpen ? "active" : ""}`} aria-haspopup="menu" aria-controls="settings-menu" aria-expanded={settingsMenuOpen} onClick={() => { setContextMenu(null); setSettingsMenuOpen((open) => !open); }}><span className="profile-avatar"><Icon name="settings" size={17} /></span><span><strong>{agentName}</strong><small>{view === "models" ? "模型与渠道" : view === "logs" ? "请求日志" : view === "agent" ? "智能体资料" : view === "workspace-settings" ? "工作区" : view === "appearance-settings" ? "显示与字体" : "全局偏好"}</small></span><Icon name="more" size={18} /></button>
        </div>
      </div>
      {contextMenu && <div ref={contextMenuRef} className="session-context-menu" role="menu" aria-label={contextMenu.kind === "workspace" ? "工作区操作" : "对话操作"} style={{ left: contextMenu.x, top: contextMenu.y }}>
        <div className="context-menu-title">{contextMenu.kind === "session" ? contextMenu.session.title : contextMenu.workspace.isDefault ? "默认工作区" : contextMenu.workspace.name}</div>
        {contextMenu.kind === "session" ? <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.session.cwd; setContextMenu(null); void openWorkspaceFolder(dir); }}><Icon name="folder" size={15} />打开工作区目录</button> : <>
          <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.workspace.path; setContextMenu(null); void openWorkspaceFolder(dir); }}><Icon name="folder" size={15} />打开系统目录</button>
          <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.workspace.path; setContextMenu(null); setCollapsed((previous) => { const next = new Set(previous); next.delete(dir); return next; }); void newSession(dir); }}><Icon name="plus" size={15} />新建对话</button>
          {!contextMenu.workspace.isDefault && <button role="menuitem" className="remove-workspace-action" disabled={navigationBusy} onClick={() => void removeWorkspaceFromList()}><Icon name="close" size={15} />从列表移除工作区</button>}
        </>}
      </div>}
    </aside>
  );
}

function shortPath(value: string): string { const parts = value.split(/[\\/]/).filter(Boolean); return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : value || "未设置"; }
function formatTokens(value: number): string { return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value); }
function formatPercent(value: number): string { return !Number.isFinite(value) || value <= 0 ? "0%" : value < 1 ? "<1%" : `${Math.round(value)}%`; }
function formatDay(ts: number): string { const date = new Date(ts); const today = new Date(); return date.toDateString() === today.toDateString() ? `今天 ${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}` : `${date.getMonth() + 1}月${date.getDate()}日`; }
