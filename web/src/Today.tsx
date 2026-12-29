import { useEffect, useState } from 'react';
import type { Goals, Meal, Nutrients, Recipe } from '../../shared/nutrition.ts';
import { api } from './api.ts';
import { dateText, dayName, shiftDay, slotName } from './day.ts';
import { Plate, SLOT_COLOR } from './Plate.tsx';

const n = (v: number) => Math.round(v).toLocaleString();

type Props = {
  date: string;
  setDate: (date: string) => void;
  goals: Goals | null;
  onEdit: (meal: Meal) => void;
  onLog: () => void;
  onRecipe: (recipe: Recipe) => void;
};

export function TodayPage({ date, setDate, goals, onEdit, onLog, onRecipe }: Props) {
  const [day, setDay] = useState<{ date: string; meals: Meal[]; totals: Nutrients } | null>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setError('');
    api.day(date).then((d) => live && setDay({ date, ...d }), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [date]);
  useEffect(() => { api.recipes().then(setRecipes, () => {}); }, []);

  const shown = day?.date === date ? day : null;
  const meals = shown?.meals ?? [];
  const eaten = shown?.totals.kcal ?? 0;
  const isToday = date === dateText();

  return (
    <div className="today">
      <header className="beet">
        <div className="day">
          <button aria-label="Day before" onClick={() => setDate(shiftDay(date, -1))}>‹</button>
          <h1>{dayName(date)}</h1>
          <button aria-label="Day after" disabled={date >= dateText()} onClick={() => setDate(shiftDay(date, 1))}>›</button>
        </div>
        <Plate meals={meals} target={goals?.kcal ?? null} />
        <p>{summary(eaten, goals, isToday)}</p>
      </header>
      <main className="page">
        {error && <p role="alert" className="error">{error}</p>}
        {shown && !meals.length && <p className="muted">{isToday ? 'Nothing logged yet. Take a photo of your next meal, or just describe it.' : 'Nothing was logged on this day.'}</p>}
        {meals.length > 0 && (
          <ul className="rows">
            {meals.map((m) => (
              <li key={m.id}>
                <button className="row" onClick={() => onEdit(m)}>
                  <span className="dot" style={{ background: SLOT_COLOR[m.slot] }} />
                  <span className="grow"><b>{m.name}</b><small>{slotName(m.slot)}</small></span>
                  <span className="num">{n(m.totals.kcal)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown && (
          <section>
            <div className="split"><b>Protein</b><span className="muted">{n(shown.totals.protein)}{goals ? ` of ${n(goals.protein)}` : ''} g</span></div>
            {goals && <div className="bar"><div style={{ width: `${Math.min(100, (100 * shown.totals.protein) / Math.max(1, goals.protein))}%` }} /></div>}
            <p className="muted small">Carbs {n(shown.totals.carbs)} g, fat {n(shown.totals.fat)} g</p>
          </section>
        )}
        {recipes.length > 0 && (
          <section>
            <h2>Log a saved recipe</h2>
            <div className="chips">{recipes.slice(0, 6).map((r) => <button key={r.id} className="chip" onClick={() => onRecipe(r)}>{r.name}</button>)}</div>
          </section>
        )}
        <button className="main" onClick={onLog}>Log food</button>
      </main>
    </div>
  );
}

function summary(eaten: number, goals: Goals | null, isToday: boolean) {
  if (!goals) return <>Set your daily target under <a href="#goals">Goals</a> to see what you have left.</>;
  const count = `${n(eaten)} of ${n(goals.kcal)} kcal.`;
  if (!goals.burn) return count;
  if (isToday && eaten <= goals.kcal) {
    const gap = goals.burn - goals.kcal;
    return gap > 0 ? `${count} Staying within it keeps you about ${n(gap)} below what you burn.` : count;
  }
  const gap = goals.burn - eaten;
  return `${count} That is about ${n(Math.abs(gap))} ${gap >= 0 ? 'below' : 'above'} what you burn.`;
}
