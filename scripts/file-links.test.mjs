import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";

const { outputFiles } = await build({ entryPoints: ["src/shared/file-links.ts"], bundle: true, write: false, format: "esm", platform: "node" });
const { localFilePath, normalizeLocalFileLinks } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

test("local file links decode filenames without truncating encoded separators", () => {
  assert.equal(localFilePath("/Users/example/%E8%BE%85%E9%A3%9F%20%E8%AE%A1%E5%88%92%23v1%3F.html#section"), "/Users/example/辅食 计划#v1?.html");
  assert.equal(localFilePath("../another-workspace/report%20one.md?download=1"), "../another-workspace/report one.md");
  assert.equal(localFilePath("file:///Users/example/%E4%B8%AD%E6%96%87%231%3F.md#heading"), "/Users/example/中文#1?.md");
  assert.equal(localFilePath("file://localhost/tmp/100%25.txt"), "/tmp/100%.txt");
  assert.equal(localFilePath("/tmp/100%.txt"), "/tmp/100%.txt");
});

test("Windows drive and UNC links preserve their complete local location", () => {
  assert.equal(localFilePath("C:/Users/example/Downloads/%E8%AE%A1%E5%88%92.xlsx"), "C:/Users/example/Downloads/计划.xlsx");
  assert.equal(localFilePath(String.raw`D:\work\report%20one.md`), "D:/work/report one.md");
  assert.equal(localFilePath("file:///C:/Users/example/report%231.md"), "C:/Users/example/report#1.md");
  assert.equal(localFilePath("file://server/share/report%20one.md"), "//server/share/report one.md");
  assert.equal(localFilePath(String.raw`\\server\share\report.md`), "//server/share/report.md");
});

test("external URLs, anchors, and executable URI schemes are not local files", () => {
  for (const href of ["", "#heading", "https://example.com/file.md", "mailto:person@example.com", "javascript:alert(1)", "data:text/html,<script>bad</script>", "vbscript:msgbox(1)", "file://[invalid", "java\nscript:alert(1)"]) {
    assert.equal(localFilePath(href), null, href);
  }
});

test("Markdown filtering retains local drive/file links and removes script URLs", () => {
  const seen = [];
  const markdownSchema = { ...defaultSchema, protocols: { ...defaultSchema.protocols, href: [...defaultSchema.protocols.href, "file"] } };
  const markdown = "[drive](C:/Users/example/report%231.md) [drive-backslash](C:%5CUsers%5Cexample%5Creport.md) [file](file:///tmp/report%3F.md) [unc](file://server/share/a.md) [unc-backslash](%5C%5Cserver%5Cshare%5Ca.md) [web](https://example.com) [anchor](#part) [bad](javascript:alert) [data](data:text/html,bad)";
  renderToStaticMarkup(React.createElement(ReactMarkdown, {
    rehypePlugins: [normalizeLocalFileLinks, [rehypeSanitize, markdownSchema]],
    urlTransform: (value, key) => key === "href" && localFilePath(value) !== null ? value : defaultUrlTransform(value),
    components: { a: ({ href, children }) => { seen.push({ text: children, href }); return React.createElement("a", { href }, children); } },
  }, markdown));
  const links = Object.fromEntries(seen.map(({ text, href }) => [text, href]));
  assert.equal(localFilePath(links.drive), "C:/Users/example/report#1.md");
  assert.equal(localFilePath(links["drive-backslash"]), "C:/Users/example/report.md");
  assert.equal(localFilePath(links.file), "/tmp/report?.md");
  assert.equal(localFilePath(links.unc), "//server/share/a.md");
  assert.equal(localFilePath(links["unc-backslash"]), "//server/share/a.md");
  assert.equal(links.web, "https://example.com");
  assert.equal(links.anchor, "#part");
  assert.ok(!links.bad);
  assert.ok(!links.data);
});
