// 게스트와 Discord 로그인, 서버 함수 부르기. Supabase의 공개 API를 직접 불러 쓰므로 추가 라이브러리가 없습니다.
// 설정(js/config.js)이 비어 있으면 state는 'off'이고, 화면에는 로그인 버튼이 나오지 않습니다.
import { json, erase } from './local.js';

const SESSION = 'pg.session';
const VERIFIER = 'pg.pkce';
const PARKED = 'pg.guest';      // 기록이 따로 있는 Discord 계정으로 바꾸는 동안 맡아 두는 게스트
const OPEN = 'pg.guests';       // 서버가 게스트를 받는다고 확인한 적이 있는지
const TIMEOUT = 8000;
const RETRY = [400, 1500];     // 끊겼을 때 다시 물어보기까지 쉬는 시간
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** 여러 탭이 같은 일을 겹쳐 하지 않게 차례를 세웁니다. */
const alone = (name, job) => (globalThis.navigator?.locks ? navigator.locks.request(name, job) : job());

export class CloudError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

/** state: off(설정이 없음), out(로그인 안 함), guest(게스트), in(Discord로 로그인함) */
export class Cloud extends EventTarget {
  /** @param {{supabaseUrl:string, supabaseKey:string}} config */
  constructor(config, { fetch: f = (...a) => fetch(...a), nav = globalThis.location } = {}) {
    super();
    this.url = (config.supabaseUrl || '').replace(/\/+$/, '');
    this.key = config.supabaseKey || '';
    this.fetch = f;
    this.nav = nav;
    this.pace = 1;
    this.session = null;
    this.guests = config.guests !== false;
    this.state = this.url && this.key ? 'out' : 'off';
  }

  #set(state, error = '') { this.state = state; this.error = error; this.dispatchEvent(new Event('change')); }

  get #as() { return this.session?.user?.is_anonymous ? 'guest' : 'in'; }
  get user() {
    const u = this.session?.user;
    if (!u) return null;
    if (u.is_anonymous) return { id: u.id, name: '게스트', avatar: '' };
    const m = u.user_metadata || {};
    return { id: u.id, name: m.custom_claims?.global_name || m.full_name || m.name || 'Discord 사용자', avatar: /^https:\/\/cdn\.discordapp\.com\//.test(m.avatar_url || '') ? m.avatar_url : '' };
  }

  async #api(path, { method = 'POST', body, auth = true, ms = TIMEOUT } = {}) {
    const headers = { apikey: this.key, 'Content-Type': 'application/json' };
    if (auth) headers.Authorization = `Bearer ${await this.#token()}`;
    const r = await this.fetch(this.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms) });
    const t = await r.text();
    let d = null;
    try { d = t ? JSON.parse(t) : null; } catch { /* 본문이 JSON이 아닌 오류 */ }
    if (!r.ok) throw new CloudError(d?.message || d?.msg || d?.error_description || `서버 응답 ${r.status}`, r.status, d?.error_code || d?.code);
    return d;
  }

  #keep(s) {
    if (!s?.access_token || !s.refresh_token) throw new CloudError('로그인 정보를 받지 못했어요.');
    this.session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: s.user || this.session?.user };
    this.fleeting = !json.set(SESSION, this.session);    // 저장 공간을 막아 둔 브라우저에서는 창을 닫으면 사라집니다.
  }

  async #token() {
    if (!this.session) throw new CloudError('로그인이 필요해요.', 401);
    if (this.#stale) { this.refreshing ??= alone('pg.token', () => this.#renew()).finally(() => { this.refreshing = null; }); await this.refreshing; }
    return this.session.access_token;
  }
  get #stale() { return this.session.expires_at - 60 < Date.now() / 1000; }

  /** 갱신 열쇠는 한 번만 쓸 수 있습니다. 다른 탭이 먼저 갱신했으면 그것을 씁니다. 오래된 열쇠를 다시 쓰면 서버가 로그인을 통째로 끊습니다. */
  async #renew() {
    const newer = () => { const k = json.get(SESSION); if (k?.user?.id !== this.session.user?.id || k.refresh_token === this.session.refresh_token) return false; this.session = k; return true; };
    if (newer() && !this.#stale) return;
    try { this.#keep(await this.#api('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: this.session.refresh_token }, auth: false })); } catch (e) {
      if (e.status !== 400 && e.status !== 401 && e.status !== 403) throw e;
      if (newer() && !this.#stale) return;
      this.lost = this.#as;
      this.#drop();
      throw e;
    }
  }

  #drop() { this.session = null; erase(SESSION); this.#set('out'); }

  /** 다른 탭에서 로그인이 바뀌었을 때 따라갑니다. 사람이 바뀌었으면 true를 돌려줍니다. */
  follow() {
    const k = json.get(SESSION);
    const same = (k?.user?.id || '') === (this.session?.user?.id || '') && !!k?.user?.is_anonymous === !!this.session?.user?.is_anonymous;
    this.session = k;
    if (!same) this.#set(k ? this.#as : 'out');
    return !same;
  }

  // ── 게스트 ──

  /** 서버가 게스트를 받는지. 데이터베이스와 로그인 설정이 모두 준비되어야 합니다. 한 번 확인하면 다음부터는 바로 시작합니다. 답을 받지 못해 알 수 없으면 null입니다. */
  async open() {
    if (this.state !== 'out' || !this.guests) return false;
    if (json.get(OPEN)) return true;
    try {
      const [a, b] = await Promise.all([this.info(), this.#api('/auth/v1/settings', { method: 'GET', auth: false })]);
      if (a?.guest !== true || b?.external?.anonymous_users !== true) return false;
      json.set(OPEN, 1);
      return true;
    } catch (e) { return e.status >= 400 && e.status < 500 && e.status !== 429 ? false : null; }
  }

  /** 게스트를 만듭니다. 그사이 다른 탭이 만들었으면 그 게스트를 씁니다. */
  hatch() {
    return alone('pg.hatch', async () => {
      if (!this.session && !this.follow()) {
        try { this.#keep(await this.#api('/auth/v1/signup', { body: { data: {} }, auth: false })); } catch (e) {
          if (e.code === 'anonymous_provider_disabled' || e.code === 'signup_disabled') erase(OPEN);
          if (e.status === 429) throw new CloudError('이 네트워크에서 게스트를 너무 많이 만들었어요. 잠시 후 다시 시도하거나 Discord로 로그인해 주세요.', 429);
          throw e;
        }
        this.#set(this.#as);
      }
    });
  }

  /** 로그인 화면으로 이동합니다. 비밀 열쇠 없이도 안전한 PKCE 방식을 씁니다. join을 켜면 지금의 게스트에 Discord를 붙여, 기록이 그대로 이어집니다. */
  async signIn(join = false) {
    if (this.state === 'off') throw new CloudError('아직 로그인을 사용할 수 없어요.');
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    json.set(VERIFIER, verifier);
    const back = this.nav.origin + this.nav.pathname;
    const q = new URLSearchParams({ provider: 'discord', redirect_to: back, code_challenge: b64url(hash), code_challenge_method: 's256' });
    if (!join) { this.nav.assign(`${this.url}/auth/v1/authorize?${q}`); return; }
    q.set('skip_http_redirect', 'true');
    const { url } = await this.#api(`/auth/v1/user/identities/authorize?${q}`, { method: 'GET' }).catch((e) => { throw e.code === 'manual_linking_disabled' ? new CloudError('지금은 게스트 데이터를 Discord 계정에 연동할 수 없어요. 게스트로는 계속 플레이할 수 있어요.', e.status, e.code) : e; });
    if (!/^https:\/\//.test(url || '')) throw new CloudError('로그인 화면을 열지 못했어요. 다시 시도해 주세요.');
    this.nav.assign(url);
  }

  /** 페이지가 열릴 때 한 번 부릅니다. 로그인에서 막 돌아왔거나 이전 로그인이 남아 있으면 이어 갑니다. */
  async start() {
    if (this.state === 'off') return false;
    const q = new URLSearchParams(this.nav.search);
    const tail = new URLSearchParams(/(^#|&)error/.test(this.nav.hash || '') ? this.nav.hash.slice(1) : '');   // 오류는 # 뒤에 올 때도 있습니다.
    const code = q.get('code');
    const failed = q.get('error_description') || q.get('error') || tail.get('error_description') || tail.get('error');
    const kind = q.get('error_code') || tail.get('error_code');
    this.taken = kind === 'identity_already_exists';   // 이미 기록이 있는 Discord 계정에 게스트를 붙이려 했습니다.
    const why = !failed || this.taken ? '' : (q.get('error') || tail.get('error')) === 'access_denied' ? '로그인을 취소했어요.' : `로그인하지 못했어요. (${failed.slice(0, 120)})`;
    this.back = !!(code || failed);  // 방금 로그인 화면에서 돌아왔는지
    if (code || failed) { ['code', 'error', 'error_code', 'error_description', 'state'].forEach((k) => q.delete(k)); const s = q.toString(); globalThis.history?.replaceState(globalThis.history.state, '', this.nav.pathname + (s ? `?${s}` : '')); }
    try {
      const verifier = json.get(VERIFIER);
      if (code && verifier) {
        erase(VERIFIER);
        const was = this.session = json.get(SESSION);
        this.#keep(await this.#api('/auth/v1/token?grant_type=pkce', { body: { auth_code: code, code_verifier: verifier }, auth: false }));
        if (was?.user?.is_anonymous) { if (was.user.id === this.session.user.id) this.joined = true; else json.set(PARKED, was); }
      } else {
        this.session = json.get(SESSION);
      }
      if (!this.session) { this.#set('out', code && !verifier ? '로그인을 시작한 브라우저와 달라요. 이 브라우저에서 다시 로그인해 주세요.' : why); return false; }
      await this.#token();
      this.#set(this.#as, why);
      return true;
    } catch (e) {
      this.session ??= json.get(SESSION);
      if (this.session) this.#set(this.#as, code ? '로그인을 마치지 못했어요. 다시 시도해 주세요.' : '서버에 연결하지 못했어요.');
      else this.#set('out', '로그인을 마치지 못했어요. 다시 시도해 주세요.');
      return !!this.session;
    }
  }

  /** 로그인하지 않아도 볼 수 있는 공지와 서버 주소 */
  info() { return this.#api('/rest/v1/rpc/site_info', { body: {}, auth: false }); }

  /** 디스코드 봇에게 전할 소식이 생겼다고 알립니다. 안 되어도 1분마다 도는 예약 작업이 전합니다. */
  wake(body = 'wake') { this.fetch(`${this.url}/functions/v1/bot`, { method: 'POST', mode: 'no-cors', keepalive: true, body }).catch(() => {}); }

  async signOut() {
    try { await this.#api('/auth/v1/logout?scope=local'); } catch { /* 이미 끊긴 로그인 */ }
    this.#drop();
    const kept = json.get(PARKED);     // 이 기기에 맡아 둔 게스트가 있으면 그 기록으로 돌아갑니다.
    if (kept?.refresh_token) { erase(PARKED); this.session = kept; json.set(SESSION, kept); this.#set('guest'); }
  }

  /** 온라인 대전의 심판(battle/)에게 묻습니다. */
  judge(body) { return this.#api('/functions/v1/battle', { body, ms: 20000 }); }
  async judging() { if (this.state === 'off') return null; try { const r = await this.fetch(`${this.url}/functions/v1/battle`, { signal: AbortSignal.timeout(20000) }); return r.ok ? await r.json() : null; } catch { return null; } }

  /** 서버의 게임 함수를 부릅니다. 연결이 끊기면 같은 요청을 몇 번 더 보내고, 서버가 안 된다고 하면 그 까닭을 그대로 던집니다. */
  async call(name, args = {}) {
    for (let k = 0; ; k++) {
      try { return await this.#api(`/rest/v1/rpc/${name}`, { body: args }); } catch (e) {
        if (e.status && e.status < 500) throw e;
        if (k >= RETRY.length) throw new CloudError('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', e.status);
        await new Promise((r) => setTimeout(r, RETRY[k] * this.pace));
      }
    }
  }
}
