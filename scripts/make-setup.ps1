# Builds Hudhud-Setup.exe on Windows (Inno Setup 6), and with -Test installs it silently, checks
# what it did, and uninstalls it again.
#   scripts/make-setup.ps1 -Stage <folder like the windows zip> -Version 0.16.0 [-Test]
param(
    [Parameter(Mandatory)] [string]$Stage,
    [Parameter(Mandatory)] [string]$Version,
    [string]$Out = 'dist',
    [switch]$Test
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$win = Join-Path $root 'installers\windows'

# Inno Setup: on GitHub's Windows images it's usually there; otherwise from Chocolatey
$iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) {
    choco install innosetup -y --no-progress | Out-Null
    $iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $iscc) { throw 'Inno Setup not found' }
& $iscc /? 2>&1 | Select-Object -First 1 | Write-Host
# the Arabic wizard texts ship with recent Inno Setup; an older one gets them from Inno's own repository
$langs = Join-Path (Split-Path $iscc) 'Languages'
if (-not (Test-Path (Join-Path $langs 'Arabic.isl'))) {
    Invoke-WebRequest 'https://raw.githubusercontent.com/jrsoftware/issrc/main/Files/Languages/Unofficial/Arabic.isl' -OutFile (Join-Path $langs 'Arabic.isl')
}

$stageFull = (Resolve-Path $Stage).Path
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Push-Location $win
try {
    & $iscc "/DAppVersion=$Version" "/DSrc=$stageFull" '/Q' 'hudhud.iss'
    if ($LASTEXITCODE -ne 0) { throw "ISCC failed ($LASTEXITCODE)" }
} finally { Pop-Location }
$exe = Join-Path $Out 'Hudhud-Setup.exe'
Move-Item (Join-Path $win 'Hudhud-Setup.exe') $exe -Force
Write-Host ("built {0} ({1:N1} MB)" -f $exe, ((Get-Item $exe).Length / 1MB))

if (-not $Test) { return }

# ── silent install, then look at what it did ──
$dest = Join-Path $env:LOCALAPPDATA 'Hudhud'
$log = Join-Path $env:TEMP 'hudhud-setup.log'
$p = Start-Process $exe -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=$log" -Wait -PassThru
if ($p.ExitCode -ne 0) { Get-Content $log -Tail 40 | Write-Host; throw "silent install failed ($($p.ExitCode))" }
$fails = @()
foreach ($f in 'hudhud-helper.exe', 'yt-dlp.exe', 'ffmpeg.exe', 'deno.exe', 'extension\manifest.json', 'unins000.exe', 'uninstall.ps1') {
    if (-not (Test-Path (Join-Path $dest $f))) { $fails += "missing $f" }
}
foreach ($root in 'HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts') {
    $k = Join-Path $root 'com.hudhud.helper'
    if (-not (Test-Path $k)) { $fails += "missing $k"; continue }
    $m = Get-Content ((Get-Item $k).GetValue('')) -Raw | ConvertFrom-Json
    foreach ($id in 'gdcallopdofegjbibhflneideofehmpk', 'bpaeihbclacjlffpffijkdcmnmcgbill') {
        if (-not ($m.allowed_origins -contains "chrome-extension://$id/")) { $fails += "$k doesn't allow $id" }
    }
}
$un = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { $_.GetValue('DisplayName') -eq 'Hudhud' }
if (-not $un) { $fails += 'not in Apps & features' }
& (Join-Path $dest 'yt-dlp.exe') --version | Write-Host
if ($fails) { $fails | Write-Host; throw 'install check failed' }
Write-Host 'install ok'

# ── silent uninstall: the folder and the browser registrations go ──
$p = Start-Process (Join-Path $dest 'unins000.exe') -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
Start-Sleep -Seconds 3
if (Test-Path (Join-Path $dest 'hudhud-helper.exe')) { $fails += 'helper still there after uninstall' }
if (Test-Path 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.hudhud.helper') { $fails += 'Edge registration still there' }
if (Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { $_.GetValue('DisplayName') -eq 'Hudhud' }) { $fails += 'still in Apps & features' }
if ($fails) { $fails | Write-Host; throw 'uninstall check failed' }
Write-Host 'uninstall ok'
