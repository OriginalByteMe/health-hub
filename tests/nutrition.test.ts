import { describe, expect, it } from 'vitest';
import { biggestUnknown, kcalRange, totals } from '../shared/nutrition.ts';
import type { Item } from '../shared/nutrition.ts';
import { matchFood, searchFoods } from '../server/foods.ts';
import { dailyBurn, suggest } from '../web/src/burn.ts';
import { shiftDay } from '../web/src/day.ts';

const item = (name: string, grams: number, kcal: number, err: number, amountSource: Item['amountSource'] = 'photo'): Item => ({
  name, grams, err, amountSource, numbersFrom: 'usda', per100: { kcal, protein: 10, carbs: 0, fat: 0 },
});
const bowl = [item('Chicken', 150, 200, 0.05, 'label'), item('Rice', 180, 130, 0.25), item('Oil', 10, 884, 0.2, 'told')];

describe('sums', () => {
  it('adds ingredients and takes the share that was eaten', () => {
    expect(totals(bowl).kcal).toBeCloseTo(300 + 234 + 88.4);
    expect(totals(bowl, 1 / 4).kcal).toBeCloseTo(622.4 / 4);
    expect(totals(bowl).protein).toBeCloseTo(34);
  });
  it('gives a range around the total', () => {
    expect(kcalRange(bowl)).toEqual({ low: 530, high: 710 });
  });
  it('points at the ingredient worth weighing, and stops once it is weighed', () => {
    expect(biggestUnknown(bowl)).toBe(1);
    expect(biggestUnknown(bowl.map((i) => ({ ...i, amountSource: 'weighed' as const })))).toBe(-1);
  });
});

describe('USDA foods', () => {
  it.each([
    ['rice white long-grain cooked', 130, /^Rice, white, long-grain.*cooked/],
    ['chicken thigh meat only cooked roasted', 180, /^Chicken.*thigh.*cooked/],
    ['olive oil', 884, /olive/i],
    ['broccoli cooked boiled', 35, /^Broccoli, cooked/],
    ['egg whole raw', 143, /^Egg, whole, raw/],
    ['banana raw', 89, /^Bananas, raw/],
    ['pasta cooked', 157, /^(Pasta|Spaghetti|Macaroni|Noodles).*cooked/],
    ['yoghurt greek plain nonfat', 59, /^Yogurt, Greek, plain, nonfat/],
    ['oats rolled dry', 379, /oats/i],
    ['jasmine rice cooked', 130, /^Rice, white.*cooked/],
    ['ketchup', 101, /^Catsup/],
  ])('finds %s', (query, kcal, name) => {
    expect(matchFood(query, { kcal, protein: 0, carbs: 0, fat: 0 })?.name).toMatch(name);
  });
  it('refuses a match whose calories are far off', () => {
    expect(matchFood('rice white cooked', { kcal: 900, protein: 0, carbs: 0, fat: 0 })).toBeNull();
  });
  it('returns nothing for nonsense', () => {
    expect(searchFoods('zzqqx')).toEqual([]);
    expect(searchFoods('  ')).toEqual([]);
  });
});

describe('goals', () => {
  it('follows Mifflin-St Jeor', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780, times 1.2 = 2136
    expect(dailyBurn({ sex: 'male', age: 30, height: 180, weight: 80, activity: 1.2 })).toBe(2140);
  });
  it('never suggests less than the floor', () => {
    expect(suggest({ sex: 'female', age: 60, height: 155, weight: 50, activity: 1.2 }, 450).kcal).toBeGreaterThanOrEqual(1200);
  });
});

it('moves over month ends', () => {
  expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
});
