// 휴대폰의 방향을 정하는 규칙과, 눕힌 배치가 지켜야 할 약속
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { turnOf } from '../js/ui/mobile/turn.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('너비와 높이로 방향을 정한다', () => {
  assert.equal(turnOf({ w: 412, h: 883 }), 'tall');
  assert.equal(turnOf({ w: 883, h: 356 }), 'wide');
  assert.equal(turnOf({ w: 568, h: 320 }), 'wide');
});

test('자판 때문에 창이 낮아진 것은 눕힌 것으로 보지 않는다', () => {
  assert.equal(turnOf({ w: 360, h: 300, was: 'tall', lastW: 360, typing: true }), 'tall');
  assert.equal(turnOf({ w: 360, h: 300, was: 'tall', lastW: 360 }), 'wide');
  // 글을 쓰다가 정말로 돌리면 너비가 바뀝니다.
  assert.equal(turnOf({ w: 800, h: 180, was: 'tall', lastW: 360, typing: true }), 'wide');
  assert.equal(turnOf({ w: 360, h: 420, was: 'wide', lastW: 800, typing: true }), 'tall');
});

test('눕힌 배치의 모든 규칙은 눕혔을 때만 적용된다', () => {
  const css = read('css/mobile-wide.css').replace(/\/\*[^]*?\*\//g, '').replace(/@(?:container|media)[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  for (const [, sel] of css.matchAll(/(?:^|\})\s*([^{}]+)\{/g)) for (const one of sel.split(/,(?![^(]*\))/)) assert.match(one.trim(), /^\[data-turn=wide\]/, one);
});

test('PC 배치는 눕힌 배치를 모른다', () => {
  assert.doesNotMatch(read('css/pc.css') + read('css/base.css') + read('js/ui/pc/layout.js'), /data-turn|mobile\/turn/);
  assert.ok(readdirSync(new URL('../css', import.meta.url)).includes('mobile-wide.css'));
  assert.match(read('index.html'), /css\/mobile-wide\.css\?v=/);
});
