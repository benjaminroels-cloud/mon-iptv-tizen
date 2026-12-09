# Logo de la version publique « IPTV BOX » : shell\public\icon.png, logo.png, banner.png + site\logo.png (utilises par android\build.ps1 -Public)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = "$root\shell\logo-src.html"
$big = "$env:TEMP\iptvbox-logo-1024.png"
if (Test-Path $big) { Remove-Item $big }
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
  --window-size=1024,1024 --virtual-time-budget=4000 "--screenshot=$big" ("file:///" + ($src -replace '\\', '/') + "#box") 2>$null
for ($i = 0; $i -lt 20 -and -not (Test-Path $big); $i++) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Path $big)) { throw "rendu Chrome absent" }
python -c @"
from PIL import Image
big = Image.open(r'$big').convert('RGB')
sq = big.resize((512, 512), Image.LANCZOS)
for p in (r'$root\shell\public\icon.png', r'$root\shell\public\logo.png', r'$root\site\logo.png'): sq.save(p, optimize=True)
t = big.resize((360, 360), Image.LANCZOS)
b = Image.new('RGB', (640, 360))
for y in range(360):
    c = t.getpixel((2, y))
    for x in range(640): b.putpixel((x, y), c)
b.paste(t, (140, 0))
b.save(r'$root\shell\public\banner.png', optimize=True)
"@
Write-Host "Logo public genere"
