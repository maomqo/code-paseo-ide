export const style5 = String.raw`  .preview-extension {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    column-gap: 10px;
    row-gap: 9px;
    padding: 10px;
    background: var(--cle-paper);
    border: 1px solid var(--cle-rule);
    border-radius: 8px;
  }
  .preview-extension:hover { border-color: var(--cle-rule-strong); }
  .preview-extension[hidden] { display: none !important; }
  .preview-extension { position:relative; }
  .preview-extension:has(> .market-first-look-cloud) { isolation:isolate; }
  .market-first-look-cloud {
    position:absolute;
    inset:0;
    width:100%;
    height:100%;
    border-radius:inherit;
    z-index:-1;
    pointer-events:none;
  }
  .preview-extension-copy { padding-inline-end:22px; }
  .plugin-pin { position:absolute;inset-block-start:5px;inset-inline-end:5px;width:22px;height:22px;padding:4px;display:grid;place-items:center;border:1px solid transparent;border-radius:5px;background:transparent;color:var(--cle-muted);cursor:pointer; }
  .plugin-pin svg { width:14px;height:14px;opacity:.5;fill:none;stroke:currentColor;stroke-width:1.15;stroke-linecap:round;stroke-linejoin:round;pointer-events:none; }
  .plugin-pin:hover,.plugin-pin:focus-visible { background:var(--cle-subtle);border-color:var(--cle-rule); }
  .plugin-pin:focus-visible { outline:2px solid var(--cle-signal-text);outline-offset:1px; }
  .plugin-pin[aria-pressed="true"] { color:var(--cle-signal-text);background:color-mix(in srgb,var(--cle-signal-text) 10%,var(--cle-paper)); }
  .preview-extension[data-package-pending="true"] .preview-extension-copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
  }
  .preview-extension[data-package-pending="true"] .preview-extension-title-row { width: 100%; }
  .preview-extension-icon { align-self: start; }
  .preview-extension-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--cle-muted);
    background: var(--cle-subtle);
    border: 1px solid var(--cle-rule);
    border-radius: 8px;
  }
  .preview-extension-icon svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .preview-extension:has(.preview-extension-action:is([aria-pressed="true"], [data-enabled="true"])) .preview-extension-icon {
    background: color-mix(in srgb, var(--cle-signal) 12%, var(--cle-paper));
    color: var(--cle-signal-text);
  }
  .preview-extension-copy { min-width: 0; }
  .preview-extension-title-row {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: 3px;
  }
  .preview-extension h4 {
    min-width: 0;
    margin: 0;
    color: var(--cle-ink);
    font-size: 12px;
    font-weight: 650;
    line-height: 17px;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .accounts-plugin-title { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .plugin-beta { font-weight: 500; white-space: nowrap; }
  .preview-extension-status,
  .plugin-beta {
    flex: 0 0 auto;
    padding: 1px 5px;
    color: var(--cle-muted);
    background: var(--cle-subtle);
    border-radius: 999px;
    font-size: 10px;
    line-height: 15px;
  }
  .preview-extension-status[data-enabled="true"] {
    color: var(--cle-added);
    background: var(--cle-added-tint);
  }
  .preview-extension-status[hidden],
  .preview-extension-download progress[hidden] { display: none; }
  .preview-extension-download {
    align-self: stretch;
    grid-column: 2;
    display: grid;
    gap: 4px;
    min-width: 0;
    color: var(--cle-muted);
    font-size: 9.5px;
    line-height: 15px;
  }
  .preview-extension-download progress {
    display: block;
    width: 100%;
    height: 4px;
    overflow: hidden;
    border: 0;
    border-radius: 2px;
    background: var(--cle-subtle);
    accent-color: var(--cle-signal);
  }
  .preview-extension-download progress::-webkit-progress-bar { background: var(--cle-subtle); }
  .preview-extension-download progress::-webkit-progress-value { background: var(--cle-signal); }
  .preview-extension-meta { display: flex; flex-wrap: wrap; gap: 4px; }
  .preview-extension-meta span {
    padding: 1px 5px;
    color: var(--cle-muted);
    background: var(--cle-subtle);
    border: 1px solid var(--cle-rule);
    border-radius: 4px;
    font: 9.5px/14px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  .preview-extension-action {
    grid-column: 2;
    justify-self: start;
    min-width: 58px;
    min-height: 25px;
    padding: 3px 10px;
    color: var(--cle-signal-fg);
    background: var(--cle-signal);
    border: 1px solid var(--cle-signal);
    border-radius: 6px;
    cursor: pointer;
    font-size: 10.5px;
    font-weight: 600;
  }
  .preview-extension-action:hover { filter: brightness(1.06); }
  .preview-extension-action:disabled {
    cursor: default;
    filter: none;
    opacity: .56;
  }
  .preview-extension-action:is([data-enabled="true"], [aria-pressed="true"]) {
    color: var(--cle-muted);
    background: transparent;
    border-color: var(--cle-rule-strong);
  }

`;
