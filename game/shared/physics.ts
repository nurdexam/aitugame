import type { World } from './world';

export interface Body {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** половина ширины и полная высота хитбокса */
  hw: number; h: number;
  grounded: boolean;
  hitWall: boolean;
}

const E = 1e-4;
const MAX_STEP = 0.35;

export function makeBody(x: number, y: number, z: number): Body {
  return { x, y, z, vx: 0, vy: 0, vz: 0, hw: 0.3, h: 1.8, grounded: false, hitWall: false };
}

export function overlaps(w: World, b: Body): boolean {
  const x1 = Math.floor(b.x + b.hw - E), y1 = Math.floor(b.y + b.h - E), z1 = Math.floor(b.z + b.hw - E);
  for (let y = Math.floor(b.y + E); y <= y1; y++)
    for (let z = Math.floor(b.z - b.hw + E); z <= z1; z++)
      for (let x = Math.floor(b.x - b.hw + E); x <= x1; x++)
        if (w.solid(x, y, z)) return true;
  return false;
}

/** Движение по осям малыми шагами: сквозь блоки не пролетает даже на просадках FPS. */
export function moveBody(w: World, b: Body, dt: number) {
  b.grounded = false;
  b.hitWall = false;
  const far = Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz)) * dt;
  const steps = Math.max(1, Math.ceil(far / MAX_STEP));
  const s = dt / steps;
  for (let i = 0; i < steps; i++) {
    if (b.vx) {
      b.x += b.vx * s;
      if (overlaps(w, b)) {
        b.x = b.vx > 0 ? Math.floor(b.x + b.hw) - b.hw : Math.floor(b.x - b.hw) + 1 + b.hw;
        b.vx = 0;
        b.hitWall = true;
      }
    }
    if (b.vz) {
      b.z += b.vz * s;
      if (overlaps(w, b)) {
        b.z = b.vz > 0 ? Math.floor(b.z + b.hw) - b.hw : Math.floor(b.z - b.hw) + 1 + b.hw;
        b.vz = 0;
        b.hitWall = true;
      }
    }
    if (b.vy) {
      b.y += b.vy * s;
      if (overlaps(w, b)) {
        if (b.vy > 0) b.y = Math.floor(b.y + b.h) - b.h;
        else { b.y = Math.floor(b.y) + 1; b.grounded = true; }
        b.vy = 0;
      }
    }
  }
}
