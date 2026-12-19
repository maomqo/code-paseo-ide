import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, realpath, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { BridgeDocument, createBridgeServices } from "./bridge.mjs";
import { BridgeFault, fault, readJson, record, requireThat, storagePaths } from "./common.mjs";
import { ownedLoopbackListener, paseoProcesses, readPaseoVersion } from "./windows-host.mjs";

const targetUrl = /^paseo:\/\/app\//;
const origin = "paseo://app";
const requestLimit = 96 * 1024;
const ownershipIntervalMs = 5000;
const startupIntervalMs = 80;
const startupWindowMs = 15000;
const monitorIntervalMs = 1500;

export function debugPort(value) {
  const port = Number(value);
  requireThat(/^\d{1,5}$/.test(String(value)) && Number.isInteger(port) && port >= 1 && port <= 65535,
    "A valid loopback debug port is required.");
  return port;
}

export function qualifiedTarget(item, port) {
  if (!record(item) || item.type !== "page" || typeof item.url !== "string" || !targetUrl.test(item.url) ||
      typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id)) return false;
  return item.webSocketDebuggerUrl === `ws://127.0.0.1:${port}/devtools/page/${item.id}`;
}

export async function listTargets(port, { signal } = {}) {
  const timeout = AbortSignal.timeout(2500);
  const response = await fetch(`http://127.0.0.1:${debugPort(port)}/json/list`, {
    redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  requireThat(response.ok, "The local CDP endpoint is unavailable.", "CDP_UNAVAILABLE");
  const reader = response.body.getReader();
  const bytes = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      requireThat(length <= 1024 * 1024, "The CDP target listing is too large.");
      bytes.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const pages = JSON.parse(Buffer.concat(bytes).toString("utf8"));
  requireThat(Array.isArray(pages), "Invalid CDP target listing.");
  return pages.filter(item => qualifiedTarget(item, port));
}

class Connection {
  #next = 0;
  #pending = new Map();
  #open;

  constructor(url, event, close) {
    this.ws = new WebSocket(url);
    this.#open = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.ws.close(); reject(Error("CDP WebSocket timeout.")); }, 4000);
      this.ws.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      this.ws.addEventListener("close", () => {
        clearTimeout(timer);
        reject(Error("CDP disconnected."));
        for (const pending of this.#pending.values()) pending.reject(Error("CDP disconnected."));
        this.#pending.clear();
        close();
      }, { once: true });
    });
    this.ws.addEventListener("error", () => this.ws.close());
    this.ws.addEventListener("message", message => {
      if (typeof message.data !== "string" || message.data.length > 4 * 1024 * 1024) return;
      let value;
      try { value = JSON.parse(message.data); } catch { return; }
      if (!record(value)) return;
      if (typeof value.id === "number") {
        const pending = this.#pending.get(value.id);
        if (!pending) return;
        this.#pending.delete(value.id);
        if (value.error) pending.reject(Error(`CDP command rejected: ${pending.method}`));
        else pending.resolve(value.result ?? {});
      } else if (typeof value.method === "string") event(value.method, value.params ?? {});
    });
  }

  async send(method, params = {}) {
    await this.#open;
    requireThat(this.ws.readyState === WebSocket.OPEN, "CDP disconnected.", "CDP_UNAVAILABLE");
    const id = ++this.#next;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(id);
        reject(Error(`CDP command timed out: ${method}`));
      }, 10000);
      this.#pending.set(id, {
        method,
        resolve: value => { clearTimeout(timeout); resolve(value); },
        reject: error => { clearTimeout(timeout); reject(error); },
      });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (error) { this.#pending.get(id)?.reject(error); this.#pending.delete(id); }
    });
  }

  close() { if (this.ws.readyState < WebSocket.CLOSING) this.ws.close(); }
}

function installRenderer(config) {
  if (window !== top || location.protocol !== "paseo:" || location.host !== "app" || !window.paseoDesktop) return false;
  const marker = Symbol.for("code-paseo:bridge-transport:v1");
  if (window[marker]?.token === config.token) return false;
  const existing = window[marker];
  const pending = new Map();
  const listeners = existing?.listeners ?? new Set();
  const send = window[config.transport];
  if (typeof send !== "function") return false;
  existing?.retire();
  let connected = true;
  const envelope = (kind, body) => {
    if (!connected) throw Error("Paseo IDE changed its connection.");
    send(JSON.stringify({ kind, body, token: config.token, pathname: location.pathname }));
  };
  const bridge = {
    request(req) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(req.id);
          reject(Error("The Paseo Bridge did not respond."));
        }, 320000);
        pending.set(req.id, { resolve, reject, timer });
        try { envelope("bridge", { ...req, token: config.token }); }
        catch (error) { clearTimeout(timer); pending.delete(req.id); reject(error); }
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const state = {
    token: config.token,
    listeners,
    receive(message) {
      if (!connected) return;
      if (message.kind === "disk") {
        window.dispatchEvent(new CustomEvent("code-codex:local-disk-reply", { detail: JSON.stringify(message.data) }));
      } else if (message.kind === "notification") {
        for (const listener of [...listeners]) listener(message.data);
      } else if (message.kind === "bridge") {
        const entry = pending.get(message.data.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(message.data.id);
        entry.resolve(message.data);
      }
    },
    retire() {
      connected = false;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(Error("The Paseo Bridge was replaced."));
      }
      pending.clear();
    },
  };
  window[marker] = state;
  window.__codeCodexBridgeV1 = bridge;
  window.__codeCodexLocalDiskV1 = input => envelope("disk", JSON.parse(input));
  const persistent = new Set(["code-paseo:interface-language", "code-paseo:auto-fold-native-explorer",
    "code-paseo:git-history-enabled", "code-paseo:editor-width"]);
  try {
    for (const [key, value] of Object.entries(config.preferences)) {
      if (persistent.has(key) && localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
    const write = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    let sequence = 0;
    const persist = (key, value) => {
      if (connected && persistent.has(key)) {
        void bridge.request({ id: `paseo-preference-${++sequence}`, token: config.token, method: "explorer.storage.request",
          params: { action: "paseo.preference", key, value } }).catch(() => {});
      }
    };
    Storage.prototype.setItem = function (key, value) {
      const output = write.call(this, key, value);
      if (this === localStorage) persist(String(key), String(value));
      return output;
    };
    Storage.prototype.removeItem = function (key) {
      const output = remove.call(this, key);
      if (this === localStorage) persist(String(key), null);
      return output;
    };
  } catch { /* The Bridge still works when browser storage is unavailable. */ }
  window.__CODE_CODEX_BOOTSTRAP__ = {
    token: config.token, binding: "__codeCodexBridgeV1", receiver: "__codeCodexPaseoReceiveV1",
    language: config.language, centralizedStorage: true, supported: true, compatible: true, version: config.version,
  };
  if (existing) queueMicrotask(() => state.receive({ kind: "notification", data: { method: "explorer.resync", params: {} } }));
  return true;
}

function bootstrapHook(binding) {
  if (window !== top || location.protocol !== "paseo:" || location.host !== "app") return;
  const ready = () => {
    if (window.paseoDesktop && typeof window[binding] === "function") window[binding]('{"kind":"ready"}');
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true });
  else ready();
}

class PageSession {
  #contexts = new Map();
  #mainFrame;
  #doc;
  #probing;
  #initialized = false;
  #bindingRegistered = false;
  #preloadRegistered = false;
  #closed = false;
  #transport = `__paseoTransport_${randomUUID().replaceAll("-", "")}`;
  #recentRequests = new Set();
  #inFlight = 0;

  constructor(page, services, bundle, closed, onError, onReady) {
    this.page = page;
    this.bundle = bundle;
    this.services = services;
    this.onError = onError;
    this.onReady = onReady;
    this.connection = new Connection(page.webSocketDebuggerUrl, (method, args) => this.#event(method, args), () => {
      this.close();
      closed();
    });
    this.ready = this.#start();
  }

  async #start() {
    await this.connection.send("Page.enable");
    const frames = await this.connection.send("Page.getFrameTree");
    const frame = frames.frameTree?.frame;
    requireThat(frame && targetUrl.test(frame.url), "CDP target is not the Paseo app.");
    this.#mainFrame = frame.id;
    await this.connection.send("Runtime.enable");
    this.#initialized = true;
    await this.refresh();
  }

  refresh() {
    if (!this.#initialized || this.#closed || this.#doc) return;
    if (!this.#probing) {
      this.#probing = this.#qualify().catch(error => this.onError(error.message)).finally(() => { this.#probing = undefined; });
    }
    return this.#probing;
  }

  async #evaluate(context, expression) {
    const answer = await this.connection.send("Runtime.evaluate", {
      ...(context.uniqueId ? { uniqueContextId: context.uniqueId } : { contextId: context.id }),
      expression, returnByValue: true, awaitPromise: false,
    });
    if (answer.exceptionDetails) throw new BridgeFault("RENDERER_ERROR", "Paseo rejected an injected operation.");
    return answer.result?.value;
  }

  async #qualify() {
    const context = [...this.#contexts.values()].findLast(candidate =>
      candidate.origin === origin && candidate.auxData?.isDefault === true && candidate.auxData.frameId === this.#mainFrame);
    if (!context) return;
    const trusted = await this.#evaluate(context,
      "window === top && location.protocol === 'paseo:' && location.host === 'app' && Boolean(window.paseoDesktop)");
    if (trusted !== true || !this.#contextLive(context)) return;
    if (!this.#bindingRegistered) {
      await this.connection.send("Runtime.addBinding", { name: this.#transport });
      this.#bindingRegistered = true;
      if (!this.#contextLive(context)) return;
    }
    if (!this.#preloadRegistered) {
      await this.connection.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(${bootstrapHook.toString()})(${JSON.stringify(this.#transport)})`,
      });
      this.#preloadRegistered = true;
      if (!this.#contextLive(context)) return;
    }
    const token = randomUUID();
    const transport = this.#transport;
    const live = () => this.#doc?.token === token && this.#contextLive(context);
    const model = new BridgeDocument(this.services, {
      live,
      evaluate: async source => {
        requireThat(live(), "The Paseo document changed.", "CANCELLED");
        return this.#evaluate(context, source);
      },
      reload: () => this.#evaluate(context, "location.reload()"),
      notify: (method, params) => void this.#deliver(live, context, token, "notification", { method, params }),
    });
    this.#doc = { model, token, context, live };
    try {
      const startup = await model.startup();
      if (!live()) return;
      const config = { ...startup, token, transport, version: this.services.info.uiVersion };
      await this.#evaluate(context, `if ((${installRenderer.toString()})(${JSON.stringify(config)})){\n${this.bundle}\n}`);
      if (live()) this.onReady(this.page.id);
    } catch (error) {
      if (live()) this.#retire();
      throw error;
    }
  }

  #contextLive(context) {
    return !this.#closed && this.#contexts.get(context.id) === context && context.origin === origin &&
      context.auxData?.isDefault === true && context.auxData.frameId === this.#mainFrame;
  }

  #event(method, args) {
    if (method === "Runtime.executionContextCreated" && record(args.context)) {
      const existing = this.#contexts.get(args.context.id);
      if (existing && existing === this.#doc?.context) this.#retire();
      if (args.context.origin === origin && args.context.auxData?.isDefault === true) {
        this.#contexts.set(args.context.id, args.context);
        void this.refresh();
      }
    } else if (method === "Runtime.executionContextsCleared") {
      this.#contexts.clear();
      this.#retire();
    } else if (method === "Runtime.executionContextDestroyed") {
      this.#contexts.delete(args.executionContextId);
      if (this.#doc?.context.id === args.executionContextId) this.#retire();
    } else if (method === "Page.frameNavigated" && args.frame && !args.frame.parentId) {
      this.#mainFrame = args.frame.id;
      if (!targetUrl.test(args.frame.url)) {
        this.#contexts.clear();
        this.#retire();
      } else void this.refresh();
    } else if (method === "Page.navigatedWithinDocument" && args.frameId === this.#mainFrame && typeof args.url === "string") {
      if (targetUrl.test(args.url)) {
        void this.#doc?.model.navigation(new URL(args.url).pathname).catch(error => this.onError(fault(error).message));
      }
    } else if (method === "Runtime.bindingCalled" && args.name === this.#transport) {
      const context = this.#contexts.get(args.executionContextId);
      if (!context || !this.#contextLive(context) || typeof args.payload !== "string" ||
          Buffer.byteLength(args.payload) > requestLimit) return;
      let payload;
      try { payload = JSON.parse(args.payload); } catch { return; }
      if (payload?.kind === "ready") return void this.refresh();
      void this.#request(context, payload).catch(error => this.onError(fault(error).message));
    }
  }

  async #request(context, value) {
    const active = this.#doc;
    if (!active || context !== active.context || value?.token !== active.token || !active.live()) return;
    const kind = value.kind;
    const body = value.body;
    if ((kind !== "bridge" && kind !== "disk") || !record(body) ||
        (kind === "bridge" && (typeof body.id !== "string" || body.id.length > 128 || body.token !== active.token)) ||
        (kind === "disk" && (!Number.isSafeInteger(body.id) || body.id < 0))) return;
    const id = body.id;
    const key = `${kind}:${id}`;
    if (this.#recentRequests.has(key)) return;
    this.#recentRequests.add(key);
    if (this.#recentRequests.size > 2048) this.#recentRequests.delete(this.#recentRequests.values().next().value);
    let response;
    this.#inFlight++;
    try {
      requireThat(this.#inFlight <= 24, "The Paseo Bridge is busy.", "BUSY");
      if (kind === "disk") {
        requireThat(record(body.args));
        response = { id, data: await this.services.localDisk(body.method, body.args) };
      } else {
        requireThat(record(body.params) && typeof value.pathname === "string" && value.pathname.length <= 4096);
        const routeSensitive = /^explorer\.(?:context|entry|list|preview|media|model|watch|git)(?:\.|$)/.test(body.method);
        const pathname = routeSensitive ? await this.#evaluate(context, "location.pathname") : value.pathname;
        requireThat(pathname === value.pathname && active.live(), "The Paseo route changed.", "CANCELLED");
        response = { id, ok: true, result: await active.model.dispatch(body.method, body.params, pathname) };
      }
    } catch (error) { response = { id, ...(kind === "bridge" && { ok: false }), error: fault(error) }; }
    finally { this.#inFlight--; }
    await this.#deliver(active.live, context, active.token, kind, response);
  }

  async #deliver(live, context, token, kind, data) {
    if (!live()) return;
    try {
      await this.#evaluate(context, `(()=>{const state=window[Symbol.for("code-paseo:bridge-transport:v1")];
        if(state?.token===${JSON.stringify(token)})state.receive(${JSON.stringify({ kind, data })});})()`);
    } catch { /* Navigation or a closing window may invalidate the reply target. */ }
  }

  #retire() {
    const doc = this.#doc;
    this.#doc = undefined;
    this.#recentRequests.clear();
    if (doc) void doc.model.dispose().catch(error => this.onError(fault(error).message));
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.#retire();
    this.#contexts.clear();
    this.connection.close();
  }
}

export class Supervisor {
  #pages = new Map();
  #poll;
  #closed = false;
  #verifiedAt = -Infinity;
  #verifyOwnership;

  constructor({ port, services, bundle, verifyOwnership, onError = () => {}, onReady = () => {} }) {
    this.port = debugPort(port);
    this.services = services;
    this.bundle = bundle.replace(/^\/\/# sourceMappingURL=.*$/m, "");
    this.#verifyOwnership = verifyOwnership;
    this.onError = onError;
    this.onReady = onReady;
  }

  get ownershipDueIn() {
    return Math.max(0, ownershipIntervalMs - (performance.now() - this.#verifiedAt));
  }

  sweep(signal, initialTargets) {
    if (this.#closed) return;
    this.#poll ??= this.#sweep(signal, initialTargets).finally(() => { this.#poll = undefined; });
    return this.#poll;
  }

  async #sweep(signal, initialTargets) {
    // The startup listing was fetched after verifying the listener. Recheck before opening any socket.
    if (!initialTargets && this.ownershipDueIn === 0) await this.#assertOwnership();
    if (this.#closed || signal?.aborted) return;
    let targets;
    try { targets = initialTargets ? initialTargets.filter(target => qualifiedTarget(target, this.port)) : await listTargets(this.port, { signal }); }
    catch (error) {
      // The endpoint must be rechecked before polling again after a failure.
      this.#verifiedAt = -Infinity;
      throw error;
    }
    if (this.#closed || signal?.aborted) return;
    // A valid target listing is not proof of who owns the listening socket.
    if (targets.some(target => !this.#pages.has(target.id))) await this.#assertOwnership();
    if (this.#closed || signal?.aborted) return;
    const active = new Set(targets.map(page => page.id));
    for (const [id, page] of this.#pages) {
      if (!active.has(id)) {
        page.close();
        this.#pages.delete(id);
      }
    }
    for (const target of targets) {
      if (this.#pages.has(target.id)) {
        void this.#pages.get(target.id).refresh();
        continue;
      }
      const page = new PageSession(target, this.services, this.bundle, () => {
        if (this.#pages.get(target.id) === page) this.#pages.delete(target.id);
      }, this.onError, this.onReady);
      this.#pages.set(target.id, page);
      void page.ready.catch(error => {
        this.onError(error.message);
        page.close();
      });
    }
  }

  async #assertOwnership() {
    let verified;
    try { verified = await this.#verifyOwnership(); }
    catch { verified = false; }
    if (!verified) {
      this.close();
      throw new BridgeFault("CDP_OWNERSHIP_LOST", "The debug port no longer belongs to the verified local Paseo process.");
    }
    this.#verifiedAt = performance.now();
  }

  close() {
    this.#closed = true;
    for (const page of this.#pages.values()) page.close();
    this.#pages.clear();
  }
}

export function processExists(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === "EPERM"; }
}

export async function monitorPaseo({ alive, sweep, signal, wait = () => delay(monitorIntervalMs, undefined, { signal }) }) {
  while (!signal.aborted && alive()) {
    try { await sweep(signal); }
    catch (error) {
      if (error.code === "CDP_OWNERSHIP_LOST") throw error;
    }
    if (!signal.aborted && alive()) await wait().catch(() => {});
  }
}

async function waitForDesktop({ port, alive, verifyOwnership, signal }) {
  let verifiedAt = -Infinity;
  while (!signal.aborted && alive()) {
    if (performance.now() - verifiedAt >= ownershipIntervalMs && await verifyOwnership().catch(() => false)) {
      verifiedAt = performance.now();
    }
    if (!signal.aborted && performance.now() - verifiedAt < ownershipIntervalMs) {
      const targets = await listTargets(port, { signal }).catch(() => {
        verifiedAt = -Infinity;
        return [];
      });
      if (targets.length) return targets;
    }
    await delay(startupIntervalMs, undefined, { signal }).catch(() => {});
  }
  throw Error("未能验证 Paseo 的本机调试端口。请查看 Paseo 窗口并通过 Paseo IDE 重新启动。");
}

async function claimSupervisor(data, port) {
  await mkdir(data, { recursive: true });
  const path = resolve(data, `cdp-${port}.pid`);
  for (let retry = 0; retry < 3; retry++) {
    try {
      const file = await open(path, "wx");
      try { await file.writeFile(String(process.pid)); } finally { await file.close(); }
      return async () => { if ((await readFile(path, "utf8").catch(() => "")).trim() === String(process.pid)) await unlink(path); };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const pid = Number((await readFile(path, "utf8").catch(() => "")).trim());
      if (Number.isSafeInteger(pid) && pid > 0) {
        if (processExists(pid)) return;
        await unlink(path).catch(() => {});
      } else await delay(200);
    }
  }
  throw Error("Could not acquire the Paseo IDE supervisor lock.");
}

async function main() {
  const [value, owner, bundled, executable, desktopWait] = process.argv.slice(2);
  const port = debugPort(value);
  const pid = Number(owner);
  const desktopWaitMs = Number(desktopWait);
  requireThat(Number.isSafeInteger(pid) && pid > 0 && processExists(pid), "The active Paseo process is unavailable.");
  requireThat(executable && Number.isInteger(desktopWaitMs) && desktopWaitMs > 0 && desktopWaitMs <= 25000,
    "Paseo Bridge requires an executable and a valid startup timeout.");
  const startedAt = performance.now();
  const alive = () => processExists(pid);
  const verifyOwnership = async () => alive() && ownedLoopbackListener(port, pid);
  const abort = new AbortController();
  process.once("SIGINT", () => abort.abort());
  process.once("SIGTERM", () => abort.abort());
  const desktopSignal = AbortSignal.any([abort.signal, AbortSignal.timeout(desktopWaitMs)]);
  const checkout = resolve(import.meta.dirname, "../..");
  const bundleReady = realpath(bundled || resolve(checkout, "packages/explorer-ui/dist")).then(async directory => {
    const [meta, source] = await Promise.all([
      readJson(resolve(directory, "ui-build.json")), readFile(resolve(directory, "explorer.js"), "utf8"),
    ]);
    requireThat(meta.host === "paseo", "Run npm.cmd run build:paseo before starting Paseo IDE.");
    return { directory, version: meta.version, source };
  });
  const [targets, bundle, hostVersion] = await Promise.all([
    paseoProcesses().then(processes => {
      requireThat(processes.some(process => process.pid === pid), "The active Paseo process could not be verified.");
      return waitForDesktop({ port, alive, verifyOwnership, signal: desktopSignal });
    }),
    bundleReady,
    readPaseoVersion(executable),
  ]);
  const paths = storagePaths();
  const release = await claimSupervisor(paths.data, port);
  // Status is an acknowledgement. Closing IPC does not own the supervisor lifetime.
  const announce = status => {
    if (process.connected && process.send) process.send({ status }, () => {});
  };
  if (!release) {
    requireThat(await verifyOwnership(), "The debug port does not belong to the verified local Paseo process.");
    announce("existing");
    return;
  }
  announce("desktop");
  let supervisor;
  try {
    const services = await createBridgeServices({ paths, distribution: resolve(bundle.directory, "plugins"), hostVersion,
      uiVersion: bundle.version, contextMenuSource: process.env.PASEO_IDE_CONTEXT_MENU_SOURCE || resolve(import.meta.dirname, "../LocalDiskContextMenu.cs") });
    let announced = false;
    supervisor = new Supervisor({
      port, services, bundle: bundle.source,
      verifyOwnership,
      onError: error => console.warn("Paseo IDE:", error),
      onReady: () => {
        if (announced) return;
        announced = true;
        announce("ready");
      },
    });
    let initialTargets = targets;
    await monitorPaseo({
      alive,
      sweep: signal => {
        const polling = supervisor.sweep(signal, initialTargets);
        initialTargets = undefined;
        return polling;
      },
      signal: abort.signal,
      wait: () => {
        const interval = !announced && performance.now() - startedAt < startupWindowMs ? startupIntervalMs : monitorIntervalMs;
        const ownershipDueIn = supervisor.ownershipDueIn;
        return delay(ownershipDueIn > 0 ? Math.min(interval, Math.ceil(ownershipDueIn)) : interval,
          undefined, { signal: abort.signal });
      },
    });
  } finally { supervisor?.close(); await release(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error("Paseo IDE:", error.message); process.exitCode = 1; });
}
