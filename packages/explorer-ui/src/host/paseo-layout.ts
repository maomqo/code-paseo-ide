import { openPaseoExplorerToggle, probePaseoMount } from "../adapters/paseo-desktop";
import { PASEO_HEADER_HEIGHT } from "../adapters/codex-layout-version";
import { paseoPalette } from "../components/styles/paseo-palette";
import { paseoTheme } from "./appearance/theme-probe";

const marks = ["row", "grid", "conversation", "conversation-header", "tabs-header", "navigation", "title-slot", "titlebar"] as const;
let marked = new Map<string, HTMLElement>();
let observedToggle: HTMLElement | undefined;
let lastToggle = 0;
let activeConversationScroll: { scroller: HTMLElement; scrollbar: HTMLElement; dispose(): void } | undefined;

const css = `
[data-code-paseo-shell] {
  ${paseoPalette("light")}
  --code-paseo-topbar-height: ${PASEO_HEADER_HEIGHT}px;
  --code-paseo-sidebar: var(--colors-surface-sidebar, var(--code-paseo-sidebar-fallback, #f4f4f5));
}
[data-code-paseo-shell="dark"] { ${paseoPalette("dark")} }
[data-code-paseo-row] {
  display: flex !important;
  flex-direction: row !important;
  align-items: stretch !important;
  box-sizing: border-box;
  padding: 0 8px 8px 4px !important;
  gap: 0 !important;
  min-width: 0;
  background: var(--code-paseo-sidebar) !important;
  border-radius: 0 !important;
}
[data-code-paseo-conversation] {
  box-sizing: border-box;
  background: var(--cle-paper) !important;
  border: 1px solid var(--cle-rule-strong) !important;
  border-radius: 10px !important;
  overflow: hidden !important;
  box-shadow: var(--cle-panel-shadow) !important;
}
[data-code-paseo-conversation] [data-testid="agent-chat-scroll"] { background-color: var(--cle-paper) !important; }
[data-testid="workspace-overlay-scrollbar"][data-code-paseo-scroll-active] {
  opacity: 0 !important;
  transition: opacity 180ms ease !important;
}
[data-testid="workspace-overlay-scrollbar"][data-code-paseo-scroll-active="true"] { opacity: 1 !important; }
@media (prefers-reduced-motion: reduce) {
  [data-testid="workspace-overlay-scrollbar"][data-code-paseo-scroll-active] { transition: none !important; }
}
[data-code-paseo-row] > [data-code-paseo-conversation] {
  flex: 1 1 0% !important;
  min-width: 0 !important;
  margin-inline: 0 !important;
}
[data-code-paseo-conversation-header], [data-code-paseo-conversation] [data-testid="workspace-tabs-row"], [data-code-paseo-titlebar] {
  box-sizing: border-box;
  height: var(--code-paseo-topbar-height) !important;
  min-height: var(--code-paseo-topbar-height) !important;
  background: var(--cle-paper) !important;
  border-bottom: 1px solid var(--cle-rule) !important;
}
[data-code-paseo-titlebar] {
  background: var(--code-paseo-sidebar) !important;
  border-bottom: 0 !important;
}
[data-code-paseo-conversation-header] :is([role="heading"], h1, h2) { font-size: 12.5px; font-weight: 600; }
[data-code-paseo-title-slot]:is([data-testid="workspace-header-title"]), [data-code-paseo-title-slot] [data-testid="workspace-header-title"] {
  min-width: 0; overflow: hidden; text-overflow: ellipsis;
}
[data-code-paseo-navigation] {
  background-color: var(--code-paseo-sidebar) !important;
}
[data-code-paseo-shell="dark"] { --code-paseo-sidebar-fallback: #141716; }
[data-code-paseo-row] > code-paseo-explorer { order: -2; }
[data-code-paseo-row] > code-paseo-main-preview { order: -1; }
code-paseo-explorer, code-paseo-main-preview {
  -webkit-app-region: no-drag !important;
  app-region: no-drag !important;
}
code-paseo-main-preview[hidden], code-paseo-explorer[data-paseo-suppressed="true"] { display: none !important; }
code-paseo-explorer[data-placement="inline"] {
  flex: 0 0 auto;
  width: var(--code-paseo-inline-tree-width, 256px);
  min-width: 0;
  border: 0;
  background: transparent;
  box-sizing: border-box;
  padding-inline-end: 10px;
}
code-paseo-explorer[data-placement="inline"][data-collapsed="true"] {
  flex: 0 0 24px !important;
  width: 24px !important;
  min-width: 24px !important;
  padding: 0 4px 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
code-paseo-main-preview[data-editor-column] {
  --code-paseo-editor-limit: max(280px, calc(100% - var(--code-paseo-inline-tree-width, 0px) - 300px));
  flex: 0 0 min(clamp(280px, var(--code-paseo-editor-width, calc(100% - var(--code-paseo-inline-tree-width, 0px) - 390px)), 72%), var(--code-paseo-editor-limit));
}
[data-code-paseo-row]:has(> code-paseo-explorer:not([data-collapsed="true"], [data-paseo-suppressed="true"])) {
  --code-paseo-inline-tree-width: clamp(200px, var(--code-paseo-tree-width, 256px), min(420px, var(--code-paseo-tree-limit, 420px)));
}
[data-code-paseo-row]:has(> code-paseo-explorer[data-collapsed="true"]:not([data-paseo-suppressed="true"])) {
  --code-paseo-inline-tree-width: 24px;
}
[data-code-paseo-row][data-code-paseo-grid] {
  display: grid !important;
  grid-template-columns: var(--code-paseo-inline-tree-width, 0px) var(--code-paseo-grid-editor-track, 0px) minmax(0, 1fr);
  grid-template-rows: var(--code-paseo-topbar-height) minmax(0, 1fr);
  min-height: 0;
}
[data-code-paseo-grid]:has(> [data-code-paseo-tabs-header]) {
  grid-template-rows: var(--code-paseo-topbar-height) var(--code-paseo-topbar-height) minmax(0, 1fr);
}
[data-code-paseo-grid]:has(> code-paseo-main-preview:not([hidden], [data-home-suspended])) {
  --code-paseo-grid-editor-track: min(
    clamp(280px, var(--code-paseo-grid-editor-width, calc(100% - var(--code-paseo-inline-tree-width, 0px) - 390px)), 72%),
    max(280px, calc(100% - var(--code-paseo-inline-tree-width, 0px) - 300px))
  );
}
[data-code-paseo-grid] > [data-code-paseo-titlebar] {
  grid-area: 1 / 1 / 2 / -1;
  width: auto !important;
  margin-inline: -4px -8px !important;
}
[data-code-paseo-grid] > code-paseo-explorer[data-placement="inline"] { grid-area: 2 / 1 / -1 / 2; }
[data-code-paseo-grid] > code-paseo-main-preview[data-editor-column] { grid-area: 2 / 2 / -1 / 3; min-width: 0; }
[data-code-paseo-grid] > [data-code-paseo-conversation] {
  grid-area: 2 / 3 / -1 / 4;
  min-height: 0 !important;
}
[data-code-paseo-grid] > [data-code-paseo-tabs-header] {
  grid-area: 2 / 3 / 3 / 4;
  box-sizing: border-box;
  min-width: 0 !important;
  min-height: 0 !important;
  background: var(--cle-paper) !important;
  border: 1px solid var(--cle-rule-strong) !important;
  border-bottom-color: var(--cle-rule) !important;
  border-radius: 10px 10px 0 0 !important;
  overflow: hidden !important;
}
[data-code-paseo-tabs-header] [data-testid="workspace-tabs-row"] {
  box-sizing: border-box;
  height: var(--code-paseo-topbar-height) !important;
  min-height: var(--code-paseo-topbar-height) !important;
  margin-block-start: -1px !important;
  background: var(--cle-paper) !important;
  border-bottom: 0 !important;
}
[data-code-paseo-grid]:has(> [data-code-paseo-tabs-header]) > [data-code-paseo-conversation] {
  grid-row: 3 / -1;
  border-top: 0 !important;
  border-radius: 0 0 10px 10px !important;
}
code-paseo-explorer[data-placement="drawer"] {
  inset: var(--code-paseo-topbar-height) auto 0 var(--code-paseo-left, 0px);
  height: auto;
  max-width: calc(100vw - var(--code-paseo-left, 0px));
  background: var(--cle-paper);
  box-shadow: var(--cle-shadow-lg);
  filter: none;
}
code-paseo-main-preview[data-paseo-drawer] {
  position: fixed;
  inset: var(--code-paseo-topbar-height) 0 0 auto;
  width: min(100vw, max(280px, 72vw));
  height: auto;
  z-index: 2147482998;
  box-shadow: var(--cle-shadow-lg);
}
code-paseo-main-preview[data-paseo-drawer]::part(editor-divider) { display: none; }
[data-code-paseo-shell]:has(code-paseo-explorer[data-resizing], code-paseo-main-preview[data-resizing]) {
  user-select: none;
  cursor: col-resize;
}
[data-code-paseo-file-reference], [data-code-paseo-file-reference] :is(code, span) { color: var(--cle-signal-text) !important; }
`;

function mark(name: typeof marks[number], element: HTMLElement | undefined): void {
  const old = marked.get(name);
  if (old === element) return;
  old?.removeAttribute(`data-code-paseo-${name}`);
  if (element) {
    element.setAttribute(`data-code-paseo-${name}`, "");
    marked.set(name, element);
  } else {
    marked.delete(name);
  }
}

export function syncPaseoGridEditorWidth(row: HTMLElement | null): void {
  if (!row?.hasAttribute("data-code-paseo-grid")) return;
  // The divider owns the width on the editor. Grid percentages must resolve
  // against the workspace content box, so mirror the preference onto the grid.
  const editor = row.querySelector<HTMLElement>(":scope > code-paseo-main-preview");
  const width = editor?.style.getPropertyValue("--code-paseo-editor-width") ?? "";
  if (row.style.getPropertyValue("--code-paseo-grid-editor-width") !== width) {
    row.style.setProperty("--code-paseo-grid-editor-width", width);
  }
}

export function reconcilePaseoLayout(doc: Document, forceDrawer: boolean) {
  const root = doc.documentElement;
  root.dataset.codePaseoShell = paseoTheme(doc);
  if (!doc.querySelector('style[data-code-paseo-shell-layout="v5"]')) {
    doc.querySelector('style[data-code-paseo-shell-layout]')?.remove();
    const style = doc.createElement("style");
    style.dataset.codePaseoShellLayout = "v5";
    style.textContent = css;
    doc.head.append(style);
  }
  const mount = probePaseoMount(doc);
  const workWidth = mount.row?.getBoundingClientRect().width ?? 0;
  const treeInline = !forceDrawer && root.clientWidth >= 960 && workWidth >= 780;
  if (mount.row) {
    const limit = `${Math.max(200, Math.floor(workWidth - 12 - 580))}px`;
    if (mount.row.style.getPropertyValue("--code-paseo-tree-limit") !== limit) mount.row.style.setProperty("--code-paseo-tree-limit", limit);
  }
  // During RNW route transitions the previous conversation can disappear
  // temporarily. Keep overlays usable and retry when the new page commits.
  const grid = treeInline ? mount.workspaceGrid : undefined;
  mark("row", mount.workspaceGrid ? grid : mount.row);
  mark("grid", grid);
  mark("conversation", mount.conversation);
  mark("conversation-header", mount.conversationHeader);
  mark("tabs-header", grid ? mount.tabsHeader : undefined);
  mark("navigation", mount.navigation);
  mark("title-slot", mount.titleGroup);
  mark("titlebar", mount.titlebar);
  reconcileConversationScrollbar(mount.conversation);
  const left = `${Math.round(mount.left)}px`;
  if (root.style.getPropertyValue("--code-paseo-left") !== left) root.style.setProperty("--code-paseo-left", left);
  return { ...mount, treeInline };
}

export function disposePaseoConversationScrollbar(): void {
  activeConversationScroll?.dispose();
  activeConversationScroll = undefined;
}

function reconcileConversationScrollbar(conversation: HTMLElement | undefined): void {
  const scroller = conversation?.querySelector<HTMLElement>('[data-testid="agent-chat-scroll"]');
  const scrollbar = conversation?.querySelector<HTMLElement>('[data-testid="workspace-overlay-scrollbar"]');
  if (activeConversationScroll?.scroller === scroller && activeConversationScroll?.scrollbar === scrollbar) return;
  disposePaseoConversationScrollbar();
  if (!scroller || !scrollbar) return;

  const win = scrollbar.ownerDocument.defaultView!;
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let hovered = scrollbar.matches(':hover');
  let pointer: number | undefined;
  let timer = 0;
  scrollbar.dataset.codePaseoScrollActive = String(hovered);
  const reveal = () => {
    win.clearTimeout(timer);
    scrollbar.dataset.codePaseoScrollActive = "true";
    if (!hovered && pointer === undefined) {
      timer = win.setTimeout(() => { scrollbar.dataset.codePaseoScrollActive = "false"; }, 900);
    }
  };
  scroller.addEventListener("scroll", reveal, { ...options, passive: true });
  scrollbar.addEventListener("pointerenter", () => { hovered = true; reveal(); }, options);
  scrollbar.addEventListener("pointerleave", () => { hovered = false; reveal(); }, options);
  scrollbar.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    pointer = event.pointerId;
    reveal();
  }, options);
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = undefined;
    hovered = scrollbar.matches(':hover');
    reveal();
  };
  win.addEventListener("pointerup", release, { ...options, capture: true });
  win.addEventListener("pointercancel", release, { ...options, capture: true });
  scrollbar.addEventListener("lostpointercapture", release, options);
  win.addEventListener("blur", () => { hovered = false; pointer = undefined; reveal(); }, options);
  activeConversationScroll = {
    scroller,
    scrollbar,
    dispose() {
      lifetime.abort();
      win.clearTimeout(timer);
      delete scrollbar.dataset.codePaseoScrollActive;
    },
  };
}

export function reconcilePaseoDrawer(doc: Document, collapse: boolean): void {
  const toggle = collapse ? openPaseoExplorerToggle(doc) : undefined;
  if (!toggle) {
    observedToggle = undefined;
    return;
  }
  const now = performance.now();
  if (toggle === observedToggle && now - lastToggle < 700) return;
  observedToggle = toggle;
  lastToggle = now;
  toggle.click();
}
