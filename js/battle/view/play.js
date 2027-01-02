// 한 턴에 일어난 일을 차례로 보여 줍니다. 계산은 이미 끝나 있고, 여기서는 보이는 순서만 정합니다.
import { tween, wait, ease, clock } from '../../ui/common/anim.js';
import { lerp } from '../../stage/math.js';
import { TEAM, slot } from './gfx.js';
import { SKILLS } from '../words.js';

const HUE = { seal: [1, 1, 1], sieve: [0.05, 0.75, 0.7], veil: [0.45, 0.4, 0.95], mend: [0.4, 0.9, 1], cast: [0.1, 0.7, 1], burst: [1, 0.35, 0.6] };

/** d: 서버나 로컬 대전이 준 보고. 다 보여 준 뒤에 상태를 옮깁니다. */
export async function playTurn(board, d, { fast = false, sound, float = () => {}, note = () => {}, gaze = async () => {}, hurt = () => {} } = {}) {
  const { view: V, F, cam } = board;
  const ev = d.events;
  V.meet(d);
  const quick = clock.reduced || fast;
  const left_ = { hp: new Map(), dur: new Map() };      // 한 턴에 여러 번 맞을 때 남은 값
  const mine = (id) => V.units[id].side === V.side;
  const col = (id) => TEAM[slot(V, V.units[id].side)];
  const spot = (i) => cam.spot(i);
  const fig = (id) => board.fig(id);
  const far = (i) => { const p = spot(i); return Math.hypot(p[0] - cam.x, p[2] - cam.z) > cam.dist * 1.4 + 6; };
  const ring = (i, r, c, life = 0.8) => board.discs.push({ at: spot(i), r, col: [...c, 0.95], kind: 1, sides: 7, life, lift: 0.12 });

  for (const p of ev.prep) {
    const c = HUE[p.skill];
    note(p.u, SKILLS[p.skill].name);
    fig(p.u).hot = 1;
    ring(p.at, p.r + 0.9, c, 0.9);
    for (const i of p.cells) board.pulse(i, 0.9);
    sound?.tone?.(71, { dur: 0.7, gain: 0.07, type: 'triangle', to: 78 });
    if (!quick) await wait(420);
  }

  const cast = async (p) => {
    await gaze(p.at);
    note(p.u, SKILLS[p.skill].name);
    const from = fig(p.u);
    from.hot = 1;
    const a = [from.at[0], from.at[1] + 0.8, from.at[2]];
    board.beams.push({ a, b: spot(p.at), col: [...HUE[p.skill], 1], w: 0.16, arc: 0.7, life: 0.5 });
    if (!quick) await wait(240);
    ring(p.at, p.r + 1, HUE[p.skill], 0.8);
    for (const i of p.cells) board.pulse(i, 0.7);
    sound?.tone?.(74, { dur: 0.5, gain: 0.07, type: 'triangle', to: 62 });
    if (!quick) await wait(260);
  };

  // 공격이 먼저입니다. 여기서 쓰러진 유닛은 움직이지 못합니다.
  for (const p of ev.cast) if (p.skill === 'burst') await cast(p);
  if (ev.hits.length) {
    await gaze((ev.hits.find((h) => mine(h.to)) || ev.hits[0]).b);
    for (const h of ev.hits) {
      const v = fig(h.to), to = [v.at[0], v.at[1] + 0.7, v.at[2]];
      if (h.from >= 0) {
        const u = fig(h.from); u.hot = 1;
        const from = [u.at[0], u.at[1] + 0.75, u.at[2]];
        board.beams.push({ a: from, b: to, col: [...col(h.from), 1], w: 0.13, arc: V.units[h.from].range > 1 ? 0.5 : 0.1, life: 0.42 });
      }
    }
    sound?.hiss?.({ dur: 0.3, gain: 0.10, from: 5200, to: 900 });
    if (!quick) await wait(230);
    for (const h of ev.hits) {
      const v = fig(h.to);
      v.hot = 1;
      board.spray([v.at[0], v.at[1] + 0.5, v.at[2]], [1, 1, 1], 8, 1.2);
      const u = V.units[h.to];
      if (h.hp > 0) left_.hp.set(h.to, Math.max(0, (left_.hp.get(h.to) ?? u.hp) - h.hp));
      let off = 0;
      for (const [i, left] of h.cells) { off += (left_.dur.get(i) ?? V.dur[i]) - left; left_.dur.set(i, left); }
      v.cover = Math.max(0, v.cover - off);
      v.want = (left_.hp.get(h.to) ?? u.hp) / u.full;
      float([v.at[0], v.at[1] + 1.2, v.at[2]], `${h.hp > 0 ? '체력' : '보호막'} -${h.dmg}`, mine(h.to), h.hp > 0);
      hurt(h.to, left_.hp.get(h.to) ?? u.hp, v.cover, h.dmg);
      for (const [i, left] of h.cells) { board.pulse(i, 0.9); if (!left) { board.crumble(i); if (!far(i)) board.spray(spot(i), [0.75, 0.88, 1], 10, 0.8, 1.6); } }
      if (h.back && h.from >= 0) { const u = fig(h.from); const w = V.units[h.from]; left_.hp.set(h.from, Math.max(0, (left_.hp.get(h.from) ?? w.hp) - h.back)); u.want = left_.hp.get(h.from) / w.full; float([u.at[0], u.at[1] + 1.2, u.at[2]], `체력 -${h.back}`, mine(h.from), true); hurt(h.from, left_.hp.get(h.from), u.cover, h.back); }
    }
    sound?.tone?.(43, { dur: 0.35, gain: 0.12, type: 'triangle', to: 31 });
    if (!quick) await wait(760);                       // 막대가 줄어드는 것을 볼 시간
  }

  for (const id of ev.dead) {
    const f = fig(id);
    note(id, '파괴', true);
    sound?.tone?.(55, { dur: 1.1, gain: 0.12, type: 'sawtooth', to: 28 });
    for (let k = 0; k < 3; k++) board.spray([f.at[0], f.at[1] + 0.7, f.at[2]], k ? col(id) : [1, 1, 1], 24, 1.9 + k * 0.4);
    ring(V.units[id].at >= 0 ? V.units[id].at : 0, 2.6, col(id), 1);
    await tween(quick ? 1 : 620, (k) => { f.crack = k * 1.4; f.alpha = 1 - k; f.show = 0; }, ease.in);
  }
  const beat = quick ? 1 : Math.max(46, Math.min(190, 2100 / Math.max(1, ev.ticks.length)));
  let step = 0;
  const late = ev.cast.filter((p) => p.skill !== 'burst');
  for (const t of ev.ticks) {
    if (late.length && t === ev.ticks.at(-1)) for (const p of late.splice(0)) await cast(p);      // 멀리서 얻는 능력은 걸음을 마친 뒤에
    const go = t.moves.map(([id, a, b]) => {
      const f = fig(id), p = spot(a), q = spot(b);
      const long = Math.hypot(p[0] - q[0], p[2] - q[2]);
      f.moving = true;
      if (!f.show) { f.at = [...p]; f.ground = p[1]; }
      f.show = mine(id) || d.events.sees?.(b) !== false ? 1 : 0;
      return { f, p, q, arc: long > 1.6 ? 0.9 + long * 0.16 : 0.10 + Math.max(0, q[1] - p[1]) * 0.45, long };
    });
    const ms = go.some((g) => g.long > 1.6) && !quick ? Math.max(beat, 460) : beat;
    if (go.length) {
      await tween(ms, (k) => { for (const { f, p, q, arc, long } of go) { f.at = [lerp(p[0], q[0], k), lerp(p[1], q[1], k) + arc * 4 * k * (1 - k), lerp(p[2], q[2], k)]; f.ground = k < 0.5 ? p[1] : q[1]; if (long > 1.6) f.spin = k * 6.28; } }, go.some((g) => g.long > 1.6) ? ease.inOut : ease.linear);
      for (const g of go) { g.f.spin = 0; if (g.long > 1.6) board.spray([g.q[0], g.q[1], g.q[2]], col(g.f.id), 9, 1.1); }
    }
    let heard = 0;
    for (const [i, id, was] of t.caps) {
      const side = V.units[id].side;
      board.own(i, side); board.pulse(i, 1);
      if (!far(i) && !quick) board.spray(spot(i), col(id), was > 0 ? 12 : 5, was > 0 ? 1.3 : 0.7);
      if (F.land[i]) { ring(i, 2.4, col(id), 1.1); float(spot(i), '+5', mine(id)); }
      if (mine(id) && heard++ < 2) sound?.tone?.(67 + [0, 2, 4, 7, 9][step % 5], { dur: 0.22, gain: 0.045, type: 'triangle' });
    }
    if (t.caps.length) step++;
    for (const id of t.stops) { const f = fig(id); f.hot = 0.5; if (mine(id)) sound?.tone?.(50, { dur: 0.14, gain: 0.05, type: 'square' }); }
    if (!go.length && t.caps.length && !quick) await wait(160);
  }
  for (const f of board.figs.values()) f.moving = false;

  for (const p of late) await cast(p);

  V.apply(d);
  board.sync();
  if (!quick) await wait(140);
}
