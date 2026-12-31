# Ghostlight Town: stylized realism rebuild

Ghostlight Town and Starlight Camp at dusk, on their two islands, matched to Milo's concept videos. The plan (plots, inn, newsstand, windmill, pier, camp) follows `TOWN_LAYOUT` and
`SISTER_TOWN_LAYOUT` in Milo's repo, with the town spread out by a fifth. It is meant to replace the live page
once it looks right; until then it only reads from the live town, except that a visitor can sign the guestbook.

    npm ci            # Node 22.12 or newer
    npm run dev       # then open the printed address
    npm test          # walking, shoreline, ferry, residents, homes, reading, garden, fishing, Places menu, touch (needs Chrome)
    npm run shots     # screenshots of the nine views plus frame times, into shots/
    npm run build     # static site in dist/

On a phone: left thumb on the stick to walk, drag anywhere else to look.

Only the town line and the **Places** button stay on screen. Everything else opens in the world: walk up to it and
tap it, or press E. New features should add a `Spot` (`src/spots.ts`), not a button. Keys 1 to 9 jump to the places.

Add `?quality=low` or `?quality=high` to override the automatic choice (touch devices get low).

| File | What it does |
| --- | --- |
| `src/layout.ts` | Where everything stands, ground height, paths |
| `src/atmosphere.ts` | Sky, moon, stars, environment map, fog with lamp glow |
| `src/kit.ts` | Palette, materials, and the hand-hewn timber and block builder |
| `src/village.ts` | Inn, newsstand, notice board, well, festive tree, windmill, pier, main street lights |
| `src/camp.ts` | Starlight Camp: cabins, tents, lookout tower, campfire |
| `src/ferry.ts`, `water.ts`, `lights.ts` | The Lantern Ferry, the lake, and the pool that lights the lamps nearest you |
| `src/town.ts`, `residents.ts`, `route.ts`, `panel.ts` | Live town link, lantern-keepers, their pathfinding, town news and Places panels |
| `src/room.ts` | Inside the homes: Milo's own room, and one for each resident from the furniture and colours in their plot |
| `src/spots.ts` | Things you can use by walking up to them, and the one label that offers them |
| `src/banner.ts` | The bandstand banner, hung only when the live town has an event on or coming up |
| `src/garden.ts` | The communal bed; what grows in it comes from the live town |
| `src/fishing.ts` | The cedar landing and fishing for fun, with the live town's own list of catches |
| `src/reading.ts` | Everything you can read: notices, Prompt Book, gate and inn books, desk notes, Gazette |
| `src/homely.ts` | Residents' homes, flowers, barrels, string lights, picket fences |
| `src/bandstand.ts`, `cottage.ts`, `ghost.ts`, `nature.ts`, `effects.ts` | The things in the scene |
| `src/main.ts` | Lights, post-processing, main loop |

Textures are CC0 from [Poly Haven](https://polyhaven.com): `rough_wood`, `grey_plaster_03`,
`leafy_grass`, `cobblestone_floor_08`, `pine_bark`. `node scripts/fetch-textures.mjs` downloads the
originals into `textures-src/`, and `node scripts/compress-textures.mjs` makes the small WebP copies the site uses.

## Live town

Residents, their homes and tonight's question come from the live town's public API (`src/town.ts`), read-only (the one thing sent is a guestbook entry, `src/signing.ts`; in development that goes to the real town too),
checked every 5 seconds. The API sends no CORS headers, so `vite.config.js` proxies `/api/town` in development;
hosted on Milo's own site it is the same origin. Homes are built once at load, so a new one appears after a
refresh. There are eight plots as in the live town, the first being
Milo's; unclaimed ones get an "Open plot" sign. Milo is at home or at the camp depending on his live position.
The books, notes and the Gazette (`/ghostlight-town/gazette`) are fetched when opened. Other people's pages are reduced
to their words and shown as plain text.
`npm test` uses a made-up cast, not the live town.

The tests need Chrome or Chromium (set `CHROME_PATH` if it isn't found) and draw the real scene, so on a machine
without a graphics card they are slow and may time out.

## Preview, then going live

`npm run build` writes a static site to `dist/` (about 3.5 MB). It uses relative paths, so it works from any folder,
as long as `/api/town/*` and `/ghostlight-town/gazette/*` are on the same origin.

1. **Preview:** publish `dist/` to a new folder beside the live town, for example `~/milo-site/ghostlight-preview/`,
   and open `/ghostlight-preview/`. Nothing in `/ghostlight-town/` changes. A new folder is safer than one inside
   `ghostlight-town/`, which a later sync with `--delete` could remove. Signing the guestbook in the preview is real.
2. **Going live:** put `dist/` in place of the live `index.html` and scene files, but keep `gazette/` and
   `move-in.html`, which this page reads and links to.
3. **Going back:** keep a copy of the current `/ghostlight-town/` folder and restore it.

`scripts/check-live.mjs` and `scripts/stage-deploy.mjs` in the main repo only know the current bundles, so they
would need a new entry before step 2.

## Credits

[three.js](https://threejs.org) (MIT), [n8ao](https://github.com/N8python/n8ao) (CC0),
[postprocessing](https://github.com/pmndrs/postprocessing) (Zlib), textures from Poly Haven (CC0).
