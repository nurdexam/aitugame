/** Типизированная шина событий: логика сообщает, а интерфейс и аниматор подписываются. */
export class EventBus<M extends object> {
  private map = new Map<keyof M, Set<(e: never) => void>>();

  on<K extends keyof M>(type: K, fn: (e: M[K]) => void): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn as (e: never) => void);
    return () => { set.delete(fn as (e: never) => void); };
  }

  emit<K extends keyof M>(type: K, e: M[K]) {
    for (const fn of [...(this.map.get(type) ?? [])]) (fn as (e: M[K]) => void)(e);
  }

  clear() { this.map.clear(); }
}
