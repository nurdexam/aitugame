import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COATS } from '../shared/protocol';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Собирает часть тела из кубиков в одну сетку: персонаж — это 6–8 draw calls, а не 50. */
class Part {
  private geos: THREE.BufferGeometry[] = [];

  box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    g.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.geos.push(g);
    return this;
  }

  build(x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(mergeGeometries(this.geos), material);
    this.geos.forEach((g) => g.dispose());
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, y, z);
    return m;
  }
}

export interface Rig {
  /** Точка на земле под персонажем; лицо смотрит в +Z. */
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D; armR: THREE.Object3D;
  legL: THREE.Object3D; legR: THREE.Object3D;
  /** точка на рюкзаке, откуда идёт трос (только у игроков) */
  anchor?: THREE.Object3D;
  /** клинок в руке, виден во время драки (только у игроков) */
  sword?: THREE.Object3D;
  /** румянец поверх лица, включается при смущении (только у девушек) */
  blush?: THREE.Object3D;
  /** Мягкие детали (шарф, хвосты), которые развеваются при движении. */
  soft: THREE.Object3D[];
}

const HIP = 0.76;

function assemble(torso: THREE.Mesh, head: THREE.Mesh, armL: THREE.Mesh, armR: THREE.Mesh,
  legL: THREE.Mesh, legR: THREE.Mesh, soft: THREE.Object3D[]): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = HIP;
  torso.add(head, armL, armR);
  body.add(torso, legL, legR);
  root.add(body);
  return { root, body, torso, head, armL, armR, legL, legR, soft };
}

function mix(hex: string, k: number) {
  const c = new THREE.Color(hex);
  return `#${(k > 0 ? c.lerp(new THREE.Color('#fff'), k) : c.multiplyScalar(1 + k)).getHexString()}`;
}

/** Герой: курьер-аноним в дождевике, гладкой маске и с катушкой верёвки за спиной. */
export function makeHero(colorIndex: number): Rig {
  const coat = COATS[colorIndex] ?? COATS[0];
  const dark = mix(coat, -0.3), ink = '#2d2a3e', bone = '#f4efe4', boot = '#5a4256';

  const torso = new Part()
    .box(0.52, 0.56, 0.32, coat, 0, 0.3, 0)
    .box(0.62, 0.2, 0.42, dark, 0, -0.02, 0)
    .box(0.05, 0.56, 0.03, bone, 0, 0.3, 0.17)
    .box(0.4, 0.42, 0.18, '#7d5a48', 0, 0.32, -0.25)
    .box(0.44, 0.08, 0.2, '#5f4337', 0, 0.5, -0.25)
    .box(0.24, 0.24, 0.1, '#e9d8a6', 0, 0.28, -0.38)
    .box(0.1, 0.1, 0.12, '#7d5a48', 0, 0.28, -0.38)
    .box(0.5, 0.12, 0.4, '#e35d6a', 0, 0.61, 0.01)
    .build();
  const head = new Part()
    .box(0.5, 0.5, 0.48, coat, 0, 0.27, -0.02)
    .box(0.36, 0.12, 0.36, dark, 0, 0.56, -0.06)
    .box(0.16, 0.14, 0.14, dark, 0, 0.6, -0.26)
    .box(0.4, 0.38, 0.05, bone, 0, 0.25, 0.23)
    .box(0.06, 0.14, 0.03, ink, -0.09, 0.27, 0.26)
    .box(0.06, 0.14, 0.03, ink, 0.09, 0.27, 0.26)
    .box(0.09, 0.04, 0.03, '#f2a7a0', 0.15, 0.16, 0.255)
    .box(0.09, 0.04, 0.03, '#f2a7a0', -0.15, 0.16, 0.255)
    .build(0, 0.64, 0);
  const arm = (s: number) => new Part()
    .box(0.17, 0.46, 0.2, coat, 0, -0.2, 0)
    .box(0.19, 0.08, 0.22, bone, 0, -0.42, 0)
    .box(0.15, 0.14, 0.17, ink, 0, -0.52, 0)
    .build(s * 0.35, 0.54, 0);
  const leg = (s: number) => new Part()
    .box(0.21, 0.5, 0.22, ink, 0, -0.25, 0)
    .box(0.24, 0.28, 0.27, boot, 0, -0.62, 0.02)
    .box(0.26, 0.07, 0.32, bone, 0, -0.725, 0.03)
    .build(s * 0.13, 0, 0);
  const tail = (x: number, len: number) => new Part()
    .box(0.13, len, 0.05, '#e35d6a', 0, -len / 2, 0)
    .box(0.13, 0.08, 0.055, bone, 0, -len + 0.1, 0)
    .build(x, 0.6, -0.36);
  const s1 = tail(-0.17, 0.52), s2 = tail(0.17, 0.4);
  torso.add(s1, s2);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.5, -0.38);
  torso.add(anchor);
  const armR = arm(-1);
  // Клинок ветра: изогнутая сабля из ступенчатых сегментов, круглая гарда-пропеллер и лента цвета плаща.
  const part = new Part()
    .box(0.07, 0.34, 0.07, '#3a2b4f', 0, -0.02, 0).box(0.1, 0.08, 0.1, '#f2705f', 0, -0.22, 0)
    .box(0.12, 0.07, 0.36, '#f2705f', 0, 0.17, 0).box(0.36, 0.07, 0.12, '#f2705f', 0, 0.17, 0)
    .box(0.05, 0.05, 0.34, coat, 0, -0.22, -0.2);
  for (let k = 0; k < 7; k++) {
    const bend = k * k * 0.0075, w = 0.2 - k * 0.018, y = 0.28 + k * 0.165;
    part.box(0.05, 0.18, w, '#7a56c9', 0, y, -bend).box(0.065, 0.18, 0.05, '#ffe9d6', 0, y, w / 2 - bend);
  }
  const sword = part.build(0, -0.55, 0.05);
  sword.rotation.x = 1.35;
  sword.visible = false;
  armR.add(sword);
  return { ...assemble(torso, head, arm(1), armR, leg(1), leg(-1), [s1, s2]), anchor, sword };
}

/** Сердечко 5×5 пикселей. */
function heart(p: Part, x: number, y: number, z: number, px: number, color: string) {
  ['01010', '11111', '11111', '01110', '00100'].forEach((row, r) => [...row].forEach((c, i) => {
    if (c === '1') p.box(px, px, 0.014, color, x + (i - 2) * px, y + (2 - r) * px, z);
  }));
}

interface Look {
  heartEyes?: boolean;
  cheek?: string;
  hair: string; eye: string; skin: string;
  top: string; trim: string; leg: string; shoe: string;
  /** длинное пальто / юбка до щиколотки */
  hem: number; hemColor?: string;
  extra: (p: { head: Part; torso: Part; tail: (x: number, y: number, z: number, w: number, len: number, color?: string) => void }) => void;
}

const LOOKS: Look[] = [
  { // Рин, механик
    hair: '#2f9c95', eye: '#e08a2e', skin: '#f3cfb3', top: '#e9e2d0', trim: '#d2693c', leg: '#4b6a8f', shoe: '#5b4238', hem: 0,
    extra: ({ head, torso }) => {
      head.box(0.54, 0.09, 0.52, '#6b4a3a', 0, 0.42, 0).box(0.17, 0.13, 0.07, '#ffd675', -0.12, 0.43, 0.27).box(0.17, 0.13, 0.07, '#ffd675', 0.12, 0.43, 0.27);
      torso.box(0.36, 0.3, 0.04, '#4b6a8f', 0, 0.16, 0.16).box(0.06, 0.3, 0.32, '#4b6a8f', -0.14, 0.42, 0).box(0.06, 0.3, 0.32, '#4b6a8f', 0.14, 0.42, 0)
        .box(0.5, 0.08, 0.32, '#6b4a3a', 0, 0.02, 0).box(0.08, 0.26, 0.05, '#c3cad6', 0.26, -0.06, 0.06);
    },
  },
  { // Юна, астроном
    hair: '#2b3568', eye: '#8d7bf0', skin: '#f6d9c4', top: '#39447f', trim: '#f3c969', leg: '#22284d', shoe: '#22284d', hem: 0.46,
    extra: ({ head, torso, tail }) => {
      tail(0, 0.5, -0.22, 0.46, 0.92);
      head.box(0.2, 0.05, 0.04, '#f3c969', 0.18, 0.44, 0.27).box(0.05, 0.16, 0.04, '#f3c969', 0.18, 0.44, 0.272);
      torso.box(0.06, 0.06, 0.02, '#f3c969', -0.14, 0.34, 0.15).box(0.05, 0.05, 0.02, '#f3c969', 0.13, 0.2, 0.15).box(0.1, 0.1, 0.42, '#c98a55', -0.3, 0.16, -0.05);
    },
  },
  { // Сора, диджей
    hair: '#f08fb4', eye: '#38b6d8', skin: '#eec1a2', top: '#f5f1ff', trim: '#38b6d8', leg: '#39334f', shoe: '#ffffff', hem: 0,
    extra: ({ head, torso, tail }) => {
      tail(-0.3, 0.42, -0.06, 0.15, 0.62); tail(0.3, 0.42, -0.06, 0.15, 0.62);
      head.box(0.58, 0.07, 0.12, '#39334f', 0, 0.57, 0).box(0.1, 0.24, 0.22, '#38b6d8', -0.3, 0.27, 0).box(0.1, 0.24, 0.22, '#38b6d8', 0.3, 0.27, 0);
      torso.box(0.52, 0.12, 0.34, '#38b6d8', 0, 0.12, 0).box(0.26, 0.14, 0.04, '#e4dcf7', 0, 0.28, 0.16).box(0.4, 0.14, 0.16, '#e4dcf7', 0, 0.56, -0.16);
    },
  },
  { // Хана, ботаник
    hair: '#7a4a2f', eye: '#4c9a4e', skin: '#d9a27c', top: '#fff4dc', trim: '#7fae5b', leg: '#7fae5b', shoe: '#8a5a3c', hem: 0.5, hemColor: '#7fae5b',
    extra: ({ head, torso, tail }) => {
      tail(-0.2, 0.2, 0.12, 0.13, 0.5);
      head.box(0.86, 0.05, 0.86, '#ecd08c', 0, 0.53, 0).box(0.48, 0.18, 0.48, '#ecd08c', 0, 0.63, 0).box(0.5, 0.06, 0.5, '#d2693c', 0, 0.575, 0).box(0.12, 0.12, 0.06, '#ffffff', 0.18, 0.6, 0.27);
      torso.box(0.36, 0.42, 0.04, '#7fae5b', 0, 0.16, 0.16).box(0.16, 0.12, 0.03, '#648f45', 0, 0.12, 0.185);
    },
  },
  { // Мика, курьер
    hair: '#d9483b', eye: '#3a9d6e', skin: '#f7d5bd', top: '#3c4a5e', trim: '#ffcc4d', leg: '#76808f', shoe: '#d9483b', hem: 0,
    extra: ({ head, torso, tail }) => {
      tail(0, 0.46, -0.3, 0.2, 0.7);
      head.box(0.54, 0.14, 0.52, '#ffcc4d', 0, 0.52, 0).box(0.4, 0.05, 0.22, '#e0ab2d', 0, 0.47, 0.34);
      torso.box(0.09, 0.66, 0.34, '#ffcc4d', 0.12, 0.28, 0).box(0.18, 0.3, 0.36, '#a86f45', -0.32, 0.02, -0.02);
    },
  },
  { // Рэй, капитан
    hair: '#dfe4ee', eye: '#c2453f', skin: '#c98f6c', top: '#7c2f3e', trim: '#f0d493', leg: '#2e2a36', shoe: '#2e2a36', hem: 0.36,
    extra: ({ head, torso, tail }) => {
      tail(0.22, 0.24, 0.1, 0.14, 0.56);
      head.box(0.66, 0.08, 0.6, '#2e2a36', 0, 0.52, 0.02).box(0.5, 0.16, 0.44, '#2e2a36', 0, 0.62, 0).box(0.14, 0.1, 0.05, '#f0d493', 0, 0.62, 0.23);
      torso.box(0.18, 0.06, 0.34, '#f0d493', -0.24, 0.57, 0).box(0.18, 0.06, 0.34, '#f0d493', 0.24, 0.57, 0)
        .box(0.05, 0.05, 0.03, '#f0d493', -0.1, 0.36, 0.16).box(0.05, 0.05, 0.03, '#f0d493', 0.1, 0.36, 0.16).box(0.05, 0.05, 0.03, '#f0d493', -0.1, 0.2, 0.16).box(0.05, 0.05, 0.03, '#f0d493', 0.1, 0.2, 0.16);
    },
  },
  { // Амир, модельер: влюблена по уши
    hair: '#33202f', eye: '#ff3f7a', skin: '#7a4a35', cheek: '#c4505a', heartEyes: true,
    top: '#ff9ec2', trim: '#fff0f5', leg: '#3a2438', shoe: '#c93a68', hem: 0.42, hemColor: '#d9507f',
    extra: ({ head, torso, tail }) => {
      tail(0, 0.5, -0.24, 0.5, 0.86);
      tail(-0.27, 0.4, 0.06, 0.12, 0.6); tail(0.27, 0.4, 0.06, 0.12, 0.6);
      // бант и серьги-сердечки
      head.box(0.2, 0.15, 0.1, '#ff3f7a', -0.14, 0.62, 0.02).box(0.2, 0.15, 0.1, '#ff3f7a', 0.14, 0.62, 0.02).box(0.1, 0.1, 0.12, '#fff0f5', 0, 0.61, 0.02)
        .box(0.03, 0.07, 0.07, '#ffcf5c', -0.29, 0.08, 0.1).box(0.03, 0.07, 0.07, '#ffcf5c', 0.29, 0.08, 0.1);
      heart(torso, 0, 0.32, 0.146, 0.05, '#ff3f7a');
      torso.box(0.5, 0.07, 0.34, '#fff0f5', 0, 0.04, 0);
    },
  },
];

export function makeGirl(index: number): Rig {
  const L = LOOKS[index % LOOKS.length];
  const soft: THREE.Object3D[] = [];
  const torso = new Part()
    .box(0.44, 0.58, 0.28, L.top, 0, 0.3, 0)
    .box(0.45, 0.07, 0.29, L.trim, 0, 0.55, 0)
    .box(0.14, 0.1, 0.14, L.skin, 0, 0.62, 0);
  if (L.hem) {
    const c = L.hemColor ?? L.top;
    torso.box(0.5, L.hem, 0.38, c, 0, 0.04 - L.hem / 2, 0).box(0.53, 0.06, 0.41, L.trim, 0, 0.04 - L.hem, 0);
  }
  const shade = mix(L.hair, -0.18);
  const head = new Part()
    .box(0.46, 0.46, 0.44, L.skin, 0, 0.25, 0)
    // причёска: шапка волос, чёлка прядями, боковые пряди
    .box(0.52, 0.16, 0.5, L.hair, 0, 0.46, -0.01)
    .box(0.52, 0.44, 0.14, shade, 0, 0.27, -0.2)
    .box(0.07, 0.4, 0.34, L.hair, -0.245, 0.27, 0.02)
    .box(0.07, 0.4, 0.34, L.hair, 0.245, 0.27, 0.02)
    .box(0.12, 0.13, 0.05, L.hair, -0.18, 0.39, 0.235)
    .box(0.11, 0.08, 0.05, shade, -0.06, 0.41, 0.235)
    .box(0.11, 0.12, 0.05, L.hair, 0.05, 0.39, 0.235)
    .box(0.13, 0.09, 0.05, shade, 0.17, 0.41, 0.235)
    // румянец и рот
    .box(0.08, 0.03, 0.01, L.cheek ?? '#ee9a94', -0.16, 0.1, 0.223)
    .box(0.08, 0.03, 0.01, L.cheek ?? '#ee9a94', 0.16, 0.1, 0.223)
    .box(0.07, 0.025, 0.01, '#a8484a', 0, 0.07, 0.223);
  for (const s of [-1, 1]) {
    if (L.heartEyes) {
      head.box(0.17, 0.18, 0.01, '#ffffff', s * 0.115, 0.215, 0.222).box(0.18, 0.03, 0.018, '#1d1420', s * 0.12, 0.32, 0.225);
      heart(head, s * 0.115, 0.215, 0.23, 0.031, L.eye);
      continue;
    }
    head.box(0.13, 0.17, 0.01, '#ffffff', s * 0.115, 0.22, 0.222)
      .box(0.1, 0.16, 0.012, L.eye, s * 0.11, 0.215, 0.225)
      .box(0.06, 0.08, 0.014, '#221d33', s * 0.11, 0.21, 0.228)
      .box(0.035, 0.045, 0.016, '#ffffff', s * 0.11 + 0.025, 0.26, 0.23)
      .box(0.15, 0.03, 0.018, '#2c2238', s * 0.12, 0.31, 0.225);
  }
  const tails: { x: number; y: number; z: number; w: number; len: number; color: string }[] = [];
  L.extra({ head, torso, tail: (x, y, z, w, len, color = L.hair) => tails.push({ x, y, z, w, len, color }) });
  const headMesh = head.build(0, 0.66, 0);
  for (const t of tails) {
    const m = new Part()
      .box(t.w, t.len, 0.12, t.color, 0, -t.len / 2, 0)
      .box(t.w * 0.7, 0.12, 0.1, mix(t.color, 0.2), 0, -t.len - 0.03, 0)
      .box(t.w + 0.02, 0.06, 0.14, L.trim, 0, -0.04, 0).build(t.x, t.y, t.z);
    headMesh.add(m);
    soft.push(m);
  }
  const arm = (s: number) => new Part()
    .box(0.13, 0.44, 0.16, L.top, 0, -0.18, 0)
    .box(0.145, 0.06, 0.175, L.trim, 0, -0.38, 0)
    .box(0.11, 0.13, 0.13, L.skin, 0, -0.46, 0).build(s * 0.29, 0.54, 0);
  const leg = (s: number) => new Part()
    .box(0.18, 0.58, 0.2, L.leg, 0, -0.29, 0)
    .box(0.2, 0.2, 0.26, L.shoe, 0, -0.65, 0.02).build(s * 0.11, 0, 0);
  const blush = new Part().box(0.12, 0.06, 0.012, '#f4727a', -0.155, 0.11, 0.226).box(0.12, 0.06, 0.012, '#f4727a', 0.155, 0.11, 0.226).build();
  blush.castShadow = false;
  blush.visible = false;
  headMesh.add(blush);
  return { ...assemble(torso.build(), headMesh, arm(1), arm(-1), leg(1), leg(-1), soft), blush };
}

export interface Balloon {
  root: THREE.Group;
  /** купол; масштабируется отдельно от качелей */
  envelope: THREE.Mesh;
  /** точка крепления троса */
  anchor: THREE.Object3D;
  color: string;
}

/** Воздушный шар с качелями. Начало координат — у ног пассажирки. */
export function makeBalloon(index: number): Balloon {
  const [a, b] = [['#ff8a5c', '#fff0d9'], ['#6d7be0', '#f3c969'], ['#38b6d8', '#ffffff'], ['#8fc065', '#fff4dc'], ['#ffcc4d', '#d9483b'], ['#b5485a', '#f0d493'], ['#ff3f7a', '#fff0f5']][index % 7];
  const dome = new Part();
  const rows = [[0.5, 0.18], [0.95, 0.24], [1.35, 0.34], [1.5, 0.5], [1.35, 0.3], [0.9, 0.2]];
  let y = 0.45;
  rows.forEach(([w, h], i) => {
    dome.box(w, h, w * 0.72, i % 2 ? b : a, 0, y + h / 2, 0).box(w * 0.72, h, w, i % 2 ? b : a, 0, y + h / 2, 0);
    y += h;
  });
  for (const s of [-1, 1]) dome.box(0.035, 0.7, 0.035, '#f4e6c4', s * 0.3, 0.33, 0);
  const seat = new Part().box(0.86, 0.07, 0.36, '#a86f45', 0, 0.66, -0.02).box(0.64, 0.05, 0.05, '#a86f45', 0, 1.9, 0);
  for (const s of [-1, 1]) seat.box(0.035, 1.25, 0.035, '#f4e6c4', s * 0.4, 1.29, 0);
  const root = new THREE.Group();
  const envelope = dome.build(0, 1.9, 0);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.63, 0);
  root.add(seat.build(), envelope, anchor);
  return { root, envelope, anchor, color: a };
}

/** Сияние клинка растёт с уровнем в кузнице. */
const GLOW = ['#000000', '#4a1f7a', '#8a2f3f', '#8a6a10', '#5f8fd0'].map((c) => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: c }));
export function tintSword(rig: Rig, level: number) {
  if (rig.sword instanceof THREE.Mesh) rig.sword.material = GLOW[level >= 10 ? 4 : Math.min(3, Math.ceil(level / 3))];
}

/** Посылка для броска. */
export function makeParcel(): THREE.Mesh {
  return new Part().box(0.36, 0.3, 0.3, '#c98a55').box(0.38, 0.07, 0.32, '#f2705f').box(0.07, 0.32, 0.32, '#f2705f').build();
}

/** Тренировочный манекен: мешок на шесте. */
export function makeDummy(): THREE.Mesh {
  return new Part().box(0.14, 1.1, 0.14, '#c9b08c', 0, 0.55, 0).box(0.6, 0.75, 0.4, '#e9d8a6', 0, 1.15, 0).box(0.62, 0.1, 0.42, '#d2693c', 0, 1.05, 0)
    .box(0.4, 0.38, 0.36, '#e9d8a6', 0, 1.75, 0).box(0.07, 0.07, 0.02, '#2b2740', -0.09, 1.78, 0.185).box(0.07, 0.07, 0.02, '#2b2740', 0.09, 1.78, 0.185).box(1.1, 0.12, 0.12, '#c9b08c', 0, 1.35, 0).build();
}

export function disposeRig(root: THREE.Object3D) {
  root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
}
