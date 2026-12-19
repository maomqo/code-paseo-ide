import { paseoFileIconColors } from './paseo-palette';

export const style2 = String.raw`  .tree-shell {
    position: relative;
    grid-row: 4;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--cle-paper);
  }
  .tree-shell[data-switching="true"] { opacity: .55; }
  .loading-veil {
    position: absolute;
    inset: 36px 0 auto;
    height: 2px;
    background: var(--cle-signal);
    animation: cle-bus 900ms ease-in-out infinite alternate;
    z-index: 3;
    display: none;
    align-items: start;
    justify-content: center;
    padding-top: 16px;
    pointer-events: none;
  }
  .loading-veil[aria-hidden="false"] { display: flex; }
  .loading-chip { display: none; }
  .tree-shell:focus-visible { outline: none; }
  .tree-shell[data-drop-target="true"] {
    box-shadow: inset 0 0 0 2px var(--cle-focus);
  }
  .state[data-drop-target="true"] {
    box-shadow: inset 0 0 0 2px var(--cle-focus);
  }
  .tree-shell:focus-visible[data-filter-empty="true"] {
    outline: 2px solid var(--cle-focus);
    outline-offset: -2px;
  }
  .tree-spacer { position: relative; min-width: 100%; }
  .tree-window { position: absolute; inset: 0 0 auto 0; }
  .tree-marquee {
    position: absolute;
    inset-inline: 10px;
    z-index: 5;
    background: var(--cle-marquee-fill);
    border: 1px solid var(--cle-focus);
    border-radius: 0;
    pointer-events: none;
  }
  .tree-marquee[hidden] { display: none; }

  .file-filter-empty {
    position: absolute;
    inset: 18px 12px auto;
    z-index: 2;
    color: var(--cle-muted);
    font-size: 12px;
    line-height: 18px;
    text-align: center;
  }
  .file-filter-empty[hidden] { display: none; }

  .tree-row {
    position: absolute;
    left: 6px;
    right: 6px;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    column-gap: 8px;
    align-items: center;
    height: var(--cle-row);
    padding: 0 7px 0 calc(6px + (var(--depth) - 1) * 14px);
    color: var(--cle-ink);
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 400;
    line-height: 18px;
    cursor: default;
    user-select: none;
  }
  .tree-row::after {
    content: "";
    position: absolute;
    inset-block: 0;
    left: 12px;
    width: calc((var(--depth) - 1) * 14px);
    background: repeating-linear-gradient(90deg, var(--tree-guide, var(--cle-indent)) 0 1px, transparent 1px 14px);
    pointer-events: none;
  }
  .tree-row[aria-level="1"]::after { display: none; }
  .tree-row:is(:hover, [data-guide-highlight]) { --tree-guide: var(--cle-rule-focus); }
  .tree-row:is(:hover, [data-context-target="true"]) { background: var(--cle-hover); }
  .tree-row:is([aria-selected="true"], [data-selected="true"]) { background: var(--cle-selected); font-weight: 500; }
  .tree-row:is([aria-selected="true"], [data-selected="true"])::before {
    content: ""; position: absolute; left: 0; top: 5px; bottom: 5px; width: 2px;
    border-radius: 2px; background: var(--cle-signal); pointer-events: none;
  }
  .tree-row[data-drag-source="true"] {
    opacity: .55;
  }
  .tree-row[data-drop-target="true"] {
    background: var(--cle-selected);
    box-shadow: inset 0 0 0 2px var(--cle-focus);
  }
  .tree-row[data-change="deleted"] {
    opacity: .72;
    text-decoration: line-through;
    text-decoration-color: var(--cle-deleted);
  }
  .tree-row[data-kind="utility"] { color: var(--cle-muted); font-style: italic; }

  .twisty {
    display: grid;
    place-items: center;
    width: 16px;
    height: var(--cle-row);
    padding: 0;
    color: var(--cle-placeholder);
    background: none;
    border: 0;
  }
  .twisty svg { width: 13px; height: 13px; transition: transform 120ms ease; }
  .tree-row[aria-expanded="true"] .twisty svg { transform: rotate(90deg); }
  .twisty.blank { visibility: hidden; }
  .node-icon { display: grid; place-items: center; width: 16px; height: var(--cle-row); color: var(--cle-muted); }
  ${paseoFileIconColors('.node-icon', 'icon')}
  .node-icon[data-icon-kind="folder"] { color: var(--cle-icon-folder-stroke); }
  .node-icon[data-icon-kind="folder"] svg path {
    fill: var(--cle-icon-folder-fill);
    stroke: var(--cle-icon-folder-stroke);
    stroke-width: 1.25;
  }
  .node-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .node-name:has(> .node-icon) { display: flex; align-items: center; gap: 6px; }
  .node-name > .node-icon { flex: 0 0 16px; }
  .node-name-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .tree-row[data-change="added"] .node-name { color: var(--cle-added); }
  .tree-row[data-change="modified"] .node-name { color: var(--cle-modified); }
  .tree-row[data-change="deleted"] .node-name { color: var(--cle-deleted); }
  .tree-row[data-change="renamed"] .node-name { color: var(--cle-renamed); }

  .badge {
    min-width: 18px;
    padding: 0 5px;
    color: var(--cle-muted);
    background: var(--cle-subtle);
    border-radius: 4px;
    font-size: 10px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 16px;
    text-align: center;
  }
  .badge[data-change="added"] { background: var(--cle-added-tint); color: var(--cle-added); }
  .badge[data-change="modified"] { background: var(--cle-modified-tint); color: var(--cle-modified); }
  .badge[data-change="deleted"] { background: var(--cle-deleted-tint); color: var(--cle-deleted); }
  .badge[data-change="renamed"] { background: color-mix(in srgb, var(--cle-renamed) 12%, transparent); color: var(--cle-renamed); }

`;
