# Bubble Shooter

**Status: Finished (v1.2, December 2026).** Playable on desktop and phones, installable, plays offline.

A bubble-popping aim game. Fire glossy bubbles up into a hanging cluster and bank them off the side walls. Join three or more of a colour to pop them, and anything left hanging falls for double points. Every few shots that miss, a new row pushes in from the top. Clear the board to go up a level, and don't let the bubbles reach the dashed line.

**Play:** https://zach-shirley.github.io/bubble-shooter/

![Bubble Shooter: rows of glossy coloured bubbles with an aiming guide bouncing off the walls](docs/screenshot.png)

## How to play

- There is no rules page to read first. Short tips (`src/tips.ts`) each appear once, when they first matter: aiming, the row countdown, falling bubbles, swapping, the dashed line and the bomb.
- The run is saved after every shot. Close the page or go to the menu, and Continue picks it up where it was.
- Aim with the mouse, or drag your finger, and let go (or click) to fire. Keyboard: ← → aim, Space or ↑ fires.
- Bubbles bounce off the side walls. The dotted guide shows where your shot will land.
- Join 3 or more of one colour to pop them (10 points each). Bubbles left hanging from nothing fall (20 each, doubled when 6 or more fall at once).
- Tap the NEXT bubble or the shooter (or press X or Shift) to swap the two bubbles.
- Each colour has a jar. Bubbles that pop or fall fill it (20 fill a jar), and a full jar can be loaded as a special bubble whenever you like: tap it, or press 1 to 6. **Balloon** (pink) takes off the top row and lifts everything up, **Rainbow** (yellow) pops every group it touches, **Paint** (blue) turns nearby bubbles into the colour you're holding, **Sweep** (green) clears the row it hits, **Drill** (purple, from level 3) goes straight through, and **Bomb** (orange, from level 5) clears what's near. White rings show what it will change before you fire. Jars carry over to the next level.
- The dots beside the shooter count the shots left before a new row pushes in. Only shots that pop nothing count down. Level 1 has only two new rows to come and level 2 four; after that the dots give way to "No more rows".
- Clearing the board gives a bonus and the next level: more rows, more colours, fewer shots between new rows. After 1,500 points a 💣 bomb sometimes turns up and clears everything near where it lands.
- Each bubble colour also has its own shape inside (heart, star, drop, leaf, diamond, dot), so colours can be told apart without colour.
- Esc or P pauses. Enter plays again from the end screen.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5611
npm test
npm run build      # base "/"
BASE_PATH=/play/bubble-shooter/ npm run build   # or: npx vite build --base=/play/bubble-shooter/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas. `src/engine.ts` holds the rules apart from the drawing:
- a hex grid stored as offset rows, with half the rows shifted (which ones flip when a row pushes in);
- shot tracing in small steps with wall bounces;
- snapping to the nearest empty cell that's attached to the ceiling or a bubble;
- flood-fill matching, then a second flood from the ceiling to find hanging bubbles;
- jars and special bubbles (`src/powers.ts` names them);
- row pushes, the danger line, and shot colours drawn only from colours still on the board.

The same trace drives the aiming guide, so the guide always matches where the bubble lands. A simple aiming bot plays the menu demo.

All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): an original bouncy tune in F major, plus pops that rise in pitch through a big group, falling-bubble slides, and a rumble when a row pushes in. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/bubble-shooter/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (29 tests):
  - jars fill, load, empty and save, and each special bubble does what it says;
  - a saved board carries on exactly, and a damaged save is ignored;
  - tips come once each, in a sensible order;
  - starting rows, with a shot colour that's on the board;
  - a straight shot sticks to the middle of the ceiling;
  - wall bounces;
  - popping three plus a hanging bubble falling, with the right points;
  - misses push a row in, and levels 1 and 2 run out of new rows;
  - reaching the danger line ends the game;
  - snapping only to attached cells;
  - an aiming bot clears all 8 early boards it tries.
- Headless Chromium (Playwright):
  - how-to, menu and play at 1280×720, 390×844 and 844×390;
  - real arrow-key aiming, Space to fire, and X to swap;
  - mouse aiming and clicks clear level 1 and move up to level 2;
  - drag-and-release firing on phones;
  - pause;
  - game over and Enter to play again;
  - the service worker registers;
  - no console errors.
- A separate AI play-test of the live game covered mouse, keys and touch, level clears, game over, pause and saving. Fixed in v1.1:
  - tapping the shooter while a bubble was flying swapped the colour that landed (now ignored mid-flight);
  - Enter during the short game-over pause started a hidden new game under the Game over panel (Enter now waits for the panel);
  - Esc on the first How to play screen didn't remember it was seen;
  - a first high score now says "New high score!", and the level banner no longer covers the top bubbles.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- One endless mode with levels. High score and best level are stored per device (localStorage).

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Bubble shooters are a familiar genre. This game's own pieces are the glossy shape-marked bubbles and twilight look, the miss countdown, the bomb bubble, level progression, and the music.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system. The 💣 is the visitor's own emoji font.

## License

All rights reserved; source is public to read.
