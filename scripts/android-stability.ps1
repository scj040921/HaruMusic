param(
    [string]$Serial,
    [ValidateRange(1, 1440)][int]$Minutes = 180,
    [ValidateRange(50, 1000)][int]$ThrottleMs = 250,
    [int]$Seed = 241,
    [string]$ReportDirectory = "artifacts/android-stability"
)

$ErrorActionPreference = "Stop"
$package = "com.haruapps.harumusic"
$adb = (Get-Command adb.exe -ErrorAction SilentlyContinue).Source
if (!$adb -and $env:ANDROID_HOME) {
    $candidate = Join-Path $env:ANDROID_HOME "platform-tools/adb.exe"
    if (Test-Path -LiteralPath $candidate) { $adb = $candidate }
}
if (!$adb) { throw "ADB is unavailable. Install Android SDK Platform Tools." }

$device = @()
if ($Serial) { $device = @("-s", $Serial) }
$state = & $adb @device get-state
if ($LASTEXITCODE -ne 0 -or $state -ne "device") {
    throw "Connect and authorize one Android device, or select a serial with -Serial."
}
$installed = & $adb @device shell pm path $package
if ($LASTEXITCODE -ne 0 -or !$installed) { throw "Install HaruMusic on the test device first." }

$runDirectory = Join-Path $ReportDirectory ((Get-Date -Format "yyyyMMdd-HHmmss") + "-" + $Seed)
New-Item -ItemType Directory -Path $runDirectory -Force | Out-Null
$started = (& $adb @device shell "date '+%m-%d %H:%M:%S.000'").Trim()
if ($LASTEXITCODE -ne 0 -or $started -notmatch '^[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}$') {
    throw "Unable to read the device clock for log collection."
}
$events = [int][Math]::Ceiling($Minutes * 60000 / $ThrottleMs) + 1
$monkeyOutput = Join-Path $runDirectory "monkey.txt"
$rendererOutput = Join-Path $runDirectory "webview.txt"
$monkeyArgs = @("shell", "monkey", "-p", $package, "-c", "android.intent.category.LAUNCHER",
    "-s", $Seed, "--throttle", $ThrottleMs, "--monitor-native-crashes", "--pct-syskeys", 0, $events)
$timer = [Diagnostics.Stopwatch]::StartNew()
& $adb @device @monkeyArgs 2>&1 | Tee-Object -FilePath $monkeyOutput
$monkeyExit = $LASTEXITCODE
$timer.Stop()
New-Item -ItemType File -Path $rendererOutput -Force | Out-Null
& $adb @device shell "logcat -d -T '$started' -s HaruMusicWebView:E '*:S'" |
    Set-Content -LiteralPath $rendererOutput -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw "Unable to collect WebView diagnostics." }

$failure = Select-String -LiteralPath $monkeyOutput,$rendererOutput -Pattern @(
    'CRASH:', 'ANR in', 'NOT RESPONDING', 'Monkey aborted', 'New native crash|Short Msg: Native crash',
    'WebView renderer (crashed|was terminated)')
if ($monkeyExit -ne 0 -or $failure -or $timer.Elapsed.TotalMinutes -lt $Minutes -or
    !(Select-String -LiteralPath $monkeyOutput -SimpleMatch "Events injected: $events")) {
    throw "Stability run failed or did not reach its target duration. Reports at $runDirectory"
}
Write-Output "Monkey run passed. $events events in $($timer.Elapsed). Reports at $runDirectory"
