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
        <div><div className="eyebrow">{t("全局技能", "GLOBAL SKILLS")}</div><h1>Skills</h1><p>{t("导入本地技能，让智能体在所有工作区使用。")}</p></div>
        <div className="page-actions">
          <button className="soft-button" disabled={busy || loading} onClick={() => void run(refresh)}><Icon name="refresh" size={15} />{t("刷新")}</button>
          <button className="primary" disabled={disabled} onClick={() => void run(importSkill)}><Icon name="plus" size={15} />{t("导入 Skill")}</button>
        </div>
      </header>
      {error && <div className="banner error inline" role="alert">{t(error)}</div>}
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
    </div>
  </section>;
}
