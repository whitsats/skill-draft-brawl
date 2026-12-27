// 《选技大乱斗》v52 自动化验收脚本
// 用法: node tests/verify_v52.mjs
// 任何断言失败均输出明细并以非零退出码结束。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const root = process.cwd();
let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(msg);
    console.error('  [FAIL]', msg);
  }
}
function assertEq(actual, expected, msg) {
  const ok = actual === expected;
  if (!ok) {
    assert(false, `${msg} (actual=${JSON.stringify(actual)}, expected=${JSON.stringify(expected)})`);
  } else {
    passed++;
  }
}
function assertNear(actual, expected, eps, msg) {
  const ok = Math.abs(actual - expected) <= eps;
  if (!ok) {
    assert(false, `${msg} (actual=${actual}, expected=${expected}, eps=${eps})`);
  } else {
    passed++;
  }
}
function section(title, fn) {
  console.log(`\n=== ${title} ===`);
  try {
    fn();
  } catch (e) {
    failed++;
    failures.push(`${title}: uncaught ${e && e.stack ? e.stack : e}`);
    console.error('  [ERROR]', e && e.stack ? e.stack : e);
  }
}

function makeEnv(seed = 20261225) {
  let s = seed >>> 0;
  function detRand() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  }
  const store = {};
  const ctx = {
    console, JSON, Object, Array, Set, Map, Number, String, Boolean, parseInt, parseFloat, isNaN,
    Date: { now: () => 1766620800000 },
  };
  ctx.Math = Object.create(Math);
  ctx.Math.random = detRand;
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  vm.createContext(ctx);
  for (const f of ['data.js', 'trials.js', 'engine.js', 'game.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
  }
  return { ctx, store, D: ctx.DATA, E: ctx.ENGINE, G: ctx.GAME, C: ctx.DATA.CONFIG };
}

function runWithBatching(E, setup, stepsPerTick, skipAtTime = null) {
  const b = new E.Battle(setup);
  const dt = E.STEP_DT || 1 / 60;
  let guard = 0;
  while (!b.finished && guard++ < 10000) {
    if (skipAtTime != null && b.time >= skipAtTime) {
      while (!b.finished && guard++ < 10000) b.step(dt);
      break;
    }
    for (let k = 0; k < stepsPerTick && !b.finished; k++) {
      b.step(dt);
    }
  }
  if (!b.finished) b._finish(b._judgeByHp(), []);
  return b.result;
}

// 1. 统一战斗步长（1/60s）
section('v52.0 · 统一战斗步长（1x/2x/4x/开场跳过/中途跳过/离线模拟/PvE）', () => {
  const { E, G } = makeEnv(777);
  assertNear(E.STEP_DT, 1 / 60, 1e-12, 'ENGINE.STEP_DT 应为 1/60');

  // 最小复现：种子 7，第 10 轮，左侧 chatgpt，右侧 kimi，无牌无宝无主修 0 金
  const setup = {
    seed: 7, mode: 'pvp', round: 10,
    left: [E.makeHeroSpec('left', { heroId: 'chatgpt', cards: {}, treasures: [] }, { gold: 0, player: true })],
    right: [E.makeHeroSpec('right', { heroId: 'kimi', cards: {}, treasures: [] }, { gold: 0 })],
  };
  const rOffline = E.simulateBattle(setup);
  const r1x = runWithBatching(E, setup, 1);
  const r2x = runWithBatching(E, setup, 2);
  const r4x = runWithBatching(E, setup, 4);
  const rSkip0 = runWithBatching(E, setup, 1, 0);
  const rSkipMid = runWithBatching(E, setup, 2, 7.5);
  const rReload = E.simulateBattle(JSON.parse(JSON.stringify(setup)));

  const modes = [
    ['1x', r1x], ['2x', r2x], ['4x', r4x], ['skip0', rSkip0], ['skipMid', rSkipMid], ['reload', rReload],
  ];
  for (const [label, r] of modes) {
    assertEq(r.winner, rOffline.winner, `最小复现 ${label} 胜者一致`);
    assertEq(r.duration, rOffline.duration, `最小复现 ${label} 时长一致`);
    assertEq(r.left.heroHp, rOffline.left.heroHp, `最小复现 ${label} 左侧血量一致`);
    assertEq(r.right.heroHp, rOffline.right.heroHp, `最小复现 ${label} 右侧血量一致`);
    assertEq(r.left.heroShield, rOffline.left.heroShield, `最小复现 ${label} 左侧剩余盾一致`);
    assertEq(r.right.heroShield, rOffline.right.heroShield, `最小复现 ${label} 右侧剩余盾一致`);
    assertEq(r.left.damage, rOffline.left.damage, `最小复现 ${label} 左侧伤害一致`);
    assertEq(r.right.damage, rOffline.right.damage, `最小复现 ${label} 右侧伤害一致`);
    assertEq(r.left.healing, rOffline.left.healing, `最小复现 ${label} 左侧治疗一致`);
    assertEq(r.right.healing, rOffline.right.healing, `最小复现 ${label} 右侧治疗一致`);
  }

  // PvE 试炼：正常播放、开场跳过、中途跳过与同 rngState 下掉落完全一致
  const envA = makeEnv(2026);
  const envB = makeEnv(2026);
  for (const env of [envA, envB]) {
    env.G.newRun('deepseek');
    while (env.G.run.phase === 'draft') env.G.draftPick(env.G.run.opened[0]);
    env.G.finishDraft();
    env.G.run.round = 9;
    env.G.run.phase = 'pve';
    env.G.run.pveSeed = 99991;
    env.G.run.rngState = 12345678;
    env.G.run.players[0].cards = { b1: 2, b2: 2, b3: 1, s1: 2 };
  }
  const resA = runWithBatching(envA.E, envA.G.getPveBattle(), 1);
  const resB = runWithBatching(envB.E, envB.G.getPveBattle(), 1, 0);
  assertEq(JSON.stringify(resA.rightDead), JSON.stringify(resB.rightDead), 'PvE 击杀名单在播放与开场跳过下一致');
  assertEq(resA.winner, resB.winner, 'PvE 胜负一致');
  envA.G.finishPve(resA);
  envB.G.finishPve(resB);
  assertEq(JSON.stringify(envA.G.run.lastPve.drops), JSON.stringify(envB.G.run.lastPve.drops), '同随机状态下试炼掉落完全一致');

  // 批量 100 场随机实战对战：1x、开场跳过、中途跳过、离线模拟差异场数 = 0
  let batchDiffs = 0;
  for (let s = 1; s <= 100; s++) {
    const hA = envA.D.HEROES[s % 8].id;
    const hB = envA.D.HEROES[(s * 3 + 1) % 8].id;
    const bs = {
      seed: s * 9973, mode: 'pvp', round: (s % 14) + 1,
      left: [E.makeHeroSpec('left', { heroId: hA, cards: { b1: (s % 3) + 1, f1: (s % 2) + 1 }, treasures: [] }, { gold: s % 30 })],
      right: [E.makeHeroSpec('right', { heroId: hB, cards: { h1: (s % 3) + 1, s1: (s % 2) + 1 }, treasures: [] }, { gold: (s * 7) % 30 })],
    };
    const a = E.simulateBattle(bs);
    const b = runWithBatching(E, bs, 4, 3.2);
    if (a.winner !== b.winner || a.duration !== b.duration || a.left.damage !== b.left.damage || a.right.damage !== b.right.damage || a.left.heroHp !== b.left.heroHp || a.right.heroHp !== b.right.heroHp) {
      batchDiffs++;
    }
  }
  assertEq(batchDiffs, 0, '批量 100 场实战：4x+中途跳过 与 离线模拟差异场数为 0');
});

// 2. 战报归属、毒烧总伤、五类对账、决胜与超时区分
section('v52.0 · 战报归属、毒烧总伤、五类对账与决胜/超时', () => {
  // 2a. 单独 100 点毒伤与 100 点烧伤
  const { E } = makeEnv(101);
  const b = new E.Battle({
    seed: 11, mode: 'pvp', round: 5,
    left: [E.makeHeroSpec('left', { heroId: 'kimi', cards: {}, treasures: [] }, {})],
    right: [E.makeHeroSpec('right', { heroId: 'claude', cards: { k1: 3, k3: 3 }, treasures: [] }, {})],
  });
  const L = b.units.find((u) => u.side === 'left');
  const R = b.units.find((u) => u.side === 'right');
  R.hp = R.maxHp = 2000; R.shield = 500; R.hitsTaken = 0;
  L.hp = L.maxHp = 2000; L.shield = 0;
  b.applyDamage(null, R, 100, { category: 'poison', trueDamage: true, noBurst: true, noThorns: true }, null);
  assertNear(b.damage.left, 100, 1e-6, '100 点毒伤计入左方总伤害');
  assertNear(b.damageByCat.left.dot, 100, 1e-6, '100 点毒伤计入左方毒烧分类');
  assertEq(R.shield, 500, '毒伤无视护盾');
  assertEq(R.hitsTaken, 0, '毒伤不触发反击计数');
  assertEq(L.hp, 2000, '毒伤不触发反伤');

  b.applyDamage(null, R, 100, { category: 'burn', trueDamage: true, noBurst: true, noThorns: true }, null);
  assertNear(b.damage.left, 200, 1e-6, '追加 100 点灼烧后总伤害为 200');
  assertNear(b.damageByCat.left.dot, 200, 1e-6, '追加 100 点灼烧后毒烧分类为 200');

  // 2b. 实战五类伤害合计与总计一致（含未取整与取整）
  const bFull = E.simulateBattle({
    seed: 42, mode: 'pvp', round: 10,
    left: [E.makeHeroSpec('left', { heroId: 'qwen', cards: { p1: 3, p3: 2, p6: 2, r1: 2, m1: 3, m3: 2 }, treasures: ['t16'] }, { mainArch: 'poison' })],
    right: [E.makeHeroSpec('right', { heroId: 'claude', cards: { s1: 3, s6: 2, k1: 3, k3: 2, h1: 2 }, treasures: ['t06'] }, { mainArch: 'counter' })],
  });
  for (const side of ['left', 'right']) {
    const info = bFull[side];
    const sumRaw = Object.values(info.breakdownRaw).reduce((a, x) => a + x, 0);
    const sumInt = Object.values(info.breakdown).reduce((a, x) => a + x, 0);
    assertNear(sumRaw, info.damageRaw, 1e-6, `${side} 五类未取整合计 === damageRaw`);
    assertEq(sumInt, info.damage, `${side} 五类取整合计 === damage`);
  }

  // 2c. 交换配对顺序（pair.a=0 vs pair.b=0），玩家战报与累计战绩均读到我方引擎结果
  function runPairOrder(playerAtA) {
    const env = makeEnv(555);
    const { G, E } = env;
    G.newRun('chatgpt');
    while (G.run.phase === 'draft') G.draftPick(G.run.opened[0]);
    G.finishDraft();
    const P = G.run.players[0];
    const O = G.run.players[1];
    P.cards = { b1: 3, b2: 3, b3: 2, b5: 2 };
    O.cards = { h1: 1 };
    G.run.pairs = [{ a: playerAtA ? 0 : 1, b: playerAtA ? 1 : 0, seed: 8888, winner: null, result: null }];
    G.run.bye = null;
    G.run.phase = 'pvp';
    const setup = G.getPvpBattle();
    const engRes = E.simulateBattle(setup);
    G.resolveRound(!!engRes.playerWon, engRes);
    const pair = G.run.pairs[0];
    const mine = G.battleStatsFor(pair, 0);
    const opp = G.battleStatsFor(pair, 1);
    return { engRes, mine, opp, P, O, stats: G.run.stats, pair, env };
  }
  const ordA = runPairOrder(true);
  const ordB = runPairOrder(false);
  assert(ordA.engRes.left.damage !== ordA.engRes.right.damage, '双方伤害不同以验证不颠倒');
  assertEq(ordA.mine.damage, ordA.engRes.left.damage, 'pair.a=0 战报我方伤害等于引擎 left');
  assertEq(ordB.mine.damage, ordB.engRes.left.damage, 'pair.b=0 战报我方伤害仍等于引擎 left');
  assertEq(ordB.opp.damage, ordB.engRes.right.damage, 'pair.b=0 战报对手伤害等于引擎 right');
  assertEq(ordB.P.damage, ordB.engRes.left.damage, 'pair.b=0 玩家累计伤害等于我方引擎伤害');
  assertEq(ordB.O.damage, ordB.engRes.right.damage, 'pair.b=0 对手累计伤害等于对手引擎伤害');
  assertEq(ordB.stats.totalDamage, ordB.engRes.left.damage, 'pair.b=0 全局 totalDamage 等于我方伤害');
  assertEq(ordB.stats.totalHealing, ordB.engRes.left.healing, 'pair.b=0 全局 totalHealing 等于我方治疗');
  // 存档重载一致性
  ordB.env.G.loadRun();
  const reloadedMine = ordB.env.G.battleStatsFor(ordB.env.G.run.pairs[0], 0);
  assertEq(reloadedMine.damage, ordB.engRes.left.damage, '存档重载后玩家战报伤害一致');

  // 旧档兼容（无 byPlayer 的历史 pair.result）
  const legacyPair = { a: 3, b: 0, result: { left: { damage: 2749, healing: 100 }, right: { damage: 1489, healing: 50 } } };
  assertEq(ordB.env.G.battleStatsFor(legacyPair, 0).damage, 2749, '旧档兼容：玩家战报按开战左侧映射');
  assertEq(ordB.env.G.battleStatsFor(legacyPair, 3).damage, 1489, '旧档兼容：对手战报按开战右侧映射');

  // 2d. 决胜 sudden 与 45s 超时分开记录
  const bSudden = E.simulateBattle({
    seed: 7, mode: 'pvp', round: 10,
    left: [E.makeHeroSpec('left', { heroId: 'chatgpt', cards: {}, treasures: [] }, {})],
    right: [E.makeHeroSpec('right', { heroId: 'kimi', cards: {}, treasures: [] }, {})],
  });
  assertEq(bSudden.sudden, true, '29s 战斗进入决胜 sudden=true');
  assertEq(bSudden.timedOut, false, '29s 战斗未超时 timedOut=false');
  assertEq(bSudden.endReason, 'ko', '29s 战斗结束原因为 ko');

  // 构造必然 45s 超时的对局（超低攻高血无盾砸）
  const bTimeoutObj = new E.Battle({
    seed: 1, mode: 'pvp', round: 1,
    left: [E.makeHeroSpec('left', { heroId: 'kimi', cards: {}, treasures: [] }, {})],
    right: [E.makeHeroSpec('right', { heroId: 'kimi', cards: {}, treasures: [] }, {})],
  });
  for (const u of bTimeoutObj.units) { u.stats.atk = 0.01; u.maxHp = u.hp = 50000; u.energy = 0; }
  while (!bTimeoutObj.finished) bTimeoutObj.step(E.STEP_DT);
  assertEq(bTimeoutObj.result.sudden, true, '45s 超时战斗 sudden=true');
  assertEq(bTimeoutObj.result.timedOut, true, '45s 超时战斗 timedOut=true');
  assertEq(bTimeoutObj.result.endReason, 'timeout', '45s 超时战斗 endReason=timeout');

  // resolveRound 保留 sudden / timedOut / endReason
  const envS = makeEnv(909);
  envS.G.newRun('chatgpt');
  while (envS.G.run.phase === 'draft') envS.G.draftPick(envS.G.run.opened[0]);
  envS.G.finishDraft();
  envS.G.run.pairs = [{ a: 0, b: 1, seed: 7, winner: null, result: null }];
  envS.G.run.phase = 'pvp';
  envS.G.resolveRound(!!bSudden.playerWon, bSudden);
  assertEq(envS.G.run.pairs[0].result.sudden, true, 'pair.result 保留 sudden');
  assertEq(envS.G.run.pairs[0].result.timedOut, false, 'pair.result 保留 timedOut');
  assertEq(envS.G.run.pairs[0].result.endReason, 'ko', 'pair.result 保留 endReason');
});

// 3. 淘汰轮次排序 & 玩家出局后台续算至完赛
section('v52.0 · 淘汰轮次优先排序与后台完赛续算', () => {
  // 3a. 第 9 轮出局者排在第 8 轮出局者前面（即便负血更低）
  const env = makeEnv(31415);
  const { G } = env;
  G.newRun('gemini');
  while (G.run.phase === 'draft') G.draftPick(G.run.opened[0]);
  G.finishDraft();
  const ps = G.run.players;
  // 设 0,1 存活；2 第 9 轮 -8 血淘汰；3 第 8 轮 -1 血淘汰；4 第 9 轮 -2 血淘汰；5/6/7 存活
  ps[2].alive = false; ps[2].hp = -8; ps[2].eliminatedRound = 9;
  ps[3].alive = false; ps[3].hp = -1; ps[3].eliminatedRound = 8;
  ps[4].alive = false; ps[4].hp = -2; ps[4].eliminatedRound = 9;
  const sorted = G.sortPlayers().map((p) => p.id);
  assert(sorted.indexOf(4) < sorted.indexOf(2), '同第 9 轮淘汰：-2 血排在 -8 血前面');
  assert(sorted.indexOf(2) < sorted.indexOf(3), '第 9 轮淘汰（-8 血）排在第 8 轮淘汰（-1 血）前面');

  // 3b. 玩家在第 6 轮出局且仍有多名 AI 存活 -> 立即给玩家名次，续算不复发玩家收入/血量/生涯场次
  const env2 = makeEnv(202606);
  env2.G.newRun('kimi');
  while (env2.G.run.phase === 'draft') env2.G.draftPick(env2.G.run.opened[0]);
  env2.G.finishDraft();
  const run2 = env2.G.run;
  const P2 = run2.players[0];
  run2.round = 6;
  P2.hp = 2; // 本轮战败必死
  env2.G.enterPairing();
  const pp = env2.G.playerPair();
  assert(pp != null, '第 6 轮配到对手');
  env2.G.startPvpBattle();
  const resLose = {
    winner: 'right', playerWon: false, duration: 10, mode: 'pvp', round: 6, sudden: false, timedOut: false, endReason: 'ko',
    left: { damage: 500, damageRaw: 500, healing: 100, shielding: 0, heroHp: 0, heroMaxHp: 1000, heroShield: 0, survived: false, breakdown: { basic: 500, ult: 0, dot: 0, summon: 0, thorns: 0 }, breakdownRaw: { basic: 500, ult: 0, dot: 0, summon: 0, thorns: 0 } },
    right: { damage: 1000, damageRaw: 1000, healing: 50, shielding: 0, heroHp: 400, heroMaxHp: 1000, heroShield: 0, survived: true, breakdown: { basic: 1000, ult: 0, dot: 0, summon: 0, thorns: 0 }, breakdownRaw: { basic: 1000, ult: 0, dot: 0, summon: 0, thorns: 0 } },
    rightDead: [],
  };
  env2.G.resolveRound(false, resLose);
  assertEq(P2.alive, false, '玩家已淘汰');
  assertEq(run2.tournamentOver, true, '对玩家而言本局结束');
  assertEq(run2.tournamentFinished, false, '场上仍有多名存活 AI，赛事尚未完赛');
  assertEq(run2.playerExitRound, 6, '记录玩家离场轮次 = 6');
  assert(run2.playerExitLeaderId != null, '记录出局时领先者');
  const exitRank = P2.rank;
  const goldBeforeCont = P2.gold;
  const hpBeforeCont = P2.hp;
  const metaRunsBefore = env2.G.meta.runs;

  // 模拟刷新读档后继续后台完赛
  env2.G.loadRun();
  assertEq(env2.G.run.tournamentFinished, false, '读档后仍识别为待续算');
  env2.G.finishTournament();
  const runDone = env2.G.run;
  assertEq(runDone.tournamentFinished, true, '续算后 tournamentFinished=true');
  assert(runDone.tournamentEndRound >= 6 && runDone.tournamentEndRound <= env2.D.CONFIG.maxRounds, '记录真实赛事结束轮次');
  assertEq(runDone.round, 6, '玩家视图轮次仍为 6，不被后台续算污染');
  assertEq(runDone.players[0].rank, exitRank, '续算前后玩家最终名次保持不变');
  assertEq(runDone.players[0].gold, goldBeforeCont, '续算不给玩家重复发金币');
  assertEq(runDone.players[0].hp, hpBeforeCont, '续算不重复扣玩家血量');
  assertEq(env2.G.meta.runs, metaRunsBefore, '续算不重复写入生涯场次');
  assertEq(new Set(runDone.ranking).size, 8, '8 人名次不重复');
  assertEq(runDone.championId, runDone.ranking[0], '只产生唯一冠军且等于第 1 名');
  const aliveEnd = runDone.players.filter((p) => p.alive).length;
  assert(aliveEnd <= 1 || runDone.tournamentEndRound === env2.D.CONFIG.maxRounds, '完赛条件成立（剩 <=1 人或打满赛制轮次）');

  // 3c. 提前夺冠（第 12 轮其余 7 人全灭，玩家存活）
  const env3 = makeEnv(202612);
  env3.G.newRun('qwen');
  while (env3.G.run.phase === 'draft') env3.G.draftPick(env3.G.run.opened[0]);
  env3.G.finishDraft();
  const r3 = env3.G.run;
  r3.round = 12;
  for (let i = 2; i < 8; i++) { r3.players[i].alive = false; r3.players[i].hp = -2; r3.players[i].eliminatedRound = 10; }
  r3.players[1].hp = 3; // 输了必死
  r3.pairs = [{ a: 0, b: 1, seed: 123, winner: null, result: null }];
  r3.bye = null;
  r3.phase = 'pvp';
  const winRes = Object.assign({}, resLose, { winner: 'left', playerWon: true });
  env3.G.resolveRound(true, winRes);
  assertEq(r3.tournamentFinished, true, '提前夺冠立即完赛');
  assertEq(r3.playerExitRound, 12, '提前夺冠 playerExitRound=12');
  assertEq(r3.tournamentEndRound, 12, '提前夺冠 tournamentEndRound=12（不是 14）');
  assertEq(r3.players[0].rank, 1, '提前夺冠玩家第 1 名');
  assertEq(r3.championId, 0, '提前夺冠冠军为玩家');
});

// 4. v52.1 周期技能按来源拆开 & 灵蝶持续时间字段统一
section('v52.1 · 周期技能拆源、提升至范围与灵蝶 9 秒持续', () => {
  const { E, D } = makeEnv(42);

  // 4a. MiniMax + 1★「接着写」(b3)：第 3、6 次有 2 道声波（免反伤）；第 4 次有 1 次卡牌连击（吃反伤）；第 12 次两者都有
  {
    const b = new E.Battle({
      seed: 1, mode: 'pvp', round: 5,
      left: [E.makeHeroSpec('left', { heroId: 'minimax', cards: { b3: 1 }, treasures: [] }, {})],
      right: [E.makeHeroSpec('right', { heroId: 'claude', cards: { k1: 3 }, treasures: [] }, {})],
    });
    const L = b.units[0], R = b.units[1];
    L.stats.critRate = 0; R.stats.dodgePct = 0; R.hp = R.maxHp = 50000; L.hp = L.maxHp = 50000; R.shield = 0;
    const seq = [];
    for (let i = 1; i <= 12; i++) {
      const ev = [];
      const lHpBefore = L.hp;
      b.basicAttack(L, ev);
      const extras = ev.filter((e) => e.type === 'strike' && e.category === 'extra');
      const thorns = ev.filter((e) => e.type === 'damage' && e.category === 'thorns');
      seq.push({ atk: i, labels: extras.map((x) => x.label), count: extras.length, thornsCount: thorns.length, hpLoss: lHpBefore - L.hp });
    }
    assertEq(seq[2].count, 2, 'MiniMax+b3 第 3 次普攻触发 2 道声波');
    assertEq(seq[2].labels.join(','), '声波,声波', '第 3 次均为声波');
    assertEq(seq[2].thornsCount, 1, '第 3 次仅普攻本身吃 1 次反伤，2 道声波免反伤');
    assertEq(seq[3].count, 1, 'MiniMax+b3 第 4 次普攻触发 1 次卡牌连击');
    assertEq(seq[3].labels[0], '连击', '第 4 次为连击而非声波');
    assertEq(seq[3].thornsCount, 2, '第 4 次普攻+卡牌连击共吃 2 次反伤（声波免反伤不扩散到卡牌）');
    assertEq(seq[5].count, 2, 'MiniMax+b3 第 6 次普攻再次触发 2 道声波');
    assertEq(seq[11].count, 3, 'MiniMax+b3 第 12 次普攻同时触发 2 道声波 + 1 次连击');
  }

  // 4b. Kimi + 1★「普攻回血」(h7)：第 3、6 次均回血，且两个来源叠加
  {
    const b = new E.Battle({
      seed: 1, mode: 'pvp', round: 5,
      left: [E.makeHeroSpec('left', { heroId: 'kimi', cards: { h7: 1 }, treasures: [] }, {})],
      right: [E.makeHeroSpec('right', { heroId: 'claude', cards: {}, treasures: [] }, {})],
    });
    const L = b.units[0], R = b.units[1];
    L.stats.critRate = 0; R.hp = R.maxHp = 50000; L.maxHp = 50000; L.hp = 10000;
    const heals = [];
    for (let i = 1; i <= 6; i++) {
      const ev = [];
      b.basicAttack(L, ev);
      const hEv = ev.filter((e) => e.type === 'heal' && e.cause === 'attackHeal');
      heals.push({ atk: i, count: hEv.length, sum: hEv.reduce((s, x) => s + x.amount, 0) });
    }
    assertEq(heals[2].count, 2, 'Kimi+h7 第 3 次普攻触发 2 次独立回血');
    assertNear(heals[2].sum, L.stats.atk * (0.35 + 0.30), 1e-3, '第 3 次治疗量 = 35% + 30% 攻击力');
    assertEq(heals[5].count, 2, 'Kimi+h7 第 6 次普攻触发 2 次独立回血');
  }

  // 4c. 「拒绝回答」(s3, 每 3 次 6%) + 「套娃护盾」(s7, 每 4 次 4%)：第 3、4 次各自触发，第 12 次两者都触发
  {
    const b = new E.Battle({
      seed: 1, mode: 'pvp', round: 5,
      left: [E.makeHeroSpec('left', { heroId: 'grok', cards: { s3: 1, s7: 1 }, treasures: [] }, {})],
      right: [E.makeHeroSpec('right', { heroId: 'claude', cards: {}, treasures: [] }, {})],
    });
    const L = b.units[0], R = b.units[1];
    L.stats.critRate = 0; R.hp = R.maxHp = 50000; L.hp = L.maxHp = 50000;
    const shs = [];
    for (let i = 1; i <= 12; i++) {
      L.shield = 0;
      const ev = [];
      b.basicAttack(L, ev);
      const sEv = ev.filter((e) => e.type === 'shield' && e.cause === 'attack');
      shs.push({ atk: i, count: sEv.length, sum: sEv.reduce((s, x) => s + x.amount, 0) });
    }
    assertEq(shs[2].count, 1, 's3+s7 第 3 次普攻触发 s3 护盾');
    assertEq(shs[3].count, 1, 's3+s7 第 4 次普攻触发 s7 护盾');
    assertEq(shs[11].count, 2, 's3+s7 第 12 次普攻同时触发两个护盾');
  }

  // 4d. 普攻 8 羁绊「连击伤害提升至 115%」仅覆盖羁绊自身，不叠加为 177%，也不污染 MiniMax 声波
  {
    const allBasic = { b1: 1, b2: 1, b3: 1, b4: 1, b5: 1, b6: 1, b7: 1, b8: 1 };
    const st = E.computeStats({ heroId: 'minimax', cards: allBasic, treasures: [] });
    const synTrig = st.extraTriggers.find((x) => x.source === 'syn_basic');
    const talTrig = st.extraTriggers.find((x) => x.source === 'talent');
    const b3Trig = st.extraTriggers.find((x) => x.source === 'card:b3');
    assert(!!synTrig, '普攻 8 羁绊生成 syn_basic 触发源');
    assertNear(synTrig.pct, 1.25, 1e-6, '无CD连打将 syn_basic 提升至 1.25（而非 0.68+1.25 叠加）');
    assertNear(talTrig.pct, 0.42, 1e-6, 'MiniMax 声波保持 0.42 不被污染');
    assertEq(talTrig.noThorns, true, 'MiniMax 声波免反伤');
    assertNear(b3Trig.pct, 0.50, 1e-6, 'b3 连击保持 0.50 不被污染');
    assertEq(b3Trig.noThorns, false, 'b3 连击不免反伤');
  }

  // 4e. 反击 8 羁绊「反击伤害提升至 142%」+ k4（每 4 次 40%）独立触发
  {
    const allCounter = { k1: 1, k2: 1, k3: 1, k4: 1, k5: 1, k6: 1, k7: 1, k8: 1 };
    const st = E.computeStats({ heroId: 'claude', cards: allCounter, treasures: [] });
    const synC = st.counterTriggers.find((x) => x.source === 'syn_counter');
    const k4C = st.counterTriggers.find((x) => x.source === 'card:k4');
    assertNear(synC.pct, 1.42, 1e-6, '不动如山将 syn_counter 提升至 1.42');
    assertEq(synC.every, 3, 'syn_counter 保持每 3 次受击');
    assertEq(k4C.every, 4, 'k4 保持每 4 次受击');
    assertNear(k4C.pct, 0.40, 1e-6, 'k4 反击保持 0.40');
  }

  // 4f. 通义 + 「灵蝶护主」(m7)：开场灵蝶持续 9 秒（而非 8 秒）
  {
    const b = new E.Battle({
      seed: 1, mode: 'pvp', round: 5,
      left: [E.makeHeroSpec('left', { heroId: 'qwen', cards: { m7: 1 }, treasures: [] }, {})],
      right: [E.makeHeroSpec('right', { heroId: 'claude', cards: {}, treasures: [] }, {})],
    });
    const bfs = b.units.filter((u) => u.kind === 'summon' && u.summonType === 'butterfly');
    assertEq(bfs.length, 2, '通义+m7 开场召唤 2 只灵蝶');
    assertNear(bfs[0].expiresAt, 9, 1e-6, '未被击杀的开场灵蝶持续 9 秒');
    // 推进到 8.5 秒（让双方停火只测到期）
    for (const u of b.units) { u.nextAttackAt = 999; u.energy = 0; }
    while (b.time < 8.5) b.step(E.STEP_DT);
    assert(bfs[0].alive, '8.5 秒时灵蝶仍存活');
    while (b.time < 9.05) b.step(E.STEP_DT);
    assert(!bfs[0].alive, '9.05 秒时灵蝶正常到期');
  }
});

// 5. v52.1 卖牌预览与真实代价
section('v52.1 · 卖牌预览、退池上限 3 份与确认条件', () => {
  const { G, D } = makeEnv(888);
  G.newRun('qwen');
  while (G.run.phase === 'draft') G.draftPick(G.run.opened[0]);
  G.finishDraft();
  const P = G.run.players[0];
  // 构造召唤 8/8 满阶 + 升档 2 次（m1=5★）-> 溢出 3 层
  P.cards = { m1: 5, m2: 3, m3: 3, m4: 3, m5: 3, m6: 1, m7: 1, m8: 1, n1: 1 };
  G.run.pool.m1 = 2; // 确保退 3 份不顶上限（C 上限 12）
  const prevM1 = G.previewSellCard('m1');
  assertEq(prevM1.ok, true, 'previewSellCard m1 ok');
  assertEq(prevM1.refund, 3, '5★ 普通牌 m1 卖价按 3★ 算 = floor(2*3*0.5) = 3 金');
  assertEq(prevM1.poolReturn, 3, '5★ m1 退回牌池 3 份（而非 5 份）');
  assertEq(prevM1.before.count, 8, '卖前召唤 8/8');
  assertEq(prevM1.after.count, 7, '卖后召唤 7/8');
  assertEq(prevM1.loseMaxed, true, '卖 m1 失去满阶');
  assertEq(prevM1.before.ov, 3, '卖前溢出 3 层');
  assertEq(prevM1.after.ov, 0, '卖后溢出 0 层');
  assertEq(prevM1.needsConfirm, true, '掉满阶/溢出需要二次确认');

  // 普通中立牌不影响羁绊/满阶/溢出 -> 一步卖出不弹确认
  const prevN1 = G.previewSellCard('n1');
  assertEq(prevN1.needsConfirm, false, '卖中立 1★ 牌不需要二次确认');

  // 执行实际卖牌，验证与预览完全一致
  const poolBefore = G.run.pool.m1;
  const goldBefore = P.gold;
  const sold = G.sellCard('m1');
  assertEq(sold.ok, true, 'sellCard m1 ok');
  assertEq(sold.refund, prevM1.refund, '成交返金与预览一致');
  assertEq(sold.poolReturn, prevM1.poolReturn, '成交退池量与预览一致');
  assertEq(G.run.pool.m1 - poolBefore, 3, '实际牌池仅退回 3 份');
  assertEq(P.gold - goldBefore, 3, '实际金币 +3');
});

// 6. 人名精简、升档材料预告、第 8 轮 429 提示
section('v52.1 · 人名精简、升档材料预告与第 8 轮提示', () => {
  const { G, D } = makeEnv(1234);
  for (const h of D.HEROES) {
    assert(h.name.length <= 4, `英雄名「${h.name}」应简洁（<=4 字符）`);
  }
  for (const pre of D.AI_NAMES) {
    assert(pre.length <= 2, `AI 前缀「${pre}」应为短梗（<=2 字）`);
  }
  G.newRun('chatgpt');
  for (let i = 1; i < 8; i++) {
    const nm = G.run.players[i].name;
    assert(nm.length <= 6 && !nm.includes(' '), `AI 选手名「${nm}」应紧凑无空格（<=6 字符）`);
  }
  while (G.run.phase === 'draft') G.draftPick(G.run.opened[0]);
  G.finishDraft();

  // 第 8 轮夜市预告第 9 轮 429 反伤
  G.run.round = 7;
  G.run.phase = 'summary';
  G.run.tournamentOver = false;
  G.advanceRound();
  assertEq(G.run.round, 8, '推进到第 8 轮');
  assert(G.run.notice && G.run.notice.text.includes('429'), '第 8 轮夜市提示提前预告 429 反伤');

  // 升档预览包含材料牌与剩余份数
  const P = G.run.players[0];
  P.gold = 20;
  G.run.round=10;
  const active=G.activeCards(G.run.opened[0]);
  P.cards = Object.fromEntries(active.map((c,i)=>[c.id,i<5?3:1]));
  const pchk = G.canPromoteCard(active[0].id);
  assertEq(pchk.ok, true, '满阶 3★ 牌可升档');
  assert(pchk.material && pchk.material.name && typeof pchk.materialLeft === 'number' && pchk.materialLeft > 0, 'canPromoteCard 返回将消耗材料与剩余份数');
});

console.log(`\n==============================`);
console.log(`验收完成: PASS=${passed}, FAIL=${failed}`);
if (failed > 0) {
  console.error('失败清单:');
  failures.forEach((f, i) => console.error(`  ${i + 1}. ${f}`));
  process.exit(1);
}
