// 디스코드 API와 서명 확인
const API = 'https://discord.com/api/v10';
const hex = (s) => (/^([0-9a-f]{2})+$/i.test(s || '') ? Uint8Array.from(s.match(/../g), (b) => parseInt(b, 16)) : null);

/** 디스코드가 보낸 요청이 맞는지 서명으로 확인합니다. 5분이 넘은 요청은 받지 않습니다. */
export async function verify(publicKey, signature, timestamp, body, now = Date.now()) {
  const k = hex(publicKey), s = hex(signature);
  if (k?.length !== 32 || s?.length !== 64 || !/^\d{1,12}$/.test(timestamp || '') || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  try {
    const key = await crypto.subtle.importKey('raw', k, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, s, new TextEncoder().encode(timestamp + body));
  } catch { return false; }
}

export class DiscordError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

export class Discord {
  constructor({ token, fetch: f, sleep }) { this.token = token; this.fetch = f; this.sleep = sleep; }

  /** 너무 잦다는 답을 받으면 알려 준 만큼 쉬었다가 다시 합니다. auth를 끄면 봇 토큰 없이 부릅니다. */
  async call(method, path, body, { auth = true, reason } = {}) {
    for (let k = 0; ; k++) {
      const headers = { 'User-Agent': 'DiscordBot (https://pipp9.github.io/prime_gacha/, 1)' };
      if (auth) headers.Authorization = `Bot ${this.token}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason);
      const r = await this.fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      const t = await r.text();
      let d = null;
      try { d = t ? JSON.parse(t) : null; } catch { /* JSON이 아닌 오류 */ }
      if (r.ok) return d;
      const wait = Number(d?.retry_after ?? r.headers.get('retry-after') ?? 1);
      if (r.status === 429 && k < 5 && wait < 30) { await this.sleep(wait * 1000 + 100); continue; }
      if (r.status >= 500 && k < 2 && method !== 'POST') { await this.sleep(700 * (k + 1)); continue; }
      // 주소에는 잠깐 쓰는 열쇠가 들어 있을 수 있어 오류에 적지 않습니다.
      throw new DiscordError(`Discord 오류 ${r.status}${d?.message ? `: ${d.message}` : ''}${d?.errors ? ` ${JSON.stringify(d.errors).slice(0, 300)}` : ''}`, r.status, d?.code);
    }
  }
}

const bits = (...n) => n.reduce((a, b) => a | (1n << BigInt(b)), 0n);
/** 권한의 비트 번호 */
export const P = { invite: 0, kick: 1, ban: 2, admin: 3, channels: 4, guild: 5, react: 6, view: 10, send: 11, messages: 13, embed: 14, attach: 15, history: 16, everyone: 17, emoji: 18, nicknames: 27, roles: 28, webhooks: 29, commands: 31, manageThreads: 34, threads: 35, secretThreads: 36, threadSend: 38, moderate: 40 };
export const perm = (...names) => bits(...names.map((n) => P[n]));

/** 봇이 서버에서 쓰는 권한. 관리자 권한은 받지 않습니다. 운영자 역할에 줄 권한(messages, moderate)은 봇도 가지고 있어야 줄 수 있습니다. */
export const BOT_PERMS = perm('invite', 'channels', 'guild', 'react', 'view', 'send', 'messages', 'embed', 'attach', 'history', 'everyone', 'emoji', 'roles', 'threads', 'secretThreads', 'threadSend', 'moderate');
