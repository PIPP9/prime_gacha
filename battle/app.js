// 온라인 대전의 심판. 브라우저는 뜻(배치, 행동)만 보내고, 여기서 규칙(js/battle/rules)대로 풀어 각자에게 보이는 것만 돌려줍니다.
//   find 상대 찾기 · leave 그만 찾기 · open 대전 열기(이어 하기) · send 배치나 행동 내기 · pull 결과 받기 · give 그만두기
// 누구인지는 로그인 토큰으로만 알아내고, 소수의 능력치는 데이터베이스의 덱에서 직접 계산합니다.
import { Pool } from '../js/core/pool.js';
import { createMatch, place, resolve, resign, withdraw, eliminated, RULES } from '../js/battle/rules/match.js';
import { intro, report } from '../js/battle/rules/view.js';
import { SIZES, PLACE_SEC } from '../js/battle/rules/field.js';
import { freeze, thaw } from './state.js';

const SITE = 'https://pipp9.github.io/prime_gacha/';
const ORIGINS = new Set(['https://pipp9.github.io']);
export const INTRO_SEC = 30;    // 배치 시간에 더하는 시작 연출의 길이
export const SHOW_SEC = 8;      // 턴 시간에 더하는 턴 연출의 길이
const AWAY = 3;                 // 이만큼 잇달아 아무것도 내지 않으면 집니다.
const BODY = 60000;
const ONLINE = 3;               // 온라인으로 겨룰 수 있는 크기: 미니, 미디움, 레귤러

class Refuse extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

/** 데이터베이스의 battle_api만 부릅니다. */
function database({ url, key, fetch: f }) {
  return async (op, p) => {
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`;
    const r = await f(`${url}/rest/v1/rpc/battle_api`, { method: 'POST', headers, body: JSON.stringify({ p_op: op, p }), signal: AbortSignal.timeout(12000) });
    const t = await r.text();
    let d = null;
    try { d = t ? JSON.parse(t) : null; } catch { /* JSON이 아닌 오류 */ }
    if (r.ok) return d;
    if (['P0001', '22023', '42501', 'P0002', 'PT429'].includes(d?.code) && !/permission denied/.test(d.message)) throw new Refuse(d.message, r.status === 429 ? 429 : 400);
    throw new Error(d?.message || `데이터베이스 응답 ${r.status}`);
  };
}

const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
/** 받은 것에서 아는 모양만 남깁니다. 나머지는 적지도, 계산하지도 않습니다. */
export function tidy(phase, raw, size) {
  const N = size.n * size.n;
  if (phase === 'place') return Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 64).filter(([k, v]) => /^\d{1,2}$/.test(k) && int(v, 0, N - 1)));
  const out = [];
  for (const o of Array.isArray(raw) ? raw.slice(0, size.deck) : []) {
    if (!o || !int(o.u, 0, 63)) continue;
    const c = { u: o.u };
    if (int(o.leap, 0, N - 1)) c.leap = o.leap; else if (Array.isArray(o.path)) c.path = o.path.slice(0, 48).filter((i) => int(i, 0, N - 1));
    if (int(o.hit, 0, 63)) c.hit = o.hit;
    if (typeof o.skill === 'string' && /^[a-z]{2,8}$/.test(o.skill) && int(o.at, 0, N - 1)) { c.skill = o.skill; c.at = o.at; }
    if (o.hold === true) c.hold = true;
    out.push(c);
  }
  return out;
}

export function createJudge({ supabaseUrl, supabaseKey, fetch: f = (...a) => fetch(...a), now = () => Date.now(), pool: given, dice = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 }) {
  const url = supabaseUrl.replace(/\/+$/, '');
  const db = database({ url, key: supabaseKey, fetch: f });
  let pool = given || null;
  const loadPool = async () => (pool ??= await (async () => { const r = await f(`${SITE}data/primes.json`, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`소수 목록 응답 ${r.status}`); return new Pool(await r.json()); })());

  // 같은 사람이 이어 부를 때마다 묻지 않도록, 확인한 토큰을 1분 동안만 기억합니다.
  const known = new Map();
  async function who(req) {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
    if (token.length < 20 || token.length > 4000) throw new Refuse('로그인이 필요해요.', 401);
    const k = known.get(token);
    if (k && k.until > now()) return k.id;
    const r = await f(`${url}/auth/v1/user`, { headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Refuse('로그인이 필요해요.', 401);
    const u = await r.json();
    const discord = !u?.is_anonymous && (u?.identities?.some((x) => x.provider === 'discord') || u?.app_metadata?.providers?.includes('discord'));
    if (!u?.id || !discord) throw new Refuse('온라인 대전은 Discord로 로그인한 뒤에 할 수 있어요.', 401);      // 게스트 계정은 연습만 합니다.
    if (known.size > 500) known.clear();
    known.set(token, { id: u.id, until: now() + 60000 });
    return u.id;
  }

  const load = (user, match, ver) => { if (typeof match !== 'string' || !/^[0-9a-f-]{36}$/.test(match)) throw new Refuse('대전을 찾지 못했어요.', 404); return db('load', { user, match, ver: int(ver, 0, 1e6) ? ver : null }); };
  const decks = (x) => x.decks.map((d) => d.map(([n, lv, st]) => [pool.index.get(n), lv, st]).filter(([i]) => i !== undefined));
  const revive = (x) => (x.state ? thaw(pool, x, decks(x)) : createMatch({ pool, k: x.size, seed: x.seed, decks: decks(x) }));

  // 행동은 접수된 순서와 관계없이 한 번만 풉니다. 기권은 턴 중에도 접수합니다.
  async function advance(user, x) {
    if (x.phase === 'over') return x;
    const given = x.decks.map((_, s) => x.orders?.['abcd'[s]]);
    const multi = given.length > 2;
    const ready = given.every((_, s) => x[`done_${'abcd'[s]}`]);
    const exits = given.flatMap((o, s) => o === 'give' ? [s] : []);
    const complete = x.phase === 'place' || !!x.state?.last;
    const decided = complete && exits.length && given.length - (x.state?.out?.length || 0) - exits.length <= 1;
    if (!ready && !x.late && !decided) return x;
    await loadPool();
    const M = revive(x);
    const size = SIZES[x.size];
    const idle = given.map((o, s) => o == null && !x.state?.out?.includes(s) ? (x.state?.idle?.[s] || 0) + 1 : 0);
    const away = idle.flatMap((n, s) => n >= AWAY ? [s] : []);
    let ev = null;
    if (x.phase === 'place') place(M, given.map((o) => o && o !== 'give' ? o : {}));
    if (multi && (exits.length || away.length)) withdraw(M, [...exits, ...away], away.length ? 'gone' : 'resign');
    if (!M.result && x.phase !== 'place') {
      ev = resolve(M, given.map((o) => Array.isArray(o) ? o : []));
      if (!multi && !M.result && away.length) {
        if (away.length === 2) {
          M.phase = 'over';
          M.result = { win: -1, why: 'gone', score: [0, 0], left: [0, 0], hp: [0, 0] };
        } else { resign(M, away[0]); M.result.why = 'gone'; }
      }
    }
    const last = given.map((_, s) => report(M, s, ev));
    const log = { t: x.turn, ...Object.fromEntries(given.map((o, s) => ['abcd'[s], o ?? null])) };
    await save(x, M, { idle, last, log, wait: M.result ? 0 : size.sec + (x.phase === 'place' ? 2 : SHOW_SEC) });
    return load(user, x.id);
  }
  const save = (x, M, { idle, last, log, wait }) => db('save', {
    match: x.id, ver: x.ver, phase: M.result ? 'over' : 'play', turn: M.turn, wait,
    ...(x.decks.length > 2 ? { expected: x.orders } : {}),
    state: { ...(M.result ? {} : freeze(M)), idle, last, out: eliminated(M) }, log, result: M.result,
  });

  /** 그 사람이 받아도 되는 것만 골라 담습니다. */
  function tell(x, ver) {
    const out = { match: x.id, ver: x.ver, phase: x.phase, turn: x.turn, left: Number(x.left), done: !!x[`done_${'abcd'[x.side]}`] };
    if (x.ver === ver || x.phase === 'place' || !x.state?.last) return out;
    const d = x.state.last[x.side];
    // 한 턴을 넘게 놓쳤으면, 일어난 일 대신 지금 아는 모습을 통째로 줍니다.
    if (ver === x.ver - 1 && d) out.report = d;
    else if (x.phase === 'over') out.report = d && { ...d, events: null };
    else out.report = report(revive(x), x.side);
    return out;
  }

  const ops = {
    async find(user, p) {
      if (!int(p.players ?? 2, 2, 4) || !int(p.size, 0, ONLINE - 1) || !int(p.deck, 0, 2)) throw new Refuse('선택할 수 없는 대전이에요.');
      if (p.rules !== RULES) throw new Refuse('새 버전이 나왔어요. 새로고침한 뒤 다시 시도해 주세요.', 409);
      return db('join', { user, players: p.players ?? 2, size: p.size, deck: p.deck, count: SIZES[p.size].deck, rules: RULES, seed: dice(), wait: PLACE_SEC + INTRO_SEC });
    },
    async leave(user) { return db('leave', { user }); },
    async open(user, p) {
      let x = await load(user, p.match);
      await loadPool();
      x = await advance(user, x);
      const M = createMatch({ pool, k: x.size, seed: x.seed, decks: decks(x) });
      return { ...tell(x, -1), intro: intro(M, x.side), ...(x.decks.length > 2 ? { names: x.names } : {}), name: x.names?.[1 - x.side] || '이름 없음' };
    },
    async send(user, p) {
      const x = await load(user, p.match, p.ver);
      const phase = p.phase === 'place' ? 'place' : 'play';
      if (x.phase === phase && x.turn === p.turn) await db('submit', { user, match: x.id, phase, turn: p.turn, orders: tidy(phase, p.orders, SIZES[x.size]) });
      await loadPool();
      return tell(await advance(user, await load(user, p.match, p.ver)), p.ver);
    },
    async pull(user, p) { await loadPool(); return tell(await advance(user, await load(user, p.match, p.ver)), p.ver); },
    async give(user, p) {
      for (let k = 0; k < 3; k++) {
        const x = await load(user, p.match);
        if (x.phase === 'over') return tell(x, p.ver);
        if (x.decks.length > 2) {
          await db('withdraw', { user, match: x.id });
          return tell(await advance(user, await load(user, x.id)), p.ver);
        }
        await loadPool();
        const M = revive(x);
        if (x.phase === 'place') place(M, [{}, {}]);
        resign(M, x.side);
        const r = await save(x, M, { idle: [0, 0], last: [0, 1].map((s) => report(M, s)), log: { t: x.turn, give: x.side }, wait: 0 });
        if (r.saved) return tell(await load(user, p.match), p.ver);
      }
      throw new Refuse('잠시 후 다시 시도해 주세요.', 409);
    },
  };

  const cors = (req) => { const o = req.headers.get('origin'); return { 'Access-Control-Allow-Origin': ORIGINS.has(o) ? o : [...ORIGINS][0], Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Max-Age': '86400' }; };
  return async (req) => {
    const head = { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const say = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
    if (req.method === 'GET') return say({ ok: true, rules: RULES, players: 4 });
    try {
      if (req.method !== 'POST') throw new Refuse('지원하지 않는 요청 방식이에요.', 405);
      const text = await req.text();
      if (text.length > BODY) throw new Refuse('요청이 너무 커요.', 413);
      let p;
      try { p = JSON.parse(text); } catch { throw new Refuse('읽을 수 없는 요청이에요.'); }
      const op = typeof p?.op === 'string' && Object.hasOwn(ops, p.op) ? ops[p.op] : null;
      if (!op) throw new Refuse('지원하지 않는 요청이에요.');
      return say(await op(await who(req), p));
    } catch (e) {
      if (e instanceof Refuse) return say({ message: e.message }, e.status);
      console.error(e);
      return say({ message: '대전 서버에 잠시 문제가 생겼어요. 다시 시도하고 있어요.' }, 500);
    }
  };
}
