import { useEffect, useState, type FormEvent } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

export function AgentSettings() {
  const currentName = useStore((s) => s.agentName);
  const save = useStore((s) => s.saveAgentName);
  const logo = useStore((s) => s.agentLogo);
  const pickLogo = useStore((s) => s.pickAgentLogo);
  const resetLogo = useStore((s) => s.resetAgentLogo);
  const [name, setName] = useState(currentName);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoMessage, setLogoMessage] = useState("");
  useEffect(() => setName(currentName), [currentName]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = name.trim();
    if (!normalized || busy) return;
    setBusy(true);
    setSaved(false);
    const ok = await save(normalized);
    setBusy(false);
    setSaved(ok);
  }

  return <section className="settings-page agent-settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">{t("专属智能体", "YOUR PERSONAL AGENT")}</div><h1>{t("智能体资料", "Agent profile")}</h1><p>{t("用你喜欢的名字称呼这个智能体。", "Give your agent a name you like.")}</p></div>
      </header>
      <form className="dialog-section agent-name-card" onSubmit={(event) => void submit(event)}>
        <span className="agent-name-avatar">{logo ? <img src={logo} alt={t("当前智能体 Logo", "Current agent logo")} /> : <Icon name="spark" size={22} />}</span>
        <div className="agent-name-form">
          <label htmlFor="agent-name">{t("智能体名称", "Agent name")}</label>
          <input id="agent-name" value={name} maxLength={32} onChange={(event) => { setName(event.target.value); setSaved(false); }} placeholder={t("例如：小树、周报助手", "For example: Assistant, Project helper")} required />
          <small>{t("名称会显示在侧栏、欢迎页和输入框提示中。", "Shown in the sidebar, welcome screen, and composer hint.")}</small>
        </div>
        <button className="primary" type="submit" disabled={busy || !name.trim() || name.trim() === currentName}>{busy ? t("保存中…", "Saving…") : saved ? t("已保存", "Saved") : t("保存名称", "Save name")}</button>
      </form>
      <section className="dialog-section agent-logo-card">
        <div className="agent-logo-current">{logo ? <img src={logo} alt={t("自定义智能体 Logo", "Custom agent logo")} /> : <Icon name="spark" size={28} />}</div>
        <div className="agent-logo-copy"><h3>{t("智能体 Logo", "Agent logo")}</h3><p>{t("显示在侧栏、聊天和欢迎页，也用作窗口与 Dock 图标。支持 PNG、JPG、WebP，最大 4 MB；建议使用方形图片。", "Shown in the sidebar, chat, and welcome screen, and used for the window and Dock icon. Supports PNG, JPG, and WebP up to 4 MB. A square image works best.")}</p>{logoMessage && <small role="status">{t(logoMessage, logoMessage === "Logo 已更新" ? "Logo updated" : logoMessage === "未更改 Logo" ? "Logo unchanged" : logoMessage === "已恢复默认 Logo" ? "Default logo restored" : logoMessage)}</small>}</div>
        <div className="agent-logo-actions">
          <button className="soft-button" type="button" disabled={logoBusy} onClick={() => { setLogoBusy(true); setLogoMessage(""); void pickLogo().then((ok) => setLogoMessage(ok ? "Logo 已更新" : "未更改 Logo")).finally(() => setLogoBusy(false)); }}>{logoBusy ? t("处理中…", "Working…") : t("选择图片", "Choose image")}</button>
          {logo && <button className="ghost" type="button" disabled={logoBusy} onClick={() => { setLogoBusy(true); void resetLogo().then(() => setLogoMessage("已恢复默认 Logo")).finally(() => setLogoBusy(false)); }}>{t("恢复默认", "Restore default")}</button>}
        </div>
      </section>
      <div className="agent-preview"><span>{t("预览", "Preview")}</span><div className="agent-preview-message"><span className="agent-name-avatar">{logo ? <img src={logo} alt="" /> : <Icon name="spark" size={18} />}</span><p>{t("你好，我是", "Hello, I'm ")}<strong>{name.trim() || "Zheguang"}</strong>{t("。今天想一起完成什么？", ". What would you like to work on today?")}</p></div></div>
    </div>
  </section>;
}
