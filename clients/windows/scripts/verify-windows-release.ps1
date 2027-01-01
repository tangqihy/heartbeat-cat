param(
    [Parameter(Mandatory = $true)][string]$ReleaseDir,
    [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem -LiteralPath $ReleaseDir -Filter '*-win-x64.exe' -File)
if ($installers.Count -ne 1) {
    throw "Expected exactly one x64 NSIS installer, found $($installers.Count)."
}

if ($VerifyOnly) {
    # A live client may have unsaved wardrobe edits. Inspect the installer
    # without running NSIS or touching the installed app and its profile.
    $zip = @(
        (Join-Path $env:ProgramFiles '7-Zip\7z.exe'),
        (Join-Path $PSScriptRoot '..\node_modules\electron-winstaller\vendor\7z-x64.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (!$zip) { throw 'A full 7-Zip installation with the NSIS handler is required.' }
    $reference = (Get-Item -LiteralPath (Join-Path $ReleaseDir 'win-unpacked')).FullName
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $tempName = 'heartbeat-verify-' + [guid]::NewGuid()
    $scratch = [IO.Directory]::CreateDirectory((Join-Path $tempRoot $tempName)).FullName
    try {
        # Electron Builder places large uncompressed media outside app-64.7z.
        & $zip x -tNsis $installers[0].FullName "-o$scratch" '-xr!Uninstall*.exe' -y | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'NSIS extraction failed.' }
        $payload = Join-Path $scratch '$PLUGINSDIR\app-64.7z'
        & $zip x -t7z $payload "-o$scratch" -y | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'x64 payload extraction or CRC check failed.' }
        $expected = @(Get-ChildItem -LiteralPath $reference -Force -Recurse -File)
        if (!$expected.Count) { throw 'The unpacked reference is empty.' }
        foreach ($file in $expected) {
            $relative = $file.FullName.Substring($reference.Length + 1)
            $actual = Join-Path $scratch $relative
            if ((Get-FileHash -LiteralPath $actual).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
                throw "Installer content differs from win-unpacked at $relative"
            }
        }
        Write-Output "Verified $($expected.Count) files against the Windows x64 installer without installing."
    } finally {
        $resolved = (Resolve-Path -LiteralPath $scratch).ProviderPath
        if ($resolved -eq (Join-Path $tempRoot $tempName)) {
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
    return
}

$installDir = Join-Path ([System.IO.Path]::GetTempPath()) ('heartbeat-release-' + [guid]::NewGuid())
# NSIS expects the /D value unquoted and as the final argument.
$installer = Start-Process -FilePath $installers[0].FullName -ArgumentList "/S /D=$installDir" -Wait -PassThru
if ($installer.ExitCode -ne 0) {
    throw "The Windows installer returned $($installer.ExitCode)."
}

$executable = Join-Path $installDir 'My Heartbeat.exe'
$resources = Join-Path $installDir 'resources'
$foreground = Join-Path $resources 'get-foreground.ps1'
foreach ($asset in 'local/desktop/runtime/worker.cjs','local/shared/data/item-catalog.json','local/web/dist/index.html') {
    if (!(Test-Path -LiteralPath (Join-Path $resources $asset) -PathType Leaf)) {
        throw "Missing local desktop asset $asset"
    }
}
if (!(Test-Path -LiteralPath $executable -PathType Leaf) -or !(Test-Path -LiteralPath $foreground -PathType Leaf)) {
    throw 'The installed desktop executable or foreground-app collector is missing.'
}

$probe = Join-Path $installDir 'verify-native.cjs'
@'
const { uIOhook } = require('./resources/app.asar/node_modules/uiohook-napi')
if (typeof uIOhook?.start !== 'function' || typeof uIOhook?.stop !== 'function') {
  process.exitCode = 1
}
'@ | Set-Content -LiteralPath $probe -Encoding utf8

$env:ELECTRON_RUN_AS_NODE = '1'
try {
    $process = Start-Process -FilePath $executable -ArgumentList ('"' + $probe + '"') -Wait -PassThru
    if ($process.ExitCode -ne 0) {
        throw "The installed native input module failed to load (exit $($process.ExitCode))."
    }
} finally {
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
}
Write-Output 'Windows x64 installer, foreground-app collector, and native input module verified.'
