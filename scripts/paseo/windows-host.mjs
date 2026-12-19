import { access, realpath } from "node:fs/promises";
import { basename, resolve, win32 } from "node:path";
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
  const { stdout } = await run(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-Command",
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; " + source],
  { env, timeout: 8000, maxBuffer: 512 * 1024, windowsHide: true });
  return stdout.trim() ? JSON.parse(stdout) : null;
}

export async function paseoProcesses() {
  requireThat(process.platform === "win32", "Paseo IDE currently requires Windows.");
  const values = await shellJson("@(Get-CimInstance Win32_Process -Filter \"Name='Paseo.exe'\" | Select-Object ProcessId,ExecutablePath,CommandLine) | ConvertTo-Json -Compress");
  const rows = Array.isArray(values) ? values : values ? [values] : [];
  requireThat(!rows.some(row => !row.CommandLine || !row.ExecutablePath), "无法读取现有 Paseo 进程，请从同一 Windows 用户会话启动。");
  return rows.map(parsePaseoProcess).filter(Boolean);
}

export async function ownedLoopbackListener(port, pid) {
  if (process.platform !== "win32") return false;
  const values = await shellJson("$rows = @(Get-NetTCPConnection -State Listen -LocalPort ([int]$env:PASEO_IDE_PORT) " +
    "-ErrorAction SilentlyContinue | Select-Object LocalAddress,OwningProcess); ConvertTo-Json -InputObject $rows -Compress",
  { ...process.env, PASEO_IDE_PORT: String(port) });
  return Array.isArray(values) && values.some(row => row.LocalAddress === "127.0.0.1" && row.OwningProcess === pid) &&
    values.every(row => row.OwningProcess !== pid || ["127.0.0.1", "::1"].includes(row.LocalAddress));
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

export async function readPaseoVersion(executable) {
  const value = await shellJson("(Get-Item -LiteralPath $env:PASEO_IDE_BINARY).VersionInfo.ProductVersion | ConvertTo-Json -Compress",
    { ...process.env, PASEO_IDE_BINARY: executable }).catch(() => null);
  return typeof value === "string" ? value.slice(0, 80) : "";
}

