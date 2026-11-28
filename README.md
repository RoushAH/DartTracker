# DartTracker

A retro green-screen darts scorer for **301 / 501**, double-out, built as an installable PWA.
It's plain static files with no build step, and it works offline once loaded.

## Entering scores

Type a turn and press **Enter** (on a phone, use the on-screen keypad):

| Input            | Meaning                              |
|------------------|--------------------------------------|
| `110`            | Total for the turn                   |
| `T20 D20 10`     | Each dart, separated by spaces       |
| `T`n / `D`n / n  | Treble / double / single             |
| `B` / `DB`       | Bull (25) / double bull (50)         |
| `0`              | Miss                                 |

If you enter fewer than 3 darts, the missing darts count as misses (or you checked out early).
A total that finishes the leg is accepted when that score can be finished on a double.

**Rules:** you must finish exactly on a double (or DB). Going below 0, leaving 1, or reaching 0
without a double is a **bust**, and the score goes back to where it was at the start of the turn.

**Commands:** `UNDO` / `U`, `NEW`, `REMATCH`, `HELP` / `?`

Matches are first to *N* legs per set and first to *M* sets, for 1–4 players. The first thrower
rotates each leg. Each player shows their match 3-dart average, leg average, darts thrown and
highest turn. Everything is saved in the browser, so a refresh won't lose your game.

## Run locally

```sh
python -m http.server 8000
# open http://localhost:8000
```

## Deploy to GitHub Pages

1. Push to `main`.
2. Repo **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
3. Open `https://<user>.github.io/DartTracker/` on your phone and choose **Add to Home Screen** / **Install**.

The app serves its cached copy first and refreshes it in the background, so changes appear on
the visit *after* a deploy. If you add or rename files, add them to `ASSETS` and bump `CACHE` in `sw.js`.

## Development

- `js/engine.js` holds the rules (parsing, busts, legs/sets, stats). It has no DOM code.
- `js/app.js` holds the terminal UI, keypad, setup dialog and storage.
- Tests: `node --test tests/engine.test.js`
- Icons: `python tools/make_icons.py` (needs Pillow)
