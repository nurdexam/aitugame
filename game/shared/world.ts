/** Детерминированный воксельный остров: сервер и все клиенты строят один и тот же мир из seed. */

export const SIZE = 164;
/** Остров занимает угол карты, рядом висит арена. */
const ISLAND = 112;
export const HEIGHT = 56;
export const CENTER = ISLAND / 2;
/** Летающая арена стоит отдельно от острова: попасть на неё можно только телепортом. */
export const ARENA = { x: 137.5, z: 56.5, y: 30, radius: 23.5 };
const SEED = 20261;

export const Block = {
  Air: 0, Turf: 1, Soil: 2, Slate: 3, Trunk: 4, CoralLeaf: 5, AmberLeaf: 6,
  Path: 7, Lamp: 8, Crate: 9, Crystal: 10, Plank: 11, Roof: 12,
} as const;

export interface Decor { x: number; y: number; z: number; kind: 0 | 1 | 2; rot: number }

function hash(x: number, z: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s + SEED, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, z: number, s: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi, s), b = hash(xi + 1, zi, s);
  const c = hash(xi, zi + 1, s), d = hash(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class World {
  readonly blocks = new Uint8Array(SIZE * SIZE * HEIGHT);
  /** Высота верхнего блока грунта; -1, если столбец за краем острова. */
  readonly ground = new Int16Array(SIZE * SIZE).fill(-1);
  readonly decor: Decor[] = [];

  constructor() {
    this.terrain();
    this.plaza();
    this.forest();
    this.ruins();
    this.scatter();
    this.arena();
  }

  get(x: number, y: number, z: number): number {
    if (x < 0 || y < 0 || z < 0 || x >= SIZE || y >= HEIGHT || z >= SIZE) return 0;
    return this.blocks[(y * SIZE + z) * SIZE + x];
  }

  private set(x: number, y: number, z: number, b: number) {
    if (x < 0 || y < 0 || z < 0 || x >= SIZE || y >= HEIGHT || z >= SIZE) return;
    this.blocks[(y * SIZE + z) * SIZE + x] = b;
  }

  groundAt(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) return -1;
    return this.ground[z * SIZE + x];
  }

  /** Для физики: за краем острова стоит невидимая стена, поэтому выпасть нельзя. */
  solid(x: number, y: number, z: number): boolean {
    return this.groundAt(x, z) < 0 || this.get(x, y, z) !== 0;
  }

  /** Ближайшая к (x, z) точка, где помещается персонаж. */
  freeSpot(x: number, z: number): { x: number; y: number; z: number } {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let r = 0; r < 24; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const g = this.groundAt(cx + dx, cz + dz);
          if (g < 0) continue;
          if (!this.get(cx + dx, g + 1, cz + dz) && !this.get(cx + dx, g + 2, cz + dz)) {
            return { x: cx + dx + 0.5, y: g + 1, z: cz + dz + 0.5 };
          }
        }
      }
    }
    return { x: CENTER + 0.5, y: HEIGHT - 4, z: CENTER + 0.5 };
  }

  private terrain() {
    for (let z = 0; z < ISLAND; z++) {
      for (let x = 0; x < ISLAND; x++) {
        const dx = x - CENTER, dz = z - CENTER;
        const dist = Math.hypot(dx, dz);
        const edge = 43 + noise(x / 11, z / 11, 1) * 10;
        if (dist > edge) continue;
        const hills = noise(x / 23, z / 23, 2) * 10 + noise(x / 9, z / 9, 3) * 2.4;
        const flat = Math.min(1, Math.max(0, (dist - 8) / 14));
        const top = Math.round(26 + (hills - 5) * flat);
        const inner = 1 - dist / edge;
        const depth = 3 + Math.sqrt(inner) * 17 + noise(x / 5, z / 5, 4) * 5;
        this.ground[z * SIZE + x] = top;
        for (let y = Math.max(0, Math.floor(top - depth)); y <= top; y++) {
          this.set(x, y, z, y === top ? Block.Turf : y > top - 3 ? Block.Soil : Block.Slate);
        }
      }
    }
    // Тропинки крест-накрест от площади.
    for (let i = -42; i <= 42; i++) {
      const w = Math.round(Math.sin(i / 7) * 3);
      for (let k = -1; k <= 1; k++) {
        this.pave(CENTER + i, CENTER + w + k);
        this.pave(CENTER - w + k, CENTER + i);
      }
    }
  }

  private pave(x: number, z: number) {
    const g = this.groundAt(x, z);
    if (g >= 0) this.set(x, g, z, Block.Path);
  }

  private plaza() {
    for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) {
      if (Math.hypot(x, z) < 6.5) this.pave(CENTER + x, CENTER + z);
    }
    for (const [x, z] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) this.lampPost(CENTER + x, CENTER + z);
    for (const [d, w] of [[20, 3], [-20, -3], [31, -3], [-31, 3]]) {
      this.lampPost(CENTER + d, CENTER + w + 4);
      this.lampPost(CENTER + w + 4, CENTER + d);
    }
    // Мастерская воздушных шаров.
    const bx = CENTER + 10, bz = CENTER - 15;
    const base = this.groundAt(bx + 3, bz + 3);
    for (let z = 0; z < 7; z++) for (let x = 0; x < 8; x++) {
      const gx = bx + x, gz = bz + z;
      for (let y = this.groundAt(gx, gz); y <= base; y++) this.set(gx, y, gz, Block.Plank);
      for (let y = base + 1; y < base + 9; y++) this.set(gx, y, gz, 0);
      this.ground[gz * SIZE + gx] = base;
      const wall = x === 0 || x === 7 || z === 0 || z === 6;
      const door = z === 6 && (x === 3 || x === 4);
      const window = (x === 0 || x === 7) && z > 1 && z < 5;
      for (let y = 1; y <= 4; y++) {
        if (!wall || (door && y < 4) || (window && (y === 2 || y === 3))) continue;
        const corner = (x === 0 || x === 7) && (z === 0 || z === 6);
        this.set(gx, base + y, gz, corner ? Block.Trunk : Block.Plank);
      }
    }
    for (let l = 0; l < 4; l++) {
      for (let z = -1 + l; z <= 7 - l; z++) for (let x = -1; x <= 8; x++) {
        this.set(bx + x, base + 5 + l, bz + z, Block.Roof);
      }
    }
    this.set(bx + 1, base + 1, bz + 1, Block.Crate);
    this.set(bx + 6, base + 1, bz + 1, Block.Crate);
    this.set(bx + 6, base + 2, bz + 1, Block.Lamp);
    for (const [x, z] of [[-9, 2], [-10, 2], [-10, 3], [8, 10], [9, 10]]) {
      const g = this.groundAt(CENTER + x, CENTER + z);
      this.set(CENTER + x, g + 1, CENTER + z, Block.Crate);
    }
  }

  private arena() {
    const cx = Math.floor(ARENA.x), cz = Math.floor(ARENA.z), { y, radius } = ARENA, R = Math.ceil(radius);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dz), x = cx + dx, z = cz + dz;
      if (d > radius) continue;
      this.ground[z * SIZE + x] = y;
      const top = d < 3.5 ? Block.Crystal : Math.round(d) % 5 === 0 ? Block.Path : Block.Plank;
      for (let k = 0; k < 2 + (radius - d) * 0.45; k++) this.set(x, y - k, z, k ? Block.Slate : top);
      if (d > radius - 1.2) this.set(x, y + 1, z, Block.Slate);
    }
    const put = (dx: number, dz: number, h: number, b: number, cap = b) => {
      for (let k = 1; k <= h; k++) this.set(cx + dx, y + k, cz + dz, k === h ? cap : b);
    };
    // Укрытия повторяются в четырёх четвертях: у всех равные условия, а толпа делится на несколько стычек.
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const at = (u: number, v: number, h: number, block: number, cap?: number) => put(u * a - v * b, u * b + v * a, h, block, cap);
      for (let v = -2; v <= 2; v++) at(9, v, Math.abs(v) === 2 ? 3 : 2, Block.Slate);
      at(6, 6, 4, Block.Trunk, Block.Lamp);
      at(12, 11, 4, Block.Trunk, Block.Lamp);
      for (const v of [-6, 6]) { at(15, v, 1, Block.Crate); at(15, v + 1, 2, Block.Crate); at(16, v + 1, 1, Block.Crate); }
      at(18, 0, 3, Block.Crystal); at(18, 1, 1, Block.Crystal);
      at(11, 7, 2, Block.Slate); at(12, 7, 1, Block.Slate);
    }
  }

  private lampPost(x: number, z: number) {
    const g = this.groundAt(x, z);
    if (g < 0) return;
    for (let y = 1; y <= 3; y++) this.set(x, g + y, z, Block.Trunk);
    this.set(x, g + 4, z, Block.Lamp);
  }

  private clear(x: number, z: number, r: number) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const g = this.groundAt(x + dx, z + dz);
      if (g < 0 || this.get(x + dx, g, z + dz) !== Block.Turf) return false;
      for (let y = 1; y < 9; y++) if (this.get(x + dx, g + y, z + dz)) return false;
    }
    return true;
  }

  private forest() {
    for (let i = 0; i < 270; i++) {
      const x = Math.floor(hash(i, 1, 9) * ISLAND), z = Math.floor(hash(i, 2, 9) * ISLAND);
      if (Math.hypot(x - CENTER, z - CENTER) < 12 || !this.clear(x, z, 1)) continue;
      const g = this.groundAt(x, z);
      if (hash(i, 3, 9) < 0.58) this.umbrellaTree(x, g, z, 5 + Math.floor(hash(i, 4, 9) * 3));
      else this.spireTree(x, g, z, 8 + Math.floor(hash(i, 4, 9) * 4));
    }
  }

  private leaf(x: number, y: number, z: number, b: number) {
    if (!this.get(x, y, z)) this.set(x, y, z, b);
  }

  private umbrellaTree(x: number, g: number, z: number, h: number) {
    for (let y = 1; y <= h; y++) this.set(x, g + y, z, Block.Trunk);
    for (const [dy, r] of [[0, 3.3], [1, 2.3], [2, 1.1]]) {
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.hypot(dx, dz) <= r) this.leaf(x + dx, g + h + dy, z + dz, Block.CoralLeaf);
      }
    }
  }

  private spireTree(x: number, g: number, z: number, h: number) {
    for (let y = 1; y <= h - 2; y++) this.set(x, g + y, z, Block.Trunk);
    for (let y = 3; y <= h; y++) {
      const r = y === h ? 0.5 : 0.7 + (1 - (y - 3) / (h - 3)) * 1.6 - (y % 2) * 0.5;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.hypot(dx, dz) <= r) this.leaf(x + dx, g + y, z + dz, Block.AmberLeaf);
      }
    }
  }

  private ruins() {
    for (let i = 0; i < 46; i++) {
      const x = Math.floor(hash(i, 5, 9) * ISLAND), z = Math.floor(hash(i, 6, 9) * ISLAND);
      if (Math.hypot(x - CENTER, z - CENTER) < 12 || !this.clear(x, z, 1)) continue;
      const g = this.groundAt(x, z);
      if (i % 3 === 0) {
        const h = 2 + Math.floor(hash(i, 7, 9) * 3);
        for (let y = 1; y <= h; y++) this.set(x, g + y, z, Block.Crystal);
        this.set(x + 1, this.groundAt(x + 1, z) + 1, z, Block.Crystal);
      } else {
        for (const [dx, dz, h] of [[0, 0, 2], [1, 0, 1], [0, 1, 1], [-1, 0, i % 2]]) {
          const gg = this.groundAt(x + dx, z + dz);
          for (let y = 1; y <= h; y++) this.set(x + dx, gg + y, z + dz, Block.Slate);
        }
      }
    }
  }

  private scatter() {
    for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
      const g = this.groundAt(x, z);
      if (g < 0 || this.get(x, g, z) !== Block.Turf || this.get(x, g + 1, z)) continue;
      const r = hash(x, z, 11);
      if (r > 0.2) continue;
      const kind = r < 0.025 ? 1 : r < 0.045 ? 2 : 0;
      this.decor.push({ x: x + 0.5, y: g + 1, z: z + 0.5, kind, rot: hash(x, z, 12) * 6.28 });
    }
  }
}
