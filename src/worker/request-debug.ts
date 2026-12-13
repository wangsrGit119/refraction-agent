import { randomUUID } from "node:crypto";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { RequestDebugEntry } from "../shared/ipc.ts";

type RequestOptions = NonNullable<Parameters<ModelRuntime["streamSimple"]>[2]>;
type RequestModel = Parameters<ModelRuntime["streamSimple"]>[0];
type LogEntry = Record<string, unknown>;

// Never log URL credentials, query values, fragments, headers or message content.
export function debugUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.hash = "";
    for (const key of new Set(url.searchParams.keys())) url.searchParams.set(key, "[redacted]");
    return url.toString();
  } catch {
    return "[invalid URL]";
  }
}

function payloadSummary(payload: unknown): LogEntry {
  if (!payload || typeof payload !== "object") return {};
  const body = payload as Record<string, unknown>;
  const messages = Array.isArray(body.messages) ? body.messages : body.input;
  return {
    messages: Array.isArray(messages) ? messages.length : undefined,
    tools: Array.isArray(body.tools) ? body.tools.length : undefined,
    stream: typeof body.stream === "boolean" ? body.stream : undefined,
    maxOutputTokens: typeof body.max_output_tokens === "number" ? body.max_output_tokens :
      typeof body.max_completion_tokens === "number" ? body.max_completion_tokens :
      typeof body.max_tokens === "number" ? body.max_tokens : undefined,
  };
}

function errorSummary(error: unknown): LogEntry {
  if (!(error instanceof Error)) return { name: "UnknownError" };
  const cause = error.cause as { code?: unknown } | undefined;
  const code = (error as NodeJS.ErrnoException).code ?? cause?.code;
  // Error messages may contain URLs or credentials; only emit a known error category/code.
  return {
    name: ["AbortError", "TimeoutError", "TypeError", "Error"].includes(error.name) ? error.name : "Error",
    code: typeof code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : undefined,
  };
}

export function requestDebugOptions(
  model: Pick<RequestModel, "provider" | "id" | "api" | "baseUrl">,
  options: RequestOptions = {},
  write: (entry: RequestDebugEntry) => void = (entry) => console.log(`[request] ${JSON.stringify(entry)}`),
): RequestOptions {
  const id = randomUUID();
  let attempt = 0;
  const emit = (entry: LogEntry & { phase: string }) => {
    // Logging failures must never change provider behavior.
    try { write({ ts: new Date().toISOString(), id, ...entry }); } catch { /* ignore sink errors */ }
  };
  const fetchRequest = options.fetch ?? globalThis.fetch;
  emit({ phase: "prepare", provider: model.provider, model: model.id, api: model.api, baseUrl: debugUrl(model.baseUrl) });
  return {
    ...options,
    onPayload: async (payload, requestModel) => {
      const replacement = await options.onPayload?.(payload, requestModel);
      emit({ phase: "payload", ...payloadSummary(replacement ?? payload) });
      return replacement;
    },
    fetch: async (input, init) => {
      const currentAttempt = ++attempt;
      const started = performance.now();
      const request = typeof input === "object" && "url" in input ? input : undefined;
      const url = debugUrl(request?.url ?? String(input));
      const method = init?.method ?? request?.method ?? "GET";
      emit({ phase: "send", attempt: currentAttempt, method, url });
      try {
        const response = await fetchRequest(input, init);
        emit({
          phase: "response", attempt: currentAttempt, status: response.status, ok: response.ok,
          headersMs: Math.round(performance.now() - started),
          contentType: response.headers.get("content-type")?.split(";")[0],
          redirected: response.redirected,
        });
        // Return the original response: do not read, clone or buffer streaming bodies.
        return response;
      } catch (error) {
        emit({ phase: "error", attempt: currentAttempt, elapsedMs: Math.round(performance.now() - started), ...errorSummary(error) });
        throw error;
      }
    },
  };
}

/** Instrument this runtime only; no global fetch changes or effect when disabled. */
export function installRequestDebugLogging(
  runtime: ModelRuntime,
  config?: { enabled: () => boolean; write: (entry: RequestDebugEntry) => void },
): void {
  if (!config && process.env.REFRACTION_AGENT_DEBUG_REQUESTS !== "1") return;
  const streamSimple = runtime.streamSimple.bind(runtime);
  runtime.streamSimple = (model, context, options) => {
    if (config && !config.enabled()) return streamSimple(model, context, options);
    return streamSimple(model, context, requestDebugOptions(model, options, config?.write));
  };
}
