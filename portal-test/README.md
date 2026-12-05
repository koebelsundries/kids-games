# Portal Test Room (3D feel test)

One test chamber for trying out 3D portals on phones and computers. Static site: drop this folder into the kids-games repo as `portal-test/`. All paths are relative; Home links to `../`.

- `index.html`, `style.css`: page and on-screen controls
- `js/main.js`: the game engine (portal placement, rendering through portals, teleporting, a small box collider, sounds, level loading)
- `js/levels/level1.js`, `level2.js`: one data module per level (boxes, spawn, cube, button, door, hints, goo, checkpoints). Add a level by writing `levelN.js` and adding it to the `LEVELS` list at the top of `main.js`. `util.js` has a `slab()` helper that cuts white panels into dark walls/floors.
- `vendor/`: Three.js r181 (MIT), loaded locally with no CDN

URL options: `?debug` shows an FPS counter. `?q=low` or `?q=high` forces the quality setting. The HQ/LQ button in the top right also toggles it and remembers the choice.

Controls. Desktop: WASD move, mouse look (click to lock), left click blue, right click orange, Space jump, E grab, R reset.
Touch: left thumbstick to move, drag anywhere else to look, BLUE / ORANGE / JUMP / GRAB on the right.

Levels: 1 The Test Room, 2 The Gap (goo pit fling + carry the cube through a portal). Both are always unlocked; the level select (Levels button) shows a check mark for finished levels. Progress is saved in localStorage (`portal3d-progress`). `?level=2` jumps straight to a level.

Cache-busting: bump `?v=` on style.css and js/main.js in index.html, and on the level imports at the top of js/main.js, whenever files change (no service worker).
