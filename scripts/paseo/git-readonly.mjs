import { BridgeFault, number, pathParts, requireThat } from "./common.mjs";
import { run } from "./files.mjs";

const maxOutput = 4 * 1024 * 1024;
const validHash = value => typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
const fields = output => output.split("\0").slice(0, -1);

async function git(root, args, options = []) {
  // Do not inherit environment variables that can redirect the worktree,
  // select another index, inject configuration, or launch a shell helper.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, {
    GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", LC_ALL: "C",
  });
  try {
    return (await run("git", ["--no-pager", "--no-optional-locks", "--literal-pathspecs",
      "-c", "core.fsmonitor=false", "-c", "core.pager=cat", "-c", "log.showSignature=false", ...options, "-C", root, ...args], {
      env, timeout: 7000, maxBuffer: maxOutput, windowsHide: true, encoding: "utf8",
    })).stdout;
  } catch (error) {
    if (error.code === "ENOENT") throw new BridgeFault("GIT_UNAVAILABLE", "Git is unavailable.");
    if (/not a git repository/i.test(error.stderr || "")) throw new BridgeFault("NOT_GIT_REPOSITORY", "This workspace is not a Git repository.");
    if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw new BridgeFault("TOO_LARGE", "Git output exceeds the preview limit.");
    if (error.killed) throw new BridgeFault("TIMEOUT", "The Git read took too long.");
    throw new BridgeFault("GIT_ERROR", "Git could not read the requested history.");
  }
}

export async function gitRequest(root, operation, args) {
  await git(root, ["rev-parse", "--is-inside-work-tree"]);
  if (operation === "history") {
    const skip = number(args.skip ?? 0, 0, 100000);
    const limit = number(args.limit ?? 50, 1, 100);
    let branch = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]).then(x => x.trim()).catch(error => {
      if (error.code !== "GIT_ERROR") throw error;
      return "";
    });
    const detached = !branch;
    if (detached) branch = "Detached at " + (await git(root, ["rev-parse", "--short", "HEAD"])).trim();
    const text = await git(root, ["log", "-z", "--format=%H%x00%h%x00%an%x00%aI%x00%s",
      `--max-count=${limit + 1}`, `--skip=${skip}`, "--"]).catch(error => {
      if (error.code !== "GIT_ERROR") throw error;
      return git(root, ["rev-parse", "--verify", "HEAD"]).then(() => { throw error; }, () => "");
    });
    const values = fields(text);
    const commits = [];
    for (let i = 0; i + 4 < values.length; i += 5) {
      const [hash, shortHash, author, authoredAt, subject] = values.slice(i, i + 5);
      commits.push({ hash, shortHash, author, authoredAt, subject });
    }
    return { branch, detached, commits: commits.slice(0, limit), hasMore: commits.length > limit };
  }
  const hash = args.hash;
  requireThat(validHash(hash), "Invalid Git commit ID.");
  if (operation === "commit") {
    const [full, shortHash, author, authorEmail, authoredAt, message] = fields(await git(root, [
      "show", "--no-patch", "-z", "--format=%H%x00%h%x00%an%x00%ae%x00%aI%x00%B", hash, "--",
    ]));
    const changed = fields(await git(root, ["diff-tree", "--root", "--diff-merges=first-parent", "--no-commit-id", "--name-status", "-r", "-M",
      "--relative", "--no-ext-diff", "--no-textconv", "-z", hash, "--"]));
    const files = [];
    for (let i = 0; i + 1 < changed.length;) {
      const status = changed[i++];
      const first = changed[i++];
      if (status.startsWith("R") || status.startsWith("C")) {
        if (i < changed.length) files.push({ status, oldPath: first, path: changed[i++] });
      } else files.push({ status, path: first });
    }
    return { hash: full, shortHash, author, authorEmail, authoredAt, message, files: files.slice(0, 1000), filesTruncated: files.length > 1000 };
  }
  requireThat(operation === "diff");
  pathParts(args.path);
  const content = await git(root, ["show", "--format=", "--diff-merges=first-parent", "--relative", "--no-color",
    "--no-ext-diff", "--no-textconv", hash, "--", args.path]);
  return { path: args.path, content: content.slice(0, 512 * 1024), truncated: content.length > 512 * 1024 };
}

export async function worktreeChanges(root) {
  try {
    const filters = fields(await git(root, ["config", "--null", "--name-only", "--get-regexp", "^filter[.]"]).catch(error => {
      if (error.code === "GIT_ERROR") return "";
      throw error;
    }));
    const disabled = [...new Set(filters.map(key => key.split(".").slice(1, -1).join(".")))].flatMap(driver => [
      "-c", `filter.${driver}.clean=`, "-c", `filter.${driver}.process=`, "-c", `filter.${driver}.required=false`,
    ]);
    const raw = fields(await git(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=all"], disabled));
    const changes = new Map();
    for (let i = 0; i < raw.length; i++) {
      const status = raw[i].slice(0, 2);
      const path = raw[i].slice(3);
      if (/[RC]/.test(status)) {
        changes.set(path, "renamed");
        i++;
      } else {
        changes.set(path, status === "??" || status.includes("A") ? "added" : status.includes("D") ? "deleted" : "modified");
      }
    }
    return changes;
  } catch { return new Map(); }
}
