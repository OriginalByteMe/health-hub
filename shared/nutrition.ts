// Types and sums used by both the server and the website.

export type Nutrients = { kcal: number; protein: number; carbs: number; fat: number };

/** How we know the amount in grams. */
export type AmountSource = 'weighed' | 'label' | 'told' | 'photo';
/** Where the nutrition numbers per 100 g come from. */
export type NumbersFrom = 'usda' | 'label' | 'ai';

export type Item = {
  name: string;
  grams: number;
  /** Uncertainty in grams as a share of the amount: 0.25 means give or take 25%. */
  err: number;
  amountSource: AmountSource;
  per100: Nutrients;
  numbersFrom: NumbersFrom;
  /** Name of the matched USDA food, when numbersFrom is 'usda'. */
  matched?: string | undefined;
};

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export type MealInput = {
  date: string;
  slot: Slot;
  name: string;
  notes: string;
  items: Item[];
  /** How many servings the listed ingredients make. */
  servings: number;
  /** How many of those servings were eaten. */
  eaten: number;
};
export type Meal = MealInput & { id: number; totals: Nutrients };

export type RecipeInput = Pick<MealInput, 'name' | 'notes' | 'items' | 'servings'>;
export type Recipe = RecipeInput & { id: number; perServing: Nutrients };

export type Goals = { kcal: number; protein: number; burn: number | null };
export type Food = { id: string; name: string; per100: Nutrients };
export type Status = { needsPassword: boolean; signedIn: boolean; aiReady: boolean };
export type Analysis = { name: string; servings: number; items: Item[]; question: string | null };

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export const itemKcal = (item: Item) => (item.grams * item.per100.kcal) / 100;

export const add = (a: Nutrients, b: Nutrients): Nutrients => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
});

export const scale = (n: Nutrients, by: number): Nutrients => ({
  kcal: n.kcal * by,
  protein: n.protein * by,
  carbs: n.carbs * by,
  fat: n.fat * by,
});

export const sum = (all: Nutrients[]) => all.reduce(add, ZERO);

/** Nutrition of the part that was eaten. */
export const totals = (items: Item[], share = 1) =>
  scale(sum(items.map((i) => scale(i.per100, i.grams / 100))), share);

/**
 * Likely calorie range. Adds every ingredient's uncertainty up in full, which is
 * deliberately cautious: photo guesses tend to be off in the same direction.
 */
export function kcalRange(items: Item[], share = 1) {
  const total = totals(items, share).kcal;
  const spread = items.reduce((s, i) => s + itemKcal(i) * i.err, 0) * share;
  const round = (n: number) => Math.round(n / 10) * 10;
  return { low: Math.max(0, round(total - spread)), high: round(total + spread) };
}

/** Index of the ingredient whose amount adds the most doubt, or -1 if none matters. */
export function biggestUnknown(items: Item[]) {
  let best = -1;
  let most = 20; // under 20 kcal of doubt is not worth getting the scale out for
  items.forEach((item, i) => {
    const doubt = itemKcal(item) * item.err;
    if (item.amountSource !== 'weighed' && doubt > most) [best, most] = [i, doubt];
  });
  return best;
}
