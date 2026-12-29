import { existsSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { claudeReader } from './analyze.ts';
import { createApp } from './app.ts';
import { openStore } from './db.ts';

const env = process.env;
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT) || 8787;
const password = env.APP_PASSWORD || null;

if (!password && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.error('Set APP_PASSWORD before opening the app to other devices. Without it, anyone could read your data and spend your API credit.');
  process.exit(1);
}

const store = openStore(env.DB_PATH || 'data/health.db');
const reader = env.ANTHROPIC_API_KEY ? claudeReader(env.CLAUDE_MODEL || 'claude-opus-5-6') : null;
const app = createApp({ store, reader, password });

if (existsSync('dist/index.html')) app.use('*', serveStatic({ root: 'dist' }));

serve({ fetch: app.fetch, hostname: host, port }, () => {
  console.log(`Health Hub is running on http://${host}:${port}`);
  if (!reader) console.log('No ANTHROPIC_API_KEY set: photo and text logging is off, everything else works.');
});
