import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Goals } from '../../shared/nutrition.ts';
import { api } from './api.ts';
import { ACTIVITY, suggest } from './burn.ts';

type Props = { goals: Goals | null; onSaved: (goals: Goals) => void; canSignOut: boolean; onSignOut: () => void };

export function GoalsPage({ goals, onSaved, canSignOut, onSignOut }: Props) {
  const [kcal, setKcal] = useState(goals ? String(goals.kcal) : '');
  const [protein, setProtein] = useState(goals ? String(goals.protein) : '');
  const [burn, setBurn] = useState(goals?.burn ? String(goals.burn) : '');
  const [error, setError] = useState('');

  const estimate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => Number(f.get(k));
    const s = suggest({ sex: f.get('sex') as 'female' | 'male', age: num('age'), height: num('height'), weight: num('weight'), activity: num('activity') }, num('deficit'));
    setKcal(String(s.kcal));
    setProtein(String(s.protein));
    setBurn(String(s.burn));
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const next = { kcal: Number(kcal), protein: Number(protein), burn: burn ? Number(burn) : null };
    try {
      await api.setGoals(next);
      onSaved(next);
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <>
      <header className="beet left"><h1>Goals</h1><p>Your target for a normal day.</p></header>
      <main className="page columns">
        <form className="stack" onSubmit={save}>
          <label>Calories a day<input type="number" inputMode="numeric" min="800" max="10000" required value={kcal} onChange={(e) => setKcal(e.target.value)} /></label>
          <label>Protein a day, in grams<input type="number" inputMode="numeric" min="0" max="500" required value={protein} onChange={(e) => setProtein(e.target.value)} /></label>
          <label>Calories you burn a day, if you know<input type="number" inputMode="numeric" min="800" max="10000" value={burn} onChange={(e) => setBurn(e.target.value)} /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="main">Save goals</button>
          {canSignOut && <button type="button" className="plain" onClick={onSignOut}>Sign out</button>}
        </form>
        <form className="stack card" onSubmit={estimate}>
          <h2>Not sure? Estimate it</h2>
          <div className="pair">
            <label>Sex<select name="sex"><option value="female">Female</option><option value="male">Male</option></select></label>
            <label>Age<input name="age" type="number" inputMode="numeric" min="18" max="100" required /></label>
          </div>
          <div className="pair">
            <label>Height, cm<input name="height" type="number" inputMode="numeric" min="120" max="230" required /></label>
            <label>Weight, kg<input name="weight" type="number" inputMode="decimal" step="0.1" min="35" max="300" required /></label>
          </div>
          <label>Activity<select name="activity">{ACTIVITY.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
          <label>Goal<select name="deficit" defaultValue="450"><option value="0">Keep my weight</option><option value="250">Lose slowly, 250 below</option><option value="450">Lose steadily, 450 below</option></select></label>
          <button className="soft">Fill in my targets</button>
          <p className="muted small">A formula-based starting point for adults, not medical advice. These details stay on this screen and are not saved.</p>
        </form>
      </main>
    </>
  );
}
