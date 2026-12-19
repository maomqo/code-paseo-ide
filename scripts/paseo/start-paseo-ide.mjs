import { spawn } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { readJson, requireThat, samePath } from "./common.mjs";
import { listTargets, processExists } from "./paseo-bridge-supervisor.mjs";
import { discoverPaseoExecutable, ownedLoopbackListener, paseoProcesses, readPaseoVersion } from "./windows-host.mjs";

export function parseStartOptions(args, env = process.env) {
  const options = { executable: env.PASEO_EXE, bundle: env.PASEO_IDE_BUNDLE_DIR, foreground: false, help: false, paseoArgs: [] };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--") {
      options.paseoArgs = args.slice(index + 1);
      requireThat(!options.paseoArgs.some(value => /^(?:--?|\/)remote-debugging(?:-|=|$)/i.test(value)),
        "Paseo 的调试参数由 IDE 启动器管理。");
      break;
    }
    if (arg === "--foreground") options.foreground = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--exe" || arg.startsWith("--exe=") || arg === "--bundle" || arg.startsWith("--bundle=")) {
      const name = arg.startsWith("--exe") ? "executable" : "bundle";
      const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : args[++index];
      requireThat(typeof value === "string" && value.length > 0 && !value.startsWith("--"), `缺少路径参数 ${arg}`);
      options[name] = value;
    } else throw Error(`未知启动参数 ${arg}`);
  }
  return options;
}

export function chooseLaunch(processes, executable, equal = samePath) {
  if (!processes.length) return { mode: "launch" };
  if (processes.length === 1 && processes[0].port && equal(processes[0].executable, executable)) {
    return { mode: "reuse", ...processes[0] };
  }
  return { mode: "blocked" };
}

async function availablePort() {
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(error => { if (error) reject(error); else resolve(port); });
    });
  });
}

async function waitForDesktop(port, pid, waitMs) {
  const end = Date.now() + waitMs;
  let listenerConfirmed = false;
  while (Date.now() < end && processExists(pid)) {
    if (!listenerConfirmed) listenerConfirmed = await ownedLoopbackListener(port, pid).catch(() => false);
    if (listenerConfirmed && (await listTargets(port).catch(() => [])).length &&
        await ownedLoopbackListener(port, pid).catch(() => false)) return;
    await delay(550);
  }
  throw Error("未能验证 Paseo 的本机调试端口。请查看 Paseo 窗口并通过 Paseo IDE 重新启动。");
}

export async function startPaseo(options) {
  requireThat(process.platform === "win32" && process.arch === "x64", "Paseo IDE 启动器仅支持 Windows x64。");
  requireThat(Number(process.versions.node.split(".")[0]) >= 26, "请使用 Node.js v26 或更新版本。");
  const sourceDist = resolve(import.meta.dirname, "../../packages/explorer-ui/dist");
  const installedDist = resolve(import.meta.dirname, "dist");
  const bundle = await realpath(options.bundle || await access(installedDist).then(() => installedDist, () => sourceDist))
    .catch(() => { throw Error("找不到 Paseo 前端构建。请先执行 npm.cmd run build:paseo。"); });
  const meta = await readJson(resolve(bundle, "ui-build.json"), {});
  requireThat(meta.host === "paseo", "请先运行 npm.cmd run build:paseo。");
  const executable = await discoverPaseoExecutable({ explicit: options.executable });
  const processes = await paseoProcesses();
  for (const process of processes) process.executable = await realpath(process.executable).catch(() => process.executable);
  const plan = chooseLaunch(processes, executable);
  if (plan.mode === "blocked") {
    console.error("检测到正在运行的 Paseo。由于 Paseo 使用单实例锁，请先自行关闭当前 Paseo 窗口，再通过「Paseo IDE」启动。");
    return 2;
  }
  let port;
  let pid;
  if (plan.mode === "reuse") {
    ({ port, pid } = plan);
    await waitForDesktop(port, pid, 4500);
  } else {
    port = await availablePort();
    const app = spawn(executable, [`--remote-debugging-port=${port}`, ...(options.paseoArgs ?? [])], {
      detached: true, stdio: "ignore",
    });
    await new Promise((resolve, reject) => { app.once("spawn", resolve); app.once("error", reject); });
    pid = app.pid;
    app.unref();
    await waitForDesktop(port, pid, 25000);
  }
  const version = await readPaseoVersion(executable);
  const supervisor = spawn(process.execPath, [resolve(import.meta.dirname, "paseo-bridge-supervisor.mjs"),
    String(port), String(pid), bundle, version], {
    detached: !options.foreground, stdio: options.foreground ? ["inherit", "inherit", "inherit", "ipc"] :
      ["ignore", "ignore", "ignore", "ipc"], windowsHide: true,
  });
  const exited = new Promise(resolve => supervisor.once("exit", code => resolve(code ?? 1)));
  const ready = await new Promise((resolve, reject) => {
    const expire = setTimeout(() => {
      if (supervisor.connected) supervisor.disconnect();
      if (!options.foreground) supervisor.unref();
      reject(Error("调试端口已就绪，但 Paseo 渲染器尚未通过验证。"));
    }, 20000);
    const fail = error => { clearTimeout(expire); reject(error); };
    supervisor.once("error", fail);
    supervisor.once("exit", code => fail(Error(`Paseo Bridge 提前退出（${code ?? "未知原因"}）。`)));
    supervisor.on("message", message => {
      if (!["ready", "existing"].includes(message?.status)) return;
      clearTimeout(expire);
      if (supervisor.connected) supervisor.disconnect();
      resolve(message.status);
    });
  });
  console.log(ready === "ready" ? `Paseo IDE 已连接本机端口 ${port}。` : `端口 ${port} 已有 Paseo IDE Bridge。`);
  console.log(`PASEO_PID=${pid}`);
  if (options.foreground) return exited;
  supervisor.unref();
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const options = parseStartOptions(process.argv.slice(2));
    if (options.help) console.log("用法：node scripts/paseo/start-paseo-ide.mjs [--exe 路径] [--bundle 构建目录] [--foreground] [-- Paseo 参数]");
    else process.exitCode = await startPaseo(options);
  } catch (error) {
    console.error("Paseo IDE:", error.message);
    process.exitCode = 1;
  }
}
