import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { z } from 'zod';
import { SLOTS, sum } from '../shared/nutrition.ts';
import type { Status } from '../shared/nutrition.ts';
import { ReadError, toAnalysis } from './analyze.ts';
import type { Reader } from './analyze.ts';
import type { Store } from './db.ts';
import { searchFoods } from './foods.ts';

const amount = (max: number) => z.number().min(0).max(max);
const text = (max: number) => z.string().trim().max(max);

const Nutrients = z.object({ kcal: amount(902), protein: amount(100), carbs: amount(100), fat: amount(100) });
const Item = z.object({
  name: text(120).min(1),
  grams: amount(20000),
  err: amount(1),
  amountSource: z.enum(['weighed', 'label', 'told', 'photo']),
  per100: Nutrients,
  numbersFrom: z.enum(['usda', 'label', 'ai']),
  matched: text(300).optional(),
});
const RecipeBody = z.object({
  name: text(120).min(1),
  notes: text(4000),
  items: z.array(Item).min(1).max(60),
  servings: z.number().positive().max(100),
});
const DateText = z.iso.date();
const MealBody = RecipeBody.extend({ date: DateText, slot: z.enum(SLOTS), eaten: z.number().positive().max(100) });
const GoalsBody = z.object({
  kcal: z.number().min(800).max(10000),
  protein: amount(500),
  burn: z.number().min(800).max(10000).nullable(),
});
const AnalyzeBody = z
  .object({
    photos: z
      .array(z.object({ type: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().regex(/^[A-Za-z0-9+/]+=*$/) }))
      .max(6),
    text: text(4000),
    current: z.array(Item).max(60),
  })
  .refine((b) => b.photos.length || b.text, 'Add a photo or a description');

const COOKIE = 'health_hub';
const WEEK = 60 * 60 * 24 * 7;
const digest = (s: string) => createHash('sha256').update(s).digest();

export function createApp({ store, reader, password }: { store: Store; reader: Reader | null; password: string | null }) {
  const app = new Hono();
  // Changing the password also signs every device out
  const secret = password ? digest(`cookie:${password}`).toString('hex') : '';
  let failures = 0;
  let blockedUntil = 0;

  const signedIn = async (c: Context) => {
    if (!password) return true;
    const until = await getSignedCookie(c, secret, COOKIE);
    return typeof until === 'string' && Number(until) > Date.now();
  };

  const read = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> => schema.parse(await c.req.json());
  const id = (c: Context) => z.coerce.number().int().positive().parse(c.req.param('id'));
  const found = (c: Context, ok: boolean) => (ok ? c.json({ ok }) : c.json({ error: 'That entry no longer exists.' }, 404));

  app.onError((error, c) => {
    if (error instanceof z.ZodError) {
      const first = error.issues[0];
      return c.json({ error: `Check ${first?.path.join(' ') || 'the form'}: ${first?.message ?? 'not valid'}` }, 400);
    }
    if (error instanceof SyntaxError) return c.json({ error: 'That request was not valid.' }, 400);
    console.error(error);
    return c.json({ error: 'Something went wrong on the server. Its log has the details.' }, 500);
  });

  const tooBig = (c: Context) => c.json({ error: 'That is too large. Send fewer or smaller photos.' }, 413);
  const bigBody = bodyLimit({ maxSize: 24 * 1024 * 1024, onError: tooBig });
  const smallBody = bodyLimit({ maxSize: 256 * 1024, onError: tooBig });

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    // Without a password only this computer may connect, and no website may do so through its browser
    if (!password && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname))
      return c.json({ error: 'Set APP_PASSWORD to use the app from other devices.' }, 403);
    if (!['GET', 'HEAD'].includes(c.req.method) && !c.req.header('content-type')?.startsWith('application/json'))
      return c.json({ error: 'That request was not valid.' }, 415);
    const open = ['/api/status', '/api/login'].includes(c.req.path);
    if (!open && !(await signedIn(c))) return c.json({ error: 'Sign in first.' }, 401);
    return (c.req.path === '/api/analyze' ? bigBody : smallBody)(c, next);
  });

  app.get('/api/status', async (c) =>
    c.json({ needsPassword: !!password, signedIn: await signedIn(c), aiReady: !!reader } satisfies Status),
  );

  app.post('/api/login', async (c) => {
    const body = await read(c, z.object({ password: z.string().max(500) }));
    if (!password) return c.json({ ok: true });
    if (Date.now() < blockedUntil) return c.json({ error: 'Too many tries. Wait a minute.' }, 429);
    if (!timingSafeEqual(digest(body.password), digest(password))) {
      if (++failures >= 5) [failures, blockedUntil] = [0, Date.now() + 60_000];
      return c.json({ error: 'That password is not right.' }, 401);
    }
    failures = 0;
    const https = c.req.url.startsWith('https:') || c.req.header('x-forwarded-proto') === 'https';
    await setSignedCookie(c, COOKIE, String(Date.now() + WEEK * 1000), secret, {
      httpOnly: true, sameSite: 'Strict', path: '/', maxAge: WEEK, secure: https,
    });
    return c.json({ ok: true });
  });

  app.post('/api/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  app.get('/api/goals', async (c) => c.json(await store.goals()));
  app.put('/api/goals', async (c) => {
    await store.setGoals(await read(c, GoalsBody));
    return c.json({ ok: true });
  });

  app.get('/api/days/:date', async (c) => {
    const meals = await store.meals(DateText.parse(c.req.param('date')));
    return c.json({ meals, totals: sum(meals.map((m) => m.totals)) });
  });
  app.post('/api/meals', async (c) => c.json({ id: await store.addMeal(await read(c, MealBody)) }, 201));
  app.put('/api/meals/:id', async (c) => found(c, await store.updateMeal(id(c), await read(c, MealBody))));
  app.delete('/api/meals/:id', async (c) => found(c, await store.deleteMeal(id(c))));

  app.get('/api/recipes', async (c) => c.json(await store.recipes()));
  app.post('/api/recipes', async (c) => c.json({ id: await store.addRecipe(await read(c, RecipeBody)) }, 201));
  app.delete('/api/recipes/:id', async (c) => found(c, await store.deleteRecipe(id(c))));

  app.get('/api/foods', (c) => c.json(searchFoods((c.req.query('q') ?? '').slice(0, 100)).map((h) => h.food)));

  app.post('/api/analyze', async (c) => {
    if (!reader) return c.json({ error: 'Add ANTHROPIC_API_KEY on the server to log from photos and text.' }, 503);
    const body = await read(c, AnalyzeBody);
    try {
      return c.json(toAnalysis(await reader(body)));
    } catch (error) {
      if (error instanceof ReadError) return c.json({ error: error.message }, 502);
      throw error;
    }
  });

  app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
  return app;
}
