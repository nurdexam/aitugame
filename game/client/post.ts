import * as THREE from 'three';
import type { Preset } from './quality';

const V = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (f: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

/** Обработка кадра: затенение углов, свечение ярких мест, плёночная кривая и лёгкая цветокоррекция. */
export class Post {
  private main: THREE.WebGLRenderTarget; private ao?: THREE.WebGLRenderTarget; private ao2?: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private scene = new THREE.Scene(); private cam = new THREE.Camera();
  private wetRt?: THREE.WebGLRenderTarget; private rays?: THREE.WebGLRenderTarget; private mWet; private mRay; private last = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private spot = new THREE.Vector4();
  /** что происходит в мире: направление на солнце, вода на дороге, облака, ночь, скорость машины */
  world = { sun: new THREE.Vector3(0, 1, 0), wet: 0, rain: 0, cloud: 0, night: 0, speed: 0 };
  private mAo; private mBlur; private mDown; private mUp; private mOut;
  /** 0–1: вода на камере, красная вспышка не нужна — её рисует интерфейс */
  drops = 0;

  constructor(private r: THREE.WebGLRenderer, private q: Preset) {
    this.quad.frustumCulled = false; this.scene.add(this.quad);
    const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    if (q.ao) { this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, format: THREE.RGBAFormat }); this.ao2 = this.ao.clone(); }
    if (q.ao) { this.wetRt = new THREE.WebGLRenderTarget(4, 4, half); this.rays = new THREE.WebGLRenderTarget(4, 4, half); }
    for (let i = 0; i < 6; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, half));
    const t = () => ({ value: null as THREE.Texture | null });
    this.mAo = pass(`varying vec2 u; uniform sampler2D d; uniform mat4 ip; uniform mat4 pm; uniform vec2 px; uniform float far;
      vec3 at(vec2 c){ vec4 p = ip * vec4(vec3(c, texture2D(d, c).r) * 2. - 1., 1.); return p.xyz / p.w; }
      float h(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){
        vec3 p = at(u); if (-p.z > 160.) { gl_FragColor = vec4(1.); return; }
        vec3 r1 = at(u + vec2(px.x, 0.)) - p, l1 = p - at(u - vec2(px.x, 0.)), t1 = at(u + vec2(0., px.y)) - p, b1 = p - at(u - vec2(0., px.y));
        vec3 n = normalize(cross(abs(r1.z) < abs(l1.z) ? r1 : l1, abs(t1.z) < abs(b1.z) ? t1 : b1));
        float rad = 1.1, o = 0., a0 = h(gl_FragCoord.xy) * 6.283, sc = pm[1][1] * .5 * rad / -p.z;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + .5) / 12., a = a0 + float(i) * 2.399; vec2 c = u + vec2(cos(a) * px.x / px.y, sin(a)) * sc * sqrt(k) * min(1., .2 / sc);
          vec3 v = at(c) - p; float l = length(v); o += max(0., dot(n, v / max(l, 1e-3)) - .12) * smoothstep(rad * 1.6, rad * .3, l);
        }
        gl_FragColor = vec4(mix(clamp(1. - o / 12. * 2.3, 0., 1.), 1., smoothstep(70., 150., -p.z)), clamp(-p.z / far, 0., 1.), 0., 1.);
      }`, { d: t(), ip: { value: new THREE.Matrix4() }, pm: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, far: { value: 200 } });
    // Отражения в лужах: луч идёт по уже нарисованному кадру, поэтому видно настоящие машины, людей и вывески.
    this.mWet = pass(`varying vec2 u; uniform sampler2D d, m; uniform mat4 ip, pm, iv; uniform vec2 px; uniform float wet, rain, time;
      vec3 at(vec2 c){ vec4 p = ip * vec4(vec3(c, texture2D(d, c).r) * 2. - 1., 1.); return p.xyz / p.w; }
      float h1(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.23, 37.71))) * 43758.545); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(vec3(i, 3.)), h1(vec3(i + vec2(1., 0.), 3.)), f.x), mix(h1(vec3(i + vec2(0., 1.), 3.)), h1(vec3(i + vec2(1., 1.), 3.)), f.x), f.y); }
      void main(){
        gl_FragColor = vec4(0.); vec3 p = at(u); if (-p.z > 120.) return;
        vec3 r1 = at(u + vec2(px.x, 0.)) - p, l1 = p - at(u - vec2(px.x, 0.)), t1 = at(u + vec2(0., px.y)) - p, b1 = p - at(u - vec2(0., px.y));
        vec3 n = normalize(cross(abs(r1.z) < abs(l1.z) ? r1 : l1, abs(t1.z) < abs(b1.z) ? t1 : b1)), nw = mat3(iv) * n; vec3 w = (iv * vec4(p, 1.)).xyz;
        if (nw.y < .97) return;
        float low = n2(w.xz * .22) * .62 + n2(w.xz * .9 + 40.) * .3 + .045, pool = max(smoothstep(.62 - wet * .12, .7, low), .22) * wet;
        vec2 wob = (vec2(n2(w.xz * 3. + time * 1.4), n2(w.xz * 3. + 31. - time * 1.2)) - .5) * (.012 + rain * .05); n = normalize(transpose(mat3(iv)) * normalize(vec3(wob.x, 1., wob.y)));
        vec3 v = normalize(p), r = reflect(v, n); if (r.z > .2) return;
        float t = .25 + fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * .2, was = 0.; vec2 c = u; float ok = 0.;
        for (int i = 0; i < 34; i++) {
          vec3 q = p + r * t; vec4 k = pm * vec4(q, 1.); c = k.xy / k.w * .5 + .5; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) break;
          float gap = at(c).z - q.z; if (gap > .02 && gap < .5 + t * .14) { float a = was, b = t; for (int j = 0; j < 5; j++) { float e = (a + b) * .5; vec3 g = p + r * e; vec4 y = pm * vec4(g, 1.); c = y.xy / y.w * .5 + .5; if (at(c).z > g.z) b = e; else a = e; } ok = 1.; break; }
          was = t; t *= 1.17;
        }
        if (ok < .5) return;
        vec2 e = smoothstep(vec2(0.), vec2(.08), c) * smoothstep(vec2(0.), vec2(.08), 1. - c); float f = .1 + .9 * pow(1. - max(0., dot(-v, n)), 4.);
        gl_FragColor = vec4(min(texture2D(m, c).rgb, vec3(12.)), pool * f * e.x * e.y * smoothstep(120., 60., -p.z));
      }`, { d: t(), m: t(), ip: { value: new THREE.Matrix4() }, pm: { value: new THREE.Matrix4() }, iv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, wet: { value: 0 }, rain: { value: 0 }, time: { value: 0 } });
    // Лучи: свет неба вокруг солнца тянется от него по экрану, дома и деревья его перекрывают.
    this.mRay = pass(`varying vec2 u; uniform sampler2D d, m; uniform vec3 sun; float h(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){ vec2 s = (sun.xy - u) / 40.; vec3 c = vec3(0.); float k = 1., o = h(gl_FragCoord.xy); for (int i = 0; i < 40; i++) { vec2 q = u + s * (float(i) + o); if (texture2D(d, q).r > .99999) c += min(texture2D(m, q).rgb, vec3(4.)) * k * smoothstep(.75, .0, distance(q, sun.xy)); k *= .965; } gl_FragColor = vec4(c / 40. * sun.z, 1.); }`, { d: t(), m: t(), sun: { value: new THREE.Vector3() } });
    this.mBlur = pass(`varying vec2 u; uniform sampler2D m; uniform vec2 dir; void main(){ vec4 c = texture2D(m, u); float s = c.r, w = 1.; for (int i = -3; i <= 3; i++) if (i != 0) { vec4 k = texture2D(m, u + dir * float(i)); float g = exp(-abs(k.g - c.g) * 400.); s += k.r * g; w += g; } gl_FragColor = vec4(s / w, c.g, 0., 1.); }`, { m: t(), dir: { value: new THREE.Vector2() } });
    this.mDown = pass(`varying vec2 u; uniform sampler2D m; uniform vec2 px; uniform float first; void main(){ vec3 s = vec3(0.); float w = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec3 c = min(texture2D(m, u + vec2(x, y) * px).rgb, vec3(40.)); float k = (2. - abs(float(x))) * (2. - abs(float(y))); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.1, 2.6, l); k /= 1. + l * .25; } s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`, { m: t(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = pass(`varying vec2 u; uniform sampler2D m; uniform vec2 px; void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(m, u + vec2(x, y) * px).rgb * (2. - abs(float(x))) * (2. - abs(float(y))); gl_FragColor = vec4(s / 16. * .72, 1.); }`, { m: t(), px: { value: new THREE.Vector2() } });
    this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    this.mOut = pass(`varying vec2 u; uniform sampler2D m, b, a, d, w, g; uniform mat4 back; uniform vec3 on; uniform float ex, time, drops, ao; uniform vec2 px;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      vec3 fit(vec3 v){ vec3 x = v * (v + .0245786) - .000090537, y = v * (.983729 * v + .432951) + .238081; return x / y; }
      const mat3 I = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777), O = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
      void main(){
        vec2 c = u; vec2 q = u - .5; float r2 = dot(q, q);
        if (drops > .01) { vec2 g = u * vec2(17., 10.), i = floor(g); float k = fract(sin(dot(i, vec2(41.3, 289.1))) * 9143.), life = fract(time * .07 + k); vec2 f = fract(g) - .5 - (vec2(k, fract(k * 7.)) - .5) * .5; float s = smoothstep(.16 * (1. - life), 0., length(f * vec2(1., 1.25))) * step(.72, k) * drops; c -= f * s * .1; }
        vec3 col = texture2D(m, c).rgb;
        if (on.z > .01) {
          // Смаз на скорости: только то, что дальше своей машины.
          float z = texture2D(d, c).r; vec4 q = back * vec4(vec3(c, z) * 2. - 1., 1.); vec2 mv = clamp((c - (q.xy / q.w * .5 + .5)) * on.z, -.022, .022); float far = smoothstep(.985, .996, z); mv *= far;
          if (dot(mv, mv) > 1e-7) { float j = h(gl_FragCoord.xy); vec3 s = col; for (int i = 1; i < 7; i++) s += texture2D(m, c - mv * (float(i) + j - .5) / 6.).rgb; col = s / 7.; }
        }
        if (on.x > .01) { vec4 k = texture2D(w, c); col = mix(col, k.rgb, clamp(k.a * 1.15, 0., .92)); }
        if (ao > .5) { float k = texture2D(a, c).r; col *= mix(1., k, .82); }
        col += texture2D(b, c).rgb * .085; if (on.y > .5) col += texture2D(g, c).rgb;
        col = clamp(O * fit(I * (col * ex / .6)), 0., 1.);
        // Кино: чуть холоднее тени, теплее свет, мягкий контраст.
        float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, 1.06); col = mix(col * vec3(.965, .99, 1.04), col * vec3(1.03, 1.005, .965), smoothstep(.12, .75, l));
        col *= 1. - r2 * .42;
        col = mix(pow(max(col, 0.), vec3(1. / 2.4)) * 1.055 - .055, col * 12.92, vec3(lessThanEqual(col, vec3(.0031308))));
        gl_FragColor = vec4(col + (h(gl_FragCoord.xy) - .5) * .016, 1.);
      }`, { m: t(), b: t(), a: t(), d: t(), w: t(), g: t(), back: { value: new THREE.Matrix4() }, on: { value: new THREE.Vector3() }, ex: { value: 1 }, time: { value: 0 }, drops: { value: 0 }, ao: { value: q.ao ? 1 : 0 }, px: { value: new THREE.Vector2() } });
  }
  size(w: number, h: number) { this.main.setSize(w, h); const a = Math.max(1, w >> 1), b = Math.max(1, h >> 1); this.ao?.setSize(a, b); this.ao2?.setSize(a, b); this.wetRt?.setSize(a, b); this.rays?.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const r = this.r, clear = r.autoClear;
    r.setRenderTarget(this.main); r.render(scene, cam);
    r.shadowMap.autoUpdate = false;
    if (this.ao && this.ao2) {
      const u = this.mAo.uniforms; u.d.value = this.main.depthTexture; u.ip.value.copy(cam.projectionMatrixInverse); u.pm.value.copy(cam.projectionMatrix); u.px.value.set(1 / this.ao.width, 1 / this.ao.height);
      this.draw(this.mAo, this.ao);
      this.mBlur.uniforms.m.value = this.ao.texture; this.mBlur.uniforms.dir.value.set(1 / this.ao.width, 0); this.draw(this.mBlur, this.ao2);
      this.mBlur.uniforms.m.value = this.ao2.texture; this.mBlur.uniforms.dir.value.set(0, 1 / this.ao.height); this.draw(this.mBlur, this.ao);
    }
    const W = this.world, on = this.mOut.uniforms.on.value as THREE.Vector3; on.set(0, 0, 0); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.wetRt && W.wet > 0.05) {
      const u = this.mWet.uniforms; u.d.value = this.main.depthTexture; u.m.value = this.main.texture; u.ip.value.copy(cam.projectionMatrixInverse); u.pm.value.copy(cam.projectionMatrix); u.iv.value.copy(cam.matrixWorld); u.px.value.set(1 / this.wetRt.width, 1 / this.wetRt.height); u.wet.value = W.wet; u.rain.value = W.rain; u.time.value = time % 1000; this.draw(this.mWet, this.wetRt); on.x = 1;
    }
    if (this.rays) {
      const s = this.spot.set(cam.position.x + W.sun.x * 500, cam.position.y + W.sun.y * 500, cam.position.z + W.sun.z * 500, 1).applyMatrix4(this.vp), x = s.x / s.w, y = s.y / s.w, k = s.w > 0 ? THREE.MathUtils.smoothstep(1.7 - Math.max(Math.abs(x), Math.abs(y)), 0, 0.7) * (1 - W.cloud) * (1 - W.night) * (0.35 + 0.65 * THREE.MathUtils.smoothstep(0.75 - W.sun.y, 0, 0.6)) : 0;
      if (k > 0.02) { const u = this.mRay.uniforms; u.d.value = this.main.depthTexture; u.m.value = this.main.texture; u.sun.value.set(x / 2 + 0.5, y / 2 + 0.5, k * 0.16); this.draw(this.mRay, this.rays); on.y = 1; }
    }
    if (this.q.ao) { on.z = THREE.MathUtils.smoothstep(W.speed, 12, 45) * 0.6; (this.mOut.uniforms.back.value as THREE.Matrix4).copy(this.last).multiply(cam.matrixWorld).multiply(cam.projectionMatrixInverse); this.last.copy(this.vp); }
    let from = this.main;
    this.mips.forEach((m, i) => { const u = this.mDown.uniforms; u.m.value = from.texture; u.px.value.set(1 / from.width, 1 / from.height); u.first.value = i ? 0 : 1; this.draw(this.mDown, m); from = m; });
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { this.mUp.uniforms.m.value = this.mips[i].texture; this.mUp.uniforms.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.draw(this.mUp, this.mips[i - 1]); }
    r.autoClear = clear;
    const o = this.mOut.uniforms; o.m.value = this.main.texture; o.b.value = this.mips[0].texture; o.a.value = this.ao?.texture ?? null; o.d.value = this.main.depthTexture; o.w.value = this.wetRt?.texture ?? null; o.g.value = this.rays?.texture ?? null; o.ex.value = r.toneMappingExposure; o.time.value = time % 100; o.drops.value = this.drops;
    this.draw(this.mOut, null);
    r.shadowMap.autoUpdate = true;
  }
  dispose() { [this.main, this.ao, this.ao2, this.wetRt, this.rays, ...this.mips].forEach((t) => t?.dispose()); [this.mAo, this.mWet, this.mRay, this.mBlur, this.mDown, this.mUp, this.mOut].forEach((m) => m.dispose()); this.quad.geometry.dispose(); }
}

/** Отражения: снимает город вокруг игрока по одной стороне куба за кадр и отдаёт материалам. */
export class Mirror {
  private cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }); private cams: THREE.PerspectiveCamera[]; private rig: THREE.CubeCamera;
  private pmrem: THREE.PMREMGenerator; private env?: THREE.WebGLRenderTarget; private face = 0; private wait = 0;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) { this.rig = new THREE.CubeCamera(0.5, 700, this.cube); this.rig.coordinateSystem = r.coordinateSystem; this.rig.updateCoordinateSystem(); this.cams = this.rig.children as THREE.PerspectiveCamera[]; this.pmrem = new THREE.PMREMGenerator(r); }
  update(dt: number, at: THREE.Vector3, hide: THREE.Object3D[], first = false) {
    this.wait -= dt;
    if (this.wait > 0 && !first) return;
    const was = hide.map((o) => o.visible), auto = this.r.shadowMap.autoUpdate; hide.forEach((o) => { o.visible = false; }); this.r.shadowMap.autoUpdate = false;
    if (!this.face) { this.rig.position.copy(at); this.rig.updateMatrixWorld(true); }
    for (let k = first ? 6 : 1; k > 0; k--) { this.r.setRenderTarget(this.cube, this.face); this.r.render(this.scene, this.cams[this.face]); this.face++; }
    this.r.setRenderTarget(null); hide.forEach((o, i) => { o.visible = was[i]; }); this.r.shadowMap.autoUpdate = auto;
    if (this.face < 6) return;
    this.face = 0; this.wait = 0.9;
    const old = this.env; this.env = this.pmrem.fromCubemap(this.cube.texture); this.scene.environment = this.env.texture; old?.dispose();
  }
  refresh() { this.wait = 0; this.face = 0; if (this.env) this.scene.environment = this.env.texture; }
  dispose() { this.cube.dispose(); this.env?.dispose(); this.pmrem.dispose(); }
}
