// Supabase Edge Function의 시작점. 대시보드에는 이 파일을 불러오는 한 줄만 적습니다. (docs/DISCORD_BOT.md)
import { createBot } from './app.js';

/* global Deno, EdgeRuntime */
const env = (k) => Deno.env.get(k) || '';
const secrets = (() => { try { return JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); } catch { return {}; } })();

Deno.serve(createBot({
  token: env('DISCORD_BOT_TOKEN').trim(),
  supabaseUrl: env('SUPABASE_URL'),
  supabaseKey: secrets.default || Object.values(secrets)[0] || env('SUPABASE_SERVICE_ROLE_KEY'),
  later: (p) => (typeof EdgeRuntime === 'undefined' ? p : EdgeRuntime.waitUntil(p)),
}));
