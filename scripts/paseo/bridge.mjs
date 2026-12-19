import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { access, mkdir, realpath } from "node:fs/promises";
import { BridgeFault, requireThat, storagePaths } from "./common.mjs";
import { makeContextResolver, paseoRoute, routeKey } from "./context.mjs";
import { makeLocalDisk, previewText, run, windowsPowerShell, WorkspaceFiles } from "./files.mjs";
import { gitRequest, worktreeChanges } from "./git-readonly.mjs";
import { Imports } from "./imports.mjs";
import { Persistence } from "./persistence.mjs";
import { openPluginCache } from "./plugin-cache.mjs";
import { StartupExamples } from "./startup-examples.mjs";

const workspaceOps = new Set([
  "list", "preview", "preview.save", "media.info", "media.chunk", "model.resource.info", "model.resource.chunk",
  "entry.create", "entry.rename", "entry.delete", "entry.move", "entry.copy", "entry.reveal",
  "git.history", "git.commit", "git.diff", "watch.start", "watch.stop",
]);
const methodsWithoutService = new Set([
  "update.startup", "update.check", "update.install",
  "installation.uninstall", "official.update.prepare", "login.startup.set", "host.updates.open", "feedback.open",
]);

export function windowsContextMenu(source) {
  let occupied = false;
  return async (path, args) => {
    requireThat(process.platform === "win32" && source, "The Windows context menu helper is unavailable.", "UNSUPPORTED");
    if (occupied) return false;
    occupied = true;
    try {
      await access(source);
      // The existing Windows desktop compatibility helper exposes IContextMenu.
      // Invoke it in a separate STA shell, never interpolate a user path into code.
      const { stdout } = await run(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-STA", "-Command",
        "$ErrorActionPreference='Stop'; $types=Add-Type -Path $env:PASEO_IDE_CONTEXT_SOURCE " +
        "-ReferencedAssemblies 'System.Windows.Forms','System.Drawing' -PassThru; " +
        "$entry=$types | Where-Object FullName -eq 'LocalDiskContextMenu' | Select-Object -First 1; " +
        "$result=$entry.GetMethod('Main',[Reflection.BindingFlags]'NonPublic,Static').Invoke($null,$null); " +
        "if ($result -gt 1) { exit $result }; Write-Output $result"], {
        env: { ...process.env, PASEO_IDE_CONTEXT_SOURCE: source, CODE_CODEX_CONTEXT_PATH: path,
          CODE_CODEX_CONTEXT_BACKGROUND: String(args.background === true),
          CODE_CODEX_CONTEXT_EXTENDED: String(args.extended === true), CODE_CODEX_CONTEXT_LANG: args.language === "zh" ? "zh" : "en" },
        timeout: 290000, windowsHide: true,
      });
      return stdout.trim() === "1";
    } catch {
      throw new BridgeFault("CONTEXT_MENU_FAILED", "Windows could not show the file menu.");
    } finally { occupied = false; }
  };
}

export async function createBridgeServices({
  paths = storagePaths(), distribution, contextMenuSource, localDiskOptions, workspaceOptions, hostVersion, uiVersion,
} = {}) {
  await mkdir(paths.data, { recursive: true });
  const persistence = new Persistence(await realpath(paths.data));
  const plugins = distribution ? await openPluginCache(distribution, paths.plugins) : undefined;
  const examples = new StartupExamples(resolve(persistence.data, "startup-examples"),
    distribution && resolve(distribution, "../startup-examples.json"));
  return {
    paths, workspaceOptions, persistence, plugins, examples,
    context: makeContextResolver({ paseoHome: paths.paseoHome }),
    localDisk: makeLocalDisk({ contextMenu: windowsContextMenu(contextMenuSource), ...localDiskOptions }),
    info: { host: "Paseo Desktop", hostVersion: hostVersion || "unknown", uiVersion, node: process.version, platform: process.platform },
  };
}

export class BridgeDocument {
  #workspace;
  #route;
  #revision = 0;
  #selection = 0;
  #disposed = false;
  #restart;
  #imports = new Imports();
  #gitStatus;

  constructor(services, hooks = {}) {
    this.services = services;
    this.id = randomUUID();
    this.notify = hooks.notify || (() => {});
    this.evaluate = hooks.evaluate;
    this.reload = hooks.reload;
    this.live = hooks.live || (() => true);
  }

  async startup() {
    const state = this.services.persistence;
    const [language, preferences] = await Promise.all([
      state.language().catch(() => ({ schema: 1, locale: "zh-CN", revision: 0, source: "system-default" })),
      state.preferences().catch(() => ({})),
    ]);
    return { language, preferences: Object.fromEntries(Object.entries(preferences).filter(([key]) => key.startsWith("code-paseo:"))) };
  }

  async #setContext(args, pathname) {
    const key = ++this.#selection;
    const route = paseoRoute(pathname);
    if (this.#workspace && route && this.#route === routeKey(route) && args.threadId === this.#route && args.reuseWorkspace === true) {
      const current = await this.services.context(args, pathname).catch(() => null);
      requireThat(key === this.#selection && !this.#disposed && this.live(), "The active route changed.", "CANCELLED");
      if (current?.rootPath === this.#workspace.root) {
        return { ...current, workspaceRevision: this.#revision, watching: this.#workspace.watch() };
      }
    }
    await this.#clearContext();
    const context = await this.services.context(args, pathname);
    requireThat(key === this.#selection && !this.#disposed && this.live(), "The active route changed.", "CANCELLED");
    const revision = ++this.#revision;
    this.#route = context.threadId;
    this.#workspace = new WorkspaceFiles(context.rootPath, this.notify,
      () => revision === this.#revision && !this.#disposed && this.live(), this.services.workspaceOptions);
    return { ...context, workspaceRevision: revision, watching: false };
  }

  async #clearContext() {
    this.#revision++;
    this.#route = undefined;
    this.#workspace?.stop();
    this.#workspace = undefined;
    this.#gitStatus = undefined;
    const imports = this.#imports;
    this.#imports = new Imports();
    await imports.dispose();
  }

  async navigation(pathname) {
    if (!this.#route) return;
    const route = paseoRoute(pathname);
    if (route && routeKey(route) === this.#route) return;
    ++this.#selection;
    await this.#clearContext();
  }

  async #workspaceRequest(method, args, pathname) {
    const workspace = this.#workspace;
    const current = paseoRoute(pathname);
    requireThat(workspace && current && routeKey(current) === this.#route && workspace.live(),
      "The current route has no bound workspace.", "NO_CONTEXT");
    let result;
    if (method === "list") {
      const settings = await this.services.persistence.settings();
      result = await workspace.list(args, settings);
      const now = Date.now();
      if (!this.#gitStatus || now - this.#gitStatus.time > 2000) {
        this.#gitStatus = { time: now, value: worktreeChanges(workspace.root) };
      }
      const changes = await this.#gitStatus.value;
      for (const entry of result.entries) {
        const change = changes.get(entry.relativePath);
        if (change) entry.change = change;
      }
    } else if (method === "preview") result = await previewText(await workspace.locate(args.relativePath));
    else if (method.startsWith("media.") || method.startsWith("model.resource.")) result = await workspace.media(method, args);
    else if (method.startsWith("git.")) result = await gitRequest(workspace.root, method.slice(4), args);
    else if (method === "watch.start") result = { watching: workspace.watch() };
    else if (method === "watch.stop") { workspace.stop(); result = { watching: false }; }
    else if (method === "entry.reveal") result = await workspace.reveal(await workspace.locate(args.relativePath, { allowRoot: true }));
    else if (method.startsWith("entry.import.")) result = await this.#imports.dispatch(workspace, method.slice("entry.import.".length), args);
    else result = await workspace.change(method, args);
    requireThat(workspace.live(), "The active route changed.", "CANCELLED");
    return result;
  }

  async dispatch(method, args = {}, pathname) {
    requireThat(!this.#disposed && this.live(), "The Paseo document is no longer active.", "CANCELLED");
    requireThat(typeof method === "string" && /^explorer\.[a-z]+(?:\.[a-z]+)*$/.test(method));
    const name = method.slice("explorer.".length);
    const { persistence, plugins, info, examples } = this.services;
    if (name === "context") return this.#setContext(args, pathname);
    if (name === "context.clear") {
      ++this.#selection;
      await this.#clearContext();
      return { cleared: true };
    }
    if (workspaceOps.has(name) || /^entry\.import\.(?:begin|abort|directory|file\.begin|chunk|file\.finish|commit)$/.test(name)) {
      return this.#workspaceRequest(name, args, pathname);
    }
    if (name.startsWith("runtime.")) return persistence.diagnostic(name.slice(8), args, info);
    if (name.startsWith("startup.examples.")) return examples.dispatch(name.slice("startup.examples.".length), args);
    if (name.startsWith("plugins.")) {
      requireThat(plugins, "The plugin distribution is unavailable.", "PLUGIN_UNAVAILABLE");
      switch (name) {
        case "plugins.status": return plugins.status();
        case "plugins.install": return plugins.install(args);
        case "plugins.cancel": return plugins.cancel(args.id);
        case "plugins.preview": return plugins.preview(args.id);
        case "plugins.load":
          requireThat(this.evaluate, "There is no qualified renderer.", "CANCELLED");
          return plugins.load(args.id, this.evaluate);
      }
    }
    switch (name) {
      case "settings.get": return persistence.settings();
      case "settings.set": return persistence.setSettings(args);
      case "storage.request": return persistence.storage(args, this.id);
      case "language.get": return { preference: await persistence.language() };
      case "language.set": {
        const preference = await persistence.setLanguage(args);
        this.notify("explorer.language.changed", { preference });
        return preference;
      }
      case "host.updates.status": case "host.updates.observe": case "host.updates.retry": case "host.updates.preference":
        return { enabled: false, scheduled: false, status: "manual", version: info.hostVersion,
          detail: "Paseo manages its own desktop updates." };
      case "window.transparency.set":
        if (args.enabled === false) return { enabled: false, background: "transparent" };
        throw new BridgeFault("UNSUPPORTED", "Paseo does not expose native window transparency to the IDE.");
      case "installation.open":
        if (process.platform !== "win32") return { opened: false };
        await mkdir(this.services.paths.root, { recursive: true });
        await run(resolve(process.env.SystemRoot || "C:/Windows", "explorer.exe"), [this.services.paths.root],
          { timeout: 5000, windowsHide: true }).catch(error => { if (error.code !== 1) throw error; });
        return { opened: true };
      case "installation.restart":
        requireThat(this.reload, "No Paseo renderer is attached.", "UNSUPPORTED");
        this.#restart = { value: randomUUID(), deadline: Date.now() + 20000 };
        return { scheduled: true, confirmation: this.#restart.value };
      case "installation.restart.confirm": {
        const restart = this.#restart;
        this.#restart = undefined;
        requireThat(restart && restart.deadline > Date.now() && args.confirmation === restart.value, "Restart confirmation expired.");
        setTimeout(() => {
          if (this.live()) void this.reload().catch(() => this.notify("explorer.installation.restart.failed", {}));
        }, 150).unref();
        return { scheduled: true };
      }
      case "welcome.consume": return { consumed: true };
      case "login.startup.get": return { supported: false, enabled: false, registered: false };
      case "feedback.status": return { status: "unavailable", open: false };
      case "feedback.logs": return { logs: [] };
      case "feedback.cancel": return { cancelled: true };
      case "accounts.request": case "lan.request": return { supported: false, enabled: false, status: "unavailable" };
      default:
        if (methodsWithoutService.has(name)) {
          throw new BridgeFault(name.startsWith("update.") ? "UPDATE_NOT_PUBLISHED" : "UNSUPPORTED",
            "This operation is unavailable in the local Paseo build.");
        }
        throw new BridgeFault("METHOD_NOT_FOUND", "The Paseo Bridge does not support this method.");
    }
  }

  async dispose() {
    this.#disposed = true;
    await Promise.all([this.#clearContext(), this.services.persistence.release(this.id)]);
  }
}
