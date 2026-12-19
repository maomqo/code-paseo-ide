import { thinScrollbarStyles } from '../scroll-activity';
import { backgroundTreeSurfaceStyles } from './background-surfaces';
import { TREE_ROW_HEIGHT } from './tokens';
import { paseoShadowPalette } from './paseo-palette';
export const style0 = String.raw`
  ${paseoShadowPalette}
  ${thinScrollbarStyles('*')}
  :host([data-home-view-hidden]) { display: none !important; }
  :host {
    --cle-width: 256px;
    --cle-row: ${TREE_ROW_HEIGHT}px;
    display: block;
    position: relative;
    width: var(--cle-width);
    min-width: min(var(--cle-width), 100vw);
    height: 100%;
    min-height: 180px;
    color: var(--cle-ink);
    background: transparent;
    font-family: var(--paseo-ui-font, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
    font-size: 13px;
    line-height: 1.4;
    box-sizing: border-box;
    contain: layout style;
    container-type: inline-size;
    isolation: isolate;
    animation: cle-panel-in 160ms ease-out both;
  }

  :host([data-placement="drawer"]) {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 2147483000;
    height: 100vh;
    box-shadow: var(--cle-shadow-lg);
  }

  :host([data-placement="drawer"][data-collapsed="true"]) {
    inset: 88px auto auto 0;
    height: 42px;
    min-height: 42px;
    filter: drop-shadow(4px 4px 12px rgba(0, 0, 0, .16));
  }

  :host(:not(code-paseo-explorer)[data-collapsed="true"]) {
    --cle-width: 14px !important;
    min-width: 14px;
    width: 14px;
  }
  :host(code-paseo-explorer[data-placement="drawer"][data-collapsed="true"]) {
    width: 20px;
    min-width: 20px;
  }

  :host-context(html[data-code-codex-transparent-background]) :is(
    .frame,
    .masthead,
    .file-search-toolbar,
    .file-filter,
    .tree-shell,
    .loading-chip,
    .context-menu,
    .context-dialog-input,
    .action-notice,
    .state-action,
    .statusbar,
    .preview-market-popover,
    .preview-extension,
    .collapsed-tab
  ),
  :host-context(html[data-code-codex-transparent-background]) .preview-market-popover::after {
    background-color: transparent !important;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }

  ${backgroundTreeSurfaceStyles}

`;
