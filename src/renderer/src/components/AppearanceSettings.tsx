import { useStore } from "../store";

export function AppearanceSettings() {
  const fontScale = useStore((state) => state.fontScale);
  const setFontScale = useStore((state) => state.setFontScale);

  return <section className="settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">DISPLAY SETTINGS</div><h1>显示与字体</h1><p>调整应用内文字和控件的整体显示大小。</p></div>
      </header>
      <div className="appearance-setting-card">
        <div className="appearance-setting-copy">
          <strong>整体字号</strong>
          <span>更改后立即生效，并保存在本机设置中。</span>
        </div>
        <div className="appearance-scale-controls">
          <input
            aria-label="整体字号"
            type="range"
            min={80}
            max={130}
            step={5}
            value={fontScale}
            onChange={(event) => void setFontScale(Number(event.target.value))}
          />
          <output>{fontScale}%</output>
          <button className="soft-button sm" disabled={fontScale === 100} onClick={() => void setFontScale(100)}>恢复默认</button>
        </div>
        <div className="appearance-scale-labels"><span>较小</span><span>默认</span><span>较大</span></div>
      </div>
    </div>
  </section>;
}
