import { parseIsoDate, isoDate } from '../../domain/util';

export const fmtKcal = (v: number) => Math.round(v).toLocaleString('en-US');
export const fmtG = (v: number) => `${Math.round(v)} g`;
export const fmt1 = (v: number) => String(Math.round(v * 10) / 10);

export function parseNum(text: string | number | undefined | null): number | undefined {
  if (text === undefined || text === null || text === '') return undefined;
  const v = typeof text === 'number' ? text : parseFloat(String(text).replace(',', '.'));
  return Number.isFinite(v) ? v : undefined;
}

export function shiftDay(date: string, days: number): string {
  const d = parseIsoDate(date);
  return isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

/** "Today", "Yesterday", or a short weekday + date. */
export function dayLabel(date: string, today = isoDate(new Date())): string {
  if (date === today) return 'Today';
  if (date === shiftDay(today, -1)) return 'Yesterday';
  if (date === shiftDay(today, 1)) return 'Tomorrow';
  return parseIsoDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
