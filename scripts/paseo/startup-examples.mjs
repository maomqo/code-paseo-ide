import { mkdir, open, realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite, BridgeFault, hash, isDigest, number, readBounded, readHandle, readJson, requireThat,
  safeName, samePath } from "./common.mjs";

const repository = "https://github.com/Rice-dog/code-codex/releases/download";
const approvedHosts = new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]);
const limit = 32 * 1024 * 1024;

export class StartupExamples {
  #jobs = new Map();

  constructor(directory, manifest) {
    this.directory = directory;
    this.manifest = manifest;
  }

  async dispatch(operation, args) {
    if (operation === "status") {
      return [...this.#jobs].map(([id, job]) => ({ id, phase: job.phase, receivedBytes: job.received,
        totalBytes: job.example.size, ...(job.error && { error: job.error }) }));
    }
    const catalog = this.manifest ? await readJson(this.manifest, []) : [];
    const example = catalog.find(item => item.id === args.id);
    requireThat(example && /^[a-z][a-z0-9-]{0,63}$/.test(example.id) && /^startup-examples-v[0-9]+$/.test(example.releaseTag) &&
      isDigest(example.sha256) && number(example.size, 1, limit), "This startup example is unavailable.", "NOT_FOUND");
    const path = join(this.directory, `${example.id}.mp4`);
    if (operation === "download") {
      const existing = this.#jobs.get(example.id);
      if (existing?.phase === "downloading" || existing?.phase === "verifying") return existing.task;
      const job = { example, phase: "downloading", received: 0 };
      this.#jobs.set(example.id, job);
      job.task = this.#download(job, path).catch(error => {
        job.phase = "failed";
        job.error = error instanceof BridgeFault ? error.message : "The startup example could not be downloaded.";
        throw new BridgeFault("EXAMPLE_DOWNLOAD_FAILED", job.error);
      });
      return job.task;
    }
    requireThat(operation === "chunk" && this.#jobs.get(example.id)?.phase === "ready", "Download this example first.", "NOT_FOUND");
    const offset = number(args.offset, 0, example.size - 1);
    requireThat(samePath(await realpath(path), path) && (await stat(path)).size === example.size,
      "The startup example cache changed.", "CONFLICT");
    const handle = await open(path, "r");
    try {
      const bytes = await readHandle(handle, offset, Math.min(64 * 1024, example.size - offset));
      return { data: bytes.toString("base64"), nextOffset: offset + bytes.length, size: example.size };
    } finally { await handle.close(); }
  }

  async #download(job, path) {
    const { example } = job;
    const cached = await readBounded(path, example.size).then(({ bytes }) => hash(bytes) === example.sha256, () => false);
    if (!cached) {
      let url = new URL(`${repository}/${example.releaseTag}/${encodeURIComponent(safeName(example.asset))}`);
      let response;
      const signal = AbortSignal.timeout(200000);
      for (let redirects = 0; redirects <= 4; redirects++) {
        requireThat(url.protocol === "https:" && !url.port && !url.username && !url.password && approvedHosts.has(url.hostname),
          "Unexpected startup example download host.");
        response = await fetch(url, { redirect: "manual", signal });
        if (response.ok) break;
        const next = response.headers.get("location");
        await response.body?.cancel();
        requireThat(next && response.status >= 300 && response.status < 400, "Download is unavailable.");
        url = new URL(next, url);
      }
      requireThat(response?.ok && response.body, "Download redirect limit reached.");
      const pieces = [];
      const stream = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await stream.read();
          if (done) break;
          job.received += value.length;
          requireThat(job.received <= example.size, "The startup example exceeds the pinned size.");
          pieces.push(value);
        }
      } finally { await stream.cancel().catch(() => {}); }
      job.phase = "verifying";
      const bytes = Buffer.concat(pieces);
      requireThat(bytes.length === example.size && hash(bytes) === example.sha256, "The startup example failed integrity verification.");
      await mkdir(this.directory, { recursive: true });
      requireThat(samePath(await realpath(this.directory), this.directory), "Invalid startup example cache path.");
      await atomicWrite(path, bytes);
    }
    job.received = example.size;
    job.phase = "ready";
    return { ready: true };
  }
}
