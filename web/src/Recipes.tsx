import { useEffect, useState } from 'react';
import type { Recipe } from '../../shared/nutrition.ts';
import { api } from './api.ts';

export function RecipesPage({ onUse }: { onUse: (recipe: Recipe) => void }) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<number | null>(null);
  useEffect(() => { api.recipes().then(setRecipes, (e: Error) => setError(e.message)); }, []);
  const remove = async (id: number) => {
    try {
      await api.deleteRecipe(id);
      setRecipes((all) => all?.filter((r) => r.id !== id) ?? null);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <header className="beet left"><h1>Recipes</h1><p>Weigh the ingredients once, then log servings from here.</p></header>
      <main className="page">
        {error && <p role="alert" className="error">{error}</p>}
        {recipes?.length === 0 && <p className="muted">No recipes yet. Log a meal and tap "Save recipe" to keep it here.</p>}
        <ul className="rows">
          {recipes?.map((r) => (
            <li key={r.id}>
              <div className="item">
                <button className="grow item-name" onClick={() => onUse(r)}><b>{r.name}</b><small>{Math.round(r.perServing.kcal)} kcal and {Math.round(r.perServing.protein)} g protein a serving</small></button>
                {asking === r.id
                  ? <span className="chips"><button className="chip" onClick={() => void remove(r.id)}>Delete</button><button className="chip" onClick={() => setAsking(null)}>Keep</button></span>
                  : <button className="plain" aria-label={`Delete ${r.name}`} onClick={() => setAsking(r.id)}>Delete</button>}
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
