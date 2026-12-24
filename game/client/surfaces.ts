import * as THREE from 'three';
import type { Preset } from './quality';

/** Общие для всех материалов города значения: ночь включает окна и фонари. */
export const shared = { night: { value: 0 }, wet: { value: 0 }, rain: { value: 0 }, time: { value: 0 }, shine: { value: 1 } };

async function strip(name: string, size: number): Promise<Uint8ClampedArray> {
  const img = await createImageBitmap(await (await fetch(`/city/${name}.webp`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const layers = img.height / img.width, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  c.width = size; c.height = size * layers;
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return g.getImageData(0, 0, c.width, c.height).data;
}

export interface Surfaces { material: THREE.Material; decal: THREE.Material; dispose: () => void }

/**
 * Все поверхности города лежат в двух массивах текстур: цвет + шероховатость и нормаль + металл + свет.
 * Поэтому весь город рисуется одним материалом. Атрибут aux: слой, затенение, номер здания.
 */
export async function loadSurfaces(q: Preset): Promise<Surfaces> {
  const n = q.tex, [color, normal, surface] = await Promise.all([strip('color', n), strip('normal', n), strip('surface', n)]);
  const layers = color.length / 4 / n / n, detail = new Uint8Array(color.length), albedo = new Uint8Array(color.buffer);
  for (let i = 0; i < color.length; i += 4) { albedo[i + 3] = surface[i]; detail[i] = normal[i]; detail[i + 1] = normal[i + 1]; detail[i + 2] = surface[i + 1]; detail[i + 3] = surface[i + 2]; }
  const tex = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, n, n, layers);
    t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = q.anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    // Копия в памяти JS не нужна, как только текстура ушла в видеокарту.
    t.onUpdate = () => { t.onUpdate = null; (t.image as { data: Uint8Array | null }).data = null; };
    t.needsUpdate = true;
    return t;
  };
  const tA = tex(albedo, true), tD = tex(detail, false);
  const make = (decal: boolean) => {
    const o = { polygonOffset: decal, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }, m = q.pbr ? new THREE.MeshStandardMaterial(o) : new THREE.MeshLambertMaterial(o);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tA: { value: tA }, tD: { value: tD }, night: shared.night, wet: shared.wet, rain: shared.rain, time: shared.time, shine: shared.shine });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aux; attribute vec2 tile; varying vec3 vAux; varying vec2 vTile; varying vec3 vT; varying vec3 vB; varying float vY; varying float vWall; varying vec3 vW;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vAux = aux; vTile = tile; vY = position.y; vW = position; vWall = 1. - abs(normal.y);
          vec3 tn = abs(normal.y) > .9 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), normal));
          vT = normalMatrix * tn; vB = normalMatrix * cross(normal, tn);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          precision highp sampler2DArray; uniform sampler2DArray tA; uniform sampler2DArray tD; uniform float night, wet, rain, time, shine;
          varying vec3 vAux; varying vec2 vTile; varying vec3 vT; varying vec3 vB; varying float vY; varying float vWall; varying vec3 vW;
          float h1(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.23, 37.71))) * 43758.545); }
          float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(vec3(i, 3.)), h1(vec3(i + vec2(1., 0.), 3.)), f.x), mix(h1(vec3(i + vec2(0., 1.), 3.)), h1(vec3(i + vec2(1., 1.), 3.)), f.x), f.y); }
          // Кольца от капель на лужах.
          vec2 rings(vec2 p){ vec2 c = floor(p), f = fract(p) - .5; float r0 = h1(vec3(c, 1.)), t = fract(time * 1.3 + r0); vec2 o = f - (vec2(h1(vec3(c, 5.)), h1(vec3(c, 9.))) - .5) * .5; float d = length(o); return normalize(o + 1e-4) * sin((d - t * .45) * 60.) * smoothstep(.07, 0., abs(d - t * .45)) * (1. - t); }
          vec3 roomLight;
          // Комната за стеклом: луч взгляда пересекает стены, пол и потолок воображаемой коробки.
          vec3 room(vec2 f, vec3 d, vec3 id, bool shop){
            float dep = shop ? 1.3 : .9; vec3 inv = 1. / max(abs(d), vec3(1e-3)); float tx = (d.x > 0. ? 1. - f.x : f.x) * inv.x, ty = (d.y > 0. ? 1. - f.y : f.y) * inv.y, tz = dep * inv.z, t = min(tz, min(tx, ty));
            vec3 p = vec3(f, 0.) + d * t; float r = h1(id), r2 = h1(id + 7.);
            vec3 wall = mix(vec3(.5, .45, .39), mix(vec3(.46, .52, .56), vec3(.6, .5, .4), r2), r), c;
            if (t == tz) { c = wall * .82; vec2 g = p.xy * (shop ? vec2(7., 6.) : vec2(3., 3.)); float k = h1(vec3(floor(g), r * 9.)); if (shop ? (p.y < .72 && k > .25) : (p.y < .55 && k > .5)) c = mix(vec3(.26, .19, .13), vec3(.24, .36, .5), h1(vec3(floor(g), 4.))) * (.7 + .5 * k); else if (!shop && k > .82) c *= .55; }
            else if (t == ty) c = d.y > 0. ? vec3(.78) + step(.38, p.x) * step(p.x, .62) * step(.25, p.z / dep) * step(p.z / dep, .75) * roomLight * 3. : mix(vec3(.3, .22, .15), vec3(.34), step(.5, r2));
            else c = wall * (.68 + .1 * step(.5, fract(p.z * 3.)));
            return c * (1. - .35 * p.z / dep);
          }`)
        .replace('#include <map_fragment>', `float layer = floor(vAux.x + .5); float seed = floor(vAux.z * 512. + .5); vec3 at = vec3(vTile, layer); float puddle = 0., soak = 0.; vec2 ripple = vec2(0.); vec3 inside = vec3(0.);
          vec4 ta = texture(tA, at); vec4 td = texture(tD, at);
          bool wildland = layer == 15. || layer == 2.; float dry = 0.;
          if (wildland) {
            // Трава и степь: два рисунка разного размера под углом и пятна сухой травы вместо клетчатого повтора.
            vec4 t2 = texture(tA, vec3(mat2(.8, -.6, .6, .8) * vTile * .43 + .3, layer)); float k = smoothstep(.35, .65, n2(vW.xz * .07)); ta = mix(ta, t2, k);
            dry = n2(vW.xz * .018 + 7.) * .55 + n2(vW.xz * .06) * .3 + n2(vW.xz * .23) * .15; float lum = dot(ta.rgb, vec3(.33)), mean = dot(mix(textureLod(tA, at, 6.).rgb, textureLod(tA, vec3(mat2(.8, -.6, .6, .8) * vTile * .43 + .3, layer), 6.).rgb, k), vec3(.33)); lum *= mix(1., .3 / max(.05, mean), .85);
            vec3 green = vec3(.62, .86, .36), straw = vec3(1.28, 1.06, .62); ta.rgb = mix(ta.rgb, lum * mix(green, straw, smoothstep(.36, .62, dry)) * 1.05, layer == 15. ? .8 : .35);
          }
          bool facade = layer > 8.5 && layer < 14.5;
          // Крупные пятна разбивают повтор плитки на земле.
          float macro = wildland || facade || layer > 15.5 ? 1. : .84 + .34 * texture(tA, vec3(vTile * .137, 15.)).g / .45 * .5;
          diffuseColor.rgb *= ta.rgb * macro * vAux.y * mix(1., mix(.62, 1., smoothstep(0., 2.2, vY)), vWall);
          // Соседние дома одного проекта покрашены чуть по-разному.
          if (facade && layer != 11.) { float r1 = h1(vec3(seed, 3., 1.)), r2 = h1(vec3(seed, 9., 2.)); diffuseColor.rgb *= mix(vec3(1.), mix(mix(vec3(1.04, .97, .86), vec3(.86, .93, 1.), r1), vec3(1., .86, .74), step(.72, r2)), .85) * (.86 + .2 * r2); }
          // Дождь: всё темнеет, в низинах стоят лужи.
          soak = wet * mix(1., .35, vWall);
          if (wet > .01 && vWall < .5 && layer != 17.) {
            float low = n2(vW.xz * .22) * .62 + n2(vW.xz * .9 + 40.) * .3 + (1. - ta.g) * .1;
            puddle = smoothstep(.62 - wet * .12, .7, low) * wet * (layer == 2. || layer == 15. ? .25 : 1.);
            ripple = (rings(vW.xz * 2.3) + rings(vW.xz * 1.7 + 13.)) * rain * smoothstep(45., 8., length(vViewPosition));
          }
          diffuseColor.rgb *= 1. - soak * .38 - puddle * .2;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(max(.05, ta.a), max(.05, ta.a * .5), soak), .035, puddle);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(td.b, 0., puddle);')
        .replace('#include <normal_fragment_maps>', q.pbr ? 'vec2 nn = mix(td.xy * 2. - 1., ripple * .35, puddle); normal = normalize(normal * sqrt(max(.05, 1. - dot(nn, nn))) + normalize(vT) * nn.x + normalize(vB) * nn.y);' : '')
        .replace('#include <emissivemap_fragment>', `float lit = layer == 17. ? .25 + night * 2.6 : layer == 13. ? .06 + night * .9 : 0.;
          if (facade && layer != 13.) { vec2 k = layer == 11. ? vec2(4., 4.) : layer == 14. ? vec2(4., 3.) : vec2(4., 4.); float r = h1(vec3(floor(vTile * k), seed)); lit = step(.66, r) * step(0., vAux.z) * night * (.45 + r * .6); }
          ${q.pbr ? `if (facade && td.a > .7) {
            // Стекло: видно комнату, а поверх неё отражение улицы.
            bool shop = layer == 13.; vec2 k = layer == 11. ? vec2(8., 4.) : shop ? vec2(4., 1.) : layer == 14. ? vec2(4., 3.) : vec2(4., 4.);
            vec3 V = normalize(vViewPosition), N0 = normalize(cross(vT, vB)), d = vec3(-dot(V, normalize(vT)), -dot(V, normalize(vB)), max(.05, dot(V, N0))); d.xy *= layer == 11. ? vec2(1.2, .8) : vec2(.8, .9);
            vec2 cell = vTile * k; float dist = length(vViewPosition), on = shop ? 1. : lit > 0. ? 1. : 0.; roomLight = vec3(1., .82, .58) * max(on * night, shop ? .5 : 0.);
            inside = room(fract(cell), normalize(d), vec3(floor(cell), seed + layer), shop) * mix(1., .5, smoothstep(60., 160., dist));
            float fres = pow(1. - max(0., dot(V, N0)), 3.);
            inside *= (vec3(.1) * (1. - night) + roomLight * (shop ? .55 : .8)) * (1. - fres) * step(0., vAux.z + (shop ? 2. : 0.));
            totalEmissiveRadiance += inside; lit *= .12;
          }` : ''}
          totalEmissiveRadiance += (layer == 17. ? ta.rgb : mix(vec3(1., .72, .4), vec3(.86, .92, 1.), step(.8, fract(lit * 7.3 + seed * .37))) * (.35 + ta.rgb)) * td.a * lit;`);
    };
    m.customProgramCacheKey = () => `city-${q.pbr}`;
    return m;
  };
  const material = make(false), decal = make(true);
  return { material, decal, dispose: () => { tA.dispose(); tD.dispose(); material.dispose(); decal.dispose(); } };
}
