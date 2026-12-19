import { paseoDesktopAdapter } from "../adapters/paseo-desktop";

export class PaseoRouteTracker {
  #cleanup: (() => void) | undefined;

  start(listener: (destination: string | null, homeView: boolean) => void): void {
    this.stop();
    let previous: string | null | undefined;
    const emit = () => {
      const next = paseoDesktopAdapter.activeThreadId();
      if (next === previous) return;
      previous = next;
      listener(next, true);
      window.dispatchEvent(new Event("code-codex:route"));
    };
    const push = history.pushState;
    const replace = history.replaceState;
    const pushWrapper: History["pushState"] = function (this: History, ...args) {
      push.apply(this, args);
      emit();
    };
    const replaceWrapper: History["replaceState"] = function (this: History, ...args) {
      replace.apply(this, args);
      emit();
    };
    history.pushState = pushWrapper;
    history.replaceState = replaceWrapper;
    window.addEventListener("popstate", emit);
    this.#cleanup = () => {
      window.removeEventListener("popstate", emit);
      if (history.pushState === pushWrapper) history.pushState = push;
      if (history.replaceState === replaceWrapper) history.replaceState = replace;
    };
    emit();
  }

  stop(): void {
    this.#cleanup?.();
    this.#cleanup = undefined;
  }
}
