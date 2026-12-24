// Генератор текстур города. Запуск: node scripts/textures.mjs (нужен sharp). Готовые файлы уже лежат в public/city.
import sharp from 'sharp';
const N = 512;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 11, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(u, v, f, s) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), m = (n) => ((n % f) + f) % f, w = (i, j) => hash(m(xi + i), m(yi + j), s);
  return (w(0, 0) * (1 - p) + w(1, 0) * p) * (1 - q) + (w(0, 1) * (1 - p) + w(1, 1) * p) * q;
}
const fbm = (u, v, f, s, o = 5) => { let r = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { r += noise(u, v, f << i, s + i) * a; t += a; a *= 0.55; } return r / t; };
const grain = (u, v, s) => hash((u * N) | 0, (v * N) | 0, s);
const seam = (t, n, w) => { const f = (((t * n) % 1) + 1) % 1, d = Math.min(f, 1 - f) / n; return Math.max(0, Math.min(1, 1.5 - d / w)); };
const k = (c, m) => c.map((x) => x * m), mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Потёки и грязь на фасадах. */
const dirt = (u, v, s) => 0.84 + 0.16 * sm(0.25, 0.7, fbm(u, v, 3, s)) - 0.1 * sm(0.55, 0.8, noise(u, 0.5, 48, s + 9)) * fbm(u, v, 4, s + 4);
/** Окно внутри ячейки 0..1: рама, стекло, штора. */
function win(x, y, id, s, { frame = [225, 226, 226], split = [0.5], bar = 0.035 } = {}) {
  const edge = Math.min(x, 1 - x, y, 1 - y), bars = split.some((p) => Math.abs(x - p) < bar);
  if (edge < bar || bars) return { c: frame, h: 1.2, rough: 0.5 };
  const curtain = hash(id, 1, s), cx = Math.abs(x - 0.5) * 2, shade = curtain > 0.45 && cx > 0.45 + hash(id, 2, s) * 0.3, blind = curtain < 0.2 && y > 0.35 + hash(id, 3, s) * 0.4;
  const fold = 0.8 + 0.2 * Math.sin(x * 70);
  const base = shade || blind ? k(mix([176, 164, 148], [150, 156, 166], hash(id, 4, s)), 0.5 * fold) : mix([34, 42, 50], [62, 76, 88], y);
  return { c: base, h: 0, rough: 0.06, metal: shade || blind ? 0.25 : 0.55, glow: shade ? 0.55 : 0.85 };
}
const brick = (u, v, a, b, s, nx = 24, ny = 56) => {
  const row = Math.floor(v * ny), uu = (((u + (row % 2) * 0.5 / nx) % 1) + 1) % 1, col = Math.floor(uu * nx), m = Math.max(seam(uu, nx, 0.0022), seam(v, ny, 0.0022)), t = hash(col, row, s), n = fbm(u, v, 32, s + 2, 3);
  return { c: mix(k(mix(a, b, t), 0.82 + n * 0.3), [150, 144, 136], m * 0.8), h: n * 0.5 + t * 0.3 - m * 1.3, rough: 0.9 };
};
const slab = (u, v, nx, ny, s, col, w = 0.0025, var_ = 0.12) => { const m = Math.max(seam(u, nx, w), seam(v, ny, w)), t = hash(Math.floor(u * nx), Math.floor(v * ny), s), n = fbm(u, v, 24, s + 1, 4); return { c: k(col, (1 - var_ + t * var_ + (n - 0.5) * 0.16) * (1 - m * 0.45)), h: n * 0.4 - m * 1.4 + t * 0.15, rough: 0.8 - t * 0.1 }; };

const R = [
  // 0 асфальт: щебень, заплатки, трещины, масляные пятна
  (u, v) => { const g = grain(u, v, 1), n = fbm(u, v, 4, 2), c = Math.abs(fbm(u, v, 3, 5, 6) - 0.5), crack = sm(0.008, 0.002, c) * sm(0.5, 0.62, noise(u, v, 3, 7)), oil = sm(0.62, 0.8, fbm(u, v, 5, 8)); return { c: k([84, 85, 88], (0.78 + g * 0.26 + n * 0.22) * (1 - crack * 0.6) * (1 - oil * 0.2)), h: g * 0.8 - crack * 2, rough: 0.94 - oil * 0.3 }; },
  // 1 тротуарная плитка
  (u, v) => { const row = Math.floor(v * 16), s = slab((((u + (row % 2) / 16) % 1) + 1) % 1, v, 8, 16, 10, [160, 156, 150], 0.0022, 0.18); s.c = k(s.c, dirt(u, v, 12)); return s; },
  // 2 газон
  (u, v) => { const n = fbm(u, v, 6, 15), b = noise(u, v, 128, 16) * 0.6 + grain(u, v, 17) * 0.4, dry = sm(0.55, 0.8, fbm(u, v, 5, 18)); return { c: k(mix([74, 98, 44], [128, 122, 66], dry * 0.7), 0.55 + b * 0.55 + n * 0.25), h: b * 1.8, rough: 0.97 }; },
  // 3 бетон
  (u, v) => { const s = slab(u, v, 2, 2, 20, [148, 146, 142], 0.002, 0.06), p = sm(0.93, 1, noise(u, v, 96, 23)); s.c = k(s.c, dirt(u, v, 24) * (1 - p * 0.25)); s.h -= p; return s; },
  // 4 штукатурка
  (u, v) => { const n = fbm(u, v, 40, 26, 3); return { c: k([214, 204, 186], (0.9 + n * 0.14) * dirt(u, v, 28)), h: n * 0.7, rough: 0.92 }; },
  // 5 кирпич
  (u, v) => { const b = brick(u, v, [146, 84, 62], [178, 112, 84], 30); b.c = k(b.c, dirt(u, v, 33)); return b; },
  // 6 кровля: битум с гравием
  (u, v) => { const g = grain(u, v, 36), m = seam(v, 4, 0.003); return { c: k([92, 90, 88], (0.72 + g * 0.3 + fbm(u, v, 4, 37) * 0.25) * (1 - m * 0.3)), h: g * 0.8 + m, rough: 0.95 }; },
  // 7 тёмный металл
  (u, v) => { const n = noise(u, 0.5, 200, 40) * 0.5 + fbm(u, v, 8, 41) * 0.5; return { c: k([78, 82, 88], 0.85 + n * 0.25), h: n * 0.15, rough: 0.42 + n * 0.15, metal: 0.75 }; },
  // 8 дерево
  (u, v) => { const b = Math.floor(v * 8), s = seam(v, 8, 0.003), g = noise((u + hash(b, 0, 43)) % 1, v, 8, 44 + b) * 0.4 + noise(u, (v * 6) % 1, 64, 46) * 0.6; return { c: k([142, 98, 60], (0.68 + g * 0.4 + hash(b, 1, 43) * 0.18) * (1 - s * 0.6)), h: g * 0.6 - s * 1.5, rough: 0.7 }; },
  // 9 панельный дом: 4 секции × 4 этажа
  (u, v) => {
    const U = u * 4, V = v * 4, i = Math.floor(U), j = Math.floor(V), x = U - i, y = V - j, id = i * 7 + j * 31, wide = i % 2 === 0, x0 = wide ? 0.16 : 0.28, x1 = wide ? 0.84 : 0.72;
    if (x > x0 && x < x1 && y > 0.3 && y < 0.82) return win((x - x0) / (x1 - x0), (y - 0.3) / 0.52, id, 50, { split: wide ? [0.33, 0.67] : [0.5] });
    const sill = x > x0 - 0.03 && x < x1 + 0.03 && y > 0.265 && y <= 0.3, joint = Math.max(seam(u, 4, 0.0035), seam(v, 4, 0.0035)), n = fbm(u, v, 32, 52, 3), under = x > x0 && x < x1 && y < 0.27 ? sm(0.27, 0.0, 0.27 - y) * 0.12 * noise(u, 0.5, 96, 53) : 0;
    return { c: sill ? [170, 172, 174] : k([206, 200, 186], (0.86 + n * 0.16) * dirt(u, v, 54) * (1 - joint * 0.42 - under)), h: sill ? 2 : n * 0.5 - joint * 1.6 + 1, rough: 0.9 };
  },
  // 10 кирпичный дом
  (u, v) => {
    const U = u * 4, V = v * 4, i = Math.floor(U), j = Math.floor(V), x = U - i, y = V - j;
    if (x > 0.27 && x < 0.73 && y > 0.26 && y < 0.84) return win((x - 0.27) / 0.46, (y - 0.26) / 0.58, i * 5 + j * 17, 60, { frame: [236, 234, 228] });
    if (x > 0.23 && x < 0.77 && ((y > 0.84 && y < 0.9) || (y > 0.22 && y <= 0.26))) return { c: k([198, 188, 172], 0.9 + 0.1 * grain(u, v, 61)), h: 2, rough: 0.85 };
    const b = brick(u, v, [152, 92, 68], [184, 124, 92], 62, 48, 160); b.c = k(b.c, dirt(u, v, 64)); b.h += 1; return b;
  },
  // 11 стеклянная башня
  (u, v) => {
    const U = u * 8, V = v * 4, i = Math.floor(U), j = Math.floor(V), x = U - i, y = V - j, id = hash(i, j, 70);
    if (x < 0.045 || x > 0.955) return { c: [58, 64, 72], h: 1.8, rough: 0.35, metal: 0.8 };
    if (y < 0.2) return { c: k([40, 58, 72], 0.9 + id * 0.2), h: 0.4, rough: 0.12, metal: 0.75 };
    if (y < 0.225 || y > 0.985) return { c: [70, 76, 84], h: 1.4, rough: 0.35, metal: 0.8 };
    return { c: k(mix([70, 98, 118], [96, 128, 146], y), 0.86 + id * 0.24), h: fbm(u, v, 2, 71) * 0.35, rough: 0.04, metal: 0.85, glow: 0.8 };
  },
  // 12 офис с ленточными окнами
  (u, v) => {
    const U = u * 4, V = v * 4, i = Math.floor(U), j = Math.floor(V), x = U - i, y = V - j;
    if (y > 0.34 && y < 0.86) return win((x * 2) % 1, (y - 0.34) / 0.52, i * 3 + j * 13 + (x > 0.5 ? 100 : 0), 80, { frame: [64, 70, 78], split: [], bar: 0.03 });
    const n = fbm(u, v, 48, 82, 3), s = Math.max(seam(u, 8, 0.0018), seam(v, 4, 0.0018)); return { c: k([218, 218, 214], (0.9 + n * 0.1) * dirt(u, v, 83) * (1 - s * 0.4)), h: 1.4 + n * 0.2 - s, rough: 0.6 };
  },
  // 13 витрины первого этажа: 4 секции на 4 м высоты
  (u, v) => {
    const U = u * 4, i = Math.floor(U), x = U - i;
    if (v > 0.8) return { c: k([52, 56, 64], 0.9 + 0.1 * grain(u, v, 90)), h: 2, rough: 0.5, metal: 0.4 };
    if (x < 0.05 || x > 0.95 || v < 0.09) return { c: k([92, 90, 88], 0.85 + grain(u, v, 91) * 0.2), h: 2, rough: 0.7 };
    if (x < 0.075 || x > 0.925 || v < 0.115 || v > 0.78 || Math.abs(v - 0.62) < 0.008 || (i % 2 && Math.abs(x - 0.5) < 0.012)) return { c: [40, 43, 48], h: 1.5, rough: 0.35, metal: 0.8 };
    const shelf = v < 0.5 && hash(Math.floor(U * 9), Math.floor(v * 14), 92 + i), goods = shelf > 0.45 ? mix([150, 96, 70], [90, 130, 150], hash(Math.floor(U * 9), Math.floor(v * 14), 97)) : [54, 56, 58];
    return { c: k(goods, 0.55 + v * 0.5), h: 0, rough: 0.05, metal: 0.35, glow: 1 };
  },
  // 14 фасад кампуса: белые рамы и синеватое стекло
  (u, v) => {
    const U = u * 4, V = v * 3, i = Math.floor(U), j = Math.floor(V), x = U - i, y = V - j;
    if (x > 0.12 && x < 0.88 && y > 0.18 && y < 0.88) return win((x - 0.12) / 0.76, (y - 0.18) / 0.7, i * 11 + j * 5, 100, { frame: [66, 74, 86], split: [0.34, 0.67], bar: 0.02 });
    const n = fbm(u, v, 48, 102, 3), s = Math.max(seam(u, 4, 0.002), seam(v, 6, 0.002)); return { c: k([232, 230, 225], (0.92 + n * 0.08) * (1 - s * 0.35) * (0.5 + 0.5 * dirt(u, v, 103))), h: 1.6 - s, rough: 0.55 };
  },
  // 15 сухая степь
  (u, v) => { const n = fbm(u, v, 5, 110), b = noise(u, v, 128, 111) * 0.6 + grain(u, v, 112) * 0.4; return { c: k(mix([158, 142, 94], [112, 112, 66], sm(0.4, 0.7, n)), 0.62 + b * 0.5), h: b * 1.6, rough: 0.97 }; },
  // 16 дорожная краска, местами стёртая
  (u, v) => { const g = grain(u, v, 120), w = sm(0.62, 0.74, fbm(u, v, 12, 121)); return { c: mix(k([226, 226, 220], 0.88 + g * 0.12), [96, 97, 100], w * 0.75), h: g * 0.3, rough: 0.75 }; },
  // 17 светящийся плафон
  () => ({ c: [255, 238, 206], h: 0, rough: 0.5, glow: 1 }),
  // 18 профлист
  (u, v) => { const w = Math.sin(u * Math.PI * 2 * 24), rust = sm(0.6, 0.78, fbm(u, v, 5, 130)); return { c: k(mix([112, 128, 138], [132, 82, 52], rust * 0.6), 0.86 + w * 0.08 + grain(u, v, 131) * 0.06), h: w * 1.6, rough: 0.5 + rust * 0.4, metal: 0.5 - rust * 0.4 }; },
  // 19 спортивное покрытие
  (u, v) => { const g = grain(u, v, 140); return { c: k([150, 74, 52], 0.82 + g * 0.22 + fbm(u, v, 4, 141) * 0.12), h: g * 0.8, rough: 0.94 }; },
  // 20 гранитная площадь
  (u, v) => { const chk = (Math.floor(u * 4) + Math.floor(v * 4)) % 2, s = slab(u, v, 4, 4, 150, chk ? [176, 172, 168] : [150, 146, 144], 0.0016, 0.1), g = grain(u, v, 152); s.c = k(s.c, 0.9 + g * 0.16); s.rough = 0.45; return s; },
  // 21 синие фасадные панели
  (u, v) => { const s = Math.max(seam(u, 3, 0.002), seam(v, 6, 0.002)), n = fbm(u, v, 12, 160); return { c: k([30, 104, 168], (0.92 + n * 0.12) * (1 - s * 0.5)), h: -s * 1.4, rough: 0.32, metal: 0.3 }; },
  // 22 земля
  (u, v) => { const n = fbm(u, v, 8, 170), g = grain(u, v, 171); return { c: k([112, 92, 70], 0.65 + n * 0.45 + g * 0.15), h: n * 2 + g, rough: 0.96 }; },
];

const L = R.length, col = Buffer.alloc(N * N * L * 3), nor = Buffer.alloc(N * N * L * 3), sur = Buffer.alloc(N * N * L * 3), h = new Float32Array(N * N), clamp = (x) => Math.max(0, Math.min(255, x));
R.forEach((f, l) => {
  const b = l * N * N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = f((x + 0.5) / N, (y + 0.5) / N), i = (b + y * N + x) * 3;
    h[y * N + x] = t.h;
    for (let c = 0; c < 3; c++) col[i + c] = clamp(t.c[c]);
    sur[i] = clamp(t.rough * 255); sur[i + 1] = clamp((t.metal ?? 0) * 255); sur[i + 2] = clamp((t.glow ?? 0) * 255);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (b + y * N + x) * 3, w = N - 1, dx = h[y * N + ((x + 1) & w)] - h[y * N + ((x - 1) & w)], dy = h[((y + 1) & w) * N + x] - h[((y - 1) & w) * N + x], len = Math.hypot(dx * 0.7, dy * 0.7, 1);
    nor[i] = 127.5 - (dx * 0.7 / len) * 127; nor[i + 1] = 127.5 - (dy * 0.7 / len) * 127; nor[i + 2] = 255;
  }
});
const raw = { raw: { width: N, height: N * L, channels: 3 } }, dir = new URL('../public/city/', import.meta.url).pathname;
await sharp(col, raw).webp({ quality: 84 }).toFile(dir + 'color.webp');
await sharp(nor, raw).webp({ quality: 80 }).toFile(dir + 'normal.webp');
await sharp(sur, raw).webp({ quality: 80 }).toFile(dir + 'surface.webp');
console.log('слоёв', L);
