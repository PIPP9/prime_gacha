// Discord 로그인과 서버 함수 부르기. Supabase의 공개 API를 직접 불러 쓰므로 추가 라이브러리가 없습니다.
// 설정(js/config.js)이 비어 있으면 state는 'off'이고, 화면에는 로그인 단추가 나오지 않습니다.
import { json, erase } from './local.js';

const SESSION = 'pg.session';
const VERIFIER = 'pg.pkce';
const TIMEOUT = 8000;
const RETRY = [400, 1500];     // 끊겼을 때 다시 물어보기까지 쉬는 시간
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export class CloudError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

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
    this.state = this.url && this.key ? 'out' : 'off';
  }

  #set(state, error = '') { this.state = state; this.error = error; this.dispatchEvent(new Event('change')); }

  get user() {
    const u = this.session?.user;
    if (!u) return null;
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
    if (!r.ok) throw new CloudError(d?.message || d?.msg || d?.error_description || `서버 응답 ${r.status}`, r.status);
    return d;
  }

  #keep(s) {
    if (!s?.access_token || !s.refresh_token) throw new CloudError('로그인 정보를 받지 못했어요.');
    this.session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: s.user || this.session?.user };
    json.set(SESSION, this.session);
  }

  async #token() {
    if (!this.session) throw new CloudError('로그인이 필요해요.', 401);
    if (this.session.expires_at - 60 < Date.now() / 1000) {
      this.refreshing ??= this.#api('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: this.session.refresh_token }, auth: false })
        .then((s) => this.#keep(s))
        .catch((e) => { if (e.status === 400 || e.status === 401) this.#drop(); throw e; })
        .finally(() => { this.refreshing = null; });
      await this.refreshing;
    }
    return this.session.access_token;
  }

  #drop() { this.session = null; erase(SESSION); this.#set('out'); }

  /** 로그인 화면으로 이동합니다. 비밀 열쇠 없이도 안전한 PKCE 방식을 씁니다. */
  async signIn() {
    if (this.state === 'off') throw new CloudError('아직 로그인이 연결되지 않았어요.');
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    json.set(VERIFIER, verifier);
    const back = this.nav.origin + this.nav.pathname;
    const q = new URLSearchParams({ provider: 'discord', redirect_to: back, code_challenge: b64url(hash), code_challenge_method: 's256' });
    this.nav.assign(`${this.url}/auth/v1/authorize?${q}`);
  }

  /** 페이지가 열릴 때 한 번 부릅니다. 로그인에서 막 돌아왔거나 이전 로그인이 남아 있으면 이어 갑니다. */
  async start() {
    if (this.state === 'off') return false;
    const q = new URLSearchParams(this.nav.search);
    const code = q.get('code');
    const failed = q.get('error_description') || q.get('error');
    const why = !failed ? '' : q.get('error') === 'access_denied' ? '로그인을 취소했어요.' : `로그인하지 못했어요. (${failed.slice(0, 120)})`;
    this.back = !!(code || failed);  // 방금 로그인 화면에서 돌아왔는지
    if (code || failed) { ['code', 'error', 'error_code', 'error_description', 'state'].forEach((k) => q.delete(k)); const s = q.toString(); globalThis.history?.replaceState(globalThis.history.state, '', this.nav.pathname + (s ? `?${s}` : '')); }
    try {
      const verifier = json.get(VERIFIER);
      if (code && verifier) {
        erase(VERIFIER);
        this.#keep(await this.#api('/auth/v1/token?grant_type=pkce', { body: { auth_code: code, code_verifier: verifier }, auth: false }));
      } else {
        this.session = json.get(SESSION);
      }
      if (!this.session) { this.#set('out', code && !verifier ? '로그인을 시작한 브라우저가 아니에요. 여기에서 다시 로그인해 주세요.' : why); return false; }
      await this.#token();
      this.#set('in');
      return true;
    } catch (e) {
      if (this.session) this.#set('in', '서버에 연결하지 못했어요.');
      else this.#set('out', '로그인을 마치지 못했어요. 다시 시도해 주세요.');
      return !!this.session && e.status === undefined;
    }
  }

  /** 로그인하지 않아도 볼 수 있는 공지와 서버 주소 */
  info() { return this.#api('/rest/v1/rpc/site_info', { body: {}, auth: false }); }

  async signOut() {
    try { await this.#api('/auth/v1/logout?scope=local'); } catch { /* 이미 끊긴 로그인 */ }
    this.#drop();
  }

  /** 온라인 대전의 심판(battle/)에게 묻습니다. */
  judge(body) { return this.#api('/functions/v1/battle', { body, ms: 20000 }); }
  async judging() { if (this.state === 'off') return null; try { const r = await this.fetch(`${this.url}/functions/v1/battle`, { signal: AbortSignal.timeout(20000) }); return r.ok ? await r.json() : null; } catch { return null; } }

  /** 서버의 게임 함수를 부릅니다. 연결이 끊기면 같은 요청을 몇 번 더 보내고, 서버가 안 된다고 하면 그 까닭을 그대로 던집니다. */
  async call(name, args = {}) {
    for (let k = 0; ; k++) {
      try { return await this.#api(`/rest/v1/rpc/${name}`, { body: args }); } catch (e) {
        if (e.status && e.status < 500) throw e;
        if (k >= RETRY.length) throw new CloudError('서버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.', e.status);
        await new Promise((r) => setTimeout(r, RETRY[k] * this.pace));
      }
    }
  }
}
