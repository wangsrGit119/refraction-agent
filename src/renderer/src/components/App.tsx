import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { Chat } from "./Chat";
import { Composer } from "./Composer";
import { ApprovalBar } from "./ApprovalBar";
import { Sidebar } from "./Sidebar";
import { SettingsLayout } from "./SettingsLayout";
import { BrandMark, Icon, type IconName } from "./Icon";
import { WorkspacePreviewPanel } from "./WorkspacePreviewPanel";
import { DashboardPanel } from "./DashboardPanel";

export function App() {
  const bootstrap = useStore((s) => s.bootstrap);
  const handleEnvelope = useStore((s) => s.handleEnvelope);
  const session = useStore((s) => s.session);
  const models = useStore((s) => s.models);
  const error = useStore((s) => s.error);
  const notice = useStore((s) => s.notice);
  const clearNotice = useStore((s) => s.clearNotice);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const messages = useStore((s) => s.messages);
  const streaming = useStore((s) => s.streaming);
  const workspace = useStore((s) => s.workspace);
  const defaultWorkspace = useStore((s) => s.defaultWorkspace);
  const agentName = useStore((s) => s.agentName);
  const agentLogo = useStore((s) => s.agentLogo);
  const workspacePreviewOpen = useStore((s) => s.workspacePreviewOpen);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const workspacePreviewWidth = useStore((s) => s.workspacePreviewWidth);
  const setWorkspacePreviewWidth = useStore((s) => s.setWorkspacePreviewWidth);
  const toggleWorkspacePreview = useStore((s) => s.toggleWorkspacePreview);

  useEffect(() => { document.title = agentName; }, [agentName]);

  useEffect(() => {
    const unsub = window.refractionAgent.onEvent(handleEnvelope);
    void bootstrap();
    return () => unsub();
  }, [handleEnvelope, bootstrap]);

  const hasCredential = models.some((m) => m.available);

  const heading = session?.title;
  const displayedWorkspace = view === "dashboard" ? defaultWorkspace : workspace;
  const welcome = messages.length === 0 && !streaming && !session?.isStreaming;
  const pageTitle = view === "dashboard" ? "工作台" : view === "models" ? "设置 / 模型与渠道" : view === "logs" ? "设置 / 请求日志" : view === "agent" ? "设置 / 智能体资料" : view === "skills" ? "设置 / Skills" : view === "workspace-settings" ? "设置 / 工作区" : view === "appearance-settings" ? "设置 / 显示与字体" : heading || "对话";

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <header className="titlebar">
          <div className="titlebar-inner">
            <div className="header-location"><Icon name={view === "dashboard" ? "spark" : view === "models" ? "models" : view === "logs" ? "logs" : view === "workspace-settings" ? "folder" : view === "appearance-settings" ? "settings" : view === "agent" || view === "skills" ? "spark" : "chat"} /><span>{pageTitle}</span></div>
            <div className="spacer" />
            {view === "chat" && <button className={`preview-toggle ${workspacePreviewOpen ? "active" : ""}`} onClick={toggleWorkspacePreview} disabled={navigationBusy} aria-label={workspacePreviewOpen ? "关闭文件预览" : "打开工作区文件预览"} title={navigationBusy ? "正在切换工作区" : "预览当前工作区文件"}><Icon name="folder" size={15} /><span>文件</span></button>}
            <span className="workspace-indicator" title={displayedWorkspace}><Icon name="folder" size={14} />{displayedWorkspace === defaultWorkspace ? "默认工作区" : displayedWorkspace.split(/[\\/]/).filter(Boolean).at(-1) || "本地工作区"}</span>
          </div>
        </header>

        {error && (
          <div className="banner error">
            <span>{error}</span>
            <button className="ghost" onClick={() => useStore.setState({ error: null })}>
              ✕
            </button>
          </div>
        )}

        {notice && (
          <div className="banner notice">
            <span>{notice}</span>
            <button className="ghost" onClick={clearNotice}>
              ✕
            </button>
          </div>
        )}

        {view === "dashboard" ? <DashboardPanel /> : view !== "chat" ? <SettingsLayout /> : (
          <div className="chat-layout">
          <div className={`chat-workspace ${welcome ? "is-welcome" : ""}`}>
            {welcome ? (
              <div className="welcome-content">
                <div className="welcome-heading">
                  <BrandMark large logoUrl={agentLogo} />
                  <div className="eyebrow">A LITTLE HELP. A LOT MORE DONE.</div>
                  <h1>今天，想一起完成什么？</h1>
                  <p>从整理文件到实现想法，让 {agentName} 帮你往前一步。</p>
                </div>
                {!hasCredential && <button className="connect-notice" onClick={() => setView("models")}><Icon name="models" size={17} /><span>连接一个模型，开启你的个人工作台</span><Icon name="chevron" size={15} /></button>}
                <Composer disabled={!hasCredential} />
                <StarterCards disabled={!hasCredential} />
              </div>
            ) : <><Chat /><ApprovalBar /><Composer disabled={!hasCredential} /></>}
            <div className="workspace-footer"><Icon name="shield" size={12} /> 文件操作由你掌控，重要步骤先确认</div>
          </div>
          {workspacePreviewOpen && <>
            <WorkspacePreviewResizer width={workspacePreviewWidth} onChange={setWorkspacePreviewWidth} />
            <WorkspacePreviewPanel key={workspace} width={workspacePreviewWidth} />
          </>}
          </div>
        )}
      </main>
    </div>
  );
}

function WorkspacePreviewResizer({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const dragging = useRef(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    const move = (event: PointerEvent) => {
      if (!dragging.current) return;
      onChange(window.innerWidth - event.clientX);
    };
    const stop = () => {
      dragging.current = false;
      setActive(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
    window.addEventListener("pointercancel", stop, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [active, onChange]);

  return <div
    className={`workspace-preview-resizer ${active ? "is-dragging" : ""}`}
    role="separator"
    aria-label="调整文件预览面板宽度"
    aria-orientation="vertical"
    aria-valuemin={280}
    aria-valuemax={620}
    aria-valuenow={width}
    tabIndex={0}
    onPointerDown={(event) => {
      event.preventDefault();
      dragging.current = true;
      setActive(true);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }}
    onKeyDown={(event) => {
      if (event.key === "ArrowLeft") { event.preventDefault(); onChange(width + 20); }
      if (event.key === "ArrowRight") { event.preventDefault(); onChange(width - 20); }
    }}
  />;
}

function StarterCards({ disabled }: { disabled: boolean }) {
  const setText = useStore((s) => s.setComposerText);
  const starters: { icon: IconName; title: string; caption: string; prompt: string }[] = [
    { icon: "folder", title: "整理我的项目", caption: "理清文件，找到下一步", prompt: "帮我看看当前工作区，整理项目结构，并给出下一步建议。" },
    { icon: "code", title: "一起解决问题", caption: "读懂代码，把想法实现", prompt: "先了解当前项目的代码与运行方式，帮我找出值得改进的地方。" },
    { icon: "file", title: "把想法写下来", caption: "梳理思路，形成清晰文稿", prompt: "我想写一份文档，请先帮我梳理目标、读者和大纲。" },
  ];
  return <div className="starter-section"><div className="starter-label">从这里开始 <span>也可以直接描述你的任务</span></div><div className="starter-grid">{starters.map((item) => <button key={item.title} disabled={disabled} className="starter-card" onClick={() => { setText(item.prompt); document.querySelector<HTMLTextAreaElement>(".composer-shell textarea")?.focus(); }}><span className="starter-icon"><Icon name={item.icon} size={20} /></span><strong>{item.title}</strong><span>{item.caption}</span><Icon name="chevron" size={14} className="starter-arrow" /></button>)}</div></div>;
}

