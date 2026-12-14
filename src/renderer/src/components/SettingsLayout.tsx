import { useStore } from "../store";
import { Icon } from "./Icon";
import { SettingsDialog } from "./SettingsDialog";
import { RequestDebugPanel } from "./RequestDebugPanel";
import { AgentSettings } from "./AgentSettings";
import { SkillSettings } from "./SkillSettings";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { AppearanceSettings } from "./AppearanceSettings";

/** Second-level settings directory; scoped globally, separate from workspace chats. */
export function SettingsLayout() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  return <div className="settings-layout">
    <aside className="settings-directory">
      <div className="settings-directory-heading"><Icon name="settings" size={17} /><strong>设置</strong><small>GLOBAL</small></div>
      <div className="settings-directory-group">全局配置</div>
      <nav aria-label="设置目录">
        <button className={view === "models" ? "active" : ""} onClick={() => setView("models")}><Icon name="models" size={16} /><span>模型与渠道</span></button>
        <button className={view === "agent" ? "active" : ""} onClick={() => setView("agent")}><Icon name="spark" size={16} /><span>智能体资料</span></button>
        <button className={view === "skills" ? "active" : ""} onClick={() => setView("skills")}><Icon name="spark" size={16} /><span>Skills</span></button>
        <button className={view === "workspace-settings" ? "active" : ""} onClick={() => setView("workspace-settings")}><Icon name="folder" size={16} /><span>工作区</span></button>
        <button className={view === "appearance-settings" ? "active" : ""} onClick={() => setView("appearance-settings")}><Icon name="settings" size={16} /><span>显示与字体</span></button>
      </nav>
      <div className="settings-directory-group">开发与诊断</div>
      <nav aria-label="开发设置目录">
        <button className={view === "logs" ? "active" : ""} onClick={() => setView("logs")}><Icon name="logs" size={16} /><span>请求日志</span></button>
      </nav>
      <button className="settings-back" onClick={() => setView("chat")}><Icon name="back" size={14} />返回工作台</button>
    </aside>
    <div className="settings-content">{view === "models" ? <SettingsDialog /> : view === "agent" ? <AgentSettings /> : view === "skills" ? <SkillSettings /> : view === "workspace-settings" ? <WorkspaceSettings /> : view === "appearance-settings" ? <AppearanceSettings /> : <RequestDebugPanel />}</div>
  </div>;
}
