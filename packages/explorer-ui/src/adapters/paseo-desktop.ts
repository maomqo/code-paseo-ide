import type { RendererAdapter, WorkspaceDestination } from "./contract";

const TITLE = '[data-testid="workspace-header-title"]';
const INPUT = '[data-testid="message-input-root"]';
const TRANSCRIPT = '[data-testid="agent-chat-scroll"]';
const EXPLORER_TOGGLE = '[data-testid="workspace-explorer-toggle"]';
const EXPLORER_DRAWER = '[data-testid="files-pane-header"], [data-testid="file-explorer-tree-scroll"], [data-testid="changes-header"]';

export function isPaseoDesktop(view: Window = window): boolean {
  return view === view.top &&
    (Boolean((view as Window & { paseoDesktop?: unknown }).paseoDesktop) || view.location?.protocol === "paseo:");
}

export function paseoDestination(pathname: string = window.location.pathname): WorkspaceDestination | null {
  const route = /^\/h\/([^/]+)\/(workspace|agent)\/([^/]+)(?:\/|$)/.exec(pathname);
  if (!route) return null;
  try {
    const serverId = decodeURIComponent(route[1]!);
    const id = decodeURIComponent(route[3]!);
    if (![serverId, id].every(value => /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,511}$/.test(value))) return null;
    return { serverId, kind: route[2] as WorkspaceDestination["kind"], id };
  } catch {
    return null;
  }
}

export function paseoDestinationKey(route: WorkspaceDestination): string {
  return `/h/${encodeURIComponent(route.serverId)}/${route.kind}/${encodeURIComponent(route.id)}`;
}

export const paseoDesktopAdapter: RendererAdapter = {
  id: "paseo-desktop",
  supportsVersion: version => /^v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version),
  qualifiesRenderer: (root = document) => {
    const view = (root instanceof Document ? root : root.ownerDocument)?.defaultView;
    return !!view && isPaseoDesktop(view);
  },
  activeThreadId: (root = document) => {
    const view = (root instanceof Document ? root : root.ownerDocument)?.defaultView;
    const route = view && paseoDestination(view.location.pathname);
    return route ? paseoDestinationKey(route) : null;
  },
};

function visible(element: HTMLElement): boolean {
  const bounds = element.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 &&
    bounds.right > 0 && bounds.bottom > 0 && bounds.left < element.ownerDocument.documentElement.clientWidth &&
    element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !element.closest('[aria-hidden="true"], [inert]');
}

function firstVisible(root: ParentNode, selector: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).find(visible);
}

function ancestors(element?: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (let node = element; node && node !== node.ownerDocument.body; node = node.parentElement ?? undefined) {
    result.push(node);
  }
  return result;
}

export interface PaseoMount {
  row?: HTMLElement;
  workspaceGrid?: HTMLElement;
  tabsHeader?: HTMLElement;
  conversation?: HTMLElement;
  conversationHeader?: HTMLElement;
  navigation?: HTMLElement;
  titleGroup?: HTMLElement;
  titlebar?: HTMLElement;
  left: number;
  top: number;
}

export function probePaseoMount(doc: Document): PaseoMount {
  const input = firstVisible(doc, INPUT);
  const transcript = firstVisible(doc, TRANSCRIPT);
  const chat = input ?? transcript;
  const workspace = chat?.closest<HTMLElement>('[data-testid="workspace-pane-main"]');
  const composerHeader = workspace && firstVisible(workspace, ':scope > [data-testid="composer-dock-header"]');
  const conversationBody = workspace && ancestors(chat).find(node => node.parentElement === workspace);
  const tabsSelector = '[data-testid="workspace-tabs-row"]';
  // A returning tabs wrapper can briefly occupy a zero-width implicit cell
  // before reconciliation places it in the conversation column.
  const tabsRow = workspace
    ? Array.from(workspace.querySelectorAll<HTMLElement>(tabsSelector)).find(node =>
      !node.closest('[hidden], [aria-hidden="true"], [inert]') &&
      node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
    : firstVisible(doc, tabsSelector);
  const tabsHeader = workspace && ancestors(tabsRow).find(node => node.parentElement === workspace);
  const title = (composerHeader && firstVisible(composerHeader, TITLE)) ?? firstVisible(doc, TITLE);
  const dragRegion = firstVisible(doc, "[data-window-drag-region]");
  const sidebarHandle = firstVisible(doc, '[data-testid="left-sidebar-resize-handle"]');
  const navigation = ancestors(sidebarHandle).slice(1).find(node => {
    const rect = node.getBoundingClientRect();
    return rect.left <= 4 && rect.width >= 140 && rect.width <= 480 && rect.height >= 180;
  }) ?? Array.from(doc.querySelectorAll<HTMLElement>('nav, aside, [role="navigation"], [role="complementary"]'))
    .find(node => {
      const rect = node.getBoundingClientRect();
      return rect.left <= 4 && rect.width >= 140 && rect.width <= 480 && rect.height >= 180 && visible(node);
    });
  const left = navigation?.getBoundingClientRect().right ?? 0;
  const titlebar = composerHeader ?? (dragRegion && ancestors(dragRegion).slice(1).find(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.height >= 30 && bounds.height <= 40 && bounds.top < 8;
  }));
  const top = Math.max(0, Math.min(36, titlebar?.getBoundingClientRect().top ?? 0));
  const titleGroup = ancestors(title).find(node => {
    const parent = node.parentElement;
    if (!parent) return false;
    const rect = parent.getBoundingClientRect();
    const style = getComputedStyle(parent);
    return rect.height >= 28 && rect.height <= 40 && rect.top <= top + 6 &&
      style.display === "flex" && style.flexDirection === "row" && rect.left >= left - 2 &&
      node.getBoundingClientRect().left < left + 200;
  });
  if (workspace && composerHeader && conversationBody && conversationBody !== composerHeader &&
      (!tabsRow || (tabsHeader && tabsHeader !== composerHeader && tabsHeader !== conversationBody))) {
    return {
      row: workspace,
      workspaceGrid: workspace,
      conversation: conversationBody,
      ...(tabsHeader && { tabsHeader }),
      ...(navigation && { navigation }),
      ...(titleGroup && { titleGroup }),
      titlebar: composerHeader,
      left,
      top,
    };
  }

  // Use the transcript and composer together so a nested input wrapper, split
  // terminal, or open native explorer cannot be mistaken for the conversation.
  const candidates = ancestors(input ?? transcript).filter(node => {
    const bounds = node.getBoundingClientRect();
    return (!transcript || node.contains(transcript)) && !node.contains(navigation ?? null) &&
      bounds.left >= left - 3 && bounds.width >= 280 && bounds.height >= 180 && bounds.top >= top + 28 &&
      !node.contains(titleGroup ?? null);
  });
  const fullPane = tabsRow && candidates.find(node => node.contains(tabsRow));
  const paneCandidates = fullPane ? candidates.slice(candidates.indexOf(fullPane)) : candidates;
  const siblings = (node: HTMLElement) => Array.from(node.parentElement?.children ?? []).filter(sibling =>
    sibling !== node && sibling instanceof HTMLElement && !sibling.hasAttribute("data-code-codex-owned") &&
    visible(sibling) && getComputedStyle(sibling).position !== "absolute");
  const isAlignedMount = (node: HTMLElement) => {
    const parent = node.parentElement;
    if (!parent || parent === doc.body || !visible(parent)) return false;
    const style = getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    const child = node.getBoundingClientRect();
    return style.display === "flex" && bounds.left >= left - 3 && Math.abs(child.top - bounds.top) <= 3 &&
      (style.flexDirection === "row" || !siblings(node).length);
  };
  // Stop at the native row when a right dock or another native pane is beside
  // the conversation. Keep that same boundary when the dock is folded.
  const conversation = (fullPane && paneCandidates.find(node =>
    node.parentElement?.hasAttribute("data-code-paseo-row") && isAlignedMount(node)))
    || (fullPane && paneCandidates.find(node => siblings(node).length > 0 && isAlignedMount(node)))
    || [...paneCandidates].reverse().find(isAlignedMount);
  const surface = conversation ?? candidates.at(-1) ?? (transcript?.parentElement || undefined);
  const heading = tabsRow && surface?.contains(tabsRow) ? tabsRow : surface && Array.from(surface.querySelectorAll<HTMLElement>(
    'header, [role="banner"], [data-testid="workspace-tabs-row"], [data-testid="agent-pane-subtitle"]',
  )).find(node => {
    const box = node.getBoundingClientRect();
    const frame = surface.getBoundingClientRect();
    return visible(node) && Math.abs(box.top - frame.top) <= 6 && box.height >= 24 && box.height <= 56;
  });
  return {
    ...(conversation?.parentElement && { row: conversation.parentElement }),
    ...(surface && { conversation: surface }),
    ...(heading && { conversationHeader: heading }),
    ...(navigation && { navigation }),
    ...(titleGroup && { titleGroup }),
    ...(titlebar && { titlebar }),
    left,
    top,
  };
}

export function openPaseoExplorerToggle(doc: Document): HTMLElement | undefined {
  const toggles = Array.from(doc.querySelectorAll<HTMLElement>(EXPLORER_TOGGLE)).filter(visible);
  const expanded = toggles.find(button => button.getAttribute("aria-expanded") === "true" ||
    button.getAttribute("aria-pressed") === "true" || button.getAttribute("aria-selected") === "true");
  if (expanded) return expanded;
  if (!firstVisible(doc, EXPLORER_DRAWER)) return;
  // The dock mounts a dedicated close button below the window titlebar.
  return toggles.find(button => button.getBoundingClientRect().top >= 35) ?? toggles[0];
}
