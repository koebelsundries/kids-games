// Level 2: The Gap.
//  Part 1: a 5 m goo pit. Climb the perch, drop into a floor portal (blue) and fly out of the high wall portal (orange).
//  Part 2: carry the cube through a portal (floor -> ledge wall) to the button on the high ledge; that opens the exit.
// x east, z south, y up. Room x -12..12, z -10..10, ceiling at y=10.
import { slab } from './util.js';
const boxes = [];
const B = (...a) => boxes.push(a);

// --- floors (thick so the pit walls reach the goo)
slab(boxes, 'y', [-12, -10, -4, 10], -5, 0, [[-8.3, 6, -5.6, 9.8]]);      // west side, white panel right below the perch edge
slab(boxes, 'y', [1, -10, 12, 10], -5, 0, [[2.6, 0.4, 6.6, 4.6]]);          // east side, white panel for the cube portal
B(-4, -6, -10, 1, -4, 10);                                                    // pit bottom (goo sits on top)
// --- walls
slab(boxes, 'z', [-13, -6, 13, 11], -11, -10, [[8.4, 3.2, 10.8, 6.2]]);    // north wall, white panel above the ledge
B(-13, -6, 10, 13, 11, 11);                                                   // south wall
B(-13, -6, -11, -12, 11, 11);                                                 // west wall
B(12, -6, -11, 13, 11, 5);                                                    // east wall (doorway z 5..7)
B(12, -6, 7, 13, 11, 11);
B(12, 2.6, 5, 13, 11, 7);                                                     // lintel
B(-13, 10, -11, 13, 11, 11);                                                  // ceiling
// --- fling wall: its high white panel is where the orange portal goes
slab(boxes, 'x', [-10, -5, -1, 10], -12, -8, [[-9.5, 6.5, -1.5, 9.5]]);
// --- perch and steps (west)
B(-12, -5, 6, -8.5, 5, 10);
for (let i = 1; i <= 10; i++) B(-12, -1, 0.6 * (i - 1), -9.5, 0.5 * i, 0.6 * i);   // easy 0.5 m steps: just walk up
// --- ledge with the button (north-east)
B(7.6, -5, -10, 12, 3, -5);
// --- exit alcove behind the east wall
B(12, -5, 4, 17.5, 0, 8.5);
B(13, -1, 3.5, 17.5, 4, 4);
B(13, -1, 8, 17.5, 4, 8.5);
B(17, -1, 3.5, 17.5, 4, 8.5);
B(13, 3.5, 3.5, 17.5, 4.5, 8.5);

const strips = [];
for (const z of [-6, 0, 6]) strips.push([-11, 9.92, z - 0.25, 11, 10, z + 0.25]);

const trail = [];
for (let i = 0; i < 6; i++) trail.push([9.6 + 1.2 * i / 5, 3.012, -7.6 + 2.2 * i / 5]);          // along the ledge
for (let i = 0; i < 8; i++) trail.push([11.2, 0.012, -4.4 + 1.3 * i]);                           // down the east side to the door

const ACC = 0xb06bff;
export default {
  id: 2, name: 'The Gap',
  blurb: 'Fly over the goo pit, then send the cube up to the button ledge.',
  intro: 'Walk up the steps. Blue on the floor below, orange high on the wall, then step off!',
  accent: ACC,
  boxes, strips, stripColor: 0xeadfff, lightTint: 0xf1eaff, lightBoost: 1.5, darkBoost: 1.5,
  spawn: { x: -6.5, y: 0.875, z: 2.5, yaw: -Math.PI / 2, pitch: 0.12 },
  cube: { x: 9.5, y: 0.36, z: 1.5 },
  button: { x: 9.6, y: 3, z: -7.6, r: 1.45, cubeOnly: true, color: 0xb06bff },
  door: { min: [12.3, 0, 5], max: [12.7, 2.6, 7], slide: 2.7 },
  frame: [[11.9, 0, 4.75, 11.98, 2.85, 5], [11.9, 0, 7, 11.98, 2.85, 7.25], [11.9, 2.6, 4.75, 11.98, 2.85, 7.25]],
  frameClosed: 0xb06bff, frameOpen: 0x3dff7a,
  pad: { pos: [15.2, 0.03, 6], size: [2.4, 0.06, 2.4], light: [15.2, 2.6, 6] },
  win: { min: [13.2, 0, 4, 17.5, 3.5, 8.5] },
  trail,
  // glowing accent trim: pit lips and a stripe along the walls
  decor: [{
    color: ACC, boxes: [
      [-4.3, 0, -10, -4, 0.03, 10], [1, 0, -10, 1.3, 0.03, 10],
      [-12, 4.2, 9.9, 12, 4.35, 10], [-8.1, 4.2, -10, -8, 4.35, -1],
    ]
  }],
  // soft pulsing panels that show where the key portals go (blue = floor, orange = wall)
  hints: [
    { c: [-6.95, 0, 7.9], n: [0, 1, 0], u: [0, 0, -1], s: [2.7, 3.8], color: 'blue', icon: 'down' },
    { c: [-8, 8, -5.5], n: [1, 0, 0], u: [0, 1, 0], s: [8, 3], color: 'orange', icon: 'ring' },
    { c: [4.6, 0, 2.5], n: [0, 1, 0], u: [0, 0, -1], s: [4, 4.2], color: 'blue', icon: 'down' },
    { c: [9.6, 4.7, -10], n: [0, 0, 1], u: [0, 1, 0], s: [2.4, 3], color: 'orange', icon: 'ring' },
  ],
  // shallow goo: touching it fades out and back to the last checkpoint
  goo: [{ x0: -4, z0: -10, x1: 1, z1: 10, y: -3.85 }],
  checkpoints: [
    { x: -6.5, y: 0.875, z: 2.5, yaw: -Math.PI / 2, pad: false },
    { x: 3.2, y: 0.875, z: -3.5, yaw: 0, zone: [2, -10, 12, 10], msg: 'Checkpoint! Now send the cube up to the purple button', pad: true },
  ],
  airBrake: 5,   // little drift when you step off a ledge, so the floor portal right below is easy to hit
  killY: -20,
};
