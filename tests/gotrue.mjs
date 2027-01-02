// Supabase의 로그인 서버(GoTrue)를 흉내 냅니다: 게스트 만들기, 갱신 열쇠, Discord 붙이기. 데이터베이스를 주면 서버 함수도 부릅니다.
import { createHash, randomUUID } from 'node:crypto';

export class GoTrue {
  constructor(db = null) { Object.assign(this, { db, users: new Map(), sessions: new Map(), codes: new Map(), anonymous: true, linking: true, guest: true, down: false, limited: false, log: [], ip: '1.1.1.1' }); }

  #session(u) { const t = { user: u, refresh: [randomUUID()], access: new Set() }; this.sessions.set(t, t); return this.#tokens(t); }
  #tokens(t) { const a = randomUUID(); t.access.add(a); return { access_token: a, refresh_token: t.refresh.at(-1), expires_in: 3600, user: structuredClone(t.user) }; }
  #who(o) { const a = o.headers.Authorization?.slice(7); for (const t of this.sessions.values()) if (t.access.has(a)) return t; return null; }
  async #row(u) { await this.db?.query('insert into auth.users (id, is_anonymous) values ($1, $2)', [u.id, u.is_anonymous]); }

  /** 사람이 Discord 화면에서 허락한 것처럼, 돌아올 주소의 물음표 뒤를 만듭니다. */
  async approve(to, discord) {
    const u = new URL(to), p = u.searchParams;
    const join = p.get('state') && this.codes.get(p.get('state'));
    let owner = [...this.users.values()].find((x) => x.discord === discord);
    if (join) {
      if (owner && owner !== join.user) return '?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user#error=server_error&error_code=identity_already_exists';
      owner = join.user; owner.discord = discord; owner.is_anonymous = false;
      await this.db?.query('update auth.users set is_anonymous = false where id = $1', [owner.id]);
    } else if (!owner) { owner = { id: randomUUID(), is_anonymous: false, discord }; this.users.set(owner.id, owner); await this.#row(owner); }
    owner.user_metadata = { full_name: `이름${discord}` };
    await this.db?.query(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2, $3, 'discord') on conflict do nothing`, [discord, owner.id, { full_name: `이름${discord}` }]);
    const code = randomUUID();
    this.codes.set(code, { user: owner, challenge: (join || { challenge: p.get('code_challenge') }).challenge });
    return `?code=${code}`;
  }

  fetch = async (url, o = {}) => {
    const u = new URL(url), at = u.pathname, b = o.body ? JSON.parse(o.body) : {};
    const res = (d, status = 200) => ({ ok: status < 400, status, text: async () => (d === null ? '' : JSON.stringify(d)) });
    this.log.push(at.split('/').slice(3).join('/'));
    if (this.down) throw new TypeError('끊김');
    if (at === '/auth/v1/settings') return res({ external: { anonymous_users: this.anonymous, discord: true } });
    if (at === '/rest/v1/rpc/site_info') return res({ ...(this.guest && { guest: true }), invite: '', notices: [] });
    if (at === '/auth/v1/signup') {
      if (!this.anonymous) return res({ error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' }, 422);
      if (this.limited) return res({ error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }, 429);
      const x = { id: randomUUID(), is_anonymous: true, user_metadata: {} };
      this.users.set(x.id, x); await this.#row(x);
      return res(this.#session(x));
    }
    if (at === '/auth/v1/token' && u.search.includes('pkce')) {
      const c = this.codes.get(b.auth_code);
      if (!c || createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) return res({ msg: 'bad code' }, 400);
      this.codes.delete(b.auth_code);
      return res(this.#session(c.user));
    }
    if (at === '/auth/v1/token') {
      for (const t of this.sessions.values()) {
        const k = t.refresh.indexOf(b.refresh_token);
        if (k < 0) continue;
        if (k === t.refresh.length - 1) { t.refresh.push(randomUUID()); return res(this.#tokens(t)); }
        if (k === t.refresh.length - 2) return res(this.#tokens(t));           // 바로 앞의 열쇠는 봐줍니다.
        this.sessions.delete(t);                                               // 더 오래된 열쇠를 다시 쓰면 로그인을 통째로 끊습니다.
      }
      return res({ error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
    }
    const t = this.#who(o);
    if (!t) return res({ msg: 'JWT expired' }, 401);
    if (at === '/auth/v1/logout') { this.sessions.delete(t); return res(null, 204); }
    if (at === '/auth/v1/user/identities/authorize') {
      if (!this.linking) return res({ error_code: 'manual_linking_disabled', msg: 'Manual linking is disabled' }, 404);
      const state = randomUUID();
      this.codes.set(state, { user: this.users.get(t.user.id), challenge: u.searchParams.get('code_challenge') });
      return res({ url: `https://discord.test/oauth2/authorize?state=${state}` });
    }
    const f = at.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1], k = Object.keys(b);
    try {
      return res(await this.db.transaction(async (q) => {
        await q.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.headers', $2, true)`, [t.user.id, JSON.stringify({ 'cf-connecting-ip': this.ip })]);
        await q.exec('set local role authenticated');
        return (await q.query(`select public.${f}(${k.map((x, i) => `${x} => $${i + 1}`).join(',')}) as r`, Object.values(b))).rows[0].r;
      }));
    } catch (e) { return res({ code: e.code, message: e.message }, e.code === 'PT429' ? 429 : e.code === '42501' ? 403 : 400); }
  };
}
