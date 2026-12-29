import type { Slot } from '../../shared/nutrition.ts';

/** The phone's own date as YYYY-MM-DD. toISOString would give the UTC date. */
export function dateText(d = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const parse = (date: string) => new Date(`${date}T12:00:00`);

export function shiftDay(date: string, by: number) {
  const d = parse(date);
  d.setDate(d.getDate() + by);
  return dateText(d);
}

export function dayName(date: string) {
  const today = dateText();
  if (date === today) return 'Today';
  if (date === shiftDay(today, -1)) return 'Yesterday';
  return parse(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function slotNow(hour = new Date().getHours()): Slot {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

export const slotName = (s: Slot) => s[0]!.toUpperCase() + s.slice(1);
