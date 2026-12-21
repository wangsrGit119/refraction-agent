export interface TaskMetrics {
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

/** Attach the usage for each user turn to its final assistant message. */
export function attachTaskMetrics(messages: Record<string, any>[]): Record<string, any>[] {
  const result = messages.slice();
  let userTimestamp: number | undefined;
  let assistantIndexes: number[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let hasUsage = false;

  const finishTurn = () => {
    if (userTimestamp === undefined || assistantIndexes.length === 0) return;
    const finalIndex = assistantIndexes[assistantIndexes.length - 1];
    const finalMessage = result[finalIndex];
    const responseStartedAt = finiteNumber(finalMessage.timestamp) ?? userTimestamp;
    const responseDuration = Math.max(0, finiteNumber(finalMessage.durationMs) ?? 0);
    const metrics: TaskMetrics = {
      durationMs: Math.max(0, responseStartedAt + responseDuration - userTimestamp),
      ...(hasUsage ? { inputTokens, outputTokens, totalTokens } : {}),
    };
    result[finalIndex] = { ...finalMessage, taskMetrics: metrics };
  };

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role === "user") {
      finishTurn();
      userTimestamp = finiteNumber(message.timestamp);
      assistantIndexes = [];
      inputTokens = 0;
      outputTokens = 0;
      totalTokens = 0;
      hasUsage = false;
      continue;
    }
    if (message?.role !== "assistant" || userTimestamp === undefined) continue;
    assistantIndexes.push(index);
    const usage = message.usage;
    if (!usage || typeof usage !== "object") continue;
    hasUsage = true;
    inputTokens += nonNegativeNumber(usage.input);
    outputTokens += nonNegativeNumber(usage.output);
    totalTokens += nonNegativeNumber(usage.totalTokens)
      || nonNegativeNumber(usage.input)
        + nonNegativeNumber(usage.output)
        + nonNegativeNumber(usage.cacheRead)
        + nonNegativeNumber(usage.cacheWrite);
  }
  finishTurn();
  return result;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}
