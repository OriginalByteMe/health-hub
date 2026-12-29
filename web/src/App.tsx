import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { biggestUnknown } from '../../shared/nutrition.ts';
import type { Goals, Item, Meal, Recipe, Slot, Status } from '../../shared/nutrition.ts';
import { api } from './api.ts';
import type { Photo } from './api.ts';
import { dateText, slotNow } from './day.ts';
import { GoalsPage } from './Goals.tsx';
import { LogPage } from './Log.tsx';
import { RecipesPage } from './Recipes.tsx';
import { TodayPage } from './Today.tsx';

export type Draft = {
  mealId: number | null;
  name: string;
  slot: Slot;
  date: string;
  text: string;
  photos: Photo[];
  items: Item[];
  servings: number;
  eaten: number;
  question: string | null;
};
export const emptyDraft = (date = dateText()): Draft => ({
  mealId: null, name: '', slot: slotNow(), date, text: '', photos: [], items: [], servings: 1, eaten: 1, question: null,
});

const isBlank = (d: Draft) => !d.items.length && !d.photos.length && !d.text;

// Android may reload the page while the camera is open, so the unfinished meal is kept for this tab
const KEEP = 'draft';
function keptDraft(): Draft {
  try {
    const kept = sessionStorage.getItem(KEEP);
    if (kept) return { ...emptyDraft(), ...JSON.parse(kept) };
  } catch { /* storage can be blocked: start fresh */ }
  return emptyDraft();
}
function keepDraft(d: Draft) {
  try {
    if (isBlank(d)) sessionStorage.removeItem(KEEP);
    else sessionStorage.setItem(KEEP, JSON.stringify(d));
  } catch { /* storage full or blocked: the draft still lives in the page */ }
}

const TABS = [
  ['today', 'Today', <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /></>],
  ['log', 'Log food', <><path d="M4 8h4l1.5-2.5h5L16 8h4v11H4z" /><circle cx="12" cy="13" r="3.2" /></>],
  ['recipes', 'Recipes', <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h6" />],
  ['goals', 'Goals', <path d="M6 21V4M6 5h12l-3 4 3 4H6" />],
] as const satisfies readonly (readonly [string, string, ReactNode])[];
type Tab = (typeof TABS)[number][0];
const tabNow = (): Tab => TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'today';

export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [problem, setProblem] = useState('');
  const [tab, setTab] = useState<Tab>(tabNow);
  const [date, setDate] = useState(dateText);
  const [goals, setGoals] = useState<Goals | null>(null);
  const [draft, setDraft] = useState<Draft>(keptDraft);
  useEffect(() => keepDraft(draft), [draft]);

  const load = useCallback(async () => {
    setProblem('');
    try {
      const s = await api.status();
      if (s.signedIn) setGoals(await api.goals());
      setStatus(s);
    } catch (e) {
      setProblem((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const onHash = () => { setTab(tabNow()); scrollTo(0, 0); };
    const onOut = () => setStatus((s) => s && { ...s, signedIn: false });
    addEventListener('hashchange', onHash);
    addEventListener('signed-out', onOut);
    return () => { removeEventListener('hashchange', onHash); removeEventListener('signed-out', onOut); };
  }, [load]);

  // Left open overnight, the app should wake up on the new day
  useEffect(() => {
    let last = dateText();
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      const before = last;
      last = dateText();
      setDate((d) => (d === before ? last : d));
      setDraft((d) => (isBlank(d) && d.date === before ? emptyDraft() : d));
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);

  if (problem) return <main className="page narrow"><p role="alert" className="error">{problem}</p><button className="main" onClick={load}>Try again</button></main>;
  if (!status) return null;
  if (!status.signedIn) return <SignIn onDone={load} />;

  const open = (next: Draft) => { setDraft(next); location.hash = 'log'; };
  const editMeal = (m: Meal) => open({ ...emptyDraft(m.date), mealId: m.id, name: m.name, slot: m.slot, text: m.notes, items: m.items, servings: m.servings, eaten: m.eaten });
  const useRecipe = (r: Recipe, on?: string) => open({ ...emptyDraft(on), name: r.name, text: r.notes, items: r.items, servings: r.servings });

  return (
    <>
      {tab === 'today' && <TodayPage date={date} setDate={setDate} goals={goals} onEdit={editMeal} onLog={() => { if (isBlank(draft)) setDraft(emptyDraft(date)); location.hash = 'log'; }} onRecipe={(r) => useRecipe(r, date)} />}
      {tab === 'log' && <LogPage draft={draft} setDraft={setDraft} aiReady={status.aiReady} unknown={biggestUnknown(draft.items)} onLogged={(d) => { setDate(d); setDraft(emptyDraft()); location.hash = 'today'; }} />}
      {tab === 'recipes' && <RecipesPage onUse={(r) => useRecipe(r)} />}
      {tab === 'goals' && <GoalsPage goals={goals} onSaved={(g) => { setGoals(g); location.hash = 'today'; }} canSignOut={status.needsPassword} onSignOut={() => { setDraft(emptyDraft()); void api.logout().then(load); }} />}
      <nav aria-label="Main">
        {TABS.map(([id, name, icon]) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
            {name}
          </a>
        ))}
      </nav>
    </>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.login(password);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <main className="page narrow">
      <h1>Health Hub</h1>
      <form onSubmit={submit} className="stack">
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="main">Sign in</button>
      </form>
    </main>
  );
}
