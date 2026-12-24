export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset {
  label: string; ratio: number; shadow: number; pbr: boolean; /** дальность подробных деревьев и людей */ near: number; clouds: number; anisotropy: number; /** сторона текстуры */ tex: number; far: number;
  /** свечение, сглаживание и цветокоррекция */ post: boolean; /** мягкие тени в углах */ ao: boolean; /** отражения настоящего города */ mirror: boolean; /** пучков травы */ grass: number; /** фонарей, которые по-настоящему светят */ lamps: number;
}
/** low — для встроенной графики: простой свет, без теней и эффектов. */
export const PRESETS: Record<Quality, Preset> = {
  low: { label: 'Низкая', ratio: 1, shadow: 0, pbr: false, near: 14, clouds: 2, anisotropy: 2, tex: 256, far: 520, post: false, ao: false, mirror: false, grass: 0, lamps: 0 },
  medium: { label: 'Средняя', ratio: 1, shadow: 2048, pbr: true, near: 30, clouds: 3, anisotropy: 4, tex: 512, far: 1000, post: true, ao: false, mirror: false, grass: 3500, lamps: 2 },
  high: { label: 'Высокая', ratio: 1.5, shadow: 3072, pbr: true, near: 45, clouds: 4, anisotropy: 8, tex: 512, far: 1500, post: true, ao: true, mirror: true, grass: 9000, lamps: 4 },
  ultra: { label: 'Ультра', ratio: 2, shadow: 4096, pbr: true, near: 65, clouds: 5, anisotropy: 16, tex: 512, far: 2000, post: true, ao: true, mirror: true, grass: 18000, lamps: 6 },
};
const KEY = 'anon-skies:quality';
export function readQuality(): Quality {
  try { const q = localStorage.getItem(KEY); if (q && q in PRESETS) return q as Quality; } catch { /* по умолчанию */ }
  return 'medium';
}
export function writeQuality(q: Quality) { try { localStorage.setItem(KEY, q); } catch { /* приватный режим */ } }
