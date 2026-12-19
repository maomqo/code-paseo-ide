import { mkdir, readFile, realpath, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { atomicWrite, BridgeFault, hash, isDigest, isInside, readBounded, readJson, requireThat,
  safeName, samePath, serialQueue, writeJson } from "./common.mjs";

const categories = new Set(["appearance", "file-preview", "developer-tools"]);
const assetLimit = 128 * 1024 * 1024;

function packagePath(root, description, asset) {
  const filename = asset.relativePath ?? asset.asset;
  requireThat(typeof filename === "string" && filename.length <= 300);
  const target = resolve(root, description.category, description.id, description.version, ...filename.split("/").map(safeName));
  requireThat(isInside(root, target));
  return target;
}

async function verifiedAsset(root, path, asset) {
  requireThat(samePath(await realpath(path), path) && isInside(root, path), "Plugin cache path changed.", "ACCESS_DENIED");
  const { bytes } = await readBounded(path, asset.size);
  requireThat(bytes.length === asset.size && hash(bytes) === asset.sha256, "Plugin asset failed integrity verification.", "PLUGIN_CACHE");
  return bytes;
}

export async function openPluginCache(distribution, cache) {
  const base = await realpath(distribution);
  const index = await readJson(resolve(base, "catalog.json"), []);
  requireThat(Array.isArray(index) && index.length <= 100, "Invalid plugin catalog.");
  for (const entry of index) {
    requireThat(/^[a-z][a-z0-9-]{0,63}$/.test(entry.id) && categories.has(entry.category) &&
      /^\d+\.\d+\.\d+$/.test(entry.version) && entry.api === 1, "Invalid plugin descriptor.");
    for (const asset of [entry, ...entry.resources ?? []]) {
      requireThat(isDigest(asset.sha256) && Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= assetLimit,
        "Invalid pinned plugin asset.");
    }
  }
  requireThat(new Set(index.map(entry => entry.id)).size === index.length, "Duplicate plugin ID.");
  await mkdir(cache, { recursive: true });
  return new PluginCache(index, base, await realpath(cache));
}

class PluginCache {
  #jobs = new Map();
  #installLane = serialQueue();

  constructor(catalog, distribution, cache) {
    this.catalog = catalog;
    this.distribution = distribution;
    this.cache = cache;
  }

  #plugin(id) {
    const item = this.catalog.find(plugin => plugin.id === id);
    if (!item) throw new BridgeFault("PLUGIN_UNAVAILABLE", "This plugin is unavailable in the Paseo build.");
    return item;
  }

  #manifest(plugin) { return resolve(this.cache, plugin.category, plugin.id, plugin.version, ".verified-release.json"); }
  #id(plugin) { return [plugin.api, plugin.version, plugin.sha256, plugin.resources?.map(asset => asset.sha256) ?? []]; }

  async #installed(plugin) {
    try {
      const manifest = this.#manifest(plugin);
      if (!samePath(await realpath(manifest), manifest)) return false;
      const receipt = await readJson(manifest, null, 8192);
      if (JSON.stringify(receipt) !== JSON.stringify(this.#id(plugin))) return false;
      const sizes = await Promise.all([plugin, ...plugin.resources ?? []].map(async asset =>
        (await stat(packagePath(this.cache, plugin, asset))).size === asset.size));
      return sizes.every(Boolean);
    } catch { return false; }
  }

  async status() {
    return Promise.all(this.catalog.map(async plugin => {
      const installed = await this.#installed(plugin);
      const job = this.#jobs.get(plugin.id);
      const total = [plugin, ...plugin.resources ?? []].reduce((sum, asset) => sum + asset.size, 0);
      return { id: plugin.id, category: plugin.category, installed, total, downloaded: installed ? total : job?.downloaded ?? 0,
        phase: job?.phase ?? (installed ? "installed" : "idle"), ...(job?.error && { error: job.error }) };
    }));
  }

  async install(args) {
    const ids = args.ids ?? [args.id];
    requireThat(Array.isArray(ids) && ids.length > 0 && ids.length <= this.catalog.length);
    const items = [...new Set(ids)].map(id => this.#plugin(id));
    const tasks = items.map(plugin => this.#queue(plugin));
    if (args.enqueueOnly === true) {
      for (const task of tasks) void task.catch(() => {});
      return { accepted: true };
    }
    await Promise.all(tasks);
    return { installed: true };
  }

  #queue(plugin) {
    const prior = this.#jobs.get(plugin.id);
    if (prior?.phase === "queued" || prior?.phase === "downloading") return prior.task;
    const job = { controller: new AbortController(), downloaded: 0, phase: "queued" };
    this.#jobs.set(plugin.id, job);
    job.task = this.#installLane(async () => {
      try {
        job.phase = "downloading";
        for (const asset of [plugin, ...plugin.resources ?? []]) {
          if (job.controller.signal.aborted) throw new BridgeFault("CANCELLED", "Plugin installation was cancelled.");
          const filename = (asset.relativePath ?? asset.asset).split("/").map(safeName);
          const source = resolve(this.distribution, plugin.category, plugin.id, ...filename);
          const bytes = await verifiedAsset(this.distribution, source, asset);
          const target = packagePath(this.cache, plugin, asset);
          await mkdir(dirname(target), { recursive: true });
          requireThat(samePath(dirname(target), await realpath(dirname(target))), "Plugin cache path changed.", "ACCESS_DENIED");
          await atomicWrite(target, bytes);
          job.downloaded += bytes.length;
        }
        if (job.controller.signal.aborted) throw new BridgeFault("CANCELLED", "Plugin installation was cancelled.");
        await writeJson(this.#manifest(plugin), this.#id(plugin));
        job.phase = "installed";
      } catch (error) {
        job.phase = job.controller.signal.aborted ? "cancelled" : "failed";
        job.error = error instanceof BridgeFault ? error.message : "Could not install the verified plugin files.";
        throw new BridgeFault(job.phase === "cancelled" ? "CANCELLED" : "PLUGIN_CACHE", job.error);
      }
    });
    return job.task;
  }

  cancel(id) {
    this.#jobs.get(this.#plugin(id).id)?.controller.abort();
    return { cancelled: true };
  }

  async preview(id) {
    const plugin = this.#plugin(id);
    const path = resolve(this.distribution, "../market-previews", `${plugin.id}.webm`);
    try {
      const { bytes } = await readBounded(path, 512 * 1024);
      return { data: bytes.toString("base64") };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new BridgeFault("PLUGIN_PREVIEW_ID", "This plugin has no background preview.");
    }
  }

  async load(id, evaluate) {
    const plugin = this.#plugin(id);
    requireThat(await this.#installed(plugin), "Install this plugin in Preview Market first.", "PLUGIN_NOT_INSTALLED");
    const resources = [];
    for (const asset of plugin.resources ?? []) {
      const bytes = await verifiedAsset(this.cache, packagePath(this.cache, plugin, asset), asset);
      resources.push({ asset, bytes });
    }
    const main = await verifiedAsset(this.cache, packagePath(this.cache, plugin, plugin), plugin);
    // Run only the verified package registration JS; its other assets are data.
    const pluginId = JSON.stringify(plugin.id);
    const version = JSON.stringify(plugin.version);
    await evaluate(`(()=>{const key=Symbol.for('code-codex:plugin-resources:v1');
      (window[key]??=new Map()).set(${pluginId},{version:${version},resources:new Map()});})()`);
    for (const { asset, bytes } of resources) {
      const name = JSON.stringify(asset.relativePath ?? asset.asset);
      const mime = asset.mimeType || ({ worker: "application/javascript", style: "text/css", wasm: "application/wasm" })[asset.kind] || "application/octet-stream";
      const target = `window[Symbol.for('code-codex:plugin-resources:v1')].get(${pluginId}).resources`;
      await evaluate(`void ${target}.set(${name},{kind:${JSON.stringify(asset.kind)},mimeType:${JSON.stringify(mime)},bytes:new Uint8Array(${bytes.length})})`);
      for (let offset = 0; offset < bytes.length; offset += 192 * 1024) {
        const data = bytes.subarray(offset, offset + 192 * 1024).toString("base64");
        await evaluate(`${target}.get(${name}).bytes.set(Uint8Array.from(atob(${JSON.stringify(data)}),c=>c.charCodeAt(0)),${offset})`);
      }
    }
    await evaluate(new TextDecoder("utf-8", { fatal: true }).decode(main));
    const registered = await evaluate(`(()=>{const id=${pluginId};const module=window[Symbol.for('code-codex:plugin-modules:v1')]?.get(id)
      ??window[Symbol.for('code-codex:background-modules:v1')]?.get(id);
      if(module?.api!==1||module.version!==${version})return false;
      (window[Symbol.for('code-codex:verified-plugin-modules:v1')]??=new Map()).set(id,
        {fingerprint:${JSON.stringify(JSON.stringify(this.#id(plugin)))},module});return true;})()`);
    requireThat(registered === true, "The verified plugin did not register its expected version.", "PLUGIN_CACHE");
    return { loaded: true };
  }
}
