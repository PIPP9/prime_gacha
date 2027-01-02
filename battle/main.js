// Supabase Edge Function의 시작점. 대시보드에는 이 파일을 불러오는 한 줄만 적습니다. (docs/ONLINE_BATTLE.md)
import { createJudge } from './app.js';

/* global Deno */
const env = (k) => Deno.env.get(k) || '';
const secrets = (() => { try { return JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); } catch { return {}; } })();

Deno.serve(createJudge({
  supabaseUrl: env('SUPABASE_URL'),
  supabaseKey: secrets.default || Object.values(secrets)[0] || env('SUPABASE_SERVICE_ROLE_KEY'),
}));
