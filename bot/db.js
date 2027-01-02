// 데이터베이스의 bot_api 하나만 부릅니다.
export class DbError extends Error { constructor(msg, { status, code, detail } = {}) { super(msg); Object.assign(this, { status, code, detail }); } /** 사람에게 그대로 보여 줘도 되는 오류인지 */ get plain() { return ['P0001', '22023', '42501'].includes(this.code) && !/permission denied/.test(this.message); } }

export class Db {
  constructor({ url, key, fetch: f }) { this.url = url.replace(/\/+$/, ''); this.key = key; this.fetch = f; }
  async call(op, p = {}) {
    const headers = { apikey: this.key, 'Content-Type': 'application/json' };
    if (!this.key.startsWith('sb_')) headers.Authorization = `Bearer ${this.key}`;   // 예전 방식의 키
    const r = await this.fetch(`${this.url}/rest/v1/rpc/bot_api`, { method: 'POST', headers, body: JSON.stringify({ p_op: op, p }), signal: AbortSignal.timeout(15000) });
    const t = await r.text();
    let d = null;
    try { d = t ? JSON.parse(t) : null; } catch { /* JSON이 아닌 오류 */ }
    if (!r.ok) throw new DbError(d?.message || `데이터베이스 응답 ${r.status}`, { status: r.status, code: d?.code, detail: d?.details });
    return d;
  }
}
