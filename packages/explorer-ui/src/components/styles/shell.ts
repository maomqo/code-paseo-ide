import { paseoFileIconColors } from './paseo-palette';

export const style1 = String.raw`  *, *::before, *::after { box-sizing: border-box; }
  button { font: inherit; }

  .frame {
    position: relative;
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--cle-paper);
    border-radius: 0;
  }
  .frame[data-git-history-open="true"] {
    grid-template-rows: auto auto minmax(0, 1fr) clamp(100px, var(--cle-git-history-height, 164px), 55%);
  }
  .frame[data-git-history-resizing="true"] { cursor: ns-resize; user-select: none; }
  :host(code-paseo-explorer) .frame {
    border: 1px solid var(--cle-rule-strong);
    border-radius: 10px;
    box-shadow: var(--cle-panel-shadow);
    -webkit-app-region: no-drag !important;
    app-region: no-drag !important;
  }
  :host(code-paseo-explorer) .frame * {
    -webkit-app-region: no-drag !important;
    app-region: no-drag !important;
  }

  .activity-bus {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 4;
    width: 2px;
    background: var(--cle-signal);
    opacity: 0;
    transform-origin: top;
    transition: opacity 120ms ease;
  }

  :host([data-busy="true"]) .activity-bus {
    opacity: .8;
    animation: cle-bus 900ms ease-in-out infinite alternate;
  }
  :host([data-state="error"]) .activity-bus,
  :host([data-state="incompatible"]) .activity-bus {
    background: var(--cle-deleted);
    opacity: 1;
  }

  .masthead {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "project actions";
    align-items: center;
    column-gap: 4px;
    height: 36px;
    padding: 4px 6px 4px 10px;
    background: var(--cle-paper);
    border-bottom: 1px solid var(--cle-rule);
  }
  .masthead { grid-row: 1; }
  .disk-address {
    grid-row: 2;
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    height: 26px;
    margin: 8px 8px 6px;
    padding: 2px 4px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    background: var(--cle-subtle);
    border: 1px solid var(--cle-rule);
    border-radius: 6px;
  }
  .disk-address-crumb {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 4px;
    max-width: 80%;
    height: 22px;
    padding: 0 4px;
    color: var(--cle-muted);
    background: transparent;
    border: 0;
    border-radius: 4px;
    font-size: 11.5px;
    cursor: pointer;
  }
  .disk-address-crumb[aria-current="location"] { color: var(--cle-ink); }
  .disk-address-crumb:hover { color: var(--cle-ink); background: var(--cle-hover); }
  .disk-address-crumb:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }
  .disk-address-separator { display: inline-flex; flex: 0 0 9px; color: var(--cle-muted); pointer-events: none; }
  .disk-address-separator svg { width: 9px; height: 9px; }
  .disk-tree { grid-row: 3; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 7px; }
  :host(code-paseo-explorer) :is(.disk-tree, .tree-shell) { padding-inline-end: 14px; }
  .pane-divider.resize-handle { inset-inline-end: -3px; }
  .disk-tree > details[open] { padding-bottom: 3px; }
  .disk-tree-row { width: 100%; display: flex; align-items: center; height: 26px; gap: 6px; padding: 0 7px; text-align: start; color: var(--cle-ink); background: transparent; border: 0; border-radius: 5px; cursor: pointer; }
  .disk-tree-row:hover { background: var(--cle-hover); }
  .disk-tree-row:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }
  .disk-tree summary::-webkit-details-marker { display: none; }
  .disk-tree summary::before { content: ''; width: 5px; height: 5px; flex: 0 0 5px; margin-inline: 1px 3px; border-block-start: 1px solid var(--cle-muted); border-inline-end: 1px solid var(--cle-muted); transform: rotate(45deg); }
  .disk-tree details[open] > summary::before { transform: rotate(135deg); }
  .disk-root-label { font-weight: 600; }
  .disk-file { padding-inline-start: 19px; }
  .disk-entry-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .disk-tree-children { padding-inline-start: 11px; }
  :host(code-paseo-explorer) .disk-tree-children {
    margin-inline-start: 11px;
    padding-inline-start: 2px;
    border-inline-start: 1px solid var(--cle-indent);
  }
  :host(code-paseo-explorer) .disk-tree-row[data-selected] {
    position: relative;
    font-weight: 500;
    background: var(--cle-selected);
  }
  :host(code-paseo-explorer) .disk-tree-row[data-selected]::after {
    content: "";
    position: absolute;
    inset: 5px auto 5px 0;
    width: 2px;
    border-radius: 2px;
    background: var(--cle-signal);
  }
  :host(code-paseo-explorer) .disk-tree [data-drop-target] {
    background: var(--cle-selected);
    box-shadow: inset 0 0 0 2px var(--cle-focus);
  }
  .disk-tree-icon { display: inline-flex; width: 15px; height: 15px; flex: 0 0 15px; color: var(--cle-muted); }
  .disk-tree-icon svg { width: 100%; height: 100%; }
  .disk-folder-icon { color: var(--cle-icon-folder-stroke); }
  .disk-folder-icon svg path { fill: var(--cle-icon-folder-fill); stroke: var(--cle-icon-folder-stroke); stroke-width: 1.25; }
  ${paseoFileIconColors('.disk-tree-icon', 'file')}
  .disk-tree-message { padding: 4px 8px 4px 18px; color: var(--cle-muted); }
  .masthead[data-drop-target="true"] {
    box-shadow: inset 0 0 0 2px var(--cle-focus);
  }

  .project-name {
    grid-area: project;
    min-width: 0;
    overflow: hidden;
    margin: 0;
    color: var(--cle-ink);
    font-size: 12.5px;
    font-weight: 600;
    line-height: 20px;
    letter-spacing: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .masthead-actions {
    grid-area: actions;
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
  }
  .icon-button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    color: var(--cle-muted);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
  }
  .icon-button:hover { color: var(--cle-ink); background: var(--cle-hover); }
  .icon-button:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }
  .masthead .icon-button svg { width: 15px; height: 15px; stroke-width: 1.5; }
  .masthead .icon-button:disabled { opacity: .45; cursor: default; }
  .masthead .icon-button[aria-pressed="true"] { background: var(--cle-selected); color: var(--cle-signal-text); }
  .icon-button svg,
  .file-search-icon svg,
  .node-icon svg,
  .twisty svg,
  .context-menu-icon svg,
  .state-mark svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .file-search-toolbar {
    grid-row: 3;
    padding: 0 8px 4px;
    background: var(--cle-paper);
  }
  .file-search-toolbar[hidden] { display: none; }
  .file-search {
    position: relative;
    display: block;
    width: 100%;
  }
  .file-search-icon {
    position: absolute;
    inset: 5px auto auto 9px;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    color: var(--cle-placeholder);
    pointer-events: none;
  }
  .file-filter {
    width: 100%;
    height: 26px;
    padding: 0 10px 0 29px;
    color: var(--cle-ink);
    caret-color: var(--cle-focus);
    background: var(--cle-input);
    border: 1px solid var(--cle-rule);
    border-radius: 6px;
    outline: none;
    font: inherit;
    font-size: 12px;
    line-height: 24px;
  }
  .file-filter::placeholder { color: var(--cle-placeholder); opacity: 1; }
  .file-search:focus-within .file-filter {
    border-color: var(--cle-focus);
    background: var(--cle-paper);
  }
  .file-search:focus-within .file-search-icon { color: var(--cle-focus); }
  .file-filter::-webkit-search-cancel-button { opacity: .58; cursor: pointer; }

  .frame[data-git-history-open="true"][data-git-history-collapsed="true"] { grid-template-rows: auto auto minmax(0, 1fr) 30px; }
  :host(code-paseo-explorer) .frame[data-git-history-open]:not([data-git-history-resizing]) { transition: grid-template-rows 150ms ease; }
  @media (prefers-reduced-motion: reduce) {
    :host(code-paseo-explorer) .frame[data-git-history-open] { transition: none; }
  }
  .workspace-tree-area { grid-row: 3; display: flex; flex-direction: column; min-height: 0; }
  .workspace-tree-area[hidden] { display: none; }
  .workspace-tree-area > .tree-shell, .workspace-tree-area > .state { flex: 1 1 auto; }
  :host([data-paseo-disk="false"]) .disk-tree { display: none; }
  .breadcrumb-wrap { grid-row: 2; position: relative; display: flex; flex-direction: column; min-width: 0; gap: 4px; margin: 8px 8px 6px; }
  .breadcrumb-wrap .disk-address {
    position: relative; flex: 0 0 26px; margin: 0; padding: 0 3px 0 6px; overflow: visible; font-size: 11.5px;
    transition: border-color 110ms ease, background 110ms ease;
  }
  .breadcrumb-wrap .disk-address:hover { border-color: var(--cle-rule-strong); }
  .disk-address[data-editing="true"] { background: var(--cle-paper); border-color: var(--cle-rule-strong); box-shadow: none; padding-left: 7px; }
  .breadcrumb-wrap .disk-address[data-error="true"] { border-color: var(--cle-deleted); }
  .disk-address-input, .disk-address-input:is(:focus,:focus-visible) {
    flex: 1 1 auto; min-width: 0; height: 22px; padding: 0 2px; color: var(--cle-ink); font: inherit;
    outline: none !important; border: none; box-shadow: none; background: transparent;
  }
  .disk-address-input::selection { background: color-mix(in srgb, var(--cle-signal) 26%, transparent); color: var(--cle-ink); }
  .disk-address-track { display: flex; align-items: center; flex: 1 1 auto; min-width: 0; height: 100%; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; }
  .disk-address-track::-webkit-scrollbar { display: none; }
  .disk-address-blank { flex: 1 0 18px; height: 100%; cursor: text; }
  .disk-address-sep-btn, .disk-address-copy, .disk-address-go {
    display: grid; place-items: center; flex: 0 0 20px; width: 20px; height: 20px; padding: 0;
    border: 0; border-radius: 4px; background: transparent; color: var(--cle-muted); cursor: pointer;
  }
  .disk-address-sep-btn { flex-basis: 14px; width: 14px; color: var(--cle-placeholder); }
  .disk-address-sep-btn svg { width: 10px; height: 10px; }
  .disk-address-crumb svg, .disk-address-copy svg { width: 14px; height: 14px; flex: none; }
  .disk-address-copy { opacity: 0; transition: opacity 120ms ease, background 100ms ease, color 100ms ease; }
  .disk-address:is(:hover,:focus-within) .disk-address-copy, .disk-address-copy[data-copied="true"] { opacity: 1; }
  :is(.disk-address-copy,.disk-address-go,.disk-address-sep-btn):hover, .disk-address-sep-btn[aria-expanded="true"] { background: var(--cle-hover); color: var(--cle-ink); }
  .disk-address-copy[data-copied="true"], .disk-address-go { color: var(--cle-signal-text); }
  .disk-address [hidden], .disk-address-error[hidden] { display: none; }
  .disk-address-error {
    padding: 4px 7px; border-radius: 5px; background: var(--cle-deleted-tint);
    border: 1px solid color-mix(in srgb, var(--cle-deleted) 45%, transparent);
    color: var(--cle-deleted); font-size: 11px; line-height: 1.35; overflow-wrap: anywhere;
  }
  .disk-address-dropdown {
    position: fixed; inset: auto; margin: 0; padding: 4px; min-width: 156px; max-width: 240px; max-height: 200px;
    overflow: auto; border-radius: 8px; border: 1px solid var(--cle-rule-strong); background: var(--cle-paper-raised);
    color: var(--cle-ink); box-shadow: var(--cle-shadow-lg); font: 12px system-ui;
  }
  .disk-address-dropdown button {
    display: block; width: 100%; min-height: 26px; padding: 2px 7px; overflow-wrap: anywhere;
    text-align: start; color: inherit; background: transparent; border: 0; border-radius: 5px; cursor: pointer;
  }
  .disk-address-dropdown button:hover { background: var(--cle-hover); }
  .disk-address-dropdown button[data-current] { background: var(--cle-selected); font-weight: 500; }
  :host(code-paseo-explorer) .file-filter, :host(code-paseo-explorer) .file-filter:is(:focus,:focus-visible) { outline: none !important; box-shadow: none; }
  :host(code-paseo-explorer) .file-search:focus-within .file-filter { border-color: var(--cle-rule-focus); }
  :host(code-paseo-explorer) .masthead-actions > :not(.paseo-tree-action) { display: none; }
  :host(:not(code-paseo-explorer)) .paseo-locate { display: none; }
  button, [role="treeitem"] { transition: background 110ms ease, color 110ms ease; }
  button:focus-visible { outline: 2px solid var(--cle-focus); outline-offset: -2px; }
`;
