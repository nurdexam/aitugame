import * as THREE from 'three';
import type { Preset } from './quality';
import { shared } from './surfaces';
import type { Weather } from './weather';

/** Игровые сутки — 24 минуты, время общее для всех. Ночь короче дня. */
export function hours(ms: number): number { const t = (ms / 60_000 + 9) % 24; return t < 18 ? 5.5 + (t / 18) * 15.5 : (21 + ((t - 18) / 6) * 8.5) % 24; }
export const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

const mixc = (a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color) => out.copy(a).lerp(b, t);
const C = (h: string) => new THREE.Color(h);
const GREY = new THREE.Color();
const DAY = { zenith: C('#2f6cb0'), haze: C('#c3d3e0'), sun: C('#fff0d8') }, DUSK = { zenith: C('#3b4a7c'), haze: C('#e3a27a'), sun: C('#ff9a55') }, NIGHT = { zenith: C('#070b18'), haze: C('#1c2436'), sun: C('#9db4e8') };

export class Sky {
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  readonly hemi = new THREE.HemisphereLight('#fff', '#777', 1);
  readonly fog: THREE.Fog;
  readonly dir = new THREE.Vector3();
  private env?: THREE.WebGLRenderTarget;
  private pmrem: THREE.PMREMGenerator;
  private wait = 0;
  private zen = new THREE.Color(); private haze = new THREE.Color(); private tint = new THREE.Color();

  constructor(private scene: THREE.Scene, private r: THREE.WebGLRenderer, private q: Preset) {
    this.fog = new THREE.Fog('#c3d3e0', q.far * 0.28, q.far);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { t: { value: 0 }, sun: { value: this.dir }, haze: { value: this.haze }, zenith: { value: this.zen }, tint: { value: this.tint }, night: shared.night, disk: { value: 1 }, cloud: { value: 0 } },
      vertexShader: 'varying vec3 p; void main(){ p = position; vec4 c = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = c.xyww; }',
      fragmentShader: `varying vec3 p; uniform float t, night, disk, cloud; uniform vec3 sun, haze, zenith, tint;
        float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5453); }
        float ns(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
        float fb(vec2 q){ float a = .5, s = 0.; for (int i = 0; i < ${q.clouds}; i++) { s += a * ns(q); q = q * 2.03 + 17.; a *= .5; } return s; }
        void main(){
          vec3 d = normalize(p); float h = max(d.y, 0.), s = max(dot(d, sun), 0.);
          vec3 c = mix(haze, zenith, pow(smoothstep(0., .75, h), .62));
          c += tint * pow(s, 7.) * .34 * (1. - h) * (1. - night);
          vec2 sp = d.xz / (1. + d.y) * 260., st = floor(sp); float sr = h2(st); c += step(.9965, sr) * smoothstep(.42, .0, length(fract(sp) - .5)) * night * smoothstep(.03, .3, h) * (.6 + 900. * (sr - .9965)) * (1. - cloud);
          vec2 q = d.xz / (d.y + .14) * 1.3 + t * .004;
          float n = fb(q), cover = smoothstep(.48 - cloud * .42, .8 - cloud * .36, n) * smoothstep(.02, .24 - cloud * .14, d.y);
          vec3 lit = mix(haze * .72, tint * 1.02, clamp(n - fb(q + sun.xz * .22) + .55, 0., 1.)) * mix(1., .16, night) * mix(1., .52, cloud);
          c = mix(c, haze * .8, cloud * .55); c = mix(c, lit, cover * mix(.85, .97, cloud));
          c += tint * (pow(s, 2200.) * 26. * disk + pow(s, 110.) * .45) * (1. - cover * .85) * mix(1., .35, night) * (1. - cloud * .97);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    scene.add(this.dome, this.sun, this.sun.target, this.hemi);
    scene.fog = this.fog;
    if (q.shadow) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(q.shadow);
      Object.assign(this.sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 420 });
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    }
  }

  /** Отражения снимает движок: см. Mirror. */
  external = false;

  update(h: number, dt: number, at: THREE.Vector3, w: Weather) {
    const a = ((h - 6) / 14.5) * Math.PI, up = Math.sin(a), night = THREE.MathUtils.smoothstep(-up, -0.12, 0.1), dusk = Math.max(0, 1 - Math.abs(up - 0.06) / 0.3) * (1 - night * 0.7);
    // Ночью светит луна с другой стороны неба.
    if (night < 0.55) this.dir.set(Math.cos(a) * 0.9, Math.max(0.09, up), 0.42).normalize(); else this.dir.set(-0.45, 0.72, -0.4).normalize();
    for (const k of ['zenith', 'haze', 'sun'] as const) { const o = k === 'zenith' ? this.zen : k === 'haze' ? this.haze : this.tint; mixc(DAY[k], NIGHT[k], night, o); o.lerp(DUSK[k], dusk * 0.85); }
    // Под тучами свет серый и рассеянный, дальние дома тонут в дымке.
    const grey = w.cloud * 0.9; for (const c of [this.zen, this.haze, this.tint]) { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(GREY.setScalar(l * 0.78), grey * 0.8); }
    this.dome.material.uniforms.cloud.value = w.cloud; this.fog.near = this.q.far * (0.28 - w.rain * 0.24); this.fog.far = this.q.far * (1 - w.rain * 0.52);
    shared.night.value = night;
    this.dome.material.uniforms.t.value += dt;
    this.fog.color.copy(this.haze);
    this.sun.color.copy(this.tint);
    this.sun.intensity = night > 0.55 ? 0.55 * (night - 0.45) * 2.6 : (1 - night / 0.55) * (1.1 + up * 2.9);
    this.sun.intensity *= 1 - w.cloud * 0.86;
    this.hemi.color.copy(this.haze).lerp(this.zen, 0.25); this.hemi.groundColor.copy(this.haze).multiplyScalar(0.55);
    this.hemi.intensity = this.q.pbr ? 0.7 + night * 1.5 : 1.9 + night * 0.9;
    this.hemi.intensity *= 1 + w.cloud * 0.5 * (1 - night);
    this.r.toneMappingExposure = 0.95 + night * 0.75;
    // Тень движется по сетке своих пикселей, поэтому не дрожит.
    const step = 150 / (this.q.shadow || 1024) * 8, x = Math.round(at.x / step) * step, z = Math.round(at.z / step) * step;
    const y = Math.round(at.y / 4) * 4; this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(this.dir, 200);
    this.wait -= dt;
    if (this.wait <= 0 && this.q.pbr && !this.external) {
      this.wait = 25;
      const s = new THREE.Scene(), dome = this.dome.clone(), ground = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-Math.PI / 2).translate(0, -1.2, 0), new THREE.MeshBasicMaterial({ color: this.haze.clone().multiplyScalar(0.34) }));
      this.dome.material.uniforms.disk.value = 0;
      s.add(dome, ground);
      const old = this.env;
      this.env = this.pmrem.fromScene(s, 0.01, 0.1, 100);
      this.dome.material.uniforms.disk.value = 1;
      this.scene.environment = this.env.texture;
      ground.geometry.dispose(); (ground.material as THREE.Material).dispose();
      old?.dispose();
    }
    this.scene.environmentIntensity = 0.85 - night * 0.2;
  }
  /** Пересчитать отражения неба при следующем кадре. */
  refresh() { this.wait = 0; if (this.env) this.scene.environment = this.env.texture; }
  dispose() { this.env?.dispose(); this.pmrem.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); this.sun.shadow.dispose(); }
}
