import { createHash, randomUUID } from "node:crypto";
import { open, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";

export const textLimit = 64 * 1024;
export const chunkLimit = 256 * 1024;
export const hash = bytes => createHash("sha256").update(bytes).digest("hex");
export const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const record = value => Boolean(value && typeof value === "object" && !Array.isArray(value));

export class BridgeFault extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function requireThat(condition, message = "Invalid request.", code = "INVALID_REQUEST") {
  if (!condition) throw new BridgeFault(code, message);
}

export function fault(error) {
  if (error instanceof BridgeFault) return { code: error.code, message: error.message };
  switch (error?.code) {
    case "ENOENT": return { code: "NOT_FOUND", message: "The requested file or directory does not exist." };
    case "EACCES": case "EPERM": return { code: "ACCESS_DENIED", message: "Windows denied access to the requested path." };
    case "EEXIST": case "ENOTEMPTY": return { code: "ALREADY_EXISTS", message: "The destination already exists." };
    case "EBUSY": return { code: "BUSY", message: "The requested file is busy." };
    default: return { code: "INTERNAL", message: "Paseo IDE could not complete the request." };
  }
}

export function storagePaths(env = process.env) {
  const root = resolve(env.PASEO_IDE_HOME || resolve(env.LOCALAPPDATA || resolve(homedir(), "AppData", "Local"), "Programs", "Code-Paseo-IDE"));
  return {
    root, data: resolve(env.PASEO_IDE_DATA_DIR || resolve(root, "data")),
    plugins: resolve(env.PASEO_IDE_PLUGINS_DIR || resolve(root, "plugins")),
    paseoHome: resolve(env.PASEO_HOME || resolve(homedir(), ".paseo")),
  };
}

export function isInside(root, path, allowRoot = false) {
  const child = relative(root, path);
  return child ? !isAbsolute(child) && child !== ".." && !child.startsWith(".." + sep) : allowRoot;
}

export function safeName(value) {
  requireThat(typeof value === "string" && value.length > 0 && value.length <= 255 &&
    !/[<>:"/\\|?*\u0000-\u001f]/u.test(value) && !/[. ]$/u.test(value) &&
    !/^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(value.split(".")[0].trimEnd()),
  "Invalid file name.");
  return value;
}

export function pathParts(value, allowRoot = false) {
  requireThat(typeof value === "string" && value.length <= 4096, "Invalid workspace path.");
  if (value === "" && allowRoot) return [];
  return value.split("/").map(safeName);
}

export function number(value, min, max) {
  requireThat(Number.isSafeInteger(value) && value >= min && value <= max, "Invalid numeric argument.");
  return value;
}

export function base64(value, limit) {
  requireThat(typeof value === "string" && value.length <= Math.ceil(limit / 3) * 4 &&
    /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(value), "Invalid Base64 payload.");
  const bytes = Buffer.from(value, "base64");
  requireThat(bytes.length <= limit && bytes.toString("base64") === value, "Invalid Base64 payload.");
  return bytes;
}

export async function readBounded(path, max, { partial = false } = {}) {
  const handle = await open(path, "r");
  try {
    const meta = await handle.stat({ bigint: true });
    requireThat(meta.isFile(), "Expected a regular file.", "UNSUPPORTED_TYPE");
    requireThat(partial || meta.size <= BigInt(max), "File exceeds the size limit.", "TOO_LARGE");
    const length = Number(meta.size < BigInt(max) ? meta.size : BigInt(max));
    const bytes = await readHandle(handle, 0, length);
    requireThat(bytes.length === length && stamp(await handle.stat({ bigint: true })) === stamp(meta),
      "The file changed while it was being read.", "CONFLICT");
    return { meta, bytes };
  } finally { await handle.close(); }
}

export async function readHandle(handle, offset, length) {
  const buffer = Buffer.alloc(length);
  let total = 0;
  while (total < length) {
    const { bytesRead } = await handle.read(buffer, total, length - total, offset + total);
    if (!bytesRead) break;
    total += bytesRead;
  }
  return buffer.subarray(0, total);
}

export const stamp = info => `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
export const samePath = (a, b) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

export async function readJson(path, fallback, max = 8 * 1024 * 1024) {
  try { return JSON.parse((await readBounded(path, max)).bytes.toString("utf8").replace(/^\uFEFF/, "")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
}

export async function atomicWrite(path, bytes, verify, mode = 0o600) {
  const temp = resolve(dirname(path), `.paseo-ide-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, bytes, { flag: "wx", flush: true, mode });
    if (verify) await verify();
    await rename(temp, path);
  } finally { await rm(temp, { force: true }).catch(() => {}); }
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await atomicWrite(path, JSON.stringify(value));
}

export async function exists(path) {
  try { await stat(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

export function serialQueue() {
  let tail = Promise.resolve();
  return task => {
    const next = tail.then(task);
    tail = next.catch(() => {});
    return next;
  };
}
