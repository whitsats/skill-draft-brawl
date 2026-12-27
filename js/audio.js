/* 选技大乱斗 · 夜市 / 擂台配乐、拟音与像素提示音 */
(function (G) {
  'use strict';
  // 试听母带的混音比例（38% / 80% × 1.23），已有音量设置优先。
  const defaults = { musicVolume: 47, sfxVolume: 98 };
  const crossfade = .48;
  const titles = {
    lantern: '千灯初上', market: '翻牌小调', river: '月下茶摊', arena: '擂台初阵',
    duel: '飞檐斗技', trials: '百怪巡街', finale: '一决高下', afterglow: '灯火未央',
  };
  // 演练页只读主游戏的声音偏好，不改存档。
  let practice = {};
  if (!G.GAME) {
    try {
      const saved = JSON.parse(G.localStorage.getItem('xjdl_meta_v1'));
      if (saved && typeof saved === 'object') practice = saved;
    } catch (_) {}
  }
  const meta = () => G.GAME ? G.GAME.meta : practice;
  function volume(key) {
    const v = meta()[key];
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : defaults[key];
  }
  function muted() {
    return !!meta().muted || (!volume('musicVolume') && !volume('sfxVolume'));
  }

  let ac = null, fx = null, samples = null;
  let unlocked = false, hidden = document.hidden, opening = false;
  // 片头自带完整混音。保留玩家的音量和场景，结束后从暂停处继续。
  const silent = () => hidden || opening || muted();
  const playing = new Set();
  function initEffects() {
    const AC = G.AudioContext || G.webkitAudioContext;
    if (!AC) return;
    try {
      try { ac = new AC({ sampleRate: 48000 }); }
      catch (_) { ac = new AC(); }
      fx = ac.createGain();
      fx.gain.value = volume('sfxVolume') / 100;
      fx.connect(ac.destination);
      if (G.XJ_FOLEY) {
        const bytes = Uint8Array.from(atob(G.XJ_FOLEY.mp3), c => c.charCodeAt(0));
        ac.decodeAudioData(bytes.buffer, data => { samples = data; }, () => {});
      }
    } catch (_) { /* 无法解码时仍可播放合成音与配乐 */ }
  }

  // 按需加载并保留每首曲子的进度。夜市每三轮换曲，普通擂台每两轮换曲。
  const tracks = {};
  let scene = 'lantern', fade = 0, request = 0;
  const current = () => Object.hasOwn(titles, meta().musicTrack) ? meta().musicTrack : scene;
  function theme(phase, run) {
    if (!run || phase === 'menu' || phase === 'draft' || phase === 'draftDone') return 'lantern';
    if (phase === 'result' || run.tournamentOver) return 'afterglow';
    if (phase === 'pve') return 'trials';
    if (phase === 'pvp') {
      if (run.round >= G.DATA.CONFIG.maxRounds || run.players.filter(p => p.alive).length <= 2) return 'finale';
      return Math.floor((run.round - 1) / 2) % 2 ? 'duel' : 'arena';
    }
    // 回合战报沿用下一轮夜市的曲子，避免点下一轮时反复切歌。
    const round = phase === 'summary' ? run.round + 1 : run.round;
    return Math.floor((round - 1) / 3) % 2 ? 'river' : 'market';
  }
  function setScene(phase, run) {
    const last = current();
    scene = theme(phase, run);
    if (last !== current()) mixMusic();
  }
  function trackFor(name) {
    if (!tracks[name]) {
      const player = new Audio('assets/audio/' + name + '.mp3?v=57');
      player.loop = true;
      let gain;
      // 本地文件接入 MediaElementSource 会被浏览器的跨域策略消音。
      if (ac?.createMediaElementSource && location.protocol !== 'file:') {
        gain = ac.createGain();
        ac.createMediaElementSource(player).connect(gain);
        gain.connect(ac.destination);
      }
      tracks[name] = { player, gain: gain?.gain };
      setLevel(tracks[name], 0);
    }
    return tracks[name];
  }
  function setLevel(track, value) {
    if (track.gain) {
      track.gain.cancelScheduledValues(0);
      track.gain.value = value;
    } else track.player.volume = value;
  }
  function transition(next, level) {
    cancelAnimationFrame(fade);
    const active = Object.values(tracks).filter(t => !t.player.paused);
    const start = performance.now(), clock = ac?.currentTime;
    const fades = active.map(track => {
      const from = track.gain?.value ?? track.player.volume;
      const to = track === next ? level : 0;
      // 等功率交叉淡化。途中再切歌时从此刻的音量接续。
      const at = p => Math.hypot(from * Math.cos(p * Math.PI / 2), to * Math.sin(p * Math.PI / 2));
      setLevel(track, from);
      if (track.gain) {
        // 交给音频时钟执行，战斗帧率波动不会打断渐变。
        track.gain.setValueAtTime(from, clock);
        for (let i = 1; i <= 32; i++) {
          track.gain.linearRampToValueAtTime(at(i / 32), clock + crossfade * i / 32);
        }
      }
      return { track, at, to };
    });
    function step(now) {
      const p = next.gain ? (ac.currentTime - clock) / crossfade : (now - start) / (crossfade * 1000);
      for (const { track, at, to } of fades) {
        if (p >= 1) {
          setLevel(track, to);
          if (!to) track.player.pause();
        } else if (!track.gain) track.player.volume = at(Math.max(0, p));
      }
      if (p < 1) fade = requestAnimationFrame(step);
    }
    fade = requestAnimationFrame(step);
  }
  async function mixMusic() {
    const id = ++request;
    const level = volume('musicVolume') / 100;
    if (!unlocked || silent() || !level) {
      cancelAnimationFrame(fade);
      for (const track of Object.values(tracks)) {
        setLevel(track, 0);
        track.player.pause();
      }
      return;
    }
    try {
      const next = trackFor(current());
      // 旧曲继续播放到新曲就绪。快速切换、静音或切后台会使之前的请求失效。
      if (next.player.paused || next.player.readyState < 3) await next.player.play();
      if (id !== request) return;
      if ((next.gain?.value ?? next.player.volume) > 0 &&
          Object.values(tracks).every(t => t === next || t.player.paused)) {
        cancelAnimationFrame(fade);
        setLevel(next, level);
      } else {
        transition(next, level);
      }
    } catch (_) { /* 音频不可用时照常对战 */ }
  }

  function unlock() {
    if (hidden || muted()) return;
    if (!unlocked) initEffects();
    if (ac && (ac.state === 'suspended' || ac.state === 'interrupted')) ac.resume().catch(() => {});
    const retry = !unlocked || tracks[current()]?.player.paused;
    unlocked = true;
    if (retry) mixMusic();
  }
  function sync() {
    const quiet = silent();
    if (quiet || !volume('sfxVolume')) {
      for (const source of playing) source.stop();
      playing.clear();
    }
    if (fx) fx.gain.value = quiet ? 0 : volume('sfxVolume') / 100;
    if (hidden && ac?.state === 'running') ac.suspend().catch(() => {});
    if (!quiet && unlocked && ac && ac.state !== 'running') ac.resume().catch(() => {});
    mixMusic();
  }
  function setOpening(active) {
    opening = active;
    sync();
  }
  function update(changes) {
    Object.assign(meta(), changes);
    G.GAME?.saveMeta();
    if (!unlocked) unlock();
    else sync();
  }
  function toggle() {
    const on = muted();
    if (on && !volume('musicVolume') && !volume('sfxVolume')) Object.assign(meta(), defaults);
    update({ muted: !on });
    if (on) play('click');
  }
  function setVolume(key, value) {
    if (!Object.hasOwn(defaults, key)) return;
    update({ [key]: value, muted: false });
  }
  function chooseTrack(id) {
    if (id === 'auto' || Object.hasOwn(titles, id)) update({ musicTrack: id });
  }
  function visibility(value) {
    hidden = value;
    sync();
  }
  // 首次真实点击或键盘操作才启动，浏览器中断音频后下次交互可以恢复。
  function interact(e) {
    if (!e.target.closest?.('[data-action="toggle-sound"]')) unlock();
  }
  document.addEventListener('click', interact, true);
  document.addEventListener('keydown', interact, true);
  document.addEventListener('visibilitychange', () => visibility(document.hidden));
  G.addEventListener('pagehide', () => visibility(true));
  G.addEventListener('pageshow', () => visibility(document.hidden));

  /* 让静音也能立即截断尚未响起的分解和弦、蓄力声和尾音。 */
  function start(source, time, duration, offset = 0) {
    playing.add(source);
    source.onended = () => playing.delete(source);
    if (source.buffer) source.start(time, offset, duration);
    else { source.start(time); source.stop(time + duration); }
  }
  function sample(name, level, rate = 1, delay = 0) {
    if (!samples) return false;
    const [offset, duration] = G.XJ_FOLEY.cues[name];
    const src = ac.createBufferSource(), gain = ac.createGain();
    src.buffer = samples;
    src.playbackRate.value = rate;
    gain.gain.value = level;
    src.connect(gain); gain.connect(fx);
    start(src, ac.currentTime + delay, duration, offset);
    return true;
  }
  function tone(freq, dur, type, vol, delay = 0, end) {
    const time = ac.currentTime + delay;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (end) osc.frequency.exponentialRampToValueAtTime(end, time + dur);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(vol, time + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, time + dur);
    osc.connect(gain); gain.connect(fx);
    start(osc, time, dur + .01);
  }
  function notes(pitches, step, length, level) {
    pitches.forEach((f, i) => {
      tone(f, length, 'triangle', level, i * step);
      tone(f * 2, length * .45, 'sine', level * .32, i * step);
    });
  }
  function play(name) {
    if (!fx || silent() || !volume('sfxVolume')) return;
    try {
      switch (name) {
        case 'click': tone(720, .085, 'triangle', .14, 0, 420); break;
        case 'select': notes([587, 880], .05, .17, .14); break;
        case 'coin':
          sample('coin', .52, 1.14);
          notes([1175, 1568], .068, .23, .09); break;
        case 'draw':
          sample('card', .76); sample('card', .46, 1.22, .09);
          tone(490, .21, 'triangle', .115, .04, 1175); break;
        case 'pick': notes([440, 587, 740], .065, .28, .14); break;
        case 'upgrade': notes([587, 740, 880, 1175], .07, .4, .15); break;
        case 'treasure':
          sample('bell', .44, 1.26);
          notes([294, 440, 587, 880, 1175], .075, .48, .14); break;
        case 'battle':
          sample('bell', .58, .67);
          tone(175, .42, 'sine', .32, 0, 55); break;
        case 'hit':
          sample('thud', .38, 1.24 + Math.random() * .36);
          tone(240, .13, 'triangle', .16, 0, 75); break;
        case 'crit':
          sample('thud', .65, .94); sample('bell', .23, 1.5);
          tone(300, .23, 'triangle', .25, 0, 57); break;
        case 'poison':
          tone(262, .11, 'sine', .09, 0, 630);
          tone(330, .08, 'sine', .07, .045, 820); break;
        case 'burn':
          sample('swish', .25, 1.8);
          tone(162, .12, 'triangle', .075, 0, 99); break;
        case 'combo':
          sample('swish', .46, 1.44);
          notes([440, 659, 988], .055, .26, .15); break;
        case 'ult':
          sample('power', .66, 1.22);
          tone(286, .44, 'triangle', .17, 0, 1080);
          tone(182, .39, 'sine', .26, .27, 52); break;
        case 'heal': notes([659, 988], .065, .29, .1); break;
        case 'shield':
          sample('bell', .17, .83);
          tone(392, .22, 'sine', .12, 0, 587); break;
        case 'freeze': sample('coin', .34, 1.6); notes([1568, 2093], .05, .29, .075); break;
        case 'dodge':
          if (!sample('swish', .45, 1.28)) tone(700, .12, 'sine', .09, 0, 1480);
          break;
        case 'death': sample('thud', .36, .78); tone(260, .39, 'triangle', .19, 0, 64); break;
        case 'summon': notes([587, 880, 1319], .06, .19, .095); break;
        case 'win': notes([440, 587, 740, 880, 1175], .092, .48, .18); break;
        case 'lose': notes([494, 440, 370, 247], .135, .58, .16); break;
        case 'champion':
          sample('bell', .48, .88);
          notes([294, 440, 587, 740, 880, 740, 880, 1175], .105, .65, .17); break;
        case 'special': notes([587, 880, 1175], .11, .32, .14); break;
      }
    } catch (_) { /* 音效失败不影响游戏 */ }
  }
  G.SFX = { unlock, play, setScene, setOpening, titles, chooseTrack, toggle, muted, volume, setVolume,
    get scene() { return scene; } };
})(window);
