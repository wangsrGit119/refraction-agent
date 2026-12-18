import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { SessionSummary, WorkspaceInfo } from "@shared/ipc";
import { useStore } from "../store";
import { BrandMark, Icon } from "./Icon";
import { currentUiLanguage, t } from "../i18n";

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
  const workspace = useStore((s) => s.workspace);
  const workspaces = useStore((s) => s.workspaces);
  const switchWorkspace = useStore((s) => s.switchWorkspace);
  const removeWorkspace = useStore((s) => s.removeWorkspace);
  const openWorkspaceFolder = useStore((s) => s.openWorkspaceFolder);
  const pickWorkspace = useStore((s) => s.pickWorkspace);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const language = useStore((s) => s.language);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenu | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const grouped = workspaces.map((group) => {
      const children = sessions.filter((item) => item.cwd === group.path);
      const matchesGroup = group.name.toLowerCase().includes(query) || (group.isDefault && t("默认工作区").toLowerCase().includes(query));
      const orderedChildren = [...children].sort((a, b) => b.updatedAt - a.updatedAt);
      return { ...group, sessions: query && !matchesGroup ? orderedChildren.filter((item) => item.title.toLowerCase().includes(query)) : orderedChildren, latestAt: children.reduce((latest, item) => Math.max(latest, item.updatedAt), 0), visible: !query || matchesGroup || children.some((item) => item.title.toLowerCase().includes(query)) };
    });
    return grouped.filter((group) => group.visible).sort((a, b) => b.latestAt - a.latestAt);
  }, [workspaces, sessions, search, language]);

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
    setContextMenu({ ...target, x: Math.max(8, Math.min(event.clientX, window.innerWidth - 216)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - (target.kind === "workspace" ? 156 : 122))) });
  }

  function toggleGroup(dir: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(dir)) next.delete(dir); else next.add(dir);
      return next;
    });
  }
  function openSettingsSection(section: "models" | "logs" | "agent" | "workspace-settings" | "appearance-settings") {
    setView(section);
    setSettingsMenuOpen(false);
    setContextMenu(null);
  }

  async function removeSession() {
    const target = contextMenu?.kind === "session" ? contextMenu.session : undefined;
    setContextMenu(null);
    if (!target || !window.confirm(t(`删除对话“${target.title}”？此操作无法撤销。`, `Delete chat “${target.title}”? This cannot be undone.`))) return;
    await deleteSession(target.path);
  }

  async function removeWorkspaceFromList() {
    const target = contextMenu?.kind === "workspace" ? contextMenu.workspace : undefined;
    setContextMenu(null);
    if (!target || target.isDefault || !window.confirm(t(`从列表移除工作区“${target.name}”？工作区文件和对话记录不会删除。`, `Remove workspace “${target.name}” from the list? Its files and chat history will remain.`))) return;
    await removeWorkspace(target.path);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand"><BrandMark logoUrl={agentLogo} /><span>{agentName}<small>{t("专属智能体", "YOUR PERSONAL AGENT")}</small></span></div>
      <button className="new-session" disabled={navigationBusy} onClick={() => { setContextMenu(null); setSettingsMenuOpen(false); void newSession(); }} title={t("在默认工作区新建对话", "Start a chat in the default workspace")}><Icon name="chatPlus" size={18} /><span>{t("新建对话")}</span></button>
      <nav className="primary-nav" aria-label={t("主导航")}>
        <button className={view === "dashboard" ? "active" : ""} onClick={() => { setSettingsMenuOpen(false); setView("dashboard"); }}><Icon name="dashboard" /><span>{t("工作台")}</span></button>
        <button className={view === "library" ? "active" : ""} onClick={() => { setSettingsMenuOpen(false); setContextMenu(null); setView("library"); }}><Icon name="library" /><span>{t("资料库")}</span></button>
        <button className={view === "skills" ? "active" : ""} onClick={() => { setSettingsMenuOpen(false); setContextMenu(null); setView("skills"); }}><Icon name="skills" /><span>{t("Skills")}</span></button>
      </nav>
      <div className="sidebar-section-title workspace-section-title"><span>{t("工作区")}</span><button className="icon-button" disabled={navigationBusy} onClick={() => void pickWorkspace()} title={t("添加工作区")} aria-label={t("添加工作区")}><Icon name="plus" size={14} /></button></div>
      <label className="session-search"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("搜索工作区或对话")} /></label>
      <div className="sidebar-list workspace-groups">
        {groups.length === 0 && <div className="sidebar-empty">{t("没有匹配的工作区或对话")}</div>}
        {groups.map((group) => {
          const expanded = !!search || !collapsed.has(group.path);
          const active = workspace === group.path;
          const blankActive = active && !!session?.sessionId && !sessions.some((item) => item.path === activePath);
          return <section className={`workspace-group ${active ? "current" : ""}`} key={group.path}>
            <div className="workspace-group-head" onContextMenu={(event) => showContext(event, { kind: "workspace", workspace: group })}>
              <button className={`workspace-toggle ${expanded ? "expanded" : ""}`} aria-label={`${t(expanded ? "收起" : "展开")}${group.name}`} aria-expanded={expanded} onClick={() => toggleGroup(group.path)}><Icon name="chevron" size={12} /></button>
              <button className="workspace-group-label" title={group.path} disabled={navigationBusy} onClick={() => { setCollapsed((previous) => { const next = new Set(previous); next.delete(group.path); return next; }); void switchWorkspace(group.path); }}><Icon name="folder" size={15} /><span>{group.isDefault ? t("默认工作区") : group.name}</span>{group.isDefault ? <small>{t("默认")}</small> : <small>{group.sessions.length}</small>}</button>
              <button className="workspace-group-add" aria-label={`${t("在此工作区新建对话")} ${group.name}`} title={t("新建对话")} disabled={navigationBusy} onClick={() => { setCollapsed((previous) => { const next = new Set(previous); next.delete(group.path); return next; }); void newSession(group.path); }}><Icon name="plus" size={13} /></button>
            </div>
            {expanded && <div className="workspace-children">
              {blankActive && !search && <div className={`session-item blank-session ${view === "chat" ? "active" : ""}`}><span className="session-title">{t("新对话")}</span><span className="session-meta">{t("等待你的想法")}</span></div>}
              {group.sessions.map((item) => <button key={item.path} disabled={navigationBusy} className={`session-item ${item.path === activePath && view === "chat" ? "active" : ""}`} onClick={() => { setSettingsMenuOpen(false); setContextMenu(null); void openSession(item.path); }} onContextMenu={(event) => showContext(event, { kind: "session", session: item })} title={item.title}><span className="session-title">{item.isStreaming && <i className="session-running-indicator" />} {item.title}</span><span className="session-meta">{item.isStreaming ? t("后台运行中") : formatDay(item.updatedAt)}</span></button>)}
              {!group.sessions.length && !blankActive && <div className="workspace-empty">{search ? t("没有匹配的对话") : t("右键工作区，新建对话")}</div>}
            </div>}
          </section>;
        })}
      </div>
      <div className="sidebar-bottom">
        <div className="settings-menu-anchor" ref={settingsMenuRef}>
          {settingsMenuOpen && <div id="settings-menu" className="settings-popover" role="menu" aria-label={t("设置目录")}>
            <div className="settings-popover-heading">{t("设置")}</div>
            <button role="menuitem" className={view === "models" ? "selected" : ""} onClick={() => openSettingsSection("models")}><span className="settings-popover-icon"><Icon name="models" size={16} /></span><span><strong>{t("模型与渠道")}</strong><small>{t("全局连接、模型管理")}</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "agent" ? "selected" : ""} onClick={() => openSettingsSection("agent")}><span className="settings-popover-icon"><Icon name="spark" size={16} /></span><span><strong>{t("智能体资料")}</strong><small>{t("名称与个性化信息")}</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "workspace-settings" ? "selected" : ""} onClick={() => openSettingsSection("workspace-settings")}><span className="settings-popover-icon"><Icon name="folder" size={16} /></span><span><strong>{t("工作区")}</strong><small>{t("新对话的默认目录")}</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "appearance-settings" ? "selected" : ""} onClick={() => openSettingsSection("appearance-settings")}><span className="settings-popover-icon"><Icon name="settings" size={16} /></span><span><strong>{t("显示与字体")}</strong><small>{t("调整界面字号")}</small></span><Icon name="chevron" size={14} /></button>
            <button role="menuitem" className={view === "logs" ? "selected" : ""} onClick={() => openSettingsSection("logs")}><span className="settings-popover-icon"><Icon name="logs" size={16} /></span><span><strong>{t("请求日志")}</strong><small>{t("调试记录与日志文件")}</small></span><Icon name="chevron" size={14} /></button>
          </div>}
          <button className={`sidebar-profile ${view !== "chat" || settingsMenuOpen ? "active" : ""}`} aria-haspopup="menu" aria-controls="settings-menu" aria-expanded={settingsMenuOpen} onClick={() => { setContextMenu(null); setSettingsMenuOpen((open) => !open); }}><span className="profile-avatar"><Icon name="settings" size={17} /></span><span><strong>{agentName}</strong><small>{view === "models" ? t("模型与渠道") : view === "logs" ? t("请求日志") : view === "agent" ? t("智能体资料") : view === "workspace-settings" ? t("工作区") : view === "appearance-settings" ? t("显示与字体") : view === "skills" ? t("Skills 管理") : view === "library" ? t("资料库") : t("全局偏好")}</small></span><Icon name="more" size={18} /></button>
        </div>
      </div>
      {contextMenu && <div ref={contextMenuRef} className="session-context-menu" role="menu" aria-label={t(contextMenu.kind === "workspace" ? "工作区操作" : "对话操作")} style={{ left: contextMenu.x, top: contextMenu.y }}>
        <div className="context-menu-title">{contextMenu.kind === "session" ? contextMenu.session.title : contextMenu.workspace.isDefault ? t("默认工作区") : contextMenu.workspace.name}</div>
        {contextMenu.kind === "session" ? <>
          <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.session.cwd; setContextMenu(null); void openWorkspaceFolder(dir); }}><Icon name="folder" size={15} />{t("打开工作区目录")}</button>
          <button role="menuitem" className="delete-session-action" disabled={navigationBusy || !!contextMenu.session.isStreaming} onClick={() => void removeSession()}><Icon name="trash" size={15} />{t("删除对话")}</button>
        </> : <>
          <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.workspace.path; setContextMenu(null); void openWorkspaceFolder(dir); }}><Icon name="folder" size={15} />{t("打开系统目录")}</button>
          <button role="menuitem" disabled={navigationBusy} onClick={() => { const dir = contextMenu.workspace.path; setContextMenu(null); setCollapsed((previous) => { const next = new Set(previous); next.delete(dir); return next; }); void newSession(dir); }}><Icon name="plus" size={15} />{t("新建对话")}</button>
          {!contextMenu.workspace.isDefault && <button role="menuitem" className="remove-workspace-action" disabled={navigationBusy} onClick={() => void removeWorkspaceFromList()}><Icon name="close" size={15} />{t("从列表移除工作区")}</button>}
        </>}
      </div>}
    </aside>
  );
}

function formatDay(ts: number): string { const date = new Date(ts); const today = new Date(); const locale = currentUiLanguage() === "en" ? "en-US" : "zh-CN"; return date.toDateString() === today.toDateString() ? `${t("今天")} ${date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}` : date.toLocaleDateString(locale, { month: "short", day: "numeric" }); }
