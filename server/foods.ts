import type { Food, Nutrients } from '../shared/nutrition.ts';
import raw from './foods.json' with { type: 'json' };

type Row = [id: string, name: string, kcal: number, protein: number, carbs: number, fat: number];

// Everyday names that USDA files under another word
const SYNONYMS: Record<string, string> = {
  yoghurt: 'yogurt', chilli: 'chili', ketchup: 'catsup', prawn: 'shrimp', courgette: 'zucchini',
  aubergine: 'eggplant', mince: 'ground', minced: 'ground', rocket: 'arugula', skimmed: 'nonfat',
};

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9%]+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '') : w))
    .map((w) => SYNONYMS[w] ?? w);

const foods = (raw as Row[]).map(([id, name, kcal, protein, carbs, fat]) => ({
  food: { id, name, per100: { kcal, protein, carbs, fat } } satisfies Food,
  words: words(name),
}));

const seenIn = new Map<string, number>();
for (const f of foods) for (const w of new Set(f.words)) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
/** Rare words say more about which food is meant than common ones like "cooked". */
const weight = (w: string) => {
  const seen = seenIn.get(w);
  // A word USDA never uses, like "jasmine", cannot be matched, so it should count for little
  // Capped, so one very rare word cannot outweigh the rest of the name
  return seen ? Math.min(4.5, Math.log(1 + foods.length / seen)) : 1;
};

export type Hit = { food: Food; coverage: number; score: number };

/** Best matches first. `coverage` is how much of the query, by weight, the name contains. */
export function searchFoods(query: string, limit = 20): Hit[] {
  const asked = [...new Set(words(query))];
  const all = asked.reduce((s, w) => s + weight(w), 0);
  if (!all) return [];
  const hits: Hit[] = [];
  for (const f of foods) {
    let got = 0;
    let lead = 0;
    asked.forEach((w, n) => {
      const exact = f.words.indexOf(w);
      const at = exact >= 0 ? exact : w.length > 2 ? f.words.findIndex((x) => x.startsWith(w)) : -1;
      if (at < 0) return;
      got += weight(w) * (exact >= 0 ? 1 : 0.8);
      // USDA names start with the food itself: "Rice, white, cooked"
      if (at === 0) lead = Math.max(lead, n === 0 ? 0.25 : 0.15);
    });
    if (!got) continue;
    const coverage = got / all;
    hits.push({ food: f.food, coverage, score: coverage + lead - f.words.length * 0.012 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Picks the USDA food for something the AI named. A name match alone can go wrong
 * (cooked rice against dry rice), so the calories must also be near what the AI
 * expects, and among good names the closest nutrition wins.
 */
export function matchFood(query: string, expected: Nutrients): Food | null {
  const slack = Math.max(20, expected.kcal * 0.25);
  const off = (a: Nutrients) =>
    Math.abs(a.kcal - expected.kcal) / Math.max(50, expected.kcal) +
    (Math.abs(a.protein - expected.protein) + Math.abs(a.carbs - expected.carbs) + Math.abs(a.fat - expected.fat)) / 100;
  let best: Food | null = null;
  let top = -Infinity;
  for (const { food, coverage, score } of searchFoods(query, 60)) {
    if (coverage < 0.5 || Math.abs(food.per100.kcal - expected.kcal) > slack) continue;
    const rank = score - off(food.per100);
    if (rank > top) [best, top] = [food, rank];
  }
  return best;
}
