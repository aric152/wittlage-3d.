# WITTLAGE — Schatten über der Burg

Ein eigenständiges Third-Person-Fantasy-Action-RPG für den Browser. Die Richtung verbindet östliche Dark-Fantasy-MMORPG-Stimmung mit einer eigenen Welt, Figuren, Handlung und vollständig prozedural gebauten Low-Poly-Modellen.

## Spielen

**Lokal:** Node.js genügt; npm oder ein Build-Schritt sind nicht nötig.

1. Öffne diesen Ordner im Terminal.
2. Starte node server.mjs oder doppelklicke serve.bat.
3. Öffne http://localhost:8000.

Der lokale Server ist nötig, damit der Browser das ES-Modul von Three.js laden kann. Die Engine selbst wird als fest versioniertes Modul von jsDelivr geladen. Die offizielle Three.js-Anleitung beschreibt diese CDN- und Import-Map-Einbindung: https://threejs.org/manual/pages/installation.html.

## Steuerung

| Eingabe | Aktion |
|---|---|
| WASD / Pfeile | Bewegen |
| Umschalt | Laufen |
| Maus ziehen | Third-Person-Kamera drehen |
| Mausrad | Kameraabstand ändern |
| Linksklick / Leertaste | Schwertangriff |
| F / Eingabetaste | Sprechen, sammeln oder Nebelmal reinigen |
| E | Heiltrank trinken |
| I / J / M | Tasche / Tagebuch / Karte |
| Escape | Fenster schließen |

Auf schmalen Bildschirmen gibt es ein Touch-Bewegungsfeld sowie Angriffs- und Trankknöpfe. Spielstände werden lokal im Browser gespeichert.

## Abenteuer

Sprich mit Meffi am Dorfplatz. Besiege an den drei Nebelmalen im Zedernhain die Wächter und reinige die Malstellen. Berichte anschließend Meffi. Lucas am See kann dir Heiltränke geben. Kräuter lassen sich am Moorpfad und am See sammeln und beim Kessel am Haus zu Heiltränken brauen. Santa bietet eine optionale Suche nach Bernsteinharz an; Jacob kann dein Haus ausmalen.

In der Spielwelt findest du unter anderem Burg Wittlage, die Taverne „Zum schwarzen Geifer“, den Moorpfad, den Kräuterhain, Stillwassersee und ein kleines Teehaus. Brösel bleibt als Hofnarr eine gemiedene Figur mit seinem auffälligen Narrenkopfschmuck.

## GitHub Pages

Das Repository enthält einen Workflow unter .github/workflows/pages.yml. Nach dem Push auf main veröffentlicht GitHub Pages das Spiel. Wähle im Repository unter Settings → Pages → Build and deployment → GitHub Actions als Quelle.

Three.js kommt über ein fest versioniertes CDN-Modul; eigene Modelle, Gelände und Oberflächen werden im Browser aus Geometrie erzeugt. Es werden keine Metin2-Dateien, Markenabbildungen oder externen Spielgrafiken verwendet.

## Projektdateien

- index.html — Startseite und Oberfläche
- game.js — 3D-Welt, Kampf, Figuren, Quests, Inventar und Speicherstand
- server.mjs / serve.bat — lokaler Vorschau-Server
- .github/workflows/pages.yml — Veröffentlichung über GitHub Pages

Neue Handlungselemente, Dialoge und Umsetzungen offener Figurenrollen sind Gestaltungsvorschläge für Wittlage.

