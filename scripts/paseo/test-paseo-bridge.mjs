import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createContext, runInContext } from "node:vm";
import { createBridgeServices } from "./bridge.mjs";
import { hash, isInside } from "./common.mjs";
import { gitRequest } from "./git-readonly.mjs";
import { listTargets, monitorPaseo, qualifiedTarget, Supervisor } from "./paseo-bridge-supervisor.mjs";
import { chooseLaunch, parseStartOptions } from "./start-paseo-ide.mjs";
import { parseNetstatLoopbackListener, parsePaseoProcess, readPaseoVersion, splitWindowsCommandLine } from "./windows-host.mjs";

const workspacePath = "/h/local-server/workspace/project-a";
const portOf = server => server.address().port;
const checks = [];
function passed(text) { checks.push(text); }

function sendFrame(socket, value) {
  const payload = Buffer.from(JSON.stringify(value));
  const header = Buffer.alloc(payload.length < 126 ? 2 : payload.length <= 65535 ? 4 : 10);
  header[0] = 0x81;
  if (header.length === 2) header[1] = payload.length;
  if (header.length === 4) { header[1] = 126; header.writeUInt16BE(payload.length, 2); }
  if (header.length === 10) { header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
  socket.write(Buffer.concat([header, payload]));
}

function receiveFrames(socket, initial, callback) {
  let buffered = Buffer.alloc(0);
  const consume = chunk => {
    buffered = Buffer.concat([buffered, chunk]);
    while (buffered.length >= 2) {
      const opcode = buffered[0] & 15;
      const masked = (buffered[1] & 128) !== 0;
      const marker = buffered[1] & 127;
      const header = marker < 126 ? 2 : marker === 126 ? 4 : 10;
      if (buffered.length < header + (masked ? 4 : 0)) return;
      const size = marker < 126 ? marker : marker === 126 ? buffered.readUInt16BE(2) : Number(buffered.readBigUInt64BE(2));
      const start = header + (masked ? 4 : 0);
      if (buffered.length < start + size) return;
      const payload = Buffer.from(buffered.subarray(start, start + size));
      if (masked) for (let index = 0; index < size; index++) payload[index] ^= buffered[header + index % 4];
      buffered = buffered.subarray(start + size);
      if (opcode === 8) { socket.end(Buffer.from([0x88, 0])); return; }
      if (opcode === 1) callback(JSON.parse(payload));
    }
  };
  socket.on("data", consume);
  if (initial.length) consume(initial);
}

async function mockCDP() {
  const attached = [];
  const commands = [];
  const sockets = new Set();
  const targets = [
    { id: "host", type: "page", url: "paseo://app" + workspacePath },
    { id: "lookalike", type: "page", url: "paseo://app/" },
    { id: "view", type: "webview", url: "paseo://app/" },
    { id: "external", type: "page", url: "https://example.invalid/" },
    { id: "spoof", type: "page", url: "paseo://app.evil.invalid/" },
    { id: "socket-spoof", type: "page", url: "paseo://app/", webSocketDebuggerUrl: "ws://example.invalid:9000/devtools/page/socket-spoof" },
  ];
  const contexts = new Map();
  const server = createServer((request, response) => {
    if (request.url !== "/json/list") { response.writeHead(404).end(); return; }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(targets.map(target => ({
      webSocketDebuggerUrl: `ws://127.0.0.1:${portOf(server)}/devtools/page/${target.id}`, ...target,
    }))));
  });
  server.on("upgrade", (request, socket, head) => {
    const target = request.url.split("/").at(-1);
    attached.push(target);
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    const key = request.headers["sec-websocket-key"];
    const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const signals = new EventTarget();
    class Storage {
      #values = new Map();
      getItem(key) { return this.#values.get(key) ?? null; }
      setItem(key, value) { this.#values.set(String(key), String(value)); }
      removeItem(key) { this.#values.delete(String(key)); }
    }
    const env = {
      paseoDesktop: target === "host" ? {} : undefined, Storage, localStorage: new Storage(), errors: [],
      setTimeout, clearTimeout, queueMicrotask, atob, CustomEvent,
      location: { protocol: "paseo:", host: "app", pathname: workspacePath, reload() { env.reloaded = true; } },
      dispatchEvent: signals.dispatchEvent.bind(signals), addEventListener: signals.addEventListener.bind(signals),
      removeEventListener: signals.removeEventListener.bind(signals),
    };
    env.window = env;
    env.top = env;
    const vm = createContext(env);
    const emit = (method, params) => sendFrame(socket, { method, params });
    let binding;
    contexts.set(target, { env, emit, binding: () => binding, evaluate: expression => runInContext(expression, vm) });
    receiveFrames(socket, head, message => {
      const { id, method, params } = message;
      commands.push({ target, method, params });
      let result = {};
      if (method === "Page.getFrameTree") result = { frameTree: { frame: { id: "main", url: `paseo://app${workspacePath}` } } };
      if (method === "Runtime.enable") {
        emit("Runtime.executionContextCreated", { context: { id: 10, uniqueId: "main-context", origin: "paseo://app", auxData: { isDefault: true, frameId: "main" } } });
        emit("Runtime.executionContextCreated", { context: { id: 11, uniqueId: "child-context", origin: "paseo://app", auxData: { isDefault: true, frameId: "child" } } });
        emit("Runtime.executionContextCreated", { context: { id: 12, uniqueId: "isolated-context", origin: "paseo://app", auxData: { isDefault: false, frameId: "main" } } });
      }
      if (method === "Runtime.addBinding") {
        binding = params.name;
        env[binding] = payload => emit("Runtime.bindingCalled", { name: binding, payload, executionContextId: 10 });
      }
      if (method === "Page.addScriptToEvaluateOnNewDocument") result = { identifier: "preload-1" };
      if (method === "Runtime.evaluate") {
        try {
          assert.equal(params.uniqueContextId, "main-context");
          result = { result: { value: runInContext(params.expression, vm, { timeout: 1500 }) } };
        } catch (error) {
          env.errors.push(error.message);
          result = { exceptionDetails: { text: error.message } };
        }
      }
      sendFrame(socket, { id, result });
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { port: portOf(server), contexts, commands, attached, targets, sockets, close() {
    for (const socket of sockets) socket.destroy();
    server.closeAllConnections();
    server.close();
  } };
}

async function until(predicate, message) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await predicate()) return;
    await delay(25);
  }
  assert.fail(message);
}

const root = await mkdtemp(join(tmpdir(), "paseo-ide-fixture-"));
const drive = join(root, "disk");
const otherDrive = join(root, "other-disk");
const workspace = join(drive, "workspace");
const paseoHome = join(root, "paseo");
const source = join(workspace, "fixture.ts");
const original = "export const number = 1;\r\n";
let mock;
let supervisor;
const contextMenus = [];
try {
  await mkdir(workspace, { recursive: true });
  await mkdir(otherDrive);
  await mkdir(join(paseoHome, "projects"), { recursive: true });
  await mkdir(join(paseoHome, "agents", "bucket"), { recursive: true });
  await writeFile(join(paseoHome, "server-id"), "local-server\n");
  await writeFile(join(paseoHome, "projects", "workspaces.json"), JSON.stringify([{ workspaceId: "project-a", cwd: workspace, displayName: "Fixture" }]));
  await writeFile(join(paseoHome, "agents", "bucket", "agent-a.json"), JSON.stringify({ id: "agent-a", workspaceId: "project-a", cwd: workspace }));
  await writeFile(source, original);
  await writeFile(join(root, "outside.txt"), "outside");
  const checkout = resolve(import.meta.dirname, "../..");
  const dist = resolve(checkout, "packages/explorer-ui/dist");
  mock = await mockCDP();
  const services = await createBridgeServices({
    paths: { root, paseoHome, data: join(root, "data"), plugins: join(root, "plugins") },
    distribution: join(dist, "plugins"), uiVersion: "0.7.26", hostVersion: "0.21.5",
    localDiskOptions: {
      roots: () => [drive, otherDrive],
      resolveDisk: path => resolve(path),
      contextMenu: (path, args) => { contextMenus.push({ path, args }); return true; },
    },
    workspaceOptions: { recycle: async path => { assert.ok(isInside(workspace, path)); await rm(path); } },
  });
  let owned = true;
  const supervisorOptions = {
    port: mock.port, services, bundle: "window.fixtureInjected=(window.fixtureInjected||0)+1;",
    verifyOwnership: async () => owned,
  };
  supervisor = new Supervisor(supervisorOptions);
  const initialTargets = await listTargets(mock.port);
  const unqualified = { id: "startup-unqualified", type: "page", url: "https://example.invalid/",
    webSocketDebuggerUrl: `ws://127.0.0.1:${mock.port}/devtools/page/startup-unqualified` };
  await supervisor.sweep(undefined, [...initialTargets, unqualified]);
  await until(() => mock.contexts.get("host")?.env.fixtureInjected === 1, "Qualified Paseo page was not injected");
  await supervisor.sweep();
  assert.equal(mock.contexts.get("host").env.fixtureInjected, 1);
  assert.deepEqual(mock.attached.sort(), ["host", "lookalike"]);
  assert.equal(mock.contexts.get("lookalike").env.fixtureInjected, undefined);
  assert.equal(mock.contexts.get("lookalike").env.__codeCodexBridgeV1, undefined);
  assert.ok(mock.commands.some(command => command.target === "host" && command.method === "Page.addScriptToEvaluateOnNewDocument"));
  assert.equal(qualifiedTarget({ type: "page", id: "x", url: "paseo://app/", webSocketDebuggerUrl: `ws://127.0.0.1:${mock.port}/devtools/page/y` }, mock.port), false);
  passed("Only the local default top-level Paseo context receives the capability");

  const host = mock.contexts.get("host");
  const env = host.env;
  const token = env.__CODE_CODEX_BOOTSTRAP__.token;
  let next = 0;
  const bridge = async (method, params = {}) => {
    const id = `test-${++next}`;
    const result = await env.__codeCodexBridgeV1.request({ id, method, token, params });
    assert.equal(result.id, id);
    if (!result.ok) throw Object.assign(new Error(result.error.message), { code: result.error.code });
    return JSON.parse(JSON.stringify(result.result));
  };
  const disk = async (method, args = {}) => {
    const id = ++next;
    let listener;
    const promise = new Promise((resolve, reject) => {
      listener = event => {
        const reply = JSON.parse(event.detail);
        if (reply.id !== id) return;
        if (reply.error) reject(Object.assign(Error(reply.error.message), { code: reply.error.code }));
        else resolve(reply.data);
      };
      env.addEventListener("code-codex:local-disk-reply", listener);
    });
    env.__codeCodexLocalDiskV1(JSON.stringify({ id, method, args }));
    try { return await promise; }
    finally { env.removeEventListener("code-codex:local-disk-reply", listener); }
  };
  const unauthorizedId = "test-unauthorized";
  for (const executionContextId of [10, 11, 12]) {
    host.emit("Runtime.bindingCalled", { name: host.binding(), executionContextId,
      payload: JSON.stringify({ kind: "bridge", token: executionContextId === 10 ? "forged" : token, pathname: workspacePath,
        body: { id: unauthorizedId, token, method: "explorer.storage.request", params: { action: "paseo.preference", key: "code-paseo:test", value: "forged" } } }),
    });
  }

  const workspaceContext = { threadId: workspacePath, paseo: { serverId: "local-server", kind: "workspace", id: "project-a" } };
  const context = await bridge("explorer.context", workspaceContext);
  assert.equal(context.threadId, workspacePath);
  assert.equal(context.rootPath.toLowerCase(), workspace.toLowerCase());
  assert.equal(context.local, true);
  assert.equal((await services.persistence.preferences())["code-paseo:test"], undefined);
  env.location.pathname = "/h/remote-server/workspace/project-a";
  await assert.rejects(bridge("explorer.context", { threadId: env.location.pathname, paseo: {
    serverId: "remote-server", kind: "workspace", id: "project-a" } }), { code: "NO_CONTEXT" });
  await assert.rejects(bridge("explorer.list", { relativePath: "" }), { code: "NO_CONTEXT" });
  env.location.pathname = "/h/local-server/agent/agent-a";
  const agent = await bridge("explorer.context", { threadId: env.location.pathname, paseo: {
    serverId: "local-server", kind: "agent", id: "agent-a" } });
  assert.equal(agent.rootPath, context.rootPath);
  env.location.pathname = workspacePath;
  await bridge("explorer.context", workspaceContext);
  assert.equal((await bridge("explorer.watch.start")).watching, true);
  const observedChanges = [];
  const unsubscribe = env.__codeCodexBridgeV1.subscribe(message => {
    if (message.method === "explorer.changed") observedChanges.push(...message.params.changes);
  });
  await writeFile(join(workspace, "watch.ts"), "external change");
  await until(() => observedChanges.some(change => change.relativePath === "watch.ts"), "File watcher did not notify the renderer");
  unsubscribe();
  passed("Workspace and agent resolve local roots; remote and stale routes do not");

  assert.equal((await bridge("explorer.list", { relativePath: "" })).entries[0].name, "fixture.ts");
  await assert.rejects(bridge("explorer.preview", { relativePath: "../outside.txt" }), { code: "INVALID_REQUEST" });
  await mkdir(join(root, "external"));
  await symlink(join(root, "external"), join(workspace, "junction"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(bridge("explorer.entry.create", { parentRelativePath: "junction", name: "escaped.txt", kind: "file" }), { code: "ACCESS_DENIED" });
  const before = await bridge("explorer.preview", { relativePath: "fixture.ts" });
  assert.equal(before.text, original);
  const replacement = "export const number = 2;\r\n";
  const updated = await bridge("explorer.preview.save", { relativePath: "fixture.ts", expectedVersion: before.version,
    contentBase64: Buffer.from(replacement).toString("base64") });
  assert.equal(updated.text, replacement);
  await assert.rejects(bridge("explorer.preview.save", { relativePath: "fixture.ts", expectedVersion: before.version,
    contentBase64: Buffer.from(original).toString("base64") }), { code: "CONFLICT" });
  await bridge("explorer.entry.create", { name: "new", kind: "directory", parentRelativePath: "" });
  await bridge("explorer.entry.copy", { sourcePaths: ["fixture.ts"], targetDirectory: "new" });
  await bridge("explorer.entry.rename", { relativePath: "new/fixture.ts", newName: "copied.ts" });
  assert.equal(await readFile(join(workspace, "new", "copied.ts"), "utf8"), replacement);
  await bridge("explorer.entry.delete", { relativePath: "new/copied.ts" });
  await assert.rejects(readFile(join(workspace, "new", "copied.ts")), { code: "ENOENT" });
  const upload = await bridge("explorer.entry.import.begin", { destinationParentRelativePath: "new", name: "drop.txt", kind: "file", sizeBytes: 4 });
  assert.equal(upload.chunkSize, 48 * 1024);
  await bridge("explorer.entry.import.chunk", { sessionId: upload.sessionId, offset: 0, dataBase64: "ZHJvcA==" });
  await bridge("explorer.entry.import.file.finish", { sessionId: upload.sessionId });
  assert.equal((await bridge("explorer.entry.import.commit", { sessionId: upload.sessionId })).entry.relativePath, "new/drop.txt");
  assert.equal(await readFile(join(workspace, "new", "drop.txt"), "utf8"), "drop");
  await bridge("explorer.entry.move", { relativePath: "new/drop.txt", destinationParentRelativePath: "" });
  assert.equal(await readFile(join(workspace, "drop.txt"), "utf8"), "drop");
  passed("Workspace CRUD, drag-in import, conflicts and junction escape checks");

  const meta = await disk("stat", { path: source });
  const bytes = await disk("read", { path: source, offset: 0, length: meta.size, expectedStamp: meta.stamp });
  assert.equal(Buffer.from(bytes, "base64").toString(), replacement);
  assert.deepEqual(JSON.parse(JSON.stringify(await disk("roots"))), [drive, otherDrive]);
  assert.ok((await disk("list", { path: drive, offset: 0 })).rows.some(row => row.path === workspace && row.directory));
  assert.deepEqual(JSON.parse(JSON.stringify(await disk("list", { path: otherDrive, offset: 0 }))), { rows: [], more: false });
  assert.ok((await disk("list", { path: workspace, offset: 0 })).rows.some(row => row.name === "fixture.ts"));
  assert.equal(await disk("contextMenu", { path: source, background: false, extended: true, language: "zh" }), true);
  assert.equal(contextMenus.at(-1).path, source);
  assert.equal(contextMenus.at(-1).args.extended, true);
  await assert.rejects(disk("contextMenu", { path: join(root, "outside.txt") }), { code: "ACCESS_DENIED" });
  const diskSaved = await disk("save", { path: source, version: hash(Buffer.from(bytes, "base64")), content: Buffer.from(original).toString("base64") });
  assert.equal(Buffer.from(diskSaved, "base64").toString(), original);
  await assert.rejects(disk("save", { path: source, version: hash(Buffer.from(bytes, "base64")), content: bytes }), { code: "CONFLICT" });
  passed("LocalDisk drive and workspace browsing, stat/read/save, CONFLICT and Windows menu forwarding");

  await assert.rejects(bridge("explorer.git.history"), { code: "NOT_GIT_REPOSITORY" });
  const history = await gitRequest(checkout, "history", { limit: 3 });
  assert.ok(history.branch && history.commits[0]?.hash);
  const commit = await gitRequest(checkout, "commit", { hash: history.commits[0].hash });
  assert.equal(commit.hash, history.commits[0].hash);
  assert.equal(typeof (await gitRequest(checkout, "diff", { hash: commit.hash, path: commit.files[0]?.path || "README.md" })).content, "string");
  passed("Git branch, history, commit and diff use read-only commands");

  assert.ok((await bridge("explorer.plugins.status")).find(item => item.id === "git-history"));
  await bridge("explorer.plugins.install", { id: "git-history" });
  assert.equal((await bridge("explorer.plugins.load", { id: "git-history" })).loaded, true);
  assert.ok(host.evaluate('window[Symbol.for("code-codex:verified-plugin-modules:v1")].has("git-history")'));
  assert.ok(Buffer.from((await bridge("explorer.plugins.preview", { id: "particle-image" })).data, "base64").length > 1000);
  env.localStorage.setItem("code-paseo:interface-language", "zh-CN");
  await until(async () => (await services.persistence.preferences())["code-paseo:interface-language"] === "zh-CN", "Paseo preference was not persisted");
  const savedLanguage = await bridge("explorer.language.get");
  assert.equal((await bridge("explorer.language.set", { locale: "zh-CN", expectedRevision: savedLanguage.preference.revision })).locale, "zh-CN");
  const uploadJob = "ab".repeat(16);
  const media = Buffer.from("fixture-image");
  await bridge("explorer.storage.request", { action: "media.write", scope: "custom-background", id: "sample", job: uploadJob,
    field: "blob", offset: 0, data: media.toString("base64") });
  await bridge("explorer.storage.request", { action: "media.commit", scope: "custom-background", id: "sample", job: uploadJob,
    record: { id: "sample" }, blobs: { blob: { size: media.length, type: "image/webp", sha256: hash(media) } } });
  const restored = await bridge("explorer.storage.request", { action: "media.read", scope: "custom-background", id: "sample", field: "blob", offset: 0 });
  assert.equal(Buffer.from(restored.data, "base64").toString(), media.toString());
  passed("Pinned plugin install/load, language persistence and media storage");

  const ipv4Listener = "  TCP    127.0.0.1:9334    0.0.0.0:0    LISTENING    42";
  const netstat = ["Active Connections", "  Proto  Local Address  Foreign Address  State  PID", ipv4Listener,
    "  TCP    127.0.0.1:9334    127.0.0.1:53180    ESTABLISHED    42",
    "  TCP    0.0.0.0:9335    0.0.0.0:0    LISTENING    42"].join("\r\n");
  assert.equal(parseNetstatLoopbackListener(netstat, 9334, 42), true);
  assert.equal(parseNetstatLoopbackListener(netstat, 9334, 43), false);
  assert.equal(parseNetstatLoopbackListener(netstat.replace(ipv4Listener, ""), 9334, 42), false);
  for (const address of ["[::1]", "::1"]) {
    const ipv6Listener = `TCP ${address}:9334 [::]:0 LISTENING 42`;
    assert.equal(parseNetstatLoopbackListener(`${netstat}\n${ipv6Listener}`, 9334, 42), true);
    assert.equal(parseNetstatLoopbackListener(ipv6Listener, 9334, 42), false);
  }
  for (const address of ["0.0.0.0", "192.168.1.2", "[::]", "[::ffff:127.0.0.1]"]) {
    for (const pid of [42, 43]) {
      assert.equal(parseNetstatLoopbackListener(`${netstat}\nTCP ${address}:9334 [::]:0 LISTENING ${pid}`, 9334, 42), false);
    }
  }
  assert.equal(parseNetstatLoopbackListener(`${netstat}\nTCP [::]:9334 [::]:0 LISTENING`, 9334, 42), false);
  passed("Netstat ownership requires the exact IPv4 loopback listener and rejects exposed IPv4 or IPv6 ports");

  const hostInstallation = join(root, "paseo-installation");
  const hostExecutable = join(hostInstallation, "Paseo.exe");
  const resources = join(hostInstallation, "resources");
  const packagePath = join(resources, "app-dist", "package.json");
  const updaterPath = join(resources, "app-update.yml");
  await mkdir(join(resources, "app-dist"), { recursive: true });
  await writeFile(packagePath, '\uFEFF{"version":"1.2.3"}');
  await writeFile(updaterPath, 'provider: github\r\nversion: "2.3.4-beta.1" # release\r\n');
  assert.equal(await readPaseoVersion(hostExecutable), "1.2.3");
  await writeFile(packagePath, "invalid JSON");
  assert.equal(await readPaseoVersion(hostExecutable), "2.3.4-beta.1");
  await writeFile(updaterPath, "provider: github\nchannel: latest\n");
  const packedPackage = Buffer.from('{"version":"3.4.5"}');
  const asarIndex = Buffer.from(JSON.stringify({ files: { "package.json": { size: packedPackage.length, offset: "4" } } }));
  const paddedSize = Math.ceil(asarIndex.length / 4) * 4;
  const asarHeader = Buffer.alloc(16 + paddedSize);
  asarHeader.writeUInt32LE(4, 0);
  asarHeader.writeUInt32LE(8 + paddedSize, 4);
  asarHeader.writeUInt32LE(4 + paddedSize, 8);
  asarHeader.writeUInt32LE(asarIndex.length, 12);
  asarIndex.copy(asarHeader, 16);
  await writeFile(join(resources, "app.asar"), Buffer.concat([asarHeader, Buffer.alloc(4), packedPackage]));
  assert.equal(await readPaseoVersion(hostExecutable), "3.4.5");
  passed("Version metadata reads unpacked JSON, updater YAML and packed ASAR without an executable");

  const command = '"E:\\A B\\Paseo.exe" --remote-debugging-port=9334 --remote-debugging-address=127.0.0.1';
  assert.equal(splitWindowsCommandLine(command)[0], "E:\\A B\\Paseo.exe");
  const main = { ProcessId: 2, ExecutablePath: "E:\\A B\\Paseo.exe", CommandLine: command };
  assert.equal(parsePaseoProcess(main).port, 9334);
  assert.equal(parsePaseoProcess({ ...main, CommandLine: command + " --type=renderer" }), null);
  assert.equal(parsePaseoProcess({ ...main, CommandLine: command.replace("127.0.0.1", "0.0.0.0") }).port, undefined);
  assert.equal(chooseLaunch([parsePaseoProcess(main)], main.ExecutablePath).mode, "reuse");
  assert.equal(chooseLaunch([{ pid: 2, executable: main.ExecutablePath }], main.ExecutablePath).mode, "blocked");
  assert.equal(chooseLaunch([], main.ExecutablePath).mode, "launch");
  assert.equal(parseStartOptions(["--exe=E:\\A B\\Paseo.exe", "--foreground"], {}).executable, main.ExecutablePath);
  assert.deepEqual(parseStartOptions(["--exe", main.ExecutablePath, "--", "--foreground", "a & b"], {}).paseoArgs,
    ["--foreground", "a & b"]);
  assert.throws(() => parseStartOptions(["--", "--remote-debugging-address=0.0.0.0"], {}));
  assert.throws(() => parseStartOptions(["--", "/remote-debugging-port=9222"], {}));
  let sweeps = 0;
  await monitorPaseo({
    alive: () => sweeps < 13,
    sweep: async () => { if (++sweeps <= 12) throw Error("CDP temporarily unavailable"); },
    signal: new AbortController().signal,
    wait: async () => {},
  });
  assert.equal(sweeps, 13);
  const workerCode = `
    import { once } from "node:events";
    import { monitorPaseo } from ${JSON.stringify(new URL("./paseo-bridge-supervisor.mjs", import.meta.url).href)};
    let sweeps = 0;
    await monitorPaseo({
      alive: () => sweeps < 3,
      sweep: async () => { sweeps++; }, signal: new AbortController().signal,
      wait: async () => {
        if (sweeps !== 1) return;
        const disconnected = once(process, "disconnect");
        process.send("ready");
        await disconnected;
      },
    });
    process.exitCode = process.connected || sweeps !== 3 ? 1 : 0;
  `;
  await new Promise((resolve, reject) => {
    const worker = spawn(process.execPath, ["--input-type=module", "--eval", workerCode], {
      detached: true, windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"],
      signal: AbortSignal.timeout(5000),
    });
    worker.on("error", reject);
    worker.on("message", message => { if (message === "ready") worker.disconnect(); });
    worker.on("exit", code => code === 0 ? resolve() : reject(Error(`Detached supervisor fixture exited ${code}.`)));
  });
  await bridge("explorer.context.clear");
  await assert.rejects(bridge("explorer.list"), { code: "NO_CONTEXT" });
  assert.deepEqual(env.errors, []);
  passed("Launcher arguments, detached monitoring after IPC close and CDP recovery, and context clearing");

  for (const line of checks) console.log(`PASS ${line}`);

  await bridge("explorer.context", workspaceContext);
  const draft = await bridge("explorer.preview", { relativePath: "fixture.ts" });
  const drafts = ["first draft\r\n", "second draft\r\n"];
  const saves = await Promise.allSettled(drafts.map(text => bridge("explorer.preview.save", {
    relativePath: "fixture.ts", expectedVersion: draft.version, contentBase64: Buffer.from(text).toString("base64"),
  })));
  const winner = saves.findIndex(result => result.status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(saves[1 - winner].status, "rejected");
  assert.equal(saves[1 - winner].reason.code, "CONFLICT");
  assert.equal(await readFile(source, "utf8"), drafts[winner]);
  console.log("PASS Only one concurrent workspace save can use the same version");

  const textLimit = 64 * 1024;
  const largeText = "界".repeat(Math.ceil((textLimit + 5) / 3));
  await writeFile(join(workspace, "large.txt"), largeText, "utf8");
  const largePreview = await bridge("explorer.preview", { relativePath: "large.txt" });
  assert.equal(largePreview.kind, "text");
  assert.equal(largePreview.truncated, true);
  assert.equal(largePreview.editable, false);
  assert.ok(Buffer.byteLength(largePreview.text, "utf8") <= textLimit, "UTF-8 preview exceeds the 64 KiB byte limit");
  console.log("PASS Oversized UTF-8 workspace preview stays within 64 KiB");

  const replacementTarget = { id: "replacement", type: "page", url: "paseo://app/" };
  mock.targets.push(replacementTarget);
  owned = false;
  await assert.rejects(supervisor.sweep(), { code: "CDP_OWNERSHIP_LOST" });
  assert.ok(!mock.attached.includes(replacementTarget.id));
  await until(() => mock.sockets.size === 0, "Old CDP sessions did not disconnect on ownership loss");
  mock.targets.pop();

  supervisor = new Supervisor(supervisorOptions);
  const previousAttachments = mock.attached.length;
  await assert.rejects(supervisor.sweep(undefined, initialTargets), { code: "CDP_OWNERSHIP_LOST" });
  assert.equal(mock.attached.length, previousAttachments);

  owned = true;
  supervisor = new Supervisor(supervisorOptions);
  await supervisor.sweep();
  await until(() => mock.sockets.size === 2, "CDP sessions are not attached");
  await delay(5100);
  owned = false;
  const stillResponding = await fetch(`http://127.0.0.1:${mock.port}/json/list`);
  assert.equal(stillResponding.status, 200);
  await stillResponding.json();
  await assert.rejects(monitorPaseo({
    alive: () => true, sweep: signal => supervisor.sweep(signal),
    signal: AbortSignal.timeout(2000), wait: async () => {},
  }), { code: "CDP_OWNERSHIP_LOST" });
  await until(() => mock.sockets.size === 0, "Periodic ownership check did not close existing sessions");
  console.log("PASS CDP ownership loss closes active sessions and rejects new targets despite healthy HTTP");
  console.log(`${checks.length + 3} Paseo Bridge integration groups passed.`);
} finally {
  supervisor?.close();
  mock?.close();
  assert.ok(isInside(tmpdir(), root));
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
