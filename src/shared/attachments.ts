import type { AttachmentReference, PickedAttachment } from "./ipc";

const IMAGE_PREFIX = "\n\n已附加图片：";
const PATH_PREFIX = "\n\n用户附加了以下文件，请使用工具读取其内容：\n";

function escapeAttribute(value: string): string {
  return value.replace(/[&"<>]/g, (character) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[character]!);
}

function unescapeAttribute(value: string): string {
  return value.replace(/&(amp|quot|lt|gt);/g, (_match, entity: string) => ({ amp: "&", quot: '"', lt: "<", gt: ">" })[entity]!);
}

export function buildPromptWithAttachments(text: string, attachments: PickedAttachment[], skillName?: string) {
  const skillPrefix = skillName ? `/skill:${skillName} ` : "";
  const attachmentContext = attachments.filter((item) => item.text !== undefined).map((item) =>
    `\n\n<attached-file name="${escapeAttribute(item.name)}" path="${escapeAttribute(item.path)}">\n${item.text}\n</attached-file>`,
  ).join("");
  const imageReferences = attachments.filter((item) => item.image).map((item) => item.name.replace(/[\r\n]/g, " "));
  // Keep image paths in the existing file-reference suffix so they survive session replay.
  const pathReferences = attachments.filter((item) => item.text === undefined)
    .map((item) => `- ${item.name.replace(/[\r\n]/g, " ")}: ${item.path.replace(/[\r\n]/g, " ")}`);
  const prompt = `${skillPrefix}${text}${attachmentContext}${imageReferences.length ? IMAGE_PREFIX + imageReferences.join("、") : ""}${pathReferences.length ? PATH_PREFIX + pathReferences.join("\n") : ""}`;
  return { text: prompt, images: attachments.flatMap((item) => item.image ? [item.image] : []) };
}

/** Replace the visible prompt while keeping hidden skill and attachment context from history. */
export function replacePresentedUserMessageText(original: string, replacement: string): string {
  const skillBlock = original.match(/^(<skill name="([^"]+)" location="[^"]*">\nReferences are relative to [^\n]+\.\n\n[\s\S]*?\n<\/skill>)(?:\n\n([\s\S]*))?$/);
  const skillPrefix = skillBlock ? `${skillBlock[1]}\n\n` : "";
  const promptWithAttachments = skillBlock ? skillBlock[3] ?? "" : original;
  const visibleText = presentUserMessage(promptWithAttachments).text;
  if (!promptWithAttachments.startsWith(visibleText)) throw new Error("无法安全编辑这条消息");
  return `${skillPrefix}${replacement}${promptWithAttachments.slice(visibleText.length)}`;
}

/** Unpack only the attachment suffix added by the app, also for Pi Skill expansion. */
export function presentUserMessage(text: string): { text: string; attachments: AttachmentReference[]; skills?: string[] } {
  const skills: string[] = [];
  const skillBlock = text.match(/^<skill name="([^"]+)" location="[^"]*">\nReferences are relative to [^\n]+\.\n\n[\s\S]*?\n<\/skill>(?:\n\n([\s\S]*))?$/);
  if (skillBlock) {
    skills.push(skillBlock[1]);
    text = skillBlock[2] ?? "";
  }

  const paths: AttachmentReference[] = [];
  const pathStart = text.lastIndexOf(PATH_PREFIX);
  if (pathStart >= 0) {
    const rows = text.slice(pathStart + PATH_PREFIX.length).split("\n");
    const matches = rows.map((row) => row.match(/^- ([\s\S]*?): ((?:\/|[a-zA-Z]:[\\/]|\\\\)[\s\S]*)$/));
    if (matches.length && matches.every(Boolean)) {
      for (const match of matches) paths.push({ name: match![1], path: match![2] });
      text = text.slice(0, pathStart);
    }
  }

  const images: AttachmentReference[] = [];
  const imageStart = text.lastIndexOf(IMAGE_PREFIX);
  if (imageStart >= 0) {
    const names = text.slice(imageStart + IMAGE_PREFIX.length);
    if (!names.includes("\n")) {
      const imagePaths = paths.filter((reference) => /\.(?:png|jpe?g|webp|gif)$/i.test(reference.name));
      if (imagePaths.length && imagePaths.map((reference) => reference.name).join("、") === names) {
        for (const image of imagePaths) {
          const index = paths.indexOf(image);
          if (index >= 0) images.push(paths.splice(index, 1)[0]);
        }
        text = text.slice(0, imageStart);
      }
    }
  }

  const files: AttachmentReference[] = [];
  if (text.endsWith("\n</attached-file>")) {
    // File bodies can contain literal closing tags, so use the outer block boundaries.
    const header = /\n\n<attached-file name="([^"]*)" path="([^"]*)">\n/g;
    let start: number | undefined;
    for (const match of text.matchAll(header)) {
      start ??= match.index;
      files.push({ name: unescapeAttribute(match[1]), path: unescapeAttribute(match[2]) });
    }
    if (start !== undefined) text = text.slice(0, start);
  }
  return {
    text,
    attachments: [...files, ...images, ...paths],
    ...(skills.length ? { skills } : {}),
  };
}
