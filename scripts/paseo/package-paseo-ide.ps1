[CmdletBinding()]
param(
    [string]$OutputDirectory,
    [switch]$SkipBuild,
    [switch]$NoArchive
)

$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$ui = Join-Path $repo 'packages/explorer-ui'
$dist = Join-Path $ui 'dist'
if (!$OutputDirectory) { $OutputDirectory = Join-Path $dist 'paseo-packages' }
$output = [IO.Path]::GetFullPath($OutputDirectory)

if (!$SkipBuild) {
    Push-Location $ui
    try {
        if (!(Test-Path -LiteralPath (Join-Path $ui 'node_modules'))) {
            & npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci exited $LASTEXITCODE" }
        }
        & npm.cmd run build:paseo
        if ($LASTEXITCODE -ne 0) { throw "npm run build:paseo exited $LASTEXITCODE" }
    } finally { Pop-Location }
}

$manifest = Get-Content -LiteralPath (Join-Path $dist 'ui-build.json') -Raw | ConvertFrom-Json
if ($manifest.host -ne 'paseo' -or $manifest.version -notmatch '^[0-9]+[.][0-9]+[.][0-9]+$') {
    throw '请先构建 Paseo 目标。'
}
[void](New-Item -ItemType Directory -Path $output -Force)
$name = 'Code-Paseo-IDE-' + $manifest.version + '-win-x64'
$staging = Join-Path $output ($name + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$scripts = Join-Path $staging 'scripts/paseo'
$targetDist = Join-Path $scripts 'dist'
[void](New-Item -ItemType Directory -Path $targetDist -Force)

$framework = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64'
$compiler = Get-ChildItem -LiteralPath $framework -Directory -Filter 'v*' |
    Where-Object { $_.Name -match '^v[0-9]+(\.[0-9]+){1,3}$' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'csc.exe')) } |
    Sort-Object { [version]$_.Name.Substring(1) } -Descending | Select-Object -First 1
if (!$compiler) { throw 'Windows x64 .NET Framework csc.exe was not found.' }
$launcher = Join-Path $staging 'PaseoIdeEntry.exe'
& (Join-Path $compiler.FullName 'csc.exe') /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /r:System.Windows.Forms.dll "/out:$launcher" (Join-Path $PSScriptRoot 'PaseoIdeEntry.cs')
if ($LASTEXITCODE -ne 0) { throw "PaseoIdeEntry compilation exited $LASTEXITCODE" }

$runtimeFiles = @(
    'start-paseo-ide.mjs', 'paseo-bridge-supervisor.mjs', 'bridge.mjs',
    'common.mjs', 'context.mjs', 'files.mjs', 'git-readonly.mjs',
    'imports.mjs', 'persistence.mjs', 'plugin-cache.mjs', 'startup-examples.mjs', 'windows-host.mjs'
)
foreach ($file in $runtimeFiles) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $scripts }
Copy-Item -LiteralPath (Join-Path $repo 'scripts/LocalDiskContextMenu.cs') -Destination (Join-Path $staging 'scripts')
foreach ($file in @('explorer.js', 'ui-build.json', 'plugins', 'market-previews', 'startup-examples.json')) {
    & node.exe (Join-Path $PSScriptRoot 'copy-package-tree.mjs') (Join-Path $dist $file) (Join-Path $targetDist $file)
    if ($LASTEXITCODE -ne 0) { throw "Package copy exited $LASTEXITCODE" }
}
foreach ($file in @('Setup-PaseoIde.ps1', 'Manage-PaseoShortcuts.ps1', 'copy-package-tree.mjs',
    'Install-CodePaseo-IDE.cmd', 'Uninstall-CodePaseo-IDE.cmd', 'Start-Paseo-IDE.cmd')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $staging
}
if (Test-Path -LiteralPath (Join-Path $repo 'LICENSE')) {
    Copy-Item -LiteralPath (Join-Path $repo 'LICENSE') -Destination $staging
}
@{ product = 'Code-Paseo-IDE'; version = $manifest.version; nodeMajor = 26 } |
    ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $staging 'paseo-package.json') -Encoding UTF8

if (!$NoArchive) {
    $zip = $staging + '.zip'
    $tar = Join-Path $env:SystemRoot 'System32/tar.exe'
    & $tar -a -cf $zip -C $output (Split-Path -Leaf $staging)
    if ($LASTEXITCODE -ne 0) { throw "Windows tar exited $LASTEXITCODE" }
    Write-Output $zip
} else { Write-Output $staging }
