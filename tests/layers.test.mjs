// 뒤로 가기와 Esc가 맨 위의 화면 하나에만 닿는지 봅니다. 브라우저의 방문 기록을 흉내 냅니다.
import test from 'node:test';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { Layers } from '../js/ui/common/layers.js';

function browser() {
  const on = {};
  const stack = [{ state: null, url: 'before', out: true }, { state: null, url: '#draw' }];
  let k = 1;
  globalThis.HTMLButtonElement = class {};
  globalThis.location = { hash: '#draw' };
  globalThis.addEventListener = (t, f) => { on[t] = f; };
  globalThis.history = {
    get state() { return stack[k].state; },
    replaceState(s, _, u) { stack[k] = { state: s, url: u ?? stack[k].url }; },
    pushState(s, _, u) { stack.splice(++k, 9, { state: s, url: u ?? stack[k - 1].url }); },
    back() { k--; if (!stack[k].out) on.popstate(); },
  };
  return { back: () => history.back(), key: (key, target = {}) => on.keydown({ key, target, preventDefault() {} }), get left() { return !!stack[k].out; }, get url() { return stack[k].url; } };
}

test('뒤로 가기는 맨 위 하나만 닫고, 떠 있는 것이 없으면 나간다', () => {
  const b = browser();
  const L = new Layers(() => '#codex');
  const log = [];
  const a = L.open(() => { log.push('a'); a(); });
  const c = L.open(() => { log.push('c'); c(); });
  b.back();
  assert.deepEqual(log, ['c']);
  b.back();
  assert.deepEqual(log, ['c', 'a']);
  assert.equal(b.left, false);
  assert.equal(b.url, '#codex');
  b.back();
  assert.equal(b.left, true);
});

test('버튼으로 닫은 뒤에도 뒤로 가기 한 번이면 나간다', () => {
  const b = browser();
  const L = new Layers();
  L.open(() => {})();
  L.open(() => {})();
  b.back();
  assert.equal(b.left, true);
});

test('닫히지 않고 버티는 화면은 다음 뒤로 가기도 받는다', () => {
  const b = browser();
  const L = new Layers();
  let n = 0;
  const leave = L.open(() => { if (++n === 2) leave(); });
  b.back(); b.back();
  assert.equal(n, 2);
  assert.equal(b.left, false);
});

test('Esc는 맨 위에만, Enter는 버튼 위가 아닐 때만 닿는다', () => {
  const b = browser();
  const L = new Layers();
  const log = [];
  L.open(() => log.push('아래'), () => log.push('아래 엔터'));
  const up = L.open(() => { log.push('위'); up(); });
  b.key('Enter');
  b.key('Escape');
  b.key('Enter', new HTMLButtonElement());
  b.key('Enter');
  assert.deepEqual(log, ['위', '아래 엔터']);
});

test('사이트의 모든 자바스크립트가 문법에 맞다', () => {
  const root = new URL('../js/', import.meta.url).pathname;
  for (const f of readdirSync(root, { recursive: true }).filter((n) => n.endsWith('.js'))) execFileSync(process.execPath, ['--check', root + f], { stdio: 'pipe' });
});
