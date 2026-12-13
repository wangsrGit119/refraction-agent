import { useEffect, useState } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";

export function SkillSettings() {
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

  useEffect(() => {
    let active = true;
    void refresh().catch((err) => { if (active) setError(String(err instanceof Error ? err.message : err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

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
        <div><div className="eyebrow">GLOBAL SKILLS</div><h1>Skills</h1><p>导入本地技能，让智能体在所有工作区使用。</p></div>
        <div className="page-actions">
          <button className="soft-button" disabled={busy || loading} onClick={() => void run(refresh)}><Icon name="refresh" size={15} />刷新</button>
          <button className="primary" disabled={disabled} onClick={() => void run(importSkill)}><Icon name="plus" size={15} />导入 Skill</button>
        </div>
      </header>
      {error && <div className="banner error inline" role="alert">{error}</div>}
      {isStreaming && <p className="muted">当前任务结束或停止后，可以更改 Skills。</p>}
      <div className="skill-list-heading"><strong>已导入 {skills.length} 个</strong><span>已启用 {skills.filter((skill) => skill.enabled).length} 个</span></div>
      <div className="skill-list" aria-label="全局 Skills">
        {loading ? <div className="skill-empty">正在加载 Skills…</div> : skills.length === 0 ? <div className="skill-empty"><Icon name="spark" size={26} /><strong>还没有导入 Skill</strong><span>选择包含 SKILL.md 的文件夹，脚本和附件会一并导入。</span></div> : skills.map((skill) => <article className={`skill-card ${skill.enabled ? "enabled" : ""}`} key={skill.name}>
          <span className="skill-icon"><Icon name="spark" size={20} /></span>
          <div className="skill-copy"><h3>{skill.name}<small>{skill.enabled ? "已启用" : "已停用"}</small></h3><p>{skill.description}</p></div>
          <label className="switch" aria-label={`启用 ${skill.name}`}><input type="checkbox" checked={skill.enabled} disabled={disabled} onChange={(event) => void run(() => setEnabled(skill.name, event.target.checked))} /><span /></label>
          <button className="icon-button skill-remove" title={`移除 ${skill.name}`} aria-label={`移除 ${skill.name}`} disabled={disabled} onClick={() => {
            if (window.confirm(`移除 Skill“${skill.name}”？只删除导入的副本，原文件夹会保留。`)) void run(() => remove(skill.name));
          }}><Icon name="trash" size={16} /></button>
        </article>)}
      </div>
      {diagnostics.length > 0 && <div className="skill-diagnostics" role="status">{diagnostics.map((message, index) => <p key={index}>{message}</p>)}</div>}
    </div>
  </section>;
}
