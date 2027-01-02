// 강화와 겹침의 모습: 레벨마다 달라지고, 모든 등급에서 그림 안에 들어온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { look, shapes, STEPS } from '../js/ui/common/look.js';
import { LEVEL_MAX, STACK_MAX } from '../js/core/growth.js';
import { GRADES } from '../js/core/grades.js';

test('레벨을 하나 올리거나 한 겹 겹칠 때마다 모습이 달라지고, 그때마다 설명이 있다', () => {
  assert.equal(STEPS.length, LEVEL_MAX - 1); assert.equal(new Set(STEPS).size, STEPS.length);
  for (const G of GRADES) {
    const draw = (lv, st) => JSON.stringify(shapes(G.sides, look(lv, st)));
    for (let lv = 2; lv <= LEVEL_MAX; lv++) assert.notEqual(draw(lv, 0), draw(lv - 1, 0), `${G.name} 레벨 ${lv}`);
    for (let st = 1; st <= STACK_MAX; st++) assert.notEqual(draw(1, st), draw(1, st - 1), `${G.name} 겹침 ${st}`);
  }
  assert.ok(look(1, 0).plain && !look(2, 0).plain && !look(1, 1).plain);
});
test('꾸밈은 그림 밖으로 많이 나가지 않고, 숫자가 아닌 값이 섞이지 않는다', () => {
  for (const G of GRADES) for (const [lv, st] of [[1, 0], [6, 2], [9, 0], [11, 5]]) {
    const S = shapes(G.sides, look(lv, st), 1.3), r = lv >= 10 ? 0.76 : lv >= 7 ? 0.8 : lv >= 5 ? 0.85 : 1;
    for (const o of Object.values(S).flat()) for (const [x, y] of o.d) assert.ok(Math.hypot(x, y) * 47 * r <= 57, `${G.name} ${lv}: ${Math.hypot(x, y)}`);
  }
});
