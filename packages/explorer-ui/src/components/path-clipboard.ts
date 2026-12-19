export async function copyFilePath(document: Document, path: string): Promise<boolean> {
  try {
    const clipboard = document.defaultView?.navigator.clipboard;
    if (clipboard) {
      await clipboard.writeText(path);
      return true;
    }
  } catch { /* The host may only allow the selection-based clipboard API. */ }
  const focused = document.activeElement;
  let active = focused;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const input = document.createElement('textarea');
  input.value = path;
  input.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  document.body.append(input);
  try {
    input.select();
    return document.execCommand('copy');
  } catch { return false; }
  finally {
    input.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  }
}
