export type Body = { sex: 'female' | 'male'; age: number; height: number; weight: number; activity: number };

export const ACTIVITY = [
  [1.2, 'Mostly sitting'],
  [1.375, 'Light exercise 1 to 3 days a week'],
  [1.55, 'Exercise 3 to 5 days a week'],
  [1.725, 'Hard exercise most days'],
] as const;

/** Daily burn from the Mifflin-St Jeor equation times an activity factor. */
export function dailyBurn(b: Body) {
  const rest = 10 * b.weight + 6.25 * b.height - 5 * b.age + (b.sex === 'male' ? 5 : -161);
  return Math.round((rest * b.activity) / 10) * 10;
}

/** A target below the burn, never under the usual floor for eating without medical advice. */
export function suggest(b: Body, deficit: number) {
  const burn = dailyBurn(b);
  const kcal = Math.max(b.sex === 'male' ? 1500 : 1200, burn - deficit);
  return { burn, kcal: Math.min(kcal, burn), protein: Math.round((b.weight * 1.6) / 5) * 5 };
}
