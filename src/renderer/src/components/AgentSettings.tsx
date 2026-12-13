import { useEffect, useState, type FormEvent } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";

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
        <div><div className="eyebrow">YOUR PERSONAL AGENT</div><h1>智能体资料</h1><p>用你喜欢的名字称呼这个智能体。</p></div>
      </header>
      <form className="dialog-section agent-name-card" onSubmit={(event) => void submit(event)}>
        <span className="agent-name-avatar">{logo ? <img src={logo} alt="当前智能体 Logo" /> : <Icon name="spark" size={22} />}</span>
        <div className="agent-name-form">
          <label htmlFor="agent-name">智能体名称</label>
          <input id="agent-name" value={name} maxLength={32} onChange={(event) => { setName(event.target.value); setSaved(false); }} placeholder="例如：小树、周报助手" required />
          <small>名称会显示在侧栏、欢迎页和输入框提示中。</small>
        </div>
        <button className="primary" type="submit" disabled={busy || !name.trim() || name.trim() === currentName}>{busy ? "保存中…" : saved ? "已保存" : "保存名称"}</button>
      </form>
      <section className="dialog-section agent-logo-card">
        <div className="agent-logo-current">{logo ? <img src={logo} alt="自定义智能体 Logo" /> : <Icon name="spark" size={28} />}</div>
        <div className="agent-logo-copy"><h3>智能体 Logo</h3><p>显示在侧栏、聊天和欢迎页，也用作窗口与 Dock 图标。支持 PNG、JPG、WebP，最大 4 MB；建议使用方形图片。</p>{logoMessage && <small role="status">{logoMessage}</small>}</div>
        <div className="agent-logo-actions">
          <button className="soft-button" type="button" disabled={logoBusy} onClick={() => { setLogoBusy(true); setLogoMessage(""); void pickLogo().then((ok) => setLogoMessage(ok ? "Logo 已更新" : "未更改 Logo")).finally(() => setLogoBusy(false)); }}>{logoBusy ? "处理中…" : "选择图片"}</button>
          {logo && <button className="ghost" type="button" disabled={logoBusy} onClick={() => { setLogoBusy(true); void resetLogo().then(() => setLogoMessage("已恢复默认 Logo")).finally(() => setLogoBusy(false)); }}>恢复默认</button>}
        </div>
      </section>
      <div className="agent-preview"><span>预览</span><div className="agent-preview-message"><span className="agent-name-avatar">{logo ? <img src={logo} alt="" /> : <Icon name="spark" size={18} />}</span><p>你好，我是<strong>{name.trim() || "折光"}</strong>。今天想一起完成什么？</p></div></div>
    </div>
  </section>;
}
