import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
const { outputFiles } = await build({ entryPoints: ["src/renderer/src/attachments.ts"], bundle: true, write: false, format: "esm", platform: "node" });
const { buildPromptWithAttachments, presentUserMessage } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

test("selected Skill expands from the command prefix and keeps the user's prompt", () => {
  const result = buildPromptWithAttachments("Review this change", [], "code-review");
  assert.equal(result.text, "/skill:code-review Review this change");
  assert.deepEqual(result.images, []);
});

test("text attachments and non-text file paths reach the model", () => {
  const result = buildPromptWithAttachments("Summarize these files", [
    { name: "notes.txt", path: "/tmp/notes.txt", text: "Important notes" },
    { name: "report.pdf", path: "/tmp/report.pdf" },
  ]);
  assert.match(result.text, /<attached-file name="notes\.txt" path="\/tmp\/notes\.txt">\nImportant notes/);
  assert.match(result.text, /report\.pdf: \/tmp\/report\.pdf/);
  assert.deepEqual(result.images, []);
});

test("image attachments are sent as image content and named in prompt context", () => {
  const image = { type: "image", data: "YWJj", mimeType: "image/png" };
  const result = buildPromptWithAttachments("Describe this", [{ name: "picture.png", path: "/tmp/picture.png", image }]);
  assert.match(result.text, /已附加图片：picture\.png/);
  assert.deepEqual(result.images, [image]);
});

test("HTML source reaches the model but is omitted when the prompt is replayed", () => {
  const question = "帮我看看这个页面\n\n为什么按钮点不动？";
  const source = "<!doctype html>\n<main>\n</attached-file>\n<button>点我</button></main>";
  const prompt = buildPromptWithAttachments(question, [
    { name: "测试 页.html", path: "/tmp/测试 页.html", text: source },
  ]);
  assert.ok(prompt.text.includes(source));
  assert.deepEqual(presentUserMessage(prompt.text), { text: question, attachments: [{ name: "测试 页.html", path: "/tmp/测试 页.html" }] });
});

test("mixed file, image and path attachments keep individual names on replay", () => {
  const prompt = buildPromptWithAttachments("比较一下", [
    { name: "index.html", path: "/a/index.html", text: "<html></html>" },
    { name: "index.html", path: "/b/index.html", text: "" },
    { name: "图.png", path: "/tmp/图.png", image: { type: "image", data: "YWJj", mimeType: "image/png" } },
    { name: "报告.pdf", path: "/tmp/报告.pdf" },
  ]);
  assert.deepEqual(presentUserMessage(prompt.text), {
    text: "比较一下", attachments: [
      { name: "index.html", path: "/a/index.html" }, { name: "index.html", path: "/b/index.html" },
      { name: "图.png", path: "/tmp/图.png" }, { name: "报告.pdf", path: "/tmp/报告.pdf" },
    ],
  });
});

test("manually pasted markup and quoted attachment examples remain visible", () => {
  const text = '解释一下\n\n<attached-file name="test.html" path="/test.html">\n<div>text</div>\n</attached-file>\n这段代码';
  assert.deepEqual(presentUserMessage(text), { text, attachments: [] });
});

test("expanded Skill instructions stay hidden while the user's request and Skill name remain", () => {
  const expanded = '<skill name="code-review" location="/skills/code-review/SKILL.md">\nReferences are relative to /skills/code-review.\n\n# Code review\nCheck every changed line and report findings.\n</skill>\n\nReview this change';
  assert.deepEqual(presentUserMessage(expanded), {
    text: "Review this change", attachments: [], skills: ["code-review"],
  });
});

test("selected Skill and HTML attachment display names without their payloads", () => {
  const expanded = '<skill name="code-review" location="/skills/code-review/SKILL.md">\nReferences are relative to /skills/code-review.\n\nInstructions\n</skill>\n\nReview this file\n\n<attached-file name="index.html" path="/workspace/index.html">\n<html>secret source</html>\n</attached-file>';
  assert.deepEqual(presentUserMessage(expanded), {
    text: "Review this file", attachments: [{ name: "index.html", path: "/workspace/index.html" }], skills: ["code-review"],
  });
});


test("new images retain their exact file path after replay without duplicate chips", () => {
  const prompt = buildPromptWithAttachments("看看图片", [{ name: "图、片.png", path: "/Users/me/Downloads/图、片.png", image: { type: "image", data: "YWJj", mimeType: "image/png" } }]);
  assert.deepEqual(presentUserMessage(prompt.text), { text: "看看图片", attachments: [{ name: "图、片.png", path: "/Users/me/Downloads/图、片.png" }] });
});

test("attachment paths preserve quotes, ampersands, Chinese and percent characters", () => {
  const attachment = { name: '辅食 & "计划".html', path: '/Users/me/Downloads/辅食 & "计划" 100%.html', text: "<main>menu</main>" };
  const prompt = buildPromptWithAttachments("总结", [attachment]);
  assert.deepEqual(presentUserMessage(prompt.text), { text: "总结", attachments: [{ name: attachment.name, path: attachment.path }] });
});

test("binary file references support colon names and Windows or UNC paths", () => {
  for (const path of ["C:\\Users\\me\\报告.pdf", "\\\\server\\share\\报告.pdf"]) {
    const prompt = buildPromptWithAttachments("总结", [{ name: "报告: 草案.pdf", path }]);
    assert.deepEqual(presentUserMessage(prompt.text).attachments, [{ name: "报告: 草案.pdf", path }]);
  }
});
