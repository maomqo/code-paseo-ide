import { access, open, readFile, realpath } from "node:fs/promises";
import { isIP } from "node:net";
import { basename, dirname, resolve, win32 } from "node:path";
import { requireThat } from "./common.mjs";
import { run, windowsPowerShell } from "./files.mjs";

export function splitWindowsCommandLine(value) {
  const args = [];
  let index = 0;
  while (index < value.length) {
    while (/[ \t]/.test(value[index] ?? "")) index++;
    if (index === value.length) break;
    let word = "";
    let quoted = false;
    while (index < value.length && (quoted || !/[ \t]/.test(value[index]))) {
      let slashes = 0;
      while (value[index] === "\\") { slashes++; index++; }
      if (value[index] === '"') {
        word += "\\".repeat(Math.floor(slashes / 2));
        if (slashes % 2) word += '"';
        else if (quoted && value[index + 1] === '"') { word += '"'; index++; }
        else quoted = !quoted;
        index++;
      } else {
        word += "\\".repeat(slashes);
        if (index < value.length && (quoted || !/[ \t]/.test(value[index]))) word += value[index++];
      }
    }
    args.push(word);
  }
  return args;
}

export function optionValue(args, name) {
  const values = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index].startsWith(name + "=")) values.push(args[index].slice(name.length + 1));
    else if (args[index] === name) values.push(args[index + 1] ?? "");
  }
  return values.length === 1 ? values[0] : values.length > 1 ? "" : undefined;
}

export function parsePaseoProcess(row) {
  if (!row || typeof row.CommandLine !== "string" || typeof row.ExecutablePath !== "string" ||
      win32.basename(row.ExecutablePath).toLowerCase() !== "paseo.exe" || !Number.isSafeInteger(row.ProcessId) || row.ProcessId <= 0) return null;
  const args = splitWindowsCommandLine(row.CommandLine).slice(1);
  if (args.some(arg => /^--type(?:=|$)/i.test(arg) || /^--paseo-terminal-worker(?:=|$)/i.test(arg) ||
      /(?:^|[\\/])[^\\/]+\.(?:m?js|cjs)$/i.test(arg))) return null;
  const port = optionValue(args, "--remote-debugging-port");
  const address = optionValue(args, "--remote-debugging-address");
  const validPort = /^\d{1,5}$/.test(port ?? "") && Number(port) > 0 && Number(port) <= 65535;
  return { pid: row.ProcessId, executable: row.ExecutablePath,
    ...(validPort && (address === undefined || address === "127.0.0.1") && { port: Number(port) }) };
}

async function shellJson(source, env = process.env) {
  const { stdout } = await run(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command",
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; " + source],
  { env, timeout: 8000, maxBuffer: 512 * 1024, windowsHide: true });
  return stdout.trim() ? JSON.parse(stdout) : null;
}

function runSystemTool(name, args) {
  return run(win32.join(process.env.SystemRoot || "C:\\Windows", "System32", name), args,
    { timeout: 8000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
}

export async function paseoProcesses() {
  requireThat(process.platform === "win32", "Paseo IDE currently requires Windows.");
  const tasks = await runSystemTool("tasklist.exe", ["/FI", "IMAGENAME eq Paseo.exe", "/FO", "CSV", "/NH"]).catch(() => null);
  if (tasks?.stdout.trim() === "INFO: No tasks are running which match the specified criteria.") return [];
  // Unknown or localized output still goes through CIM for process identity checks.
  const values = await shellJson("@(Get-CimInstance Win32_Process -Filter \"Name='Paseo.exe'\" | Select-Object ProcessId,ExecutablePath,CommandLine) | ConvertTo-Json -Compress");
  const rows = Array.isArray(values) ? values : values ? [values] : [];
  requireThat(!rows.some(row => !row.CommandLine || !row.ExecutablePath), "无法读取现有 Paseo 进程，请从同一 Windows 用户会话启动。");
  return rows.map(parsePaseoProcess).filter(Boolean);
}

export function parseNetstatLoopbackListener(output, port, pid) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isSafeInteger(pid) || pid <= 0) return false;
  let owned = false;
  for (const line of output.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields[0] !== "TCP" || !fields.includes("LISTENING")) continue;
    const endpoint = /^(\[[^\]]+\]|[^\[\]]+):(\d{1,5})$/.exec(fields[1]);
    const owner = Number(fields[4]);
    if (fields.length !== 5 || fields[3] !== "LISTENING" || !endpoint || !/^\d+$/.test(fields[4]) || !Number.isSafeInteger(owner)) return false;
    const [, address, localPort] = endpoint;
    const ip = address.startsWith("[") ? address.slice(1, -1) : address;
    if (!isIP(ip) || Number(localPort) > 65535) return false;
    if (Number(localPort) !== port) continue;
    if (!["127.0.0.1", "[::1]", "::1"].includes(address)) return false;
    if (address === "127.0.0.1" && owner === pid) owned = true;
  }
  return owned;
}

export async function ownedLoopbackListener(port, pid) {
  if (process.platform !== "win32") return false;
  // Windows filters IPv4 and IPv6 separately when -p is specified.
  const tables = await Promise.all(["tcp", "tcpv6"].map(protocol => runSystemTool("netstat.exe", ["-ano", "-p", protocol])));
  return parseNetstatLoopbackListener(tables.map(({ stdout }) => stdout).join("\n"), port, pid);
}

export async function discoverPaseoExecutable({ explicit, env = process.env, shortcuts = findShortcuts } = {}) {
  const preset = explicit || env.PASEO_EXE;
  const paths = [preset, "E:/Paseo/Paseo.exe"];
  for (const parent of [env.LOCALAPPDATA && resolve(env.LOCALAPPDATA, "Programs"), env.LOCALAPPDATA,
    env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean)) {
    paths.push(resolve(parent, "Paseo", "Paseo.exe"));
  }
  const resolveCandidate = async candidate => {
    if (!candidate || basename(candidate).toLowerCase() !== "paseo.exe") return;
    try { await access(candidate); return await realpath(candidate); } catch { return; }
  };
  for (const candidate of paths) {
    const found = await resolveCandidate(candidate);
    if (found) return found;
  }
  for (const candidate of await shortcuts()) {
    const found = await resolveCandidate(candidate);
    if (found) return found;
  }
  throw Error("找不到 Paseo.exe。请设置 PASEO_EXE，或使用 --exe 指定安装位置。");
}

async function findShortcuts() {
  if (process.platform !== "win32") return [];
  const values = await shellJson("$roots=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory')," +
    "[Environment]::GetFolderPath('StartMenu'),[Environment]::GetFolderPath('CommonStartMenu')); $w=New-Object -ComObject WScript.Shell; " +
    "$found=@(foreach($r in $roots){ if($r -and (Test-Path -LiteralPath $r)){ " +
    "Get-ChildItem -LiteralPath $r -Filter '*Paseo*.lnk' -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object { " +
    "$w.CreateShortcut($_.FullName).TargetPath }}}); ConvertTo-Json -InputObject $found -Compress").catch(() => []);
  return Array.isArray(values) ? values : [];
}

async function readAsarPackageVersion(path) {
  const archive = await open(path, "r");
  try {
    // Electron ASAR stores a length-prefixed JSON index, followed by the packed files.
    const prefix = Buffer.alloc(16);
    if ((await archive.read(prefix, 0, prefix.length, 0)).bytesRead !== prefix.length || prefix.readUInt32LE(0) !== 4) return;
    const headerSize = prefix.readUInt32LE(4);
    const jsonSize = prefix.readUInt32LE(12);
    if (headerSize !== 8 + Math.ceil(jsonSize / 4) * 4 || prefix.readUInt32LE(8) !== headerSize - 4 ||
        jsonSize > 16 * 1024 * 1024) return;
    const index = Buffer.alloc(jsonSize);
    if ((await archive.read(index, 0, index.length, 16)).bytesRead !== index.length) return;
    const entry = JSON.parse(index).files?.["package.json"];
    if (!entry || entry.unpacked || !Number.isInteger(entry.size) || entry.size < 1 || entry.size > 1024 * 1024 ||
        typeof entry.offset !== "string" || !/^\d+$/.test(entry.offset)) return;
    const position = 8 + headerSize + Number(entry.offset);
    if (!Number.isSafeInteger(position + entry.size)) return;
    const data = Buffer.alloc(entry.size);
    if ((await archive.read(data, 0, data.length, position)).bytesRead === data.length) return JSON.parse(data).version;
  } finally { await archive.close(); }
}

export async function readPaseoVersion(executable) {
  const resources = resolve(dirname(executable), "resources");
  const packageVersion = await readFile(resolve(resources, "app-dist", "package.json"), "utf8")
    .then(source => JSON.parse(source.replace(/^\uFEFF/, "")).version).catch(() => null);
  if (typeof packageVersion === "string" && packageVersion.trim()) return packageVersion.trim().slice(0, 80);
  const updater = await readFile(resolve(resources, "app-update.yml"), "utf8").catch(() => "");
  const metadata = /^version:[ \t]+(?:'([\w.+-]+)'|"([\w.+-]+)"|([\w.+-]+))[ \t]*(?:#.*)?\r?$/m.exec(updater.replace(/^\uFEFF/, ""));
  if (metadata) return (metadata[1] ?? metadata[2] ?? metadata[3]).slice(0, 80);
  const packedVersion = await readAsarPackageVersion(resolve(resources, "app.asar")).catch(() => null);
  if (typeof packedVersion === "string" && packedVersion.trim()) return packedVersion.trim().slice(0, 80);
  if (process.platform !== "win32") return "";
  const value = await shellJson("(Get-Item -LiteralPath $env:PASEO_IDE_BINARY).VersionInfo.ProductVersion | ConvertTo-Json -Compress",
    { ...process.env, PASEO_IDE_BINARY: executable }).catch(() => null);
  return typeof value === "string" ? value.slice(0, 80) : "";
}

