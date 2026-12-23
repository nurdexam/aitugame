/** Места для целей «привести компаньона»: смещение от центра острова и радиус. */
export const PLACES: Record<string, { label: string; at: [number, number]; radius: number }> = {
  workshop: { label: 'мастерская', at: [13, -11], radius: 5 },
  plaza: { label: 'площадь', at: [0, 0], radius: 5 },
  edge: { label: 'край острова', at: [37, -2], radius: 6 },
  grove: { label: 'роща', at: [-22, 20], radius: 6 },
};
