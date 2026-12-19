[CmdletBinding()]
param(
    [string]$SourceDirectory,
    [switch]$Uninstall,
    [switch]$NoShortcut,
    [string[]]$ShortcutRoots,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
if (!$SourceDirectory) { $SourceDirectory = $PSScriptRoot }
$programs = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs'))
$root = [IO.Path]::GetFullPath((Join-Path $programs 'Code-Paseo-IDE'))
$app = Join-Path $root 'app'
$launcher = Join-Path $app 'PaseoIdeEntry.exe'
$shortcutBackupPath = Join-Path $root 'shortcuts.json'
if (!$PSBoundParameters.ContainsKey('ShortcutRoots')) {
    $ShortcutRoots = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
}
$shortcutDirectories = @(foreach ($directory in $ShortcutRoots) {
    if (!$directory) { continue }
    $full = [IO.Path]::GetFullPath($directory)
    if ($full -notmatch '^[A-Z]:\\' -or $full -eq [IO.Path]::GetPathRoot($full)) { throw '快捷方式目录必须是本机文件夹。' }
    $full.TrimEnd('\')
})
$shortcutDirectory = if ($shortcutDirectories.Count) { $shortcutDirectories[0] }

function Deny-ReparsePoint([string]$Path) {
    try { $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop }
    catch [System.Management.Automation.ItemNotFoundException] { return }
    if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "安装位置不能是链接 $Path" }
}

function Assert-PathWithoutLinks([string]$Path) {
    for ($part = [IO.Path]::GetFullPath($Path); $part; $part = [IO.Path]::GetDirectoryName($part)) {
        Deny-ReparsePoint $part
    }
}

function Assert-WithinInstall([string]$Path) {
    $full = [IO.Path]::GetFullPath($Path)
    if (!$full.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw '文件路径超出了 Paseo IDE 的安装目录。'
    }
    Assert-PathWithoutLinks $full
}

function Assert-NoReparseTree([string]$Path) {
    Assert-WithinInstall $Path
    $directories = New-Object 'System.Collections.Generic.Stack[string]'
    $directories.Push($Path)
    while ($directories.Count -gt 0) {
        $parent = $directories.Pop()
        foreach ($item in Get-ChildItem -LiteralPath $parent -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "安装目录包含链接 $($item.FullName)" }
            if ($item.PSIsContainer) { $directories.Push($item.FullName) }
        }
    }
}

function Remove-InstalledTree([string]$Path) {
    Assert-NoReparseTree $Path
    # Windows PowerShell 5.1 needs an extended path for deeply nested assets.
    if ($Path -notmatch '^[A-Z]:\\') { throw '安装目录必须位于本机盘符。' }
    Remove-Item -LiteralPath ('\\?\' + $Path) -Recurse -Force
}

function Confirm-Package([string]$Path) {
    $info = Get-Content -LiteralPath (Join-Path $Path 'paseo-package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($info.product -ne 'Code-Paseo-IDE' -or $info.version -notmatch '^[0-9]+[.][0-9]+[.][0-9]+$') { throw '无效的 Paseo IDE 安装包。' }
    return $info
}

Assert-WithinInstall $app
$shortcutHelper = Join-Path $PSScriptRoot 'Manage-PaseoShortcuts.ps1'
Assert-PathWithoutLinks $shortcutHelper
. $shortcutHelper

if ($Uninstall) {
    Assert-WithinInstall $shortcutBackupPath
    $installed = Test-Path -LiteralPath $app -PathType Container
    if (!$installed -and !(Test-Path -LiteralPath $shortcutBackupPath -PathType Leaf)) {
        Write-Host '未找到 Paseo IDE 安装。'
        return
    }
    if ($installed) { [void](Confirm-Package $app) }
    if (!$Force -and (Read-Host '卸载 Paseo IDE 程序并保留本地数据？确认请输入 YES') -cne 'YES') {
        Write-Host '已取消卸载。'
        return
    }
    $uninstallCommand = Join-Path $root 'Uninstall-CodePaseo-IDE.cmd'
    Assert-WithinInstall $uninstallCommand
    if ($installed) { Assert-NoReparseTree $app }
    Restore-PaseoShortcuts
    if ($installed) {
        # Rename the checked app before cleanup so its launcher is no longer reachable at the installed path.
        $retired = Join-Path $root ('.uninstall-' + [Guid]::NewGuid().ToString('N'))
        Assert-WithinInstall $retired
        Assert-WithinInstall $app
        Move-Item -LiteralPath $app -Destination $retired
        Remove-InstalledTree $retired
    }
    if (Test-Path -LiteralPath $uninstallCommand) { Remove-Item -LiteralPath $uninstallCommand -Force }
    Write-Host "Paseo IDE 已卸载。本地数据位于 $root。"
    return
}

$source = [IO.Path]::GetFullPath($SourceDirectory)
Assert-PathWithoutLinks $source
$copyScript = Join-Path $source 'copy-package-tree.mjs'
Deny-ReparsePoint $copyScript
$uninstallCommand = Join-Path $root 'Uninstall-CodePaseo-IDE.cmd'
Assert-WithinInstall $uninstallCommand
$package = Confirm-Package $source
$node = Join-Path $source 'node.exe'
if (!(Test-Path -LiteralPath $node -PathType Leaf)) {
    $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
} else { Assert-PathWithoutLinks $node }
$supportedNode = & $node -p "process.platform === 'win32' && process.arch === 'x64' && Number(process.versions.node.split('.')[0]) >= 26"
if ($LASTEXITCODE -ne 0 -or $supportedNode -ne 'true') { throw '安装 Paseo IDE 需要 Windows x64 Node.js v26 或更新版本。' }
$required = @('scripts', 'paseo-package.json', 'PaseoIdeEntry.exe', 'Start-Paseo-IDE.cmd', 'Setup-PaseoIde.ps1',
    'Manage-PaseoShortcuts.ps1', 'copy-package-tree.mjs', 'Uninstall-CodePaseo-IDE.cmd')
if (Test-Path -LiteralPath (Join-Path $source 'node.exe') -PathType Leaf) { $required += 'node.exe' }
foreach ($name in $required) { if (!(Test-Path -LiteralPath (Join-Path $source $name))) { throw "安装包缺少 $name" } }
if (!(Test-Path -LiteralPath (Join-Path $source 'scripts/paseo/dist/explorer.js'))) { throw '安装包缺少 Paseo 前端。' }

[void](New-Item -Path $root -ItemType Directory -Force)
$stage = Join-Path $root ('.package-' + [Guid]::NewGuid().ToString('N'))
$old = Join-Path $root ('.previous-' + [Guid]::NewGuid().ToString('N'))
Assert-WithinInstall $stage
Assert-WithinInstall $old
[void](New-Item -Path $stage -ItemType Directory)
foreach ($name in $required) {
    Deny-ReparsePoint $source
    Deny-ReparsePoint $copyScript
    & $node $copyScript (Join-Path $source $name) (Join-Path $stage $name)
    if ($LASTEXITCODE -ne 0) { throw "Package copy exited $LASTEXITCODE" }
}
$backup = $false
if (Test-Path -LiteralPath $app) {
    [void](Confirm-Package $app)
    Assert-NoReparseTree $app
    Move-Item -LiteralPath $app -Destination $old
    $backup = $true
}
try { Move-Item -LiteralPath $stage -Destination $app }
catch {
    if ($backup) { Move-Item -LiteralPath $old -Destination $app }
    throw
}
Assert-WithinInstall $uninstallCommand
Copy-Item -LiteralPath (Join-Path $app 'Uninstall-CodePaseo-IDE.cmd') -Destination $uninstallCommand -Force
if ($backup) {
    Remove-InstalledTree $old
}

if (!$NoShortcut) { Install-PaseoShortcuts }
Write-Host "Paseo IDE $($package.version) 已安装到 $root。"
if (!$NoShortcut) {
    Write-Host "提示：若你使用任务栏固定图标或 MyDockFinder / RocketDock 等第三方程序坞启动 Paseo，请移除旧图标并重新拖入桌面/开始菜单的 Paseo 快捷方式，避免缓存的旧路径绕过插件或启动闪黑框。"
}
