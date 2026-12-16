param([Parameter(Mandatory = $true)][string]$ReleaseDir)

$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem -LiteralPath $ReleaseDir -Filter '*-win-x64.exe' -File)
if ($installers.Count -ne 1) {
    throw "Expected exactly one x64 NSIS installer, found $($installers.Count)."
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
