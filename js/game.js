/* 选技大乱斗 · 对局逻辑层（不依赖 DOM）
 * 负责存档、八人状态、轮次流程、八人抢流派、共用牌池、夜市商店、抽卡/宝物、AI 独立构筑、配对与结算。
 *
 * 规则要点：
 *  - 16 轮制。四场试炼先结算怪物余血奖励，每轮逛夜市后打 1v1。
 *  - 开局「开市立派」：八人轮流认领主修流派；多人同系会用同一副有限牌池互相卡牌。
 *  - 每张技能牌有固定份数（普通 12 / 稀有 7 / 史诗 4），谁拿走一份，别人就少一份；牌池剩多少在商店与流派弹层实时显示。
 *  - 卡池按轮次解锁（1 / 3 / 4 / 5 / 6 / 8 / 10 轮），流派羁绊 3 / 4 / 8 张起势；凑满 8 张且本系至少 5 张 3★ 才触发满阶与「溢出」（满阶起 1 层）。
 *  - 满阶后把本系 3★ 牌「升档」到 4★/5★：每次消耗 1 张牌池同系牌材料 + 4 金币，溢出 +1 层，最多 5 层；AI 也会用超过存款的余钱升档。
 *  - 商店每次随机上 3 件货，可花 1 金币刷新、可锁货留到下一轮、可卖牌返还 50% 金币并退回牌池；主修流派在商店里便宜 1 金币。
 *  - 第 5 轮起可免费转一次主修，第 7 轮可免费改一次副修并激活擂台合招。
 */
(function (G) {
  'use strict';
  const D = G.DATA, E = G.ENGINE, C = D.CONFIG;
  const RUN_KEY = 'xjdl_run_v1';
  const META_KEY = 'xjdl_meta_v1';
  const RUN_VERSION = 9;
  const LAMP = Object.freeze({ cost: 6, start: 10, fateEnd: 12, offer: 3, take: 2 });
  const isHigh = c => c.grade === 'SSR' || c.grade === 'UR';
  const currentLoss = C.lossDamage.slice();
  C.seasonLoss = currentLoss;
  function rulesFor(version) {
    C.legacy = version === 8;
    C.maxRounds = C.legacy ? 14 : 16;
    C.lossDamage = C.legacy ? [0,3,4,4,4,5,5,5,6,6,7,7,8,8,9] : currentLoss.slice();
  }

  function storageGet(key) {
    try { return G.localStorage ? G.localStorage.getItem(key) : null; } catch (e) { storageBroken = true; return null; }
  }
  function storageSet(key, val) {
    try { if (G.localStorage) { G.localStorage.setItem(key, val); return true; } } catch (e) { /* 忽略隐私模式等 */ }
    return false;
  }
  function storageRemove(key) {
    try { if (G.localStorage) G.localStorage.removeItem(key); } catch (e) { /* noop */ }
  }

  const DEFAULT_META = { version: 2, runs: 0, wins: 0, bestRank: 0, lastHero: 'chatgpt', muted: false, seenRules: false };
  let meta = Object.assign({}, DEFAULT_META);
  let run = null;
  let storageBroken = false;
  let legacyRun = false; // 检测到旧版本存档（角色池已改为 8 人）时提示一次

  function loadMeta() {
    try {
      const raw = storageGet(META_KEY);
      if (raw) {
        const m = JSON.parse(raw);
        if (m && typeof m === 'object') meta = Object.assign({}, DEFAULT_META, m);
      }
    } catch (e) { /* 坏档忽略 */ }
    if (!D.HERO_BY_ID[meta.lastHero]) meta.lastHero = 'chatgpt';
    return meta;
  }
  function hasStorage() {
    try { if (G.localStorage) return true; } catch (e) { /* 存储属性本身也可能禁止访问 */ }
    storageBroken = true;
    return false;
  }
  function saveMeta() {
    if (!hasStorage()) return;
    if (!storageSet(META_KEY, JSON.stringify(meta))) storageBroken = true;
  }
  function loadRun() {
    run = null;
    legacyRun = false;
    rulesFor(RUN_VERSION);
    try {
      const raw = storageGet(RUN_KEY);
      if (!raw) return null;
      const r = JSON.parse(raw);
      if (r && [8,RUN_VERSION].includes(r.version) && r.players && r.players.length === 8 && r.phase) {
        rulesFor(r.version);
        if (!C.legacy && (!r.ultimates || !r.trials || !r.pool || !Array.isArray(r.opened))) { rulesFor(RUN_VERSION); return null; }
        if (r.tournamentOver && r.tournamentFinished == null) {
          const aliveN = r.players.filter((p) => p.alive).length;
          r.tournamentFinished = aliveN <= 1 || r.round >= C.maxRounds;
          if (!r.playerExitRound) r.playerExitRound = r.players[0].alive ? r.round : (r.players[0].eliminatedRound || r.round);
          if (!r.simRound) r.simRound = r.round;
          if (r.tournamentFinished && !r.tournamentEndRound) r.tournamentEndRound = r.round;
          if (r.playerExitLeaderId == null && r.ranking && r.ranking.length) r.playerExitLeaderId = r.ranking[0];
        }
        r.players.forEach(p => { if (p.secondSwitched == null) p.secondSwitched = false; });
        run = r;
        if (!r.lastMatches && r.lastRound?.pairs) {
          rememberMatches(r.lastRound.round, r.lastRound.pairs, r.lastRound.bye);
        }
        if (r.tournamentOver) releaseLockedStock();
      }
      else if (r) legacyRun = true;
    } catch (e) { run = null; }
    return run;
  }
  function saveRun() {
    if (!run) { storageRemove(RUN_KEY); return false; }
    if (!hasStorage()) return false;
    const ok = storageSet(RUN_KEY, JSON.stringify(run));
    if (!ok) storageBroken = true;
    return ok;
  }
  function clearRun() { rulesFor(RUN_VERSION); run = null; storageRemove(RUN_KEY); }

  /* ---------------- 随机数：状态存在 run.rngState 中，随存档保存 ---------------- */
  function runRand() {
    run.rngState = (run.rngState + 0x6D2B79F5) >>> 0;
    let t = run.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randInt(n) { return Math.floor(runRand() * n); }
  function shuffleRun(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function newBattleSeed() { return (Math.floor(runRand() * 0xffffffff) >>> 0) || 1; }

  /* ---------------- 小工具 ---------------- */
  const loadoutOf = (p) => ({ heroId: p.heroId, cards: p.cards, treasures: p.treasures });
  const heroSpec = (p, side, info) => E.makeHeroSpec(side, loadoutOf(p), Object.assign({ gold: p.gold, ownerName: p.isPlayer ? '你' : p.name, label: p.isPlayer ? heroName(p) : p.name, player: !!p.isPlayer, mainArch: p.mainArch || null, secondArch: p.secondArch || null }, info || {}));
  const heroName = (p) => (D.HERO_BY_ID[p.heroId] || D.HEROES[0]).name;
  function isPveRound(round) { return C.pveRounds.indexOf(round) >= 0; }
  /** 某流派克制哪些流派（它能打赢谁） */
  function beatsOf(arch) { return (D.ARCHS[arch] && D.ARCHS[arch].beats) ? D.ARCHS[arch].beats.slice() : []; }
  /** 哪些流派克制某流派 */
  function counterOf(arch) { return (D.ARCHS[arch] && D.ARCHS[arch].weakTo) ? D.ARCHS[arch].weakTo.slice() : []; }

  function createPlayer(id, heroId, isPlayer, name, archPrefs) {
    const maxHp = C.lobbyHp;
    const hero = D.HERO_BY_ID[heroId] || D.HEROES[0];
    return {
      id, name, isPlayer: !!isPlayer, heroId, cards: {}, treasures: [], gold: C.startGold, hp: maxHp, maxHp,
      alive: true, wins: 0, losses: 0, damage: 0, healing: 0, byes: 0, eliminatedRound: 0,
      archPrefs: archPrefs || [], lobbyBonus: 0,
      mainArch: null, secondArch: null, draftWhy: '', draftStyle: hero.draftStyle || 'follow',
      mainSwitched: false, secondSwitched: false,
      smith: 0,
    };
  }

  /* 宝物或羁绊改变乱斗生命上限时，同步加/减当前生命（只对存活者加） */
  function refreshLobbyHp(p) {
    const bonus = E.computeMeta(loadoutOf(p)).lobbyHp;
    const delta = bonus - (p.lobbyBonus || 0);
    if (delta !== 0) {
      p.maxHp = Math.max(1, p.maxHp + delta);
      if (p.alive) p.hp = Math.min(p.maxHp, p.hp + (delta > 0 ? delta : 0));
      else p.hp = Math.min(p.hp, 0);
      if (p.alive) p.hp = Math.max(1, p.hp);
      p.lobbyBonus = bonus;
    }
  }

  /* ---------------- 共用牌池 ---------------- */
  function rollFinales() {
    // 独立种子让浏览牌表、读档都不改变抽卡或对阵。
    const rand = E.makeRng(run.seed ^ 0x7e8a4261);
    return Object.fromEntries(run.opened.map(id => {
      const choices = D.FINISHERS[id];
      return [id, choices[Math.floor(rand() * choices.length)]];
    }));
  }
  function finaleOf(arch) {
    const list = D.FINISHERS[arch];
    if (!run || !list || !run.opened.includes(arch)) return null;
    return D.CARD_BY_ID[(run.ultimates && run.ultimates[arch]) || list[0]];
  }
  function inRotation(c) {
    return !c.finale || c === finaleOf(c.arch);
  }
  function activeCards(arch) {
    if (!run || !isOpenedArch(arch)) return [];
    return D.CARDS.filter(c => c.arch === arch && inRotation(c)).sort((a,b) => a.unlock - b.unlock);
  }
  function makePool() {
    const pool = {};
    D.CARDS.forEach((c) => { if (isOpenedArch(c.arch) && inRotation(c)) pool[c.id] = C.poolCopies[c.rarity] || 2; });
    return pool;
  }
  function poolLeft(id) { return (run && run.pool && run.pool[id]) || 0; }
  function releaseCopies(ids) {
    (ids || []).forEach((id) => {
      const c = D.CARD_BY_ID[id];
      if (!c || !run.pool || !inRotation(c)) return;
      run.pool[id] = Math.min(C.poolCopies[c.rarity] || 2, (run.pool[id] || 0) + 1);
    });
  }
  function reserveCopies(ids) {
    (ids || []).forEach((id) => {
      if (!D.CARD_BY_ID[id] || !run.pool) return;
      run.pool[id] = Math.max(0, (run.pool[id] || 0) - 1);
    });
  }
  function releaseLockedStock() {
    if (C.legacy || !run.nextShop) return;
    // 玩家离场后解除摊货预留。这些牌从未进入构筑，不计入淘汰退牌上限。
    releaseCopies(run.nextShop.items.filter(item => !item.sold).map(item => item.id));
    run.nextShop = null;
  }
  // 正常推进和玩家出局后续算共用这个入口。先回流，再发试炼奖励和摊货。
  function prepareRound(round) {
    run.round = round;
    if (C.legacy || run.restock?.round === round) return;
    const restock = run.restock = { round, count: 0, highIds: [] };
    if (round === 1) return;
    for (const p of run.players) {
      if (p.alive || p.eliminatedRound !== round - 1) continue;
      // 构筑留作战报快照。只看持有的牌种，不按星级或升档材料还牌。
      const rand = E.makeRng(run.seed ^ (round * 1024 + p.id));
      const sorted = Object.keys(p.cards).filter(id => {
        const c = D.CARD_BY_ID[id];
        return p.cards[id] > 0 && c && c.grade !== 'UR' && inRotation(c)
          && run.pool[id] < C.poolCopies[c.rarity];
      }).map(id => ({ id, tie: rand() }))
        .sort((a, b) => poolLeft(a.id) - poolLeft(b.id) || a.tie - b.tie);
      // 只在原上限内优先安排一个断货 SSR，余下按原顺序处理。
      const priority = sorted.findIndex(x => !poolLeft(x.id) && D.CARD_BY_ID[x.id].grade === 'SSR');
      if (priority > 0) sorted.unshift(...sorted.splice(priority, 1));
      const ids = sorted.slice(0, C.returnLimit).map(x => x.id);
      releaseCopies(ids);
      restock.highIds.push(...ids.filter(id => isHigh(D.CARD_BY_ID[id])));
      restock.count += ids.length;
    }
  }
  function poolArchLeft(arch) {
    if (!run || !run.pool) return 0;
    let n = 0;
    D.CARDS.forEach((c) => { if (c.arch === arch && c.unlock <= run.round) n += run.pool[c.id] || 0; });
    return n;
  }
  function poolArchCap(arch) {
    if (!run) return 0;
    let n = 0;
    D.CARDS.forEach((c) => { if (c.arch === arch && inRotation(c) && c.unlock <= run.round) n += C.poolCopies[c.rarity] || 0; });
    return n;
  }
  /** 牌池总览：本轮已开放（本局开放的 8 系 + 中立，且已解锁）还剩多少 / 总量；lockedLeft = 未解锁份数 */
  function poolSummary() {
    const out = { left: 0, cap: 0, lockedLeft: 0, emptyCards: 0, rarity: { C: { left: 0, cap: 0 }, R: { left: 0, cap: 0 }, E: { left: 0, cap: 0 } }, arch: {} };
    if (!run || !run.pool) return out;
    D.CARDS.forEach((c) => {
      const max = C.poolCopies[c.rarity] || 0;
      if (!isOpenedArch(c.arch) || !inRotation(c)) return;
      if (c.unlock <= run.round) {
        const l = run.pool[c.id] || 0;
        out.left += l; out.cap += max; out.rarity[c.rarity].left += l; out.rarity[c.rarity].cap += max;
        out.arch[c.arch] = (out.arch[c.arch] || 0) + l;
        if (l <= 0) out.emptyCards++;
      } else out.lockedLeft += run.pool[c.id] || 0;
    });
    return out;
  }
  function mainArchCounts() {
    const out = {};
    if (!run) return out;
    run.players.forEach((p) => { if (p.alive && p.mainArch) out[p.mainArch] = (out[p.mainArch] || 0) + 1; });
    return out;
  }
  function rivalsOf(arch) {
    if (!run) return [];
    return run.players.filter((p) => p.alive && p.mainArch === arch);
  }
  function rivalCrowdFor(p) {
    const out = {};
    if (!run) return out;
    run.players.forEach((q) => { if (q.id !== p.id && q.alive && q.mainArch) out[q.mainArch] = (out[q.mainArch] || 0) + 1; });
    return out;
  }

  /* ---------------- 开局：八人抢流派（开市立派） ---------------- */
  function newRun(heroId) {
    rulesFor(RUN_VERSION);
    const hero = D.HERO_BY_ID[heroId] || D.HEROES[0];
    const seed = E.randSeed();
    run = {
      version: RUN_VERSION, seed, rngState: seed, heroId: hero.id, phase: 'draft', round: 1,
      opened: [], players: [], pool: {}, pveSeed: 1, pvpSeed: 0, treasureOffer: null, drawOffer: null,
      drawsUsed: 0, pairs: null, bye: null, lastRound: null, lastPve: null, lastIncome: { interest: 0, bonus: 0 },
      notice: null, tournamentOver: false, tournamentFinished: false, championId: null, playerExitLeaderId: null,
      playerExitRound: 0, tournamentEndRound: 0, simRound: 0, metaRecorded: false, startedAt: Date.now(),
      draft: null, shop: null, nextShop: null, ranking: null,
      stats: { pveWins: 0, pveLosses: 0, pvpWins: 0, pvpLosses: 0, totalDamage: 0, totalHealing: 0, cardsPicked: 0, goldEarned: 0, byes: 0, maxStar: 0, shopBuys: 0, dropCards: 0, dropGold: 0, dropTreasures: 0, promotions: 0 },
      freeDrawsUsed: 0,
    };
    run.rngState = seed || 1;
    run.opened = shuffleRun(D.ARCH_IDS).slice(0, 8);
    run.ultimates = rollFinales();
    run.trials = G.TRIALS.plan(E,seed);
    run.pool = makePool();
    // 玩家
    run.players.push(createPlayer(0, hero.id, true, '你', []));
    // 其余 7 名 AI：正好是另外 7 名角色，八人各不重样
    const aiHeroes = shuffleRun(D.HEROES.filter((h) => h.id !== hero.id).map((h) => h.id));
    const aiNames = shuffleRun(D.AI_NAMES).slice(0, 7);
    for (let i = 0; i < 7; i++) {
      const h = D.HERO_BY_ID[aiHeroes[i]];
      const prefs = (h.prefs || []).filter((a) => run.opened.includes(a));
      const p = createPlayer(i + 1, h.id, false, aiNames[i] + h.name, prefs);
      run.players.push(p);
    }
    // 选流派顺序：8 人随机轮流，玩家排在哪一轮由洗牌决定
    run.draft = { order: shuffleRun([0, 1, 2, 3, 4, 5, 6, 7]), step: 0, picks: {}, log: [], done: false };
    advanceDraft();
    saveMeta();
    saveRun();
    return run;
  }

  /* AI 认领流派：按角色性格（偏爱/跟抢/转系/抓克制）和场上同行人数决定 */
  function aiDraftPick(ai) {
    const draft = run.draft;
    const crowd = {};
    Object.keys(draft.picks).forEach((pid) => { const a = draft.picks[pid]; crowd[a] = (crowd[a] || 0) + 1; });
    const hero = D.HERO_BY_ID[ai.heroId] || D.HEROES[0];
    const prefs = hero.prefs || [];
    const style = hero.draftStyle || 'follow';
    let hotArch = null, hotN = 0;
    run.opened.forEach((a) => {
      const n = crowd[a] || 0;
      if (n > hotN || (n === hotN && n > 0 && runRand() < 0.35)) { hotN = n; hotArch = a; }
    });
    const counters = hotArch && hotN >= 1 ? counterOf(hotArch) : [];
    let best = null, bestScore = -1e9, bestWhy = '按偏好';
    for (const arch of run.opened) {
      const n = crowd[arch] || 0;
      const prefIdx = prefs.indexOf(arch);
      let score = prefIdx === 0 ? 4.2 : prefIdx === 1 ? 3.0 : prefIdx >= 2 ? 2.5 : 0.7;
      let why = prefIdx === 0 ? '偏爱' : (prefIdx === 1 ? '副修' : '补位');
      if (style === 'follow') {
        if (hero.id === 'deepseek') {
          // 认准一个系硬抢到底：偏爱首位几乎不可动摇，人再多也不换窗口
          if (prefIdx === 0) { score += 2.4; if (n >= 1) why = '跟抢'; }
          else if (n >= 1) score += n * 0.35;
        } else if (hero.id === 'qwen') {
          // 开源共享：不介意同系，偏爱优先，别人来挤也无所谓
          if (prefIdx === 0) { score += 1.6; if (n >= 1) why = '跟抢'; }
          else if (prefIdx === 1) score += 0.8;
          else if (n >= 1) score += n * 0.5;
        } else if (hero.id === 'gemini') {
          // 爱凑热闹：越挤越要往里钻
          if (n >= 1) score += 0.5 + n * 1.15;
          if (prefIdx === 0 && n >= 1) { score += 0.9; why = '跟抢'; }
        } else {
          // 跟抢型：认定偏爱就硬抢，也爱往人多的系里挤
          if (prefIdx === 0 && n >= 1) { score += 1.4 + n * 1.0; why = '跟抢'; }
          else if (n >= 1) score += n * 0.8;
        }
      } else if (style === 'avoid') {
        if (hero.id === 'kimi') {
          // 喜欢清静：专挑没人认领的冷门，哪怕不是偏爱
          score -= n * 2.2;
          if (n === 0 && prefIdx < 0) score += 0.9;
          if (n >= 1 && prefIdx <= 1) why = '转系';
        } else {
          // 错峰型：看到同行多就转系
          score -= n * 2.4;
          if (n >= 1 && prefIdx <= 1) why = '转系';
        }
      } else if (style === 'counter') {
        if (hero.id === 'grok') {
          // 专劈最挤的那堆：抓热门克星最积极
          score -= n * 0.5;
          if (hotArch && counters.indexOf(arch) >= 0) { score += 3.1 + hotN * 1.15 - n * 0.4; why = '抓克制'; }
        } else {
          // 克制型：不挤热门，去拿克制热门流派的牌系
          score -= n * 0.7;
          if (hotArch && counters.indexOf(arch) >= 0) { score += 2.6 + hotN * 0.9 - n * 0.5; why = '抓克制'; }
        }
      }
      score += runRand() * 1.15;
      if (score > bestScore) { bestScore = score; best = arch; bestWhy = why; }
    }
    ai.mainArch = best;
    draft.picks[ai.id] = best;
    draft.log.push({ pid: ai.id, arch: best, why: bestWhy });
    return { pid: ai.id, arch: best, why: bestWhy };
  }

  /* 把选秀推进到下一个玩家回合，或直接完成 */
  function advanceDraft() {
    const draft = run.draft;
    const picked = [];
    while (draft.step < draft.order.length) {
      const pid = draft.order[draft.step];
      if (pid === 0) break;
      const ai = run.players[pid];
      picked.push(aiDraftPick(ai));
      draft.step++;
    }
    if (draft.step >= draft.order.length) finishDraftPicks();
    return picked;
  }

  function finishDraftPicks() {
    const draft = run.draft;
    if (draft.done) return;
    draft.done = true;
    // 每个 AI 选一个副修：偏爱 + 克制热门 + 避开拥挤
    const crowd = {};
    Object.keys(draft.picks).forEach((pid) => { const a = draft.picks[pid]; crowd[a] = (crowd[a] || 0) + 1; });
    let hotArch = null, hotN = 0;
    run.opened.forEach((a) => { const n = crowd[a] || 0; if (n > hotN) { hotN = n; hotArch = a; } });
    for (const ai of run.players) {
      if (ai.isPlayer || !ai.mainArch) continue;
      const hero = D.HERO_BY_ID[ai.heroId] || D.HEROES[0];
      const prefs = hero.prefs || [];
      const counters = hotArch ? counterOf(hotArch) : [];
      let best = null, bestScore = -1e9;
      for (const arch of run.opened) {
        if (arch === ai.mainArch) continue;
        const n = crowd[arch] || 0;
        const prefIdx = prefs.indexOf(arch);
        let score = prefIdx === 0 ? 2.6 : prefIdx === 1 ? 2.2 : prefIdx >= 2 ? 1.9 : 0.6;
        if (hotArch && counters.indexOf(arch) >= 0) score += 1.3;
        if (run.players[0].mainArch === arch) score -= 1.4;
        score -= n * 0.7;
        if (ai.draftStyle === 'follow') score += n * 0.35;
        score += runRand() * 1.2;
        if (score > bestScore) { bestScore = score; best = arch; }
      }
      ai.secondArch = best;
      ai.archPrefs = best ? [ai.mainArch, best] : [ai.mainArch];
    }
    run.phase = 'draftDone';
  }

  function draftPick(archId) {
    if (!run || run.phase !== 'draft' || !run.draft) return { ok: false, why: '当前不在抢流派阶段' };
    const draft = run.draft;
    if (draft.done) return { ok: false, why: '流派已经选完了' };
    if (draft.order[draft.step] !== 0) return { ok: false, why: '还没轮到你选' };
    if (!run.opened.includes(archId)) return { ok: false, why: '这个流派本局没有开放' };
    const P = run.players[0];
    P.mainArch = archId;
    // 玩家自动带一个副修：优先英雄偏爱里另一个流派，否则选当前最冷门的
    const heroPrefs = (D.HERO_BY_ID[P.heroId].prefs || []);
    let sec = heroPrefs.find((a) => a !== archId && run.opened.includes(a));
    if (!sec) {
      const crowd0 = {};
      Object.keys(draft.picks).forEach((pid) => { const a = draft.picks[pid]; crowd0[a] = (crowd0[a] || 0) + 1; });
      sec = run.opened.filter((a) => a !== archId).sort((x, y) => (crowd0[x] || 0) - (crowd0[y] || 0))[0] || null;
    }
    P.secondArch = sec;
    P.archPrefs = sec ? [archId, sec] : [archId];
    draft.picks[0] = archId;
    draft.log.push({ pid: 0, arch: archId, why: '玩家' });
    draft.step++;
    const before = draft.log.length;
    advanceDraft();
    const aiPicks = draft.log.slice(before);
    saveRun();
    return { ok: true, arch: archId, aiPicks, done: draft.done };
  }

  // 开市前可自由试配。确认开市后，改副修使用第七轮的独立次数。
  function pickStartingSecond(id) {
    if(!run || C.legacy || run.phase!=='draftDone' || !run.opened.includes(id))return false;
    const p=run.players[0];
    if(id===p.mainArch)return false;
    p.secondArch=id;
    p.archPrefs=[p.mainArch,id];
    saveRun();
    return true;
  }

  function finishDraft() {
    if (!run || run.phase !== 'draftDone') return false;
    beginRound(1);
    return true;
  }

  /* ---------------- 抽卡 ---------------- */
  function isOpenedArch(arch) { return arch === 'neutral' || run.opened.includes(arch); }
  /** 当前轮次开放的牌池（已解锁 + 共用牌池里还有余量） */
  function cardPool() {
    if (!run) return [];
    return D.CARDS.filter((c) => isOpenedArch(c.arch) && inRotation(c) && c.unlock <= run.round && poolLeft(c.id) > 0);
  }
  function playerOpts(p) {
    const prefs = (p.archPrefs && p.archPrefs.length) ? p.archPrefs : (p.mainArch ? [p.mainArch] : []);
    return { prefArchs: prefs, rivalCrowd: rivalCrowdFor(p) };
  }

  function cardWeight(card, loadout, opts) {
    opts = opts || {};
    let w;
    if (card.rarity === 'C') w = 112 - run.round * 1.2;
    else if (card.rarity === 'R') w = 40 + run.round * 1.7;
    else w = 11 + run.round * 1.6;
    w = Math.max(22, w);
    const counts = E.archCounts(loadout);
    const owned = !!loadout.cards[card.id];
    if (card.arch !== 'neutral') {
      const n = counts[card.arch] || 0;
      if (n > 0) w *= 1.34;
      if (opts.prefArchs) {
        const idx = opts.prefArchs.indexOf(card.arch);
        if (idx === 0) w *= opts.forAI ? 1.7 : 2.0;
        else if (idx > 0) w *= opts.forAI ? 1.2 : 1.3;
      }
      // 抓克制牌：场上有人扎堆的流派，其克星出现率提高
      if (opts.rivalCrowd) {
        let hot = 0;
        beatsOf(card.arch).forEach((b) => { if (opts.rivalCrowd[b] > hot) hot = opts.rivalCrowd[b]; });
        if (hot > 0) w *= 1 + 0.16 * hot;
      }
      if (opts.forAI && card.arch === 'econ' && !(opts.prefArchs || []).includes('econ')) w *= 0.55;
    }
    if (owned) w *= 1.08; // 轻微偏向升星，但不至于只出重复
    return Math.max(1, w);
  }

  function gradeWeights(candidates) {
    const rates = D.ratesAt(run.round);
    const available = new Set(candidates.map(c=>c.grade));
    const total = D.GRADES.reduce((n,g)=>n+(available.has(g)?rates[g]:0),0);
    return Object.fromEntries(D.GRADES.map(g=>[g,available.has(g)&&total?rates[g]*100/total:0]));
  }
  function drawOdds(p=run.players[0]) {
    return gradeWeights(cardPool().filter(c=>(p.cards[c.id]||0)<D.MAX_STAR));
  }
  function chooseGrade(pool) {
    const weights=gradeWeights(pool);
    let ticket=runRand()*100, last;
    for (const grade of D.GRADES) {
      if (!weights[grade]) continue;
      last=grade;
      ticket-=weights[grade];
      if(ticket<0) return grade;
    }
    return last;
  }

  // 摊货从共享池预扣。最后一份可能就在自己手边。
  function onStall(id) {
    const item = run?.shop?.items.find(it => !it.sold && it.id === id);
    return item ? { price: shopItemPrice(item), id } : null;
  }
  function lampBlock(p) {
    if(!run || C.legacy || !p?.alive || (p.isPlayer&&run.phase!=='shop'))return '夜市中可许愿';
    if(p.isPlayer&&run.drawOffer)return '先选完翻出的牌';
    if(p.wished)return '本局已用过星灯';
    if(run.round<LAMP.start)return '第 10 轮开放';
    return '';
  }
  function wishCheck(arch,p=run?.players[0]) {
    const cost=LAMP.cost;
    const no=why=>({ok:false,why,cost});
    const block=lampBlock(p);
    if(block)return no(block);
    if(!arch||![p.mainArch,p.secondArch].includes(arch))return no('仅限主修或副修');
    const card=finaleOf(arch);
    if(!card||p.cards[card.id])return no('仅可许愿未学会的终极技能');
    if((E.archCounts(p)[arch]||0)<3)return no('需先学会本系 3 种技能');
    if(!poolLeft(card.id)){
      const stall=p.isPlayer && onStall(card.id);
      return no(stall?'摊位有货 · '+stall.price+' 金':'共享池暂无余量');
    }
    if(p.gold<cost)return no('需要 '+cost+' 金');
    return {ok:true,cost,card};
  }
  function grantWish(arch,p){
    const chk=wishCheck(arch,p);
    if(!chk.ok)return chk;
    reserveCopies([chk.card.id]);
    p.gold-=chk.cost;
    p.wished=chk.card.id;
    const res=applyCard(p,chk.card.id,'wish');
    if(p.isPlayer)saveRun();
    return {...res,ok:true,cost:chk.cost};
  }
  function wish(arch){return grantWish(arch,run?.players[0]);}

  function rollableCards(loadout, highOnly) {
    return cardPool().filter(c => (!highOnly || isHigh(c)) && (loadout.cards[c.id] || 0) < D.MAX_STAR);
  }
  /** 按权重从当前牌池抽 count 张不重复的牌；reserve=true 时占用共用牌池份数 */
  function rollOffers(loadout, count, opts, reserve) {
    const pool = rollableCards(loadout, opts?.highOnly);
    const chosen = [];
    for (let n = 0; n < count && pool.length; n++) {
      const grade=C.legacy?null:chooseGrade(pool);
      const choices=grade?pool.filter(c=>c.grade===grade):pool;
      const weights=choices.map(c=>cardWeight(c,loadout,opts));
      const total = weights.reduce((s, w) => s + w, 0);
      let r = runRand() * total, pick = choices.length - 1;
      for (let i = 0; i < choices.length; i++) { r -= weights[i]; if (r <= 0) { pick = i; break; } }
      chosen.push(choices[pick].id);
      pool.splice(pool.indexOf(choices[pick]), 1);
    }
    if (reserve && chosen.length) reserveCopies(chosen);
    return chosen;
  }
  function generateOffers(loadout, count, opts) { return rollOffers(loadout, count, opts, true); }

  // 命运祈愿共用星灯次数，保留普通翻牌的档位相对权重，不占用普通抽数。
  function fateCheck(p=run?.players[0]) {
    const {cost, fateEnd, offer} = LAMP;
    const block = lampBlock(p);
    if (block) return {ok:false, why:block, cost};
    if (run.round > fateEnd) return {ok:false, why:'第 12 轮已结束', cost};
    const available = rollableCards(p,true).length;
    const why = available < offer ? '可抽高阶不足 3 种' : p.gold < cost ? '需要 '+cost+' 金' : '';
    return {ok:!why, why, cost, available};
  }
  function openFate(p, opts) {
    const check = fateCheck(p);
    if (!check.ok) return check;
    const offer = rollOffers(p,LAMP.offer,{...opts, highOnly:true},true);
    p.gold -= check.cost;
    p.wished = 'fate';
    return {ok:true, offer, cost:check.cost};
  }
  function beginFate() {
    const p = run?.players[0];
    const res = openFate(p,p && playerOpts(p));
    if (!res.ok) return res;
    // 沿用待选牌锁定所有交易和进场。刷新页面保留牌面、勾选和已付费用。
    run.drawOffer = res.offer;
    run.fateSelection = [];
    run.notice = null;
    saveRun();
    return res;
  }
  function fatePending() {
    return run?.phase === 'shop' && !!run.drawOffer && Array.isArray(run.fateSelection);
  }
  function toggleFate(id) {
    if (!fatePending() || !run.drawOffer.includes(id)) return {ok:false,why:'请选择本次祈愿的技能'};
    const selected = run.fateSelection, i = selected.indexOf(id);
    if (i >= 0) selected.splice(i,1);
    else if (selected.length < LAMP.take) selected.push(id);
    else return {ok:false,why:'已选两张，先取消一张再换'};
    saveRun();
    return {ok:true};
  }
  function settleFate(p, offer, selected) {
    releaseCopies(offer.filter(id => !selected.includes(id)));
    p.fateCards = selected.slice();
    return selected.map(id => applyCard(p,id,'fate'));
  }
  function claimFate() {
    if (!fatePending()) return {ok:false,why:'当前没有待选祈愿'};
    const {drawOffer:offer, fateSelection:ids} = run, p = run.players[0];
    if (ids.length !== LAMP.take || new Set(ids).size !== LAMP.take ||
        ids.some(id => !offer.includes(id) || (p.cards[id]||0) >= D.MAX_STAR))
      return {ok:false,why:'请选择两张不同技能'};
    const picks = settleFate(p,offer,ids);
    run.drawOffer = run.fateSelection = null;
    saveRun();
    return {ok:true, picks};
  }

  function drawCostNow(p) { return E.drawCost(loadoutOf(p), run.drawsUsed || 0); }
  function freeDrawsAvailable(p) { return Math.max(0, E.computeMeta(loadoutOf(p)).freeDraws); }
  function drawPrice(p) {
    const free = freeDrawsAvailable(p) > (run.freeDrawsUsed || 0);
    return { free, cost: free ? 0 : drawCostNow(p) };
  }
  // 不试抽、不预占。卡面显示和实际扣费都用这份预算，收牌后还要再核对一次。
  function drawBudget() {
    if (!run || run.phase !== 'shop' || fatePending()) return null;
    const p = run.players[0], {cost} = drawPrice(p);
    const balance = p.gold - cost;
    const interest = run.round < C.maxRounds ? E.interestFor(balance, p) : null;
    const loss = interest == null ? 0 : nextInterest() - interest;
    const attackLoss = balance >= 0 && Math.floor(p.gold / 10) !== Math.floor(balance / 10)
      ? +(E.computeStats(p,{gold:p.gold}).atk - E.computeStats(p,{gold:balance}).atk).toFixed(1) : 0;
    const count = C.pickCount + E.computeMeta(p).extraOffer;
    // 正在选牌时，未选的会回池。先看仍有机会凑出的种数，选完再按实有库存检查。
    const names = new Set(rollableCards(p).map(c=>c.id));
    for (const id of run.drawOffer || []) names.add(id);
    const available = Math.min(count, names.size);
    let stop = '';
    if (run.drawsUsed >= C.maxDraws) stop = '本轮抽完';
    else if (balance < 0) stop = '金币不足';
    else if (run.drawsUsed === C.maxDraws - 1) stop = '最后一抽需手动';
    else if (run.drawOffer && run.drawCostPaid == null) stop = '旧牌面需手动续抽';
    else if (run.drawCostPaid != null && cost !== run.drawCostPaid) stop = '抽价变化';
    else if (loss) stop = '下轮利息 −' + loss;
    else if (attackLoss) stop = '理财攻击 −' + attackLoss;
    else if (!p.wished && run.round >= LAMP.start && p.gold >= LAMP.cost && balance < LAMP.cost) stop = '保留星灯费用';
    else if (available < count) stop = '候选不足 ' + count + ' 种';
    return {cost, balance, interest, loss, attackLoss, available, stop};
  }
  function canDraw() {
    if (!run || run.phase !== 'shop' || run.drawOffer) return { ok: false, why: '当前不能抽卡' };
    if (run.drawsUsed >= C.maxDraws) return { ok: false, why: '本轮抽卡次数已用完' };
    const open = cardPool();
    if (!open.length) {
      const next = D.UNLOCK_SCHEDULE.find(r => r > run.round && r <= C.maxRounds);
      return { ok: false, noCards: true, why: run.round === C.maxRounds ? '决赛牌池已空' :
        (next ? '牌池暂空，第 ' + next + ' 轮解锁新牌' : '共享牌池暂空') };
    }
    const rollable = open.some((c) => (run.players[0].cards[c.id] || 0) < D.MAX_STAR);
    if (!rollable) return { ok: false, noCards: true, why: '牌池余牌均已满星' };
    const p = run.players[0];
    const {free,cost} = drawPrice(p);
    if (p.gold < cost) return { ok: false, why: `金币不足（需要 ${cost}）` };
    return { ok: true, cost, free };
  }

  function attemptDraw() {
    const chk = canDraw();
    if (!chk.ok) return chk;
    const p = run.players[0];
    const metaNow = E.computeMeta(loadoutOf(p));
    const offer = rollOffers(loadoutOf(p), C.pickCount + metaNow.extraOffer, playerOpts(p), true);
    if (!offer.length) return { ok: false, why: '共用牌池已经被抢空了' };
    if (chk.free) run.freeDrawsUsed = (run.freeDrawsUsed || 0) + 1;
    else p.gold -= chk.cost;
    run.drawsUsed++;
    run.drawCostPaid = chk.cost;
    run.drawOffer = offer;
    run.notice = null;
    saveRun();
    return { ok: true, offer: run.drawOffer, cost: chk.cost };
  }

  function applyCard(p, cardId, source) {
    const card = D.CARD_BY_ID[cardId];
    if (!card || (p.cards[cardId]||0)>=D.MAX_STAR) return null;
    const beforeCount = E.archCounts(loadoutOf(p))[card.arch] || 0;
    const beforeTier = tierFor(card.arch, beforeCount);
    const beforeOv = E.overflowFor(loadoutOf(p), card.arch);
    const oldStar = p.cards[cardId] || 0;
    const star = Math.min(D.MAX_STAR, oldStar + 1);
    p.cards[cardId] = star;
    if (run.stats && p.isPlayer) {
      run.stats.cardsPicked++;
      run.stats.maxStar = Math.max(run.stats.maxStar, star);
      if (source === 'shop') run.stats.shopBuys++;
    }
    refreshLobbyHp(p);
    const afterCount = E.archCounts(loadoutOf(p))[card.arch] || 0;
    const afterTier = tierFor(card.arch, afterCount);
    const afterOv = E.overflowFor(loadoutOf(p), card.arch);
    const sgDef = D.SYNERGIES[card.arch];
    const sgSteps = (sgDef && sgDef.steps) || [];
    const synergyUp = (afterTier > beforeTier && sgSteps.length) ? { arch: card.arch, tier: afterTier, step: sgSteps[afterTier - 1], maxed: afterOv.maxed } : null;
    // 满阶新增条件（8 张中至少 5 张 3★）可能由升星触发而阶位不变，单独记一下
    const maxedUp = (afterOv.maxed && !beforeOv.maxed) ? { arch: card.arch, ov: afterOv.ov, cap: afterOv.cap } : null;
    // 溢出层只在已经满阶后继续增长时才算「溢出提升」
    const overflowUp = (beforeOv.maxed && afterOv.ov > beforeOv.ov) ? { arch: card.arch, ov: afterOv.ov, cap: afterOv.cap, delta: afterOv.ov - beforeOv.ov } : null;
    return { card, star, upgraded: oldStar > 0, maxed: star >= D.MAX_STAR, synergyUp, maxedUp, overflowUp, beforeTier, afterTier };
  }

  function pickOffer(cardId, options) {
    if (fatePending()) return {ok:false, why:'命运祈愿需要选择两张'};
    if (!run || run.phase !== 'shop' || !run.drawOffer) return { ok: false, why: '没有待选的技能牌' };
    if (!run.drawOffer.includes(cardId)) return { ok: false, why: '这张牌不在本次抽卡里' };
    const p = run.players[0];
    const chain = !C.legacy && options?.chain === true && !drawBudget().stop;
    const rest = run.drawOffer.filter((id) => id !== cardId);
    releaseCopies(rest);
    run.drawOffer = null;
    const res = applyCard(p, cardId, 'draw');
    if (chain) {
      const budget = drawBudget();
      if (!budget.stop) {
        const next = attemptDraw();
        if (next.ok) return {ok:true, ...res, next};
        res.stopped = next.why;
      } else res.stopped = budget.stop;
    }
    delete run.drawCostPaid;
    saveRun();
    return Object.assign({ ok: true }, res);
  }
  function tierFor(arch, count) {
    if (arch === 'neutral') return 0;
    let tier = 0; D.SYNERGIES[arch].steps.forEach((s, i) => { if (count >= s.need) tier = i + 1; }); return tier;
  }

  /* ---------------- 夜市商店（随机上货 + 花金币刷新） ---------------- */
  function shopPrice(card, p) {
    let price = C.shopPrice[card.rarity] || 3;
    if (p && card.arch !== 'neutral' && card.arch === p.mainArch) price = Math.max(1, price - 1);
    return price;
  }
  function makeShopStock(p) {
    const ids = rollOffers(loadoutOf(p), C.shopSize, playerOpts(p), true);
    const items = ids.map((id) => {
      const c = D.CARD_BY_ID[id];
      return { id, base: C.shopPrice[c.rarity] || 3, sold: false, toAI: null };
    });
    return { items, refreshes: 0 };
  }
  function ensureShop() {
    if (!run) return;
    if (run.phase === 'shop' && !run.shop) run.shop = makeShopStock(run.players[0]);
  }
  function shopItemPrice(item, p) {
    const c = D.CARD_BY_ID[item.id];
    return shopPrice(c, p || run.players[0]);
  }
  function canRefreshShop() {
    if (run?.drawOffer) return {ok:false,why:'先选完翻出的牌'};
    if (!run || run.phase !== 'shop') return { ok: false, why: '当前不能刷新' };
    if (run.shop && run.shop.locked) return { ok: false, why: '摊货已锁货，先解锁再刷新', cost: C.shopRefreshCost };
    const p = run.players[0];
    const cost = C.shopRefreshCost;
    if (p.gold < cost) return { ok: false, why: `金币不足（刷新需要 ${cost}）`, cost };
    if (!cardPool().length) return { ok: false, why: '本轮已开放牌池被抽空，暂时没有新货', cost };
    if (!cardPool().some((c) => (run.players[0].cards[c.id] || 0) < D.MAX_STAR)) return { ok: false, why: '牌池余牌都已满星，刷新不出新牌', cost };
    return { ok: true, cost };
  }
  function refreshShop() {
    const chk = canRefreshShop();
    if (!chk.ok) return chk;
    const p = run.players[0];
    p.gold -= chk.cost;
    releaseCopies((run.shop ? run.shop.items : []).filter((it) => !it.sold).map((it) => it.id));
    const stock = makeShopStock(p);
    stock.refreshes = ((run.shop && run.shop.refreshes) || 0) + 1;
    run.shop = stock;
    saveRun();
    return { ok: true, cost: chk.cost, shop: run.shop };
  }
  function canBuyShopItem(index) {
    if (run?.drawOffer) return {ok:false,why:'先选完翻出的牌'};
    if (!run || run.phase !== 'shop' || !run.shop) return { ok: false, why: '商店还没开张' };
    const item = run.shop.items[index];
    if (!item || item.sold) return { ok: false, why: '这件货已经卖掉了' };
    const p = run.players[0];
    const price = shopItemPrice(item);
    if ((p.cards[item.id] || 0) >= D.MAX_STAR) return { ok: false, why: '这张牌已经满星了', price };
    if (p.gold < price) return { ok: false, why: `金币不足（需要 ${price}）`, price };
    return { ok: true, price };
  }
  function buyShopItem(index) {
    const chk = canBuyShopItem(index);
    if (!chk.ok) return chk;
    const item = run.shop.items[index];
    const p = run.players[0];
    const price = chk.price;
    const c = D.CARD_BY_ID[item.id];
    p.gold -= price;
    item.sold = true;
    const res = applyCard(p, item.id, 'shop');
    saveRun();
    return Object.assign({ ok: true, price, index, card: c }, res);
  }

  /* ---------------- 中盘操作：卖牌 / 锁货 / 第 5 轮转主修 ---------------- */
  /** 卖牌预览与成交共用计算：返还 50% 金币（最高按 3★ 计），退回最多 3 份牌池，并按剩余手牌重算羁绊/满阶/溢出 */
  function previewSellCard(cardId) {
    if (!run || run.phase !== 'shop') return { ok: false, why: '只能在夜市商店卖牌' };
    if (run.drawOffer) return { ok: false, why: '先选完抽到的牌' };
    const p = run.players[0];
    const c = D.CARD_BY_ID[cardId];
    const star = p.cards[cardId] || 0;
    if (!c || star <= 0) return { ok: false, why: '没有这张牌' };
    const base = C.shopPrice[c.rarity] || 3;
    const refundPct = (C.mech && C.mech.sellRefundPct) || 0.5;
    const poolReturn = Math.min(star, D.MAX_STAR);
    const refund = Math.max(1, Math.floor(base * poolReturn * refundPct));
    const arch = c.arch;
    const archName = (D.ARCHS[arch] || D.ARCHS.neutral).name;
    let before = null, after = null;
    let tierDrop = false, loseMaxed = false, ovDrop = false;
    if (arch !== 'neutral') {
      const ldBefore = loadoutOf(p);
      const cardsAfter = Object.assign({}, p.cards);
      delete cardsAfter[cardId];
      const ldAfter = { heroId: p.heroId, cards: cardsAfter, treasures: p.treasures };
      const ovBefore = E.overflowFor(ldBefore, arch);
      const ovAfter = E.overflowFor(ldAfter, arch);
      before = { count: ovBefore.count, need: ovBefore.need, tier: ovBefore.tier, maxed: ovBefore.maxed, threeStars: ovBefore.threeStars, ov: ovBefore.ov, cap: ovBefore.cap };
      after = { count: ovAfter.count, need: ovAfter.need, tier: ovAfter.tier, maxed: ovAfter.maxed, threeStars: ovAfter.threeStars, ov: ovAfter.ov, cap: ovAfter.cap };
      tierDrop = after.tier < before.tier;
      loseMaxed = before.maxed && !after.maxed;
      ovDrop = after.ov < before.ov;
    }
    const pair = comboOf(p);
    const loseCombo = !!(pair && pair.ready && ((arch === pair.main && pair.m === D.COMBO.mainNeed)
      || (arch === pair.second && pair.s === D.COMBO.secondNeed)));
    const needsConfirm = tierDrop || loseMaxed || ovDrop || loseCombo;
    const consequences = [];
    if (loseCombo) consequences.push('合招将停用，补回所需种数后恢复');
    if (arch !== 'neutral' && before && after) {
      if (tierDrop || loseMaxed) consequences.push(archName + '将从 ' + before.count + '/' + before.need + ' 降至 ' + after.count + '/' + after.need);
      if (tierDrop) consequences.push('羁绊从 ' + before.tier + ' 阶降至 ' + after.tier + ' 阶');
      if (loseMaxed) consequences.push('失去满阶');
      if (ovDrop) consequences.push('溢出从 ' + before.ov + ' 层降至 ' + after.ov + ' 层');
    }
    const summaryText = '卖出 ' + star + '★「' + c.name + '」可得 ' + refund + ' 金，退回牌池 ' + poolReturn + ' 份。'
      + (consequences.length ? consequences.join('，') + '。' : '');
    return {
      ok: true, cardId, name: c.name, arch, archName, star, rarity: c.rarity,
      refund, poolReturn, before, after, tierDrop, loseMaxed, ovDrop, loseCombo, needsConfirm, summaryText,
    };
  }
  function sellCard(cardId) {
    const prev = previewSellCard(cardId);
    if (!prev.ok) return prev;
    const p = run.players[0];
    delete p.cards[cardId];
    for (let i = 0; i < prev.poolReturn; i++) releaseCopies([cardId]);
    p.gold += prev.refund;
    refreshLobbyHp(p);
    saveRun();
    return prev;
  }

  /* ---------------- 满阶升档（3★→4★→5★，每次 +1 层溢出） ---------------- */
  /** 自动选材不动最后一份 SSR / UR。旧赛制保持原行为。 */
  function promoteMaterial(arch, preferId) {
    let best = null, bestLeft = 0;
    D.CARDS.forEach((c) => {
      if (c.arch !== arch) return;
      const l = poolLeft(c.id);
      if (!C.legacy && l === 1 && isHigh(c)) return;
      if (l > bestLeft) { bestLeft = l; best = c; }
      if (preferId === c.id && l > 0 && l === bestLeft) best = c;
    });
    return best;
  }
  function canPromoteCard(cardId) {
    const cost = C.overflowUpgradeCost || 4;
    const starMax = C.overflowMaxStar || 5;
    if (!run || run.phase !== 'shop') return { ok: false, why: '只能在夜市商店升档', cost };
    if (run.drawOffer) return { ok: false, why: '先选完抽到的牌', cost };
    const p = run.players[0];
    const c = D.CARD_BY_ID[cardId];
    if (!c) return { ok: false, why: '没有这张牌', cost };
    if (c.arch === 'neutral') return { ok: false, why: '中立牌没有流派，不能升档', cost };
    const star = p.cards[cardId] || 0;
    if (star <= 0) return { ok: false, why: '还没有这张牌', cost };
    const ovf = E.overflowFor(loadoutOf(p), c.arch);
    if (!ovf.maxed) return { ok: false, why: '该流派还没满阶：先凑齐 ' + ovf.need + ' 张 + 至少 ' + ovf.starNeed + ' 张 3★', cost };
    if (star < D.MAX_STAR) return { ok: false, why: '只有 3★ 牌才能升档（当前 ' + star + '★）', cost };
    if (star >= starMax) return { ok: false, why: '这张牌已到 ' + starMax + '★ 上限', cost };
    if (ovf.ov >= ovf.cap) return { ok: false, why: '溢出已到 ' + ovf.cap + ' 层上限', cost };
    const mat = promoteMaterial(c.arch, cardId);
    if (!mat) return { ok: false, why: !C.legacy && poolArchLeft(c.arch) ?
      '仅剩高阶牌最后一份，已保护' : '牌池里没有同系牌当材料', cost };
    const materialLeft = poolLeft(mat.id);
    if (p.gold < cost) return { ok: false, why: '金币不足（需要 ' + cost + '）', cost, material: mat, materialLeft };
    return { ok: true, cost, star, starMax, material: mat, materialLeft, ovf };
  }
  function promoteCard(cardId) {
    const chk = canPromoteCard(cardId);
    if (!chk.ok) return chk;
    const p = run.players[0];
    const c = D.CARD_BY_ID[cardId];
    p.gold -= chk.cost;
    run.pool[chk.material.id] = Math.max(0, (run.pool[chk.material.id] || 0) - 1);
    const fromStar = chk.star;
    p.cards[cardId] = fromStar + 1;
    if (run.stats) run.stats.promotions = (run.stats.promotions || 0) + 1;
    refreshLobbyHp(p);
    const ovf = E.overflowFor(loadoutOf(p), c.arch);
    saveRun();
    return { ok: true, card: c, arch: c.arch, fromStar, toStar: fromStar + 1, cost: chk.cost, material: chk.material, ov: ovf.ov, cap: ovf.cap };
  }
  /** AI 升档：只用超过存款目标的余钱，每轮最多 2 次，优先主修、优先低星 3★ 牌 */
  function aiPromoteOnce(ai) {
    const cost = C.overflowUpgradeCost || 4;
    const starMax = C.overflowMaxStar || 5;
    const reserve = aiReserve(ai);
    if (ai.gold - cost < reserve) return null;
    const archs = D.ARCH_IDS.filter((a) => E.overflowFor(loadoutOf(ai), a).maxed);
    if (!archs.length) return null;
    const pref = ai.archPrefs || [];
    archs.sort((a, b) => { const ia = pref.indexOf(a), ib = pref.indexOf(b); return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib); });
    for (const arch of archs) {
      const ovf = E.overflowFor(loadoutOf(ai), arch);
      if (ovf.ov >= ovf.cap) continue;
      const mat = promoteMaterial(arch, null);
      if (!mat) continue;
      const cand = Object.keys(ai.cards || {}).filter((id) => {
        const c = D.CARD_BY_ID[id];
        const st = ai.cards[id] || 0;
        return c && c.arch === arch && st >= D.MAX_STAR && st < starMax;
      }).sort((x, y) => (ai.cards[x] - ai.cards[y]));
      if (!cand.length) continue;
      const id = cand[0];
      ai.gold -= cost;
      run.pool[mat.id] = Math.max(0, (run.pool[mat.id] || 0) - 1);
      ai.cards[id] = (ai.cards[id] || 0) + 1;
      return { arch, id, material: mat.id };
    }
    return null;
  }
  function canLockShop() {
    if (!run || run.phase !== 'shop' || !run.shop) return { ok: false, why: '商店还没开张' };
    if (run.drawOffer) return { ok: false, why: '先选完抽到的牌' };
    if (run.round >= C.maxRounds && !run.shop.locked) return { ok: false, why: '最后一轮无需锁货' };
    return { ok: true, locked: !!run.shop.locked };
  }
  /** 锁货 / 解锁：锁住的未售出货留在摊位上，下一轮继续卖 */
  function lockShop(toggle) {
    const chk = canLockShop();
    if (!chk.ok) return chk;
    run.shop.locked = toggle == null ? !run.shop.locked : !!toggle;
    saveRun();
    return { ok: true, locked: run.shop.locked };
  }
  function secondRivals(arch) {
    return run ? run.players.filter(p => p.alive && p.secondArch === arch) : [];
  }

  function comboOf(p, main = p.mainArch, second = p.secondArch) {
    return C.legacy?null:E.comboFor(p, main, second, run.round);
  }

  function canSwitchSecondArch() {
    if(C.legacy)return {ok:false, why:'旧赛制不开放改副修'};
    if(run?.drawOffer)return {ok:false, why:'先选完翻出的牌'};
    if (!run || run.phase !== 'shop') return {ok:false, why:'只能在夜市调整副修'};
    if (run.players[0].secondSwitched) return {ok:false, why:'本局已改过副修'};
    if (run.round < D.COMBO.round) return {ok:false, why:'第 ' + D.COMBO.round + ' 轮开放改副修'};
    return {ok:true};
  }

  function assignSecond(p, id) {
    const from = p.secondArch;
    p.secondArch = id;
    p.archPrefs = [p.mainArch, id];
    p.secondSwitched = true;
    return {ok:true, from, to:id};
  }

  function switchSecondArch(id) {
    const chk = canSwitchSecondArch();
    if (!chk.ok) return chk;
    const p = run.players[0];
    if (!run.opened.includes(id) || id === 'neutral') return {ok:false, why:'本局没有开放该流派'};
    if (id === p.mainArch || id === p.secondArch) return {ok:false, why:'请选择其他流派'};
    const result = assignSecond(p, id);
    saveRun();
    return result;
  }

  // 每种已持有技能只计一次。相同种数优先保留原副修，再按未持有且有货的种类排序。
  function secondOptions(p) {
    const counts = E.archCounts(p);
    return run.opened.filter(id => id !== p.mainArch).map(id => {
      const available = D.CARDS.filter(c => c.arch === id && c.unlock <= run.round && !p.cards[c.id] && poolLeft(c.id) > 0);
      return { id, n:counts[id] || 0, available };
    }).sort((a,b) => b.n - a.n || Number(b.id === p.secondArch) - Number(a.id === p.secondArch)
      || b.available.length - a.available.length);
  }

  function preferredSecond(p) {
    if (C.legacy || p.secondSwitched || run.round < D.COMBO.round) return null;
    const counts = E.archCounts(p);
    if (!(counts[p.mainArch] >= D.COMBO.mainNeed)) return null;
    const best = secondOptions(p)[0];
    return best && best.n >= D.COMBO.secondNeed && best.n > (counts[p.secondArch] || 0) ? best.id : null;
  }

  function canSwitchMainArch() {
    if(run?.drawOffer)return {ok:false, why:'先选完翻出的牌'};
    if (!run || run.phase !== 'shop') return { ok: false, why: '只能在夜市商店转主修' };
    const P = run.players[0];
    if (P.mainSwitched) return { ok: false, why: '本局已经免费转过一次主修' };
    const needRound = (C.mech && C.mech.freeSwitchRound) || 5;
    if (run.round < needRound) return { ok: false, why: '第 ' + needRound + ' 轮起可免费转一次主修' };
    return { ok: true };
  }
  /** 第 5 轮起免费转一次主修：原主修变副修，新的主修享受商店 -1 金币与克制关系 */
  function switchMainArch(archId) {
    const chk = canSwitchMainArch();
    if (!chk.ok) return chk;
    const P = run.players[0];
    if (!run.opened.includes(archId)) return { ok: false, why: '这个流派本局没有开放' };
    if (archId === P.mainArch) return { ok: false, why: '这已经是你的主修' };
    const oldMain = P.mainArch;
    P.mainArch = archId;
    P.secondArch = oldMain || P.secondArch || null;
    P.archPrefs = P.secondArch ? [archId, P.secondArch] : [archId];
    P.mainSwitched = true;
    saveRun();
    return { ok: true, from: oldMain, to: archId };
  }

  /* ---------------- 宝物 ---------------- */
  function treasureWeight(tr, loadout, opts) {
    opts = opts || {};
    let w = tr.rarity === 'C' ? 100 : tr.rarity === 'R' ? 38 + run.round * 1.8 : (run.round >= 3 ? 7 + run.round * 1.7 : 0);
    w = Math.max(0, w);
    if (tr.arch) {
      const counts = E.archCounts(loadout);
      if (counts[tr.arch] > 0) w *= 1.45;
      if (opts.prefArchs && opts.prefArchs.includes(tr.arch)) w *= 1.8;
    }
    return w;
  }
  function generateTreasureChoices(loadout, count, opts) {
    const owned = new Set(loadout.treasures || []);
    const pool = D.TREASURES.filter((t) => !owned.has(t.id));
    const chosen = [];
    for (let n = 0; n < count && pool.length; n++) {
      const weights = pool.map((t) => Math.max(0.01, treasureWeight(t, loadout, opts)));
      const total = weights.reduce((s, w) => s + w, 0);
      let r = runRand() * total, pick = pool.length - 1;
      for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) { pick = i; break; } }
      chosen.push(pool[pick].id);
      pool.splice(pick, 1);
    }
    return chosen;
  }

  function dropsText(drops) {
    if (!drops) return '';
    const parts = [];
    if (drops.cards && drops.cards.length) parts.push('爆卡 ' + drops.cards.map((c) => '「' + c.name + '」' + (c.star || 1) + '★' + (c.upgraded ? '(升星)' : '')).join('、'));
    const gold = (drops.gold || 0);
    if (gold > 0) parts.push('金币 +' + gold);
    if (drops.treasures && drops.treasures.length) parts.push('装备 ' + drops.treasures.map((id) => '「' + ((D.TREASURE_BY_ID[id] || {}).name || id) + '」').join('、'));
    return parts.length ? '小怪掉落：' + parts.join(' · ') + '。' : '';
  }
  /** 试炼小怪掉落：每只被击倒的小怪独立判定 爆卡 45% / 金币 30% / 装备 12%（每场试炼装备最多 1 件） */
  function rollMobDrops(result) {
    const p = run.players[0];
    const drop = C.mobDrop || {};
    const dead = (result && Array.isArray(result.rightDead)) ? result.rightDead.filter((m) => m.kind === 'mob') : [];
    const out = { mobs: dead.length, cards: [], gold: 0, treasures: [], fallbackGold: 0, pity: 0 };
    const capT = drop.treasureMaxPerTrial != null ? drop.treasureMaxPerTrial : 1;
    const grantDropCard = () => {
      const got = rollOffers(loadoutOf(p), 1, playerOpts(p), true);
      if (!got.length) {
        const fg = drop.fallbackGold || 2;
        p.gold += fg; out.fallbackGold += fg; out.gold += fg;
        return false;
      }
      const res = applyCard(p, got[0], 'drop');
      const c = D.CARD_BY_ID[got[0]];
      out.cards.push({
        id: got[0], name: c.name, arch: c.arch, rarity: c.rarity, star: res ? res.star : 1, upgraded: !!(res && res.upgraded),
        synergyUp: res && res.synergyUp ? { arch: res.synergyUp.arch, tier: res.synergyUp.tier, name: res.synergyUp.step.name, maxed: res.synergyUp.maxed } : null,
      });
      return true;
    };
    for (const mob of dead) {
      // ① 爆卡：从共用牌池抽 1 张未满星的牌（按玩家流派权重），直接入库并扣份数；牌池空则改爆 2 金币
      if (runRand() < (drop.cardPct || 0)) grantDropCard();
      // ② 爆金币：2 + floor(轮次 / 3)
      if (runRand() < (drop.goldPct || 0)) {
        const g = (drop.goldBase || 2) + Math.floor(run.round / 3);
        p.gold += g; out.gold += g;
      }
      // ③ 爆装备/宝物：直接到手（每场试炼最多 1 件，不重复已有）
      if (out.treasures.length < capT && runRand() < (drop.treasurePct || 0)) {
        const choices = generateTreasureChoices(loadoutOf(p), 1, { prefArchs: p.archPrefs });
        if (choices.length) { p.treasures.push(choices[0]); refreshLobbyHp(p); out.treasures.push(choices[0]); }
      }
    }
    // 第 3 轮试炼 = 保底打桩：击倒越多掉落越肥
    // 击倒 ≥1 保底 1 张卡、≥3 保底 2 张卡；每击倒 1 只保底 (1 + 轮次/3) 金币（R3 = 2 金/只，3 只共 6 金）
    if (run.round === 3 && dead.length > 0) {
      const kills = dead.length;
      const wantCards = kills >= 3 ? 2 : 1;
      let guard = 0;
      while (out.cards.length < wantCards && guard++ < 3) { if (!grantDropCard()) break; }
      const minGold = kills * (1 + Math.floor(run.round / 3));
      if (out.gold < minGold) {
        const add = minGold - out.gold;
        p.gold += add; out.gold += add; out.pity = add;
      }
    }
    return out;
  }

  function trialWave(round=run.round) {
    if(C.legacy)return E.makeMobWave(round);
    return G.TRIALS.matchWave(E,round,run.trials[round].guest);
  }
  function trialHint(round) {
    const wave=trialWave(round);
    const rule={3:'429 反伤 25%，优先补回复',6:'12 秒前清随从，少挨裁切',9:'429 反伤 25%，回声机半血加速',12:'两次计费，大招破盾翻倍'}[round];
    return wave.map(m=>m.name).join(' · ')+'。'+rule;
  }
  function setBossFocus(enabled) {
    if (C.legacy || run?.phase!=='summary' || run.tournamentOver || !G.TRIALS.focusSeconds[run.round+1]) return false;
    if (enabled) run.focusRound = run.round+1;
    else delete run.focusRound;
    saveRun();
    return true;
  }
  function trialSetup(p,seed) {
    const focusBoss = !C.legacy && p.isPlayer && run.focusRound===run.round;
    return {seed,mode:'pve',round:run.round,trial:!C.legacy,focusBoss,left:[heroSpec(p,'left')],right:trialWave()};
  }
  // 所有席位先按同一批怪物结算，再按席位轮流领第一、第二、第三张牌。
  function settleTrials(playerResult) {
    const round=run.round, plan=run.trials[round];
    const seats=[];
    for(const p of run.players){
      if(!p.alive || (p.isPlayer && !playerResult))continue;
      if(!p.isPlayer)incomeAI(p);
      const res=p.isPlayer?playerResult:E.simulateBattle(trialSetup(p,newBattleSeed()));
      const score=res.trial;
      const chest=score.clear && score.chance>0 ? plan.box : null;
      const count=score.fixed+(chest==='card'?1:0);
      const drops={cards:[],gold:chest==='gold'?2:0,treasures:[],chest,fallback:0};
      const receipt={win:res.playerWon,gold:score.guaranteed,duration:res.duration,damage:res.left.damage,
        drops,score,round};
      p.lastTrial=receipt;
      seats.push({p,count,receipt});
    }
    for(let i=0;i<3;i++)for(const {p,count,receipt} of seats){
      if(i>=count) continue;
      const opts=p.isPlayer?playerOpts(p):{forAI:true,prefArchs:p.archPrefs,rivalCrowd:rivalCrowdFor(p)};
      const [id]=rollOffers(p,1,opts,true);
      if(!id){ receipt.drops.gold+=2;receipt.drops.fallback++;continue; }
      const got=applyCard(p,id,'drop');
      receipt.drops.cards.push({id,name:got.card.name,arch:got.card.arch,rarity:got.card.rarity,grade:got.card.grade,star:got.star,upgraded:got.upgraded});
    }
    for(const {p,receipt:r} of seats){
      const total=r.gold+r.drops.gold;
      p.gold+=total;
      if(p.isPlayer){
        run.lastPve=r;
        run.stats[r.win?'pveWins':'pveLosses']++;
        run.stats.goldEarned+=total;
        run.stats.dropCards+=r.drops.cards.length;
        run.stats.dropGold+=total;
        run.trialLog ||= {};
        run.trialLog[round]=r;
        if(r.score.clear)run.treasureOffer=generateTreasureChoices(p,3+E.computeMeta(p).extraTreasure,{prefArchs:p.archPrefs});
      }else if(r.score.clear)pickAITreasure(p);
    }
    run.settledRound=round;
    if(!playerResult)return;
    const r=run.lastPve;
    run.phase=run.treasureOffer?.length?'treasure':'shop';
    run.notice={type:r.score.clear?'good':'warn',text:'怪物剩余 '+hpLabel(r.score)+' · 获得 '+(r.gold+r.drops.gold)+' 金，'+r.drops.cards.length+' 张技能'};
    ensureShop();
    saveRun();
    return run.phase;
  }
  function hpLabel(score) {
    return score.ratio>0 && score.ratio<.001 ? '<0.1%' : (Math.ceil(score.ratio*1000)/10)+'%';
  }
  function incomeAI(ai) {
    if(run.round<=1)return;
    ai.gold+=(C.roundStipend||0)+E.interestFor(ai.gold,ai)+E.computeMeta(ai).goldFlat;
  }

  function finishPve(result) {
    if (!run || run.phase !== 'pve') return run ? run.phase : null;
    if (!C.legacy) {
      if (!result?.trial || result.trial.round!==run.round || result.trial.seed!==run.pveSeed || run.settledRound===run.round) return run.phase;
      if (!!result.trial.focusSeconds !== (run.focusRound===run.round)) return run.phase;
      delete run.focusRound;
      return settleTrials(result);
    }
    const p = run.players[0];
    const win = !!(result && result.playerWon);
    // 小怪掉落先结算（爆卡可能升星/触发溢出，后面的构建与宝物判定都用新状态）
    const drops = rollMobDrops(result);
    run.stats.dropCards = (run.stats.dropCards || 0) + drops.cards.length;
    run.stats.dropGold = (run.stats.dropGold || 0) + drops.gold;
    run.stats.dropTreasures = (run.stats.dropTreasures || 0) + drops.treasures.length;
    if (drops.gold > 0) run.stats.goldEarned += drops.gold;
    let gold = 0;
    if (win) {
      gold = E.pveGold(run.round, loadoutOf(p));
      p.gold += gold;
      run.stats.pveWins++;
      run.stats.goldEarned += gold;
      const metaNow = E.computeMeta(loadoutOf(p));
      const choices = generateTreasureChoices(loadoutOf(p), 3 + metaNow.extraTreasure, { prefArchs: p.archPrefs });
      run.lastPve = { win: true, gold, duration: result.duration, damage: result.left.damage, drops };
      if (choices.length) { run.treasureOffer = choices; run.phase = 'treasure'; }
      else { run.phase = 'shop'; run.treasureOffer = null; ensureShop(); run.notice = { type: 'good', text: '试炼胜利，获得 ' + gold + ' 金币。' + dropsText(drops) + '宝物已全部收集。' }; }
    } else {
      gold = Math.max(1, Math.floor(E.pveGold(run.round, loadoutOf(p)) * 0.5));
      p.gold += gold;
      run.stats.pveLosses++;
      run.stats.goldEarned += gold;
      run.lastPve = { win: false, gold, duration: result ? result.duration : 0, damage: result && result.left ? result.left.damage : 0, drops };
      run.phase = 'shop'; run.treasureOffer = null; ensureShop();
      const lost = drops.cards.length || drops.gold || drops.treasures.length;
      run.notice = { type: lost ? 'good' : 'warn', text: '试炼失利：只拿到 ' + gold + ' 金币，没有胜利宝物、不能三选一。小怪掉落见下方。' };
    }
    saveRun();
    return run.phase;
  }

  function pickTreasure(id) {
    if (!run || run.phase !== 'treasure' || !run.treasureOffer || !run.treasureOffer.includes(id)) return { ok: false, why: '没有这件宝物可选' };
    const tr = D.TREASURE_BY_ID[id];
    const p = run.players[0];
    p.treasures.push(id);
    if(run.trialLog?.[run.round]){
      run.trialLog[run.round].treasure=id;
      run.stats.dropTreasures++;
    }
    run.treasureOffer = null;
    refreshLobbyHp(p);
    run.phase = 'shop';
    ensureShop();
    run.notice = { type: 'good', text: `收下宝物「${tr.name}」。` + (C.legacy && run.lastPve && run.lastPve.win ? '试炼胜利 +' + (run.lastPve.gold || 0) + ' 金币。' : '') };
    saveRun();
    return { ok: true, treasure: tr };
  }

  /* ---------------- AI 推进（每轮在玩家进入配对时统一结算） ---------------- */
  function pickAITreasure(ai) {
    const choices = generateTreasureChoices(ai, 3, { prefArchs: ai.archPrefs, forAI: true });
    if (!choices.length) return null;
    let best = choices[0], bestScore = -1;
    for (const id of choices) {
      const tr = D.TREASURE_BY_ID[id];
      let score = tr.rarity === 'C' ? 1 : tr.rarity === 'R' ? 2.2 : 3.5;
      if (tr.arch) {
        const idx = ai.archPrefs.indexOf(tr.arch);
        if (idx === 0) score += 2.6; else if (idx > 0) score += 1.6;
        if ((E.archCounts(ai)[tr.arch] || 0) > 0) score += 0.8;
      }
      score += runRand() * 1.2;
      if (score > bestScore) { bestScore = score; best = id; }
    }
    ai.treasures.push(best);
    refreshLobbyHp(ai);
    return best;
  }

  function aiPickScore(ai, c, rivalCrowd) {
    const counts = E.archCounts(ai);
    const old = ai.cards[c.id] || 0;
    if (old >= D.MAX_STAR) return -999;
    let score = c.rarity === 'C' ? 1.0 : c.rarity === 'R' ? 2.2 : 3.4;
    if (old > 0) score += 1.3 + old * 0.45;
    if (c.arch !== 'neutral') {
      const idx = ai.archPrefs.indexOf(c.arch);
      if (idx === 0) score += 3.0; else if (idx > 0) score += 1.8;
      const n = counts[c.arch] || 0;
      const sgDef = D.SYNERGIES[c.arch];
      const fullNeed = sgDef.steps[sgDef.steps.length - 1].need;
      const starNeed = C.overflowThreeStars || 5;
      let three = 0;
      for (const id of Object.keys(ai.cards || {})) {
        const cc = D.CARD_BY_ID[id];
        if (cc && cc.arch === c.arch && (ai.cards[id] || 0) >= D.MAX_STAR) three++;
      }
      // 羁绊门槛（3 / 4 / 8）：差一张就起势时最想拿
      const nextNeed = sgDef.steps.find((st) => n < st.need);
      // 旧局沿用 v52 对重复牌的评分，保持续玩时电脑选牌与共用库存一致。
      if (nextNeed && (C.legacy || !old) && n + 1 >= nextNeed.need) {
        // 满阶追加条件：8 张里至少 5 张 3★。3★ 还差得多时，第 8 张不加那么多分，避免盲目追 8 张
        if (nextNeed.need >= fullNeed && three < starNeed) score += 0.8 + three * 0.4;
        else score += 2.5;
      } else if (n > 0) score += 0.4;
      else if (idx < 0) score -= 0.8;
      // 已凑满 8 张但 3★ 不够：优先把本系已有的牌升到 3★（离 3★ 越近越值）
      if (n >= fullNeed && three < starNeed && old > 0) score += 1.2 + old * 0.5;
      // 满阶后溢出靠「升档」（3★→4★→5★，牌池同系牌 + 金币），AI 在 aiPromoteOnce 里做，不把 4★/5★ 牌再当新牌买
      if (c.arch === 'econ' && idx < 0) score -= 1.2;
      // 抓克制牌：克星对上场上扎堆的流派，AI 会主动拿
      if (rivalCrowd) {
        let hot = 0;
        beatsOf(c.arch).forEach((b) => { if (rivalCrowd[b] > hot) hot = rivalCrowd[b]; });
        if (hot > 0) score += 1.0 + 0.6 * hot;
      }
    } else score += 0.3;
    return score;
  }
  function aiPickOffer(ai, offer, rivalCrowd) {
    let best = offer[0], bestScore = -Infinity;
    for (const id of offer) {
      const c = D.CARD_BY_ID[id];
      const score = aiPickScore(ai, c, rivalCrowd) + runRand() * 1.15;
      if (score > bestScore) { bestScore = score; best = id; }
    }
    return best;
  }

  /** AI 存钱目标：econ 流派留钱吃 atkPer10GoldPct + 利息，性格谨慎的多留、急脾气的少留 */
  function aiReserve(ai) {
    const round = run.round;
    const counts = E.archCounts(ai);
    const econMain = ai.mainArch === 'econ';
    const econSec = ai.secondArch === 'econ' || (ai.archPrefs || []).indexOf('econ') >= 0;
    const econCards = counts.econ || 0;
    let target;
    if (econMain) target = econCards >= 2 ? Math.min(40, 12 + round * 2.0) : 4;
    else if (econSec) target = Math.min(35, 10 + round * 1.5);
    else target = 4;
    // 角色性格：错峰/谨慎型多存一点；爆发/急脾气型少存、优先战力
    if (ai.heroId === 'claude') target += 8;
    else if (ai.heroId === 'kimi') target += 4;
    else if (ai.heroId === 'chatgpt') target += 3;
    else if (ai.heroId === 'deepseek') target -= 4;
    else if (ai.heroId === 'minimax') target -= 4;
    else if (ai.heroId === 'grok') target -= 3;
    else if (ai.heroId === 'gemini') target -= 2;
    // 前期先凑主修 3 张不同牌：不为了利息空过商店
    if ((counts[ai.mainArch] || 0) < 3) target = Math.min(target, econMain ? 8 : 4);
    return Math.max(0, Math.round(target));
  }

  function aiLamp(ai, opts, reserve) {
    if (C.legacy || ai.wished || run.round < LAMP.start || ai.gold < reserve + LAMP.cost) return;
    const target = [ai.mainArch,ai.secondArch].find(id => wishCheck(id,ai).ok);
    // 主修接近集齐时先拿确定的终极位。其余局面用祈愿补两张，不能祈愿时再看定向。
    if (target === ai.mainArch && E.archCounts(ai)[target] >= 6) {
      grantWish(target,ai);
      return;
    }
    const res = openFate(ai,opts);
    if (!res.ok) {
      if (target) grantWish(target,ai);
      return;
    }
    const first = aiPickOffer(ai,res.offer,opts.rivalCrowd);
    const second = aiPickOffer(ai,res.offer.filter(id => id !== first),opts.rivalCrowd);
    settleFate(ai,res.offer,[first,second]);
  }

  function aiShop(ai) {
    const rivalCrowd = rivalCrowdFor(ai);
    const opts = { prefArchs: ai.archPrefs, forAI: true, rivalCrowd };
    const reserve = aiReserve(ai);
    // 1) 抽卡：只在留够存款目标的前提下花钱（免费抽先用）
    for (let d = 0; d < C.maxDraws; d++) {
      const cost = E.drawCost(ai, d);
      const freeLeft = Math.max(0, E.computeMeta(ai).freeDraws - (ai.freeDrawsUsed || 0));
      if (!freeLeft && (ai.gold < cost || ai.gold - cost < reserve)) break;
      const count = C.pickCount + E.computeMeta(ai).extraOffer;
      const offer = rollOffers(ai, count, opts, true);
      if (!offer.length) break;
      if (freeLeft > 0) ai.freeDrawsUsed = (ai.freeDrawsUsed || 0) + 1;
      else ai.gold -= cost;
      const pick = aiPickOffer(ai, offer, rivalCrowd);
      releaseCopies(offer.filter((id) => id !== pick));
      applyCard(ai, pick, 'draw');
    }
    // 2) 逛摊：只花超过存款目标的部分；econ 流派看到 econ 牌可以动用一部分存款
    if (ai.gold >= 2 && cardPool().length && runRand() < 0.85) {
      const offer = rollOffers(ai, 2, opts, true);
      if (offer.length) {
        let pick = offer[0], bs = -Infinity;
        for (const id of offer) {
          const c = D.CARD_BY_ID[id];
          const sc = aiPickScore(ai, c, rivalCrowd) + runRand() * 0.6;
          if (sc > bs) { bs = sc; pick = id; }
        }
        const c = D.CARD_BY_ID[pick];
        const price = C.shopPrice[c.rarity] || 3;
        const econDeal = c.arch === 'econ' && (ai.mainArch === 'econ' || ai.secondArch === 'econ' || (ai.archPrefs || []).indexOf('econ') >= 0);
        const avail = ai.gold - (econDeal ? Math.max(0, reserve - 10) : reserve);
        if (avail >= price && bs > 1.4) {
          ai.gold -= price;
          releaseCopies(offer.filter((id) => id !== pick));
          applyCard(ai, pick, 'shop');
        } else {
          releaseCopies(offer);
        }
      }
    }
    // 3) 定向许愿和命运祈愿共用一次星灯，花费后再判断能否升档。
    aiLamp(ai,opts,reserve);
    // 4) 满阶后升档：只用超过存款目标的余钱，每轮最多 2 次
    if (aiPromoteOnce(ai)) aiPromoteOnce(ai);
  }

  function progressAI() {
    const pveRound = isPveRound(run.round);
    if(pveRound && !C.legacy && run.settledRound!==run.round)settleTrials(null);
    const buyers = run.players.filter(p => !p.isPlayer && p.alive);
    // 主角操作和试炼发奖顺序不变。采购从上次首位的下一个存活席位开始。
    if (!C.legacy && buyers.length) {
      // 每局独立决定起始席位，避免每次 SSR 开放都由同一号先买，不推进翻牌随机数。
      const next = run.firstBuyer == null
        ? Math.floor(E.makeRng(run.seed ^ 0x1ae487cf)() * buyers.length)
        : buyers.findIndex(p => p.id > run.firstBuyer);
      if (next > 0) buyers.push(...buyers.splice(0,next));
      run.firstBuyer = buyers[0].id;
    }
    for (const ai of buyers) {
      // 免费抽卡次数每轮重置（和玩家一致）
      ai.freeDrawsUsed = 0;
      // 1) 回合开始收入：第 1 轮和玩家一样只有开局 10 金，不发补贴/利息/额外金币
      if(!pveRound || C.legacy)incomeAI(ai);
      // 2) 只有试炼轮才有 PvE：用上一轮成型阵容挑战
      if (pveRound && C.legacy) {
        const pve = E.simulateBattle({
          seed: newBattleSeed(), mode: 'pve', round: run.round,
          left: [heroSpec(ai, 'left')], right: E.makeMobWave(run.round),
        });
        const baseGold = E.pveGold(run.round, ai);
        if (pve.playerWon) {
          ai.gold += baseGold;
          pickAITreasure(ai);
        } else {
          ai.gold += Math.max(1, Math.floor(baseGold * 0.5));
        }
      }
      // 3) 抽卡 / 逛摊补强
      aiShop(ai);
      const newSecond = preferredSecond(ai);
      if (newSecond) assignSecond(ai, newSecond);
    }
  }

  /* ---------------- 配对 ---------------- */
  function rememberMatches(round, pairs, bye) {
    if (C.legacy) return;
    const opponents = {};
    for (const {a, b} of pairs) { opponents[a] = b; opponents[b] = a; }
    run.lastMatches = { round, opponents, bye };
  }

  function scheduleMatches() {
    const order = shuffleRun(run.players.filter(p => p.alive).map(p => p.id));
    const prev = run.lastMatches?.round === run.round - 1 ? run.lastMatches : null;
    const last = prev?.opponents || {};
    let bye = null;
    if (order.length % 2 === 1) {
      if (C.legacy) bye = order.pop();
      else {
        // 同等条件取洗牌后的第一位，不额外消耗存档随机数。
        const fewest = Math.min(...order.map(id => run.players[id].byes));
        let pool = order.filter(id => run.players[id].byes === fewest);
        if (pool.length > 1) pool = pool.filter(id => id !== prev?.bye);
        // 三人局让上轮交手的两人之一轮空，尽量避免剩下两人再战。
        bye = (order.length === 3 ? pool.find(id => order.includes(last[id])) : null) ?? pool[0];
        order.splice(order.indexOf(bye), 1);
      }
    }
    if (!C.legacy && order.length >= 4) {
      for (let i = 0; i < order.length; i += 2) {
        if (last[order[i]] !== order[i + 1]) continue;
        // 两人上轮互为唯一对手，和另一桌交换一人后两桌都不会重赛。
        const j = (i + 2) % order.length;
        [order[i + 1], order[j]] = [order[j], order[i + 1]];
      }
    }
    const pairs = [];
    for (let i = 0; i < order.length; i += 2) pairs.push({ a: order[i], b: order[i + 1], seed: newBattleSeed(), winner: null, result: null });
    return { pairs, bye };
  }

  function makePairs() {
    const {pairs, bye} = scheduleMatches();
    run.pairs = pairs; run.bye = bye; run.pvpSeed = 0;
    const pp = pairs.find((p) => p.a === 0 || p.b === 0);
    if (pp) run.pvpSeed = pp.seed;
  }

  function enterPairing() {
    if (!run || run.phase !== 'shop') return false;
    if (run.drawOffer) return false;
    if (run.shop) {
      const unsold = run.shop.items.filter((it) => !it.sold);
      if (run.shop.locked && unsold.length) {
        // 锁货：未售出的货留到下一轮（份数继续占用牌池，直到卖出或解锁后刷新/进擂台退回）
        run.nextShop = { items: unsold, locked: false };
      } else {
        // 没卖掉的货退回共用牌池
        releaseCopies(unsold.map((it) => it.id));
      }
      run.shop = null;
    }
    progressAI();
    makePairs();
    run.phase = 'pairing';
    run.notice = null;
    saveRun();
    return true;
  }

  function startPvpBattle() {
    if (!run || run.phase !== 'pairing') return false;
    run.phase = 'pvp';
    saveRun();
    return true;
  }

  function playerPair() {
    if (!run || !run.pairs) return null;
    return run.pairs.find((p) => p.a === 0 || p.b === 0) || null;
  }
  function opponentOf(pair) {
    if (!pair) return null;
    return run.players[pair.a === 0 ? pair.b : pair.a];
  }

  /* ---------------- 回合结算 ---------------- */
  function sortPlayers() {
    return run.players.slice().sort((x, y) => {
      if (x.alive !== y.alive) return x.alive ? -1 : 1;
      if (!x.alive && !y.alive) {
        const rx = x.eliminatedRound || 0, ry = y.eliminatedRound || 0;
        if (rx !== ry) return ry - rx; // 淘汰者按淘汰轮次从晚到早排
      }
      if (x.hp !== y.hp) return y.hp - x.hp;
      if (x.maxHp !== y.maxHp) return y.maxHp - x.maxHp;
      return x.id - y.id;
    });
  }

  function packSideStats(s, p) {
    if (!s) return { damage: 0, damageRaw: 0, healing: 0, shielding: 0, breakdown: null, breakdownRaw: null };
    return {
      damage: s.damage || 0,
      damageRaw: s.damageRaw != null ? s.damageRaw : (s.damage || 0),
      healing: s.healing || 0,
      shielding: s.shielding || 0,
      breakdown: s.breakdown || null,
      breakdownRaw: s.breakdownRaw || null,
      firstUltAt: s.firstUltAt,
      combo: s.combo || null,
      // 出局后对手仍会换牌，未凑齐的主副修按当时的构筑展示。
      comboNeed: !s.combo && !C.legacy && run.round >= D.COMBO.round ? comboOf(p) : null,
    };
  }

  function buildPairResult(pair, res, leftId, rightId) {
    if (!res) return null;
    const leftPack = packSideStats(res.left, run.players[leftId]);
    const rightPack = packSideStats(res.right, run.players[rightId]);
    const byPlayer = {};
    byPlayer[leftId] = leftPack;
    byPlayer[rightId] = rightPack;
    return {
      duration: res.duration,
      sudden: !!res.sudden,
      timedOut: !!res.timedOut,
      endReason: res.endReason || (res.timedOut ? 'timeout' : 'ko'),
      leftId,
      rightId,
      byPlayer,
      left: byPlayer[pair.a] || leftPack,
      right: byPlayer[pair.b] || rightPack,
    };
  }

  function battleStatsFor(pair, pid) {
    if (!pair || !pair.result) return null;
    const r = pair.result;
    if (r.byPlayer && r.byPlayer[pid]) return r.byPlayer[pid];
    // 兼容旧档（无 byPlayer）：玩家开战时固定在左侧(left)，对手在右侧(right)
    if (pair.a === 0 || pair.b === 0) return pid === 0 ? r.left : r.right;
    return pid === pair.a ? r.left : (pid === pair.b ? r.right : null);
  }

  function applyLoss(loser, logArr, round) {
    const before = loser.hp;
    const dmg = E.lossDamage(round, loadoutOf(loser));
    loser.hp -= dmg;
    if (loser.hp <= 0) { loser.hp = Math.min(0, loser.hp); loser.alive = false; loser.eliminatedRound = round; }
    logArr.push({ id: loser.id, hpBefore: before, hpAfter: loser.hp, dmg, eliminated: !loser.alive });
    return dmg;
  }

  function resolveRound(playerWon, playerBattleResult) {
    if (!run) return null;
    if (run.phase !== 'pvp' && run.phase !== 'pairing') return run.lastRound;
    if (run.phase === 'pairing' && (!run.pairs || run.pairs.some((p) => !p.winner && (p.a === 0 || p.b === 0)))) {
      // 玩家还有未打的比赛
      return null;
    }
    const P = run.players[0];
    const round = run.round;
    const log = [];
    const hpBeforeAll = run.players.map((p) => p.hp);
    let playerPairIndex = -1, playerWonFinal = null, playerHpLoss = 0, playerBye = run.bye === 0;

    (run.pairs || []).forEach((pair, idx) => {
      const A = run.players[pair.a], B = run.players[pair.b];
      let res, winnerId, leftId, rightId;
      const isPlayerPair = pair.a === 0 || pair.b === 0;
      if (isPlayerPair) {
        playerPairIndex = idx;
        if (!A.alive || !B.alive) return; // 安全保护
        winnerId = playerWon ? 0 : (pair.a === 0 ? pair.b : pair.a);
        leftId = 0;
        rightId = pair.a === 0 ? pair.b : pair.a;
        res = playerBattleResult || null;
      } else {
        if (!A.alive || !B.alive) return;
        leftId = pair.a;
        rightId = pair.b;
        if (pair.winner == null) {
          const sim = E.simulateBattle({
            seed: pair.seed, mode: 'pvp', round,
            left: [heroSpec(A, 'left')], right: [heroSpec(B, 'right')],
          });
          res = sim;
          pair.winner = sim.playerWon ? pair.a : pair.b;
          pair.result = buildPairResult(pair, sim, leftId, rightId);
        } else {
          res = pair.result || null;
        }
        winnerId = pair.winner;
      }
      const loserId = winnerId === pair.a ? pair.b : pair.a;
      const winner = run.players[winnerId], loser = run.players[loserId];
      winner.wins++;
      loser.losses++;
      if (res && !pair.result) pair.result = buildPairResult(pair, res, leftId, rightId);
      if (pair.result) {
        const sA = battleStatsFor(pair, pair.a), sB = battleStatsFor(pair, pair.b);
        if (sA) { A.damage += sA.damage; A.healing += sA.healing; }
        if (sB) { B.damage += sB.damage; B.healing += sB.healing; }
        if (isPlayerPair) {
          const mine = battleStatsFor(pair, 0);
          if (mine) { run.stats.totalDamage += mine.damage; run.stats.totalHealing += mine.healing; }
        }
      }
      const dmg = applyLoss(loser, log, round);
      pair.winner = winnerId;
      if (isPlayerPair) {
        playerWonFinal = winnerId === 0;
        if (!playerWonFinal) playerHpLoss = dmg;
        if (playerWonFinal) { run.stats.pvpWins++; } else { run.stats.pvpLosses++; }
      }
    });
    if (run.bye != null && !playerBye) run.players[run.bye].byes++;
    if (playerBye) { P.byes++; run.stats.byes++; playerWonFinal = null; }
    if (!P.alive) { P.alive = false; if (P.eliminatedRound === 0) P.eliminatedRound = round; }

    // 记录本轮
    run.lastRound = {
      round, pairs: run.pairs || [], bye: run.bye, playerBye, playerPairIndex, playerWon: playerWonFinal,
      log, hpBefore: hpBeforeAll, playerHpBefore: hpBeforeAll[0], playerHpAfter: P.hp, playerHpLoss,
    };
    // 只留刚打完的擂台。出局后 AI 还会继续换牌，不能借用 players 中的引用。
    if (!C.legacy && !playerBye && playerBattleResult?.mode === 'pvp') {
      const {left, right} = playerBattleResult;
      run.lastRound.replay = {
        setup: JSON.parse(JSON.stringify(getPvpBattle())),
        hp: [left.heroHp, right.heroHp], maxHp: [left.heroMaxHp, right.heroMaxHp],
      };
      if (playerBattleResult.timeoutScores) run.lastRound.replay.timeoutScores = playerBattleResult.timeoutScores.slice();
    }
    rememberMatches(round, run.pairs || [], run.bye);

    // 排名与结束判定：分清「玩家离场」与「赛事完赛」
    const aliveCount = run.players.filter((p) => p.alive).length;
    const endedNow = aliveCount <= 1 || round >= C.maxRounds;
    run.tournamentOver = endedNow || !P.alive;
    run.tournamentFinished = endedNow;
    if (run.tournamentOver) releaseLockedStock();
    const ranking = sortPlayers();
    run.ranking = ranking.map((p) => p.id);
    P.rank = ranking.findIndex((p) => p.id === 0) + 1;
    if (run.tournamentOver) {
      if (!run.playerExitRound) run.playerExitRound = round;
      if (!run.simRound) run.simRound = round;
      if (run.playerExitLeaderId == null) run.playerExitLeaderId = ranking[0].id;
    }
    if (endedNow) {
      run.tournamentEndRound = round;
      run.championId = ranking[0].id;
    } else {
      run.championId = null;
    }
    if (run.tournamentOver && !run.metaRecorded) {
      run.metaRecorded = true;
      meta.runs = (meta.runs || 0) + 1;
      if (P.rank === 1) meta.wins = (meta.wins || 0) + 1;
      meta.bestRank = meta.bestRank ? Math.min(meta.bestRank, P.rank) : P.rank;
      meta.lastHero = P.heroId;
      saveMeta();
    }
    run.phase = 'summary';
    saveRun();
    return run.lastRound;
  }

  /** 玩家出局后后台续算一轮 AI 赛事，直到只剩 <=1 人或第 maxRounds 轮；不碰玩家收入、血量与生涯统计 */
  function continueTournamentStep() {
    if (!run || !run.tournamentOver || run.tournamentFinished) return null;
    const savedRound = run.round;
    const curRound = run.simRound || run.playerExitRound || run.round;
    const aliveBefore = run.players.filter((p) => p.alive).length;
    if (aliveBefore <= 1 || curRound >= C.maxRounds) {
      const ranking = sortPlayers();
      run.ranking = ranking.map((p) => p.id);
      run.players[0].rank = run.ranking.indexOf(0) + 1;
      run.championId = run.ranking[0];
      run.tournamentFinished = true;
      run.tournamentEndRound = curRound;
      saveRun();
      return { round: curRound, pairs: [], bye: null, finished: true };
    }
    const nextRound = curRound + 1;
    let pairs, bye;
    const log = [];
    try {
      prepareRound(nextRound);
      progressAI();
      ({pairs, bye} = scheduleMatches());
      for (const pair of pairs) {
        const A = run.players[pair.a], B = run.players[pair.b];
        const sim = E.simulateBattle({
          seed: pair.seed, mode: 'pvp', round: nextRound,
          left: [heroSpec(A, 'left')], right: [heroSpec(B, 'right')],
        });
        pair.winner = sim.playerWon ? pair.a : pair.b;
        pair.result = buildPairResult(pair, sim, pair.a, pair.b);
        const loserId = pair.winner === pair.a ? pair.b : pair.a;
        const winner = run.players[pair.winner], loser = run.players[loserId];
        winner.wins++;
        loser.losses++;
        const sA = battleStatsFor(pair, pair.a), sB = battleStatsFor(pair, pair.b);
        if (sA) { A.damage += sA.damage; A.healing += sA.healing; }
        if (sB) { B.damage += sB.damage; B.healing += sB.healing; }
        applyLoss(loser, log, nextRound);
      }
      if (bye != null && run.players[bye]) run.players[bye].byes++;
      rememberMatches(nextRound, pairs, bye);
      run.simRound = nextRound;
      const aliveAfter = run.players.filter((p) => p.alive).length;
      const ranking = sortPlayers();
      run.ranking = ranking.map((p) => p.id);
      run.players[0].rank = run.ranking.indexOf(0) + 1;
      if (aliveAfter <= 1 || nextRound >= C.maxRounds) {
        run.tournamentFinished = true;
        run.tournamentEndRound = nextRound;
        run.championId = run.ranking[0];
      }
    } finally {
      run.round = savedRound;
    }
    saveRun();
    return { round: nextRound, pairs, bye, finished: run.tournamentFinished };
  }

  function finishTournament() {
    if (!run || !run.tournamentOver) return false;
    let guard = 0;
    while (!run.tournamentFinished && guard++ < 20) {
      if (!continueTournamentStep()) break;
    }
    return !!run.tournamentFinished;
  }

  /* ---------------- 下一轮 ---------------- */
  function beginRound(round) {
    prepareRound(round);
    const P = run.players[0];
    const stipend = round === 1 ? 0 : (C.roundStipend || 0);
    const interest = round === 1 ? 0 : E.interestFor(P.gold, loadoutOf(P));
    const bonus = round === 1 ? 0 : E.computeMeta(loadoutOf(P)).goldFlat;
    P.gold += stipend + interest + bonus;
    run.stats.goldEarned += stipend + interest + bonus;
    run.lastIncome = { stipend, interest, bonus };
    run.treasureOffer = null; run.drawOffer = null; run.drawsUsed = 0; run.freeDrawsUsed = 0;
    run.pairs = null; run.bye = null; run.pvpSeed = 0; run.lastRound = null; run.lastPve = null; run.notice = null;
    const carryShop = run.nextShop;
    run.nextShop = null;
    run.shop = (carryShop && carryShop.items && carryShop.items.length) ? { items: carryShop.items, refreshes: 0, locked: false } : null;
    if (isPveRound(round)) {
      run.phase = 'pve';
      run.pveSeed = newBattleSeed();
      const pveHints = {
        3: '第 3 轮：试炼开场！保底打桩——击倒越多，掉卡与金币越肥（保底 1–2 张卡 + 每只 2 金币）；胜利再选一件宝物。',
        6: '第 6 轮：试炼！Token 燃烧怪会灼烧，上下文爆怪临死会自爆（留盾或先集火），截断半截怪每 3 次受击会反击。',
        9: '第 9 轮：试炼！429 高反伤（连击/普攻越猛越疼）、套壳假货高护甲、注入纸人连击、算力小贩灼烧、过载小鬼护甲回血。',
        12: '第 12 轮：最终试炼！429 高反伤、上下文爆怪临死自爆、截断反击、注入连击、过载回血、算力灼烧同场，六只小怪守关。',
      };
      run.notice = { type: '', text: C.legacy?pveHints[round]:trialHint(round) };
    } else {
      run.phase = 'shop';
      run.notice = round === 1
        ? { type: 'good', text: '开市！本轮没有试炼，先逛夜市抽卡、买货，再去擂台。' }
        : { type: '', text: `第 ${round} 轮没有试炼，先逛夜市补强，再去擂台。` };
      ensureShop();
      if (round === 5) run.notice = { type: 'good', text: '第 5 轮：夜市开张！本轮起可免费转一次主修（商店「流派」页），也可卖牌、锁货。' };
      if(!C.legacy && isPveRound(round+1) && round!==5)run.notice={type:'warn',text:'下轮 · '+trialHint(round+1)};
      else if(!C.legacy && round===7)run.notice={type:'good',text:'合招开放 · 主修 4 种、副修 3 种。可免费换一次副修。'};
    else if(!C.legacy && round===10)run.notice={type:'good',text:'UR 已解锁 · 定向许愿与命运祈愿共用一次星灯'};
      else if (round === 8) run.notice = { type: 'warn', text: '第 8 轮夜市：下轮试炼有 429 限流怪（反伤 25%，连击/普攻越猛越疼）与高护甲怪，注意留盾、回复或真伤备战。' };
    }
    saveRun();
  }
  function advanceRound() {
    if (!run || run.phase !== 'summary' || run.tournamentOver) return false;
    beginRound(run.round + 1);
    return true;
  }
  function showResult() {
    if (!run || run.phase !== 'summary') return false;
    run.phase = 'result';
    saveRun();
    return true;
  }

  /* ---------------- 战斗 setup ---------------- */
  function getPveBattle() {
    if (!run) return null;
    return trialSetup(run.players[0],run.pveSeed);
  }
  function getPvpBattle() {
    if (!run) return null;
    const pair = playerPair();
    if (!pair) return null;
    const opp = opponentOf(pair);
    const P = run.players[0];
    return {
      seed: pair.seed, mode: 'pvp', round: run.round,
      left: [heroSpec(P, 'left', { player: true })],
      right: [heroSpec(opp, 'right')],
    };
  }

  // 试演只看当轮解锁的技能，不要求共享池还有余量。独立随机数不推进夜市或对阵。
  function rehearsalOptions() {
    const setup = run?.lastRound?.replay?.setup;
    if (!setup || run.phase !== 'summary' || C.legacy) return null;
    const hero = setup.left[0], cards = hero.loadout.cards;
    const choices = {};
    const pool = D.CARDS.filter(c=>isOpenedArch(c.arch) && inRotation(c) && c.unlock<=setup.round && !cards[c.id]);
    const rand = E.makeRng(setup.seed ^ 0x59ca7d);
    for (const id of Object.keys(cards)) {
      if (cards[id] > D.MAX_STAR) continue;
      const same = pool.filter(c=>c.grade===D.CARD_BY_ID[id].grade);
      if (!same.length) continue;
      const picks = [];
      // 尽量给一个补主副修的机会，另外两张可跨系。
      const preferred = same.filter(c=>c.arch===hero.mainArch || c.arch===hero.secondArch);
      if (preferred.length) picks.push(preferred[Math.floor(rand()*preferred.length)].id);
      const rest = same.filter(c=>!picks.includes(c.id));
      while (rest.length && picks.length<3) {
        picks.push(rest.splice(Math.floor(rand()*rest.length),1)[0].id);
      }
      choices[id] = picks;
    }
    return {setup, choices};
  }
  function rehearsalSetup(outId, inId) {
    const options = rehearsalOptions();
    if (!options || !Object.hasOwn(options.choices,outId) || !options.choices[outId].includes(inId)) return null;
    const {setup} = options, hero = setup.left[0];
    const cards = Object.fromEntries(Object.entries(hero.loadout.cards).map(([id,n])=>[id===outId?inId:id,n]));
    return {...setup, left:[{...hero, loadout:{...hero.loadout, cards}}]};
  }

  /* ---------------- 查询辅助（给 UI 用） ---------------- */
  function nextInterest() { return run ? E.interestFor(run.players[0].gold, loadoutOf(run.players[0])) : 0; }
  function currentMeta() { return run ? E.computeMeta(loadoutOf(run.players[0])) : E.computeMeta({ cards: {}, treasures: [], heroId: 'chatgpt' }); }
  function standings() {
    if (!run) return [];
    return sortPlayers().map((p, i) => ({ rank: i + 1, player: p }));
  }
  function playerRanking() {
    if (!run) return [];
    const ids = run.ranking || sortPlayers().map((p) => p.id);
    return ids.map((id, i) => ({ rank: i + 1, player: run.players[id] }));
  }
  function init() { hasStorage(); loadMeta(); loadRun(); return { meta, run }; }

  G.GAME = {
    LAMP, onStall, fateCheck, beginFate, toggleFate, claimFate, fatePending,
    drawOdds, wishCheck, wish, trialWave, trialHint, hpLabel, setBossFocus,
    init, newRun, loadMeta, saveMeta, loadRun, saveRun, clearRun,
    get run() { return run; }, get meta() { return meta; }, get storageBroken() { return storageBroken; }, get legacyRun() { return legacyRun; },
    loadoutOf, heroSpec, heroName, loadoutForPlayer: () => loadoutOf(run.players[0]),
    isPveRound, beatsOf, counterOf, poolArchLeft, poolArchCap, poolSummary, mainArchCounts, rivalsOf, rivalCrowdFor, poolLeft,
    draftPick, pickStartingSecond, finishDraft,
    activeCards, finaleOf, secondRivals, comboOf, canSwitchSecondArch, switchSecondArch, secondOptions, preferredSecond,
    attemptDraw, pickOffer, canDraw, drawCostNow, drawBudget, nextInterest, currentMeta, freeDrawsAvailable,
    shopItemPrice, canBuyShopItem, canRefreshShop, refreshShop, buyShopItem,
    sellCard, previewSellCard, canLockShop, lockShop, canSwitchMainArch, switchMainArch, aiReserve,
    canPromoteCard, promoteCard,
    finishPve, pickTreasure, enterPairing, startPvpBattle, resolveRound, advanceRound, showResult,
    battleStatsFor, continueTournamentStep, finishTournament,
    getPveBattle, getPvpBattle, rehearsalOptions, rehearsalSetup, playerPair, opponentOf, standings, playerRanking, sortPlayers,
    tierFor, isOpenedArch, cardPool, generateOffers, generateTreasureChoices,
  };
})(window);
