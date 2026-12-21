import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({ entryPoints: ["src/shared/session-title.ts"], bundle: true, write: false, format: "esm", platform: "node" });
const { normalizeSessionTitle, sessionQuestionText } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

test("extracts text from the first user message and ignores attached binary blocks", () => {
  assert.equal(sessionQuestionText([
    { type: "text", text: "帮我做一个个人工作台" },
    { type: "image", data: "ignored" },
  ]), "帮我做一个个人工作台");
  assert.equal(sessionQuestionText("  Make a small dashboard  "), "Make a small dashboard");
  assert.equal(sessionQuestionText([{ type: "image", data: "ignored" }]), "");
});

test("cleans model title formatting and keeps a concise single line", () => {
  assert.equal(normalizeSessionTitle("```text\n标题：\"个人工作台数据管理\"\nextra line\n```"), "个人工作台数据管理");
  assert.equal(normalizeSessionTitle("1. Improve workspace navigation"), "Improve workspace navigation");
  assert.equal(normalizeSessionTitle("New chat"), undefined);
  assert.equal(Array.from(normalizeSessionTitle("界面优化" + "很长".repeat(40))).length, 48);
});
