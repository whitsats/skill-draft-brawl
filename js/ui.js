/* 选技大乱斗 · 界面层
 * 只负责渲染与交互：菜单选角 → 开市立派（抢流派）→ 试炼/宝物/夜市商店/抽卡 → 擂台对阵 → 战斗演出 → 总结 → 最终结算。
 * 每个界面都在一屏内放下（360×640 起），放不下的内容进标签页 / 分页 / 弹层。
 */
(function (G) {
  'use strict';
  const D = G.DATA, E = G.ENGINE, GAME = G.GAME, C = D.CONFIG, A = G.ART, SFX = G.SFX, BV = G.BATTLE_VIEW;

  const $top = document.getElementById('topbar');
  const $screen = document.getElementById('screen');
  const $toast = document.getElementById('toast');
  const $modal = document.getElementById('modal-root');

  let view = 'menu';        // 'menu' | 'run'
  let selectedHero = 'chatgpt';
  let battleSpeed = 1;
  let toastTimer = 0;
  let modalOpen = false;
  let modalTimer = 0;
  let rulesPage = 0;
  let shopTab = 'draw';     // 'draw' | 'stock' | 'flow' | 'cards'
  let shopCardArch = null;
  let pairTab = 'vs';       // 'vs' | 'rank'
  let summaryTab = 'report';// 'report' | 'rank'
  let resultTab = 'overview';// 'overview' | 'build' | 'rank'
  let screenKey = '';
  let pendingReveal = false;
  let uiBusy = false;
  let simTimer = 0;

  const STYLE_NAME = { follow: '跟抢型', avoid: '错峰型', counter: '克制型' };
  const WHY_NAME = { '玩家': '自己选的', '偏爱': '按角色偏爱', '副修': '顺手补副修', '跟抢': '看别人选也跟着抢', '转系': '避开同行转系', '抓克制': '盯着热门抓克制', '补位': '挑个冷门补位' };
  const WHY_KEY = { '玩家': 'own', '偏爱': 'own', '副修': 'own', '跟抢': 'follow', '转系': 'avoid', '抓克制': 'counter', '补位': 'fill' };
  const RARITY_NAME = { C: '普通', R: '稀有', E: '史诗' };

  /* ---------------- 基础工具 ---------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  function hexToRgba(hex, a) {
    let h = String(hex || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  const heroOf = (p) => D.HERO_BY_ID[p.heroId] || D.HEROES[0];
  const archOf = (id) => D.ARCHS[id] || D.ARCHS.neutral;
  const pname = (p) => (p.isPlayer ? '你' : p.name);
  function portrait(heroId) {
    return 'assets/portraits/' + heroId + '.jpg?v=46';
  }
  function avatar(heroId) {
    return 'assets/avatars/' + heroId + '.webp?v=47';
  }
  function archIcon(id, cls) {
    const a = archOf(id);
    return '<span class="arch-icon ' + (cls || '') + '" style="--ac:' + a.color + '">' + esc(a.icon) + '</span>';
  }
  function archMini(id) {
    const a = archOf(id);
    return '<span class="arch-mini" style="--ac-soft:' + hexToRgba(a.color, 0.24) + ';--ac-line:' + hexToRgba(a.color, 0.7) + '">' + esc(a.icon) + ' ' + esc(a.name) + '</span>';
  }
  function archBadge(id) {
    const a = archOf(id);
    return '<span class="badge arch" style="--ac:' + a.color + '">' + archIcon(id) + esc(a.name) + '</span>';
  }
  function starsHtml(star) {
    const n = Math.max(D.MAX_STAR, Math.min(star || 0, C.overflowMaxStar || 5));
    let h = '';
    for (let i = 0; i < n; i++) h += '<span class="' + (i < star ? 'star-on' : 'star-off') + (i >= D.MAX_STAR ? ' star-up' : '') + '">★</span>';
    return h;
  }
  function sumStars(p) { return Object.keys(p.cards).reduce((s, id) => s + (p.cards[id] || 0), 0); }
  function cardCount(p) { return Object.keys(p.cards).length; }
  function rarColor(r) { return (D.RARITY[r] || D.RARITY.C).color; }
  function isActiveRun() { return !!(GAME.run && GAME.run.phase !== 'result'); }
  function playerTier(arch) { return GAME.tierFor(arch, E.archCounts(GAME.loadoutForPlayer())[arch] || 0); }
  function counterLine(archId) {
    const a = archOf(archId);
    const beats = (a.beats || []).map((id) => archOf(id).name);
    const weak = (a.weakTo || []).map((id) => archOf(id).name);
    return { beats: beats.length ? beats.join('、') : '无', weak: weak.length ? weak.join('、') : '无', hasBeats: beats.length, hasWeak: weak.length };
  }
  function heroLine(hero, key) {
    if (hero && hero.lines && hero.lines[key]) return hero.lines[key];
    return hero ? hero.quote : '';
  }
  function heroDraftLine(hero, why) {
    const L = hero && hero.lines && hero.lines.draft;
    if (!L) return hero ? hero.quote : '';
    return L[WHY_KEY[why] || 'fill'] || L.own || hero.quote;
  }
  function styleLine(hero) {
    const L = hero && hero.lines && hero.lines.draft;
    if (!L) return '';
    return ({ follow: L.follow, avoid: L.avoid, counter: L.counter })[hero.draftStyle] || L.own || '';
  }
  function ownedArchGroups(p) {
    const seen = {}, groups = [];
    (GAME.run ? GAME.run.opened : D.ARCH_IDS).forEach((a) => { if (!seen[a]) { seen[a] = true; groups.push(a); } });
    if (!seen.neutral) groups.push('neutral');
    return groups.filter((archId) => Object.keys(p.cards).some((id) => D.CARD_BY_ID[id] && D.CARD_BY_ID[id].arch === archId));
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2300);
  }
  function openModal(html) {
    clearTimeout(modalTimer);
    $modal.innerHTML = '<div class="modal-mask" data-action="mask-close"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    modalOpen = true;
  }
  function closeModal() {
    if (!modalOpen) { $modal.innerHTML = ''; return; }
    modalOpen = false;
    const mask = $modal.querySelector('.modal-mask');
    if (!mask) { $modal.innerHTML = ''; return; }
    mask.classList.add('closing');
    clearTimeout(modalTimer);
    modalTimer = setTimeout(() => { $modal.innerHTML = ''; }, 130);
  }
  function pulse(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms || 260);
  }

  /* ---------------- 顶栏 ---------------- */
  function topbarHtml() {
    const run = GAME.run;
    const inRun = view === 'run' && run;
    let h = '<div class="tb-brand"><span class="tb-logo">灯</span><span class="tb-name">选技大乱斗</span></div>';
    if (inRun) {
      h += '<span class="tb-round"><b>第' + run.round + '</b>/' + C.maxRounds + ' 轮</span>';
      const P = run.players[0];
      h += '<span class="tb-spacer"></span>';
      h += '<span class="tb-stat hp"><span class="heart">♥</span><b>' + Math.max(0, P.hp) + '</b><span class="tb-max">/' + P.maxHp + '</span></span>';
      h += '<span class="tb-stat gold"><span class="coin"></span><b>' + P.gold + '</b></span>';
    } else {
      h += '<span class="tb-spacer"></span>';
    }
    h += '<button class="tb-rules-btn" data-action="open-rules">玩法</button>';
    h += '<button class="tb-sound' + (GAME.meta.muted ? ' off' : '') + '" data-action="toggle-sound" aria-label="音效开关">' + (GAME.meta.muted ? '静' : '♪') + '</button>';
    if (inRun) {
      h += '<div class="round-pips">';
      for (let i = 1; i <= C.maxRounds; i++) {
        const cls = i < run.round ? 'done' : (i === run.round ? 'now' : '');
        const tag = C.pveRounds.indexOf(i) >= 0 ? '试炼' : '对战';
        h += '<span class="pip ' + cls + '" title="第' + i + '轮 · ' + tag + '"></span>';
      }
      h += '</div>';
    }
    return h;
  }

  /* ---------------- 菜单 / 选角 ---------------- */
  function renderMenu() {
    const hero = D.HERO_BY_ID[selectedHero] || D.HEROES[0];
    const run = GAME.run;
    let h = '<div class="menu">';
    h += '<div class="menu-intro">'
      + '<div class="menu-kicker">千灯夜市 · 八人抢流派自走棋</div>'
      + '<h1>挑一位选手，入场斗灯</h1>'
      + '<p class="only-tall">' + C.maxRounds + ' 轮淘汰赛：抢流派、凑羁绊、逛夜市。第 ' + C.pveRounds.join(' / ') + ' 轮打小怪爆卡掉宝，活到最后就赢。</p>'
      + '</div>';

    if (isActiveRun()) {
      const P = run.players[0];
      h += '<div class="continue-card"><div class="cc-art"><img src="' + portrait(P.heroId) + '" alt=""></div>'
        + '<div class="cc-body"><div class="cc-eyebrow">上一局还没打完</div><div class="cc-title">' + esc(heroOf(P).name) + ' · 第 ' + run.round + ' / ' + C.maxRounds + ' 轮</div>'
        + '<div class="cc-sub">' + phaseLabel(run.phase) + ' · 生命 ' + Math.max(0, P.hp) + '/' + P.maxHp + ' · ' + P.gold + ' 金币</div></div>'
        + '<button class="btn small gold" data-action="continue-run">继续</button></div>';
    }

    h += '<div class="menu-sec-head"><h2>选一位选手</h2><span>8 位选手 · 点「详情」看人设与技能</span></div>';
    h += '<div class="hero-grid">';
    D.HEROES.forEach((x) => {
      const sel = x.id === selectedHero;
      h += '<button class="hero-card' + (sel ? ' selected' : '') + '" data-action="select-hero" data-hero="' + x.id + '">'
        + '<span class="hc-art"><img src="' + portrait(x.id) + '" alt=""></span>'
        + '<span class="hc-name">' + esc(x.name) + '</span>'
        + '<span class="hc-tag">' + esc(x.nick) + '</span>'
        + '<span class="hc-check">✓</span></button>';
    });
    h += '</div>';

    h += '<div class="pick-bar">'
      + '<div class="pb-art"><img src="' + portrait(hero.id) + '" alt=""></div>'
      + '<div class="pb-body"><div class="pb-name">' + esc(hero.name) + '<span>' + esc(hero.nick) + '</span></div>'
      + '<div class="pb-sub">' + esc(hero.job) + ' · 大招「' + esc(hero.ult.name) + '」</div>'
      + '<div class="pb-quote">“' + esc(hero.quote) + '”</div></div>'
      + '<button class="btn small" data-action="hero-detail">详情</button></div>';

    h += '<div class="menu-cta"><button class="btn primary big" data-action="start-run">开始乱斗 · 带 ' + esc(hero.name) + ' 入场</button>'
      + '<div class="footnote">' + (GAME.storageBroken ? '浏览器禁用了本地存储，刷新后进度会丢。' : '进度自动保存在本机浏览器，刷新不丢。') + '</div></div>';
    h += '</div>';
    return h;
  }
  function openHeroModal(heroId) {
    const hero = D.HERO_BY_ID[heroId] || D.HEROES[0];
    const h = '<div class="hd-top"><div class="hd-art"><img src="' + portrait(hero.id) + '" alt=""></div>'
      + '<div class="hd-body"><span class="hd-job">' + esc(hero.job) + '</span>'
      + '<div class="hd-name">' + esc(hero.name) + '<span>' + esc(hero.nick) + '</span></div>'
      + '<div class="hd-quote">“' + esc(hero.quote) + '”</div><div class="hd-motto">' + esc(hero.motto) + '</div></div></div>'
      + '<div class="hd-voice"><span class="skill-tag voice">语气</span><span>' + esc(hero.voice || '') + '</span></div>'
      + '<div class="skill-box"><span class="skill-tag talent">天赋</span><div><div class="skill-name">' + esc(hero.talent.name) + '</div><div class="skill-desc">' + esc(hero.talent.desc) + '</div></div></div>'
      + '<div class="skill-box"><span class="skill-tag ult">大招</span><div><div class="skill-name">' + esc(hero.ult.name) + '</div><div class="skill-desc">' + esc(hero.ult.desc) + '</div></div></div>'
      + '<div class="hd-tip"><b>抢流派性格：' + STYLE_NAME[hero.draftStyle] + '</b> · 偏爱 ' + (hero.prefs || []).map((a) => archOf(a).name).join(' / ') + '<br>' + esc(hero.tips) + '</div>'
      + '<div class="hd-lines">'
      + '<div class="hd-line"><span>开局</span>“' + esc(heroLine(hero, 'start')) + '”</div>'
      + '<div class="hd-line"><span>获胜</span>“' + esc(heroLine(hero, 'win')) + '”</div>'
      + '<div class="hd-line"><span>落败</span>“' + esc(heroLine(hero, 'lose')) + '”</div>'
      + '</div>'
      + '<div class="modal-actions"><button class="btn primary" data-action="close-modal">知道了</button></div>';
    openModal(h);
  }
  function phaseLabel(phase) {
    return ({ draft: '开市立派 · 抢流派', draftDone: '立派完成', pve: '试炼挑战', treasure: '挑宝物', shop: '逛夜市', pairing: '擂台对阵', pvp: '对战中', summary: '本轮结算', result: '最终结算' })[phase] || '进行中';
  }

  /* ---------------- 开市立派（抢流派） ---------------- */
  function draftOrdersHtml() {
    const run = GAME.run, draft = run.draft;
    let h = '<div class="draft-order">';
    draft.order.forEach((pid, i) => {
      const p = run.players[pid];
      const picked = draft.picks[pid];
      const state = picked ? 'done' : (i === draft.step ? 'now' : 'wait');
      h += '<div class="do-item ' + state + (p.isPlayer ? ' me' : '') + '">'
        + '<span class="do-avatar"><img src="' + avatar(p.heroId) + '" alt=""></span>'
        + '<span class="do-name">' + esc(p.isPlayer ? '你' : heroOf(p).name) + '</span>'
        + '<span class="do-arch">' + (picked ? esc(archOf(picked).name) : (state === 'now' ? '选流派中' : '等待')) + '</span></div>';
    });
    h += '</div>';
    return h;
  }
  function renderDraft() {
    const run = GAME.run, P = run.players[0], draft = run.draft;
    const hero = heroOf(P);
    const pickers = {};
    Object.keys(draft.picks).forEach((pid) => { const a = draft.picks[pid]; (pickers[a] = pickers[a] || []).push(run.players[pid]); });
    const opened = run.opened;
    const turnDone = draft.order[draft.step] !== 0;

    let h = '<div class="screen-pad draft-screen fit">';
    h += '<div class="stage-head compact"><div class="eyebrow">开市立派 · 八人抢流派</div><div class="title">认领你的主修流派</div>'
      + '<p class="lead only-tall">八个流派共用同一副牌池：同行越多越容易互相卡牌；也可以避开人堆，或者抓热门流派的克星。</p></div>';

    h += '<div class="draft-tip slim"><div class="dt-row"><b>你的选手：' + esc(hero.name) + ' · ' + esc(hero.nick) + '</b>'
      + '<span class="dt-style">' + STYLE_NAME[hero.draftStyle] + ' · 偏爱 ' + (hero.prefs || []).map((a) => archOf(a).name).join(' / ') + '</span></div>'
      + '<div class="dt-quip">“' + esc(styleLine(hero)) + '”' + (turnDone ? '' : ' <b class="dt-turn">现在轮到你选。</b>') + '</div>'
      + '<div class="dt-rule">羁绊 ' + D.SYNERGY_NEEDS.join('/') + ' 张 · 满阶需 ' + C.overflowNeed + ' 张且至少 ' + C.overflowThreeStars + ' 张 3★</div></div>';

    h += draftOrdersHtml();

    h += '<div class="draft-grid">';
    opened.forEach((archId, idx) => {
      const a = archOf(archId);
      const ps = pickers[archId] || [];
      const n = ps.length;
      const c = counterLine(archId);
      const total = D.CARDS.filter((x) => x.arch === archId).reduce((s, x) => s + (C.poolCopies[x.rarity] || 0), 0);
      const early = D.CARDS.filter((x) => x.arch === archId && x.unlock <= 1).reduce((s, x) => s + (C.poolCopies[x.rarity] || 0), 0);
      let pickHtml = '';
      if (n) {
        pickHtml = ps.map((p) => '<span class="dc-picker' + (p.isPlayer ? ' me' : '') + '">' + esc(p.isPlayer ? '你' : heroOf(p).name) + '</span>').join('');
      } else {
        pickHtml = '<span class="dc-picker empty">还没人认领</span>';
      }
      h += '<button class="draft-card' + (n >= 2 ? ' hot' : '') + '" style="--ac:' + a.color + ';--ac-soft:' + hexToRgba(a.color, 0.16) + ';--ac-line:' + hexToRgba(a.color, 0.65) + ';--i:' + idx + '" data-action="draft-pick" data-arch="' + archId + '">'
        + '<div class="dc-head">' + archIcon(archId) + '<span class="dc-name">' + esc(a.name) + '</span><span class="dc-count">认领 <b>' + n + '</b></span></div>'
        + '<div class="dc-desc">' + esc(a.desc) + '</div>'
        + '<div class="dc-counter">克制：' + esc(c.beats) + ' · 被克：' + esc(c.weak) + '</div>'
        + '<div class="dc-meta"><span>克 <b>' + esc(c.beats) + '</b></span><span>被克 <b>' + esc(c.weak) + '</b></span></div>'
        + '<div class="dc-picks">' + pickHtml + '</div>'
        + '<div class="dc-pool">牌池 ' + total + '（首轮 ' + early + '）</div>'
        + '</button>';
    });
    h += '</div>';
    h += '</div>';
    return h;
  }
  function renderDraftDone() {
    const run = GAME.run, P = run.players[0], hero = heroOf(P);
    const crowd = {};
    run.players.forEach((p) => { if (p.mainArch) crowd[p.mainArch] = (crowd[p.mainArch] || 0) + 1; });
    const whyByPid = {};
    (run.draft.log || []).forEach((l) => { whyByPid[l.pid] = l.why; });
    const ordered = (run.draft.order || run.players.map((p) => p.id)).map((id) => run.players[id]);

    let h = '<div class="screen-pad fit draft-done">';
    h += '<div class="stage-head compact"><div class="eyebrow">立派完成 · 八人各就各位</div><div class="title">本届流派认领结果</div>'
      + '<p class="lead only-tall">' + esc(hero.name) + ' 的主修是 <b>' + esc(archOf(P.mainArch).name) + '</b>' + (P.secondArch ? '，副修 <b>' + esc(archOf(P.secondArch).name) + '</b>' : '') + '。同一个流派的选手会一起消耗共用牌池，也会互相抢升星。</p></div>';

    h += '<div class="list-card draft-result">';
    ordered.forEach((p, i) => {
      const n = crowd[p.mainArch] || 0;
      const why = whyByPid[p.id] || '';
      const hh = heroOf(p);
      const quip = heroDraftLine(hh, why || (p.isPlayer ? '玩家' : '补位'));
      h += '<div class="dr-row' + (p.isPlayer ? ' me' : '') + '" style="--i:' + i + '">'
        + '<span class="dr-rank">' + (i + 1) + '</span>'
        + '<span class="do-avatar"><img src="' + avatar(p.heroId) + '" alt=""></span>'
        + '<span class="dr-body"><span class="dr-top"><span class="dr-name">' + esc(p.isPlayer ? '你 · ' + hh.name : p.name) + '</span>'
        + '<span class="dr-tag">' + esc(WHY_NAME[why] || '按角色偏好') + (n >= 2 ? ' · 同行 ' + n : ' · 独苗') + '</span></span>'
        + '<span class="dr-why">“' + esc(quip) + '”</span></span>'
        + '<span class="dr-arch" style="--ac:' + archOf(p.mainArch).color + '">' + archIcon(p.mainArch) + esc(archOf(p.mainArch).name) + (p.secondArch ? '<small>副 ' + esc(archOf(p.secondArch).name) + '</small>' : '') + '</span>'
        + '</div>';
    });
    h += '</div>';

    const rivals = GAME.rivalsOf(P.mainArch).filter((p) => !p.isPlayer);
    h += '<div class="draft-tip slim"><div class="dt-row"><b>你的主修：' + esc(archOf(P.mainArch).name) + '</b><span class="dt-style">克制 ' + esc(counterLine(P.mainArch).beats) + ' · 被克 ' + esc(counterLine(P.mainArch).weak) + '</span></div>'
      + '<div class="dt-quip">' + (rivals.length ? '同行：' + rivals.map((p) => esc(p.name)).join('、') + '——牌池会互相卡，注意抢关键牌或抓克制。' : '这个流派只有你认领，牌池宽松，可以放心凑羁绊。') + '</div></div>';

    h += '<div class="menu-cta"><button class="btn primary big" data-action="finish-draft">进入第 1 轮 · 逛夜市 →</button>'
      + '<div class="footnote only-tall">第 1 轮没有试炼：先抽卡、买摊货，再去擂台打第一场 1v1。</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 宝物 ---------------- */
  function dropBarHtml(drops) {
    if (!drops) return '';
    const dc = drops.cards || [], dt = drops.treasures || [];
    const anyDrop = dc.length || drops.gold || dt.length;
    let h = '<div class="drop-bar' + (anyDrop ? '' : ' empty') + '"><span class="db-title">小怪掉落</span>';
    if (!drops.mobs) h += '<span class="db-chip">没有击倒小怪</span>';
    else {
      h += '<span class="db-chip">击倒 <b>' + drops.mobs + '</b> 只</span>';
      dc.forEach((c) => {
        h += '<span class="db-chip card" style="--ac:' + archOf(c.arch).color + '">爆卡 <b>' + esc(c.name) + '</b> ' + (c.star || 1) + '★' + (c.upgraded ? ' <i>升星</i>' : '') + '</span>';
      });
      if (drops.gold) h += '<span class="db-chip gold">金币 <b>+' + drops.gold + '</b></span>';
      dt.forEach((id) => {
        h += '<span class="db-chip gear">装备 <b>' + esc((D.TREASURE_BY_ID[id] || {}).name || id) + '</b></span>';
      });
      if (!anyDrop) h += '<span class="db-chip">这次没爆东西</span>';
    }
    return h + '</div>';
  }
  function renderTreasure() {
    const run = GAME.run, P = run.players[0], lp = run.lastPve || {};
    let h = '<div class="screen-pad fit treasure-screen">';
    h += '<div class="stage-head compact"><div class="eyebrow">第 ' + run.round + ' 轮 · 试炼掉落</div>'
      + '<div class="stage-title-row"><div><div class="title">挑一件宝物</div><p class="lead only-tall">打赢试炼小怪，三选一带走一件。</p></div>'
      + '<span class="gold-badge"><span class="coin"></span>' + P.gold + '</span></div></div>';
    h += '<div class="treasure-gain"><span class="gold-gain">试炼胜利 +' + (lp.gold || 0) + ' 金币</span>'
      + (lp.duration ? '<span class="mini-chip">用时 <b>' + Number(lp.duration).toFixed(1) + 's</b></span>' : '')
      + '<span class="mini-chip">造成伤害 <b>' + (lp.damage || 0) + '</b></span></div>';
    const drops = lp.drops || null;
    h += dropBarHtml(drops);
    h += '<div class="treasure-list' + (drops ? ' has-drops' : '') + '">';
    (run.treasureOffer || []).forEach((id, i) => {
      const tr = D.TREASURE_BY_ID[id];
      if (!tr) return;
      h += '<button class="treasure-card" data-action="pick-treasure" data-id="' + id + '" style="--rc:' + rarColor(tr.rarity) + ';--i:' + i + '">'
        + '<div class="tc-strip"></div><div class="tc-inner">'
        + '<div class="tc-top"><span class="tc-rarity">' + RARITY_NAME[tr.rarity] + '</span><span class="tc-name">' + esc(tr.name) + '</span>'
        + (tr.arch ? '<span class="tc-arch">' + archIcon(tr.arch) + esc(archOf(tr.arch).name) + '</span>' : '') + '</div>'
        + '<div class="tc-desc">' + esc(tr.desc) + '</div>'
        + '<div class="tc-flavor">' + esc(tr.flavor) + '</div>'
        + '<div class="tc-pick"><span>选它，带去下一场</span><span class="btn small primary">收下 →</span></div>'
        + '</div></button>';
    });
    h += '</div></div>';
    return h;
  }

  /* ---------------- 商店 ---------------- */
  function offerCardHtml(id, oldStar, action, extra, flip) {
    const c = D.CARD_BY_ID[id];
    if (!c) return '';
    const next = Math.min(D.MAX_STAR, (oldStar || 0) + 1);
    const up = oldStar > 0;
    const a = archOf(c.arch);
    return '<button class="offer-card' + (flip ? ' flip' : '') + '" data-action="' + action + '" data-id="' + id + '"' + (extra || '') + ' style="--rc:' + rarColor(c.rarity) + '">'
      + '<span class="oc-inner"><span class="oc-face">'
      + '<span class="offer-head"><span class="offer-name">' + esc(c.name) + '</span>'
      + '<span class="badge rar">' + RARITY_NAME[c.rarity] + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + archIcon(c.arch) + esc(a.name) + '</span></span>'
      + '<span class="offer-desc">' + esc(c.desc(next)) + '</span>'
      + (up ? '<div class="offer-upgrade">已有 ' + oldStar + '★ → ' + next + '★' + (next >= D.MAX_STAR ? '（满星）' : '') + '</div>' : '<div class="offer-upgrade">新技能 · 1★</div>')
      + '<span class="offer-actions"><span class="offer-owned">' + (up ? '当前 ' + starsHtml(oldStar) : '未拥有') + '</span><span class="offer-take">收下 →</span></span>'
      + '</span><span class="oc-back" aria-hidden="true"><span class="oc-back-in">技</span></span></span>'
      + '</button>';
  }

  function flowChipHtml(archId) {
    const a = archOf(archId);
    const ld = GAME.loadoutForPlayer();
    const counts = E.archCounts(ld);
    const n = counts[archId] || 0;
    const sg = D.SYNERGIES[archId];
    const steps = sg.steps;
    const tier = GAME.tierFor(archId, n);
    const ovf = E.overflowFor(ld, archId);
    const next = steps.find((s) => n < s.need);
    const P = GAME.run.players[0];
    const rivals = GAME.rivalsOf(archId);
    const poolLeft = GAME.poolArchLeft(archId), poolCap = GAME.poolArchCap(archId);
    const pips = steps.map((s, i) => '<span class="fpip' + (tier > i ? ' on' : '') + '" title="' + s.need + ' 张：' + esc(s.name) + '"></span>').join('');
    const prog = '满阶 ' + ovf.count + '/' + ovf.need + ' · 3★ ' + ovf.threeStars + '/' + ovf.starNeed;
    let desc, tail = '';
    if (ovf.maxed) {
      desc = '<b>质变·' + esc(sg.awaken.name) + '</b>：' + esc(sg.awaken.desc);
      tail = '<span class="fm-max">' + prog + ' · 溢出 ' + ovf.ov + '/' + ovf.cap + '</span>';
    } else if (n >= ovf.need) {
      desc = '满阶还差 <b>' + Math.max(0, ovf.starNeed - ovf.threeStars) + '</b> 张 3★：' + ovf.need + ' 张里至少 ' + ovf.starNeed + ' 张 3★ 才触发质变·' + esc(sg.awaken.name);
      tail = '<span class="fm-max near">' + prog + '</span>';
    } else if (tier > 0) desc = '<b>' + esc(steps[tier - 1].name) + '</b>：' + esc(steps[tier - 1].desc);
    else if (next) desc = '攒够 ' + next.need + ' 张起势：还差 <b>' + (next.need - n) + '</b> 张（' + esc(next.name) + '）';
    else desc = '已到最高阶';
    if (!tail && ovf.threeStars > 0) tail = '<span class="fm-max near">' + prog + '</span>';
    return '<button class="flow-chip' + (n > 0 ? ' on' : '') + (ovf.maxed ? ' maxed' : '') + '" data-action="open-flow" data-arch="' + archId + '" style="--ac:' + a.color + ';--ac-soft:' + hexToRgba(a.color, 0.16) + ';--ac-line:' + hexToRgba(a.color, 0.62) + '">'
      + '<div class="flow-top">' + archIcon(archId) + '<span class="flow-name">' + esc(a.name) + (ovf.maxed ? '<span class="fm-star">★满阶</span>' : '') + '</span>'
      + '<span class="flow-pips">' + pips + '</span><span class="flow-count"><b>' + n + '</b>/' + ovf.need + '</span></div>'
      + '<div class="flow-desc">' + desc + '</div>'
      + '<div class="flow-meta">' + (P.mainArch === archId ? '<span class="fm-main">主修</span>' : '') + tail + '<span>同行 ' + rivals.length + '</span><span>牌池余 ' + poolLeft + '/' + poolCap + '</span></div>'
      + '</button>';
  }

  function stockItemHtml(it, i) {
    const c = D.CARD_BY_ID[it.id];
    const P = GAME.run.players[0];
    const chk = GAME.canBuyShopItem(i);
    const old = P.cards[it.id] || 0;
    const next = Math.min(D.MAX_STAR, old + 1);
    const discounted = c.arch !== 'neutral' && c.arch === P.mainArch;
    const locked = !!(GAME.run.shop && GAME.run.shop.locked);
    const price = chk.price != null ? chk.price : GAME.shopItemPrice(it);
    if (it.sold) {
      return '<div class="stock-item sold" style="--rc:' + rarColor(c.rarity) + '"><div class="si-main"><div class="si-head"><span class="si-name">' + esc(c.name) + '</span>'
        + '<span class="badge rar">' + RARITY_NAME[c.rarity] + '</span>' + archBadge(c.arch) + '</div>'
        + '<div class="si-desc">已售出 · 下一轮随机上新</div></div><span class="stock-sold">已售出</span></div>';
    }
    return '<div class="stock-item" style="--rc:' + rarColor(c.rarity) + '"><div class="si-main">'
      + '<div class="si-head"><span class="si-name">' + esc(c.name) + '</span><span class="badge rar">' + RARITY_NAME[c.rarity] + '</span>' + archBadge(c.arch) + '</div>'
      + '<div class="si-desc">' + esc(c.desc(next)) + '</div>'
      + '<div class="si-sub">' + (old > 0 ? '已有 ' + starsHtml(old) + ' → ' + next + '★' : '新技能 · 1★') + (discounted ? ' <span class="si-discount">主修 -1</span>' : '') + (locked ? ' <span class="si-lock">🔒 已锁货</span>' : '') + (chk.ok ? '' : ' <span class="si-why">' + esc(chk.why) + '</span>') + '</div>'
      + '</div><button class="btn small gold stock-buy" data-action="buy-shop" data-index="' + i + '"' + (chk.ok ? '' : ' disabled') + '><span class="coin"></span>' + price + ' 买下</button></div>';
  }

  function ownedGroupsHtml(p, archFilter, allowSell) {
    const groups = [];
    const seen = {};
    (GAME.run ? GAME.run.opened : D.ARCH_IDS).forEach((a) => { if (!seen[a]) { seen[a] = true; groups.push(a); } });
    groups.push('neutral');
    let h = '<div class="owned-groups">';
    let any = false;
    groups.forEach((archId) => {
      if (archFilter && archId !== archFilter) return;
      const ids = Object.keys(p.cards).filter((id) => D.CARD_BY_ID[id] && D.CARD_BY_ID[id].arch === archId);
      if (!ids.length) return;
      any = true;
      ids.sort((x, y) => (D.CARD_BY_ID[x].unlock - D.CARD_BY_ID[y].unlock));
      const a = archOf(archId);
      const ovf = archId !== 'neutral' ? E.overflowFor(GAME.loadoutForPlayer(), archId) : null;
      const sgTag = archId === 'neutral' ? '' : (ovf.maxed
        ? ' · <b class="og-max">满阶★ 质变</b> · 3★ ' + ovf.threeStars + '/' + ovf.starNeed + ' · 溢出 ' + ovf.ov + '/' + ovf.cap
        : (ovf.count >= ovf.need ? ' · <b class="og-max">满阶 ' + ovf.count + '/' + ovf.need + ' · 3★ ' + ovf.threeStars + '/' + ovf.starNeed + '</b>' : ' · 羁绊 ' + GAME.tierFor(archId, ids.length) + ' 阶'));
      h += '<div class="owned-group' + (ovf && ovf.maxed ? ' maxed' : '') + '"><div class="owned-group-head">' + archIcon(archId) + '<span class="og-name">' + esc(a.name) + '</span>'
        + '<span class="og-count">' + ids.length + ' 张' + sgTag + '</span></div><div class="owned-list">';
      ids.forEach((id) => {
        const c = D.CARD_BY_ID[id];
        const star = p.cards[id] || 0;
        const baseStar = Math.min(star, D.MAX_STAR);
        const refund = Math.max(1, Math.floor((C.shopPrice[c.rarity] || 3) * baseStar * ((C.mech && C.mech.sellRefundPct) || 0.5)));
        h += '<span class="owned-row"><button class="owned-pill" data-action="open-card" data-id="' + id + '" style="--rc:' + rarColor(c.rarity) + '">' + esc(c.name) + ' <span class="stars">' + starsHtml(star) + '</span></button>'
          + (allowSell ? '<button class="owned-sell" data-action="sell-card" data-id="' + id + '" title="卖牌：返还 ' + refund + ' 金币并退回 ' + baseStar + ' 份牌池">卖 +' + refund + '</button>' : '')
          + '</span>';
      });
      h += '</div></div>';
    });
    if (!any) h += '<div class="empty-hint">' + (archFilter ? '这个流派还没有技能牌。' : '还没有技能牌。抽卡或逛摊位，先凑一个流派的 3 张牌起势吧。') + '</div>';
    h += '</div>';
    return h;
  }

  function archSelectorHtml(groups, active, action) {
    if (!groups.length) return '';
    const p = GAME.run ? GAME.run.players[0] : null;
    const counts = p ? E.archCounts(p) : {};
    let h = '<div class="arch-tabs">';
    groups.forEach((archId) => {
      const a = archOf(archId);
      const n = p ? Object.keys(p.cards).filter((id) => D.CARD_BY_ID[id] && D.CARD_BY_ID[id].arch === archId).length : 0;
      h += '<button class="arch-tab' + (archId === active ? ' active' : '') + '" data-action="' + action + '" data-arch="' + archId + '" style="--ac:' + a.color + '">'
        + archIcon(archId) + '<span>' + esc(a.name) + '</span><b>' + n + '</b></button>';
    });
    h += '</div>';
    return h;
  }

  function renderShop() {
    const run = GAME.run, P = run.players[0];
    const meta = GAME.currentMeta();
    const chk = GAME.canDraw();
    const interest = GAME.nextInterest();
    const cap = C.interestCap + (meta.interestCap || 0);
    const shop = run.shop;
    const refreshChk = GAME.canRefreshShop();
    const inc = run.lastIncome || {};
    const incTotal = (inc.stipend || 0) + (inc.interest || 0) + (inc.bonus || 0);
    const groups = ownedArchGroups(P);
    const poolSum = GAME.poolSummary();
    if (!shopCardArch || groups.indexOf(shopCardArch) < 0) {
      shopCardArch = (P.mainArch && groups.indexOf(P.mainArch) >= 0) ? P.mainArch : (groups[0] || null);
    }
    if (run.drawOffer) shopTab = 'draw';
    const tabs = [
      { id: 'draw', name: '抽卡', badge: run.drawOffer ? '选牌' : ((run.drawsUsed || 0) + '/' + C.maxDraws), hot: !!run.drawOffer },
      { id: 'stock', name: '摊位', badge: String(shop ? shop.items.filter((x) => !x.sold).length : 0) },
      { id: 'flow', name: '流派', badge: run.opened.filter((a) => (E.archCounts(GAME.loadoutForPlayer())[a] || 0) > 0).length + '/8' },
      { id: 'cards', name: '技能', badge: String(cardCount(P)) },
    ];

    let h = '<div class="screen-pad fit shop-screen">';
    h += '<div class="stage-head compact shop-head"><div class="stage-title-row"><div><div class="eyebrow">第 ' + run.round + ' 轮 · 夜市商店</div>'
      + '<div class="title">逛夜市，补强阵容</div></div><span class="gold-badge"><span class="coin"></span>' + P.gold + '</span></div>'
      + '<div class="shop-meta"><span>主修 <b>' + esc(archOf(P.mainArch).name) + '</b>' + (P.secondArch ? ' · 副修 <b>' + esc(archOf(P.secondArch).name) + '</b>' : '') + '</span>'
      + (incTotal > 0 ? '<span class="shop-inc">入账 <b>+' + incTotal + '</b>（补贴 ' + (inc.stipend || 0) + ' · 利息 ' + (inc.interest || 0) + (inc.bonus ? ' · 额外 ' + inc.bonus : '') + '）</span>' : '') + '</div></div>';
    if (run.notice) h += '<div class="notice slim ' + (run.notice.type || '') + '">' + esc(run.notice.text) + '</div>';
    if (run.lastPve && run.lastPve.drops) h += dropBarHtml(run.lastPve.drops);

    h += '<div class="shop-stats">'
      + '<div class="stat-card"><div class="stat-label">金币 · 下轮利息</div><div class="stat-value gold"><span class="coin"></span>' + P.gold + '</div><div class="stat-sub">利息 +' + interest + ' · 上限 ' + cap + '</div></div>'
      + '<div class="stat-card"><div class="stat-label">本轮抽卡</div><div class="stat-value">' + (run.drawsUsed || 0) + '/' + C.maxDraws + '</div><div class="stat-sub">牌池余 <b>' + poolSum.left + '/' + poolSum.cap + '</b>' + (run.drawOffer ? ' · 先挑牌' : (chk.ok && chk.free ? ' · 免费' : '')) + '</div></div>'
      + '<div class="stat-card"><div class="stat-label">乱斗生命</div><div class="stat-value coral">' + Math.max(0, P.hp) + '/' + P.maxHp + '</div><div class="stat-sub">归零即淘汰</div></div>'
      + '</div>';

    h += '<div class="shop-tabs" role="tablist">';
    tabs.forEach((t) => {
      h += '<button class="shop-tab' + (shopTab === t.id ? ' active' : '') + (t.hot ? ' hot' : '') + '" data-action="shop-tab" data-tab="' + t.id + '" role="tab" aria-selected="' + (shopTab === t.id) + '">'
        + '<span class="st-name">' + t.name + '</span><span class="st-badge">' + t.badge + '</span></button>';
    });
    h += '</div>';

    h += '<div class="shop-body">';
    if (shopTab === 'draw') {
      if (run.drawOffer) {
        h += '<div class="offer-wrap"><div class="draw-head"><span class="draw-title">三选一 · 翻牌挑一张带走</span><span class="draw-count">已抽 ' + (run.drawsUsed || 0) + '/' + C.maxDraws + '</span></div>'
          + '<div class="draw-sub only-tall">卡牌随机来自共用牌池（当前轮次已解锁的牌）；同名再拿一张升 1 星，最高 3★。</div><div class="offer-list">';
        run.drawOffer.forEach((id) => {
          const old = P.cards[id] || 0;
          h += offerCardHtml(id, old, 'pick-offer', '', pendingReveal);
        });
        h += '</div></div>';
      } else {
        h += '<div class="draw-panel">'
          + '<div class="draw-head"><span class="draw-title">抽技能牌</span><span class="draw-count">已抽 ' + (run.drawsUsed || 0) + '/' + C.maxDraws + '</span></div>'
          + '<div class="draw-sub">每次花 ' + (chk.ok ? (chk.free ? '0（免费）' : chk.cost) : GAME.drawCostNow(P)) + ' 金币，从共用牌池翻 ' + (C.pickCount + (meta.extraOffer || 0)) + ' 张选 1；同名升星（最高 3★），抽牌占份数、不选退回。</div>'
          + '<div class="pool-line">牌池余 <b>' + poolSum.left + '</b>/' + poolSum.cap
          + '<span class="pool-rar">（普通 ' + poolSum.rarity.C.left + '/' + poolSum.rarity.C.cap + ' · 稀有 ' + poolSum.rarity.R.left + '/' + poolSum.rarity.R.cap + ' · 史诗 ' + poolSum.rarity.E.left + '/' + poolSum.rarity.E.cap + '）</span>'
          + (poolSum.lockedLeft > 0 ? '<span class="pool-lock"> · 未解锁 ' + poolSum.lockedLeft + ' 份</span>' : '')
          + (poolSum.emptyCards > 0 ? '<span class="pool-empty"> · 已抽空 ' + poolSum.emptyCards + ' 张</span>' : '')
          + '<span class="pool-rule"> · 抽空后下轮解锁新卡恢复</span></div>';
        if ((run.drawsUsed || 0) >= C.maxDraws) {
          h += '<div class="draw-done">本轮 ' + C.maxDraws + ' 次抽卡已用完，去摊位看看或直接上擂台。</div>';
        } else {
          h += '<button class="btn gold big" data-action="draw"' + (chk.ok ? '' : ' disabled') + '>' + (chk.ok ? (chk.free ? '免费抽卡（抽 3 选 1）' : '抽卡 · ' + chk.cost + ' 金币（抽 ' + (C.pickCount + (meta.extraOffer || 0)) + ' 选 1）') : esc(chk.why || '当前不能抽卡')) + '</button>';
        }
        h += '</div>';
      }
    } else if (shopTab === 'stock') {
      const lockChk = GAME.canLockShop();
      const lockedNow = !!(shop && shop.locked);
      h += '<div class="stock-panel"><div class="stock-head"><span class="stock-title">本轮摊货 <small>' + (shop ? shop.items.filter((x) => !x.sold).length : 0) + ' 件 · 主修便宜 1 金币</small></span>'
        + '<span class="stock-btns"><button class="btn small' + (lockedNow ? ' gold' : '') + '" data-action="lock-shop"' + (lockChk.ok ? '' : ' disabled') + '>' + (lockedNow ? '🔒 已锁货 · 点此解锁' : '🔓 锁货到下一轮') + '</button>'
        + '<button class="btn small" data-action="refresh-shop"' + (refreshChk.ok ? '' : ' disabled') + '>刷新 · ' + (refreshChk.cost || C.shopRefreshCost) + ' 金币</button></span></div>';
      if (shop && shop.items.length) {
        shop.items.forEach((it, i) => { h += stockItemHtml(it, i); });
        h += '<div class="stock-note">' + (lockedNow ? '已锁货：未售出的货会留到下一轮，份数继续占用牌池；解锁后才能刷新。' : '锁货：把没卖掉的货留到下一轮（最多锁到卖出为止），锁住时不能刷新。') + '</div>';
      } else {
        h += '<div class="empty-hint">牌池被抢空了，这轮没有摊货。</div>';
      }
      if (!refreshChk.ok && refreshChk.why && shop && shop.items.length) h += '<div class="stock-note">' + esc(refreshChk.why) + '</div>';
      h += '</div>';
    } else if (shopTab === 'flow') {
      h += '<div class="flow-grid">';
      run.opened.forEach((a) => { h += flowChipHtml(a); });
      h += '</div>';
      const swChk = GAME.canSwitchMainArch();
      if (swChk.ok) {
        h += '<div class="main-switch"><div class="ms-head"><b>免费转主修 · 1 次</b><span class="hint">原主修转为副修；新主修享受摊位 -1 金币与克制</span></div><div class="ms-list">';
        run.opened.forEach((a) => {
          if (a === P.mainArch) return;
          const ac = archOf(a);
          h += '<button class="ms-btn' + ((E.archCounts(GAME.loadoutForPlayer())[a] || 0) > 0 ? ' on' : '') + '" data-action="switch-main" data-arch="' + a + '" style="--ac:' + ac.color + '">' + archIcon(a) + esc(ac.name) + '<small>' + (E.archCounts(GAME.loadoutForPlayer())[a] || 0) + ' 张</small></button>';
        });
        h += '</div></div>';
      } else {
        const needR = (C.mech && C.mech.freeSwitchRound) || 5;
        h += '<div class="main-switch off">' + (P.mainSwitched ? '已使用本局免费转主修（1 次）。' : '第 ' + needR + ' 轮起可免费转一次主修（还差 ' + Math.max(0, needR - run.round) + ' 轮）。') + '</div>';
      }
      h += '<div class="footnote only-tall">' + '羁绊 ' + D.SYNERGY_NEEDS.join('/') + ' 张；满阶需 ' + C.overflowNeed + ' 张且至少 ' + C.overflowThreeStars + ' 张 3★（溢出从 ' + (C.overflowStart != null ? C.overflowStart : 1) + ' 层起）。满阶后点本系 3★ 牌「升档」：' + (C.overflowUpgradeCost || 4) + ' 金币 + 牌池同系牌 1 张，升一张多一层，最多 ' + C.overflowCap + ' 层。</div>';
    } else {
      if (!groups.length) {
        h += '<div class="empty-hint">还没有技能牌。去「抽卡」或「摊位」先凑一个流派的 3 张牌起势吧。</div>';
      } else {
        h += archSelectorHtml(groups, shopCardArch, 'shop-arch') + ownedGroupsHtml(P, shopCardArch, true);
        h += '<div class="footnote only-tall">卖牌：返还 50% 金币（最高按 3★ 计），最多退回 3 份牌池；牌离手后按剩余手牌重算羁绊、满阶与溢出。</div>';
      }
      if (P.treasures.length) {
        h += '<div class="owned-treasures"><b>宝物 ' + P.treasures.length + ' 件：</b>' + P.treasures.map((id) => esc((D.TREASURE_BY_ID[id] || {}).name || '')).join('、') + '</div>';
      }
    }
    h += '</div>';

    const ctaHint = run.drawOffer ? '先在上面选一张抽到的技能牌。' : '进入擂台后，7 名对手会同步抽卡、逛摊并配对。';
    h += '<div class="shop-cta"><button class="btn primary big" data-action="enter-pairing"' + (run.drawOffer ? ' disabled' : '') + '>进入擂台 · 本轮对阵 →</button>'
      + '<div class="hint' + (run.drawOffer ? '' : ' only-tall') + '">' + ctaHint + '</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 对阵 ---------------- */
  function topArchsOf(p) {
    const counts = E.archCounts(p);
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3).map((a) => ({ id: a, n: counts[a] }));
  }
  function vsSideHtml(p, cls) {
    const h = heroOf(p);
    const top = topArchsOf(p);
    return '<div class="vs-side ' + cls + '">'
      + '<div class="vs-portrait' + (p.isPlayer ? '' : ' ai') + '"><img src="' + portrait(p.heroId) + '" alt=""></div>'
      + '<div class="vs-name">' + esc(p.isPlayer ? '你 · ' + h.name : p.name) + '</div>'
      + '<div class="vs-sub">' + esc(h.nick) + ' · ' + esc(h.job) + '</div>'
      + '<div class="vs-hp">♥ ' + Math.max(0, p.hp) + '/' + p.maxHp + '</div>'
      + '<div class="vs-archs">' + (p.mainArch ? '<span class="main-arch" style="--ac:' + archOf(p.mainArch).color + '">主修 ' + esc(archOf(p.mainArch).name) + '</span>' : '')
      + top.map((x) => archMini(x.id) + '<span class="arch-n">×' + x.n + '</span>').join('') + '</div>'
      + '</div>';
  }
  function matchSideHtml(p, isWin, resolved, right) {
    return '<div class="match-side' + (right ? ' r' : '') + (resolved ? (isWin ? ' winner' : ' loser') : '') + '">'
      + '<span class="mini-avatar"><img src="' + avatar(p.heroId) + '" alt=""></span>'
      + '<span class="match-name">' + esc(pname(p)) + '</span>'
      + (resolved && isWin ? '<span class="win-mark">胜</span>' : '')
      + '</div>';
  }
  function matchRowHtml(pair, resolved) {
    const A = GAME.run.players[pair.a], B = GAME.run.players[pair.b];
    const isP = pair.a === 0 || pair.b === 0;
    const win = pair.winner;
    return '<div class="match-row' + (isP ? ' player-match' : '') + '">'
      + matchSideHtml(A, win === A.id, resolved, false)
      + '<span class="match-vs">VS</span>'
      + matchSideHtml(B, win === B.id, resolved, true)
      + '</div>';
  }
  function standingsHtml(useRanking) {
    const list = useRanking ? GAME.playerRanking() : GAME.standings();
    let h = '<div class="list-card standings' + (list.length > 6 ? ' compact' : '') + '">';
    list.forEach((row) => {
      const p = row.player;
      const pct = p.alive ? Math.max(0, Math.min(100, Math.round(p.hp / p.maxHp * 100))) : 0;
      const fillCls = pct <= 30 ? 'low' : (pct <= 60 ? 'mid' : '');
      h += '<div class="stand-row' + (p.isPlayer ? ' me' : '') + (p.alive ? '' : ' dead') + '">'
        + '<span class="stand-rank">' + row.rank + '</span>'
        + '<span class="stand-avatar"><img src="' + avatar(p.heroId) + '" alt=""></span>'
        + '<div class="stand-body"><div class="stand-line">'
        + '<span class="stand-name">' + esc(pname(p)) + '</span>'
        + '<span class="stand-hero">' + esc(p.isPlayer ? (heroOf(p).name + (p.mainArch ? ' · ' + archOf(p.mainArch).name : '')) : (p.mainArch ? archOf(p.mainArch).name : heroOf(p).nick)) + '</span>'
        + (p.isPlayer ? '<span class="tag-you">你</span>' : '')
        + (p.alive ? '' : '<span class="tag-dead">' + (p.eliminatedRound ? '第' + p.eliminatedRound + '轮淘汰' : '淘汰') + '</span>')
        + '<span class="stand-hp">' + (p.alive ? p.hp + '/' + p.maxHp : '—') + '</span></div>'
        + '<div class="hp-bar"><div class="hp-fill ' + fillCls + '" style="width:' + pct + '%"></div></div></div></div>';
    });
    h += '</div>';
    return h;
  }
  function renderPairing() {
    const run = GAME.run, P = run.players[0];
    const pair = GAME.playerPair();
    const opp = pair ? GAME.opponentOf(pair) : null;
    // 提前在对阵预览页预载本场双方角色帧 + 特效帧，开战瞬间即满帧出图
    if (A && A.preloadTurn) {
      A.preloadTurn(P.heroId, 1);
      if (opp) A.preloadTurn(opp.heroId, -1);
    }
    if (BV && BV.preloadEffects) BV.preloadEffects();
    const dmg = E.lossDamage(run.round, GAME.loadoutOf(P));
    const aliveN = run.players.filter((x) => x.alive).length;
    let h = '<div class="screen-pad fit pairing-screen">';
    h += '<div class="stage-head compact"><div class="eyebrow">第 ' + run.round + ' 轮 · 擂台对阵</div><div class="title">' + (pair ? '这一场，你打谁？' : '本轮你轮空') + '</div>'
      + '<p class="lead only-tall">' + (pair ? '胜者留在台上，败者扣乱斗生命。' + (C.pveRounds.indexOf(run.round) >= 0 ? '' : '本轮没有试炼，大家直接在这里交手。') : '人数组不成偶数，你直接休整一轮，不扣血。') + '</p></div>';

    h += '<div class="seg-tabs two">'
      + '<button class="seg-tab' + (pairTab === 'vs' ? ' active' : '') + '" data-action="pair-tab" data-tab="vs">对阵 <b>' + (run.pairs || []).length + '</b> 场</button>'
      + '<button class="seg-tab' + (pairTab === 'rank' ? ' active' : '') + '" data-action="pair-tab" data-tab="rank">当前排名 <b>' + aliveN + '</b> 人存活</button>'
      + '</div>';

    h += '<div class="pair-body tab-body">';
    if (pairTab === 'vs') {
      let counterNote = '';
      if (pair && opp) {
        if (P.mainArch && opp.mainArch && P.mainArch !== opp.mainArch) {
          const pb = (D.ARCHS[P.mainArch].beats || []), ob = (D.ARCHS[opp.mainArch].beats || []);
          if (pb.indexOf(opp.mainArch) >= 0) counterNote = '<div class="counter-note good">流派克制：你的主修「' + esc(archOf(P.mainArch).name) + '」克制对方「' + esc(archOf(opp.mainArch).name) + '」，全员（含召唤物）伤害 +8%；机制克制（破盾/减疗/灼烧/毒伤/免冻）在战斗中生效。</div>';
          else if (ob.indexOf(P.mainArch) >= 0) counterNote = '<div class="counter-note bad">流派被克：对方主修「' + esc(archOf(opp.mainArch).name) + '」克制你的「' + esc(archOf(P.mainArch).name) + '」，你的全员伤害 -6%；可看规则页的克制机制。</div>';
        }
      }
      if (pair && opp) {
        h += '<div class="vs-card">' + vsSideHtml(P, 'me') + '<div class="vs-mid"><span class="vs-tag">VS</span><span class="vs-damage">败者 -' + dmg + ' 生命</span></div>' + vsSideHtml(opp, 'opp') + '</div>';
        h += counterNote;
      } else {
        h += '<div class="bye-card"><span class="bye-icon">休</span><div><b>本轮轮空，坐山观虎斗</b><span>不扣生命也不加胜场；其余选手照常两两对战。</span></div></div>';
      }
      const others = (run.pairs || []).filter((x) => !(pair && x === pair));
      if (others.length) {
        h += '<div class="section-title tight"><h2>其他对阵</h2><span class="hint">' + others.length + ' 场</span></div><div class="list-card tight"><div class="match-list">';
        others.forEach((x) => { h += matchRowHtml(x, false); });
        h += '</div></div>';
      }
    } else {
      h += standingsHtml(false);
      h += '<div class="footnote" style="text-align:left">存活优先，生命高者在前；淘汰者按淘汰轮次从晚到早排。</div>';
    }
    h += '</div>';

    h += '<div class="shop-cta"><button class="btn primary big" data-action="' + (pair ? 'start-pvp' : 'resolve-bye') + '">'
      + (pair ? '开始对战 · 对阵 ' + esc(opp.name) + ' →' : '本轮轮空 · 直接结算 →') + '</button>'
      + '<div class="hint only-tall">' + (pair ? '自动战斗，可随时切 2× / 4× 或跳过。' : '结算后看看别人的胜负和最新排名。') + '</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 战斗 ---------------- */
  function battleBuildSide(p) {
    const h = heroOf(p);
    const top = topArchsOf(p).slice(0, 2);
    return '<div class="bi-head"><span class="bi-title">' + (p.isPlayer ? '你的阵容' : '对手阵容') + '</span>'
      + '<span class="bi-name">' + (p.isPlayer ? '你 · ' + esc(h.name) : esc(p.name)) + '</span></div>'
      + '<div class="bi-row">' + (p.mainArch ? '<span class="main-arch" style="--ac:' + archOf(p.mainArch).color + '">主修 ' + esc(archOf(p.mainArch).name) + '</span>' : '')
      + top.map((x) => archMini(x.id) + '<span class="arch-n">×' + x.n + '·' + GAME.tierFor(x.id, x.n) + '阶</span>').join('')
      + '<span class="bi-stats">' + cardCount(p) + '张·' + sumStars(p) + '★·' + p.treasures.length + '宝</span></div>';
  }
  function battleInfoHtml(phase) {
    const run = GAME.run, P = run.players[0];
    if (phase === 'pve') {
      const wave = E.makeMobWave(run.round);
      return '<div class="battle-info">'
        + '<div class="bi-card">' + battleBuildSide(P) + '</div>'
        + '<div class="bi-card"><div class="bi-head"><span class="bi-title">试炼小怪</span><span class="bi-name">共 ' + wave.length + ' 只</span></div>'
        + '<div class="bi-row">' + wave.slice(0, 3).map((m) => '<span class="bi-mob">' + esc(m.name) + ' <b>' + m.hp + '</b></span>').join('') + (wave.length > 3 ? '<span class="bi-mob">+' + (wave.length - 3) + '</span>' : '') + '</div></div>'
        + '<div class="bi-hints">机制提示：' + wave.map((m) => esc(m.name) + '—' + esc(m.hint || '常规')).join(' · ') + '</div>'
        + '</div>';
    }
    const pair = GAME.playerPair();
    const opp = pair ? GAME.opponentOf(pair) : null;
    if (!opp) return '';
    let noteCls = 'neutral', note = '双方主修无克制，只看阵容和星级。';
    if (P.mainArch && opp.mainArch && P.mainArch === opp.mainArch) {
      note = '双方同修「' + archOf(P.mainArch).name + '」，无克制加成，各凭星级。';
    } else if (P.mainArch && opp.mainArch) {
      const pb = D.ARCHS[P.mainArch].beats || [], ob = D.ARCHS[opp.mainArch].beats || [];
      if (pb.indexOf(opp.mainArch) >= 0) { noteCls = 'good'; note = '流派克制：你的「' + archOf(P.mainArch).name + '」克制对方「' + archOf(opp.mainArch).name + '」，伤害 +8%。'; }
      else if (ob.indexOf(P.mainArch) >= 0) { noteCls = 'bad'; note = '流派被克：对方「' + archOf(opp.mainArch).name + '」克制你的「' + archOf(P.mainArch).name + '」，伤害 -6%。'; }
    }
    return '<div class="battle-info">'
      + '<div class="bi-card">' + battleBuildSide(P) + '</div>'
      + '<div class="bi-card">' + battleBuildSide(opp) + '</div>'
      + '</div><div class="bi-note-line ' + noteCls + '">' + esc(note) + '</div>';
  }

  function renderBattle() {
    const run = GAME.run, phase = run.phase, P = run.players[0];
    let title = '', sub = '';
    if (phase === 'pve') {
      const wave = E.makeMobWave(run.round);
      title = '第 ' + run.round + ' 轮 · 试炼';
      sub = '小怪 ' + wave.length + ' 只：' + wave.map((m) => m.name).join('、') + ' · 击倒爆卡/金币/装备，胜利再选宝物';
    } else {
      const pair = GAME.playerPair();
      const opp = pair ? GAME.opponentOf(pair) : null;
      title = '第 ' + run.round + ' 轮 · 擂台 1v1';
      sub = '你（' + heroOf(P).name + '） vs ' + (opp ? opp.name : '对手') + (opp && opp.mainArch ? ' · 主修 ' + archOf(opp.mainArch).name : '');
    }
    let h = '<div class="battle-screen fit">';
    h += '<div class="battle-top"><div class="battle-mode-row"><div class="battle-mode">' + esc(title) + '</div>'
      + '<div class="battle-controls">'
      + [1, 2, 4].map((n) => '<button class="speed-btn' + (battleSpeed === n ? ' active' : '') + '" data-action="battle-speed" data-speed="' + n + '">' + n + '×</button>').join('')
      + '<button class="skip-btn" data-action="battle-skip">跳过</button></div></div>'
      + '<div class="battle-sub">' + esc(sub) + '</div></div>';
    h += '<div class="battle-stage"><canvas id="battle-canvas" class="battle-canvas" width="860" height="680"></canvas><div id="cast-banner" class="cast-banner"></div></div>';
    h += '<div id="battle-ticker" class="battle-ticker"><span class="tk-line">战斗开始！</span></div>';
    h += battleInfoHtml(phase);
    h += '<div class="battle-legend"><span class="lg"><span class="lg-bar"></span>生命</span><span class="lg"><span class="lg-bar shield"></span>护盾</span><span class="lg"><span class="lg-bar energy"></span>充能</span>'
      + '<span class="lg"><span class="lg-dot"></span>受击闪红</span><span class="lg">小字＝流派·星级</span></div>';
    h += '</div>';
    return h;
  }
  function startBattle(phase) {
    if (!BV) return;
    const P = GAME.run ? GAME.run.players[0] : null;
    const intro = P ? '“' + heroLine(heroOf(P), 'start') + '”' : '';
    const started = BV.start({
      mode: phase,
      introText: intro,
      onFinish: function (result) {
        if (phase === 'pve') {
          GAME.finishPve(result);
          if (result && result.playerWon) SFX.play('win');
        } else {
          GAME.resolveRound(!!(result && result.playerWon), result);
        }
        render();
      },
    });
    if (started) {
      BV.setSpeed(battleSpeed);
    } else {
      const setup = phase === 'pve' ? GAME.getPveBattle() : GAME.getPvpBattle();
      const res = setup ? E.simulateBattle(setup) : null;
      if (phase === 'pve') GAME.finishPve(res);
      else GAME.resolveRound(!!(res && res.playerWon), res);
      setTimeout(function () { render(); }, 0);
    }
  }

  /* ---------------- 本轮总结 ---------------- */
  // 极简伤害构成占比条：普攻 / 大招 / 异常毒烧 / 召唤 / 反伤
  const DMG_CATS = [
    { key: 'basic', name: '普攻', color: '#e7b25a' },
    { key: 'ult', name: '大招', color: '#f0c94f' },
    { key: 'dot', name: '毒烧', color: '#8aa85a' },
    { key: 'summon', name: '召唤', color: '#b08ad6' },
    { key: 'thorns', name: '反伤', color: '#e58b4f' },
  ];
  function damageBarHtml(bd) {
    if (!bd) return '';
    const total = DMG_CATS.reduce((s, c) => s + Math.max(0, bd[c.key] || 0), 0);
    if (total <= 0) return '';
    const segs = DMG_CATS.filter((c) => (bd[c.key] || 0) > 0);
    let h = '<div class="dmg-bar-wrap"><div class="dmg-bar">';
    segs.forEach((c) => {
      const p = Math.round((bd[c.key] || 0) / total * 100);
      h += '<span class="dmg-seg" style="width:' + p + '%;background:' + c.color + '" title="' + c.name + ' ' + p + '%"></span>';
    });
    h += '</div><div class="dmg-legend">';
    DMG_CATS.forEach((c) => {
      const p = Math.round((bd[c.key] || 0) / total * 100);
      h += '<span class="dmg-lg"><i style="background:' + c.color + '"></i>' + c.name + ' <b>' + p + '%</b></span>';
    });
    h += '</div></div>';
    return h;
  }
  function renderSummary() {
    const run = GAME.run, P = run.players[0], lr = run.lastRound;
    if (!lr) return '<div class="screen-pad"><div class="empty-hint">本轮还没有结算数据。</div></div>';
    const hero = heroOf(P);
    const pair = lr.playerPairIndex >= 0 ? lr.pairs[lr.playerPairIndex] : null;
    const opp = pair ? GAME.opponentOf(pair) : null;
    const bye = lr.playerBye;
    const won = lr.playerWon;
    let h = '<div class="screen-pad fit summary-screen">';
    h += '<div class="stage-head compact"><div class="eyebrow">第 ' + (lr.round || run.round) + ' 轮 · 本轮结算</div></div>';

    let title, sub, icon, cls, quip;
    if (bye) { cls = 'bye'; icon = '休'; title = '本轮轮空'; sub = '没有对手，直接休整一轮，不扣生命。'; quip = heroLine(hero, 'bye'); }
    else if (won) {
      cls = 'win'; icon = '胜'; title = '本轮获胜！';
      const dur = pair && pair.result ? Number(pair.result.duration || 0).toFixed(1) : '';
      sub = '击败 ' + (opp ? opp.name : '对手') + (dur ? ' · 用时 ' + dur + ' 秒' : '') + '。';
      quip = heroLine(hero, 'win');
    } else {
      cls = 'lose'; icon = '负'; title = '本轮落败';
      sub = '不敌 ' + (opp ? opp.name : '对手') + ' · 生命 -' + (lr.playerHpLoss || 0) + (P.alive ? '' : ' · 已淘汰');
      quip = heroLine(hero, 'lose');
    }
    h += '<div class="result-banner ' + cls + '"><span class="rb-icon">' + icon + '</span><div class="rb-main"><div class="rb-title">' + title + '</div><div class="rb-sub">' + esc(sub) + '</div><div class="rb-quip">' + esc(hero.name) + '：“' + esc(quip) + '”</div></div></div>';

    h += '<div class="seg-tabs two">'
      + '<button class="seg-tab' + (summaryTab === 'report' ? ' active' : '') + '" data-action="summary-tab" data-tab="report">本轮战报</button>'
      + '<button class="seg-tab' + (summaryTab === 'rank' ? ' active' : '') + '" data-action="summary-tab" data-tab="rank">本轮后排名 <b>' + run.players.filter((x) => x.alive).length + '</b> 人存活</button>'
      + '</div>';

    h += '<div class="sum-body tab-body">';
    if (summaryTab === 'report') {
      if (!bye && pair && pair.result) {
        const mine = GAME.battleStatsFor ? GAME.battleStatsFor(pair, 0) : (pair.a === 0 ? pair.result.left : pair.result.right);
        h += '<div class="battle-stats">'
          + '<div class="bs-item"><div class="bs-label">造成伤害</div><div class="bs-value coral">' + (mine ? mine.damage : 0) + '</div></div>'
          + '<div class="bs-item"><div class="bs-label">治疗回复</div><div class="bs-value green">' + (mine ? mine.healing : 0) + '</div></div>'
          + '<div class="bs-item"><div class="bs-label">战斗用时</div><div class="bs-value">' + Number(pair.result.duration || 0).toFixed(1) + 's</div></div>'
          + '</div>';
        h += damageBarHtml(mine && mine.breakdown);
      } else {
        h += '<div class="battle-stats">'
          + '<div class="bs-item"><div class="bs-label">当前生命</div><div class="bs-value">' + Math.max(0, P.hp) + '/' + P.maxHp + '</div></div>'
          + '<div class="bs-item"><div class="bs-label">生命上限</div><div class="bs-value">' + P.maxHp + '</div></div>'
          + '<div class="bs-item"><div class="bs-label">持有金币</div><div class="bs-value" style="color:var(--gold-dark)">' + P.gold + '</div></div>'
          + '</div>';
      }
      const loss = Math.max(0, lr.playerHpBefore - lr.playerHpAfter);
      h += '<div class="hp-change"><span class="chip-hp">生命 ' + Math.max(0, lr.playerHpBefore) + '</span><span class="hp-arrow">→</span><span class="chip-hp">生命 ' + Math.max(0, lr.playerHpAfter) + '/' + P.maxHp + '</span>'
        + (loss > 0 ? '<span class="delta">-' + loss + '</span>' : '<span class="teal-text">本轮未掉血</span>') + '</div>';

      h += '<div class="section-title tight"><h2>本轮全部对阵</h2><span class="hint">' + lr.pairs.length + ' 场' + (lr.bye != null ? ' · 1 人轮空' : '') + '</span></div>';
      h += '<div class="list-card tight"><div class="match-list">';
      lr.pairs.forEach((x) => { h += matchRowHtml(x, true); });
      if (lr.bye != null) {
        const bp = run.players[lr.bye];
        h += '<div class="match-row"><div class="match-side"><span class="mini-avatar"><img src="' + avatar(bp.heroId) + '" alt=""></span><span class="match-name">' + esc(pname(bp)) + '</span></div><span class="match-vs">轮空</span><div class="match-side r"><span class="tag-you" style="background:var(--gold);color:#2c211f">休</span></div></div>';
      }
      h += '</div></div>';
    } else {
      h += standingsHtml(false);
    }
    h += '</div>';

    h += '<div class="next-btn-wrap">';
    if (run.tournamentOver) {
      h += '<button class="btn primary big" data-action="go-result">查看最终结算 →</button>'
        + '<div class="btn-sub' + (P.alive ? ' only-tall' : '') + '">' + (P.alive ? (run.round >= C.maxRounds ? '第 ' + C.maxRounds + ' 轮结束，按最终排名结算。' : (run.players.filter((x) => x.alive).length <= 1 ? '只剩你一个人站在灯市上了。' : '本轮战败，乱斗结束。')) : '你的乱斗生命归零，止步第 ' + run.round + ' 轮。') + '</div>';
    } else {
      const nxt = run.round + 1;
      const isPve = C.pveRounds.indexOf(nxt) >= 0;
      h += '<button class="btn primary big" data-action="advance-round">进入第 ' + nxt + ' 轮 →</button>'
        + '<div class="btn-sub only-tall">下轮开始利息 +' + GAME.nextInterest() + '（每留 10 金币 +1，上限 5）· ' + (isPve ? '第 ' + nxt + ' 轮是试炼轮：先打小怪爆卡、爆金币、爆装备，胜利再选宝物。' : '第 ' + nxt + ' 轮没有试炼：直接逛夜市，再上擂台 1v1。') + '</div>';
    }
    h += '</div></div>';
    return h;
  }

  /* ---------------- 最终结算 ---------------- */
  function renderResult() {
    const run = GAME.run, P = run.players[0], hero = heroOf(P), rank = P.rank || 1;
    const finished = !!run.tournamentFinished;
    const champ = finished && run.championId != null ? run.players[run.championId] : null;
    const leader = !finished && run.playerExitLeaderId != null ? run.players[run.playerExitLeaderId] : null;
    const st = run.stats;
    const exitRound = run.playerExitRound || (P.alive ? run.round : (P.eliminatedRound || run.round));
    const endRound = finished ? (run.tournamentEndRound || exitRound) : (run.simRound || exitRound);
    const cards = cardCount(P), stars = sumStars(P);
    const title = rank === 1 ? '千灯夜市 · 总冠军' : (rank <= 3 ? '登上领奖台' : '止步于此，明年再战');
    const endLine = rank === 1 ? heroLine(hero, 'champion') : heroLine(hero, 'lose');
    const groups = ownedArchGroups(P);
    if (!shopCardArch || groups.indexOf(shopCardArch) < 0) {
      shopCardArch = (P.mainArch && groups.indexOf(P.mainArch) >= 0) ? P.mainArch : (groups[0] || null);
    }
    const champLine = finished
      ? ('本届冠军：' + esc(champ ? (champ.isPlayer ? '你（' + heroOf(champ).name + '）' : champ.name) : '—'))
      : ('出局时领先：' + esc(leader ? (leader.isPlayer ? '你（' + heroOf(leader).name + '）' : leader.name) : '—') + '（后台结算剩余回合中…）');
    const roundLine = P.alive
      ? ('你参赛至第 ' + exitRound + ' 轮' + (endRound < C.maxRounds ? '（第 ' + endRound + ' 轮提前完赛）' : '（打满 ' + endRound + ' 轮）'))
      : ('你止步第 ' + exitRound + ' 轮' + (finished ? ' · 赛事第 ' + endRound + ' 轮结束' : ' · 剩余选手继续对战中'));
    let h = '<div class="screen-pad fit result-screen">';
    h += '<div class="stage-head compact"><div class="eyebrow">最终结算 · 千灯夜市</div></div>';
    h += '<div class="seg-tabs three">'
      + '<button class="seg-tab' + (resultTab === 'overview' ? ' active' : '') + '" data-action="result-tab" data-tab="overview">总览</button>'
      + '<button class="seg-tab' + (resultTab === 'build' ? ' active' : '') + '" data-action="result-tab" data-tab="build">构筑 <b>' + cards + '</b></button>'
      + '<button class="seg-tab' + (resultTab === 'rank' ? ' active' : '') + '" data-action="result-tab" data-tab="rank">八人排名</button>'
      + '</div>';
    h += '<div class="result-body tab-body">';
    if (resultTab === 'overview') {
      h += '<div class="final-card"><div class="final-hero" style="--hs:' + hero.bg[0] + '">'
        + '<div class="final-art"><img src="' + portrait(P.heroId) + '" alt=""></div>'
        + '<div><div class="final-rank-label">最终名次</div><div class="final-rank">' + rank + '<small>/ 8</small></div>'
        + '<div class="final-title">' + title + '</div>'
        + '<div class="final-sub">' + champLine + '<br>' + roundLine + '</div>'
        + '<div class="final-quote">' + esc(hero.name) + '：“' + esc(endLine) + '”</div></div></div>'
        + '<div class="final-stats">'
        + '<div class="fs-item"><div class="fs-label">参赛轮数</div><div class="fs-value">' + exitRound + '/' + (finished ? endRound : C.maxRounds) + '</div></div>'
        + '<div class="fs-item"><div class="fs-label">对战胜负</div><div class="fs-value">' + st.pvpWins + '胜 ' + st.pvpLosses + '负</div></div>'
        + '<div class="fs-item"><div class="fs-label">试炼胜负</div><div class="fs-value">' + st.pveWins + '胜 ' + st.pveLosses + '负</div></div>'
        + '<div class="fs-item"><div class="fs-label">总伤害</div><div class="fs-value">' + st.totalDamage + '</div></div>'
        + '<div class="fs-item"><div class="fs-label">技能 / 星数</div><div class="fs-value">' + cards + '张 · ' + stars + '★</div></div>'
        + '<div class="fs-item"><div class="fs-label">宝物 / 轮空</div><div class="fs-value">' + P.treasures.length + '件 · ' + st.byes + '次</div></div>'
        + '</div></div>';
      h += '<div class="final-note">主修 <b>' + esc(archOf(P.mainArch).name) + '</b>' + (P.secondArch ? ' · 副修 <b>' + esc(archOf(P.secondArch).name) + '</b>' : '') + ' · 收藏了 ' + P.treasures.length + ' 件宝物<br>小怪掉落：爆卡 <b>' + (st.dropCards || 0) + '</b> 张 · 金币 <b>' + (st.dropGold || 0) + '</b> · 装备 <b>' + (st.dropTreasures || 0) + '</b> 件</div>';
    } else if (resultTab === 'build') {
      if (groups.length) h += archSelectorHtml(groups, shopCardArch, 'result-arch') + ownedGroupsHtml(P, shopCardArch);
      else h += '<div class="empty-hint">这局没有拿走任何技能牌。</div>';
      if (P.treasures.length) {
        h += '<div class="owned-treasures"><b>宝物 ' + P.treasures.length + ' 件：</b>' + P.treasures.map((id) => esc((D.TREASURE_BY_ID[id] || {}).name || '')).join('、') + '</div>';
      }
    } else {
      h += standingsHtml(true);
    }
    h += '</div>';
    h += '<div class="final-actions"><div class="row"><button class="btn primary" data-action="play-again">再来一局 · 还是 ' + esc(hero.name) + '</button>'
      + '<button class="btn" data-action="change-hero">换个选手</button></div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 弹窗 ---------------- */
  const RULES_PAGES = [
    {
      title: '基础 · 目标与每轮流程',
      items: [
        '<b>目标：</b>8 人同场（你 + 7 名 AI 选手），乱斗生命各 ' + C.lobbyHp + '。' + C.maxRounds + ' 轮淘汰赛：活到最后，或第 ' + C.maxRounds + ' 轮结束时生命最高者夺冠。',
        '<b>每轮流程：</b>开市收入（补贴 ' + C.roundStipend + ' + 利息；第 1 轮双方都只有开局 ' + C.startGold + ' 金币）→ 第 ' + C.pveRounds.join(' / ') + ' 轮先打试炼小怪 → 逛夜市（抽卡、买摊货、刷新、卖牌、锁货）→ 两两 1v1 自动战斗，败者掉血（第 1 轮 ' + C.lossDamage[1] + ' 血，第 ' + C.maxRounds + ' 轮 ' + C.lossDamage[C.maxRounds] + ' 血）→ 轮空直接休整。',
        '<b>利息：</b>每留 10 金币，下轮多拿 1 金币，上限 ' + C.interestCap + '（部分卡牌和宝物能提高上限）。金币不会清零。理财流和谨慎性格的 AI 也会留钱吃利息。',
        '<b>第 5 轮免费转主修：</b>第 ' + C.mech.freeSwitchRound + ' 轮起，可在夜市「流派」页免费转一次主修；原主修变副修，新主修享受摊位 -1 金币与克制关系。每局 1 次。',
      ],
    },
    {
      title: '构筑 · 牌池、羁绊与中盘操作',
      items: [
        '<b>共用牌池：</b>每张技能牌有固定份数（普通 ' + C.poolCopies.C + ' / 稀有 ' + C.poolCopies.R + ' / 史诗 ' + C.poolCopies.E + '），本局开放的 8 系 + 中立共 515 份。谁拿走一份，别人就少一份。',
        '<b>抽卡与卡池：</b>每轮最多抽 ' + C.maxDraws + ' 次，每次 2 金币从牌池翻 3 张选 1，同名再拿升 1 星（最高 3★）。卡池按第 ' + D.UNLOCK_SCHEDULE.join(' / ') + ' 轮逐步开放（每系：2 普通 → 4 稀有 → 2 史诗）。抽卡 / 上架占用份数，不选 / 没卖掉退回；商店与流派弹层实时显示牌池余量。',
        '<b>羁绊、满阶与溢出：</b>同系 ' + D.SYNERGY_NEEDS.join(' / ') + ' 张不同技能触发三档羁绊（升星不加张数）。凑满该系全部 ' + C.overflowNeed + ' 张后还不算满阶：这 ' + C.overflowNeed + ' 张里至少要有 ' + C.overflowThreeStars + ' 张升到 3★，才算「满阶」，获得该系质变被动、开场全场特效、脚下法环与★满阶标记；没满阶时质变和溢出都是 0。满阶那一刻溢出从 ' + (C.overflowStart != null ? C.overflowStart : 1) + ' 层起。满阶后还能继续升，升一张多一层，最多 ' + C.overflowCap + ' 层：在流派页或卡牌详情里点本系 3★ 牌「升档」，花 ' + (C.overflowUpgradeCost || 4) + ' 金币 + 从共用牌池取 1 张同系牌当材料（不进手牌、不占技能槽位），这张牌从 3★ 升到 4★（最高 ' + (C.overflowMaxStar || 5) + '★），溢出 +1 层；满阶后最多升 4 次叠满。4★/5★ 只加溢出层，技能效果等同 3★；每层按该系溢出加成生效（如暴击系每层暴伤 +12%、暴击率 +2%）。',
        '<b>夜市摊位：</b>每轮随机上 3 件货直接买（普通 2 / 稀有 3 / 史诗 5），花 1 金币刷新；主修流派的货便宜 1 金币。',
        '<b>锁货：</b>摊货页可点「锁货到下一轮」：本轮没卖掉的货留到下一轮继续卖，份数继续占用牌池；锁住时不能刷新，解锁后恢复。',
        '<b>卖牌 / 置换：</b>夜市「技能」页每张牌旁有「卖」按钮：返还原价 × 星数 × 50% 的金币（最高按 3★ 计），最多退回 3 份共用牌池（4★/5★ 升档消耗的同系材料不退回）；牌离手后按剩余手牌重算羁绊、满阶与溢出，会掉阶或失去满阶/溢出时弹窗确认。',
      ],
    },
    {
      title: '克制 · 真机制与克制关系',
      items: [
        '<b>主修克制：</b>主修克制对方主修时，该方全员（含灵蝶/镜像）伤害 +8%；被克则 -6%；同修无克制。',
        '<b>大招克护盾：</b>大招对护盾造成 200% 破盾伤害（1 点大招伤害打掉 2 点护盾，溢出部分照常打血）。',
        '<b>普攻/暴击克回复：</b>暴击或连击（星弹/连击/声波等追加攻击）命中后，给目标挂 35% 减疗 ' + C.mech.healCutDur + ' 秒（所有治疗、吸血、回血、溢出护盾都按减疗后的量结算）。',
        '<b>灼烧克闪避/召唤：</b>灼烧不可被闪避（普攻被闪避也照样挂灼烧，灼烧伤害为无视护盾的真实伤害），并且溅射敌方灵蝶/镜像（各吃 50% 层数）。',
        '<b>剧毒克护盾/反击：</b>毒伤为真实伤害，无视护盾，也不触发敌方反伤与反击计数。',
        '<b>召唤克冰冻：</b>灵蝶与镜像免疫冻结，并继承主人的克制倍率（+8% / -6%）。',
        '<b>暴击系补强：</b>暴击无视 25% 护甲；暴击率 / 暴伤与暴击附带的最大生命追加伤害同步生效。',
        '<b>护盾与节奏：</b>护盾叠加上限为生命上限的 85%；20 秒起进入「决胜时刻」：受到伤害每秒 +10%，治疗与护盾每秒 -5%（最多 -50%）；45 秒按剩余血量判定。',
      ],
    },
    {
      title: '战斗 · 试炼、掉落与战报',
      items: [
        '<b>试炼小怪掉落：</b>第 ' + C.pveRounds.join(' / ') + ' 轮，每只被击倒的小怪独立判定：' + Math.round(C.mobDrop.cardPct * 100) + '% 爆 1 张牌（从牌池按你的流派抽 1 张未满星牌直接入库，牌池空则改爆 ' + C.mobDrop.fallbackGold + ' 金币）；' + Math.round(C.mobDrop.goldPct * 100) + '% 爆金币（2 + 轮次 ÷ 3）；' + Math.round(C.mobDrop.treasurePct * 100) + '% 爆 1 件装备 / 宝物（直接到手，每场试炼最多 ' + C.mobDrop.treasureMaxPerTrial + ' 件、不重复）。',
        '<b>第 3 轮保底打桩：</b>击倒越多掉得越肥——击倒 ≥1 只保底 1 张技能牌、≥3 只保底 2 张；每击倒 1 只保底 2 金币（3 只共 6 金），随机掉落照常叠加。',
        '<b>试炼机制提示：</b>R3 报错三兄弟（含 429 高反伤 25%、乱码幻觉怪连击）；R6 上下文爆怪临死自爆（倒下时炸伤我方全体）、截断半截怪会反击、Token 燃烧怪灼烧；R9 429 高反伤、注入纸人连击、套壳假货高护甲、算力小贩灼烧、过载小鬼护甲回血；R12 上述机制混编。战斗界面会把每只小怪的机制写在提示条里。',
        '<b>试炼胜负：</b>胜利再拿金币并三选一宝物；失利只有一半金币、没有三选一，但已击倒小怪的掉落照拿。',
        '<b>本轮战报：</b>结算页汇总造成伤害 / 治疗 / 用时，并用占比条拆出伤害构成：普攻 / 大招 / 毒烧 / 召唤 / 反伤。',
        '<b>战斗：</b>全自动，20 秒后进入「决胜时刻」，45 秒按剩余血量判定。可切 1× / 2× / 4× 或跳过。进度自动存在本机，刷新不丢。',
        '<div class="footnote-modal" style="margin-top:2px">世界设定：千灯夜市——余晖钟城、云端王庭、花灯夜市三处灯场轮流开赛。</div>',
      ],
    },
  ];
  function rulesHtml(page) {
    const pg = RULES_PAGES[page] || RULES_PAGES[0];
    let h = '<h2>怎么玩 · 选技大乱斗</h2>'
      + '<div class="rules-page-title"><span>' + (page + 1) + ' / ' + RULES_PAGES.length + ' · ' + esc(pg.title) + '</span></div>'
      + '<ul class="rules-list">' + pg.items.map((t) => '<li>' + t + '</li>').join('') + '</ul>'
      + '<div class="modal-actions rules-actions">'
      + '<button class="btn small" data-action="rules-page" data-page="' + (page - 1) + '"' + (page <= 0 ? ' disabled' : '') + '>← 上一页</button>'
      + '<span class="rules-dots">' + RULES_PAGES.map((_, i) => '<i class="' + (i === page ? 'on' : '') + '"></i>').join('') + '</span>'
      + (page < RULES_PAGES.length - 1
        ? '<button class="btn small primary" data-action="rules-page" data-page="' + (page + 1) + '">下一页 →</button>'
        : '<button class="btn small primary" data-action="close-modal">知道了</button>')
      + '</div>';
    return h;
  }
  function openRules(page) {
    rulesPage = Math.max(0, Math.min(RULES_PAGES.length - 1, page || 0));
    openModal(rulesHtml(rulesPage));
  }
  function setRulesPage(page) {
    rulesPage = Math.max(0, Math.min(RULES_PAGES.length - 1, page));
    const m = $modal.querySelector('.modal');
    if (!m) { openRules(rulesPage); return; }
    m.innerHTML = rulesHtml(rulesPage);
    m.classList.remove('page-in'); void m.offsetWidth; m.classList.add('page-in');
  }
  function promoBtnHtml(cardId, from, archId, compact) {
    const P = GAME.run.players[0];
    const star = P.cards[cardId] || 0;
    const chk = GAME.canPromoteCard(cardId);
    const cost = chk.cost != null ? chk.cost : (C.overflowUpgradeCost || 4);
    const starMax = C.overflowMaxStar || 5;
    const matInfo = chk.material ? ('耗「' + chk.material.name + '」1/余' + (chk.materialLeft != null ? chk.materialLeft : GAME.poolLeft(chk.material.id))) : '';
    const btn = (label) => '<button class="btn small gold promo-btn" data-action="promote-card" data-id="' + cardId + '" data-from="' + from + '" data-arch="' + archId + '"' + (chk.ok ? '' : ' disabled') + '>' + esc(label) + '</button>';
    if (compact) {
      if (star >= starMax) return btn('已 ' + starMax + '★');
      if (chk.ok) return '<span class="promo-act">' + (matInfo ? '<span class="promo-mat">' + esc(matInfo) + '</span>' : '') + btn('升档到 ' + (star + 1) + '★ · ' + cost + ' 金') + '</span>';
      const why = chk.why.indexOf('金币不足') === 0 ? ('金币不足（需 ' + cost + '）') : (chk.why.indexOf('牌池') >= 0 ? '牌池无同系牌' : chk.why);
      return '<span class="promo-act">' + (matInfo ? '<span class="promo-mat">' + esc(matInfo) + '</span>' : '') + btn(why) + '</span>';
    }
    const label = star >= starMax ? ('已 ' + starMax + '★') : (star < D.MAX_STAR ? '升档（需 3★）' : ('升档到 ' + (star + 1) + '★ · ' + cost + ' 金币 · 溢出 +1'));
    return btn(label) + (chk.ok ? (matInfo ? '<span class="promo-mat">' + esc(matInfo) + '</span>' : '') : '<span class="promo-why">' + esc(chk.why) + '</span>');
  }
  function promoRowsHtml(archId, from) {
    const P = GAME.run.players[0];
    const ovf = E.overflowFor(GAME.loadoutForPlayer(), archId);
    if (ovf.ov >= ovf.cap) return '<div class="promo-done">溢出已叠满 ' + ovf.cap + '/' + ovf.cap + ' 层（升档上限）。</div>';
    const ids = Object.keys(P.cards).filter((id) => {
      const c = D.CARD_BY_ID[id];
      return c && c.arch === archId && (P.cards[id] || 0) >= D.MAX_STAR;
    }).sort((x, y) => (P.cards[y] - P.cards[x]) || (D.CARD_BY_ID[x].unlock - D.CARD_BY_ID[y].unlock));
    if (!ids.length) return '<div class="promo-done">没有 3★ 牌可升档。</div>';
    let h = '';
    ids.forEach((id) => {
      const c = D.CARD_BY_ID[id];
      h += '<div class="promo-row"><span class="promo-card">' + esc(c.name) + ' <span class="stars">' + starsHtml(P.cards[id] || 0) + '</span></span>' + promoBtnHtml(id, from, archId, true) + '</div>';
    });
    return h;
  }
  function openFlowModal(archId) {
    const a = archOf(archId), P = GAME.run.players[0];
    const counts = E.archCounts(GAME.loadoutForPlayer());
    const n = counts[archId] || 0;
    const tier = GAME.tierFor(archId, n);
    const steps = D.SYNERGIES[archId].steps;
    const c = counterLine(archId);
    const rivals = GAME.rivalsOf(archId);
    const sgNow = D.SYNERGIES[archId];
    const ovfNow = E.overflowFor(GAME.loadoutForPlayer(), archId);
    let h = '<div class="card-modal-head">' + archIcon(archId) + '<span class="card-modal-name">' + esc(a.name) + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + (P.mainArch === archId ? '你的主修' : (P.secondArch === archId ? '你的副修' : '流派')) + '</span></div>';
    h += '<p class="muted" style="margin-top:4px">' + esc(a.desc) + '</p>';
    h += '<div class="meta-row"><span class="mini-chip">已拥有 <b>' + n + '</b> 张</span><span class="mini-chip">当前 <b>' + tier + ' 阶</b></span>'
      + '<span class="mini-chip">满阶进度 <b>' + ovfNow.count + '/' + ovfNow.need + ' · 3★ ' + ovfNow.threeStars + '/' + ovfNow.starNeed + (ovfNow.maxed ? ' · 溢出 ' + ovfNow.ov + '/' + ovfNow.cap : '') + '</b></span>'
      + '<span class="mini-chip">牌池余 <b>' + GAME.poolArchLeft(archId) + '/' + GAME.poolArchCap(archId) + '</b></span></div>';
    h += '<div class="meta-row"><span class="mini-chip">克制：<b>' + esc(c.beats) + '</b></span><span class="mini-chip">被克：<b>' + esc(c.weak) + '</b></span></div>';
    h += '<div class="card-modal-next"><b>同行（' + rivals.length + ' 人）：</b>' + (rivals.length ? rivals.map((p) => esc(p.isPlayer ? '你' : p.name) + (p.mainArch === archId ? '（主修）' : '（副修）')).join('、') : '还没有人认领这个流派。') + '</div>';
    h += '<div class="flow-rows">';
    steps.forEach((s, i) => {
      const on = tier > i;
      const need = s.need - n;
      h += '<div class="flow-modal-row' + (on ? ' on' : '') + '"><div class="fmp"><b>' + (i + 1) + ' 阶 · ' + esc(s.name) + '</b>：' + esc(s.desc) + '</div>'
        + '<span class="flow-modal-need">' + (on ? '已激活' : '还差 ' + need + ' 张') + ' / ' + s.need + '</span></div>';
    });
    h += '</div>';
    const maxNote = ovfNow.maxed ? '已满阶' : (ovfNow.count >= ovfNow.need ? '还差 ' + Math.max(0, ovfNow.starNeed - ovfNow.threeStars) + ' 张 3★' : '先凑满 ' + ovfNow.need + ' 张');
    h += '<div class="flow-modal-max' + (ovfNow.maxed ? ' on' : '') + '"><b>满阶质变（' + ovfNow.need + ' 张 + 至少 ' + ovfNow.starNeed + ' 张 3★）· ' + esc(sgNow.awaken.name) + '</b>：' + esc(sgNow.awaken.desc) + '<br><span class="fm-rule">当前进度：满阶 ' + ovfNow.count + '/' + ovfNow.need + ' · 3★ ' + ovfNow.threeStars + '/' + ovfNow.starNeed + (ovfNow.maxed ? ' · 溢出 ' + ovfNow.ov + '/' + ovfNow.cap : '') + '（' + maxNote + '）。8 张里至少 ' + ovfNow.starNeed + ' 张 3★ 触发质变，满阶起溢出 ' + ovfNow.start + ' 层。</span></div>';
    h += '<div class="flow-modal-max' + (ovfNow.maxed ? ' on' : '') + '"><b>溢出（当前 ' + ovfNow.ov + '/' + ovfNow.cap + ' 层）每层：</b>' + esc(sgNow.overflow.desc) + '<br><span class="fm-rule">满阶后还能继续升，升一张多一层，最多 ' + ovfNow.cap + ' 层：点下方 3★ 牌「升档」，1 张牌池同系牌 + ' + ovfNow.upgradeCost + ' 金币，牌升一档、溢出 +1 层；未满阶无溢出。</span></div>';
    if (ovfNow.maxed) {
      h += '<div class="flow-modal-max on promo-box"><b>满阶升档（' + ovfNow.upgradeCost + ' 金 + 牌池同系牌 1 张，升一张多一层）</b>' + promoRowsHtml(archId, 'flow') + '</div>';
    }
    if (!ovfNow.maxed) h += '<div class="footnote-modal">羁绊按「不同技能」数量计算，升星不增加张数。卡池按第 ' + D.UNLOCK_SCHEDULE.join(' / ') + ' 轮开放：当前第 ' + GAME.run.round + ' 轮。' + (archId === 'econ' ? '' : '主修克制对方主修时，战斗伤害 +8%。') + '</div>';
    h += '<div class="modal-actions"><button class="btn primary" data-action="close-modal">关闭</button></div>';
    openModal(h);
  }
  function openCardModal(cardId) {
    const c = D.CARD_BY_ID[cardId];
    if (!c) return;
    const P = GAME.run.players[0], star = P.cards[cardId] || 0;
    const a = archOf(c.arch);
    let h = '<div class="card-modal-head">' + archIcon(c.arch) + '<span class="card-modal-name">' + esc(c.name) + '</span>'
      + '<span class="badge rar" style="--rc:' + rarColor(c.rarity) + '">' + RARITY_NAME[c.rarity] + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + esc(a.name) + '</span></div>';
    h += '<div class="card-modal-stars">' + starsHtml(star) + ' <span class="muted small">' + (star > 0 ? star + '★' : '未拥有') + '</span></div>';
    h += '<div class="card-modal-desc">' + esc(c.desc(Math.max(1, star))) + '</div>';
    if (star > 0 && star < D.MAX_STAR) h += '<div class="card-modal-next"><b>下一星（' + (star + 1) + '★）：</b>' + esc(c.desc(star + 1)) + '</div>';
    if (star > D.MAX_STAR) h += '<div class="card-modal-next"><b>升档牌（' + star + '★）：</b>技能效果等同 3★；每升一档给流派溢出 +1 层。</div>';
    if (c.arch !== 'neutral' && star > 0) {
      const ovfCard0 = E.overflowFor(GAME.loadoutForPlayer(), c.arch);
      h += '<div class="card-modal-next promo-box"><b>满阶升档（升一张多一层，最多 ' + ovfCard0.cap + ' 层）：</b>消耗 1 张同系牌（从共用牌池取，不进手牌、不占槽位）+ ' + ovfCard0.upgradeCost + ' 金币，这张牌升一档（3★→4★→5★），本系溢出 +1 层（当前 ' + (ovfCard0.maxed ? ovfCard0.ov + '/' + ovfCard0.cap : '未满阶（3★ ' + ovfCard0.threeStars + '/' + ovfCard0.starNeed + '）') + '）。4★/5★ 只加溢出层，技能效果等同 3★。'
        + '<div class="promo-row">' + promoBtnHtml(cardId, 'card', c.arch) + '</div></div>';
    }
    if (c.arch !== 'neutral') {
      const cc = counterLine(c.arch);
      const ovfCard = E.overflowFor(GAME.loadoutForPlayer(), c.arch);
      h += '<div class="card-modal-next"><b>' + esc(a.name) + '流派：</b>' + esc(a.desc) + '<br>克制：' + esc(cc.beats) + ' · 被克：' + esc(cc.weak) + '<br>羁绊 ' + D.SYNERGY_NEEDS.join(' / ') + ' 张依次生效（你当前 ' + ovfCard.count + ' 张，其中 3★ ' + ovfCard.threeStars + '/' + ovfCard.starNeed + '）；凑满 ' + ovfCard.need + ' 张且其中至少 ' + ovfCard.starNeed + ' 张 3★ 才触发质变「' + esc(D.SYNERGIES[c.arch].awaken.name) + '」与溢出（满阶起 ' + ovfCard.start + ' 层；再把本系 3★ 牌「升档」每次 +1 层，最多 ' + ovfCard.cap + ' 层）。</div>';
    } else {
      h += '<div class="card-footnote footnote-modal">中立牌不参与流派羁绊，但任何构筑都能用。</div>';
    }
    h += '<div class="modal-actions"><button class="btn primary" data-action="close-modal">关闭</button></div>';
    openModal(h);
  }
  function openSellConfirmModal(prev) {
    openModal('<h2>确认卖牌</h2>'
      + '<p>' + esc(prev.summaryText) + '</p>'
      + '<div class="modal-actions">'
      + '<button class="btn primary" data-action="confirm-sell" data-id="' + esc(prev.cardId) + '">确认卖出（+' + prev.refund + ' 金）</button>'
      + '<button class="btn ghost" data-action="close-modal">取消</button>'
      + '</div>');
  }
  function openOverwriteModal() {
    const run = GAME.run, P = run.players[0];
    openModal('<h2>还有一局没打完</h2>'
      + '<p>你有一局进行到第 ' + run.round + ' 轮的 ' + esc(heroOf(P).name) + '（' + phaseLabel(run.phase) + '）。开始新对局会覆盖它。</p>'
      + '<div class="modal-actions"><button class="btn primary" data-action="continue-run">继续旧对局</button>'
      + '<button class="btn" data-action="confirm-overwrite">覆盖并开始</button>'
      + '<button class="btn ghost" data-action="close-modal">取消</button></div>');
  }

  /* ---------------- 渲染入口 ---------------- */
  function revealOffers() {
    const cards = $screen.querySelectorAll('.offer-card.flip');
    cards.forEach((c, i) => {
      setTimeout(() => { c.classList.add('revealed'); }, 120 + i * 130);
    });
  }
  function stopTournamentSim() {
    if (simTimer) { clearTimeout(simTimer); simTimer = 0; }
  }
  function scheduleTournamentContinue() {
    stopTournamentSim();
    const run = GAME.run;
    if (view !== 'run' || !run || !run.tournamentOver || run.tournamentFinished) return;
    if (run.phase !== 'summary' && run.phase !== 'result') return;
    simTimer = setTimeout(function () {
      simTimer = 0;
      const cur = GAME.run;
      if (view !== 'run' || !cur || !cur.tournamentOver || cur.tournamentFinished) return;
      GAME.continueTournamentStep();
      if (cur.phase === 'result' || cur.tournamentFinished) render({ keepScroll: true });
      if (!cur.tournamentFinished) scheduleTournamentContinue();
    }, 35);
  }

  function render(opts) {
    opts = opts || {};
    const keep = !!opts.keepScroll;
    const prevScroll = $screen.scrollTop;
    if (BV) BV.stop();
    stopTournamentSim();
    const run = GAME.run;
    let html = '';
    let battlePhase = null;
    if (view === 'run' && run) {
      if (run.phase === 'draft') html = renderDraft();
      else if (run.phase === 'draftDone') html = renderDraftDone();
      else if (run.phase === 'pve' || run.phase === 'pvp') { html = renderBattle(); battlePhase = run.phase; }
      else if (run.phase === 'treasure') html = renderTreasure();
      else if (run.phase === 'shop') html = renderShop();
      else if (run.phase === 'pairing') html = renderPairing();
      else if (run.phase === 'summary') html = renderSummary();
      else if (run.phase === 'result') html = renderResult();
      else { view = 'menu'; html = renderMenu(); }
    } else {
      view = 'menu';
      html = renderMenu();
    }
    const key = (view === 'run' && run) ? (run.phase + ':' + run.round) : 'menu';
    if (key !== screenKey) {
      screenKey = key;
      if (view === 'run') {
        if (!['pvp', 'pve'].includes((run || {}).phase)) shopTab = 'draw';
        pairTab = 'vs'; summaryTab = 'report'; resultTab = 'overview';
      }
    }
    $top.innerHTML = topbarHtml();
    $screen.dataset.phase = (view === 'run' && run) ? run.phase : 'menu';
    $screen.innerHTML = html;
    $screen.scrollTop = keep ? prevScroll : 0;
    if (pendingReveal && run && run.phase === 'shop' && run.drawOffer) revealOffers();
    pendingReveal = false;
    uiBusy = false;
    if (battlePhase) startBattle(battlePhase);
    if (view === 'run' && run && run.tournamentOver && !run.tournamentFinished) scheduleTournamentContinue();
  }

  /* ---------------- 反馈 ---------------- */
  function cardFeedback(res, verb) {
    if (!res || !res.ok) return;
    if (res.maxedUp || (res.synergyUp && res.synergyUp.maxed)) {
      const ma = res.maxedUp ? res.maxedUp.arch : res.synergyUp.arch;
      SFX.play('upgrade');
      toast('满阶觉醒：' + archOf(ma).name + ' · ' + D.SYNERGIES[ma].awaken.name + '！' + (res.maxedUp && res.maxedUp.ov > 0 ? ' 溢出 ' + res.maxedUp.ov + '/' + res.maxedUp.cap + ' 层' : ''));
    } else if (res.synergyUp) {
      SFX.play('upgrade');
      toast('羁绊升级：' + archOf(res.synergyUp.arch).name + ' · ' + res.synergyUp.step.name + '！' + (res.overflowUp ? ' 溢出 +' + res.overflowUp.delta + ' 层' : ''));
    } else if (res.overflowUp) {
      SFX.play('upgrade');
      toast('流派溢出：' + archOf(res.overflowUp.arch).name + ' 溢出 ' + res.overflowUp.ov + '/' + res.overflowUp.cap + ' 层（' + res.card.name + ' ' + res.star + '★）');
    } else if (res.upgraded) {
      SFX.play('upgrade');
      toast((verb ? verb + ' ' : '') + '「' + res.card.name + '」升到 ' + res.star + '★' + (res.maxed ? ' 满星！' : ''));
    } else {
      SFX.play('pick');
      toast((verb ? verb + ' ' : '') + '「' + res.card.name + '」');
    }
  }
  function editScreen(fn, delay) {
    uiBusy = true;
    setTimeout(function () { fn(); render({ keepScroll: true }); }, delay);
  }

  /* ---------------- 事件 ---------------- */
  $top.addEventListener('click', onActionClick);
  $screen.addEventListener('click', onActionClick);
  $modal.addEventListener('click', onActionClick);

  function onActionClick(e) {
    const el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'mask-close') { closeModal(); return; }
    if (action === 'rules-page') { SFX.play('click'); setRulesPage(Number(el.dataset.page) || 0); return; }
    if (SFX && SFX.unlock) SFX.unlock();
    if (uiBusy && action !== 'battle-speed' && action !== 'battle-skip' && action !== 'open-rules' && action !== 'open-flow' && action !== 'open-card' && action !== 'hero-detail') return;
    const run = GAME.run;

    switch (action) {
      case 'select-hero': {
        if (selectedHero === el.dataset.hero) { SFX.play('click'); openHeroModal(selectedHero); break; }
        selectedHero = el.dataset.hero;
        GAME.meta.lastHero = selectedHero; GAME.saveMeta();
        SFX.play('click');
        render({ keepScroll: true });
        pulse($screen.querySelector('.hero-card.selected'), 'just-selected', 260);
        break;
      }
      case 'start-run':
        if (isActiveRun()) openOverwriteModal();
        else {
          GAME.newRun(selectedHero);
          view = 'run'; closeModal(); SFX.play('pick'); render();
        }
        break;
      case 'continue-run':
        if (GAME.run) { view = 'run'; closeModal(); SFX.play('click'); render(); }
        else { closeModal(); render(); }
        break;
      case 'confirm-overwrite':
        GAME.newRun(selectedHero);
        view = 'run'; closeModal(); SFX.play('pick'); render();
        break;
      case 'hero-detail': SFX.play('click'); openHeroModal(selectedHero); break;
      case 'open-rules': SFX.play('click'); openRules(0); break;
      case 'close-modal': closeModal(); break;
      case 'toggle-sound':
        GAME.meta.muted = !GAME.meta.muted; GAME.saveMeta();
        if (!GAME.meta.muted) SFX.play('click');
        render({ keepScroll: true });
        break;
      case 'draft-pick': {
        if (GAME.run.phase !== 'draft') break;
        if (GAME.run.draft.order[GAME.run.draft.step] !== 0) { toast('还没轮到你选'); break; }
        el.classList.add('picked');
        el.classList.add('picking');
        SFX.play('select');
        editScreen(function () {
          const res = GAME.draftPick(el.dataset.arch);
          if (!res.ok) toast(res.why || '现在不能选');
        }, 190);
        break;
      }
      case 'finish-draft':
        if (GAME.finishDraft()) { SFX.play('coin'); toast('开市！第 1 轮没有试炼，先逛夜市'); render(); }
        break;
      case 'shop-tab':
        if (shopTab !== el.dataset.tab) { shopTab = el.dataset.tab; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'shop-arch':
        if (shopCardArch !== el.dataset.arch) { shopCardArch = el.dataset.arch; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'pair-tab':
        if (pairTab !== el.dataset.tab) { pairTab = el.dataset.tab; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'summary-tab':
        if (summaryTab !== el.dataset.tab) { summaryTab = el.dataset.tab; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'result-tab':
        if (resultTab !== el.dataset.tab) { resultTab = el.dataset.tab; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'result-arch':
        if (shopCardArch !== el.dataset.arch) { shopCardArch = el.dataset.arch; SFX.play('click'); render({ keepScroll: true }); }
        break;
      case 'open-flow': SFX.play('click'); openFlowModal(el.dataset.arch); break;
      case 'open-card': SFX.play('click'); openCardModal(el.dataset.id); break;
      case 'draw': {
        const res = GAME.attemptDraw();
        if (!res.ok) { toast(res.why || '现在不能抽卡'); break; }
        SFX.play('draw');
        shopTab = 'draw'; pendingReveal = true;
        render({ keepScroll: true });
        break;
      }
      case 'pick-offer': {
        const cardEl = el;
        const id = cardEl.dataset.id;
        if (!run || !run.drawOffer || run.drawOffer.indexOf(id) < 0) break;
        const wrap = cardEl.closest('.offer-list');
        if (wrap) {
          wrap.querySelectorAll('.offer-card').forEach((x) => { x.classList.toggle('dimmed', x !== cardEl); });
        }
        cardEl.classList.add('picked');
        SFX.play('select');
        editScreen(function () {
          const res = GAME.pickOffer(id);
          if (!res.ok) { toast(res.why || '这张牌不能选'); return; }
          cardFeedback(res, '学会');
        }, 210);
        break;
      }
      case 'refresh-shop': {
        const res = GAME.refreshShop();
        if (!res.ok) { toast(res.why || '现在不能刷新'); break; }
        SFX.play('coin');
        toast('花 ' + res.cost + ' 金币刷新了摊货');
        render({ keepScroll: true });
        break;
      }
      case 'buy-shop': {
        const itemEl = el.closest('.stock-item');
        const idx = Number(el.dataset.index);
        if (itemEl) itemEl.classList.add('buying');
        SFX.play('coin');
        editScreen(function () {
          const res = GAME.buyShopItem(idx);
          if (!res.ok) { toast(res.why || '买不了这件货'); return; }
          cardFeedback(res, '买到');
        }, 180);
        break;
      }
      case 'lock-shop': {
        const res = GAME.lockShop();
        if (!res.ok) { toast(res.why || '现在不能锁货'); break; }
        SFX.play('click');
        toast(res.locked ? '已锁货：未售出的货留到下一轮' : '已解锁摊货');
        render({ keepScroll: true });
        break;
      }
      case 'sell-card': {
        const prev = GAME.previewSellCard ? GAME.previewSellCard(el.dataset.id) : null;
        if (prev && !prev.ok) { toast(prev.why || '现在不能卖牌'); break; }
        if (prev && prev.needsConfirm) {
          SFX.play('click');
          openSellConfirmModal(prev);
          break;
        }
        const res = GAME.sellCard(el.dataset.id);
        if (!res.ok) { toast(res.why || '现在不能卖牌'); break; }
        SFX.play('coin');
        toast('卖出「' + res.name + '」' + res.star + '★：+' + res.refund + ' 金币，退回 ' + (res.poolReturn != null ? res.poolReturn : Math.min(res.star, D.MAX_STAR)) + ' 份牌池');
        render({ keepScroll: true });
        break;
      }
      case 'confirm-sell': {
        const res = GAME.sellCard(el.dataset.id);
        closeModal();
        if (!res.ok) { toast(res.why || '现在不能卖牌'); break; }
        SFX.play('coin');
        toast('卖出「' + res.name + '」' + res.star + '★：+' + res.refund + ' 金币，退回 ' + (res.poolReturn != null ? res.poolReturn : Math.min(res.star, D.MAX_STAR)) + ' 份牌池');
        render({ keepScroll: true });
        break;
      }
      case 'promote-card': {
        const res = GAME.promoteCard(el.dataset.id);
        if (!res.ok) { toast(res.why || '现在不能升档'); render({ keepScroll: true }); break; }
        SFX.play('upgrade');
        toast('升档：「' + res.card.name + '」' + res.fromStar + '★→' + res.toStar + '★ · ' + archOf(res.arch).name + '溢出 ' + res.ov + '/' + res.cap + ' 层（消耗牌池「' + res.material.name + '」1 份 + ' + res.cost + ' 金币）');
        render({ keepScroll: true });
        if (el.dataset.from === 'card') openCardModal(res.card.id); else openFlowModal(res.arch);
        break;
      }
      case 'switch-main': {
        const res = GAME.switchMainArch(el.dataset.arch);
        if (!res.ok) { toast(res.why || '现在不能转主修'); break; }
        SFX.play('upgrade');
        toast('已免费转主修：' + archOf(res.to).name + '（原主修 ' + archOf(res.from).name + ' 转为副修）');
        render({ keepScroll: true });
        break;
      }
      case 'enter-pairing':
        if (GAME.run && GAME.run.drawOffer) { toast('先选一张抽到的技能牌'); break; }
        if (GAME.enterPairing()) { SFX.play('select'); render(); }
        else toast('现在还不能进入擂台');
        break;
      case 'pick-treasure': {
        const cardEl = el;
        const list = cardEl.closest('.treasure-list');
        if (list) list.querySelectorAll('.treasure-card').forEach((x) => { x.classList.toggle('dimmed', x !== cardEl); });
        cardEl.classList.add('picked');
        SFX.play('treasure');
        editScreen(function () {
          const res = GAME.pickTreasure(cardEl.dataset.id);
          if (!res.ok) { toast(res.why || '选不了这件宝物'); return; }
          toast('收下宝物「' + res.treasure.name + '」');
        }, 230);
        break;
      }
      case 'start-pvp':
        if (GAME.startPvpBattle()) { SFX.play('select'); render(); }
        break;
      case 'resolve-bye':
        GAME.resolveRound(null, null);
        SFX.play('coin');
        render();
        break;
      case 'battle-speed': {
        const n = Number(el.dataset.speed) || 1;
        battleSpeed = n;
        if (BV) BV.setSpeed(n);
        const btns = $screen.querySelectorAll('.speed-btn');
        for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('active', Number(btns[i].dataset.speed) === n);
        SFX.play('click');
        break;
      }
      case 'battle-skip':
        SFX.play('click');
        if (BV) BV.skip();
        break;
      case 'advance-round': {
        if (GAME.advanceRound()) {
          const inc = GAME.run.lastIncome || {};
          SFX.play('coin');
          const parts = [];
          if (inc.stipend) parts.push('补贴 +' + inc.stipend);
          if (inc.interest) parts.push('利息 +' + inc.interest);
          if (inc.bonus) parts.push('额外 +' + inc.bonus);
          toast('第 ' + GAME.run.round + ' 轮开始' + (parts.length ? '：' + parts.join('，') : ''));
          render();
        }
        break;
      }
      case 'go-result':
        if (GAME.showResult()) { SFX.play('select'); render(); }
        break;
      case 'play-again': {
        const hid = run ? run.heroId : selectedHero;
        GAME.newRun(hid);
        view = 'run'; SFX.play('pick'); render();
        break;
      }
      case 'change-hero':
        selectedHero = run ? run.heroId : selectedHero;
        GAME.clearRun();
        view = 'menu'; closeModal(); render();
        break;
      default: break;
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalOpen) closeModal();
  });

  /* ---------------- 启动 ---------------- */
  GAME.init();
  selectedHero = (GAME.meta && GAME.meta.lastHero) || 'chatgpt';
  if (GAME.run) view = 'run';
  render();
  if (GAME.legacyRun) {
    toast('规则更新（' + C.maxRounds + ' 轮制、流派满阶质变与溢出、小怪爆卡/金币/装备），旧存档已失效，请重新开始一局。');
    GAME.clearRun();
  }
  if (!GAME.meta.seenRules) {
    GAME.meta.seenRules = true;
    GAME.saveMeta();
    openRules(0);
  }
})(window);
