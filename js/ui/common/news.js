// 운영자가 디스코드에서 쓴 공지와 디스코드 서버 바로가기 (backend의 site_info)
import { h, date } from './dom.js';
import { json } from '../../storage/local.js';
import { RARE } from '../../core/rare.js';
import { GRADES } from '../../core/grades.js';

const SEEN = 'pg.notice';
const AGAIN = 10 * 60000;
const FONT = { 'font-family': 'system-ui, "Noto Sans KR", sans-serif' };   // 공지에는 어떤 글자든 올 수 있어, 덜어 낸 글꼴 대신 기기의 글꼴로 씁니다.

/** 공지 목록. 글은 늘 글자로만 넣습니다. */
export const newsView = (notices) => h('div.settings', notices.map((n) => h('section', h('div.sec-head', h('h3', { style: FONT }, n.title), h('small', date(n.at))), h('p', { style: { ...FONT, 'white-space': 'pre-line', 'overflow-wrap': 'anywhere' } }, n.body))));

/** 서버가 준 값을 믿지 않고 모양을 확인합니다. 초대 주소는 디스코드의 것만 씁니다. */
export function tidy(d) {
  const notices = (Array.isArray(d?.notices) ? d.notices : []).filter((n) => Number.isInteger(n?.id) && typeof n.title === 'string' && typeof n.body === 'string' && Number.isFinite(n.at));
  return { notices, invite: /^https:\/\/discord\.gg\/[\w-]{2,40}$/.test(d?.invite || '') ? d.invite : '' };
}

export class News {
  constructor(app) { this.app = app; this.notices = []; this.invite = ''; this.at = 0; }

  /** 새 공지가 있으면 한 번만 띄웁니다. 뽑는 중이거나 다른 창이 열려 있으면 닫힐 때까지 기다립니다. */
  async check(now = Date.now()) {
    if (now - this.at < AGAIN || this.app.cloud.state === 'off') return;
    this.at = now;
    let d;
    try { d = tidy(await this.app.cloud.info()); } catch { return; }   // 공지를 못 받아도 게임은 그대로 합니다.
    Object.assign(this, d);
    const fresh = d.notices.filter((n) => n.id > json.get(SEEN, 0));
    if (!fresh.length || this.waiting) return;
    this.waiting = true;
    while (this.app.director.busy || this.app.layers.list.length || document.hidden) await new Promise((r) => setTimeout(r, 1000));
    this.waiting = false;
    json.set(SEEN, Math.max(...fresh.map((n) => n.id)));
    this.app.layout.pop('공지', newsView(fresh));
  }

  get #can() { return this.app.cloud.state === 'in' && !!this.app.store.server; }

  /** 결과를 받은 직후에 부릅니다. 연출이 나오는 동안 쉬던 봇을 미리 깨워 두어, 공개되자마자 올라가게 합니다. */
  ready(best) { if (this.invite && best >= RARE && this.#can) this.app.cloud.wake('warm'); }

  /** 결과가 공개되면 부릅니다. 서버에 소개할 만한 것이 나왔으면 봇을 깨우고, 소개할 수 없는 상태면 까닭을 알려 줍니다. */
  drawn(best) {
    const { app, invite } = this;
    if (!invite || best < RARE) return;
    if (this.#can) app.cloud.wake();
    else app.toast(`Discord로 로그인하면 ${GRADES[RARE].name} 이상 획득 소식이 서버에 올라가요`);
  }

  /** 설정에 넣는 줄들. 보여 줄 것이 없으면 비어 있습니다. */
  rows() {
    const { app, notices, invite } = this;
    if (!notices.length && !invite) return [];
    return [h('h3', '소식'),
      invite && h('div.set-row', h('span', h('strong', 'Discord 서버'), h('small', app.cloud.state === 'in' ? `Discord에서도 뽑을 수 있고, ${GRADES[RARE].name} 이상 획득 소식이 올라가요` : 'Discord로 로그인하면 Discord에서도 같은 계정으로 뽑을 수 있어요')), h('a.btn.ghost.sm', { href: invite, target: '_blank', rel: 'noopener noreferrer', style: { 'text-decoration': 'none' } }, '참여하기')),
      notices.length && h('div.set-row', h('span', h('strong', '공지'), h('small', { style: FONT }, notices[0].title)), h('button.btn.ghost.sm', { type: 'button', onclick: () => app.layout.pop('공지', newsView(notices)) }, '보기'))].filter(Boolean);
  }
}
