// node tests/sim_v59.mjs [每组局数] [keep|balanced|focus|all] [输出路径] [种子偏移量]
// 逐轮记录八人擂台，含玩家出局后续算。沿用原模拟玩家的购牌策略。
import {start} from '../docs/review-v54/runner.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const n = Number(process.argv[2] || 160);
const group = process.argv[3] || 'all';
const seeds = {keep:20261227, balanced:19393931, focus:78234711};
const totals = {games:0, battles:0, seconds:0, late:0, shortLate:0, timeout:0, heroes:{}, trials:{}, focus:{}};
for (const [style,base] of Object.entries(seeds)) {
  if (group !== 'all' && group !== style) continue;
  const seed = base+Number(process.argv[5]||0);
  const {G,D,E,play,stats} = start(n,seed,style);
  const simulate = E.simulateBattle;
  E.simulateBattle = setup => {
    const res = simulate(setup);
    // 同一场试炼另算集火，不让对照组参与正式掉落、采购或随机序列。
    if (setup.trial && setup.left[0].player && [9,12].includes(setup.round) && G.setBossFocus) {
      const alt = simulate({...setup,focusBoss:true}).trial;
      assert.equal(alt.focusSeconds,4);
      const r = totals.focus[setup.round] ??= {n:0,clear:0,win:0,up:0,down:0};
      r.n++;
      if (res.trial.clear) r.clear++;
      if (alt.clear) r.win++;
      if (alt.stage>res.trial.stage) r.up++;
      if (alt.stage<res.trial.stage) r.down++;
    }
    if (setup.mode !== 'pvp') return res;
    totals.battles++;
    totals.seconds += res.duration;
    if (res.timedOut) totals.timeout++;
    const phase = setup.round<=4 ? 'early' : setup.round<13 ? 'mid' : 'late';
    if (phase==='late') {
      totals.late++;
      if (res.duration<5) totals.shortLate++;
    }
    for (const side of ['left','right']) {
      const id = setup[side][0].heroId;
      const hero = totals.heroes[id] ??= {champ:0,top4:0};
      const row = hero[phase] ??= {n:0,wins:0,missedUlt:0};
      row.n++;
      if (res.winner===side) row.wins++;
      if (res[side].firstUltAt==null) row.missedUlt++;
    }
    return res;
  };
  for (let i=0;i<n;i++) {
    play(i);
    assert.equal(new Set(G.run.ranking).size,8);
    assert.ok(G.run.tournamentFinished);
    totals.games++;
  }
  for (const {id} of D.HEROES) {
    totals.heroes[id].champ += stats.hero[id].champ;
    totals.heroes[id].top4 += stats.hero[id].top4;
  }
  for (const [round, pve] of Object.entries(stats.pve)) {
    const trial=totals.trials[round] ??= {n:0,win:0};
    trial.n+=pve.n;
    trial.win+=pve.win;
  }
  console.log(style, seed, stats.pvpBattles);
}
assert.ok(totals.games);
totals.seconds=Math.round(totals.seconds*10)/10;
if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify(totals,null,2)+'\n');
console.log(JSON.stringify(totals));
