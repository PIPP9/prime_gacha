// 화면 전환의 빗금이 어떤 화면에서도 바깥에서 들어와 바깥으로 나가는지 셈합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sweep } from '../js/ui/common/anim.js';

test('모든 빗금이 왼쪽 바깥에서 시작해 오른쪽 바깥에서 끝난다', () => {
  for (const [w, h] of [[320, 568], [360, 800], [412, 915], [500, 992], [768, 1024], [915, 412], [1366, 768], [1920, 1080], [3440, 1440]]) {
    const p = sweep(w, h);
    const lean = Math.tan((p.lean * Math.PI) / 180) * (p.tall / 2);
    for (const b of p.widths) {
      assert.ok(p.from + b + lean <= 0, `${w}×${h} 시작`);
      assert.ok(p.to - lean >= w, `${w}×${h} 끝`);
    }
    assert.ok(p.widths.every((b) => b < w / 2), '너무 굵지 않다');
  }
});

test('CSS의 빗금 높이와 셈이 같다', () => {
  const css = readFileSync(new URL('../css/base.css', import.meta.url), 'utf8');
  const [, rule] = css.match(/\.wipe i \{([^}]*)\}/);
  assert.match(rule, /top: -5%; bottom: -5%; left: 0/);
  assert.equal(sweep(100, 1000).tall, 1100);
  assert.doesNotMatch(css.match(/\.wipe i:nth-child\(even\) \{([^}]*)\}/)[1], /width/);
});
