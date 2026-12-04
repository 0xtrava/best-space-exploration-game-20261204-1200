// FARLIGHT — A Prospector's Run
// input.js — keyboard and mouse, turned into the plain object world.js
// steps with. Keys are tracked as a held set; edge presses (scan, refine,
// pause, mute, restart, launch) are queued once per keydown so holding a
// key never double-fires. Mouse clicks are translated to world coordinates
// by the renderer-supplied transform and hit-tested against planets.

export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(), // edge presses, drained each frame by takePressed
    mouse: { x: 0, y: 0, clicked: false, clickedX: 0, clickedY: 0 },
  };
}

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'brake',
  KeyE: 'scan',
  KeyH: 'refine',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'launch',
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (!action) return;
    if (['up', 'down', 'left', 'right', 'brake'].includes(action)) event.preventDefault();
    if (!event.repeat) input.pressed.add(action);
    input.keys.add(action);
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) input.keys.delete(action);
  });
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = event.clientX - rect.left;
    input.mouse.y = event.clientY - rect.top;
    input.mouse.clicked = true;
    input.mouse.clickedX = input.mouse.x;
    input.mouse.clickedY = input.mouse.y;
  });
}

export function takePressed(input, action) {
  if (!input.pressed.has(action)) return false;
  input.pressed.delete(action);
  return true;
}

export function drainPressed(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}

// The thrust vector for this frame: -1..1 on each axis, from WASD / arrows.
export function thrustVector(input) {
  let tx = 0;
  let ty = 0;
  if (input.keys.has('left')) tx -= 1;
  if (input.keys.has('right')) tx += 1;
  if (input.keys.has('up')) ty -= 1;
  if (input.keys.has('down')) ty += 1;
  const mag = Math.hypot(tx, ty);
  if (mag > 1) { tx /= mag; ty /= mag; }
  return { tx, ty };
}

// Build the object stepWorld consumes from the live input state.
export function readSimInput(input) {
  const { tx, ty } = thrustVector(input);
  return {
    tx, ty,
    brake: input.keys.has('brake'),
    scan: takePressed(input, 'scan'),
    refine: takePressed(input, 'refine'),
  };
}
