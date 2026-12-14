import { useEffect, useState } from "react";
import { DEFAULT_DASHBOARD_FILE, type WorkspaceFilePreview } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { OfflineHtmlPreview } from "./WorkspacePreviewPanel";

export function DashboardPanel() {
  const defaultWorkspace = useStore((state) => state.defaultWorkspace);
  const sessions = useStore((state) => state.sessions);
  const navigationBusy = useStore((state) => state.navigationBusy);
  const newSession = useStore((state) => state.newSession);
  const setComposerText = useStore((state) => state.setComposerText);
  const openWorkspaceFolder = useStore((state) => state.openWorkspaceFolder);
  const [preview, setPreview] = useState<WorkspaceFilePreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!defaultWorkspace) return;
    let current = true;
    setLoading(true);
    setPreview(null);
    setError("");
    void window.refractionAgent.invoke({ type: "dashboard.file.read" })
      .then((result) => { if (current) setPreview(result as WorkspaceFilePreview | null); })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : String(reason)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [defaultWorkspace, refreshKey, sessions]);

  const prompt = `请在默认工作区 ${JSON.stringify(defaultWorkspace)} 的根目录生成我的个人工作台，固定文件名为 ${DEFAULT_DASHBOARD_FILE}。
请制作一个简洁的黑白灰 HTML 可视化面板，包含今日重点、待办清单、项目进度、常用入口和便签，支持在页面内交互。页面宽高适配容器，所有样式和脚本内联，完全离线运行，不依赖 CDN、网络请求、外部资源或浏览器持久化存储。不要编造我的个人数据，没有信息的模块请显示可填写的示例或空状态。
请直接把完整 HTML 写入上述文件，完成后告诉我返回“工作台”查看。如已有文件，先读取并在保留现有内容的基础上改进。`;

  async function preparePrompt() {
    if (navigationBusy || preparing || !defaultWorkspace) return;
    setPreparing(true);
    try {
      const previousSession = useStore.getState().session?.sessionId;
      await newSession(defaultWorkspace);
      const current = useStore.getState();
      if (current.workspace !== defaultWorkspace || current.view !== "chat" || !current.session?.sessionId || current.session.sessionId === previousSession) return;
      setComposerText(prompt);
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-shell textarea")?.focus());
    } finally { setPreparing(false); }
  }

  return <section className="dashboard-page" aria-label="工作台">
    <div className="dashboard-scroll dashboard-fixed-layout">
      <header className="dashboard-toolbar">
        <span className="dashboard-file-mark"><Icon name="code" size={14} /></span>
        <strong>{DEFAULT_DASHBOARD_FILE}</strong>
        <span className="dashboard-file-location" title={defaultWorkspace}>默认工作区</span>
        <div className="spacer" />
        <button className="icon-button dashboard-toolbar-button" disabled={!defaultWorkspace} onClick={() => void openWorkspaceFolder(defaultWorkspace)} title="打开默认工作区目录" aria-label="打开默认工作区目录"><Icon name="folder" size={15} /></button>
        <button className="icon-button dashboard-toolbar-button" disabled={loading} onClick={() => setRefreshKey((key) => key + 1)} title="刷新工作台" aria-label="刷新工作台"><Icon name="refresh" size={15} /></button>
      </header>
      {loading ? <div className="dashboard-canvas-state">正在读取工作台…</div> : error ? <div className="dashboard-canvas-state error-text">{error}</div> : preview ? (
        preview.kind === "document" && preview.dataUrl ? <div className="dashboard-fixed-preview"><OfflineHtmlPreview dataUrl={preview.dataUrl} name={preview.name} /></div> : <div className="dashboard-canvas-state error-text">{preview.message ?? "无法预览工作台文件，请检查文件内容后刷新。"}</div>
      ) : <section className="dashboard-card dashboard-generation-guide">
        <span className="dashboard-guide-icon"><Icon name="code" size={28} /></span>
        <h2>创建你的第一个个人工作台</h2>
        <p>还没有找到 {DEFAULT_DASHBOARD_FILE}。你可以让 AI 根据自己的习惯，生成待办、项目进度、数据概览或个人便签面板。</p>
        <button className="primary" disabled={navigationBusy || preparing || !defaultWorkspace} onClick={() => void preparePrompt()}><Icon name="spark" size={16} />{preparing ? "正在准备对话…" : "去对话中生成"}</button>
        <small>会在默认工作区新建对话并填入提示词，你可以修改后发送。</small>
        <details className="dashboard-prompt-guide"><summary>查看参考提示词，也可以自己在对话里描述</summary><pre>{prompt}</pre></details>
        <p className="dashboard-guide-note">生成后回到工作台即可查看。也可以直接在对话里要求创建或修改这个文件。</p>
      </section>}
    </div>
  </section>;
}
