export function conversationFileLink(target: Element, root: HTMLElement, workspace?: string): { path: string; line?: number } | undefined {
  const reference = target.closest('[data-file-reference][data-markdown-copy-text]');
  if (!reference || !root.contains(reference) || reference.closest('[aria-disabled="true"],[data-disabled]')) return;
  let path = reference.getAttribute('data-markdown-copy-text')?.trim() ?? '';
  if (path.length > 32000) return;
  const location = path.match(/(?::(\d+)(?::\d+)?(?:-\d+(?::\d+)?)?|#L(\d+)(?:-L?\d+)?)$/i);
  const line = Number(location?.[1] ?? location?.[2]);
  if (location) path = path.slice(0, location.index);
  if (/^file:\/\/\/[a-z]:\//i.test(path)) {
    try { path = decodeURIComponent(new URL(path).pathname).slice(1); }
    catch { return; }
  }
  path = path.replace(/^\/(?=[a-z]:\/)/i, '').replaceAll('/', '\\');
  const absolute = /^[a-z]:\\/i.test(path);
  if (!absolute) {
    if (!workspace || !/^[a-z]:[\\/]/i.test(workspace) || /^[\\~]/.test(path)) return;
    if (path.split('\\').includes('..')) return;
    path = workspace.replaceAll('/', '\\').replace(/\\+$/, '') + '\\' + path;
  }
  if (/[<>:"|?*\u0000-\u001f]/u.test(path.slice(2)) || path.endsWith('\\')) return;
  const parts: string[] = [];
  for (const segment of path.slice(3).split('\\')) {
    if (segment === '..') parts.pop();
    else if (segment && segment !== '.') parts.push(segment);
  }
  if (!parts.length) return;
  return { path: path.slice(0, 2).toUpperCase() + '\\' + parts.join('\\'),
    ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}) };
}

export const PASEO_FILE_LINK_SELECTOR = 'a[href], [role="link"], [data-file-reference]';

function paseoFileReference(target: Element, surface: HTMLElement): HTMLElement | undefined {
  const reference = target.closest<HTMLElement>(PASEO_FILE_LINK_SELECTOR);
  return reference && surface.contains(reference) &&
    reference.closest('[data-testid="assistant-message"], [data-testid="agent-chat-scroll"]') &&
    !reference.closest('[aria-disabled="true"], [data-disabled]') ? reference : undefined;
}

export function paseoConversationFileLink(target: Element, surface: HTMLElement, rootPath?: string):
  { relativePath?: string; diskPath?: string; name: string; line?: number } | undefined {
  const reference = paseoFileReference(target, surface);
  if (!reference) return;
  let path = (reference.getAttribute("data-file-path") || reference.getAttribute("data-markdown-copy-text") ||
    reference.getAttribute("href") || reference.textContent || "").trim();
  if (path.length > 32000 || /^(?!file:|[a-z]:[\\/])[a-z][a-z\d+.-]*:/i.test(path) && !/:[0-9]+(?::[0-9]+)?$/.test(path)) return;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(path) && !/^file:\/\/\//i.test(path)) return;
  try { path = decodeURIComponent(path); } catch { return; }
  const location = path.match(/(?:#L(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?(?:-\d+(?::\d+)?)?)$/i);
  const line = Number(location?.[1] ?? location?.[2]);
  if (location) path = path.slice(0, location.index);
  path = path.replace(/^file:\/\//i, "").replaceAll("\\", "/").replace(/^\/(?=[a-z]:\/)/i, "");
  if (!path || path.startsWith("//") || path.endsWith("/") || /[<>"|?*#\u0000-\u001f]/u.test(path) ||
      (!/[./]/.test(path) && !location)) return;
  const absolute = /^(?:[a-z]:)?\//i.test(path);
  const segments = path.split("/").filter(part => part && part !== ".");
  if (segments.includes("..") || segments.some((part, index) => part.includes(":") && !(index === 0 && /^[a-z]:$/i.test(part)))) return;
  const normalized = (path.startsWith("/") ? "/" : "") + segments.join("/");
  const root = rootPath?.replaceAll("\\", "/").replace(/\/+$/, "");
  const within = root && (root.match(/^[a-z]:/i)
    ? normalized.toLowerCase().startsWith(root.toLowerCase() + "/")
    : normalized.startsWith(root + "/"));
  const relativePath = absolute ? (within ? normalized.slice(root!.length + 1) : undefined) : normalized;
  const diskPath = /^[a-z]:\//i.test(normalized) ? normalized.replaceAll("/", "\\") : undefined;
  const name = segments.at(-1);
  if (!name || (!relativePath && !diskPath)) return;
  return { name, ...(relativePath && { relativePath }), ...(diskPath && { diskPath }),
    ...(Number.isSafeInteger(line) && line > 0 && { line }) };
}
