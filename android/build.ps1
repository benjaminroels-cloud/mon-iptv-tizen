# Construit l'APK Android TV (Chromecast avec Google TV) et l'installe (optionnel).
# Usage : powershell -ExecutionPolicy Bypass -File android\build.ps1 [-Install] [-Tv 192.168.86.XX]
# Outils attendus dans $Tools : jdk17\, sdk\ (cmdline-tools, platforms;android-34, build-tools;34.0.0, platform-tools), gradle\
param(
  [switch]$Install,
  [switch]$Public,   # APK publié (site/tv.apk, téléchargeable par l'appli Downloader) : sans les avatars personnels

  [string]$Tv = "192.168.86.32",   # Chromecast (réseau Google Wifi)
  [string]$Tools = "$env:USERPROFILE\android-tools"
)
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$root = Split-Path -Parent $here
$assets = "$here\app\src\main\assets"
$env:JAVA_HOME = (Get-ChildItem "$Tools\jdk17" -Directory | Select-Object -First 1).FullName
$env:ANDROID_HOME = "$Tools\sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$gradle = (Get-ChildItem "$Tools\gradle" -Directory | Select-Object -First 1).FullName + "\bin\gradle.bat"
$adb = "$Tools\sdk\platform-tools\adb.exe"

# 1. Coquille : loader.js partagé avec Tizen, adresse du code distant
$base = (Get-Content "$root\shell\remote-base.txt" -Raw).Trim()
if (-not $base.EndsWith("/")) { $base += "/" }
# Version publique : son propre site sans le nom du vendeur (https://moniptv.github.io/, mis à jour par node publish-public.js après validation à la maison)
if ($Public) { $base = "https://moniptv.github.io/" }
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText("$assets\loader.js", (Get-Content "$root\shell\loader.js" -Raw -Encoding UTF8).Replace("__REMOTE_BASE__", $base), $utf8)

# Avatars personnels (shell\avatars-local, ignorés par git) : même liste que sur Tizen
$local = "$root\shell\avatars-local"
$entries = @()
if (Test-Path "$assets\avatars-local") { Remove-Item -Recurse -Force "$assets\avatars-local" }
if ((Test-Path $local) -and -not $Public) {
  New-Item -ItemType Directory -Force "$assets\avatars-local" | Out-Null
  Get-ChildItem $local -File | Where-Object { $_.Extension -match '^\.(jpe?g|png|webp)$' } | Sort-Object Name | ForEach-Object {
    $safe = ($_.BaseName -replace '[^A-Za-z0-9_-]', '-') + $_.Extension.ToLower()
    Copy-Item $_.FullName "$assets\avatars-local\$safe"
    $entries += "{id:'l-" + ($_.BaseName -replace '[^A-Za-z0-9_-]', '-') + "',src:'avatars-local/$safe'}"
  }
}
# Version publique : essai gratuit puis licence (src/core/license.js) ; les TV de la maison n'ont pas ce drapeau
$edition = if ($Public) { "window.SHELL_EDITION='public';" } else { "" }
[IO.File]::WriteAllText("$assets\avatars-local.js", "window.LOCAL_AVATARS=[" + ($entries -join ',') + "];" + $edition, $utf8)
Write-Host ("Avatars personnels : " + $entries.Count)

# 2. Icône, bannière de l'écran d'accueil Google TV (16:9) et logo de l'écran de chargement : shell\icon.png, banner.png, logo.png
$draw = "$here\app\src\main\res\drawable"
New-Item -ItemType Directory -Force $draw | Out-Null
# Version publique : logo IPTV BOX (shell\make-logo-public.ps1), sans le nom de la version perso
$lg = if ($Public) { "$root\shell\public" } else { "$root\shell" }
Copy-Item "$lg\icon.png" "$draw\icon.png" -Force
Copy-Item "$lg\banner.png" "$draw\banner.png" -Force
Copy-Item "$lg\logo.png" "$assets\logo.png" -Force

# 3. Clé de signature locale (créée une fois ; la garder : une autre clé oblige à désinstaller l'appli)
# Version publique : sa propre cle (iptvbox.keystore), jamais celle de la version perso
$ksName = if ($Public) { "iptvbox" } else { "moniptv" }
$ks = "$here\$ksName.keystore"
$passFile = "$here\$ksName.pass"
if (-not $Public) { $passFile = "$here\keystore.pass" }
if (-not (Test-Path $passFile)) {
  $pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
  [IO.File]::WriteAllText($passFile, $pw, $utf8)
}
$env:MONIPTV_KS_PASS = (Get-Content $passFile -Raw).Trim()
if (-not (Test-Path $ks)) {
  & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $ks -alias $ksName -keyalg RSA -keysize 2048 -validity 36500 `
    -storepass $env:MONIPTV_KS_PASS -keypass $env:MONIPTV_KS_PASS -dname "CN=IPTV Box"
  if ($LASTEXITCODE) { throw "keytool a échoué" }
}

# 4. Compilation
[IO.File]::WriteAllText("$here\local.properties", "sdk.dir=" + ($env:ANDROID_HOME -replace '\\', '\\'), $utf8)
Push-Location $here
try {
  $gp = @(); if ($Public) { $vc = [int]([DateTime]::UtcNow - [DateTime]"2026-01-01").TotalMinutes; $gp = @("-PpublicBuild", "-Pvc=$vc") }  # numero de version croissant : Android rafraichit l'icone et le nom
  & $gradle --no-daemon -q @gp assembleRelease
  if ($LASTEXITCODE) { throw "gradle a échoué" }
} finally { Pop-Location }
New-Item -ItemType Directory -Force "$root\build" | Out-Null
Copy-Item "$here\app\build\outputs\apk\release\app-release.apk" "$root\build\MonIPTV.apk" -Force
Write-Host "APK : $root\build\MonIPTV.apk"
if ($Public) {
  Copy-Item "$root\build\MonIPTV.apk" "$root\site\tv.apk" -Force
  Write-Host "Publié par node publish-public.js : site/tv.apk (code chargé depuis ${base})"
}

# 5. Installation sur le Chromecast (débogage USB activé ; accepter l'autorisation affichée sur la TV)
# Le Chromecast est sur le Wi-Fi « Google Wifi », la Samsung sur « Orange-FEArP » : bascule le temps de l'installation
if ($Install) {
  netsh wlan connect name="Google Wifi" | Out-Null
  try {
    for ($i = 0; $i -lt 30 -and -not (Test-Connection $Tv -Count 1 -Quiet -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }
    & $adb connect "${Tv}:5555"
    & $adb -s "${Tv}:5555" wait-for-device
    & $adb -s "${Tv}:5555" install -r "$root\build\MonIPTV.apk"
    if ($LASTEXITCODE) { throw "adb install a échoué (autorisation refusée sur la TV ?)" }
    & $adb -s "${Tv}:5555" shell am start -n com.moniptv.tv/.MainActivity
    & $adb disconnect "${Tv}:5555" | Out-Null
  } finally {
    netsh wlan connect name="Orange-FEArP" | Out-Null
  }
}
