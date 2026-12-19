function Test-ShortcutScope([string]$Path) {
    if ($Path -notmatch '^[A-Z]:\\' -or [IO.Path]::GetExtension($Path) -ine '.lnk') { return $false }
    foreach ($directory in $shortcutDirectories) {
        if ($Path.StartsWith($directory.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { return $true }
    }
    return $false
}

function Get-ShortcutBackup {
    Assert-WithinInstall $shortcutBackupPath
    if (!(Test-Path -LiteralPath $shortcutBackupPath)) { return }
    $backup = Get-Content -LiteralPath $shortcutBackupPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($backup.Schema -ne 1 -or $null -eq $backup.Shortcuts) { throw 'Invalid Paseo IDE shortcut backup.' }
    foreach ($entry in $backup.Shortcuts) {
        if ($entry.Path -isnot [string] -or $entry.Path -notmatch '^[A-Z]:\\' -or
            [IO.Path]::GetFullPath($entry.Path) -ine $entry.Path -or [IO.Path]::GetExtension($entry.Path) -ine '.lnk' -or
            $entry.Created -isnot [bool]) { throw 'Invalid path in the Paseo IDE shortcut backup.' }
        if (!$entry.Created) {
            foreach ($attribute in @('TargetPath', 'Arguments', 'WorkingDirectory', 'IconLocation', 'Description')) {
                if ($entry.$attribute -isnot [string]) { throw 'Invalid shortcut properties in the Paseo IDE backup.' }
            }
            if ([IO.Path]::GetFileName($entry.TargetPath) -ine 'Paseo.exe') { throw 'Invalid shortcut target in the Paseo IDE backup.' }
        }
        $entry
    }
}

function Save-ShortcutBackup($Records) {
    $temp = Join-Path $root ('.shortcuts-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    $previous = $temp + '.old'
    Assert-WithinInstall $temp
    Assert-WithinInstall $previous
    $json = @{ Schema = 1; Shortcuts = @($Records.Values | Sort-Object Path) } | ConvertTo-Json -Depth 4
    [IO.File]::WriteAllText($temp, $json, [Text.UTF8Encoding]::new($false))
    try {
        Assert-WithinInstall $shortcutBackupPath
        if (Test-Path -LiteralPath $shortcutBackupPath) { [IO.File]::Replace($temp, $shortcutBackupPath, $previous) }
        else { [IO.File]::Move($temp, $shortcutBackupPath) }
    } finally {
        foreach ($file in @($temp, $previous)) {
            Assert-WithinInstall $file
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
        }
    }
}

function Get-PaseoShortcutFiles {
    foreach ($directory in $shortcutDirectories) {
        if (!(Test-Path -LiteralPath $directory -PathType Container)) { continue }
        Assert-PathWithoutLinks $directory
        $pending = New-Object 'System.Collections.Generic.Stack[string]'
        $pending.Push($directory)
        while ($pending.Count) {
            $parent = $pending.Pop()
            Assert-PathWithoutLinks $parent
            foreach ($item in Get-ChildItem -LiteralPath $parent -Force) {
                if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                if ($item.PSIsContainer) { $pending.Push($item.FullName) }
                elseif ($item.Extension -ieq '.lnk') { $item.FullName }
            }
        }
    }
}

function Set-PaseoShortcut($Link, [string]$Executable, [string]$OriginalArguments, [string]$OriginalDirectory) {
    Assert-PathWithoutLinks $Link.FullName
    $Link.TargetPath = $launcher
    $Link.Arguments = ''
    $Link.WorkingDirectory = $app
    $Link.IconLocation = $launcher + ',0'
    if ($Executable) {
        $Link.Arguments = '--exe "' + $Executable + '"'
        if ($OriginalArguments) { $Link.Arguments += ' -- ' + $OriginalArguments }
        $Link.WorkingDirectory = if ($OriginalDirectory) { $OriginalDirectory } else { [IO.Path]::GetDirectoryName($Executable) }
        $Link.IconLocation = $Executable + ',0'
    }
    $Link.Save()
}

function Find-PaseoIconExecutable {
    $paths = @($env:PASEO_EXE, 'E:\Paseo\Paseo.exe')
    foreach ($directory in @($programs, $env:LOCALAPPDATA, $env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'))) {
        if ($directory) { $paths += Join-Path $directory 'Paseo\Paseo.exe' }
    }
    foreach ($path in $paths) {
        if ($path -and $path -match '^[A-Z]:\\' -and [IO.Path]::GetFileName($path) -ieq 'Paseo.exe' -and
            (Test-Path -LiteralPath $path -PathType Leaf)) { return [IO.Path]::GetFullPath($path) }
    }
}

function Install-PaseoShortcuts {
    if (!$shortcutDirectories.Count) { return }
    $records = @{}
    foreach ($record in Get-ShortcutBackup) { $records[$record.Path] = $record }
    $shell = New-Object -ComObject WScript.Shell
    $seen = @{}
    $hasTakeover = $false
    $preferredExe = $null
    foreach ($path in Get-PaseoShortcutFiles) {
        if ($seen.ContainsKey($path)) { continue }
        $seen[$path] = $true
        if (!(Test-ShortcutScope $path)) { continue }
        Assert-PathWithoutLinks $path
        try { $link = $shell.CreateShortcut($path) } catch { continue }
        if ($link.TargetPath -ieq $launcher -and $records.ContainsKey($path) -and !$records[$path].Created) {
            $hasTakeover = $true
            $preferredExe = $records[$path].TargetPath
            continue
        }
        if ($link.TargetPath -notmatch '^[A-Z]:\\' -or [IO.Path]::GetFileName($link.TargetPath) -ine 'Paseo.exe' -or
            !(Test-Path -LiteralPath $link.TargetPath -PathType Leaf)) { continue }
        if (!$records.ContainsKey($path) -or $records[$path].Created) {
            $records[$path] = [pscustomobject]@{
                Path = $path; Created = $false; TargetPath = $link.TargetPath; Arguments = $link.Arguments
                WorkingDirectory = $link.WorkingDirectory; IconLocation = $link.IconLocation; Description = $link.Description
            }
            Save-ShortcutBackup $records
        }
        $preferredExe = $link.TargetPath
        Set-PaseoShortcut $link $preferredExe $link.Arguments $link.WorkingDirectory
        $hasTakeover = $true
    }
    if (!$shortcutDirectory) { return }
    $path = Join-Path $shortcutDirectory 'Paseo IDE.lnk'
    if (!(Test-ShortcutScope $path)) { return }
    Assert-PathWithoutLinks $path
    $exists = Test-Path -LiteralPath $path
    $link = $shell.CreateShortcut($path)
    $legacyArgs = '/D /C ""' + (Join-Path $app 'Start-Paseo-IDE.cmd') + '""'
    $legacy = $exists -and $link.TargetPath -ieq (Join-Path $env:SystemRoot 'System32\cmd.exe') -and $link.Arguments -ceq $legacyArgs
    if (!$legacy -and ($exists -or $hasTakeover)) { return }
    if (!(Test-Path -LiteralPath $shortcutDirectory -PathType Container)) {
        [void](New-Item -ItemType Directory -Path $shortcutDirectory -Force)
    }
    if (!$records.ContainsKey($path)) {
        $records[$path] = [pscustomobject]@{ Path = $path; Created = $true }
        Save-ShortcutBackup $records
    }
    $link.Description = 'Paseo Desktop with Code-Paseo-IDE'
    if (!$preferredExe) { $preferredExe = Find-PaseoIconExecutable }
    Set-PaseoShortcut $link $preferredExe '' ''
}

function Restore-PaseoShortcuts {
    $records = @(Get-ShortcutBackup)
    foreach ($record in $records) {
        if (!(Test-ShortcutScope $record.Path)) { throw "Use the same -ShortcutRoots to restore: $($record.Path)" }
    }
    $shell = New-Object -ComObject WScript.Shell
    $pending = @{}
    foreach ($record in $records) {
        try {
            Assert-PathWithoutLinks $record.Path
            try { $item = Get-Item -LiteralPath $record.Path -Force -ErrorAction Stop }
            catch [System.Management.Automation.ItemNotFoundException] { continue }
            if ($item.PSIsContainer) { throw "Expected a shortcut file: $($record.Path)" }
            $link = $shell.CreateShortcut($record.Path)
            if (!$link.TargetPath) { throw "Could not verify the shortcut target: $($record.Path)" }
            if ($link.TargetPath -ine $launcher) { continue }
            Assert-PathWithoutLinks $record.Path
            if ($record.Created) { Remove-Item -LiteralPath $record.Path; continue }
            foreach ($attribute in @('TargetPath', 'Arguments', 'WorkingDirectory', 'IconLocation', 'Description')) {
                $link.$attribute = $record.$attribute
            }
            $link.Save()
        } catch {
            $pending[$record.Path] = $record
            Write-Warning $_.Exception.Message
        }
    }
    Assert-WithinInstall $shortcutBackupPath
    if ($pending.Count) {
        Save-ShortcutBackup $pending
        Write-Warning "Pending shortcut restoration: $shortcutBackupPath"
    } elseif (Test-Path -LiteralPath $shortcutBackupPath) {
        Remove-Item -LiteralPath $shortcutBackupPath
    }
}
