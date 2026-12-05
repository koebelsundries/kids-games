// Level 1: The Test Room (original room). Cube on the red button opens the door up on the ledge.
const boxes = [];
const B = (...a) => boxes.push(a);
// floor (top y=0)
B(-10, -1, -5, 10, 0, 1);            // D strip
B(-10, -1, 6, 10, 0, 10);            // D strip south
B(-10, -1, 1, -7, 0, 6);             // under perch
B(-7, -1, 1, -3, 0, 6, 1);           // L floor panel (fling drop)
B(-3, -1, 1, 2, 0, 6);
B(2, -1, 1, 6, 0, 6, 1);             // L floor panel
B(6, -1, 1, 10, 0, 6);
// north ledge (top y=3)
B(-10, -1, -10, -2, 3, -5);
B(-2, -1, -10, 2, 3, -5, 1);         // L ledge middle (front + top portalable)
B(2, -1, -10, 10, 3, -5);
// north wall
B(-11, -1, -11, 11, 3, -10);
B(-11, 3, -11, -3, 9, -10, 1);
B(-3, 3, -11, 5, 9, -10);
B(5, 5.5, -11, 7, 9, -10);
B(7, 3, -11, 11, 9, -10, 1);
// exit alcove (behind door)
B(4, 2, -14, 8, 3, -10);
B(4, 3, -14, 5, 5.5, -11);
B(7, 3, -14, 8, 5.5, -11);
B(4, 3, -14.5, 8, 6, -13.5);
B(4, 5.5, -14, 8, 6.5, -11);
// south wall
B(-11, -1, 10, -2, 9, 11);
B(-2, -1, 10, 6, 9, 11, 1);
B(6, -1, 10, 11, 9, 11);
// east wall
B(10, -1, -11, 11, 3, -5);
B(10, 3, -11, 11, 9, -5, 1);
B(10, -1, -5, 11, 9, 1, 1);
B(10, -1, 1, 11, 9, 11);
// west wall
B(-11, -1, -11, -10, 9, -5);
B(-11, -1, -5, -10, 9, 1, 1);
B(-11, -1, 1, -10, 9, 11);
// ceiling (bottom y=8)
B(-11, 8, -11, 11, 9, 0);
B(-11, 8, 6, 11, 9, 11);
B(-11, 8, 0, -3, 9, 6);
B(-3, 8, 0, 3, 9, 6, 1);
B(3, 8, 0, 11, 9, 6);
// perch + steps (west)
B(-10, -1, 1, -7, 6, 6);
B(-10, -1, 9.2, -7, 1, 10);
B(-10, -1, 8.4, -7, 2, 9.2);
B(-10, -1, 7.6, -7, 3, 8.4);
B(-10, -1, 6.8, -7, 4, 7.6);
B(-10, -1, 6, -7, 5, 6.8);

const strips = [];
for (const x of [-6, 0, 6]) strips.push([x - 0.25, 7.92, -9, x + 0.25, 8, 9]);
strips.push([-9, 7.92, 7.75, 9, 8, 8.25]);

const trail = [];
for (let i = 0; i < 10; i++) {
  const t = i / 9;
  trail.push([-0.1 + (5.5 - -0.1) * t, 0.012, -2.5 + (-4.8 - -2.5) * Math.min(1, i / 2)]);
}

export default {
  id: 1, name: 'The Test Room',
  blurb: 'Put the cube on the red button to open the door up on the ledge, then reach the green exit.',
  intro: 'Put the cube on the red button, then reach the green exit',
  accent: 0x2a9dff,
  boxes, strips, stripColor: 0xf4f8ff, lightTint: 0xffffff,
  spawn: { x: 2, y: 0.875, z: 8.3, yaw: 0, pitch: -0.05 },
  cube: { x: 5, y: 0.36, z: 7.5 },
  button: { x: -1, y: 0, z: -2.5, r: 0.8, cubeOnly: false, color: 0xe0282b },
  door: { min: [5, 3, -10.7], max: [7, 5.5, -10.3], slide: 2.55 },
  frame: [[4.75, 3, -9.98, 5, 5.75, -9.9], [7, 3, -9.98, 7.25, 5.75, -9.9], [4.75, 5.5, -9.98, 7.25, 5.75, -9.9]],
  frameClosed: 0xff3b30, frameOpen: 0x3dff7a,
  pad: { pos: [6, 3.03, -12.2], size: [1.8, 0.06, 2.2], light: [6, 4.5, -12.2] },
  win: { min: [5, 3, -15, 7, 9, -11.2] },
  trail,
  decor: [], hints: [], goo: [], checkpoints: [],
  killY: -20,
};
