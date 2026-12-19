import { isPaseoDesktop } from '../adapters/paseo-desktop';

export const SCROLLBAR_HIT_SIZE = 8;
const SCROLLBAR_HOVER_SIZE = 12;

export const thinScrollbarStyles = (selector: string): string => `
${selector} { scrollbar-width: auto; scrollbar-color: auto; }
${selector}::-webkit-scrollbar { width: 8px; height: 8px; background: transparent; }
${selector}::-webkit-scrollbar-track, ${selector}::-webkit-scrollbar-corner { background: transparent; }
${selector}::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cle-placeholder, GrayText) 65%, transparent);
  background-clip: content-box;
}
${selector}::-webkit-scrollbar-thumb:hover { background: var(--cle-muted, GrayText); background-clip: content-box; }
${selector}[data-code-codex-overlay-scrollbar]::-webkit-scrollbar-thumb { background: transparent; }
${selector}[data-code-codex-overlay-scrollbar="paseo"] { scrollbar-width: none !important; }
${selector}[data-code-codex-overlay-scrollbar="paseo"]::-webkit-scrollbar { width: 0; height: 0; display: none; }
`;

export function attachVerticalScrollbar(scroller: HTMLElement, pane: 'explorer' | 'editor' | 'conversation', edge = scroller,
  onModifiedWheel?: (event: WheelEvent) => boolean) {
  const document = scroller.ownerDocument;
  const win = document.defaultView!;
  const paseo = isPaseoDesktop(win);
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const rail = document.createElement('div');
  const thumb = document.createElement('div');
  rail.dataset.codeCodexScrollRail = pane;
  rail.setAttribute('aria-hidden', 'true');
  const railWidth = paseo ? 12 : 10;
  const idle = paseo ? 900 : 1100;
  const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)');
  Object.assign(rail.style, { position: 'fixed', zIndex: paseo ? '25' : '34', width: `${railWidth}px`, cursor: 'default', touchAction: 'none' });
  Object.assign(thumb.style, {
    position: 'absolute', right: '2px', width: paseo ? '4px' : '3px', borderRadius: '999px', opacity: '0',
    backgroundColor: 'var(--code-codex-scroll-thumb, #9d9d9d)', pointerEvents: 'none',
  });
  rail.append(thumb);
  document.body.append(rail);
  scroller.setAttribute('data-code-codex-overlay-scrollbar', paseo ? 'paseo' : '');
  rail.hidden = true;

  let range = 0, travel = 0, thumbSize = 0, frame = 0, timer = 0;
  let hovered = false;
  let railHovered = false;
  let paused = false;
  let drag: { pointer: number; start: number; scroll: number } | undefined;
  const syncOpacity = () => {
    const active = hovered || railHovered || !!drag;
    thumb.style.opacity = active || timer ? '1' : '0';
    if (paseo) thumb.style.backgroundColor = active
      ? 'color-mix(in srgb, var(--colors-foreground-muted, #71717a) 85%, transparent)'
      : 'color-mix(in srgb, var(--colors-foreground-extra-muted, #a1a1aa) 45%, transparent)';
  };
  const syncMotion = () => { thumb.style.transition = paseo && !reducedMotion.matches ? 'opacity 180ms ease, background-color 120ms ease' : 'none'; };
  reducedMotion.addEventListener('change', syncMotion, options);
  syncMotion();
  syncOpacity();
  const reveal = () => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => { timer = 0; syncOpacity(); }, idle);
    syncOpacity();
  };
  const render = () => {
    frame = 0;
    const bounds = scroller.getBoundingClientRect();
    const layoutEdge = edge.getBoundingClientRect();
    range = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const inset = paseo ? 4 : 2;
    const height = scroller.clientHeight - inset * 2;
    rail.hidden = paused || !scroller.isConnected || bounds.width <= 0 || height <= 0 || range <= 0 ||
      !scroller.checkVisibility({ checkVisibilityCSS: true });
    if (rail.hidden) {
      if (paseo) {
        hovered = railHovered = false;
        win.clearTimeout(timer);
        timer = 0;
        syncOpacity();
      }
      return;
    }
    thumbSize = paseo
      ? Math.round(Math.min(height, Math.max(40, Math.min(height * scroller.clientHeight / scroller.scrollHeight, 96, height * .42))))
      : Math.min(height, 62, Math.max(15, height * scroller.clientHeight / scroller.scrollHeight * .42));
    travel = height - thumbSize;
    if (paseo) {
      const drawer = host?.matches('[data-placement="drawer"], [data-paseo-drawer]');
      rail.style.zIndex = drawer ? (pane === 'explorer' ? '2147483001' : '2147482999') : '25';
    }
    rail.style.left = `${layoutEdge.right - railWidth - (paseo ? 2 : 0)}px`;
    rail.style.top = `${bounds.top + inset}px`;
    rail.style.height = `${height}px`;
    thumb.style.height = `${thumbSize}px`;
    thumb.style.transform = `translateY(${travel * Math.min(1, Math.max(0, scroller.scrollTop / range))}px)`;
  };
  const refresh = () => { if (!frame) frame = win.requestAnimationFrame(render); };
  const metrics = new ResizeObserver(refresh);
  metrics.observe(scroller);
  if (edge !== scroller) metrics.observe(edge);
  let content: Element | null = null;
  const watchContent = () => {
    if (content !== scroller.firstElementChild) {
      if (content && content !== edge) metrics.unobserve(content);
      content = scroller.firstElementChild;
      if (content) metrics.observe(content);
    }
    refresh();
  };
  watchContent();
  const changes = new MutationObserver(watchContent);
  changes.observe(scroller, { childList: true });
  const ownedHost = scroller.getRootNode();
  const host = ownedHost instanceof ShadowRoot ? ownedHost.host : scroller.closest('[data-code-paseo-conversation]');
  const layout = new MutationObserver(refresh);
  if (paseo && host) {
    layout.observe(host, { attributes: true, attributeFilter: ['style', 'hidden', 'data-home-suspended', 'data-placement', 'data-collapsed'] });
    if (host.parentElement) layout.observe(host.parentElement, { attributes: true, attributeFilter: ['style'] });
  }
  scroller.addEventListener('scroll', () => { reveal(); refresh(); }, { ...options, passive: true });
  win.addEventListener('resize', refresh, options);
  if (paseo) {
    win.addEventListener('scroll', refresh, { ...options, passive: true, capture: true });
    edge.addEventListener('pointermove', event => {
      const distance = edge.getBoundingClientRect().right - event.clientX;
      const inside = distance >= 0 && distance <= 12;
      if (hovered === inside) return;
      hovered = inside;
      if (!inside) reveal();
      else syncOpacity();
    }, { ...options, passive: true });
    edge.addEventListener('pointerleave', () => {
      if (hovered) { hovered = false; reveal(); }
    }, options);
    scroller.addEventListener('input', refresh, options);
  }
  rail.addEventListener('pointerenter', () => { railHovered = true; syncOpacity(); }, options);
  rail.addEventListener('pointerleave', () => { railHovered = false; if (paseo) reveal(); else syncOpacity(); }, options);
  rail.addEventListener('wheel', event => {
    if (onModifiedWheel?.(event)) return;
    event.preventDefault();
    const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroller.clientHeight : 1;
    scroller.scrollTop += event.deltaY * factor;
  }, { ...options, passive: false });
  rail.addEventListener('pointerdown', event => {
    if (event.button !== 0 || travel <= 0) return;
    event.preventDefault();
    const offset = event.clientY - rail.getBoundingClientRect().top;
    const position = travel * scroller.scrollTop / range;
    if (offset < position - 3 || offset > position + thumbSize + 3) {
      scroller.scrollTop = range * (offset - thumbSize / 2) / travel;
    }
    drag = { pointer: event.pointerId, start: event.clientY, scroll: scroller.scrollTop };
    rail.setPointerCapture(event.pointerId);
    syncOpacity();
  }, options);
  rail.addEventListener('pointermove', event => {
    if (drag?.pointer === event.pointerId && travel > 0) {
      scroller.scrollTop = drag.scroll + (event.clientY - drag.start) * range / travel;
    }
  }, options);
  rail.addEventListener('lostpointercapture', () => { drag = undefined; reveal(); }, options);
  refresh();
  return {
    refresh,
    reveal,
    pause(suspended: boolean) {
      if (paused === suspended) return;
      paused = suspended;
      if (suspended) rail.hidden = true;
      refresh();
    },
    dispose() {
      lifetime.abort();
      metrics.disconnect();
      changes.disconnect();
      layout.disconnect();
      win.clearTimeout(timer);
      win.cancelAnimationFrame(frame);
      scroller.removeAttribute('data-code-codex-overlay-scrollbar');
      rail.remove();
    },
  };
}

export function watchScrollActivity(root: Document | ShadowRoot, selector: string): void {
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  const scrollTops = new WeakMap<HTMLElement, number>();
  let hovered: HTMLElement | undefined;
  const show = (element: HTMLElement): void => {
    element.setAttribute('data-code-codex-scrolling', '');
    clearTimeout(timers.get(element));
    timers.set(element, setTimeout(() => {
      element.removeAttribute('data-code-codex-scrolling');
      timers.delete(element);
    }, 1100));
  };
  root.addEventListener('scroll', event => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches(selector)) return;
    const element = event.target;
    const previous = scrollTops.get(element);
    scrollTops.set(element, element.scrollTop);
    if (element.scrollHeight > element.clientHeight && element.scrollTop !== previous) show(element);
  }, { capture: true, passive: true });
  const clearHover = (): void => {
    hovered?.removeAttribute('data-code-codex-scroll-hover-x');
    hovered?.removeAttribute('data-code-codex-scroll-hover-y');
    hovered = undefined;
  };
  root.addEventListener('pointermove', event => {
    if (!(event instanceof PointerEvent) || !(event.target instanceof HTMLElement)) return;
    const element = event.target.closest<HTMLElement>(selector);
    if (element !== hovered) clearHover();
    if (!element) return;
    hovered = element;
    const box = element.getBoundingClientRect();
    element.toggleAttribute('data-code-codex-scroll-hover-y',
      element.scrollHeight > element.clientHeight && event.clientX >= box.right - SCROLLBAR_HOVER_SIZE);
    element.toggleAttribute('data-code-codex-scroll-hover-x',
      element.scrollWidth > element.clientWidth && event.clientY >= box.bottom - SCROLLBAR_HOVER_SIZE);
  }, { passive: true });
  root.addEventListener('pointerout', event => {
    if (!(event instanceof PointerEvent) || !hovered) return;
    if (!(event.relatedTarget instanceof Node) || !hovered.contains(event.relatedTarget)) clearHover();
  }, { passive: true });
}
