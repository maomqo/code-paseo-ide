import { copyFilePath } from '../../components/path-clipboard';
import { icons } from '../../icons';
import { paneIcons } from '../../pane-icons';
import { parameterLanguage } from '../../i18n';
import { callLocalDisk, type DiskEntry } from '../preview/local-disk';

const check = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m3 8 3 3 7-7"/></svg>';
const label = (zh: string, en: string) => parameterLanguage() === 'zh' ? zh : en;
const thisPc = () => label('此电脑', 'This PC');

export function normalizeWindowsPath(value: string): string | undefined {
  let path = value.trim().replace(/^(["'])(.*)\1$/, '$2').trim().replaceAll('/', '\\');
  if (/^(此电脑|this pc)$/i.test(path)) return '';
  if (!/^[a-z]:(?:\\|$)/i.test(path) || /[\x00-\x1f<>:"|?*]/.test(path.slice(2))) return;
  const parts: string[] = [];
  for (const part of path.slice(2).split(/\\+/)) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return path[0]!.toUpperCase() + ':\\' + parts.join('\\');
}

export class PaseoDiskAddress {
  readonly #bar: HTMLElement;
  readonly #track: HTMLElement;
  readonly #input: HTMLInputElement;
  readonly #go: HTMLButtonElement;
  readonly #copy: HTMLButtonElement;
  readonly #menu: HTMLElement;
  readonly #error: HTMLElement;
  #path = '';
  #request = 0;
  #menuAnchor: HTMLButtonElement | undefined;
  #copyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly wrap: HTMLElement, private readonly navigate: (folder: string, file?: DiskEntry) => void) {
    wrap.innerHTML = '<div class="disk-address" data-editing="false" data-error="false">' +
      '<div class="disk-address-track"></div><input class="disk-address-input" type="text" spellcheck="false" autocomplete="off" hidden>' +
      '<button class="disk-address-go" type="button" hidden>→</button><button class="disk-address-copy" type="button"></button></div>' +
      '<div class="disk-address-dropdown paseo-explorer-popover" role="menu" popover="auto"></div>' +
      '<div class="disk-address-error" role="alert" hidden></div>';
    this.#bar = wrap.querySelector('.disk-address')!;
    this.#track = wrap.querySelector('.disk-address-track')!;
    this.#input = wrap.querySelector('input')!;
    this.#go = wrap.querySelector('.disk-address-go')!;
    this.#copy = wrap.querySelector('.disk-address-copy')!;
    this.#menu = wrap.querySelector('.disk-address-dropdown')!;
    this.#error = wrap.querySelector('.disk-address-error')!;
    this.#input.addEventListener('blur', () => this.cancel());
    this.#input.addEventListener('input', () => { this.#request++; this.#showError(''); });
    this.#input.addEventListener('keydown', event => {
      if (event.isComposing || !['Escape', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter') void this.#submit();
      else { this.cancel(); this.#track.querySelector<HTMLElement>('[aria-current]')?.focus(); }
    });
    for (const button of [this.#go, this.#copy]) button.addEventListener('mousedown', event => event.preventDefault());
    this.#go.onclick = () => void this.#submit();
    this.#copy.onclick = async () => {
      const path = this.#path;
      if (!await copyFilePath(wrap.ownerDocument, path || thisPc()) || path !== this.#path || !wrap.isConnected) return;
      clearTimeout(this.#copyTimer);
      this.#setCopied(true);
      this.#copyTimer = setTimeout(() => this.#setCopied(false), 1200);
    };
    this.#bar.addEventListener('dblclick', event => {
      if (!(event.target instanceof Element) || event.target.closest('button, input')) return;
      this.edit();
    });
    this.#menu.addEventListener('toggle', () => {
      if (!this.#menu.matches(':popover-open')) {
        this.#menuAnchor?.setAttribute('aria-expanded', 'false');
        this.#menuAnchor = undefined;
      }
    });
    this.#menu.addEventListener('keydown', event => {
      if (!['Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        this.#menuAnchor?.focus();
        this.#menu.hidePopover();
        return;
      }
      const items = [...this.#menu.querySelectorAll('button')];
      const index = items.indexOf(this.#menu.querySelector('button:focus')!);
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    });
    this.localize();
  }

  localize(): void {
    this.#input.setAttribute('aria-label', label('当前目录路径', 'Current folder path'));
    this.#go.title = label('跳转到路径 (Enter)', 'Go to path (Enter)');
    this.#go.setAttribute('aria-label', this.#go.title);
    this.#setCopied(false);
    this.#render();
  }

  setPath(path: string): void {
    const next = normalizeWindowsPath(path) ?? '';
    if (next === this.#path) return;
    this.#path = next;
    this.cancel();
    this.#menu.hidePopover();
    this.#setCopied(false);
    this.#render();
  }

  edit(): void {
    this.#menu.hidePopover();
    if (this.#input.hidden) {
      this.#input.value = this.#path || thisPc();
      this.#setEditing(true);
    }
    this.#input.focus();
    this.#input.select();
  }

  cancel(): void {
    if (this.#input.hidden) return;
    this.#request++;
    this.#setEditing(false);
    this.#showError('');
  }

  #setEditing(editing: boolean): void {
    this.#bar.dataset.editing = String(editing);
    this.#track.hidden = this.#copy.hidden = editing;
    this.#input.hidden = this.#go.hidden = !editing;
    if (!editing) this.#track.scrollLeft = this.#track.scrollWidth;
  }

  #setCopied(copied: boolean): void {
    this.#copy.dataset.copied = String(copied);
    this.#copy.title = copied ? label('已复制路径', 'Path copied') : label('复制完整路径', 'Copy full path');
    this.#copy.setAttribute('aria-label', this.#copy.title);
    this.#copy.innerHTML = copied ? check : icons.copy;
  }

  #showError(message: string): void {
    this.#bar.dataset.error = String(!!message);
    this.#input.setAttribute('aria-invalid', String(!!message));
    this.#error.textContent = message;
    this.#error.hidden = !message;
  }

  #render(): void {
    const document = this.wrap.ownerDocument;
    const paths = [''];
    if (this.#path) {
      const drive = this.#path.slice(0, 3);
      paths.push(drive);
      for (const part of this.#path.slice(3).split('\\').filter(Boolean)) {
        const parent = paths.at(-1)!;
        paths.push(parent.endsWith('\\') ? parent + part : parent + '\\' + part);
      }
    }
    const fragment = document.createDocumentFragment();
    paths.forEach((path, index) => {
      const crumb = document.createElement('button');
      crumb.type = 'button';
      crumb.className = 'disk-address-crumb';
      crumb.dataset.crumbPath = path;
      crumb.title = path || thisPc();
      if (index === paths.length - 1) crumb.setAttribute('aria-current', 'location');
      if (!path) crumb.innerHTML = paneIcons.computer;
      const name = document.createElement('span');
      name.className = 'disk-entry-name';
      name.textContent = index === 0 ? thisPc() : index === 1 ? path : path.split('\\').at(-1)!;
      crumb.append(name);
      crumb.onclick = () => this.navigate(path);
      const separator = document.createElement('button');
      separator.type = 'button';
      separator.className = 'disk-address-sep-btn';
      separator.dataset.sepPath = path;
      separator.setAttribute('aria-expanded', 'false');
      separator.setAttribute('aria-haspopup', 'menu');
      separator.setAttribute('aria-label', label('显示下级目录', 'Show subfolders') + ' · ' + crumb.title);
      separator.innerHTML = paneIcons.expand;
      separator.onclick = () => void this.#openChildren(separator, path, paths[index + 1]);
      fragment.append(crumb, separator);
    });
    const blank = document.createElement('span');
    blank.className = 'disk-address-blank';
    blank.setAttribute('aria-hidden', 'true');
    blank.onclick = () => this.edit();
    this.#track.replaceChildren(fragment, blank);
    this.#track.scrollLeft = this.#track.scrollWidth;
  }

  async #openChildren(anchor: HTMLButtonElement, path: string, active?: string): Promise<void> {
    if (this.#menu.matches(':popover-open') && this.#menuAnchor === anchor) { this.#menu.hidePopover(); return; }
    if (this.#menu.matches(':popover-open')) {
      this.#menuAnchor?.setAttribute('aria-expanded', 'false');
      this.#menu.hidePopover();
    }
    const request = ++this.#request;
    this.#menu.replaceChildren();
    this.#menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    this.#menu.textContent = label('正在读取…', 'Loading…');
    this.#menu.showPopover();
    const box = anchor.getBoundingClientRect();
    const view = this.wrap.ownerDocument.documentElement;
    this.#menu.style.left = Math.max(4, Math.min(box.left, view.clientWidth - 244)) + 'px';
    this.#menu.style.top = Math.max(4, Math.min(box.bottom + 4, view.clientHeight - 204)) + 'px';
    try {
      const folders: DiskEntry[] = path ? (await callLocalDisk('list', { path, offset: 0 })).rows.filter(entry => entry.directory)
        : (await callLocalDisk('roots', {})).map(path => ({ name: path, path, directory: true }));
      if (request !== this.#request || !anchor.isConnected || !this.#menu.matches(':popover-open')) return;
      const items = folders.map(folder => {
        const button = this.wrap.ownerDocument.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'menuitem');
        button.toggleAttribute('data-current', folder.path.toLowerCase() === active?.toLowerCase());
        button.textContent = folder.name;
        button.onclick = () => { this.#menu.hidePopover(); this.navigate(folder.path); };
        return button;
      });
      this.#menu.replaceChildren(...items);
      if (!items.length) this.#menu.textContent = label('没有下级目录', 'No subfolders');
      else (items.find(item => item.hasAttribute('data-current')) ?? items[0])?.focus();
    } catch {
      if (request === this.#request) this.#menu.textContent = label('无法读取目录', 'Could not read the folder');
    }
  }

  async #submit(): Promise<void> {
    if (this.#input.hidden) return;
    const request = ++this.#request;
    const path = normalizeWindowsPath(this.#input.value);
    const current = () => request === this.#request && !this.#input.hidden && this.wrap.isConnected;
    if (path !== undefined) {
      let file: DiskEntry | undefined;
      if (path) {
        try { await callLocalDisk('list', { path, offset: 0 }); }
        catch {
          if (!current()) return;
          try {
            await callLocalDisk('stat', { path });
            file = { name: path.split('\\').at(-1)!, path, directory: false };
          } catch { if (current()) this.#invalid(); return; }
        }
      }
      if (!current()) return;
      const folder = file ? path.slice(0, Math.max(3, path.lastIndexOf('\\'))) : path;
      this.cancel();
      this.navigate(folder, file);
      return;
    }
    this.#invalid();
  }

  #invalid(): void {
    const path = this.#input.value;
    this.#showError(label('找不到路径 “' + path + '”，请检查盘符或拼写后重试', 'Path not found: “' + path + '”. Check the drive or spelling.'));
    this.#input.focus();
  }
}
