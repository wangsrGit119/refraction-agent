import type { Envelope, UiLanguage } from "@shared/ipc";

interface ActiveTask {
  name: string;
  failed: boolean;
}

export interface TaskNotificationContent {
  title: string;
  body: string;
}

export function taskNameFromMessage(content: unknown, language: UiLanguage = "zh-CN"): string {
  const text = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.filter((part) => part && typeof part.text === "string").map((part) => part.text).join("\n")
      : "";
  const firstLine = text.trim().split(/\r?\n/, 1)[0]?.trim();
  return firstLine ? firstLine.slice(0, 72) : language === "en" ? "Attachment task" : "附件任务";
}

export function taskNotificationContent(name: string, language: UiLanguage): TaskNotificationContent {
  return language === "en"
    ? { title: "Task complete", body: `Completed: ${name}` }
    : { title: "任务已完成", body: `当前任务已完成：${name}` };
}

/** Tracks completion across foreground and background sessions without notifying while the app is focused. */
export function createTaskNotificationHandler(
  notify: (content: TaskNotificationContent) => void,
  getLanguage: () => UiLanguage,
) {
  const tasks = new Map<string, ActiveTask[]>();
  return (envelope: Envelope, windowFocused: boolean): void => {
    if (envelope.event.kind === "error" && envelope.event.code === "E_WORKER_CRASH") {
      // Do not carry unfinished turns across a worker restart and announce them later.
      tasks.clear();
      return;
    }
    if (envelope.event.kind !== "agent" || !envelope.sessionId) return;
    const payload = envelope.event.payload;
    const sessionId = envelope.sessionId;
    if (payload.type === "entry_appended" && payload.entry?.type === "message" && payload.entry.message?.role === "user") {
      const pending = tasks.get(sessionId) ?? [];
      pending.push({ name: taskNameFromMessage(payload.entry.message.content, getLanguage()), failed: false });
      tasks.set(sessionId, pending);
      return;
    }
    const pending = tasks.get(sessionId);
    if (!pending?.length) return;
    if (payload.type === "message_end" && payload.message?.role === "assistant") {
      // A transient provider error can be followed by a successful SDK retry.
      // Only the final assistant response should decide whether completion is announced.
      pending[pending.length - 1].failed = payload.message.stopReason === "error" || payload.message.stopReason === "aborted";
      return;
    }
    if (payload.type === "agent_settled") {
      if (!payload.aborted && !windowFocused) {
        for (const task of pending) {
          if (!task.failed) notify(taskNotificationContent(task.name, getLanguage()));
        }
      }
      tasks.delete(sessionId);
    }
  };
}
