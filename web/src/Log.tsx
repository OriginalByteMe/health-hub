import { useEffect, useState } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import { SLOTS, itemKcal, kcalRange, totals } from '../../shared/nutrition.ts';
import type { AmountSource, Food, Item, Slot } from '../../shared/nutrition.ts';
import { api, shrink } from './api.ts';
import type { Draft } from './App.tsx';
import { emptyDraft } from './App.tsx';
import { dateText, slotName } from './day.ts';

const HOW: Record<AmountSource, string> = { weighed: 'weighed', label: 'from the packet', told: 'you told me', photo: 'photo guess' };
const NUMBERS = { usda: 'USDA', label: 'nutrition label', ai: 'AI estimate' };
const n = (v: number) => Math.round(v).toLocaleString();
const MAX_PHOTOS = 6;

type Props = {
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  aiReady: boolean;
  /** Index of the ingredient most worth weighing, or -1. */
  unknown: number;
  onLogged: (date: string) => void;
};

export function LogPage({ draft, setDraft, aiReady, unknown, onLogged }: Props) {
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (change: Partial<Draft>) => { setSaved(false); setDraft((d) => ({ ...d, ...change })); };
  const setItem = (at: number, change: Partial<Item>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, items: d.items.map((item, i) => (i === at ? { ...item, ...change } : item)) }));
  };
  const attempt = async (kind: 'reading' | 'saving', work: () => Promise<void>) => {
    setBusy(kind);
    setError('');
    try { await work(); } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    void attempt('saving', async () => {
      const room = MAX_PHOTOS - draft.photos.length;
      const photos = await Promise.all(files.slice(0, room).map(shrink));
      setDraft((d) => ({ ...d, photos: [...d.photos, ...photos] }));
      if (files.length > room) throw new Error(`You can use up to ${MAX_PHOTOS} photos for one meal.`);
    });
  };

  const readMeal = () => attempt('reading', async () => {
    const found = await api.analyze({ photos: draft.photos, text: draft.text, current: draft.items });
    setOpen(null);
    // An empty answer must not wipe out ingredients that are already there
    set({ question: found.question, ...(found.items.length ? { name: found.name, items: found.items, servings: found.servings, eaten: draft.items.length ? draft.eaten : 1 } : {}) });
    if (!found.items.length && !found.question) throw new Error('No food was found. Try a clearer photo, or describe the meal.');
  });

  const has = draft.items.length > 0;
  const share = draft.eaten / draft.servings;
  const total = totals(draft.items, share);
  const range = kcalRange(draft.items, share);
  const doubt = unknown >= 0 ? draft.items[unknown] : undefined;
  const body = { name: draft.name.trim() || 'Meal', notes: draft.text, items: draft.items, servings: draft.servings };
  const log = () => attempt('saving', async () => {
    const meal = { ...body, date: draft.date, slot: draft.slot, eaten: draft.eaten };
    if (draft.mealId) await api.updateMeal(draft.mealId, meal);
    else await api.addMeal(meal);
    onLogged(draft.date);
  });

  const source = (
    <section className="stack">
      {draft.question && <p className="tip">{draft.question}{has && ' Add the answer here, then update.'}</p>}
      {draft.photos.length > 0 && (
        <div className="photos">
          {draft.photos.map((p, i) => (
            <div key={p.data.slice(-40) + i}>
              <img src={`data:${p.type};base64,${p.data}`} alt={`Photo ${i + 1}`} />
              <button aria-label={`Remove photo ${i + 1}`} onClick={() => set({ photos: draft.photos.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
        </div>
      )}
      {aiReady ? (
        <>
          {draft.photos.length < MAX_PHOTOS && (
            <div className="pair">
              <label className="button">Take a photo<input type="file" accept="image/*" capture="environment" onChange={addPhotos} disabled={!!busy} /></label>
              <label className="button">Choose photos<input type="file" accept="image/*" multiple onChange={addPhotos} disabled={!!busy} /></label>
            </div>
          )}
          <label>{has ? 'Anything missed?' : 'Describe it, or how you cooked it'}
            <textarea rows={3} maxLength={4000} value={draft.text} placeholder="Fried 150 g chicken thigh in a spoon of olive oil, with rice and broccoli" onChange={(e) => set({ text: e.target.value })} />
          </label>
          <button className={has ? 'soft' : 'main'} disabled={!!busy || (!draft.photos.length && !draft.text.trim())} onClick={readMeal}>
            {busy === 'reading' ? 'Reading your meal, this can take half a minute' : has ? 'Update from photos and text' : 'Work out the calories'}
          </button>
        </>
      ) : (
        <p className="tip">Photo and text logging needs a Claude API key on the server. You can still build a meal from the food list.</p>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );

  return (
    <div className="log">
      <header className="beet left">
        {has ? <input className="title" aria-label="Meal name" maxLength={120} value={draft.name} placeholder="Name this meal" onChange={(e) => set({ name: e.target.value })} /> : <h1>What did you eat?</h1>}
        {!has && <p>Photos of the food, the packets and the labels all help.</p>}
      </header>
      {has && (
        <div className="total" aria-live="polite">
          <span className="total-kcal">{n(total.kcal)} <small>kcal</small></span>
          <span>Likely between<br /><b>{n(range.low)} and {n(range.high)}</b></span>
        </div>
      )}
      <main className="page">
        {!has && source}
        {has && (
          <ul className="rows">
            {draft.items.map((item, i) => (
              <li key={i}>
                <div className="item">
                  <button className="grow item-name" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                    <b>{item.name}</b><small>{n(itemKcal(item))} kcal, {HOW[item.amountSource]}</small>
                  </button>
                  <Grams item={item} onChange={(grams) => setItem(i, { grams })} />
                </div>
                {open === i && (
                  <ItemDetail
                    item={item}
                    onChange={(change) => setItem(i, change)}
                    onRemove={() => { set({ items: draft.items.filter((_, j) => j !== i) }); setOpen(null); }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {doubt && (
          <button className="tip" onClick={() => setItem(unknown, { amountSource: 'weighed', err: 0.02 })}>
            {doubt.name} is the biggest unknown here. Weigh it, set the grams, then tap this.
          </button>
        )}

        {adding ? (
          <FoodSearch
            label="Add an ingredient"
            onCancel={() => setAdding(false)}
            onPick={(f) => {
              set({ items: [...draft.items, { name: f.name.slice(0, 120), grams: 100, err: 0.1, amountSource: 'told', per100: f.per100, numbersFrom: 'usda', matched: f.name }] });
              setAdding(false);
            }}
          />
        ) : <button className="soft" onClick={() => setAdding(true)}>Add an ingredient yourself</button>}
        {has && source}

        {has && (
          <section className="stack">
            <div className="pair">
              <Count label="Servings this makes" value={draft.servings} onChange={(servings) => set({ servings })} />
              <Count label="Servings you ate" value={draft.eaten} onChange={(eaten) => set({ eaten })} />
            </div>
            <div className="pair">
              <label>Meal<select value={draft.slot} onChange={(e) => set({ slot: e.target.value as Slot })}>{SLOTS.map((s) => <option key={s} value={s}>{slotName(s)}</option>)}</select></label>
              <label>Day<input type="date" value={draft.date} max={dateText()} onChange={(e) => e.target.value && set({ date: e.target.value })} /></label>
            </div>
            <p className="muted small">Protein {n(total.protein)} g, carbs {n(total.carbs)} g, fat {n(total.fat)} g</p>
            <div className="pair">
              <button className="soft" disabled={!!busy || saved} onClick={() => attempt('saving', async () => { await api.addRecipe(body); setSaved(true); })}>{saved ? 'Recipe saved' : 'Save recipe'}</button>
              <button className="main" disabled={!!busy} onClick={log}>{draft.mealId ? 'Save changes' : `Log ${n(total.kcal)} kcal`}</button>
            </div>
            {draft.mealId && <button className="plain" disabled={!!busy} onClick={() => attempt('saving', async () => { await api.deleteMeal(draft.mealId!); onLogged(draft.date); })}>Delete this meal</button>}
          </section>
        )}
        {(has || draft.photos.length > 0) && <button className="plain" disabled={!!busy} onClick={() => { setDraft(emptyDraft()); setError(''); setSaved(false); setOpen(null); }}>{draft.mealId ? 'Close without saving' : 'Start over'}</button>}
      </main>
    </div>
  );
}

function Grams({ item, onChange }: { item: Item; onChange: (grams: number) => void }) {
  const step = item.grams < 30 ? 1 : 10;
  const to = (g: number) => onChange(Math.min(20000, Math.max(0, Math.round(g))));
  return (
    <span className="grams">
      <button aria-label={`Less ${item.name}`} onClick={() => to(item.grams - step)}>−</button>
      <span><input type="number" inputMode="numeric" min="0" max="20000" aria-label={`Grams of ${item.name}`} value={item.grams || ''} onChange={(e) => to(Number(e.target.value))} />g</span>
      <button aria-label={`More ${item.name}`} onClick={() => to(item.grams + step)}>+</button>
    </span>
  );
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => { setTyped((t) => (Number(t) === value ? t : String(value))); }, [value]);
  return (
    <label>{label}
      <input
        type="number" inputMode="decimal" min="0.25" max="100" step="0.25" value={typed}
        onChange={(e) => { setTyped(e.target.value); const v = Number(e.target.value); if (v > 0 && v <= 100) onChange(v); }}
        onBlur={() => setTyped(String(value))}
      />
    </label>
  );
}

function ItemDetail({ item, onChange, onRemove }: { item: Item; onChange: (change: Partial<Item>) => void; onRemove: () => void }) {
  const [searching, setSearching] = useState(false);
  return (
    <div className="detail">
      <p className="small">{n(item.per100.kcal)} kcal per 100 g, from {item.numbersFrom === 'usda' ? `USDA: ${item.matched}` : `the ${NUMBERS[item.numbersFrom]}`}.</p>
      {searching ? (
        <FoodSearch label="Find the right food" start={item.name} onCancel={() => setSearching(false)} onPick={(f) => { onChange({ per100: f.per100, numbersFrom: 'usda', matched: f.name }); setSearching(false); }} />
      ) : (
        <div className="chips">
          {item.amountSource !== 'weighed' && <button className="chip" onClick={() => onChange({ amountSource: 'weighed', err: 0.02 })}>I weighed this</button>}
          <button className="chip" onClick={() => setSearching(true)}>Wrong food</button>
          <button className="chip" onClick={onRemove}>Remove</button>
        </div>
      )}
    </div>
  );
}

function FoodSearch({ label, start = '', onPick, onCancel }: { label: string; start?: string; onPick: (food: Food) => void; onCancel: () => void }) {
  const [q, setQ] = useState(start);
  const [found, setFound] = useState<Food[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return; }
    let live = true;
    const wait = setTimeout(() => {
      api.foods(q).then((f) => { if (live) { setFound(f); setError(''); } }, (e: Error) => live && setError(e.message));
    }, 200);
    return () => { live = false; clearTimeout(wait); };
  }, [q]);
  return (
    <section className="search">
      <label>{label}<input type="search" value={q} placeholder="Rice, white, cooked" onChange={(e) => setQ(e.target.value)} autoFocus /></label>
      {error && <p role="alert" className="error">{error}</p>}
      {found && (found.length ? (
        <ul className="rows results">{found.map((f) => <li key={f.id}><button className="row" onClick={() => onPick(f)}><span className="grow">{f.name}</span><span className="muted small">{n(f.per100.kcal)} per 100 g</span></button></li>)}</ul>
      ) : <p className="muted">No match. Try a plainer word, such as "yogurt".</p>)}
      <button className="plain" onClick={onCancel}>Cancel</button>
    </section>
  );
}
