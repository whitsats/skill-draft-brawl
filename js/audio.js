/* 选技大乱斗 · 轻量音效（WebAudio 合成，无配乐、无外部文件） */
(function (G) {
  'use strict';
  let ac = null, master = null;
  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(function () {}); return ac; }
    const AC = G.AudioContext || G.webkitAudioContext;
    if (!AC) return null;
    try {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.62;
      master.connect(ac.destination);
    } catch (e) { ac = null; }
    return ac;
  }
  function unlock() { ensure(); }
  function tone(freq, dur, type, vol, delay, slideTo) {
    const a = ensure(); if (!a || !master) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.03), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, vol, delay, cutoff) {
    const a = ensure(); if (!a || !master) return;
    const t0 = a.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff || 1600;
    const g = a.createGain();
    g.gain.setValueAtTime(vol || 0.04, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  function play(name) {
    if (G.GAME && G.GAME.meta && G.GAME.meta.muted) return;
    try {
      switch (name) {
        case 'click': tone(520, .045, 'square', .022, 0, 420); break;
        case 'select': tone(660, .06, 'triangle', .035, 0, 780); break;
        case 'coin': tone(1040, .07, 'triangle', .04, 0); tone(1480, .09, 'triangle', .035, .055); break;
        case 'draw': noise(.08, .035, 0, 2600); tone(700, .07, 'triangle', .03, .02, 1100); break;
        case 'pick': tone(523, .08, 'triangle', .04, 0); tone(659, .08, 'triangle', .04, .06); tone(784, .14, 'triangle', .04, .12); break;
        case 'upgrade': tone(659, .08, 'triangle', .045, 0); tone(880, .1, 'triangle', .045, .07); tone(1175, .16, 'triangle', .045, .15); break;
        case 'treasure': tone(392, .1, 'triangle', .045, 0); tone(523, .1, 'triangle', .045, .08); tone(784, .2, 'triangle', .045, .16); break;
        case 'hit': noise(.045, .03, 0, 900); tone(140, .06, 'square', .018, 0, 90); break;
        case 'crit': noise(.06, .045, 0, 2000); tone(210, .1, 'sawtooth', .026, 0, 100); break;
        case 'ult': tone(300, .32, 'sawtooth', .028, 0, 900); tone(120, .38, 'triangle', .05, .04, 70); noise(.18, .025, .02, 1200); break;
        case 'heal': tone(700, .11, 'sine', .03, 0, 920); break;
        case 'shield': tone(440, .08, 'triangle', .03, 0, 620); tone(880, .08, 'sine', .02, .04); break;
        case 'freeze': tone(1320, .08, 'sine', .028, 0, 880); tone(1760, .1, 'sine', .02, .05, 1100); break;
        case 'dodge': noise(.09, .022, 0, 2800); tone(900, .05, 'sine', .018, 0, 1300); break;
        case 'death': tone(260, .3, 'sawtooth', .03, 0, 70); noise(.12, .025, 0, 700); break;
        case 'summon': tone(660, .08, 'sine', .03, 0, 990); tone(990, .1, 'sine', .025, .06, 1320); break;
        case 'win': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, .18, 'triangle', .045, i * .09); }); break;
        case 'lose': [392, 330, 262, 196].forEach(function (f, i) { tone(f, .22, 'triangle', .04, i * .11); }); break;
        case 'special': tone(784, .1, 'triangle', .04, 0); tone(1047, .16, 'triangle', .04, .08); break;
        default: tone(520, .045, 'square', .02, 0); break;
      }
    } catch (e) { /* 音效失败不影响游戏 */ }
  }
  G.SFX = { unlock, play };
})(window);
