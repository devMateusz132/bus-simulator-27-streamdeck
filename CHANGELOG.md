# Historia zmian

Format oparty na [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), wersje według [Semantic Versioning](https://semver.org/lang/pl/).

## [1.0.1] - 2026-12-26

### Naprawiono
- Szybki start i Koniec kursu w autobusach z trzystopniową stacyjką (np. Ebusco 3.0). Silnik odpalał się przy niepełnym zasilaniu i nie dało się go zgasić tym samym klawiszem.
- Rozpoznawanie wyposażenia w 12 autobusach, m.in. Ebusco, Mercedes Citaro i eCitaro oraz BYD 18 m. Klawisze, których dany autobus nie ma, mogły być aktywne.
- Przystanek wciśnięty, gdy drzwi są jeszcze w ruchu. Gra pomija wtedy przycisk drzwi i makro czekało kilkanaście sekund, teraz ponawia po 2,5 s.

### Zmieniono
- Klawisz Zasilanie pokazuje na żółto „1/2”, gdy działają światła, ale na silnik jest jeszcze za mało prądu.

### Sprawdzone w grze
- Przyciski i makra w kolejnych 10 autobusach: Ebusco 2 (12 i 18 m) i 3.0, BYD 12 i 18 m, Blue Bird Sigma oraz Enviro 100EV, 200, 500 i 500EV. Pierwszy raz także retarder i czwarte drzwi.
- Rozpoznawanie wyposażenia sprawdzone na razie tylko poza grą, na nazwach wszystkich 70 autobusów.

## [1.0.0] - 2026-12-23

Pierwsze wydanie.

### Dodano
- Przyciski kokpitu z odczytem stanu na żywo: drzwi, światła, jazda, wycieraczki, klimat, kabina i kamery.
- Wskaźniki: gotowość do jazdy, prędkość, ograniczenie, paliwo, temperatura, STOP, liczba pasażerów, następny przystanek i punktualność.
- Sprzedaż biletu, o który prosi pasażer, oraz własny napis na wyświetlaczu autobusu.
- Kategoria „Auto”: szybki start, przystanek, koniec kursu, światła i wycieraczki.
- Druga funkcja pod długim wciśnięciem klawisza.
- Instalator, który sam znajduje grę na Steamie i nie rusza innych modów UE4SS.

### Jeszcze niesprawdzone w grze
- Ładowanie, retarder, światła autobusu szkolnego, pasażer na wózku, piąte drzwi, opcja „Automat” i multiplayer.
