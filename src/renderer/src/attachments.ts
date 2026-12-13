import type { PickedAttachment } from "@shared/ipc";

const IMAGE_PREFIX = "\n\n已附加图片：";
const PATH_PREFIX = "\n\n用户附加了以下文件，请使用工具读取其内容：\n";

export function buildPromptWithAttachments(text: string, attachments: PickedAttachment[], skillName?: string) {
  const skillPrefix = skillName ? `/skill:${skillName} ` : "";
  const attachmentContext = attachments.filter((item) => item.text !== undefined).map((item) =>
    `\n\n<attached-file name="${item.name.replace(/["<>]/g, "")}" path="${item.path.replace(/["<>]/g, "")}">\n${item.text}\n</attached-file>`,
  ).join("");
  const imageReferences = attachments.filter((item) => item.image).map((item) => item.name);
  const pathReferences = attachments.filter((item) => item.text === undefined && !item.image)
    .map((item) => `- ${item.name.replace(/[\r\n]/g, " ")}: ${item.path.replace(/[\r\n]/g, " ")}`);
  const prompt = `${skillPrefix}${text}${attachmentContext}${imageReferences.length ? IMAGE_PREFIX + imageReferences.join("、") : ""}${pathReferences.length ? PATH_PREFIX + pathReferences.join("\n") : ""}`;
  return { text: prompt, images: attachments.flatMap((item) => item.image ? [item.image] : []) };
}

/** Pi replays the full prompt in user messages. Unpack only the suffix added above. */
export function presentUserMessage(text: string): { text: string; attachments: string[]; skills?: string[] } {
  const skills: string[] = [];
  const skillBlock = text.match(/^<skill name="([^"]+)" location="[^"]*">\nReferences are relative to [^\n]+\.\n\n[\s\S]*?\n<\/skill>(?:\n\n([\s\S]*))?$/);
  if (skillBlock) {
    skills.push(skillBlock[1]);
    text = skillBlock[2] ?? "";
  }

  const paths: string[] = [];
  const pathStart = text.lastIndexOf(PATH_PREFIX);
  if (pathStart >= 0) {
    const rows = text.slice(pathStart + PATH_PREFIX.length).split("\n");
    if (rows.every((row) => row.startsWith("- ") && row.includes(": "))) {
      for (const row of rows) paths.push(row.slice(2, row.indexOf(": ")));
      text = text.slice(0, pathStart);
    }
  }

  const images: string[] = [];
  const imageStart = text.lastIndexOf(IMAGE_PREFIX);
  if (imageStart >= 0) {
    const names = text.slice(imageStart + IMAGE_PREFIX.length);
    if (!names.includes("\n")) {
      images.push(...names.split("、").filter(Boolean));
      text = text.slice(0, imageStart);
    }
  }

  const files: string[] = [];
  if (text.endsWith("\n</attached-file>")) {
    // File bodies can contain literal closing tags, so use the outer block boundaries.
    const header = /\n\n<attached-file name="([^"]*)" path="[^"]*">\n/g;
    let start: number | undefined;
    for (const match of text.matchAll(header)) {
      start ??= match.index;
      files.push(match[1]);
    }
    if (start !== undefined) text = text.slice(0, start);
  }
  return {
    text,
    attachments: [...files, ...images, ...paths],
    ...(skills.length ? { skills } : {}),
  };
}
