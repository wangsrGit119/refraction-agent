import fs from "node:fs/promises";
import path from "node:path";
import type { ProbeResult, ProviderModelDraft } from "@shared/ipc";

/**
 * 自定义渠道 = `agentDir/models.json` 里的一个 provider 条目。
 * 这里只负责「读写这份文件 + 转成 pi 能吃的形状」，
 * 真正的注册与凭据注入在 AgentHost 里做。
 *
 * 注意：API Key 不写进 models.json —— 它走主进程 safeStorage 加密，
 * 启动时通过 init 的 apiKeys 注入，运行时通过 setRuntimeApiKey 设置。
 */

export interface StoredModel {
  id: string;
  name?: string;
  api?: string;
  reasoning?: boolean;
  input?: string[];
  cost?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  contextWindow?: number;
  maxTokens?: number;
  [key: string]: unknown;
}

export interface StoredProvider {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  api?: string;
  headers?: Record<string, string>;
  models?: StoredModel[];
  [key: string]: unknown;
}

export interface ModelsConfig {
  providers: Record<string, StoredProvider>;
  [key: string]: unknown;
}

export function modelsConfigPath(agentDir: string): string {
  return path.join(agentDir, "models.json");
}

/** 读不到或解析失败都退回空配置：用户手改坏了不该让应用起不来 */
export async function readModelsConfig(agentDir: string): Promise<ModelsConfig> {
  try {
    const raw = await fs.readFile(modelsConfigPath(agentDir), "utf8");
    const parsed = JSON.parse(raw) as ModelsConfig;
    if (!parsed || typeof parsed !== "object") return { providers: {} };
    if (!parsed.providers || typeof parsed.providers !== "object") return { ...parsed, providers: {} };
    return parsed;
  } catch {
    return { providers: {} };
  }
}

export async function writeModelsConfig(agentDir: string, config: ModelsConfig): Promise<void> {
  const file = modelsConfigPath(agentDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  await fs.rename(tmp, file);
}

/**
 * 渠道的启用/禁用状态单独存一个文件，不写进 models.json：
 * models.json 归 pi 管，往里塞自定义字段有校验风险；而且内置渠道不在 models.json 里，也需要能被禁用。
 */
export const PROVIDER_STATE_FILE = "provider-state.json";

export async function readDisabledProviders(agentDir: string): Promise<Set<string>> {
  try {
    const raw = await fs.readFile(path.join(agentDir, PROVIDER_STATE_FILE), "utf8");
    const parsed = JSON.parse(raw) as { disabled?: unknown };
    const list = Array.isArray(parsed?.disabled) ? parsed.disabled : [];
    return new Set(list.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

export async function writeDisabledProviders(agentDir: string, disabled: Set<string>): Promise<void> {
  const file = path.join(agentDir, PROVIDER_STATE_FILE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify({ disabled: [...disabled].sort() }, null, 2)}\n`, "utf8");
  await fs.rename(tmp, file);
}

const DEFAULT_CONTEXT = 128_000;
const DEFAULT_MAX_TOKENS = 8_192;

/** 把 UI 传来的模型声明规整成 pi 认的完整形状（cost 四个字段缺一个整份配置就会失效） */
export function normalizeModel(m: ProviderModelDraft): StoredModel {
  return {
    id: m.id.trim(),
    name: (m.name ?? m.id).trim(),
    reasoning: !!m.reasoning,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: m.contextWindow ?? DEFAULT_CONTEXT,
    maxTokens: m.maxTokens ?? DEFAULT_MAX_TOKENS,
  };
}

/** 转成 registerProvider 需要的 ProviderConfigInput */
export function toRegisterInput(stored: StoredProvider, apiKey?: string) {
  return {
    name: stored.name,
    baseUrl: stored.baseUrl,
    api: stored.api,
    apiKey,
    headers: stored.headers,
    models: (stored.models ?? []).map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      api: m.api,
      reasoning: !!m.reasoning,
      input: (m.input ?? ["text"]) as ("text" | "image")[],
      cost: m.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: m.contextWindow ?? DEFAULT_CONTEXT,
      maxTokens: m.maxTokens ?? DEFAULT_MAX_TOKENS,
    })),
  };
}

function trimSlash(u: string): string {
  return u.replace(/\/+$/, "");
}

/**
 * 探测远端模型列表。不同家的鉴权头不一样：
 * Anthropic 用 x-api-key，OpenAI 兼容用 Bearer。
 * 先按声明的 api 选一个，401/403 再换另一个试一次。
 */
export async function probeModels(opts: {
  baseUrl: string;
  api: string;
  apiKey?: string;
}): Promise<ProbeResult> {
  const url = `${trimSlash(opts.baseUrl)}/models`;
  const anthropic = opts.api.includes("anthropic");
  const key = opts.apiKey?.trim();

  const build = (style: "bearer" | "anthropic") => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (key) {
      if (style === "anthropic") {
        headers["x-api-key"] = key;
        headers["anthropic-version"] = "2023-06-01";
      } else {
        headers.authorization = `Bearer ${key}`;
      }
    }
    return headers;
  };

  const attempts: ("bearer" | "anthropic")[] = anthropic ? ["anthropic", "bearer"] : ["bearer", "anthropic"];
  let lastMessage = "";

  for (const style of attempts) {
    try {
      const res = await fetch(url, {
        headers: build(style),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        lastMessage = `HTTP ${res.status} ${res.statusText}`;
        if (res.status === 401 || res.status === 403 || res.status === 404) continue;
        return { ok: false, models: [], message: lastMessage };
      }
      const body = (await res.json()) as any;
      const list: any[] = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
      const models = list
        .map((m) => ({
          id: String(m?.id ?? m?.name ?? "").trim(),
          name: m?.display_name ?? m?.name ?? undefined,
        }))
        .filter((m) => m.id.length > 0);
      if (models.length === 0) {
        return { ok: false, models: [], message: "接口返回里没有模型列表" };
      }
      return { ok: true, models };
    } catch (err) {
      lastMessage = err instanceof Error ? err.message : String(err);
    }
  }

  return { ok: false, models: [], message: lastMessage || "探测失败" };
}
