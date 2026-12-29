import type { Analysis, Food, Goals, Item, Meal, MealInput, Nutrients, Recipe, RecipeInput, Status } from '../../shared/nutrition.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: { 'content-type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch('/api' + path, init).catch(() => {
    throw new ApiError('The app could not reach its server. Check your connection and try again.', 0);
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/login') dispatchEvent(new Event('signed-out'));
  if (!res.ok) throw new ApiError(data?.error ?? `The server answered with an error (${res.status}).`, res.status);
  return data as T;
}

export type Photo = { type: 'image/jpeg'; data: string };

export const api = {
  status: () => call<Status>('GET', '/status'),
  login: (password: string) => call('POST', '/login', { password }),
  logout: () => call('POST', '/logout', {}),
  goals: () => call<Goals | null>('GET', '/goals'),
  setGoals: (goals: Goals) => call('PUT', '/goals', goals),
  day: (date: string) => call<{ meals: Meal[]; totals: Nutrients }>('GET', `/days/${date}`),
  addMeal: (meal: MealInput) => call<{ id: number }>('POST', '/meals', meal),
  updateMeal: (id: number, meal: MealInput) => call('PUT', `/meals/${id}`, meal),
  deleteMeal: (id: number) => call('DELETE', `/meals/${id}`),
  recipes: () => call<Recipe[]>('GET', '/recipes'),
  addRecipe: (recipe: RecipeInput) => call<{ id: number }>('POST', '/recipes', recipe),
  deleteRecipe: (id: number) => call('DELETE', `/recipes/${id}`),
  foods: (q: string) => call<Food[]>('GET', `/foods?q=${encodeURIComponent(q)}`),
  analyze: (input: { photos: Photo[]; text: string; current: Item[] }) => call<Analysis>('POST', '/analyze', input),
};

/** Shrinks a photo before upload. Redrawing it also drops the location stored inside. */
export async function shrink(file: File): Promise<Photo> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(`"${file.name}" could not be opened as a photo. Try a JPEG or PNG.`);
  });
  const by = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * by);
  canvas.height = Math.round(image.height * by);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1]! };
}
