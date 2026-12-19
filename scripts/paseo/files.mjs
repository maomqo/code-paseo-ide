import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { watch } from "node:fs";
import { cp, link, lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, join, relative, sep, win32 } from "node:path";
import { promisify } from "node:util";
import { base64, BridgeFault, chunkLimit, hash, isDigest, isInside, number, pathParts,
  readHandle, requireThat, safeName, samePath, serialQueue, stamp, textLimit } from "./common.mjs";

export const run = promisify(execFile);
export const windowsPowerShell = () => join(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
const windowsExplorer = () => join(process.env.SystemRoot || "C:/Windows", "explorer.exe");
const bom = Buffer.from([0xef, 0xbb, 0xbf]);
const textDecoder = new TextDecoder("utf-8", { fatal: true });
const modify = serialQueue();
const conflict = () => new BridgeFault("CONFLICT", "This file changed on disk. Your draft has been kept.");

async function checkedEntry(path, resolveAgain) {
  const info = await lstat(path, { bigint: true });
  requireThat(!info.isSymbolicLink(), "The path changed during the operation.", "ACCESS_DENIED");
  requireThat(samePath(await resolveAgain(), path), "The path changed during the operation.", "ACCESS_DENIED");
  return info;
}

async function directoryGuard(path, resolveAgain) {
  const original = await checkedEntry(path, resolveAgain);
  requireThat(original.isDirectory(), "Expected a parent directory.");
  return async () => ensureSameEntry(original, await checkedEntry(path, resolveAgain));
}

async function withFile(path, resolveAgain, read) {
  const entry = await checkedEntry(path, resolveAgain);
  requireThat(entry.isFile(), "Expected a regular file.", "UNSUPPORTED_TYPE");
  const handle = await open(path, "r");
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || stamp(before) !== stamp(entry) ||
        stamp(await checkedEntry(path, resolveAgain)) !== stamp(before)) throw conflict();
    const result = await read(handle, before);
    if (stamp(await handle.stat({ bigint: true })) !== stamp(before) ||
        stamp(await checkedEntry(path, resolveAgain)) !== stamp(before)) throw conflict();
    return result;
  } finally { await handle.close(); }
}

const fileInfo = (path, resolveAgain) => withFile(path, resolveAgain, (_file, info) => info);

function readRange(path, offset, size, expectedStamp, resolveAgain) {
  return withFile(path, resolveAgain, (handle, info) => {
    if (stamp(info) !== expectedStamp) throw conflict();
    return readHandle(handle, offset, size);
  });
}

function readTextBytes(path, resolveAgain, partial = false) {
  return withFile(path, resolveAgain, async (handle, meta) => {
    requireThat(partial || meta.size <= BigInt(textLimit), "File exceeds the size limit.", "TOO_LARGE");
    const length = Number(meta.size < BigInt(textLimit) ? meta.size : BigInt(textLimit));
    const bytes = await readHandle(handle, 0, length);
    if (bytes.length !== length) throw conflict();
    return { bytes, meta };
  });
}

function decodeText(bytes, truncated = false) {
  if (bytes.includes(0)) throw new BridgeFault("NOT_EDITABLE", "This file is not UTF-8 text.");
  try {
    // A fresh streaming decoder discards only a trailing, incomplete UTF-8
    // sequence when the read stops at the byte limit.
    return truncated ? new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true }) : textDecoder.decode(bytes);
  }
  catch { throw new BridgeFault("NOT_EDITABLE", "This file is not UTF-8 text."); }
}

function lineEnding(text) {
  const crlf = text.includes("\r\n");
  const rest = text.replaceAll("\r\n", "");
  if (rest.includes("\r") || (crlf && rest.includes("\n"))) return "mixed";
  return crlf ? "crlf" : rest.includes("\n") ? "lf" : "none";
}

export async function previewText(path, resolveAgain = () => realpath(path)) {
  const { bytes, meta } = await readTextBytes(path, resolveAgain, true);
  const sizeBytes = Number(meta.size);
  const truncated = sizeBytes > textLimit;
  let text;
  try {
    text = decodeText(bytes, truncated);
  } catch {
    return { kind: "unsupported", sizeBytes, truncated, reason: "binary" };
  }
  const ending = lineEnding(text);
  return {
    kind: "text", text, sizeBytes, truncated,
    editable: !truncated && ending !== "mixed",
    ...(!truncated && { version: hash(bytes), lineEnding: ending }),
  };
}

async function saveText(path, version, content, resolveAgain) {
  requireThat(isDigest(version), "Invalid file version.");
  let bytes = base64(content, textLimit);
  decodeText(bytes);
  const old = await readTextBytes(path, resolveAgain);
  if (hash(old.bytes) !== version) throw conflict();
  requireThat(lineEnding(decodeText(old.bytes)) !== "mixed", "Mixed line endings cannot be edited.", "NOT_EDITABLE");
  if (old.bytes.subarray(0, 3).equals(bom) && !bytes.subarray(0, 3).equals(bom)) bytes = Buffer.concat([bom, bytes]);
  requireThat(bytes.length <= textLimit, "This draft is larger than 64 KB.", "TOO_LARGE");
  const verifyOriginal = async () => {
    if (stamp(await checkedEntry(path, resolveAgain)) !== stamp(old.meta)) throw conflict();
  };
  const parent = dirname(path);
  const checkParent = await directoryGuard(parent, () => realpath(parent));
  const temp = join(parent, `.paseo-ide-${randomUUID()}.tmp`);
  const verifyTemp = info => checkedEntry(temp, () => realpath(temp)).then(actual => ensureSameEntry(info, actual));
  let created;
  try {
    await verifyOriginal();
    await checkParent();
    const handle = await open(temp, "wx", Number(old.meta.mode));
    try {
      created = await handle.stat({ bigint: true });
      await checkParent();
      await verifyTemp(created);
      await handle.writeFile(bytes);
      await handle.sync();
    } finally { await handle.close(); }
    await verifyOriginal();
    await checkParent();
    await verifyTemp(created);
    await rename(temp, path);
    await checkParent();
    ensureSameEntry(created, await checkedEntry(path, resolveAgain));
  } finally {
    if (created) {
      try {
        await checkParent();
        await verifyTemp(created);
        await unlink(temp);
      } catch { /* Leave an unverified staging path alone. */ }
    }
  }
  const saved = await readTextBytes(path, resolveAgain);
  if (!saved.bytes.equals(bytes)) throw conflict();
  return bytes;
}

export function makeLocalDisk({ roots, contextMenu, resolveDisk = windowsDiskPath } = {}) {
  let driveSnapshot;
  const localRoots = async () => {
    if (roots) return roots();
    if (!driveSnapshot || Date.now() >= driveSnapshot.expires) {
      driveSnapshot = { expires: Date.now() + 10000, value: windowsRoots() };
      const snapshot = driveSnapshot;
      void snapshot.value.catch(() => { if (driveSnapshot === snapshot) driveSnapshot = undefined; });
    }
    return driveSnapshot.value;
  };
  return async (method, args) => {
    if (method === "roots") return localRoots();
    requireThat(["list", "stat", "read", "save", "contextMenu"].includes(method));
    const input = resolveDisk(args.path);
    const drive = (await localRoots()).find(root => isInside(root, input, true));
    requireThat(drive, "The path is outside the allowed local drives.", "ACCESS_DENIED");
    const resolveInput = () => resolveLocalPath(input, drive);
    if (method === "contextMenu") {
      if (!contextMenu) return false;
      const path = await resolveInput();
      await checkedEntry(path, resolveInput);
      return contextMenu(input, args);
    }
    if (method === "list") {
      const offset = number(args.offset, 0, 100000000);
      const dir = await resolveInput();
      const before = await checkedEntry(dir, resolveInput);
      const entries = await readdir(dir, { withFileTypes: true });
      const sorted = entries.filter(entry => entry.isDirectory() || entry.isFile() || entry.isSymbolicLink())
        .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      const rows = (await Promise.all(sorted.slice(offset, offset + 250).map(async entry => {
        const path = join(input, entry.name);
        const resolved = entry.isSymbolicLink() ? await resolveLocalPath(path, drive).then(target => stat(target)).catch(() => undefined) : entry;
        if (!resolved) return undefined;
        return { name: entry.name, path, directory: resolved.isDirectory() };
      }))).filter(Boolean);
      ensureSameEntry(before, await checkedEntry(dir, resolveInput));
      return { rows, more: offset + 250 < sorted.length };
    }
    if (method === "stat") {
      const info = await fileInfo(await resolveInput(), resolveInput);
      return { size: Number(info.size), stamp: stamp(info) };
    }
    if (method === "read") {
      requireThat(typeof args.expectedStamp === "string" && args.expectedStamp.length < 256);
      return (await readRange(await resolveInput(), number(args.offset, 0, Number.MAX_SAFE_INTEGER),
        number(args.length, 0, chunkLimit), args.expectedStamp, resolveInput)).toString("base64");
    }
    return modify(async () => (await saveText(await resolveLocalPath(input, drive, true), args.version, args.content, resolveInput)).toString("base64"));
  };
}

async function resolveLocalPath(input, drive, allowMissing = false) {
  const check = path => {
    requireThat(isInside(drive, path, true), "The path resolves outside its local drive.", "ACCESS_DENIED");
    return path;
  };
  check(input);
  try {
    return check(await realpath(input));
  } catch (error) {
    if (!allowMissing || error.code !== "ENOENT") throw error;
    // A dangling link is an existing directory entry, not a new file.
    await ensureMissing(input);
    return check(join(check(await realpath(dirname(input))), basename(input)));
  }
}

function ensureSameEntry(before, after) {
  requireThat(before.dev === after.dev && before.ino === after.ino,
    "The file or directory was replaced during the operation.", "CONFLICT");
}

function windowsDiskPath(value) {
  requireThat(process.platform === "win32" && typeof value === "string" && /^[a-z]:[\\/]/i.test(value) &&
    value.length <= 32000 && !/[:\u0000]/u.test(value.slice(2)), "Expected an absolute Windows drive path.");
  const path = win32.normalize(value);
  for (const part of path.slice(3).split(/[\\/]/).filter(Boolean)) safeName(part);
  return path;
}

async function windowsRoots() {
  if (process.platform !== "win32") return [];
  const { stdout } = await run(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command",
    "[IO.DriveInfo]::GetDrives() | Where-Object DriveType -ne Network | ForEach-Object Name"],
  { timeout: 7000, windowsHide: true });
  return [...new Set(stdout.split(/\r?\n/).filter(path => /^[a-z]:\\$/i.test(path)))].sort();
}

export function nodeEntry(relativePath, info) {
  return { relativePath, name: relativePath.split("/").at(-1),
    kind: info.isSymbolicLink() ? "symlink" : info.isDirectory() ? "directory" : "file",
    ...(info.isSymbolicLink() && { inaccessible: true }),
  };
}

const types = {
  png: ["image", "image/png"], jpg: ["image", "image/jpeg"], jpeg: ["image", "image/jpeg"],
  gif: ["image", "image/gif"], webp: ["image", "image/webp"], bmp: ["image", "image/bmp"],
  ico: ["image", "image/x-icon"], avif: ["image", "image/avif"], svg: ["image", "image/svg+xml"],
  mp4: ["video", "video/mp4"], webm: ["video", "video/webm"], ogv: ["video", "video/ogg"],
  mov: ["video", "video/quicktime"], m4v: ["video", "video/mp4"],
  pdf: ["pdf", "application/pdf"], mp3: ["audio", "audio/mpeg"], wav: ["audio", "audio/wav"],
  flac: ["audio", "audio/flac"], m4a: ["audio", "audio/mp4"], ogg: ["audio", "audio/ogg"], aac: ["audio", "audio/aac"],
  docx: ["office", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xlsx: ["office", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["office", "application/vnd.ms-powerpoint"],
  pptx: ["office", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ipynb: ["notebook", "application/x-ipynb+json"], gltf: ["model", "model/gltf+json"], glb: ["model", "model/gltf-binary"],
};

function contentVersion(info) { return hash(Buffer.from(stamp(info))); }

export class WorkspaceFiles {
  #watch;
  #watchTimer;
  #changes = new Map();
  #mediaStamps = new Map();

  constructor(root, notify, live, { recycle = recycleEntry, reveal = revealEntry } = {}) {
    this.root = root;
    this.notify = notify;
    this.live = live;
    this.recycle = recycle;
    this.reveal = async path => {
      const resolveAgain = () => this.locate(relative(this.root, path).split(sep).join("/"), { allowRoot: true });
      const before = await checkedEntry(path, resolveAgain);
      const result = await reveal(path);
      ensureSameEntry(before, await checkedEntry(path, resolveAgain));
      return result;
    };
  }

  async locate(relativePath, { allowRoot = false, missing = false } = {}) {
    requireThat(this.live(), "The workspace changed.", "NO_CONTEXT");
    const parts = pathParts(relativePath, allowRoot);
    requireThat(!parts.some(name => /^\.git$/i.test(name)), "Git internal paths are excluded.", "ACCESS_DENIED");
    let current = this.root;
    requireThat(samePath(await realpath(current), current), "Workspace root changed.", "ACCESS_DENIED");
    for (let index = 0; index < parts.length; index++) {
      current = join(current, parts[index]);
      requireThat(isInside(this.root, current), "Path escaped the workspace.", "ACCESS_DENIED");
      const info = await lstat(current).catch(error => {
        if (missing && index === parts.length - 1 && error.code === "ENOENT") return undefined;
        throw error;
      });
      if (info) {
        requireThat(!info.isSymbolicLink(), "Symbolic links cannot escape the workspace.", "ACCESS_DENIED");
        const canonical = await realpath(current);
        requireThat(isInside(this.root, canonical) && samePath(canonical, current),
          "Symbolic links cannot escape the workspace.", "ACCESS_DENIED");
      } else {
        const parent = dirname(current);
        const canonical = await realpath(parent);
        requireThat(isInside(this.root, canonical, true) && samePath(canonical, parent),
          "The destination parent escaped the workspace.", "ACCESS_DENIED");
      }
    }
    requireThat(this.live(), "The workspace changed.", "NO_CONTEXT");
    return current;
  }

  async #parentGuard(relativePath) {
    const parent = pathParts(relativePath).slice(0, -1).join("/");
    const resolveAgain = () => this.locate(parent, { allowRoot: true });
    return directoryGuard(await resolveAgain(), resolveAgain);
  }

  async list(args, settings) {
    const relativePath = args.relativePath ?? "";
    const cursor = args.cursor === undefined ? 0 : Number(args.cursor);
    const offset = number(cursor, 0, 100000000);
    const limit = number(args.limit ?? 500, 1, 1000);
    const resolveAgain = () => this.locate(relativePath, { allowRoot: true });
    const dir = await resolveAgain();
    const before = await checkedEntry(dir, resolveAgain);
    const entries = (await readdir(dir, { withFileTypes: true }))
      .filter(entry => !/^\.git$/i.test(entry.name) && !entry.name.startsWith(".paseo-ide-") &&
        (settings.showHidden !== false || !entry.name.startsWith(".")))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    ensureSameEntry(before, await checkedEntry(dir, resolveAgain));
    return {
      entries: entries.slice(offset, offset + limit).map(entry => nodeEntry(relativePath ? `${relativePath}/${entry.name}` : entry.name, entry)),
      ...(offset + limit < entries.length && { nextCursor: String(offset + limit) }),
    };
  }

  async media(method, args) {
    const model = args.modelRelativePath;
    const resource = model !== undefined;
    const relativePath = resource ? resourcePath(model, args.resourceUri) : args.relativePath;
    if (resource) {
      requireThat(extname(model).toLowerCase() === ".gltf", "External resources require a glTF document.");
      const modelInfo = await fileInfo(await this.locate(model), () => this.locate(model));
      if (contentVersion(modelInfo) !== args.expectedModelVersion) throw conflict();
    }
    const type = types[extname(relativePath).slice(1).toLowerCase()];
    requireThat(resource || type, "No preview for this file type.", "UNSUPPORTED_TYPE");
    const resolveAgain = () => this.locate(relativePath);
    const path = await resolveAgain();
    const info = await fileInfo(path, resolveAgain);
    const sizeBytes = Number(info.size);
    requireThat(sizeBytes > 0 && sizeBytes <= 256 * 1024 * 1024, "File exceeds the preview limit.", "TOO_LARGE");
    const version = contentVersion(info);
    if (method.endsWith(".info")) {
      if (this.#mediaStamps.size > 200) this.#mediaStamps.clear();
      this.#mediaStamps.set(relativePath, stamp(info));
      const metadata = resource
        ? { mimeType: type && ["image/avif", "image/jpeg", "image/png", "image/webp"].includes(type[1]) ? type[1] : "application/octet-stream" }
        : { kind: type[0], mimeType: type[1] };
      return { ...metadata, sizeBytes, version,
        chunkSize: chunkLimit, chunkCount: Math.ceil(sizeBytes / chunkLimit) };
    }
    if (args.expectedVersion !== version || args.expectedSizeBytes !== sizeBytes || this.#mediaStamps.get(relativePath) !== stamp(info)) throw conflict();
    const offset = number(args.offset, 0, sizeBytes - 1);
    const length = number(args.length, 1, Math.min(chunkLimit, sizeBytes - offset));
    const bytes = await readRange(path, offset, length, stamp(info), resolveAgain);
    return { offset, dataBase64: bytes.toString("base64"), eof: offset + length === sizeBytes };
  }

  async change(method, args) {
    return modify(async () => {
      const entry = args.relativePath;
      if (method === "preview.save") {
        const checkParent = await this.#parentGuard(entry);
        const path = await this.locate(entry);
        const resolveAgain = async () => { await checkParent(); return this.locate(entry); };
        await saveText(path, args.expectedVersion, args.contentBase64, resolveAgain);
        this.#enqueue(entry, "modified");
        return previewText(path, resolveAgain);
      }
      if (method === "entry.create") {
        const base = args.parentRelativePath ?? "";
        const name = safeName(args.name);
        const child = base ? `${base}/${name}` : name;
        const checkParent = await this.#parentGuard(child);
        const path = await this.locate(child, { missing: true });
        requireThat(args.kind === "directory" || args.kind === "file");
        await checkParent();
        if (args.kind === "directory") await mkdir(path);
        else {
          const handle = await open(path, "wx");
          try { ensureSameEntry(await handle.stat({ bigint: true }), await checkedEntry(path, () => this.locate(child))); }
          finally { await handle.close(); }
        }
        await checkParent();
        const info = await checkedEntry(path, () => this.locate(child));
        this.#enqueue(child, "added");
        return { entry: nodeEntry(child, info) };
      }
      if (method === "entry.delete") {
        const checkParent = await this.#parentGuard(entry);
        const resolveAgain = () => this.locate(entry);
        const path = await resolveAgain();
        await checkParent();
        await checkedEntry(path, resolveAgain);
        await this.recycle(path);
        await checkParent();
        await this.locate(entry, { missing: true });
        await ensureMissing(path);
        this.#enqueue(entry, "deleted");
        return { deleted: true };
      }
      if (method === "entry.rename") {
        const components = pathParts(entry);
        const next = [...components.slice(0, -1), safeName(args.newName)].join("/");
        const checkParent = await this.#parentGuard(entry);
        const source = await this.locate(entry);
        const original = await checkedEntry(source, () => this.locate(entry));
        const target = await this.locate(next, { missing: true });
        await checkParent();
        ensureSameEntry(original, await checkedEntry(source, () => this.locate(entry)));
        await this.locate(next, { missing: true });
        if (!samePath(source, target)) await ensureMissing(target);
        await rename(source, target);
        await checkParent();
        const moved = await checkedEntry(target, () => this.locate(next));
        ensureSameEntry(original, moved);
        this.#enqueue(entry, "deleted");
        this.#enqueue(next, "added");
        return { entry: nodeEntry(next, moved) };
      }
      const singleMove = method === "entry.move" && args.sourcePaths === undefined;
      const sources = singleMove ? [entry] : args.sourcePaths;
      requireThat(Array.isArray(sources) && sources.length > 0 && sources.length <= 100);
      const directory = (singleMove ? args.destinationParentRelativePath : args.targetDirectory) ?? "";
      const resolveTargetDir = () => this.locate(directory, { allowRoot: true });
      const targetDir = await resolveTargetDir();
      const checkTargetDir = await directoryGuard(targetDir, resolveTargetDir);
      const plans = [];
      const destinations = new Set();
      for (const original of sources) {
        const resolveFrom = () => this.locate(original);
        const from = await resolveFrom();
        const checkSourceDir = await this.#parentGuard(original);
        const sourceInfo = await checkedEntry(from, resolveFrom);
        const name = basename(from);
        const toRelative = directory ? `${directory}/${name}` : name;
        const to = await this.locate(toRelative, { missing: true });
        requireThat(!isInside(from, to, true), "Cannot copy or move a folder into itself.");
        requireThat(!destinations.has(to.toLowerCase()), "Destination names must be distinct.");
        destinations.add(to.toLowerCase());
        await ensureMissing(to);
        plans.push({ from, to, original, toRelative, resolveFrom, checkSourceDir, sourceInfo });
      }
      const copy = method === "entry.copy";
      requireThat(!plans.some((plan, index) => plans.some((other, otherIndex) =>
        index !== otherIndex && isInside(plan.from, other.from))), "Nested entries must be copied or moved separately.");
      const done = [];
      let stage;
      let checkStage;
      try {
        if (copy) {
          await checkTargetDir();
          stage = await mkdtemp(join(targetDir, ".paseo-ide-copy-"));
          await checkTargetDir();
          checkStage = await directoryGuard(stage, () => realpath(stage));
          for (const [index, plan] of plans.entries()) {
            await plan.checkSourceDir();
            ensureSameEntry(plan.sourceInfo, await checkedEntry(plan.from, plan.resolveFrom));
            plan.staged = join(stage, String(index));
            await copyWithoutLinks(plan.from, plan.staged, async destination => {
              await checkTargetDir();
              await checkStage();
              const parent = dirname(destination);
              requireThat(isInside(stage, parent, true) && samePath(await realpath(parent), parent),
                "Copy staging path changed.", "ACCESS_DENIED");
            });
            await checkStage();
            plan.stagedInfo = await checkedEntry(plan.staged, () => realpath(plan.staged));
          }
        }
        for (const plan of plans) {
          await plan.checkSourceDir();
          ensureSameEntry(plan.sourceInfo, await checkedEntry(plan.from, plan.resolveFrom));
          await checkTargetDir();
          if (copy) {
            await checkStage();
            ensureSameEntry(plan.stagedInfo, await checkedEntry(plan.staged, () => realpath(plan.staged)));
          }
          await this.locate(plan.toRelative, { missing: true });
          await ensureMissing(plan.to);
          const source = plan.staged ?? plan.from;
          if (plan.stagedInfo?.isFile()) await link(source, plan.to);
          else await rename(source, plan.to);
          done.push(plan);
          await checkTargetDir();
          if (!copy) await plan.checkSourceDir();
          const published = await checkedEntry(plan.to, () => this.locate(plan.toRelative));
          ensureSameEntry(plan.stagedInfo ?? plan.sourceInfo, published);
          plan.entry = nodeEntry(plan.toRelative, published);
        }
      } catch (error) {
        // A completed copy remains visible for recovery; never remove a target
        // that another process could already have changed.
        if (!copy) for (const plan of done.reverse()) {
          try {
            await checkTargetDir();
            await plan.checkSourceDir();
            ensureSameEntry(plan.sourceInfo, await checkedEntry(plan.to, () => this.locate(plan.toRelative)));
            await this.locate(plan.original, { missing: true });
            await ensureMissing(plan.from);
            await rename(plan.to, plan.from);
            await plan.checkSourceDir();
            ensureSameEntry(plan.sourceInfo, await checkedEntry(plan.from, plan.resolveFrom));
          } catch { /* Refresh reveals any completed move. */ }
        }
        throw error;
      } finally {
        if (checkStage) {
          try {
            await checkTargetDir();
            await checkStage();
            await rm(stage, { recursive: true, force: true });
          } catch { /* Leave an unverified staging directory alone. */ }
        }
      }
      for (const plan of done) {
        if (!copy) this.#enqueue(plan.original, "deleted");
        this.#enqueue(plan.toRelative, "added");
      }
      return { entries: done.map(plan => plan.entry) };
    });
  }

  watch() {
    if (this.#watch) return true;
    try {
      this.#watch = watch(this.root, { recursive: true, persistent: false }, (_event, filename) => {
        if (!filename) return;
        const path = filename.replaceAll("\\", "/");
        if (path.split("/").some(name => /^\.git$/i.test(name) || name.startsWith(".paseo-ide-"))) return;
        this.#enqueue(path, "modified");
      });
      this.#watch.on("error", () => this.stop());
      return true;
    } catch { return false; }
  }

  #enqueue(path, kind) {
    if (!this.#watch || !this.live()) return;
    if (!this.#changes.has(path) && this.#changes.size >= 1024) return;
    if (kind !== "modified" || !this.#changes.has(path)) this.#changes.set(path, kind);
    clearTimeout(this.#watchTimer);
    this.#watchTimer = setTimeout(async () => {
      const paths = [...this.#changes];
      this.#changes.clear();
      const changes = await Promise.all(paths.map(async ([relativePath, kind]) => {
        try { return { relativePath, kind, node: nodeEntry(relativePath, await lstat(await this.locate(relativePath))) }; }
        catch (error) { return error.code === "ENOENT" || kind === "deleted" ? { relativePath, kind: "deleted" } : undefined; }
      }));
      const ready = changes.filter(Boolean);
      if (ready.length && this.live()) this.notify("explorer.changed", { changes: ready });
    }, 100);
    this.#watchTimer.unref();
  }

  stop() {
    this.#watch?.close();
    this.#watch = undefined;
    this.#changes.clear();
    clearTimeout(this.#watchTimer);
  }
}

function resourcePath(model, uri) {
  requireThat(typeof uri === "string" && !/[:?#\\]/.test(uri));
  const parts = pathParts(model).slice(0, -1);
  let decoded;
  try { decoded = decodeURIComponent(uri); } catch { throw new BridgeFault("INVALID_REQUEST", "Invalid model resource URI."); }
  for (const part of decoded.split("/")) {
    if (part === ".") continue;
    if (part === "..") {
      requireThat(parts.length > 0, "Model resource escaped the workspace.", "ACCESS_DENIED");
      parts.pop();
    } else parts.push(safeName(part));
  }
  return parts.join("/");
}

export async function ensureMissing(path) {
  try { await lstat(path); } catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw new BridgeFault("ALREADY_EXISTS", "The destination already exists.");
}

export async function copyWithoutLinks(from, to, checkDestination) {
  await cp(from, to, { recursive: true, force: false, errorOnExist: true,
    filter: async (source, destination) => {
      const info = await lstat(source);
      requireThat(!info.isSymbolicLink() && samePath(await realpath(source), source) &&
        (info.isDirectory() || info.isFile()) && !/^\.git$/i.test(basename(source)),
      "Copying symbolic links or Git metadata is unsupported.", "ACCESS_DENIED");
      await checkDestination(destination);
      return true;
    },
  });
}

async function recycleEntry(path) {
  requireThat(process.platform === "win32", "The Recycle Bin is unavailable.", "UNSUPPORTED");
  await run(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command",
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName Microsoft.VisualBasic; " +
    "$p=$env:PASEO_IDE_RECYCLE_PATH; $u=[Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs; " +
    "$b=[Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin; " +
    "if ([IO.Directory]::Exists($p)) {[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,$u,$b)} " +
    "else {[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,$u,$b)}"],
  { env: { ...process.env, PASEO_IDE_RECYCLE_PATH: path }, windowsHide: true, timeout: 10000 });
}

async function revealEntry(path) {
  requireThat(process.platform === "win32", "File Explorer is unavailable.", "UNSUPPORTED");
  try { await run(windowsExplorer(), ["/select,", path], { timeout: 5000, windowsHide: true }); }
  catch (error) { if (error.code !== 1) throw error; }
  return { revealed: true };
}
