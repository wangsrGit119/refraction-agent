import { useStore } from "../store";
import { Icon } from "./Icon";
import { SettingsDialog } from "./SettingsDialog";
import { RequestDebugPanel } from "./RequestDebugPanel";
import { AgentSettings } from "./AgentSettings";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { t } from "../i18n";

/** Second-level settings directory; scoped globally, separate from workspace chats. */
export function SettingsLayout() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  return <div className="settings-layout">
    <aside className="settings-directory">
      <div className="settings-directory-heading"><Icon name="settings" size={17} /><strong>{t("设置")}</strong><small>{t("全局", "GLOBAL")}</small></div>
      <div className="settings-directory-group">{t("全局配置")}</div>
      <nav aria-label={t("设置目录")}>
        <button className={view === "models" ? "active" : ""} onClick={() => setView("models")}><Icon name="models" size={16} /><span>{t("模型与渠道")}</span></button>
        <button className={view === "agent" ? "active" : ""} onClick={() => setView("agent")}><Icon name="spark" size={16} /><span>{t("智能体资料")}</span></button>
        <button className={view === "workspace-settings" ? "active" : ""} onClick={() => setView("workspace-settings")}><Icon name="folder" size={16} /><span>{t("工作区")}</span></button>
        <button className={view === "appearance-settings" ? "active" : ""} onClick={() => setView("appearance-settings")}><Icon name="settings" size={16} /><span>{t("显示与字体")}</span></button>
      </nav>
      <div className="settings-directory-group">{t("开发与诊断")}</div>
      <nav aria-label={t("开发设置目录", "Developer settings menu")}>
        <button className={view === "logs" ? "active" : ""} onClick={() => setView("logs")}><Icon name="logs" size={16} /><span>{t("请求日志")}</span></button>
      </nav>
      <button className="settings-back" onClick={() => setView("chat")}><Icon name="back" size={14} />{t("返回对话", "Back to chat")}</button>
    </aside>
    <div className="settings-content">{view === "models" ? <SettingsDialog /> : view === "agent" ? <AgentSettings /> : view === "workspace-settings" ? <WorkspaceSettings /> : view === "appearance-settings" ? <AppearanceSettings /> : <RequestDebugPanel />}</div>
  </div>;
}
