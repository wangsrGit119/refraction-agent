import { useStore } from "../store";
import { t } from "../i18n";

export function AppearanceSettings() {
  const fontScale = useStore((state) => state.fontScale);
  const setFontScale = useStore((state) => state.setFontScale);
  const language = useStore((state) => state.language);
  const setLanguage = useStore((state) => state.setLanguage);

  return <section className="settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">{t("显示设置", "DISPLAY SETTINGS")}</div><h1>{t("显示与字体")}</h1><p>{t("调整应用内文字和控件的整体显示大小。")}</p></div>
      </header>
      <div className="appearance-setting-card">
        <div className="appearance-setting-copy">
          <strong>{t("整体字号")}</strong>
          <span>{t("更改后立即生效，并保存在本机设置中。")}</span>
        </div>
        <div className="appearance-scale-controls">
          <input
            aria-label={t("整体字号")}
            type="range"
            min={80}
            max={130}
            step={5}
            value={fontScale}
            onChange={(event) => void setFontScale(Number(event.target.value))}
          />
          <output>{fontScale}%</output>
          <button className="soft-button sm" disabled={fontScale === 100} onClick={() => void setFontScale(100)}>{t("恢复默认")}</button>
        </div>
        <div className="appearance-scale-labels"><span>{t("较小")}</span><span>{t("默认")}</span><span>{t("较大")}</span></div>
      </div>
      <div className="appearance-setting-card appearance-language-card">
        <div className="appearance-setting-copy"><strong>{t("界面语言")}</strong><span>{t("切换后界面文案会立即更新，并保存在本机。")}</span></div>
        <select aria-label={t("界面语言")} value={language} onChange={(event) => void setLanguage(event.target.value as "zh-CN" | "en")}>
          <option value="zh-CN">简体中文</option><option value="en">English</option>
        </select>
      </div>
    </div>
  </section>;
}
