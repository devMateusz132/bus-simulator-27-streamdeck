# Instaluje mod do Bus Simulator 27 i dwa pluginy do Stream Decka.
# Najprościej uruchomić przez Zainstaluj.bat. Parametry:
#   -Game "ścieżka"   folder gry, gdy instalator go nie znajdzie
#   -SkipGame         tylko Stream Deck, gra może działać
#   -Profile          dodaje gotowy profil z dist\profile (wcześniej: npm run profile)
param(
    [string]$Game,
    [switch]$SkipGame,
    [switch]$Profile
)
$ErrorActionPreference = 'Stop'
trap {
    Write-Host "`nNie udało się: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$modName = 'BS27StreamDeck'
$plugins = 'com.mateusz.bus-simulator-27.sdPlugin', 'com.mateusz.bus-simulator-27-auto.sdPlugin'
$exeInGame = 'BusSimulator27\Binaries\Win64\BusSimulator27-Win64-Shipping.exe'

function Find-Game {
    $steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
    if (-not $steam) { return }
    $libraries = @($steam)
    $list = Join-Path $steam 'steamapps\libraryfolders.vdf'
    if (Test-Path $list) {
        $libraries += [regex]::Matches([IO.File]::ReadAllText($list), '"path"\s+"([^"]+)"') | ForEach-Object { $_.Groups[1].Value -replace '\\\\', '\' }
    }
    $libraries | ForEach-Object { Join-Path $_ 'steamapps\common\BusSimulator27' } | Where-Object { Test-Path (Join-Path $_ $exeInGame) } | Select-Object -First 1
}

foreach ($name in $plugins) {
    if (-not (Test-Path (Join-Path $PSScriptRoot "$name\bin\plugin.js"))) { throw 'Brak zbudowanych pluginów. Pobierz ZIP z wydania albo uruchom: npm ci, npm run build.' }
}
# Windows oznacza pobrane pliki jako obce i potrafi blokować biblioteki DLL.
Get-ChildItem $PSScriptRoot -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\node_modules\\' } | Unblock-File -ErrorAction SilentlyContinue

# --- gra: UE4SS, sygnatura dla tej gry i mod
if (-not $SkipGame) {
    if (-not $Game) { $Game = Find-Game }
    if (-not $Game) { $Game = (Read-Host 'Nie znalazłem gry. Wklej ścieżkę do folderu BusSimulator27').Trim('" ') }
    if (-not (Test-Path (Join-Path $Game $exeInGame))) { throw "w folderze `"$Game`" nie ma Bus Simulator 27." }
    if (Get-Process BusSimulator27-Win64-Shipping -ErrorAction SilentlyContinue) { throw 'najpierw zamknij grę.' }

    $bin = Split-Path (Join-Path $Game $exeInGame)
    $ue = Join-Path $bin 'ue4ss'
    $mods = Join-Path $ue 'Mods\mods.txt'
    if (-not (Test-Path (Join-Path $ue 'UE4SS.dll'))) {
        $src = Join-Path $PSScriptRoot 'vendor\ue4ss-4.0.0\release'
        if (-not (Test-Path $src)) { throw 'brak UE4SS w folderze vendor. Pobierz ZIP z wydania albo uruchom scripts\package.ps1.' }
        Copy-Item (Join-Path $src '*') $bin -Recurse -Force
        Copy-Item (Join-Path $PSScriptRoot 'game-config\mods.txt') $mods -Force
    }
    elseif (-not (Select-String -Path $mods -Pattern "^\s*$modName\s*:" -Quiet)) {
        # UE4SS już był w grze: dopisujemy się do listy, inne mody zostają bez zmian.
        [IO.File]::WriteAllText($mods, "$modName : 1`r`n" + [IO.File]::ReadAllText($mods))
    }
    Copy-Item (Join-Path $PSScriptRoot 'game-config\UE4SS_Signatures') $ue -Recurse -Force
    Copy-Item (Join-Path $PSScriptRoot "mod\$modName") (Join-Path $ue 'Mods') -Recurse -Force
    Write-Host "Mod zainstalowany: $Game"
}

# --- Stream Deck: pluginy i profil (aplikacja wczytuje je przy starcie)
$store = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$app = Get-Process StreamDeck -ErrorAction SilentlyContinue | Select-Object -First 1
$exe = if ($app) { $app.Path } else { Join-Path $env:ProgramFiles 'Elgato\StreamDeck\StreamDeck.exe' }
if (-not (Test-Path $exe)) { throw 'nie ma aplikacji Stream Deck. Zainstaluj ją z elgato.com i uruchom instalator ponownie.' }
if ($app) {
    # Najpierw prośba o zamknięcie, żeby aplikacja zapisała profile. Siłowo dopiero po 10 s.
    & taskkill.exe /IM StreamDeck.exe | Out-Null
    if (-not $app.WaitForExit(10000)) { Stop-Process -Name StreamDeck -Force }
    Start-Sleep 2
}
New-Item -ItemType Directory -Force (Join-Path $store 'Plugins') | Out-Null
foreach ($name in $plugins) {
    $target = Join-Path $store "Plugins\$name"
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Copy-Item (Join-Path $PSScriptRoot $name) $target -Recurse
}
if ($Profile) {
    # Podmienia poprzednią wersję gotowego profilu, razem ze zmianami, które w nim zrobiono.
    foreach ($p in Get-ChildItem (Join-Path $PSScriptRoot 'dist\profile') -Directory -Filter '*.sdProfile') {
        $old = Join-Path $store "ProfilesV3\$($p.Name)"
        if (Test-Path $old) { Remove-Item $old -Recurse -Force }
        Copy-Item $p.FullName $old -Recurse
    }
    Write-Host 'Profil dodany.'
}
Start-Process $exe -ArgumentList '--runinbk'
Write-Host 'Pluginy zainstalowane, Stream Deck uruchomiony ponownie.'
Write-Host "`nGotowe. Uruchom grę i wsiądź do autobusu." -ForegroundColor Green
