// v52 (1708793) 构筑复核。以仓库根目录为工作目录，仅读取本地版本。
// node docs/review-v52/replay.mjs [base|shop|score|pick] [每批局数] [可选单一种子]
import {execFileSync} from 'node:child_process';
import {compileFunction} from 'node:vm';
import assert from 'node:assert/strict';

const variant = process.argv[2] || 'score';
const games = Number(process.argv[3] || 300);
const seeds = process.argv[4] ? [Number(process.argv[4])] : [20261225, 1000003, 20270101];
assert(['base', 'shop', 'score', 'pick'].includes(variant));
assert(Number.isSafeInteger(games) && games > 0 && seeds.every(Number.isSafeInteger));
// 工作区已进入 v53，历史复核仍从原版代码和原版模拟脚本取样。
const read = name => execFileSync('git', ['show', '1708793:' + name], {encoding:'utf8'});
const mc = read('tests/mc_v52.mjs');
function between(a, b) {
  const start = mc.indexOf(a), end = mc.indexOf(b, start);
  assert(start >= 0 && end > start, '模拟入口结构变化，请在 v52 复核');
  return mc.slice(start, end);
}
function edit(src, oldText, newText, n = 1) {
  assert.equal(src.split(oldText).length - 1, n, '预期的 v52 代码已变化 ' + oldText);
  return src.replaceAll(oldText, newText);
}

// 在内存中复用原入口的随机流、对局、AI、统计，跳过原文件输出部分。
let core = ['data', 'engine', 'game'].map(f => read('js/' + f + '.js')).join('\n');
let body = between('let seed0 =', 'vm.createContext(ctx);')
  + 'setup(ctx, ctx.Math, ctx.Date, ctx);\n' + between('const D = ctx.DATA', 'const avg =')
  + '\nreturn stats;';
if (variant !== 'base') body = edit(body, 'if (r && r.ok) return;', 'void r;');
if (variant === 'score' || variant === 'pick') {
  body = edit(body, 'next && n + 1 >= next.need', 'next && !old && n + 1 >= next.need');
  core = edit(core, 'nextNeed && n + 1 >= nextNeed.need', 'nextNeed && !old && n + 1 >= nextNeed.need');
}
body = edit(body, 'G.enterPairing();', 'G.enterPairing(); observe(run, gi, E, G, playerReserve);', 2);
body = edit(body, 'const r = G.switchMainArch(bestA);',
  'const r = G.switchMainArch(bestA); if (r.ok && G.canDraw().ok) report.switchWithDraw++;');

const report = {variant, gamesPerSeed: games, seeds, switchWithDraw: 0, picked: 0, rounds: {}, totals: {}, batches: []};
const recipes = [], frequency = {}, directed = new Set();
const inc = (obj, k, n = 1) => { obj[k] = (obj[k] || 0) + Number(n); };
for (const seed of seeds) {
  const setup = compileFunction(core, ['window', 'Math', 'Date', 'globalThis']);
  const simulate = compileFunction(body, ['setup', 'SEED_BASE', 'STRATEGY', 'games', 'observe', 'report']);
  function observe(run, gi, E, G, reserve) {
    const r = run.round;
    if (r < 5 || r > 8) return;
    for (const p of run.players.filter(p => p.alive)) {
      const c = E.archCounts(G.loadoutOf(p)), m = p.mainArch;
      const options = run.opened.filter(a => a !== m && c[a] >= 3).sort((a,b) => c[b] - c[a]);
      const hasMain = c[m] >= 4;
      const canPick = hasMain && options.length > 0;
      // 仅 R7 双方购物后重设偏好。并列保留原副修，无额外战斗效果。
      if (variant === 'pick' && r === 7 && canPick && (c[p.secondArch] || 0) < c[options[0]]) {
        p.secondArch = options[0];
        p.archPrefs = [m, p.secondArch];
        if (p.isPlayer) report.picked++;
      }
      const o = report.rounds[(p.isPlayer ? 'player' : 'ai') + r] ??= {};
      inc(o, 'n');
      inc(o, 'assigned', hasMain && c[p.secondArch] >= 3);
      inc(o, 'any', canPick);
      inc(o, 'multi3', hasMain && options.length >= 2);
      inc(o, 'multi4', hasMain && options.filter(a => c[a] >= 4).length >= 2);
      inc(o, 'pay4', canPick && p.gold >= 4);
      inc(o, 'keepReserve', canPick && p.gold >= 4 + (p.isPlayer ? reserve(p) : G.aiReserve(p)));
      if (p.isPlayer && r === 7 && canPick) {
        if (gi === 3 && seed === 20261225) report.example = {hero:p.heroId, main:m, second:p.secondArch, counts:c};
        recipes.push(options.map(a => {
          directed.add(m + '+' + a);
          const key = [m, a].sort().join('+');
          inc(frequency, key);
          return key;
        }));
      }
    }
  }
  const s = simulate(setup, seed, 'focus', games, observe, report);
  const values = {champ:s.playerRank.filter(x => x === 1).length, top4:s.playerRank.filter(x => x <= 4).length,
    exitPlayer:s.exitPlayerMaxed, exitAny:s.exitMaxedAny, endAny:s.endMaxedAny};
  report.batches.push({seed, ...values});
  for (const [k, v] of Object.entries(values)) inc(report.totals, k, v);
}
const top6 = Object.keys(frequency).sort((a,b) => frequency[b]-frequency[a]).slice(0, 6);
report.r7 = {directions:directed.size, top6, covered:recipes.filter(list => list.some(k => top6.includes(k))).length};
console.log(JSON.stringify(report, null, 2));
