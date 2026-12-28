// 正式试炼与独立试战共用编队、首领阶段、计时和结算。
(function (root) {
  'use strict';
  const params = {
    6:  {hp: 1,   dps: 1,   interval: 1.10, armor: .05, freeze: 1},
    9:  {hp: .86, dps: .84, interval: .64, armor: .06, freeze: .65},
    12: {hp: .86, dps: 1,   interval: .35, armor: .06, freeze: .65},
  };
  const names = {6: ['cutter', '输出截稿机'], 9: ['echo', '复读回声机'], 12: ['meter', 'Token 计费主机']};
  const focusSeconds = Object.freeze({9:4, 12:4});
  // 随从在新局生成时确定。R6 替换第一位，R9 从首领的份额划出 5.5% 给第二位。
  const guests = {6: ['truncated'], 9: ['wrapper', 'inject', 'gpu', 'overload']};
  // 只读取开场敌人。护盾、召唤物、英雄血量和胜负判定都不参与分档。
  const rewards = {
    3:  {tiers:[[4,0],[6,1],[8,1],[10,2],[14,2]], chance:0},
    6:  {tiers:[[7,0],[9,1],[10,1],[12,1],[13,1]], chance:.35},
    9:  {tiers:[[10,1],[12,1],[15,2],[18,2],[20,2]], chance:.25},
    12: {tiers:[[12,1],[14,1],[16,2],[21,2],[25,2]], chance:.50},
  };
  const thresholds = [1,.70,.35,.10,0];
  const labels=thresholds.map(v=>v===1?'起步':v===0?'清场':'≤'+Math.round(v*100)+'%');
  function score(round, foes, bonus = 0) {
    if (!rewards[round] || !foes.length) return null;
    let hp=0, maxHp=0;
    for (const u of foes) {
      if ((u.kind && u.kind !== 'mob') || u.side === 'left') continue;
      maxHp += u.maxHp;
      if (u.alive !== false) hp += Math.min(u.maxHp, Math.max(0, u.hp));
    }
    if (!(maxHp > 0)) return null;
    // 浮点相加有时会得到 0.35000000000000003。只校正非零档位的舍入误差。
    const clear = hp === 0;
    let ratio = hp / maxHp;
    let stage = clear ? thresholds.length-1 : 0;
    for(let i=1; !clear && i<thresholds.length-1; i++){
      const edge=thresholds[i];
      if(Math.abs(ratio-edge)<=4*Number.EPSILON)ratio=edge;
      if(ratio<=edge)stage=i;
    }
    const [base, fixed] = rewards[round].tiers[stage];
    const extra = clear ? bonus : 0;
    const chance = clear ? rewards[round].chance : 0;
    const guaranteed = base + extra;
    return {hp, maxHp, ratio, stage, base, fixed, extra, guaranteed, chance, clear,
      gold: guaranteed + (chance ? 2 * (1 - chance) : 0), cards: fixed + chance};
  }
  function lineup(E, round, original, solo, guest) {
    const wave = E.makeMobWave(round);
    if (original || round === 3) return wave;
    const p = params[round];
    const hp = wave.reduce((sum, u) => sum + u.hp, 0) * p.hp;
    const dps = wave.reduce((sum, u) => sum + u.atk / u.interval, 0) * (solo && round === 12 ? .84 : p.dps);
    const [mobId, name] = names[round];
    // 旧关里取随从模板，保留 429 的 25% 反伤和上下文的 70% 自爆。
    const formation = {
      6: [['token', 'context'], .21, .24],
      9: [['m429'], .20, .20],
      12: [['m429', 'context'], .11, .10],
    };
    const [ids, hpShare, dpsShare] = formation[round];
    if (guest && !solo) {
      if (!guests[round]?.includes(guest)) throw new RangeError('本轮没有该随从');
      if (round === 6) ids[0] = guest;
      else ids.push(guest);
    }
    const share = (v,i) => round === 9 && i === 1 ? .055 : v;
    let hpLeft = 1, dpsLeft = 1;
    const allies = solo ? [] : ids.map((id, i) => {
      const u = wave.find(x => x.mobId === id);
      const h = share(hpShare,i), d = share(dpsShare,i);
      hpLeft -= h;
      dpsLeft -= d;
      return {...u, slot: i + 1, hp: Math.round(hp * h),
        atk: Math.round(dps * d * u.interval * 10) / 10};
    });
    const mods = {armorPct: p.armor};
    if (round === 9) Object.assign(mods, {counterEvery: 4, counterPct: .5});
    return [{
      kind: 'mob', mobId, name, art:mobId, slot: 0, atkStyle:round===6?'snip':round===9?'glyph':'burn',
      hint:{6:'12 秒按随从追加裁切',9:'受击 4 次回击，半血改 3 次',12:'70% / 35% 各蓄力 3 秒，破盾打断'}[round], interval: p.interval, mods,
      hp: Math.round(hp * hpLeft),
      atk: Math.round(dps * dpsLeft * p.interval * 10) / 10,
    }, ...allies];
  }

  // 正式 16 轮赛制的成长速度高于历史试战样本。保持怪物分工与机制，只改开场属性。
  const seasonScale={6:[1.18,1.30],9:[1.04,1.08],12:[1.16,1.30]};
  function matchWave(E,round,guest){
    const wave=lineup(E,round,false,false,guest);
    if(!seasonScale[round])return wave;
    const [health,attack]=seasonScale[round];
    return wave.map(m=>({...m,hp:Math.round(m.hp*health),atk:Math.round(m.atk*attack*10)/10}));
  }

  function create(E, sample, original = false, solo = false) {
    const {left, seed, round} = sample, right = lineup(E, round, original, solo, sample.guest);
    const b = new E.Battle({left, seed, round, right, mode: 'pve'});
    return attach(E,b,sample,original);
  }
  function attach(E,b,sample,original=false){
    const {round,left}=sample;
    const hero = b.units.find(u => u.kind === 'hero');
    const foes = b.units.filter(u => u.side === 'right' && u.kind === 'mob');
    const boss = !original && names[round] ? foes[0] : null;
    const guards = foes.slice(1);
    const stats = {started:0, breaks:0, shots:0, dodges:0, delays:0, blades:0, mirrors:0, turned:0};
    let delayed = false, due = 0;
    if (boss) {
      const apply = b.applyFreeze.bind(b);
      b.applyFreeze = (target, duration, ...rest) =>
        apply(target, duration * (target === boss ? params[round].freeze : 1), ...rest);
      if (round === 9) {
        const strike = b._strike.bind(b);
        b._strike = (source, target, mult, opts, ev) => {
          if (source === boss && opts.category === 'counter') stats.mirrors++;
          return strike(source, target, mult, opts, ev);
        };
      }
    }
    function strike(mult, ev) {
      const hit = b._strike(boss, hero, mult, {
        category: 'boss', canCrit: false, canDodge: true, noCounter: true, lifesteal: false,
      }, ev);
      if (hit?.dodged) stats.dodges++;
      b._checkFinish(ev);
    }
    // 每步先结算基础战斗。死亡、破盾和到时恰好同帧时，按此顺序处理。
    function step(record = false) {
      return after(b.step(E.STEP_DT, !record));
    }
    function after(ev) {
      if (b.finished || !boss || !boss.alive) return ev;
      if (round === 6) {
        if (!stats.started && b.time + 1e-8 >= 12 && boss.frozenUntil <= b.time) {
          stats.started = 1;
          for (const guard of guards) {
            if (!b.finished && guard.alive) { stats.blades++; strike(1.5, ev); }
          }
        }
      } else if (round === 9) {
        if (!stats.turned && boss.hp <= boss.maxHp * .5) {
          stats.turned = 1;
          boss.hitsTaken = 0;
          boss.stats.counterTriggers[0].every = 3;
        }
      } else if (round === 12) {
        if (due) {
          if (boss.shield <= 0) {
            stats.breaks++;
            due = 0;
          } else if (b.time + 1e-8 >= due) {
            if (boss.frozenUntil > b.time) {
              if (!delayed) stats.delays++;
              delayed = true;
              return ev;
            }
            stats.shots++;
            due = 0;
            boss.shield = 0;
            strike(4.5, ev);
          }
        }
        const threshold = [.7, .35][stats.started];
        if (!b.finished && !due && threshold && boss.hp <= boss.maxHp * threshold) {
          stats.started++;
          delayed = false;
          due = b.time + 3;
          b.gainShield(boss, boss.maxHp * .1, ev, 'meter');
        }
      }
      return ev;
    }
    function outcome() {
      if (!b.finished) throw Error('战斗仍在进行');
      const win = boss ? !boss.alive && hero.alive && foes.every(u => !u.alive) : b.result.playerWon;
      const kills = foes.filter(u => !u.alive).length;
      const payout = award();
      const stage = payout.stage;
      // 只记录 v52 判定在同一局上的结果，便于把清场条件与数值强度分开评估。
      const timeWin = +(b.timedOut && b.result.playerWon && !win);
      return {...stats, win, kills, stage, t: b.result.duration, timeout: +b.timedOut, timeWin,
        gold:payout.gold, cards:payout.cards};
    }
    function award() {
      const bonus = foes.every(u => !u.alive) ? E.pveGold(round, left[0].loadout) - 5 - round : 0;
      return score(round, foes, bonus);
    }
    const focusUntil = boss && sample.focusBoss ? focusSeconds[round] || 0 : 0;
    return {b, boss, focusUntil, hero, foes, stats, step, after, outcome, award, get due(){return due;}};
  }
  function test(E, sample, original, solo) {
    const fight = create(E, sample, original, solo);
    while (!fight.b.finished) fight.step();
    return fight.outcome();
  }
  function plan(E,seed){
    const rnd=E.makeRng(seed ^ 0x43334e19);
    return Object.fromEntries([3,6,9,12].map(round=>{
      const ids=round===6?['token',...guests[6]]:guests[round];
      const chosen=ids && ids[Math.floor(rnd()*ids.length)];
      const guest=chosen==='token'?'':chosen||'';
      return [round,{guest,box:rnd()<rewards[round].chance?'card':'gold'}];
    }));
  }
  root.TRIALS = {create, test, guests, score, rewards, thresholds, labels, plan, lineup, matchWave, attach, names, focusSeconds};
})(typeof window !== 'undefined' ? window : globalThis);
