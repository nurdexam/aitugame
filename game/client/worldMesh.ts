import * as THREE from 'three';
import { Block, HEIGHT, SIZE, type World } from '../shared/world';

const CHUNK = 28;

const TINT: Record<number, { top: string; side: string; bottom?: string; glow?: number }> = {
  [Block.Turf]: { top: '#6fc9a0', side: '#58b48c', bottom: '#8a5f6b' },
  [Block.Soil]: { top: '#96697a', side: '#8a5f6b' },
  [Block.Slate]: { top: '#7e8fb0', side: '#6b7b9e' },
  [Block.Trunk]: { top: '#e2cfae', side: '#c9b08c' },
  [Block.CoralLeaf]: { top: '#ff9a86', side: '#f27f74' },
  [Block.AmberLeaf]: { top: '#f7c25c', side: '#e8a946' },
  [Block.Path]: { top: '#ead9b8', side: '#d3bd97' },
  [Block.Lamp]: { top: '#fff0b8', side: '#ffe08a', glow: 1.7 },
  [Block.Crate]: { top: '#c98a55', side: '#b47645' },
  [Block.Crystal]: { top: '#a9b6ff', side: '#8d97f2', glow: 1.25 },
  [Block.Plank]: { top: '#d9a77a', side: '#c4906a' },
  [Block.Roof]: { top: '#4c6f9e', side: '#3f5e8a' },
};

/** Зернистая текстура на 4×4 блока: одна на весь мир, цвет приходит из вершин. */
function grainTexture() {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const edge = x % 16 === 0 || y % 16 === 0 ? 0.94 : 1;
    const v = Math.round((0.86 + rnd() * 0.14) * edge * 255);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const AO = [0.52, 0.7, 0.86, 1];

function buildChunk(w: World, cx: number, cz: number, colors: Map<string, THREE.Color>) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const cell = [0, 0, 0];
  const tone = (hex: string) => {
    let c = colors.get(hex);
    if (!c) colors.set(hex, (c = new THREE.Color(hex)));
    return c;
  };

  const face = (d: number, s: number, hex: string, glow: number, y0: number, y1: number) => {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    const n = [cell[0], cell[1], cell[2]];
    n[d] += s;
    const at = (du: number, dv: number) => {
      const p = [n[0], n[1], n[2]];
      p[u] += du; p[v] += dv;
      return w.get(p[0], p[1], p[2]) ? 1 : 0;
    };
    const base = pos.length / 3;
    const c = tone(hex);
    const shade: number[] = [];
    for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = [cell[0], cell[1], cell[2]];
      if (s > 0) p[d] += 1;
      p[u] += cu; p[v] += cv;
      if (d !== 1) p[1] = cell[1] + (p[1] > cell[1] ? y1 : y0);
      const su = cu ? 1 : -1, sv = cv ? 1 : -1;
      const a = at(su, 0), b = at(0, sv);
      const ao = a && b ? 0 : 3 - a - b - at(su, sv);
      const k = AO[ao] * glow;
      shade.push(ao);
      pos.push(p[0], p[1], p[2]);
      nor.push(d === 0 ? s : 0, d === 1 ? s : 0, d === 2 ? s : 0);
      col.push(c.r * k, c.g * k, c.b * k);
      uv.push((d === 0 ? p[2] : p[0]) / 4, (d === 1 ? p[2] : p[1]) / 4);
    }
    // Диагональ выбираем по затенению, иначе на углах видны «бабочки».
    const quad = shade[0] + shade[2] > shade[1] + shade[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
    if (s < 0) quad.reverse();
    for (const q of quad) idx.push(base + q);
  };

  for (let y = 0; y < HEIGHT; y++)
    for (let z = cz; z < Math.min(SIZE, cz + CHUNK); z++)
      for (let x = cx; x < Math.min(SIZE, cx + CHUNK); x++) {
        const b = w.get(x, y, z);
        if (!b) continue;
        const t = TINT[b];
        cell[0] = x; cell[1] = y; cell[2] = z;
        for (let d = 0; d < 3; d++) for (const s of [1, -1]) {
          if (w.get(x + (d === 0 ? s : 0), y + (d === 1 ? s : 0), z + (d === 2 ? s : 0))) continue;
          const glow = t.glow ?? 1;
          if (d === 1) face(d, s, s > 0 ? t.top : t.bottom ?? t.side, glow, 0, 1);
          else if (b === Block.Turf) {
            face(d, s, t.bottom!, 1, 0, 0.7);
            face(d, s, t.side, 1, 0.7, 1);
          } else face(d, s, t.side, glow, 0, 1);
        }
      }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function buildWorldMesh(w: World): THREE.Group {
  const root = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: grainTexture() });
  const colors = new Map<string, THREE.Color>();
  for (let z = 0; z < SIZE; z += CHUNK) for (let x = 0; x < SIZE; x += CHUNK) {
    const g = buildChunk(w, x, z, colors);
    if (!g) continue;
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  root.add(...buildDecor(w));
  return root;
}

function buildDecor(w: World) {
  const looks = [
    { color: '#86d9b0', stem: null, size: [0.1, 0.42, 0.1] },
    { color: '#fff3e0', stem: '#58b48c', size: [0.26, 0.14, 0.26] },
    { color: '#c08bf0', stem: '#58b48c', size: [0.2, 0.24, 0.2] },
  ] as const;
  const out: THREE.InstancedMesh[] = [];
  const o = new THREE.Object3D();
  looks.forEach((look, kind) => {
    const items = w.decor.filter((d) => d.kind === kind);
    if (!items.length) return;
    const per = kind === 0 ? 3 : 1;
    const head = new THREE.InstancedMesh(
      new THREE.BoxGeometry(...look.size), new THREE.MeshLambertMaterial({ color: look.color }), items.length * per);
    head.receiveShadow = true;
    items.forEach((d, i) => {
      for (let k = 0; k < per; k++) {
        const a = d.rot + k * 2.1, r = kind === 0 ? 0.22 : 0;
        o.position.set(d.x + Math.sin(a) * r, d.y + (kind === 0 ? 0.16 + k * 0.03 : 0.42), d.z + Math.cos(a) * r);
        o.rotation.set(kind === 0 ? Math.cos(a) * 0.25 : 0, a, 0);
        o.updateMatrix();
        head.setMatrixAt(i * per + k, o.matrix);
      }
    });
    out.push(head);
    if (!look.stem) return;
    const stem = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.07, 0.38, 0.07), new THREE.MeshLambertMaterial({ color: look.stem }), items.length);
    items.forEach((d, i) => {
      o.position.set(d.x, d.y + 0.19, d.z); o.rotation.set(0, d.rot, 0); o.updateMatrix();
      stem.setMatrixAt(i, o.matrix);
    });
    out.push(stem);
  });
  return out;
}

/** Небо: градиентный купол, блочные облака над островом и облачное море под ним. */
export function buildSky(): { group: THREE.Group; clouds: THREE.Group } {
  const group = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(400, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 p;
        void main(){
          float h = p.y;
          vec3 c = mix(vec3(1.,.86,.72), vec3(.47,.74,.93), smoothstep(-.02,.38,h));
          c = mix(c, vec3(.25,.5,.82), smoothstep(.35,1.,h));
          float s = max(dot(p, normalize(vec3(.55,.75,.35))), 0.);
          c += vec3(1.,.85,.6) * (pow(s, 900.) * 1.5 + pow(s, 14.) * .22);
          gl_FragColor = vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  group.add(dome);

  const clouds = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#c9d6ea', emissiveIntensity: 0.45 });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, 460);
  const o = new THREE.Object3D();
  let s = 99;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 460; i++) {
    const low = i < 340;
    const a = rnd() * 6.28, r = low ? 20 + Math.sqrt(rnd()) * 230 : 20 + rnd() * 170;
    o.position.set(Math.sin(a) * r, low ? -14 + rnd() * 7 : 62 + rnd() * 16, Math.cos(a) * r);
    o.scale.set(9 + rnd() * 22, 2 + rnd() * 3, 7 + rnd() * 16);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.frustumCulled = false;
  clouds.add(mesh);
  group.add(clouds);
  return { group, clouds };
}
