// constants responsibility; original state keys, defaults and lifecycle retained.
import { CODEX_DARK_APPLY_TIMEOUT_MS } from "../../core/configuration/explorer";
import { isPaseoDesktop } from "../../adapters/paseo-desktop";



export function paseoTheme(doc: Document = document): "light" | "dark" {
  const root = doc.documentElement;
  if (root.matches(".light, .pluginLight")) return "light";
  if (root.matches(".pluginDark") || Array.from(root.classList).some(name => /^dark(?:[A-Z]|$)/.test(name))) return "dark";
  const view = doc.defaultView;
  const surface = view?.getComputedStyle(root).getPropertyValue("--colors-surface0").trim();
  if (surface && CSS.supports("color", surface)) {
    const context = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (context) {
      context.fillStyle = surface;
      context.fillRect(0, 0, 1, 1);
      const pixels = context.getImageData(0, 0, 1, 1).data;
      const linear = Array.from(pixels.slice(0, 3), channel => {
        const srgb = channel / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      });
      if (pixels[3]) return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722 < 0.5 ? "dark" : "light";
    }
  }
  return view?.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function codexDarkThemeApplied(): boolean {
  if (isPaseoDesktop()) return paseoTheme() === "dark";
  const root=document.documentElement;
  const dark=root.classList.contains("electron-dark")
    ||root.classList.contains("dark")
    ||root.dataset.theme==="dark";
  const light=root.classList.contains("electron-light")
    ||root.classList.contains("light")
    ||root.dataset.theme==="light";
  return dark&&!light;
}



export function waitForCodexDarkTheme(): Promise<void> {
  if (codexDarkThemeApplied()) return Promise.resolve();
  return new Promise((resolve,reject) => {
    let settled=false;
    let timer=0;
    let observer: MutationObserver|undefined;
    const cleanup=(): void => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
    const finish=(): void => {
      if(settled) return;
      settled=true;
      cleanup();
      resolve();
    };
    const check=(): void => {
      if(codexDarkThemeApplied()) finish();
    };
    observer=new MutationObserver(check);
    observer.observe(document.documentElement,{ attributes: true,attributeFilter: ["class","data-theme"] });
    timer=window.setTimeout(() => {
      if(settled) return;
      settled=true;
      cleanup();
      reject(new Error("Codex did not finish applying Dark appearance"));
    },CODEX_DARK_APPLY_TIMEOUT_MS);
    check();
  });
}
