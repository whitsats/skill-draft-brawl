/* 选技大乱斗 · 战斗与构筑引擎
 * 不依赖 DOM，可在浏览器或 Node 中运行。所有随机数由种子驱动。
 */
(function (G) {
  'use strict';
  const D = G.DATA;
  const { HERO_BY_ID, CARD_BY_ID, TREASURE_BY_ID, SYNERGIES, CONFIG, MAX_STAR } = D;

  /* ---------------- 随机数 ---------------- */
  function makeRng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randSeed() {
    return ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 战斗节奏：英雄与 PvE 小怪的生命同步放大，让一场自动战斗大约持续 8–15 秒
  const HP_SCALE = 1.75;
  // 统一战斗逻辑步长：正常播放、倍速、跳过、界面备用、AI 与离线模拟共用 1/60 秒
  const STEP_DT = 1 / 60;
  const round1 = (v) => Math.round(v * 10) / 10;
  // 克制机制与节奏参数（与规则页共用 CONFIG.mech）
  const MECH = Object.assign({
    counterUp: 1.08, counterDown: 0.94, critArmorPen: 0.25, ultShieldMult: 2,
    healCutPct: 0.35, healCutDur: 3, burnSplashPct: 0.5, startEnergy: 42,
    shieldCapMult: 0.85, suddenAt: 20, suddenRamp: 0.10,
    decayAt: 20, decayPerSec: 0.05, decayMax: 0.5, sellRefundPct: 0.5, freeSwitchRound: 5,
  }, CONFIG.mech || {});
  function blankBreakdown() { return { basic: 0, ult: 0, dot: 0, summon: 0, thorns: 0 }; }
  function reconcileBreakdown(bd, totalInt) {
    const keys = ['basic', 'ult', 'dot', 'summon', 'thorns'];
    const rawSum = keys.reduce((s, k) => s + Math.max(0, bd[k] || 0), 0);
    if (totalInt <= 0 || rawSum <= 0) return blankBreakdown();
    const scaled = keys.map((k) => {
      const val = Math.max(0, bd[k] || 0) * (totalInt / rawSum);
      const fl = Math.floor(val);
      return { k, fl, rem: val - fl };
    });
    const remSum = totalInt - scaled.reduce((s, x) => s + x.fl, 0);
    const byRem = scaled.slice().sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < remSum; i++) byRem[i % byRem.length].fl++;
    const out = {};
    scaled.forEach((x) => { out[x.k] = x.fl; });
    return out;
  }

  const EMPTY_MODS = {};
  Object.keys(D.MOD_DEFS).forEach((k) => { EMPTY_MODS[k] = 0; });
  const PERIODIC_KEYS = new Set([
    'extraEvery', 'extraCount', 'extraPct', 'extraPctSet', 'sonicExtra',
    'healOnAttackEvery', 'healOnAttackPct',
    'shieldOnAttackEvery', 'shieldOnAttackPct',
    'counterEvery', 'counterPct', 'counterPctSet',
    'summonEvery', 'critShieldEvery', 'critShieldPct',
  ]);
  function blankMods() { return Object.assign({}, EMPTY_MODS); }
  function initPeriodicLists(obj) {
    obj.extraTriggers = [];
    obj.healOnAttackTriggers = [];
    obj.shieldOnAttackTriggers = [];
    obj.counterTriggers = [];
    obj.summonTriggers = [];
    obj.critShieldTriggers = [];
    return obj;
  }
  function addFx(total, fx) {
    if (!fx) return total;
    for (const k of Object.keys(fx)) {
      if (typeof fx[k] === 'number') total[k] = (total[k] || 0) + fx[k];
    }
    return total;
  }
  /** 按来源合入属性与周期触发器：避免「每第 N 次触发」互相相加，且把「提升至」限定在对应来源 */
  function addSourceFx(total, fx, meta) {
    if (!fx) return total;
    meta = meta || {};
    for (const k of Object.keys(fx)) {
      if (typeof fx[k] === 'number' && !PERIODIC_KEYS.has(k)) {
        total[k] = (total[k] || 0) + fx[k];
      }
    }
    if (fx.extraEvery > 0) {
      total.extraTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.extraEvery),
        count: Math.max(1, Math.round(fx.extraCount || 1)),
        pct: fx.extraPct || 0,
        label: meta.label || (fx.extraEvery === 1 ? '星弹' : '连击'),
        noThorns: !!(meta.noThorns || fx.sonicExtra),
        noCounter: !!(meta.noCounter || fx.sonicExtra),
      });
    }
    if (fx.extraPctSet > 0 && meta.upgradeTarget) {
      for (const trig of total.extraTriggers) {
        if (trig.source === meta.upgradeTarget) trig.pct = Math.max(trig.pct, fx.extraPctSet);
      }
    }
    if (fx.healOnAttackEvery > 0 && fx.healOnAttackPct > 0) {
      total.healOnAttackTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.healOnAttackEvery),
        pct: fx.healOnAttackPct,
      });
    }
    if (fx.shieldOnAttackEvery > 0 && fx.shieldOnAttackPct > 0) {
      total.shieldOnAttackTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.shieldOnAttackEvery),
        pct: fx.shieldOnAttackPct,
      });
    }
    if (fx.counterEvery > 0 && fx.counterPct > 0) {
      total.counterTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.counterEvery),
        pct: fx.counterPct,
      });
    }
    if (fx.counterPctSet > 0 && meta.upgradeTarget) {
      for (const trig of total.counterTriggers) {
        if (trig.source === meta.upgradeTarget) trig.pct = Math.max(trig.pct, fx.counterPctSet);
      }
    }
    if (fx.summonEvery > 0) {
      total.summonTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.summonEvery),
        count: 1,
      });
    }
    if (fx.critShieldEvery > 0 && fx.critShieldPct > 0) {
      total.critShieldTriggers.push({
        source: meta.source || 'unknown',
        every: Math.round(fx.critShieldEvery),
        pct: fx.critShieldPct,
      });
    }
    return total;
  }

  function talentMeta(heroId) {
    switch (heroId) {
      case 'chatgpt': return { source: 'talent', label: '冰晶' };
      case 'deepseek': return { source: 'talent', label: '连击' };
      case 'gemini': return { source: 'talent', label: '星弹' };
      case 'minimax': return { source: 'talent', label: '声波', noThorns: true, noCounter: true };
      default: return { source: 'talent' };
    }
  }

  /* 英雄天赋中写进属性的部分（其余在引擎里按 heroId 执行） */
  function talentMods(heroId) {
    switch (heroId) {
      case 'chatgpt': return { extraEvery: 4, extraCount: 2, extraPct: CONFIG.legacy ? 0.38 : 0.55, talentFreezeEvery: 4, talentFreezeDur: 0.8 };
      case 'deepseek': return { extraEvery: 3, extraCount: 1, extraPct: 0.60, ultHealPct: 0.10 };
      case 'gemini': return { extraEvery: 3, extraCount: 1, extraPct: 0.46, mirrorHastePct: 0.22 };
      case 'claude': return { startShieldPct: 0.08, shieldArmorPct: 0.06 };
      case 'qwen': return { summonOnStart: 1, summonCap: 1, summonDmgPct: CONFIG.legacy ? 0.25 : 0.10 };
      case 'grok': return { markDmgPct: 0.50, talentMarkEvery: 3 };
      case 'minimax': return { extraEvery: 3, extraCount: 2, extraPct: 0.42, critEnergy: 10, sonicExtra: 1 };
      case 'kimi': return { healOnAttackEvery: 3, healOnAttackPct: 0.35, regenPct: 0.008, healOnUltPct: 0.18, shieldOnUltPct: 0.10 };
      default: return {};
    }
  }

  /* ---------------- 流派羁绊 ---------------- */
  function archCounts(loadout) {
    const counts = {};
    for (const id of Object.keys(loadout.cards || {})) {
      const c = CARD_BY_ID[id];
      if (!c || c.arch === 'neutral') continue;
      counts[c.arch] = (counts[c.arch] || 0) + 1;
    }
    return counts;
  }
  // 流派溢出：满阶（8 张不同技能 + 本系至少 overflowThreeStars 张 3★）那一刻从 overflowStart 层起
  // 满阶后把本系 3★ 牌「升档」（3★→4★→5★，每次消耗 1 张同系牌 + 金币），每升一档 +1 层，最多 overflowCap 层
  // 溢出只在满阶后生效：没满阶时 ov 恒为 0，不会出现「没满阶却有溢出层」
  const OVERFLOW_CAP = CONFIG.overflowCap || 5;
  const OVERFLOW_NEED = CONFIG.overflowNeed || 8;
  const OVERFLOW_STARS = CONFIG.overflowThreeStars || 5;
  const OVERFLOW_START = CONFIG.overflowStart != null ? CONFIG.overflowStart : 1;
  const OVERFLOW_STAR_MAX = CONFIG.overflowMaxStar || 5;
  const OVERFLOW_UPGRADE_COST = CONFIG.overflowUpgradeCost || 4;
  function overflowFor(loadout, arch) {
    const base = { tier: 0, count: 0, maxed: false, need: OVERFLOW_NEED, starNeed: OVERFLOW_STARS, ov: 0, cap: OVERFLOW_CAP, threeStars: 0, upgrades: 0, start: OVERFLOW_START, starMax: OVERFLOW_STAR_MAX, upgradeCost: OVERFLOW_UPGRADE_COST, detail: '' };
    const sg = SYNERGIES[arch];
    if (!sg) return base;
    const cards = (loadout && loadout.cards) || {};
    let count = 0, threeStars = 0, upgrades = 0;
    for (const id of Object.keys(cards)) {
      const c = CARD_BY_ID[id];
      if (!c || c.arch !== arch) continue;
      const star = cards[id] || 0;
      count++;
      if (star >= MAX_STAR) threeStars++;
      if (star > MAX_STAR) upgrades += Math.min(star, OVERFLOW_STAR_MAX) - MAX_STAR;
    }
    let tier = 0;
    sg.steps.forEach((s, i) => { if (count >= s.need) tier = i + 1; });
    const need = sg.steps[sg.steps.length - 1].need;
    const maxed = tier >= sg.steps.length && threeStars >= OVERFLOW_STARS;
    let ov = 0, detail = '';
    if (maxed) {
      ov = Math.min(OVERFLOW_CAP, OVERFLOW_START + upgrades);
      detail = upgrades > 0 ? ('升档 ' + upgrades + ' 次 +' + upgrades) : ('满阶起步 ' + OVERFLOW_START + ' 层');
    }
    return { tier, count, maxed, need, starNeed: OVERFLOW_STARS, ov, cap: OVERFLOW_CAP, threeStars, upgrades, start: OVERFLOW_START, starMax: OVERFLOW_STAR_MAX, upgradeCost: OVERFLOW_UPGRADE_COST, detail };
  }
  function getSynergies(loadout) {
    const counts = archCounts(loadout);
    return D.ARCH_IDS.map((id) => {
      const count = counts[id] || 0;
      const steps = SYNERGIES[id].steps;
      let tier = 0;
      steps.forEach((s, i) => { if (count >= s.need) tier = i + 1; });
      const next = steps.find((s) => count < s.need) || null;
      const ovf = overflowFor(loadout, id);
      return { id, arch: D.ARCHS[id], count, tier, steps, next, maxed: ovf.maxed, ov: ovf.ov, ovCap: ovf.cap, awaken: ovf.maxed ? (SYNERGIES[id].awaken || null) : null, overflow: ovf.maxed ? (SYNERGIES[id].overflow || null) : null };
    });
  }
  // 把指定流派当前生效的「满阶质变 + 溢出层 × 每层加成」加进 total
  function addArchBonus(total, loadout, arch, n, useSourceFx) {
    const sg = SYNERGIES[arch];
    if (!sg) return;
    // 质变与溢出共用满阶判定（8 张 + 本系至少 5 张 3★），不会出现没满阶就吃到质变/溢出的情况
    const ovf = overflowFor(loadout, arch);
    if (!ovf.maxed) return;
    const apply = useSourceFx ? addSourceFx : addFx;
    if (sg.awaken) apply(total, sg.awaken.fx, { source: 'awaken_' + arch });
    if (ovf.ov > 0 && sg.overflow) for (let k = 0; k < ovf.ov; k++) {
      const fx = sg.overflow.fx;
      const scaled = k && !CONFIG.legacy ? Object.fromEntries(Object.entries(fx).map(([key,v])=>[key,v*.6])) : fx;
      apply(total, scaled, { source:'overflow_'+arch+'_'+k });
    }
  }

  /* ---------------- 属性合成 ---------------- */
  function computeStats(loadout, opts) {
    opts = opts || {};
    const hero = HERO_BY_ID[loadout.heroId] || D.HEROES[0];
    const gold = Math.max(0, Math.floor(opts.gold || 0));
    const total = initPeriodicLists(blankMods());
    addSourceFx(total, talentMods(hero.id), talentMeta(hero.id));

    for (const id of Object.keys(loadout.cards || {})) {
      const c = CARD_BY_ID[id];
      if (!c) continue;
      const rank = loadout.cards[id] || 1;
      const star = rank > MAX_STAR && !overflowFor(loadout,c.arch).maxed ? MAX_STAR : rank;
      addSourceFx(total, c.fx(star), { source: 'card:' + id, label: '连击' });
    }
    for (const id of (loadout.treasures || [])) {
      const tr = TREASURE_BY_ID[id];
      if (tr) addSourceFx(total, tr.fx, { source: 'treasure:' + id, label: '连击' });
    }
    const counts = archCounts(loadout);
    for (const arch of D.ARCH_IDS) {
      const n = counts[arch] || 0;
      for (const step of SYNERGIES[arch].steps) {
        if (n >= step.need) addSourceFx(total, step.fx, { source: 'syn_' + arch, upgradeTarget: 'syn_' + arch, label: '连击' });
      }
      addArchBonus(total, loadout, arch, n, true);
    }

    const hasSummon = hero.id === 'qwen' || total.summonOnStart > 0 || total.summonOnUlt > 0 || total.summonTriggers.length > 0;
    const st = Object.assign({}, total);
    st.heroId = hero.id;
    st.gold = gold;
    const base=CONFIG.legacy && hero.previousBase || hero.base;
    st.maxHp = Math.round(base.hp * (1 + (total.hpPct || 0)) * HP_SCALE);
    st.atk = round1(base.atk * (1 + (total.atkPct || 0) + (total.atkPer10GoldPct || 0) * Math.floor(gold / 10)));
    st.interval = clamp(base.interval / (1 + (total.hastePct || 0)), 0.30, 6);
    st.critRate = clamp(base.crit + (total.critRate || 0), 0, 0.85);
    st.critDmg = base.critDmg + (total.critDmg || 0);
    // 反伤和护盾转伤高额叠加后保留成长，避免完全靠挨打反杀。
    if(!CONFIG.legacy){
      if(st.thornsPct>.30)st.thornsPct=.30+(st.thornsPct-.30)*.4;
      if(st.shieldDamagePct>.20)st.shieldDamagePct=.20+(st.shieldDamagePct-.20)*.5;
    }
    st.armorPct = clamp(total.armorPct || 0, 0, 0.65);
    st.dodgePct = clamp(total.dodgePct || 0, 0, 0.27);
    st.freezeChance = clamp(total.freezeChance || 0, 0, 0.52);
    // 派生默认值
    if(!CONFIG.legacy){
      if(st.poisonDps && !st.poisonStacks)st.poisonStacks=1;
      if(st.burnDps && !st.burnStacks)st.burnStacks=1;
    }
    st.poisonDur = 5 + (total.poisonDur || 0);
    st.burnDur = 3 + (total.burnDur || 0);
    st.freezeDur = 1.4 + (total.freezeDur || 0);
    st.summonAtkPct = total.summonAtkPct > 0 ? total.summonAtkPct : (hero.id === 'qwen' ? 0.60 : 0.48);
    st.summonHpPct = total.summonHpPct > 0 ? total.summonHpPct : (hero.id === 'qwen' ? 0.30 : 0.22);
    st.summonBaseDur = 8;
    st.summonDur = total.summonDur || 0;
    st.summonCap = Math.max(1, 3 + (total.summonCap || 0));
    st.hasSummon = hasSummon;
    return st;
  }

  /* 局外流程加成（金币、抽卡、宝物选项、乱斗血量等） */
  function computeMeta(loadout) {
    const meta = blankMods();
    for (const id of Object.keys(loadout.cards || {})) {
      const c = CARD_BY_ID[id];
      if (c) addFx(meta, c.fx(clamp(loadout.cards[id] || 1, 1, MAX_STAR)));
    }
    for (const id of (loadout.treasures || [])) {
      const tr = TREASURE_BY_ID[id];
      if (tr) addFx(meta, tr.fx);
    }
    const counts = archCounts(loadout);
    for (const arch of D.ARCH_IDS) {
      const n = counts[arch] || 0;
      for (const step of SYNERGIES[arch].steps) if (n >= step.need) addFx(meta, step.fx);
      addArchBonus(meta, loadout, arch, n);
    }
    return {
      goldFlat: Math.round(meta.metaGoldFlat || 0),
      interestCap: Math.round(meta.metaInterestCap || 0),
      drawCost: Math.round(meta.metaDrawCost || 0),
      freeDraws: Math.round(meta.metaFreeDraws || 0),
      extraOffer: Math.round(meta.metaExtraOffer || 0),
      extraTreasure: Math.round(meta.metaExtraTreasure || 0),
      lobbyHp: Math.round(meta.metaLobbyHp || 0),
      lossReduce: Math.round(meta.metaLossReduce || 0),
      pveGoldFlat: Math.round(meta.metaPveGoldFlat || 0),
      pveGoldPct: meta.metaPveGoldPct || 0,
      goldenFirst: Math.round(meta.metaGoldenFirst || 0),
    };
  }

  /* 抽卡费用（每轮第 1 次可能免费/减费） */
  function drawCost(loadout, drawsUsed) {
    const meta = computeMeta(loadout);
    let cost = Math.max(0, CONFIG.drawCost - meta.drawCost);
    if (drawsUsed === 0) cost = Math.max(0, cost - meta.goldenFirst);
    return cost;
  }
  function lossDamage(round, loadout) {
    const base = CONFIG.lossDamage[clamp(round, 1, CONFIG.maxRounds)] || 6;
    return Math.max(1, base - computeMeta(loadout).lossReduce);
  }
  function pveGold(round, loadout) {
    const meta = computeMeta(loadout);
    return Math.round((CONFIG.pveBaseGold + round + meta.pveGoldFlat) * (1 + meta.pveGoldPct));
  }
  function interestFor(gold, loadout) {
    const meta = computeMeta(loadout);
    return Math.min(CONFIG.interestCap + meta.interestCap, Math.floor(Math.max(0, gold) / CONFIG.interestStep));
  }

  /* ---------------- PvE 小怪波次 ---------------- */
  function makeMobWave(round) {
    const wave = D.PVE_WAVES[clamp(round, 1, CONFIG.maxRounds) - 1] || D.PVE_WAVES[0];
    const rr = round - 1;
    // 难度曲线（14 轮制）：血量线性 + 轻二次；小怪 DPS 在 6 轮后加速抬头，最终试炼（12 轮）才真正吃构筑
    const hpMult = 1 + 0.018 * rr * rr;
    const dpsMult = 1 + 0.06 * rr + 0.022 * rr * rr;
    const totalHp = (380 + 320 * rr + 12 * rr * rr) * HP_SCALE * hpMult;
    const totalDps = (17 + 7.0 * rr + 0.26 * rr * rr) * dpsMult;
    const n = wave.length;
    return wave.map((id, i) => {
      const def = D.MOB_BY_ID[id];
      const w = i === n - 1 && n >= 4 ? 1.12 : (i % 3 === 0 ? 0.94 : 1.04);
      return {
        kind: 'mob', mobId: id, name: def.name, art: def.art, atkStyle: def.atkStyle || null, slot: i,
        hp: Math.round(totalHp / n * w),
        atk: round1(totalDps / n * def.base.interval * w),
        interval: def.base.interval,
        mods: Object.assign({}, def.mods),
        deathBurstPct: def.deathBurstPct || 0,
        hint: def.hint || '',
        taunt: def.taunt,
      };
    });
  }

  /* ---------------- 战斗单位 ---------------- */
  function makeHeroSpec(side, loadout, info) {
    info = info || {};
    const hero = HERO_BY_ID[loadout.heroId] || D.HEROES[0];
    return {
      kind: 'hero', heroId: hero.id, name: hero.name, nick: hero.nick, slot: 0,
      side, loadout, gold: info.gold || 0, ownerName: info.ownerName || '', player: !!info.player,
      label: info.label || hero.name, mainArch: info.mainArch || null, secondArch: info.secondArch || null,
    };
  }

  function comboFor(loadout, main, second, round) {
    if (!D.ARCH_IDS.includes(main) || !D.ARCH_IDS.includes(second) || main === second) return null;
    const counts = archCounts(loadout), cfg = D.COMBO;
    const m = counts[main] || 0, s = counts[second] || 0;
    const ready = round >= cfg.round && m >= cfg.mainNeed && s >= cfg.secondNeed;
    return { main, second, m, s, ready };
  }

  // 只记录判定依据，不依赖播放事件。静默模拟、跳过与播放使用同一份战报。
  function comboReport(c, foe) {
    if (!c) return null;
    let reason = null;
    if (c.at == null) {
      if (c.progress >= D.COMBO[c.main].at) reason = 'foeDown';
      else if (c.main === 'hunt') {
        if (c.fellOnHit) reason = 'selfDown';
        else if (c.lethalHit) reason = 'foeDown';
        else reason = foe?.halfSource || 'aboveHalf';
      }
    }
    return { main: c.main, second: c.second, at: c.at == null ? null : Math.round(c.at * 10) / 10,
      progress: Math.floor(c.progress * 10) / 10, amount: Math.round(c.amount * 100) / 100,
      pending: !!c.pending, energy:c.energy || 0, absorbed: Math.round(c.absorbed), extended: !!c.extended,
      reason, ticks: c.ticks || 0 };
  }

  const HALF_SOURCES = { poison:'中毒', burn:'灼烧', summon:'召唤物', thorns:'反伤', counter:'反击',
    thunder:'落雷', burst:'反震', critExtra:'暴击附伤' };
  const PENDING_REASONS = { freeze:'敌方没再普攻', dodge:'没再受到直接攻击', counter:'未等到可反击的普攻' };

  function comboSummary(c) {
    if (!c) return '';
    const value = Math.round(c.amount);
    if (c.at == null) {
      const def = D.COMBO[c.main];
      const miss = '未发动 · ';
      if (c.reason === 'foeDown' || c.progress >= def.at) return miss + '判定时对手已倒下';
      if (c.main === 'hunt') {
        if (c.reason === 'selfDown') return miss + '压至半血时自身先倒下';
        if (c.reason === 'aboveHalf') return miss + '未将对手压至半血';
        if (HALF_SOURCES[c.reason]) return miss + HALF_SOURCES[c.reason] + '压至半血后，本体未在半血内命中';
        return miss + '本体命中后未满足半血与存活条件';
      }
      if (c.main === 'econ' && c.progress < 0) return miss + '开战未满 10 金';
      return miss + def.event + ' ' + c.progress + '/' + def.at + ({heal:'%', econ:' 秒', poison:' 层', burn:' 层'}[c.main] || ' 次');
    }
    const when = c.at.toFixed(1) + ' 秒发动 · ';
    if (c.pending) return when + (PENDING_REASONS[c.second] || '没再命中普攻');
    if (c.ticks === 0 && ['heal','burn','poison'].includes(c.second)) return when + '未等到首次生效';
    if (c.amount === 0 && c.ticks != null && ['time','heal','food'].includes(c.second)) {
      return when + '满血，无有效治疗' + (c.energy ? ' · 充能 +' + c.energy : '');
    }
    if (c.second === 'ult' && c.amount === 0) return when + '能量已满';
    if (c.second === 'shield' && c.amount === 0) return when + '护盾已满';
    if (c.second === 'shield' && !c.absorbed) return when + '获盾 ' + value + '，未吸收伤害';
    const result = {
      food:'有效治疗 '+value+' · 充能 +'+(c.energy||0), time:'回溯治疗 '+value,
      shield: '获盾 ' + value + ' · 吸收 ' + c.absorbed, heal: '有效治疗 ' + value,
      crit: '普攻必暴 ' + value + ' 次', ult: '充能 +' + value,
      freeze: '普攻推迟 ' + c.amount + ' 秒', dodge: '减免 ' + value,
      summon: (c.extended ? '续时' : '灵蝶') + '伤害 ' + value
    };
    return when + (result[c.second] || '追加伤害 ' + value);
  }

  class Battle {
    constructor(setup) {
      this.setup = setup;
      this.seed = setup.seed >>> 0;
      this.rand = makeRng(this.seed);
      this.mode = setup.mode || 'pvp';
      this.round = setup.round || 1;
      this.time = 0;
      this.finished = false;
      this.winner = null;
      this.units = [];
      this._uid = 0;
      this.damage = { left: 0, right: 0 };
      this.damageByCat = { left: blankBreakdown(), right: blankBreakdown() };
      this.healing = { left: 0, right: 0 };
      this.shielding = { left: 0, right: 0 };
      this.sudden = false;
      this.timedOut = false;
      this.result = null;
      this._depth = 0;
      this._buildSide('left', setup.left || []);
      this._buildSide('right', setup.right || []);
      this._startBattle();
      if (setup.trial && this.mode === 'pve') this.trial = G.TRIALS.attach(G.ENGINE,this,setup);
    }

    _nextId(prefix) { return prefix + (++this._uid); }

    _buildSide(side, specs) {
      specs.forEach((spec, i) => {
        const u = this._makeUnit(side, spec, i);
        this.units.push(u);
      });
    }

    _makeUnit(side, spec, index) {
      let st;
      const u = {
        uid: this._nextId(side === 'left' ? 'l' : 'r'), side, slot: spec.slot != null ? spec.slot : index,
        kind: spec.kind, mobId: spec.mobId || null, heroId: spec.heroId || null, name: spec.name, art: spec.art || spec.heroId || 'lantern', atkStyle: spec.atkStyle || null,
        ownerName: spec.ownerName || '', player: !!spec.player, label: spec.label || spec.name, mainArch: spec.mainArch || null, counterMult: 1,
        loadout: spec.loadout || null, gold: spec.gold || 0,
        hp: 0, maxHp: 1, shield: 0, energy: 0, alive: true,
        nextAttackAt: 0.34 + this.rand() * 0.42,
        nextRegenAt: 2.0 + this.rand() * 0.25,
        nextDotAt: 1.0 + this.rand() * 0.12,
        attackCount: 0, critCount: 0, hitsTaken: 0, rampStacks: 0, lastTargetUid: null,
        poison: null, burn: null, frozenUntil: 0, freezeImmuneUntil: 0,
        antiHealUntil: 0, antiHealPct: 0,
        markUntil: 0, markedBy: null, pendingStrike: null, reviveLeft: 0,
        summonType: null, ownerUid: null, expiresAt: 0, deathAt: 0,
        stats: null, critHealAcc: 0,
      };
      if (spec.kind === 'hero') {
        st = computeStats(spec.loadout, { gold: spec.gold || 0 });
        if (st.mealHeal || st.mealHit || st.mealShield || st.mealEnergy) u.nextMeal = 1.5;
        if (st.rewind) u.nextRewind = 4;
        const pair = !CONFIG.legacy && this.mode === 'pvp' && this.round >= D.COMBO.round
          ? comboFor(spec.loadout, spec.mainArch, spec.secondArch, this.round) : null;
        if (pair && pair.ready) u.combo = {
          main:pair.main, second:pair.second, progress:pair.main === 'econ' && u.gold < 10 ? -1 : 0,
          at:null, amount:0, absorbed:0, pending:false
        };
        u.heroId = spec.heroId;
        u.art = spec.heroId;
        u.name = spec.name;
        u.energy = clamp(MECH.startEnergy + (st.startEnergy || 0), 0, 100);
        u.reviveLeft = st.revivePct > 0 ? 1 : 0;
      } else {
        st = initPeriodicLists(blankMods());
        addSourceFx(st, spec.mods || {}, { source: 'mob:' + (spec.mobId || 'mob'), label: '连击' });
        st.maxHp = Math.round(spec.hp);
        st.atk = round1(spec.atk);
        st.interval = spec.interval;
        st.critRate = 0; st.critDmg = 1.5; st.critExtraPct = 0; st.critEnergy = 0; st.critHealPct = 0;
        st.lifestealPct = 0; st.healPct = 0; st.shieldPct = 0; st.energyPct = 0;
        st.poisonDur = 5; st.burnDur = 3; st.freezeDur = 1.4; st.freezeChance = 0;
        st.atkPer10GoldPct = 0;
        u.deathBurstPct = spec.deathBurstPct || 0;
        u.taunt = spec.taunt || '';
      }
      u.stats = st;
      u.maxHp = st.maxHp;
      u.hp = st.maxHp;
      return u;
    }

    _startBattle() {
      const ev = [];
      // 流派克制：主修克制对方主修的一方伤害 +8%；被克的一方伤害 -6%
      const sideMain = (side) => { const h = this.units.find((x) => x.side === side && x.kind === 'hero'); return h && h.mainArch ? h.mainArch : null; };
      const lMain = sideMain('left'), rMain = sideMain('right');
      if (lMain && rMain && lMain !== rMain) {
        const lb = (D.ARCHS[lMain].beats || []), rb = (D.ARCHS[rMain].beats || []);
        // 克制倍率给该侧全体（英雄 + 召唤物/镜像都吃），召唤物彼此独立出战也能享受克制
        for (const u of this.units) {
          if (u.side === 'left' && lb.indexOf(rMain) >= 0) u.counterMult = MECH.counterUp;
          else if (u.side === 'right' && rb.indexOf(lMain) >= 0) u.counterMult = MECH.counterUp;
          else if (u.side === 'left' && rb.indexOf(lMain) >= 0) u.counterMult = MECH.counterDown;
          else if (u.side === 'right' && lb.indexOf(rMain) >= 0) u.counterMult = MECH.counterDown;
        }
      }
      // 开场护盾、灵蝶
      for (const u of this.units) {
        if (u.stats.startShieldPct > 0) {
          const amount = u.maxHp * u.stats.startShieldPct;
          u.shield = Math.min(u.maxHp * MECH.shieldCapMult, amount * (1 + (u.stats.shieldPct || 0)));
          this.shielding[u.side] += u.shield;
        }
      }
      for (const u of this.units) {
        if (u.kind !== 'hero') continue;
        const n = Math.round(u.stats.summonOnStart || 0);
        for (let i = 0; i < n; i++) {
          const bf = this.spawnSummon(u,'butterfly',ev,true);
          if (bf && i === 0 && u.stats.firstButterfly) bf.expiresAt += u.stats.firstButterfly;
        }
      }
    }

    alive(side) {
      return this.units.filter((u) => u.alive && (side == null || u.side === side));
    }
    unit(uid) {
      return this.units.find((u) => u.uid === uid);
    }
    getTime() { return this.time; }

    /* ---------- 召唤 ---------- */
    _ownerButterflies(owner) {
      return this.units.filter((u) => u.alive && u.kind === 'summon' && u.summonType === 'butterfly' && u.ownerUid === owner.uid);
    }
    _findMirror(owner) {
      return this.units.find((u) => u.alive && u.kind === 'summon' && u.summonType === 'mirror' && u.ownerUid === owner.uid) || null;
    }

    spawnSummon(owner, type, ev, silent) {
      if (!owner || !owner.alive) return null;
      if (type === 'mirror') {
        const old = this._findMirror(owner);
        if (old) {
          old.expiresAt = Math.max(old.expiresAt, this.time + 6);
          old.hp = old.maxHp;
          if (!silent && ev) ev.push({ type: 'summon', unit: old.uid, owner: owner.uid, summonType: type, at: this.time });
          return old;
        }
      } else if (this._ownerButterflies(owner).length >= owner.stats.summonCap) {
        return null;
      }
      const st = initPeriodicLists(blankMods());
      const isMirror = type === 'mirror';
      const up = 1 + (owner.stats.ultPowerPct || 0);
      if (isMirror) {
        st.maxHp = Math.round(owner.maxHp * 0.68 * (1 + (owner.stats.ultPowerPct || 0) * 0.25));
        st.atk = round1(owner.stats.atk * 0.72 * up);
        st.interval = 0.78 / (1 + (owner.stats.hastePct || 0) * 0.5);
        st.critRate = clamp(owner.stats.critRate * 0.5, 0, 0.6);
        st.critDmg = owner.stats.critDmg;
        st.dmgPct = owner.stats.dmgPct || 0;
        st.extraTriggers.push({ source: 'mirror', every: 1, count: 1, pct: 0.55, label: '星弹', noThorns: false, noCounter: false });
        st.freezeDur = 1.4; st.poisonDur = 5; st.burnDur = 3;
        st.ownerAtk = owner.stats.atk;
      } else {
        st.maxHp = Math.max(1, Math.round(owner.maxHp * owner.stats.summonHpPct));
        st.atk = round1(owner.stats.atk * owner.stats.summonAtkPct);
        st.interval = 1.18 / (1 + (owner.stats.hastePct || 0) * 0.4);
        st.critRate = clamp(owner.stats.critRate * 0.5, 0, 0.6);
        st.critDmg = owner.stats.critDmg;
        st.dmgPct = (owner.stats.dmgPct || 0) + (owner.stats.summonDmgPct || 0);
        st.freezeDur = 1.4; st.poisonDur = 5; st.burnDur = 3;
        st.ownerAtk = owner.stats.atk;
      }
      st.critExtraPct = 0; st.critEnergy = 0; st.critHealPct = 0;
      st.ultPowerPct = 0; st.energyPct = 0; st.healPct = 0; st.lifestealPct = 0;
      st.executePct = 0; st.ragePct = 0; st.shatterPct = 0; st.markDmgPct = 0;
      st.thornsPct = 0; st.dodgePct = 0; st.armorPct = 0;
      st.basicDmgPct = 0; st.rampPct = 0; st.firstStrikePct = 0; st.shieldDamagePct = 0;
      st.startShieldPct = 0; st.shieldPct = 0; st.shieldArmorPct = 0; st.overhealShieldPct = 0; st.regenPct = 0;
      st.shieldBurstPct = 0; st.shieldOnUltPct = 0;
      st.healOnUltPct = 0; st.revivePct = 0;
      st.poisonStacks = 0; st.poisonDps = 0; st.burnStacks = 0; st.burnDps = 0; st.freezeChance = 0;
      st.summonOnStart = 0; st.summonOnUlt = 0; st.summonDmgPct = 0; st.summonCap = 1;
      st.atkPer10GoldPct = 0; st.dmgPct = st.dmgPct || 0;

      // 灵蝶占 1..4 号位：取最小的空闲位次，避免多只灵蝶重叠
      let idx = 0;
      if (!isMirror) {
        const used = {};
        this._ownerButterflies(owner).forEach((bf) => { used[bf.slot] = true; });
        for (let i = 1; i <= 4; i++) { if (!used[i]) { idx = i - 1; break; } idx = 3; }
      }
      const dur = isMirror ? 8 : (owner.stats.summonBaseDur + (owner.stats.summonDur || 0));
      const u = {
        uid: this._nextId('s'), side: owner.side, slot: 1 + Math.min(3, idx), kind: 'summon',
        summonType: type, ownerUid: owner.uid, heroId: isMirror ? owner.heroId : null,
        name: isMirror ? '镜像' : '灵蝶', art: isMirror ? owner.heroId : 'butterfly', label: isMirror ? '镜像' : '灵蝶',
        ownerName: owner.ownerName, player: owner.player, hp: st.maxHp, maxHp: st.maxHp, shield: 0, energy: 0, alive: true,
        counterMult: owner.counterMult || 1,
        stats: st, aliveSince: this.time, expiresAt: this.time + dur,
        nextAttackAt: this.time + (isMirror ? 0.25 : 0.20 + idx * 0.08),
        nextRegenAt: 99, nextDotAt: 1.0 + this.rand() * 0.1,
        attackCount: 0, critCount: 0, hitsTaken: 0, rampStacks: 0, lastTargetUid: null,
        poison: null, burn: null, frozenUntil: 0, freezeImmuneUntil: 0,
        antiHealUntil: 0, antiHealPct: 0,
        markUntil: 0, markedBy: null, pendingStrike: null, reviveLeft: 0, deathAt: 0, critHealAcc: 0,
        dead: false,
      };
      if (isMirror) {
        // 镜像入场护盾：继承主人 12% 生命上限（随大招效果放大），并同步到护盾统计
        const sh = Math.round(owner.maxHp * 0.12 * up);
        u.shield = Math.min(u.maxHp * MECH.shieldCapMult, sh);
        this.shielding[u.side] += u.shield;
      }
      this.units.push(u);
      if (!silent && ev) ev.push({ type: 'summon', unit: u.uid, owner: owner.uid, summonType: type, at: this.time });
      return u;
    }

    _expireSummon(u, ev) {
      if (!u.alive) return;
      u.alive = false; u.hp = 0; u.shield = 0;
      if (ev) ev.push({ type: 'expire', target: u.uid, summonType: u.summonType, at: this.time });
    }

    /* ---------- 能量与护盾、治疗 ---------- */
    // 合招只从原生战斗事件计数。先锁定触发，再结算，事件数组只用于表现。
    _signal(u, event, ev, value) {
      const c = u && u.combo;
      if (!c || c.main !== event || c.at != null || !u.alive || u.hp <= 0) return;
      const need = D.COMBO[event].at;
      if (event === 'poison' || event === 'burn' || event === 'econ') c.progress = Math.max(c.progress, value);
      else c.progress += value == null ? 1 : value;
      if (c.progress + 1e-8 < need) return;
      const foe = this.units.find(x => x.side !== u.side && x.kind === 'hero' && x.alive && x.hp > 0);
      if (!foe) return;
      c.at = this.time;
      if (ev) ev.push({type:'combo', source:u.uid, target:u.uid, main:c.main, second:c.second, at:this.time});
      switch (c.second) {
        case 'thunder':
          for (const x of this.units.slice()) if (x.side !== u.side && x.alive) {
            this._comboDamage(u,x,u.stats.atk*(x.kind==='hero'?.65:.325),'thunder',ev);
          }
          break;
        case 'hunt':
          this._comboDamage(u,foe,u.stats.atk*(foe.hp<=foe.maxHp*.5?1.1:.55),'hunt',ev);
          break;
        case 'food':
          c.amount = this.healUnit(u,u.maxHp*.03,u,'combo',ev);
          c.energy = Math.min(5,100-u.energy); u.energy += c.energy;
          break;
        case 'time':
          c.amount = this.healUnit(u,Math.min(u.maxHp*.06,(u.maxHp-u.hp)*.12),u,'combo',ev);
          break;
        case 'ult':
          c.amount = Math.min(12, 100 - u.energy);
          u.energy += c.amount;
          break;
        case 'shield':
          c.amount = this.gainShield(u, u.maxHp * 0.05, ev, 'combo');
          break;
        case 'summon': {
          let bf = this.spawnSummon(u, 'butterfly', ev);
          if (bf) { bf.expiresAt = this.time + 4; bf.linkFrom = this.time; }
          else {
            bf = this._ownerButterflies(u).sort((a,b) => a.expiresAt - b.expiresAt)[0];
            if (!bf) break;
            bf.linkFrom = bf.expiresAt;
            bf.expiresAt += 4;
            c.extended = true;
          }
          break;
        }
        case 'freeze':
          foe.delayedBy = c;
          c.pending = true;
          break;
        case 'heal':
          this._scheduleCombo(u, u, 4, u.maxHp * 0.01);
          break;
        case 'burn':
        case 'poison': {
          const fire = c.second === 'burn';
          const amount = u.stats.atk * (fire ? 0.30 : 0.18);
          this._scheduleCombo(u, foe, fire ? 2 : 3, amount);
          if (fire) for (const x of this.units) {
            if (x.side === foe.side && x.alive && x.kind === 'summon') this._scheduleCombo(u, x, 2, amount * MECH.burnSplashPct);
          }
          break;
        }
        default: c.pending = true;
      }
    }

    _scheduleCombo(owner, unit, ticks, amount) {
      // 独立计时，不改已有中毒/灼烧层数、伤害或过期时间。
      const fx = { owner, left: ticks, next: this.time + 1, amount };
      (unit.comboTicks || (unit.comboTicks = [])).push(fx);
      this.hasComboTicks = true;
    }

    _comboDamage(owner, unit, raw, category, ev) {
      if (!unit.alive || unit.hp <= 0) return;
      const dot = category === 'poison' || category === 'burn';
      const hit = this.applyDamage(dot ? null : owner, unit, raw, {
        category, combo:true, trueDamage:dot, noBurst:true, label:'合招',
      }, ev);
      owner.combo.amount += hit.dealt;
      if (unit.hp <= 0) this._handleDeath(unit, owner, ev);
    }

    _tickCombos(ev) {
      let ticking = false;
      for (const u of this.units) {
        if (!u.alive || !u.comboTicks) continue;
        for (const fx of u.comboTicks) {
          if (fx.left <= 0 || !u.alive) continue;
          if (this.time + 1e-8 >= fx.next) {
            const c = fx.owner.combo;
            c.ticks = (c.ticks || 0) + 1;
            fx.left--; fx.next++;
            if (c.second === 'heal') c.amount += this.healUnit(u, fx.amount, u, 'combo', ev);
            else this._comboDamage(fx.owner, u, fx.amount, c.second, ev);
          }
          if (fx.left > 0) ticking = true;
        }
      }
      this.hasComboTicks = ticking;
    }

    _act(u, ev) {
      if (u.kind === 'hero' && u.energy >= 100) {
        this.castUlt(u, ev);
        if (u.alive) u.nextAttackAt = this.time + this._intervalOf(u) * 0.8;
      } else if (u.delayedBy) {
        // 只推迟下一次普攻，不吞掉大招或延长冻结。
        u.delayedBy.pending = false;
        u.delayedBy.amount = 0.35;
        u.delayedBy = null;
        u.nextAttackAt = this.time + 0.35;
      } else {
        this.basicAttack(u, ev);
        if (u.alive) u.nextAttackAt = this.time + this._intervalOf(u);
      }
    }

    _gainEnergy(u, amount) {
      if (!u || u.kind !== 'hero' || !u.alive) return;
      u.energy = clamp(u.energy + amount * (1 + (u.stats.energyPct || 0)), 0, 100);
    }
    _decayMult(t) {
      if (t <= MECH.decayAt) return 1;
      return Math.max(1 - MECH.decayMax, 1 - MECH.decayPerSec * (t - MECH.decayAt));
    }
    gainShield(u, amount, ev, cause) {
      if (!u || !u.alive || amount <= 0) return 0;
      const amt = amount * (1 + (u.stats.shieldPct || 0)) * this._decayMult(this.time);
      const before = u.shield;
      u.shield = Math.min(u.maxHp * MECH.shieldCapMult, before + amt);
      const gained = u.shield - before;
      if (gained > 0.5) {
        this.shielding[u.side] += gained;
        if (ev) ev.push({ type: 'shield', target: u.uid, amount: gained, cause: cause || '', at: this.time });
      }
      return gained;
    }
    healUnit(u, amount, source, cause, ev) {
      if (!u || !u.alive || amount <= 0) return 0;
      let amt = amount * (1 + (u.stats.healPct || 0));
      // 克制机制：暴击/连击附带减疗（数秒）；20 秒后治疗递减，压短回血内战
      if (u.antiHealUntil > this.time) amt *= (1 - (u.antiHealPct || MECH.healCutPct));
      amt *= this._decayMult(this.time);
      const before = u.hp;
      // 治疗只能补足缺失生命。异常的超上限数值也不能产生负治疗和额外溢出盾。
      const after = Math.max(before, Math.min(u.maxHp, before + amt));
      const healed = after - before;
      const over = amt - healed;
      u.hp = after;
      if (healed > 0.5) {
        this.healing[u.side] += healed;
        if (ev) ev.push({ type: 'heal', target: u.uid, amount: healed, source: source ? source.uid : null, cause: cause || '', at: this.time });
      }
      if (over > 0.5 && u.stats.overhealShieldPct > 0) {
        this.gainShield(u, over * u.stats.overhealShieldPct, ev, 'overflow');
      }
      if (healed > 0 && cause !== 'combo') this._signal(u, 'heal', ev, 100 * healed / u.maxHp);
      return healed;
    }

    applyFreeze(target, dur, ev, source, force) {
      if (!target || !target.alive) return false;
      if (target.kind === 'summon') return false; // 召唤克制冰冻：灵蝶/镜像免疫冻结
      const t = this.time;
      // 新赛制的普通冻结不能在冻结期间无限续时。天赋和大招仍可强制命中。
      if(!force && target.frozenUntil<=t && t<target.freezeImmuneUntil)return false;
      if(!CONFIG.legacy && !force && target.frozenUntil>t){
        if(target.freezeExtended || t+dur<=target.frozenUntil)return false;
        target.freezeExtended=true;
        dur=Math.min(dur,target.frozenUntil-t+.65);
      } else if(target.frozenUntil<=t) target.freezeExtended=false;
      target.frozenUntil = Math.max(target.frozenUntil, t + dur);
      target.freezeImmuneUntil = target.frozenUntil + 0.65;
      if (target.kind === 'hero') this._signal(source, 'freeze', ev);
      if (target.nextAttackAt < target.frozenUntil) target.nextAttackAt = target.frozenUntil + 0.02;
      if (ev) ev.push({ type: 'status', status: 'freeze', target: target.uid, source: source ? source.uid : null, dur, at: t });
      return true;
    }
    applyMark(target, dur, source, ev) {
      if (!target || !target.alive) return;
      target.markUntil = Math.max(target.markUntil, this.time + dur);
      target.markedBy = source.uid;
      if (ev) ev.push({ type: 'status', status: 'mark', target: target.uid, source: source.uid, dur, at: this.time });
    }
    applyPoison(attacker, target, stacks, dpsPct, dur, ev) {
      if (!target.alive || stacks <= 0 || dpsPct <= 0) return;
      const t = this.time;
      const dps = attacker.stats.atk * dpsPct;
      const cur = target.poison;
      const first = !cur || cur.until < t || cur.stacks <= 0;
      if (first) target.poison = { stacks: Math.min(6, stacks), dps, until: t + dur };
      else {
        cur.stacks = Math.min(6, cur.stacks + stacks);
        cur.dps = Math.max(cur.dps, dps);
        cur.until = t + dur;
      }
      if (first) this._status(ev, 'poison', target, attacker);
      if (target.kind === 'hero') this._signal(attacker, 'poison', ev, target.poison.stacks);
    }
    applyBurn(attacker, target, stacks, dpsPct, dur, ev) {
      if (!target.alive || stacks <= 0 || dpsPct <= 0) return;
      const t = this.time;
      const dps = attacker.stats.atk * dpsPct;
      const cur = target.burn;
      const first = !cur || cur.until < t || cur.stacks <= 0;
      if (first) target.burn = { stacks: Math.min(4, stacks), dps, until: t + dur };
      else {
        cur.stacks = Math.min(4, cur.stacks + stacks);
        cur.dps = Math.max(cur.dps, dps);
        cur.until = t + dur;
      }
      if (first) this._status(ev, 'burn', target, attacker);
      if (target.kind === 'hero') this._signal(attacker, 'burn', ev, target.burn.stacks);
      // 克制机制：灼烧溅射敌方召唤物（灵蝶/镜像各吃 50% 层数）
      if (target.kind !== 'summon') {
        const splashStacks = Math.max(1, Math.round(stacks * MECH.burnSplashPct));
        for (const su of this.units) {
          if (su.alive && su.kind === 'summon' && su.side === target.side) this.applyBurn(attacker, su, splashStacks, dpsPct, dur, ev);
        }
      }
    }
    _status(ev, status, target, source, extra) {
      if (!ev) return;
      ev.push(Object.assign({ type: 'status', status, target: target.uid, source: source ? source.uid : null, at: this.time }, extra || {}));
    }

    /* ---------- 目标选择 ---------- */
    chooseTarget(attacker, ev) {
      const enemies = this.units.filter((u) => u.alive && u.side !== attacker.side);
      if (!enemies.length) return null;
      const nonSummon = enemies.filter((u) => u.kind !== 'summon');
      const summons = enemies.filter((u) => u.kind === 'summon');
      let target;
      // 只覆盖主动寻敌，保留锁定、随机与群攻技能的目标规则。
      if (this.trial?.focusUntil > this.time && attacker.side === 'left' && this.trial.boss.alive) {
        target = this.trial.boss;
      } else if (!nonSummon.length) {
        target = summons[Math.floor(this.rand() * summons.length)];
      } else if (!summons.length) {
        target = attacker.kind === 'mob' ? nonSummon[Math.floor(this.rand() * nonSummon.length)] : nonSummon.slice().sort((a, b) => a.hp - b.hp)[0];
      } else {
        const preferNon = 0.72;
        if (this.rand() < preferNon) {
          target = attacker.kind === 'mob' ? nonSummon[Math.floor(this.rand() * nonSummon.length)] : nonSummon.slice().sort((a, b) => a.hp - b.hp)[0];
        } else {
          target = summons[Math.floor(this.rand() * summons.length)];
        }
      }
      if (target && attacker.lastTargetUid !== target.uid) {
        attacker.rampStacks = 0;
        attacker.lastTargetUid = target.uid;
      }
      return target;
    }

    _intervalOf(u) {
      if (u.kind === 'hero' && u.heroId === 'gemini') {
        const mirror = this._findMirror(u);
        if (mirror) return u.stats.interval / (1 + (u.stats.mirrorHastePct || 0.15));
      }
      return u.stats.interval;
    }

    /* ---------- 伤害处理 ---------- */
    _conditionalMult(attacker, target, mult, opts) {
      const st = attacker.stats;
      const t = this.time;
      let m = mult * (1 + (st.dmgPct || 0));
      if (opts.category === 'basic' || opts.category === 'extra') m *= 1 + (st.basicDmgPct || 0);
      if (opts.category === 'basic') {
        if (opts.first && st.firstStrikePct) m += st.firstStrikePct;
        if (st.rampPct && attacker.rampStacks) m += st.rampPct * attacker.rampStacks * (1 + (st.dmgPct || 0));
      }
      let extra = 0;
      if (st.huntPct && target.hp <= .5 * target.maxHp) extra += st.huntPct;
      if (st.executePct && target.hp / target.maxHp < 0.35) extra += st.executePct;
      if (st.ragePct) extra += st.ragePct * Math.min(10, Math.floor((1 - attacker.hp / attacker.maxHp) * 10 + 1e-6));
      if (st.shatterPct && target.frozenUntil > t) extra += st.shatterPct;
      if (st.markDmgPct && target.markUntil > t) extra += st.markDmgPct;
      m *= 1 + extra;
      m *= (attacker.counterMult || 1);
      return Math.max(0, m);
    }

    applyDamage(source, target, raw, opts, ev) {
      opts = opts || {};
      if (!target.alive) return { dealt: 0, absorbed: 0, hpDmg: 0, broke: false };
      let amount = Math.max(0, raw);
      const trueDmg = !!opts.trueDamage;
      if (!trueDmg) {
        let armor = target.stats.armorPct || 0;
        if (target.shield > 0) armor += target.stats.shieldArmorPct || 0;
        // 暴击无视部分护甲（真机制）
        if (opts.armorPen) armor *= (1 - opts.armorPen);
        armor = Math.min(0.65, Math.max(0, armor));
        let taken = 1 - armor;
        // 20 秒后决胜时刻：受伤逐步提高，缩短短盾/回血内战
        if (this.time > MECH.suddenAt) taken *= 1 + MECH.suddenRamp * (this.time - MECH.suddenAt);
        amount *= taken;
      }
      if (opts.direct && amount > 0 && target.combo && target.combo.pending && target.combo.second === 'dodge') {
        target.combo.pending = false;
        target.combo.amount = amount * 0.35;
        amount -= target.combo.amount;
      }
      let absorbed = 0, hpDmg = 0, broke = false;
      if (!trueDmg && target.shield > 0) {
        // 大招克护盾：大招对护盾造成 200%（ultShieldMult）破盾伤害
        const shieldMult = (opts.category === 'ult') ? MECH.ultShieldMult : 1;
        absorbed = Math.min(target.shield, amount * shieldMult);
        target.shield -= absorbed;
        const shield = target.combo;
        if (shield && shield.second === 'shield') shield.absorbed = Math.min(shield.amount, shield.absorbed + absorbed);
        amount -= absorbed / shieldMult;
        if (target.shield <= 1e-7) {
          target.shield = 0;
          if (absorbed > 0.01) broke = true;
        }
      }
      if (amount > 0) {
        hpDmg = Math.min(target.hp, amount);
        target.hp = Math.max(0, target.hp - amount);
      }
      if (target.nextRewind && hpDmg > 0) target.rewindLoss = (target.rewindLoss || 0) + hpDmg;
      const dealt = absorbed + hpDmg;
      if (target.kind === 'hero' && hpDmg > 0 && target.hp > 0 && target.hp <= target.maxHp * .5) {
        target.halfSource = source?.kind === 'summon' ? 'summon' : opts.category;
      }
      if (ev) {
        ev.push({
          type: 'damage', target: target.uid, source: source ? source.uid : null, amount: dealt,
          absorbed, hp: hpDmg, crit: !!opts.crit, category: opts.category || 'basic', label: opts.label || '',
          hpAfter: target.hp, shieldAfter: target.shield, lethal: target.hp <= 0 && target.reviveLeft <= 0, at: this.time,
        });
      }
      // 伤害构成与总伤害使用同一归属方（毒烧无 source，不触发反伤/反击/受击充能，但同时计入分类与总伤害）
      let catSide = source ? source.side : ((opts.category === 'poison' || opts.category === 'burn') ? (target.side === 'left' ? 'right' : 'left') : null);
      if (catSide && this.damageByCat && this.damageByCat[catSide]) {
        const cat = opts.category || 'basic';
        let bucket;
        if (source && source.kind === 'summon') bucket = 'summon';
        else if (cat === 'poison' || cat === 'burn') bucket = 'dot';
        else if (cat === 'ult') bucket = 'ult';
        else if (cat === 'thorns' || cat === 'counter' || cat === 'burst') bucket = 'thorns';
        else bucket = 'basic';
        this.damageByCat[catSide][bucket] += dealt;
      }
      if (catSide) this.damage[catSide] += dealt;
      // 受击能量
      if (!opts.combo && broke) this._signal(target, 'shield', ev);
      if (!opts.combo && dealt > 0 && source && target.kind === 'hero' && target.alive && target.side !== source.side) this._gainEnergy(target, 5);
      // 护盾击破反震（不递归触发）
      if (broke && target.alive && target.stats.shieldBurstPct > 0 && !opts.noBurst) {
        const burst = absorbed * target.stats.shieldBurstPct;
        if (burst > 0.5) {
          const enemies = this.units.filter((u) => u.alive && u.side !== target.side);
          this._status(ev, 'burst', target, source, { amount: burst });
          for (const e of enemies) {
            if (!e.alive) continue;
            this._strike(target, e, target.stats.atk ? burst / target.stats.atk : 0, {
              category: 'burst', flatOverride: burst, canCrit: false, canDodge: false, noThorns: true, noCounter: true,
              noBurst: true, lifesteal: false, label: '破盾反震',
            }, ev);
          }
        }
      }
      return { dealt, absorbed, hpDmg, broke };
    }

    _strike(attacker, target, mult, opts, ev) {
      opts = opts || {};
      if (!attacker || !attacker.alive) return null;
      if (!target || !target.alive) target = this.chooseTarget(attacker, ev);
      if (!target || !target.alive) return null;
      const t = this.time;
      const st = attacker.stats;
      const cat = opts.category || 'basic';
      // 闪避
      if (opts.canDodge !== false && target.stats.dodgePct > 0 && this.rand() < target.stats.dodgePct) {
        if (ev) ev.push({ type: 'dodge', target: target.uid, source: attacker.uid, at: t });
        this._signal(target, 'dodge', ev);
        if (target.stats.dodgeHealPct > 0) this.healUnit(target, target.maxHp * target.stats.dodgeHealPct, target, 'dodge', ev);
        if (target.stats.dodgeShieldPct > 0) this.gainShield(target, target.maxHp * target.stats.dodgeShieldPct, ev, 'dodge');
        return { dodged: true, dealt: 0, crit: false };
      }
      // 倍率与暴击
      let m = opts.flatOverride != null ? 0 : this._conditionalMult(attacker, target, mult, opts);
      let raw = opts.flatOverride != null ? opts.flatOverride : attacker.stats.atk * m;
      let crit = false;
      const empower = cat === 'basic' && attacker.combo && attacker.combo.pending ? attacker.combo.second : null;
      const retaliate = cat === 'basic' && target.combo && target.combo.pending && target.combo.second === 'counter';
      if (empower === 'crit') {
        attacker.combo.pending = false;
        attacker.combo.amount = 1;
      }
      if ((opts.canCrit !== false && st.critRate > 0 && this.rand() < st.critRate) || empower === 'crit') {
        crit = true;
        attacker.critCount++;
        raw *= st.critDmg;
        if (st.critEnergy > 0) this._gainEnergy(attacker, st.critEnergy);
      }
      if (cat==='basic' && (attacker.mealReady || attacker.rewindReady)) {
        raw += st.atk * ((attacker.mealReady||0) + (attacker.rewindReady||0));
        attacker.mealReady=attacker.rewindReady=0;
      }
      if (opts.bonusFlat) raw += opts.bonusFlat;
      if (opts.category === 'basic' && st.shieldDamagePct > 0) raw += attacker.shield * st.shieldDamagePct;
      if (opts.category === 'basic' && st.rampPct) attacker.rampStacks = Math.min(10, (attacker.rampStacks || 0) + 1);

      if (ev) ev.push({ type: 'strike', source: attacker.uid, target: target.uid, category: cat, crit, label: opts.label || '', at: t });
      const armorPen = crit ? MECH.critArmorPen : 0; // 暴击无视 25% 护甲
      const res = this.applyDamage(attacker, target, raw, { category: cat, crit, label: opts.label || '', noBurst: opts.noBurst, armorPen, direct:cat !== 'burst' }, ev);
      // 暴击或连击附带减疗（数秒），克回复
      if (res.dealt > 0 && target.alive && (crit || cat === 'extra')) {
        target.antiHealUntil = Math.max(target.antiHealUntil, t + MECH.healCutDur);
        target.antiHealPct = MECH.healCutPct;
      }
      let critBonus = 0;
      if (crit && st.critExtraPct > 0 && target.alive) {
        const extraRaw = target.maxHp * st.critExtraPct;
        critBonus = extraRaw;
        this.applyDamage(attacker, target, extraRaw, { category: 'critExtra', trueDamage: true, noBurst: true }, ev);
      }
      // 吸血 / 暴击回血
      if (opts.lifesteal !== false && res.dealt > 0 && attacker.alive) {
        if (st.lifestealPct > 0) this.healUnit(attacker, res.dealt * st.lifestealPct, attacker, 'lifesteal', ev);
        if (crit && st.critHealPct > 0) this.healUnit(attacker, res.dealt * st.critHealPct, attacker, 'critHeal', ev);
      }
      if (crit && attacker.alive) {
        for (const trig of (st.critShieldTriggers || [])) {
          if (trig.every > 0 && attacker.critCount % trig.every === 0) {
            this.gainShield(attacker, attacker.maxHp * trig.pct, ev, 'critShield');
          }
        }
      }
      // 反伤
      if (target.alive && res.dealt > 0 && target.stats.thornsPct > 0 && opts.noThorns !== true && attacker.alive) {
        const th = res.dealt * target.stats.thornsPct;
        if (th > 0.5) {
          this.applyDamage(target, attacker, th, { category: 'thorns', trueDamage: true, noBurst: true }, ev);
          if (attacker.hp <= 0) this._handleDeath(attacker, target, ev);
        }
      }
      // 受击计数与反击（按来源独立判定）
      if (target.alive && opts.noCounter !== true && (cat === 'basic' || cat === 'extra')) {
        target.hitsTaken++;
        for (const trig of (target.stats.counterTriggers || [])) {
          if (!target.alive || !attacker.alive) break;
          if (trig.every > 0 && target.hitsTaken % trig.every === 0 && trig.pct > 0) {
            this._status(ev, 'counter', target, attacker);
            this._strike(target, attacker, trig.pct, {
              category: 'counter', canCrit: false, canDodge: false, noThorns: true, noCounter: true, lifesteal: false, label: '反击',
            }, ev);
          }
        }
      }
      if (cat === 'basic' && res.dealt > 0) {
        if (attacker.kind === 'hero') {
          this._signal(attacker, 'basic', ev);
          if (crit) this._signal(attacker, 'crit', ev);
        } else if (attacker.summonType === 'butterfly') {
          const owner = this.unit(attacker.ownerUid);
          if (attacker.linkFrom == null) this._signal(owner, 'summon', ev);
          else if (t >= attacker.linkFrom && owner && owner.combo) owner.combo.amount += res.dealt;
        }
        if (attacker.linkFrom == null || t < attacker.linkFrom) this._signal(target, 'counter', ev);
        if (retaliate && target.hp > 0 && attacker.hp > 0 && target.alive && attacker.alive) {
          target.combo.pending = false;
          this._comboDamage(target, attacker, target.stats.atk * 0.75, 'counter', ev);
        }
        if ((empower === 'basic' || empower === 'econ') && attacker.alive && attacker.hp > 0) {
          attacker.combo.pending = false;
          const mult = empower === 'basic' ? 0.60 : 0.20 * Math.min(3, Math.floor(attacker.gold / 10));
          this._comboDamage(attacker, target, attacker.stats.atk * mult, 'extra', ev);
        }
      }
      if (attacker.combo?.main === 'hunt' && attacker.combo.at == null && target.kind === 'hero'
          && res.dealt > 0 && ['basic','extra','ult'].includes(cat)) {
        if (target.hp <= 0) attacker.combo.lethalHit = true;
        else if (target.hp <= target.maxHp * .5 && attacker.hp <= 0) attacker.combo.fellOnHit = true;
      }
      if (attacker.kind==='hero' && attacker.alive && attacker.hp>0 && target.alive && target.hp>0
          && target.hp<=target.maxHp*.5 && res.dealt>0 && ['basic','extra','ult'].includes(cat)) {
        if (target.kind==='hero') this._signal(attacker,'hunt',ev);
        if (st.huntStrike && target.alive && !target.hunted) {
          target.hunted = true;
          this._status(ev,'hunt',target,attacker);
          this._strike(attacker,target,st.huntStrike,{category:'hunt',canCrit:false,canDodge:false,noCounter:true,label:'半血追击'},ev);
        }
      }
      // 死亡处理（主目标；反伤可能已处理攻击方）
      if (target.hp <= 0) this._handleDeath(target, attacker, ev);
      if (attacker.hp <= 0) this._handleDeath(attacker, target, ev);
      return { dodged: false, dealt: res.dealt, crit, critBonus, targetDied: !target.alive };
    }

    _handleDeath(u, source, ev) {
      if (!u || !u.alive) return;
      const t = this.time;
      if (u.reviveLeft > 0) {
        u.reviveLeft--;
        if (u.comboTicks) u.comboTicks = u.comboTicks.filter(fx => fx.owner === u);
        u.hp = clamp(Math.round(u.maxHp * u.stats.revivePct), 1, u.maxHp);
        u.poison = null; u.burn = null; u.frozenUntil = 0; u.freezeImmuneUntil = t + 1.5;
        if (ev) ev.push({ type: 'revive', target: u.uid, hp: u.hp, at: t });
        return;
      }
      u.alive = false; u.hp = 0; u.shield = 0; u.deathAt = t; u.pendingStrike = null;
      u.poison = null; u.burn = null; u.frozenUntil = 0;
      if (ev) ev.push({ type: 'death', target: u.uid, source: source ? source.uid : null, kind: u.kind, at: t });
      // 灯火转移（目标倒下后）
      if (u.markUntil > t && u.markedBy) {
        const owner = this.unit(u.markedBy);
        if (owner && owner.alive) {
          const next = this.units.find((x) => x.alive && x.side !== owner.side);
          if (next) {
            next.markUntil = t + Math.min(3, Math.max(0.8, u.markUntil - t));
            next.markedBy = owner.uid;
            this._status(ev, 'mark', next, owner, { transfer: true });
          }
        }
      }
      // 主人倒下，灵蝶消散
      if (u.kind === 'hero') {
        for (const s of this.units) {
          if (s.alive && s.kind === 'summon' && s.ownerUid === u.uid) this._expireSummon(s, ev);
        }
      }
      // 小怪亡语
      if (u.kind === 'mob' && u.deathBurstPct > 0) {
        const burst = u.stats.atk * u.deathBurstPct;
        for (const e of this.units) {
          if (!e.alive || e.side === u.side) continue;
          this.applyDamage(u, e, burst, { category: 'burst', label: '自爆' }, ev);
          if (e.hp <= 0) this._handleDeath(e, u, ev);
        }
      }
    }

    /* ---------- 普攻 ---------- */
    _charge(u, n, target, ev) {
      if (!u.alive || !u.stats.boltPct || !n) return;
      u.charges = (u.charges || 0) + n;
      while (u.charges >= 3 && u.alive) {
        u.charges -= 3;
        if (!target || !target.alive) target = this.chooseTarget(u, ev);
        if (!target) break;
        this._status(ev, 'thunder', target, u);
        this._signal(u, 'thunder', ev);
        const opts = {category:'thunder',canCrit:false,canDodge:false,noCounter:true,label:'落雷'};
        this._strike(u, target, u.stats.boltPct, opts, ev);
        if (u.stats.boltArc > 0) for (const x of this.units) {
          if (x !== target && x.side !== u.side && x.alive && u.alive) {
            this._strike(u, x, u.stats.boltPct * Math.min(1, u.stats.boltArc), opts, ev);
          }
        }
      }
    }

    _tickSchool(u, t, ev) {
      const st = u.stats;
      if (u.nextMeal && t + 1e-8 >= u.nextMeal) {
        u.nextMeal += 3;
        this._status(ev, 'food', u, u);
        this._signal(u, 'food', ev);
        if (st.mealHeal) this.healUnit(u,u.maxHp*st.mealHeal,u,'food',ev);
        if (st.mealShield) this.gainShield(u,u.maxHp*st.mealShield,ev,'food');
        if (st.mealEnergy) this._gainEnergy(u,st.mealEnergy);
        u.mealReady = st.mealHit;
      }
      if (u.nextRewind && t + 1e-8 >= u.nextRewind) {
        u.nextRewind += 4;
        const amount = (u.rewindLoss || 0) * Math.min(.60,st.rewind);
        u.rewindLoss = 0;
        if (amount > 0 && this.healUnit(u,amount,u,'time',ev) > 0) {
          u.rewindReady = st.rewindAtk;
          this._status(ev,'time',u,u);
          this._signal(u,'time',ev);
        }
      }
    }
    basicAttack(attacker, ev) {
      const t = this.time;
      const st = attacker.stats;
      let target = this.chooseTarget(attacker, ev);
      if (!target) return;
      attacker.attackCount++;
      const n = attacker.attackCount;
      const first = n === 1;
      // 普攻本身（可暴击、受普攻加成）
      // 万相开源只强化下一次出手，被闪避也消耗，不改变之后的普攻。
      const mult = attacker.volley || 1;
      if (attacker.volley) attacker.volley = 0;
      const res = this._strike(attacker, target, mult, { category: 'basic', first, label: '' }, ev);
      if (!attacker.alive) return;
      if (attacker.kind==='hero' && res && res.dealt>0 && st.boltPct) this._charge(attacker,1,target,ev);
      if (!attacker.alive) return;
      // 灼烧不可被闪避：普攻被闪避时，灼烧仍然挂上
      if (res && res.dodged && target && target.alive && st.burnStacks > 0 && st.burnDps > 0) {
        this.applyBurn(attacker, target, st.burnStacks, st.burnDps, st.burnDur, ev);
      }
      // 命中后附加状态（闪避不触发）
      if (res && !res.dodged && target && target.alive) {
        const liveTarget = target;
        if (st.poisonStacks > 0 && st.poisonDps > 0) this.applyPoison(attacker, liveTarget, st.poisonStacks, st.poisonDps, st.poisonDur, ev);
        if (st.burnStacks > 0 && st.burnDps > 0) this.applyBurn(attacker, liveTarget, st.burnStacks, st.burnDps, st.burnDur, ev);
        if (st.freezeChance > 0 && this.rand() < st.freezeChance) this.applyFreeze(liveTarget, st.freezeDur, ev, attacker, false);
        if (!attacker.alive) return;
        // 天赋/技能：按次数冻结、标记
        const tfEvery = Math.round(st.talentFreezeEvery || 0);
        if (tfEvery > 0 && n % tfEvery === 0 && liveTarget.alive) this.applyFreeze(liveTarget, st.talentFreezeDur || 0.6, ev, attacker, true);
        const tmEvery = Math.round(st.talentMarkEvery || 0);
        if (tmEvery > 0 && n % tmEvery === 0 && liveTarget.alive) this.applyMark(liveTarget, 4, attacker, ev);
      }
      // 连击 / 声波 / 冰晶 / 镜像星弹（按来源独立触发，声波免反伤仅作用于声波源）
      for (const trig of (st.extraTriggers || [])) {
        if (!attacker.alive) break;
        if (trig.every > 0 && n % trig.every === 0) {
          for (let i = 0; i < (trig.count || 1); i++) {
            if (!attacker.alive) break;
            const tg = target && target.alive ? target : this.chooseTarget(attacker, ev);
            if (!tg) break;
            const sOpts = { category: 'extra', label: trig.label || '连击' };
            if (trig.noThorns) sOpts.noThorns = true;
            if (trig.noCounter) sOpts.noCounter = true;
            this._strike(attacker, tg, trig.pct, sOpts, ev);
          }
        }
      }
      if (attacker.alive && attacker.kind === 'hero' && attacker.heroId === 'gemini') {
        const mirror = this._findMirror(attacker);
        const tg = target && target.alive ? target : this.chooseTarget(attacker, ev);
        if (mirror && tg) {
          this._strike(attacker, tg, 0.30 * (1 + (st.ultPowerPct || 0)), { category: 'extra', canCrit: true, label: '星弹' }, ev);
        }
      }
      if (attacker.alive && attacker.kind === 'hero' && attacker.heroId === 'grok') {
        const tg = this.units.find((x) => x.alive && x.markUntil > t && x.side !== attacker.side);
        if (tg) {
          this._strike(attacker, tg, 0.60 * (1 + (st.ultPowerPct || 0)), { category: 'ult', canCrit: false, label: 'X 追击' }, ev);
          if (tg.poison && st.poisonDetonatePct > 0) { /* X 追击不重复引爆 */ }
        }
      }
      // 每 N 次普攻的附加效果（按来源独立判定）
      for (const trig of (st.shieldOnAttackTriggers || [])) {
        if (!attacker.alive) break;
        if (trig.every > 0 && n % trig.every === 0) this.gainShield(attacker, attacker.maxHp * trig.pct, ev, 'attack');
      }
      for (const trig of (st.healOnAttackTriggers || [])) {
        if (!attacker.alive) break;
        if (trig.every > 0 && n % trig.every === 0) this.healUnit(attacker, attacker.stats.atk * trig.pct, attacker, 'attackHeal', ev);
      }
      for (const trig of (st.summonTriggers || [])) {
        if (!attacker.alive) break;
        if (trig.every > 0 && n % trig.every === 0) {
          for (let i = 0; i < (trig.count || 1); i++) this.spawnSummon(attacker, 'butterfly', ev);
        }
      }
      // 充能：普攻基础充能
      this._gainEnergy(attacker, 22);
    }

    /* ---------- 大招 ---------- */
    castUlt(u, ev) {
      const st = u.stats;
      const t = this.time;
      if (u.firstUltAt == null) u.firstUltAt = t;
      const hero = HERO_BY_ID[u.heroId];
      const up = 1 + (st.ultPowerPct || 0);
      u.energy = 0;
      if (ev) ev.push({ type: 'cast', unit: u.uid, heroId: u.heroId, ultName: hero.ult.name, at: t });
      const pick = () => {
        const enemies = this.units.filter((x) => x.alive && x.side !== u.side);
        if (!enemies.length) return null;
        return enemies.sort((a, b) => a.hp - b.hp)[0];
      };

      switch (u.heroId) {
        case 'chatgpt': {
          const targets = this.units.filter((x) => x.alive && x.side !== u.side);
          for (const tg of targets) {
            if (!u.alive) break;
            const hit = this._strike(u, tg, 1.6 * up, { category: 'ult', canCrit: false, canDodge: true, label: '霜语' }, ev);
            if (tg.alive && (CONFIG.legacy || !hit?.dodged)) {
              this.applyFreeze(tg, CONFIG.legacy ? 1.2 : 0.9, ev, u, true);
            }
          }
          for (let i = 0; i < 5; i++) {
            if (!u.alive) break;
            const list = this.units.filter((x) => x.alive && x.side !== u.side);
            if (!list.length) break;
            const tg = list[Math.floor(this.rand() * list.length)];
            this._strike(u, tg, 0.40 * up, { category: 'ult', canCrit: false, canDodge: true, label: '冰晶' }, ev);
          }
          break;
        }
        case 'deepseek': {
          for (let i = 0; i < 7; i++) {
            if (!u.alive) break;
            const tg = this.chooseTarget(u, ev);
            if (!tg) break;
            this._strike(u, tg, 0.34 * Math.pow(1.15, i) * up, { category: 'ult', canCrit: false, canDodge: true, label: '深度求索' }, ev);
          }
          if (u.alive && st.ultHealPct > 0) this.healUnit(u, u.maxHp * st.ultHealPct, u, 'ultHeal', ev);
          break;
        }
        case 'gemini': {
          this.spawnSummon(u, 'mirror', ev);
          break;
        }
        case 'claude': {
          this.gainShield(u, u.maxHp * 0.12 * up, ev, 'ult');
          u.pendingStrike = { at: t + 0.65, mult: (CONFIG.legacy ? 2.4 : 3) * up, shieldBonus: (CONFIG.legacy ? 0.4 : 0.28) * up, label: '深度思考' };
          if (ev) ev.push({ type: 'status', status: 'charge', target: u.uid, source: u.uid, at: t });
          break;
        }
        case 'qwen': {
          for (let i = 0; i < 2; i++) this.spawnSummon(u, 'butterfly', ev);
          const bfs = this._ownerButterflies(u);
          bfs.forEach((bf, i) => {
            if (!CONFIG.legacy) bf.volley = up * (1 + 0.06 * (bfs.length - 1));
            bf.nextAttackAt = Math.min(bf.nextAttackAt, t + 0.12 + i * 0.06);
          });
          break;
        }
        case 'grok': {
          const marked = !CONFIG.legacy && this.units.find(x=>x.alive && x.side!==u.side && x.markUntil>t);
          const tg = marked || pick();
          if (tg) {
            this.applyMark(tg, 5, u, ev);
            this._strike(u, tg, 3.0 * up, { category: 'ult', canCrit: false, canDodge: true, label: 'X 审判' }, ev);
            if (tg.alive) this.applyMark(tg, 5, u, null);
          }
          break;
        }
        case 'minimax': {
          const tg = pick();
          if (tg) {
            this._strike(u, tg, 3.4 * up, { category: 'ult', canCrit: false, canDodge: true, label: '海螺声波' }, ev);
            for (const other of this.units.filter((x) => x.alive && x.side !== u.side && x !== tg)) {
              if (!u.alive) break;
              this._strike(u, other, 0.90 * up, { category: 'ult', canCrit: false, canDodge: true, label: '回声' }, ev);
            }
          }
          break;
        }
        case 'kimi': {
          const targets = this.units.filter((x) => x.alive && x.side !== u.side);
          for (const tg of targets) {
            if (!u.alive) break;
            this._strike(u, tg, 1.00 * up, { category: 'ult', canCrit: false, canDodge: true, label: '月光' }, ev);
          }
          break;
        }
        default: break;
      }

      if (!u.alive) return;
      // 通用大招附赠：引爆毒层
      const det = st.poisonDetonatePct || 0;
      if (det > 0) {
        for (const e of this.units.filter((x) => x.alive && x.side !== u.side)) {
          if (!e.poison || e.poison.until < t || e.poison.stacks <= 0) continue;
          const stacks = e.poison.stacks;
          this._strike(u, e, det * stacks * up, { category: 'ult', canCrit: false, canDodge: false, label: '毒爆' }, ev);
          if (e.poison) e.poison = null;
          if (!u.alive) break;
        }
      }
      // 通用大招追击
      if (u.alive && st.ultExtraPct > 0) {
        const tg = pick();
        if (tg) this._strike(u, tg, st.ultExtraPct * up, { category: 'ult', canCrit: false, canDodge: true, label: '大招追击' }, ev);
      }
      // 通用大招召唤 / 回血 / 护盾
      if (u.alive) {
        this._signal(u, 'ult', ev);
        if (st.boltUlt) this._charge(u,st.boltUlt,null,ev);
        if (!u.alive) return;
        const n = Math.round(st.summonOnUlt || 0);
        for (let i = 0; i < n; i++) this.spawnSummon(u, 'butterfly', ev);
        if (st.healOnUltPct > 0) this.healUnit(u, u.maxHp * st.healOnUltPct, u, 'ultHeal', ev);
        if (st.shieldOnUltPct > 0) this.gainShield(u, u.maxHp * st.shieldOnUltPct, ev, 'ult');
      }
    }

    _resolvePendingStrike(u, ev) {
      const ps = u.pendingStrike;
      u.pendingStrike = null;
      if (!ps || !u.alive) return;
      const tg = this.chooseTarget(u, ev);
      if (!tg) return;
      this._strike(u, tg, ps.mult, { category: 'ult', canCrit: false, canDodge: true, label: '重击', bonusFlat: u.shield * ps.shieldBonus }, ev);
    }

    /* ---------- 回合推进 ---------- */
    step(dt, silent) {
      const events = this._step(dt,silent);
      if (this.trial && !this.finished) this.trial.after(events);
      return events;
    }

    _step(dt, silent) {
      const ev = silent ? null : [];
      if (this.finished) return ev;
      this.time += dt;
      const t = this.time;

      // 1) 蓄力大招
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (u.alive && u.pendingStrike && t >= u.pendingStrike.at) this._resolvePendingStrike(u, ev);
      }
      if (this._checkFinish(ev)) return ev;

      // 2) 召唤到期
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (u.alive && u.kind === 'summon' && t >= u.expiresAt) this._expireSummon(u, ev);
      }
      if (this._checkFinish(ev)) return ev;

      if (this.hasComboTicks) this._tickCombos(ev);
      // 3) 回复、持续伤害
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive) continue;
        if (u.nextMeal || u.nextRewind) this._tickSchool(u,t,ev);
        if (u.combo && u.combo.main === 'econ' && u.gold >= 10 && u.combo.at == null) this._signal(u, 'econ', ev, t);
        // 回复
        if (u.stats.regenPct > 0) {
          let guard = 0;
          while (u.alive && t >= u.nextRegenAt && guard++ < 4) {
            this.healUnit(u, u.maxHp * u.stats.regenPct, u, 'regen', ev);
            u.nextRegenAt += 2;
          }
        }
        // 持续伤害（真实伤害，无视护盾）
        while (u.alive && t >= u.nextDotAt) {
          if (u.poison && t <= u.poison.until + 1e-6 && u.poison.stacks > 0) {
            this.applyDamage(null, u, u.poison.dps * u.poison.stacks, { category: 'poison', trueDamage: true, noBurst: true, noThorns: true }, ev);
            if (u.hp <= 0) this._handleDeath(u, null, ev);
          } else if (u.poison && t > u.poison.until) {
            u.poison = null;
          }
          if (u.alive && u.burn && t <= u.burn.until + 1e-6 && u.burn.stacks > 0) {
            this.applyDamage(null, u, u.burn.dps * u.burn.stacks, { category: 'burn', trueDamage: true, noBurst: true, noThorns: true }, ev);
            if (u.hp <= 0) this._handleDeath(u, null, ev);
          } else if (u.burn && t > u.burn.until) {
            u.burn = null;
          }
          u.nextDotAt += 1;
          if (u.nextDotAt < t - 2) u.nextDotAt = t + 1;
        }
      }
      if (this._checkFinish(ev)) return ev;

      // 4) 决胜时刻（20 秒起受伤递增 + 治疗/护盾递减，45 秒按血量判定）
      if (!this.sudden && t > MECH.suddenAt) {
        this.sudden = true;
        if (ev) ev.push({ type: 'sudden', at: t });
      }
      if (t >= 45) { this.timedOut = true; this._finish(this._judgeByHp(), ev); return ev; }

      // 5) 行动（仅当有单位到达出手时刻时才排序，与全量排序逻辑完全等价）
      let readyCount = 0, singleReady = null;
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (u.alive && u.nextAttackAt <= t) { readyCount++; singleReady = u; }
      }
      if (readyCount === 1) {
        const u = singleReady;
        if (u.frozenUntil > t) { u.nextAttackAt = u.frozenUntil + 0.02; }
        else if (!(u.kind === 'summon' && u.expiresAt <= t)) {
          this._act(u, ev);
          this._checkFinish(ev);
        }
      } else if (readyCount > 1) {
        const order = this.units.slice().sort((a, b) => a.nextAttackAt - b.nextAttackAt || (a.uid < b.uid ? -1 : 1));
        for (const u of order) {
          if (this.finished) break;
          if (!u.alive || u.nextAttackAt > t) continue;
          if (u.frozenUntil > t) { u.nextAttackAt = u.frozenUntil + 0.02; continue; }
          if (u.kind === 'summon' && u.expiresAt <= t) continue;
          this._act(u, ev);
          if (this._checkFinish(ev)) break;
        }
      }
      return ev;
    }

    _judgeByHp() {
      const val = (side) => this.units.filter((u) => u.side === side && u.alive).reduce((s, u) => s + u.hp / u.maxHp + (u.shield / u.maxHp) * 0.5, 0);
      const l = val('left'), r = val('right');
      if (this.mode === 'pvp') this.timeoutScores = [l, r];
      if (Math.abs(l - r) < 1e-6) return this.rand() < 0.5 ? 'left' : 'right';
      return l > r ? 'left' : 'right';
    }

    _checkFinish(ev) {
      if (this.finished) return true;
      let l = false, r = false;
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive) continue;
        if (u.side === 'left') l = true;
        else r = true;
        if (l && r) return false;
      }
      let winner;
      if (l && !r) winner = 'left';
      else if (!l && r) winner = 'right';
      else winner = this.rand() < 0.5 ? 'left' : 'right';
      this._finish(winner, ev);
      return true;
    }

    _finish(winner, ev) {
      if (this.finished) return;
      if (this.trial && this.trial.boss) {
        winner = this.trial.hero.alive && this.trial.foes.every(u=>!u.alive) ? 'left' : 'right';
      }
      this.finished = true;
      this.winner = winner;
      const sideInfo = (side) => {
        const hero = this.units.find((u) => u.side === side && u.kind === 'hero');
        const bd = this.damageByCat[side];
        const damageRaw = this.damage[side];
        const damage = Math.round(damageRaw);
        const breakdownRaw = { basic: bd.basic, ult: bd.ult, dot: bd.dot, summon: bd.summon, thorns: bd.thorns };
        return {
          damage, damageRaw,
          healing: Math.round(this.healing[side]), healingRaw: this.healing[side],
          shielding: Math.round(this.shielding[side]), shieldingRaw: this.shielding[side],
          heroHp: hero ? Math.round(hero.hp) : 0, heroMaxHp: hero ? hero.maxHp : 0,
          heroShield: hero ? Math.round(hero.shield) : 0,
          survived: hero ? hero.alive : false,
          firstUltAt: hero?.firstUltAt == null ? null : round1(hero.firstUltAt),
          combo: comboReport(hero?.combo, this.units.find(u => u.kind === 'hero' && u.side !== side)),
          breakdown: reconcileBreakdown(bd, damage),
          breakdownRaw,
        };
      };
      const left = sideInfo('left'), right = sideInfo('right');
      // 被击倒的右方单位（PvE 小怪掉落判定用）：{ kind, mobId, name, slot }
      const rightDead = this.units.filter((u) => u.side === 'right' && !u.alive).map((u) => ({ kind: u.kind, mobId: u.mobId || null, name: u.name, slot: u.slot }));
      this.result = {
        winner, playerWon: winner === 'left', duration: Math.round(this.time * 10) / 10,
        mode: this.mode, round: this.round, left, right,
        sudden: !!this.sudden, timedOut: !!this.timedOut, endReason: this.timedOut ? 'timeout' : 'ko',
        rightDead,
      };
      if (this.timedOut && this.timeoutScores) this.result.timeoutScores = this.timeoutScores;
      if (this.trial) {
        this.result.trial = { ...this.trial.award(), stats:{...this.trial.stats}, seed:this.seed, round:this.round,
          enemies:this.trial.foes.map(u=>({id:u.mobId,hp:u.hp,maxHp:u.maxHp})) };
        if (this.trial.focusUntil) this.result.trial.focusSeconds = this.trial.focusUntil;
      }
      if (ev) ev.push({ type: 'end', winner, at: this.time, result: this.result });
    }
  }

  /* 快进模拟（AI 对战 / PvE 判定 / 离线复算共用 1/60 秒步长） */
  function simulateBattle(setup, dt) {
    const b = new Battle(setup);
    dt = dt || STEP_DT;
    let guard = 0;
    const maxSteps = Math.max(6000, Math.ceil(60 / dt));
    while (!b.finished && guard++ < maxSteps) b.step(dt, true);
    if (!b.finished) { b.timedOut = true; b._finish(b._judgeByHp(), null); }
    return b.result;
  }

  G.ENGINE = {
    STEP_DT, makeRng, randSeed, clamp, blankMods, addFx, talentMods, reconcileBreakdown,
    computeStats, computeMeta, getSynergies, archCounts, overflowFor, MECH,
    comboFor, comboSummary,
    drawCost, lossDamage, pveGold, interestFor, makeMobWave, makeHeroSpec,
    Battle, simulateBattle,
  };
})(typeof window !== 'undefined' ? window : globalThis);
