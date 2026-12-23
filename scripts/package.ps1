# Składa paczkę do wydania: dist\BusSim27-StreamDeck-<wersja>.zip i plik .sha256.
# Wcześniej: npm ci, npm run build. UE4SS pobiera z oficjalnego wydania i sprawdza sumę kontrolną.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path $PSScriptRoot
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version

$ue = Join-Path $root 'vendor\ue4ss-4.0.0\release'
if (-not (Test-Path (Join-Path $ue 'ue4ss\UE4SS.dll'))) {
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    $zip = Join-Path ([IO.Path]::GetTempPath()) 'UE4SS_v4.0.0.zip'
    Invoke-WebRequest 'https://github.com/UE4SS-RE/RE-UE4SS/releases/download/v4.0.0/UE4SS_v4.0.0.zip' -OutFile $zip -UseBasicParsing
    $expected = '251AD0D1381A241750E036F5918CBF2B5D7EC58EBC608CB2DD09D459D0C81E45'
    $actual = (Get-FileHash $zip -Algorithm SHA256).Hash
    if ($actual -ne $expected) { throw "Suma kontrolna UE4SS się nie zgadza: $actual" }
    Expand-Archive $zip $ue -Force
    Remove-Item $zip
}

$name = "BusSim27-StreamDeck-$version"
$out = Join-Path $root "dist\$name"
$archive = "$out.zip"
foreach ($old in $out, $archive, "$archive.sha256") { if (Test-Path $old) { Remove-Item $old -Recurse -Force } }
New-Item -ItemType Directory -Force (Join-Path $out 'vendor\ue4ss-4.0.0') | Out-Null

$items = 'Zainstaluj.bat', 'install.ps1', 'README.md', 'LICENSE', 'docs', 'mod', 'game-config', 'com.mateusz.bus-simulator-27.sdPlugin', 'com.mateusz.bus-simulator-27-auto.sdPlugin'
foreach ($item in $items) { Copy-Item (Join-Path $root $item) $out -Recurse }
Copy-Item $ue (Join-Path $out 'vendor\ue4ss-4.0.0') -Recurse
Get-ChildItem $out -Recurse -Directory -Filter logs | Remove-Item -Recurse -Force
foreach ($plugin in Get-ChildItem $out -Directory -Filter '*.sdPlugin') {
    if (-not (Test-Path (Join-Path $plugin.FullName 'bin\plugin.js'))) { throw "Najpierw npm run build (brak $($plugin.Name)\bin\plugin.js)" }
}

Compress-Archive $out $archive
Remove-Item $out -Recurse -Force
$hash = (Get-FileHash $archive -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$archive.sha256", "$hash  $name.zip`n")
Write-Output "$name.zip  $([Math]::Round((Get-Item $archive).Length / 1MB, 1)) MB  $hash"
