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
import { SkillSettings } from "./SkillSettings";
import { LibraryPanel } from "./LibraryPanel";
import { t } from "../i18n";

export function App() {
  const isWindows = window.refractionAgent.isWindows;
  const bootstrap = useStore((s) => s.bootstrap);
  const handleEnvelope = useStore((s) => s.handleEnvelope);
  const setUpdateStatus = useStore((s) => s.setUpdateStatus);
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
  const updateStatus = useStore((s) => s.updateStatus);
  const workspacePreviewOpen = useStore((s) => s.workspacePreviewOpen);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const workspacePreviewWidth = useStore((s) => s.workspacePreviewWidth);
  const setWorkspacePreviewWidth = useStore((s) => s.setWorkspacePreviewWidth);
  const toggleWorkspacePreview = useStore((s) => s.toggleWorkspacePreview);
  const language = useStore((s) => s.language);
  const [isMaximized, setIsMaximized] = useState(false);
  void language;

  useEffect(() => { document.title = agentName; }, [agentName]);

  useEffect(() => {
    if (!isWindows) return;
    return window.refractionAgent.onWindowMaximized(setIsMaximized);
  }, [isWindows]);

  useEffect(() => {
    const unsub = window.refractionAgent.onEvent(handleEnvelope);
    const unsubUpdate = window.refractionAgent.onUpdateStatus(setUpdateStatus);
    void window.refractionAgent.invoke({ type: "update.status" })
      .then((status) => { if (status) setUpdateStatus(status as import("@shared/ipc").UpdateStatus); })
      .catch(() => {});
    void bootstrap().catch((reason: unknown) => {
      useStore.setState({ ready: false, error: reason instanceof Error ? reason.message : String(reason) });
    });
    return () => { unsub(); unsubUpdate(); };
  }, [handleEnvelope, bootstrap, setUpdateStatus]);

  const hasCredential = models.some((m) => m.available);

  const heading = session?.title;
  const displayedWorkspace = view === "dashboard" ? defaultWorkspace : workspace;
  const welcome = messages.length === 0 && !streaming && !session?.isStreaming;
  const pageTitle = view === "dashboard" ? t("工作台") : view === "library" ? t("资料库") : view === "skills" ? t("Skills 与 MCP", "Skills & MCP") : view === "models" ? `${t("设置")} / ${t("模型与渠道")}` : view === "logs" ? `${t("设置")} / ${t("请求日志")}` : view === "agent" ? `${t("设置")} / ${t("智能体资料")}` : view === "workspace-settings" ? `${t("设置")} / ${t("工作区")}` : view === "appearance-settings" ? `${t("设置")} / ${t("显示与字体")}` : heading || t("对话");

  return (
    <div className={`app ${isWindows ? "is-windows" : ""}`}>
      <Sidebar />
      <main className="main">
        <header className="titlebar" onDoubleClick={(event) => {
          if (isWindows && !(event.target as HTMLElement).closest("button, a, select")) window.refractionAgent.toggleMaximizeWindow();
        }}>
          <div className="titlebar-inner">
            <div className="header-location"><Icon name={view === "dashboard" ? "dashboard" : view === "library" ? "library" : view === "skills" ? "skills" : view === "models" ? "models" : view === "logs" ? "logs" : view === "workspace-settings" ? "folder" : view === "appearance-settings" ? "settings" : view === "agent" ? "spark" : "chat"} /><span>{pageTitle}</span></div>
            <div className="spacer" />
            {(updateStatus?.phase === "available" || updateStatus?.phase === "downloaded" || updateStatus?.phase === "installing") && <button className="update-available-pill" onClick={() => setView("appearance-settings")} title={t("查看应用更新", "View app updates")}>
              <span className="update-indicator" />{updateStatus.phase === "downloaded" || updateStatus.phase === "installing" ? t("更新已就绪", "Update ready") : t(`新版本 ${updateStatus.availableVersion}`, `Update ${updateStatus.availableVersion}`)}
            </button>}
            {view === "chat" && <button className={`preview-toggle ${workspacePreviewOpen ? "active" : ""}`} onClick={toggleWorkspacePreview} disabled={navigationBusy} aria-label={workspacePreviewOpen ? t("关闭文件预览") : t("打开工作区文件预览")} title={navigationBusy ? t("正在切换工作区") : t("预览当前工作区文件")}><Icon name="folder" size={15} /><span>{t("文件")}</span></button>}
            <span className="workspace-indicator" title={displayedWorkspace}><Icon name="folder" size={14} />{displayedWorkspace === defaultWorkspace ? t("默认工作区") : displayedWorkspace.split(/[\\/]/).filter(Boolean).at(-1) || t("本地工作区")}</span>
            {isWindows && <div className="window-controls" aria-label={t("窗口控制", "Window controls")}>
              <button className="window-control" onClick={() => window.refractionAgent.minimizeWindow()} aria-label={t("最小化", "Minimize")} title={t("最小化", "Minimize")}><Icon name="minimize" size={15} /></button>
              <button className="window-control" onClick={() => window.refractionAgent.toggleMaximizeWindow()} aria-label={isMaximized ? t("还原", "Restore") : t("最大化", "Maximize")} title={isMaximized ? t("还原", "Restore") : t("最大化", "Maximize")}><Icon name={isMaximized ? "restore" : "maximize"} size={13} /></button>
              <button className="window-control close" onClick={() => window.refractionAgent.closeWindow()} aria-label={t("关闭", "Close")} title={t("关闭", "Close")}><Icon name="close" size={15} /></button>
            </div>}
          </div>
        </header>

        {error && (
          <div className="banner error">
            <span>{t(error)}</span>
            <button className="ghost" onClick={() => useStore.setState({ error: null })}>
              ✕
            </button>
          </div>
        )}

        {notice && (
          <div className="banner notice">
            <span>{t(notice)}</span>
            <button className="ghost" onClick={clearNotice}>
              ✕
            </button>
          </div>
        )}

        {view === "dashboard" ? <DashboardPanel /> : view === "library" ? <LibraryPanel /> : view === "skills" ? <SkillSettings /> : view !== "chat" ? <SettingsLayout /> : (
          <div className="chat-layout">
          <div className={`chat-workspace ${welcome ? "is-welcome" : ""}`}>
            {welcome ? (
              <div className="welcome-content">
                <div className="welcome-heading">
                  <BrandMark large logoUrl={agentLogo} />
                  <div className="eyebrow">{t("少点琐事，多点成果", "A LITTLE HELP. A LOT MORE DONE.")}</div>
                  <h1>{t("今天，想一起完成什么？")}</h1>
                  <p>{t("从整理文件到实现想法，让智能体帮你往前一步。", `From organizing files to bringing ideas to life, ${agentName} can help.`)}</p>
                </div>
                {!hasCredential && <button className="connect-notice" onClick={() => setView("models")}><Icon name="models" size={17} /><span>{t("连接一个模型，开始你的工作")}</span><Icon name="chevron" size={15} /></button>}
                <Composer disabled={!hasCredential} />
                <StarterCards disabled={!hasCredential} />
              </div>
            ) : <><Chat /><ApprovalBar /><Composer disabled={!hasCredential} /></>}
            <div className="workspace-footer"><Icon name="shield" size={12} /> {t("文件操作由你掌控，重要步骤先确认")}</div>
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
      if (dragging.current) onChange(window.innerWidth - event.clientX);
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
    aria-label={t("调整文件预览面板宽度", "Resize file preview panel")}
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
  >{active && <div className="workspace-preview-resize-overlay" aria-hidden="true" />}</div>;
}

function StarterCards({ disabled }: { disabled: boolean }) {
  const setText = useStore((s) => s.setComposerText);
  const starters: { icon: IconName; title: string; caption: string; prompt: string; enTitle: string; enCaption: string; enPrompt: string }[] = [
    { icon: "folder", title: "整理我的项目", caption: "理清文件，找到下一步", prompt: "帮我看看当前工作区，整理项目结构，并给出下一步建议。", enTitle: "Organize my project", enCaption: "Sort files and find a next step", enPrompt: "Review my current workspace, organize the project structure, and suggest next steps." },
    { icon: "code", title: "一起解决问题", caption: "读懂代码，把想法实现", prompt: "先了解当前项目的代码与运行方式，帮我找出值得改进的地方。", enTitle: "Solve a problem", enCaption: "Understand the code and build an idea", enPrompt: "First understand this project's code and how it runs, then suggest improvements." },
    { icon: "file", title: "把想法写下来", caption: "梳理思路，形成清晰文稿", prompt: "我想写一份文档，请先帮我梳理目标、读者和大纲。", enTitle: "Write an idea down", enCaption: "Shape your thoughts into a clear draft", enPrompt: "I want to write a document. Help me clarify its goal, audience, and outline first." },
  ];
  return <div className="starter-section"><div className="starter-label">{t("从这里开始")} <span>{t("也可以直接描述你的任务")}</span></div><div className="starter-grid">{starters.map((item) => <button key={item.title} disabled={disabled} className="starter-card" onClick={() => { setText(t(item.prompt, item.enPrompt)); document.querySelector<HTMLTextAreaElement>(".composer-shell textarea")?.focus(); }}><span className="starter-icon"><Icon name={item.icon} size={20} /></span><strong>{t(item.title, item.enTitle)}</strong><span>{t(item.caption, item.enCaption)}</span><Icon name="chevron" size={14} className="starter-arrow" /></button>)}</div></div>;
}

