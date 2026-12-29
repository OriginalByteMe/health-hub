// Builds server/foods.json from the USDA SR28 release (public domain).
// Usage: node scripts/build-foods.mjs <folder with FOOD_DES.txt and NUT_DATA.txt>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Give the folder that holds FOOD_DES.txt and NUT_DATA.txt');

const rows = (file) =>
  readFileSync(join(dir, file), 'latin1')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split('^').map((cell) => cell.replace(/^~|~$/g, '')));

// USDA nutrient numbers: energy (kcal), protein, carbohydrate, fat
const WANTED = { 208: 0, 203: 1, 205: 2, 204: 3 };
// Baby foods and regional indigenous foods crowd out everyday matches in search
const SKIP_GROUPS = new Set(['0300', '3500']);

const nutrients = new Map();
for (const [id, nutrient, amount] of rows('NUT_DATA.txt')) {
  if (!(nutrient in WANTED)) continue;
  if (!nutrients.has(id)) nutrients.set(id, [null, null, null, null]);
  nutrients.get(id)[WANTED[nutrient]] = Number(amount);
}

// Each row: [USDA id, name, kcal, protein g, carbs g, fat g], all per 100 g
const foods = [];
for (const [id, group, name] of rows('FOOD_DES.txt')) {
  const n = nutrients.get(id);
  if (SKIP_GROUPS.has(group) || !n || n.some((v) => v === null || Number.isNaN(v))) continue;
  foods.push([id, name, ...n]);
}

const out = new URL('../server/foods.json', import.meta.url);
writeFileSync(out, '[\n' + foods.map((f) => JSON.stringify(f)).join(',\n') + '\n]\n');
console.log(`${foods.length} foods written`);
