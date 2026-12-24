const s = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface Weather { rain: number; cloud: number; wet: number }
/** Погода зависит только от времени сервера, поэтому у всех одинаковая: примерно раз в полчаса идёт дождь. */
export function weather(ms: number): Weather {
  const t = (ms / 60_000) % 34;
  return { cloud: s(16, 20, t) * (1 - s(27, 31, t)), rain: s(20, 21.5, t) * (1 - s(26, 27.5, t)), wet: s(20.2, 21.8, t) * (1 - s(28, 32, t)) };
}
