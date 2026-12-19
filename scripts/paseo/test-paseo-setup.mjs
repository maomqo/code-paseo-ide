import assert from "node:assert/strict";
import { execFile as execFileCallback } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { splitWindowsCommandLine } from "./windows-host.mjs";
import { parseStartOptions } from "./start-paseo-ide.mjs";

const run = promisify(execFileCallback);
const tmp = await realpath(tmpdir());
const fixture = await mkdtemp(join(tmp, "paseo-setup-fixture-"));
const desktop = join(fixture, "Desktop");
const menu = join(fixture, "Start Menu", "Programs");
const menuApp = join(menu, "Paseo");
const localData = join(fixture, "LocalAppData");
const install = join(localData, "Programs", "Code-Paseo-IDE");
const backup = join(install, "shortcuts.json");
const launcher = join(install, "app", "PaseoIdeEntry.exe");
const desktopLink = join(desktop, "Paseo.lnk");
const menuLink = join(menuApp, "Paseo.lnk");
const changedLink = join(menuApp, "Paseo changed by user.lnk");
const otherLink = join(desktop, "Other.lnk");
const fallback = join(desktop, "Paseo IDE.lnk");
const dummyPaseo = join(fixture, "Example Paseo", "Paseo.exe");
const otherExe = join(fixture, "Other.exe");
const powershell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const tar = join(process.env.SystemRoot, "System32", "tar.exe");
const env = { ...process.env, LOCALAPPDATA: localData, PASEO_EXE: dummyPaseo, PASEO_SETUP_DESKTOP: desktop, PASEO_SETUP_MENU: menu };
const shell = async (source, extra = {}) => (await run(powershell, [
  "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
  Buffer.from("$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; " + source, "utf16le").toString("base64"),
], { env: { ...env, ...extra }, windowsHide: true, timeout: 60000 })).stdout.trim();

async function setLink(path, values) {
  await shell("$l=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PASEO_SETUP_LINK);" +
    "$v=ConvertFrom-Json $env:PASEO_SETUP_VALUES; foreach($p in $v.PSObject.Properties){$l.($p.Name)=$p.Value}; $l.Save()",
  { PASEO_SETUP_LINK: path, PASEO_SETUP_VALUES: JSON.stringify(values) });
}

async function getLink(path) {
  const result = await shell("$l=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PASEO_SETUP_LINK);" +
    "$l | Select-Object TargetPath,Arguments,WorkingDirectory,IconLocation,Description | ConvertTo-Json -Compress",
  { PASEO_SETUP_LINK: path });
  return JSON.parse(result);
}

try {
  const packages = join(fixture, "archives");
  await Promise.all([desktop, menuApp, localData, dirname(dummyPaseo), packages].map(path => mkdir(path, { recursive: true })));
  await copyFile(join(process.env.SystemRoot, "System32", "where.exe"), dummyPaseo);
  await copyFile(join(process.env.SystemRoot, "System32", "where.exe"), otherExe);
  const packageScript = join(import.meta.dirname, "package-paseo-ide.ps1");
  const output = await shell("& $env:PASEO_SETUP_PACKAGER -SkipBuild -OutputDirectory $env:PASEO_SETUP_OUTPUT",
    { PASEO_SETUP_PACKAGER: packageScript, PASEO_SETUP_OUTPUT: packages });
  const zip = output.split(/\r?\n/).at(-1);
  assert.ok(zip.startsWith(packages + sep) && zip.endsWith(".zip"), output);
  const unpack = join(fixture, "extract");
  await mkdir(unpack);
  await run(tar, ["-xf", zip, "-C", unpack], { windowsHide: true, timeout: 25000 });
  const source = join(unpack, (await readdir(unpack))[0]);
  const setup = join(source, "Setup-PaseoIde.ps1");
  const invoke = (script, flags = "") => shell(
    "& $env:PASEO_SETUP_SCRIPT -ShortcutRoots @($env:PASEO_SETUP_DESKTOP,$env:PASEO_SETUP_MENU) " + flags,
    { PASEO_SETUP_SCRIPT: script });
  const linkedSource = join(fixture, "linked-package-source");
  await symlink(source, linkedSource, "junction");
  await assert.rejects(shell("& $env:PASEO_SETUP_SCRIPT -SourceDirectory $env:PASEO_SETUP_LINKED_SOURCE -NoShortcut",
    { PASEO_SETUP_SCRIPT: setup, PASEO_SETUP_LINKED_SOURCE: linkedSource }), /linked-package-source/);
  const copier = join(source, "copy-package-tree.mjs");
  await rename(copier, copier + ".original");
  await symlink(menuApp, copier, "junction");
  await assert.rejects(invoke(setup, "-NoShortcut"), /copy-package-tree\.mjs/);
  await assert.rejects(readFile(launcher), { code: "ENOENT" });
  await unlink(copier);
  await rename(copier + ".original", copier);
  console.log("PASS Setup rejects linked package and copy helper before running it");
  const original = {
    TargetPath: dummyPaseo, Arguments: '--profile "a b" --open "C:\\a b\\\\" "a & b"',
    WorkingDirectory: dirname(dummyPaseo), IconLocation: dummyPaseo + ",7", Description: "Original Paseo",
  };
  const other = { ...original, TargetPath: otherExe, Description: "Keep untouched" };
  await setLink(desktopLink, original);
  await setLink(menuLink, { ...original, Description: "Start Menu Paseo" });
  await setLink(changedLink, original);
  await setLink(otherLink, other);
  const originalDesktop = await getLink(desktopLink);
  const originalMenu = await getLink(menuLink);
  const otherBytes = await readFile(otherLink);
  const outsideFolder = join(fixture, "Outside");
  await mkdir(outsideFolder);
  const outsideLink = join(outsideFolder, "Paseo.lnk");
  await setLink(outsideLink, original);
  const outsideBytes = await readFile(outsideLink);
  await symlink(outsideFolder, join(menu, "Linked folders"), "junction");
  await invoke(setup);
  const takeover = await getLink(desktopLink);
  assert.equal(takeover.TargetPath, launcher);
  assert.equal(takeover.IconLocation, dummyPaseo + ",0");
  const options = parseStartOptions(splitWindowsCommandLine(takeover.Arguments), {});
  assert.equal(options.executable, dummyPaseo);
  assert.deepEqual(options.paseoArgs, splitWindowsCommandLine(originalDesktop.Arguments));
  assert.equal((await getLink(menuLink)).TargetPath, launcher);
  assert.deepEqual(await readFile(otherLink), otherBytes);
  assert.deepEqual(await readFile(outsideLink), outsideBytes);
  await assert.rejects(readFile(fallback), { code: "ENOENT" });
  const originalBackup = await readFile(backup, "utf8");
  const journal = JSON.parse(originalBackup);
  assert.equal(journal.Shortcuts.length, 3);
  assert.equal(journal.Shortcuts.find(item => item.Path === desktopLink).TargetPath, dummyPaseo);
  await invoke(setup);
  assert.equal(await readFile(backup, "utf8"), originalBackup);
  await assert.rejects(shell("& $env:PASEO_SETUP_SCRIPT -ShortcutRoots @($env:PASEO_SETUP_DESKTOP) -Uninstall -Force",
    { PASEO_SETUP_SCRIPT: join(install, "app", "Setup-PaseoIde.ps1") }), /Use the same -ShortcutRoots/);
  assert.deepEqual(await getLink(desktopLink), takeover);
  await setLink(changedLink, other);
  const changedBytes = await readFile(changedLink);
  await invoke(join(install, "app", "Setup-PaseoIde.ps1"), "-Uninstall -Force");
  assert.deepEqual(await getLink(desktopLink), originalDesktop);
  assert.deepEqual(await getLink(menuLink), originalMenu);
  assert.deepEqual(await readFile(changedLink), changedBytes);
  assert.deepEqual(await readFile(otherLink), otherBytes);
  await assert.rejects(readFile(launcher), { code: "ENOENT" });
  await assert.rejects(readFile(backup), { code: "ENOENT" });
  console.log("PASS Desktop/Start Menu takeover, icon and arguments, backup retention, guarded uninstall and full restoration");

  await invoke(setup);
  const pendingMenu = JSON.parse(await readFile(backup, "utf8")).Shortcuts.find(item => item.Path === menuLink);
  const savedMenuDirectory = join(fixture, "temporarily moved Start Menu");
  await rename(menuApp, savedMenuDirectory);
  await symlink(outsideFolder, menuApp, "junction");
  await invoke(join(install, "app", "Setup-PaseoIde.ps1"), "-Uninstall -Force");
  assert.deepEqual(await getLink(desktopLink), originalDesktop);
  assert.deepEqual(await readFile(outsideLink), outsideBytes);
  assert.deepEqual(JSON.parse(await readFile(backup, "utf8")).Shortcuts, [pendingMenu]);
  await assert.rejects(readFile(launcher), { code: "ENOENT" });
  await unlink(menuApp);
  await rename(savedMenuDirectory, menuApp);
  await invoke(setup, "-Uninstall -Force");
  assert.deepEqual(await getLink(menuLink), originalMenu);
  await assert.rejects(readFile(backup), { code: "ENOENT" });
  console.log("PASS Uninstall retains the original record behind a junction and can restore it after repairing the path");

  await setLink(desktopLink, other);
  await setLink(menuLink, other);
  await invoke(setup, "-NoShortcut");
  await assert.rejects(readFile(fallback), { code: "ENOENT" });
  await invoke(setup);
  const standalone = await getLink(fallback);
  assert.equal(standalone.TargetPath, launcher);
  assert.equal(standalone.IconLocation, dummyPaseo + ",0");
  assert.deepEqual(JSON.parse(await readFile(backup, "utf8")).Shortcuts, [{ Path: fallback, Created: true }]);
  await invoke(join(install, "app", "Setup-PaseoIde.ps1"), "-Uninstall -Force");
  await assert.rejects(readFile(fallback), { code: "ENOENT" });
  console.log("PASS Independent shortcut and opt-out, temporary installation only");

  const gui = join(source, "PaseoIdeEntry.exe");
  const binary = await readFile(gui);
  const pe = binary.readUInt32LE(0x3c);
  assert.equal(binary.toString("ascii", pe, pe + 2), "PE");
  assert.equal(binary.readUInt16LE(pe + 24 + 68), 2, "Windows GUI subsystem");
  const mockDir = join(fixture, "GUI harness");
  await mkdir(join(mockDir,"scripts","paseo"), { recursive: true });
  await copyFile(gui, join(mockDir, "PaseoIdeEntry.exe"));
  const capture = join(fixture, "argv.json");
  await writeFile(join(mockDir, "scripts", "paseo", "start-paseo-ide.mjs"),
    "import { writeFileSync } from 'node:fs'; writeFileSync(process.env.PASEO_SETUP_CAPTURE, JSON.stringify(process.argv.slice(2)));");
  const args = ["--exe", dummyPaseo, "--", "a & b", 'quote"inside', "C:\\trailing space\\", ""];
  await run(join(mockDir, "PaseoIdeEntry.exe"), args, {
    cwd: mockDir, env: { ...env, PASEO_SETUP_CAPTURE: capture }, windowsHide: true, timeout: 12000,
  });
  assert.deepEqual(JSON.parse(await readFile(capture, "utf8")), args);
  console.log("PASS Packaged GUI subsystem and lossless argument forwarding to Node");
} finally {
  const child = relative(tmp, resolve(fixture));
  assert.ok(child.startsWith("paseo-setup-fixture-") && !isAbsolute(child) && !child.includes(sep));
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
}
