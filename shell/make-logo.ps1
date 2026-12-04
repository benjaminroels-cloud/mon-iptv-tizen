# Régénère shell\icon.png, logo.png, banner.png et docs\logo.png à partir de shell\logo-src.html (logo vectoriel).
# Usage : powershell -ExecutionPolicy Bypass -File shell\make-logo.ps1   (Chrome + Python/Pillow requis)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = "$root\shell\logo-src.html"
$big = "$env:TEMP\moniptv-logo-1024.png"
if (Test-Path $big) { Remove-Item $big }
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
  --window-size=1024,1024 --virtual-time-budget=4000 "--screenshot=$big" ("file:///" + ($src -replace '\\', '/')) 2>$null
for ($i = 0; $i -lt 20 -and -not (Test-Path $big); $i++) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Path $big)) { throw "rendu Chrome absent" }
# Téléviseur seul, fond transparent (menu de l'appli)
$mark = "$env:TEMP\moniptv-mark.png"
if (Test-Path $mark) { Remove-Item $mark }
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
  --default-background-color=00000000 --window-size=1024,1024 --virtual-time-budget=4000 "--screenshot=$mark" ("file:///" + ($src -replace '\\', '/') + "#mark") 2>$null
for ($i = 0; $i -lt 20 -and -not (Test-Path $mark); $i++) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Path $mark)) { throw "rendu Chrome (mark) absent" }
python -c @"
from PIL import Image
big = Image.open(r'$big').convert('RGB')
sq = big.resize((512, 512), Image.LANCZOS)
for p in (r'$root\shell\icon.png', r'$root\shell\logo.png', r'$root\docs\logo.png'): sq.save(p, optimize=True)
# Bannière Google TV 16:9 : logo au centre, fond prolongé ligne par ligne (dégradé vertical sans couture)
t = big.resize((360, 360), Image.LANCZOS)
b = Image.new('RGB', (640, 360))
for y in range(360):
    c = t.getpixel((2, y))
    for x in range(640): b.putpixel((x, y), c)
b.paste(t, (140, 0))
b.save(r'$root\shell\banner.png', optimize=True)
Image.open(r'$mark').convert('RGBA').resize((192, 192), Image.LANCZOS).save(r'$root\docs\logo-mark.png', optimize=True)
"@
Write-Host "Logo régénéré : icon.png, logo.png, banner.png, docs\logo.png, docs\logo-mark.png"
