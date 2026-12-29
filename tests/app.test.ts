import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeReader, toAnalysis } from '../server/analyze.ts';
import type { Reader } from '../server/analyze.ts';
import { createApp } from '../server/app.ts';
import { openStore } from '../server/db.ts';
import { READING, fakeClaude } from './fake-claude.ts';

const setup = (o: { password?: string; reader?: Reader } = {}) => {
  const app = createApp({ store: openStore(':memory:'), reader: o.reader ?? null, password: o.password ?? null });
  return (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, host = 'localhost') =>
    app.request(`http://${host}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
};
const items = [{ name: 'Rice', grams: 400, err: 0.1, amountSource: 'told', numbersFrom: 'usda', per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 } }];
const meal = { date: '2026-12-29', slot: 'lunch', name: 'Rice', notes: '', items, servings: 4, eaten: 1 };

describe('meals and recipes', () => {
  it('logs, edits and deletes a meal, counting only what was eaten', async () => {
    const call = setup();
    const { id } = await (await call('POST', '/meals', meal)).json();
    let day = await (await call('GET', '/days/2026-12-29')).json();
    expect(day.totals.kcal).toBeCloseTo(130);
    expect((await (await call('GET', '/days/2026-12-28')).json()).meals).toEqual([]);

    expect((await call('PUT', `/meals/${id}`, { ...meal, eaten: 2 })).status).toBe(200);
    day = await (await call('GET', '/days/2026-12-29')).json();
    expect(day.totals.kcal).toBeCloseTo(260);

    expect((await call('DELETE', `/meals/${id}`)).status).toBe(200);
    expect((await call('DELETE', `/meals/${id}`)).status).toBe(404);
  });
  it('saves recipes with their calories per serving', async () => {
    const call = setup();
    await call('POST', '/recipes', { name: 'Rice pot', notes: '', items, servings: 4 });
    const [recipe] = await (await call('GET', '/recipes')).json();
    expect(recipe.perServing.kcal).toBeCloseTo(130);
  });
  it('keeps goals', async () => {
    const call = setup();
    expect(await (await call('GET', '/goals')).json()).toBeNull();
    await call('PUT', '/goals', { kcal: 2000, protein: 140, burn: null });
    expect(await (await call('GET', '/goals')).json()).toEqual({ kcal: 2000, protein: 140, burn: null });
  });
  it.each([
    [{ ...meal, date: '29-12-2026' }],
    [{ ...meal, servings: 0 }],
    [{ ...meal, items: [] }],
    [{ ...meal, items: [{ ...items[0], grams: -5 }] }],
  ])('refuses a broken meal', async (bad) => {
    expect((await setup()('POST', '/meals', bad)).status).toBe(400);
  });
});

describe('access', () => {
  it('asks for the password and remembers the sign-in', async () => {
    const call = setup({ password: 'plum tart' });
    expect((await call('GET', '/goals', undefined, {}, 'my.example')).status).toBe(401);
    expect((await call('POST', '/login', { password: 'nope' })).status).toBe(401);
    const res = await call('POST', '/login', { password: 'plum tart' });
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect((await call('GET', '/goals', undefined, { cookie: cookie.split(';')[0]! }, 'my.example')).status).toBe(200);
    expect((await call('GET', '/goals', undefined, { cookie: 'health_hub=9999999999999.forged' })).status).toBe(401);
  });
  it('blocks guessing', async () => {
    const call = setup({ password: 'plum tart' });
    for (let i = 0; i < 5; i++) await call('POST', '/login', { password: 'x' });
    expect((await call('POST', '/login', { password: 'plum tart' })).status).toBe(429);
  });
  it('without a password, answers this computer only and refuses form posts', async () => {
    const call = setup();
    expect((await call('GET', '/goals', undefined, {}, 'evil.example')).status).toBe(403);
    expect((await call('POST', '/meals', meal, { 'content-type': 'text/plain' })).status).toBe(415);
  });
});

describe('reading a meal', () => {
  afterEach(() => vi.unstubAllEnvs());
  const withClaude = async (answer: Parameters<typeof fakeClaude>[0] = {}) => {
    const claude = await fakeClaude(answer);
    vi.stubEnv('ANTHROPIC_BASE_URL', claude.url);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    return { claude, call: setup({ reader: claudeReader('claude-opus-5-6') }) };
  };
  const input = { photos: [{ type: 'image/jpeg', data: 'QUJD' }], text: 'fried in olive oil', current: [] };

  it('sends photos and text to Claude and returns label, USDA or AI numbers', async () => {
    const { claude, call } = await withClaude();
    const res = await call('POST', '/analyze', input);
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.items.map((i: any) => i.numbersFrom)).toEqual(['label', 'usda', 'usda', 'ai']);
    expect(out.items[1].matched).toMatch(/^Rice, white/);
    expect(out.items[1].err).toBeCloseTo(0.25);
    const { body, headers } = claude.requests[0];
    expect(body.messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'QUJD' });
    expect(body.messages[0].content[1].text).toContain('fried in olive oil');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    claude.close();
  });
  it.each([
    [{ stop_reason: 'refusal', text: '' }, /could not read/],
    [{ text: '{"meal_name": "cut o' }, /could not read/],
    [{ status: 401 }, /API key/],
  ])('explains failures', async (answer, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { claude, call } = await withClaude(answer);
    const res = await call('POST', '/analyze', input);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(message);
    claude.close();
  });
  it('needs a photo or text, and says when no key is set', async () => {
    expect((await setup({ reader: async () => READING as any })('POST', '/analyze', { photos: [], text: '', current: [] })).status).toBe(400);
    expect((await setup()('POST', '/analyze', input)).status).toBe(503);
  });
  it('survives odd numbers from the AI', () => {
    const odd = { ...READING, servings: 0, items: [{ ...READING.items[3]!, grams: 0 }, { ...READING.items[3]!, grams_low: 50, grams_high: 1 }] };
    const out = toAnalysis(odd as any);
    expect(out.servings).toBe(1);
    expect(out.items).toHaveLength(1);
    expect(out.items[0]!.err).toBeGreaterThan(0);
  });
});
