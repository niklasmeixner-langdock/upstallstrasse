# Upstallstraße 3D-Modell
`npm install --legacy-peer-deps`, dann `npm run dev` (Entwicklung) oder `npm run build` (eine eigenständige `dist/index.html`).
- `src/plan.js`: Maße aus den Bauantragsplänen, Einheiten und Beispiel-Belegung (`FREE`)
- `src/buildings.js`, `src/site.js`: Hallen und Gelände
- `src/config.js`: Postfach für Mietanfragen
- `src/overlay.js`: Status-Ebene, `src/hud.js`: Seitenleiste mit Lageplan, Liste und Details, `src/main.js`: Kamera, Licht, Bedienung

Die Website liegt fertig gebaut im Branch `gh-pages` (Inhalt von `dist/`) und läuft über GitHub Pages: https://niklasmeixner-langdock.github.io/upstallstrasse/
