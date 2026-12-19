import { applyLanguage, getLocale, languagePreference, subscribeLanguage, type UiLocale } from "../i18n";

const css = `
[data-paseo-ide-controls], [data-paseo-ide-popup], [data-paseo-ide-controls] *, [data-paseo-ide-popup] * {
  -webkit-app-region: no-drag !important;
  box-sizing: border-box;
}
[data-paseo-ide-controls], [data-paseo-ide-popup] {
  font: 12px var(--paseo-ui-font, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif);
  color: var(--cle-ink);
}
[data-paseo-ide-controls] {
  display: flex; flex: 0 0 auto; align-items: center; gap: 4px; height: 26px;
  margin-inline: 8px 5px; position: relative; z-index: 2;
}
[data-paseo-ide-controls][data-floating] {
  position: fixed; left: min(var(--code-paseo-left, 0px), max(0px, calc(100vw - 248px)));
  top: var(--paseo-controls-top, 5px); z-index: 2147482999;
}
[data-paseo-ide-controls]::after { content: ""; width: 1px; height: 14px; margin-inline-start: 1px; background: var(--cle-rule); }
[data-paseo-ide-popup] {
  position: fixed; z-index: 2147483000; width: min(224px, calc(100vw - 16px));
  padding: 4px; border-radius: 8px; background: var(--cle-paper-raised);
  border: 1px solid var(--cle-rule-strong); box-shadow: var(--shadow-lg, var(--cle-shadow-lg));
}
[data-paseo-ide-popup][hidden] { display: none; }
[data-paseo-ide-controls] button, [data-paseo-ide-popup] button {
  display: flex; align-items: center; gap: 4px; border: 0; border-radius: 6px; background: transparent;
  color: var(--cle-muted); cursor: pointer; font: inherit; white-space: nowrap;
  transition: background 110ms ease, color 110ms ease;
}
[data-paseo-ide-controls] button { height: 26px; padding: 0 7px; font-weight: 500; }
[data-paseo-ide-controls] button:first-child { width: 26px; padding: 0; justify-content: center; }
[data-paseo-ide-popup] button:hover { background: var(--cle-hover); color: var(--cle-ink); }
[data-paseo-ide-controls] button:hover { background: var(--colors-surface-sidebar-hover, var(--cle-hover)); color: var(--cle-ink); }
[data-paseo-ide-controls] button[aria-pressed="true"] { background: var(--colors-surface-sidebar-selected, var(--cle-selected)); color: var(--cle-signal-text); }
[data-paseo-ide-controls] button[aria-expanded="true"] { background: var(--colors-surface-sidebar-selected, var(--cle-selected)); color: var(--cle-ink); }
[data-paseo-ide-controls] button:focus-visible, [data-paseo-ide-popup] button:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }
[data-paseo-ide-popup] button { width: 100%; height: 28px; padding: 0 8px; justify-content: space-between; color: var(--cle-ink); }
[data-paseo-ide-popup] button:disabled { opacity: .45; cursor: default; }
[data-paseo-ide-popup] [role="separator"] { border-top: 1px solid var(--cle-rule); margin: 4px 6px; }
[data-paseo-ide-value] { color: var(--cle-signal-text); font-size: 10px; }
`;

const icon = (size: number, path: string): string =>
  `<svg data-window-no-drag aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

export interface PaseoMenuActions {
  treeVisible(): boolean;
  toggleTree(): void;
  openMarket(): void;
  gitHistoryState(): { available: boolean; expanded: boolean };
  toggleGitHistory(): void;
  diskMode(): boolean;
  toggleDiskMode(): void;
  autoFold(): boolean;
  toggleAutoFold(): void;
  diagnostics(): void;
  restart(): Promise<void>;
}

type Menu = ReturnType<typeof createMenu>;
let menu: Menu | undefined;
const owner = Symbol.for("code-paseo:application-menu");
const languageKey = "code-paseo:interface-language";

function createMenu(doc: Document, initialActions: PaseoMenuActions) {
  let actions = initialActions;
  const view = doc.defaultView!;
  const global = view as unknown as Record<symbol, (() => void) | undefined>;
  global[owner]?.();
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) => {
    const element = doc.createElement(tag);
    element.setAttribute("data-window-no-drag", "");
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    return element;
  };
  const style = doc.createElement("style");
  style.textContent = css;
  doc.head.append(style);
  const controls = make("div", { "data-paseo-ide-controls": "", role: "group", "aria-label": "IDE" });
  const tree = make("button", { type: "button", "aria-keyshortcuts": "Control+B" });
  tree.innerHTML = icon(15, "M4 5h6l2 2h8v12H4z M9 8v10");
  const trigger = make("button", { type: "button", "aria-haspopup": "menu", "aria-controls": "code-paseo-ide-menu", "aria-expanded": "false" });
  trigger.innerHTML = `${icon(13, "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z")}<span data-window-no-drag>IDE</span>${icon(10, "m6 9 6 6 6-6")}`;
  controls.append(tree, trigger);
  const popup = make("div", { id: "code-paseo-ide-menu", role: "menu", "aria-label": "IDE", "data-paseo-ide-popup": "" });
  popup.hidden = true;
  doc.body.append(controls, popup);
  let languageMenu = false;
  let restarting = false;
  let languageMode: UiLocale | "host" | undefined;
  try {
    const saved = view.localStorage.getItem(languageKey);
    if (saved === "host" || saved === "en" || saved === "zh-CN") languageMode = saved;
  } catch { /* The window can still follow Paseo or use an explicit locale. */ }
  const syncLanguage = () => {
    const hostLang = doc.documentElement.lang || view.navigator.language;
    const locale = languageMode === "host" ? (/^zh\b/i.test(hostLang) ? "zh-CN" : "en") : languageMode;
    if (locale && locale !== getLocale()) applyLanguage({
      schema: 1, locale, revision: languagePreference().revision,
      source: languageMode === "host" ? "system-default" : "menu",
    });
  };
  const setLanguageMode = (mode: UiLocale | "host") => {
    languageMode = mode;
    try { view.localStorage.setItem(languageKey, mode); } catch { /* The window preference remains active. */ }
    syncLanguage();
  };
  const hostLanguage = new MutationObserver(syncLanguage);
  hostLanguage.observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] });
  const label = (zh: string, en: string) => getLocale() === "zh-CN" ? zh : en;
  const close = (focus = false) => {
    popup.hidden = true;
    languageMenu = false;
    trigger.setAttribute("aria-expanded", "false");
    if (focus) trigger.focus();
  };
  const position = () => {
    const bounds = trigger.getBoundingClientRect();
    popup.style.left = `${Math.max(8, Math.min(bounds.left, view.innerWidth - 232))}px`;
    popup.style.top = `${bounds.bottom + 4}px`;
  };
  const items = () => Array.from(popup.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  const render = (keepFocus = false) => {
    tree.title = label("显示/隐藏文件树 (Ctrl+B)", "Show/hide file tree (Ctrl+B)");
    tree.setAttribute("aria-label", tree.title);
    tree.setAttribute("aria-pressed", String(actions.treeVisible()));
    if (popup.hidden) return;
    position();
    const focusedKey = keepFocus ? (doc.activeElement as HTMLElement)?.dataset.paseoMenuItem : undefined;
    popup.replaceChildren();
    const add = (key: string, text: string, run: () => void, options: {
      checked?: boolean; adornment?: string; disabled?: boolean; stay?: boolean;
    } = {}) => {
      const item = make("button", { type: "button", role: options.checked === undefined ? "menuitem" : "menuitemcheckbox", tabindex: "-1" });
      item.dataset.paseoMenuItem = key;
      const name = make("span");
      name.textContent = text;
      item.append(name);
      if (options.checked !== undefined) item.setAttribute("aria-checked", String(options.checked));
      if (options.checked || options.adornment) {
        const value = make("span", { "data-paseo-ide-value": "", "aria-hidden": "true" });
        value.textContent = options.adornment ?? "✓";
        item.append(value);
      }
      item.disabled = !!options.disabled;
      item.onclick = () => { if (!options.stay) close(true); run(); };
      popup.append(item);
    };
    const separator = () => popup.append(make("div", { role: "separator" }));
    if (languageMenu) {
      add("back", label("‹ 界面语言", "‹ Interface language"), () => {
        languageMenu = false;
        render();
        popup.querySelector<HTMLButtonElement>('[data-paseo-menu-item="language"]')?.focus();
      }, { stay: true });
      for (const [mode, text] of [
        ["host", label("跟随 Paseo", "Follow Paseo")],
        ["zh-CN", "简体中文"],
        ["en", "English"],
      ] as const) {
        add(mode, text, () => setLanguageMode(mode), { checked: (languageMode ?? getLocale()) === mode });
      }
    } else {
      const git = actions.gitHistoryState();
      add("market", "Preview Market", actions.openMarket, { adornment: label("插件", "Plugins") });
      add("git", label("展开/收起 Git History", "Expand/collapse Git History"), actions.toggleGitHistory, { checked: git.expanded, disabled: !git.available });
      add("disk", label("本机盘符浏览模式", "Browse local drives"), actions.toggleDiskMode, { checked: actions.diskMode() });
      separator();
      add("fold", label("自动折叠原生右侧抽屉", "Auto-collapse native right sidebar"), actions.toggleAutoFold, { checked: actions.autoFold() });
      add("language", label("界面语言", "Interface language"), () => {
        languageMenu = true;
        render();
        items()[0]?.focus();
      }, { adornment: "›", stay: true });
      separator();
      add("diagnostics", label("运行诊断信息", "Runtime diagnostics"), actions.diagnostics);
      add("restart", label("重启 Paseo IDE", "Restart Paseo IDE"), () => {
        if (restarting || !view.confirm(label("重启 Paseo IDE？", "Restart Paseo IDE?"))) return;
        restarting = true;
        void actions.restart().catch(error => view.alert(String(error))).finally(() => { restarting = false; });
      }, { disabled: restarting });
    }
    if (focusedKey) items().find(item => item.dataset.paseoMenuItem === focusedKey)?.focus();
  };
  tree.onclick = () => actions.toggleTree();
  const open = () => {
    popup.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    render();
    items()[0]?.focus();
  };
  trigger.onclick = () => popup.hidden ? open() : close();
  trigger.onkeydown = event => {
    if (event.key === "ArrowDown") { event.preventDefault(); open(); }
  };
  popup.onkeydown = event => {
    const entries = items();
    const current = entries.indexOf(doc.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? entries[(current + 1) % entries.length]
      : event.key === "ArrowUp" ? entries[(current - 1 + entries.length) % entries.length]
      : event.key === "Home" ? entries[0] : event.key === "End" ? entries.at(-1) : undefined;
    if (next) { event.preventDefault(); next.focus(); }
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    if (event.key === "Tab") close(true);
  };
  doc.addEventListener("pointerdown", event => {
    if (!event.composedPath().includes(controls) && !event.composedPath().includes(popup)) close();
  }, { capture: true, signal });
  view.addEventListener("keydown", event => {
    if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.isComposing ||
        event.key.toLowerCase() !== "b" || event.repeat) return;
    const source = event.composedPath()[0];
    if (source instanceof HTMLElement && (source.isContentEditable || source.matches("input, textarea, select"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    actions.toggleTree();
  }, { capture: true, signal });
  const unsubscribe = subscribeLanguage(() => {
    queueMicrotask(syncLanguage);
    render(true);
  });
  global[owner] = () => {
    lifetime.abort();
    unsubscribe();
    hostLanguage.disconnect();
    controls.remove();
    popup.remove();
    style.remove();
  };
  syncLanguage();
  render();
  return { controls, update: (next: PaseoMenuActions) => {
    actions = next;
    tree.setAttribute("aria-pressed", String(actions.treeVisible()));
    if (!popup.hidden) position();
  } };
}

export function reconcilePaseoApplicationMenu(doc: Document, titleGroup: HTMLElement | undefined, top: number, actions: PaseoMenuActions): void {
  menu ??= createMenu(doc, actions);
  const parent = titleGroup?.parentElement;
  const rect = parent?.getBoundingClientRect();
  const inline = Boolean(rect && rect.left + 98 <= doc.documentElement.clientWidth - 150 &&
    rect.top >= 0 && rect.top + (rect.height - 26) / 2 >= 4);
  menu.controls.toggleAttribute("data-floating", !inline);
  if (inline && parent && menu.controls.parentElement !== parent) parent.insertBefore(menu.controls, titleGroup ?? null);
  if (!inline && menu.controls.parentElement !== doc.body) doc.body.append(menu.controls);
  menu.controls.style.setProperty("--paseo-controls-top", `${top + 5}px`);
  menu.update(actions);
}
