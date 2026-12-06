export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

export interface PlateResult {
  perSide: number[];
  /** weight that couldn't be loaded with the available plates */
  remainder: number;
}

/** Greedy plate breakdown for one side of the bar. */
export function platesPerSide(total: number, bar = 20, plates = DEFAULT_PLATES): PlateResult {
  let side = (total - bar) / 2;
  if (side <= 0) return { perSide: [], remainder: Math.max(0, total - bar) };
  const sorted = [...plates].sort((a, b) => b - a);
  const perSide: number[] = [];
  for (const p of sorted) {
    while (side + 1e-9 >= p) {
      perSide.push(p);
      side -= p;
    }
  }
  return { perSide, remainder: Math.round(side * 2 * 100) / 100 };
}
