import { useEffect, useState } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

const BUILTIN_SKILL_DESCRIPTIONS: Record<string, [string, string]> = {
  "frontend-design": ["设计有辨识度的界面，关注视觉方向、排版和细节，避免套用通用模板。", "Guidance for distinctive interface design, visual direction, typography, and details that avoid generic templates."],
  "web-design-guidelines": ["按 Web Interface Guidelines 检查界面代码、可访问性和用户体验。", "Review UI code, accessibility, and UX against the Web Interface Guidelines."],
  "verification-before-completion": ["在声称任务已完成或修复前，先运行适当的验证并确认结果。", "Run appropriate checks and confirm the results before claiming work is complete or fixed."],
};

export function SkillSettings() {
  const browseStatus = useStore((s) => s.browseStatus);
  const browseUpdate = useStore((s) => s.browseUpdate);
  const refreshBrowse = useStore((s) => s.refreshBrowse);
  const installBrowse = useStore((s) => s.installBrowse);
  const checkBrowseUpdate = useStore((s) => s.checkBrowseUpdate);
  const setBrowseEnabled = useStore((s) => s.setBrowseEnabled);
  const startBrowsePair = useStore((s) => s.startBrowsePair);
  const stopBrowsePair = useStore((s) => s.stopBrowsePair);
  const openBrowseExtension = useStore((s) => s.openBrowseExtension);
  const uninstallBrowse = useStore((s) => s.uninstallBrowse);
  const mcpServers = useStore((s) => s.mcpServers);
  const refreshMcpServers = useStore((s) => s.refreshMcpServers);
  const importMcpServers = useStore((s) => s.importMcpServers);
  const setMcpServerEnabled = useStore((s) => s.setMcpServerEnabled);
  const removeMcpServer = useStore((s) => s.removeMcpServer);
  const skills = useStore((s) => s.globalSkills);
  const diagnostics = useStore((s) => s.skillDiagnostics);
  const refresh = useStore((s) => s.refreshSkills);
  const importSkill = useStore((s) => s.importSkill);
  const setEnabled = useStore((s) => s.setSkillEnabled);
  const remove = useStore((s) => s.removeSkill);
  const isStreaming = useStore((s) => s.session?.isStreaming ?? false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"skills" | "mcp">("skills");

  useEffect(() => {
    let active = true;
    void refresh().catch((err) => { if (active) setError(String(err instanceof Error ? err.message : err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (tab !== "mcp") return;
    let active = true;
    void refreshBrowse().catch((err) => { if (active) setError(String(err instanceof Error ? err.message : err)); });
    void refreshMcpServers().catch((err) => { if (active) setError(String(err instanceof Error ? err.message : err)); });
    return () => { active = false; };
  }, [tab, refreshBrowse, refreshMcpServers]);

  useEffect(() => {
    if (tab !== "mcp" || !browseStatus?.pairingActive) return;
    const timer = window.setInterval(() => { void refreshBrowse().catch(() => {}); }, 1500);
    return () => window.clearInterval(timer);
  }, [tab, browseStatus?.pairingActive, refreshBrowse]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  const disabled = busy || loading || isStreaming;
  return <section className="settings-page skill-settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head skill-page-head">
        <div><div className="eyebrow">{t("扩展能力", "AGENT CAPABILITIES")}</div><h1>{t("Skills 与 MCP", "Skills & MCP")}</h1><p>{t("管理智能体可使用的技能和外部工具。")}</p></div>
        <div className="page-actions">
          {tab === "skills" ? <>
            <button className="soft-button" disabled={busy || loading} onClick={() => void run(refresh)}><Icon name="refresh" size={15} />{t("刷新")}</button>
            <button className="primary" disabled={disabled} onClick={() => void run(importSkill)}><Icon name="plus" size={15} />{t("导入 Skill")}</button>
          </> : <>
            <button className="soft-button" disabled={busy} onClick={() => void run(async () => { await Promise.all([refreshBrowse(), refreshMcpServers()]); })}><Icon name="refresh" size={15} />{t("刷新状态", "Refresh status")}</button>
            <button className="primary" disabled={busy || isStreaming} onClick={() => void run(importMcpServers)}><Icon name="plus" size={15} />{t("导入 MCP")}</button>
          </>}
        </div>
      </header>
      <div className="capability-tabs" role="tablist" aria-label={t("能力管理", "Capability management")}>
        <button role="tab" aria-selected={tab === "skills"} className={tab === "skills" ? "active" : ""} onClick={() => { setTab("skills"); setError(null); }}>{t("Skills 技能")}</button>
        <button role="tab" aria-selected={tab === "mcp"} className={tab === "mcp" ? "active" : ""} onClick={() => { setTab("mcp"); setError(null); }}>{t("MCP 工具")}</button>
      </div>
      {error && <div className="banner error inline" role="alert">{t(error)}</div>}
      {tab === "skills" && <>
      {isStreaming && <p className="muted">{t("当前任务结束或停止后，可以更改 Skills。")}</p>}
      <div className="skill-list-heading"><strong>{t(`已导入 ${skills.length} 个`, `${skills.length} imported`)}</strong><span>{t(`已启用 ${skills.filter((skill) => skill.enabled).length} 个`, `${skills.filter((skill) => skill.enabled).length} enabled`)}</span></div>
      <div className="skill-list" aria-label={t("全局 Skills")}>
        {loading ? <div className="skill-empty">{t("正在加载 Skills…")}</div> : skills.length === 0 ? <div className="skill-empty"><Icon name="spark" size={26} /><strong>{t("还没有导入 Skill")}</strong><span>{t("选择包含 SKILL.md 的文件夹，脚本和附件会一并导入。")}</span></div> : skills.map((skill) => <article className={`skill-card ${skill.enabled ? "enabled" : ""}`} key={skill.name}>
          <span className="skill-icon"><Icon name="spark" size={20} /></span>
          <div className="skill-copy"><h3>{skill.name}<small>{skill.source === "builtin" ? t("内置") : t("已导入")}</small><small>{skill.enabled ? t("已启用") : t("已停用")}</small></h3><p>{skill.source === "builtin" && BUILTIN_SKILL_DESCRIPTIONS[skill.name] ? t(...BUILTIN_SKILL_DESCRIPTIONS[skill.name]) : skill.description}</p></div>
          <label className="switch" aria-label={t(`启用 ${skill.name}`, `Enable ${skill.name}`)}><input type="checkbox" checked={skill.enabled} disabled={disabled} onChange={(event) => void run(() => setEnabled(skill.name, event.target.checked))} /><span /></label>
          {skill.source !== "builtin" && <button className="icon-button skill-remove" title={t(`移除 ${skill.name}`, `Remove ${skill.name}`)} aria-label={t(`移除 ${skill.name}`, `Remove ${skill.name}`)} disabled={disabled} onClick={() => {
            if (window.confirm(t(`移除 Skill“${skill.name}”？只删除导入的副本，原文件夹会保留。`, `Remove Skill “${skill.name}”? Only the imported copy is deleted; the original folder stays.`))) void run(() => remove(skill.name));
          }}><Icon name="trash" size={16} /></button>}
        </article>)}
      </div>
      {diagnostics.length > 0 && <div className="skill-diagnostics" role="status">{diagnostics.map((message, index) => <p key={index}>{t(message)}</p>)}</div>}
      </>}
      {tab === "mcp" && <>
        <p className="mcp-privacy-note">{t("启用的 MCP 会接收 Agent 发给工具的参数；远程服务会收到相应请求。本机 stdio 服务以当前用户权限运行。", "Enabled MCP servers receive the arguments the Agent sends to their tools; remote servers receive those requests over the network. Local stdio servers run with your user permissions.")}</p>
        <div className="skill-list-heading"><strong>{t(`已导入 ${mcpServers.length} 个 MCP 服务`, `${mcpServers.length} imported MCP servers`)}</strong><span>{t(`已启用 ${mcpServers.filter((server) => server.enabled).length} 个`, `${mcpServers.filter((server) => server.enabled).length} enabled`)}</span></div>
        {mcpServers.length > 0 && <div className="skill-list mcp-list">
          {mcpServers.map((server) => <article className={`skill-card mcp-card ${server.enabled ? "enabled" : ""}`} key={server.name}>
            <span className="skill-icon mcp-icon"><Icon name="globe" size={20} /></span>
            <div className="skill-copy"><h3>{server.name}<small>{server.transport === "stdio" ? "stdio" : "HTTP"}</small><small>{server.enabled ? t("已启用", "Enabled") : t("已停用", "Disabled")}</small></h3><p>{server.description || (server.transport === "stdio" ? server.command : server.url)}</p>{server.transport === "stdio" && <small className="mcp-trust-note">{t("本机程序 · 启用时会在本机启动", "Local process · starts on this device when enabled")}</small>}</div>
            <label className="switch" aria-label={t(`启用 ${server.name}`, `Enable ${server.name}`)}><input type="checkbox" checked={server.enabled} disabled={busy || isStreaming} onChange={(event) => void run(() => setMcpServerEnabled(server.name, event.target.checked))} /><span /></label>
            <button className="icon-button skill-remove" title={t("移除 MCP", "Remove MCP")} aria-label={t(`移除 ${server.name}`, `Remove ${server.name}`)} disabled={busy || isStreaming} onClick={() => { if (window.confirm(t(`移除 MCP“${server.name}”？`, `Remove MCP server “${server.name}”?`))) void run(() => removeMcpServer(server.name)); }}><Icon name="trash" size={16} /></button>
          </article>)}
        </div>}
        {mcpServers.length === 0 && <div className="skill-empty mcp-empty"><Icon name="globe" size={26} /><strong>{t("还没有导入其他 MCP", "No imported MCP servers")}</strong><span>{t("可以导入 Pi 或其他 MCP 客户端使用的 mcp.json。", "Import an mcp.json used by Pi or another MCP client.")}</span><button className="soft-button" disabled={busy || isStreaming} onClick={() => void run(importMcpServers)}><Icon name="plus" size={14} />{t("选择 JSON 配置", "Choose JSON config")}</button></div>}
        <div className="skill-list-heading"><strong>{t("内置 MCP 服务", "Built-in MCP servers")}</strong><span>{browseStatus?.enabled ? t("已启用", "Enabled") : t("默认关闭", "Off by default")}</span></div>
        <article className={`skill-card mcp-card ${browseStatus?.enabled ? "enabled" : ""}`}>
          <span className="skill-icon mcp-icon"><Icon name="globe" size={20} /></span>
          <div className="skill-copy">
            <h3>Browse <small>{t("内置 MCP", "Built-in MCP")}</small>{browseStatus?.version && <small>v{browseStatus.version}</small>}</h3>
            <p>{t("让 Agent 在你的浏览器中浏览网页，可使用已登录的网站。需要单独安装浏览器扩展并配对。", "Let your agent browse the web in your browser, including sites where you are signed in. Install the browser extension and pair it separately.")}</p>
            {browseStatus?.diagnostic && <p className="mcp-diagnostic">{browseStatus.diagnostic.includes("Smart App Control") ? t("Windows Smart App Control 可能拦截了未签名的 Browse 程序。", "Windows Smart App Control may have blocked the unsigned Browse executable.") : browseStatus.diagnostic}</p>}
            {browseStatus?.installed && <div className="mcp-connection-state">
              <span className={browseStatus.relayRunning ? "connected" : ""}>{browseStatus.relayRunning ? t("本地服务运行中", "Local service running") : t("本地服务未启动", "Local service stopped")}</span>
              <span>{browseStatus.pairedBrowsers.length ? t(`已配对：${browseStatus.pairedBrowsers.join("、")}`, `Paired: ${browseStatus.pairedBrowsers.join(", ")}`) : t("尚未配对浏览器", "No browser paired")}</span>
            </div>}
            {browseStatus?.pairingCode && <div className="mcp-pair-code"><span>{t("在浏览器扩展的配对设置中输入此代码", "Enter this code in the browser extension's pairing settings")}</span><code>{browseStatus.pairingCode}</code><button className="soft-button" disabled={busy} onClick={() => void run(async () => { if (!await useStore.getState().copyText(browseStatus.pairingCode!)) throw new Error(t("复制失败", "Copy failed")); })}>{t("复制", "Copy")}</button></div>}
            {browseUpdate && <div className="mcp-update-info">{browseUpdate.updateAvailable ? t(`发现新版本 v${browseUpdate.latestVersion}`, `Version ${browseUpdate.latestVersion} is available`) : t(`已是最新版本 v${browseUpdate.latestVersion}`, `Latest version: ${browseUpdate.latestVersion}`)}</div>}
          </div>
          {browseStatus?.installed ? <label className="switch" aria-label={t("启用 Browse MCP", "Enable Browse MCP")}><input type="checkbox" checked={browseStatus.enabled} disabled={busy || loading || isStreaming || (!!browseStatus.diagnostic && !browseStatus.enabled) || (!browseStatus.enabled && !browseStatus.pairedBrowsers.length)} onChange={(event) => void run(() => setBrowseEnabled(event.target.checked))} /><span /></label> : null}
        </article>
        {!browseStatus?.installed ? <div className="mcp-actions"><button className="primary" disabled={busy || isStreaming} onClick={() => void run(installBrowse)}><Icon name="arrow" size={15} />{busy ? t("正在安全下载…", "Downloading securely…") : t("安装 Browse 服务", "Install Browse service")}</button><p>{t("服务仅安装到 Zheguang 专属目录，通过 SHA-512 校验；不会修改系统 PATH 或其他 Agent 配置。安装需要联网。Windows 上游程序未签名，Smart App Control 可能会阻止运行。", "The service is installed in Zheguang's own data folder and verified with SHA-512. It will not change PATH or other agent configs. Internet access is required. The upstream Windows binary is unsigned and may be blocked by Smart App Control.")}</p></div> : <div className="mcp-actions">
          <div className="mcp-action-row">
            <button className="soft-button" disabled={busy} onClick={() => void run(openBrowseExtension)}><Icon name="globe" size={15} />{t("安装浏览器扩展", "Install browser extension")}</button>
            {browseStatus.pairingActive ? <button className="soft-button" disabled={busy} onClick={() => void run(stopBrowsePair)}>{t("取消配对", "Cancel pairing")}</button> : <button className="soft-button" disabled={busy || !!browseStatus.diagnostic} onClick={() => void run(startBrowsePair)}>{t("开始配对", "Start pairing")}</button>}
            <button className="soft-button" disabled={busy} onClick={() => void run(checkBrowseUpdate)}><Icon name="refresh" size={15} />{t("检查服务更新", "Check for updates")}</button>
            {browseUpdate?.updateAvailable && <button className="primary" disabled={busy || isStreaming} onClick={() => void run(installBrowse)}>{t("安装更新", "Install update")}</button>}
            <button className="ghost danger" disabled={busy || isStreaming} onClick={() => { if (window.confirm(t("卸载 Zheguang 的 Browse MCP 本地服务？浏览器扩展不会被移除。", "Uninstall Zheguang's local Browse MCP service? The browser extension will remain installed."))) void run(uninstallBrowse); }}><Icon name="trash" size={14} />{t("卸载 MCP", "Uninstall MCP")}</button>
          </div>
          <p>{t("安装扩展后开始配对。启用 MCP 需要所有对话任务处于空闲状态；网页读取默认不打断，点击、输入等操作会按权限设置请求确认。", "Install the extension, then pair it. Enabling MCP requires all conversations to be idle. Page reads do not interrupt you; clicks and typing request approval under the current permission mode.")}</p>
        </div>}
      </>}
    </div>
  </section>;
}
