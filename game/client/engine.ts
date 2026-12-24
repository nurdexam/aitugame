import * as THREE from 'three';
import { CARS, WEAPON_IDS, WEAPONS } from '../city/data';
import { City, KERB, LAKE, toWay, type Poi } from '../city/map';
import { hasGun } from '../city/profile';
import type { Sex } from '../city/orgs';
import { DOORS, inRoom } from '../city/rooms';
import { CUT, inRealm, SPELL_IDS, SPELLS, type SpellId } from '../city/realm';
import { ROLE_NAME, TICK_MS, type Buy, type CarInfo, type ClientMsg, type Fx, type PersonInfo, type ServerMsg } from '../city/protocol';
import { Garage, seatAt, type CarView } from './cars';
import { CityMesh } from './cityMesh';
import { auth } from './cloud';
import { Clutter } from './clutter';
import { Grass, Rain, Skids } from './nature';
import { Physics, type Vehicle } from './physics';
import { Mirror, Post } from './post';
import { weather, type Weather } from './weather';
import { drawArena, drawRoom, drawMini, paintMap, route, type Blip } from './minimap';
import { Net } from './net';
import { Crowd, Person } from './people';
import { PRESETS, type Preset, type Quality } from './quality';
import { clock, hours, Sky } from './sky';
import { Interior } from './room';
import { Realm } from './realm';
import { Sound } from './sound';
import { game } from './store';
import { loadSurfaces, shared, type Surfaces } from './surfaces';

const SAVE = 'anon-skies:city', DELAY = 170;
const WALK = 1.9, JOG = 4.6, SPRINT = 7.2, JUMP = 5.2, G = 15;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const { damp, clamp, lerp } = THREE.MathUtils;

interface Shot { t: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number }
/** Чужое движение показываем с небольшой задержкой и плавно между снимками. */
class Track {
  private s: Shot[] = [];
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; roll = 0; speed = 0;
  push(t: number, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0) {
    const l = this.s[this.s.length - 1];
    // Пока объект стоял, снимков не было: добавляем точку перед началом движения.
    if (l && t - l.t > 160) this.s.push({ ...l, t: t - 100 });
    if (l && Math.hypot(l.x - x, l.z - z) > 25) this.s = [];
    this.s.push({ t, x, y, z, yaw, pitch, roll });
    if (this.s.length > 8) this.s.shift();
    if (this.s.length === 1) Object.assign(this, { x, y, z, yaw, pitch, roll });
  }
  at(t: number, dt: number) {
    const s = this.s, px = this.x, pz = this.z;
    if (!s.length) return;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > t) i--;
    const b = s[i], a = s[Math.max(0, i - 1)], k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1.25) : 1;
    this.x = lerp(a.x, b.x, k); this.y = lerp(a.y, b.y, k); this.z = lerp(a.z, b.z, k); this.yaw = a.yaw + wrap(b.yaw - a.yaw) * Math.min(1, k); this.pitch = a.pitch + wrap(b.pitch - a.pitch) * Math.min(1, k); this.roll = a.roll + wrap(b.roll - a.roll) * Math.min(1, k);
    this.speed = damp(this.speed, Math.min(80, Math.hypot(this.x - px, this.z - pz) / Math.max(dt, 1e-3)), 12, dt);
  }
}
interface Human { info: PersonInfo; track: Track; body: Person; label?: HTMLDivElement; emote: number; step: number }
interface Auto { info: CarInfo; track: Track; view: CarView; body?: Vehicle; /** сила удара, о которой ещё не знает сервер */ force: number; shoved: number; /** до этого времени верим физике, а не серверу */ free?: number }

export class Engine {
  readonly city = new City();
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(62, 1, 0.18, 2800);
  private preset: Preset; private sky: Sky; private garage: Garage; private crowd: Crowd; private mesh?: CityMesh; private surfaces?: Surfaces;
  private sound = new Sound(); private net?: Net; private uid = '';
  private people = new Map<number, Human>(); private cars = new Map<number, Auto>();
  private me = 0; private hero: Person; private name = ''; private skin = 0;
  private pos = { x: 0, y: KERB, z: 0 }; private vel = { x: 0, y: 0, z: 0 }; private yaw = 0; private ground = true; private speed = 0; private aim = false; private emote: [string, number] = ['', 0];
  private wheel?: Vehicle; private phys?: Physics; private clutter?: Clutter; private post?: Post; private mirror?: Mirror; private grass: Grass; private rain: Rain; private skids = new Skids(); private sky3?: Weather; private spot?: THREE.SpotLight; private bulbs: THREE.PointLight[] = []; private blows = new Map<number, { x: number; y: number; z: number; t: number }>(); private fell = new Set<number>(); private flipAt = 0; private car = 0; private seat = 0; private entering = 0;
  private camYaw = 0; private camPitch = 0.12; private camDist = 3.6; private idle = 9; private shake = 0; private camAt = new THREE.Vector3(0, 1.6, 0);
  private keys = new Set<string>(); private firing = false; private right = false; private nextAttack = 0; private sent = 0; private bumped = new Map<number, number>();
  private offset = 0; private raf = 0; private last = performance.now(); private frames = 0; private fpsAt = 0; private slow = 0; private scale = 1; private abort = new AbortController(); private observer: ResizeObserver; private size = { w: 1, h: 1 };
  private tracers: { line: THREE.Mesh; life: number }[] = []; private puffs: { m: THREE.Sprite; life: number; vy: number; grow: number }[] = []; private sparkMap: THREE.Texture;
  private beacon: THREE.Group; private rings: THREE.InstancedMesh;
  private base: HTMLCanvasElement; private mini?: HTMLCanvasElement; private path: { x: number; z: number }[] = []; private pathAt = 0; private hudAt = 0; private stepAt = 0; private miniZoom = 1.3;
  private kick = { x: 0, z: 0 }; private stun = 0; private combo = { n: 0, at: -9999 }; private realm?: Realm; private away = false; private hidden: THREE.Object3D[] = []; private indoor?: Interior;
  private dead = false; private tmp = new THREE.Vector3();
  /** Остановка цикла для тестов. */
  freeze = false; hour: number | null = null; storm: Weather | null = null;

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLDivElement, quality: Quality, onReady: () => void, onError: (e: unknown) => void) {
    this.preset = PRESETS[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.preset.post, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = !!this.preset.shadow; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scale = Math.min(devicePixelRatio, this.preset.ratio); this.renderer.setPixelRatio(this.scale);
    this.sky = new Sky(this.scene, this.renderer, this.preset);
    this.garage = new Garage(this.preset); this.scene.add(this.garage.root);
    if (this.preset.post) this.post = new Post(this.renderer, this.preset);
    this.grass = new Grass(this.city, this.preset); if (this.grass.mesh) this.scene.add(this.grass.mesh);
    this.rain = new Rain(this.preset); this.scene.add(this.rain.root, this.skids.mesh);
    if (this.preset.lamps) {
      // Свои фары светят по-настоящему, рядом горят ближайшие фонари. Число источников постоянно, чтобы не пересобирать шейдеры.
      this.spot = new THREE.SpotLight('#fff1d6', 0, 70, 0.52, 0.55, 1.6); this.scene.add(this.spot, this.spot.target);
      for (let i = 0; i < this.preset.lamps; i++) { const l = new THREE.PointLight('#ffcb8a', 0, 26, 1.7); this.bulbs.push(l); this.scene.add(l); }
    }
    this.crowd = new Crowd(this.preset);
    this.hero = new Person(this.crowd, 0); this.scene.add(this.hero.root);
    this.base = paintMap(this.city);
    const spawn = this.city.poiById('spawn'); this.pos.x = spawn.x; this.pos.z = spawn.z + 3;

    // Метка цели: столб света и кольцо на земле.
    const glow = (o: number) => new THREE.MeshBasicMaterial({ color: '#ffc928', transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    this.beacon = new THREE.Group(); this.beacon.add(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.6, 32, 1, true).translate(0, 0.8, 0), glow(0.4)), new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 70, 8, 1, true).translate(0, 35, 0), glow(0.45))); this.beacon.visible = false; this.scene.add(this.beacon);
    this.rings = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.1, 0.5, 28, 1, true).translate(0, 0.25, 0), new THREE.MeshBasicMaterial({ color: '#58c4ff', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), this.city.pois.length);
    const m = new THREE.Matrix4(); this.city.pois.forEach((p, i) => this.rings.setMatrixAt(i, p.kind === 'spawn' ? m.makeScale(0, 0, 0) : m.makeTranslation(p.x, this.city.ground(p.x, p.z) + 0.02, p.z))); this.rings.frustumCulled = false; this.scene.add(this.rings);
    const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 64; const r = x.createRadialGradient(32, 32, 1, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); this.sparkMap = new THREE.CanvasTexture(c);

    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas.parentElement!); this.resize();
    this.listen();
    Promise.all([loadSurfaces(this.preset), document.fonts?.load('700 40px "Rubik Variable"', 'Астана').catch(() => []), this.crowd.load(0), Physics.load(this.city), this.garage.ready]).then(([s, , , phys]) => {
      if (this.dead) { phys.dispose(); return s.dispose(); }
      this.phys = phys;
      this.surfaces = s; this.mesh = new CityMesh(this.city, s, this.preset); this.scene.add(this.mesh.root); this.clutter = new Clutter(phys, this.mesh); this.scene.add(this.clutter.root);
      onReady();
    }).catch(onError);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- меню ----------
  preview(skin: number) { if (skin === this.skin && this.hero.skin === skin) return; this.skin = skin; this.dress(skin); }
  private dress(skin: number) { if (this.hero.skin === skin) return; this.hero.dispose(); this.hero = new Person(this.crowd, skin); this.scene.add(this.hero.root); }

  /** sex и skin нужны только новичку: у остальных сервер берёт их из сохранения. */
  start(name: string, skin: number, uid = '', sex?: Sex) {
    if (this.net) return;
    this.uid = uid; this.name = name; this.skin = skin;
    this.sound.unlock(); this.lock();
    const key = SAVE + (uid && `:${uid}`);
    this.net = new Net(async () => {
      let profile: unknown = null;
      try { profile = JSON.parse(localStorage.getItem(key) ?? (uid ? localStorage.getItem(SAVE) : null) ?? localStorage.getItem('anon-skies:profile') ?? 'null'); } catch { /* испорченная запись: начинаем заново */ }
      return { name, skin: this.skin, sex, profile, token: uid ? await auth.token() : undefined };
    }, (m) => this.receive(m), (online) => game.set({ online }));
    game.set({ phase: 'play' });
    this.camYaw = Math.PI;
  }

  // ---------- сеть ----------
  private receive(m: ServerMsg) {
    switch (m.t) {
      case 'welcome': this.me = m.id; this.offset = m.now - performance.now(); this.clear(); game.set({ myId: m.id }); return;
      case 'full': return game.set({ full: true });
      case 'moved': return game.set({ moved: true });
      case 'me': {
        const was = game.get().me;
        if (m.me.profile.cash > was.profile.cash && this.me) this.sound.good();
        if (m.me.hp < was.hp - 1) { game.set({ hurt: game.get().hurt + 1 }); this.shake = Math.max(this.shake, 0.12); }
        if (m.me.down && !was.down) { game.set({ panel: '' }); this.sound.bad(); }
        game.set({ me: m.me }); this.dress(m.me.look); this.skin = m.me.profile.skin;
        try { localStorage.setItem(SAVE + (this.uid && `:${this.uid}`), JSON.stringify(m.me.profile)); } catch { /* приватный режим */ }
        return;
      }
      case 'task': if (m.task && (m.task.step !== game.get().task?.step || m.task.text !== game.get().task?.text)) this.sound.mark(); this.pathAt = 0; return game.set({ task: m.task });
      case 'tp': if (inRoom(m.x) !== inRoom(this.pos.x)) { this.camYaw = this.yaw = m.yaw; this.camPitch = 0.1; this.idle = 0; this.sound.door(); this.net && game.set({ panel: '' }); } if (inRealm(m.x)) { this.camYaw = this.yaw = m.yaw; this.idle = 0; if (!inRealm(this.pos.x)) { this.sound.warp(); game.set({ waits: {}, panel: '' }); } } this.pos.x = m.x; this.pos.z = m.z; this.pos.y = this.city.ground(m.x, m.z); this.vel = { x: 0, y: 0, z: 0 }; if (this.wheel) { this.wheel.body.setTranslation({ x: m.x, y: this.pos.y + 0.1, z: m.z }, true); this.wheel.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } return;
      case 'push': if (!this.car) { this.kick.x += clamp(m.vx, -12, 12); this.kick.z += clamp(m.vz, -12, 12); if (m.vy) { this.vel.y = Math.min(6, m.vy); this.ground = false; } return; } if (this.wheel) { const k = this.wheel.b.mass; this.wheel.body.applyImpulse({ x: clamp(m.vx, -30, 30) * k, y: 0, z: clamp(m.vz, -30, 30) * k }, true); this.wheel.body.applyTorqueImpulse({ x: 0, y: (Math.random() - 0.5) * k * 2, z: 0 }, true); this.sound.crash(0.4); this.shake = 0.2; } return;
      case 'toast': return game.toast(m.text, m.good);
      case 'big': { const id = Date.now(); game.set({ big: { ...m, id } }); (m.good ? () => this.sound.good() : () => this.sound.bad())(); setTimeout(() => { if (game.get().big?.id === id) game.set({ big: null }); }, 4500); return; }
      case 'chat': return game.say(m.from, m.text, m.role);
      case 'out': return game.set({ out: m.why });
      case 'rules': return game.set({ rules: m.rules });
      case 'cloud': {
        const was = game.get().cloud;
        if (!m.ok && was !== 'bad') game.toast('Облако не отвечает, прогресс пока только в браузере');
        if (m.ok && (was === '' || was === 'bad')) game.toast('Прогресс сохраняется в облако', true);
        return game.set({ cloud: m.ok ? new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : 'bad' });
      }
      case 'online': return game.set({ online_: m.list });
      case 's': return this.snapshot(m);
    }
  }
  private clear() { for (const id of [...this.people.keys(), ...this.cars.keys()]) this.forget(id); this.stopDriving(); this.car = 0; }
  private stopDriving() { if (this.wheel) this.phys?.remove(this.wheel); this.wheel = undefined; }
  private forget(id: number) { const c = this.cars.get(id); if (c?.body) { this.phys?.autos.delete(id); this.phys?.remove(c.body); } const h = this.people.get(id); if (h) { h.body.dispose(); h.label?.remove(); this.people.delete(id); } this.cars.delete(id); }

  private snapshot(m: Extract<ServerMsg, { t: 's' }>) {
    const o = m.now - performance.now();
    this.offset = o > this.offset ? o : lerp(this.offset, o, 0.02);
    for (const id of m.g ?? []) this.forget(id);
    for (const i of m.i ?? []) {
      if (i.k === 'c') {
        const c = this.cars.get(i.id);
        if (c) { if (i.hp < c.info.hp && i.id !== this.car) this.puff(c.view.x, 1, c.view.z, '#777', 3); c.info = i; }
        else this.cars.set(i.id, { info: i, track: new Track(), view: { id: i.id, kind: i.kind, color: i.color, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, spin: 0, v: 0, brake: false, siren: false, hp: 4, on: false, dent: 0, npc: false }, force: 0, shoved: 0 });
      } else if (i.id === this.me) this.mine(i);
      else {
        let h = this.people.get(i.id);
        if (h && h.body.skin !== i.skin) { this.forget(i.id); h = undefined; }
        if (h) h.info = i;
        else {
          h = { info: i, track: new Track(), body: new Person(this.crowd, i.skin), emote: i.emote[1], step: 0 };
          if (i.player) { h.label = document.createElement('div'); h.label.className = 'label'; this.labels.append(h.label); }
          this.scene.add(h.body.root); this.people.set(i.id, h);
        }
        if (h.label) h.label.textContent = `${i.tag ? `[${i.tag}] ` : ''}${i.role ? `${ROLE_NAME[i.role]} ` : ''}${i.name}${i.stars ? ` ${'★'.repeat(i.stars)}` : ''}`;
      }
    }
    for (const [id, x, y, z, yaw, pitch, roll] of m.p) (this.cars.get(id) ?? this.people.get(id))?.track.push(m.now, x / 100, y / 100, z / 100, yaw / 100, (pitch ?? 0) / 100, (roll ?? 0) / 100);
    for (const f of m.f ?? []) this.effect(f);
  }

  /** Сервер подтвердил, в какой машине я сижу. */
  private mine(i: PersonInfo) {
    if (i.car === this.car && i.seat === this.seat) return;
    const c = this.cars.get(i.car);
    if (i.car && !c) return;
    if (!i.car && this.car) { this.sound.door(); this.stopDriving(); this.idle = 9; }
    this.car = i.car; this.seat = i.seat;
    if (c) {
      this.sound.door(); this.aim = false;
      if (c.body) { this.phys?.autos.delete(c.info.id); this.phys?.remove(c.body); c.body = undefined; }
      this.stopDriving();
      if (!i.seat && this.phys) { this.wheel = this.phys.add(c.info.kind, c.view.x, c.view.y + 0.02, c.view.z, c.view.yaw, true); this.wheel.calm = 0.8; this.phys.car = this.wheel; this.camYaw = c.view.yaw; this.idle = 9; }
    }
  }

  private effect(f: Fx) {
    const near = (x: number, z: number, r: number) => clamp(1 - Math.hypot(x - this.pos.x, z - this.pos.z) / r, 0, 1) ** 1.5;
    if (f.k === 'cast' || f.k === 'end') {
      this.realm?.fx(f); const k = near(f.x, f.z, 60); this.sound.spell(f.s, f.k === 'end', k);
      if (f.k === 'cast' && f.id !== this.me) this.people.get(f.id)?.body.cast();
      if (f.k === 'end' && (f.s === 'meteor' || f.s === 'fire')) this.shake = Math.max(this.shake, near(f.x, f.z, f.s === 'meteor' ? 32 : 12) * (f.s === 'meteor' ? 0.6 : 0.2));
      return;
    }
    if (f.k === 'boom') { this.phys?.blast(f.x, f.z, 9, 11); this.sound.boom(near(f.x, f.z, 160)); this.shake = Math.max(this.shake, near(f.x, f.z, 45) * 0.8); for (let i = 0; i < 16; i++) this.puff(f.x + (Math.random() - 0.5) * 3, 0.8 + Math.random() * 2, f.z + (Math.random() - 0.5) * 3, i < 8 ? '#ff9a3c' : '#2c2a28', 5 + Math.random() * 4, 1.4 + Math.random()); return; }
    const h = this.people.get(f.id), mine = f.id === this.me, at: { x: number; y: number; z: number; yaw?: number } | undefined = mine ? this.pos : h?.track ?? this.cars.get(f.id)?.track;
    if (!at) return;
    const k = near(at.x, at.z, 110);
    if (f.k === 'horn') return this.sound.horn(near(at.x, at.z, 70));
    if (f.k === 'block') {
      this.realm?.clash(at.x + Math.sin(at.yaw ?? this.yaw) * 0.55, at.y + 1.35, at.z + Math.cos(at.yaw ?? this.yaw) * 0.55, true); this.sound.clang(k); if (mine) this.shake = Math.max(this.shake, 0.1);
      if (f.by) { this.bodyOf(f.by)?.recoil(); if (f.by === this.me) { this.stun = performance.now() + (f.parry ? 900 : 380); this.shake = Math.max(this.shake, 0.14); if (f.parry) game.toast('Твой удар отбили'); } else if (mine && f.parry) game.toast('Точный блок!', true); }
      return;
    }
    if (f.k === 'hurt' && f.f !== undefined) {
      this.bodyOf(f.id)?.flinch(f.dx ?? 0, f.dz ?? 0, f.f); if (f.by) this.bodyOf(f.by)?.bite();
      this.blows.set(f.id, { x: (f.dx ?? 0) * (1.6 + f.f), y: 0.5 + f.f * 0.25, z: (f.dz ?? 0) * (1.6 + f.f), t: performance.now() });
      if (mine) { this.shake = Math.max(this.shake, 0.08 + f.f * 0.02); if (this.away && f.f > 2) this.stun = Math.max(this.stun, performance.now() + 220); }
    }
    if (f.k === 'hurt') { if (this.away) this.realm?.clash(at.x, at.y + 1.2, at.z, false); this.sound.hit(near(at.x, at.z, 30)); return; }
    if (f.k === 'swing') { if (!mine && f.w === 'sword') this.sound.swing(); if (!mine) { if (f.w === 'sword') h?.body.slash(f.n ?? 0); else h?.body.swing(); } if (f.hit) { this.sound.hit(near(at.x, at.z, 30)); this.blow(at, 2.6, 2.4); } return; }
    if (!mine) { h?.body.shot(); this.sound.shot(k, f.w === 'smg'); }
    const from = this.tmp.set(at.x, at.y + 1.45, at.z), to = new THREE.Vector3(f.x, f.y, f.z), len = from.distanceTo(to);
    if (len > 3) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 1), new THREE.MeshBasicMaterial({ color: '#ffe3a6', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      const s = Math.min(len - 1, 14); line.position.copy(from).lerp(to, 0.5 + Math.random() * 0.2); line.lookAt(to); line.scale.z = s; this.scene.add(line); this.tracers.push({ line, life: 0.06 });
    }
    if (f.hit === 2) this.blow(at, 3.2, 0, f);
    if (f.hit === 1) this.puff(f.x, f.y, f.z, '#b9ab98', 0.7);
  }
  private bodyOf(id: number): Person | undefined { return id === this.me ? this.hero : this.people.get(id)?.body; }
  /** Запоминает, откуда прилетел удар: если человек упадёт, он упадёт в эту сторону. */
  private blow(from: { x: number; z: number }, power: number, reach: number, at?: { x: number; z: number }) {
    for (const h of [...this.people.values()].map((p) => ({ id: p.info.id, t: p.track })).concat({ id: this.me, t: this.pos as unknown as Track })) {
      const d = at ? Math.hypot(h.t.x - at.x, h.t.z - at.z) : Math.hypot(h.t.x - from.x, h.t.z - from.z);
      if (d > (at ? 0.9 : reach) || (!at && d < 0.05)) continue;
      const dx = h.t.x - from.x, dz = h.t.z - from.z, l = Math.hypot(dx, dz) || 1; this.blows.set(h.id, { x: (dx / l) * power, y: 0.7, z: (dz / l) * power, t: performance.now() });
    }
  }
  /** Падение: толчок берём от удара или от машины, которая сбила. */
  private topple(id: number, body: Person, at: { x: number; z: number }) {
    if (!this.phys || this.fell.has(id)) return;
    this.fell.add(id); let push = { x: 0, y: 0.3, z: 0 }; const b = this.blows.get(id);
    if (b && performance.now() - b.t < 700) push = b;
    const cars = [...[...this.cars.values()].filter((c) => c.info.id !== this.car).map((c) => ({ x: c.view.x, z: c.view.z, vx: Math.sin(c.view.yaw) * c.view.v, vz: Math.cos(c.view.yaw) * c.view.v }))];
    if (this.wheel) { const p = this.wheel.body.translation(), v = this.wheel.body.linvel(); cars.push({ x: p.x, z: p.z, vx: v.x, vz: v.z }); }
    for (const c of cars) { const v = Math.hypot(c.vx, c.vz); if (v > 3 && Math.hypot(c.x - at.x, c.z - at.z) < 5.5) push = { x: c.vx * 0.85, y: 1.2 + Math.min(4, v * 0.17), z: c.vz * 0.85 }; }
    body.tumble(this.phys, push);
  }
  private puff(x: number, y: number, z: number, color: string, grow: number, life = 0.6) {
    if (this.puffs.length > 60) return;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkMap, color, transparent: true, opacity: 0.8, depthWrite: false })); m.position.set(x, y, z); m.scale.setScalar(0.3); this.scene.add(m); this.puffs.push({ m, life, vy: 0.7, grow });
  }

  // ---------- ввод ----------
  lock() { try { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {}); } catch { /* камера крутится с зажатой кнопкой */ } }
  send(m: ClientMsg) { this.net?.send(m); }
  buy(buy: Buy) { this.send({ t: 'buy', buy, poi: game.get().poi }); }
  open(panel: string, poi = '') { this.keys.clear(); this.firing = this.right = false; game.set({ panel, poi }); if (panel) document.exitPointerLock?.(); else this.lock(); }
  playEmote(id: string) { this.send({ t: 'emote', id }); this.emote = [id, this.emote[1] + 1]; }
  setMini(c: HTMLCanvasElement | null) { this.mini = c ?? undefined; }
  /** насколько часы сервера впереди часов браузера, мс */
  get clockOffset() { return this.offset + performance.now() - Date.now(); }
  get map() { return this.base; }
  get here() { return { x: this.pos.x, z: this.pos.z, yaw: this.yaw }; }

  private resize() { const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!; if (!w || !h) return; this.size = { w, h }; this.renderer.setSize(w, h, false); const b = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.post?.size(b.x, b.y); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  private listen() {
    const o = { signal: this.abort.signal }, typing = (e: Event) => e.target instanceof HTMLInputElement;
    addEventListener('keydown', (e) => {
      if (!this.net) return;
      const s = game.get();
      if (e.code === 'Escape' && s.panel) return this.open('');
      if (typing(e)) return;
      if (['Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyF', 'KeyM', 'KeyT'].includes(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Tab') return this.open(s.panel === 'phone' ? '' : 'phone');
      if (e.code === 'KeyM') return this.open(s.panel === 'map' ? '' : 'map');
      if (e.code === 'KeyT' && !s.panel) return this.open('chat');
      if (s.panel) { if (e.code === 'KeyE') this.open(''); return; }
      this.keys.add(e.code);
      if (s.me.down) return;
      if (this.away) { const id = SPELL_IDS.find((q) => e.code === (q === 'blink' ? 'KeyQ' : `Digit${SPELLS[q].key}`)); if (id) return this.conjure(id); }
      if (e.code === 'KeyE') this.interact();
      else if (e.code === 'KeyF') this.door();
      else if (e.code === 'KeyG') { if (s.me.duty) this.send({ t: 'org', do: 'help' }); }
      else if (e.code === 'KeyH') this.send({ t: 'horn' });
      else if (e.code === 'KeyL') this.send({ t: 'siren' });
      else if (e.code === 'KeyR' && this.wheel && performance.now() > this.flipAt) { this.flipAt = performance.now() + 4000; this.wheel.upright(this.city); }
      else if (e.code === 'KeyN') { this.sound.mute(!this.sound.muted); game.set({ muted: this.sound.muted }); }
      else if (e.code === 'KeyC') this.playEmote('wave');
      else if (e.code === 'KeyV') this.playEmote('dance');
      else if (/^Digit[1-4]$/.test(e.code)) this.weapon(Number(e.code[5]) - 1);
      else if (e.code === 'KeyQ') { const l = WEAPON_IDS.filter((w) => hasGun(s.me.profile, w)); this.weapon(WEAPON_IDS.indexOf(l[(l.indexOf(s.weapon as never) + 1) % l.length])); }
    }, o);
    addEventListener('keyup', (e) => this.keys.delete(e.code), o);
    addEventListener('blur', () => { this.keys.clear(); this.firing = this.right = false; }, o);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    document.addEventListener('pointerlockchange', () => { const locked = document.pointerLockElement === this.canvas; if (!locked) { this.keys.clear(); this.firing = this.right = false; } game.set({ locked }); }, o);
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.net) return;
      if (game.get().panel) return this.open('');
      if (document.pointerLockElement !== this.canvas) { this.lock(); if (e.button === 0) return; }
      if (e.button === 0) this.firing = true; else if (e.button === 2) this.right = true;
    }, o);
    addEventListener('mouseup', (e) => { if (e.button === 0) this.firing = false; if (e.button === 2) this.right = false; }, o);
    addEventListener('mousemove', (e) => {
      if (!this.net || document.pointerLockElement !== this.canvas) return;
      // Chrome изредка присылает гигантский скачок при захвате мыши.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      const k = this.aim ? 0.0013 : 0.0023;
      this.camYaw = wrap(this.camYaw - e.movementX * k); this.camPitch = clamp(this.camPitch + e.movementY * k, -0.75, 1.2); this.idle = 0;
    }, o);
    this.canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.camDist = clamp(this.camDist + Math.sign(e.deltaY) * 0.5, 2.2, 7); }, { ...o, passive: false });
  }
  private weapon(i: number) { const w = WEAPON_IDS[i]; if (!w || !hasGun(game.get().me.profile, w)) return; game.set({ weapon: w }); this.send({ t: 'gun', id: w }); }

  private nearCar(): Auto | undefined {
    let best: Auto | undefined, far = 3;
    for (const c of this.cars.values()) { const d = Math.hypot(c.view.x - this.pos.x, c.view.z - this.pos.z) - CARS[c.info.kind].len * 0.42; if (d < far && c.info.hp > 0 && Math.abs(this.pos.y - c.view.y) < 1.5) { far = d; best = c; } }
    return best;
  }
  private nearPoi(): Poi | undefined { let best: Poi | undefined, far = this.car ? 7 : 3; for (const p of this.city.pois) { const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < far && p.kind !== 'spawn') { far = d; best = p; } } return best; }
  private door() {
    if (this.car) {
      const w = this.wheel, c = this.cars.get(this.car), v = w ? Math.abs(w.forward) : 0;
      if (v > 9 || !c) return game.toast('Сначала притормози');
      // Выходим через свободную дверь.
      const len = CARS[c.info.kind].wid / 2 + 0.75; let spot = { x: c.view.x, z: c.view.z };
      for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) { const k = a === Math.PI ? CARS[c.info.kind].len / 2 + 0.7 : len, p = { x: c.view.x + Math.sin(c.view.yaw + a) * k, z: c.view.z + Math.cos(c.view.yaw + a) * k }, q = { ...p }; if (!this.city.collide(q, c.view.y + 0.1, 0.36).hit) { spot = p; break; } }
      Object.assign(this.pos, spot, { y: this.city.ground(spot.x, spot.z) }); this.vel = { x: 0, y: 0, z: 0 }; this.yaw = c.view.yaw;
      return this.send({ t: 'exit', ...spot });
    }
    const c = this.nearCar();
    if (c && performance.now() > this.entering) { this.entering = performance.now() + 500; this.send({ t: 'enter', id: c.info.id }); }
  }
  /** Заклинание летит туда, куда смотрит прицел. Перезарядку показываем сразу, сервер её перепроверит. */
  private conjure(id: SpellId) {
    const s = game.get(), q = SPELLS[id], now = performance.now(); if (s.me.down || now < (s.waits[id] ?? 0) || (now < this.stun && id !== 'blink')) return;
    if ((s.me.realm?.mana ?? 0) < q.mana) { this.sound.bad(); return game.toast('Не хватает маны'); }
    if (id === 'heal' && s.me.hp >= 100) return game.toast('Здоровье полное');
    const a = this.aimDir(), k = this.keys, f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0), r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0); if (id === 'blink') a.yaw = this.camYaw + (f || r ? Math.atan2(-r, f) : 0);
    this.yaw = a.yaw; if (id !== 'blink') this.nextAttack = Math.max(this.nextAttack, now + 260);
    this.hero.cast(); game.set({ waits: { ...s.waits, [id]: now + q.wait } }); this.send({ t: 'cast', id, ...a });
  }
  /** Переход между городом и ареной: лишнее прячем, небо и отражения меняем. */
  private travel() {
    const now = inRealm(this.pos.x), room = inRoom(this.pos.x) ? this.city.rooms.find((r) => Math.abs(r.z - this.pos.z) < 30) : undefined;
    if (room !== this.indoor?.room) {
      const was = !!this.indoor; this.indoor?.dispose(); this.indoor = undefined;
      if (room) { this.indoor = new Interior(room, this.crowd, this.preset); this.scene.add(this.indoor.root); if (!was) this.hidden = this.outdoors(); } else if (was) { this.hidden.forEach((o) => { o.visible = true; }); this.hidden = []; this.sky.refresh(); this.mirror?.refresh(); }
    }
    if (now === this.away) return; this.away = now;
    if (now) {
      if (!this.realm) { this.realm = new Realm(this.renderer, this.preset); this.scene.add(this.realm.root); }
      this.hidden = this.outdoors(); game.set({ weapon: 'sword' });
    } else { this.hidden.forEach((o) => { o.visible = true; }); this.hidden = []; if (this.realm) this.realm.root.visible = false; this.sky.refresh(); this.mirror?.refresh(); game.set({ weapon: 'fist', waits: {} }); }
  }
  private outdoors() { const all: (THREE.Object3D | undefined)[] = [this.mesh?.root, this.garage.root, this.grass.mesh, this.rain.root, this.skids.mesh, this.sky.dome, this.clutter?.root]; return all.filter((o): o is THREE.Object3D => !!o); }
  /** Свет помещения: ровный, как от потолочных ламп, и мягкая тень сверху. */
  private inside(dt: number) {
    for (const o of this.hidden) o.visible = false;
    const s = this.sky; this.indoor!.update(dt, this.pos); shared.night.value = 0; s.dir.set(0.22, 1, 0.3).normalize(); s.sun.position.copy(s.sun.target.position).addScaledVector(s.dir, 200); s.sun.color.set('#fff0dc'); s.sun.intensity = 1.1; s.hemi.color.set('#fff6ea'); s.hemi.groundColor.set('#8a8078'); s.hemi.intensity = this.preset.pbr ? 0.75 : 2.1; this.scene.environmentIntensity = 0.35; this.renderer.toneMappingExposure = 1; this.sound.rain(0);
  }
  private interact() { const p = this.nearPoi(); if (p && (p.kind === 'exit' || Object.hasOwn(DOORS, p.id))) return this.send({ t: 'door', id: p.id }); if (p?.kind === 'portal') return this.send({ t: 'portal' }); if (p) this.open('shop', p.id); }

  /** Куда смотрит прицел: точка в мире, а потом направление от плеча игрока. */
  private aimDir(): { yaw: number; pitch: number } {
    const c = this.camera.position, d = this.camera.getWorldDirection(new THREE.Vector3()), R = 90;
    let t = this.city.ray(c.x, c.y, c.z, c.x + d.x * R, c.y + d.y * R, c.z + d.z * R) * R;
    const test = (x: number, y: number, z: number, r: number, h: number) => { const f = d.x * d.x + d.z * d.z, k = ((x - c.x) * d.x + (z - c.z) * d.z) / Math.max(0.01, f); if (k > 1.5 && k < t && Math.hypot(c.x + d.x * k - x, c.z + d.z * k - z) < r) { const v = c.y + d.y * k - y; if (v > -0.1 && v < h) t = k; } };
    for (const h of this.people.values()) if (h.info.mood !== 'ko' && !h.info.car) test(h.track.x, h.track.y, h.track.z, 0.45, 1.9);
    for (const a of this.cars.values()) test(a.view.x, a.view.y, a.view.z, 1.5, 1.6);
    const p = { x: c.x + d.x * t, y: c.y + d.y * t, z: c.z + d.z * t }, dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    if (Math.hypot(dx, dz) < 1.2) return { yaw: this.camYaw, pitch: -this.camPitch };
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(p.y - this.pos.y - 1.5, Math.hypot(dx, dz)) };
  }
  private attack(now: number) {
    const s = game.get(), id = s.weapon as keyof typeof WEAPONS, w = WEAPONS[id];
    if (now < this.nextAttack || this.car || s.me.down || now < this.stun) return;
    this.nextAttack = now + w.rate;
    const a = this.aimDir();
    if (w.ammo) {
      if (!(s.me.profile.guns[id] ?? 0)) { this.firing = false; this.sound.step(); return game.toast('Нет патронов'); }
      this.hero.shot(); this.sound.shot(1, id === 'smg'); this.camPitch -= id === 'smg' ? 0.006 : 0.014; this.shake = Math.max(this.shake, 0.025); this.yaw = a.yaw;
      if (id === 'pistol') this.firing = false;
    } else if (id === 'sword') {
      // Удары чередуются: справа, слева, сверху. С каждым боец подаётся вперёд.
      const n = now - this.combo.at < 1500 ? (this.combo.n + 1) % 3 : 0, lunge = n === 2 ? 2.6 : 1.7; this.combo = { n, at: now }; this.yaw = this.camYaw; this.hero.slash(n); setTimeout(() => this.sound.swing(), CUT.wind * 0.8);
      this.kick.x += Math.sin(this.yaw) * lunge; this.kick.z += Math.cos(this.yaw) * lunge; return this.send({ t: 'atk', yaw: this.camYaw, pitch: 0, n });
    } else { this.hero.swing(); this.sound.swing(); this.yaw = this.camYaw; a.yaw = this.camYaw; }
    this.send({ t: 'atk', ...a });
  }

  // ---------- кадр ----------
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.freeze) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frame(now, dt);
    this.frames++;
    if (now - this.fpsAt > 1000) {
      const fps = Math.round((this.frames * 1000) / (now - this.fpsAt)); this.frames = 0; this.fpsAt = now; game.set({ fps });
      // Если компьютер не тянет, понемногу снижаем разрешение.
      this.slow = fps < 28 && !document.hidden ? this.slow + 1 : 0;
      if (this.slow > 3 && this.scale > 0.6) { this.slow = 0; this.scale = Math.max(0.6, this.scale * 0.85); this.renderer.setPixelRatio(this.scale); this.resize(); }
    }
  };

  frame(now: number, dt: number) {
    const server = now + this.offset, play = !!this.net, s = game.get(), busy = !!s.panel || !!s.me.down;
    if (play && this.me) {
      if (this.car) this.ride(dt, busy); else this.walk(dt, busy, now);
      if (this.phys) {
        this.meet(now);
        this.phys.step(dt, { ...this.pos, foot: !this.car }, (v, force, other) => { if (v === this.wheel) { if (force > 1.2) this.crash(force * (other ? 1 : 1.25), now); } else if (v.loose) { const a = [...this.cars.values()].find((c) => c.body === v); if (a) a.force = Math.max(a.force, force); } });
      }
      this.report(now);
    }
    this.follow3(dt, now);
    this.others(server - DELAY, dt);
    const h = this.hero, inside = this.car ? this.cars.get(this.car) : undefined, ko = !!s.me.down && !s.me.busted;
    if (inside) this.sit(h, inside, this.seat); else { h.root.rotation.set(0, this.yaw, 0); h.root.position.set(this.pos.x, this.pos.y, this.pos.z); }
    h.root.visible = !inside || this.preset.pbr;
    if (ko && !inside) this.topple(this.me, h, this.pos); else if (!ko) this.fell.delete(this.me);
    const dir = this.aim || this.nextAttack > now - 900 ? { yaw: this.camYaw, pitch: -this.camPitch } : { yaw: this.yaw, pitch: 0 };
    if (this.speed > 0.5) this.emote[0] = '';
    h.update({ speed: this.speed, air: !this.ground && !inside, mood: ko ? 'ko' : inside ? 'sit' : this.aim ? (this.away ? 'block' : 'aim') : 'walk', w: play && !inside ? (s.weapon as never) : 'fist', yaw: dir.yaw, pitch: dir.pitch, emote: this.emote[0], dt, far: 2 });
    this.travel(); this.look(dt, play);
    const hour = this.hour ?? (play ? hours(server) : 15.2);
    const w = (this.sky3 = this.away || this.indoor ? { rain: 0, cloud: 0, wet: 0 } : this.storm ?? (play ? weather(server) : { rain: 0, cloud: 0.15, wet: 0 })); shared.wet.value = w.wet; shared.rain.value = w.rain; shared.time.value = (now / 1000) % 3600; if (this.phys) this.phys.wet = w.wet;
    this.rain.root.visible = w.rain > 0.01; this.sound.rain(play ? w.rain : 0); if (this.post) this.post.drops = damp(this.post.drops, w.rain > 0.2 ? w.rain * (this.car ? 1 : 0.55) : 0, 1, dt);
    this.sky.update(hour, dt, this.tmp.set(this.pos.x, Math.max(0, this.pos.y), this.pos.z), w);
    if (this.indoor) this.inside(dt); else if (this.away) this.night(dt); else this.mesh?.update(dt, this.camera.position, play ? server : Date.now());
    this.grass.update(this.camera.position); this.clutter?.update(); this.lights(dt);
    this.camera.updateMatrixWorld();
    this.garage.draw([...this.cars.values()].map((c) => c.view), this.camera, now);
    this.effects(dt, now);
    if (play && now > this.hudAt) { this.hudAt = now + 100; this.hud(hour); }
    if (this.preset.mirror && this.mesh && !this.away && !this.indoor) {
      const first = !this.mirror; this.mirror ??= new Mirror(this.renderer, this.scene); this.sky.external = true;
      this.mirror.update(dt, this.tmp.set(this.pos.x, this.pos.y + (this.car ? 2.6 : 2.2), this.pos.z), [this.hero.root, this.rain.root, this.beacon, this.rings, this.garage.root, ...(this.grass.mesh ? [this.grass.mesh] : [])], first);
    }
    if (this.post) { const c = this.car ? this.cars.get(this.car) : undefined; Object.assign(this.post.world, { wet: w.wet, rain: w.rain, cloud: w.cloud, night: shared.night.value, speed: c ? Math.abs(c.view.v) : 0 }); if (this.away || this.indoor) this.post.world.cloud = 1; this.post.world.sun.copy(this.sky.dir); }
    if (this.post) this.post.render(this.scene, this.camera, now / 1000); else this.renderer.render(this.scene, this.camera);
  }

  /** Свет арены: холодная луна сверху, сиреневая дымка. */
  private night(dt: number) {
    for (const o of this.hidden) o.visible = false;
    const s = this.sky; this.realm!.root.visible = true; this.realm!.update(dt); this.scene.environment = this.realm!.env; this.scene.environmentIntensity = 0.9; shared.night.value = 0.4;
    s.dir.set(-0.45, 0.62, -0.6).normalize(); s.sun.position.copy(s.sun.target.position).addScaledVector(s.dir, 200); s.sun.color.set('#c9c4ff'); s.sun.intensity = 2.1; s.hemi.color.set('#8a7ae0'); s.hemi.groundColor.set('#3a2450'); s.hemi.intensity = this.preset.pbr ? 0.5 : 1.6; s.fog.color.set('#2a1840'); s.fog.near = 60; s.fog.far = 420; this.renderer.toneMappingExposure = 1.15;
  }

  /** Человек на сиденье: повторяет наклоны машины. */
  private sit(b: Person, c: Auto, seat: number) {
    const v = c.view, p = seatAt(v.kind, seat), o = b.root; o.rotation.set(v.pitch, v.yaw, v.roll, 'YXZ'); o.position.set(p.x, p.y, p.z).applyEuler(o.rotation); o.position.x += v.x; o.position.y += v.y; o.position.z += v.z;
  }

  /** Фары своей машины и ближайшие фонари. */
  private lights(dt: number) {
    if (!this.spot) return;
    const night = Math.max(shared.night.value, (this.sky3?.cloud ?? 0) * 0.25), c = this.car ? this.cars.get(this.car) : undefined, s = this.spot;
    if (c) { const v = c.view, L = CARS[v.kind].len / 2 - 0.1, x = Math.sin(v.yaw), z = Math.cos(v.yaw), low = Math.sin(v.pitch); s.position.set(v.x + x * L, v.y + 0.8, v.z + z * L); s.target.position.set(v.x + x * (L + 14), v.y - 0.5 - low * 14, v.z + z * (L + 14)); s.intensity = c.info.hp ? night * 260 : 0; } else s.intensity = 0;
    this.lampAt -= dt;
    if (this.lampAt <= 0) {
      this.lampAt = 0.3; const f = this.tmp.set(this.pos.x + Math.sin(this.camYaw) * 9, 0, this.pos.z + Math.cos(this.camYaw) * 9);
      this.near4 = this.city.lamps.map((l, i) => ({ l, i, d: (l.x - f.x) ** 2 + (l.z - f.z) ** 2 })).filter((q) => !this.mesh?.dark.has(`pole${q.i}`)).sort((a, b) => a.d - b.d).slice(0, this.bulbs.length);
    }
    this.bulbs.forEach((b, i) => { const q = this.near4[i]; if (!q) { b.intensity = 0; return; } b.position.set(q.l.x + Math.sin(q.l.yaw) * 1.9, 6.7, q.l.z + Math.cos(q.l.yaw) * 1.9); b.intensity = night * 62 * clamp(1.6 - Math.sqrt(q.d) / 34, 0, 1); });
  }
  private lampAt = 0; private near4: { l: { x: number; z: number; yaw: number }; i: number; d: number }[] = [];

  /** Рядом с игроком каждая машина получает твёрдое тело. */
  private follow3(dt: number, now: number) {
    const P = this.phys; if (!P) return;
    for (const c of this.cars.values()) {
      const v = c.view, id = c.info.id, d = Math.hypot(v.x - this.pos.x, v.z - this.pos.z);
      if (id === this.car) continue;
      if (!c.body && d < 45) { c.body = P.add(v.kind, v.x, v.y, v.z, v.yaw); P.autos.set(id, c.body); } else if (c.body && d > 60 && !c.body.loose) { P.autos.delete(id); P.remove(c.body); c.body = undefined; }
      const b = c.body; if (!b) continue;
      if (b.loose) {
        const p = b.pose(); Object.assign(v, p, { v: b.forward, lifts: b.tyres.map((t) => t.lift), spins: b.tyres.map((t) => t.spin), brake: true });
        b.tyres.forEach((t, i) => this.skids.mark(id * 4 + i, t.at, t.ground ? t.slide : 0, 0.1));
        if (now - c.shoved > 90) { c.shoved = now; const r = (n: number) => Math.round(n * 100) / 100; this.send({ t: 'shove', id, x: r(p.x), y: r(p.y), z: r(p.z), yaw: r(p.yaw), pitch: r(p.pitch), roll: r(p.roll), v: r(b.forward), force: r(c.force) }); c.force = 0; }
        if (b.loose <= dt * 1.5 || d > 90) { b.hold(); c.free = now + 700; }
      }
      Object.assign(b.target, { x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: v.roll, v: v.v });
    }
  }
  /** Перед самым ударом отпускаем чужую машину на волю физики. */
  private meet(now: number) {
    const w = this.wheel, movers = [...this.cars.values()].filter((c) => c.body && (c.body.loose || c.info.id === this.car));
    const hitters = [...(w ? [{ body: w, id: this.car }] : []), ...movers.filter((c) => c.info.id !== this.car).map((c) => ({ body: c.body!, id: c.info.id }))];
    for (const h of hitters) {
      const p = h.body.body.translation(), v = h.body.body.linvel(), s = h.body.spec, sx = Math.sin(this.cars.get(h.id)?.view.yaw ?? 0), sz = Math.cos(this.cars.get(h.id)?.view.yaw ?? 0), fast = Math.hypot(v.x, v.z);
      for (const o of this.cars.values()) {
        if (!o.body || o.body.loose || o.info.id === h.id || o.info.id === this.car) continue;
        const q = CARS[o.info.kind], dx = o.view.x - p.x, dz = o.view.z - p.z, gap = Math.hypot(dx, dz); if (gap > (s.len + q.len) / 2 + 1.5) continue;
        const ox = Math.sin(o.view.yaw), oz = Math.cos(o.view.yaw), rel = ((v.x - ox * o.view.v) * dx + (v.z - oz * o.view.v) * dz) / (gap || 1); if (rel < 0.4) continue;
        // Прямоугольники с запасом на путь за ближайшие шаги.
        const pad = 0.12 + rel * 0.05, along = Math.abs(dx * sx + dz * sz), side = Math.abs(dx * sz - dz * sx), c = Math.abs(sx * ox + sz * oz), t = Math.sqrt(Math.max(0, 1 - c * c));
        if (along > s.len / 2 + (q.len / 2) * c + (q.wid / 2) * t + pad || side > s.wid / 2 + (q.len / 2) * t + (q.wid / 2) * c + pad) continue;
        if (o.info.driver > 0) { if (h.id === this.car && rel > 1.5 && now > (this.bumped.get(o.info.id) ?? 0)) { this.bumped.set(o.info.id, now + 500); this.send({ t: 'bump', id: o.info.id, vx: v.x - ox * o.view.v, vz: v.z - oz * o.view.v }); } continue; }
        o.body.release(2.2); o.force = Math.max(o.force, rel * 0.4); if (fast > 3) this.puff(p.x + dx / 2, 0.8, p.z + dz / 2, '#c8c0b0', 2);
      }
    }
    if (!w || Math.abs(w.forward) < 4) return;
    const p = w.body.translation(), s = w.spec, yaw = this.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw);
    for (const h of this.people.values()) {
      if (h.info.car || h.info.mood === 'ko') continue;
      const dx = h.track.x - p.x, dz = h.track.z - p.z, along = dx * sx + dz * sz, side = dx * sz - dz * sx;
      if (Math.abs(along) < s.len / 2 + 0.3 && Math.abs(side) < s.wid / 2 + 0.25 && now > (this.bumped.get(h.info.id) ?? 0)) { this.bumped.set(h.info.id, now + 900); this.send({ t: 'run', id: h.info.id }); this.sound.hit(1); this.shake = Math.max(this.shake, 0.15); }
    }
  }

  private walk(dt: number, busy: boolean, now: number) {
    const k = busy ? new Set<string>() : this.keys, s = game.get(), gun = !!WEAPONS[s.weapon as keyof typeof WEAPONS].ammo;
    this.aim = !busy && (gun || (this.away && now > this.stun && now > this.combo.at + CUT.end)) && this.right;
    if (this.firing && !busy) this.attack(now);
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), go = f || r;
    const want = !go ? 0 : this.aim || k.has('AltLeft') ? WALK : k.has('ShiftLeft') || k.has('ShiftRight') ? SPRINT : JOG, chill = this.away && (s.me.realm?.cold ?? 0) > performance.now() + this.offset ? 0.5 : 1;
    // Вперёд — от камеры, вправо — против направления поворота камеры.
    const a = this.camYaw + Math.atan2(-r, f), slow = (now < this.nextAttack && !gun ? (this.away ? 0.7 : 0.45) : 1) * chill * (now < this.stun ? 0.35 : 1), acc = this.ground ? 12 : 2.5;
    this.vel.x = damp(this.vel.x, go ? Math.sin(a) * want * slow : 0, acc, dt); this.vel.z = damp(this.vel.z, go ? Math.cos(a) * want * slow : 0, acc, dt);
    if (this.aim || (this.away && now < this.combo.at + CUT.cut)) this.yaw += wrap(this.camYaw - this.yaw) * Math.min(1, dt * 18); else if (go && slow > 0.45) this.yaw = wrap(this.yaw + wrap(a - this.yaw) * Math.min(1, dt * 11));
    if (k.has('Space') && this.ground) { this.vel.y = JUMP; this.ground = false; }
    this.vel.y -= G * dt; const grip = Math.exp(-dt * (this.ground ? 6 : 0.8)); this.kick.x *= grip; this.kick.z *= grip;
    const p = { x: this.pos.x + (this.vel.x + this.kick.x) * dt, z: this.pos.z + (this.vel.z + this.kick.z) * dt }, x0 = this.pos.x, z0 = this.pos.z, c = this.city.collide(p, this.pos.y, 0.34);
    // Машины тоже твёрдые.
    for (const v of this.cars.values()) {
      const w = v.view, spec = CARS[w.kind], dx = p.x - w.x, dz = p.z - w.z;
      if (dx * dx + dz * dz > 49 || this.pos.y > w.y + spec.high - 0.3) { if (dx * dx + dz * dz < 4) c.floor = Math.max(c.floor, w.y + spec.high - 0.02); continue; }
      const co = Math.cos(w.yaw), si = Math.sin(w.yaw), lx = dx * co - dz * si, lz = dx * si + dz * co, hx = spec.wid / 2 + 0.33, hz = spec.len / 2 + 0.33;
      if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
      const px = hx - Math.abs(lx), pz = hz - Math.abs(lz), ax = px < pz ? Math.sign(lx) * px : 0, az = px < pz ? 0 : Math.sign(lz) * pz;
      p.x += ax * co + az * si; p.z += -ax * si + az * co;
    }
    this.pos.x = p.x; this.pos.z = p.z; this.pos.y += this.vel.y * dt;
    if (this.pos.y <= c.floor + (this.ground && this.vel.y <= 0 ? 0.3 : 0)) { if (!this.ground && this.vel.y < -4) this.sound.step(); this.pos.y = this.ground ? damp(this.pos.y, c.floor, 25, dt) : c.floor; this.vel.y = 0; this.ground = true; } else this.ground = false;
    this.speed = damp(this.speed, Math.hypot(p.x - x0, p.z - z0) / Math.max(dt, 1e-3), 14, dt);
    if (this.ground && this.speed > 1) { this.stepAt += this.speed * dt; if (this.stepAt > (this.speed > 3 ? 1.35 : 0.75)) { this.stepAt = 0; this.sound.step(); } }
    this.sound.engine(false, 0, 0, 0);
  }

  private ride(dt: number, busy: boolean) {
    const c = this.cars.get(this.car), w = this.wheel;
    if (!c) return;
    this.speed = 0;
    if (!w) { this.pos.x = c.view.x; this.pos.z = c.view.z; this.pos.y = c.view.y; this.yaw = c.view.yaw; this.sound.engine(true, clamp(Math.abs(c.view.v) / 40, 0.05, 1), 0.2, 0); return; }
    const k = busy ? new Set<string>() : this.keys, spec = CARS[c.info.kind], gas = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), steer = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0), hand = k.has('Space') || busy;
    w.controls = { gas, steer, hand }; w.alive = c.info.hp > 0;
    const q = w.pose(), v = w.body.linvel(), slide = Math.max(...w.tyres.map((t) => (t.ground ? t.slide : 0)));
    Object.assign(c.view, q, { steer: w.steer, v: w.forward, brake: (gas < 0 && w.forward > 0.5) || (hand && !busy), lifts: w.tyres.map((t) => t.lift), spins: w.tyres.map((t) => t.spin) });
    this.pos.x = q.x; this.pos.z = q.z; this.pos.y = q.y; this.yaw = q.yaw; this.vel.y = v.y;
    this.sound.engine(c.info.hp > 0, w.rpm, gas > 0 && !w.shift ? 1 : 0, slide * (1 - (this.sky3?.wet ?? 0) * 0.6));
    w.tyres.forEach((t, k) => { this.skids.mark(k, t.at, t.ground ? t.slide * (1 - (this.sky3?.wet ?? 0) * 0.8) : 0, spec.wid * 0.055); if (t.ground && t.slide > 0.45 && Math.random() < dt * 14) this.puff(t.at.x, 0.2, t.at.z, (this.sky3?.wet ?? 0) > 0.4 ? '#aeb6bd' : '#dcdcdc', 2 + t.slide * 1.6, 0.9); });
    // Брызги из-под колёс на мокрой дороге.
    if ((this.sky3?.wet ?? 0) > 0.4 && Math.abs(w.forward) > 9 && Math.random() < dt * 22) this.puff(w.tyres[Math.random() < 0.5 ? 0 : 1].at.x, 0.25, w.tyres[0].at.z, '#a9b4bd', 2.6, 0.5);
    if (w.flipped && Math.abs(w.forward) < 2 && !busy) { if (performance.now() > this.flipAt) { this.flipAt = performance.now() + 5000; game.toast('R — поставить машину на колёса'); } }
  }
  private crash(v: number, now: number) {
    if (now < (this.bumped.get(0) ?? 0) || v < 1.2) return;
    this.bumped.set(0, now + 350); this.sound.crash(clamp(v / 22, 0.1, 1)); this.shake = Math.max(this.shake, clamp(v / 50, 0.05, 0.4));
    if (v > 3.5) this.send({ t: 'crash', dmg: (v - 3) * 2.4 });
  }
  private report(now: number) {
    if (now - this.sent < TICK_MS) return;
    this.sent = now;
    const r = (v: number) => Math.round(v * 100) / 100;
    if (this.wheel && this.car) { const p = this.wheel.pose(); this.send({ t: 'd', x: r(p.x), y: r(p.y), z: r(p.z), yaw: r(p.yaw), pitch: r(p.pitch), roll: r(p.roll), v: r(this.wheel.forward), steer: r(this.wheel.steer) }); }
    else if (!this.car && !game.get().me.down) this.send({ t: 'm', x: r(this.pos.x), y: r(this.pos.y), z: r(this.pos.z), yaw: r(this.aim ? this.camYaw : this.yaw), aim: this.aim });
  }

  private others(t: number, dt: number) {
    let siren = 0;
    for (const c of this.cars.values()) {
      const v = c.view, i = c.info;
      v.hp = i.hp; v.color = i.color; v.siren = i.siren; v.on = !!i.driver && i.hp > 0; v.npc = i.driver < 0; v.dent = damp(v.dent, i.hp >= 4 ? 0 : (4 - i.hp) / 4, 6, dt);
      if (i.siren) siren = Math.max(siren, 1 - Math.hypot(v.x - this.pos.x, v.z - this.pos.z) / 110);
      if (i.id === this.car && this.wheel) continue;
      const was = c.track.speed, y0 = v.yaw;
      c.track.at(t, dt);
      if (c.body?.loose || performance.now() < (c.free ?? 0)) continue;
      v.lifts = v.spins = undefined;
      const fwd = (c.track.x - v.x) * Math.sin(c.track.yaw) + (c.track.z - v.z) * Math.cos(c.track.yaw), dir = fwd < -0.002 ? -1 : 1;
      v.x = c.track.x; v.z = c.track.z; v.y = damp(v.y, i.driver < 0 ? this.city.ground(v.x, v.z) : c.track.y, 14, dt); v.roll = c.track.roll; v.yaw = c.track.yaw; v.v = c.track.speed * dir;
      v.spin += (v.v / 0.34) * dt; v.steer = damp(v.steer, clamp((wrap(v.yaw - y0) / Math.max(dt, 1e-3)) * 0.5, -0.5, 0.5), 8, dt);
      const acc = (c.track.speed - was) / Math.max(dt, 1e-3); v.brake = i.driver !== 0 && (acc < -2.5 || c.track.speed < 0.3); v.pitch = i.driver > 0 || Math.abs(c.track.pitch) > 0.05 ? c.track.pitch : damp(v.pitch, clamp(-acc * 0.003, -0.03, 0.03), 5, dt);
    }
    this.sound.siren(Math.max(0, siren));
    const cam = this.camera.position;
    for (const h of this.people.values()) {
      h.track.at(t, dt);
      const b = h.body, far = Math.hypot(h.track.x - cam.x, h.track.z - cam.z), ride = h.info.car ? this.cars.get(h.info.car) : undefined, seen = far < (ride ? (this.preset.pbr ? 40 : 0) : this.preset.far * 0.35) && (!h.info.car || !!ride);
      b.root.visible = seen;
      if (seen) {
        if (ride) this.sit(b, ride, h.info.seat); else { b.root.position.set(h.track.x, h.track.y, h.track.z); b.root.rotation.set(0, h.track.yaw, 0); }
        if (h.info.mood === 'ko' && far < 45) this.topple(h.info.id, b, h.track); else if (h.info.mood !== 'ko') this.fell.delete(h.info.id);
        b.update({ speed: h.info.mood === 'ko' ? 0 : h.track.speed, air: !ride && h.track.y - this.city.ground(h.track.x, h.track.z) > 0.5 && h.track.speed > 0.5, mood: ride ? 'sit' : h.info.mood, w: ride ? 'fist' : h.info.w, yaw: h.track.yaw, pitch: 0, emote: h.info.emote[0], dt, far });
      }
      if (h.label) {
        const p = this.tmp; if (h.info.car) p.set(h.track.x, h.track.y + 2.2, h.track.z); else b.head(p);
        const d = p.distanceTo(cam); p.project(this.camera);
        const on = p.z < 1 && d < 45; h.label.style.display = on ? 'block' : 'none';
        if (on) h.label.style.transform = `translate(-50%,-100%) translate(${((p.x + 1) / 2) * this.size.w}px,${((1 - p.y) / 2) * this.size.h}px)`;
      }
    }
  }

  private look(dt: number, play: boolean) {
    const cam = this.camera;
    if (!play) {
      // Меню: персонаж в полный рост на площади перед корпусом.
      this.yaw = 0.25; const x = this.pos.x, z = this.pos.z;
      cam.position.set(x - 0.75, 1.35, z + 3.3); cam.lookAt(x - 0.75, 1.12, z); cam.fov = 42; cam.updateProjectionMatrix(); return;
    }
    this.idle += dt;
    const c = this.cars.get(this.car), spec = c && CARS[c.info.kind], v = c ? c.view.v : 0;
    if (c && this.idle > 1.2) { this.camYaw = wrap(this.camYaw + wrap((v < -2 ? c.view.yaw + Math.PI : c.view.yaw) - this.camYaw) * Math.min(1, dt * 3.4)); this.camPitch = damp(this.camPitch, 0.16, 2.5, dt); }
    const at = this.camAt, want = this.tmp.set(this.pos.x, this.pos.y + (spec ? spec.high + 0.35 : 1.58), this.pos.z);
    if (at.distanceTo(want) > 12) at.copy(want); else { const k = c ? 1 : 1 - Math.exp(-dt * 26); at.x += (want.x - at.x) * k; at.z += (want.z - at.z) * k; at.y = damp(at.y, want.y, 14, dt); }
    const dist = spec ? spec.len * 0.62 + 3.1 + Math.abs(v) * 0.035 + (this.camDist - 3.6) : this.aim && !this.away ? 1.65 : this.indoor ? Math.min(2.7, this.camDist) : this.camDist, side = spec ? 0 : this.aim ? 0.55 : 0.38;
    const cy = Math.cos(this.camPitch), dx = Math.sin(this.camYaw) * cy, dy = -Math.sin(this.camPitch), dz = Math.cos(this.camYaw) * cy;
    const ox = at.x - Math.cos(this.camYaw) * side, oz = at.z + Math.sin(this.camYaw) * side, ex = ox - dx * dist, ey = Math.max(this.city.ground(ox - dx * dist, oz - dz * dist) + 0.35, Math.min(this.indoor ? this.indoor.room.h - 0.35 : 1e9, at.y - dy * dist)), ez = oz - dz * dist;
    const free = this.city.ray(at.x, at.y, at.z, ex, ey, ez), k = Math.max(0.12, free < 1 ? free - 0.25 / dist : 1);
    this.shake = Math.max(0, this.shake - dt * 0.9); const j = () => (Math.random() - 0.5) * this.shake;
    const tx = at.x + (ex - at.x) * k, ty = at.y + (ey - at.y) * k, tz = at.z + (ez - at.z) * k;
    cam.position.set(tx + j(), ty + j(), tz + j());
    cam.lookAt(tx + dx * 20, ty + dy * 20, tz + dz * 20);
    const fov = this.aim && !this.away ? 48 : 62 + (c ? Math.min(16, Math.abs(v) * 0.28) : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = damp(cam.fov, fov, 8, dt); cam.updateProjectionMatrix(); }
  }

  private effects(dt: number, now: number) {
    this.tracers = this.tracers.filter((t) => { t.life -= dt; if (t.life > 0) return true; this.scene.remove(t.line); t.line.geometry.dispose(); (t.line.material as THREE.Material).dispose(); return false; });
    this.puffs = this.puffs.filter((p) => { p.life -= dt; if (p.life <= 0) { this.scene.remove(p.m); p.m.material.dispose(); return false; } p.m.position.y += p.vy * dt; p.m.scale.addScalar(p.grow * dt); p.m.material.opacity = Math.min(0.8, p.life * 1.4); return true; });
    const s = game.get(), t = s.task, b = this.beacon;
    b.visible = !!this.net && t?.x !== undefined;
    if (b.visible && t!.fx === 'fire' && Math.hypot(t!.x! - this.pos.x, t!.z! - this.pos.z) < 160 && Math.random() < dt * 26) { const y = this.city.ground(t!.x!, t!.z!), a = Math.random() * 6.3, d = Math.random() * 1.5; this.puff(t!.x! + Math.sin(a) * d, y + 0.3 + Math.random() * 0.8, t!.z! + Math.cos(a) * d, Math.random() < 0.65 ? '#ff8a2a' : '#2f2c2a', 2.6 + Math.random() * 2, 0.9 + Math.random() * 0.6); }
    if (b.visible) { b.position.set(t!.x!, this.city.ground(t!.x!, t!.z!) + 0.05, t!.z!); const r = Math.min(4, (t!.r ?? 5) * 0.6) * (1 + Math.sin(now / 300) * 0.06); b.children[0].scale.set(r, 1, r); }
    (this.rings.material as THREE.MeshBasicMaterial).opacity = 0.38 + Math.sin(now / 420) * 0.14; this.rings.visible = !!this.net;
  }

  private hud(hour: number) {
    const s = game.get(), c = this.cars.get(this.car), poi = this.nearPoi(), near = this.car ? undefined : this.nearCar();
    let prompt: { key: string; text: string } | null = null;
    if (!s.me.down) { if (poi) prompt = { key: 'E', text: Object.hasOwn(DOORS, poi.id) ? `Войти: ${poi.name}` : poi.name }; else if (near) prompt = { key: 'F', text: near.info.driver > 0 ? 'Сесть пассажиром' : `Сесть: ${CARS[near.info.kind].name}` }; }
    if (s.panel === 'shop') { const p = this.city.poiById(s.poi); if (!p || Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 8) this.open(''); }
    const guns = s.me.profile.guns; if (s.weapon !== (this.away ? 'sword' : 'fist') && !(s.weapon in guns && !this.away)) game.set({ weapon: this.away ? 'sword' : 'fist' });
    const b = this.city.blocks.find((q) => this.pos.x > q.x0 && this.pos.x < q.x1 && this.pos.z > q.z0 && this.pos.z < q.z1);
    game.set({ prompt, clock: clock(hour), aim: this.aim, street: this.indoor ? this.indoor.room.name : this.away ? 'Арена магии' : b ? DISTRICT[b.type] ?? '' : countryside(this.pos.x, this.pos.z), car: c ? { name: CARS[c.info.kind].name, speed: Math.round(Math.abs(c.view.v) * 3.6), hp: c.info.hp, seat: this.seat } : null });
    const goal = s.task?.x !== undefined ? { x: s.task.x, z: s.task.z! } : s.way;
    if (s.way && Math.hypot(s.way.x - this.pos.x, s.way.z - this.pos.z) < 12) game.set({ way: null });
    if (performance.now() > this.pathAt) { this.pathAt = performance.now() + 900; this.path = goal ? route(this.pos, goal) : []; } else if (this.path.length) this.path[0] = { x: this.pos.x, z: this.pos.z };
    if (!this.mini) return;
    const blips: Blip[] = [];
    for (const a of this.cars.values()) if (a.info.siren) blips.push({ x: a.view.x, z: a.view.z, color: Math.floor(performance.now() / 250) % 2 ? '#e23b3b' : '#3b6fe2', r: 6 }); else if (a.info.owner === this.me && a.info.id !== this.car) blips.push({ x: a.view.x, z: a.view.z, color: '#7ce0ff', r: 6, ring: true });
    for (const h of this.people.values()) if (h.info.player) blips.push({ x: h.track.x, z: h.track.z, color: '#6df08c', r: 5 }); else if (h.info.cop && h.info.mood !== 'ko' && s.me.stars) blips.push({ x: h.track.x, z: h.track.z, color: '#3b6fe2', r: 4 }); else if (h.info.mood === 'fight') blips.push({ x: h.track.x, z: h.track.z, color: '#e23b3b', r: 4 });
    if (goal) blips.push({ ...goal, color: '#ffc928', r: 7, ring: true });
    this.miniZoom = damp(this.miniZoom, c ? clamp(1.25 - Math.abs(c.view.v) * 0.016, 0.6, 1.25) : 1.5, 3, 0.1);
    if (this.indoor) return drawRoom(this.mini, this.indoor.room, { ...this.pos, yaw: this.yaw }, blips);
    if (this.away) return drawArena(this.mini, { ...this.pos, yaw: this.yaw }, this.camYaw, blips);
    drawMini(this.mini, this.base, this.city, { ...this.pos, yaw: this.yaw }, this.camYaw, blips, this.path, this.miniZoom);
  }

  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.abort.abort(); this.observer.disconnect(); this.net?.dispose(); this.sound.dispose();
    this.clear(); this.hero.dispose(); this.labels.replaceChildren();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.indoor?.dispose(); this.realm?.dispose(); this.clutter?.dispose(); this.post?.dispose(); this.mirror?.dispose(); this.grass.dispose(); this.rain.dispose(); this.skids.dispose(); this.spot?.dispose(); this.bulbs.forEach((b) => b.dispose()); this.phys?.dispose(); this.phys = undefined;
    this.mesh?.dispose(); this.surfaces?.dispose(); this.garage.dispose(); this.sky.dispose(); void this.crowd.dispose(); this.sparkMap.dispose();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.renderer.dispose(); game.reset();
  }
  stats() { return { tri: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls, people: this.people.size, cars: this.cars.size, tex: this.renderer.info.memory.textures }; }
}
const DISTRICT: Record<string, string> = { panel: 'Жилой квартал', village: 'Частный сектор', office: 'Деловой центр', shops: 'Торговая улица', market: 'Центральный рынок', mall: 'ТРЦ «Есиль»', park: 'Парк', square: 'Площадь', campus: 'Кампус AITU', police: 'Отдел полиции', hospital: 'Больница', garage: 'Автосервис', gas: 'Заправка', dealer: 'Автосалон', stadium: 'Стадион', factory: 'Промзона', depot: 'Склады', arcane: 'Храм портала', akimat: 'Акимат', fire: 'МЧС', army: 'Военная часть', tower: 'Новостройки', school: 'Школа-лицей', forest: 'Роща', expo: 'Музей будущего', monument: 'Монумент', hotel: 'Отель «Сарыарка»', station: 'Вокзал', site: 'Стройка' };

function countryside(x: number, z: number): string { if (Math.max(Math.abs(x), Math.abs(z)) < 500) return ''; if (z < -540 && z > -680 && x > 20 && x < 630) return 'Аэродром'; if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 40) return 'Озеро'; if (x > -250 && x < 0 && z > 550 && z < 710) return 'Посёлок'; return toWay(x, z) < 12 ? 'Кольцевая трасса' : 'Степь'; }
