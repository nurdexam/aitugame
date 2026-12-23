import * as THREE from 'three';
import { CENTER, type World } from '../shared/world';
import { PLACES } from '../social/data/places';
import type { QuestManager } from '../social/quests';

interface Marker { key: string; quest: string; objective: string; kind: 'item' | 'place'; target: string; at: THREE.Vector3; radius: number; mesh: THREE.Group }

const beamGeo = new THREE.BoxGeometry(0.22, 14, 0.22).translate(0, 7, 0);
const itemGeo = new THREE.BoxGeometry(0.42, 0.42, 0.14);

/** Предметы и места активных квестов. Видны только этому игроку. */
export class QuestMarkers {
  private list: Marker[] = [];
  private taken = new Set<string>();
  private time = 0;

  constructor(private scene: THREE.Scene, private world: World, private quests: QuestManager) {}

  /** Приводит метки в соответствие со статусами квестов. */
  sync() {
    const want = new Map<string, Omit<Marker, 'mesh'> & { color: string }>();
    for (const q of this.quests.defs) {
      if (this.quests.status(q.id) !== 'active') continue;
      for (const o of q.objectives) {
        const left = o.count - this.quests.progress(q.id, o.id);
        if (left <= 0) continue;
        if (o.action === 'item' && q.item) {
          // После перезагрузки страницы помним число найденных, а не какие именно: лишние метки скрываем.
          const free = q.item.at.map((p, i) => ({ p, key: `${q.id}:${i}` })).filter((x) => !this.taken.has(x.key));
          for (const { p, key } of free.slice(-left)) want.set(key, { ...this.spot(p, 1.5), key, quest: q.id, objective: o.id, kind: 'item', target: o.target!, color: q.item.color });
        }
        const place = o.action === 'place' && o.target ? PLACES[o.target] : undefined;
        if (place) { const key = `${q.id}:${o.id}`; want.set(key, { ...this.spot(place.at, place.radius), key, quest: q.id, objective: o.id, kind: 'place', target: o.target!, color: '#ffcf5c' }); }
      }
    }
    this.list = this.list.filter((m) => want.has(m.key) || (this.drop(m), false));
    for (const [key, { color, ...m }] of want) if (!this.list.some((x) => x.key === key)) this.list.push({ ...m, mesh: this.build(m.kind, m.at, color) });
  }

  /** Возвращает метки, до которых игрок дотронулся. */
  update(dt: number, p: { x: number; y: number; z: number }): { kind: 'item' | 'place'; key: string; quest: string; target: string }[] {
    this.time += dt;
    const hit: Marker[] = [];
    for (const m of this.list) {
      const icon = m.mesh.children[1];
      if (icon) { icon.rotation.y = this.time * 2; icon.position.y = 0.7 + Math.sin(this.time * 3) * 0.12; }
      if (Math.hypot(p.x - m.at.x, p.z - m.at.z) < m.radius && Math.abs(p.y - m.at.y) < 4) hit.push(m);
    }
    return hit;
  }

  take(key: string) { this.taken.add(key); }
  forget() { this.taken.clear(); }

  dispose() { this.list.forEach((m) => this.drop(m)); this.list = []; }

  private spot([x, z]: [number, number], radius: number) {
    const s = this.world.freeSpot(CENTER + x, CENTER + z);
    return { at: new THREE.Vector3(s.x, s.y, s.z), radius };
  }

  private build(kind: 'item' | 'place', at: THREE.Vector3, color: string) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
    if (kind === 'place') beam.scale.set(3, 1.3, 3);
    g.add(beam);
    if (kind === 'item') {
      const icon = new THREE.Mesh(itemGeo, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45 }));
      icon.castShadow = true;
      g.add(icon);
    }
    g.position.copy(at);
    this.scene.add(g);
    return g;
  }

  private drop(m: Marker) {
    this.scene.remove(m.mesh);
    m.mesh.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
  }
}
