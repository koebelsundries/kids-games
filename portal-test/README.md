# Portal Test Room (3D feel test)

One test chamber for trying out 3D portals on phones and computers. Static site: drop this folder into the kids-games repo as `portal-test/`. All paths are relative; Home links to `../`.

- `index.html`, `style.css`: page and on-screen controls
- `js/main.js`: the game (room, portal placement, rendering through portals, teleporting, a small box collider, sounds)
- `vendor/`: Three.js r181 (MIT), loaded locally with no CDN

URL options: `?debug` shows an FPS counter. `?q=low` or `?q=high` forces the quality setting. The HQ/LQ button in the top right also toggles it and remembers the choice.

Controls. Desktop: WASD move, mouse look (click to lock), left click blue, right click orange, Space jump, E grab, R reset.
Touch: left thumbstick to move, drag anywhere else to look, BLUE / ORANGE / JUMP / GRAB on the right.
