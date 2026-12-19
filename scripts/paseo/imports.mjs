import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, mkdtemp, open, realpath, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { base64, number, pathParts, requireThat, safeName, samePath } from "./common.mjs";
import { ensureMissing, nodeEntry } from "./files.mjs";

const chunkSize = 48 * 1024;
const fileLimit = 512 * 1024 * 1024;
const totalLimit = 1024 * 1024 * 1024;

export class Imports {
  #jobs = new Map();

  async dispatch(workspace, phase, args) {
    if (phase === "begin") return this.#begin(workspace, args);
    const job = this.#jobs.get(args.sessionId);
    requireThat(job && job.workspace === workspace && workspace.live(), "Import session is no longer active.", "CANCELLED");
    requireThat(!job.running, "Import is busy.", "BUSY");
    job.running = true;
    try {
      if (phase === "abort") { await this.#discard(job); return { aborted: true }; }
      await this.#validateStage(job);
      if (phase === "directory" || phase === "file.begin") {
        requireThat(job.kind === "directory" && !job.file);
        const parts = pathParts(args.relativePath);
        requireThat(parts.length <= 40 && job.entries < 1024, "Import contains too many entries.", "TOO_MANY_ENTRIES");
        const path = join(job.payload, ...parts);
        const parent = join(job.payload, ...parts.slice(0, -1));
        requireThat(samePath(await realpath(parent), parent), "Import directory changed.", "ACCESS_DENIED");
        if (phase === "directory") {
          await mkdir(path);
          job.entries++;
          return { created: true };
        }
        await this.#open(job, path, args.sizeBytes);
        job.entries++;
        return { ready: true };
      }
      if (phase === "chunk") {
        const file = job.file;
        requireThat(file && args.offset === file.offset);
        const bytes = base64(args.dataBase64, chunkSize);
        requireThat(bytes.length > 0 && file.offset + bytes.length <= file.size);
        const { bytesWritten } = await file.handle.write(bytes, 0, bytes.length, file.offset);
        requireThat(bytesWritten === bytes.length, "Could not write the import chunk.", "INTERNAL");
        file.offset += bytesWritten;
        return { nextOffset: file.offset };
      }
      if (phase === "file.finish") {
        requireThat(job.file && job.file.offset === job.file.size, "Imported file is incomplete.");
        await job.file.handle.sync();
        await job.file.handle.close();
        job.file = undefined;
        return { finished: true };
      }
      requireThat(phase === "commit" && !job.file, "Imported content is incomplete.");
      const target = await workspace.locate(job.relativePath, { missing: true });
      await ensureMissing(target);
      await this.#validateStage(job);
      if (job.kind === "file") await link(job.payload, target);
      else await rename(job.payload, target);
      const entry = nodeEntry(job.relativePath, await lstat(target));
      await this.#discard(job);
      return { entry };
    } finally { job.running = false; }
  }

  async #begin(workspace, args) {
    requireThat(this.#jobs.size < 8, "Too many active imports.", "BUSY");
    requireThat(args.kind === "file" || args.kind === "directory");
    const name = safeName(args.name);
    const base = args.destinationParentRelativePath ?? "";
    const relativePath = base ? `${base}/${name}` : name;
    const parent = await workspace.locate(base, { allowRoot: true });
    await ensureMissing(await workspace.locate(relativePath, { missing: true }));
    const dir = await mkdtemp(join(parent, ".paseo-ide-import-"));
    const job = { id: randomUUID(), dir, parent, payload: join(dir, "payload"), kind: args.kind,
      relativePath, workspace, bytes: 0, entries: 1, running: false };
    this.#jobs.set(job.id, job);
    try {
      if (args.kind === "directory") await mkdir(job.payload);
      else await this.#open(job, job.payload, args.sizeBytes);
      return { sessionId: job.id, chunkSize };
    } catch (error) { await this.#discard(job); throw error; }
  }

  async #validateStage(job) {
    requireThat(samePath(await realpath(job.dir), job.dir) && samePath(await realpath(job.parent), job.parent),
      "The import staging directory changed.", "ACCESS_DENIED");
  }

  async #open(job, path, size) {
    number(size, 0, fileLimit);
    requireThat(job.bytes + size <= totalLimit, "The import exceeds 1 GB.", "TOO_LARGE");
    job.file = { handle: await open(path, "wx"), offset: 0, size };
    job.bytes += size;
  }

  async #discard(job) {
    this.#jobs.delete(job.id);
    await job.file?.handle.close().catch(() => {});
    try {
      await this.#validateStage(job);
      await rm(job.dir, { recursive: true, force: true });
    } catch { /* Cleanup may be blocked by Windows or a moved workspace. */ }
  }

  async dispose() { await Promise.all([...this.#jobs.values()].map(job => this.#discard(job))); }
}
