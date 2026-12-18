/** Resolve only local file links; remote URLs and anchors keep their normal behavior. */
export function localFilePath(href: string): string | null {
  if (!href || href.startsWith("#") || /[\u0000-\u001f\u007f]/.test(href)) return null;
  if (/^file:/i.test(href)) {
    try {
      const url = new URL(href);
      if (url.protocol !== "file:" || url.username || url.password) return null;
      let filePath = decodePath(url.pathname);
      if (url.hostname && url.hostname !== "localhost") filePath = `//${url.hostname}${filePath}`;
      else if (/^\/[a-z]:\//i.test(filePath)) filePath = filePath.slice(1);
      return filePath || null;
    } catch { return null; }
  }
  // Strip URL suffixes before decoding so encoded # and ? remain filename characters.
  const rawPath = href.split(/[?#]/, 1)[0];
  const filePath = decodePath(rawPath);
  // Markdown percent-encodes backslashes before urlTransform sees the URI.
  if (/^[a-z]:[\\/]/i.test(filePath)) return filePath.replace(/\\/g, "/");
  if (/^\\\\[^\\]/.test(filePath)) return filePath.replace(/\\/g, "/");
  // A drive letter is a path, while javascript:, data:, and other schemes are not.
  if (/^[a-z][a-z\d+.-]*:/i.test(rawPath)) return null;
  return filePath || null;
}

function decodePath(value: string): string {
  try { return decodeURIComponent(value); }
  catch { return value; }
}

type LinkNode = {
  tagName?: string;
  properties?: { href?: unknown };
  children?: LinkNode[];
};

/** Normalize drive paths before sanitizing; do not allow arbitrary URI schemes. */
export function normalizeLocalFileLinks() {
  return (tree: LinkNode): void => {
    const visit = (node: LinkNode): void => {
      const href = node.properties?.href;
      if (node.tagName === "a" && typeof href === "string") {
        const filePath = localFilePath(href);
        if (filePath && /^[a-z]:\//i.test(filePath)) {
          node.properties!.href = encodeFileUrl(filePath);
        } else if (filePath?.startsWith("//") && /^(?:%5c|\\\\)/i.test(href)) {
          const [host, ...parts] = filePath.slice(2).split("/");
          if (host) node.properties!.href = `file://${host}/${encodeUriPath(parts.join("/"))}`;
        }
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

function encodeFileUrl(filePath: string): string {
  return `file:///${encodeUriPath(filePath)}`;
}

function encodeUriPath(value: string): string {
  return encodeURI(value).replace(/#/g, "%23").replace(/\?/g, "%3F");
}
