// Discord 로그인과 계정 저장. Supabase의 공개 API를 직접 불러 쓰므로 추가 라이브러리가 없습니다.
// 설정(js/config.js)이 비어 있으면 state는 'off'이고, 화면에는 로그인 단추가 나오지 않습니다.
import { json, erase } from './local.js';

const SESSION = 'pg.session';
const VERIFIER = 'pg.pkce';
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
    this.session = null;
    this.rev = 0;            // 서버에 마지막으로 저장된 판 번호
    this.state = this.url && this.key ? 'out' : 'off';
  }

  #set(state, error = '') { this.state = state; this.error = error; this.dispatchEvent(new Event('change')); }

  get user() {
    const u = this.session?.user;
    if (!u) return null;
    const m = u.user_metadata || {};
    return { id: u.id, name: m.custom_claims?.global_name || m.full_name || m.name || 'Discord 사용자', avatar: /^https:\/\/cdn\.discordapp\.com\//.test(m.avatar_url || '') ? m.avatar_url : '' };
  }

  async #api(path, { method = 'POST', body, auth = true } = {}) {
    const headers = { apikey: this.key, 'Content-Type': 'application/json' };
    if (auth) headers.Authorization = `Bearer ${await this.#token()}`;
    const r = await this.fetch(this.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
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
    if (code || failed) { ['code', 'error', 'error_code', 'error_description', 'state'].forEach((k) => q.delete(k)); const s = q.toString(); globalThis.history?.replaceState(null, '', this.nav.pathname + (s ? `?${s}` : '')); }
    try {
      const verifier = json.get(VERIFIER);
      if (code && verifier) {
        erase(VERIFIER);
        this.#keep(await this.#api('/auth/v1/token?grant_type=pkce', { body: { auth_code: code, code_verifier: verifier }, auth: false }));
      } else {
        this.session = json.get(SESSION);
      }
      if (!this.session) { this.#set('out', failed ? '로그인이 취소됐어요.' : ''); return false; }
      await this.#token();
      this.#set('in');
      return true;
    } catch (e) {
      if (this.session) this.#set('in', '서버에 연결하지 못했어요. 이 기기에는 계속 저장돼요.');
      else this.#set('out', '로그인을 마치지 못했어요. 다시 시도해 주세요.');
      return !!this.session && e.status === undefined;
    }
  }

  async signOut() {
    try { await this.#api('/auth/v1/logout?scope=local'); } catch { /* 이미 끊긴 로그인 */ }
    this.#drop();
  }

  /** 계정에 저장된 데이터를 가져옵니다. 없으면 null */
  async pull() {
    const rows = await this.#api('/rest/v1/saves?select=data,rev&limit=1', { method: 'GET' });
    this.rev = rows[0]?.rev || 0;
    return rows[0]?.data || null;
  }

  /** 저장합니다. 다른 기기가 먼저 저장했다면 { conflict: 그 데이터 }를 돌려줍니다. */
  async push(data) {
    const r = await this.#api('/rest/v1/rpc/push_save', { body: { p_data: data, p_base: this.rev } });
    if (r.ok) { this.rev = r.rev; return { ok: true }; }
    this.rev = r.rev;
    return { conflict: r.data };
  }
}
