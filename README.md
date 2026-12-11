# petri-factorio
A petri net based planning tool for factorio.

Kleiner Live-Collab-Editor für Petri-Netze. Jeder Raum hat eine geheime URL (`/#<id>`); wer den Link hat, kann mitarbeiten.

## Bedienung
- `P` / `T` + Klick: Stelle / Transition setzen · `V` auswählen/verschieben · `Esc` zurück zu `V`
- `A` oder Shift+Ziehen: Kante von Knoten zu Knoten; ins Leere gezogen entsteht dort gleich der passende Gegenknoten
- Doppelklick auf einen Knoten (oder `Enter`): Name, Marken, Factorio-Icon · Doppelklick auf eine Kante: Gewicht
- `L` Auto-Layout · `F` einpassen · `Entf` löschen · `Strg+Z` / `Strg+Shift+Z` rückgängig/wiederholen
- Mausrad zoomt, Leerfläche ziehen verschiebt; Export/Import als JSON-Backup

## Entwicklung
```sh
pnpm install
pnpm test      # Geometrie (Brücken an Kreuzungen)
pnpm preview   # Build + lokaler Worker mit Durable Object auf http://localhost:8787
pnpm icons     # Icons einmalig neu vom Factorio-Wiki laden (public/icons)
```

## Deploy
`pnpm run deploy` (vorher `npx wrangler login`). Die Domain `factorio.gobin.studio` ist in `wrangler.jsonc` als Custom Domain eingetragen; Cloudflare legt DNS-Eintrag und Zertifikat beim Deploy selbst an, sofern die Zone `gobin.studio` im selben Account liegt.
Es ist ein Worker mit Static Assets statt Cloudflare Pages, weil Pages keine Durable Objects (für den Live-Sync) definieren kann.

Factorio-Icons © Wube Software, aus dem offiziellen Factorio-Wiki; nur für den privaten Gebrauch.
