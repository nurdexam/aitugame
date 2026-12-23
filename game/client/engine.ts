import gsap from 'gsap';
import * as THREE from 'three';
import { DeltaDecoder } from '../shared/delta';
import { makeBody, moveBody, type Body } from '../shared/physics';
import { RAGE_MAX, THROW_MS, type Fx } from '../rpg/combat';
import { money, type Gear } from '../rpg/tycoon';
import { restore } from '../rpg/profile';
import { derive } from '../rpg/skills';
import { QUESTS } from '../social/data/quests';
import { CombatView } from './combatView';
import { rpg } from './rpgStore';
import { FLOAT_MS } from '../shared/balloonRide';
import { CAST, INTERACT_RANGE, TICK_MS, type NpcState, type PlayerState, type ServerMsg } from '../shared/protocol';
import { stepTether } from '../shared/tether';
import { ARENA, CENTER, HEIGHT, World } from '../shared/world';
import { Animator, Track, wrap } from './actor';
import { BalloonRideView } from './balloonRideView';
import { hud } from './hudStore';
import { disposeRig, makeGirl, makeHero, tintSword, type Rig } from './models';
import { Net } from './net';
import { Sfx } from './sfx';
import { SocialBridge, type Nearby } from './socialBridge';
import { buildSky, buildWorldMesh } from './worldMesh';

const WALK = 4.3, RUN = 7.4, JUMP = 8.6, GRAVITY = 25;
const COYOTE = 0.1, JUMP_BUFFER = 0.12;
const SUN = new THREE.Vector3(0.55, 0.75, 0.35).normalize();
const PROFILE_KEY = 'anon-skies:profile';
const DASH_MS = 3000;
const damp = THREE.MathUtils.damp;

interface Remote { rig: Rig; anim: Animator; track: Track; state: PlayerState; label: HTMLDivElement; prev: THREE.Vector3; speed: number }

interface Girl {
  rig: Rig; anim: Animator; track: Track; state: NpcState;
  view: BalloonRideView;
  tag: HTMLDivElement; bubble: HTMLDivElement;
  prev: THREE.Vector3; speed: number;
  /** тело для полёта: считается каждый кадр от отрисованной позиции игрока */
  float: Body;
  /** секунды с момента взлёта */
  aloft: number;
  /** секунды после посадочного манёвра: мягкий переход к данным сервера */
  settle: number;
}

export class Engine {
  private world = new World();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  private sun = new THREE.DirectionalLight('#fff0d6', 2.7);
  private clouds: THREE.Group;
  private body: Body;
  private hero?: { rig: Rig; anim: Animator };
  private remotes = new Map<number, Remote>();
  private girls: Girl[] = [];
  private net?: Net;
  private sfx = new Sfx();
  social?: SocialBridge;
  private keys = new Set<string>();
  private me = 0;

  private camYaw = Math.PI;
  private camPitch = 0.3;
  private camDist = 5.6;
  private focus = new THREE.Vector3();
  /** 0 — облёт в меню, 1 — игровая камера */
  private blend = { v: 0 };
  private heading = Math.PI;
  private coyote = 0;
  private jumpWish = 0;
  private dragging = false;
  private gestureAt = 0;
  private combat?: CombatView;
  private stats = derive({});
  private down = false;
  private firing = false;
  private attackAt = 0;
  private throwAt = 0;
  private dashAt = 0;
  private airJump = false;
  private shake = 0;
  /** замедление кадра при попадании: удар «чувствуется» */
  private freeze = 0;
  private savedAt = 0;
  private playerFeed = new DeltaDecoder<PlayerState>();
  private npcFeed = new DeltaDecoder<NpcState>();
  private view = { w: 1, h: 1 };
  private tmp = new THREE.Vector3();
  private frame = 0;
  private sent = '';
  private sentAt = 0;
  private streak = 0;
  private streakAt = 0;
  /** секунды, пока игрок скользит от удара или рывка и слабо управляется */
  private slide = 0;
  private feedId = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private heroEmote = 0;
  private airborne = false;

  private rideEnd = 0;
  private cooldownEnd = 0;
  private lastTick = 0;
  private met = new Set<number>();

  private raf = 0;
  private last = 0;
  private time = 0;
  private sendIn = 0;
  private hudIn = 0;
  private frames = 0;
  private fpsFrom = 0;
  private lowFps = 0;
  private abort = new AbortController();
  private observer: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.fog = new THREE.Fog('#f6dcc6', 70, 260);
    const sky = buildSky();
    sky.group.position.set(CENTER, 0, CENTER);
    this.clouds = sky.clouds;
    this.scene.add(sky.group, buildWorldMesh(this.world));
    this.scene.add(new THREE.HemisphereLight('#cfe6ff', '#e6c3ae', 2.5));
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.camera.left = s.shadow.camera.bottom = -34;
    s.shadow.camera.right = s.shadow.camera.top = 34;
    s.shadow.camera.far = 160;
    s.shadow.normalBias = 0.05;
    s.shadow.bias = -0.0004;
    this.scene.add(s, s.target);

    const p = this.world.freeSpot(CENTER, CENTER);
    this.body = makeBody(p.x, p.y, p.z);
    this.focus.set(p.x, p.y + 1.6, p.z);

    this.listen();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement!);
    this.resize();
    this.last = this.fpsFrom = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- жизненный цикл ----------

  start(name: string, color: number) {
    if (this.net) return;
    this.sfx.unlock();
    const rig = makeHero(color);
    rig.root.rotation.y = this.heading;
    this.scene.add(rig.root);
    this.hero = { rig, anim: new Animator(rig) };
    let saved: unknown = null;
    try { saved = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null'); } catch { /* начнём с нуля */ }
    this.savedAt = Number((saved as { savedAt?: number } | null)?.savedAt) || 0;
    rpg.set({ profile: restore(saved, new Set(QUESTS.map((q) => q.id))) });
    this.combat = new CombatView(this.scene, this.world, (c) => this.label(c));
    this.net = new Net(() => ({ name, color, profile: { ...rpg.get().profile, savedAt: this.savedAt } }), this.onMessage, (online) => hud.set({ online }));
    this.social = new SocialBridge(this.scene, this.world, { send: (m) => this.net?.send(m), sound: (k) => this.sfx[k](), cursor: (free) => { if (free) document.exitPointerLock?.(); else this.lock(); } });
    hud.set({ phase: 'play' });
    gsap.to(this.blend, { v: 1, duration: 1.7, ease: 'power3.inOut' });
    this.lock();
  }

  lock() {
    // Некоторые браузеры запрещают захват мыши — тогда камера крутится с зажатой кнопкой.
    try { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {}); } catch { /* drag-режим */ }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    this.observer.disconnect();
    this.social?.dispose();
    this.net?.dispose();
    gsap.killTweensOf(this.blend);
    this.girls.forEach((g) => g?.view.dispose());
    this.labels.replaceChildren();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
    });
    this.renderer.dispose();
    this.timers.forEach(clearTimeout);
    rpg.reset();
    hud.reset();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.view = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- ввод ----------

  private listen() {
    const o = { signal: this.abort.signal };
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement;
    addEventListener('keydown', (e) => {
      if (!this.net || typing(e)) return;
      // e.code, а не e.key: работает и в русской раскладке.
      if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyR', 'KeyF', 'KeyQ', 'KeyJ', 'KeyK', 'KeyB', 'KeyC', 'KeyP', 'KeyV', 'KeyG', 'KeyX', 'KeyH', 'KeyZ', 'KeyT'].includes(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (this.down) return;
      if (this.socialKey(e.code)) return;
      if (this.fightKey(e.code)) return;
      if (e.code === 'Space') this.jumpWish = JUMP_BUFFER;
      if (e.code === 'KeyE' || e.code === 'KeyR') this.interact();
      if (e.code === 'KeyM') { this.sfx.muted = !this.sfx.muted; hud.set({ muted: this.sfx.muted }); }
    }, o);
    addEventListener('keyup', (e) => this.keys.delete(e.code), o);
    addEventListener('blur', () => { this.keys.clear(); this.dragging = this.firing = false; }, o);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked) this.keys.clear();
      hud.set({ locked });
    }, o);
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.net || this.social?.busy || rpg.get().tree || rpg.get().biz) return;
      if (document.pointerLockElement === this.canvas) { if (e.button === 2) this.throwParcel(); else if (e.button === 0) this.firing = true; }
      this.dragging = true;
      if (document.pointerLockElement !== this.canvas) this.lock();
    }, o);
    addEventListener('mouseup', () => { this.dragging = this.firing = false; }, o);
    addEventListener('mousemove', (e) => {
      if (!this.net || (document.pointerLockElement !== this.canvas && !this.dragging)) return;
      // Chrome изредка присылает гигантский скачок при захвате мыши.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.camYaw -= e.movementX * 0.0024;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0022, -0.55, 1.3);
    }, o);
  }

  private fightKey(code: string): boolean {
    if (code === 'KeyK') this.togglePanel('tree');
    else if (code === 'KeyT') this.togglePanel('biz');
    else if (code === 'KeyB') this.net?.send({ t: 'arena' });
    else if (code === 'KeyP') this.net?.send({ t: 'peace', on: !rpg.get().me?.peace });
    else if (code === 'KeyV') this.attack();
    else if (code === 'KeyX') { if ((rpg.get().me?.rage ?? 0) >= RAGE_MAX) this.net?.send({ t: 'ult' }); }
    else if (code === 'KeyG') this.throwParcel();
    else if (code === 'KeyC') this.dash();
    else return false;
    return true;
  }

  private attack() {
    const now = performance.now();
    if (now < this.attackAt || this.down || this.social?.busy) return;
    this.attackAt = now + this.stats.meleeMs;
    this.heading = this.camYaw;
    const combo = this.hero?.anim.swing() ?? 0, b = this.body;
    this.combat?.slash(new THREE.Vector3(b.x, b.y, b.z), this.camYaw, combo);
    // Короткий выпад вперёд, третий удар — длиннее.
    const lunge = combo === 2 ? 9 : 5;
    b.vx = Math.sin(this.camYaw) * lunge;
    b.vz = Math.cos(this.camYaw) * lunge;
    this.slide = Math.max(this.slide, 0.09);
    this.sfx.swing();
    this.net?.send({ t: 'attack', yaw: wrap(this.camYaw) });
  }

  private throwParcel() {
    const now = performance.now();
    if (now < this.throwAt || this.down || this.social?.busy) return;
    this.throwAt = now + THROW_MS;
    this.heading = this.camYaw;
    this.hero?.anim.toss();
    this.sfx.swing();
    this.net?.send({ t: 'throw', yaw: wrap(this.camYaw), pitch: 0.38 - this.camPitch });
  }

  private dash() {
    const now = performance.now();
    if (!this.stats.dash || now < this.dashAt) return;
    this.dashAt = now + DASH_MS;
    this.body.vx = Math.sin(this.heading) * 19;
    this.body.vz = Math.cos(this.heading) * 19;
    this.slide = 0.22;
    this.sfx.jump();
  }

  togglePanel(name: 'tree' | 'biz') {
    const on = !rpg.get()[name];
    rpg.set({ tree: false, biz: false, [name]: on });
    if (on) document.exitPointerLock?.(); else this.lock();
  }
  buy(i: number, n: number) { this.net?.send({ t: 'buy', i, n }); this.sfx.item(); }
  forge(what: Gear) { this.net?.send({ t: 'forge', what }); this.sfx.hit(); }
  rebirth() { this.net?.send({ t: 'rebirth' }); }
  sendSkill(id: string) { this.net?.send({ t: 'skill', id }); }
  respec() { this.net?.send({ t: 'respec' }); }

  private feed(text: string) {
    const id = ++this.feedId;
    rpg.set({ feed: [...rpg.get().feed.slice(-4), { id, text }] });
    const t = setTimeout(() => { this.timers.delete(t); rpg.set({ feed: rpg.get().feed.filter((f) => f.id !== id) }); }, 5000);
    this.timers.add(t);
  }

  private banner(text: string) {
    const id = ++this.feedId;
    rpg.set({ banner: { id, text } });
    const t = setTimeout(() => { this.timers.delete(t); if (rpg.get().banner?.id === id) rpg.set({ banner: null }); }, 1500);
    this.timers.add(t);
  }

  private onFx(f: Fx, names: Map<number, string>) {
    const at = 'id' in f ? (f.id < 0 ? this.combat?.dummyAt(f.id) : this.playerRig(f.id)?.root.position) : undefined;
    this.combat?.onFx(f, at);
    if (f.k === 'shot' && f.shot.by !== this.me) this.remotes.get(f.shot.by)?.anim.toss();
    if (f.k === 'ult' && at) {
      (f.id === this.me ? this.hero?.anim : this.remotes.get(f.id)?.anim)?.spin();
      this.combat?.whirl(at);
      this.sfx.ult();
      this.shake = Math.max(this.shake, at.distanceTo(this.focus) < 14 ? 0.55 : 0);
    }
    if (f.k === 'hit') {
      if (at) this.combat?.burst(at, f.big ? 26 : 12, f.big ? 9 : 6, f.big ? '#ffcf5c' : '#efe2ff');
      if (f.by === this.me || f.id === this.me) { this.freeze = f.big ? 0.1 : 0.055; this.shake = Math.max(this.shake, f.big ? 0.4 : 0.2); }
      if (f.id === this.me || f.by === this.me) { this.sfx.hit(); this.social?.combat(this.nearby()); }
      if (f.id !== this.me) return;
      Object.assign(this.body, { vx: f.kx, vz: f.kz, vy: Math.max(this.body.vy, f.big ? 6.5 : 4) });
      this.slide = f.big ? 0.4 : 0.25;
      rpg.set({ hurt: rpg.get().hurt + 1 });
    } else if (f.k === 'down' && f.id > 0) {
      if (at) { this.combat?.wave(at, 5, '#ffcf5c'); this.combat?.burst(at, 40, 10, '#ffcf5c'); }
      if (f.id === this.me) this.streak = 0;
      if (f.by === this.me) {
        this.streak = this.time - this.streakAt < 25 ? this.streak + 1 : 1;
        this.streakAt = this.time;
        this.freeze = 0.22;
        this.shake = 0.6;
        this.sfx.good();
        this.banner(['Нокаут!', 'Двойной нокаут!', 'Тройной нокаут!', 'Буря!'][Math.min(3, this.streak - 1)]);
      }
      const by = names.get(f.by) ?? 'кто-то';
      this.feed(`${by} выносит ${names.get(f.id) ?? 'кого-то'}`);
      if (f.id === this.me) { this.keys.clear(); this.firing = false; this.sfx.down(); rpg.set({ downBy: by }); }
    } else if (f.k === 'spawn' && f.id === this.me) {
      Object.assign(this.body, { x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, vz: 0 });
      this.focus.set(f.x, f.y + 1.75, f.z);
      if (f.stay) return;
      // Смотрим к центру площадки, а не в пустоту.
      const c = Math.hypot(f.x - ARENA.x, f.z - ARENA.z) < 30 ? ARENA : { x: CENTER, z: CENTER };
      this.camYaw = this.heading = Math.atan2(c.x - f.x, c.z - f.z);
    } else if (f.k === 'level') {
      this.feed(`${names.get(f.id) ?? 'Игрок'}: уровень ${f.level}`);
      if (f.id === this.me) this.sfx.good();
    } else if (f.k === 'rebirth') {
      this.feed(`${names.get(f.id) ?? 'Игрок'}: перерождение!`);
      if (at) this.combat?.whirl(at);
      if (f.id === this.me) { this.sfx.ult(); this.banner('Перерождение!'); }
    } else if (f.k === 'wind') this.feed(`${names.get(f.id) ?? 'Игрок'}: рано списали!`);
  }

  /** Клавиши разговора, жеста и журнала. true — нажатие обработано. */
  private socialKey(code: string): boolean {
    const s = this.social;
    if (!s) return false;
    if (code === 'KeyJ') { s.toggleJournal(); return true; }
    if (s.talking >= 0) {
      const options = s.system.dialogue.view()?.options.length ?? 0;
      const digit = /^(?:Digit|Numpad)([1-4])$/.exec(code);
      if (digit) s.choose(Number(digit[1]) - 1);
      else if (options === 1 && ['KeyF', 'Space', 'Enter'].includes(code)) s.choose(0);
      else if (code === 'Escape') s.closeTalk();
      return true;
    }
    if (!['KeyF', 'KeyQ', 'KeyH', 'KeyZ'].includes(code)) return false;
    const g = this.partner();
    if (!g) return true;
    if (code === 'KeyH' || code === 'KeyZ') {
      if (this.time > this.gestureAt) { this.gestureAt = this.time + 2.4; s.embrace(g.state.id, code === 'KeyH' ? 'hug' : 'kiss'); }
      return true;
    }
    if (code === 'KeyF') { this.keys.clear(); s.talk(g.state.id); }
    else if (this.time > this.gestureAt) { this.gestureAt = this.time + 2; s.gesture(g.state.id); }
    return true;
  }

  /** Ближайшая девушка, готовая к разговору или жесту. */
  private partner() {
    return this.myRide() ? undefined : this.pick(INTERACT_RANGE + 0.3);
  }

  private nearby(): Nearby[] {
    const b = this.body;
    return this.girls.filter(Boolean).map((g) => {
      const p = g.rig.root.position;
      return { index: g.state.id, distance: Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z), following: g.state.owner === this.me && ['follow', 'talk'].includes(g.state.mode) };
    }).sort((x, y) => x.distance - y.distance);
  }

  private interact() {
    if (this.myRide()?.state.ride === 'returning') return;
    if (this.myRide() || this.target()) this.net?.send({ t: 'interact', npc: this.target()?.state.id ?? -1 });
  }

  // ---------- сеть ----------

  private onMessage = (m: ServerMsg) => {
    if (m.t === 'full') return hud.set({ full: true });
    if (m.t === 'welcome') {
      this.me = m.id;
      this.playerFeed = new DeltaDecoder();
      this.npcFeed = new DeltaDecoder();
      this.heroEmote = 0;
      return hud.set({ me: m.id });
    }
    if (m.t === 'profile') {
      this.stats = derive(m.profile.skills, m.profile.eco.gear);
      rpg.set({ profile: m.profile, profileAt: performance.now() });
      this.savedAt = Date.now();
      if (m.profile.eco.away >= 1) this.feed(`Пока тебя не было: +${money(m.profile.eco.away)} ветриков`);
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...m.profile, savedAt: this.savedAt })); } catch { /* приватный режим */ }
      for (const id of this.social?.doneQuests() ?? []) if (!m.profile.claimed.includes(id)) this.net?.send({ t: 'quest', id });
      return;
    }
    const now = performance.now();
    const people = this.playerFeed.apply(m.players), npcs = this.npcFeed.apply(m.npcs);
    const names = new Map(people.map((p) => [p.id, p.name]));
    const seen = new Set<number>();
    for (const p of people) {
      seen.add(p.id);
      if (p.id === this.me) {
        this.down = p.v.down;
        if (this.hero) this.hero.anim.down = p.v.down;
        // React трогаем, только когда показатели и правда изменились.
        if (rpg.get().me !== p.v) rpg.set({ me: p.v });
        if (this.hero) tintSword(this.hero.rig, p.v.blade);
        this.cooldownEnd = p.cd > 0 ? now + p.cd : 0; if (p.emote.n > this.heroEmote && p.emote.kind) this.hero?.anim.play(p.emote.kind); this.heroEmote = p.emote.n; continue; }
      let r = this.remotes.get(p.id);
      if (!r) {
        const rig = makeHero(p.color);
        rig.root.position.set(p.x, p.y, p.z);
        this.scene.add(rig.root);
        const label = this.label('tag');
        label.append(document.createElement('span'), Object.assign(document.createElement('b'), { className: 'hpbar' }));
        label.lastElementChild!.append(document.createElement('i'));
        r = { rig, anim: new Animator(rig), track: new Track(), state: p, label, prev: rig.root.position.clone(), speed: 0 };
        this.remotes.set(p.id, r);
      }
      if (p.emote.n > r.state.emote.n && p.emote.kind) r.anim.play(p.emote.kind);
      if (p.v.swing > r.state.v.swing) this.combat?.slash(r.rig.root.position, r.rig.root.rotation.y, r.anim.swing());
      r.anim.down = p.v.down;
      tintSword(r.rig, p.v.blade);
      const title = `${p.v.rebirths ? `★${p.v.rebirths} ` : ''}${p.name} · ур. ${p.v.level}${p.v.peace ? ' · мирный' : p.v.shield ? ' · щит' : ''}`;
      if (r.label.firstElementChild!.textContent !== title) r.label.firstElementChild!.textContent = title;
      (r.label.lastElementChild!.firstElementChild as HTMLElement).style.width = `${(p.v.hp / p.v.maxHp) * 100}%`;
      r.state = p;
      r.track.push(now, p);
    }
    for (const [id, r] of this.remotes) if (!seen.has(id)) {
      this.scene.remove(r.rig.root);
      disposeRig(r.rig.root);
      r.label.remove();
      this.remotes.delete(id);
    }
    const before = hud.get().players;
    if (before.length !== people.length || people.some((p, i) => before[i].id !== p.id)) {
      hud.set({ players: people.map(({ id, name, color }) => ({ id, name, color })) });
    }
    for (const n of npcs) this.onNpc(n, now);
    if (m.dummies) this.combat?.setDummies(m.dummies);
    if (m.arena) rpg.set({ arena: m.arena });
    for (const f of m.fx) this.onFx(f, names);
  };

  private onNpc(n: NpcState, now: number) {
    let g = this.girls[n.id];
    if (!g) {
      const rig = makeGirl(n.id);
      rig.root.position.set(n.x, n.y, n.z);
      this.scene.add(rig.root);
      const view = new BalloonRideView(n.id, this.scene, rig.root, this.world, () => {
        if (rig.root.position.distanceTo(this.focus) < 20) this.sfx.pop();
      });
      const tag = this.label('tag tag-girl'), bubble = this.label('bubble');
      tag.textContent = `${CAST[n.id].name} · ${CAST[n.id].job}, ${CAST[n.id].age}`;
      g = this.girls[n.id] = {
        rig, anim: new Animator(rig), track: new Track(), state: n, view, tag, bubble,
        prev: rig.root.position.clone(), speed: 0, float: makeBody(n.x, n.y, n.z), aloft: 0, settle: 9,
      };
      g.anim.frenzy = CAST[n.id].name === 'Амир';
    }
    if (n.ride !== g.state.ride) this.onPhase(g, n, now);
    if (n.emote.n > g.state.emote.n && n.emote.kind) {
      g.anim.play(n.emote.kind);
      if (n.emote.kind === 'hug' || n.emote.kind === 'kiss') { g.settle = 0; this.combat?.burst(g.rig.root.position, n.emote.kind === 'kiss' ? 22 : 12, 3.6, '#ff8fb0'); this.sfx.good(); }
    }
    g.state = n;
    g.track.push(now, n);
  }

  /** Реакция на переход автомата: звук, счётчики, начальные условия полёта. */
  private onPhase(g: Girl, n: NpcState, now: number) {
    const mine = n.owner === this.me;
    if (n.ride === 'inflating' && mine) {
      this.met.add(n.id);
      this.sfx.inflate();
      hud.set({ passenger: CAST[n.id].name, met: [...this.met] });
    }
    if (n.ride === 'floating') {
      const p = g.rig.root.position;
      Object.assign(g.float, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0 });
      g.aloft = (FLOAT_MS - n.left) / 1000;
      if (mine) { this.rideEnd = now + n.left; this.lastTick = 99; }
    }
    if (g.state.ride === 'floating') {
      g.settle = 0;
      if (mine) { this.sfx.release(); this.social?.ride(n.id, this.rideEnd - now < 600); }
    }
  }

  // ---------- кадр ----------

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.freeze = Math.max(0, this.freeze - dt);
    const slow = this.freeze > 0 ? dt * 0.12 : dt;
    this.time += dt;
    if (this.hero) this.updatePlayer(dt, slow);
    this.updateRemotes(slow, now);
    this.updateGirls(dt, now);
    this.updateCamera(dt);
    this.clouds.rotation.y = this.time * 0.004;
    // Тень двигается по сетке, чтобы её края не дрожали.
    const sx = Math.round(this.focus.x), sy = Math.round(this.focus.y), sz = Math.round(this.focus.z);
    this.sun.target.position.set(sx, sy, sz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 75);
    // Тени обновляем через кадр: на глаз незаметно, а сцена рисуется почти вдвое реже.
    this.renderer.shadowMap.needsUpdate = this.frame++ % 2 === 0;
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
    this.combat?.update(slow, (el, at) => this.place(el, at, 0, 30));
    this.updateHud(now, dt);
  };

  private updatePlayer(dt: number, slow: number) {
    const b = this.body, { rig, anim } = this.hero!;
    const talkTo = this.girls[this.social?.talking ?? -1];
    if (this.firing) this.attack();
    this.slide = Math.max(0, this.slide - dt);
    const on = (c: string) => (!talkTo && !this.down && !this.hero!.anim.embracing && this.keys.has(c) ? 1 : 0);
    const f = on('KeyW') - on('KeyS'), s = on('KeyD') - on('KeyA');
    const len = Math.hypot(f, s) || 1;
    const max = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? RUN * this.stats.speed : WALK * this.stats.speed;
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
    const tx = ((fx * f - fz * s) / len) * max, tz = ((fz * f + fx * s) / len) * max;
    const moving = f !== 0 || s !== 0;
    const lift = this.myRide()?.state.ride === 'floating';

    const wasAir = !b.grounded;
    this.coyote = b.grounded ? COYOTE : this.coyote - dt;
    this.jumpWish -= dt;
    if (on('Space') && b.grounded) this.jumpWish = Math.max(this.jumpWish, 0.01);
    if (this.jumpWish > 0 && this.coyote > 0) {
      b.vy = (lift ? JUMP * 1.35 : JUMP) * this.stats.jump;
      this.jumpWish = this.coyote = 0;
      this.sfx.jump();
      const rider = this.myRide();
      if (rider?.state.ride === 'floating') this.social?.rideJump(rider.state.id);
    }

    if (b.grounded) this.airJump = this.stats.doubleJump;
    else if (this.jumpWish > 0 && this.airJump && this.coyote <= 0) {
      this.airJump = false;
      this.jumpWish = 0;
      b.vy = JUMP * 0.95;
      this.sfx.jump();
    }

    const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
    const h = dt / steps;
    let grounded = false, impact = 0;
    for (let i = 0; i < steps; i++) {
      const k = this.slide > 0 ? 1.5 : b.grounded || i === 0 && !wasAir ? (moving ? 14 : 16) : 5;
      b.vx = damp(b.vx, tx, k, h);
      b.vz = damp(b.vz, tz, k, h);
      // С шаром падаем мягче — это и есть бонус от пассажирки.
      b.vy = Math.max(lift ? -4 : -32, b.vy - GRAVITY * h);
      const fall = b.vy;
      this.pushFromGirls(h);
      moveBody(this.world, b, h);
      if (b.grounded) { grounded = true; impact = Math.min(impact, fall); }
    }
    b.grounded = grounded;
    if (wasAir && grounded && impact < -13) this.social?.fell(this.nearby());
    if (wasAir && grounded && impact < -5) { anim.land(-impact * 0.011); this.sfx.step(); }
    this.airborne = !grounded && this.coyote <= 0;

    if (b.y < -4) { const p = this.world.freeSpot(CENTER, CENTER); Object.assign(b, p, { vx: 0, vy: 0, vz: 0 }); this.net!.send({ t: 'respawn' }); }

    if (moving) {
      const want = Math.atan2(tx, tz);
      this.heading += wrap(want - this.heading) * (1 - Math.exp(-13 * dt));
    }
    if (talkTo) {
      // Поворачиваемся друг к другу, камера заходит сбоку, чтобы было видно лицо собеседницы.
      const p = talkTo.rig.root.position, dir = Math.atan2(p.x - b.x, p.z - b.z);
      this.heading += wrap(dir - this.heading) * (1 - Math.exp(-9 * dt));
      this.camYaw += wrap(dir + 0.55 - this.camYaw) * (1 - Math.exp(-3 * dt));
      this.camPitch = damp(this.camPitch, 0.2, 3, dt);
    }
    rig.root.position.set(b.x, b.y, b.z);
    rig.root.rotation.y = this.heading;
    anim.headYaw = moving ? 0 : wrap(this.camYaw - this.heading) * 0.6;
    if (anim.update(slow, Math.hypot(b.vx, b.vz), this.airborne)) this.sfx.step();

    this.sendIn -= dt;
    if (this.sendIn <= 0) {
      this.sendIn = TICK_MS / 1000;
      const f = (n: number) => Math.round(n * 100) / 100, now = performance.now();
      const move = { t: 'move' as const, x: f(b.x), y: f(b.y), z: f(b.z), yaw: f(wrap(this.heading)), air: this.airborne }, key = JSON.stringify(move);
      if (key !== this.sent || now - this.sentAt > 1000) { this.net!.send(move); this.sent = key; this.sentAt = now; }
    }
  }

  /** Сквозь девушек пройти нельзя: мягко выталкиваем, стены при этом проверит moveBody. */
  private pushFromGirls(dt: number) {
    const b = this.body;
    for (const g of this.girls) {
      if (!g || g.state.ride === 'floating' || g.anim.embracing) continue;
      const p = g.rig.root.position;
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > 0.75 || Math.abs(p.y - b.y) > 1.7) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      const into = b.vx * nx + b.vz * nz;
      const out = Math.min(4, (0.75 - d) / dt * 0.3);
      if (into >= out) continue;
      // Гасим движение внутрь и добавляем скольжение вбок, чтобы не упираться лбом.
      const slip = Math.min(3, Math.max(0, -into)) * (b.vz * nx - b.vx * nz >= 0 ? 1 : -1);
      b.vx += nx * (out - into) - nz * slip * 0.35;
      b.vz += nz * (out - into) + nx * slip * 0.35;
    }
  }

  private updateRemotes(dt: number, now: number) {
    for (const r of this.remotes.values()) {
      const s = r.track.sample(now), root = r.rig.root;
      root.position.set(s.x, s.y, s.z);
      root.rotation.y = s.yaw;
      r.speed = this.speedOf(r.prev, root.position, r.speed, dt);
      if (!this.detail(r.rig)) continue;
      r.anim.update(dt, r.speed, r.state.air);
    }
  }

  /** Дальних не рисуем, средних рисуем без тени. false — анимацию можно не считать. */
  private detail(rig: Rig): boolean {
    const d = rig.root.position.distanceTo(this.camera.position);
    rig.root.visible = d < 95;
    const shadow = d < 32;
    if (rig.root.userData.shadow !== shadow) {
      rig.root.userData.shadow = shadow;
      rig.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = shadow; });
    }
    return d < 60;
  }

  private speedOf(prev: THREE.Vector3, cur: THREE.Vector3, old: number, dt: number) {
    const v = dt > 0 ? Math.min(9, Math.hypot(cur.x - prev.x, cur.z - prev.z) / dt) : 0;
    prev.copy(cur);
    return damp(old, v, 14, dt);
  }

  private updateGirls(dt: number, now: number) {
    for (const g of this.girls) {
      if (!g) continue;
      const root = g.rig.root, s = g.track.sample(now);
      const ride = g.state.ride;
      const owner = ride === 'floating' || g.state.mode === 'talk' || ride === 'inflating' ? this.playerRig(g.state.owner) : undefined;
      if (owner && ride === 'floating') {
        // Та же физика, что на сервере, но от позиции игрока в этом кадре — без сетевой задержки и дрожания.
        g.aloft += dt;
        const steps = Math.max(1, Math.ceil(dt * 60));
        for (let i = 0; i < steps; i++) stepTether(this.world, g.float, owner.root.position, owner.root.rotation.y, g.aloft, dt / steps);
        root.position.set(g.float.x, g.float.y + Math.sin(this.time * 2.3) * 0.05, g.float.z);
        // Сидит лицом к камере, чтобы было видно, кто комментирует.
        root.rotation.y += wrap(owner.root.rotation.y + Math.PI - root.rotation.y) * (1 - Math.exp(-4 * dt));
        root.rotation.z = Math.sin(this.time * 1.7) * 0.05;
      } else if (g.anim.embracing && this.playerRig(g.state.emote.who ?? 0)) {
        // Лицом к лицу, вплотную к плечам: только обнимашки.
        const p = this.playerRig(g.state.emote.who!)!.root, dx = root.position.x - p.position.x, dz = root.position.z - p.position.z;
        const a = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : p.rotation.y, k = 1 - Math.exp(-9 * dt);
        const at = new THREE.Vector3(p.position.x + Math.sin(a) * 0.52, p.position.y, p.position.z + Math.cos(a) * 0.52);
        root.position.lerp(at, k);
        root.rotation.y += wrap(a + Math.PI - root.rotation.y) * k;
        if (g.state.emote.who === this.me) this.heading += wrap(a - this.heading) * k;
        else p.rotation.y = a;
        g.settle = 0;
      } else {
        g.settle += dt;
        root.rotation.z = damp(root.rotation.z, 0, 6, dt);
        const jump = Math.hypot(s.x - root.position.x, s.y - root.position.y, s.z - root.position.z) > 8;
        const k = jump ? 1 : 1 - Math.exp(-(3 + Math.min(1, g.settle / 0.8) * 17) * dt);
        root.position.lerp(new THREE.Vector3(s.x, s.y, s.z), k);
        root.rotation.y += wrap(s.yaw - root.rotation.y) * k;
      }
      g.speed = this.speedOf(g.prev, root.position, g.speed, dt);
      if (!this.detail(g.rig) && ride === 'idle') continue;
      const seated = ride === 'floating' || ride === 'returning';
      const look = g.state.mode === 'notice' || g.state.mode === 'follow' || g.state.mode === 'talk' || ride === 'inflating' ? this.playerRig(g.state.owner) : undefined;
      g.anim.headYaw = look
        ? wrap(Math.atan2(look.root.position.x - root.position.x, look.root.position.z - root.position.z) - root.rotation.y)
        : Math.sin(this.time * 0.6 + g.state.id * 2) * 0.35;
      g.anim.update(dt, seated ? 0 : g.speed, false, seated, ride === 'floating' && !!g.state.say);
      if (g.rig.blush) g.rig.blush.visible = g.anim.blushing || this.social?.mood(g.state.id) === 'embarrassed';
      g.view.update(dt, ride, owner?.anchor);
    }
  }

  /** Девушка, привязанная сейчас ко мне. Единственный источник фазы — состояние с сервера. */
  private myRide() {
    return this.me && this.net ? this.girls.find((g) => g && g.state.ride !== 'idle' && g.state.owner === this.me) : undefined;
  }

  private playerRig(id: number): Rig | undefined {
    return id === this.me ? this.hero?.rig : this.remotes.get(id)?.rig;
  }

  private updateCamera(dt: number) {
    const b = this.body;
    const lift = this.myRide()?.state.ride === 'floating';
    this.focus.set(damp(this.focus.x, b.x, 16, dt), damp(this.focus.y, b.y + (lift ? 2.5 : (this.social?.talking ?? -1) >= 0 ? 0.55 : 1.75), 10, dt), damp(this.focus.z, b.z, 16, dt));
    const cp = Math.cos(this.camPitch);
    const back = new THREE.Vector3(-Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp);
    const want = lift ? 8.6 : (this.social?.talking ?? -1) >= 0 ? 4 : 5.6;
    const free = this.clearance(this.focus, back, want);
    // К стене прижимаемся сразу, отъезжаем плавно.
    this.camDist = free < this.camDist ? damp(this.camDist, free, 30, dt) : damp(this.camDist, free, 5, dt);
    const play = this.focus.clone().addScaledVector(back, Math.min(this.camDist, free + 0.1));

    const v = this.blend.v;
    if (v < 1) {
      const a = this.time * 0.07 + 0.6;
      const menu = new THREE.Vector3(CENTER + Math.sin(a) * 34, 47, CENTER + Math.cos(a) * 34);
      this.camera.position.lerpVectors(menu, play, v);
      this.camera.lookAt(new THREE.Vector3(CENTER, 29, CENTER).lerp(this.focus, v));
    } else {
      this.camera.position.copy(play);
      this.camera.lookAt(this.focus);
    }
    this.shake = damp(this.shake, 0, 7, dt);
    if (this.shake > 0.01) {
      this.camera.position.x += Math.sin(this.time * 71) * this.shake * 0.35;
      this.camera.position.y += Math.sin(this.time * 93) * this.shake * 0.35;
      this.camera.rotation.z += Math.sin(this.time * 57) * this.shake * 0.05;
    }
    const fast = Math.hypot(b.vx, b.vz) > WALK + 0.8;
    const fov = damp(this.camera.fov, fast ? 69 : 62, 6, dt);
    if (Math.abs(fov - this.camera.fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  /** Сколько блоков от точки до ближайшей преграды по лучу (с запасом на ширину камеры). */
  private clearance(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    const r = 0.18;
    for (let d = 0.2; d <= max; d += 0.1) {
      const x = from.x + dir.x * d, y = from.y + dir.y * d, z = from.z + dir.z * d;
      for (const ox of [-r, r]) for (const oy of [-r, r]) for (const oz of [-r, r]) {
        if (this.world.get(Math.floor(x + ox), Math.floor(y + oy), Math.floor(z + oz))) return Math.max(0.6, d - 0.15);
      }
    }
    return max;
  }

  // ---------- интерфейс ----------

  /** Кого выбирает игрок: среди свободных девушек рядом важнее та, на которую смотрит камера. */
  private pick(range: number): Girl | undefined {
    const b = this.body;
    let best: Girl | undefined, low = Infinity;
    for (const g of this.girls) {
      if (!g || g.state.ride !== 'idle' || (g.state.mode === 'talk' && g.state.owner !== this.me)) continue;
      const p = g.rig.root.position, dx = p.x - b.x, dz = p.z - b.z;
      const dist = Math.hypot(dx, p.y - b.y, dz);
      if (dist > range) continue;
      const score = dist + Math.abs(wrap(Math.atan2(dx, dz) - this.camYaw)) * 2;
      if (score < low) { low = score; best = g; }
    }
    return best;
  }

  /** Ближайшая девушка без шара. */
  private closest() {
    const b = this.body;
    let best: Girl | undefined, dist = Infinity;
    for (const g of this.girls) {
      if (!g || g.state.ride !== 'idle') continue;
      const p = g.rig.root.position;
      const d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
      if (d < dist) { dist = d; best = g; }
    }
    return best && { girl: best, dist };
  }

  private target() {
    if (this.myRide() || this.cooldownEnd > performance.now()) return undefined;
    return this.pick(INTERACT_RANGE);
  }

  private label(cls: string) {
    const el = document.createElement('div');
    el.className = `label ${cls}`;
    this.labels.append(el);
    return el;
  }

  private place(el: HTMLElement, at: THREE.Vector3, up: number, range: number, show = true) {
    if (!show) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
    const v = this.tmp.set(at.x, at.y + up, at.z);
    const far = v.distanceTo(this.camera.position);
    v.project(this.camera);
    const visible = far < range && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    const display = visible ? 'block' : 'none';
    if (el.style.display !== display) el.style.display = display;
    if (!visible) return;
    const { w, h } = this.view;
    el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
    el.style.opacity = String(THREE.MathUtils.clamp((range - far) / 4, 0, 1));
  }

  private updateLabels() {
    const play = this.blend.v > 0.9;
    for (const r of this.remotes.values()) this.place(r.label, r.rig.root.position, 2.15, 40, play);
    for (const g of this.girls) {
      if (!g) continue;
      const p = g.rig.root.position, id = g.state.id;
      const bark = this.social?.barks.get(id);
      const text = this.social?.talking === id ? '' : g.state.say || (bark && bark.until > performance.now() ? bark.text : '');
      const say = !!text;
      if (say && g.bubble.textContent !== text) g.bubble.textContent = text;
      this.place(g.tag, p, 2.12, 16, play && !say && this.social?.talking !== id && g.state.ride !== 'floating');
      this.place(g.bubble, p, g.state.ride === 'floating' ? 1.95 : 2.15, 22, play && say);
    }
  }

  private updateHud(now: number, dt: number) {
    this.frames++;
    if (now - this.fpsFrom >= 500) {
      const fps = Math.round((this.frames * 1000) / (now - this.fpsFrom));
      this.frames = 0;
      this.fpsFrom = now;
      hud.set({ fps });
      // Слабая видеокарта: ступенчато снижаем разрешение рендера.
      this.lowFps = fps < 38 && !document.hidden ? this.lowFps + 1 : 0;
      const ratio = this.renderer.getPixelRatio();
      if (this.lowFps >= 8 && ratio <= 0.75 && this.sun.castShadow) {
        this.sun.castShadow = false;
        this.lowFps = 0;
      } else if (this.lowFps >= 4 && ratio > 0.75) {
        this.renderer.setPixelRatio(Math.max(0.75, ratio - 0.25));
        this.resize();
        this.lowFps = 0;
      }
    }
    this.hudIn -= dt;
    if (this.hudIn > 0 || !this.net) return;
    this.hudIn = 0.05;
    this.social?.update(0.05, this.body, Math.hypot(this.body.vx, this.body.vz), this.nearby(), this.partner()?.state.id ?? -1);
    const t = performance.now(), wait = (at: number) => Math.ceil(Math.max(0, at - t) / 1000);
    const r = rpg.get();
    if (r.throwIn !== wait(this.throwAt) || r.dashIn !== wait(this.dashAt)) rpg.set({ throwIn: wait(this.throwAt), dashIn: wait(this.dashAt) });
    const c = this.closest();
    const ride = this.myRide()?.state.ride ?? 'idle';
    const left = ride === 'floating' ? Math.max(0, (this.rideEnd - now) / 1000) : 0;
    const sec = Math.ceil(left);
    if (sec > 0 && sec <= 3 && sec < this.lastTick) this.sfx.tick();
    this.lastTick = sec || 99;
    hud.set({
      distance: c ? Math.round(c.dist * 10) / 10 : null,
      nearName: c ? CAST[c.girl.state.id].name : '',
      canInteract: !!this.target() && (this.social?.talking ?? -1) < 0,
      ride,
      cooldown: ride === 'idle' ? Math.ceil(Math.max(0, this.cooldownEnd - now) / 1000) : 0,
      timeLeft: Math.round(left * 10) / 10,
    });
  }

  /** Состояние для автотестов (?debug). */
  debug() {
    const { x, y, z, grounded, vx, vz } = this.body;
    return {
      me: this.me, x, y, z, grounded, speed: Math.hypot(vx, vz), heading: this.heading, camYaw: this.camYaw, maxY: HEIGHT,
      cam: this.camera.position.toArray(), legL: this.hero?.rig.legL.rotation.x ?? 0,
      ground: this.world.groundAt(Math.floor(x), Math.floor(z)) + 1,
      remotes: [...this.remotes.values()].map((r) => ({ name: r.state.name, p: r.rig.root.position.toArray() })),
      girls: this.girls.map((g) => ({ id: g.state.id, mode: g.state.mode, ride: g.state.ride, say: g.state.say, owner: g.state.owner, left: g.state.left, p: g.rig.root.position.toArray(), leg: g.rig.legL.rotation.x, yaw: g.rig.root.rotation.y })),
    };
  }

  warp(x: number, z: number, yaw = this.camYaw) { Object.assign(this.body, this.world.freeSpot(x, z)); this.camYaw = yaw; }
}
