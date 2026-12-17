import { useMemo, useState } from "react";
import { useStore, type ProviderDraft } from "../store";
import type { ProviderInfo, ProviderModelDraft } from "@shared/ipc";
import { t } from "../i18n";

/** pi 支持的 API 协议里，自建渠道常用的四种 */
const API_OPTIONS = [
  { value: "openai-completions", label: "OpenAI 兼容（/chat/completions）", enLabel: "OpenAI compatible (/chat/completions)" },
  { value: "openai-responses", label: "OpenAI Responses（/responses，Codex 兼容）", enLabel: "OpenAI Responses (/responses, Codex compatible)" },
  { value: "anthropic-messages", label: "Anthropic Messages", enLabel: "Anthropic Messages" },
  { value: "google-generative-ai", label: "Google Generative AI", enLabel: "Google Generative AI" },
];

const DEFAULT_CONTEXT_K = 128;

interface Draft {
  id: string;
  name: string;
  baseUrl: string;
  api: string;
  apiKey: string;
  ctxK: number;
  models: ProviderModelDraft[];
  editing: boolean;
}

const EMPTY_DRAFT: Draft = {
  id: "",
  name: "",
  baseUrl: "",
  api: "openai-completions",
  apiKey: "",
  ctxK: DEFAULT_CONTEXT_K,
  models: [],
  editing: false,
};

export function SettingsDialog() {
  const open = useStore((s) => s.settingsOpen);
  const providers = useStore((s) => s.providers);
  const models = useStore((s) => s.models);
  const current = useStore((s) => s.session?.model);
  const setModel = useStore((s) => s.setModel);
  const saveKey = useStore((s) => s.saveKey);
  const saveProvider = useStore((s) => s.saveProvider);
  const removeProvider = useStore((s) => s.removeProvider);
  const toggleProvider = useStore((s) => s.toggleProvider);
  const probeProvider = useStore((s) => s.probeProvider);
  const view = useStore((s) => s.view);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [keyFor, setKeyFor] = useState<string | null>(null);
  const [keyValue, setKeyValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probed, setProbed] = useState<{ id: string; name?: string }[] | null>(null);
  const [probeNote, setProbeNote] = useState<string | null>(null);

  const availableModels = useMemo(() => models.filter((m) => m.available), [models]);

  if (!open || view !== "models") return null;

  function patch(next: Partial<Draft>) {
    setDraft((d) => (d ? { ...d, ...next } : d));
  }

  function startNew() {
    setError(null);
    setProbed(null);
    setProbeNote(null);
    setDraft({ ...EMPTY_DRAFT, editing: false });
  }

  function startEdit(p: ProviderInfo) {
    const own = models.filter((m) => m.provider === p.id);
    setError(null);
    setProbed(null);
    setProbeNote(null);
    setDraft({
      id: p.id,
      name: p.name,
      baseUrl: p.baseUrl ?? "",
      api: p.api ?? "openai-completions",
      apiKey: "",
      ctxK: Math.round((own[0]?.contextWindow ?? DEFAULT_CONTEXT_K * 1000) / 1000),
      models: own.map((m) => ({
        id: m.id,
        name: m.name,
        contextWindow: m.contextWindow,
        reasoning: m.reasoning,
      })),
      editing: true,
    });
  }

  async function runProbe() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setProbeNote(null);
    try {
      const res = await probeProvider({
        baseUrl: draft.baseUrl.trim(),
        api: draft.api,
        apiKey: draft.apiKey.trim() || undefined,
      });
      if (!res.ok) {
        setProbed(null);
        setProbeNote(`探测失败：${res.message ?? "未知原因"}`);
        return;
      }
      setProbed(res.models);
      setProbeNote(`探测到 ${res.models.length} 个模型，勾选需要的即可`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function toggleModel(id: string, name?: string) {
    if (!draft) return;
    const has = draft.models.some((m) => m.id === id);
    if (has) {
      patch({ models: draft.models.filter((m) => m.id !== id) });
    } else {
      patch({
        models: [
          ...draft.models,
          {
            id,
            name: name ?? id,
            contextWindow: draft.ctxK * 1000,
            maxTokens: 8192,
            reasoning: false,
          },
        ],
      });
    }
  }

  async function submit() {
    if (!draft) return;
    if (!draft.id.trim()) return setError("渠道 ID 不能为空");
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(draft.id.trim())) {
      return setError("渠道 ID 只能用字母、数字、点、下划线、连字符");
    }
    if (!draft.name.trim()) return setError("显示名称不能为空");
    if (!/^https?:\/\//i.test(draft.baseUrl.trim())) return setError("Base URL 要以 http(s):// 开头");
    if (draft.models.length === 0) return setError("至少要有一个模型，可以先点「探测模型」");

    const payload: ProviderDraft = {
      id: draft.id.trim(),
      name: draft.name.trim(),
      baseUrl: draft.baseUrl.trim(),
      api: draft.api,
      apiKey: draft.apiKey.trim() || undefined,
      models: draft.models.map((m) => ({
        ...m,
        contextWindow: m.contextWindow ?? draft.ctxK * 1000,
      })),
    };

    setBusy(true);
    setError(null);
    try {
      await saveProvider(payload);
      setDraft(null);
      setProbed(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitKey(providerId: string) {
    if (!keyValue.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await saveKey(providerId, keyValue.trim());
      setKeyValue("");
      setKeyFor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: ProviderInfo) {
    setBusy(true);
    setError(null);
    try {
      await removeProvider(p.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(p: ProviderInfo, enabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      await toggleProvider(p.id, enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const providerName = (id: string) => providers.find((p) => p.id === id)?.name ?? id;

  return (
    <section className="settings-page">
      <div className="settings-page-inner">
      <header className="settings-page-head">
          <div><div className="eyebrow">{t("全局设置", "GLOBAL SETTINGS")}</div><h1>{draft ? (draft.editing ? t("编辑渠道") : t("添加自定义渠道")) : t("模型与渠道")}</h1><p>{t("全局渠道配置，所有工作区共享；管理模型与服务商连接。")}</p></div>
          {draft && <button className="soft-button" onClick={() => setDraft(null)} disabled={busy}>{t("返回渠道列表")}</button>}
        </header>

        {error && <div className="banner error inline">{t(error)}</div>}

        {!draft && (
          <>
            <section className="dialog-section">
              <div className="section-head">
                <h3>{t("渠道", "Providers")}</h3>
                <button className="primary sm" onClick={startNew}>
                  {t("＋ 自定义渠道", "+ Custom provider")}
                </button>
              </div>
              <p className="muted">
                {t("内置渠道填 Key 即可；自定义渠道可以对接任意 OpenAI / Anthropic 兼容网关。Key 用系统钥匙串加密，只存在本机。", "Add a key for a built-in provider, or connect a custom OpenAI / Anthropic-compatible endpoint. Keys are encrypted with the system keychain and stay on this device.")}
              </p>

              <div className="provider-list">
                {providers.length === 0 && <p className="muted">{t("还没有可用渠道。", "No providers available yet.")}</p>}
                {providers.map((p) => {
                  // 没填 Key 的渠道用不了，开关按关闭展示且不可操作；填了 Key 之后才允许启用/禁用
                  const canToggle = p.hasKey;
                  const switchOn = canToggle && p.enabled;
                  return (
                  <div key={p.id} className={`provider-row ${p.available && switchOn ? "ok" : ""} ${switchOn ? "" : "disabled"}`}>
                    <div className="provider-main">
                      <div className="provider-title">
                        <span className="provider-name">{p.name}</span>
                        <code className="provider-id">{p.id}</code>
                        {p.custom && <span className="tag">{t("自定义", "Custom")}</span>}
                        {!p.enabled ? (
                          <span className="tag">{t("已禁用", "Disabled")}</span>
                        ) : p.available ? (
                          <span className="tag ok">{t("可用", "Available")}</span>
                        ) : p.hasKey ? (
                          <span className="tag warn">{t("Key 无效", "Invalid key")}</span>
                        ) : (
                          <span className="tag">{t("未配置", "Not configured")}</span>
                        )}
                      </div>
                      <div className="provider-meta">
                        {t(`${p.modelCount} 个模型`, `${p.modelCount} models`)}
                        {p.baseUrl ? ` · ${p.baseUrl}` : ""}
                      </div>
                    </div>
                    <div className="provider-actions">
                      <label
                        className="switch"
                        title={!canToggle
                          ? t("先填写 API Key 才能启用这个渠道", "Add an API key before enabling this provider")
                          : p.enabled
                            ? t("禁用这个渠道（配置和 Key 都会保留）", "Disable this provider (configuration and key are kept)")
                            : t("启用这个渠道", "Enable this provider")}
                      >
                        <input
                          type="checkbox"
                          checked={switchOn}
                          disabled={busy || !canToggle}
                          onChange={(e) => void toggle(p, e.target.checked)}
                          aria-label={t(`${p.enabled ? "禁用" : "启用"}渠道 ${p.name}`, `${p.enabled ? "Disable" : "Enable"} provider ${p.name}`)}
                        />
                        <span />
                      </label>
                      <button
                        className="ghost sm"
                        onClick={() => {
                          setKeyFor(keyFor === p.id ? null : p.id);
                          setKeyValue("");
                          setError(null);
                        }}
                      >
                        {p.hasKey ? t("换 Key", "Replace key") : t("填 Key", "Add key")}
                      </button>
                      {p.custom && (
                        <>
                          <button className="ghost sm" onClick={() => startEdit(p)}>
                            {t("编辑", "Edit")}
                          </button>
                          <button
                            className="ghost sm danger"
                            disabled={busy}
                            onClick={() => void remove(p)}
                          >
                            {t("删除", "Delete")}
                          </button>
                        </>
                      )}
                    </div>

                    {keyFor === p.id && (
                      <div className="key-row">
                        <input
                          type="password"
                          placeholder={t(`${p.name} 的 API Key`, `API key for ${p.name}`)}
                          value={keyValue}
                          autoFocus
                          onChange={(e) => setKeyValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void submitKey(p.id);
                          }}
                        />
                        <button
                          className="primary sm"
                          disabled={!keyValue.trim() || busy}
                          onClick={() => void submitKey(p.id)}
                        >
                          {t("保存", "Save")}
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </section>

            <section className="dialog-section">
              <h3>{t("可用模型", "Available models")}（{availableModels.length}）</h3>
              <div className="model-list">
                {availableModels.slice(0, 60).map((m) => {
                  const active = current?.provider === m.provider && current?.id === m.id;
                  return (
                    <button
                      key={`${m.provider}/${m.id}`}
                      className={`model-item ${active ? "active" : ""}`}
                      onClick={() => void setModel(m.provider, m.id)}
                    >
                      <span>{m.name}</span>
                      <span className="muted">
                        {providerName(m.provider)} · {Math.round(m.contextWindow / 1000)}k
                      </span>
                    </button>
                  );
                })}
                {availableModels.length === 0 && (
                  <p className="muted">{t("还没有可用模型，先给某个渠道填 Key 或添加自定义渠道。", "No models available. Add a provider key or configure a custom provider first.")}</p>
                )}
              </div>
            </section>
          </>
        )}

        {draft && (
          <>
            <section className="dialog-section">
              <div className="form-grid">
                <label>
                  <span>{t("渠道 ID", "Provider ID")}</span>
                  <input
                    placeholder="my-gateway"
                    value={draft.id}
                    disabled={draft.editing}
                    onChange={(e) => patch({ id: e.target.value })}
                  />
                </label>
                <label>
                  <span>{t("显示名称", "Display name")}</span>
                  <input
                    placeholder={t("我的网关", "My gateway")}
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <label className="full">
                  <span>{t("API 协议", "API protocol")}</span>
                  <select value={draft.api} onChange={(e) => patch({ api: e.target.value })}>
                    {API_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {t(o.label, o.enLabel)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="full">
                  <span>Base URL</span>
                  <input
                    placeholder="https://api.example.com/v1"
                    value={draft.baseUrl}
                    onChange={(e) => patch({ baseUrl: e.target.value })}
                  />
                </label>
                <label className="full">
                  <span>API Key{draft.editing ? t("（留空则不改）", " (leave blank to keep current)") : ""}</span>
                  <input
                    type="password"
                    placeholder="sk-..."
                    value={draft.apiKey}
                    onChange={(e) => patch({ apiKey: e.target.value })}
                  />
                </label>
                <label>
                  <span>{t("上下文窗口（k）", "Context window (k)")}</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={draft.ctxK}
                    onChange={(e) => {
                      const k = Number(e.target.value) || DEFAULT_CONTEXT_K;
                      patch({
                        ctxK: k,
                        models: draft.models.map((m) => ({ ...m, contextWindow: k * 1000 })),
                      });
                    }}
                  />
                </label>
              </div>
            </section>

            <section className="dialog-section">
              <div className="section-head">
                <h3>{t(`模型（已选 ${draft.models.length}）`, `Models (${draft.models.length} selected)`)}</h3>
                <button
                  className="ghost sm"
                  disabled={busy || !draft.baseUrl}
                  onClick={() => void runProbe()}
                >
                  {busy ? t("探测中…", "Discovering…") : t("探测模型", "Discover models")}
                </button>
              </div>
              <p className="muted">
                {t("先填 Base URL 再探测；探测不到就手动加。上下文窗口对所有模型生效。", "Enter a Base URL to discover models, or add them manually. The context window applies to all models.")}
              </p>

              {probeNote && <div className="banner notice inline">{t(probeNote)}</div>}

              {probed && (
                <div className="probe-list">
                  {probed.map((m) => {
                    const checked = draft.models.some((x) => x.id === m.id);
                    return (
                      <label key={m.id} className={`probe-item ${checked ? "on" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModel(m.id, m.name)}
                        />
                        <span>{m.name ?? m.id}</span>
                        <code className="muted">{m.id}</code>
                      </label>
                    );
                  })}
                </div>
              )}

              <ManualModel
                onAdd={(id) => toggleModel(id)}
                exists={(id) => draft.models.some((m) => m.id === id)}
              />

              <div className="chips">
                {draft.models.map((m) => (
                  <span key={m.id} className="chip removable">
                    {m.name ?? m.id}
                    <label className="model-reasoning-toggle">
                      <input type="checkbox" checked={!!m.reasoning} onChange={(event) => patch({ models: draft.models.map((item) => item.id === m.id ? { ...item, reasoning: event.target.checked } : item) })} />
                      {t("支持思考", "Reasoning supported")}
                    </label>
                    <button className="chip-x" onClick={() => toggleModel(m.id)}>
                      ✕
                    </button>
                  </span>
                ))}
                {draft.models.length === 0 && <span className="muted">{t("还没有选模型", "No models selected")}</span>}
              </div>
            </section>

            <div className="dialog-actions">
              <button className="ghost" onClick={() => setDraft(null)} disabled={busy}>
                {t("取消", "Cancel")}
              </button>
              <button className="primary" onClick={() => void submit()} disabled={busy}>
                {busy ? t("保存中…", "Saving…") : t("保存渠道", "Save provider")}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function ManualModel({
  onAdd,
  exists,
}: {
  onAdd: (id: string) => void;
  exists: (id: string) => boolean;
}) {
  const [value, setValue] = useState("");
  return (
    <div className="row manual-model">
      <input
        placeholder={t("手动输入模型 ID，回车添加", "Enter a model ID and press Enter")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          const id = value.trim();
          if (!id) return;
          if (!exists(id)) onAdd(id);
          setValue("");
        }}
      />
    </div>
  );
}
