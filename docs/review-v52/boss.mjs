// v52 离线对照。项目根目录执行 node docs/review-v52/boss.mjs
// 加 --guests 可复算各随从配置与默认首领的差异。
// 可选 --series=long|slow|mid 复算第六节的三条 16 轮曲线，仅报告赛制。
// 只读本地测试与引擎，不写游戏目录、存档或测试输出。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import assert from 'node:assert/strict';

const source = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
// 本文是历史对照。使用指定提交的测试与引擎，避免新赛制污染基线。
const baseline = file => execFileSync('git',['show','17087937dd0dfd80d4d0559d3329aff8a13f12d6:'+file],{encoding:'utf8',windowsHide:true});
const core = ['data','engine','game'].map(f => baseline('js/' + f + '.js')).join('\n');
const init = compileFunction(core, ['window','Math','Date','globalThis']);
const mc = baseline('tests/mc_v52.mjs');
const offset = mark => {
  const at = mc.indexOf(mark);
  assert.ok(at >= 0, 'v52 模拟入口已变更，缺少 ' + mark);
  return at;
};
// 在内存中接入 v52 的原策略，替换加载和写报告步骤。按原版设定绑定时钟与随机数。
const simulate = compileFunction(
  mc.slice(offset('let seed0 ='), offset('vm.createContext(ctx);')) +
  'setup(ctx,ctx.Math,ctx.Date,ctx);\n' +
  mc.slice(offset('const D = ctx.DATA'), offset('const avg =')) + '\nreturn stats;',
  ['setup','SEED_BASE','STRATEGY','games']
);
const series = {
  base: [0,3,4,4,4,5,5,5,6,6,7,7,8,8,9],
  long: [0,3,4,4,4,5,5,5,6,6,7,7,8,8,9,9,10],
  slow: [0,3,3,3,4,4,4,4,5,5,6,6,7,7,8,8,9],
  mid:  [0,3,4,4,4,5,5,5,5,6,6,6,7,7,8,8,9],
};
const key = process.argv.find(a => a.startsWith('--series='))?.split('=')[1] ?? 'base';
assert.ok(Object.hasOwn(series, key));
const size = Number(process.argv.find(a => a.startsWith('--size='))?.split('=')[1] ?? 300);
assert.ok(Number.isSafeInteger(size) && size > 0);
const seeds = [20261225, 1000003, 20270101];
const matches = [];
const samples = [];
const model = {};
compileFunction(source('js/trials.js'), ['window'])(model);
let E;
const solo = process.argv.includes('--solo');
const seriesReport = {key, games: 0, personalMax: 0, anyMax: 0, finalMax: 0};
for (const [group, seed] of seeds.entries()) {
  const stats = simulate((ctx, ...args) => {
    init(ctx, ...args);
    const config = ctx.DATA.CONFIG;
    assert.deepEqual(config.lossDamage, series.base);
    config.maxRounds = series[key].length - 1;
    config.lossDamage = series[key].slice();
    // 复测使用原始方法，避免重新播放时再次采集战前样本。
    E = {...ctx.ENGINE};
    if (key !== 'base') return;
    const original = E.simulateBattle;
    ctx.ENGINE.simulateBattle = (spec, ...rest) => {
      const r = original(spec, ...rest);
      if (spec.mode === 'pve' && (spec.round === 12 ||
          (!solo && spec.left[0].player && [3,6,9].includes(spec.round)))) {
        // 卡牌与宝物在夜市会变，先复制战前的值。
        samples.push({group, left: structuredClone(spec.left), seed: spec.seed, round: spec.round,
          win: r.playerWon, t: r.duration, ko: r.rightDead.length});
      }
      return r;
    };
  }, seed, 'focus', size);
  assert.equal(stats.games, size);
  matches.push(...stats.perGame);
  seriesReport.games += stats.games;
  seriesReport.personalMax += stats.exitPlayerMaxed;
  seriesReport.anyMax += stats.exitMaxedAny;
  seriesReport.finalMax += stats.endMaxedAny;
  console.error('seed', seed, 'games', size);
}
for (const r of [12,14,15,16]) {
  seriesReport['player' + r] = matches.filter(g => g.playerExitRound >= r).length;
  seriesReport['end' + r] = matches.filter(g => g.tournamentEndRound >= r).length;
}
seriesReport.champs = matches.filter(g => g.playerRank === 1).length;
seriesReport.mean = matches.reduce((v,g) => v + g.playerExitRound, 0) / matches.length;
console.log(JSON.stringify(seriesReport, null, 2));
if (key !== 'base') process.exit(0);

function duel(sample) {
  const setup = {left: sample.left, seed: sample.seed, round: sample.round, mode: 'pve'};
  const original = E.simulateBattle({...setup, right: E.makeMobWave(sample.round)});
  assert.deepEqual([original.playerWon, original.duration, original.rightDead.length],
                   [sample.win, sample.t, sample.ko]);
  const fight = model.TRIALS.test(E, sample, false, solo);
  const {win} = fight;
  return {...fight, n: 1, oldWin: +sample.win, win: +win, oldT: sample.t,
    lost: +(sample.win && !win), gained: +(!sample.win && win)};
}

const report = {};
const variants = {};
const variantArch = {};
const demos = new Set();
const tryGuests = process.argv.includes('--guests') && !solo;
for (const sample of samples) {
  const seat = sample.left[0];
  const label = seat.player ? 'player' : 'ai';
  const row = duel(sample);
  if (seat.player && process.argv.includes('--examples') && !row.win) {
    const key = sample.round + '/' + row.stage;
    if(!demos.has(key)){
      demos.add(key);
      console.log('demo',key,seat.loadout.heroId,JSON.stringify([sample.seed,seat.gold,seat.mainArch,seat.loadout.cards,seat.loadout.treasures]));
    }
  }
  if (tryGuests && seat.player) {
    for (const guest of model.TRIALS.guests[sample.round] || []) {
      const result = model.TRIALS.test(E, {...sample, guest});
      const group = variants[guest] ??= {round:sample.round, n:0, win:0, t:0, timeout:0, gained:0, lost:0, check:0, checkWin:0};
      const archKey = guest + '.' + seat.mainArch;
      const arch = variantArch[archKey] ??= {n:0, original:0, standard:0, variant:0};
      arch.n++;
      arch.original += +sample.win;
      arch.standard += row.win;
      arch.variant += +result.win;
      group.gold = (group.gold ?? 0) + result.gold;
      group.cards = (group.cards ?? 0) + result.cards;
      arch.timeWin = (arch.timeWin ?? 0) + result.timeWin;
      group.n++;
      group.win += +result.win;
      group.t += result.t;
      group.timeout += result.timeout;
      group.timeWin = (group.timeWin ?? 0) + result.timeWin;
      group.gained += +(!row.win && result.win);
      group.lost += +(row.win && !result.win);
      if (sample.group === 2) { group.check++; group.checkWin += +result.win; }
    }
  }
  const prefix = sample.round === 12 ? '' : 'r' + sample.round + '.';
  const names = [prefix + label, prefix + label + '.' + seat.mainArch];
  if (seat.player) names.push(prefix + (sample.group === 2 ? 'holdout' : 'tuning'));
  for (const name of names) {
    const summary = report[name] ??= {stages: [0,0,0,0,0]};
    summary.stages[row.stage]++;
    for (const [k,v] of Object.entries(row)) {
      if (k !== 'stage') summary[k] = (summary[k] ?? 0) + v;
    }
  }
}
for (const [guest, group] of Object.entries(variants)) {
  for (const f of ['gold','cards','t']) group[f] = +(group[f] / group.n).toFixed(2);
  console.log('variant', guest, JSON.stringify(group));
}
if (tryGuests) console.table(variantArch);
for (const summary of Object.values(report)) {
  for (const field of ['t','oldT']) summary[field] = +(summary[field] / summary.n).toFixed(2);
}
console.table(Object.fromEntries(Object.entries(report).map(([k, {n,oldWin,win,timeout,timeWin,oldT,t}]) =>
  [k, {n,oldWin,win,timeout,timeWin,oldT,t}])));
for (const [name, group] of Object.entries(report)) {
  if (/(player|ai|tuning|holdout)$/.test(name)) console.log(name, JSON.stringify(group));
}
if (size === 300 && solo) {
  const p = report.player;
  assert.deepEqual([p.n,p.oldWin,p.win], [631,495,497]);
  assert.deepEqual([report.ai.n,report.ai.oldWin,report.ai.win], [2496,921,985]);
}
if (size === 300 && tryGuests) {
  for (const [guest, win] of Object.entries({truncated: 874, wrapper: 633, inject: 630, gpu: 631, overload: 632})) {
    assert.equal(variants[guest].win, win);
  }
}
if (size === 300 && !solo) {
  for (const r of Object.values(report)) assert.equal(r.n, r.stages.reduce((a,b) => a + b, 0));
  assert.deepEqual([report.ai.n,report.ai.oldWin,report.ai.win], [2496,921,930]);
  for (const [name,n,oldWin,win] of [
    ['r6.player',900,888,871], ['r9.player',808,622,621], ['player',631,495,495],
  ]) {
    const row = report[name];
    assert.deepEqual([row.n,row.oldWin,row.win], [n,oldWin,win]);
  }
}
