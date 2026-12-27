// 《选技大乱斗》v53 蒙特卡洛模拟入口（可重复运行、双时间点口径 + 机制诊断）
// 用法: node tests/mc_v52.mjs [games=300] [outFile] [seedBase=20261225] [strategy=focus|balanced|keep]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const games = Number(process.argv[2] || 300);
const outFile = process.argv[3] || '';
const SEED_BASE = (Number(process.argv[4]) || 20261225) >>> 0;
const STRATEGY = process.argv[5] || 'focus';
const root = process.cwd();

let seed0 = SEED_BASE;
function detRand() {
  seed0 = (Math.imul(seed0, 1664525) + 1013904223) >>> 0;
  return seed0 / 4294967296;
}
let mcSeed = (SEED_BASE ^ 0x5bd1e995) >>> 0;
function mcRand() {
  mcSeed = (Math.imul(mcSeed, 1664525) + 1013904223) >>> 0;
  return mcSeed / 4294967296;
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
ctx.localStorage = null;
vm.createContext(ctx);
for (const f of ['data.js', 'trials.js', 'engine.js', 'game.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
}
const D = ctx.DATA, E = ctx.ENGINE, G = ctx.GAME;
const HERO_IDS = D.HEROES.map((h) => h.id);
const ARCH_IDS = D.ARCH_IDS;
const NEEDS = D.SYNERGY_NEEDS;

const stats = {
  games: 0,
  seedBase: SEED_BASE,
  strategy: STRATEGY,
  // 完赛口径（唯一真排名）
  hero: Object.fromEntries(HERO_IDS.map((id) => [id, { n: 0, champ: 0, top4: 0 }])),
  heroPlayer: Object.fromEntries(HERO_IDS.map((id) => [id, { n: 0, champ: 0, top4: 0 }])),
  heroAI: Object.fromEntries(HERO_IDS.map((id) => [id, { n: 0, champ: 0, top4: 0 }])),
  arch: Object.fromEntries(ARCH_IDS.map((id) => [id, { n: 0, top4: 0, champ: 0 }])),
  archPlayer: Object.fromEntries(ARCH_IDS.map((id) => [id, { n: 0, top4: 0 }])),
  archAI: Object.fromEntries(ARCH_IDS.map((id) => [id, { n: 0, top4: 0 }])),
  // ChatGPT + 冰冻分组诊断
  groups: {
    chatgpt_freeze: { n: 0, champ: 0, top4: 0 },
    chatgpt_other: { n: 0, champ: 0, top4: 0 },
    other_freeze: { n: 0, champ: 0, top4: 0 },
    other_other: { n: 0, champ: 0, top4: 0 },
  },
  // 试炼
  pve: Object.fromEntries([3, 6, 9, 12].map((r) => [r, { n: 0, win: 0 }])),
  // 战斗指标
  durations: [],
  pvpBattles: 0,
  sudden: 0,
  timeoutPvp: 0,
  // 两个时间点满阶口径
  exitMaxedAny: 0,
  exitPlayerMaxed: 0,
  endMaxedAny: 0,
  endPlayerMaxed: 0,
  everMaxedAny: 0,
  everPlayerMaxed: 0,
  firstMaxedRounds: [],
  // 溢出与升档（按玩家 / AI 拆开）
  playerMaxedArchs: 0, playerOvSum: 0, playerOvFull: 0, playerUpgrades: 0,
  aiMaxedArchs: 0, aiOvSum: 0, aiOvFull: 0, aiUpgrades: 0,
  // 玩家离场与终局表现
  playerRank: [], playerGoldEnd: [],
  playerExitRounds: [], tournamentEndRounds: [],
  earlyPlayerExits: 0,
  // 机制诊断：总伤/反伤占比/有效治疗
  pairReady: 0, pairUsed: 0, wishes: 0, sawUrPhase: 0,
  rewardTiers: Object.fromEntries(D.CONFIG.pveRounds.map(r=>[r,[0,0,0,0,0]])),
  diagTotalDmg: 0, diagThornsDmg: 0, diagHeal: 0,
  // 逐局简要记录（便于交叉分析）
  perGame: [],
};

function heroPickArch(P) {
  const hero = D.HERO_BY_ID[P.heroId];
  const prefs = (hero.prefs || []).filter((a) => G.run.opened.includes(a));
  const counts = G.run.draft.picks ? Object.values(G.run.draft.picks) : [];
  let best = null, bs = -1e9;
  for (const a of G.run.opened) {
    const crowd = counts.filter((x) => x === a).length;
    let s = prefs.indexOf(a) === 0 ? 5 : prefs.indexOf(a) === 1 ? 3.6 : 0.8;
    if (STRATEGY === 'balanced') {
      // 均衡策略更避开同行，允许更多非偏爱系样本
      s = prefs.indexOf(a) === 0 ? 3.2 : prefs.indexOf(a) === 1 ? 2.6 : 1.8;
      s -= crowd * 1.4;
      s += mcRand() * 1.6;
    } else {
      s -= crowd * 0.9;
      s += (Math.abs(Math.sin(a.length * 7.3 + P.id)) * 0.6);
    }
    if (s > bs) { bs = s; best = a; }
  }
  return best;
}

function cardScore(P, c) {
  const old = P.cards[c.id] || 0;
  if (old >= D.MAX_STAR) return -999;
  let s = c.rarity === 'C' ? 1.0 : c.rarity === 'R' ? 2.2 : 3.4;
  if (old > 0) s += 1.2 + old * 0.45;
  if (c.arch !== 'neutral') {
    const idx = P.archPrefs.indexOf(c.arch);
    if (idx === 0) s += STRATEGY === 'balanced' ? 2.3 : 3.0;
    else if (idx > 0) s += 1.8;
    const n = E.archCounts(G.loadoutOf(P))[c.arch] || 0;
    const sg = D.SYNERGIES[c.arch];
    const fullNeed = sg.steps[sg.steps.length - 1].need;
    const starNeed = D.CONFIG.overflowThreeStars || 5;
    let three = 0;
    const owned = P.cards || {};
    for (const id of Object.keys(owned)) {
      const cc = D.CARD_BY_ID[id];
      if (cc && cc.arch === c.arch && (owned[id] || 0) >= D.MAX_STAR) three++;
    }
    const next = sg.steps.find((st) => n < st.need);
    if (next && !old && n + 1 >= next.need) {
      if (next.need >= fullNeed && three < starNeed) s += 0.8 + three * 0.4;
      else s += 2.4;
    } else if (n > 0) s += 0.4;
    else if (idx < 0) s -= 0.8;
    if (n >= fullNeed && three < starNeed && old > 0) s += 1.2 + old * 0.5;
    if (c.arch === 'econ' && idx < 0) s -= 1.2;
  } else s += 0.3;
  return s;
}

function playerReserve(P) {
  const round = G.run.round;
  const main = P.mainArch, sec = P.secondArch;
  if (main === 'econ') return round < 4 ? 4 : Math.min(45, 18 + round * 2);
  if (sec === 'econ') return round < 4 ? 3 : Math.min(30, 10 + round);
  return STRATEGY === 'balanced' ? 6 : 4;
}

function playerShop() {
  const run = G.run, P = run.players[0];
  if (run.phase !== 'shop') return;
  if (typeof G.switchMainArch === 'function' && run.round >= 5 && !P.mainSwitched) {
    const counts = E.archCounts(G.loadoutOf(P));
    let bestA = null, bestN = 0;
    run.opened.forEach((a) => { if (a !== P.mainArch && (counts[a] || 0) > bestN) { bestN = counts[a]; bestA = a; } });
    if (bestA && bestN >= 3 && bestN > (counts[P.mainArch] || 0)) {
      G.switchMainArch(bestA);
    }
  }
  const reserve = playerReserve(P);
  if(run.round>=10 && !P.wished && P.gold >= reserve+6) {
    const target=[P.mainArch,P.secondArch].find(a=>G.wishCheck(a).ok);
    if(target)G.wish(target);
  }
  for (let d = 0; d < 6; d++) {
    if (run.drawOffer) break;
    const chk = G.canDraw();
    if (!chk.ok) break;
    const cost = chk.free ? 0 : chk.cost;
    if (cost > 0 && P.gold - cost < reserve) break;
    const r = G.attemptDraw();
    if (!r.ok || !run.drawOffer) break;
    let best = run.drawOffer[0], bs = -1e9;
    for (const id of run.drawOffer) {
      const sc = cardScore(P, D.CARD_BY_ID[id]) + mcRand() * 0.8;
      if (sc > bs) { bs = sc; best = id; }
    }
    G.pickOffer(best);
  }
  const second=G.preferredSecond(P);
  if(second)G.switchSecondArch(second);
  // keep 沿用 focus 的选牌与存钱策略，保留跨系小技能，单独评估频繁卖牌的代价。
  if (STRATEGY!=='keep' && typeof G.sellCard === 'function') {
    if (P.gold < 6 || (run.round >= 6 && Object.keys(P.cards).length > 9)) {
      const sellable = Object.keys(P.cards).filter((id) => {
        const c = D.CARD_BY_ID[id];
        if (c.arch === P.mainArch || c.arch === P.secondArch) return false;
        const prev = G.previewSellCard ? G.previewSellCard(id) : null;
        if (prev && prev.needsConfirm) return false;
        return true;
      }).sort((x, y) => (P.cards[x] - P.cards[y]));
      if (sellable.length && (P.gold < 6 || mcRand() < 0.5)) G.sellCard(sellable[0]);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const shop = run.shop;
    if (!shop) break;
    let bought = false;
    for (let i = 0; i < shop.items.length; i++) {
      const it = shop.items[i];
      if (it.sold) continue;
      const chk = G.canBuyShopItem(i);
      if (!chk.ok) continue;
      const price = chk.price;
      if (P.gold - price < reserve) continue;
      const sc = cardScore(P, D.CARD_BY_ID[it.id]);
      const _c = D.CARD_BY_ID[it.id];
      const buyThresh = STRATEGY === 'balanced' ? 1.5 : 1.6;
      const offExtra = STRATEGY === 'balanced' ? 3 : 8;
      if (sc > buyThresh && (_c.arch === P.mainArch || P.gold - price >= reserve + offExtra)) {
        const r = G.buyShopItem(i);
        if (r.ok) { bought = true; continue; }
      }
    }
    const rchk = G.canRefreshShop();
    if (!bought && rchk.ok && P.gold - rchk.cost >= reserve + 2 && (shop.refreshes || 0) < 2 && run.round >= 3) {
      G.refreshShop();
    } else break;
  }
  if (typeof G.lockShop === 'function' && run.shop && !run.shop.locked) {
    const want = run.shop.items.some((it) => {
      if (it.sold) return false;
      const c = D.CARD_BY_ID[it.id];
      return cardScore(P, c) > 2.6 && (P.cards[it.id] || 0) < D.MAX_STAR;
    });
    const cantAfford = run.shop.items.some((it) => !it.sold && G.shopItemPrice(it) > P.gold);
    if (want && cantAfford) G.lockShop();
  }
  for (let k = 0; k < 5; k++) {
    const cost = (D.CONFIG && D.CONFIG.overflowUpgradeCost) || 4;
    if (P.gold - cost < reserve) break;
    const cands = [];
    ARCH_IDS.forEach((a) => {
      const ovf = E.overflowFor(G.loadoutOf(P), a);
      if (!ovf.maxed || ovf.ov >= ovf.cap) return;
      Object.keys(P.cards || {}).forEach((id) => {
        const c = D.CARD_BY_ID[id];
        const st = P.cards[id] || 0;
        if (c && c.arch === a && st >= D.MAX_STAR && st < (ovf.starMax || 5)) cands.push(id);
      });
    });
    if (!cands.length) break;
    cands.sort((x, y) => (P.cards[x] - P.cards[y]));
    let did = false;
    for (const id of cands) {
      const chk = G.canPromoteCard(id);
      if (chk && chk.ok) { const r = G.promoteCard(id); if (r && r.ok) { did = true; break; } }
    }
    if (!did) break;
  }
}

function pickTreasure() {
  const run = G.run;
  if (run.phase !== 'treasure' || !run.treasureOffer) return;
  const P = run.players[0];
  let best = run.treasureOffer[0], bs = -1e9;
  for (const id of run.treasureOffer) {
    const t = D.TREASURE_BY_ID[id];
    let s = t.rarity === 'C' ? 1 : t.rarity === 'R' ? 2.2 : 3.5;
    if (t.arch) { const idx = P.archPrefs.indexOf(t.arch); if (idx === 0) s += 2.6; else if (idx > 0) s += 1.6; }
    if (s > bs) { bs = s; best = id; }
  }
  G.pickTreasure(best);
}

function notePairResult(res) {
  if (!res) return;
  stats.pvpBattles++;
  stats.durations.push(res.duration);
  if (res.sudden) stats.sudden++;
  if (res.timedOut || res.endReason === 'timeout') stats.timeoutPvp++;
  const sides = res.byPlayer ? Object.values(res.byPlayer) : [res.left, res.right].filter(Boolean);
  for (const s of sides) {
    if(s.combo) { stats.pairReady++; if (s.combo.at!=null) stats.pairUsed++; }
    stats.diagTotalDmg += s.damage || 0;
    stats.diagHeal += s.healing || 0;
    if (s.breakdown) stats.diagThornsDmg += s.breakdown.thorns || 0;
  }
}

function checkMaxedSnapshot(run, seenEver, firstMaxed) {
  run.players.forEach((p, idx) => {
    const maxed = ARCH_IDS.some((a) => E.overflowFor(G.loadoutOf(p), a).maxed);
    if (maxed) {
      seenEver.any = true;
      if (idx === 0) seenEver.player = true;
      if (firstMaxed[p.id] == null) firstMaxed[p.id] = run.simRound || run.round;
    }
  });
}

function playGame(gi) {
  mcSeed = (SEED_BASE ^ 0x5bd1e995 ^ Math.imul((gi + 1) >>> 0, 2654435761)) >>> 0;
  const heroId = HERO_IDS[gi % HERO_IDS.length];
  G.newRun(heroId);
  const run = G.run;
  let guard = 0;
  while (run.phase === 'draft' && guard++ < 20) {
    if (run.draft.order[run.draft.step] === 0) G.draftPick(heroPickArch(run.players[0]));
    else break;
  }
  G.finishDraft();

  const seenEver = { any: false, player: false };
  const firstMaxed = {};
  guard = 0;
  while (!run.tournamentOver && guard++ < 80) {
    if (run.phase === 'pve') {
      const setup = G.getPveBattle();
      const res = E.simulateBattle(setup);
      const r = run.round;
      stats.pve[r].n++;
      stats.rewardTiers[r][res.trial.stage]++;
      if (res.playerWon) stats.pve[r].win++;
      G.finishPve(res);
      pickTreasure();
      if (run.phase === 'shop') {
        playerShop();
        if (run.drawOffer && run.drawOffer.length) G.pickOffer(run.drawOffer[0]);
        G.enterPairing();
      }
    } else if (run.phase === 'shop') {
      playerShop();
      if (run.drawOffer && run.drawOffer.length) G.pickOffer(run.drawOffer[0]);
      G.enterPairing();
    } else if (run.phase === 'pairing') {
      const pp = G.playerPair();
      if (pp) {
        G.startPvpBattle();
        const setup = G.getPvpBattle();
        const res = E.simulateBattle(setup);
        G.resolveRound(!!res.playerWon, res);
      } else {
        G.resolveRound(null, null);
      }
      (run.pairs || []).forEach((pair) => { if (pair.result) notePairResult(pair.result); });
      checkMaxedSnapshot(run, seenEver, firstMaxed);
    } else if (run.phase === 'summary') {
      G.advanceRound();
    } else {
      break;
    }
  }

  // 玩家离场时间点口径（与 v51 45–55% 可比）
  const exitAny = run.players.some((p) => ARCH_IDS.some((a) => E.overflowFor(G.loadoutOf(p), a).maxed));
  const exitPlayer = ARCH_IDS.some((a) => E.overflowFor(G.loadoutOf(run.players[0]), a).maxed);
  if (exitAny) stats.exitMaxedAny++;
  if (exitPlayer) stats.exitPlayerMaxed++;
  if (!run.tournamentFinished) {
    stats.earlyPlayerExits++;
    // 后台续算到完赛（记录续算产生的 PvP 场次与新增满阶）
    let cguard = 0;
    while (!run.tournamentFinished && cguard++ < 20) {
      const stepRes = G.continueTournamentStep();
      if (!stepRes) break;
      (stepRes.pairs || []).forEach((pair) => { if (pair.result) notePairResult(pair.result); });
      checkMaxedSnapshot(run, seenEver, firstMaxed);
    }
  }

  if(!run.tournamentFinished || run.ranking.length!==8) throw Error('unfinished '+gi);
  if(run.players[0].wished)stats.wishes++;
  if(run.playerExitRound>=10)stats.sawUrPhase++;
  stats.games++;
  const ranked = run.ranking || G.sortPlayers().map((p) => p.id);
  const P = run.players[0];
  stats.playerRank.push(P.rank || 0);
  stats.playerGoldEnd.push(P.gold);
  stats.playerExitRounds.push(run.playerExitRound || run.round);
  stats.tournamentEndRounds.push(run.tournamentEndRound || run.round);

  let endAny = false, endPlayer = false;
  run.players.forEach((p, idx) => {
    const rank = ranked.indexOf(p.id) + 1;
    const isChamp = rank === 1 ? 1 : 0;
    const isTop4 = rank <= 4 ? 1 : 0;
    const hs = stats.hero[p.heroId];
    hs.n++; hs.champ += isChamp; hs.top4 += isTop4;
    const hSeat = idx === 0 ? stats.heroPlayer[p.heroId] : stats.heroAI[p.heroId];
    hSeat.n++; hSeat.champ += isChamp; hSeat.top4 += isTop4;

    const arch = p.mainArch || null;
    if (arch && stats.arch[arch]) {
      stats.arch[arch].n++; stats.arch[arch].top4 += isTop4; stats.arch[arch].champ += isChamp;
      const aSeat = idx === 0 ? stats.archPlayer[arch] : stats.archAI[arch];
      aSeat.n++; aSeat.top4 += isTop4;
    }

    const gKey = (p.heroId === 'chatgpt' ? 'chatgpt_' : 'other_') + (arch === 'freeze' ? 'freeze' : 'other');
    stats.groups[gKey].n++;
    stats.groups[gKey].champ += isChamp;
    stats.groups[gKey].top4 += isTop4;

    const maxed = ARCH_IDS.some((a) => E.overflowFor(G.loadoutOf(p), a).maxed);
    if (maxed) { endAny = true; if (idx === 0) endPlayer = true; }
    ARCH_IDS.forEach((a) => {
      const ovf = E.overflowFor(G.loadoutOf(p), a);
      if (!ovf.maxed) return;
      if (idx === 0) {
        stats.playerMaxedArchs++;
        stats.playerOvSum += ovf.ov;
        stats.playerUpgrades += ovf.upgrades || 0;
        if (ovf.ov >= ovf.cap) stats.playerOvFull++;
      } else {
        stats.aiMaxedArchs++;
        stats.aiOvSum += ovf.ov;
        stats.aiUpgrades += ovf.upgrades || 0;
        if (ovf.ov >= ovf.cap) stats.aiOvFull++;
      }
    });
  });

  if (endAny) stats.endMaxedAny++;
  if (endPlayer) stats.endPlayerMaxed++;
  if (seenEver.any) stats.everMaxedAny++;
  if (seenEver.player) stats.everPlayerMaxed++;
  Object.values(firstMaxed).forEach((r) => stats.firstMaxedRounds.push(r));

  stats.perGame.push({
    gi,
    playerHero: P.heroId,
    playerArch: P.mainArch,
    playerRank: P.rank,
    playerExitRound: run.playerExitRound || run.round,
    tournamentEndRound: run.tournamentEndRound || run.round,
    championHero: run.players[run.championId].heroId,
    championArch: run.players[run.championId].mainArch,
    exitAny,
    endAny,
  });
}

for (let i = 0; i < games; i++) {
  if (i % 8 === 0) seed0 = (SEED_BASE + i * 7919) >>> 0;
  playGame(i);
}

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const pct = (a, b) => (b ? +(a / b * 100).toFixed(1) : 0);

const heroOut = Object.fromEntries(HERO_IDS.map((id) => {
  const h = stats.hero[id], hp = stats.heroPlayer[id], ha = stats.heroAI[id];
  return [id, {
    n: h.n, champ: pct(h.champ, h.n), top4: pct(h.top4, h.n),
    playerTop4: pct(hp.top4, hp.n), aiTop4: pct(ha.top4, ha.n),
  }];
}));
const archOut = Object.fromEntries(ARCH_IDS.map((id) => {
  const a = stats.arch[id], ap = stats.archPlayer[id], aa = stats.archAI[id];
  return [id, {
    n: a.n, top4: pct(a.top4, a.n), champ: pct(a.champ, a.n),
    playerN: ap.n, playerTop4: pct(ap.top4, ap.n), aiN: aa.n, aiTop4: pct(aa.top4, aa.n),
  }];
}));

const heroTop4Vals = HERO_IDS.map((id) => heroOut[id].top4);
const heroChampVals = HERO_IDS.map((id) => heroOut[id].champ);
const archTop4Vals = ARCH_IDS.map((id) => archOut[id].top4);
const archBigVals = ARCH_IDS.filter((id) => archOut[id].n >= 40).map((id) => archOut[id].top4);

const out = {
  games: stats.games,
  seedBase: SEED_BASE,
  strategy: STRATEGY,
  heroes: heroOut,
  heroTop4Spread: +(Math.max(...heroTop4Vals) - Math.min(...heroTop4Vals)).toFixed(1),
  heroChampSpread: +(Math.max(...heroChampVals) - Math.min(...heroChampVals)).toFixed(1),
  archTop4: archOut,
  archTop4Spread: +(Math.max(...archTop4Vals) - Math.min(...archTop4Vals)).toFixed(1),
  archTop4SpreadN40: archBigVals.length ? +(Math.max(...archBigVals) - Math.min(...archBigVals)).toFixed(1) : 0,
  groups: Object.fromEntries(Object.entries(stats.groups).map(([k, v]) => [k, { n: v.n, champ: pct(v.champ, v.n), top4: pct(v.top4, v.n) }])),
  avgDuration: +avg(stats.durations).toFixed(2),
  suddenRate: pct(stats.sudden, stats.pvpBattles),
  timeoutPvpRate: pct(stats.timeoutPvp, stats.pvpBattles),
  pvpBattles: stats.pvpBattles,
  thornsDmgShare: pct(stats.diagThornsDmg, stats.diagTotalDmg),
  exitMaxedAnyRate: pct(stats.exitMaxedAny, stats.games),
  exitPlayerMaxedRate: pct(stats.exitPlayerMaxed, stats.games),
  endMaxedAnyRate: pct(stats.endMaxedAny, stats.games),
  endPlayerMaxedRate: pct(stats.endPlayerMaxed, stats.games),
  avgFirstMaxedRound: +avg(stats.firstMaxedRounds).toFixed(2),
  earlyPlayerExits: stats.earlyPlayerExits,
  playerOverflow: {
    archs: stats.playerMaxedArchs,
    avgOv: +(stats.playerMaxedArchs ? stats.playerOvSum / stats.playerMaxedArchs : 0).toFixed(2),
    full5Rate: pct(stats.playerOvFull, stats.playerMaxedArchs),
    avgUpgrades: +(stats.playerMaxedArchs ? stats.playerUpgrades / stats.playerMaxedArchs : 0).toFixed(2),
  },
  aiOverflow: {
    archs: stats.aiMaxedArchs,
    avgOv: +(stats.aiMaxedArchs ? stats.aiOvSum / stats.aiMaxedArchs : 0).toFixed(2),
    full5Rate: pct(stats.aiOvFull, stats.aiMaxedArchs),
    avgUpgrades: +(stats.aiMaxedArchs ? stats.aiUpgrades / stats.aiMaxedArchs : 0).toFixed(2),
  },
  pve: Object.fromEntries([3, 6, 9, 12].map((r) => [r, { win: pct(stats.pve[r].win, stats.pve[r].n), n: stats.pve[r].n }])),
  trialTiers: stats.rewardTiers, comboSides: stats.pairReady, triggeredSides: stats.pairUsed,
  playerWishes: stats.wishes, reachedR10: stats.sawUrPhase,
  avgPlayerRank: +avg(stats.playerRank).toFixed(2),
  avgPlayerGoldEnd: +avg(stats.playerGoldEnd).toFixed(1),
  avgPlayerExitRound: +avg(stats.playerExitRounds).toFixed(2),
  avgTournamentEndRound: +avg(stats.tournamentEndRounds).toFixed(2),
  needs: NEEDS,
};

if (outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ ...out, perGame: stats.perGame }, null, 2));
}

console.log(`=== MC v53 | ${games} 局 | seed=${SEED_BASE} | strategy=${STRATEGY} ===`);
console.log('英雄 (完赛口径):');
for (const id of HERO_IDS) {
  const h = heroOut[id];
  console.log(`  ${id.padEnd(8)} (${D.HERO_BY_ID[id].name}): 吃鸡 ${String(h.champ).padStart(5)}% | 前四 ${String(h.top4).padStart(5)}% (玩家 ${h.playerTop4}% / AI ${h.aiTop4}%)`);
}
console.log(`  英雄极差: 前四 ${out.heroTop4Spread}pp | 吃鸡 ${out.heroChampSpread}pp`);
console.log('流派前四率:');
console.log('  ' + ARCH_IDS.map((id) => `${D.ARCHS[id].name} ${archOut[id].top4}%(${archOut[id].n})`).join(' | '));
console.log(`  流派极差: 全部 ${out.archTop4Spread}pp | 样本>=40 ${out.archTop4SpreadN40}pp`);
console.log('ChatGPT × 冰冻分组:', Object.entries(out.groups).map(([k, v]) => `${k}: 前四 ${v.top4}% 吃鸡 ${v.champ}%(n=${v.n})`).join(' | '));
console.log(`战斗: 均长 ${out.avgDuration}s | 决胜 ${out.suddenRate}% | 超时 ${out.timeoutPvpRate}% | PvP ${out.pvpBattles} 场 | 反伤占比 ${out.thornsDmgShare}%`);
console.log(`满阶(离场口径): 任一 ${out.exitMaxedAnyRate}% / 玩家 ${out.exitPlayerMaxedRate}% | 完赛口径: 任一 ${out.endMaxedAnyRate}% / 玩家 ${out.endPlayerMaxedRate}% | 首次满阶均轮 R${out.avgFirstMaxedRound}`);
console.log(`升档溢出: 玩家 ${out.playerOverflow.archs}个 均${out.playerOverflow.avgOv}/5 满5层${out.playerOverflow.full5Rate}% | AI ${out.aiOverflow.archs}个 均${out.aiOverflow.avgOv}/5 满5层${out.aiOverflow.full5Rate}%`);
console.log('试炼胜率:', [3, 6, 9, 12].map((r) => `R${r} ${out.pve[r].win}%(${out.pve[r].n})`).join(' | '));
console.log(`玩家均名次 ${out.avgPlayerRank} | 离场均轮 ${out.avgPlayerExitRound} | 完赛均轮 ${out.avgTournamentEndRound} | 提前出局 ${out.earlyPlayerExits}/${out.games}`);
