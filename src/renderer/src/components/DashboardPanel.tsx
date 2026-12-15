import { useEffect, useState } from "react";
import { DEFAULT_DASHBOARD_FILE, type WorkspaceFilePreview } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { OfflineHtmlPreview } from "./WorkspacePreviewPanel";
import { currentUiLanguage, t } from "../i18n";

export function DashboardPanel() {
  const defaultWorkspace = useStore((state) => state.defaultWorkspace);
  const navigationBusy = useStore((state) => state.navigationBusy);
  const newSession = useStore((state) => state.newSession);
  const setComposerText = useStore((state) => state.setComposerText);
  const openWorkspaceFolder = useStore((state) => state.openWorkspaceFolder);
  const setView = useStore((state) => state.setView);
  const hasModel = useStore((state) => state.models.some((model) => model.available));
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
  }, [defaultWorkspace, refreshKey]);

  const prompt = dashboardPrompt(defaultWorkspace, preview !== null);

  async function preparePrompt(edit = false) {
    if (navigationBusy || preparing || !defaultWorkspace) return;
    if (!hasModel) { setView("models"); return; }
    setPreparing(true);
    try {
      await newSession(defaultWorkspace);
      const current = useStore.getState();
      if (current.workspace !== defaultWorkspace || current.view !== "chat" || !current.session?.sessionId) return;
      setComposerText(dashboardPrompt(defaultWorkspace, edit));
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-shell textarea")?.focus());
    } finally { setPreparing(false); }
  }

  return <section className="dashboard-page" aria-label={t("工作台", "Dashboard")}>
    <div className="dashboard-scroll dashboard-fixed-layout">
      <header className="dashboard-toolbar" aria-label={t("工作台操作", "Dashboard actions")}>
        <div className="spacer" />
        {preview && <button className="dashboard-toolbar-button dashboard-customize-button" disabled={navigationBusy || preparing} onClick={() => void preparePrompt(true)} title={hasModel ? t("在对话中调整工作台") : t("先连接模型再调整工作台")} aria-label={t("在对话中调整工作台")}><Icon name="spark" size={14} /><span>{t("调整")}</span></button>}
        <button className="icon-button dashboard-toolbar-button" disabled={!defaultWorkspace} onClick={() => void openWorkspaceFolder(defaultWorkspace)} title={t("打开默认工作区目录")} aria-label={t("打开默认工作区目录")}><Icon name="folder" size={15} /></button>
        <button className="icon-button dashboard-toolbar-button" disabled={loading || preparing} onClick={() => setRefreshKey((key) => key + 1)} title={t("重新载入工作台")} aria-label={t("重新载入工作台")}><Icon name="refresh" size={15} /></button>
      </header>
        {loading ? <div className="dashboard-canvas-state">{t("正在读取工作台…")}</div> : error ? <div className="dashboard-canvas-state error-text">{t(error)}</div> : preview ? (
        preview.kind === "document" && preview.dataUrl ? <div className="dashboard-fixed-preview"><OfflineHtmlPreview key={defaultWorkspace} dataUrl={preview.dataUrl} name={preview.name} dashboardWorkspace={defaultWorkspace} /></div> : <div className="dashboard-canvas-state error-text">{preview.message ?? t("无法预览工作台文件，请检查文件内容后刷新。")}</div>
      ) : <section className="dashboard-card dashboard-generation-guide">
        <span className="dashboard-guide-icon"><Icon name="code" size={28} /></span>
        <h2>{t("给自己做一个顺手的工作台")}</h2>
        <p>{t("从待办和便签开始，需要什么再慢慢加。内容会保存在本机，刷新或重启后仍在。")}</p>
        <button className="primary" disabled={navigationBusy || preparing || !defaultWorkspace} onClick={() => void preparePrompt()}><Icon name={hasModel ? "spark" : "models"} size={16} />{preparing ? t("正在准备对话…") : hasModel ? t("生成我的工作台") : t("先连接模型")}</button>
        <small>{hasModel ? t("会打开一段可编辑的引导，你可以按自己的习惯调整后发送。") : t("连接模型后即可生成，也可以先浏览其他设置。")}</small>
        <details className="dashboard-prompt-guide"><summary>{t("查看生成要求")}</summary><pre>{prompt}</pre></details>
      </section>}
    </div>
  </section>;
}

function dashboardPrompt(workspace: string, edit: boolean): string {
  const file = JSON.stringify(`${workspace.replace(/[\\/]+$/, "")}/${DEFAULT_DASHBOARD_FILE}`);
  if (currentUiLanguage() === "en") {
    const task = edit
      ? `Read the existing file ${file} and identify its dashboardData keys. Preserve existing user data, layout, and behavior. Make only the changes I request below. Do not reset or migrate data. If my request is missing or unclear, ask me before editing.`
      : `Create ${DEFAULT_DASHBOARD_FILE} in the default workspace. Start with practical, editable tasks and notes. Add project sections only when I provide relevant information. Show concise empty states and add actions; never invent tasks, projects, statistics, or personal details. If the file already exists, read it and preserve its content and data.`;
    return `Create my offline personal dashboard. ${task}

Use a restrained black, white, and gray design. Prioritize content, work in the embedded container and narrow windows, and avoid decorative cards or repeated information. Make controls clear and keyboard accessible. Show save status after edits.

Use the app-provided async window.dashboardData.get(key), set(key, value), delete(key), and keys() APIs for all persistent dashboard data. get returns null for missing keys. Load data before rendering or enabling edits. If loading fails, offer retry and never overwrite existing data with empty defaults. Use stable keys by data type and serialize writes to prevent races. Show “Saved” only after a successful write; retain input and offer retry on failure. Keys must be 1–128 ASCII letters, digits, or . _ : -, starting with a letter or digit. Each value is limited to 256 KB, total data to 5 MB, and 2,000 keys.

Keep all HTML, CSS, and JavaScript inline and fully offline. Do not use network access, CDNs, external assets, localStorage, or direct file access. Form submit handlers must call event.preventDefault() and save through dashboardData. Set explicit button types and never call native form.submit().

Write the complete HTML to ${DEFAULT_DASHBOARD_FILE} in the default workspace. Do not modify other files. Briefly describe the result and remind me to return to the dashboard to view it.${edit ? "\n\nMy requested changes:\n" : ""}`;
  }
  const task = edit
    ? `先读取现有文件 ${file}，确认页面使用的数据键。保留用户已有的数据、布局和功能，只按文末填写的调整需求修改；不要重置或迁移数据。若调整需求尚未填写或不清楚，先在对话中询问，不要先写文件。`
    : `目标文件为 ${file}。先为日常使用设计简洁实用的个人工作台，默认从可新增、编辑、完成和删除的待办与便签开始；只有我提供了相关信息时才增加项目模块。没有记录时显示简洁空状态和添加入口，不编造任务、项目、统计或个人信息。如果目标文件已存在，先读取并保留已有内容和数据。`;
  return `请${edit ? "调整" : "创建"}我的离线个人工作台。${task}

页面使用黑白灰视觉，层级清楚、内容优先，适配嵌入容器和窄窗口；避免展示型大屏、装饰卡片和重复信息。按钮需明确标注并支持键盘操作，新增和编辑后显示保存状态。

工作台数据必须使用应用注入的异步 window.dashboardData.get(key)、set(key, value)、delete(key)、keys()，get 在键不存在时返回 null。先读取数据再允许编辑；读取失败时提供重试，不用空数据覆盖旧记录。按用途分配稳定的数据键，使用保存队列串行写入，避免快速编辑造成覆盖；只有写入成功后显示“已保存”，失败时保留用户输入并提供重试。键名为 1–128 位英文字母、数字或 . _ : -，首位须为字母或数字；单项不超过 256 KB，总数据不超过 5 MB，最多 2000 个键。

所有 HTML、CSS 和 JavaScript 内联，完全离线运行；页面不使用网络、CDN、外部资源、localStorage 或直接文件访问。表单提交处理器需调用 event.preventDefault() 并通过 dashboardData 保存；按钮明确设置 type，不调用原生 form.submit()。

${edit ? "确认调整需求后再修改" : "请直接生成"}默认工作区根目录的 ${DEFAULT_DASHBOARD_FILE}，不要修改其他文件。完成后简要说明结果，并提醒我返回工作台查看。${edit ? "\n\n我的调整需求：\n" : ""}`;
}
