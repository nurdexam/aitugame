/** Полёт посылки. Одинаковая формула на сервере и у клиентов. */
export interface Shot { id: number; by: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }
export const SHOT_SPEED = 21;
export const SHOT_GRAVITY = 10;
export const SHOT_LIFE_MS = 3000;

export function stepShot(s: Shot, dt: number) {
  s.x += s.vx * dt;
  s.y += s.vy * dt - 0.5 * SHOT_GRAVITY * dt * dt;
  s.z += s.vz * dt;
  s.vy -= SHOT_GRAVITY * dt;
}
