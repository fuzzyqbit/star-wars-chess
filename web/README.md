# Star Wars Chess — web build

Static HTML/JS port of the Tkinter desktop game. Runs in any modern browser.

## Run locally

```sh
cd web
python3 -m http.server 8080
# open http://localhost:8080
```

Or use any static server (e.g. `npx serve .`). Opening `index.html` directly
via `file://` will **not** work because ES modules require HTTP(S).

## Deploy to GitHub Pages

1. Push this repo to GitHub.
2. Repo Settings → Pages → Source: "Deploy from a branch".
3. Branch: `main`, Folder: `/web`. Save.
4. Pages serves `https://<user>.github.io/<repo>/`.

`.nojekyll` is included so Pages serves `js/` and `assets/` verbatim.

## Files

| File | Role |
|---|---|
| `index.html` | canvas + module entry |
| `css/styles.css` | viewport sizing, touch CSS |
| `js/main.js` | bootstrap, DPR scaling, chess.js import |
| `js/game.js` | state machine, render loop, overlays, input |
| `js/board.js` | board math + draw |
| `js/pieces.js` | sprite loader + edge-aware chroma key |
| `js/fx.js` | move/capture animation + attack FX |
| `js/ai.js` | adaptive negamax (localStorage-persisted skill) |
| `js/themes.js` | Original / Clone Wars theme data |
| `assets/images/*.jpeg` | piece sprites |

## Notes

- AI is a self-contained negamax (depth 1–4). No Stockfish/WASM dependency,
  so GH Pages serves it without extra setup. Skill adapts from your play.
- Player rating persists to `localStorage` under key `swchess_rating`.
- Sprite background removal runs once per theme load on the client; cached
  for the session in memory.
- Touch input handled via `pointerdown` so iOS/Android work as desktop.
- Canvas internal resolution is 800×900; CSS scales to viewport.

## Known limitations

- First sprite load on slow CPUs takes ~1–2 s (12 jpegs ×
  edge-flood + scale). After that it's instant.
- AI depth 4 is ~weak club level. Easy to beat — by design (adaptive).
- chess.js v1 is loaded from `esm.sh` CDN. To ship fully offline,
  vendor `chess.mjs` under `web/vendor/` and update the import in
  `js/main.js`.
