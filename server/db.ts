import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { totals } from '../shared/nutrition.ts';
import type { Goals, Item, Meal, MealInput, Recipe, RecipeInput, Slot } from '../shared/nutrition.ts';

/** Everything the app stores. Async, so a hosted database can take SQLite's place. */
export interface Store {
  goals(): Promise<Goals | null>;
  setGoals(goals: Goals): Promise<void>;
  meals(date: string): Promise<Meal[]>;
  addMeal(meal: MealInput): Promise<number>;
  updateMeal(id: number, meal: MealInput): Promise<boolean>;
  deleteMeal(id: number): Promise<boolean>;
  recipes(): Promise<Recipe[]>;
  addRecipe(recipe: RecipeInput): Promise<number>;
  deleteRecipe(id: number): Promise<boolean>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kcal REAL NOT NULL, protein REAL NOT NULL, burn REAL
);
CREATE TABLE IF NOT EXISTS meals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL, slot TEXT NOT NULL, name TEXT NOT NULL, notes TEXT NOT NULL,
  items TEXT NOT NULL, servings REAL NOT NULL, eaten REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS meals_date ON meals (date);
CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, notes TEXT NOT NULL, items TEXT NOT NULL, servings REAL NOT NULL
);
`;

type RecipeRow = { id: number; name: string; notes: string; items: string; servings: number };
type MealRow = RecipeRow & { date: string; slot: Slot; eaten: number };

export function openStore(path: string): Store & { close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);

  return {
    async goals() {
      const row = db.prepare('SELECT kcal, protein, burn FROM goals').get();
      return row ? ({ ...row } as Goals) : null;
    },
    async setGoals(g) {
      db.prepare('INSERT OR REPLACE INTO goals (id, kcal, protein, burn) VALUES (1, ?, ?, ?)').run(g.kcal, g.protein, g.burn);
    },
    async meals(date) {
      const rows = db.prepare('SELECT * FROM meals WHERE date = ? ORDER BY id').all(date) as MealRow[];
      return rows.map((r) => {
        const items = JSON.parse(r.items) as Item[];
        return { ...r, items, totals: totals(items, r.eaten / r.servings) };
      });
    },
    async addMeal(m) {
      const done = db
        .prepare('INSERT INTO meals (date, slot, name, notes, items, servings, eaten) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(m.date, m.slot, m.name, m.notes, JSON.stringify(m.items), m.servings, m.eaten);
      return Number(done.lastInsertRowid);
    },
    async updateMeal(id, m) {
      const done = db
        .prepare('UPDATE meals SET date = ?, slot = ?, name = ?, notes = ?, items = ?, servings = ?, eaten = ? WHERE id = ?')
        .run(m.date, m.slot, m.name, m.notes, JSON.stringify(m.items), m.servings, m.eaten, id);
      return done.changes > 0;
    },
    async deleteMeal(id) {
      return db.prepare('DELETE FROM meals WHERE id = ?').run(id).changes > 0;
    },
    async recipes() {
      const rows = db.prepare('SELECT * FROM recipes ORDER BY name COLLATE NOCASE').all() as RecipeRow[];
      return rows.map((r) => {
        const items = JSON.parse(r.items) as Item[];
        return { ...r, items, perServing: totals(items, 1 / r.servings) };
      });
    },
    async addRecipe(r) {
      const done = db
        .prepare('INSERT INTO recipes (name, notes, items, servings) VALUES (?, ?, ?, ?)')
        .run(r.name, r.notes, JSON.stringify(r.items), r.servings);
      return Number(done.lastInsertRowid);
    },
    async deleteRecipe(id) {
      return db.prepare('DELETE FROM recipes WHERE id = ?').run(id).changes > 0;
    },
    close: () => db.close(),
  };
}
