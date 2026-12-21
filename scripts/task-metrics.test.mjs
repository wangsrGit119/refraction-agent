import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

async function loadModule(entryPoint) {
  const { outputFiles } = await build({ entryPoints: [entryPoint], bundle: true, write: false, format: "esm", platform: "node" });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
}

const { attachTaskMetrics } = await loadModule("src/shared/task-metrics.ts");
const { createTaskNotificationHandler } = await loadModule("src/main/task-notifications.ts");

test("task metrics sum every assistant response and attach to the final response in each user turn", () => {
  const messages = attachTaskMetrics([
    { role: "user", timestamp: 1000 },
    { role: "assistant", timestamp: 1100, durationMs: 50, usage: { input: 10, output: 5, cacheRead: 2, cacheWrite: 3, totalTokens: 20 } },
    { role: "assistant", timestamp: 5000, durationMs: 120, usage: { input: 8, output: 4, cacheRead: 0, cacheWrite: 0, totalTokens: 12 } },
    { role: "user", timestamp: 6000 },
    { role: "assistant", timestamp: 6500, durationMs: 200, usage: { input: 6, output: 2, cacheRead: 1, cacheWrite: 0, totalTokens: 9 } },
  ]);

  assert.equal(messages[1].taskMetrics, undefined);
  assert.deepEqual(messages[2].taskMetrics, { durationMs: 4120, inputTokens: 18, outputTokens: 9, totalTokens: 32 });
  assert.deepEqual(messages[4].taskMetrics, { durationMs: 700, inputTokens: 6, outputTokens: 2, totalTokens: 9 });
});

test("metrics tolerate absent usage and clamp invalid elapsed time", () => {
  const messages = attachTaskMetrics([
    { role: "user", timestamp: 3000 },
    { role: "assistant", timestamp: 2000, durationMs: 100 },
  ]);
  assert.deepEqual(messages[1].taskMetrics, { durationMs: 0 });
});

test("task notifications announce successful retry completions only while the window is unfocused", () => {
  const notices = [];
  const handler = createTaskNotificationHandler((content) => notices.push(content), () => "zh-CN");
  const send = (sessionId, payload, focused = false) => handler({ sessionId, event: { kind: "agent", payload } }, focused);

  send("retry", { type: "entry_appended", entry: { type: "message", message: { role: "user", content: "修复工作台布局\n细节" } } });
  send("retry", { type: "message_end", message: { role: "assistant", stopReason: "error" } });
  send("retry", { type: "message_end", message: { role: "assistant", stopReason: "stop" } });
  send("retry", { type: "agent_settled", aborted: false });
  assert.deepEqual(notices, [{ title: "任务已完成", body: "当前任务已完成：修复工作台布局" }]);

  send("focused", { type: "entry_appended", entry: { type: "message", message: { role: "user", content: "只在当前窗口展示" } } }, true);
  send("focused", { type: "agent_settled", aborted: false }, true);
  send("aborted", { type: "entry_appended", entry: { type: "message", message: { role: "user", content: "被中止" } } });
  send("aborted", { type: "agent_settled", aborted: true });
  assert.equal(notices.length, 1);
});

test("attachment-only tasks receive a localized notification name", () => {
  const notices = [];
  const handler = createTaskNotificationHandler((content) => notices.push(content), () => "en");
  handler({ sessionId: "attachments", event: { kind: "agent", payload: { type: "entry_appended", entry: { type: "message", message: { role: "user", content: [{ type: "image", data: "..." }] } } } } }, false);
  handler({ sessionId: "attachments", event: { kind: "agent", payload: { type: "agent_settled", aborted: false } } }, false);
  assert.deepEqual(notices, [{ title: "Task complete", body: "Completed: Attachment task" }]);
});

test("queued prompts in one session each receive a completion notification", () => {
  const notices = [];
  const handler = createTaskNotificationHandler((content) => notices.push(content), () => "en");
  const send = (payload) => handler({ sessionId: "queued", event: { kind: "agent", payload } }, false);
  send({ type: "entry_appended", entry: { type: "message", message: { role: "user", content: "First task" } } });
  send({ type: "entry_appended", entry: { type: "message", message: { role: "user", content: "Second task" } } });
  send({ type: "agent_settled", aborted: false });
  assert.deepEqual(notices.map((notice) => notice.body), ["Completed: First task", "Completed: Second task"]);
});

test("worker recovery discards unfinished task notifications", () => {
  const notices = [];
  const handler = createTaskNotificationHandler((content) => notices.push(content), () => "en");
  handler({ sessionId: "lost", event: { kind: "agent", payload: { type: "entry_appended", entry: { type: "message", message: { role: "user", content: "Interrupted" } } } } }, false);
  handler({ sessionId: "", event: { kind: "error", code: "E_WORKER_CRASH", message: "restarting", retryable: true } }, false);
  handler({ sessionId: "lost", event: { kind: "agent", payload: { type: "agent_settled", aborted: false } } }, false);
  assert.deepEqual(notices, []);
});
