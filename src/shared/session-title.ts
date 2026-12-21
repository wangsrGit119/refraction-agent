/** Text from a user's first message, kept short for a lightweight title request. */
export function sessionQuestionText(content: unknown): string {
  const text = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.filter((part) => part && typeof part.text === "string").map((part) => part.text).join("\n")
      : "";
  return text.trim().slice(0, 3000);
}

/** Accept one concise, plain-text title from a model response. */
export function normalizeSessionTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let title = value.trim().replace(/^```(?:text|markdown)?\s*/i, "").replace(/\s*```$/, "");
  title = title.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
  title = title.replace(/^(?:标题|title)\s*[:：]\s*/i, "").replace(/^(?:[-*•]|\d+[.)、])\s*/, "");
  title = title.replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, "").replace(/\s+/g, " ").trim();
  if (!title || /^(?:新对话|未命名会话|new chat|untitled chat)$/i.test(title)) return undefined;
  return Array.from(title).slice(0, 48).join("").trim() || undefined;
}
