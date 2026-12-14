# Magic Sand Sort (HTML5 / itch.io Ready)

A relaxing, enchanted **sand-sorting puzzle game** inspired by *Magic Sort!*, featuring granular mineral sand physics, ASMR procedural Web Audio sand-pouring sounds, corked alchemy bottles, and 4 game modes.

## Features
- **Granular Sand Physics & Textures**: Pre-baked mineral grain textures, curved sand-dune layer tops, live conical rising sand mounds during pours, and falling sand grain + sparkle dust particles.
- **Procedural Web Audio Engine**: Synthesized granular sand-pouring ASMR, glass bottle clinks, cork pops, ascending harp chimes, and victory fanfare with zero external audio assets.
- **4 Game Modes**:
  - **Classic Alchemy**: Progressive levels introducing Veiled Sands (`?`), Tall 5-Layer Flasks, Golden Wax-Sealed Bottles, and Tiny 2-Layer Auxiliary Vials.
  - **Tall Flasks**: 5-layer deep bottles for strategic stacking.
  - **Veiled Sands**: Hidden mystery layers revealed only as you pour them clear.
  - **Zen Relax**: Calm, twist-free sand sorting.
- **Guaranteed-Solvable Levels + Magic Boosters**: Built-in heuristic puzzle solver ensures every generated level is solvable and powers the **Magic Hint**, **Undo**, **+1 Bottle**, and **Magic Sift** boosters.
- **Accessible & Responsive**: Works smoothly on desktop & mobile touchscreens, with an optional **Colorblind Alchemical Symbols** toggle.

## Hosting on itch.io
A ready-to-upload zip package (`magic-sand-sort-itch.zip`) is included in the project root.

1. On itch.io, create a new project and set **Kind of project** to **HTML**.
2. Upload `magic-sand-sort-itch.zip` and check **"This file will be played in the browser"**.
3. Recommended Embed Options:
   - **Viewport dimensions**: `960 x 640` (or `1080 x 720`) — the canvas scales cleanly to any viewport!
   - Check **Mobile friendly**
   - Check **Fullscreen button**
4. Save & publish! Because all paths are relative and there are zero external CDN dependencies, it loads instantly inside itch.io's sandboxed iframe.

## Local Preview
Run any static server in this directory, for example:
```bash
python3 -m http.server 8080
```
Then open `http://localhost:8080`.
