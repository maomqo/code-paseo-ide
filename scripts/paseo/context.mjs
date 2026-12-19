import { readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, parse } from "node:path";
import { readBounded, readJson, requireThat, samePath } from "./common.mjs";

const identity = value => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,511}$/.test(value);

export function paseoRoute(pathname) {
  const match = /^\/h\/([^/]+)\/(workspace|agent)\/([^/]+)(?:\/|$)/.exec(pathname);
  if (!match) return null;
  try {
    const serverId = decodeURIComponent(match[1]);
    const id = decodeURIComponent(match[3]);
    if (!identity(serverId) || !identity(id)) return null;
    return { serverId, kind: match[2], id };
  } catch { return null; }
}

export const routeKey = ({ serverId, kind, id }) =>
  `/h/${encodeURIComponent(serverId)}/${kind}/${encodeURIComponent(id)}`;

async function bounded(task, ms) {
  let timer;
  try {
    return await Promise.race([task, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("Paseo state lookup timed out.")), ms);
      timer.unref();
    })]);
  } finally { clearTimeout(timer); }
}

async function findAgent(paseoHome, id) {
  const dir = join(paseoHome, "agents");
  const filename = `${id}.json`;
  const direct = await readJson(join(dir, filename), undefined);
  if (direct?.id === id) return direct;
  const buckets = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const candidates = buckets.filter(entry => entry.isDirectory()).slice(0, 4096);
  for (let start = 0; start < candidates.length; start += 16) {
    const results = await Promise.all(candidates.slice(start, start + 16).map(async entry =>
      readJson(join(dir, entry.name, filename), undefined).catch(() => undefined)));
    const agent = results.find(item => item?.id === id);
    if (agent) return agent;
  }
}

export function makeContextResolver({ paseoHome, timeout = 4000 }) {
  return async function resolveContext(params, pathname) {
    const route = paseoRoute(pathname);
    requireThat(route && routeKey(route) === params.threadId &&
      route.serverId === params.paseo?.serverId && route.kind === params.paseo?.kind && route.id === params.paseo?.id,
    "This route has no bound local workspace.", "NO_CONTEXT");
    let resolved;
    try {
      resolved = await bounded((async () => {
        const serverId = (await readBounded(join(paseoHome, "server-id"), 1024)).bytes.toString("utf8").trim();
        if (!identity(serverId) || route.serverId !== serverId) return;
        const entries = await readJson(join(paseoHome, "projects", "workspaces.json"), [], 32 * 1024 * 1024);
        if (!Array.isArray(entries)) return;
        const agent = route.kind === "agent" ? await findAgent(paseoHome, route.id) : undefined;
        if (route.kind === "agent" && !agent) return;
        const workspace = entries.find(entry => entry?.workspaceId === (agent ? agent.workspaceId : route.id));
        const cwd = workspace?.cwd ?? agent?.cwd;
        if (!cwd || typeof cwd !== "string" || !isAbsolute(cwd) ||
            (process.platform === "win32" && !/^[a-z]:[\\/]/i.test(cwd))) return;
        const rootPath = await realpath(cwd);
        if (process.platform === "win32" && !/^[a-z]:[\\/]/i.test(rootPath)) return;
        if (!(await stat(rootPath)).isDirectory() || samePath(parse(rootPath).root, rootPath)) return;
        const rootName = parse(rootPath).base;
        return { rootPath, rootName, projectName: workspace?.displayName || workspace?.title || rootName };
      })(), timeout);
    } catch { /* Missing, inaccessible or inconsistent local daemon records. */ }
    requireThat(resolved, "This Paseo workspace is unavailable on this computer.", "NO_CONTEXT");
    return { ...resolved, threadId: params.threadId, compatible: true, local: true };
  };
}
