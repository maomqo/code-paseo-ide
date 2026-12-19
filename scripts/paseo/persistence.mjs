import { randomUUID } from "node:crypto";
import { appendFile, mkdir, open, readFile, readdir, realpath, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { atomicWrite, base64, BridgeFault, hash, isDigest, number, readBounded, readHandle, readJson,
  record, requireThat, samePath, serialQueue, writeJson } from "./common.mjs";

const scopes = new Set(["startup", "custom-background", "particle-image", "pixel-sculpt"]);
const fields = new Set(["blob", "file", "thumbnail"]);
const mediaLimit = 128 * 1024 * 1024;
const mediaChunk = 64 * 1024;
const ownedKey = key => key === "code-codex.surface-opacity.v1" || /^code-(codex|paseo):[a-zA-Z0-9_.:-]{1,110}$/.test(key) && !key.includes("lease");
const chooseLocale = value => value === "zh-CN" || value === "en";
const defaultLanguage = () => ({
  schema: 1, locale: Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh") ? "zh-CN" : "en",
  revision: 0, source: "system-default",
});

export class Persistence {
  #serial = serialQueue();
  #jobs = new Map();
  #run = randomUUID();

  constructor(data) {
    this.data = data;
  }

  async language() {
    const value = await readJson(join(this.data, "language.json"), null, 8192);
    return value?.schema === 1 && chooseLocale(value.locale) && Number.isSafeInteger(value.revision)
      ? value : defaultLanguage();
  }

  setLanguage(args) {
    return this.#serial(async () => {
      const current = await this.language();
      requireThat(chooseLocale(args.locale));
      requireThat(args.expectedRevision === current.revision, "The language preference changed.", "CONFLICT");
      const preference = { schema: 1, locale: args.locale, revision: current.revision + 1, source: "menu" };
      await writeJson(join(this.data, "language.json"), preference);
      return preference;
    });
  }

  async settings() {
    return { panelWidth: 256, collapsed: false, showHidden: true, showIgnored: true,
      ...(await readJson(join(this.data, "settings.json"), {}, 65536)) };
  }

  setSettings(args) {
    return this.#serial(async () => {
      const current = await this.settings();
      const patch = record(args.settings) ? args.settings : args;
      for (const key of ["collapsed", "showHidden", "showIgnored", "startupTransitionEnabled"]) {
        if (typeof patch[key] === "boolean") current[key] = patch[key];
      }
      if (patch.panelWidth !== undefined) current.panelWidth = number(patch.panelWidth, 180, 480);
      await writeJson(join(this.data, "settings.json"), current);
      return current;
    });
  }

  async preferences() {
    const values = await readJson(join(this.data, "preferences.json"), {}, 1024 * 1024);
    return Object.fromEntries(Object.entries(values).filter(([key, value]) => ownedKey(key) && typeof value === "string"));
  }

  async storage(args, owner) {
    const action = args.action;
    if (action === "settings.read") return this.preferences();
    return this.#serial(async () => {
      if (action === "settings.write" || action === "paseo.preference") {
        let next;
        const previous = await this.preferences();
        if (action === "settings.write") {
          requireThat(record(args.values));
          next = Object.fromEntries(Object.entries(previous).filter(([key]) => key.startsWith("code-paseo:")));
          for (const [key, value] of Object.entries(args.values)) {
            if (ownedKey(key) && !key.startsWith("code-paseo:") && typeof value === "string" && value.length <= 128 * 1024) next[key] = value;
          }
        } else {
          requireThat(typeof args.key === "string" && args.key.startsWith("code-paseo:") && ownedKey(args.key));
          requireThat(args.value === null || (typeof args.value === "string" && args.value.length <= 16384));
          next = previous;
          if (args.value === null) delete next[args.key];
          else next[args.key] = args.value;
        }
        requireThat(Buffer.byteLength(JSON.stringify(next)) < 1024 * 1024, "Settings exceed the size limit.", "TOO_LARGE");
        await writeJson(join(this.data, "preferences.json"), next);
        return { saved: true };
      }
      requireThat(scopes.has(args.scope), "Unsupported media scope.");
      const scope = join(this.data, "media", args.scope);
      if (action === "media.list") {
        await mkdir(scope, { recursive: true });
        const files = (await readdir(scope)).filter(name => /^[a-f0-9]{64}\.json$/.test(name)).slice(0, 2000);
        return (await Promise.all(files.map(name => readJson(join(scope, name), null, 256 * 1024)))).filter(Boolean);
      }
      requireThat(typeof args.id === "string" && args.id.length > 0 && args.id.length <= 200);
      const id = hash(Buffer.from(args.id));
      const manifest = join(scope, `${id}.json`);
      if (action === "media.delete") {
        await rm(manifest, { force: true });
        return { deleted: true };
      }
      if (action === "media.read") {
        requireThat(fields.has(args.field));
        const description = (await readJson(manifest, null))?.blobs?.[args.field];
        requireThat(description && isDigest(description.sha256), "Saved media is missing.", "NOT_FOUND");
        const offset = number(args.offset, 0, description.size - 1);
        const handle = await open(join(scope, `${description.sha256}.blob`), "r");
        try {
          const size = (await handle.stat()).size;
          requireThat(size === description.size, "Saved media size changed.", "CONFLICT");
          const bytes = await readHandle(handle, offset, Math.min(mediaChunk, size - offset));
          return { data: bytes.toString("base64"), offset, size };
        } finally { await handle.close(); }
      }
      return this.#transfer(action, args, owner, scope, manifest);
    });
  }

  async #transfer(action, args, owner, scope, manifest) {
    requireThat(typeof args.job === "string" && /^[a-f0-9]{32}$/.test(args.job));
    const key = `${owner}/${args.job}`;
    let job = this.#jobs.get(key);
    if (!job) {
      for (const expired of this.#jobs.values()) {
        if (Date.now() - expired.updated > 10 * 60 * 1000) {
          this.#jobs.delete(expired.key);
          await rm(expired.dir, { recursive: true, force: true });
        }
      }
      requireThat(action === "media.write" && this.#jobs.size < 24);
      const dir = join(this.data, "media-staging", randomUUID());
      await mkdir(dir, { recursive: true });
      job = { key, manifest, dir, offsets: new Map(), updated: Date.now() };
      this.#jobs.set(key, job);
    }
    requireThat(job.manifest === manifest);
    job.updated = Date.now();
    if (action === "media.write") {
      requireThat(fields.has(args.field));
      const offset = job.offsets.get(args.field) ?? 0;
      const bytes = base64(args.data, mediaChunk);
      requireThat(args.offset === offset && bytes.length > 0 && offset + bytes.length <= mediaLimit);
      const path = join(job.dir, args.field);
      if (offset === 0) await open(path, "wx").then(handle => handle.close());
      requireThat((await stat(path)).size === offset, "Media upload offset changed.", "CONFLICT");
      await appendFile(path, bytes);
      job.offsets.set(args.field, offset + bytes.length);
      return { written: bytes.length };
    }
    requireThat(action === "media.commit" && record(args.record) && record(args.blobs) &&
      Object.keys(args.blobs).length === job.offsets.size && Buffer.byteLength(JSON.stringify(args.record)) < 128 * 1024);
    try {
      await mkdir(scope, { recursive: true });
      for (const [field, info] of Object.entries(args.blobs)) {
        requireThat(job.offsets.has(field) && record(info) && isDigest(info.sha256) &&
          number(info.size, 1, mediaLimit) === job.offsets.get(field) && typeof info.type === "string" &&
          info.type.length <= 160 && (info.name === undefined || typeof info.name === "string" && info.name.length <= 255));
        const { bytes } = await readBounded(join(job.dir, field), mediaLimit);
        requireThat(bytes.length === info.size && hash(bytes) === info.sha256, "User media failed integrity verification.", "CONFLICT");
        await atomicWrite(join(scope, `${info.sha256}.blob`), bytes);
      }
      await writeJson(manifest, { id: args.id, record: args.record, blobs: args.blobs });
      return { saved: true };
    } finally {
      this.#jobs.delete(key);
      await rm(job.dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  release(owner) {
    return this.#serial(async () => {
      for (const [key, job] of this.#jobs) {
        if (!key.startsWith(owner + "/")) continue;
        this.#jobs.delete(key);
        await rm(job.dir, { recursive: true, force: true }).catch(() => {});
      }
    });
  }

  async diagnostic(operation, args, info) {
    const logfile = resolve(this.data, "diagnostics.jsonl");
    if (operation === "check") return { status: "passed", ...info };
    if (operation === "list") {
      const bytes = (await stat(logfile).catch(() => null))?.size ?? 0;
      return { runs: [{ id: this.#run, bytes, current: true }], currentRun: this.#run };
    }
    if (operation === "read") {
      requireThat(args.id === this.#run);
      return { text: JSON.stringify(info, null, 2) + "\n" + await readFile(logfile, "utf8").catch(() => "") };
    }
    requireThat(operation === "append" && Array.isArray(args.events) && args.events.length <= 256);
    return this.#serial(async () => {
      const clean = (value, limit = 90) => typeof value === "string" && /^[\p{L}\p{N} ._:-]+$/u.test(value) ? value.slice(0, limit) : undefined;
      const events = args.events.filter(record).map(event => JSON.stringify({ at: new Date().toISOString(),
        scope: clean(event.scope), action: clean(event.action), outcome: clean(event.outcome) })).join("\n") + "\n";
      await mkdir(dirname(logfile), { recursive: true });
      const current = (await stat(logfile).catch(() => null))?.size ?? 0;
      if (current + Buffer.byteLength(events) > 1024 * 1024) {
        const handle = await open(logfile, "r");
        let tail;
        try { tail = (await readHandle(handle, Math.max(0, current - 512 * 1024), Math.min(current, 512 * 1024))).toString("utf8"); }
        finally { await handle.close(); }
        await atomicWrite(logfile, tail.slice(tail.indexOf("\n") + 1) + events);
      } else await appendFile(logfile, events, { mode: 0o600 });
      return { accepted: args.events.length };
    });
  }
}
