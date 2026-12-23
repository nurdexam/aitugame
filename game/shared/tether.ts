/**
 * Физика троса. Этой же функцией пользуются сервер (для AI и других игроков)
 * и клиент (для кадра), поэтому правила высоты, стен и потолка у них одинаковые.
 */
import { moveBody, overlaps, type Body } from './physics';
import type { World } from './world';

/** Высота ног девушки над ногами игрока: сначала повыше, под потолком — ниже. */
const HEIGHTS = [2.7, 2.4, 2.1, 1.9];
/** Если над головой места нет совсем, шар держится сбоку от игрока. */
const SIDE_HEIGHTS = [1.3, 0.8, 0.3, 0];
const SIDE_ANGLES = [Math.PI / 2, -Math.PI / 2, Math.PI];
const SIDE_DISTANCE = 1.6;
export const ROPE_LENGTH = 3.4;
/** Дальше этого трос не тянется ни при каких препятствиях. */
export const ROPE_MAX = 6;

interface Point { x: number; y: number; z: number }
const probe: Body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hw: 0.3, h: 1.8, grounded: false, hitWall: false };

function fits(w: World, x: number, y: number, z: number) {
  probe.x = x; probe.y = y; probe.z = z;
  return !overlaps(w, probe);
}

/** Нет ли стены между игроком и точкой: трос не должен проходить сквозь блоки. */
function reachable(w: World, p: Point, x: number, y: number, z: number) {
  for (let i = 1; i <= 6; i++) {
    const k = i / 6;
    if (w.solid(Math.floor(p.x + (x - p.x) * k), Math.floor(p.y + 1.1 + (y + 0.7 - p.y - 1.1) * k), Math.floor(p.z + (z - p.z) * k))) return false;
  }
  return true;
}

/** Свободная точка, куда трос тянет девушку; null, если вокруг сплошные блоки. */
export function tetherTarget(w: World, p: Point, yaw: number): Point | null {
  for (const h of HEIGHTS) {
    if (fits(w, p.x, p.y + h, p.z) && reachable(w, p, p.x, p.y + h, p.z)) return { x: p.x, y: p.y + h, z: p.z };
  }
  for (const h of SIDE_HEIGHTS) for (const a of SIDE_ANGLES) {
    const x = p.x + Math.sin(yaw + a) * SIDE_DISTANCE, z = p.z + Math.cos(yaw + a) * SIDE_DISTANCE;
    if (fits(w, x, p.y + h, z) && reachable(w, p, x, p.y + h, z)) return { x, y: p.y + h, z };
  }
  return null;
}

/** Шаг полёта. age — секунды с момента взлёта: первые полторы набираем скорость плавно. */
export function stepTether(w: World, b: Body, p: Point, yaw: number, age: number, dt: number) {
  if (dt <= 0) return;
  const free = tetherTarget(w, p, yaw);
  // Места нет нигде: ждём на месте. Точка самого игрока заведомо свободна и служит запасной.
  const t = free ?? b;
  const ramp = Math.min(1, age / 1.5);
  const dx = t.x - b.x, dy = t.y - b.y, dz = t.z - b.z;
  const k = (1 - Math.exp(-(2.5 + ramp * 9.5) * dt)) / dt;
  const v = Math.hypot(dx, dy, dz) * k;
  const limit = v > 0 ? Math.min(1, (3 + ramp * 15) / v) : 0;
  b.vx = dx * k * limit; b.vy = dy * k * limit; b.vz = dz * k * limit;
  moveBody(w, b, dt);
  // Зацепилась за укрытие, а игрок ушёл: переносим в проверенную точку, трос не рвётся.
  if (Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) > ROPE_MAX) { const s = free ?? p; b.x = s.x; b.y = s.y; b.z = s.z; }
}

/** Сколько места от ног до потолка: по нему сплющивается купол шара. */
export function headroom(w: World, x: number, y: number, z: number, max: number): number {
  for (let h = 1.85; h < max; h += 0.15) {
    for (const ox of [-0.6, 0, 0.6]) for (const oz of [-0.6, 0, 0.6]) {
      if (w.get(Math.floor(x + ox), Math.floor(y + h), Math.floor(z + oz))) return h;
    }
  }
  return max;
}
