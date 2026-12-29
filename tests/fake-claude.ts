// Stands in for the Claude API: checks the request's shape and sends a fixed answer.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const per = (kcal: number, protein_g = 0, carbs_g = 0, fat_g = 0) => ({ kcal, protein_g, carbs_g, fat_g });
export const READING = {
  meal_name: 'Chicken rice bowl',
  servings: 1,
  items: [
    { name: 'Chicken thigh', usda_search: 'chicken thigh cooked', grams: 150, grams_low: 143, grams_high: 157, amount_source: 'label', label_per_100g: per(209, 26, 0, 11), typical_per_100g: per(209, 26, 0, 11) },
    { name: 'Jasmine rice', usda_search: 'rice white long-grain regular cooked', grams: 180, grams_low: 135, grams_high: 225, amount_source: 'photo', label_per_100g: null, typical_per_100g: per(130, 3, 28, 0) },
    { name: 'Olive oil', usda_search: 'oil olive', grams: 10, grams_low: 8, grams_high: 12, amount_source: 'told', label_per_100g: null, typical_per_100g: per(884, 0, 0, 100) },
    { name: 'House sauce', usda_search: 'zzqqx', grams: 20, grams_low: 15, grams_high: 25, amount_source: 'photo', label_per_100g: null, typical_per_100g: per(150, 1, 10, 12) },
  ],
  question: 'Did you add butter to the rice?',
};

export async function fakeClaude(answer: { status?: number; stop_reason?: string; text?: string } = {}) {
  const requests: any[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      requests.push({ headers: req.headers, body: JSON.parse(raw) });
      const status = answer.status ?? 200;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(status !== 200
        ? { type: 'error', error: { type: 'error', message: 'no' } }
        : {
            id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6',
            content: [{ type: 'text', text: answer.text ?? JSON.stringify(READING) }],
            stop_reason: answer.stop_reason ?? 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
          }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => server.close() };
}
