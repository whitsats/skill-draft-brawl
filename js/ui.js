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
  const $sound = document.getElementById('sound-settings');
  const $music = document.getElementById('music-track');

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
  let summaryTab = 'report';// 'report' | 'spar' | 'rank'
  let resultTab = 'overview';// 'overview' | 'build' | 'rank'
  let screenKey = '';
  let pendingReveal = false;
  let chainDraw = false;   // 只在这串选牌中生效，离开或续档不会自动扣款
  let chainReceipt = '';
  let swapOut = null, swapIn = null;
  let uiBusy = false;
  let simTimer = 0;
  let storageWarned = false;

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
  // 只有选角背景和最终结算使用大图。头像、选手详情和擂台沿用像素素材。
  function keyArt(heroId, pose) {
    return 'assets/key-art/' + heroId + '-' + pose + '.webp';
  }
  const finishPoses = {
    1: ['first', '冠军'], 2: ['second', '亚军'], 3: ['third', '季军'], 4: ['fourth', '殿军'],
  };
  // 依次对应亚军、季军、殿军。首名和未进前四沿用原有个人台词。
  const finishLines = {
    chatgpt: ['还差一步。我想再算一遍。', '第三名。这个答案我喜欢。', '刚好前四，推演成功。'],
    claude: ['银牌收下了，申诉书先留着。', '第三名，条款里写得清清楚楚。', '守住前四，可以休庭了。'],
    deepseek: ['银牌到手，下次加个鸡腿。', '铜牌一枚，开饭！', '赶上前四，也赶上饭点了。'],
    gemini: ['离舞台中央就差一步喵。', '第三名也有安可喵！', '前四！听到你们的应援啦！'],
    grok: ['差一斧。下次可别眨眼。', '铜牌挺沉，合我手感！', '挤进前四了，痛快！'],
    kimi: ['银牌的颜色，正好配月光。', '第三名，吹一首轻快的吧。', '最后一个音，恰好赶上了。'],
    minimax: ['下次，把副歌再升一个调。', '第三名！听见我的回声了吗？', '呼，唱进前四啦！'],
    qwen: ['银色也衬我的蝴蝶。', '铜牌归我，掌声分给蝶儿们。', '前四到手，蝶儿们回家啦。'],
  };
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
  const skillColor=c=>C.legacy?rarColor(c.rarity):D.GRADE_COLORS[c.grade];
  const skillGrade=c=>C.legacy?RARITY_NAME[c.rarity]:c.grade;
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
    if (C.legacy && BV.active)BV.setPaused(false);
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

  /* ---------------- 声音设置 ---------------- */
  function soundButtons() {
    const off = SFX.muted(), label = off ? '开启声音' : '全部静音';
    return '<div class="tb-audio"><button class="tb-sound' + (off ? ' off' : '') +
      '" data-action="toggle-sound" aria-label="' + label + '" title="' + label + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/>' +
      '<path class="waves" d="M16 8q3.5 4 0 8M19 5q6 7 0 14"/><path class="cross" d="m16 9 6 6m-6 0 6-6"/></svg></button>' +
      '<button data-action="sound-settings" aria-label="声音设置" aria-haspopup="dialog" title="声音设置">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m6 0h8M3 17h8m6 0h4"/>' +
      '<circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/></svg></button></div>';
  }
  function refreshSound() {
    const off = SFX.muted(), label = off ? '开启声音' : '全部静音';
    const button = $top.querySelector('.tb-sound');
    button.classList.toggle('off', off);
    button.setAttribute('aria-label', label);
    button.title = label;
    $sound.querySelector('#sound-mute').textContent = label;
    $sound.querySelector('#sound-state').textContent = off ? '已静音' : '';
    $sound.querySelectorAll('[data-volume]').forEach(input => {
      const level = SFX.volume(input.dataset.volume);
      input.value = level;
      $sound.querySelector('output[for="' + input.id + '"]').value = level + '%';
    });
  }
  function toggleSound() {
    SFX.toggle();
    refreshSound();
  }
  function openSoundSettings() {
    $music.replaceChildren(new Option('随场景切换 · ' + SFX.titles[SFX.scene], 'auto'));
    for (const [id, title] of Object.entries(SFX.titles)) {
      $music.add(new Option('固定播放 · ' + title, id, false, GAME.meta.musicTrack === id));
    }
    refreshSound();
    const battle = BV.active;
    if (battle && !battle.paused) {
      BV.setPaused(true);
      $sound.addEventListener('close', () => {
        if (BV.active === battle) BV.setPaused(false);
      }, { once: true });
    }
    $sound.showModal();
  }
  $sound.querySelector('#sound-mute').onclick = toggleSound;
  $sound.onclick = e => { if (e.target === $sound) $sound.close(); };
  $sound.oninput = e => {
    const key = e.target.dataset.volume;
    if (!key) return;
    SFX.setVolume(key, e.target.valueAsNumber);
    refreshSound();
  };
  $sound.onchange = e => {
    if (e.target === $music) SFX.chooseTrack($music.value);
    if (e.target.dataset.volume === 'sfxVolume') SFX.play('select');
  };

  /* ---------------- 开场动画 · 放榜日 ---------------- */
  const opening = document.getElementById('opening');
  const film = opening.querySelector('video');
  const filmPlay = opening.querySelector('#opening-play');
  const filmSound = opening.querySelector('#opening-sound');
  const filmWait = opening.querySelector('.opening-wait');
  function syncFilmSound() {
    film.muted = SFX.muted();
    film.volume = Math.max(SFX.volume('musicVolume'), SFX.volume('sfxVolume')) / 100;
    filmSound.classList.toggle('off', film.muted);
    filmSound.title = film.muted ? '开启声音' : '全部静音';
    filmSound.setAttribute('aria-label', filmSound.title);
  }
  function syncFilmControls() {
    const playing = !film.paused;
    opening.classList.toggle('started', playing || film.currentTime > 0);
    opening.classList.toggle('running', playing);
    filmPlay.title = playing ? '暂停' : film.currentTime ? '继续播放' : '播放开场';
    filmPlay.setAttribute('aria-label', filmPlay.title);
    filmPlay.querySelector('span').textContent = filmPlay.title;
    filmWait.hidden = true;
  }
  function warnLegacyRun() {
    if (GAME.legacyRun) toast('此存档版本较早，无法续局。开始新局后会保存新的进度。');
  }
  function finishOpening(failed = false) {
    if (!opening.open) return;
    film.pause();
    film.removeAttribute('src');
    film.load(); // 跳过时立即停止下载，重播从头开始。
    opening.close();
    SFX.setOpening(false);
    if (failed) {
      toast('开场动画暂时无法播放，可在选角页重试。');
      return;
    }
    if (!GAME.meta.openingSeen) {
      GAME.meta.openingSeen = true;
      GAME.saveMeta();
      warnLegacyRun();
    }
  }
  async function playOpening() {
    try {
      await film.play();
    } catch (err) {
      // 保留片头第一句配音。需要手势的浏览器停在封面等玩家点击。
      if (err.name === 'NotAllowedError') syncFilmControls();
      else if (err.name !== 'AbortError') finishOpening(true);
    }
  }
  function showOpening() {
    if (opening.open) return;
    SFX.setOpening(true);
    film.poster = 'assets/video/fangbangri.webp';
    film.src = 'assets/video/fangbangri.mp4';
    syncFilmSound();
    syncFilmControls();
    opening.showModal();
    if (!document.hidden) playOpening();
  }
  film.onplay = film.onpause = film.onplaying = syncFilmControls;
  film.onwaiting = () => { filmWait.hidden = film.paused; };
  film.onended = () => finishOpening();
  film.onerror = () => finishOpening(true);
  film.onclick = filmPlay.onclick = () => film.paused ? playOpening() : film.pause();
  filmSound.onclick = () => { toggleSound(); syncFilmSound(); };
  opening.querySelector('#opening-skip').onclick = () => finishOpening();
  opening.oncancel = e => { e.preventDefault(); finishOpening(); };
  document.addEventListener('visibilitychange', () => {
    if (opening.open && document.hidden) film.pause();
  });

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
    h += '<button class="tb-rules-btn" data-action="open-rules">攻略</button>';
    h += soundButtons();
    if (inRun) {
      h += '<div class="round-pips">';
      for (let i = 1; i <= C.maxRounds; i++) {
        const cls = i < run.round ? 'done' : (i === run.round ? 'now' : '');
        const tag = C.pveRounds.indexOf(i) >= 0 ? '试炼' : '对战';
        h += '<span class="pip ' + (tag==='试炼'?'trial53 ':'') + cls + '" title="第' + i + '轮 · ' + tag + '"></span>';
      }
      h += '</div>';
    }
    return h;
  }

  /* ---------------- 菜单 / 选角 ---------------- */
  function renderMenu() {
    const hero = D.HERO_BY_ID[selectedHero] || D.HEROES[0];
    const run = GAME.run, resume = isActiveRun();
    const roster = D.HEROES.map(x =>
      '<button class="pick53" data-action="select-hero" data-hero="'+x.id+'" aria-pressed="'+(x===hero)+'" style="--pick:'+x.color+'">'+
      '<img src="'+avatar(x.id)+'" alt=""><span>'+esc(x.name)+'</span></button>').join('');
    const art = keyArt(hero.id, 'ready');
    return '<div class="home53">'+
      '<div class="spot53" style="--art:url('+art+')"><img src="'+art+'" alt="'+esc(hero.nick)+' · 战前" fetchpriority="high">'+
        '<div class="season53">千灯夜市 <b>✦</b> 八人擂台</div>'+
        '<div class="intro53"><span>'+esc(hero.job)+'　/　'+esc(hero.nick)+'</span>'+
        '<h1>'+esc(hero.name)+'</h1><p>“'+esc(hero.quote)+'”</p></div></div>'+
      '<div class="lobby53"><button data-action="hero-detail" class="talent53"><span><small>天赋</small>'+esc(hero.talent.name)+'</span><span><small>大招</small>'+esc(hero.ult.name)+'</span><b>详情 ›</b></button>'+
      '<div class="picks53">'+roster+'</div>'+
      '<nav class="links53"><a href="practice.html">新手演练</a><button data-action="open-guide" data-tab="skills">技能图鉴</button><button data-action="open-guide" data-tab="trials">首领攻略</button>'+
      '<button data-action="play-opening" aria-haspopup="dialog" title="重播《放榜日》">开场动画</button></nav>'+
      (resume?'<div class="resume53"><button class="launch53" data-action="continue-run">继续 · '+esc(heroOf(run.players[0]).name)+'　<small>第 '+run.round+' 轮 / '+C.maxRounds+'</small></button><button class="new53" data-action="start-run">新开一局</button></div>':
        '<button class="launch53" data-action="start-run">开始乱斗　<small>选取本局流派 →</small></button>')+
      '<div class="save53">'+(GAME.storageBroken?'本机存储不可用，刷新会丢失进度':resume?phaseLabel(run.phase)+' · 进度已保存在本机':'每局开放 8 系　✦　最多 16 轮　✦　自动存档')+'</div></div></div>';
  }
  function visitStall(id) {
    if (!GAME.onStall(id) || GAME.run.drawOffer) return;
    shopTab = 'stock';
    render();
    const index = GAME.run.shop.items.findIndex(it => it.id === id && !it.sold);
    const target = $screen.querySelector('.stock-buy[data-index="'+index+'"]')?.closest('.stock-item');
    target?.scrollIntoView({block:'nearest'});
    if (target) target.classList.add('found58');
  }
  function guide(tab, arch, confirm, round, lamp) {
    const run = view==='run' ? GAME.run : null;
    if (C.legacy && run) { BV.setPaused(true); openRules(0); return; }
    closeModal();
    G.GUIDE.open({
      run, tab, arch, confirm, round, lamp, visitStall,
      notify: (msg,changed,mode)=>{
        if(changed){
          if(mode==='fate'){ shopTab='draw'; pendingReveal=true; SFX.play('draw'); }
          else SFX.play('upgrade');
          render({keepScroll:true});
        }
        if(msg)toast(msg);
      },
      back: run && run.phase!=='result' && !BV.active ? ()=>{
        GAME.saveRun(); view='menu'; render();
      } : null,
    });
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
    h += '<div class="stage-head compact"><div class="eyebrow">开市立派 · 八人抢流派</div><div class="title">选择主修'+(C.legacy?'':'<button class="see53" data-action="open-guide" data-tab="skills">本局技能树 ›</button>')+'</div>'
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
      const total = GAME.activeCards(archId).reduce((s, x) => s + (C.poolCopies[x.rarity] || 0), 0);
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
        + '<div class="dc-pool">'+(C.legacy?'牌池 ' + total + '（首轮 ' + early + '）':'<b>UR</b> '+esc(GAME.finaleOf(archId).name))+'</div>'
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

    if (!C.legacy) {
      const choices = run.opened.filter(a=>a!==P.mainArch).map(a=>
        '<option value="'+a+'"'+(P.secondArch===a?' selected':'')+'>'+esc(archOf(a).name)+' · '+esc(GAME.finaleOf(a).name)+'</option>').join('');
      h += '<section class="second53"><label><b>'+esc(archOf(P.mainArch).name)+' × 副修</b><select id="start-second" aria-label="初始副修">'+choices+'</select></label>'+
        '<button data-action="open-guide" data-tab="build">合招预览 ›</button>'+
        '<p>'+esc(D.comboTrigger(P.mainArch))+' · '+esc(D.COMBO[P.secondArch].effect)+'</p></section>';
    }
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
    if (C.legacy) h += '<div class="draft-tip slim"><div class="dt-row"><b>你的主修：' + esc(archOf(P.mainArch).name) + '</b><span class="dt-style">克制 ' + esc(counterLine(P.mainArch).beats) + ' · 被克 ' + esc(counterLine(P.mainArch).weak) + '</span></div>'
      + '<div class="dt-quip">' + (rivals.length ? '同行：' + rivals.map((p) => esc(p.name)).join('、') + '——牌池会互相卡，注意抢关键牌或抓克制。' : '这个流派只有你认领，牌池宽松，可以放心凑羁绊。') + '</div></div>';

    h += '<div class="menu-cta"><button class="btn primary big" data-action="finish-draft">进入第 1 轮 · 逛夜市 →</button>'
      + '<div class="footnote only-tall">第 1 轮没有试炼：先抽卡、买摊货，再去擂台打第一场 1v1。</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 宝物 ---------------- */
  function dropBarHtml(drops) {
    if (!drops) return '';
    const receipt = GAME.run.lastPve;
    if(receipt?.score) {
      const s=receipt.score;
      const lines = drops.cards.map(c=>'<span class="db-chip card" style="--ac:'+archOf(c.arch).color+'">'+c.grade+' <b>'+esc(c.name)+'</b> '+c.star+'★</span>');
      if(drops.chest)lines.push('<span>额外箱 · '+(drops.chest==='card'?'技能 ×1':'+2 金')+'</span>');
      if(drops.fallback)lines.push('<span>缺货折现 '+(drops.fallback*2)+' 金</span>');
      return '<button class="drop-bar reward53" data-action="open-guide" data-tab="trials">'+
        '<b>怪物余血 '+esc(GAME.hpLabel(s))+' · '+G.TRIALS.labels[s.stage]+'</b>'+
        '<strong>共 +'+(receipt.gold+drops.gold)+' 金 · '+drops.cards.length+' 张 ›</strong>'+
        (lines.length?'<div>'+lines.join('')+'</div>':'')+'</button>';
    }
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
      + '<div class="stage-title-row"><div><div class="title">挑一件宝物</div><p class="lead only-tall">清场奖励 · 选择一件带上擂台。</p></div>'
      + '<span class="gold-badge"><span class="coin"></span>' + P.gold + '</span></div></div>';
    h += '<div class="treasure-gain"><span class="gold-gain">'+(lp.score?'清场保底':'试炼胜利')+' +' + (lp.gold || 0) + ' 金币</span>'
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
  // 预告优先提示缺少的触发来源、实际封顶和本次可达的里程碑，预览不占库存。
  function offerHint(c,old) {
    if(C.legacy||old>=D.MAX_STAR)return '';
    const p=GAME.run.players[0], next=old+1;
    const ld={...GAME.loadoutForPlayer(),cards:{...p.cards,[c.id]:next}};
    const stats=E.computeStats(ld);
    const fx=c.fx(next);
    const changes=[];
    if(fx.summonDmgPct&&!stats.hasSummon)changes.push('先补召唤来源');
    if(fx.shatterPct&&!stats.freezeChance&&p.heroId!=='chatgpt')changes.push('需要冻结来源');
    if(fx.shieldDamagePct && !(stats.startShieldPct||stats.shieldOnUltPct||stats.mealShield||stats.shieldOnAttackTriggers.length||stats.dodgeShieldPct||stats.critShieldTriggers.length||stats.overhealShieldPct))
      changes.push('需要护盾来源');
    const limits={dodgePct:['闪避',.27],critRate:['暴击',.85],armorPct:['减伤',.65],freezeChance:['冻结',.52]};
    for(const [k,[label,cap]] of Object.entries(limits)){
      if(!fx[k]||stats[k]<cap)continue;
      const delta=Math.max(0,stats[k]-E.computeStats(p)[k]);
      if(delta+1e-8<fx[k]-(old?c.fx(old)[k]||0:0))
        changes.push(label+(delta?'实际 +'+Number((100*delta).toFixed(2))+'%':'已达上限'));
    }
    const combo=GAME.comboOf(p);
    if(!combo?.ready && E.comboFor(ld,p.mainArch,p.secondArch,GAME.run.round)?.ready)changes.push('合招就绪');
    if(c.arch!=='neutral'){
      const count=E.archCounts(ld)[c.arch];
      const step=D.SYNERGIES[c.arch].steps.find(s=>s.need===count);
      if(!old&&step)changes.push('激活「'+step.name+'」');
      if(E.overflowFor(ld,c.arch).maxed&&!E.overflowFor(p,c.arch).maxed)changes.push('满阶觉醒');
      if(!changes.length && !old && p.archPrefs.includes(c.arch)){
        const role=p.mainArch===c.arch?'主修':'副修';
        changes.push(GAME.fatePending()?role+'新技能':role+'第 '+count+' 种');
      }
    }
    return changes.length?'<span class="nudge53">'+esc(changes.join(' · '))+'</span>':'';
  }

  function skillSeal(c) {
    const art = D.COMBO[c.arch]?.art || 'star';
    return '<span class="skill-seal">'+
      '<img alt="" src="assets/effects/'+art+'/'+art+'_3.webp">'+esc(c.archName)+'</span>';
  }
  function drawLanterns(run) {
    const left = C.maxDraws - run.drawsUsed;
    return '<span class="draw-lights"><span aria-hidden="true">'+
      Array.from({length:C.maxDraws},(_,i)=>'<i class="'+(i<left?'lit':'')+'"></i>').join('')+
      '</span>剩 '+left+' 抽</span>';
  }
  function drawSpend(budget) {
    const {balance,interest,loss,attackLoss} = budget;
    const message = loss ? '下轮利息 +'+(interest+loss)+' → +'+interest : interest===null ? '' : '下轮利息 +'+interest;
    return '余 '+balance+' 金'+(message?' · '+message:'')+(attackLoss?' · 攻击 −'+attackLoss:'');
  }
  function renderDrawOffer(run,p) {
    const budget = GAME.drawBudget();
    const active = chainDraw && !budget.stop;
    const price = budget.cost ? budget.cost+' 金' : '免费';
    const next = run.drawsUsed===C.maxDraws ? '本轮最后一抽' :
      '下一抽 '+price+' · '+(budget.stop || drawSpend(budget));
    const control = budget.stop
      ? '<div class="chain-draw stopped" role="status"><span><b>选完返回夜市</b><small>'+esc(next)+'</small></span></div>'
      : '<button class="chain-draw" data-action="chain-draw" role="switch" aria-checked="'+active+'">'+
        '<span><b>选完接着抽</b><small>'+esc(next)+'</small></span><i aria-hidden="true"></i></button>';
    const cards = run.drawOffer.map(id=>{
      const c = D.CARD_BY_ID[id], old = p.cards[id] || 0;
      const role = c.arch===p.mainArch ? '主修' : c.arch===p.secondArch ? '副修' : '';
      const level = old ? old+'★ → '+(old+1)+'★' : '新技能 · 1★';
      return '<button class="offer-card'+(pendingReveal?' flip':'')+'" data-action="pick-offer" data-id="'+id+'" style="--rc:'+skillColor(c)+'">'+
        '<span class="oc-inner"><span class="oc-face">'+skillSeal(c)+
        '<span class="skill-copy"><span class="offer-head"><b class="offer-name">'+esc(c.name)+'</b>'+
        '<span class="badge rar">'+c.grade+'</span>'+(role?'<em>'+role+'</em>':'')+'</span>'+
        '<span class="offer-desc">'+esc(c.desc(old+1))+'</span>'+
        '<span class="skill-gain"><b>'+level+'</b>'+offerHint(c,old)+'</span></span>'+
        '</span><span class="oc-back" aria-hidden="true"><span class="oc-back-in">技</span></span></span></button>';
    });
    return '<div class="screen-pad fit shop-screen picking59">'+
      '<div class="draw-head"><h2>选技能 · '+run.drawOffer.length+' 选 1</h2>'+drawLanterns(run)+'</div>'+
      '<div class="pick-path"><span>主修 <b>'+esc(archOf(p.mainArch).name)+'</b>　副修 <b>'+esc(archOf(p.secondArch).name)+'</b></span>'+
      '<button data-action="open-guide" data-tab="skills">技能树 ›</button></div>'+
      (chainReceipt?'<div class="chain-receipt" role="status">'+esc(chainReceipt)+'</div>':'')+
      '<div class="shop-body" data-tab="draw"><div class="offer-list">'+cards.join('')+'</div></div>'+
      '<div class="shop-cta">'+control+'</div></div>';
  }
  function offerCardHtml(id, oldStar, action, extra, flip) {
    const c = D.CARD_BY_ID[id];
    if (!c) return '';
    const next = Math.min(D.MAX_STAR, (oldStar || 0) + 1);
    const up = oldStar > 0;
    const a = archOf(c.arch);
    return '<button class="offer-card' + (flip ? ' flip' : '') + '" data-action="' + action + '" data-id="' + id + '"' + (extra || '') + ' style="--rc:' + skillColor(c) + '">'
      + '<span class="oc-inner"><span class="oc-face">'
      + '<span class="offer-head"><span class="offer-name">' + esc(c.name) + '</span>'
      + '<span class="badge rar">' + skillGrade(c) + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + archIcon(c.arch) + esc(a.name) + '</span></span>'
      + '<span class="offer-desc">' + esc(c.desc(next)) + '</span>'
      + (up ? '<div class="offer-upgrade">已有 ' + oldStar + '★ → ' + next + '★' + (next >= D.MAX_STAR ? (c.arch==='neutral'?'（满星）':'（满阶后可升档）') : '') + '</div>' : '<div class="offer-upgrade">'+(C.legacy?'新技能':c.tags.join(' · '))+' · 1★</div>')
      + offerHint(c,oldStar||0)
      + (action==='toggle-fate' ? '<span class="fate-check58" aria-hidden="true"></span>' :
        '<span class="offer-actions"><span class="offer-owned">' + (up ? '当前 ' + starsHtml(oldStar) : '未拥有') + '</span><span class="offer-take">收下 →</span></span>')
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
    const rivalCount = GAME.rivalsOf(archId).length + GAME.secondRivals(archId).length;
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
      + '<div class="flow-meta">' + (P.mainArch === archId ? '<span class="fm-main">主修</span>' : P.secondArch===archId?'<span class="fm-sub">副修</span>':'') + tail + '<span>同行 ' + rivalCount + '</span><span>牌池余 ' + poolLeft + '/' + poolCap + '</span></div>'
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
      return '<div class="stock-item sold" style="--rc:' + skillColor(c) + '"><div class="si-main"><div class="si-head"><span class="si-name">' + esc(c.name) + '</span>'
        + '<span class="badge rar">' + skillGrade(c) + '</span>' + archBadge(c.arch) + '</div>'
        + '<div class="si-desc">已售出 · 下一轮随机上新</div></div><span class="stock-sold">已售出</span></div>';
    }
    return '<div class="stock-item" style="--rc:' + skillColor(c) + '"><div class="si-main">'
      + '<div class="si-head"><span class="si-name">' + esc(c.name) + '</span><span class="badge rar">' + skillGrade(c) + '</span>' + archBadge(c.arch) + '</div>'
      + '<div class="si-desc">' + esc(c.desc(Math.max(old,next))) + '</div>'
      + offerHint(c,old)
      + '<div class="si-sub">' + (old >= D.MAX_STAR?'持有 '+old+'★':old > 0 ? '已有 ' + starsHtml(old) + ' → ' + next + '★' : (C.legacy?'新技能':c.tags.join(' · '))+' · 1★') + (discounted ? ' <span class="si-discount">主修 -1</span>' : '') + (locked ? ' <span class="si-lock">🔒 已锁货</span>' : '') + (chk.ok ? '' : ' <span class="si-why">' + esc(chk.why) + '</span>') + '</div>'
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
        h += '<span class="owned-row"><button class="owned-pill" data-action="open-card" data-id="' + id + '" style="--rc:' + skillColor(c) + '">' + esc(c.name) + ' <span class="stars">' + starsHtml(star) + '</span></button>'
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

  function shopTools(run, p) {
    const pair=GAME.comboOf(p);
    const wish=run.round>=10 && !p.wished;
    const trial=C.pveRounds.find(r=>r>run.round);
    const canWish=wish&&(GAME.fateCheck().ok||[p.mainArch,p.secondArch].some(a=>GAME.wishCheck(a).ok));
    return '<div class="shopTools53">'+
      '<button data-action="open-guide" data-tab="skills">技能树</button>'+
      '<button class="'+(pair?.ready||canWish?'ready53':'')+'" data-action="open-guide" data-tab="build">'+
        (pair?.ready?'✦ 合招就绪':'合招 '+(pair?.m||0)+'/4 · '+(pair?.s||0)+'/3')+(wish?' / 星灯':'')+'</button>'+
      '<button data-action="open-guide" data-tab="trials" data-round="'+(trial||'')+'">'+(trial?'试炼 '+trial:'怪物图鉴')+'</button></div>';
  }

  function ratesHtml(p, pool) {
    const odds = GAME.drawOdds(p);
    const count = GAME.run.restock?.count || 0;
    const returned = new Map();
    for(const id of GAME.run.restock?.highIds||[])returned.set(id,(returned.get(id)||0)+1);
    const names = [...returned].map(([id,n])=>{
      const c=D.CARD_BY_ID[id];
      return esc(c.name)+(n>1?' ×'+n:'');
    });
    const inventory = '<div class="pool-line">共享库存 '+pool.left+' / '+pool.cap+
      (count ? '　·　<b>本轮回流 '+count+' 份</b>' : '')+
      (names.length?'<span class="restock58">SSR 回流　'+names.join('、')+'</span>':'');
    if (GAME.run.drawsUsed===C.maxDraws || !Object.values(odds).some(x => x > 0)) return inventory + '</div>';
    return inventory + (names.length?'':count ? '<br>' : '　·　') + '首张概率</div>'+
      '<div class="odds-track" aria-hidden="true">'+D.GRADES.filter(g=>odds[g]).map(g=>
        '<i style="flex:'+odds[g]+';background:'+D.GRADE_COLORS[g]+'"></i>').join('')+'</div>'+
      '<div class="rates53">'+D.GRADES.map(g=>'<span style="--t:'+D.GRADE_COLORS[g]+'"'+(odds[g]?'':' class="unavailable"')+'>'+g+'<b>'+Number(odds[g].toFixed(1))+'%</b></span>').join('')+'</div>';
  }

  function missingMainHtml(run,p) {
    const missing=GAME.activeCards(p.mainArch).filter(c=>!p.cards[c.id]);
    if(missing.length!==1)return '';
    const c=missing[0], stall=GAME.onStall(c.id), ov=E.overflowFor(p,p.mainArch);
    const left=GAME.poolLeft(c.id);
    const stock=c.unlock>run.round?'第 '+c.unlock+' 轮开放':stall?
      (left?'池中 '+left+' 份 · ':'最后一份 · ')+'摊位 '+stall.price+' 金 ›':left?'池中 '+left+' 份':'共享池暂无余量';
    const dest=stall?'data-action="visit-stall" data-id="'+c.id+'"':
      'data-action="open-guide" data-tab="skills" data-arch="'+p.mainArch+'"';
    return '<button class="missing58" '+dest+'><strong>主修 7/8　缺 '+c.grade+'「'+esc(c.name)+'」</strong>'+
      '<span>'+stock+'　'+(ov.threeStars>=ov.starNeed?'三星已达标':'3★ '+ov.threeStars+'/'+ov.starNeed)+'</span></button>';
  }

  function lampEntry(run,p) {
    if(p.wished||run.round<GAME.LAMP.start)return '';
    const check=GAME.fateCheck();
    const open=run.round<=GAME.LAMP.fateEnd;
    const desc=!open?'选择主修或副修未学的 UR':check.available<GAME.LAMP.offer?
      '只剩 '+check.available+' 种可抽高阶，三选二暂不可用':'SSR / UR 三选二 · 可抽 '+check.available+' 种';
    return '<button class="lamp-entry58" data-action="open-guide" data-tab="build" data-lamp="1">'+
      '<i aria-hidden="true">✦</i><span><strong>'+(open?'命运祈愿 · 定向许愿':'定向许愿')+'</strong>'+
      '<small>'+desc+'</small></span><b>6 金 ›</b></button>';
  }

  function fateButtonLabel(n) {
    return n===GAME.LAMP.take?'确认收下两张':'请选择两张　'+n+' / '+GAME.LAMP.take;
  }
  function fatePreview(run,p) {
    const ids=run.fateSelection;
    const next={...GAME.loadoutOf(p),cards:{...p.cards}};
    const slots=Array.from({length:GAME.LAMP.take},(_,i)=>{
      const id=ids[i];
      if(!id)return '<span>待选择</span>';
      const level=(p.cards[id]||0)+1;
      next.cards[id]=level;
      return '<span class="filled58">'+esc(D.CARD_BY_ID[id].name)+' <b>'+level+'★</b></span>';
    });
    const gains=[];
    const before=E.archCounts(p), after=E.archCounts(next);
    for(const arch of new Set(ids.map(id=>D.CARD_BY_ID[id].arch))){
      if(arch==='neutral')continue;
      if(E.overflowFor(next,arch).maxed&&!E.overflowFor(p,arch).maxed)gains.push(archOf(arch).name+'满阶');
      else if(GAME.tierFor(arch,after[arch])>GAME.tierFor(arch,before[arch]||0))
        gains.push(archOf(arch).name+'羁绊提升');
    }
    if(!GAME.comboOf(p)?.ready&&E.comboFor(next,p.mainArch,p.secondArch,run.round)?.ready)gains.push('合招就绪');
    const rest=run.drawOffer.find(id=>!ids.includes(id));
    const hint=gains.length?'收下后 · '+gains.join('、'):ids.length===GAME.LAMP.take?
      '「'+D.CARD_BY_ID[rest].name+'」将退回共享池':'选中后可预览升星与羁绊';
    return '<div>'+slots.join('<i>✦</i>')+'</div><small>'+esc(hint)+'</small>';
  }
  function renderFate(run,p) {
    const n=run.fateSelection.length;
    return '<div class="screen-pad fit shop-screen fate58">'+
      '<div class="fate-title58"><small>✦　星灯已点亮　✦</small><h2>命运祈愿</h2>'+
      '<p>三选二 · 再点可取消，未选技能退回共享池</p></div>'+
      '<div class="shop-body" data-tab="draw"><div class="offer-list">'+
      run.drawOffer.map(id=>offerCardHtml(id,p.cards[id]||0,'toggle-fate',
        ' aria-pressed="'+run.fateSelection.includes(id)+'"',pendingReveal)).join('')+
      '</div></div><div class="shop-cta"><div class="fate-preview58" aria-live="polite">'+fatePreview(run,p)+'</div>'+
      '<button class="btn gold big" data-action="claim-fate" aria-live="polite" '+
      (n===GAME.LAMP.take?'':'disabled')+'>'+fateButtonLabel(n)+'</button></div></div>';
  }
  function renderShop() {
    const run = GAME.run, P = run.players[0];
    if (GAME.fatePending()) return renderFate(run,P);
    if (run.drawOffer && !C.legacy) return renderDrawOffer(run,P);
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
    h+='<div class="stage-head compact shop-head"><div class="shop-meta"><span>主修 <b>'+esc(archOf(P.mainArch).name)+'</b> · 副修 <b>'+esc(archOf(P.secondArch).name)+'</b></span>'+
      (incTotal?'<span class="shop-inc">开市 +'+incTotal+'</span>':'')+
      '<span>'+(run.round===C.maxRounds?'决赛轮':'下轮利息 <b>+'+interest+'</b> / '+cap)+'</span></div></div>';
    if (run.notice && !run.lastPve?.score && (C.legacy || !GAME.isPveRound(run.round+1) || run.round===5)) h += '<div class="notice slim ' + (run.notice.type || '') + '">' + esc(run.notice.text) + '</div>';
    if (run.lastPve && run.lastPve.drops) h += dropBarHtml(run.lastPve.drops);

    if (!C.legacy) h += shopTools(run,P);


    h += '<div class="shop-tabs" role="tablist">';
    tabs.forEach((t) => {
      h += '<button class="shop-tab' + (shopTab === t.id ? ' active' : '') + (t.hot ? ' hot' : '') + '" data-action="shop-tab" data-tab="' + t.id + '" role="tab" aria-selected="' + (shopTab === t.id) + '">'
        + '<span class="st-name">' + t.name + '</span><span class="st-badge">' + t.badge + '</span></button>';
    });
    h += '</div>';

    h += '<div class="shop-body" data-tab="'+shopTab+'">';
    if (shopTab === 'draw') {
      if (run.drawOffer) {
        h += '<div class="offer-wrap"><div class="draw-head"><span class="draw-title">'+run.drawOffer.length+' 选 1 · 选择一张技能</span><span class="draw-count">已抽 ' + (run.drawsUsed || 0) + '/' + C.maxDraws + '</span></div>'
          + '<div class="draw-sub only-tall">同名牌升至 3★，流派满阶后可升至 5★。</div><div class="offer-list">';
        run.drawOffer.forEach((id) => {
          const old = P.cards[id] || 0;
          h += offerCardHtml(id, old, 'pick-offer', '', pendingReveal);
        });
        h += '</div></div>';
      } else {
        const budget = !C.legacy && chk.ok ? GAME.drawBudget() : null;
        const count = budget ? budget.available : C.pickCount + (meta.extraOffer || 0);
        h += '<div class="draw-panel">'
          + '<div class="draw-head"><span class="draw-title">抽技能牌</span>'+drawLanterns(run)+'</div>'
          + (run.drawsUsed===0?'<div class="draw-sub">同名合至 3★，流派满阶后可升 5★</div>':'')
          + (C.legacy?'<div class="pool-line">牌池剩余 '+poolSum.left+' / '+poolSum.cap+' 份</div>':missingMainHtml(run,P)+ratesHtml(P,poolSum));
        if ((run.drawsUsed || 0) >= C.maxDraws) {
          h += '<div class="draw-done">本轮 ' + C.maxDraws + ' 次抽卡已用完，去摊位看看或直接上擂台。</div>';
        } else {
          h += '<button class="btn gold big draw-btn" data-action="draw"' + (chk.ok ? '' : ' disabled') + '>' +
            (chk.ok ? '<b>翻 '+count+' 选 1</b><span>'+(chk.cost?'<i class="coin"></i> '+chk.cost+' 金':'免费')+'</span>' : esc(chk.why || '当前不能抽卡')) + '</button>';
          if (budget) h += '<div class="draw-spend'+(budget.loss||budget.attackLoss?' caution':'')+'">抽后'+drawSpend(budget)+'</div>';
          if (chk.noCards) {
            const promo = Object.keys(P.cards).find(id => P.cards[id] >= D.MAX_STAR && GAME.canPromoteCard(id).ok);
            if (shop?.items.some((_,i) => GAME.canBuyShopItem(i).ok)) {
              h += '<button class="stock-link54" data-action="shop-tab" data-tab="stock">摊位还有可买的牌 ›</button>';
            } else if (promo) {
              const arch = D.CARD_BY_ID[promo].arch;
              h += '<button class="stock-link54" data-action="open-flow" data-arch="'+arch+'">还有材料，去升档「'+esc(archOf(arch).name)+'」 ›</button>';
            }
          }
        }
        h += '</div>';
        if (!C.legacy) {
          const next=C.pveRounds.find(r=>r>run.round);
          const pair=GAME.comboOf(P);
          const ur=GAME.finaleOf(P.mainArch);
          const progress = (name,n,need)=>name+(n>=need?'已达标':'还差 '+(need-n)+' 种');
          const combo=pair.ready?D.comboTrigger(P.mainArch)+' · '+D.COMBO[P.secondArch].effect:
            (run.round<D.COMBO.round?'第 '+D.COMBO.round+' 轮开启 · ':'')+
            progress('主修',pair.m,D.COMBO.mainNeed)+'，'+progress('副修',pair.s,D.COMBO.secondNeed);
          h+=lampEntry(run,P);
          h+='<button class="tip53 path-tip" data-action="open-guide" data-tab="build">'+
            '<img src="'+avatar(P.heroId)+'" alt=""><span><b>'+esc(archOf(P.mainArch).name)+' × '+esc(archOf(P.secondArch).name)+'　合招 ›</b>'+esc(combo)+'</span></button>';
          if(next===run.round+1) h+='<button class="tip53" data-action="open-guide" data-tab="trials" data-round="'+next+'"><b>下轮试炼 ›</b><span>'+esc(GAME.trialHint(next))+'</span></button>';
          else {
            const stall=GAME.onStall(ur.id);
            const go=stall && !P.cards[ur.id]?'data-action="visit-stall" data-id="'+ur.id+'"':'data-action="open-guide" data-tab="skills"';
            const state=P.cards[ur.id]?'持有 '+P.cards[ur.id]+'★':run.round<10?'第 10 轮开放':
              stall?'摊位有货 · '+stall.price+' 金':'池中 '+GAME.poolLeft(ur.id)+' 份';
            h+='<button class="tip53" '+go+'><b>本局主修 UR · '+esc(ur.name)+' ›</b><span>'+state+'　'+esc(ur.desc(1))+'</span></button>';
          }
        }
      }
    } else if (shopTab === 'stock') {
      const lockChk = GAME.canLockShop();
      const lockedNow = !!(shop && shop.locked);
      h += '<div class="stock-panel"><div class="stock-head"><span class="stock-title">本轮摊货 <small>' + (shop ? shop.items.filter((x) => !x.sold).length : 0) + ' 件 · 主修便宜 1 金币</small></span>'
        + '<span class="stock-btns">' + (run.round < C.maxRounds || lockedNow ? '<button class="btn small' + (lockedNow ? ' gold' : '') + '" data-action="lock-shop"' + (lockChk.ok ? '' : ' disabled') + '>' + (lockedNow ? '🔒 已锁货 · 点此解锁' : '🔓 锁货到下一轮') + '</button>' : '')
        + '<button class="btn small" data-action="refresh-shop"' + (refreshChk.ok ? '' : ' disabled') + '>刷新 · ' + (refreshChk.cost || C.shopRefreshCost) + ' 金币</button></span></div>';
      if (shop && shop.items.length) {
        shop.items.forEach((it, i) => { h += stockItemHtml(it, i); });
        if (run.round < C.maxRounds) {
          const unsold=shop.items.filter(it=>!it.sold).length;
          h+='<div class="stock-note">'+(unsold?(lockedNow?'已锁货':'若锁货')+'，下轮仅保留未售的 '+unsold+' 件，空位不自动补货。':'摊货已售完，下轮自动上新。')+'</div>';
        }
      } else {
        h += '<div class="empty-hint">'+(refreshChk.ok ? '暂无摊货，可刷新补货。' : '暂无摊货。'+esc(refreshChk.why))+'</div>';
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

    const ctaHint = run.drawOffer ? '先在上面选一张抽到的技能牌。' : '进入擂台后，对手将依次选牌，随后配对。';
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
  function vsSideHtml(p, cls, loss) {
    const h = heroOf(p);
    const top = topArchsOf(p);
    return '<div class="vs-side ' + cls + '">'
      + '<div class="vs-portrait' + (p.isPlayer ? '' : ' ai') + '"><img src="' + portrait(p.heroId) + '" alt=""></div>'
      + '<div class="vs-name">' + esc(p.isPlayer ? '你 · ' + h.name : p.name) + '</div>'
      + '<div class="vs-sub">' + esc(h.nick) + ' · ' + esc(h.job) + '</div>'
      + '<div class="vs-hp">♥ ' + Math.max(0, p.hp) + '/' + p.maxHp + '</div>'
      + (loss == null ? '' : '<span class="vs-damage">落败 −' + loss + ' 生命</span>')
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
        const foeLoss = E.lossDamage(run.round, GAME.loadoutOf(opp));
        const same = dmg === foeLoss;
        h += '<div class="vs-card">' + vsSideHtml(P, 'me', same ? null : dmg)
          + '<div class="vs-mid"><span class="vs-tag">VS</span>'
          + (same ? '<span class="vs-damage">败者 −' + dmg + ' 生命</span>' : '') + '</div>'
          + vsSideHtml(opp, 'opp', same ? null : foeLoss) + '</div>';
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
      + '<div class="hint only-tall">' + (pair ? '自动战斗，可随时暂停、切换倍速或跳过。' : '结算后看看别人的胜负和最新排名。') + '</div></div>';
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
  function battleInfoHtml(phase,setup) {
    const snapshot = x=>({...x.loadout, mainArch:x.mainArch, isPlayer:x.player, name:x.ownerName});
    const run = GAME.run, P = setup ? snapshot(setup.left[0]) : run.players[0];
    if (phase === 'pve') {
      const wave = GAME.trialWave(run.round);
      return '<div class="battle-info">'
        + '<div class="bi-card">' + battleBuildSide(P) + '</div>'
        + '<div class="bi-card"><div class="bi-head"><span class="bi-title">开场阵容</span><span class="bi-name">共 ' + wave.length + ' 只</span></div>'
        + '<div class="bi-row">' + wave.slice(0, 3).map((m) => '<span class="bi-mob">' + esc(m.name) + ' <b>' + m.hp + '</b></span>').join('') + (wave.length > 3 ? '<span class="bi-mob">+' + (wave.length - 3) + '</span>' : '') + '</div></div>'
        + '<div class="bi-hints">' + (run.focusRound===run.round?'前 '+G.TRIALS.focusSeconds[run.round]+' 秒集火首领 · ':'') + wave.map((m) => esc(m.name) + '—' + esc(m.hint || '常规')).join(' · ') + '</div>'
        + '</div>';
    }
    const pair = GAME.playerPair();
    const opp = setup ? snapshot(setup.right[0]) : pair ? GAME.opponentOf(pair) : null;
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

  function renderBattle(setup,note) {
    const run = GAME.run, phase = setup?'pvp':run.phase, P = run.players[0];
    let title = '', sub = '';
    if (phase === 'pve') {
      const wave = GAME.trialWave(run.round);
      title = '第 ' + run.round + ' 轮 · 试炼';
      if(!C.legacy && run.round>3)title = '第 '+run.round+' 轮 · 首领战';
      sub = !C.legacy ? '怪物余血 100% · 清场可选宝物' : '小怪 ' + wave.length + ' 只：' + wave.map((m) => m.name).join('、') + ' · 击倒爆卡/金币/装备，胜利再选宝物';
    } else {
      const pair = GAME.playerPair();
      const opp = pair ? GAME.opponentOf(pair) : null;
      title = '第 ' + run.round + ' 轮 · 擂台 1v1';
      sub = '你（' + heroOf(P).name + '） vs ' + (opp ? opp.name : '对手') + (opp && opp.mainArch ? ' · 主修 ' + archOf(opp.mainArch).name : '');
    }
    if (setup) {
      title = '第 '+setup.round+' 轮 · 试演';
      sub = note+' · 不影响战绩';
    }
    const focus = phase==='pve' && run.focusRound===run.round && G.TRIALS.focusSeconds[run.round];
    const heading = focus ? '第 '+run.round+' 轮 · <span id="focus-timer">集火 '+focus+' 秒</span>' : esc(title);
    let h = '<div class="battle-screen fit">';
    h += '<div class="battle-top"><div class="battle-mode-row"><div class="battle-mode">' + heading + '</div>'
      + '<div class="battle-controls">'
      + '<button class="pause-btn" data-action="battle-pause" aria-label="暂停战斗" title="暂停战斗">'
      + '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h3v12H3zM10 2h3v12h-3z"/><path d="M4 2v12l10-6z"/></svg></button>'
      + [1, 2, 4].map((n) => '<button class="speed-btn' + (battleSpeed === n ? ' active' : '') + '" data-action="battle-speed" data-speed="' + n + '">' + n + '×</button>').join('')
      + '<button class="skip-btn" data-action="battle-skip">'+(setup?'返回':'跳过')+'</button></div></div>'
      + '<div class="battle-sub"'+(phase==='pve'&&!C.legacy?' id="trial-live"':'')+'>' + esc(sub) + '</div></div>';
    if(phase==='pve'&&!C.legacy)h+='<button class="ladder53" data-action="open-guide" data-tab="trials" aria-label="查看试炼奖励档位">'+
      G.TRIALS.rewards[run.round].tiers.map(([gold,cards],i)=>'<span class="'+(i===0?'hit':'')+'"><b>'+G.TRIALS.labels[i]+'</b>'+gold+'金'+(cards?' '+cards+'张':'')+'</span>').join('')+'</button>';
    h += '<div class="battle-stage"><canvas id="battle-canvas" class="battle-canvas" width="860" height="680"></canvas><div id="cast-banner" class="cast-banner"></div></div>';
    h += '<div id="battle-ticker" class="battle-ticker"><span class="tk-line">战斗开始！</span></div>';
    h += battleInfoHtml(phase,setup);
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
    { key: 'basic', name: '普攻', color: '#daa041' },
    { key: 'ult', name: '大招', color: '#d9594e' },
    { key: 'dot', name: '毒烧', color: '#439477' },
    { key: 'summon', name: '召唤', color: '#9467be' },
    { key: 'thorns', name: '反伤', color: '#537dc3' },
  ];
  function damageBarHtml(bd) {
    if (!bd) return '';
    const total = DMG_CATS.reduce((s, c) => s + Math.max(0, bd[c.key] || 0), 0);
    if (total <= 0) return '<div class="dmg-legend">未造成伤害</div>';
    const pct = E.reconcileBreakdown(bd, 100);
    const segs = DMG_CATS.filter((c) => (bd[c.key] || 0) > 0);
    let h = '<div class="dmg-bar-wrap"><div class="dmg-bar">';
    segs.forEach((c) => {
      h += '<span class="dmg-seg" style="flex:' + bd[c.key] + ';background:' + c.color + '" title="' + c.name + ' ' + bd[c.key] + '"></span>';
    });
    h += '</div><div class="dmg-legend">';
    segs.forEach((c) => {
      const p = pct[c.key] || '&lt;1';
      h += '<span class="dmg-lg"><i style="background:' + c.color + '"></i>' + c.name + ' <b>' + p + '%</b></span>';
    });
    h += '</div></div>';
    return h;
  }
  function reportSideHtml(p, stats) {
    if (!stats) return '';
    const cast = stats.firstUltAt === undefined ? '' :
      '<span>' + (stats.firstUltAt == null ? '未开大' : '首个大招 <b>' + stats.firstUltAt.toFixed(1) + 's</b>') + '</span>';
    let h = '<section class="side54 ' + (p.isPlayer ? 'me' : 'opp') + '"><div class="side-head54">'
      + '<strong>' + esc(pname(p)) + '</strong><span>伤害 <b>' + stats.damage + '</b></span>'
      + '<span>治疗 <b>' + stats.healing + '</b></span>' + cast + '</div>'
      + damageBarHtml(stats.breakdown);
    const c = stats.combo || stats.comboNeed;
    if (c && !C.legacy) {
      const label = esc(archOf(c.main).name) + ' × ' + esc(archOf(c.second).name);
      const message = stats.combo ? E.comboSummary(c) :
        '未凑齐 · 主修 ' + c.m + '/' + D.COMBO.mainNeed + '，副修 ' + c.s + '/' + D.COMBO.secondNeed;
      const detail = '<b>' + label + '</b>　' + esc(message);
      h += p.isPlayer ? '<button class="combo53" data-action="open-guide" data-tab="build">' + detail + ' ›</button>' :
        '<div class="other-combo54">' + detail + '</div>';
    }
    return h + '</section>';
  }
  const timeoutRule = '每个存活单位按（余血＋一半护盾）÷ 生命上限 × 100 计分，含召唤物。全队总分高者胜，同分抽签。';
  function timeoutPoints(scores) {
    if (!scores) return '—';
    const [me,foe] = scores;
    if (Math.abs(me-foe)<1e-6) return '同分抽签';
    const a=(me*100).toFixed(1), b=(foe*100).toFixed(1);
    return a!==b ? a+' / '+b : (me>foe?'我方微弱领先':'对手微弱领先');
  }
  // 试演复用战斗引擎和播放器。仅在当前战报保留选项，不进入正式结算流程。
  function rehearsalHtml(lr,pair,opp) {
    const {setup,choices} = GAME.rehearsalOptions();
    const me = setup.left[0], cards = me.loadout.cards;
    const ids = Object.keys(choices);
    if (!ids.includes(swapOut)) {
      // 默认尝试替换一张非主副修牌，优先保留已达成的合招。
      const spare = id=>![me.mainArch,me.secondArch].includes(D.CARD_BY_ID[id].arch);
      swapOut = ids.find(spare) || ids[0];
      swapIn = null;
    }
    const variant = swapIn && GAME.rehearsalSetup(swapOut,swapIn);
    const alt = variant && E.simulateBattle(variant);
    const seconds = t=>t==null?'未开大':t.toFixed(1)+' 秒';
    const comboTime = combo=>!combo?'未凑齐':combo.at==null?'未触发':seconds(combo.at);
    const hp = (v,max)=>v>0?Math.max(1,Math.round(100*v/max))+'%':'0%';
    const row = (label,original,changed)=>'<div><span>'+label+'</span><b>'+original+'</b><b>'+(alt?changed:'—')+'</b></div>';
    const outcome = (won,time)=>'<strong class="'+(won?'won':'lost')+'">'+(won?'胜':'负')+'</strong> '+seconds(time);
    const before = GAME.battleStatsFor(pair,0), rival = GAME.battleStatsFor(pair,opp.id);
    const title = alt ? (!lr.playerWon && alt.playerWon?'翻盘成功！':lr.playerWon && !alt.playerWon?'换牌后落败':alt.playerWon?'依然获胜':'试演未能翻盘') :
      (ids.length?'换一张技能，再战一次':'本场回放');
    const subtitle = alt ? D.CARD_BY_ID[swapOut].name+' → '+D.CARD_BY_ID[swapIn].name : '不扣金币，不改战绩';
    const {hp:life,maxHp:max,timeoutScores} = lr.replay;
    const showPoints = timeoutScores || alt?.timeoutScores;
    let h = '<div class="spar59"><div class="spar-head"><img src="'+avatar(me.heroId)+'" alt=""><span><b>'+title+'</b>'+
      '<small>'+esc(subtitle)+'</small></span><img src="'+avatar(opp.heroId)+'" alt=""></div>'+
      '<div class="spar-compare" aria-live="polite"><div><span>第 '+lr.round+' 轮</span><b>原对局</b><b>换牌后</b></div>'+
      row('胜负与用时',outcome(lr.playerWon,pair.result.duration),alt&&outcome(alt.playerWon,alt.duration))+
      row('英雄余血　我 / 敌',hp(life[0],max[0])+' / '+hp(life[1],max[1]),alt&&hp(alt.left.heroHp,alt.left.heroMaxHp)+' / '+hp(alt.right.heroHp,alt.right.heroMaxHp))+
      (showPoints?row('超时分　我 / 敌',timeoutPoints(timeoutScores),timeoutPoints(alt?.timeoutScores)):'')+
      row('我的首个大招',seconds(before.firstUltAt),seconds(alt?.left.firstUltAt))+
      row('对手首个大招',seconds(rival.firstUltAt),seconds(alt?.right.firstUltAt))+
      (setup.round>=D.COMBO.round?row('我的合招',comboTime(before.combo),comboTime(alt?.left.combo)):'')+
      '</div>'+(showPoints?'<p class="timeout-rule">'+timeoutRule+'</p>':'')+
      '<div class="spar-watch"><button data-action="watch-spar" data-kind="original">▶ 回看原局</button>'+
      '<button data-action="watch-spar" data-kind="swap"'+(alt?'':' disabled')+'>▶ 观看试演</button></div></div>';
    if (!ids.length) return h+'<div class="empty-hint">本轮没有可换的同品级技能，可以回看原局。</div>';
    const outgoing = D.CARD_BY_ID[swapOut], star = cards[swapOut];
    h+='<div class="spar-out"><label>换出<select id="swap-out">'+ids.map(id=>{
      const c=D.CARD_BY_ID[id];
      return '<option value="'+id+'"'+(id===swapOut?' selected':'')+'>'+c.grade+'　'+esc(c.name)+' '+cards[id]+'★ · '+esc(c.archName)+'</option>';
    }).join('')+'</select></label><p>'+esc(outgoing.desc(star))+'</p></div>'+
      '<div class="spar-label">点选替换 <span>同品级 · 保留 '+star+'★</span></div>';
    for (const id of choices[swapOut]) {
      const c=D.CARD_BY_ID[id];
      h+='<button class="spar-pick" data-action="spar-pick" data-id="'+id+'" aria-pressed="'+(id===swapIn)+'">'+
        skillSeal(c)+'<span><b>'+esc(c.name)+'</b>'+esc(c.desc(star))+'</span><i aria-hidden="true"></i></button>';
    }
    return h;
  }
  function watchRehearsal(kind) {
    const lr = GAME.run?.lastRound;
    if (GAME.run?.phase!=='summary' || !lr?.replay || !BV) return;
    const setup = kind==='original'?lr.replay.setup:GAME.rehearsalSetup(swapOut,swapIn);
    if (!setup) return;
    stopTournamentSim();
    const note = kind==='original' ? '回看原局' :
      D.CARD_BY_ID[swapOut].name+' → '+D.CARD_BY_ID[swapIn].name;
    const speed = battleSpeed;
    $screen.innerHTML = renderBattle(setup,note);
    const finish = ()=>{
      battleSpeed = speed;
      render();
    };
    if (BV.start({mode:'pvp',setup,onFinish:finish})) BV.setSpeed(battleSpeed);
    else finish();
  }
  function trialOrders(round) {
    const seconds = G.TRIALS.focusSeconds[round];
    if (C.legacy || !seconds) return '';
    const focus = GAME.run.focusRound===round;
    const hint = round===9 ? '首领半血后反击更频繁' : '提前触发计费，破盾可打断';
    return '<div class="orders59"><button data-action="open-guide" data-tab="trials" data-round="'+round+'">'+
      '<span data-foe="'+G.TRIALS.names[round][0]+'"></span>'+esc(G.TRIALS.names[round][1])+' ›</button>'+
      '<div role="group" aria-label="下轮试炼目标">'+
      '<button data-action="order" data-focus="0" aria-pressed="'+!focus+'">优先残血</button>'+
      '<button data-action="order" data-focus="1" aria-pressed="'+focus+'">集火 '+seconds+' 秒</button></div>'+
      '<small aria-live="polite">'+(focus?'集火首领 · '+hint:'先清低血量随从，减少承伤')+'</small></div>';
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
      sub = '击败 ' + (opp ? opp.name : '对手');
      quip = heroLine(hero, 'win');
    } else {
      cls = 'lose'; icon = '负'; title = '本轮落败';
      sub = '不敌 ' + (opp ? opp.name : '对手') + ' · 生命 -' + (lr.playerHpLoss || 0) + (P.alive ? '' : ' · 已淘汰');
      quip = heroLine(hero, 'lose');
    }
    if (!bye && pair?.result) sub += ' · 用时 ' + Number(pair.result.duration || 0).toFixed(1) + ' 秒';
    h += '<div class="result-banner ' + cls + '"><span class="rb-icon">' + icon + '</span><div class="rb-main"><div class="rb-title">' + title + '</div><div class="rb-sub">' + esc(sub) + '</div><div class="rb-quip">' + esc(hero.name) + '：“' + esc(quip) + '”</div></div></div>';

    const canReplay = !C.legacy && !bye && !!lr.replay?.setup && !!pair?.result;
    h += '<div class="seg-tabs '+(canReplay?'three':'two')+'">'
      + '<button class="seg-tab' + (summaryTab === 'report' ? ' active' : '') + '" data-action="summary-tab" data-tab="report">本轮战报</button>'
      + (canReplay?'<button class="seg-tab spar-tab'+(summaryTab==='spar'?' active':'')+'" data-action="summary-tab" data-tab="spar">换牌试演</button>':'')
      + '<button class="seg-tab' + (summaryTab === 'rank' ? ' active' : '') + '" data-action="summary-tab" data-tab="rank">排名 · <b>' + run.players.filter((x) => x.alive).length + '</b> 人</button>'
      + '</div>';

    h += '<div class="sum-body tab-body">';
    if (canReplay && summaryTab === 'spar') {
      h += rehearsalHtml(lr,pair,opp);
    } else if (summaryTab === 'report') {
      if (!bye && pair && pair.result) {
        if (lr.replay?.timeoutScores) h+='<div class="timeout-rule"><b>45 秒超时 · 我 / 敌　'+
          timeoutPoints(lr.replay.timeoutScores)+'</b>'+timeoutRule+'</div>';
        h += '<div class="duel54">' + reportSideHtml(P, GAME.battleStatsFor(pair, P.id))
          + reportSideHtml(opp, GAME.battleStatsFor(pair, opp.id)) + '</div>';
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
      h += trialOrders(nxt)+'<button class="btn primary big" data-action="advance-round">进入第 ' + nxt + ' 轮'+(isPve?'试炼':'')+' →</button>'
        + '<div class="btn-sub only-tall">下轮开始利息 +' + GAME.nextInterest() + '（每留 10 金币 +1，上限 '+(C.interestCap+GAME.currentMeta().interestCap)+'）· ' + (isPve ? (C.legacy?'下轮先打小怪，胜利再选宝物。':'下轮试炼按怪物余血发奖，清场可选宝物。') : '下轮逛夜市，再上擂台。') + '</div>';
    }
    h += '</div></div>';
    return h;
  }

  /* ---------------- 最终结算 ---------------- */
  function trialHistory(log) {
    const rounds=C.pveRounds.filter(r=>log?.[r]?.score);
    if(!rounds.length)return '';
    const rows=rounds.map(r=>{
      const {score,drops,gold}=log[r];
      const id=G.TRIALS.names[r]?.[0]||'m429';
      const title=G.TRIALS.names[r]?.[1]||'报错三兄弟';
      const hp=score.clear?'已清场':'余血 '+esc(GAME.hpLabel(score));
      return '<button type="button" class="trialRow53" data-action="open-guide" data-tab="trials" data-round="'+r+'">'+
        '<span data-foe="'+id+'" aria-hidden="true"></span><span><small>第 '+r+' 轮</small><b>'+esc(title)+'</b></span>'+
        '<span><b class="'+(score.clear?'cleared':'partial')+'">'+hp+'</b><small>'+(gold+drops.gold)+' 金 · '+drops.cards.length+' 张技能</small></span><i aria-hidden="true">›</i></button>';
    });
    return '<section class="trialLog53"><h3>试炼战报 <small>点选轮次查看掉落</small></h3>'+rows.join('')+'</section>';
  }

  function renderResult() {
    const run = GAME.run, P = run.players[0], hero = heroOf(P), rank = P.rank || 1;
    const finished = !!run.tournamentFinished;
    const champ = finished && run.championId != null ? run.players[run.championId] : null;
    const leader = !finished && run.playerExitLeaderId != null ? run.players[run.playerExitLeaderId] : null;
    const st = run.stats;
    const exitRound = run.playerExitRound || (P.alive ? run.round : (P.eliminatedRound || run.round));
    const endRound = finished ? (run.tournamentEndRound || exitRound) : (run.simRound || exitRound);
    const cards = cardCount(P), stars = sumStars(P);
    const [pose,title] = finishPoses[rank] || ['loss','未进前四'];
    const endLine = rank === 1 ? heroLine(hero, 'champion') :
      rank <= 4 ? (finishLines[hero.id]?.[rank-2] || heroLine(hero, 'win')) : heroLine(hero, 'lose');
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
      h += '<div class="final-card"><div class="final-hero" data-pose="' + pose + '">'
        + '<div class="final-art"><img src="' + keyArt(P.heroId,pose) + '" alt="' + esc(hero.nick) + ' · ' + title + '"></div>'
        + '<div class="final-copy"><div class="final-rank-label">' + esc(hero.name) + (rank <= 4 ? ' · 胜利' : ' · 惜败') + '</div>'
        + '<div class="final-rank">' + rank + '<small>/ 8</small></div>'
        + '<div class="final-title">' + title + '</div>'
        + '<div class="final-quote">“' + esc(endLine) + '”</div></div></div>'
        + '<div class="final-sub"><span>' + champLine + '</span><span>' + roundLine + '</span></div>'
        + '<div class="final-stats">'
        + '<div class="fs-item"><div class="fs-label">参赛轮数</div><div class="fs-value">' + exitRound + '/' + (finished ? endRound : C.maxRounds) + '</div></div>'
        + '<div class="fs-item"><div class="fs-label">对战胜负</div><div class="fs-value">' + st.pvpWins + '胜 ' + st.pvpLosses + '负</div></div>'
        + '<div class="fs-item"><div class="fs-label">试炼胜负</div><div class="fs-value">' + st.pveWins + '胜 ' + st.pveLosses + '负</div></div>'
        + '<div class="fs-item"><div class="fs-label">总伤害</div><div class="fs-value">' + st.totalDamage + '</div></div>'
        + '<div class="fs-item"><div class="fs-label">技能 / 星数</div><div class="fs-value">' + cards + '张 · ' + stars + '★</div></div>'
        + '<div class="fs-item"><div class="fs-label">宝物 / 轮空</div><div class="fs-value">' + P.treasures.length + '件 · ' + st.byes + '次</div></div>'
        + '</div></div>';
      h += '<div class="final-note">主修 <b>' + esc(archOf(P.mainArch).name) + '</b>' + (P.secondArch ? ' · 副修 <b>' + esc(archOf(P.secondArch).name) + '</b>' : '') + ' · 收藏了 ' + P.treasures.length + ' 件宝物<br>'+(C.legacy?'小怪掉落':'试炼收入')+' · 技能 <b>' + (st.dropCards || 0) + '</b> 张 · 金币 <b>' + (st.dropGold || 0) + '</b> · '+(C.legacy?'装备':'选宝')+' <b>' + (st.dropTreasures || 0) + '</b> 件</div>';
      h+=trialHistory(run.trialLog);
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
  // 兼容旧局的规则文字要在读取存档赛制后生成。
  GAME.init();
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
    const mains=GAME.rivalsOf(archId), seconds=GAME.secondRivals(archId);
    const students=list=>list.map(p=>esc(p.isPlayer?'你':p.name)).join('、');
    const sgNow = D.SYNERGIES[archId];
    const ovfNow = E.overflowFor(GAME.loadoutForPlayer(), archId);
    let h = '<div class="card-modal-head">' + archIcon(archId) + '<span class="card-modal-name">' + esc(a.name) + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + (P.mainArch === archId ? '你的主修' : (P.secondArch === archId ? '你的副修' : '流派')) + '</span></div>';
    h += '<p class="muted" style="margin-top:4px">' + esc(a.desc) + '</p>';
    h += '<div class="meta-row"><span class="mini-chip">已拥有 <b>' + n + '</b> 张</span><span class="mini-chip">当前 <b>' + tier + ' 阶</b></span>'
      + '<span class="mini-chip">满阶进度 <b>' + ovfNow.count + '/' + ovfNow.need + ' · 3★ ' + ovfNow.threeStars + '/' + ovfNow.starNeed + (ovfNow.maxed ? ' · 溢出 ' + ovfNow.ov + '/' + ovfNow.cap : '') + '</b></span>'
      + '<span class="mini-chip">牌池余 <b>' + GAME.poolArchLeft(archId) + '/' + GAME.poolArchCap(archId) + '</b></span></div>';
    h += '<div class="meta-row"><span class="mini-chip">克制：<b>' + esc(c.beats) + '</b></span><span class="mini-chip">被克：<b>' + esc(c.weak) + '</b></span></div>';
    h+='<div class="card-modal-next peers53"><b>主修 '+mains.length+' 人</b>　'+students(mains)+
      '<br><b>副修 '+seconds.length+' 人</b>　'+students(seconds)+'</div>';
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
    h += '<div class="flow-modal-max' + (ovfNow.maxed ? ' on' : '') + '"><b>溢出（当前 ' + ovfNow.ov + '/' + ovfNow.cap + ' 层）' + (C.legacy?'每层':'首层') + '</b>　' + esc(sgNow.overflow.desc) + '<br><span class="fm-rule">'+(C.legacy?'':'第 2–5 层各提供首层的 60%，另强化升档技能自身。')+'每次升档多一层，最多 ' + ovfNow.cap + ' 层：点下方 3★ 牌「升档」，1 张牌池同系牌 + ' + ovfNow.upgradeCost + ' 金币，牌升一档、溢出 +1 层；未满阶无溢出。</span></div>';
    if (ovfNow.maxed) {
      h += '<div class="flow-modal-max on promo-box"><b>满阶升档（' + ovfNow.upgradeCost + ' 金 + 牌池同系牌 1 张，升一张多一层）</b>' + promoRowsHtml(archId, 'flow') + '</div>';
    }
    if (!C.legacy)h+='<button class="combo53" data-action="open-guide" data-tab="skills" data-arch="'+archId+'">查看逐星效果 · 本局终极「'+esc(GAME.finaleOf(archId).name)+'」 ›</button>';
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
      + '<span class="badge rar" style="--rc:' + skillColor(c) + '">' + skillGrade(c) + '</span>'
      + '<span class="badge arch" style="--ac:' + a.color + '">' + esc(a.name) + '</span></div>';
    h += '<div class="card-modal-stars">' + starsHtml(star) + ' <span class="muted small">' + (star > 0 ? star + '★' : '未拥有') + '</span></div>';
    const paused=star>D.MAX_STAR && !E.overflowFor(P,c.arch).maxed;
    h += '<div class="card-modal-desc">'+(C.legacy?'':c.tags.join(' · ')+'　')+esc(c.desc(paused?3:Math.max(1,star)))+'</div>';
    if (paused)h+='<div class="card-modal-next">尚未恢复满阶，暂按 3★ 生效。</div>';
    if (!C.legacy && c.arch!=='neutral' && star>=3 && star<5)h+='<div class="card-modal-next"><b>升至 '+(star+1)+'★　</b>'+esc(c.desc(star+1))+'</div>';
    if (star > 0 && star < D.MAX_STAR) h += '<div class="card-modal-next"><b>下一星（' + (star + 1) + '★）：</b>' + esc(c.desc(star + 1)) + '</div>';
    if (C.legacy && star > D.MAX_STAR) h += '<div class="card-modal-next"><b>升档牌（' + star + '★）：</b>技能效果等同 3★；每升一档给流派溢出 +1 层。</div>';
    if (c.arch !== 'neutral' && star > 0) {
      const ovfCard0 = E.overflowFor(GAME.loadoutForPlayer(), c.arch);
      h += '<div class="card-modal-next promo-box"><b>满阶升档（升一张多一层，最多 ' + ovfCard0.cap + ' 层）：</b>消耗 1 张同系牌（从共用牌池取，不进手牌、不占槽位）+ ' + ovfCard0.upgradeCost + ' 金币，这张牌升一档（3★→4★→5★），本系溢出 +1 层（当前 ' + (ovfCard0.maxed ? ovfCard0.ov + '/' + ovfCard0.cap : '未满阶（3★ ' + ovfCard0.threeStars + '/' + ovfCard0.starNeed + '）') + '）。'+(C.legacy?'4★/5★ 只加溢出层。':'4★/5★ 强化本卡效果，每次升档额外获得六成单层溢出。')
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
    const oldPanel=$screen.querySelector('.shop-body');
    const panelScroll=oldPanel?.dataset.tab===shopTab&&!pendingReveal ? oldPanel.scrollTop : 0;
    if (BV) BV.stop();
    stopTournamentSim();
    const run = GAME.run;
    let html = '';
    let battlePhase = null;
    const key = (view === 'run' && run) ? (run.phase + ':' + run.round) : 'menu';
    if (key !== screenKey) {
      clearTimeout(toastTimer); $toast.classList.remove('show');
      chainDraw = false;
      chainReceipt = '';
      swapOut = swapIn = null;
      screenKey = key;
      if (view === 'run') {
        if (!['pvp', 'pve'].includes((run || {}).phase)) shopTab = 'draw';
        if (run.phase==='draft' || run.phase==='result') shopCardArch=run.players[0].mainArch;
        pairTab = 'vs'; summaryTab = 'report'; resultTab = 'overview';
      }
    }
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
    $top.innerHTML = topbarHtml();
    $screen.dataset.phase = (view === 'run' && run) ? run.phase : 'menu';
    SFX.setScene($screen.dataset.phase, run);
    $screen.innerHTML = html;
    if (run?.phase==='result' || run?.phase==='summary') {
      $screen.querySelectorAll('[data-foe]').forEach(el=>G.TRIAL_ART.mount(el,el.dataset.foe,112));
    }
    $screen.scrollTop = keep ? prevScroll : 0;
    const panel=$screen.querySelector('.shop-body');
    if (panel && keep && panelScroll && shopTab!=='draw')panel.scrollTop=panelScroll;
    if (pendingReveal && run && run.phase === 'shop' && run.drawOffer) revealOffers();
    pendingReveal = false;
    uiBusy = false;
    if (view==='run' && GAME.storageBroken && !storageWarned) {
      storageWarned=true;
      toast('无法在本机保存，刷新或离开页面会丢失本局进度');
    }
    if (battlePhase) startBattle(battlePhase);
    if (view === 'run' && run && run.tournamentOver && !run.tournamentFinished) scheduleTournamentContinue();
  }

  /* ---------------- 反馈 ---------------- */
  function cardFeedback(res, verb, show = toast) {
    if (!res || !res.ok) return;
    if (res.maxedUp || (res.synergyUp && res.synergyUp.maxed)) {
      const ma = res.maxedUp ? res.maxedUp.arch : res.synergyUp.arch;
      SFX.play('upgrade');
      show('满阶觉醒：' + archOf(ma).name + ' · ' + D.SYNERGIES[ma].awaken.name + '！' + (res.maxedUp && res.maxedUp.ov > 0 ? ' 溢出 ' + res.maxedUp.ov + '/' + res.maxedUp.cap + ' 层' : ''));
    } else if (res.synergyUp) {
      SFX.play('upgrade');
      show('羁绊升级：' + archOf(res.synergyUp.arch).name + ' · ' + res.synergyUp.step.name + '！' + (res.overflowUp ? ' 溢出 +' + res.overflowUp.delta + ' 层' : ''));
    } else if (res.overflowUp) {
      SFX.play('upgrade');
      show('流派溢出：' + archOf(res.overflowUp.arch).name + ' 溢出 ' + res.overflowUp.ov + '/' + res.overflowUp.cap + ' 层（' + res.card.name + ' ' + res.star + '★）');
    } else if (res.upgraded) {
      SFX.play('upgrade');
      show((verb ? verb + ' ' : '') + '「' + res.card.name + '」升到 ' + res.star + '★' + (res.maxed ? ' 满星！' : ''));
    } else {
      SFX.play('pick');
      show((verb ? verb + ' ' : '') + '「' + res.card.name + '」');
    }
  }
  function editScreen(fn, delay) {
    uiBusy = true;
    setTimeout(function () { fn(); render({ keepScroll: true }); }, delay);
  }

  /* ---------------- 事件 ---------------- */
  $screen.addEventListener('change', e=>{
    if (e.target.id==='swap-out') {
      swapOut = e.target.value;
      swapIn = null;
      SFX.play('select');
      render();
      document.getElementById('swap-out')?.focus({preventScroll:true});
    }
    if(e.target.id==='start-second' && GAME.pickStartingSecond(e.target.value)){
      SFX.play('select');render();document.getElementById('start-second')?.focus({preventScroll:true});
    }
  });
  $top.addEventListener('click', onActionClick);
  $screen.addEventListener('click', onActionClick);
  $modal.addEventListener('click', onActionClick);

  function onActionClick(e) {
    const el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    const action = el.dataset.action;
    if(action.endsWith('-tab') || action==='draw')$toast.classList.remove('show');
    if (action === 'mask-close') { if(e.target===el)closeModal(); return; }
    if (action === 'rules-page') { SFX.play('click'); setRulesPage(Number(el.dataset.page) || 0); return; }
    if (action === 'toggle-sound') { toggleSound(); return; }
    if (uiBusy && action !== 'battle-speed' && action !== 'battle-skip' && action !== 'battle-pause') return;
    const run = GAME.run;

    switch (action) {
      case 'play-opening': showOpening(); break;
      case 'select-hero': {
        if (selectedHero === el.dataset.hero) { SFX.play('click'); openHeroModal(selectedHero); break; }
        selectedHero = el.dataset.hero;
        GAME.meta.lastHero = selectedHero; GAME.saveMeta();
        SFX.play('select');
        render({ keepScroll: true });
        pulse($screen.querySelector('.pick53[aria-pressed=true]'), 'just-selected', 260);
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
      case 'open-rules':
      case 'open-guide': SFX.play('click'); guide(el.dataset.tab || 'rules',el.dataset.arch,null,Number(el.dataset.round),!!el.dataset.lamp); break;
      case 'visit-stall': SFX.play('click'); visitStall(el.dataset.id); break;
      case 'close-modal': SFX.play('click'); closeModal(); break;
      case 'sound-settings': SFX.play('click'); openSoundSettings(); break;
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
        if (GAME.finishDraft()) { SFX.play('coin'); render(); }
        break;
      case 'shop-tab':
        if (run.drawOffer && el.dataset.tab!=='draw') { toast('请先收下一张技能'); break; }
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
      case 'spar-pick':
        swapIn = el.dataset.id;
        SFX.play('select');
        render();
        $screen.querySelector('.spar-pick[aria-pressed=true]')?.focus({preventScroll:true});
        break;
      case 'watch-spar':
        watchRehearsal(el.dataset.kind);
        break;
      case 'order':
        if (GAME.setBossFocus(el.dataset.focus==='1')) {
          const line = el.closest('.orders59');
          line.outerHTML = trialOrders(run.round+1);
          const foe = $screen.querySelector('.orders59 [data-foe]');
          G.TRIAL_ART.mount(foe,foe.dataset.foe,112);
          $screen.querySelector('.orders59 [aria-pressed=true]').focus({preventScroll:true});
          SFX.play('select');
        }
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
        chainDraw = false;
        chainReceipt = '';
        clearTimeout(toastTimer); $toast.classList.remove('show');
        SFX.play('draw');
        shopTab = 'draw'; pendingReveal = true;
        render({ keepScroll: true });
        break;
      }
      case 'toggle-fate': {
        const res=GAME.toggleFate(el.dataset.id);
        if(!res.ok){toast(res.why);break;}
        SFX.play('select');
        el.setAttribute('aria-pressed',String(run.fateSelection.includes(el.dataset.id)));
        $screen.querySelector('.fate-preview58').innerHTML=fatePreview(run,run.players[0]);
        const confirm=$screen.querySelector('[data-action="claim-fate"]');
        confirm.disabled=run.fateSelection.length!==GAME.LAMP.take;
        confirm.textContent=fateButtonLabel(run.fateSelection.length);
        break;
      }
      case 'claim-fate': {
        const res=GAME.claimFate();
        if(!res.ok){toast(res.why);break;}
        SFX.play('upgrade');
        render();
        toast('收下 '+res.picks.map(x=>x.card.name+' '+x.star+'★').join('、'));
        break;
      }
      case 'chain-draw': {
        if (!run?.drawOffer || GAME.drawBudget()?.stop) break;
        chainDraw = !chainDraw;
        el.setAttribute('aria-checked', String(chainDraw));
        SFX.play('click');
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
          const res = GAME.pickOffer(id,{chain:chainDraw});
          if (!res.ok) { toast(res.why || '这张牌不能选'); return; }
          if (res.next) {
            cardFeedback(res, '学会', msg=>{ chainReceipt = msg; });
            pendingReveal = true;
            SFX.play('draw');
          } else {
            cardFeedback(res, '学会');
            chainDraw = false;
            if (res.stopped) toast('收下「'+res.card.name+'」 · '+res.stopped+'，已停抽');
          }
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
        if (!C.legacy) {guide('build',el.dataset.arch,'main'); break;}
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
        if (GAME.startPvpBattle()) render();
        break;
      case 'resolve-bye':
        GAME.resolveRound(null, null);
        SFX.play('coin');
        render();
        break;
      case 'battle-pause': {
        if (!BV?.active) break;
        const paused = !BV.active.playerPaused;
        BV.setPaused(paused, true);
        el.closest('.battle-screen').classList.toggle('paused', paused);
        el.title = paused ? '继续战斗' : '暂停战斗';
        el.setAttribute('aria-label', el.title);
        SFX.play('click');
        break;
      }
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
        if (GAME.showResult()) {
          const rank = run.players[0].rank;
          SFX.play(rank === 1 ? 'champion' : rank <= 4 ? 'win' : 'lose');
          render();
        }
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
  selectedHero = (GAME.meta && GAME.meta.lastHero) || 'chatgpt';
  render();
  if (!GAME.meta.openingSeen) showOpening();
  else warnLegacyRun();
})(window);
