# Construit, signe et (optionnellement) installe la coquille sur la TV.
# Usage : powershell -ExecutionPolicy Bypass -File shell\package.ps1 [-Install] [-Tv 192.168.86.XX]
param(
  [switch]$Install,
  [string]$Tv = "",
  [string]$Profile = "IPTVTV",
  [string]$RemoteBase = ""
)
$ErrorActionPreference = "Stop"
$env:__COMPAT_LAYER = "RunAsInvoker"   # les outils Tizen demandent l'élévation sans en avoir besoin
$root = Split-Path -Parent $PSScriptRoot
$tz = "$env:USERPROFILE\tizen-studio"
$tizen = "$tz\tools\ide\bin\tizen.bat"
$sdb = "$tz\tools\sdb.exe"

if (-not $RemoteBase) { $RemoteBase = (Get-Content "$root\shell\remote-base.txt" -Raw).Trim() }
if (-not $RemoteBase.EndsWith("/")) { $RemoteBase += "/" }

# 1. Copie de la coquille dans build\shell avec l'URL du code distant
$out = "$root\build\shell"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item "$root\shell\config.xml", "$root\shell\index.html", "$root\shell\icon.png" $out
(Get-Content "$root\shell\loader.js" -Raw -Encoding UTF8).Replace("__REMOTE_BASE__", $RemoteBase) |
  Set-Content "$out\loader.js" -Encoding UTF8

# 2. Build + package signé
& $tizen build-web -- $out -out .buildResult
if ($LASTEXITCODE) { throw "build-web a échoué" }
& $tizen package -t wgt -s $Profile -- "$out\.buildResult"
if ($LASTEXITCODE) { throw "package a échoué (profil de certificat '$Profile' absent ?)" }
$wgt = Get-ChildItem "$out\.buildResult\*.wgt" | Select-Object -First 1
Copy-Item $wgt.FullName "$root\build\MonIPTV.wgt" -Force
Write-Host "Paquet : $root\build\MonIPTV.wgt"

# 3. Installation sur la TV
if ($Install) {
  if ($Tv) { & $sdb connect "${Tv}:26101" }
  $serial = (& $sdb devices | Select-String -Pattern '^\S+\s+device' | Select-Object -First 1).ToString().Split()[0]
  if (-not $serial) { throw "Aucune TV connectée (sdb devices)" }
  & $tizen install -s $serial -n "$root\build\MonIPTV.wgt"
  if ($LASTEXITCODE) { throw "install a échoué" }
  & $tizen run -s $serial -p MonIPTV01.MonIPTV
}
