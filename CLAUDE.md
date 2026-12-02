# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris. No build, no deps, no package.json. Three files: `index.html`, `style.css`, `game.js`.

## Run

Open `index.html` directly, or serve statically:

```bash
python3 -m http.server 8000
```

No tests, no linter, no build step.

## Architecture

All game logic lives in `game.js` (~300 lines, single file, no modules). Key pieces:

- **Board state**: `ROWS × COLS` matrix, each cell is `0` (empty) or color index `1–7` identifying the locked piece.
- **Pieces** (`PIECES`): square matrices; rotation = transpose + reverse rows (`rotateCW`).
- **Collision** (`collide`): checks bounds + overlap against locked board.
- **Wall kicks** (`tryRotate`): on rotation collision, retries with ±1, ±2 column offsets before rejecting.
- **Game loop** (`loop`): `requestAnimationFrame`; accumulates dt, drops piece when dt ≥ `dropInterval`.
- **Scoring**: `LINE_SCORES = [0, 100, 300, 500, 800]` × level; hard drop +2/cell, soft drop +1/row.
- **Level/speed**: level up every 10 lines; `dropInterval = max(100, 1000 − (level−1) × 90)` ms.
- **Ghost piece** (`ghostY`): drawn at projected landing row with `globalAlpha = 0.2`.
- **Rendering**: two canvases — `#board` (main, 300×600) and `#next` (preview).

## Tunable constants (top of `game.js`)

`COLS`, `ROWS`, `BLOCK`, `COLORS`, `LINE_SCORES`, `dropInterval`. If `COLS`/`ROWS`/`BLOCK` change, also update `width`/`height` on `<canvas id="board">` in `index.html` (must equal `COLS*BLOCK` × `ROWS*BLOCK`).

## Language note

README and UI strings are in Spanish; keep user-visible text in Spanish unless asked otherwise.
