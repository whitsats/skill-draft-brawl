/* 选技大乱斗 · 战斗演出
 * 读取 ENGINE.Battle 的实时事件，画像素小人、血条/护盾/充能、伤害数字、技能提示与简单粒子。
 * 舞台逻辑尺寸 430×340：左右各留出立绘与 HUD 的独立区域，召唤物/镜像站在侧后方。
 */
(function (G) {
  'use strict';
  const D = G.DATA, E = G.ENGINE, A = G.ART, GAME = G.GAME;
  const W = 430, H = 340, HORIZON = 208, CX = 215;
  // 只调观看节奏，判定仍然逐个执行引擎的固定步长。
  const PLAY_RATE = 0.75;
  const smooth = t => t * t * (3 - 2 * t);
  let active = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>\"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

  function hexToRgb(hex) {
    let h = String(hex || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgba(hex, a) { const c = hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; }
  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    return 'rgb(' + Math.round(a.r + (b.r - a.r) * t) + ',' + Math.round(a.g + (b.g - a.g) * t) + ',' + Math.round(a.b + (b.b - a.b) * t) + ')';
  }

  /* ---------------- 场景主题与静态装饰 ---------------- */
  const THEMES = [
    { name: '余晖钟城', top: '#211b31', mid: '#593448', horizon: '#cf7654', sun: '#ffbe78', floor: '#201c2c', floorLine: '#443a50', bldg: '#281e30', win: '#f0a45a', accent: '#e3a83e' },
    { name: '云端王庭', top: '#152736', mid: '#2d5566', horizon: '#8bb7ac', sun: '#f6e4b2', floor: '#1b2631', floorLine: '#344855', bldg: '#1d3341', win: '#f1d48a', accent: '#e3a83e' },
    { name: '花灯夜市', top: '#13272a', mid: '#284944', horizon: '#a77b52', sun: '#ffb765', floor: '#192326', floorLine: '#304344', bldg: '#1a2a2c', win: '#ffb765', accent: '#e8785f' },
  ];
  const DECOR = THEMES.map((th, ti) => {
    const r = E.makeRng(4401 + ti * 997);
    const buildings = [];
    let x = -4;
    while (x < W + 10) {
      const w = 15 + Math.floor(r() * 22), h = 22 + Math.floor(r() * 46);
      const win = [];
      for (let wy = 8; wy < h - 6; wy += 9) for (let wx = 5; wx < w - 4; wx += 8) {
        if (r() < 0.42) win.push({ x: wx, y: wy, ph: r() * 6.28 });
      }
      buildings.push({ x, w, h, win, roof: r() < 0.28 });
      x += w + 1 + Math.floor(r() * 5);
    }
    const stars = [];
    for (let i = 0; i < 34; i++) stars.push({ x: r() * W, y: 6 + r() * HORIZON * 0.64, s: r() < 0.22 ? 2 : 1, ph: r() * 6.28, sp: 0.5 + r() * 1.4 });
    const lamps = [];
    for (let i = 0; i < 6; i++) lamps.push({ x: 28 + i * 76 + r() * 16, ph: r() * 6.28 });
    return { buildings, stars, lamps, theme: th };
  });

  function pixelDisk(ctx, cx, cy, r, color, alpha, step) {
    step = step || 2;
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color;
    for (let y = -r; y <= r; y += step) {
      const w = Math.sqrt(Math.max(0, r * r - y * y));
      const x0 = Math.round((cx - w) / step) * step;
      const ww = Math.round((2 * w) / step) * step;
      if (ww > 0) ctx.fillRect(x0, cy + y, ww, step);
    }
    ctx.restore();
  }

  // 静态背景缓存：天空、日/月、楼群、地面网格、暗角与舞台光每个主题只画一次，每帧只重绘星星、窗灯与挂灯
  const _bgCache = {};
  function backdropCache(idx) {
    if (_bgCache[idx]) return _bgCache[idx];
    const th = THEMES[idx], dec = DECOR[idx];
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
    const c = cv.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0); c.imageSmoothingEnabled = false;
    for (let y = 0; y < HORIZON; y += 4) {
      const t = y / HORIZON;
      c.fillStyle = t < 0.58 ? mix(th.top, th.mid, t / 0.58) : mix(th.mid, th.horizon, (t - 0.58) / 0.42);
      c.fillRect(0, y, W, 4);
    }
    pixelDisk(c, 326, 104, 42, th.sun, 0.13, 3);
    pixelDisk(c, 326, 104, 33, th.sun, 0.82, 2);
    c.fillStyle = 'rgba(30,22,42,.24)';
    c.fillRect(284, 110, 76, 4); c.fillRect(300, 120, 50, 3); c.fillRect(270, 130, 28, 2);
    const baseY = HORIZON + 1;
    for (const b of dec.buildings) {
      c.fillStyle = th.bldg;
      c.fillRect(b.x, baseY - b.h, b.w, b.h);
      if (b.roof) { c.fillRect(b.x + Math.floor(b.w / 2) - 1, baseY - b.h - 9, 2, 9); c.fillRect(b.x + Math.floor(b.w / 2) - 3, baseY - b.h - 6, 6, 2); }
    }
    c.fillStyle = th.floor; c.fillRect(0, HORIZON, W, H - HORIZON);
    c.fillStyle = rgba(th.floorLine, 0.8); c.fillRect(0, HORIZON, W, 1);
    c.save();
    c.strokeStyle = rgba(th.floorLine, 0.62); c.lineWidth = 1;
    c.beginPath();
    for (let bx = -300; bx <= W + 300; bx += 60) { c.moveTo(CX + (bx - CX) * 0.13, HORIZON + 1); c.lineTo(bx, H); }
    c.stroke();
    let yy = HORIZON + 11, gap = 12;
    while (yy < H) {
      c.strokeStyle = rgba(th.floorLine, 0.42);
      c.beginPath(); c.moveTo(0, yy + 0.5); c.lineTo(W, yy + 0.5); c.stroke();
      gap *= 1.27; yy += gap;
    }
    c.restore();
    c.save(); c.fillStyle = rgba(th.accent, 0.085); c.beginPath(); c.ellipse(CX, 266, 176, 54, 0, 0, Math.PI * 2); c.fill(); c.restore();
    const g = c.createLinearGradient(0, 262, 0, H); g.addColorStop(0, 'rgba(10,8,18,0)'); g.addColorStop(1, 'rgba(10,8,18,.38)');
    c.fillStyle = g; c.fillRect(0, 262, W, H - 262);
    const g2 = c.createLinearGradient(0, 0, 0, 56); g2.addColorStop(0, 'rgba(12,9,20,.45)'); g2.addColorStop(1, 'rgba(12,9,20,0)');
    c.fillStyle = g2; c.fillRect(0, 0, W, 56);
    _bgCache[idx] = cv;
    return cv;
  }

  function drawBackdrop(ctx, round, vt) {
    const idx = Math.abs((round - 1) % THEMES.length);
    const th = THEMES[idx], dec = DECOR[idx];
    ctx.drawImage(backdropCache(idx), 0, 0, W, H);
    // 星点闪烁
    for (const s of dec.stars) {
      ctx.fillStyle = 'rgba(255,244,222,' + (0.22 + 0.42 * (0.5 + 0.5 * Math.sin(vt * s.sp + s.ph))).toFixed(2) + ')';
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.s, s.s);
    }
    // 楼窗灯火
    for (const b of dec.buildings) {
      for (const w of b.win) {
        ctx.fillStyle = rgba(th.win, 0.36 + 0.3 * (0.5 + 0.5 * Math.sin(vt * 0.9 + w.ph)));
        ctx.fillRect(b.x + w.x, HORIZON + 1 - b.h + w.y, 2, 3);
      }
    }
    // 两侧小灯
    for (const lp of dec.lamps) {
      const cy2 = 222 + 10 * Math.sin(lp.ph);
      ctx.fillStyle = rgba(th.win, 0.11 + 0.04 * Math.sin(vt * 2 + lp.ph)); ctx.beginPath(); ctx.arc(lp.x, cy2, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(th.win, 0.7); ctx.fillRect(Math.round(lp.x - 1), Math.round(cy2 - 2), 3, 4);
    }
  }

  /* ---------------- 单位站位与 HUD 几何 ---------------- */
  // 舞台 430×340：左方本体占 x 84..196，右方本体占 x 234..346（各 112 宽、间距 38）。
  // 镜像站在侧后方（左 44 / 右 386，脚底更靠后），灵蝶飞在更靠外/靠上的位置，不盖住本体。
  const SPRITE = { hero: 1.75, mirror: 1.5, mob: 1.1, butterfly: 1 };
  const HERO_X = { left: 150, right: 280 };
  const MIRROR_X = { left: 46, right: 384 };
  // 小怪队形：单排最多 3 只；4~5 只时分前后两排（y 220 / 314），后排站得足够靠后，
  // 身体不会压到前排的名字和血条，前排飘字也不会盖住后排的 HUD。
  const MOB_POS = {
    1: [[332, 300]],
    2: [[300, 302], [372, 274]],
    3: [[254, 300], [324, 308], [394, 296]],
    4: [[258, 312], [394, 312], [300, 220], [372, 220]],
    5: [[286, 314], [360, 314], [248, 220], [322, 220], [394, 220]],
    6: [[252, 314], [322, 314], [392, 314], [252, 220], [322, 220], [392, 220]],
  };
  // 引擎 slot 同时参与首击计时。画面单独分配两列停留位，存活期间保持位置不变。
  const FLY_ROWS = [238, 192, 146, 284, 100, 54];
  function unitPos(ab, u) {
    const v = vis(ab, u.uid);
    if (!v.pos) v.pos = placeUnit(ab, u);
    return v.pos;
  }
  function placeUnit(ab, u) {
    const b = ab.battle, side = u.side;
    if (u.kind === 'hero') return { x: b.trial?.boss && side === 'left' ? 103 : HERO_X[side], y: 300, kind: 'hero' };
    if (u.kind === 'summon') {
      if (u.summonType === 'mirror') return { x: MIRROR_X[side], y: 258, kind: 'mirror' };
      const seats = ab.flySlots[side];
      // 优先复用淡出完成的位置，避免一只正在倒下时另一只立刻叠上来。
      let empty = seats.findIndex(other => {
        const at = ab.vis[other.uid].diedAt;
        return at != null && at + 0.58 <= ab.vt;
      });
      if (empty < 0 && seats.length >= FLY_ROWS.length * 2) empty = seats.findIndex(other => !other.alive);
      const i = empty < 0 ? seats.length : empty;
      seats[i] = u;
      const outer = (i + Math.floor(i / FLY_ROWS.length)) % 2;
      const x = b.trial?.boss ? (outer ? 15 : 44) : (outer ? 22 : 64);
      return { x: side === 'left' ? x : W - x, y: FLY_ROWS[i % FLY_ROWS.length] + 60,
        kind: 'butterfly', scale: b.trial?.boss ? 0.7 : SPRITE.butterfly };
    }
    if (u.kind === 'mob') {
      const mobs = b.units.filter((x) => x.side === 'right' && x.kind === 'mob');
      if (b.trial?.boss) {
        if(u===b.trial.boss)return {x:326,y:291,kind:'mob',boss:true};
        return {x:211,y:u.slot===1 && mobs.length===3 ? 203:311,kind:'mob'};
      }
      const arr = MOB_POS[mobs.length] || MOB_POS[1];
      const p = arr[clamp(mobs.indexOf(u), 0, arr.length - 1)];
      return { x: p[0], y: p[1], kind: 'mob' };
    }
    return { x: 215, y: 300, kind: 'hero' };
  }
  // 单位“胸口”高度：飞弹、施法环、粒子都以这里为中心
  function chestY(pos) {
    if (pos.kind === 'hero') return pos.y - 70;
    if (pos.kind === 'mirror') return pos.y - 58;
    if (pos.kind === 'mob') return pos.y - (pos.boss ? 77:36);
    return pos.y - 52;
  }
  // 每个单位的 HUD 都排在“角色上方”的固定行，行与行之间不重叠：
  // 英雄：名字 / 状态(含护盾) / 血条 / 能量条 / 流派星级（从上到下）；镜像、小怪各自一套更小的行。
  function hudGeom(u, pos, hoverY) {
    if (pos.kind === 'hero') {
      const top = pos.y - 80 * SPRITE.hero;
      return { top, nameY: top - 56, chipsTop: top - 46, hpTop: top - 31, hpW: 104, hpH: 9, energyTop: top - 17, energyW: 72, energyH: 4, tagY: top - 6, floatY: top - 78 };
    }
    if (pos.kind === 'mirror') {
      const top = pos.y - 80 * SPRITE.mirror;
      return { top, nameY: top - 39, chipsTop: top - 57, hpTop: top - 23, hpW: 60, hpH: 6, floatY: top - 72 };
    }
    if (pos.kind === 'mob') {
      if(pos.boss){
        const top=pos.y-143;
        return {top,nameY:top-21,chipsTop:top-40,hpTop:top-12,hpW:132,hpH:8,floatY:top-50};
      }
      const top = pos.y - 61 * SPRITE.mob;
      return { top, nameY: top - 16, chipsTop: top - 33, hpTop: top - 9, hpW: 58, hpH: 5, floatY: top - 44 };
    }
    return { top: hoverY - 12, nameY: 0, chipsTop: 0, hpTop: hoverY - 25, hpW: 26, hpH: 3, floatY: hoverY - 40 };
  }
  function unitColor(u) {
    if (u.kind === 'hero' || (u.kind === 'summon' && u.summonType === 'mirror')) return (D.HERO_BY_ID[u.heroId] || D.HEROES[0]).color;
    if (u.kind === 'summon') return '#c39bff';
    return '#ef7869';
  }
  function heroLabel(u) { const h = D.HERO_BY_ID[u.heroId] || D.HEROES[0]; return u.player ? h.name : (u.ownerName || h.name); }
  function tkName(u) {
    if (!u) return '？';
    if (u.kind === 'hero') return heroLabel(u);
    if (u.kind === 'summon') return u.summonType === 'mirror' ? '镜像' : '灵蝶';
    return u.name;
  }
  function deathLabel(u) {
    if (u.kind === 'hero') return u.player ? '你的 ' + (D.HERO_BY_ID[u.heroId] || D.HEROES[0]).name : (u.ownerName || u.name);
    if (u.kind === 'summon') return u.summonType === 'mirror' ? '镜像' : '灵蝶';
    return u.name;
  }

  /* ---------------- 飘字：错开轨道 + 合并连续伤害 + 同屏上限 ---------------- */
  const FLOAT_LANES = 3;
  const FLOAT_GAP = 26;
  const FLOAT_MAX = 10;
  function floatAnchor(u, pos) {
    if (pos.kind === 'butterfly') return { x: clamp(pos.x, 20, W - 20), y: pos.y - 60 - 13 };
    const g = hudGeom(u, pos, pos.y);
    return { x: pos.x, y: g.floatY };
  }
  // opts: { size, dur, pop, vx, vy, mergeKey, val, prefix, crit }
  function addText(ab, u, pos, text, color, opts) {
    opts = opts || {};
    const uid = u ? u.uid : '_';
    const anchor = floatAnchor(u, pos);
    // 同一单位连续同类飘字：合并成一条（例如连击、灼烧、吸血）
    if (opts.mergeKey) {
      const prev = ab.texts.find((t) => t.uid === uid && t.key === opts.mergeKey && t.age < (opts.mergeWin || 0.42));
      if (prev) {
        if (opts.val != null) {
          prev.val += opts.val;
          prev.text = prev.prefix + prev.val + prev.suffix;
        }
        prev.age = Math.min(prev.age, 0.1);
        prev.dur = Math.max(prev.dur, opts.dur || 0.86);
        if (pos.kind === 'butterfly') return prev;
        if (opts.crit && !prev.crit) { prev.crit = true; prev.size = Math.max(prev.size, 19.5); prev.color = '#ffe27a'; prev.pop = 1; }
        else if ((opts.size || 14) > prev.size) { prev.size = opts.size; prev.color = color || prev.color; }
        if (opts.pop) prev.pop = Math.max(prev.pop, opts.pop);
        return prev;
      }
    }
    // 轨道分配：英雄/镜像 3 条、小怪 2 条；只要上一条还看得见，就换一条空轨道；全占则回收最旧的一条
    const maxLanes = pos.kind === 'butterfly' ? 1 : pos.kind === 'mob' ? 2 : FLOAT_LANES;
    const mine = ab.texts.filter((t) => t.uid === uid);
    const used = {};
    mine.forEach((t) => { used[t.lane] = true; });
    let lane = -1;
    for (let i = 0; i < maxLanes; i++) { if (!used[i]) { lane = i; break; } }
    if (lane < 0) {
      let oldest = null;
      mine.forEach((t) => { if (!oldest || t.age > oldest.age) oldest = t; });
      if (oldest) { const k = ab.texts.indexOf(oldest); if (k >= 0) ab.texts.splice(k, 1); lane = Math.min(oldest.lane, maxLanes - 1); }
      else lane = 0;
    }
    const slot = pos.kind === 'butterfly' ? 1 : (ab._fslot[uid] = ((ab._fslot[uid] || 0) + 1) % 3);
    const sx = [-24, 0, 24][slot];
    const t = {
      uid, lane, x: anchor.x + sx, y: anchor.y - lane * FLOAT_GAP, text: String(text), color: color || '#fff6e4',
      age: 0, dur: opts.dur || 0.86, size: opts.size || 14, pop: opts.pop || 0,
      vx: opts.vx != null ? opts.vx : (slot === 1 ? 0 : slot === 0 ? -6 : 6), vy: opts.vy != null ? opts.vy : 8,
      key: opts.mergeKey || null, prefix: opts.prefix || '', suffix: opts.suffix || '', val: opts.val || 0, crit: !!opts.crit,
    };
    if (pos.kind === 'butterfly') { t.size = Math.min(t.size, 10); t.pop = 0; }
    ab.texts.push(t);
    // 同屏最多 10 条：优先挤掉最旧的非暴击飘字
    while (ab.texts.length > FLOAT_MAX) {
      let idx = 0, best = -Infinity;
      ab.texts.forEach((q, i) => { const score = q.age - (q.crit ? 10 : 0); if (score > best) { best = score; idx = i; } });
      ab.texts.splice(idx, 1);
    }
    // 同一单位最多 4 条
    while (ab.texts.filter((q) => q.uid === uid).length > 4) {
      let idx = -1, best = -1;
      ab.texts.forEach((q, i) => { if (q.uid === uid && q.age > best) { best = q.age; idx = i; } });
      if (idx >= 0) ab.texts.splice(idx, 1);
    }
    return t;
  }

  function vis(ab, uid) {
    if (!ab.vis[uid]) {
      const u = ab.battle.unit(uid);
      ab.vis[uid] = {
        atk: 0, atkDur: 0, hurt: 0, hurtDur: 0, ult: 0, ultDur: 0, ultHitAt: 0,
        hp: u.hp, trailHp: u.hp, shield: u.shield, hpAt: 0, frozenUntil: 0, diedAt: null, phase: (Number(uid.slice(1)) || uid.length) * 2.4 % 6.28,
      };
    }
    return ab.vis[uid];
  }

  /* ---------------- 流派特效字典 ---------------- */
  // 每个流派 / 英雄普攻 / 小怪攻击各有一套颜色与形状语言（由 schoolFor 决定用哪套）
  const SCHOOLS = {
    basic:   { c1: '#ffe7a8', c2: '#e7b25a', c3: '#fff8e6' },
    ult:     { c1: '#ffe38a', c2: '#f0a93e', c3: '#fff8e0' },
    thunder: { c1: '#fff3a8', c2: '#f2c14e', c3: '#ffffff' },
    crit:    { c1: '#ffd27a', c2: '#ef5b48', c3: '#fff3c4' },
    fire:    { c1: '#ffb057', c2: '#e8522f', c3: '#ffe79a' },
    ice:     { c1: '#c9eeff', c2: '#6fb8e8', c3: '#ffffff' },
    poison:  { c1: '#cde884', c2: '#6f8f38', c3: '#f2ffc9' },
    shield:  { c1: '#d7ebfa', c2: '#6f9fd0', c3: '#ffffff' },
    heal:    { c1: '#a8efc0', c2: '#4fae78', c3: '#f0fff5' },
    counter: { c1: '#f1cda0', c2: '#a5703f', c3: '#fff0d8' },
    summon:  { c1: '#d9bcff', c2: '#9a6de0', c3: '#fbf2ff' },
    dodge:   { c1: '#c8f2e2', c2: '#6fb8a0', c3: '#ffffff' },
    econ:    { c1: '#ffe38a', c2: '#c79a35', c3: '#fff8d8' },
    // 英雄专属普攻
    star:    { c1: '#ffe89a', c2: '#a273e6', c3: '#fff8e0' }, // 哈基米：星弹
    hex:     { c1: '#ffe1a6', c2: '#c98a2e', c3: '#fff6dd' }, // Claude：六边金盾
    water:   { c1: '#9fe0ff', c2: '#3f8fe8', c3: '#f0fbff' }, // DeepSeek：海潮斩
    axe:     { c1: '#ff8a72', c2: '#e4574c', c3: '#ffe3c4' }, // Grok：X 斧
    sound:   { c1: '#ffd0dc', c2: '#f08cb0', c3: '#fff4e0' }, // MiniMax：海螺声波
    moon:    { c1: '#dfe6ff', c2: '#8fa8ea', c3: '#fffbe0' }, // Kimi：月华笛音
    // AI 梗小怪的攻击（每只一套颜色语言）
    err:     { c1: '#ff9b8a', c2: '#d93b30', c3: '#fff1ec' }, // 404 页面怪：红色 404 错误块
    limit:   { c1: '#ffd08a', c2: '#e07b1f', c3: '#fff7e0' }, // 429 限流怪：琥珀色限流闸
    glyph:   { c1: '#8ff7c8', c2: '#c05cff', c3: '#ffffff' }, // 乱码幻觉怪：绿紫故障块
    pop:     { c1: '#a8dcff', c2: '#3f7fe8', c3: '#f2fbff' }, // 上下文爆掉怪：溢出气泡
    snip:    { c1: '#eef3fa', c2: '#8a97ab', c3: '#ffffff' }, // 截断半截怪：剪刀寒光
    fake:    { c1: '#ffd98a', c2: '#b9843a', c3: '#fff6dc' }, // 套壳假货：纸箱金
    inject:  { c1: '#ffe36b', c2: '#e0483a', c3: '#fffbe0' }, // 注入小纸人：便利贴黄
    gpu:     { c1: '#ffb15c', c2: '#ff5a3d', c3: '#fff3c4' }, // 算力小贩：显卡热浪
    slam:    { c1: '#ff9b86', c2: '#c9282a', c3: '#fff0d8' }, // 过载小鬼：警报红
  };
  const POW = (id) => SCHOOLS[id] || SCHOOLS.basic;

  // 每个英雄的普通攻击：节奏、冲刺距离、飞行物样式（八人八套，动作与弹道都不同）
  const HERO_ATK = {
    gemini:   { school: 'star',   lunge: 5,  dur: 0.30, proj: 'star' },   // 原地甩出星弹
    claude:   { school: 'hex',    lunge: 13, dur: 0.42, proj: null },     // 六边金盾盾击
    chatgpt:  { school: 'ice',    lunge: 4,  dur: 0.34, proj: 'shard' },  // 双掌推冰棱
    deepseek: { school: 'water',  lunge: 16, dur: 0.26, proj: null },     // 突进海潮斩
    qwen:     { school: 'summon', lunge: 4,  dur: 0.36, proj: 'bfly' },   // 放出玉蝶
    grok:     { school: 'axe',    lunge: 15, dur: 0.36, proj: null },     // X 斧横斩
    minimax:  { school: 'sound',  lunge: 2,  dur: 0.34, proj: 'sound' },  // 海螺声波
    kimi:     { school: 'moon',   lunge: 3,  dur: 0.38, proj: 'moon' },   // 笛音月牙
  };
  // 小怪各自的攻击方式（动作时长 0.56-0.62s，够看清起手→出手→收势）
  const MOB_ATK = {
    err:    { school: 'err',    lunge: 0,  dur: 0.62, hurt: 0.50, proj: 'err' },    // 404 页面怪：甩出一张 404 错误页
    limit:  { school: 'limit',  lunge: 10, dur: 0.60, hurt: 0.52, proj: null },     // 429 限流怪：横闸拍人
    glyph:  { school: 'glyph',  lunge: 0,  dur: 0.66, hurt: 0.48, proj: 'glyph' },  // 乱码幻觉怪：喷乱码块
    burn:   { school: 'fire',   lunge: 0,  dur: 0.64, hurt: 0.46, proj: 'flame' },  // token 燃烧怪：喷烧着的 token
    pop:    { school: 'pop',    lunge: 8,  dur: 0.68, hurt: 0.54, proj: null },     // 上下文爆掉怪：肚皮压爆
    snip:   { school: 'snip',   lunge: 11, dur: 0.58, hurt: 0.44, proj: null },     // 截断半截怪：大剪刀剪一刀
    fake:   { school: 'fake',   lunge: 9,  dur: 0.66, hurt: 0.52, proj: null },     // 套壳假货：举「自研」章砸下
    inject: { school: 'inject', lunge: 0,  dur: 0.58, hurt: 0.46, proj: 'note' },   // 注入小纸人：甩出指令便利贴
    gpu:    { school: 'gpu',    lunge: 0,  dur: 0.64, hurt: 0.50, proj: 'heat' },   // 算力小贩：吹出显卡热浪
    slam:   { school: 'slam',   lunge: 8,  dur: 0.66, hurt: 0.56, proj: null },     // 过载小鬼：抱服务器砸地
    sweep:  { school: 'slam',   lunge: 10, dur: 0.58, hurt: 0.50, proj: null },     // 兜底
  };
  const SAY_DUR = 3.6, ENTER_FRONT = 0.24, ENTER_FR = 0.075, SETTLE_FR = 0.075, MOB_DOWN_DUR = 0.40, MOB_DOWN_HOLD = 0.18, MOB_FADE = 0.24;
  // 结算前留出时间：等命中延迟事件（伤害/受击/死亡）落地、双方当前动作（受击/出手/大招）播完，再开始 t1→t8 结算转身
  const SETTLE_PRE_MIN = 0.10, SETTLE_PRE_MAX = 2.20, SETTLE_FRONT_HOLD = 0.76;
  const HERO_ULT_SCHOOL = { gemini: 'star', claude: 'hex', chatgpt: 'ice', deepseek: 'water', qwen: 'summon', grok: 'axe', minimax: 'sound', kimi: 'moon' };
  const LABEL_SCHOOL = {
    '星弹': 'star', '霜语': 'ice', '冰晶': 'ice', '深度求索': 'water', '重击': 'hex', '万相开源': 'summon',
    'X 审判': 'axe', 'X 追击': 'axe', 'X 标记': 'axe', '海螺声波': 'sound', '回声': 'sound', '月光': 'moon',
    '毒爆': 'poison', '连击': 'thunder', '反击': 'counter', '破盾反震': 'shield', '大招追击': 'ult',
  };
  // 主修流派 → 特效语言（basic = 跟随角色专属普攻；ult = 金色星环）
  const ARCH_SCHOOL = { burn: 'fire', freeze: 'ice', poison: 'poison', shield: 'shield', heal: 'heal', summon: 'summon', dodge: 'dodge', econ: 'econ', crit: 'crit', counter: 'counter', basic: null, ult: 'ult' };

  function atkMetaOf(u) {
    if (!u) return HERO_ATK.gemini;
    if (u.kind === 'mob') return MOB_ATK[u.atkStyle] || MOB_ATK.sweep;
    if (u.kind === 'summon') return u.summonType === 'mirror' ? HERO_ATK.gemini : { school: 'summon', lunge: 7, dur: 0.24, proj: 'bfly' };
    return HERO_ATK[u.heroId] || HERO_ATK.gemini;
  }
  // 决定一次攻击 / 伤害用哪套流派特效
  function schoolFor(src, tgt, e) {
    const cat = e.category || 'basic';
    if (cat === 'poison') return 'poison';
    if (cat === 'burn') return 'fire';
    if (cat === 'thorns') return 'counter';
    if (cat === 'critExtra') return 'crit';
    if (cat === 'burst') return 'shield';
    const label = e.label || '';
    if (cat === 'counter') return LABEL_SCHOOL[label] || 'counter';
    if (LABEL_SCHOOL[label]) return LABEL_SCHOOL[label];
    if (!src) return 'basic';
    if (src.kind === 'mob') return (MOB_ATK[src.atkStyle] || MOB_ATK.sweep).school;
    if (src.kind === 'summon') return src.summonType === 'mirror' ? 'star' : 'summon';
    const meta = HERO_ATK[src.heroId] || HERO_ATK.gemini;
    if (cat === 'ult') return HERO_ULT_SCHOOL[src.heroId] || 'ult';
    const st = src.stats || {};
    if (cat === 'extra') {
      if (st.poisonStacks > 0) return 'poison';
      if (st.burnStacks > 0) return 'fire';
      if (st.freezeChance > 0) return 'ice';
      return 'thunder'; // 连击 / 追加攻击：金色雷光
    }
    if (st.poisonStacks > 0) return 'poison';
    if (st.burnStacks > 0) return 'fire';
    if (st.freezeChance > 0) return 'ice';
    const ma = src.mainArch;
    if (!ma || ma === 'basic') return meta.school;
    return ARCH_SCHOOL[ma] || meta.school;
  }
  function impactShape(school, cat, crit) {
    if (crit && school !== 'axe' && school !== 'blade' && school !== 'sweep') return 'burst';
    switch (school) {
      case 'fire': return 'flame';
      case 'ice': return 'shard';
      case 'poison': return 'bubble';
      case 'thunder': return 'bolt';
      case 'shield': return 'hex';
      case 'heal': return 'plus';
      case 'summon': return 'bfly';
      case 'econ': return 'coin';
      case 'star': return 'star';
      case 'hex': return 'hex';
      case 'water': return 'drop';
      case 'axe': return 'slash';
      case 'sound': return 'wave';
      case 'moon': return 'moon';
      case 'blade': return 'slash';
      case 'sugar': return 'wave';
      case 'light': return 'burst';
      case 'smash': return 'smash';
      case 'sweep': return 'slash';
      case 'err': return 'smash';
      case 'limit': return 'slash';
      case 'glyph': return 'burst';
      case 'pop': return 'burst';
      case 'snip': return 'slash';
      case 'fake': return 'smash';
      case 'inject': return 'burst';
      case 'gpu': return 'flame';
      case 'slam': return 'smash';
      case 'counter': return 'arc';
      case 'crit': return 'burst';
      default: return cat === 'ult' ? 'burst' : 'star';
    }
  }

  /* ---------------- 特效元素 ---------------- */
  function addParticles(ab, x, y, color, count, spread, opts) {
    opts = opts || {};
    const shape = opts.shape || 'px';
    const cols = Array.isArray(color) ? color : [color];
    for (let i = 0; i < count; i++) {
      const a = opts.angle != null ? opts.angle + (Math.random() - 0.5) * (opts.arc || Math.PI * 2) : Math.random() * Math.PI * 2;
      const sp = (opts.speed != null ? opts.speed : 25) + Math.random() * (spread || 70);
      const life = (opts.life || 0.34) + Math.random() * (opts.lifeRand != null ? opts.lifeRand : 0.3);
      ab.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (opts.vy0 || 0), life, max: life,
        size: opts.size || (Math.random() < 0.35 ? 3 : 2), color: cols[i % cols.length], shape,
        grav: opts.grav != null ? opts.grav : 130, drag: opts.drag != null ? opts.drag : 1.2, ph: Math.random() * 6.28,
      });
    }
    if (ab.particles.length > 170) ab.particles.splice(0, ab.particles.length - 170);
  }
  function spawnImpactParticles(ab, school, pos, crit, cat, dir) {
    const x = pos.x, y = chestY(pos), n = crit ? 8 : (cat === 'ult' ? 9 : 5);
    switch (school) {
      case 'fire': addParticles(ab, x, y + 6, ['#ffb057', '#ffe79a', '#e8522f'], n, 70, { shape: 'ember', grav: -30, vy0: -24, life: 0.42, lifeRand: 0.3 }); break;
      case 'ice': addParticles(ab, x, y, ['#c9eeff', '#ffffff', '#6fb8e8'], n, 85, { shape: 'shard', grav: 90, life: 0.32, lifeRand: 0.25 }); break;
      case 'poison': addParticles(ab, x, y + 6, ['#cde884', '#8aa85a', '#f2ffc9'], n, 40, { shape: 'bubble', grav: -30, vy0: -18, life: 0.5, lifeRand: 0.3 }); break;
      case 'thunder': addParticles(ab, x, y, ['#fff3a8', '#ffffff'], n, 95, { shape: 'spark', grav: 0, life: 0.22, lifeRand: 0.12, drag: 2.4 }); break;
      case 'shield': addParticles(ab, x, y, ['#d7ebfa', '#ffffff', '#8fb8de'], n, 60, { shape: 'px', grav: 30, life: 0.3, lifeRand: 0.2 }); break;
      case 'heal': addParticles(ab, x, y + 6, ['#a8efc0', '#f0fff5'], n, 30, { shape: 'plus', grav: -42, vy0: -18, life: 0.55, lifeRand: 0.2 }); break;
      case 'summon': addParticles(ab, x, y, ['#d9bcff', '#fbf2ff'], n, 60, { shape: 'bfly', grav: -16, life: 0.55, lifeRand: 0.25 }); break;
      case 'econ': addParticles(ab, x, y, ['#ffe38a', '#fff8d8'], n, 60, { shape: 'coin', grav: 40, life: 0.45, lifeRand: 0.2 }); break;
      case 'sound': addParticles(ab, x, y, ['#ffd0dc', '#f08cb0', '#fff4e0'], n, 50, { shape: 'note', grav: -22, life: 0.5, lifeRand: 0.25 }); break;
      case 'moon': addParticles(ab, x, y, ['#dfe6ff', '#fffbe0', '#8fa8ea'], n, 50, { shape: 'spark', grav: -10, life: 0.45, lifeRand: 0.2 }); break;
      case 'sugar': addParticles(ab, x, y, ['#ffe08a', '#d98f2b', '#fff6d8'], n, 60, { shape: 'px', grav: 110, life: 0.35, lifeRand: 0.2 }); break;
      case 'light': addParticles(ab, x, y, ['#fff0b8', '#ffffff', '#e8a33e'], n, 80, { shape: 'spark', grav: 0, life: 0.3, lifeRand: 0.15 }); break;
      case 'water': addParticles(ab, x, y, ['#9fe0ff', '#f0fbff', '#3f8fe8'], n, 80, { shape: 'px', grav: 150, life: 0.34, lifeRand: 0.2 }); break;
      case 'axe': addParticles(ab, x, y, ['#ff8a72', '#ffe3c4', '#e4574c'], n, 90, { shape: 'spark', grav: 40, life: 0.3, lifeRand: 0.18 }); break;
      case 'star': addParticles(ab, x, y, ['#ffe89a', '#fff8e0', '#a273e6'], n, 75, { shape: 'spark', grav: 20, life: 0.32, lifeRand: 0.2 }); break;
      case 'hex': addParticles(ab, x, y, ['#ffe1a6', '#fff6dd', '#c98a2e'], n, 65, { shape: 'px', grav: 60, life: 0.32, lifeRand: 0.2 }); break;
      case 'err': addParticles(ab, x, y, ['#ff9b8a', '#fff1ec', '#d93b30'], n, 70, { shape: 'px', grav: 140, life: 0.36, lifeRand: 0.22 }); break;
      case 'limit': addParticles(ab, x, y, ['#ffd08a', '#fff7e0', '#e07b1f'], n, 60, { shape: 'spark', grav: 60, life: 0.3, lifeRand: 0.2 }); break;
      case 'glyph': addParticles(ab, x, y, ['#8ff7c8', '#c05cff', '#ffffff'], n, 85, { shape: 'px', grav: 30, life: 0.42, lifeRand: 0.3 }); break;
      case 'pop': addParticles(ab, x, y, ['#a8dcff', '#f2fbff', '#3f7fe8'], n, 90, { shape: 'px', grav: 90, life: 0.38, lifeRand: 0.25 }); break;
      case 'snip': addParticles(ab, x, y, ['#eef3fa', '#ffffff', '#8a97ab'], n, 95, { shape: 'spark', grav: 20, life: 0.26, lifeRand: 0.16, drag: 2.2 }); break;
      case 'fake': addParticles(ab, x, y, ['#ffd98a', '#b9843a', '#fff6dc'], n, 75, { shape: 'px', grav: 150, life: 0.4, lifeRand: 0.22 }); break;
      case 'inject': addParticles(ab, x, y, ['#ffe36b', '#fffbe0', '#e0483a'], n, 70, { shape: 'px', grav: 50, life: 0.45, lifeRand: 0.25 }); break;
      case 'gpu': addParticles(ab, x, y + 4, ['#ffb15c', '#fff3c4', '#ff5a3d'], n, 75, { shape: 'ember', grav: -34, vy0: -22, life: 0.42, lifeRand: 0.3 }); break;
      case 'slam': addParticles(ab, x, y, ['#ff9b86', '#fff0d8', '#c9282a'], n, 85, { shape: 'spark', grav: 50, life: 0.3, lifeRand: 0.18 }); break;
      default: addParticles(ab, x, y, [POW(school).c1, POW(school).c3], n, 60, { shape: 'px', life: 0.3 });
    }
  }
  function addRing(ab, x, y, r0, r1, color, dur) { ab.rings.push({ x, y, r0, r1, color: color || '#ffe4a6', age: 0, dur: dur || 0.5 }); if (ab.rings.length > 24) ab.rings.splice(0, ab.rings.length - 24); }
  // 命中 / 技能的有形特效（优先绘制 assets/effects/ 6 帧序列图，未加载完时无缝回退矢量）
  const FX_VER = 'v=46';
  const FX_NAMES = [
    'butterfly', 'charge', 'coin', 'counter', 'crit', 'dodge',
    'explosion', 'fire', 'heal', 'ice', 'lightning', 'magic-circle',
    'poison', 'shield', 'slash', 'soundwave', 'star', 'x-mark',
  ];
  const _fxBank = {};
  let _fxPreloaded = false;
  function preloadEffect(name) {
    if (!name || _fxBank[name]) return _fxBank[name] || null;
    const arr = _fxBank[name] = [];
    for (let i = 1; i <= 6; i++) {
      const im = new Image();
      im.decoding = 'async';
      im.src = 'assets/effects/' + name + '/' + name + '_' + i + '.webp?' + FX_VER;
      arr.push(im);
    }
    return arr;
  }
  function preloadEffects() {
    if (_fxPreloaded) return;
    _fxPreloaded = true;
    FX_NAMES.forEach(preloadEffect);
  }
  function fxFrameOf(name, t) {
    const arr = preloadEffect(name);
    if (!arr) return null;
    const idx = Math.min(arr.length - 1, Math.floor(clamp(t, 0, 0.9999) * arr.length));
    const im = arr[idx];
    return (im && im.complete && im.naturalWidth > 0) ? im : null;
  }
  function effectNameForBurst(f) {
    if (f.fx) return f.fx;
    if (f.school === 'fire' || f.shape === 'flame') return 'fire';
    if (f.school === 'ice' || f.shape === 'shard') return 'ice';
    if (f.school === 'poison' || f.shape === 'bubble') return 'poison';
    if (f.school === 'thunder' || f.shape === 'bolt') return 'lightning';
    if (f.school === 'shield' || (f.shape === 'hex' && f.school !== 'hex')) return 'shield';
    if (f.school === 'heal' || f.shape === 'plus') return 'heal';
    if (f.school === 'summon' || f.shape === 'bfly') return 'butterfly';
    if (f.school === 'econ' || f.shape === 'coin') return 'coin';
    if (f.school === 'dodge' || f.shape === 'wisp') return 'dodge';
    if (f.school === 'counter' || (f.shape === 'arc' && f.school !== 'axe')) return 'counter';
    if (f.school === 'sound' || f.shape === 'wave') return 'soundwave';
    if (f.shape === 'rise') return 'magic-circle';
    if (f.shape === 'hex' && f.school === 'hex') return 'charge';
    if (f.shape === 'arc' && f.school === 'axe') return 'x-mark';
    if (f.crit || f.school === 'crit') return 'crit';
    if (f.shape === 'star' || f.school === 'star') return 'star';
    if (f.shape === 'slash') return 'slash';
    if (f.shape === 'burst' || f.shape === 'smash') return 'explosion';
    return null;
  }
  function addBurst(ab, shape, x, y, opts) {
    opts = opts || {};
    const school = opts.school || shape;
    const sc = POW(school);
    const f = {
      shape, school, fx: opts.fx || null, x, y, age: 0, dur: opts.dur || 0.42, c1: opts.c1 || sc.c1, c2: opts.c2 || sc.c2, c3: opts.c3 || sc.c3,
      r: opts.r || 26, ang: opts.ang != null ? opts.ang : 0, dir: opts.dir || 1, crit: !!opts.crit, big: !!opts.big,
      seed: Math.random() * 6.28, x0: opts.x0, y0: opts.y0,
    };
    ab.bursts.push(f);
    if (ab.bursts.length > 36) ab.bursts.splice(0, ab.bursts.length - 36);
    return f;
  }
  function addBolt(ab, s, t, col, w, kind, crit, arc, style, dur) {
    ab.bolts.push({
      x0: s.x, y0: s.y, x1: t.x, y1: t.y, t: 0, dur: dur || (kind === 'ult' ? 0.16 : style === 'light' ? 0.2 : 0.12),
      col, w, kind, crit, arc: arc != null ? arc : (Math.random() - 0.5) * 22, style: style || 'basic', seed: Math.random() * 6.28,
    });
    if (ab.bolts.length > 44) ab.bolts.splice(0, ab.bolts.length - 44);
  }

  /* ---------------- 技能释放（大招）专属演出 ---------------- */
  // 角色主修 / 属性对应的特效语言：毒 / 火 / 冰优先（普攻也吃这套），否则看主修流派
  function archSchoolOf(u) {
    if (!u || u.kind === 'mob') return null;
    const st = u.stats || {};
    if (st.poisonStacks > 0) return 'poison';
    if (st.burnStacks > 0) return 'fire';
    if (st.freezeChance > 0) return 'ice';
    const ma = u.mainArch;
    if (!ma || ma === 'basic' || ma === 'neutral') return null;
    return ARCH_SCHOOL[ma] || null;
  }

  // 施法时绕身的流派光环：火焰 / 冰晶 / 雷弧 / 毒泡 / 护盾 / 回复 / 蝶群 / 闪避 / 金币 / 反击 / 星环
  function drawSchoolAura(ctx, ab, u, pos, el, total) {
    const sch = archSchoolOf(u);
    if (!sch) return;
    const sc = POW(sch);
    const grow = clamp(el / 0.26, 0, 1) * clamp((total - el) / 0.32, 0, 1);
    if (grow <= 0.02) return;
    const t = ab.vt;
    ctx.save();
    ctx.globalAlpha *= 0.92 * grow;
    ctx.lineCap = 'round';
    // 脚下法环
    ctx.strokeStyle = sc.c2; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 4, 38 + 4 * Math.sin(t * 6), 11, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = sc.c1; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 4, 29 - 3 * Math.sin(t * 6), 8, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = t * 2.2 + i * Math.PI / 3;
      const ox = pos.x + Math.cos(a) * 36, oy = pos.y - 38 + Math.sin(a) * 30;
      ctx.save(); ctx.translate(ox, oy);
      switch (sch) {
        case 'fire': {
          const h = 9 + 3 * Math.sin(t * 12 + i * 2);
          ctx.fillStyle = sc.c2; ctx.beginPath(); ctx.ellipse(0, 0, 4, h, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = sc.c1; ctx.beginPath(); ctx.ellipse(0, 2, 2.4, h * 0.6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = sc.c3; ctx.fillRect(-1, 2, 2, 3);
          break;
        }
        case 'ice': {
          ctx.rotate(a);
          ctx.fillStyle = sc.c2; ctx.fillRect(-1.5, -7, 3, 14);
          ctx.fillStyle = sc.c1; ctx.fillRect(-1, -5.5, 2, 11);
          ctx.fillStyle = sc.c3; ctx.fillRect(-0.7, -2, 1.4, 5);
          break;
        }
        case 'poison': {
          const rr = 3 + (i % 2) * 1.5;
          ctx.strokeStyle = sc.c1; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(0, Math.sin(t * 4 + i) * 4, rr, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = sc.c3; ctx.fillRect(-0.8, -0.8, 1.6, 1.6);
          break;
        }
        case 'thunder': case 'crit': {
          ctx.strokeStyle = sc.c1; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(0, 0); ctx.lineTo(-3, 2); ctx.lineTo(5, 7); ctx.stroke();
          ctx.strokeStyle = sc.c3; ctx.lineWidth = 1; ctx.stroke();
          break;
        }
        case 'shield': {
          ctx.rotate(a * 0.5);
          ctx.strokeStyle = sc.c1; ctx.lineWidth = 2; hexPath(ctx, 0, 0, 8, 0); ctx.stroke();
          ctx.fillStyle = sc.c2; ctx.globalAlpha *= 0.35; hexPath(ctx, 0, 0, 6, 0); ctx.fill();
          break;
        }
        case 'heal': {
          ctx.fillStyle = (i % 2) ? sc.c1 : sc.c3;
          ctx.fillRect(-3, -1, 7, 2); ctx.fillRect(-1, -3, 2, 7);
          break;
        }
        case 'summon': {
          const flap = 0.5 + 0.5 * Math.sin(t * 16 + i * 2);
          ctx.fillStyle = i % 2 ? sc.c1 : sc.c2;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-7 * flap, -6); ctx.lineTo(-7 * flap, 2); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7 * flap, -6); ctx.lineTo(7 * flap, 2); ctx.closePath(); ctx.fill();
          ctx.fillStyle = sc.c3; ctx.fillRect(-0.8, -2, 1.6, 5);
          break;
        }
        case 'dodge': {
          ctx.strokeStyle = sc.c1; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-6, -7); ctx.lineTo(5, 7); ctx.stroke();
          ctx.globalAlpha *= 0.5; ctx.beginPath(); ctx.moveTo(-11, -4); ctx.lineTo(0, 10); ctx.stroke();
          break;
        }
        case 'econ': {
          ctx.fillStyle = i % 2 ? sc.c1 : sc.c2; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = sc.c3; ctx.fillRect(-1, -2, 2, 4);
          break;
        }
        case 'counter': {
          ctx.rotate(-0.5); ctx.strokeStyle = sc.c1; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(0, 0, 8, 0.4, 2.4); ctx.stroke();
          break;
        }
        default: {
          ctx.rotate(a); ctx.fillStyle = i % 2 ? sc.c1 : sc.c3;
          starPath(ctx, 0, 0, 7, 0.42, 4, 0); ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // 英雄专属大招演出：施法期间画在角色身后（和 ult 动作帧同一时间轴）
  function drawUltCast(ctx, ab, u, pos, v) {
    const um = G.ART.heroAnimMeta(u.heroId, 'ult');
    const total = um.total || um.dur;
    const el = total - v.ult;
    if (el < 0 || el > total) return;
    const turnIn = um.turnIn || 0;
    const hitT = turnIn + um.dur * (um.hit != null ? um.hit : 0.45);
    const rel = clamp((el - (hitT - 0.14)) / 0.26, 0, 1);   // 出手进度 0→1
    const after = clamp((el - hitT) / 0.4, 0, 1);          // 出手后余韵
    const fade = clamp(el / 0.12, 0, 1) * clamp((total - el) / 0.26, 0, 1);
    const cx = pos.x, cy = pos.y - 70, t = ab.vt;
    const dir = u.side === 'left' ? 1 : -1;
    ctx.save();
    ctx.globalAlpha *= fade;
    switch (u.heroId) {
      case 'gemini': {
        // 双子星：两颗星珠绕身 + 旋转星环 + 出手时大星爆
        ctx.save(); ctx.translate(cx, cy - 6);
        ctx.globalAlpha *= 0.55; ctx.strokeStyle = '#ffe89a'; ctx.lineWidth = 2;
        starPath(ctx, 0, 0, 46 + 5 * Math.sin(t * 5), 0.78, 8, t * 0.9); ctx.stroke();
        ctx.globalAlpha *= 0.7; ctx.strokeStyle = '#a273e6'; ctx.lineWidth = 1.4;
        starPath(ctx, 0, 0, 36 + 4 * Math.sin(t * 5 + 1), 0.78, 8, -t * 1.1); ctx.stroke();
        ctx.restore();
        for (let i = 0; i < 2; i++) {
          const a = t * 3.4 + i * Math.PI;
          const ox = cx + Math.cos(a) * 42, oy = cy - 12 + Math.sin(a) * 18;
          ctx.save(); ctx.translate(ox, oy); ctx.rotate(a * 0.7);
          ctx.globalAlpha *= 0.4; ctx.fillStyle = i ? '#ffe89a' : '#c7a2ff';
          ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha *= 2.2; ctx.fillStyle = i ? '#ffe89a' : '#e2c8ff';
          starPath(ctx, 0, 0, 9 + 1.5 * Math.sin(t * 9 + i), 0.4, 4, 0); ctx.fill();
          ctx.fillStyle = '#fffbe8'; starPath(ctx, 0, 0, 4, 0.4, 4, 0); ctx.fill();
          ctx.restore();
        }
        if (rel > 0 && after < 1) {
          ctx.save(); ctx.translate(cx, cy - 10); ctx.rotate(t * 1.4);
          ctx.globalAlpha *= (1 - after) * 0.85; ctx.fillStyle = '#ffe89a';
          starPath(ctx, 0, 0, 30 + 34 * rel, 0.46, 4, 0); ctx.fill();
          ctx.fillStyle = '#fffbe8'; starPath(ctx, 0, 0, (30 + 34 * rel) * 0.55, 0.46, 4, 0.4); ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'claude': {
        // 深度思考：头顶悬起六边金盾 → 护盾罩体 + 砸击波纹
        const sy = pos.y - 114 - 4 * Math.sin(t * 4);
        ctx.save(); ctx.translate(cx, sy); ctx.rotate(Math.sin(t * 2) * 0.25);
        const hr = 17 + 3 * Math.sin(t * 6) + rel * 4;
        ctx.globalAlpha *= 0.32; ctx.fillStyle = '#ffe1a6'; hexPath(ctx, 0, 0, hr, Math.PI / 6); ctx.fill();
        ctx.globalAlpha *= 2.4; ctx.strokeStyle = '#ffe1a6'; ctx.lineWidth = 2.6; hexPath(ctx, 0, 0, hr, Math.PI / 6); ctx.stroke();
        ctx.strokeStyle = '#c98a2e'; ctx.lineWidth = 1.2; hexPath(ctx, 0, 0, hr * 0.62, Math.PI / 6); ctx.stroke();
        ctx.restore();
        ctx.save(); ctx.globalAlpha *= 0.5 + 0.2 * Math.sin(t * 8);
        ctx.strokeStyle = '#ffe1a6'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(cx, sy + 18); ctx.lineTo(cx, cy - 6); ctx.stroke(); ctx.restore();
        if (rel > 0) {
          ctx.save(); ctx.translate(cx, cy);
          ctx.globalAlpha *= (1 - after * 0.7) * 0.8; ctx.strokeStyle = '#ffe1a6'; ctx.lineWidth = 3;
          hexPath(ctx, 0, 0, 30 + 22 * rel, Math.PI / 6); ctx.stroke();
          ctx.strokeStyle = '#fff6dd'; ctx.lineWidth = 1.2; hexPath(ctx, 0, 0, 24 + 16 * rel, Math.PI / 6); ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'chatgpt': {
        // 霜语回响：背后张开的冰晶翼 → 向前吹出的霜息
        const open = 0.3 + 0.7 * rel;
        ctx.save(); ctx.translate(cx - dir * 8, cy - 4);
        for (let i = 0; i < 5; i++) {
          const ang = (-1.0 + i * 0.48) * open - (dir < 0 ? Math.PI : 0);
          const len = 22 + (i === 1 || i === 3 ? 12 : 4) + rel * 10;
          ctx.save(); ctx.rotate(ang * (dir > 0 ? 1 : 1));
          ctx.globalAlpha *= 0.85; ctx.fillStyle = '#c9eeff';
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(5, -len * 0.42); ctx.lineTo(2, -len); ctx.lineTo(-2, -len); ctx.lineTo(-5, -len * 0.42); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(2, -len * 0.46); ctx.lineTo(0, -len * 0.9); ctx.lineTo(-2, -len * 0.46); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#6fb8e8'; ctx.fillRect(-0.8, -len * 0.8, 1.6, len * 0.55);
          ctx.restore();
        }
        ctx.restore();
        if (rel > 0.05) {
          const L = 46 + 34 * clamp(rel + after * 0.35, 0, 1);
          const bx = cx + dir * 12, by = cy - 10;
          ctx.save(); ctx.translate(bx, by); ctx.scale(dir, 1);
          ctx.globalAlpha *= (1 - after * 0.85) * 0.8;
          for (let k = 0; k < 3; k++) {
            ctx.fillStyle = k === 1 ? '#ffffff' : '#c9eeff';
            ctx.beginPath(); ctx.moveTo(2, -3 - k * 1.5); ctx.lineTo(L * (1 - k * 0.12), -12 - k * 5); ctx.lineTo(L * (1 - k * 0.12), 8 + k * 5); ctx.lineTo(2, 3 + k * 1.5); ctx.closePath(); ctx.globalAlpha *= 0.5; ctx.fill(); ctx.globalAlpha /= 0.5;
          }
          ctx.strokeStyle = '#6fb8e8'; ctx.lineWidth = 1.2;
          for (let i = 0; i < 3; i++) { const yy = -8 + i * 8; ctx.beginPath(); ctx.moveTo(6, yy); ctx.lineTo(L * 0.9, yy * 1.6); ctx.stroke(); }
          ctx.restore();
        }
        break;
      }
      case 'deepseek': {
        // 深度求索：绕身水环 + 身前连续三道浪斩
        ctx.save(); ctx.translate(cx, cy);
        for (let i = 0; i < 2; i++) {
          ctx.save(); ctx.rotate(t * (i ? -2.4 : 2.4));
          ctx.globalAlpha *= 0.75; ctx.fillStyle = i ? '#9fe0ff' : '#3f8fe8';
          crescentPath(ctx, 0, -30 - i * 7, 13 + 2 * Math.sin(t * 5 + i)); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        if (rel > 0) {
          for (let i = 0; i < 3; i++) {
            const p = clamp(rel + after * 0.7 - i * 0.14, 0, 1);
            if (p <= 0) continue;
            ctx.save(); ctx.translate(cx + dir * (10 + 30 * p + i * 8), cy - 4 + (i - 1) * 8);
            ctx.scale(dir, 1); ctx.rotate(-0.2 + i * 0.2);
            ctx.globalAlpha *= (1 - p * 0.55) * 0.85; ctx.fillStyle = i === 1 ? '#f0fbff' : '#9fe0ff';
            crescentPath(ctx, 0, 0, 14 + 8 * p); ctx.fill();
            ctx.restore();
          }
        }
        break;
      }
      case 'qwen': {
        // 万相开源：螺旋上升的蝶群 + 旋转水袖光带
        ctx.save(); ctx.translate(cx, cy);
        for (let i = 0; i < 2; i++) {
          ctx.save(); ctx.rotate(t * (i ? 2.6 : -2.6));
          ctx.globalAlpha *= 0.4; ctx.strokeStyle = i ? '#fbf2ff' : '#d9bcff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(0, 0, 34 + 4 * Math.sin(t * 4 + i), 13, 0, 0.2, Math.PI * 1.6); ctx.stroke();
          ctx.restore();
        }
        for (let i = 0; i < 8; i++) {
          const a = t * 3.2 + i * Math.PI / 4;
          const rr = 30 + 10 * Math.sin(t * 2 + i * 1.1) + rel * 8;
          const ox = Math.cos(a) * rr, oy = Math.sin(a) * rr * 0.62 - 6 - i * 1.5;
          const flap = 0.5 + 0.5 * Math.sin(t * 18 + i * 2);
          ctx.save(); ctx.translate(ox, oy); ctx.rotate(a + Math.PI / 2);
          ctx.globalAlpha *= 0.95; ctx.fillStyle = i % 2 ? '#fbf2ff' : '#d9bcff';
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-6 * flap, -6); ctx.lineTo(-6 * flap, 2); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6 * flap, -6); ctx.lineTo(6 * flap, 2); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#9a6de0'; ctx.fillRect(-0.7, -2, 1.4, 4.5);
          ctx.restore();
        }
        ctx.restore();
        if (rel > 0 && after < 1) {
          ctx.save(); ctx.translate(cx, cy - 4);
          ctx.globalAlpha *= (1 - after) * 0.7; ctx.strokeStyle = '#fbf2ff'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.ellipse(0, 0, 20 + 38 * rel, 9 + 16 * rel, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'grok': {
        // X 审判：背后浮起的红色 X 刑印 + 出手时的地面裂纹
        const xs = 22 + 16 * rel;
        ctx.save(); ctx.translate(cx, cy - 6); ctx.globalAlpha *= 0.55 + 0.35 * rel;
        ctx.strokeStyle = '#e4574c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-xs, -xs); ctx.lineTo(xs, xs); ctx.moveTo(xs, -xs); ctx.lineTo(-xs, xs); ctx.stroke();
        ctx.strokeStyle = '#ffb4a4'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(-xs, -xs); ctx.lineTo(xs, xs); ctx.moveTo(xs, -xs); ctx.lineTo(-xs, xs); ctx.stroke();
        ctx.restore();
        if (rel > 0.55) {
          const q = (rel - 0.55) / 0.45;
          ctx.save(); ctx.translate(pos.x, pos.y - 3); ctx.globalAlpha *= (1 - q * 0.5) * 0.9;
          ctx.strokeStyle = '#ff8a72'; ctx.lineWidth = 2; ctx.lineCap = 'round';
          for (let i = 0; i < 7; i++) {
            const a = -0.2 + i * 0.55 + 0.1 * Math.sin(i * 2.1);
            const r0 = 12 + q * 12, r1 = 30 + q * 30 + (i % 2) * 8;
            ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.3); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.3); ctx.stroke();
          }
          ctx.restore();
        }
        break;
      }
      case 'minimax': {
        // 海螺回声：喇叭口前推出的三圈声波 + 音符
        const mx = cx + dir * 14, my = cy - 8;
        if (rel > 0) {
          ctx.save(); ctx.translate(mx, my); ctx.scale(dir, 1);
          for (let i = 0; i < 4; i++) {
            const p = clamp(rel * 0.7 + after * 0.7 - i * 0.1, 0, 1);
            if (p <= 0) continue;
            const rr = 16 + p * 62 + i * 10;
            ctx.globalAlpha *= 0.85; ctx.strokeStyle = i % 2 ? '#ffd0dc' : '#f08cb0'; ctx.lineWidth = 3.2 - i * 0.5; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.arc(0, 0, rr, -0.8, 0.8); ctx.stroke();
            ctx.strokeStyle = '#fff4e0'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, rr, -0.62, 0.62); ctx.stroke();
            ctx.globalAlpha /= 0.85;
          }
          ctx.restore();
          for (let i = 0; i < 3; i++) {
            const p = clamp(rel * 0.8 + after * 0.6, 0, 1);
            const nx = mx + dir * (26 + i * 16 + p * 30), ny = my - 12 - i * 7 - Math.sin(t * 6 + i) * 4;
            ctx.save(); ctx.translate(nx, ny); ctx.rotate(Math.sin(t * 5 + i) * 0.3); ctx.globalAlpha *= (1 - p * 0.6) * 0.9;
            ctx.fillStyle = '#fff4e0'; ctx.fillRect(-1.5, -2, 4, 3); ctx.fillRect(2, -7, 1.6, 6); ctx.fillRect(3, -7, 2, 1.6);
            ctx.restore();
          }
        }
        break;
      }
      case 'kimi': {
        // 月下长笛：身后升起的大月牙 + 月光 + 飘起的音符
        const mr = 24 + 3 * Math.sin(t * 3) + rel * 3;
        ctx.save(); ctx.translate(cx - dir * 4, cy - 24 - 4 * Math.sin(t * 1.6));
        ctx.globalAlpha *= 0.2; ctx.fillStyle = '#dfe6ff'; ctx.beginPath(); ctx.arc(0, 0, mr + 6, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha *= 4.2; ctx.fillStyle = '#dfe6ff'; crescentPath(ctx, 0, 0, mr); ctx.fill();
        ctx.fillStyle = '#fffbe0'; crescentPath(ctx, -1.5, -1.5, mr * 0.72); ctx.fill();
        ctx.restore();
        ctx.save(); ctx.translate(cx, cy - 4); ctx.globalAlpha *= 0.32;
        for (let i = 0; i < 3; i++) {
          ctx.save(); ctx.rotate((i - 1) * 0.34 + Math.sin(t * 1.4) * 0.08);
          ctx.fillStyle = '#fffbe0'; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(3, -90 - 14 * rel); ctx.lineTo(-3, -90 - 14 * rel); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        for (let i = 0; i < 5; i++) {
          const p = ((t * 0.5 + i * 0.27) % 1);
          const nx = cx + (i - 2) * 13 + Math.sin(t * 2 + i * 1.7) * 6;
          const ny = cy + 12 - p * 56;
          ctx.save(); ctx.translate(nx, ny); ctx.rotate(Math.sin(t * 3 + i) * 0.3);
          ctx.globalAlpha *= Math.sin(p * Math.PI) * 0.9; ctx.fillStyle = i % 2 ? '#dfe6ff' : '#fffbe0';
          ctx.fillRect(-1.5, -2, 4, 3); ctx.fillRect(2, -7, 1.6, 6); ctx.fillRect(3, -7, 2, 1.6);
          ctx.restore();
        }
        break;
      }
    }
    ctx.restore();
  }

  // 大招出手瞬间：角色脚下法环 + 朝对手侧偏置的爆发 + 流派粒子，避免大型特效糊住英雄大招本体手绘帧
  function heroUltRelease(ab, u, pos) {
    const school = HERO_ULT_SCHOOL[u.heroId] || 'ult';
    const sc = POW(school);
    const cx = pos.x, cy = chestY(pos);
    const dir = u.side === 'left' ? 1 : -1;
    addRing(ab, pos.x, pos.y - 6, 16, 70, sc.c1, 0.52);
    const hb = { gemini: ['star', 28], claude: ['hex', 26], chatgpt: ['shard', 26], deepseek: ['drop', 28], qwen: ['bfly', 28], grok: ['slash', 30], minimax: ['wave', 28], kimi: ['moon', 26] }[u.heroId] || ['star', 28];
    addBurst(ab, hb[0], cx + dir * 32, cy - 2, { school, r: hb[1], big: false, dur: 0.48, dir, ang: dir > 0 ? 0 : Math.PI });
    const ps = { gemini: 'spark', claude: 'px', chatgpt: 'shard', deepseek: 'px', qwen: 'bfly', grok: 'spark', minimax: 'note', kimi: 'spark' }[u.heroId] || 'spark';
    addParticles(ab, cx + dir * 18, cy, [sc.c1, sc.c2, sc.c3], 12, 84, { shape: ps, grav: -24, vy0: -18, life: 0.46, lifeRand: 0.28 });
    const as = archSchoolOf(u);
    if (as && as !== school) {
      addBurst(ab, impactShape(as, 'ult', false), cx + dir * 24, cy + 4, { school: as, r: 24, dur: 0.5, big: false });
      spawnImpactParticles(ab, as, pos, false, 'ult', dir);
    }
    addParticles(ab, pos.x, pos.y - 2, ['#fff3d8', '#d9c8a8'], 6, 48, { shape: 'px', grav: 60, life: 0.3, lifeRand: 0.18, speed: 10 });
  }

  function pushTicker(ab, html) {
    if (ab.lines[0] === html) return;
    ab.lines.unshift(html);
    ab.lines = ab.lines.slice(0, 2);
    if (ab.tickerEl) {
      ab.tickerEl.innerHTML = '<span class="tk-line">' + ab.lines[0] + '</span>';
    }
  }
  function showBanner(ab, text, color) {
    if (!ab.bannerEl) return;
    ab.bannerEl.textContent = text;
    ab.bannerEl.style.color = color || '#fff4dd';
    ab.bannerEl.classList.add('show');
    ab.bannerUntil = ab.elapsed + 1.55;
  }

  /* ---------------- 战斗事件 → 演出 ---------------- */
  // 起手只做一次。追击共用同一套动作，高攻速按下一次出手的间距缩短收势。
  function startAttack(ab, u, v) {
    if (v.ult > 0) return Math.max(ab.vt, v.ultHitAt);
    if (v.atk <= 0) {
      const anim = u.heroId ? A.heroAnimMeta(u.heroId, 'atk') : null;
      const duration = anim ? anim.dur : u.kind === 'mob' ? atkMetaOf(u).dur : 0.42;
      const interval = (u.nextAttackAt - ab.battle.time) / PLAY_RATE;
      v.atk = v.atkDur = Math.min(duration, Math.max(0.28, interval * 0.94));
      v.releaseAt = ab.vt + v.atkDur * (anim?.hit ?? 0.44);
      v.hurtPose = false;
    }
    return Math.max(ab.vt, v.releaseAt);
  }

  function flightTime(src, cat) {
    if (cat === 'extra' || cat === 'burst' || !atkMetaOf(src).proj) return 0;
    return cat === 'ult' ? 0.17 : 0.13;
  }

  function handleEvents(ab, events) {
    if (!events.length) return;
    const vt = ab.vt;
    let cast = null, segment = 0, impact = vt;
    const queued = ab.dq.length;
    for (const e of events) {
      let at = vt;
      if (e.type === 'cast') {
        // 先执行 cast，后面的同帧连击才能读到本次大招的出手时间。
        cast = e.unit; segment = 0; impact = vt;
      } else if (e.type === 'strike' || e.type === 'dodge') {
        const src = ab.battle.unit(e.source), v = vis(ab, e.source);
        const cat = e.category || (cast === e.source ? 'ult' : 'basic');
        if (cat === 'ult') {
          const offset = cast === e.source ? Math.min(segment++ * 0.085, v.ultDur * 0.45) : 0;
          at = Math.max(vt, v.ultHitAt + offset);
        } else if (cat === 'basic' || cat === 'extra') {
          at = startAttack(ab, src, v);
        } else if (cat === 'counter' || cat === 'burst') {
          at = impact;
        }
        const flight = e.type === 'strike' ? flightTime(src, cat) : 0;
        impact = Math.max(at + flight, vis(ab, e.target).hpAt);
        at = impact - flight;
      } else if (e.target && e.type !== 'combo') {
        // 同一次命中的反伤、吸血、复活等可能没有 source 或来自另一方。
        at = impact;
        const v = vis(ab, e.target);
        if (e.type !== 'status') {
          // 同一目标的血盾快照只能按引擎顺序呈现，避免慢弹道把血条倒拨。
          at = v.hpAt = Math.max(at, v.hpAt);
        }
      }
      if (at > vt) ab.dq.push({ at, e });
      else handleEvent(ab, e);
    }
    // 只在入队时排序，同一时刻保持事件原序。
    if (ab.dq.length !== queued) ab.dq.sort((a, b) => a.at - b.at);
  }

  function drainDeferred(ab) {
    while (ab.dq.length && ab.dq[0].at <= ab.vt) handleEvent(ab, ab.dq.shift().e);
  }

  function handleEvent(ab, e) {
    const b = ab.battle, vt = ab.vt;
    {
      const src = e.source ? b.unit(e.source) : null;
      const tgt = e.target ? b.unit(e.target) : null;
      const srcPos = src ? unitPos(ab, src) : null;
      const tgtPos = tgt ? unitPos(ab, tgt) : null;
      const sfxGap = function (key, gap) {
        const k = 'sfx_' + key;
        if (ab.elapsed - (ab[k] ?? -9) >= gap) { ab[k] = ab.elapsed; return true; }
        return false;
      };
      switch (e.type) {
        case 'combo': {
          if(!src) break;
          const title=D.ARCHS[e.main].name+' × '+D.ARCHS[e.second].name;
          showBanner(ab,'合招 · '+title,'#ffdd91');
          pushTicker(ab,esc(tkName(src))+' 发动 <b>'+esc(title)+'</b>！');
          addRing(ab,srcPos.x,chestY(srcPos),10,60,D.ARCHS[e.second].color,.6);
          addBurst(ab,'arc',srcPos.x,chestY(srcPos),{school:'hex',fx:D.COMBO[e.second].art,r:35,dur:.55});
          if (sfxGap('combo', .45)) G.SFX.play('combo');
          break;
        }
        case 'strike': {
          if (!src || !tgt) break;
          const cat = e.category || 'basic';
          const meta = atkMetaOf(src);
          if (['thorns', 'burst', 'poison', 'burn'].indexOf(cat) >= 0) break;
          const s0 = { x: srcPos.x, y: chestY(srcPos) }, t0 = { x: tgtPos.x, y: chestY(tgtPos) };
          const school = schoolFor(src, tgt, e);
          const sc = POW(school);
          const dir = t0.x >= s0.x ? 1 : -1;
          const ang = Math.atan2(t0.y - s0.y, t0.x - s0.x);
          if (cat === 'extra') {
            // 连击 / 星弹：金色雷光小电弧（“雷”的视觉语言）
            addBolt(ab, s0, t0, POW('thunder').c1, 2.2, 'extra', false, (Math.random() - 0.5) * 16, 'thunder', 0.11);
          } else if (cat === 'ult') {
            if (meta.proj) {
              const stl = src.heroId === 'chatgpt' ? 'shard' : src.heroId === 'qwen' ? 'bfly' : meta.proj;
              addBolt(ab, s0, t0, sc.c1, 4.0, 'ult', false, (Math.random() - 0.5) * 18, stl, flightTime(src, cat));
            } else {
              // 近战大招 / 重击：目标处的大弧光 / 法阵
              const shape = school === 'hex' ? 'hex' : (school === 'smash' ? 'smash' : 'slash');
              addBurst(ab, shape, t0.x, t0.y, { school, ang, dir, r: 42, big: true, dur: 0.46 });
            }
          } else if (meta.proj) {
            const stl = src.kind === 'mob' ? meta.proj : (meta.proj || school);
            addBolt(ab, s0, t0, sc.c1, 2.6, cat, !!e.crit, (Math.random() - 0.5) * 18, cat === 'counter' ? 'basic' : stl, flightTime(src, cat));
          } else {
            // 近战普攻：目标身上的专属弧光（小怪按各自学校配形状）
            const shape = src.kind === 'mob' ? impactShape(school, cat, !!e.crit) : (school === 'hex' ? 'hex' : (school === 'smash' ? 'smash' : 'slash'));
            addBurst(ab, shape, t0.x, t0.y, { school, ang, dir, r: e.crit ? 34 : 29, crit: !!e.crit, dur: 0.34 });
          }
          break;
        }
        case 'cast': {
          // 引擎的大招事件只带施法者（e.unit），不带 target
          const cu = b.unit(e.unit);
          if (!cu) break;
          const v = vis(ab, e.unit);
          const um = G.ART.heroAnimMeta(e.heroId, 'ult');
          const ud = um.total || um.dur;
          v.ult = v.ultDur = ud;
          v.ultHitAt = vt + (um.turnIn || 0) + um.dur * (um.hit ?? 0.45);
          v.atk = 0; v.hurtPose = false; v.ultRel = false;
          const pos = unitPos(ab, cu);
          const hero = D.HERO_BY_ID[e.heroId] || D.HEROES[0];
          const school = HERO_ULT_SCHOOL[e.heroId] || 'ult';
          const sc = POW(school);
          const dir = cu.side === 'left' ? 1 : -1;
          addRing(ab, pos.x, chestY(pos), 12, 62, sc.c2, 0.72);
          addRing(ab, pos.x, pos.y - 6, 20, 58, sc.c1, 0.6);
          addBurst(ab, 'rise', pos.x, pos.y - 8, { school, r: 40, dur: 0.72, dir });
          const pshape = school === 'ice' ? 'spark' : school === 'moon' ? 'note' : school === 'summon' ? 'bfly' : school === 'sound' ? 'note' : 'spark';
          addParticles(ab, pos.x, chestY(pos), [sc.c1, sc.c2, sc.c3], 14, 64, { shape: pshape, grav: -36, vy0: -26, life: 0.48, lifeRand: 0.3 });
          const who = cu.player ? '你' : (cu.ownerName || hero.name);
          showBanner(ab, who + ' · ' + e.ultName, unitColor(cu));
          pushTicker(ab, '<b>' + esc(heroLabel(cu)) + '</b> 施放「' + esc(e.ultName) + '」！');
          if (sfxGap('ult', .32)) G.SFX.play('ult');
          break;
        }
        case 'damage': {
          if (!tgt) break;
          const pos = tgtPos;
          const v = vis(ab, e.target);
          let hd = e.crit ? 0.4 : 0.34;
          if (tgt.kind === 'mob') hd = (MOB_ATK[tgt.atkStyle] || MOB_ATK.sweep).hurt || 0.50;
          else if (tgt.heroId) { const hm = G.ART.heroHurtDur(tgt.heroId); if (hm) hd = hm; }
          v.hp = e.hpAfter; v.shield = e.shieldAfter;
          // 连段共用一次后坐。持续伤害只播流派特效，不反复把角色拉回受击首帧。
          if (!v.hurt && !['poison', 'burn', 'thorns', 'critExtra'].includes(e.category)) {
            v.hurt = v.hurtDur = hd;
            v.hurtPose = !v.atk && !v.ult;
            v.recoil = e.crit || e.category === 'ult' ? 8 : 5;
          }
          // 小怪台词：第一次挨打时喊出来（气泡停 3.6s；就算这一下被打死，气泡也留在原地慢慢淡出，不会一闪就没）
          if (tgt.kind === 'mob' && tgt.taunt && !v.said) {
            v.said = true;
            // 同一句台词如果正在说，就排到它说完之后接着说，两只同款小怪不会同时糊出两条一样的字
            let from = vt;
            for (const sx of ab.says) if (sx.text === tgt.taunt && sx.until > from) from = sx.until;
            ab.says.push({ uid: e.target, text: tgt.taunt, from: from, until: from + SAY_DUR, x: pos.x, y: pos.y });
            if (ab.says.length > 4) ab.says.shift();
          }
          const cat = e.category || 'basic';
          const amount = Math.max(1, Math.round(e.amount));
          const school = schoolFor(src, tgt, e);
          const sc = POW(school);
          let color = sc.c1, size = 14, pop = 0, dur = 0.86, key = 'dmg', prefix = '';
          if (cat === 'poison') { color = '#c9ea8e'; size = 12; key = 'poison'; prefix = '-'; }
          else if (cat === 'burn') { color = '#ffb26b'; size = 12; key = 'burn'; prefix = '-'; }
          else if (cat === 'critExtra') { color = '#ffb27d'; size = 12.5; key = 'critExtra'; prefix = '撕裂 '; }
          else if (e.crit) { color = '#ffe27a'; size = 19.5; pop = 1; dur = 0.95; key = 'dmg'; }
          else if (cat === 'ult') { color = e.label === 'X 追击' ? '#ffd98a' : '#ffe7a8'; size = 16.5; key = 'dmg'; }
          else if (cat === 'thorns') { color = '#e6c7a5'; size = 12.5; key = 'thorns'; prefix = '反伤 '; }
          else if (cat === 'counter') { color = '#f3c794'; size = 13.5; key = 'dmg'; }
          else if (cat === 'burst') { color = '#d8d2e8'; size = 13.5; key = 'burst'; prefix = '震 '; }
          addText(ab, tgt, pos, prefix + amount, color, { size, pop, dur, mergeKey: key, val: amount, prefix, crit: !!e.crit && key === 'dmg' });
          // 按流派画命中反馈：火焰 / 冰棱 / 毒泡 / 雷弧 / 蝶群 / 六边盾 / 星爆……
          const s0 = srcPos ? { x: srcPos.x, y: chestY(srcPos) } : null;
          const ang = s0 ? Math.atan2(chestY(pos) - s0.y, pos.x - s0.x) : 0;
          const dir = s0 ? (pos.x >= s0.x ? 1 : -1) : 1;
          if (cat === 'poison') {
            addBurst(ab, 'bubble', pos.x, chestY(pos), { school: 'poison', r: 15, dur: 0.7 });
            addParticles(ab, pos.x, chestY(pos) + 8, ['#cde884', '#8aa85a', '#f2ffc9'], 3, 24, { shape: 'bubble', grav: -26, vy0: -18, life: 0.5 });
          } else if (cat === 'burn') {
            addBurst(ab, 'flame', pos.x, chestY(pos), { school: 'fire', r: 15, dur: 0.5 });
            addParticles(ab, pos.x, chestY(pos) + 10, ['#ffb057', '#ffe79a', '#e8522f'], 3, 22, { shape: 'ember', grav: -34, vy0: -24, life: 0.45 });
          } else if (cat === 'thorns') {
            addBurst(ab, 'arc', pos.x, chestY(pos), { school: 'counter', ang: s0 ? Math.atan2(chestY(pos) - s0.y, pos.x - s0.x) : 0, r: 26, dur: 0.32 });
          } else if (cat === 'burst') {
            addBurst(ab, 'hex', pos.x, chestY(pos), { school: 'shield', r: 30, dur: 0.36 });
            addParticles(ab, pos.x, chestY(pos), ['#d7ebfa', '#ffffff'], 6, 70, { shape: 'px', grav: 40, life: 0.3 });
          } else {
            const shape = impactShape(school, cat, !!e.crit);
            addBurst(ab, shape, pos.x, chestY(pos), {
              school, ang, dir, r: e.crit ? 34 : (cat === 'ult' ? 34 : 24), crit: !!e.crit, big: cat === 'ult',
              dur: shape === 'flame' ? 0.46 : shape === 'bolt' ? 0.28 : 0.42, x0: s0 ? s0.x : null, y0: s0 ? s0.y : null,
            });
            if (cat !== 'ult' || !e.label || e.label.indexOf('追击') < 0) spawnImpactParticles(ab, school, pos, !!e.crit, cat, dir);
          }
          // 大招命中：再叠一层施法者主修流派的特效（火焰 / 冰 / 毒 / 护盾 / 回复 / 蝶群…）
          if (cat === 'ult' && src) {
            const as = archSchoolOf(src);
            if (as && as !== school) {
              addBurst(ab, impactShape(as, cat, false), pos.x, chestY(pos), { school: as, ang, dir, r: 28, dur: 0.5 });
              spawnImpactParticles(ab, as, pos, false, cat, dir);
            }
          }
          // 与命中特效同步。持续伤害、反伤和多段命中按演出时间限频，倍速不叠放。
          if (cat === 'poison' || cat === 'burn') {
            if (sfxGap('dot', .32)) G.SFX.play(cat);
          } else if (e.crit) {
            if (sfxGap('crit', .16)) G.SFX.play('crit');
          } else if (cat !== 'critExtra' && sfxGap('hit', .115)) G.SFX.play('hit');
          break;
        }
        case 'heal': {
          if (!tgt) break;
          const v = vis(ab, e.target);
          v.hp = Math.min(tgt.maxHp, v.hp + e.amount);
          const cause = e.cause || '';
          const pos = tgtPos;
          const size = (cause === 'regen' || cause === 'lifesteal' || cause === 'critHeal' || cause === 'dodge') ? 11 : 13;
          const amt = Math.max(1, Math.round(e.amount));
          addText(ab, tgt, pos, '+' + amt, '#9fe7b9', { size, dur: 0.8, mergeKey: 'heal', val: amt, prefix: '+', mergeWin: 0.5 });
          if (!ab['healFxAt'] || vt - ab.healFxAt > 0.16) {
            ab.healFxAt = vt;
            addBurst(ab, 'plus', pos.x, chestY(pos), { school: 'heal', r: 20, dur: 0.55, big: size > 11 });
            addParticles(ab, pos.x, chestY(pos) + 10, ['#a8efc0', '#f0fff5', '#6fbf8f'], size > 11 ? 5 : 2, 26, { shape: 'plus', grav: -46, vy0: -20, life: 0.55, lifeRand: 0.2 });
          }
          if (size > 11 && sfxGap('heal', .26)) G.SFX.play('heal');
          break;
        }
        case 'shield': {
          if (!tgt) break;
          const pos = tgtPos;
          vis(ab, e.target).shield += e.amount;
          const amt = Math.max(1, Math.round(e.amount));
          addText(ab, tgt, pos, '盾+' + amt, '#cfe6f7', { size: 12, dur: 0.8, mergeKey: 'shield', val: amt, prefix: '盾+' });
          if (!ab['shieldFxAt'] || vt - ab.shieldFxAt > 0.12) {
            ab.shieldFxAt = vt;
            addBurst(ab, 'hex', pos.x, chestY(pos), { school: 'shield', r: 26, dur: 0.45 });
            addParticles(ab, pos.x, chestY(pos), ['#d7ebfa', '#ffffff', '#8fb8de'], 4, 44, { shape: 'px', grav: 20, life: 0.32 });
          }
          if (sfxGap('shield', .32)) G.SFX.play('shield');
          break;
        }
        case 'dodge': {
          if (!tgt) break;
          const pos = tgtPos;
          addText(ab, tgt, pos, '闪避', '#efe6ee', { size: 13, dur: 0.75, mergeKey: 'dodge', mergeWin: 0.22 });
          addBurst(ab, 'wisp', pos.x, chestY(pos), { school: 'dodge', r: 22, dur: 0.3, dir: tgt.side === 'left' ? 1 : -1 });
          addParticles(ab, pos.x, chestY(pos), ['#c8f2e2', '#ffffff'], 4, 40, { shape: 'spark', grav: 0, life: 0.24, drag: 2.4 });
          if (sfxGap('dodge', 0.1)) G.SFX.play('dodge');
          if (tgt.kind === 'hero') pushTicker(ab, '<b>' + esc(tkName(tgt)) + '</b> 闪开了攻击！');
          break;
        }
        case 'status': {
          if (!tgt) break;
          const pos = tgtPos;
          switch (e.status) {
            case 'food': case 'time': case 'hunt': case 'thunder': {
              const name={food:'开饭',time:'回溯',hunt:'追击',thunder:'落雷'}[e.status];
              const color=D.ARCHS[e.status].color;
              addText(ab,tgt,pos,name,color,{size:13,dur:.7,pop:1});
              addRing(ab,pos.x,chestY(pos),9,32,color,.38);
              addBurst(ab,'arc',pos.x,chestY(pos),{school:'hex',fx:D.COMBO[e.status].art,r:25,dur:.4});
              break;
            }
            case 'freeze': {
              const v = vis(ab, e.target);
              v.frozenUntil = Math.max(v.frozenUntil, e.at + e.dur);
              addText(ab, tgt, pos, '冻结!', '#b9e9ff', { size: 13, dur: 0.9, pop: 1 });
              addBurst(ab, 'shard', pos.x, chestY(pos), { school: 'ice', r: 26, dur: 0.48 });
              addRing(ab, pos.x, chestY(pos), 10, 42, '#b9e9ff', 0.5);
              addParticles(ab, pos.x, chestY(pos), ['#c9eeff', '#ffffff'], 6, 60, { shape: 'shard', grav: 60, life: 0.36 });
              if (sfxGap('freeze', 0.12)) G.SFX.play('freeze');
              break;
            }
            case 'mark':
              addText(ab, tgt, pos, 'X 标记', '#ffd98a', { size: 11.5, dur: 0.78 });
              addBurst(ab, 'arc', pos.x, chestY(pos), { school: 'axe', fx: 'x-mark', r: 24, dur: 0.38 });
              addParticles(ab, pos.x, chestY(pos), ['#ff8a72', '#ffe3c4'], 4, 40, { shape: 'spark', grav: 30, life: 0.26 });
              if (e.transfer) pushTicker(ab, 'X 标记转移到了 <b>' + esc(tkName(tgt)) + '</b> 身上！');
              break;
            case 'charge':
              addText(ab, tgt, pos, '蓄力…', '#ffd98a', { size: 13, dur: 0.8 });
              pushTicker(ab, '<b>' + esc(tkName(tgt)) + '</b> 开始蓄力「深度思考」…');
              addRing(ab, pos.x, chestY(pos), 16, 52, '#ffd98a', 0.64);
              addBurst(ab, 'hex', pos.x, chestY(pos), { school: 'hex', fx: 'charge', r: 30, dur: 0.6 });
              addParticles(ab, pos.x, chestY(pos), ['#ffe1a6', '#fff6dd'], 6, 40, { shape: 'px', grav: -30, vy0: -12, life: 0.5 });
              if (sfxGap('shield', 0.16)) G.SFX.play('shield');
              break;
            case 'counter':
              addText(ab, tgt, pos, '反击!', '#f3c794', { size: 13, dur: 0.8, pop: 1 });
              addBurst(ab, 'arc', pos.x, chestY(pos), { school: 'counter', r: 24, dur: 0.3 });
              break;
            case 'burst':
              addRing(ab, pos.x, chestY(pos), 8, 58, '#cfe6f7', 0.45);
              addBurst(ab, 'hex', pos.x, chestY(pos), { school: 'shield', r: 34, dur: 0.4 });
              addParticles(ab, pos.x, chestY(pos), ['#d7ebfa', '#ffffff', '#8fb8de'], 9, 95, { shape: 'px', grav: 80, life: 0.36 });
              pushTicker(ab, '<b>' + esc(tkName(tgt)) + '</b> 的护盾碎裂，反震 <b>' + Math.round(e.amount || 0) + '</b> 点！');
              break;
            case 'poison':
              addText(ab, tgt, pos, '中毒', '#c9ea8e', { size: 11.5, dur: 0.72 });
              addParticles(ab, pos.x, chestY(pos) + 8, ['#cde884', '#8aa85a'], 4, 26, { shape: 'bubble', grav: -26, vy0: -16, life: 0.5 });
              break;
            case 'burn':
              addText(ab, tgt, pos, '灼烧', '#ffb26b', { size: 11.5, dur: 0.72 });
              addBurst(ab, 'flame', pos.x, chestY(pos), { school: 'fire', r: 13, dur: 0.42 });
              break;
            default: break;
          }
          break;
        }
        case 'summon': {
          const su = b.unit(e.unit);
          const owner = e.owner ? b.unit(e.owner) : null;
          if (!su) break;
          const pos = unitPos(ab, su);
          vis(ab, su.uid);
          const isMirror = su.summonType === 'mirror';
          const sc = POW(isMirror ? 'star' : 'summon');
          addRing(ab, pos.x, chestY(pos), 8, isMirror ? 58 : 38, isMirror ? sc.c1 : sc.c1, 0.55);
          addText(ab, su, pos, isMirror ? '镜像!' : '灵蝶!', isMirror ? '#ffb3e2' : '#d8bcff', { size: 12, dur: 0.85, pop: 1 });
          addParticles(ab, pos.x, chestY(pos), isMirror ? [sc.c1, sc.c3] : [sc.c1, sc.c3], 9, 46, { shape: isMirror ? 'spark' : 'bfly', grav: -20, life: 0.5, lifeRand: 0.2 });
          if (owner) pushTicker(ab, '<b>' + esc(tkName(owner)) + '</b> 召出了' + (isMirror ? '镜像' : '灵蝶') + '！');
          if (sfxGap('summon', .28)) G.SFX.play('summon');
          break;
        }
        case 'expire': {
          if (!tgt) break;
          const v = vis(ab, e.target); if (v.diedAt == null) v.diedAt = vt - 0.18;
          const pos = tgtPos; addParticles(ab, pos.x, chestY(pos), ['#d9bcff', '#fbf2ff'], 6, 36, { shape: 'bfly', grav: -20, life: 0.45 });
          break;
        }
        case 'revive': {
          if (!tgt) break;
          const v = vis(ab, e.target); v.diedAt = null; v.hp = e.hp; v.frozenUntil = 0;
          const pos = tgtPos; addText(ab, tgt, pos, '复活!', '#9fe7c2', { size: 19, dur: 1.1, pop: 1 });
          addRing(ab, pos.x, chestY(pos), 10, 78, '#9fe7c2', 0.7);
          addBurst(ab, 'plus', pos.x, chestY(pos), { school: 'heal', r: 36, dur: 0.62, big: true });
          addParticles(ab, pos.x, chestY(pos), ['#9fe7c2', '#fff5cf'], 16, 80, { shape: 'plus', grav: -42, vy0: -20, life: 0.65, lifeRand: 0.3 });
          pushTicker(ab, '<b>' + esc(tkName(tgt)) + '</b> 濒死复活！');
          G.SFX.play('upgrade');
          break;
        }
        case 'death': {
          if (!tgt) break;
          const v = vis(ab, e.target); v.frozenUntil = 0;
          if (v.diedAt == null) v.diedAt = vt;
          const pos = tgtPos;
          addBurst(ab, 'burst', pos.x, chestY(pos), { school: 'basic', r: 30, dur: 0.46 });
          addParticles(ab, pos.x, chestY(pos), [unitColor(tgt), '#fff1cf', '#8e819c'], pos.kind === 'summon' ? 8 : 16, 95, { shape: pos.kind === 'summon' ? 'bfly' : 'px', life: 0.4 });
          pushTicker(ab, '<b>' + esc(deathLabel(tgt)) + '</b> 倒下了！');
          if (sfxGap('death', 0.12)) G.SFX.play('death');
          break;
        }
        case 'sudden': {
          showBanner(ab, '决胜时刻 · 伤害逐步提高', '#ffd98a');
          pushTicker(ab, '战斗进入<b>决胜时刻</b>：从此刻起，受到的伤害会逐步提高！');
          addRing(ab, CX, 208, 24, 210, '#ffd98a', 0.9);
          G.SFX.play('special');
          break;
        }
        default: break;
      }
    }
  }

  /* ---------------- 每帧推进演出元素 ---------------- */
  function updateFx(ab, dt) {
    ab.vt += dt;
    for (const uid of Object.keys(ab.vis)) {
      const v = ab.vis[uid];
      if (v.hurt > 0) v.hurt = Math.max(0, v.hurt - dt);
      if (v.atk > 0) v.atk = Math.max(0, v.atk - dt);
      if (v.ult > 0) {
        v.ult = Math.max(0, v.ult - dt);
        if (!v.ultRel && ab.vt >= v.ultHitAt - 0.05) {
          v.ultRel = true;
          const u = ab.battle.unit(uid);
          heroUltRelease(ab, u, unitPos(ab, u));
        }
      }
    }
    for (const t of ab.texts) { t.age += dt; t.y -= t.vy * dt; t.x += t.vx * dt; t.vy *= (1 - 1.6 * dt); }
    ab.texts = ab.texts.filter((t) => t.age < t.dur);
    for (const bo of ab.bolts) bo.t += dt;
    ab.bolts = ab.bolts.filter((bo) => bo.t < bo.dur);
    for (const f of ab.bursts) f.age += dt;
    ab.bursts = ab.bursts.filter((f) => f.age < f.dur);
    for (const p of ab.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt; p.vx *= (1 - p.drag * dt);
      if (p.shape === 'ember' || p.shape === 'bubble' || p.shape === 'plus') p.x += Math.sin((p.life + p.ph) * 7) * 14 * dt;
    }
    ab.particles = ab.particles.filter((p) => p.life > 0);
    for (const r of ab.rings) r.age += dt;
    ab.rings = ab.rings.filter((r) => r.age < r.dur);
    drainDeferred(ab);
    // 无待播快照时回到引擎终值，包括镜像刷新与首领主动清盾。
    const decay = Math.exp(-dt * 10);
    for (const u of ab.battle.units) {
      const v = vis(ab, u.uid);
      if (ab.vt >= v.hpAt) { v.hp = u.hp; v.shield = u.shield; }
      v.trailHp = v.hp + Math.max(0, v.trailHp - v.hp) * decay;
    }
  }

  /* ---------------- 绘制 ---------------- */
  function freezeMark(ctx, x, y, s) {
    // 冻结：脚边寒气 + 小冰晶
    s = s || 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(160,225,255,.20)'; ctx.beginPath(); ctx.ellipse(0, -5, 42, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d6f4ff';
    for (const p of [[-34, -22], [-24, -44], [30, -30], [38, -8], [-40, -6]]) {
      ctx.fillRect(p[0], p[1], 3, 3); ctx.fillRect(p[0] + 1, p[1] - 3, 1, 9); ctx.fillRect(p[0] - 2, p[1], 7, 1);
    }
    ctx.restore();
  }

  // 以每次出手的命中帧为位移峰值。两段缓动让起步、停顿和收势的速度连续。
  function pulse(elapsed, peak, end) {
    if (elapsed <= 0 || elapsed >= end) return 0;
    return smooth(elapsed < peak ? elapsed / peak : (end - elapsed) / (end - peak));
  }

  function drawUnits(ab) {
    const ctx = ab.ctx, b = ab.battle, vt = ab.vt;
    const list = [];
    for (const u of b.units) {
      const pos = unitPos(ab, u), v = vis(ab, u.uid);
      let alpha = 1, fade = 0, down = null;
      // 保留双方本体做结算转身，已消失的镜像和灵蝶不再重新出现。
      const endHold = ab.done && pos.kind === 'hero';
      if (!u.alive && v.diedAt != null) {
        if (pos.kind === 'mob') {
          // 小怪阵亡：先播 8 帧倒地动画（0.40s），停 0.18s，再淡出 0.24s；不上浮
          const dt = vt - v.diedAt;
          down = clamp(dt / MOB_DOWN_DUR, 0, 1);
          if (dt >= MOB_DOWN_DUR + MOB_DOWN_HOLD + MOB_FADE) continue;
          alpha = dt <= MOB_DOWN_DUR + MOB_DOWN_HOLD ? 1 : Math.max(0, 1 - (dt - MOB_DOWN_DUR - MOB_DOWN_HOLD) / MOB_FADE);
        } else if (!endHold) {
          fade = (vt - v.diedAt) / 0.58; if (fade >= 1) continue; alpha = Math.max(0, 1 - fade);
        }
      }
      if (u.kind === 'summon' && u.summonType === 'butterfly') {
        // 灵蝶的悬停中心
        pos.hoverY = pos.y - 60 + Math.sin(vt * 4 + v.phase) * 4;
      }
      // 开场淡入 + 轻微上浮，避免整队一瞬硬切到画面里
      const enter = (ab.done || vt >= 0.32) ? 1 : clamp(vt / 0.32, 0, 1);
      if (enter < 1) alpha *= 0.15 + 0.85 * enter;
      list.push({ u, pos, v, alpha, fade, enter, down });
    }
    // 后排先画：灵蝶 → 小怪 → 镜像 → 英雄本体
    const order = { butterfly: 0, mob: 1, mirror: 2, hero: 3 };
    list.sort((a, c) => (order[a.pos.kind] - order[c.pos.kind]) || (a.pos.y - c.pos.y) || (a.u.uid < c.u.uid ? -1 : 1));
    // 第一遍：影子与角色
    for (const it of list) {
      const u = it.u, pos = it.pos, v = it.v;
      const dir = u.side === 'left' ? 1 : -1;
      let dx = 0, dy = 0;
      if (it.enter < 1) dy += (1 - smooth(it.enter)) * 14;
      if (v.atk > 0 || v.ult > 0) {
        const meta = atkMetaOf(u);
        const elapsed = v.ult ? v.ultDur - v.ult : v.atkDur - v.atk;
        const peak = elapsed + (v.ult ? v.ultHitAt : v.releaseAt) - vt;
        const stride = pulse(elapsed, peak, Math.min(v.ult ? v.ultDur : v.atkDur, peak + 0.32));
        dx += dir * (meta.lunge > 3 ? meta.lunge : -3) * stride;
        if (!meta.proj) dy -= 1.5 * stride;
      }
      const hp0 = v.hurt ? clamp(1 - v.hurt / v.hurtDur, 0, 1) : 0;
      if (v.hurt) {
        const recoil = pulse(hp0, 0.19, 0.76) * (v.hurtPose ? 1 : 0.5);
        dx -= dir * v.recoil * recoil;
        dy -= 1.5 * recoil;
      }
      if (it.fade > 0) dy = -20 * it.fade;
      const flash = (v.hurt > 0 && hp0 < 0.1) ? Math.min(0.2, (0.1 - hp0) * 2.4) : 0; // 受击不再整只刷白：只在刚挨打的一瞬轻闪，让半转与受击表情看得清
      // 影子
      if (pos.kind === 'butterfly') {
        if (pos.y > HORIZON + 10 && pos.y < H) {
          ctx.save(); ctx.fillStyle = 'rgba(8,6,14,.22)'; ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 4, 10, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        A.drawButterfly(ctx, pos.x + dx, pos.hoverY + dy, pos.scale, '#c39bff', '#f5e9ff', vt * 7.5 + v.phase, it.alpha * 0.95);
        if (v.hurt > 0.12) {
          ctx.save(); ctx.globalAlpha = it.alpha * 0.4; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pos.x + dx, pos.hoverY + dy, 13, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      } else if (pos.kind === 'mob') {
        // 保留旧版像素绘制作为旧档和图集未加载时的兜底。
        const pose = { t: vt, atk: v.atk > 0 ? clamp(1 - v.atk / v.atkDur, 0, 1) : null, phase: v.phase, hurt: v.hurtPose && v.hurt > 0 ? hp0 : null, down: it.down, ent: ab.done ? 9 : vt };
        ctx.save(); ctx.fillStyle = 'rgba(8,6,14,.36)'; ctx.beginPath(); ctx.ellipse(pos.x + dx * 0.4, pos.y - 2, pos.boss?53:26, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        const bank=G.TRIAL_ART;
        if (b.trial && bank?.entries[u.mobId] && bank.load(u.mobId).naturalWidth) {
          const w=pos.boss?148:61, img=bank.sprite(u.mobId,w*2);
          const f=bank.entries[u.mobId], h=w*Math.min(1,f[4]/f[3]);
          const y=pos.y+dy-(w+h)/2;
          ctx.save();ctx.globalAlpha=it.alpha;
          ctx.drawImage(img,pos.x+dx-w/2,y,w,w);
          if (u.alive && v.frozenUntil<=b.time && u.nextAttackAt-b.time<.22){
            ctx.strokeStyle=pos.boss?'#ffc266':'#ff857a';ctx.lineWidth=2;
            ctx.beginPath();ctx.ellipse(pos.x,pos.y-2,w*.38,5,0,-Math.PI/2,Math.PI*(1.5-2*clamp((u.nextAttackAt-b.time)/.22,0,1)));ctx.stroke();
          }
          ctx.restore();
        } else A.drawMobSprite(ctx, u.art, pos.x + dx, pos.y + dy, SPRITE.mob, { flash, alpha: it.alpha, pose, dir });
        if (v.frozenUntil > b.time) freezeMark(ctx, pos.x, pos.y, 0.62);
      } else {
        const isMirror = pos.kind === 'mirror';
        const block = isMirror ? SPRITE.mirror : SPRITE.hero;
        ctx.save(); ctx.fillStyle = 'rgba(8,6,14,.4)'; ctx.beginPath(); ctx.ellipse(pos.x + dx * 0.3, pos.y - 3, isMirror ? 32 : 40, isMirror ? 7 : 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        // 玩家脚下暖色站位环 / 对手脚下冷色环
        ctx.save();
        ctx.strokeStyle = u.side === 'left' ? 'rgba(227,168,62,.4)' : 'rgba(224,105,95,.38)';
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 3, isMirror ? 27 : 35, isMirror ? 7 : 9, 0, 0, Math.PI * 2); ctx.stroke();
        // 满阶流派：脚下加一圈流派色法环 + 内圈细环
        const awRing = (u.kind === 'hero' && !isMirror && ab.awakenByUid) ? ab.awakenByUid[u.uid] : null;
        if (awRing) {
          const rcol = (D.ARCHS[awRing.arch] || {}).color || '#ffe4a6';
          const rp = 0.72 + 0.24 * Math.sin(vt * 3 + pos.x * 0.05);
          ctx.strokeStyle = rgba(rcol, rp); ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 3, 42, 11.5, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = rgba('#fff6da', 0.32 + 0.22 * rp); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 3, 34, 8.5, 0, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
        // 大招演出：英雄专属施法场景 + 主修流派光环 + 出手瞬间爆发（不再是晃一下 / 飘字 / 闪白）
        if (v.ult > 0 && !ab.settling && u.kind === 'hero') {
          drawUltCast(ctx, ab, u, pos, v);
          drawSchoolAura(ctx, ab, u, pos, v.ultDur - v.ult, v.ultDur);
        }
        // 朝向：一直朝对手（侧面）。正面只出现在入场、正面大招演出（gemini / qwen / kimi）、结算；三者之间用手绘 3/4 帧逐张过渡。
        // 受击 = 半转身：先侧面挨打 → 手绘半转帧（h1..h6，表情画在半转角度上）→ 回侧面；不做整个人转正。
        let pose = 'idle', pp = 0, frameImg = null;
        const tfr = (ab.settling || vt < ab.openHold || v.ult) ? A.turnFrames(u.heroId, 't', dir) : null;
        if (ab.settling) {
          // 结算：双方（含败方）都用手绘转身帧（t1→t8）转正面，再正面亮相；结算全程不隐藏、不淡出、不打断
          const el = ab.vt - (ab.settleAt || 0);
          if (tfr) {
            const k = Math.floor(el / SETTLE_FR);
            if (k < tfr.length) frameImg = tfr[k];
            else { pose = 'front'; pp = 0; }
          } else { pose = 'front'; pp = 0; }
        } else if (v.ult > 0) {
          const um = G.ART.heroAnimMeta(u.heroId, 'ult');
          const total = um.total || um.dur, el = total - v.ult;
          if (um.front && um.turnIn != null) {
            // 正面演出：侧面 →（手绘 t1..t8）→ 正面表演（rig 'ult' 表）→（t8..t1）→ 侧面
            if (el < um.turnIn) {
              if (tfr) frameImg = tfr[Math.min(tfr.length - 1, Math.floor(el / um.turnIn * tfr.length))];
              else { pose = 'ult'; pp = clamp(el / um.dur, 0, 1); }
            } else if (el < um.turnIn + um.dur) { pose = 'ult'; pp = (el - um.turnIn) / um.dur; }
            else {
              const k = Math.floor((el - um.turnIn - um.dur) / (um.turnOut || 0.01) * (tfr ? tfr.length : 8));
              if (tfr && k < tfr.length) frameImg = tfr[tfr.length - 1 - k];
              else { pose = 'ult'; pp = 1; }
            }
          } else { pose = 'ult'; pp = clamp(el / total, 0, 1); }
        } else if (v.hurtPose && v.hurt > 0) {
          pose = 'hurt'; pp = hp0;
        } else if (v.atk > 0) {
          pose = 'atk'; pp = v.atkDur ? clamp(1 - v.atk / v.atkDur, 0, 1) : 0.5;
        } else if (vt < ENTER_FRONT + (tfr ? tfr.length * ENTER_FR : 0)) {
          // 入场：先正面亮相（rig 'front' 表），再手绘转身帧 t8→t1 转回自己这一侧
          if (vt < ENTER_FRONT || !tfr) { pose = 'front'; pp = 0; }
          else {
            const k = Math.floor((vt - ENTER_FRONT) / ENTER_FR);
            if (k < tfr.length) frameImg = tfr[tfr.length - 1 - k];
            else { pose = 'front'; pp = 0; }
          }
        }
        A.drawHeroSprite(ctx, u.heroId, pos.x + dx, pos.y + dy, block, { flash, alpha: it.alpha * (isMirror ? 0.8 : 1), pose, p: pp, t: vt, seed: v.phase, dir, frame: frameImg });
        if (isMirror) {
          // 镜像闪光
          ctx.save(); ctx.globalAlpha = it.alpha * 0.85; ctx.fillStyle = '#fff2fb';
          for (let k = 0; k < 4; k++) { const sx = pos.x + Math.sin(vt * 2.3 + k * 1.7) * 24, sy = pos.y - 62 + Math.cos(vt * 2 + k) * 32; ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2); }
          ctx.restore();
        }
        if (v.frozenUntil > b.time) freezeMark(ctx, pos.x, pos.y, isMirror ? 0.8 : 1);
        if (u.energy >= 100 && u.kind === 'hero') {
          // 充能满：脚边两粒星火提示可放大招
          ctx.save(); ctx.globalAlpha = 0.45 + 0.35 * Math.sin(vt * 7 + v.phase); ctx.fillStyle = '#ffe38a';
          ctx.fillRect(Math.round(pos.x - 31), Math.round(pos.y - 2), 2, 2); ctx.fillRect(Math.round(pos.x + 29), Math.round(pos.y - 4), 2, 2); ctx.restore();
        }
      }
    }
    // 第二遍：名字、状态、血条/护盾/能量
    for (const it of list) drawUnitHud(ab, it);
  }

  function drawChipRow(ctx, chips, cx, y) {
    if (!chips.length) return;
    ctx.font = 'bold 9px "Microsoft YaHei","PingFang SC",sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    const cw = chips.map((c) => Math.max(16, ctx.measureText(c[0]).width + 8));
    const total = cw.reduce((s, w) => s + w + 2, -2);
    let x = Math.round(cx - total / 2);
    chips.slice(0, 4).forEach((c, i) => {
      ctx.fillStyle = c[2]; roundRect(ctx, x, y, cw[i], 11, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(14,10,20,.6)'; ctx.lineWidth = 1; roundRect(ctx, x + 0.5, y + 0.5, cw[i] - 1, 10, 3); ctx.stroke();
      ctx.fillStyle = c[1]; ctx.fillText(c[0], x + cw[i] / 2, y + 6.2);
      x += cw[i] + 2;
    });
  }

  function drawBar(ctx, x, y, w, h, pct, fill, trail) {
    ctx.fillStyle = 'rgba(13,10,20,.86)'; roundRect(ctx, x - 1.5, y - 1.5, w + 3, h + 3, 3.5); ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,220,.28)'; ctx.lineWidth = 1; roundRect(ctx, x - 1.2, y - 1.2, w + 2.4, h + 2.4, 3.4); ctx.stroke();
    if ((trail - pct) * w > 0.5) {
      ctx.fillStyle = '#f5c17c'; roundRect(ctx, x, y, w * trail, h, 2.2); ctx.fill();
    }
    if (pct > 0) {
      ctx.fillStyle = fill; roundRect(ctx, x, y, Math.max(2, w * pct), h, 2.2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x + 1, y + 1, Math.max(0, w * pct - 2), Math.max(1, h * 0.18));
    }
  }

  // 构筑在一场内固定，星级和溢出只计算一次。
  function buildTag(u) {
    const cards = (u.loadout && u.loadout.cards) || {};
    let total = 0;
    Object.keys(cards).forEach((id) => { total += cards[id] || 0; });
    const main = u.mainArch ? D.ARCHS[u.mainArch] : null;
    let tag = '';
    if (main) {
      const n = E.archCounts(u.loadout)[u.mainArch] || 0;
      let tier = 0;
      (D.SYNERGIES[u.mainArch].steps || []).forEach((st, i) => { if (n >= st.need) tier = i + 1; });
      const ovf = (typeof E.overflowFor === 'function') ? E.overflowFor(u.loadout, u.mainArch) : null;
      if (ovf && ovf.maxed) tag = main.icon + ' ' + main.name + ' 满阶★' + (ovf.ov > 0 ? ' 溢出' + ovf.ov + '/' + ovf.cap : '') + ' · ' + total + '★';
      else tag = main.icon + ' ' + main.name + (tier ? tier + '阶' : '') + ' · ' + total + '★';
    } else tag = total + '★';
    return tag;
  }

  function drawUnitHud(ab, it) {
    const ctx = ab.ctx, u = it.u, pos = it.pos, vt = ab.vt, b = ab.battle;
    const alpha = it.alpha;
    if (alpha <= 0.02) return;
    const isButterfly = pos.kind === 'butterfly';
    const g = hudGeom(u, pos, pos.hoverY);
    const { hp, shield } = it.v;
    const pct = clamp(hp / u.maxHp, 0, 1);
    let fill = u.side === 'left' ? '#6ec28f' : '#e06a5e';
    if (pos.kind === 'mirror') fill = u.side === 'left' ? '#7fcfa0' : '#e9867c';
    if (isButterfly) fill = '#b998f2';
    const bx = Math.round(pos.x - g.hpW / 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';
    // 名字
    if (!isButterfly) {
      let nm;
      if (u.kind === 'hero') nm = u.player ? ('你 · ' + (D.HERO_BY_ID[u.heroId] || D.HEROES[0]).name) : (u.ownerName || u.name);
      else if (pos.kind === 'mirror') nm = '镜像';
      else nm = u.name;
      const fs = pos.boss ? 12 : pos.kind === 'hero' ? 11 : (pos.kind === 'mirror' ? 9.5 : 9);
      ctx.font = 'bold ' + fs + 'px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(14,10,20,.92)';
      ctx.strokeText(nm, pos.x, g.nameY);
      ctx.fillStyle = u.player ? '#ffe9b8' : u.side === 'left' ? '#f4ead7' : '#ffd9d0';
      ctx.fillText(nm, pos.x, g.nameY);
    }
    // 状态小标签（护盾也算一条，不再单独压字）
    if (!isButterfly) {
      const chips = [];
      if (shield > 0.5) chips.push(['盾' + Math.round(shield), '#dbe9f5', '#2c4a63']);
      if (it.v.frozenUntil > b.time) chips.push(['冻', '#8fd3ee', '#214d69']);
      if (u.poison && u.poison.until > b.time && u.poison.stacks > 0) chips.push(['毒' + u.poison.stacks, '#e2f3ba', '#48662f']);
      if (u.burn && u.burn.until > b.time && u.burn.stacks > 0) chips.push(['灼' + u.burn.stacks, '#ffe0bf', '#7c4526']);
      if (u.markUntil > b.time) chips.push(['X', '#ffd0c4', '#7a2a22']);
      if (u.pendingStrike) chips.push(['蓄', '#ffe7b0', '#72521d']);
      drawChipRow(ctx, chips, pos.x, g.chipsTop);
    }
    // 血条
    drawBar(ctx, bx, g.hpTop, g.hpW, g.hpH, pct, fill, it.v.trailHp / u.maxHp);
    if (!isButterfly && pos.kind !== 'mob') {
      ctx.font = 'bold ' + (pos.kind === 'hero' ? 8.5 : 8) + 'px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(13,10,20,.9)';
      const txt = Math.ceil(Math.max(0, hp)) + '/' + u.maxHp;
      ctx.strokeText(txt, pos.x, g.hpTop + g.hpH / 2 + 0.5);
      ctx.fillStyle = '#fff8e9'; ctx.fillText(txt, pos.x, g.hpTop + g.hpH / 2 + 0.5);
    }
    // 护盾细条：贴在血条上沿，不另占一行
    if (shield > 0.5 && !isButterfly) {
      const sw = clamp(shield / u.maxHp, 0, 1) * g.hpW;
      ctx.fillStyle = '#d7e9f7';
      ctx.fillRect(bx + 1, g.hpTop + 1, Math.max(2, Math.min(g.hpW - 2, sw)), Math.max(1.5, g.hpH * 0.22));
    }
    // 大招充能
    if (g.energyW && u.kind === 'hero') {
      const ew = g.energyW, ex = Math.round(pos.x - ew / 2), ey = g.energyTop, eh = g.energyH;
      ctx.fillStyle = 'rgba(13,10,20,.86)'; roundRect(ctx, ex - 1, ey - 1, ew + 2, eh + 2, 2); ctx.fill();
      const ep = clamp(u.energy / 100, 0, 1);
      ctx.fillStyle = ep >= 1 ? '#ffe38a' : '#f2c14e';
      if (ep > 0) { roundRect(ctx, ex, ey, Math.max(2, ew * ep), eh, 1.8); ctx.fill(); }
      if (ep >= 1) {
        ctx.strokeStyle = 'rgba(255,231,154,' + (0.55 + 0.35 * Math.sin(vt * 8)).toFixed(2) + ')'; ctx.lineWidth = 1.4;
        roundRect(ctx, ex - 2.5, ey - 2.5, ew + 5, eh + 5, 3); ctx.stroke();
      }
    }
    // 流派与星级：血条与能量条下方独立一行
    if (u.kind === 'hero') {
      if (!it.v.tag) it.v.tag = buildTag(u);
      const tag = it.v.tag;
      ctx.font = 'bold 8.5px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(14,10,20,.92)';
      ctx.strokeText(tag, pos.x, g.tagY);
      ctx.fillStyle = u.mainArch ? '#ffe4c4' : '#efe3d2';
      ctx.fillText(tag, pos.x, g.tagY);
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  /* ---------------- 流派形状绘制 ---------------- */
  function starPath(ctx, cx, cy, r, inner, points, rot) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rr = (i % 2) ? r * inner : r;
      const a = (rot || 0) + i * Math.PI / points - Math.PI / 2;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function hexPath(ctx, cx, cy, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (rot || 0) + i * Math.PI / 3;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function crescentPath(ctx, cx, cy, r) {
    // 纯路径月牙（外圆 - 偏移内圆），不依赖合成模式，不会擦掉画面
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0.5, Math.PI * 2 - 0.5, false);
    ctx.arc(cx + r * 0.46, cy - r * 0.06, r * 0.82, Math.PI * 2 - 0.72, 0.72, true);
    ctx.closePath();
  }

  function drawBurst(ctx, f) {
    const t = clamp(f.age / f.dur, 0, 1), e = 1 - Math.pow(1 - t, 2), a = 1 - t;
    const x = f.x, y = f.y;
    if (a <= 0.01) return;
    // 优先使用重裁后的 480×480 6 帧序列特效图
    const fxName = effectNameForBurst(f);
    if (fxName) {
      const fxImg = fxFrameOf(fxName, t);
      if (fxImg) {
        const isCircle = fxName === 'magic-circle';
        const sz = f.r * (isCircle ? 2.9 : 2.55);
        const dirFlip = (f.dir < 0) && (fxName === 'slash' || fxName === 'counter' || fxName === 'dodge' || fxName === 'soundwave');
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = t > 0.82 ? Math.max(0, (1 - t) / 0.18) : 1;
        ctx.translate(x, isCircle ? y + 4 : y);
        if (dirFlip) ctx.scale(-1, 1);
        ctx.drawImage(fxImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
        return;
      }
    }
    ctx.save();
    switch (f.shape) {
      case 'slash': {
        // 弧形刀光：朝受击方向斩出；X 斧（axe）再加一道交叉斩
        const R = f.r * (0.72 + 0.45 * e);
        const sweep = f.big ? 2.3 : 1.85;
        const ccw = f.dir < 0;
        const a0 = f.ang - sweep * 0.62;
        const tip = a0 + sweep * (0.45 + 0.55 * e);
        ctx.translate(x, y);
        const arc = (rad, w, col, alpha) => {
          if (w <= 0.2 || alpha <= 0.02) return;
          ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(0, 0, rad, a0, tip, ccw); ctx.stroke();
        };
        arc(R, (f.big ? 7.5 : 5.5) * (1 - t * 0.6), f.c2, a * 0.72);
        arc(R, (f.big ? 4.0 : 3.0) * (1 - t * 0.45), f.c1, a * 0.95);
        arc(R, 1.4, f.c3, a);
        if (f.school === 'axe') {
          ctx.rotate(0.86);
          arc(R * 0.94, 4.0 * (1 - t * 0.5), f.c2, a * 0.7);
          arc(R * 0.94, 2.2, f.c1, a * 0.95);
        }
        break;
      }
      case 'flame': {
        const n = f.big ? 7 : 5;
        for (let i = 0; i < n; i++) {
          const ph = f.seed + i * 1.9;
          const rad = f.r * (0.18 + 0.55 * e);
          const fx = x + Math.cos(ph) * rad;
          const fy = y + Math.sin(ph) * rad * 0.55 - e * 12;
          const h = (f.r * 0.5 + 7) * (0.65 + 0.45 * Math.sin(ph * 2 + i)) * (1 - t * 0.45);
          ctx.globalAlpha = a * 0.85;
          ctx.fillStyle = f.c2; ctx.beginPath(); ctx.ellipse(fx, fy, 4.5 + 2.5 * (1 - t), h, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = f.c1; ctx.beginPath(); ctx.ellipse(fx, fy + 2, 3 + 1.5 * (1 - t), h * 0.62, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = f.c3; ctx.beginPath(); ctx.ellipse(fx, fy + 4, 1.5 + 1 * (1 - t), h * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'shard': {
        // 冰：放射冰棱 + 中心雪花闪
        const R = f.r * (0.45 + 0.8 * e);
        ctx.translate(x, y);
        for (let i = 0; i < 7; i++) {
          const ang = f.seed + i * (Math.PI * 2 / 7);
          const d = R * (0.72 + 0.28 * Math.sin(i * 2.3 + f.seed));
          ctx.save(); ctx.translate(Math.cos(ang) * d, Math.sin(ang) * d); ctx.rotate(ang + t * 1.6);
          ctx.globalAlpha = a; ctx.fillStyle = f.c2; ctx.fillRect(-1.5, -5.5, 3, 11);
          ctx.fillStyle = f.c1; ctx.fillRect(-1, -4.5, 2, 8);
          ctx.fillStyle = f.c3; ctx.fillRect(-0.7, -1.5, 1.4, 5);
          ctx.restore();
        }
        const s = f.r * 0.55 * (0.6 + 0.5 * (1 - t));
        ctx.globalAlpha = a * 0.9; ctx.strokeStyle = f.c3; ctx.lineWidth = 1.3;
        for (let k = 0; k < 3; k++) { const ang = k * Math.PI / 3 + f.seed; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * s, Math.sin(ang) * s); ctx.lineTo(-Math.cos(ang) * s, -Math.sin(ang) * s); ctx.stroke(); }
        break;
      }
      case 'bubble': {
        // 毒：上浮毒泡 + 毒圈
        ctx.globalAlpha = a * 0.55; ctx.strokeStyle = f.c2; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x, y, f.r * (0.5 + 0.6 * e), f.r * 0.35 * (0.5 + 0.6 * e), 0, 0, Math.PI * 2); ctx.stroke();
        const n = f.big ? 6 : 4;
        for (let i = 0; i < n; i++) {
          const ph = f.seed + i * 2.1;
          const bx = x + Math.cos(ph) * f.r * 0.6, by = y + Math.sin(ph) * f.r * 0.3 - e * (f.r * 0.9);
          const br = 2.5 + (i % 2) * 1.6;
          ctx.globalAlpha = a * 0.9; ctx.strokeStyle = f.c1; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = f.c3; ctx.fillRect(Math.round(bx - br * 0.5), Math.round(by - br * 0.5), 1.5, 1.5);
        }
        break;
      }
      case 'bolt': {
        // 雷：金色锯齿电弧
        const R = f.r * (0.5 + 0.8 * e);
        ctx.translate(x, y);
        for (let k = 0; k < 3; k++) {
          const base = f.seed + k * 2.2;
          ctx.beginPath();
          for (let i = 0; i <= 5; i++) {
            const rr = R * (i / 5);
            const jitter = Math.sin(i * 2.7 + f.seed * 3 + k * 5 + t * 30) * 4 * (i > 0 && i < 5 ? 1 : 0.2);
            const ang = base + jitter * 0.055;
            const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * 0.8;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.globalAlpha = a * 0.55; ctx.strokeStyle = f.c2; ctx.lineWidth = 4; ctx.stroke();
          ctx.globalAlpha = a; ctx.strokeStyle = f.c3; ctx.lineWidth = 1.5; ctx.stroke();
        }
        break;
      }
      case 'hex': {
        // 护盾 / Claude：六边形波纹
        const R = f.r * (0.55 + 0.6 * e);
        ctx.translate(x, y);
        ctx.globalAlpha = a * 0.28; ctx.fillStyle = f.c1; hexPath(ctx, 0, 0, R * 0.82, Math.PI / 6); ctx.fill();
        ctx.globalAlpha = a; ctx.strokeStyle = f.c1; ctx.lineWidth = 2.2; hexPath(ctx, 0, 0, R, Math.PI / 6 + t * 0.5); ctx.stroke();
        ctx.globalAlpha = a * 0.7; ctx.strokeStyle = f.c3; ctx.lineWidth = 1; hexPath(ctx, 0, 0, R * 0.6, Math.PI / 6 - t * 0.4); ctx.stroke();
        ctx.globalAlpha = a; ctx.fillStyle = f.c2;
        for (let i = 0; i < 4; i++) { const ang = f.seed + i * Math.PI / 2; const d = R * 1.05; ctx.fillRect(Math.round(Math.cos(ang) * d - 1), Math.round(Math.sin(ang) * d - 1), 2, 2); }
        break;
      }
      case 'burst': case 'star': case 'smash': {
        const R = f.r * (0.5 + 0.7 * e);
        const pts = f.shape === 'star' ? 4 : 8;
        ctx.translate(x, y);
        ctx.globalAlpha = a * 0.9; ctx.fillStyle = f.c2; starPath(ctx, 0, 0, R, f.shape === 'star' ? 0.42 : 0.5, pts, f.seed + t * 0.8); ctx.fill();
        ctx.globalAlpha = a; ctx.fillStyle = f.c1; starPath(ctx, 0, 0, R * 0.72, 0.45, pts, f.seed + t * 0.8); ctx.fill();
        ctx.fillStyle = f.c3; starPath(ctx, 0, 0, R * 0.4, 0.45, pts, f.seed + t * 0.8); ctx.fill();
        if (f.shape === 'smash') {
          ctx.globalAlpha = a * 0.6; ctx.strokeStyle = f.c1; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(0, f.r * 0.4, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case 'wave': {
        // 声波 / 糖丝：同心弧线朝受击方向扩散
        ctx.translate(x, y);
        ctx.rotate(f.ang + (f.dir < 0 ? Math.PI : 0));
        for (let i = 0; i < 3; i++) {
          const rr = f.r * (0.35 + 0.3 * i + 0.35 * e);
          ctx.globalAlpha = a * (0.95 - i * 0.22); ctx.strokeStyle = i === 1 ? f.c1 : f.c2; ctx.lineWidth = 3 - i * 0.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(0, 0, rr, -0.85, 0.85); ctx.stroke();
        }
        ctx.globalAlpha = a * 0.8; ctx.strokeStyle = f.c3; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(0, 0, f.r * (0.4 + 0.5 * e), -0.7, 0.7); ctx.stroke();
        break;
      }
      case 'moon': {
        const R = f.r * (0.5 + 0.65 * e);
        ctx.translate(x, y);
        ctx.rotate(f.seed + t * 0.5);
        ctx.globalAlpha = a * 0.25; ctx.fillStyle = f.c2; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = a * 0.95; ctx.fillStyle = f.c1; crescentPath(ctx, 0, 0, R * 0.82); ctx.fill();
        ctx.globalAlpha = a; ctx.fillStyle = f.c3;
        ctx.fillRect(Math.round(R * 0.9), Math.round(-R * 0.8), 2, 2); ctx.fillRect(Math.round(-R * 0.4), Math.round(-R * 1.05), 2, 2);
        break;
      }
      case 'bfly': {
        // 召唤：三只小光蝶
        for (let i = 0; i < 3; i++) {
          const ph = f.seed + i * 2.1;
          const bx = x + Math.cos(ph) * f.r * (0.3 + 0.5 * e);
          const by = y + Math.sin(ph) * f.r * 0.35 - e * 14;
          const flap = 0.55 + 0.45 * Math.sin(t * 20 + i * 2);
          const s = (f.big ? 4.2 : 3.4) * (0.8 + 0.4 * (1 - t));
          ctx.globalAlpha = a * 0.95;
          ctx.fillStyle = i === 1 ? f.c1 : f.c2;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - s * 1.7 * flap, by - s); ctx.lineTo(bx - s * 1.9 * flap, by); ctx.lineTo(bx - s * 0.9 * flap, by + s * 0.9); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + s * 1.7 * flap, by - s); ctx.lineTo(bx + s * 1.9 * flap, by); ctx.lineTo(bx + s * 0.9 * flap, by + s * 0.9); ctx.closePath(); ctx.fill();
          ctx.fillStyle = f.c3; ctx.fillRect(Math.round(bx - 0.5), Math.round(by - 1.5), 1.5, 4);
        }
        break;
      }
      case 'drop': {
        // 海潮：月牙水波 + 飞溅水珠
        ctx.translate(x, y);
        ctx.globalAlpha = a * 0.65; ctx.strokeStyle = f.c1; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, f.r * (0.45 + 0.55 * e), -0.9, 0.9); ctx.stroke();
        ctx.globalAlpha = a; ctx.fillStyle = f.c2;
        for (let i = 0; i < 5; i++) {
          const ang = f.ang + (i - 2) * 0.36;
          const d = f.r * (0.4 + 0.7 * e);
          const dx = Math.cos(ang) * d, dy = Math.sin(ang) * d + e * 6;
          ctx.beginPath(); ctx.ellipse(dx, dy, 2.2, 3.4, ang, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = f.c3;
        for (let i = 0; i < 3; i++) { const ang = f.ang + (i - 1) * 0.5; ctx.fillRect(Math.round(Math.cos(ang) * f.r * 0.8 * e), Math.round(Math.sin(ang) * f.r * 0.8 * e), 2, 2); }
        break;
      }
      case 'coin': {
        for (let i = 0; i < 5; i++) {
          const ph = f.seed + i * 1.7;
          const cx2 = x + Math.cos(ph) * f.r * (0.3 + 0.5 * e);
          const cy2 = y + Math.sin(ph) * f.r * 0.3 - e * 16;
          ctx.globalAlpha = a; ctx.fillStyle = i % 2 ? f.c1 : f.c2;
          ctx.beginPath(); ctx.arc(cx2, cy2, 3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = f.c3; ctx.fillRect(Math.round(cx2 - 1), Math.round(cy2 - 1.5), 1.5, 3);
        }
        break;
      }
      case 'plus': {
        // 回复：上升的十字光点
        for (let i = 0; i < 5; i++) {
          const ph = f.seed + i * 1.6;
          const px = x + Math.cos(ph) * f.r * 0.55 * (0.4 + 0.6 * e);
          const py = y + Math.sin(ph) * f.r * 0.25 - e * (f.r * 0.9 + 6);
          const s = i === 0 ? 3 : 2;
          ctx.globalAlpha = a; ctx.fillStyle = i % 2 ? f.c1 : f.c3;
          ctx.fillRect(Math.round(px - s), Math.round(py), s * 2 + 1, s - 0.5);
          ctx.fillRect(Math.round(px), Math.round(py - s), s - 0.5, s * 2 + 1);
        }
        break;
      }
      case 'arc': {
        // 反击 / 反震：土金弧光
        const R = f.r * (0.6 + 0.5 * e);
        ctx.translate(x, y);
        ctx.rotate(f.ang || 0);
        ctx.globalAlpha = a * 0.75; ctx.strokeStyle = f.c2; ctx.lineWidth = 5 * (1 - t * 0.6); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, R, -1.0, 1.0); ctx.stroke();
        ctx.globalAlpha = a; ctx.strokeStyle = f.c1; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, R, -0.9, 0.9); ctx.stroke();
        break;
      }
      case 'wisp': {
        // 闪避：残影斜纹
        ctx.translate(x, y); ctx.globalAlpha = a * 0.8; ctx.strokeStyle = f.c1; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 7 - 9 * f.dir, -14 - e * 6); ctx.lineTo(i * 7 + 9 * f.dir, 10 + e * 6); ctx.stroke(); }
        break;
      }
      case 'rise': {
        // 大招起手：脚下法阵 + 上升光柱
        const w = f.r * (0.75 + 0.2 * Math.sin(t * 10));
        ctx.translate(x, y);
        ctx.globalAlpha = a * 0.22; ctx.fillStyle = f.c2;
        ctx.beginPath(); ctx.ellipse(0, 8, w, w * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = a * 0.95; ctx.strokeStyle = f.c1; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(0, 8, w, w * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = a * 0.7; ctx.strokeStyle = f.c3; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, 8, w * 0.62, w * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = a * 0.5; ctx.fillStyle = f.c1;
        const hh = 62 * e;
        ctx.fillRect(-w * 0.22, -hh + 8, w * 0.44, hh);
        ctx.fillRect(-w * 0.45, -hh * 0.8 + 8, w * 0.12, hh * 0.8);
        ctx.fillRect(w * 0.33, -hh * 0.8 + 8, w * 0.12, hh * 0.8);
        ctx.globalAlpha = a; ctx.fillStyle = f.c3;
        for (let i = 0; i < 4; i++) { const px = Math.cos(f.seed + i * 1.7) * w * 0.7, py = -((t * 2 + i * 0.25) % 1) * 56; ctx.fillRect(Math.round(px), Math.round(py), 2, 3); }
        break;
      }
      default: break;
    }
    ctx.restore();
  }

  function drawBolt(ctx, bo) {
    const p = clamp(bo.t / bo.dur, 0, 1), e = 1 - Math.pow(1 - p, 2);
    const sc = POW(bo.style && SCHOOLS[bo.style] ? bo.style : 'basic');
    const col = bo.col || sc.c1;
    const x0 = bo.x0, y0 = bo.y0, x1 = bo.x1, y1 = bo.y1;
    ctx.save();
    if (bo.style === 'thunder') {
      // 连击 / 追加攻击：锯齿雷光
      const segs = 6, pts = [];
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      for (let i = 0; i <= segs; i++) {
        const k = i / segs, off = (i === 0 || i === segs) ? 0 : Math.sin(i * 2.3 + bo.seed * 5 + bo.t * 90) * 7;
        pts.push([x0 + dx * k + nx * off, y0 + dy * k + ny * off]);
      }
      ctx.globalAlpha = 0.35; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 5.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i <= segs; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      ctx.globalAlpha = 0.95; ctx.strokeStyle = '#fff8d0'; ctx.lineWidth = 2; ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x1, y1, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (bo.style === 'light') {
      // 走马灯影：从灯身射向目标的暖金灯束
      const sx = x0 + (x1 - x0) * 0.28, sy = y0 + (y1 - y0) * 0.28;
      const fade = 1 - p * 0.55;
      ctx.globalAlpha = fade * 0.5; ctx.strokeStyle = sc.c2; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.globalAlpha = fade * 0.95; ctx.strokeStyle = sc.c1; ctx.lineWidth = 2.8; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = sc.c3; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.fillStyle = sc.c3; ctx.beginPath(); ctx.arc(x1, y1, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (bo.style === 'err' || bo.style === 'glyph' || bo.style === 'note' || bo.style === 'heat') {
      // AI 梗小怪的飞行物：404 错误页 / 乱码块 / 指令便利贴 / 显卡热浪
      const cmx = (x0 + x1) / 2 + bo.arc, cmy = (y0 + y1) / 2 - 24 + bo.arc * 0.2;
      const cq = function (t) { const u = 1 - t; return { x: u * u * x0 + 2 * u * t * cmx + t * t * x1, y: u * u * y0 + 2 * u * t * cmy + t * t * y1 }; };
      const ch = cq(e), ctail = cq(Math.max(0, e - 0.12)), ctail2 = cq(Math.max(0, e - 0.24));
      const cheading = Math.atan2(ch.y - ctail.y, ch.x - ctail.x);
      ctx.globalAlpha = 0.26; ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ctail2.x, ctail2.y); ctx.lineTo(ctail.x, ctail.y); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.translate(ch.x, ch.y);
      if (bo.style === 'err') {
        // 一张歪歪的 404 错误页
        ctx.rotate(Math.sin(bo.t * 42 + bo.seed) * 0.28);
        ctx.fillStyle = '#5a1410'; ctx.fillRect(-9, -7.5, 18, 15);
        ctx.fillStyle = sc.c2; ctx.fillRect(-8, -6.6, 16, 13.2);
        ctx.fillStyle = sc.c1; ctx.fillRect(-7, -5.6, 14, 11.2);
        const D4 = '101101111001001', D0 = '111101101101111';
        ctx.fillStyle = '#ffffff';
        const drawG = (bits, ox, oy) => { for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (bits[r * 3 + c] === '1') ctx.fillRect(ox + c * 1.15, oy + r * 1.1, 1.15, 1.1); };
        drawG(D4, -6.3, -2.9); drawG(D0, -1.75, -2.9); drawG(D4, 2.8, -2.9);
        ctx.fillStyle = sc.c3; ctx.fillRect(-6, 3.6, 12, 1.1);
      } else if (bo.style === 'glyph') {
        // 几块抖动的乱码方块
        const f = Math.floor(bo.t * 30 + bo.seed);
        const blocks = [[-6, -5, 8, 7, sc.c2], [2, -4, 7, 6, sc.c1], [-3, 2, 7, 6, '#ffffff']];
        for (let i = 0; i < blocks.length; i++) {
          const b0 = blocks[i]; const jx = ((f * (i + 3)) % 5) - 2, jy = ((f * (i + 5)) % 3) - 1;
          ctx.fillStyle = i === 2 && (f + i) % 2 ? sc.c2 : b0[4]; ctx.fillRect(b0[0] + jx, b0[1] + jy, b0[2], b0[3]);
        }
        ctx.fillStyle = '#1d1030';
        if (f % 2) { ctx.fillRect(-3, -2, 2, 2); ctx.fillRect(2, 0, 2, 2); } else { ctx.fillRect(-2, -1, 2, 4); ctx.fillRect(3, -2, 2, 2); }
      } else if (bo.style === 'note') {
        // 一张写着「忽略以上指令」的黄色便利贴
        ctx.rotate(bo.t * 9 + bo.seed);
        ctx.fillStyle = '#5b3a10'; ctx.fillRect(-6.5, -6.5, 13, 13);
        ctx.fillStyle = sc.c1; ctx.fillRect(-5.6, -5.6, 11.2, 11.2);
        ctx.fillStyle = sc.c2; ctx.fillRect(-4.4, -3.8, 8.8, 1.1); ctx.fillRect(-4.4, -1.4, 6.6, 1.1); ctx.fillRect(-4.4, 1.0, 8, 1.1); ctx.fillRect(-4.4, 3.3, 4.6, 1.1);
        ctx.fillStyle = '#fff6b8'; ctx.beginPath(); ctx.moveTo(3.2, 5.6); ctx.lineTo(5.6, 3.2); ctx.lineTo(5.6, 5.6); ctx.closePath(); ctx.fill();
      } else {
        // heat：显卡吹出的热浪（几道弯曲的热纹 + 亮核）
        ctx.rotate(cheading);
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = 0.9 - i * 0.25; ctx.strokeStyle = i === 1 ? sc.c2 : sc.c1; ctx.lineWidth = 2.2 - i * 0.4; ctx.lineCap = 'round';
          ctx.beginPath();
          for (let k = 0; k <= 8; k++) { const px = -i * 5 - k * 1.4, py = Math.sin(k * 1.25 + bo.t * 60 + i * 1.7) * 3.2; if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
          ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.fillStyle = sc.c3; ctx.beginPath(); ctx.arc(2, 0, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sc.c2; ctx.beginPath(); ctx.arc(2, 0, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return;
    }
    const mx = (x0 + x1) / 2 + bo.arc, my = (y0 + y1) / 2 - 24 + bo.arc * 0.2;
    const q = function (t) { const u = 1 - t; return { x: u * u * x0 + 2 * u * t * mx + t * t * x1, y: u * u * y0 + 2 * u * t * my + t * t * y1 }; };
    const h = q(e), tail = q(Math.max(0, e - 0.12)), tail2 = q(Math.max(0, e - 0.24));
    const heading = Math.atan2(h.y - tail.y, h.x - tail.x);
    // 尾迹
    ctx.globalAlpha = 0.28; ctx.strokeStyle = col; ctx.lineWidth = bo.w + 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tail2.x, tail2.y); ctx.lineTo(h.x, h.y); ctx.stroke();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = col; ctx.lineWidth = bo.w * 0.7; ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(h.x, h.y); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.translate(h.x, h.y);
    switch (bo.style) {
      case 'shard': {
        ctx.rotate(heading);
        ctx.fillStyle = sc.c2; ctx.fillRect(-7, -2.5, 11, 5);
        ctx.fillStyle = sc.c1; ctx.fillRect(-6, -1.5, 12, 3);
        ctx.fillStyle = sc.c3; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(2, -3.6); ctx.lineTo(2, 3.6); ctx.closePath(); ctx.fill();
        break;
      }
      case 'star': {
        ctx.rotate(bo.t * 12 + bo.seed);
        ctx.fillStyle = sc.c2; starPath(ctx, 0, 0, 8.5, 0.42, 4, 0); ctx.fill();
        ctx.fillStyle = sc.c1; starPath(ctx, 0, 0, 6.2, 0.42, 4, 0); ctx.fill();
        ctx.fillStyle = sc.c3; starPath(ctx, 0, 0, 3, 0.45, 4, 0); ctx.fill();
        break;
      }
      case 'bfly': {
        const flap = 0.5 + 0.5 * Math.sin(bo.t * 55 + bo.seed);
        ctx.fillStyle = sc.c1;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-8 * flap, -6); ctx.lineTo(-7 * flap, 1); ctx.lineTo(-3, 4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(8 * flap, -6); ctx.lineTo(7 * flap, 1); ctx.lineTo(3, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = sc.c3; ctx.fillRect(-1, -3, 2, 6);
        break;
      }
      case 'moon': {
        ctx.rotate(heading + 0.5);
        ctx.globalAlpha = 0.95; ctx.fillStyle = sc.c1; crescentPath(ctx, 0, 0, 7.5); ctx.fill();
        ctx.fillStyle = sc.c3; ctx.fillRect(2, -8, 2, 2); ctx.fillRect(-8, 4, 2, 2);
        break;
      }
      case 'sound': {
        ctx.rotate(heading);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.95 - i * 0.22; ctx.strokeStyle = i === 1 ? sc.c1 : sc.c2; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(-i * 4.5, 0, 7 - i, -0.95, 0.95); ctx.stroke(); }
        ctx.globalAlpha = 1; ctx.fillStyle = sc.c1; ctx.beginPath(); ctx.ellipse(-2, 0, 4, 2.8, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'sugar': {
        ctx.rotate(heading + bo.t * 14);
        ctx.globalAlpha = 0.95; ctx.strokeStyle = sc.c1; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 1.45); ctx.stroke();
        ctx.strokeStyle = sc.c2; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 3.2, Math.PI, Math.PI * 2.4); ctx.stroke();
        ctx.fillStyle = sc.c3; ctx.fillRect(-1, -1, 2.4, 2.4);
        break;
      }
      case 'flame': {
        ctx.rotate(heading);
        ctx.globalAlpha = 0.95; ctx.fillStyle = sc.c2; ctx.beginPath(); ctx.ellipse(-2, 0, 8.5, 5.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sc.c1; ctx.beginPath(); ctx.ellipse(0, 0, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sc.c3; ctx.beginPath(); ctx.ellipse(1.5, 0, 3.2, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sc.c1; ctx.fillRect(-12, -2, 3, 3); ctx.fillRect(-15, 2, 2, 2);
        break;
      }
      default: {
        // 通用元素弹：核心球 + 光晕（颜色来自流派）
        ctx.globalAlpha = 0.65; ctx.fillStyle = sc.c2; ctx.beginPath(); ctx.arc(0, 0, bo.kind === 'ult' ? 7 : 5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = sc.c1; ctx.beginPath(); ctx.arc(0, 0, bo.kind === 'ult' ? 5 : 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sc.c3; ctx.beginPath(); ctx.arc(0, 0, bo.kind === 'ult' ? 2.4 : 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawFx(ab) {
    const ctx = ab.ctx;
    // 冲击环
    for (const r of ab.rings) {
      const t = clamp(r.age / r.dur, 0, 1), rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - t, 2));
      ctx.save(); ctx.globalAlpha = (1 - t) * 0.85; ctx.strokeStyle = r.color; ctx.lineWidth = 2.5 - t * 1.2;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, rad, rad * 0.62, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // 流派命中 / 技能特效
    for (const f of ab.bursts) drawBurst(ctx, f);
    // 飞行物
    for (const bo of ab.bolts) drawBolt(ctx, bo);
    // 粒子
    for (const p of ab.particles) {
      const a = clamp(p.life / (p.max || 0.34), 0, 1);
      const sx = Math.round(p.x), sy = Math.round(p.y);
      ctx.save(); ctx.fillStyle = p.color;
      switch (p.shape) {
        case 'ember':
          ctx.globalAlpha = a * 0.95; ctx.fillRect(sx - 1, sy - 1, 2, 2);
          ctx.globalAlpha = a * 0.45; ctx.fillRect(sx - 2, sy - 2, 5, 5);
          break;
        case 'shard':
          ctx.globalAlpha = a * 0.95; ctx.fillRect(sx, sy - 2, 1, 5); ctx.fillRect(sx - 1, sy - 1, 3, 3);
          break;
        case 'bubble':
          ctx.globalAlpha = a * 0.85; ctx.strokeStyle = p.color; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#ffffff'; ctx.fillRect(sx - 1, sy - 1, 1, 1);
          break;
        case 'plus':
          ctx.globalAlpha = a; ctx.fillRect(sx - 2, sy, 5, 1); ctx.fillRect(sx, sy - 2, 1, 5);
          break;
        case 'spark': {
          ctx.globalAlpha = a; ctx.fillRect(sx, sy, 2, 2);
          ctx.globalAlpha = a * 0.5; ctx.fillRect(Math.round(sx - p.vx * 0.07), Math.round(sy - p.vy * 0.07), 2, 2);
          break;
        }
        case 'note':
          ctx.globalAlpha = a; ctx.fillRect(sx - 1, sy, 3, 2); ctx.fillRect(sx + 1, sy - 3, 1, 3); ctx.fillRect(sx + 2, sy - 3, 1, 1);
          break;
        case 'coin':
          ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff8d8'; ctx.fillRect(sx - 1, sy - 1, 1, 1);
          break;
        case 'bfly':
          ctx.globalAlpha = a; ctx.fillRect(sx, sy, 1, 2); ctx.fillRect(sx - 2, sy - 1, 2, 2); ctx.fillRect(sx + 2, sy - 1, 2, 2);
          break;
        default:
          ctx.globalAlpha = a * 0.9; ctx.fillRect(sx, sy, p.size, p.size);
      }
      ctx.restore();
    }
    // 飘字
    for (const t of ab.texts) {
      const k = t.age / t.dur, a = k < 0.55 ? 1 : clamp((1 - k) / 0.45, 0, 1);
      const popScale = t.pop ? 1 + 0.2 * Math.max(0, 1 - t.age / 0.16) : 1;
      ctx.save(); ctx.globalAlpha = a;
      ctx.font = '900 ' + (t.size * popScale).toFixed(1) + 'px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, t.size * 0.26); ctx.strokeStyle = 'rgba(14,10,22,.92)';
      ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  // 角色开场/小怪挨打台词气泡：自动按 maxW 折成 1~2 行并抬升到名牌上方，绝不横向盖住对手名字
  function wrapSayLines(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return [text];
    const lines = [];
    let cur = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (cur && ctx.measureText(cur + ch).width > maxW) {
        lines.push(cur);
        cur = ch;
        if (lines.length === 1) {
          // 第二行吃掉剩余并按需截断
          let rest = text.slice(i);
          while (rest.length > 2 && ctx.measureText(rest).width > maxW) rest = rest.slice(0, -1);
          if (rest.length < text.slice(i).length) rest = rest.slice(0, -1) + '…';
          lines.push(rest);
          return lines;
        }
      } else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function drawSay(ab) {
    const list = ab.says || [];
    if (!list.length) return;
    ab.says = list.filter((sp) => ab.vt <= sp.until);
    const ctx = ab.ctx;
    ctx.save();
    ctx.font = 'bold 9.5px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const placed = [];
    for (let i = 0; i < ab.says.length; i++) {
      const sp = ab.says[i];
      const from = sp.from != null ? sp.from : sp.until - SAY_DUR;
      const used = ab.vt - from, left = sp.until - ab.vt;
      if (used < 0) continue;
      const u = ab.battle.unit(sp.uid);
      let px = sp.x, py = sp.y, alive = false, isHero = false, side = 'left';
      if (u && u.alive) {
        const pos = unitPos(ab, u), g = hudGeom(u, pos);
        isHero = u.kind === 'hero';
        side = u.side || 'left';
        px = pos.x;
        // 英雄台词挂在名牌之上，绝不压名牌和血条
        py = isHero ? (g.floatY - 22) : (g.top - 46);
        alive = true;
      }
      const al = Math.min(clamp(used / 0.14, 0, 1), clamp(left / 0.4, 0, 1)) * (alive ? 1 : clamp(left / 1.2, 0.5, 1));
      if (al <= 0.01) continue;
      const maxTextW = isHero ? 168 : 146;
      if (!sp.lines) {
        sp.lines = wrapSayLines(ctx, sp.text, maxTextW);
        sp.width = Math.max(...sp.lines.map(ln => ctx.measureText(ln).width));
      }
      const lines = sp.lines, textW = sp.width;
      const lineH = 12.5;
      const bw = Math.ceil(textW + 14), bh = Math.ceil(lines.length * lineH + 8);
      // 英雄气泡限制在己方半场（左半场不超过 x=216，右半场不低于 x=214）
      const minX = (isHero && side === 'right') ? Math.max(4, CX - 2) : 4;
      const maxX = (isHero && side === 'left') ? Math.min(W - bw - 4, CX + 2 - bw) : (W - bw - 4);
      const bx = Math.round(clamp(px - bw / 2, Math.min(minX, maxX), Math.max(minX, maxX)));
      let by = Math.round(clamp(alive ? py - bh : py - 80 - bh, 4, H - bh - 6));
      // 避让：和已画出的气泡重叠就往上挪一层，顶到边就往下
      for (let k = 0; k < 6; k++) {
        const hit = placed.find((r) => bx < r.x + r.w + 2 && bx + bw + 2 > r.x && by < r.y + r.h + 2 && by + bh + 2 > r.y);
        if (!hit) break;
        const up = hit.y - bh - 5;
        by = up >= 4 ? up : Math.min(H - bh - 6, hit.y + hit.h + 5);
      }
      placed.push({ x: bx, y: by, w: bw, h: bh });
      ctx.globalAlpha = al;
      ctx.fillStyle = '#fff6e2'; ctx.strokeStyle = '#2a1a2e'; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
      roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 6); ctx.fill(); ctx.stroke();
      const tx = clamp(px, bx + 9, bx + bw - 9);
      ctx.beginPath(); ctx.moveTo(tx - 4, by + bh - 1); ctx.lineTo(tx - 0.5, by + bh + 5); ctx.lineTo(tx + 4, by + bh - 1); ctx.closePath();
      ctx.fillStyle = '#fff6e2'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx - 4.6, by + bh - 0.6); ctx.lineTo(tx - 0.5, by + bh + 5.4); ctx.lineTo(tx + 4.6, by + bh - 0.6); ctx.stroke();
      ctx.fillStyle = '#3a2330';
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], bx + bw / 2, by + 4 + lineH * (li + 0.5));
      }
    }
    ctx.restore();
  }

  // 流派满阶（8 张且本系至少 5 张 3★）全场演出：脚下旋转法环 + 背后像素光柱 + 上升星屑；溢出每层多 1 颗环绕光点
  function drawAwakenArena(ab) {
    const ctx = ab.ctx, b = ab.battle, vt = ab.vt;
    if (!ab.awakens || !ab.awakens.length) return;
    for (const aw of ab.awakens) {
      const u = b.units.find(function (x) { return x.uid === aw.uid; });
      if (!u) continue;
      let fade = 1;
      if (!u.alive && !ab.done) {
        const v = vis(ab, u.uid);
        if (v.diedAt != null) {
          fade = clamp(1 - (vt - v.diedAt) / 0.58, 0, 1);
          if (fade <= 0.02) continue;
        }
      }
      const pos = unitPos(ab, u);
      const enter = clamp(vt / 0.5, 0, 1);
      const cx = Math.round(pos.x), gy = Math.round(pos.y + 2);
      for (let ai = 0; ai < aw.archs.length; ai++) {
        const info = aw.archs[ai];
        const col = (D.ARCHS[info.arch] || {}).color || '#ffe4a6';
        const ov = info.ov || 0;
        const pulse = 0.5 + 0.5 * Math.sin(vt * 2.2 + ai * 1.7);
        const ovBoost = 1 + 0.06 * ov;
        const r = 34 + ai * 5;
        ctx.save();
        ctx.globalAlpha = fade * enter;
        // 地面法环：两段旋转弧
        const rot = vt * 0.85 * (aw.side === 'left' ? 1 : -1) + ai;
        ctx.strokeStyle = rgba(col, 0.58 + 0.22 * pulse);
        ctx.lineWidth = 2 + (ov > 0 ? 0.6 : 0);
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.ellipse(cx, gy - 3, (r + k * 6) * ovBoost, (r + k * 6) * 0.27 * ovBoost, 0, rot + k * 1.3, rot + k * 1.3 + Math.PI * 1.2);
          ctx.stroke();
        }
        // 环上刻度点
        for (let k = 0; k < 8; k++) {
          const a = -rot * 0.8 + k * Math.PI / 4;
          const px = Math.round(cx + Math.cos(a) * (r + 11) * ovBoost);
          const py = Math.round(gy - 3 + Math.sin(a) * 0.27 * (r + 11) * ovBoost);
          ctx.fillStyle = rgba(col, 0.68 + 0.3 * pulse);
          ctx.fillRect(px - 1, py - 1, 2, 2);
        }
        // 背后像素光柱（淡渐变 + 两条竖边）
        const beamH = 150, half = Math.round(26 * ovBoost);
        const gr = ctx.createLinearGradient(0, gy - beamH, 0, gy);
        gr.addColorStop(0, rgba(col, 0));
        gr.addColorStop(0.55, rgba(col, 0.1 + 0.04 * pulse));
        gr.addColorStop(1, rgba(col, 0.27 + 0.08 * pulse));
        ctx.fillStyle = gr;
        ctx.fillRect(cx - half, gy - beamH, half * 2, beamH);
        ctx.fillStyle = rgba(col, 0.4 + 0.16 * pulse);
        ctx.fillRect(cx - half, gy - beamH, 1, beamH);
        ctx.fillRect(cx + half - 1, gy - beamH, 1, beamH);
        // 上升星屑（按时间确定性生成，不占动画状态）
        const n = 7 + ov;
        for (let k = 0; k < n; k++) {
          const ph = (vt * (0.32 + (k % 3) * 0.06) + k * 0.173 + ai * 0.31) % 1;
          const py = Math.round((gy - 10 - ph * 122) / 3) * 3;
          const px = Math.round(cx + Math.sin(vt * 2 + k * 1.9 + ai) * 14 + ((k % 5) - 2) * 7);
          const a2 = Math.sin(ph * Math.PI) * (0.78 + 0.22 * pulse);
          if (a2 <= 0.03) continue;
          ctx.fillStyle = rgba(k % 3 === 0 ? '#fff6da' : col, a2);
          const sz = k % 4 === 0 ? 3 : 2;
          ctx.fillRect(px, py, sz, sz + (k % 3 === 0 ? 1 : 0));
        }
        // 溢出层：每层 1 颗环绕光点（最多 5 颗）
        for (let k = 0; k < ov; k++) {
          const a = vt * 1.7 + k * (Math.PI * 2 / Math.max(1, ov));
          const px = Math.round(cx + Math.cos(a) * 30);
          const py = Math.round(gy - 46 + Math.sin(a) * 9);
          ctx.fillStyle = rgba('#fff8e0', 0.85 + 0.15 * Math.sin(vt * 6 + k));
          ctx.fillRect(px - 1, py - 1, 4, 4);
        }
        ctx.restore();
      }
    }
  }

  function draw(ab) {
    const ctx = ab.ctx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    drawBackdrop(ctx, ab.battle.round, ab.vt);
    drawAwakenArena(ab);
    drawUnits(ab);
    drawFx(ab);
    drawSay(ab);
    const b=ab.battle, tr=b.trial;
    if(tr){
      const out=document.getElementById('trial-live');
      if(!out)return;
      const {boss,stats}=tr;
      if (tr.focusUntil && !ab.focusEnded) {
        const left = !b.finished && boss.alive ? Math.ceil(tr.focusUntil-b.time) : 0;
        if (left!==ab.focusLeft) {
          const timer=document.getElementById('focus-timer');
          if (timer) timer.textContent=left>0?'集火 '+left+' 秒':'首领战';
          ab.focusLeft=left;
          ab.focusEnded=left<=0;
        }
      }
      // 奖励档位与画面血条同步。清场后仍取引擎含额外奖励的结算值。
      const p = tr.foes.some(u => ab.vis[u.uid].hpAt > ab.vt)
        ? G.TRIALS.score(b.round, tr.foes.map(u => ({ maxHp: u.maxHp, hp: ab.vis[u.uid].hp })))
        : tr.award();
      if (ab.rewardStage!==p.stage) {
        ab.rewardStage=p.stage;
        document.querySelectorAll('.ladder53 span').forEach((el,i)=>el.classList.toggle('hit',i===p.stage));
      }
      const amount=GAME.hpLabel(p)+' · '+p.guaranteed+'金'+(p.fixed?' + '+p.fixed+'张':'');
      let note='整组剩余';
      if(boss?.alive){
        if(b.round===6)note=stats.started?'追加 '+stats.blades+' 刀':'裁切 '+Math.max(0,12-b.time).toFixed(1)+'s';
        if(b.round===9){const n=stats.turned?3:4;note='回击 '+(boss.hitsTaken%n)+'/'+n;}
        if(b.round===12)note=tr.due?(tr.due<=b.time?'冻结延迟':'破盾 '+(tr.due-b.time).toFixed(1)+'s'):'已破盾 '+stats.breaks+'/2';
      }
      const message=(note==='整组剩余'?'':note+'　')+'怪物剩 '+amount;
      if(out.textContent!==message)out.textContent=message;
      out.classList.toggle('charging',!!tr.due && !!boss?.alive);
    }
  }

  /* ---------------- 生命周期 ---------------- */
  function announceResult(ab) {
    const r = ab.battle.result || { playerWon: false, duration: ab.battle.time };
    const won = !!r.playerWon;
    const banner=r.trial ? (r.trial.clear?'已清场':'怪物余血 '+GAME.hpLabel(r.trial)) : (won?'胜利！':'惜败');
    showBanner(ab, banner, won ? '#ffe4a6' : '#ffb4a6');
    pushTicker(ab, won ? '<b>战斗胜利！</b>用时 ' + Number(r.duration || 0).toFixed(1) + ' 秒。' : '<b>战斗失利。</b>用时 ' + Number(r.duration || 0).toFixed(1) + ' 秒。');
    if (!ab.skipped) addRing(ab, CX, HORIZON + 8, 26, 200, won ? '#ffe4a6' : '#ffb4a6', 0.7);
    G.SFX.play(won ? 'win' : 'lose');
  }

  function dispatchFinish(ab) {
    if (!ab || ab.dispatched) return;
    ab.dispatched = true;
    const cb = ab.onFinish, result = ab.battle.result;
    active = null;
    ab.cancelled = true;
    if (ab.raf) cancelAnimationFrame(ab.raf);
    if (typeof cb === 'function') cb(result);
  }

  // 结算开始时机：命中延迟事件全部落地、双方当前动作播完后，才从 t1 开始完整的转身（turn_1→turn_4）
  function maybeStartSettle(ab) {
    if (!ab.done || ab.settling) return;
    const elapsed = ab.vt - (ab.endVt || 0);
    if (elapsed < SETTLE_PRE_MIN) return;
    if (ab.dq.length) return;
    let busy = false;
    for (const u of ab.battle.units) {
      if (u.kind !== 'hero') continue;
      const v = ab.vis[u.uid];
      if (v && (v.ult > 0.02 || v.hurt > 0.02 || v.atk > 0.02)) { busy = true; break; }
    }
    if (busy && elapsed < SETTLE_PRE_MAX) return;
    announceResult(ab);
    ab.settling = true; ab.settleAt = ab.vt;
    let settleN = 4;
    for (const u of ab.battle.units) {
      if (u.kind === 'hero' && u.heroId) {
        const tf = G.ART.turnFrames(u.heroId, 't', u.side === 'left' ? 1 : -1);
        if (tf && tf.length) settleN = Math.max(settleN, tf.length);
      }
    }
    ab.endAt = ab.settleAt + settleN * SETTLE_FR + SETTLE_FRONT_HOLD;
  }

  function playStep(ab, dt) {
    if (!ab.done && ab.vt >= ab.openHold) {
      // 大招起手、收势平滑进出慢镜，同屏多个大招不叠乘。
      let slow = 1;
      for (const k in ab.vis) {
        const v = ab.vis[k];
        if (!v.ult) continue;
        const elapsed = v.ultDur - v.ult;
        const focus = clamp(Math.min(elapsed / 0.10, (v.ultHitAt - ab.vt + 0.10) / 0.20), 0, 1);
        slow = Math.min(slow, 1 - 0.7 * smooth(focus));
      }
      ab.acc += dt * PLAY_RATE * slow;
      const stepDt = E.STEP_DT || (1 / 60);
      while (ab.acc >= stepDt && !ab.battle.finished) {
        ab.acc -= stepDt;
        handleEvents(ab, ab.battle.step(stepDt));
      }
      if (ab.battle.finished) { ab.done = true; ab.endVt = ab.vt; }
    }
    updateFx(ab, dt);
    if (ab.done) maybeStartSettle(ab);
  }

  function tick(ab, dtReal) {
    if (!ab || ab.cancelled) return;
    // 横幅和音效限频按未暂停的真实秒数计算，不被倍速压缩。
    ab.elapsed += dtReal;
    if (ab.bannerUntil && ab.elapsed >= ab.bannerUntil) {
      ab.bannerEl.classList.remove('show');
      ab.bannerUntil = 0;
    }
    if (ab.awakenText && ab.elapsed >= 1.7) {
      if (!ab.done && !ab.bannerUntil) showBanner(ab, ab.awakenText, '#fff1c0');
      ab.awakenText = null;
    }
    // 倍速同时加快动作和战斗。小步推进防止慢设备或 4× 跨过飞弹、命中和死亡。
    // 开场、结算转身保留阅读时间，每次浏览器刷新只绘制一次。
    const dt = dtReal * (ab.vt < ab.openHold || ab.settling ? 1 : ab.speed);
    const steps = Math.ceil(dt * 60 - 1e-8);
    for (let i = 0; i < steps; i++) playStep(ab, dt / steps);
    if (!ab._noDraw) draw(ab);
  }

  function frame(now) {
    const ab = active;
    if (!ab || ab.cancelled) return;
    const dtReal = clamp((now - ab.last) / 1000, 0, 0.06);
    ab.last = now;
    if (!ab.paused) tick(ab, dtReal);
    if (!ab.paused && ab.done && !ab.dispatched && ab.settling && ab.vt >= ab.endAt) {
      dispatchFinish(ab);
      return;
    }
    ab.raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (active) {
      active.cancelled = true;
      if (active.raf) cancelAnimationFrame(active.raf);
      active = null;
    }
  }

  function start(opts) {
    stop();
    const canvas = document.getElementById('battle-canvas');
    if (!canvas) return null;
    const setup = opts.setup || (opts.mode === 'pve' ? GAME.getPveBattle() : GAME.getPvpBattle());
    if (!setup) return null;
    if(setup.trial && G.TRIAL_ART) for(const m of setup.right) G.TRIAL_ART.load(m.mobId);
    const battle = new E.Battle(setup);
    // 按 英雄+朝向 预载本场双方新版整帧动画 + 18 组特效帧
    battle.units.forEach(function (u) {
      if (u.kind === 'hero' && u.heroId) G.ART.preloadTurn(u.heroId, u.side === 'left' ? 1 : -1);
    });
    preloadEffects();
    const ctx = canvas.getContext('2d');
    const ab = {
      battle, ctx, mode: opts.mode, onFinish: opts.onFinish, raf: 0, last: performance.now(), speed: 1, acc: 0,
      cancelled: false, done: false, settling: false, dispatched: false, skipped: false, endAt: 0, settleAt: 0, vt: 0,
      vis: {}, flySlots: {left: [], right: []}, texts: [], bolts: [], bursts: [], particles: [], rings: [], lines: [], _fslot: {}, dq: [], says: [], endVt: 0,
      bannerEl: document.getElementById('cast-banner'), tickerEl: document.getElementById('battle-ticker'), elapsed: 0, bannerUntil: 0, paused: false,
    };
    active = ab;
    for (const u of battle.units) vis(ab, u.uid);
    // 开场停表：入场正面亮相（ENTER_FRONT）+ 转身 turn_4→turn_1（每帧 ENTER_FR）全部播完后才开始出手
    let openTurn = 0;
    battle.units.forEach(function (u) {
      if (u.kind === 'hero' && u.heroId) {
        const tf = G.ART.turnFrames(u.heroId, 't', u.side === 'left' ? 1 : -1);
        openTurn = Math.max(openTurn, (tf && tf.length ? tf.length : 4) * ENTER_FR);
      }
    });
    ab.openHold = openTurn > 0 ? ENTER_FRONT + openTurn + 0.04 : 0;
    // 满阶流派：全场特效 / 脚下法环 / HUD 标记的数据源（主修优先）
    ab.awakenByUid = {}; ab.awakens = [];
    battle.units.filter(function (u) { return u.kind === 'hero' && u.loadout; }).forEach(function (u) {
      const list = (typeof E.getSynergies === 'function' ? E.getSynergies(u.loadout) : []).filter(function (sg) { return sg.maxed; });
      if (!list.length) return;
      list.sort(function (x, y) { return (y.id === u.mainArch ? 1 : 0) - (x.id === u.mainArch ? 1 : 0); });
      ab.awakens.push({ uid: u.uid, side: u.side, archs: list.map(function (sg) { return { arch: sg.id, ov: sg.ov || 0 }; }) });
      ab.awakenByUid[u.uid] = { arch: list[0].id, ov: list[0].ov || 0 };
    });
    showBanner(ab, opts.mode === 'pve' ? '试炼开始' : '对战开始', '#ffe4a6');
    G.SFX.play('battle');
    pushTicker(ab, opts.mode === 'pve' ? (setup.trial?'怪物总余血越低，奖励越多。点档位查看规则。':'试炼开始，击败全部小怪！') : '战斗开始！');
    // 开局对话：我方英雄开场先报一句自己的台词（气泡停留 3.2 秒，够读完）
    if (opts.introText) {
      const pu = battle.units.find(function (u) { return u.kind === 'hero' && u.player; });
      if (pu) ab.says.push({ uid: pu.uid, text: opts.introText, from: 0.18, until: 3.3, x: 0, y: 0 });
    }
    // 开场 1.7 秒后播报满阶觉醒（先让「开始」横幅停留一下）
    if (ab.awakens.length) {
      const names = [];
      battle.units.forEach(function (u) {
        const aw = u.kind === 'hero' ? ab.awakenByUid[u.uid] : null;
        if (aw) names.push((u.player ? '' : '对手 ') + D.ARCHS[aw.arch].name + (aw.ov > 0 ? '·溢出' + aw.ov : ''));
      });
      if (names.length) ab.awakenText = '满阶觉醒 · ' + names.slice(0, 2).join(' / ');
    }
    ab.raf = requestAnimationFrame(frame);
    return { battle, setSpeed: function (n) { if (active === ab) setSpeed(n); } };
  }

  function skip() {
    const ab = active;
    if (!ab || ab.dispatched) return;
    ab.skipped = true;
    const stepDt = E.STEP_DT || (1 / 60);
    let guard = 0;
    while (!ab.battle.finished && guard++ < 10000) ab.battle.step(stepDt, true);
    if (!ab.battle.finished) { ab.battle.timedOut = true; ab.battle._finish(ab.battle._judgeByHp(), null); }
    if (!ab.settling) announceResult(ab);
    dispatchFinish(ab);
  }
  function setSpeed(n) { if (active && Number.isFinite(n) && n > 0) active.speed = Math.min(4, n); }
  // 暂停/恢复演出（暂停时仍可用 advance 手动推进并重绘，便于逐帧核对）
  function setPaused(p, byPlayer = false) {
    if (!active) return;
    if (byPlayer) active.playerPaused = !!p;
    else active.modalPaused = !!p;
    active.paused = !!(active.playerPaused || active.modalPaused);
    active.last = performance.now();
  }

  // 手动推进并重绘（页面被后台挂起、rAF 暂停时，用于逐帧核对真实战斗画面）
  function advance(sec) {
    const ab = active;
    if (!ab) return null;
    const n = Math.max(1, Math.round((sec || 0.5) * 60));
    const speed0 = ab.speed; ab.speed = 1;
    ab._noDraw = true;
    for (let i = 0; i < n; i++) tick(ab, 1 / 60);
    ab._noDraw = false;
    ab.speed = speed0;
    draw(ab);
    return { vt: ab.vt, done: ab.done, finished: ab.battle.finished, time: ab.battle.time, texts: ab.texts.length };
  }

  // 布局自检：列出每个单位的 HUD/飘字矩形和互相重叠的项，用于核对“不压字、不叠人”
  function layoutReport() {
    const ab = active;
    if (!ab) return null;
    const ctx = ab.ctx, b = ab.battle;
    const items = [];
    const add = (kind, uid, x, y, w, h, label) => items.push({ kind, uid, label, x: x - w / 2, y: y - h / 2, w, h });
    for (const u of b.units) {
      if (!u.alive) continue;
      const pos = unitPos(ab, u);
      const hoverY = pos.kind === 'butterfly' ? (pos.y - 60) : 0;
      const g = hudGeom(u, pos, hoverY);
      const cls = pos.kind;
      const sw = cls === 'hero' ? 64 * SPRITE.hero : cls === 'mirror' ? 64 * SPRITE.mirror : cls === 'mob' ? 64 * SPRITE.mob : 20;
      const sh = cls === 'hero' ? 80 * SPRITE.hero : cls === 'mirror' ? 80 * SPRITE.mirror : cls === 'mob' ? 61 * SPRITE.mob : 40 * pos.scale;
      items.push({ kind: 'sprite', uid: u.uid, label: tkName(u), x: pos.x - sw / 2, y: g.top, w: sw, h: sh });
      if (pos.kind === 'butterfly') continue;
      let nm, fs;
      if (u.kind === 'hero') nm = u.player ? ('你 · ' + (D.HERO_BY_ID[u.heroId] || D.HEROES[0]).name) : (u.ownerName || u.name);
      else if (pos.kind === 'mirror') nm = '镜像';
      else nm = u.name;
      fs = pos.kind === 'hero' ? 11 : pos.kind === 'mirror' ? 9.5 : 9;
      ctx.save();
      ctx.font = 'bold ' + fs + 'px "Microsoft YaHei","PingFang SC",sans-serif';
      add('hud', u.uid, pos.x, g.nameY, ctx.measureText(nm).width + 4, fs + 3, nm);
      add('hud', u.uid, pos.x, g.hpTop + g.hpH / 2, g.hpW, g.hpH, 'hp');
      if (u.kind === 'hero') { add('hud', u.uid, pos.x, g.energyTop + 2, g.energyW, 6, 'energy'); add('hud', u.uid, pos.x, g.tagY, 86, 11, 'tag'); }
      if (ab.vis[u.uid].shield > 0.5 || (ab.vis[u.uid].frozenUntil > b.time) || (u.poison && u.poison.until > b.time && u.poison.stacks > 0) || (u.burn && u.burn.until > b.time && u.burn.stacks > 0) || (u.markUntil > b.time) || u.pendingStrike) {
        add('hud', u.uid, pos.x, g.chipsTop + 5.5, 46, 11, 'chips');
      }
      ctx.restore();
    }
    for (const t of ab.texts) {
      ctx.save();
      ctx.font = '900 ' + t.size + 'px "Microsoft YaHei","PingFang SC",sans-serif';
      add('float', t.uid, t.x, t.y, ctx.measureText(t.text).width + 6, t.size * 1.15, t.text);
      ctx.restore();
    }
    const rectHit = (A, B) => {
      const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      return { ox: Math.round(ox), oy: Math.round(oy) };
    };
    const overlaps = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if (A.kind === 'sprite' && B.kind === 'sprite') continue;
        // 飘字允许压在自己/其他小怪的身体上（有描边，属于正常演出）；只查字压字、字压 HUD、HUD 压立绘
        if ((A.kind === 'float' && B.kind === 'sprite') || (A.kind === 'sprite' && B.kind === 'float')) continue;
        const h = rectHit(A, B);
        if (h.ox > 1 && h.oy > 1) overlaps.push({ a: A.label, b: B.label, ua: A.uid, ub: B.uid, ox: h.ox, oy: h.oy });
      }
    }
    const sprites = items.filter((i) => i.kind === 'sprite');
    const spriteOverlaps = [];
    for (let i = 0; i < sprites.length; i++) for (let j = i + 1; j < sprites.length; j++) {
      const h = rectHit(sprites[i], sprites[j]);
      if (h.ox > 0 && h.oy > 0) spriteOverlaps.push({ a: sprites[i].label, b: sprites[j].label, ox: h.ox, oy: h.oy });
    }
    return {
      vt: +ab.vt.toFixed(2), time: +b.time.toFixed(2), texts: ab.texts.length, overlaps, spriteOverlaps,
      items: items.map((i) => i.kind.slice(0, 1).toUpperCase() + ':' + i.label + '@' + Math.round(i.x) + ',' + Math.round(i.y) + ',' + Math.round(i.w) + 'x' + Math.round(i.h)),
    };
  }

  G.BATTLE_VIEW = { start, stop, skip, setSpeed, setPaused, advance, layoutReport, preloadEffects, get active() { return active; } };
})(window);
