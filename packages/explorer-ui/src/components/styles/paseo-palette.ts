const palette = {
  paper: ['surface0', '#ffffff', '#181B1A'],
  'paper-raised': ['popover', 'var(--colors-surface2, #ffffff)', 'var(--colors-surface2, #272A29)'],
  subtle: ['surface1', '#fafafa', '#1E2120'],
  input: ['surface1', '#fafafa', '#1E2120'],
  ink: ['foreground', '#1a1a1e', '#fafafa'],
  muted: ['foreground-muted', '#71717a', '#A1A5A4'],
  placeholder: ['foreground-extra-muted', '#a1a1aa', '#717574'],
  rule: ['border', 'rgba(26, 26, 30, 0.063)', 'rgba(250, 250, 250, 0.055)'],
  'rule-strong': ['border-accent', 'rgba(26, 26, 30, 0.09)', 'rgba(250, 250, 250, 0.085)'],
  'rule-focus': ['border-focus', 'rgba(26, 26, 30, 0.18)', 'rgba(250, 250, 250, 0.14)'],
  hover: ['surface-hover', '#f3f3f3', '#222423'],
  selected: ['surface-selected', '#e9e9e9', '#2b2d2c'],
  indent: ['tree-guide', 'rgba(26, 26, 30, 0.188)', 'rgba(250, 250, 250, 0.109)'],
  signal: ['ring', 'var(--colors-accent, #20744A)', 'var(--colors-accent, #20744A)'],
  'signal-fg': ['accent-foreground', '#ffffff', '#ffffff'],
  added: ['status-success', '#3e704a', '#6cb17b'],
  'added-tint': ['status-success-tint', '#3e704a1f', '#6cb17b29'],
  modified: ['status-warning', '#7b5d39', '#c09664'],
  'modified-tint': ['status-warning-tint', '#7b5d391f', '#c0966429'],
  deleted: ['status-danger', '#9d433b', '#d8847b'],
  'deleted-tint': ['status-danger-tint', '#9d433b1f', '#d8847b29'],
  renamed: ['status-merged', '#7347af', '#a890d5'],
  'diff-add': ['diff-addition', '#15803d', '#4ade80'],
  'diff-mod': ['status-warning', '#7b5d39', '#c09664'],
  'diff-del': ['diff-deletion', '#b91c1c', '#ef4444'],
} as const;

// Fallbacks are Paseo's GitHub Light/Dark syntax palettes.
const syntax = {
  keyword: ['#cf222e', '#ff7b72'], comment: ['#6e7781', '#8b949e'], string: ['#0a3069', '#a5d6ff'],
  number: ['#0550ae', '#79c0ff'], function: ['#8250df', '#d2a8ff'], class: ['#953800', '#ffa657'],
  type: ['#cf222e', '#ff7b72'], tag: ['#116329', '#7ee787'], attribute: ['#0550ae', '#79c0ff'],
  property: ['#0550ae', '#79c0ff'], variable: ['#24292f', '#c9d1d9'], operator: ['#0550ae', '#79c0ff'],
  punctuation: ['#24292f', '#c9d1d9'], meta: ['#6e7781', '#8b949e'],
} as const;

export function paseoPalette(theme: 'light' | 'dark'): string {
  const dark = theme === 'dark';
  const colors = Object.entries(palette).map(([key, [source, light, darkValue]]) =>
    `--cle-${key}: var(--colors-${source}, ${dark ? darkValue : light});`);
  const syntaxColors = Object.entries(syntax).map(([key, [light, darkValue]]) =>
    `--cle-syntax-${key}: var(--colors-syntax-${key}, ${dark ? darkValue : light});`);
  return [...colors, ...syntaxColors, `
    --cle-focus: var(--cle-signal);
    --cle-signal-text: ${dark ? 'var(--colors-accent-bright, #7ccba0)' : 'var(--colors-accent, #20744A)'};
    --cle-shadow-lg: ${dark ? '0 12px 28px rgba(0,0,0,0.44)' : '0 8px 24px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.04)'};
    --cle-scroll-thumb: color-mix(in srgb, var(--cle-placeholder) 65%, transparent);
    --cle-resize-handle: color-mix(in srgb, var(--cle-signal) 10%, transparent);
    --cle-marquee-fill: color-mix(in srgb, var(--cle-signal) 12%, transparent);
    --cle-panel-shadow: ${dark ? 'none' : '0 1px 2px rgba(0,0,0,0.035)'};
    --cle-icon-folder-stroke: ${dark ? '#eab308' : '#c58b0b'};
    --cle-icon-folder-fill: ${dark ? 'rgba(250, 204, 21, 0.88)' : '#ffd256'};
    --cle-icon-neutral: ${dark ? '#94a9c9' : '#6c86a8'};
    --cle-icon-blue: ${dark ? '#58a6ff' : '#2888ef'};
    --cle-icon-gold: ${dark ? '#f2c94c' : '#d99300'};
    --cle-icon-green: ${dark ? '#4ade80' : '#19a35b'};
    --cle-icon-orange: ${dark ? '#fb923c' : '#ed7438'};
    --cle-icon-violet: ${dark ? '#c084fc' : '#9663ed'};
    --cle-icon-red: ${dark ? '#f87171' : '#ee535f'};
    --cle-icon-teal: ${dark ? '#38bdf8' : '#0899af'};
  `].join('\n    ');
}

export function paseoFileIconColors(selector: string, attribute: 'icon' | 'file'): string {
  const categories = {
    blue: ['code', 'document'], gold: ['data', 'config'], orange: ['web', 'archive', 'version-control'],
    violet: ['media'], teal: ['database'], green: ['terminal'],
  };
  const kinds = {
    blue: ['typescript', 'go', 'c', 'cpp', 'css', 'powershell', 'document'],
    gold: ['javascript', 'json', 'yaml', 'env', 'config'],
    orange: ['html', 'rust', 'archive', 'git'],
    teal: ['markdown', 'database', 'python'],
    green: ['shell', 'spreadsheet'], violet: ['kotlin', 'csharp', 'sass', 'diagram'], red: ['pdf', 'java'],
  };
  const rules = (values: Record<string, string[]>, key: string) => Object.entries(values).map(([color, names]) =>
    `${selector}:is(${names.map(name => `[data-${attribute}-${key}="${name}"]`).join(',')}) { color: var(--cle-icon-${color}); }`);
  return [`${selector}[data-${attribute}-kind] { color: var(--cle-icon-neutral); }`,
    ...rules(categories, 'category'), ...rules(kinds, 'kind')].join('\n');
}

export const paseoShadowPalette = `
  :host { ${paseoPalette('light')} color-scheme: light; }
  @media (prefers-color-scheme: dark) {
    :host(:not([data-theme])) { ${paseoPalette('dark')} color-scheme: dark; }
  }
  :host-context(:is(.dark, .darkZinc, .darkMidnight, .darkClaude, .darkGhostty, .darkNikus, .darkPureBlack, .pluginDark)):host(:not([data-theme])),
  :host([data-theme="dark"]) { ${paseoPalette('dark')} color-scheme: dark; }
`;
