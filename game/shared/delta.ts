/**
 * Экономия сети: положение и остальные данные едут отдельно и только если изменились.
 * Отставший или новый клиент получает полный снимок (full).
 */
interface Entity { id: number; x: number; y: number; z: number; yaw: number }
export type Pos = [id: number, x: number, y: number, z: number, yaw: number];
export interface Delta<T extends Entity> { p: Pos[]; i: Omit<T, 'x' | 'y' | 'z' | 'yaw'>[]; gone: number[]; full?: boolean }

const r = (n: number) => Math.round(n * 100) / 100;
function split<T extends Entity>(e: T) {
  const { x, y, z, yaw, ...info } = e;
  return { pos: [e.id, r(x), r(y), r(z), r(yaw)] as Pos, info };
}

export class DeltaEncoder<T extends Entity> {
  private last = new Map<number, { pos: string; info: string }>();

  next(list: T[]): Delta<T> {
    const d: Delta<T> = { p: [], i: [], gone: [] }, seen = new Set<number>();
    for (const e of list) {
      const { pos, info } = split(e), a = pos.join(), b = JSON.stringify(info), old = this.last.get(e.id);
      seen.add(e.id);
      if (old?.pos !== a) d.p.push(pos);
      if (old?.info !== b) d.i.push(info);
      this.last.set(e.id, { pos: a, info: b });
    }
    for (const id of this.last.keys()) if (!seen.has(id)) { d.gone.push(id); this.last.delete(id); }
    return d;
  }

  static full<T extends Entity>(list: T[]): Delta<T> {
    const parts = list.map(split);
    return { p: parts.map((x) => x.pos), i: parts.map((x) => x.info), gone: [], full: true };
  }
}

export class DeltaDecoder<T extends Entity> {
  private all = new Map<number, T>();

  /** Изменённые сущности становятся новыми объектами, поэтому старые можно сравнивать с новыми. */
  apply(d: Delta<T>): T[] {
    if (d.full) { const ids = new Set(d.i.map((i) => i.id)); for (const id of this.all.keys()) if (!ids.has(id)) this.all.delete(id); }
    for (const id of d.gone) this.all.delete(id);
    for (const i of d.i) this.all.set(i.id, { x: 0, y: 0, z: 0, yaw: 0, ...this.all.get(i.id), ...i } as T);
    for (const [id, x, y, z, yaw] of d.p) { const e = this.all.get(id); if (e) this.all.set(id, { ...e, x, y, z, yaw }); }
    return [...this.all.values()];
  }
}
