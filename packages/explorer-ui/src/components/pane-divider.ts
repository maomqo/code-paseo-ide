// Lucian UX/UI Prompt #101 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#101
export const paneDividerStyles = `
  .pane-divider {
    position: absolute;
    inset-block: 0;
    z-index: 10;
    width: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: col-resize;
    touch-action: none;
    pointer-events: auto;
  }
  .pane-divider::before {
    content: "";
    position: absolute;
    inset-block: 0;
    inset-inline-start: 2px;
    width: 2px;
    background: transparent;
  }
  .pane-divider:is(:hover, :focus-visible, [data-dragging])::before {
    background: var(--cle-signal, #20744A);
  }
  .pane-divider:focus-visible { outline: none; }
`;

export const paseoPaneDividerStyles = `
  .pane-divider[data-window-no-drag] {
    inset-inline-end: 0;
    width: 10px;
    display: grid;
    place-items: center;
    -webkit-app-region: no-drag;
    user-select: none;
  }
  .pane-divider[data-window-no-drag]::before {
    position: static;
    width: 3px;
    height: 28px;
    border-radius: 999px;
    background: var(--cle-rule-focus);
    opacity: .55;
    transition: height 140ms ease, background 110ms ease, opacity 110ms ease;
  }
  .pane-divider[data-window-no-drag]:is(:hover, :focus-visible, [data-dragging])::before {
    background: var(--cle-signal);
    height: 52px;
    opacity: 1;
  }
`;

interface DividerWidths {
  current: number;
  minimum: number;
  maximum: number;
  initial: number;
}

export function attachPaneDivider(
  divider: HTMLElement,
  widths: () => DividerWidths,
  apply: (width: number) => void,
  commit: () => void = () => undefined,
): () => void {
  let drag: { id: number; x: number; width: number } | undefined;
  const sync = (): void => {
    const { current, minimum, maximum } = widths();
    divider.setAttribute('aria-valuenow', String(Math.round(current)));
    divider.setAttribute('aria-valuemin', String(minimum));
    divider.setAttribute('aria-valuemax', String(maximum));
  };
  const set = (width: number): void => {
    const { minimum, maximum } = widths();
    apply(Math.round(Math.max(minimum, Math.min(maximum, width))));
    sync();
  };
  divider.addEventListener('keydown', event => {
    const { current, minimum, maximum, initial } = widths();
    const step = event.shiftKey ? 32 : 8;
    const targets: Record<string, number> = {
      ArrowLeft: current - step, ArrowRight: current + step, Home: minimum, End: maximum, Escape: initial,
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    set(targets[event.key]!);
    commit();
  });
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    divider.focus({ preventScroll: true });
    divider.setPointerCapture(event.pointerId);
    divider.setAttribute('data-dragging', '');
    drag = { id: event.pointerId, x: event.clientX, width: widths().current };
    event.preventDefault();
  });
  divider.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId && divider.hasPointerCapture(event.pointerId)) {
      set(drag.width + event.clientX - drag.x);
    }
  });
  divider.addEventListener('lostpointercapture', () => {
    drag = undefined;
    divider.removeAttribute('data-dragging');
    commit();
  });
  return sync;
}
