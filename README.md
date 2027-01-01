# Bus Simulator 27 na Stream Decku

[![CI](https://github.com/devMateusz132/bus-simulator-27-streamdeck/actions/workflows/ci.yml/badge.svg)](https://github.com/devMateusz132/bus-simulator-27-streamdeck/actions/workflows/ci.yml)
[![Licencja: MIT](https://img.shields.io/badge/licencja-MIT-blue.svg)](LICENSE)

Steruj autobusem ze Stream Decka. Klawisze pokazują prawdziwy stan z gry: otwarte drzwi świecą na czerwono, kierunkowskazy migają razem z lampami, a przyciski, których dany autobus nie ma, są wyszarzone.

![Przykładowe klawisze](docs/przyciski.png)

## Wymagania

- Windows 10 lub 11
- Bus Simulator 27 na PC (instalator sam znajduje wersję ze Steama)
- Stream Deck z aplikacją **Stream Deck 7.6 lub nowszą** (testowane na 8.0)

Niczego więcej nie trzeba pobierać: mod i [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS), który wczytuje go do gry, są w paczce.

## Instalacja

1. Pobierz ZIP z zakładki [Releases](https://github.com/devMateusz132/bus-simulator-27-streamdeck/releases) i rozpakuj go.
2. Zamknij grę.
3. Uruchom **`Zainstaluj.bat`**.
4. Uruchom grę i wsiądź do autobusu.
5. W aplikacji Stream Deck przeciągnij na klawisze przyciski z kategorii **Bus Simulator 27** i **Bus Simulator 27 - Auto**. Konkretny przycisk wybierasz w ustawieniach klawisza.

Aktualizacja wygląda tak samo.

## Przyciski

| Grupa | Co jest w środku |
|---|---|
| Drzwi | drzwi 1-5, wszystkie naraz, blokady, przyklęk, rampa |
| Światła | postojowe, mijania, drogowe, kierunkowskazy, awaryjne, wnętrze |
| Jazda | zasilanie, silnik, D / N / R, hamulec postojowy, ogranicznik, retarder |
| Kabina | wycieraczki, klimatyzacja, ogrzewanie, szyba, osłony, klakson, komputer, fotel, kamery, mapa |
| Wskaźniki | gotowość do jazdy, prędkość, ograniczenie, paliwo, temperatura, STOP, liczba pasażerów |
| Kurs | następny przystanek, punktualność, sprzedaż biletu, własny napis na wyświetlaczu |

**Kategoria „Auto”: kilka czynności jednym klawiszem**

| Przycisk | Co robi |
|---|---|
| Szybki start | włącza prąd i silnik bez czekania na rozruch, drugie wciśnięcie wszystko gasi |
| Przystanek | hamulec, przyklęk i drzwi. Drugie wciśnięcie czeka na pasażerów (CZEKAJ) i na sprzedaż biletu (BILET), zamyka drzwi i zwalnia hamulec. W ustawieniach wybierasz drzwi |
| Koniec kursu | bieg N, hamulec, światła, wycieraczki, silnik i prąd |
| Światła i wycieraczki | ustawia je do pory dnia i deszczu |

**Długie wciśnięcie:** każdy zwykły przycisk może mieć drugą funkcję pod przytrzymaniem przez pół sekundy. Wybierasz ją w ustawieniach klawisza, a na klawiszu widać ją jako mały kafelek w rogu.

**Animacje:** drzwi, przyklęk, rampa i kilka innych klawiszy rusza się razem z autobusem. Wyłączysz to polem „Animacja” w ustawieniach klawisza.

## Dobrze wiedzieć

- **Klawisze są wyszarzone:** wsiądź za kierownicę. Bez tego mod nie ma czego odczytać.
- **Na klawiszach jest „PAUZA”:** masz otwarte menu Esc. Gra nie przyjmuje wtedy przycisków.
- **Na klawiszach jest „BRAK MODA”:** gra działa, ale mod się nie wczytał. Najczęściej po aktualizacji gry, wtedy sprawdź, czy jest nowsza wersja paczki.
- **Sprzedaż biletów i własny napis** wymagają zalogowania w komputerze pokładowym.
- **Multiplayer nie był testowany.** Używaj w grze solo.
- **Na klawiszu Zasilanie jest „1/2”:** wciśnij go jeszcze raz. Niektóre autobusy, np. Ebusco, włączają najpierw same światła, a dopiero potem pełny prąd.
- **„Wszystkie drzwi” nie reagują:** poczekaj, aż drzwi staną. Gra pomija ten przycisk, dopóki są w ruchu.
- **Jeszcze niesprawdzone w grze:** ładowanie, światła autobusu szkolnego, pasażer na wózku, piąte drzwi oraz opcja „Automat” w ustawieniach Przystanku. Jeśli coś nie działa, zgłoś to w [Issues](https://github.com/devMateusz132/bus-simulator-27-streamdeck/issues) i podaj model autobusu.

## Odinstalowanie

- **Mod:** usuń plik `dwmapi.dll` i folder `ue4ss` z `BusSimulator27\BusSimulator27\Binaries\Win64`. Jeśli masz inne mody UE4SS, usuń tylko `ue4ss\Mods\BS27StreamDeck`.
- **Pluginy:** odinstaluj je w aplikacji Stream Deck.

## Budowanie ze źródeł

Potrzebny jest Node.js 24.

```
npm ci
npm run build
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

Gotowy ZIP trafia do `dist`. Lista przycisków jest w `src/core/catalog.ts`, a mod w `mod/BS27StreamDeck/Scripts/main.lua`.

## Licencja

[MIT](LICENSE). Paczka zawiera UE4SS (MIT) i sdpi-components firmy Corsair.

Projekt nieoficjalny, niezwiązany z astragon, Simteract ani Elgato.
