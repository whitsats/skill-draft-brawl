/* 选技大乱斗 · 像素美术
 * 战斗小人使用与立绘同款的像素插画（assets/sprites/<英雄id>.png，透明底，64×80 逻辑框，最近邻缩放）；
 * 手绘 HERO_ART 保留作兜底，小怪 / 灵蝶仍为手绘。
 */
(function (G) {
  'use strict';
  const NEI = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  const TAU = Math.PI * 2;

  function kit(ctx) {
    const R = (x, y, w, h, c) => {
      if (!c || w <= 0 || h <= 0) return;
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    const E = (cx, cy, rx, ry, c) => {
      if (!c) return;
      cx = Math.round(cx); cy = Math.round(cy);
      const iy = Math.max(1, Math.round(ry));
      for (let dy = -iy; dy <= iy; dy++) {
        const t = dy / (iy + 0.35);
        const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
        if (w > 0) R(cx - w, cy + dy, w * 2 + 1, 1, c);
      }
    };
    const P = (pts, c) => {
      if (!c || !pts || pts.length < 3) return;
      const ys = pts.map((p) => p[1]);
      const y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
      for (let y = y0; y <= y1; y++) {
        const yc = y + 0.5, xs = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
            xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
          }
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.round(xs[k]), xb = Math.round(xs[k + 1]);
          if (xb > xa) R(xa, y, xb - xa, 1, c);
        }
      }
    };
    const L = (x0, y0, x1, y1, c, w) => {
      if (!c) return;
      w = w || 1;
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx - dy, guard = 0;
      while (guard++ < 400) {
        R(x0 - Math.floor((w - 1) / 2), y0 - Math.floor((w - 1) / 2), w, w, c);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
      }
    };
    const star = (cx, cy, r, c, rot) => {
      rot = rot || 0;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const rr = i % 2 ? r * 0.42 : r;
        const a = rot + i * Math.PI / 4 - Math.PI / 2;
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      P(pts, c);
    };
    return { R, E, P, L, star, ctx };
  }
  function offsetKit(k, dx, dy, ink) {
    const col = (c) => ink || c;
    const R = (x, y, w, h, c) => k.R(x + dx, y + dy, w, h, col(c));
    const E = (x, y, rx, ry, c) => k.E(x + dx, y + dy, rx, ry, col(c));
    const P = (pts, c) => { if (!col(c)) return; k.P(pts.map((p) => [p[0] + dx, p[1] + dy]), col(c)); };
    const L = (x0, y0, x1, y1, c, w) => k.L(x0 + dx, y0 + dy, x1 + dx, y1 + dy, col(c), w || 1);
    const star = (cx, cy, r, c, rot) => k.star(cx + dx, cy + dy, r, col(c), rot);
    return { R, E, P, L, star };
  }
  function part(k, ink, draw) {
    for (const [dx, dy] of NEI) draw(offsetKit(k, dx, dy, ink));
    draw(offsetKit(k, 0, 0, null));
  }
  function eye(k, x, y, C, kind) {
    const ink = C.ink;
    // 眼眶
    k.R(x - 2, y - 3, 5, 7, ink);
    k.R(x - 3, y - 1, 7, 3, ink);
    k.R(x - 2, y - 2, 1, 5, '#ffffff');
    k.R(x + 2, y - 2, 1, 5, '#ffffff');
    k.R(x - 1, y - 2, 3, 5, C.eye);
    k.R(x - 1, y - 2, 3, 1, C.eyeDeep);
    k.R(x, y - 1, 1, kind === 'cat' ? 4 : 3, '#241a33');
    k.R(x - 1, y - 3, 2, 2, '#ffffff');
    k.R(x + 1, y + 1, 1, 1, C.eyeLight || '#ffffff');
    k.R(x - 1, y + 2, 3, 1, C.eyeDeep);
    // 上睫毛
    k.R(x - 3, y - 4, 6, 1, ink);
    k.R(x - 4, y - 4, 1, 2, ink);
    k.R(x + 3, y - 4, 1, 1, ink);
    if (kind === 'cat') { k.R(x - 4, y - 5, 2, 1, ink); k.R(x + 3, y - 5, 2, 1, ink); }
  }
  function blush(k, x, y, c) { k.R(x, y, 3, 1, c); k.R(x + 1, y + 1, 1, 1, c); }
  function digit(k, x, y, n, c, s) {
    const MAP = { '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'], '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'], 'R': ['110', '101', '110', '101', '101'], 'S': ['111', '100', '111', '001', '111'] };
    const rows = MAP[String(n)] || MAP['0']; s = s || 1;
    rows.forEach((row, ry) => { for (let rx = 0; rx < 3; rx++) if (row[rx] === '1') k.R(x + rx * s, y + ry * s, s, s, c); });
  }
  function sparkle(k, x, y, c1, c2) {
    k.R(x, y - 1, 1, 3, c1); k.R(x - 1, y, 3, 1, c1); k.R(x, y, 1, 1, c2 || '#ffffff');
  }

  function drawButterflyArt(k, cx, cy, s, col, light, flap) {
    const w = 5 + 4 * Math.abs(Math.sin((flap || 0) * Math.PI));
    k.P([[cx, cy], [cx - w * s * 1.8, cy - 5 * s], [cx - w * s * 2.2, cy - 2 * s], [cx - w * s * 1.2, cy + 1 * s]], col);
    k.P([[cx, cy], [cx + w * s * 1.8, cy - 5 * s], [cx + w * s * 2.2, cy - 2 * s], [cx + w * s * 1.2, cy + 1 * s]], col);
    k.P([[cx, cy + 1 * s], [cx - w * s * 1.2, cy + 3 * s], [cx - w * s * 0.6, cy + 5 * s], [cx, cy + 2 * s]], light || col);
    k.P([[cx, cy + 1 * s], [cx + w * s * 1.2, cy + 3 * s], [cx + w * s * 0.6, cy + 5 * s], [cx, cy + 2 * s]], light || col);
    k.R(cx - 0.5, cy - 2, 1, 5, '#2a1a33');
    k.R(cx - w * s * 1.3, cy - 4 * s, 1, 1, light || '#ffffff'); k.R(cx + w * s * 1.2, cy - 4 * s, 1, 1, light || '#ffffff');
  }

  /* =========================================================
   *  AI 梗小怪（64×64 网格，脚底 y≈58）：v=32 动画重做
   *  - 每只有自己的「朝玩家 3/4 面」画法（MOB_Q，主视角：朝左看向玩家）和「正面」原画（mf_*，入场用），
   *    正面 → 3/4 面用手绘参数帧转过去（入场 0.26s 后 3 帧：tw 0.40 → 0.68 → 0.86 → 1）。
   *  - 待机帧数 / 节奏、攻击帧数与前冲幅度、受击后仰幅度都按每只怪单独配（MOB_CFG）；
   *    受击 = 朝玩家方向被震得往后仰 + 歪身 + 挤眼（弯月挤眼线 + 眉上挑 + 泪花，各怪保留自己的眼睛底色 / 瞳孔色）。
   *  pose = { t, atk(0..1|null), hurt(0..1|null), phase, ent(入场已过秒数) }
   * ========================================================= */
  const MOB_ART = {};
  /* v=38：每只小怪显式帧表 —— 待机 8 帧（ix/iy/ir 重心摇摆）、攻击 10 帧（ax/ay/ar）、受击 6 帧（hx/hy/hr）、倒地 8 帧（nx/ny/nr，第 2 帧起晕倒 X 眼）、aN = 攻击内部表情/肢体帧数（沿用原画法）。
     帧率：待机 rate 帧/秒（每帧 1/rate 秒）；攻击帧 = 动作内均匀分段（atk 0..1）；受击帧 = hurt 0..1 均匀 6 段；倒地帧 = down 0..1 均匀 8 段。 */
  const MOB_CFG = {
    m404:      { idle: 8, rate: 6.1, aN: 6, ax: [0, 1.1, 2.2, 3.3, 2.4, -1.4, -4.3, -6.6, -5.7, -4], ay: [0, -0.6, -0.9, -0.3, 0.2, 0.8, 1, 1, 0.6, 0], ar: [3, 4.1, 4, -1, -4.7, -6.3, -6, -4.3, -2.7, -1], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [1, 1.6, 1.8, 1.2, 0.6, 0], hr: [-7, -10, -11, -8, -5.4, -3], ix: [0, 0.5, 1, 0.7, 0, -0.6, -1, -0.5], iy: [0, -0.7, -1.2, -0.8, 0, 0.6, 1, 0.5], ir: [0, 1, 2, 1, 0, -1, -2, -1], nx: [0, -8, -17, -23, -25, -24, -25, -25], ny: [0, -7, -14, -19, -20, -20, -20, -20], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    m429:      { idle: 8, rate: 8.0, aN: 7, ax: [0, 0.7, 1.7, 3, 1.7, -1, -5, -7.7, -7.3, -4], ay: [0, -0.7, -1.3, -2, -0.7, 0.3, 1, 0.3, 0, 0], ar: [2, 4, 6, 8, 5.3, 1, -5, -7.7, -7, -3], hx: [4, 5.2, 5.6, 4.4, 3.2, 2], hy: [1, 1.6, 2, 2, 1.6, 1], hr: [-8, -11.6, -12.8, -9.2, -6.4, -4], ix: [0, 0.6, 0.2, -0.4, -0.2, 0.4, 0.6, 0.2], iy: [0, -0.5, -0.2, 0.3, 0.1, -0.3, -0.6, -0.2], ir: [0, 1.5, -1, 1.5, -1, 1.5, -1, 0.5], nx: [0, -1, -12, -22, -25, -24, -25, -25], ny: [0, -6, -10, -12, -11, -11, -11, -11], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    mojibake:  { idle: 8, rate: 8.0, aN: 6, ax: [0, 0.6, 1.1, 1.7, 1.1, -1.1, -3, -4.7, -3.7, -2], ay: [0, -0.6, -1.1, -1.7, -1.3, 0.3, 1.3, 1.9, 1.6, 1], ar: [2, 3.1, 3.2, -0.7, -3.7, -5.3, -5, -3.3, -1.7, 0], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [0, 0.6, 0.8, 0.2, 0, 0], hr: [-6, -9, -10, -7, -4.4, -2], ix: [0, 0.4, 0.8, 0.4, -0.4, -0.8, -0.4, 0], iy: [0, -0.6, -0.2, -0.6, 0.4, 0.6, -0.2, 0.4], ir: [0, 0.8, 0.2, -0.8, -0.4, 0.6, 0.8, 0.2], nx: [0, -9, -19, -27, -28, -28, -28, -28], ny: [0, 0, -11, -21, -24, -23, -24, -24], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    token:     { idle: 8, rate: 8.6, aN: 7, ax: [0, 0.7, 1.3, 2, 0.7, -1.3, -4, -6, -5.7, -3], ay: [0, 0.7, 1.3, 2, 1.3, 0.7, 0, 0.7, 0.7, 0], ar: [2, 4, 6, 8, 4.7, 0.7, -4, -6, -5.3, -2], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [1, 1.6, 1.8, 1.2, 0.6, 0], hr: [-6, -8.4, -9.2, -6.8, -4.4, -2], ix: [0, 0.3, 0.7, 0.9, 0.5, 0, -0.5, -0.3], iy: [0, -0.8, -1.4, -0.9, 0, 0.7, 1.1, 0.5], ir: [0, 1, -1, 1.5, -1, 1, 0, 0.5], nx: [0, -6, -17, -26, -28, -28, -28, -28], ny: [0, 0, -6, -10, -11, -11, -11, -11], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    context:   { idle: 8, rate: 5.1, aN: 7, ax: [0, 0.7, 1.3, 2, 3.3, 3, 1, -2.3, -3.3, -2], ay: [0, 0.7, 1.3, 2, 2.7, 2.3, 1, 0.3, 0, 0], ar: [1, 2.3, 3.7, 5, 5.7, 3.3, -2, -4, -3.7, -1], hx: [4, 5.2, 5.6, 4.4, 2.8, 1], hy: [1, 2.2, 2.6, 1.4, 0.6, 0], hr: [-7, -9.4, -10.2, -7.8, -5, -2], ix: [0, 0.4, 0.8, 1, 0.6, 0.2, -0.4, -0.2], iy: [0, 0.4, 1, 1.4, 0.8, 0, -0.4, -0.2], ir: [0, -1, -2, -1.2, 0, 1, 1.6, 0.8], nx: [0, -5, -15, -23, -25, -24, -25, -25], ny: [0, -5, -9, -11, -11, -11, -11, -11], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    truncated: { idle: 8, rate: 6.7, aN: 7, ax: [0, 0.7, 1.7, 3, 4.3, 2.3, -3, -5.7, -5.3, -2], ay: [0, 0, -0.3, -1, -0.3, 0.3, 1, 0.3, 0, 0], ar: [2, 4, 6, 8, 4.7, 0.7, -4, -6.7, -6, -2], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [1, 1.6, 1.8, 1.2, 0.6, 0], hr: [-6, -9, -10, -7, -4.8, -3], ix: [0, 0.4, 0.8, 0.6, 0.2, -0.4, -0.6, -0.3], iy: [0, -0.4, -0.9, -1.2, -0.6, 0, 0.5, 0.3], ir: [0, 1.2, 0.4, -1.2, -0.4, 1.2, 0.4, -0.8], nx: [0, 0, -11, -22, -26, -25, -26, -26], ny: [0, 1, -3, -6, -7, -7, -7, -7], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    wrapper:   { idle: 8, rate: 5.9, aN: 7, ax: [0, 1.3, 2.3, 3, 2.3, 0.3, -3, -5.7, -5.7, -3], ay: [0, -0.7, -1.3, -2, -2.7, -2, 0, 0.7, 0.7, 0], ar: [2, 3.3, 4.7, 6, 5.3, 2.3, -3, -6.3, -6.3, -3], hx: [4, 5.2, 5.6, 4.4, 2.8, 1], hy: [1, 1.6, 1.8, 1.2, 0.6, 0], hr: [-7, -10, -11, -8, -5.4, -3], ix: [0, 0.4, 0.7, 0.5, 0, -0.5, -0.7, -0.4], iy: [0, -0.5, -1.1, -0.6, 0, 0.5, 0.8, 0.4], ir: [0, -1, -1.6, -0.8, 0, 1, 1.4, 0.6], nx: [0, -7, -18, -26, -28, -28, -28, -28], ny: [0, -4, -12, -19, -20, -19, -20, -20], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    inject:    { idle: 8, rate: 9.3, aN: 6, ax: [0, 0.6, 1.1, 1.7, 1.3, -0.3, -2, -3.7, -2.7, -1], ay: [0, -0.6, -0.9, -0.3, 0.2, 0.8, 0.7, 0.1, 0, 0], ar: [3, 4.7, 5, -0, -3.7, -5.3, -5, -3.3, -1.7, 0], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [1, 1.6, 1.8, 1.2, 0.6, 0], hr: [-8, -11, -12, -9, -6, -3], ix: [0, 0.5, 0.9, 0.6, 0, -0.6, -0.9, -0.5], iy: [0, -0.8, -1.3, -0.7, 0, 0.6, 1, 0.6], ir: [0, 1.2, 2, -1, -2, -1, 1, 1.2], nx: [0, 2, -10, -22, -26, -24, -26, -26], ny: [0, 3, 0, -2, -3, -3, -3, -3], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    gpu:       { idle: 8, rate: 8.5, aN: 6, ax: [0, 0.6, 1.1, 1.7, 1.8, 1.2, -0.3, -2.6, -4.3, -6], ay: [0, 0, -0.1, -0.7, -0.8, -0.2, 0, 0, 0, 0], ar: [2, 3.1, 4.1, 4.7, 4.3, 2.7, 0.3, -2.4, -4.3, -6], hx: [3, 4.2, 4.6, 3.4, 2.2, 1], hy: [0, 0.6, 0.8, 0.2, 0, 0], hr: [-6, -8.4, -9.2, -6.8, -4.4, -2], ix: [0, 0.3, 0.5, 0.3, -0.3, -0.5, -0.3, 0], iy: [0, -0.4, -0.8, -0.4, 0.3, 0.5, 0.3, 0], ir: [0, 1, 2, 1, 0, -1, -2, -1], nx: [0, -6, -16, -24, -26, -26, -26, -26], ny: [0, -6, -13, -17, -18, -18, -18, -18], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
    overload:  { idle: 8, rate: 8.3, aN: 7, ax: [0, 1.3, 2.7, 4, 3.3, 0.7, -4, -6.7, -6.3, -3], ay: [0, -0.7, -1.3, -2, -2.7, -2, 0, 1.3, 1.3, 0], ar: [2, 4, 5.7, 7, 6.3, 3, -3, -7, -7, -3], hx: [4, 5.2, 5.8, 5.2, 3.8, 2], hy: [1, 1.6, 1.8, 1.2, 1, 1], hr: [-8, -11, -12, -9, -6.4, -4], ix: [0, 0.6, 1, 0.8, 0.2, -0.5, -0.9, -0.6], iy: [0, -0.9, -1.5, -1, 0.9, 1.4, 1, 0.3], ir: [0, 1.2, 0.4, -1.2, -0.4, 1.2, 0.4, -1.2], nx: [0, -8, -17, -23, -25, -24, -25, -25], ny: [0, -11, -20, -25, -25, -25, -25, -25], nr: [8, 22, 46, 74, 88, 82, 88, 88] },
  };
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function mobAnim(pose, artId) {
    pose = pose || {};
    const C = MOB_CFG[artId] || MOB_CFG.m404;
    const IF = C.idle, rate = C.rate;
    const iq = ((Math.floor((pose.t || 0) * rate) % IF) + IF) % IF;
    const t = iq / rate + 0.02;
    const raw = pose.atk == null ? null : clamp01(pose.atk);
    const nI = C.aN || 6, nA = C.ax.length;
    const fr = raw == null ? -1 : Math.min(nI - 1, Math.floor(raw * nI));
    const bfr = raw == null ? -1 : Math.min(nA - 1, Math.floor(raw * nA));
    const hraw = pose.hurt == null ? null : clamp01(pose.hurt);
    const hfr = hraw == null ? -1 : Math.min(3, Math.floor(hraw * 4));
    const hfr6 = hraw == null ? -1 : Math.min(C.hx.length - 1, Math.floor(hraw * C.hx.length));
    const draw = pose.down == null ? -1 : Math.min(C.nx.length - 1, Math.floor(clamp01(pose.down) * C.nx.length));
    const dead = draw >= 2;
    // 入场：先正面亮相，再用 3 帧（tw 0.40 / 0.68 / 0.86）转到朝玩家的 3/4 面；之后一直朝玩家
    const ent = pose.ent == null ? 9 : pose.ent;
    let view = 1, tw = 1;
    if (ent < 0.26) view = 0;
    else if (ent < 0.68) tw = [0.40, 0.68, 0.86][Math.min(2, Math.floor((ent - 0.26) / 0.14))];
    // 逐帧姿态叠加：待机 8 帧 + 攻击 10 帧 + 受击 6 帧 + 倒地 8 帧（各部件位移 / 倾角分别取帧）
    let bdx = C.ix[iq], bdy = C.iy[iq], brot = C.ir[iq];
    if (bfr >= 0) { bdx += C.ax[bfr]; bdy += C.ay[bfr]; brot += C.ar[bfr]; }
    if (hfr6 >= 0) { bdx += C.hx[hfr6]; bdy += C.hy[hfr6]; brot += C.hr[hfr6]; }
    if (draw >= 0) { bdx += C.nx[draw]; bdy += C.ny[draw]; brot += C.nr[draw]; }
    return {
      t, iq, atk: raw == null ? null : (fr + 0.5) / nI, atkFr: fr, atkP: raw == null ? 0 : raw, hfr, hfr6, draw, dead,
      ax: bfr < 0 ? 0 : C.ax[bfr], ay: bfr < 0 ? 0 : C.ay[bfr], ar: bfr < 0 ? 0 : C.ar[bfr],
      hx: hfr6 < 0 ? 0 : C.hx[hfr6], hy: hfr6 < 0 ? 0 : C.hy[hfr6], hr: hfr6 < 0 ? 0 : C.hr[hfr6],
      bdx, bdy, brot, phase: pose.phase || 0, view, tw,
    };
  }
  function withBob(k, dx, dy, fn) {
    const ctx = k.ctx;
    ctx.save(); ctx.translate(Math.round(dx), Math.round(dy));
    try { fn(); } finally { ctx.restore(); }
  }
  // 受击 / 攻击的整体姿态：受击朝右后仰（背对左侧玩家）+ 位移，攻击绕脚底前后倾；幅度按每只怪的 MOB_CFG
  function mobBody(k, a, fn) {
    const ctx = k.ctx, hf = a.hfr, fr = a.atkFr;
    const dx = a.bdx || 0, dy = a.bdy || 0;
    const rot = (a.brot || 0) * Math.PI / 180;
    ctx.save();
    ctx.translate(Math.round(dx), Math.round(dy));
    if (rot) { ctx.translate(32, 60); ctx.rotate(rot); ctx.translate(-32, -60); }
    try { fn(hf, fr); } finally { ctx.restore(); }
  }
  // 受击 / 挤眼：mode 1 紧闭（弯月挤眼线 + 眼尾小挑）、mode 2 紧闭 + 泪花、mode 3 半睁（保留自己的瞳孔色）
  function mobHurtEyes(k, eyes, mode, bg, ink, r, pupil) {
    r = r || 3;
    for (const e of eyes) k.E(e[0], e[1], r + 0.9, r + 0.7, bg);
    for (let i = 0; i < eyes.length; i++) {
      const e = eyes[i], o = i === 0 ? -1 : 1;
      const w = Math.max(1.4, r * 0.6);
      if (mode === 4) {
        // 倒地晕眩：X 眼
        k.L(e[0] - r * 0.85, e[1] - r * 0.85, e[0] + r * 0.85, e[1] + r * 0.85, ink, w);
        k.L(e[0] + r * 0.85, e[1] - r * 0.85, e[0] - r * 0.85, e[1] + r * 0.85, ink, w);
        continue;
      }
      if (mode === 3) {
        k.R(e[0] - r, e[1] - 0.4, r * 2, 1.9, ink);
        k.R(e[0] - r * 0.72, e[1] + 1.4, r * 1.44, 1.2, '#ffffff');
        k.R(e[0] - 0.9, e[1] + 1.4, 1.9, 1.2, pupil || ink);
        k.L(e[0] - r - 0.4, e[1] - 0.6, e[0] + r + 0.4, e[1] - 1.2, ink, w * 0.75);
      } else {
        k.L(e[0] - r, e[1] - 0.8, e[0], e[1] + 1.2, ink, w);
        k.L(e[0], e[1] + 1.2, e[0] + r, e[1] - 0.8, ink, w);
        k.R(e[0] + o * (r + 0.3), e[1] - 1.7, 1.3, 1.3, ink);
        if (mode === 2) { k.E(e[0] + o * (r * 0.1), e[1] + 3.6, 1.5, 2.1, '#a9e2ff'); k.R(e[0] + o * (r * 0.1) - 0.5, e[1] + 2.8, 0.8, 1, '#ffffff'); }
      }
    }
  }
  function eyeState(hf, dead) { if (dead) return 4; return hf < 0 ? 0 : [1, 1, 2, 2, 3, 3][Math.min(5, hf)]; }
  // 圆眼（白眼白 + 瞳孔 + 高光）
  function roundEye(k, x, y, r, white, pupil, ink) {
    k.E(x, y, r + 1.1, r + 1.1, ink); k.E(x, y, r, r, white); k.E(x, y + 0.4, r * 0.52, r * 0.58, pupil); k.R(x - r * 0.45, y - r * 0.55, 1.3, 1.3, '#ffffff');
  }
  // 一个「豆腐块」乱码字（缺字方块里塞几笔）
  function tofuTile(k, x, y, s, col, ink, kind) {
    k.R(x - 0.8, y - 0.8, s + 1.6, s + 1.6, ink); k.R(x, y, s, s, col);
    const c = ink, m = s * 0.5;
    if (kind === 0) { k.R(x + 1, y + 1, s - 2, 1, c); k.R(x + m - 0.5, y + 1, 1, s - 2, c); }
    else if (kind === 1) { k.R(x + 1, y + m - 0.5, s - 2, 1, c); k.R(x + 1, y + 1, 1, s - 2, c); k.R(x + s - 2, y + 1, 1, s - 2, c); }
    else if (kind === 2) { k.R(x + 1, y + 1, 1, s - 2, c); k.R(x + 1, y + s - 2, s - 2, 1, c); k.R(x + m, y + m, 1, m, c); }
    else { k.R(x + 1, y + 1, s - 2, 1, c); k.R(x + 1, y + s - 2, s - 2, 1, c); k.R(x + 1, y + 1, 1, s - 2, c); }
  }

  const mf = {};
  /* 404 页面怪：一张会走路的「404 Not Found」错误页。蓝标题栏、垂头丧气的双眼、红色 404、卷起的页角 */
  mf.m404 = function (k, a) {
    const C = { ink: '#2a1c33', page: '#f7f4ea', shade: '#d7d2c2', bar: '#3f8cff', barD: '#1f55c0', red: '#f04a3e', redD: '#b52a22', gray: '#98a2b3', shoe: '#3a2a2e', tear: '#9fe0ff', mouth: '#5a1c2a', tongue: '#ff9c9c' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const atkOpen = fr < 0 ? 0 : [0, 0, 0.7, 1, 0.5, 0.2][fr];
    mobBody(k, a, () => {
      // 腿和鞋（攻击时前后跨步）
      const step = fr < 0 ? 0 : [0, 0, -2, -3, -2, 0][fr];
      part(k, C.ink, (q) => { q.R(25, 46, 3, 11, C.shoe); q.R(37, 46, 3, 11, C.shoe); });
      part(k, C.ink, (q) => { q.E(25 + step, 57, 4.5, 3, C.shoe); q.E(39, 57, 4.5, 3, C.shoe); });
      k.R(23 + step, 56, 2, 1, '#6b4a4a'); k.R(37, 56, 2, 1, '#6b4a4a');
      // 纸页（底边微卷）
      part(k, C.ink, (q) => { q.P([[13, 12], [51, 12], [51, 46], [44, 50], [20, 50], [13, 46]], C.page); });
      k.R(15, 46, 26, 2, C.shade); k.R(44, 45, 5, 1.5, C.shade);
      // 蓝色标题栏 + 三个窗口圆点
      part(k, C.ink, (q) => { q.R(12, 11, 40, 7, C.bar); });
      k.R(14, 18, 36, 1.2, C.barD);
      k.E(16, 14.5, 1.4, 1.4, '#ffffff'); k.E(20, 14.5, 1.4, 1.4, '#ffe36b'); k.E(24, 14.5, 1.4, 1.4, '#ff8f8a');
      k.R(40, 13, 8, 3, '#ffffff'); k.R(40, 13, 8, 1, '#9fc4ff');
      // 双眼（不开心地垂着；待机第 3 帧眨眼）
      const eyeY = 23.2;
      if (em > 0) mobHurtEyes(k, [[22.5, eyeY], [41.5, eyeY]], em, C.page, C.ink, 3.2);
      else if (iq === 2 && fr < 0) { k.R(18.6, eyeY, 7.4, 1.8, C.ink); k.R(38, eyeY, 7.4, 1.8, C.ink); }
      else {
        roundEye(k, 22.5, eyeY, 3.1, '#ffffff', '#27304a', C.ink); roundEye(k, 41.5, eyeY, 3.1, '#ffffff', '#27304a', C.ink);
        k.R(25, eyeY + 0.8, 2, 2.6, C.tear); k.R(38.5, eyeY + 0.8, 2, 2.6, C.tear);
      }
      // 丧气眉 + 嘴（攻击时张大）
      k.L(18, eyeY - 5.2, 26, eyeY - 4.2, C.ink, 1.6); k.L(46, eyeY - 5.2, 38, eyeY - 4.2, C.ink, 1.6);
      if (atkOpen > 0.2) { part(k, C.ink, (q) => { q.E(32, 28.6, 3 + atkOpen * 2.2, 1.2 + atkOpen * 2.2, C.mouth); }); k.E(32, 29.6, 1.8 + atkOpen, 0.8 + atkOpen, C.tongue); }
      else { k.L(29.5, 29.2, 31.4, 28.2, C.ink, 1.5); k.L(31.4, 28.2, 33.2, 29.2, C.ink, 1.5); k.L(33.2, 29.2, 35, 28.2, C.ink, 1.5); }
      // 大号红色 404
      const flash = fr === 3 || (iq === 4 && fr < 0 && Math.floor(a.t * 3) % 2 === 0);
      const rc = flash ? '#ff8a6b' : C.red;
      digit(k, 17, 32.4, '4', rc, 2); digit(k, 25, 32.4, '0', rc, 2); digit(k, 33, 32.4, '4', rc, 2);
      k.R(17, 42.2, 30, 0.8, C.redD);
      // 灰色小字条
      k.R(17.5, 44.4, 11, 1.6, C.gray); k.R(30, 44.4, 6, 1.6, C.gray); k.R(38, 44.4, 8, 1.6, C.gray);
      // 卷起的页角（待机时轻轻扇动，受击/攻击时翘起）
      const cf = fr === 2 || fr === 3 ? 5 : (hf >= 0 ? 4 : 2.4 + Math.sin(a.t * 16) * 0.9);
      k.P([[51, 46 - cf], [51, 46], [51 - cf, 50]], C.shade);
      k.L(51, 46 - cf, 51 - cf, 50, C.ink, 1.2);
      // 小纸手（受击时举起护头，攻击时前伸）
      const armY = hf >= 0 ? 34 : (fr === 2 || fr === 3 ? 28 : 36);
      part(k, C.ink, (q) => { q.E(11, armY, 2.6, 3.4, C.page); }); part(k, C.ink, (q) => { q.E(53, hf >= 0 ? 31 : (fr === 2 || fr === 3 ? 33 : 38), 2.6, 3.4, C.page); });
      // 飞出的泪花 / 汗珠
      if (hf === 0 || hf === 1) { k.R(12, 18, 2, 3, C.tear); k.R(54, 20, 2, 3, C.tear); }
      if (iq === 3 && fr < 0) { sparkle(k, 57, 22, '#ffe36b', '#ffffff'); }
    });
  };

  /* 429 限流怪：举着红白限流闸杆的「429 Too Many Requests」警示牌，头顶警灯一闪一闪，急得直冒汗 */
  mf.m429 = function (k, a) {
    const C = { ink: '#33180c', amber: '#ffb232', amberD: '#d9781a', amberL: '#ffd27a', red: '#e23c30', white: '#fff8ec', whiteD: '#e8d9c4', ink2: '#3a2418', lamp: '#ff5a3c', lampOff: '#8a2a22', leg: '#8a4a1e', legD: '#5e2f12', sweat: '#bfe9ff' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const open = fr < 0 ? 0 : [0, 0, 0.5, 1, 0.55, 0.2][fr];
    mobBody(k, a, () => {
      // 两只小短腿
      part(k, C.ink, (q) => { q.R(23, 50, 6, 9, C.leg); q.R(35, 50, 6, 9, C.leg); });
      part(k, C.ink, (q) => { q.E(24, 58.5, 5.2, 2.6, C.legD); q.E(40, 58.5, 5.2, 2.6, C.legD); });
      k.R(21, 57.4, 5, 0.8, C.amber); k.R(37, 57.4, 5, 0.8, C.amber);
      // 头顶警灯（单双帧闪）
      const lampOn = hf < 0 ? (iq % 2 === 0) : (hf < 2);
      part(k, C.ink, (q) => { q.R(28, 10, 8, 3.4, C.ink2); q.E(32, 8.4, 4.2, 3.4, lampOn ? C.lamp : C.lampOff); });
      if (lampOn) { k.E(30.6, 7.4, 1.2, 1.2, '#ffd9a8'); k.R(22, 6.5, 4, 1, '#ffb86b'); k.R(38, 6.5, 4, 1, '#ffb86b'); }
      // 警示牌身体
      part(k, C.ink, (q) => { q.E(32, 33, 17.5, 19.5, C.amber); });
      k.P([[17, 26], [19, 20], [25, 16], [30, 15], [24, 20], [20, 28]], C.amberL);
      k.E(32, 43, 13, 8, C.amberD);
      // 白底内牌 + 红色描边
      part(k, C.ink, (q) => { q.E(32, 31.5, 14, 14.5, C.red); });
      part(k, C.ink, (q) => { q.E(32, 31.5, 11.6, 12.1, C.white); });
      // 着急的双眼 + 怒眉
      const ey = 26.4;
      if (em > 0) mobHurtEyes(k, [[25.8, ey], [38.2, ey]], em, C.white, C.ink, 3);
      else if (iq === 2 && fr < 0) { k.R(21.8, ey, 8, 1.8, C.ink); k.R(34.2, ey, 8, 1.8, C.ink); }
      else {
        roundEye(k, 25.8, ey, 2.8, '#ffffff', '#3a2418', C.ink); roundEye(k, 38.2, ey, 2.8, '#ffffff', '#3a2418', C.ink);
        k.R(26.8, ey + 0.6, 1.8, 2.2, '#3a2418'); k.R(36.4, ey + 0.6, 1.8, 2.2, '#3a2418');
      }
      k.L(21.6, ey - 3.4, 29, ey - 5.6, C.ink, 2); k.L(42.4, ey - 3.4, 35, ey - 5.6, C.ink, 2);
      // 429
      digit(k, 22, 31.4, '4', C.ink, 1.8); digit(k, 29.2, 31.4, '2', C.ink, 1.8); digit(k, 36.4, 31.4, '9', C.ink, 1.8);
      // 咬紧的牙
      if (open > 0.4) { part(k, C.ink, (q) => { q.R(27.5, 41.2, 9, 2.4 + open * 2, C.mouth || '#5a1a14'); }); k.R(28.5, 41.4, 7, 1, C.white); }
      else { part(k, C.ink, (q) => { q.R(27.2, 41.4, 9.6, 3.2, '#ffffff'); }); k.R(30.4, 41.4, 0.9, 3.2, C.ink); k.R(33.2, 41.4, 0.9, 3.2, C.ink); k.R(28, 42.8, 8, 0.8, '#d8c8b4'); }
      // 急出来的汗珠
      const sw = hf >= 0 ? 2 : (fr >= 2 ? 2 : iq % 2);
      if (sw) { k.E(12.5, 21 - sw, 1.6, 2.4, C.sweat); k.E(51.5, 20 - sw, 1.6, 2.4, C.sweat); k.R(13.2, 18.4 - sw, 0.8, 1.2, '#ffffff'); }
      // 限流闸杆：右手（右下角）握着长杆，待机斜靠在脚边，蓄力举起 → 朝左下方拍下
      const ang = hf >= 0 ? -0.3 : (fr < 0 ? -0.36 + Math.sin(a.t * 5) * 0.04 : [0.1, 0.7, 0.05, -0.52, -0.42, -0.36][fr]);
      k.ctx.save(); k.ctx.translate(51.5, 47); k.ctx.rotate(ang);
      // 杆身：红白相间条纹
      k.R(-22.6, -3.2, 23.6, 6.4, C.ink);
      for (let i = 0; i < 5; i++) k.R(-22 + i * 4.4, -2.5, 4.4, 5, i % 2 === 0 ? C.red : C.white);
      k.R(-22, -2.5, 22, 1, 'rgba(255,255,255,.45)');
      k.R(-25, -4, 3.4, 8, C.ink); k.R(-24.6, -3.4, 2.6, 6.8, C.amberL);
      if (fr === 3) { k.R(-34, -5, 7, 1.4, '#fff3c4'); k.R(-36, 0, 8, 1.4, '#fff3c4'); k.R(-33, 4.4, 6, 1.4, '#fff3c4'); }
      k.ctx.restore();
      // 握杆的小手
      part(k, C.ink, (q) => { q.E(51.5, 47, 3.4, 3.6, C.amber); });
    });
  };

  /* 乱码幻觉怪：一团会掉渣的故障幽灵——信号错位、一边大眼一边 ×，身边飘着缺字方块（锟斤拷） */
  mf.mojibake = function (k, a) {
    const C = { ink: '#140f2a', body: '#241f47', bodyD: '#17132f', bodyL: '#37306b', mag: '#ff4fd8', cyan: '#4fe8ff', green: '#8ff7c8', yellow: '#ffe36b', white: '#ffffff', eye: '#1b1638', mouth: '#0d0a1e' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const burst = fr < 0 ? 0 : [0.2, 0.35, 0.8, 1, 0.5, 0.15][fr];
    const bars = [C.mag, C.cyan, C.green, C.yellow];
    mobBody(k, a, () => {
      // 幽灵主体（圆顶 + 锯齿下摆）
      part(k, C.ink, (q) => {
        q.P([[14, 30], [16, 20], [23, 14], [32, 12], [41, 14], [48, 20], [50, 30], [50, 50], [46, 46], [42, 52], [37, 46], [32, 52], [27, 46], [22, 52], [18, 46], [14, 50]], C.body);
      });
      k.P([[18, 22], [23, 17], [29, 15], [24, 22], [20, 28]], C.bodyL);
      k.R(17, 40, 30, 6, C.bodyD);
      // 横向故障条：每帧错位、换色、宽度不同
      const F = Math.floor(a.t * 14) + iq * 3 + (fr >= 0 ? fr * 2 : 0) + (hf >= 0 ? 5 : 0);
      for (let i = 0; i < 5; i++) {
        const y = 17 + i * 6.6 + ((F * 3 + i * 5) % 3);
        const col = bars[(F + i * 2) % 4];
        const x0 = 13 + ((F * 7 + i * 11) % 9) - (burst > 0.5 ? 3 : 0);
        const w = 24 + ((F * 5 + i * 13) % 16);
        k.R(x0, y, w, 1.4, col);
        if ((F + i) % 3 === 0) k.R(x0 + w + 2, y, 5, 1.4, col);
      }
      // 错位的眼睛：左大眼（白底方眼 + 像素瞳孔），右小 ×（偶尔变成问号点）
      const wow = burst > 0.6 ? 1.5 : 0;
      if (em > 0) {
        mobHurtEyes(k, [[23.5, 30], [40.5, 30]], em, C.body, '#ffffff', 3.3);
      } else {
        k.R(18.2, 24.4, 10.4, 11.2, C.ink); k.R(19.2, 25.4, 8.6, 9.2, C.white);
        const px = 22 - Math.round(Math.sin(a.t * 6) * 1.2), py = 29 + Math.round(Math.cos(a.t * 5) * 0.8);
        k.R(px, py, 3.2, 3.6, C.eye); k.R(px + 0.4, py + 0.4, 1, 1, C.cyan);
        k.L(36.2, 26.8, 42.2, 32.8, '#ffffff', 2); k.L(42.2, 26.8, 36.2, 32.8, '#ffffff', 2);
        if ((F + iq) % 4 === 0) { k.R(38, 22.4, 2.8, 2.2, C.green); k.R(39, 25, 1, 1.6, C.green); } // 小问号点
      }
      // 歪嘴：正常是抖动横线，攻击时裂开成锯齿大嘴并吐出乱码块
      if (burst > 0.3) {
        const mh = 2.5 + burst * 4.5;
        k.P([[23, 35.4], [41, 35.4], [38, 35.4 + mh], [35, 35.4 + mh * 0.55], [32, 35.4 + mh], [29, 35.4 + mh * 0.55], [26, 35.4 + mh]], C.mouth);
        k.R(25, 36, 14, 1, '#ff4fd8');
        if (burst > 0.7) { tofuTile(k, 8, 38 + (iq % 2) * 2, 6, C.green, C.ink, iq % 4); tofuTile(k, 2.5, 32 - (iq % 2) * 2, 5, C.mag, C.ink, (iq + 1) % 4); }
      } else {
        k.L(27, 35.6 + Math.sin(a.t * 13) * 0.6, 31, 36.6, '#ffffff', 1.8); k.L(31, 36.6, 35, 35.2, '#ffffff', 1.8); k.L(35, 35.2, 38.6, 36.4, '#ffffff', 1.8);
      }
      // 身边飘的「豆腐块」乱码字（受击时吓飞得更高更散）
      const fly = hf >= 0 ? 4 + hf * 2 : (fr >= 2 ? 3 : 0);
      const tiles = [[8, 20, C.mag], [55, 24, C.cyan], [10, 46, C.yellow], [54, 44, C.green], [50, 10, C.mag]];
      for (let i = 0; i < tiles.length; i++) {
        const tx = tiles[i][0], ty = tiles[i][1];
        const wob = Math.sin(a.t * 3.2 + i * 1.9) * 2;
        tofuTile(k, (tx < 32 ? tx - fly * 0.6 : tx + fly * 0.6), ty + wob - (i === 4 ? fly : 0) + (i === 4 && fr < 0 ? Math.sin(a.t * 5) * 1.2 : 0), 6, tiles[i][2], C.ink, (i + iq) % 4);
      }
    });
  };

  /* Token 燃烧怪：一只烧着火的 token 钱袋，肚皮上一枚 T 字币，嘴里塞着币，头顶火苗呼呼窜 */
  mf.token = function (k, a) {
    const C = { ink: '#3a1c0c', bag: '#d59a3c', bagD: '#a86d24', bagL: '#f0c064', band: '#7a4a1c', gold: '#ffd166', goldD: '#c98a2a', goldL: '#fff3b0', fire: '#ff7a2f', fireL: '#ffc247', fireC: '#fff3a8', fireD: '#d8381f', coin: '#ffe08a', mouth: '#4a140c', tongue: '#ff8a6b' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const atkF = fr < 0 ? 0 : [0.1, 0.25, 0.7, 1, 0.55, 0.2][fr];
    mobBody(k, a, () => {
      // 火苗（待机随 iq 跳 5 帧；攻击时往左前方喷；受击时被压矮）
      const fh = hf >= 0 ? 0.55 : (fr === 2 || fr === 3 ? 1.25 : 1);
      const fl = (x, base, hgt, w, col, ph) => {
        const sway = Math.sin(a.t * 11 + ph) * 1.6;
        k.P([[x - w, base], [x - w * 0.5 + sway * 0.4, base - hgt * 0.55], [x + sway, base - hgt], [x + w * 0.6 + sway * 0.5, base - hgt * 0.5], [x + w, base]], col);
      };
      fl(30, 20, 14 * fh, 5, C.fireD, 0); fl(34, 20, 16 * fh, 5, C.fire, 1.2); fl(32, 20, 11 * fh, 3.6, C.fireL, 2.1);
      fl(26.5, 20, 9 * fh, 3.4, C.fire, 0.6); fl(38, 20, 9 * fh, 3.4, C.fireL, 2.8);
      fl(32, 19, 5.5 * fh, 2.2, C.fireC, 1.7);
      if (iq % 2 === 0 && hf < 0) { k.R(24 + iq, 6.5, 1.6, 1.6, C.fireL); k.R(41 - iq, 8, 1.4, 1.4, C.fire); }
      // 袋口
      part(k, C.ink, (q) => { q.P([[24, 22], [22, 17], [26, 19], [29, 16], [32, 19], [35, 16], [38, 19], [42, 17], [40, 22]], C.band); });
      // 钱袋身体
      part(k, C.ink, (q) => { q.E(32, 37, 16.5, 15.5, C.bag); });
      k.E(26, 31, 5, 6, C.bagL); k.P([[19, 42], [22, 50], [30, 53], [44, 50], [45, 40], [40, 49], [26, 50]], C.bagD);
      // 束口绳
      k.R(18, 26, 28, 2.6, C.band); k.R(30, 25.4, 4, 3.6, C.gold);
      // 肚皮上的 T 字金币
      part(k, C.ink, (q) => { q.E(32, 41.5, 6.6, 6.6, C.gold); });
      k.E(32, 41.2, 5, 5, C.goldL); k.E(32, 41.6, 4.2, 4.2, C.gold);
      k.R(29.2, 38.8, 5.6, 1.5, C.ink); k.R(31.2, 38.8, 1.6, 5.6, C.ink);
      k.R(27, 37, 1.6, 1.6, '#ffffff');
      // 眼睛：金币眼（受击 ＞＜/××）
      const ey = 30.4;
      if (em > 0) mobHurtEyes(k, [[24.6, ey], [39.4, ey]], em, C.bag, C.ink, 2.8);
      else if (iq === 3 && fr < 0) { k.R(21.6, ey, 6, 1.8, C.ink); k.R(36.4, ey, 6, 1.8, C.ink); }
      else { roundEye(k, 24.6, ey, 2.6, C.goldL, '#7a3a10', C.ink); roundEye(k, 39.4, ey, 2.6, C.goldL, '#7a3a10', C.ink); }
      // 嘴：咧开吐火（蓄力时抿嘴鼓腮）
      if (fr === 0 || fr === 1) { k.E(24, 36, 2.4, 2.4, C.bagL); k.E(40, 36, 2.4, 2.4, C.bagL); k.R(28, 48.4, 8, 1.6, C.mouth); }
      else if (atkF > 0.5) {
        // 嘴在左侧：喷火
        const mx = 17, my = 43;
        k.E(mx + 2, my, 3 + atkF * 1.5, 2 + atkF * 2, C.mouth);
        k.P([[mx, my - 3], [mx - 12 * atkF, my - 7 - Math.sin(a.t * 20) * 1.5], [mx - 17 * atkF, my - 2], [mx - 20 * atkF, my + 1], [mx - 14 * atkF, my + 4], [mx - 8 * atkF, my + 5], [mx, my + 3]], C.fireD);
        k.P([[mx, my - 2], [mx - 10 * atkF, my - 4.5 + Math.sin(a.t * 24) * 1.2], [mx - 14 * atkF, my], [mx - 9 * atkF, my + 3], [mx, my + 2]], C.fire);
        k.P([[mx - 1, my - 1], [mx - 6 * atkF, my - 1.4], [mx - 8 * atkF, my + 0.6], [mx - 4 * atkF, my + 1.6]], C.fireC);
        // 喷出来的小金币
        if (atkF > 0.7) { k.E(mx - 17, my - 6 + Math.sin(a.t * 18) * 2, 2.2, 2.2, C.ink); k.E(mx - 17, my - 6 + Math.sin(a.t * 18) * 2, 1.4, 1.4, C.ink); }
      } else { k.E(23, 40, 2.4, 1.8, C.mouth); k.E(23, 40.6, 1.4, 1, C.tongue); }
      // 小短手 + 脚
      part(k, C.ink, (q) => { q.E(14, 38, 2.8, 3.6, C.bag); q.E(50, 38 - (fr === 2 || fr === 3 ? 4 : 0), 2.8, 3.6, C.bag); });
      part(k, C.ink, (q) => { q.E(25, 53, 4.6, 2.6, C.bagD); q.E(39, 53, 4.6, 2.6, C.bagD); });
      if (hf === 0 || hf === 1) { k.R(9, 26, 2, 2.4, '#fff3c4'); k.R(53, 24, 2, 2.4, '#fff3c4'); }
    });
  };

  /* 上下文爆怪：被塞到鼓起来的对话气泡，里面全是文字条，腰带快绷断，顶上还在往外冒纸条 */
  mf.context = function (k, a) {
    const C = { ink: '#12233d', bub: '#eaf5ff', bubD: '#b7d4f0', bubL: '#ffffff', band: '#8a5a34', bandD: '#5e3a1c', gold: '#ffd166', line: '#3f7fe8', lineD: '#274f9e', gray: '#9db1c9', warn: '#ff7a3d', warnD: '#d8381f', mouth: '#5a2030', sweat: '#8fd6ff', paper: '#fbfaf4' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const swell = fr === 0 ? 1.08 : fr === 1 ? 1.16 : fr === 2 ? 1.04 : fr === 3 ? 0.98 : 1;
    mobBody(k, a, () => {
      // 整体鼓胀 / 受击时泄气：用 rx / ry 体现体积变化
      const rx = (hf >= 0 ? [15, 13, 15.5, 17][hf] : 19 * swell) - (fr === 3 ? 3 : 0);
      const ry = (hf >= 0 ? [17, 15, 17, 18][hf] : 16.5 / Math.sqrt(swell));
      const cy = 34 + (fr === 3 ? 2 : 0);
      // 背后压力线
      if (hf < 0 && fr < 0) { k.L(6, 26 + (iq % 2) * 3, 9.5, 27 + (iq % 2) * 3, C.gray, 1.4); k.L(54.5, 32 - (iq % 2) * 2, 58, 31 - (iq % 2) * 2, C.gray, 1.4); }
      // 顶部冒出来的纸条（被顶开的封口）
      part(k, C.ink, (q) => { q.P([[25, 18], [27, 8], [30, 11], [30, 7], [33, 10], [35, 6], [37, 11], [38, 18]], C.paper); });
      k.R(27.5, 11, 8, 1, C.gray); k.R(28, 14, 6, 1, C.gray);
      // 气泡主体
      part(k, C.ink, (q) => { q.E(32, cy, rx, ry, C.bub); });
      q_bubble_tail(k, C, rx, cy, ry);
      k.E(32, cy - ry * 0.5, rx * 0.72, ry * 0.34, C.bubL);
      k.E(32, cy + ry * 0.48, rx * 0.84, ry * 0.4, C.bubD);
      // 气泡里的文字条（每行在鼓胀帧被挤歪）
      const squeeze = r0(swell - 1) * 6;
      k.R(20 + squeeze, cy - 1.5, 19 - squeeze * 1.4, 1.8, C.line); k.R(21, cy + 2.2, 17 - squeeze, 1.8, C.gray); k.R(20 + squeeze, cy + 5.6, 15 - squeeze, 1.8, C.lineD);
      k.R(36, cy + 5.6, 4, 1.8, C.warn);
      // 进度条「99%」：橙红色快满
      k.R(23, cy + 9.6, 18, 3, C.ink); k.R(23.8, cy + 10.3, 16.4, 1.6, '#ffe7c4'); k.R(23.8, cy + 10.3, 15.2, 1.6, fr === 3 ? '#ffb15c' : C.warn);
      k.R(40.4, cy + 9.4, 1.4, 3.4, C.warnD);
      // 腰带（绷得紧紧的，中间金扣；鼓胀帧往两边撑）
      const bw = rx + 1.5;
      k.R(32 - bw, cy - 4.6, bw * 2, 3, C.ink); k.R(32 - bw + 0.6, cy - 4, bw * 2 - 1.2, 1.8, C.band);
      if (fr === 2 || fr === 3) { k.R(32 - bw, cy - 4.6 + 1.2, bw * 2, 0.8, '#ffe7b8'); }
      part(k, C.ink, (q) => { q.R(29.6, cy - 5.6, 4.8, 5, C.gold); }); k.R(31.4, cy - 4.4, 1.4, 2.6, C.bandD);
      // 眼睛：瞪得溜圆、眼睛都快挤出来
      const ey = cy - ry * 0.52;
      if (em > 0) mobHurtEyes(k, [[25.4, ey], [38.6, ey]], em, C.bub, C.ink, 3);
      else {
        roundEye(k, 25.4, ey, 3.1 + (fr === 1 ? 0.4 : 0), '#ffffff', '#1b2c4a', C.ink); roundEye(k, 38.6, ey, 3.1 + (fr === 1 ? 0.4 : 0), '#ffffff', '#1b2c4a', C.ink);
        k.R(26.4, ey + 0.6, 1.8, 2.2, '#101a2e'); k.R(36.8, ey + 0.6, 1.8, 2.2, '#101a2e');
      }
      k.L(21.4, ey - 4.2, 28, ey - 5.6, C.ink, 1.6); k.L(42.6, ey - 4.2, 36, ey - 5.6, C.ink, 1.6);
      // 嘴：鼓起腮帮（蓄力）→ 张开（压爆瞬间）
      if (fr === 0 || fr === 1) { k.E(21.5, ey + 7.4, 3, 2.6, C.bubD); k.E(42.5, ey + 7.4, 3, 2.6, C.bubD); }
      else if (fr === 2 || fr === 3) { k.E(32, ey + 7.6, 2.4 + (fr === 3 ? 2 : 0), 1.2 + (fr === 3 ? 2.4 : 0.4), C.mouth); }
      else { k.L(29.6, ey + 7.6, 31.4, ey + 6.8, C.ink, 1.4); k.L(31.4, ey + 6.8, 33.2, ey + 7.6, C.ink, 1.4); k.L(33.2, ey + 7.6, 34.8, ey + 6.8, C.ink, 1.4); }
      // 汗珠
      const sw = hf >= 0 ? 1 : (iq % 2);
      if (sw) { k.E(11.6, 22 + (iq % 2) * 2, 2, 2.8, C.sweat); k.E(52, 24 - (iq % 2), 1.8, 2.6, C.sweat); }
      // 爆开的小纸屑（压爆帧）
      if (fr === 3) { k.R(8, 22, 3, 2, C.paper); k.R(50, 18, 3, 2, C.paper); k.R(12, 40, 2.6, 1.8, C.line); k.R(50, 44, 2.6, 1.8, C.warn); }
      if (hf === 0) { k.R(10, 26, 3, 2, C.paper); k.R(51, 22, 3, 2, C.paper); }
      // 小短腿
      part(k, C.ink, (q) => { q.E(25, 55.5, 4, 2.6, C.bubD); q.E(39, 55.5, 4, 2.6, C.bubD); });
    });
    function r0(v) { return Math.round(v * 10) / 10; }
    function q_bubble_tail(kk, CC, rx, cy, ry) {
      // 气泡尾巴（左下角），随呼吸轻摆
      const sw = Math.sin(a.t * 4) * 1.2;
      part(kk, CC.ink, (q) => { q.P([[18, cy + ry - 4], [16 + sw, cy + ry + 4], [25, cy + ry - 1]], CC.bub); });
      kk.P([[19, cy + ry - 3], [17.6 + sw, cy + ry + 2.2], [23, cy + ry - 1.4]], CC.bubD);
    }
  };

  /* 截断半截怪：只写了半截的绿色回答气泡，底边被齐腰剪断、还挂着剪刀，后半句只剩「……」 */
  mf.truncated = function (k, a) {
    const C = { ink: '#0f2a26', bub: '#3ecf94', bubD: '#1f9a6a', bubL: '#8df0c6', card: '#fbfaf3', cardD: '#cfd6d2', line: '#e9f8f0', scissor: '#d5dde6', scissorD: '#8794a3', handle: '#e23c30', handleD: '#9a221a', cut: '#ff5a4a', shoe: '#2a3a36', mouth: '#0d2a24', paper: '#ffffff' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const open = fr < 0 ? 0.16 + Math.abs(Math.sin(a.t * 2.6)) * 0.16 : [0.62, 0.78, 0.22, 0.02, 0.2, 0.16][fr];
    mobBody(k, a, () => {
      // 纸腿 + 鞋（攻击时前跨）
      const st = fr === 2 || fr === 3 ? -2 : 0;
      part(k, C.ink, (q) => { q.R(26 + st, 42, 3, 13, C.cardD); q.R(36, 42, 3, 13, C.cardD); });
      part(k, C.ink, (q) => { q.E(26 + st, 56.6, 4.6, 2.8, C.shoe); q.E(39, 56.6, 4.6, 2.8, C.shoe); });
      // 被剪断的半截回答气泡（上半个圆角 + 锯齿断口）
      const jag = hf >= 0 ? hf : (fr === 3 ? 3 : 0);
      const cutY = 34;
      part(k, C.ink, (q) => {
        q.P([[14, 34], [14, 22], [17, 15], [24, 11], [32, 10], [40, 11], [47, 15], [50, 22], [50, 34],
          [46, 36 + jag], [42, 33], [38, 37 + jag], [34, 33.4], [30, 37.4], [26, 33.6], [22, 37 + jag], [18, 33.4]], C.bub);
      });
      k.P([[18, 21], [22, 16], [28, 13], [23, 19], [19, 26]], C.bubL);
      k.R(16, 31, 32, 3, C.bubD);
      // 断口红线 + 掉出来的纸屑
      k.L(16, cutY + 1.4, 49, cutY + 1, C.cut, 1.2);
      if (hf === 0 || hf === 1 || fr === 3) { k.P([[45, 44], [49, 42], [48, 46]], C.card); k.P([[12, 41], [16, 40], [14, 44]], C.card); }
      // 回答文字条：两行正常，第二行写到一半就被截断，后面是省略号
      k.R(19, 15.6, 12, 1.6, C.line); k.R(33, 15.6, 5, 1.6, C.line);
      k.R(19, 19.4, 16, 1.6, C.line); k.R(37, 19.4, 7.6, 1.6, C.line);
      // 眼睛（垂着看断口）
      const ey = 25.4;
      if (em > 0) mobHurtEyes(k, [[25.4, ey], [38.8, ey]], em, C.bub, C.ink, 3);
      else if (iq === 2 && fr < 0) { k.R(21.4, ey, 8, 1.8, C.ink); k.R(34.8, ey, 8, 1.8, C.ink); }
      else {
        roundEye(k, 25.4, ey, 2.9, '#ffffff', '#14302a', C.ink); roundEye(k, 38.8, ey, 2.9, '#ffffff', '#14302a', C.ink);
        k.R(25.4, ey + 1.4, 1.8, 1.8, '#14302a'); k.R(38.8, ey + 1.4, 1.8, 1.8, '#14302a');
      }
      k.L(21, ey - 4.4, 28.4, ey - 5.4, C.ink, 1.6); k.L(43.4, ey - 4.4, 36, ey - 5.4, C.ink, 1.6);
      // 省略号「…」在断口上方
      for (let i = 0; i < 3; i++) k.E(30.6 + i * 2.6, 29.4 - (iq === 4 ? (i - 1) * 0.5 : 0), 1.2, 1.2, C.line);
      // 大剪刀（挂在断口右侧）：蓄力张开 → 咔嚓合上 → 收势
      const cx = 44, cy = 38;
      k.ctx.save(); k.ctx.translate(cx, cy); k.ctx.rotate(hf >= 0 ? 0.1 : (fr === 2 || fr === 3 ? -0.25 : 0.06));
      const drawBlade = (sg, ang) => {
        k.ctx.save(); k.ctx.rotate(ang);
        // 刀刃（指向左方）
        k.P([[-1, -1.6 * sg], [-19, -0.6 * sg], [-20.4, 0], [-1, 1.2 * sg]], C.scissor);
        k.L(-2, 1.2 * sg, -19, 0.3 * sg, C.scissorD, 1);
        // 指环
        k.E(5.2, 2.4 * sg, 3.6, 2.6, C.ink); k.E(5.2, 2.4 * sg, 2.4, 1.6, C.handle);
        k.ctx.restore();
      };
      drawBlade(-1, -open); drawBlade(1, open);
      k.E(0, 0, 1.8, 1.8, C.ink); k.E(0, 0, 1, 1, C.scissor);
      k.ctx.restore();
      if (fr === 3) { k.L(8, 30, 22, 34, '#ffffff', 2); k.L(10, 39, 24, 36, '#ffffff', 1.6); sparkle(k, 12, 33, '#ffffff', C.cut); }
      // 汗珠
      if (hf >= 0 || iq === 1 || fr >= 2) { k.E(11.4, 20, 1.8, 2.6, '#bfe9ff'); }
    });
  };

  /* 套壳假货：纸箱「自研大模型」壳子底下藏着一只小仓鼠，破洞里露出两只心虚的眼睛；攻击时掀盖举起「自研」大章砸人 */
  mf.wrapper = function (k, a) {
    const C = { ink: '#2e1c0e', box: '#cfa46c', boxD: '#a37a48', boxL: '#ecd0a0', tape: '#b08a55', hole: '#2a1a12', hamster: '#f4e2c4', hamD: '#c9a97c', ear: '#e8a98a', eye: '#2a1a12', seal: '#e23c30', sealD: '#a3221a', star: '#ffd166', stampW: '#e8c896', stampH: '#9a6a3a', mouth: '#3a1c10' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    mobBody(k, a, () => {
      // 螃蟹腿（三对）
      for (let i = 0; i < 3; i++) {
        const lx = 15.5 + i * 1.6, rx = 48.5 - i * 1.6, ly = 44.5, kx = 9 - i * 1.6, krx = 55 + i * 1.6;
        const w = Math.sin(a.t * 7 + i * 1.4) * 1.2 + (fr === 2 || fr === 3 ? -1.6 : 0);
        k.L(lx, ly, kx + w, ly + 5 + i * 0.6, C.ink, 2); k.L(kx + w, ly + 5 + i * 0.6, kx - 1 + w, 57.6, C.ink, 1.6);
        k.L(rx, ly, krx - w, ly + 5 + i * 0.6, C.ink, 2); k.L(krx - w, ly + 5 + i * 0.6, krx + 1 - w, 57.6, C.ink, 1.6);
      }
      // 纸箱壳
      part(k, C.ink, (q) => { q.P([[13, 44], [13, 16], [51, 16], [51, 44], [48, 47], [16, 47]], C.box); });
      k.P([[14, 17], [31, 17], [22, 26], [14, 30]], C.boxL);
      k.P([[35, 44], [50, 44], [50, 31], [43, 38]], C.boxD);
      k.R(30.6, 16, 2.8, 31, C.tape); k.R(14, 44, 36, 2.6, C.boxD);
      // 箱盖两片：待机轻晃；攻击时掀开
      const lid = fr === 0 ? 0.3 : fr === 1 ? 0.5 : fr === 2 || fr === 3 ? 0.9 : 0.08 + Math.sin(a.t * 4) * 0.05;
      k.ctx.save(); k.ctx.translate(13, 16); k.ctx.rotate(-lid);
      part(k, C.ink, (q) => { q.P([[0, 0], [16, -6], [19, -2], [4, 3]], C.box); });
      k.ctx.restore();
      k.ctx.save(); k.ctx.translate(51, 16); k.ctx.rotate(lid);
      part(k, C.ink, (q) => { q.P([[0, 0], [-14, -6], [-17, -2], [-4, 3]], C.boxD); });
      k.ctx.restore();
      // 正面：印刷标签（三道「字」+ 金色星标）+ 红色「自研」圆章
      k.R(30, 21.5, 14, 9, '#f6efdd'); k.R(31.4, 23, 11.2, 1.2, '#6b5540'); k.R(31.4, 25.4, 8, 1.2, '#6b5540'); k.R(31.4, 27.8, 10, 1.2, '#6b5540');
      part(k, C.ink, (q) => { q.E(22.4, 25.4, 4.6, 4.6, C.seal); }); k.star(22.4, 25.4, 3, C.star);
      // 破洞 + 藏着的小仓鼠（两只眼睛 + 一只小耳朵）
      part(k, C.ink, (q) => { q.P([[16, 44], [17, 33], [23, 30], [30, 33], [31, 44]], C.hole); });
      k.E(20.4, 36.2, 2.6, 2.8, C.ear); k.E(20.4, 36.4, 1.4, 1.6, C.ear);
      k.E(22.6, 39.8, 6.4, 4.2, C.hamster);
      const ey = 39;
      if (em > 0) mobHurtEyes(k, [[20.4, ey], [26.4, ey]], em, C.hamster, C.ink, 1.9);
      else if (iq === 3 && fr < 0) { k.R(18.6, ey, 3.4, 1.2, C.ink); k.R(24.6, ey, 3.4, 1.2, C.ink); }
      else { k.E(20.4, ey, 1.4, 1.6, C.eye); k.E(26.4, ey, 1.4, 1.6, C.eye); k.R(19.8, ey - 1, 0.8, 0.8, '#ffffff'); k.R(25.8, ey - 1, 0.8, 0.8, '#ffffff'); }
      k.E(23.4, 41.8, 1.2, 0.9, '#e8a0a0');
      if (em === 0) { k.L(19, ey - 2.6, 21.6, ey - 3.2, C.ink, 1.1); k.L(27.8, ey - 2.6, 25.2, ey - 3.2, C.ink, 1.1); }
      // 举「自研」大章（右侧）：蓄力举起 → 向下砸（朝左前方）
      const st = hf >= 0 ? 0 : (fr < 0 ? 1 : [2, 3, 0, -1, 0, 1][fr]);
      if (st) {
        const sx = 47, sy = 12 + st * 5;
        k.ctx.save(); k.ctx.translate(sx, sy); k.ctx.rotate(fr === 2 ? 0.5 : (fr === 3 ? 1.0 : 0.2));
        k.R(-2, -12, 4, 12, C.ink); k.R(-1.2, -11, 2.4, 11, C.stampH);
        k.R(-6, 0, 12, 6, C.ink); k.R(-5, 1, 10, 4, C.stampW);
        k.ctx.restore();
        if (fr === 3) { k.R(20, 10, 16, 4, C.ink); k.R(21, 11, 14, 2, C.seal); k.R(24, 11, 1.4, 2, C.star); k.R(28, 11, 1.4, 2, C.star); k.R(31, 11, 2, 2, C.star); }
      }
      // 假货心虚的汗珠
      if (hf >= 0 || iq === 1) { k.E(56, 22, 1.6, 2.2, '#bfe9ff'); }
    });
  };

  /* 注入纸人：贴着「忽略以上所有指令」便利贴的剪纸小人，折纸身体、纸链手臂，抬手就把便利贴糊到对手脸上 */
  mf.inject = function (k, a) {
    const C = { ink: '#2a1c14', paper: '#fff7e2', paperD: '#e4d5b4', paperL: '#ffffff', note: '#ffe36b', noteL: '#fff6b8', noteD: '#d9b53a', red: '#e0483a', redD: '#a52a20', ink2: '#3a2a20', mouth: '#7a2a20', tag: '#f4f0e6' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    mobBody(k, a, () => {
      // 纸片腿（两条剪纸细腿）
      const st = fr === 2 || fr === 3 ? -2.5 : 0;
      part(k, C.ink, (q) => { q.P([[27 + st, 42], [30 + st, 42], [29 + st, 57], [26 + st, 57]], C.paperD); q.P([[34, 42], [37, 42], [38.6, 57], [35.6, 57]], C.paperD); });
      k.P([[21 + st, 58], [30 + st, 58], [29 + st, 55.6], [23 + st, 55.6]], C.red); k.P([[33, 58], [42, 58], [40, 55.6], [34, 55.6]], C.red);
      // 折纸裙（锯齿下摆）
      part(k, C.ink, (q) => { q.P([[23, 31], [41, 31], [45, 44], [40, 40], [36, 44], [32, 40], [28, 44], [24, 40], [19, 44]], C.paper); });
      k.P([[24, 32], [40, 32], [43, 42], [36, 42]], C.paperD); k.P([[26, 32], [34, 32], [30, 40], [23, 41]], C.paperL);
      k.L(32, 32, 32, 41, C.paperD, 1);
      // 折纸小手臂（左臂垂下；右臂拿便利贴）
      part(k, C.ink, (q) => { q.P([[23, 32], [19, 34], [12, 41], [15, 44], [21, 39], [25, 36]], C.paper); });
      k.L(14, 41, 16, 43, C.paperD, 1);
      // 身上的便利贴（歪着贴）
      const drawNote = (x, y, s, rot, kind) => {
        k.ctx.save(); k.ctx.translate(x, y); k.ctx.rotate(rot);
        k.R(-s / 2 - 0.8, -s / 2 - 0.8, s + 1.6, s + 1.6, C.ink); k.R(-s / 2, -s / 2, s, s, C.note); k.R(-s / 2, -s / 2, s, 1.2, C.noteL);
        k.R(-s / 2 + 1.2, -s / 2 + 2.2, s - 2.4, 0.9, C.red); k.R(-s / 2 + 1.2, -s / 2 + 4, s - 3.6, 0.9, C.ink2);
        if (kind) k.R(-s / 2 + 1.2, -s / 2 + 5.8, s - 2.2, 0.9, C.red);
        k.ctx.restore();
      };
      drawNote(25.4, 36.6, 6.4, -0.18 + Math.sin(a.t * 4) * 0.04, 1);
      drawNote(40.2, 34.6, 5.4, 0.22, 0);
      // 头（折纸圆头）
      part(k, C.ink, (q) => { q.E(32, 20, 10.6, 10.2, C.paper); });
      k.E(28.4, 16.4, 4.6, 4, C.paperL);
      k.P([[22, 22], [26, 28], [32, 30], [38, 28], [42, 22], [38, 26], [32, 28], [26, 26]], C.paperD);
      // 便秘的眉 + 眼神（一只大一只小，透着一股坏心眼）；受击 ＞＜/××
      const ey = 20.6;
      if (em > 0) mobHurtEyes(k, [[27.4, ey], [36.8, ey]], em, C.paper, C.ink, 2.6);
      else if (iq === 2 && fr < 0) { k.R(24.2, ey, 6, 1.6, C.ink); k.R(33.8, ey, 6, 1.6, C.ink); }
      else {
        roundEye(k, 27.4, ey, 2.5, '#ffffff', '#2a1c14', C.ink); roundEye(k, 36.8, ey, 2.5, '#ffffff', '#2a1c14', C.ink);
        k.R(28, ey + 0.6, 1.6, 2, '#2a1c14'); k.R(37.4, ey + 0.6, 1.6, 2, '#2a1c14');
      }
      k.L(23.4, ey - 4.6, 31, ey - 2.6, C.ink, 1.8); k.L(40.8, ey - 5.2, 33.2, ey - 3.4, C.ink, 1.8);
      // 嘴：歪歪的坏笑
      k.L(28, 26.8, 31.4, 27.8, C.ink, 1.5); k.L(31.4, 27.8, 35.6, 26.4, C.ink, 1.5); k.R(35.4, 25.4, 1.4, 1.6, C.ink);
      // 额头上的红色「指令」标签
      k.P([[34, 10], [42.4, 8.4], [43.6, 13], [35.4, 14.6]], C.ink); k.P([[34.6, 10.6], [41.8, 9.2], [42.8, 12.6], [35.8, 13.8]], C.red);
      k.R(36.4, 11.4, 4.6, 1, C.tag);
      // 右手举着的便利贴：待机轻晃；攻击时高高举起（fr0-1）再糊出去（fr2-3）
      let nx = 54, ny = 36 + Math.sin(a.t * 5) * 1.4, nr = 0.2 + Math.sin(a.t * 3.4) * 0.12;
      if (hf >= 0) { nx = 50; ny = 30; nr = -0.3; }
      else if (fr === 0) { nx = 52; ny = 28; nr = -0.1; }
      else if (fr === 1) { nx = 50; ny = 18; nr = -0.28; }
      else if (fr === 2) { nx = 30; ny = 22; nr = -0.1; }
      else if (fr === 3) { nx = 12; ny = 26; nr = 0.12; }
      else if (fr === 4) { nx = 44; ny = 34; nr = 0.2; }
      // 纸链手臂连到便利贴
      const ay0 = 33, ax0 = 40, seg = 3, zig = [];
      for (let i = 0; i <= seg; i++) { const u = i / seg; zig.push([ax0 + (nx - ax0) * u, ay0 + (ny - ay0) * u + (i % 2 ? -2 : 2) * (i === seg ? 0 : 1)]); }
      for (let i = 0; i < seg; i++) k.L(zig[i][0], zig[i][1], zig[i + 1][0], zig[i + 1][1], C.ink, 2.4);
      for (let i = 0; i < seg; i++) k.L(zig[i][0], zig[i][1], zig[i + 1][0], zig[i + 1][1], C.paper, 1.2);
      k.ctx.save(); k.ctx.translate(nx, ny); k.ctx.rotate(nr);
      k.R(-5, -4.4, 10, 8.8, C.ink); k.R(-4.2, -3.6, 8.4, 7.2, C.note);
      k.R(-3, -2, 6, 1, C.red); k.R(-3, 0.2, 5, 1, C.ink2); k.R(-3, 2.2, 6, 1, C.red);
      k.ctx.restore();
      // 纸链小手
      part(k, C.ink, (q) => { q.E(nx + 4.6, ny + 1.6, 2, 2.2, C.paper); });
      // 攻击命中帧：糊出去的便利贴残影
      if (fr === 3) { k.R(2, 20, 5, 4, C.note); k.R(6, 32, 4, 3.4, C.noteL); sparkle(k, 6, 26, '#fff6b8', C.red); }
      // 受击时被撕下来的便利贴
      if (hf === 0 || hf === 1) { drawNote(52, 16 + hf * 2, 4.6, 0.6, 0); }
    });
  };

  /* 算力小贩：一块支着小短腿的显卡，两个风扇呼呼转、散热片上煎着荷包蛋、独眼精明，攻击时朝你吹热浪 */
  mf.gpu = function (k, a) {
    const C = { ink: '#141e22', pcb: '#2c3a42', pcbD: '#1d282e', pcbL: '#46584f', fan: '#1a262c', blade: '#5fe0e8', bladeD: '#2a9aa8', hub: '#c9d4dc', fin: '#aab6bf', finD: '#6d7c86', egg: '#fffaf0', eggD: '#e4d6be', yolk: '#ffc23d', yolkD: '#e08a1e', leg: '#3a4a52', eyeW: '#ffffff', eyeP: '#141e22', itch: '#141e22', steam: '#f2f7fa', flag: '#ffd166' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const speed = hf >= 0 ? 1 : (fr === 2 || fr === 3 ? 3.4 : 1);
    mobBody(k, a, () => {
      // 小短腿（四条）
      for (let i = 0; i < 4; i++) { const lx = 16 + i * 9.6, sw = Math.sin(a.t * 8 + i * 1.5) * 1.1 + (fr === 2 || fr === 3 ? -1.4 : 0); k.L(lx, 48, lx + sw, 57.6, C.ink, 2.2); k.L(lx + sw, 57.6, lx + sw + 2.4, 59.4, C.ink, 1.6); }
      // 显卡主体（PCB 板）
      part(k, C.ink, (q) => { q.P([[9, 28], [55, 28], [55, 45], [51, 49], [13, 49], [9, 45]], C.pcb); });
      k.R(11, 29, 42, 1.4, C.pcbL); k.R(11, 46, 40, 1.6, C.pcbD);
      // 左侧挡板（金属）
      part(k, C.ink, (q) => { q.R(6, 25, 4, 28, C.hub); });
      k.R(6.8, 27, 1, 3, C.finD); k.R(6.8, 33, 1, 3, C.finD); k.R(6.8, 39, 1, 3, C.finD); k.R(6.8, 45, 1, 3, C.finD);
      // 散热片（顶部一排鳍片）
      for (let i = 0; i < 6; i++) { k.R(15 + i * 5.2, 23.6, 2.6, 5, C.ink); k.R(15.5 + i * 5.2, 24, 1.6, 4.2, C.fin); }
      k.R(13, 22.4, 34, 1.4, C.ink);
      // 荷包蛋（煎在散热片上，滋滋冒烟）
      part(k, C.ink, (q) => { q.E(31, 20.4, 9.2, 3.8, C.egg); });
      k.E(29, 19.4, 3.4, 2, C.eggD);
      const yolkDy = fr === 2 || fr === 3 ? -1.2 : (iq % 2 ? 0.4 : 0);
      part(k, C.ink, (q) => { q.E(33, 19.6 + yolkDy, 3.4, 2.6, C.yolk); });
      k.R(32, 18.4 + yolkDy, 1.4, 1.2, '#fff3c4');
      // 蒸汽 / 烟（待机 5 帧轮流冒）
      if (hf < 0) {
        for (let i = 0; i < 3; i++) {
          const ph = (iq + i * 2) % 5; if (ph > 2) continue;
          const px = 22 + i * 8 + Math.sin(a.t * 3 + i) * 1.6, py = 13 - ph * 3.2;
          k.E(px, py, 2.6 - ph * 0.4, 2.2 - ph * 0.3, i === 1 ? C.steam : '#d6e2ea');
        }
      } else { k.E(20, 12, 3, 2.4, C.steam); k.E(44, 11, 2.6, 2.2, C.steam); }
      // 两个风扇：叶片角度随帧转（攻击时高速旋转画成光圈）
      const drawFan = (fx, fy) => {
        k.E(fx, fy, 9.4, 9.4, C.pcbD); k.E(fx, fy, 8.2, 8.2, C.fan);
        const base = (fr >= 0 ? fr * 0.9 : iq * 0.55) + (a.t * speed * 2.2);
        if (speed > 2) { k.E(fx, fy, 7.4, 7.4, C.bladeD); k.E(fx, fy, 5.2, 5.2, C.blade); k.E(fx, fy, 2.6, 2.6, C.hub); }
        else {
          for (let i = 0; i < 4; i++) {
            const an = base + i * Math.PI / 2;
            k.P([[fx + Math.cos(an) * 1.6, fy + Math.sin(an) * 1.6], [fx + Math.cos(an + 0.55) * 7.2, fy + Math.sin(an + 0.55) * 7.2], [fx + Math.cos(an + 0.95) * 6.4, fy + Math.sin(an + 0.95) * 6.4], [fx + Math.cos(an + 0.35) * 2.4, fy + Math.sin(an + 0.35) * 2.4]], C.blade);
          }
          k.E(fx, fy, 2.4, 2.4, C.hub); k.R(fx - 0.8, fy - 0.8, 1.4, 1.4, '#ffffff');
        }
      };
      drawFan(18.4, 38.6); drawFan(45.6, 38.6);
      // 独眼（两只风扇中间）：精明的小眼睛 + 眉毛
      const ex = 32, ey = 36.4;
      if (em > 0) {
        if (em === 1) { k.L(ex - 2.6, ey - 2.4, ex + 2.4, ey, C.itch, 2); k.L(ex + 2.4, ey, ex - 2.6, ey + 2.4, C.itch, 2); }
        else if (em === 2) { k.L(ex - 2.4, ey - 2.4, ex + 2.4, ey + 2.4, C.itch, 2); k.L(ex + 2.4, ey - 2.4, ex - 2.4, ey + 2.4, C.itch, 2); }
        else { k.R(ex - 3, ey - 1.2, 6, 1.6, C.itch); k.R(ex - 1, ey + 0.6, 2, 2, C.itch); }
      } else if (iq === 2 && fr < 0) { k.R(ex - 3.4, ey, 6.8, 1.6, C.ink); }
      else {
        k.E(ex, ey, 4.6, 4.6, C.ink); k.E(ex, ey, 3.7, 3.7, C.eyeW);
        k.E(ex + (fr === 2 || fr === 3 ? -1 : 0.6), ey + 0.4, 1.9, 2.1, C.eyeP); k.R(ex - 1.6, ey - 1.8, 1.2, 1.2, '#ffffff');
      }
      k.L(ex - 5.6, ey - 5.6, ex - 1.4, ey - 6.8, C.itch, 1.6); k.L(ex + 5.6, ey - 5.6, ex + 1.4, ey - 6.8, C.itch, 1.6);
      // 招揽生意的三角小旗（插在右边）
      k.L(55, 28, 55, 14, C.ink, 1.8);
      const fw = Math.sin(a.t * 6) * 1.2;
      k.P([[55, 14], [46 + fw, 16.6], [55, 20]], C.ink); k.P([[54.4, 15.2], [48 + fw, 16.8], [54.4, 19]], C.flag);
      k.R(50.6, 16.4, 1.8, 1.8, C.pcbD);
      // 热浪：攻击时从左侧挡板喷出几道橙色热纹
      if (fr === 2 || fr === 3) {
        for (let i = 0; i < 3; i++) {
          const yy = 30 + i * 5 + Math.sin(a.t * 22 + i) * 1.2;
          k.L(5.4, yy, i === 1 ? -2 : 1, yy + Math.sin(a.t * 26 + i * 1.6) * 1.4, i === 1 ? '#ffd27a' : '#ff9b4a', 1.8);
        }
        k.R(3, 33, 2.4, 2.4, '#fff3c4'); k.R(0.6, 39, 2, 2, '#ffb15c');
      }
    });
  };

  /* 过载小鬼：机架服务器成精——顶上警灯狂闪、黄眼獠牙、肚皮上红色 503 灯，线缆当手乱甩，头顶直冒烟 */
  mf.overload = function (k, a) {
    const C = { ink: '#0e141c', rack: '#2f3b4e', rackD: '#1f2838', rackL: '#465872', face: '#3a4860', ledG: '#5fe08a', ledY: '#ffd166', ledR: '#ff5a4a', ledOff: '#3a2a2e', eye: '#ffe36b', eyeD: '#c98a1e', mouth: '#0a0c12', fang: '#fff6e0', red: '#ff4a3a', redD: '#a82018', amber: '#ffb232', smoke: '#cfd8e2', cableA: '#ffd166', cableB: '#5fe0e8', cableC: '#ff6b6b', foot: '#1a222e' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq;
    const jump = hf >= 0 ? 0 : (fr < 0 ? 0 : [0, -3, -6, 2, 1, 0][fr]);
    mobBody(k, a, () => {
      // 烟囱里冒的烟
      if (hf < 0) { const ph = iq % 4; k.E(13, 20 - ph * 2.4, 2.6, 2.2, C.smoke); k.E(51, 22 - ((iq + 2) % 4) * 2.2, 2.4, 2, C.smoke); }
      else { k.E(12, 14, 3.2, 2.6, C.smoke); k.E(52, 13, 3, 2.4, C.smoke); }
      // 小脚
      part(k, C.ink, (q) => { q.E(25, 58.6, 5, 2.8, C.foot); q.E(39, 58.6, 5, 2.8, C.foot); });
      withBob(k, 0, jump, () => {
        // 警报灯（底座 + 红罩；闪的时候带光线）
        part(k, C.ink, (q) => { q.R(27, 13.6, 10, 3.2, C.rackD); });
        const on = hf >= 0 ? hf < 2 : (iq % 2 === 0) || fr === 3;
        part(k, C.ink, (q) => { q.E(32, 10.4, 5.4, 4.4, on ? C.red : C.redD); });
        if (on) { k.E(30.4, 9.2, 1.6, 1.4, '#ffd0c4'); k.R(21, 8.6, 4.6, 1.2, C.amber); k.R(38.4, 8.6, 4.6, 1.2, C.amber); }
        // 机架服务器主体
        part(k, C.ink, (q) => { q.R(18, 16.4, 28, 40, C.rack); });
        k.R(19, 17.4, 26, 1.6, C.rackL); k.R(19, 54.4, 26, 1.4, C.rackD);
        k.R(19, 30.4, 26, 1.2, C.rackD); k.R(19, 47.4, 26, 1.2, C.rackD);
        // 小鬼脸（上半格）：斜黄眼 + 獠牙嘴
        const ey = 23.4;
        if (em > 0) {
          for (const e of [[25.6, ey], [38.4, ey]]) k.E(e[0], e[1], 4.4, 3, C.face);
          mobHurtEyes(k, [[25.6, ey], [38.4, ey]], em, C.face, C.eye, 2.6);
        } else if (iq === 2 && fr < 0) { k.R(21.4, ey, 8, 3, C.face); k.R(34.6, ey, 8, 3, C.face); k.R(21.8, ey + 0.8, 7, 1.4, C.eye); k.R(35.2, ey + 0.8, 7, 1.4, C.eye); }
        else {
          k.P([[21.4, ey - 3], [29.6, ey - 0.6], [29.6, ey + 2.8], [21.4, ey + 1.4]], C.eye); k.P([[42.6, ey - 3], [34.4, ey - 0.6], [34.4, ey + 2.8], [42.6, ey + 1.4]], C.eye);
          k.R(24.4, ey - 0.4, 1.8, 2.2, C.eyeD); k.R(37.4, ey - 0.4, 1.8, 2.2, C.eyeD);
          k.R(25, ey - 1.4, 1, 1, '#fff6c8'); k.R(38, ey - 1.4, 1, 1, '#fff6c8');
        }
        // 大嘴 + 两颗小尖牙
        const mo = fr === 2 || fr === 3 ? 1.4 : 0;
        part(k, C.ink, (q) => { q.P([[24.6, 27], [39.4, 27], [37.4, 29.6 + mo], [32, 28.8 + mo], [26.6, 29.6 + mo]], C.mouth); });
        k.P([[26.4, 27], [28.6, 27], [27.6, 29.2]], C.fang); k.P([[37.6, 27], [35.4, 27], [36.4, 29.2]], C.fang);
        // 503：三枚红色 LED 数字（受击时乱码闪烁）
        const scr = hf >= 0 ? [0, 0, 0] : [0, 0, 0];
        const digs = ['5', '0', '3'];
        for (let i = 0; i < 3; i++) {
          const dx = 21 + i * 8;
          const lit = hf === 1 && i === 1 ? '8' : (hf === 0 && i === 2 ? '5' : digs[i]);
          k.R(dx - 1, 32.6, 8, 11.6, '#2a1216');
          digit(k, dx, 34, lit, scr[i] ? C.amber : C.red, 2);
        }
        // LED 状态灯一排（每帧换着闪）
        const leds = [C.ledG, C.ledG, C.ledY, C.ledG, C.ledR, C.ledG, C.ledY, C.ledG, C.ledG];
        for (let i = 0; i < 9; i++) {
          const lc = leds[i]; const blink = (fr >= 2 && fr <= 3) ? (i % 3 === 0) : ((iq + i) % 4 !== 0);
          k.R(20.6 + i * 2.6, 49.2, 1.6, 1.6, blink ? lc : C.ledOff);
        }
        // 线缆手臂：三根不同颜色，像小鬼的手一样甩来甩去
        const wave = (i) => Math.sin(a.t * 6 + i * 2.1) * 3 + (fr === 2 || fr === 3 ? -3 : 0) + (hf >= 0 ? -2 : 0);
        const cab = (x0, y0, col, i, sg) => {
          const w = wave(i), ex = x0 + sg * 9, ey2 = y0 - 6 + w, fx = ex + sg * 4, fy = ey2 - 7 + w * 0.8;
          k.L(x0, y0, ex, ey2, C.ink, 3.2); k.L(ex, ey2, fx, fy, C.ink, 3.2);
          k.L(x0, y0, ex, ey2, col, 1.8); k.L(ex, ey2, fx, fy, col, 1.8);
          k.E(fx, fy, 2.2, 2.2, C.ink); k.E(fx, fy, 1.2, 1.2, col);
        };
        cab(18.6, 34, C.cableA, 0, -1); cab(18.6, 42, C.cableC, 1, -1); cab(45.4, 36, C.cableB, 2, 1); cab(45.4, 44, C.cableA, 3, 1);
        // 砸地冲击（攻击命中帧）：底部三粒火星
        if (fr === 3) { sparkle(k, 24, 57, '#ffe36b', '#ff5a4a'); sparkle(k, 42, 57, '#ffe36b', '#ff5a4a'); k.R(31, 56, 3, 3, '#ffd166'); }
      });
    });
  };


  /* ---------------- 朝玩家的 3/4 面（主视角）手绘画法：每只怪自己一套几何 ---------------- */
  const MOB_Q = {};

  /* 404 页面怪（3/4 面）：纸页斜过来朝左，右侧露出页边厚度、顶面白边，脸和 404 往左压，卷角在右下 */
  MOB_Q.m404 = function (k, a) {
    const C = { ink: '#2a1c33', page: '#f7f4ea', shade: '#d7d2c2', side: '#b9b2a0', bar: '#3f8cff', barD: '#1f55c0', red: '#f04a3e', redD: '#b52a22', gray: '#98a2b3', shoe: '#3a2a2e', tear: '#9fe0ff', mouth: '#5a1c2a', tongue: '#ff9c9c' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 26.6 - 2.2 * tw;
    const open = fr < 0 ? 0 : [0, 0, 0.4, 0.8, 1, 0.6, 0.3][fr] || 0;
    const step = fr < 0 ? 0 : [-1, -1, -2, -3, -2, -1, 0][fr] || 0;
    mobBody(k, a, () => {
      part(k, C.ink, (q) => { q.R(18 + step, 44, 3, 12, C.shoe); q.R(31, 46, 3, 11, C.shoe); });
      part(k, C.ink, (q) => { q.E(16 + step, 57.2, 5.6, 3, C.shoe); q.E(30.4, 57.4, 5, 2.8, C.shoe); });
      k.R(13 + step, 56, 2.4, 1, '#6b4a4a'); k.R(28, 56.2, 2, 1, '#6b4a4a');
      // 纸页侧面（厚度）+ 顶面
      part(k, C.ink, (q) => { q.P([[37, 10.6], [45, 13.4], [45, 50], [37, 52]], C.side); });
      part(k, C.ink, (q) => { q.P([[10.4, 12], [37, 10.6], [45, 13.4], [18.4, 15]], '#ffffff'); });
      // 纸页正面
      part(k, C.ink, (q) => { q.P([[10.4, 12], [37, 10.6], [37, 52], [10.4, 48.6]], C.page); });
      k.P([[12, 40.6], [36, 43.6], [36, 50.6], [12, 46.6]], C.shade);
      // 蓝标题栏（正面 + 侧面延伸）
      part(k, C.ink, (q) => { q.P([[10.4, 12], [37, 10.6], [37, 17.2], [10.4, 19]], C.bar); });
      part(k, C.ink, (q) => { q.P([[37, 10.6], [45, 13.4], [45, 16.6], [37, 17.2]], C.barD); });
      k.P([[10.6, 19], [37, 17.2], [37, 18.2], [10.6, 20]], C.barD);
      k.E(14.4, 15, 1.3, 1.3, '#ffffff'); k.E(17.8, 14.5, 1.3, 1.3, '#ffe36b'); k.E(21.2, 14, 1.3, 1.3, '#ff8f8a');
      // 垂眼（挤眼 / 眨眼）
      const ey = 23.2, e1 = fc - 6, e2 = fc + 5.6;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.page, C.ink, 3.1, '#27304a');
      else if (iq === 2 && fr < 0) { k.R(e1 - 3.2, ey, 6.4, 1.8, C.ink); k.R(e2 - 3.2, ey, 6.4, 1.8, C.ink); }
      else {
        roundEye(k, e1, ey, 3, '#ffffff', '#27304a', C.ink); roundEye(k, e2, ey, 2.7, '#ffffff', '#27304a', C.ink);
        k.R(e1 + 2, ey + 0.8, 1.8, 2.4, C.tear); k.R(e2 - 3.6, ey + 0.8, 1.8, 2.4, C.tear);
      }
      k.L(e1 - 3.8, ey - 5, e1 + 3, ey - 4.2, C.ink, 1.5); k.L(e2 + 3.8, ey - 5, e2 - 3, ey - 4.2, C.ink, 1.5);
      if (open > 0.2) { part(k, C.ink, (q) => { q.E(fc, 28.8, 2.6 + open * 2, 1.2 + open * 2, C.mouth); }); k.E(fc, 29.6, 1.6 + open, 0.8 + open, C.tongue); }
      else { k.L(fc - 2.6, 29.4, fc - 0.6, 28.4, C.ink, 1.4); k.L(fc - 0.6, 28.4, fc + 1.2, 29.4, C.ink, 1.4); k.L(fc + 1.2, 29.4, fc + 3, 28.4, C.ink, 1.4); }
      // 红色 404
      const flash = fr === 4 || (iq === 4 && fr < 0);
      const rc = flash ? '#ff8a6b' : C.red, rx = fc - 11.4;
      digit(k, rx, 32.4, '4', rc, 1.75); digit(k, rx + 6.8, 32.4, '0', rc, 1.75); digit(k, rx + 13.6, 32.4, '4', rc, 1.75);
      k.R(rx, 42, 24.6, 0.9, C.redD);
      k.R(rx + 0.6, 44.4, 9, 1.6, C.gray); k.R(rx + 11, 44.4, 5, 1.6, C.gray); k.R(rx + 17.4, 44.4, 6, 1.6, C.gray);
      // 卷页角（侧边翘起）
      const cf = fr === 4 || fr === 5 ? 5 : (hf >= 0 ? 4 : 2.4 + Math.sin(a.t * 16) * 0.9);
      k.P([[45, 50 - cf], [45, 50], [37.6, 52.2]], C.shade); k.L(45, 50 - cf, 37.6, 52.2, C.ink, 1.2);
      // 近侧小纸手（朝左伸；攻击时甩出 404 错误页）
      const hx = 8 - (fr >= 0 ? [0, 0, -2, -3, -1, 1, 0.6][fr] || 0 : 0), hy = 35 + (fr >= 0 ? [0, -2, -4, -3, 0, 1, 0][fr] || 0 : 0);
      k.L(10.4, hy, hx + 2, hy + 0.4, C.ink, 3.6); k.L(10.4, hy, hx + 2, hy + 0.4, C.page, 2);
      part(k, C.ink, (q) => { q.E(hx, hy, 2.8, 3.4, C.page); });
      if (fr === 4) { part(k, C.ink, (q) => { q.R(hx - 12.4, hy - 7.4, 9, 11, C.page); }); k.R(hx - 11.8, hy - 4.4, 7.8, 2, C.bar); k.R(hx - 10, hy + 0.2, 4.4, 3.2, C.red); }
      else if (fr === 3) { part(k, C.ink, (q) => { q.R(hx - 8, hy - 6, 8, 10, C.page); }); k.R(hx - 7.4, hy - 3.4, 6.8, 1.8, C.bar); k.R(hx - 6, hy + 0.6, 3.6, 2.6, C.red); }
      if (hf === 0 || hf === 1) { k.R(5.4, 20, 2, 3, C.tear); k.R(48.6, 21.6, 2, 3, C.tear); }
      if (iq === 3 && fr < 0) sparkle(k, 51, 20, '#ffe36b', '#ffffff');
    });
  };

  /* 429 限流怪（3/4 面）：警示牌侧面露出琥珀厚度，脸往左压；限流闸杆在近手（左边），蓄力举高再朝左下拍 */
  MOB_Q.m429 = function (k, a) {
    const C = { ink: '#33180c', amber: '#ffb232', amberD: '#d9781a', amberL: '#ffd27a', red: '#e23c30', white: '#fff8ec', whiteD: '#e8d9c4', ink2: '#3a2418', lamp: '#ff5a3c', lampOff: '#8a2a22', leg: '#8a4a1e', legD: '#5e2f12', sweat: '#bfe9ff' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 27 - 2.4 * tw;
    mobBody(k, a, () => {
      const st = fr < 0 ? 0 : [-1, -1, -2, -3, -1, 1, 0][fr] || 0;
      part(k, C.ink, (q) => { q.R(19 + st, 50, 6, 9, C.leg); q.R(33.4, 50, 6, 9, C.leg); });
      part(k, C.ink, (q) => { q.E(19.4 + st, 58.6, 5.8, 2.8, C.legD); q.E(36.6, 58.6, 5.2, 2.6, C.legD); });
      k.R(16 + st, 57.4, 5, 0.8, C.amber); k.R(34, 57.4, 4.6, 0.8, C.amber);
      // 警灯
      const lampOn = hf < 0 ? (iq % 2 === 0) : (hf < 2);
      part(k, C.ink, (q) => { q.R(fc - 4.6, 12.6, 9, 3.2, C.ink2); q.E(fc - 0.6, 10.2, 4.4, 3.8, lampOn ? C.lamp : C.lampOff); });
      if (lampOn) { k.E(fc - 2, 9, 1.3, 1.3, '#ffd9a8'); k.R(fc - 11, 8, 4, 1, '#ffb86b'); k.R(fc + 7, 8, 4, 1, '#ffb86b'); }
      // 警示牌：侧面厚度（右）+ 正面琥珀牌
      part(k, C.ink, (q) => { q.E(fc + 4.4, 33, 15, 19.2, C.amberD); });
      part(k, C.ink, (q) => { q.E(fc, 33, 15.6, 19.4, C.amber); });
      k.P([[fc - 12.6, 22], [fc - 8, 17.6], [fc - 5, 21], [fc - 10.6, 27]], C.amberL);
      k.E(fc, 44, 10.8, 6.4, C.amberD);
      part(k, C.ink, (q) => { q.E(fc, 31.4, 12.6, 14.4, C.red); });
      part(k, C.ink, (q) => { q.E(fc, 31.4, 10.4, 12, C.white); });
      const ey = 26, e1 = fc - 5.2, e2 = fc + 5.2;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.white, C.ink, 2.9, '#3a2418');
      else if (iq === 2 && fr < 0) { k.R(e1 - 3.6, ey, 7, 1.8, C.ink); k.R(e2 - 3.2, ey, 7, 1.8, C.ink); }
      else { roundEye(k, e1, ey, 2.7, '#ffffff', '#3a2418', C.ink); roundEye(k, e2, ey, 2.5, '#ffffff', '#3a2418', C.ink); }
      k.L(e1 - 3.6, ey - 3, e1 + 2.6, ey - 5.2, C.ink, 1.9); k.L(e2 + 3.6, ey - 3, e2 - 2.6, ey - 5.2, C.ink, 1.9);
      const nx = fc - 11;
      digit(k, nx, 31.6, '4', C.ink, 1.7); digit(k, nx + 6.6, 31.6, '2', C.ink, 1.7); digit(k, nx + 13.2, 31.6, '9', C.ink, 1.7);
      if (fr >= 4) { part(k, C.ink, (q) => { q.R(nx + 4, 40.6, 8, 2.6, '#5a1a14'); }); k.R(nx + 5, 40.8, 6, 1, C.white); }
      else { part(k, C.ink, (q) => { q.R(nx + 3.8, 41, 8.4, 3, '#ffffff'); }); k.R(nx + 6.6, 41, 0.9, 3, C.ink); k.R(nx + 9, 41, 0.9, 3, C.ink); }
      const sw = hf >= 0 ? 2 : (fr >= 2 ? 2 : iq % 2);
      if (sw) { k.E(9.6, 21 - sw, 1.5, 2.3, C.sweat); k.R(10.2, 18.8 - sw, 0.8, 1, '#ffffff'); }
      // 限流闸杆（近手）
      const ang = hf >= 0 ? -0.28 : (fr < 0 ? -0.34 + Math.sin(a.t * 5) * 0.04 : [-0.1, 0.55, 0.95, 0.2, -0.5, -0.42, -0.36][fr] || -0.36);
      k.ctx.save(); k.ctx.translate(13, 44); k.ctx.rotate(ang);
      k.R(-22.6, -3.2, 23.6, 6.4, C.ink);
      for (let i = 0; i < 5; i++) k.R(-22 + i * 4.4, -2.5, 4.4, 5, i % 2 === 0 ? C.red : C.white);
      k.R(-22, -2.5, 22, 1, 'rgba(255,255,255,.45)');
      k.R(-25, -4, 3.4, 8, C.ink); k.R(-24.6, -3.4,2.6, 6.8, C.amberL);
      if (fr === 4) { k.R(-34, -5, 7, 1.4, '#fff3c4'); k.R(-36, 0, 8, 1.4, '#fff3c4'); k.R(-33, 4.4, 6, 1.4, '#fff3c4'); }
      k.ctx.restore();
      part(k, C.ink, (q) => { q.E(13, 44, 3.4, 3.6, C.amber); });
    });
  };

  /* 乱码幻觉怪（3/4 面）：幽灵身子右侧拖一层暗色故障影，大眼靠左、小眼靠右，故障条随帧错位 */
  MOB_Q.mojibake = function (k, a) {
    const C = { ink: '#140f2a', body: '#241f47', bodyD: '#17132f', bodyL: '#37306b', mag: '#ff4fd8', cyan: '#4fe8ff', green: '#8ff7c8', yellow: '#ffe36b', white: '#ffffff', eye: '#1b1638', mouth: '#0d0a1e' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 27.6 - 2.2 * tw, burst = fr < 0 ? 0 : [0.2, 0.4, 0.75, 1, 0.6, 0.25][fr] || 0;
    const bars = [C.mag, C.cyan, C.green, C.yellow];
    mobBody(k, a, () => {
      part(k, C.ink, (q) => { q.P([[30, 13], [40, 15], [47, 22], [49, 32], [48, 46], [44, 42], [40, 47], [36, 42], [33, 46], [30, 40]], C.bodyD); });
      part(k, C.ink, (q) => { q.P([[12, 30], [14, 20], [21, 14], [30, 12], [38, 14], [43, 21], [44, 30], [44, 48], [40, 43], [36, 49], [32, 43], [28, 49], [24, 43], [20, 49], [16, 43], [12, 48]], C.body); });
      k.P([[16, 21], [21, 16], [27, 14], [22, 21], [18, 27]], C.bodyL);
      k.R(13, 38, 31, 5, C.bodyD);
      const F = Math.floor(a.t * 14) + iq * 3 + (fr >= 0 ? fr * 2 : 0) + (hf >= 0 ? 5 : 0);
      for (let i = 0; i < 5; i++) {
        const y = 17 + i * 6.2 + ((F * 3 + i * 5) % 3);
        const col = bars[(F + i * 2) % 4];
        const x0 = 11 + ((F * 7 + i * 11) % 7) - (burst > 0.5 ? 3 : 0) + i * 0.5;
        const w = 22 + ((F * 5 + i * 13) % 14);
        k.R(x0, y, w, 1.4, col);
        if ((F + i) % 3 === 0) k.R(x0 + w + 2, y, 4.5, 1.4, col);
      }
      const ey = 29.6, e1 = fc - 6.2, e2 = fc + 5.2;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.body, '#ffffff', 3, C.mag);
      else {
        k.R(e1 - 5, ey - 5.6, 10.2, 11.2, C.ink); k.R(e1 - 4, ey - 4.6, 8.4, 9.2, C.white);
        const px = e1 - 1.8 - Math.round(Math.sin(a.t * 6) * 1.4), py = ey - 0.4 + Math.round(Math.cos(a.t * 5) * 0.8);
        k.R(px, py, 3.2, 3.6, C.eye); k.R(px + 0.4, py + 0.4, 1, 1, C.cyan);
        roundEye(k, e2, ey, 2.3, C.white, C.mag, C.ink);
      }
      if (burst > 0.3) {
        const mh = 2.4 + burst * 4.2, mx = fc;
        k.P([[mx - 8, 35.4], [mx + 8, 35.4], [mx + 6, 35.4 + mh], [mx + 3, 35.4 + mh * 0.55], [mx, 35.4 + mh], [mx - 3, 35.4 + mh * 0.55], [mx - 6, 35.4 + mh]], C.mouth);
        k.R(mx - 6, 36, 12, 1, C.mag);
        if (burst > 0.7) { tofuTile(k, 1.4, 36 + (iq % 2) * 2, 5.2, C.green, C.ink, iq % 4); tofuTile(k, 52, 22 - (iq % 2) * 2, 5, C.mag, C.ink, (iq + 1) % 4); }
      } else {
        k.L(fc - 5, 35.6 + Math.sin(a.t * 13) * 0.6, fc - 1.4, 36.6, '#ffffff', 1.7); k.L(fc - 1.4, 36.6, fc + 2.2, 35.2, '#ffffff', 1.7); k.L(fc + 2.2, 35.2, fc + 5.6, 36.4, '#ffffff', 1.7);
      }
      const fly = hf >= 0 ? 3 + hf * 2 : (fr >= 2 ? 3 : 0);
      const tiles = [[3.4, 22, C.mag], [53, 30, C.cyan], [2, 46, C.yellow], [52, 44, C.green], [49, 12, C.mag]];
      for (let i = 0; i < tiles.length; i++) {
        const tx = tiles[i][0], ty = tiles[i][1], wob = Math.sin(a.t * 3.2 + i * 1.9) * 2;
        tofuTile(k, (tx < 30 ? tx - fly * 0.6 : tx + fly * 0.6), ty + wob - (i === 4 ? fly : 0), 5.4, tiles[i][2], C.ink, (i + iq) % 4);
      }
    });
  };

  /* Token 燃烧怪（3/4 面）：钱袋右侧暗影，T 币肚皮、金币眼靠左，火苗往左前方卷，攻击时朝左喷火 */
  MOB_Q.token = function (k, a) {
    const C = { ink: '#3a1c0c', bag: '#d59a3c', bagD: '#a86d24', bagL: '#f0c064', band: '#7a4a1c', gold: '#ffd166', goldL: '#fff3b0', fire: '#ff7a2f', fireL: '#ffc247', fireC: '#fff3a8', fireD: '#d8381f', mouth: '#4a140c', tongue: '#ff8a6b' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 26.6 - 2.2 * tw;
    const blow = fr < 0 ? 0 : [0.1, 0.3, 0.75, 1, 0.6, 0.25][fr] || 0;
    mobBody(k, a, () => {
      const fh = hf >= 0 ? 0.6 : (fr === 3 || fr === 4 ? 1.25 : 1);
      const fl = (x, base, hgt, w, col, ph) => { const sway = Math.sin(a.t * 11 + ph) * 1.6; k.P([[x - w, base], [x - w * 0.5 + sway * 0.4, base - hgt * 0.55], [x + sway, base - hgt], [x + w * 0.6 + sway * 0.5, base - hgt * 0.5], [x + w, base]], col); };
      fl(fc - 2, 20, 14 * fh, 5, C.fireD, 0); fl(fc + 2, 20, 16 * fh, 5, C.fire, 1.2); fl(fc, 20, 11 * fh, 3.6, C.fireL, 2.1);
      fl(fc - 5.4, 20, 9 * fh, 3.4, C.fire, 0.6); fl(fc + 5.8, 20, 9 * fh, 3.4, C.fireL, 2.8); fl(fc, 19, 5.5 * fh, 2.2, C.fireC, 1.7);
      if (iq % 2 === 0 && hf < 0) { k.R(fc - 8 + iq, 6.5, 1.6, 1.6, C.fireL); k.R(fc + 9 - iq, 8, 1.4, 1.4, C.fire); }
      part(k, C.ink, (q) => { q.P([[fc - 8, 22], [fc - 10, 17], [fc - 6, 19], [fc - 3, 16], [fc, 19], [fc + 3, 16], [fc + 6, 19], [fc + 10, 17], [fc + 8, 22]], C.band); });
      part(k, C.ink, (q) => { q.E(fc + 3.4, 37, 15, 15.2, C.bagD); });
      part(k, C.ink, (q) => { q.E(fc, 37, 15.4, 15.4, C.bag); });
      k.E(fc - 5.8, 31.4, 4.4, 5.4, C.bagL); k.P([[fc - 12.2, 42], [fc - 8.8, 50], [fc - 1, 52.2], [fc + 7.6, 50], [fc + 8.6, 40], [fc + 3.6, 48.4], [fc - 6, 49.4]], C.bagD);
      k.R(fc - 13.6, 26, 26.4, 2.6, C.band); k.R(fc - 1.8, 25.4, 3.6, 3.6, C.gold);
      part(k, C.ink, (q) => { q.E(fc, 41.4, 6.2, 6.2, C.gold); });
      k.E(fc, 41.2, 4.8, 4.8, C.goldL); k.E(fc, 41.5, 4, 4, C.gold);
      k.R(fc - 2.6, 38.8, 5.4, 1.5, C.ink); k.R(fc - 0.8, 38.8, 1.6, 5.4, C.ink);
      k.R(fc - 4.6, 37.2, 1.5, 1.5, '#ffffff');
      const ey = 30.2, e1 = fc - 6.2, e2 = fc + 5.4;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.bag, C.ink, 2.7, '#7a3a10');
      else if (iq === 3 && fr < 0) { k.R(e1 - 3.2, ey, 6.2, 1.8, C.ink); k.R(e2 - 3, ey, 6, 1.8, C.ink); }
      else { roundEye(k, e1, ey, 2.5, C.goldL, '#7a3a10', C.ink); roundEye(k, e2, ey, 2.3, C.goldL, '#7a3a10', C.ink); }
      if (fr === 0 || fr === 1) { k.E(fc - 8, 36, 2.2, 2.2, C.bagL); k.E(fc + 6.8, 36, 2.2, 2.2, C.bagL); k.R(fc - 3.4, 47.6, 7, 1.6, C.mouth); }
      else if (blow > 0.5) {
        const mx = fc - 12.4, my = 41.6;
        k.E(mx + 2.4, my, 3 + blow * 1.4, 2 + blow * 1.8, C.mouth);
        k.P([[mx, my - 3], [mx - 10.6 * blow, my - 6.6 - Math.sin(a.t * 20) * 1.5], [mx - 15 * blow, my - 2], [mx - 18 * blow, my + 1], [mx - 12.6 * blow, my + 3.8], [mx - 6.6 * blow, my + 4.8], [mx, my + 3]], C.fireD);
        k.P([[mx, my - 2], [mx - 9 * blow, my - 4.2 + Math.sin(a.t * 24) * 1.2], [mx - 12.4 * blow, my], [mx - 8 * blow, my + 2.8], [mx, my + 2]], C.fire);
        k.P([[mx - 1, my - 1], [mx - 5.2 * blow, my - 1.4], [mx - 7 * blow, my + 0.6], [mx - 3.4 * blow, my + 1.6]], C.fireC);
        if (blow > 0.7) { k.E(mx - 15.4, my - 6 + Math.sin(a.t * 18) * 2, 2.2, 2.2, C.ink); k.E(mx - 15.4, my - 6 + Math.sin(a.t * 18) * 2, 1.4, 1.4, C.ink); }
      } else { k.E(fc - 6.2, 40, 2.3, 1.8, C.mouth); k.E(fc - 6.2, 40.6, 1.3, 1, C.tongue); }
      part(k, C.ink, (q) => { q.E(fc - 12.6, 37.6, 2.6, 3.4, C.bag); q.E(fc + 14, 37 - (fr === 2 || fr === 3 ? 4 : 0), 2.6, 3.4, C.bagD); });
      part(k, C.ink, (q) => { q.E(fc - 5.6, 52.6, 4.4, 2.6, C.bagD); q.E(fc + 7, 52.6, 4.2, 2.6, C.bagD); });
      if (hf === 0 || hf === 1) { k.R(4.6, 26, 2, 2.4, '#fff3c4'); k.R(50.4, 24, 2, 2.4, '#fff3c4'); }
    });
  };

  /* 上下文爆怪（3/4 面）：气泡右侧一层蓝影，文字条/进度条/金扣腰带都往左压；攻击时先胀大再泄气 */
  MOB_Q.context = function (k, a) {
    const C = { ink: '#12233d', bub: '#eaf5ff', bubD: '#b7d4f0', bubL: '#ffffff', band: '#8a5a34', bandD: '#5e3a1c', gold: '#ffd166', line: '#3f7fe8', lineD: '#274f9e', gray: '#9db1c9', warn: '#ff7a3d', warnD: '#d8381f', mouth: '#5a2030', sweat: '#8fd6ff', paper: '#fbfaf4' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw, atkK = a.atkP;
    const fc = 27 - 2.2 * tw;
    const swell = fr < 0 ? 1 : 1 + 0.2 * Math.sin(Math.min(1, atkK * 1.5) * Math.PI) - (atkK > 0.62 ? 0.12 : 0);
    mobBody(k, a, () => {
      const rx = (hf >= 0 ? [14, 12.2, 14.6, 16][hf] : 16.4 * swell);
      const ry = (hf >= 0 ? [16.2, 14.2, 16.2, 17.2][hf] : 15.4 / Math.sqrt(swell));
      const cy = 34.6;
      part(k, C.ink, (q) => { q.E(fc + 3.4, cy, rx, ry, C.bubD); });
      part(k, C.ink, (q) => { q.E(fc, cy, rx, ry, C.bub); });
      const sw = Math.sin(a.t * 4) * 1.2;
      part(k, C.ink, (q) => { q.P([[fc - 10.6, cy + ry - 5], [fc - 13 + sw, cy + ry + 3.4], [fc - 4.8, cy + ry - 1.6]], C.bub); });
      k.E(fc - 2, cy - ry * 0.5, rx * 0.68, ry * 0.3, C.bubL);
      k.E(fc - 1.4, cy + ry * 0.52, rx * 0.74, ry * 0.32, C.bubD);
      part(k, C.ink, (q) => { q.P([[fc - 7, 18], [fc - 5, 8], [fc - 2, 11], [fc - 2, 7], [fc + 1, 10], [fc + 3, 6], [fc + 5, 11], [fc + 6, 18]], C.paper); });
      k.R(fc - 4.4, 11, 7.4, 1, C.gray); k.R(fc - 4, 14, 5.6, 1, C.gray);
      const sx = -1.2 * (swell - 1) * 6;
      k.R(fc - 11.6 + sx, cy - 1.6, 16.6 - sx * 1.2, 1.8, C.line); k.R(fc - 10.6, cy + 2, 15 - sx, 1.8, C.gray); k.R(fc - 11.6 + sx, cy + 5.4, 12.6 - sx, 1.8, C.lineD); k.R(fc + 3, cy + 5.4, 3.6, 1.8, C.warn);
      k.R(fc - 8.6, cy + 9.4, 15.6, 3, C.ink); k.R(fc - 7.8, cy + 10.1, 14, 1.6, '#ffe7c4'); k.R(fc - 7.8, cy + 10.1, 13, 1.6, fr >= 5 ? '#ffb15c' : C.warn);
      k.R(fc + 7.2, cy + 9.2, 1.4, 3.4, C.warnD);
      const bw = rx + 0.8;
      k.R(fc - bw, cy - 4.2, bw * 2, 3, C.ink); k.R(fc - bw + 0.6, cy - 3.6, bw * 2 - 1.2, 1.8, C.band);
      part(k, C.ink, (q) => { q.R(fc - 2.4, cy - 5.2, 4.8, 5, C.gold); }); k.R(fc - 0.6, cy - 4, 1.4, 2.6, C.bandD);
      const ey = cy - ry * 0.52, e1 = fc - 5.4, e2 = fc + 5.2;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.bub, C.ink, 3, '#1b2c4a');
      else { roundEye(k, e1, ey, 3, '#ffffff', '#1b2c4a', C.ink); roundEye(k, e2, ey, 2.7, '#ffffff', '#1b2c4a', C.ink); }
      k.L(e1 - 3.4, ey - 4.2, e1 + 3, ey - 5.4, C.ink, 1.5); k.L(e2 + 3.4, ey - 4.2, e2 - 2.8, ey - 5.4, C.ink, 1.5);
      if (fr >= 0 && fr <= 2) { k.E(fc - 8.4, ey + 7, 2.6, 2.4, C.bubD); }
      else if (fr >= 4) { k.E(fc, ey + 7.6, 2 + (fr === 5 ? 2 : 0), 1.2 + (fr === 5 ? 2.2 : 0.4), C.mouth); }
      else { k.L(fc - 2.4, ey + 7.6, fc - 0.6, ey + 6.8, C.ink, 1.3); k.L(fc - 0.6, ey + 6.8, fc + 1.2, ey + 7.6, C.ink, 1.3); k.L(fc + 1.2, ey + 7.6, fc + 2.8, ey + 6.8, C.ink, 1.3); }
      if (hf >= 0 ? 1 : iq % 2) { k.E(8.6, 22 + (iq % 2) * 2, 1.9, 2.6, C.sweat); k.E(51.4, 26 - (iq % 2), 1.7, 2.4, C.sweat); }
      if (fr === 5) { k.R(3.4, 22, 3, 2, C.paper); k.R(51.6, 18, 3, 2, C.paper); k.R(5.4, 42, 2.6, 1.8, C.line); k.R(51.6, 44, 2.6, 1.8, C.warn); k.L(7, 34, 15, 32, '#ffffff', 1.8); k.L(46, 30, 54, 32, '#ffffff', 1.8); }
      if (hf === 0) { k.R(5, 26, 3, 2, C.paper); k.R(51, 22, 3, 2, C.paper); }
      part(k, C.ink, (q) => { q.E(fc - 6, 55.6, 4, 2.6, C.bubD); q.E(fc + 6, 55.8, 3.8, 2.6, C.bubD); });
    });
  };

  /* 截断半截怪（3/4 面）：绿色气泡侧影在右，断口在腰、剪刀在近手（左），攻击时张开 → 朝左下咔嚓剪 */
  MOB_Q.truncated = function (k, a) {
    const C = { ink: '#0f2a26', bub: '#3ecf94', bubD: '#1f9a6a', bubL: '#8df0c6', card: '#fbfaf3', cardD: '#cfd6d2', line: '#e9f8f0', scissor: '#d5dde6', scissorD: '#8794a3', handle: '#e23c30', handleD: '#9a221a', cut: '#ff5a4a', shoe: '#2a3a36', mouth: '#0d2a24', paper: '#ffffff', red: '#e23c30' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 27.4 - 2.2 * tw;
    const open = fr < 0 ? 0.16 + Math.abs(Math.sin(a.t * 2.6)) * 0.16 : [0.55, 0.8, 0.95, 0.05, 0.18, 0.16, 0.16][fr] || 0.16;
    mobBody(k, a, () => {
      const st = fr < 0 ? 0 : [-1, -1, -1, -3, -2, -1, 0][fr] || 0;
      part(k, C.ink, (q) => { q.R(20 + st, 42, 3, 13, C.cardD); q.R(31, 44, 3, 11.4, C.cardD); });
      part(k, C.ink, (q) => { q.P([[13 + st, 57.4], [23 + st, 57.4], [22 + st, 55], [15 + st, 55]], C.red); });
      part(k, C.ink, (q) => { q.P([[27, 57], [37, 57], [36, 54.8], [29, 54.8]], C.red); });
      const jag = hf >= 0 ? hf : (fr === 4 || fr === 5 ? 3 : 0);
      part(k, C.ink, (q) => { q.P([[fc + 6, 14], [fc + 12, 16], [fc + 15.6, 22], [fc + 15, 34], [fc + 10, 36], [fc + 6, 33]], C.bubD); });
      part(k, C.ink, (q) => {
        q.P([[fc - 15, 34], [fc - 15, 23], [fc - 12, 16], [fc - 5, 12], [fc + 3, 11], [fc + 10, 13], [fc + 14, 19], [fc + 15, 27], [fc + 14, 34],
          [fc + 10, 36 + jag], [fc + 6, 33], [fc + 2, 37 + jag], [fc - 2, 33.4], [fc - 6, 37.4], [fc - 10, 33.6], [fc - 12, 36 + jag]], C.bub);
      });
      k.P([[fc - 11, 22], [fc - 7, 17], [fc - 1, 14], [fc - 6, 20], [fc - 10, 27]], C.bubL);
      k.R(fc - 13, 31, 26, 2.6, C.bubD);
      k.L(fc - 13, 35.4, fc + 13, 35, C.cut, 1.2);
      if (hf === 0 || hf === 1 || fr === 5) { k.P([[fc + 6, 45], [fc + 10, 43], [fc + 9, 47]], C.card); k.P([[2.6, 42], [6.6, 41], [4.6, 45]], C.card); }
      k.R(fc - 11.6, 15.6, 10, 1.6, C.line); k.R(fc + 1.4, 15.6, 4.4, 1.6, C.line);
      k.R(fc - 11.6, 19.2, 14, 1.6, C.line); k.R(fc + 4.6, 19.2, 6.4, 1.6, C.line);
      const ey = 25.4, e1 = fc - 6.2, e2 = fc + 5.2;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.bub, C.ink, 2.9, '#14302a');
      else if (iq === 2 && fr < 0) { k.R(e1 - 3.6, ey, 7, 1.8, C.ink); k.R(e2 - 3.4, ey, 7, 1.8, C.ink); }
      else { roundEye(k, e1, ey, 2.8, '#ffffff', '#14302a', C.ink); roundEye(k, e2, ey, 2.5, '#ffffff', '#14302a', C.ink); }
      k.L(e1 - 4.2, ey - 4.2, e1 + 2.4, ey - 5.2, C.ink, 1.5); k.L(e2 + 4, ey - 4.2, e2 - 2.4, ey - 5.2, C.ink, 1.5);
      for (let i = 0; i < 3; i++) k.E(fc - 2 + i * 2.6, 29.6 - (iq === 4 ? (i - 1) * 0.5 : 0), 1.2, 1.2, C.line);
      // 大剪刀（近手伸向左）
      const ang = hf >= 0 ? 0.1 : (fr === 3 ? -0.28 : 0.08);
      k.ctx.save(); k.ctx.translate(8.6, 39); k.ctx.rotate(ang);
      const drawBlade = (sg, an) => {
        k.ctx.save(); k.ctx.rotate(an);
        k.P([[-1, -1.6 * sg], [-16.6, -0.6 * sg], [-18, 0], [-1, 1.2 * sg]], C.scissor);
        k.L(-2, 1.2 * sg, -16.6, 0.3 * sg, C.scissorD, 1);
        k.E(5, 2.4 * sg, 3.2, 2.4, C.ink); k.E(5, 2.4 * sg, 2.1, 1.5, C.handle);
        k.ctx.restore();
      };
      drawBlade(-1, -open); drawBlade(1, open);
      k.E(0, 0, 1.8, 1.8, C.ink); k.E(0, 0, 1, 1, C.scissor);
      k.ctx.restore();
      if (fr === 3) { k.L(1, 32, 13, 35.6, '#ffffff', 2); k.L(3, 40.6, 15, 38, '#ffffff', 1.6); sparkle(k, 4, 35, '#ffffff', C.cut); }
      if (hf >= 0 || iq === 1 || fr >= 4) { k.E(6, 20, 1.8, 2.6, '#bfe9ff'); }
    });
  };

  /* 套壳假货（3/4 面）：纸箱右侧面露出、箱盖朝左后掀开，破洞里的仓鼠靠左，近手举着「自研」大章（在左边） */
  MOB_Q.wrapper = function (k, a) {
    const C = { ink: '#2e1c0e', box: '#cfa46c', boxD: '#a37a48', boxL: '#ecd0a0', tape: '#b08a55', hole: '#2a1a12', hamster: '#f4e2c4', hamD: '#c9a97c', ear: '#e8a98a', eye: '#2a1a12', seal: '#e23c30', sealD: '#a3221a', star: '#ffd166', stampW: '#e8c896', stampH: '#9a6a3a', mouth: '#3a1c10' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 26.6 - 2.2 * tw;
    const lift = fr < 0 ? 0 : [0.35, 0.75, 1, 0.1, -0.5, 0, 0.2][fr] || 0;
    mobBody(k, a, () => {
      for (let i = 0; i < 3; i++) {
        const y = 43 + i * 2.2, ph = Math.sin(a.t * 7 + i * 1.4) * 1.2 + (fr >= 2 && fr <= 4 ? -1.8 : 0);
        const kx = 8.4 - i * 1.4 + ph, ky = y + 4.6;
        k.L(13.6, y, kx, ky, C.ink, 2.2); k.L(kx, ky, kx - 1, 57.6, C.ink, 1.7);
        k.L(43.6, y + 1.6, 50 - ph * 0.6, ky + 0.4, C.ink, 2); k.L(50 - ph * 0.6, ky + 0.4, 51.4 - ph * 0.2, 57.4, C.ink, 1.5);
      }
      part(k, C.ink, (q) => { q.P([[37.4, 15], [47, 18.6], [47, 43.6], [37.4, 46.4]], C.boxD); });
      k.R(40.4, 29, 4.2, 1.6, C.tape);
      part(k, C.ink, (q) => { q.P([[11.6, 15.6], [37.4, 15], [37.4, 46.4], [11.6, 44.6]], C.box); });
      k.P([[12.6, 16.6], [30.4, 16.2], [21.6, 25], [12.6, 29]], C.boxL);
      k.P([[32.4, 43.4], [36.6, 43.6], [36.6, 32], [32.4, 36]], C.boxD);
      k.R(29, 15.6, 2.6, 30, C.tape);
      const lid = fr === 0 ? 0.3 : fr === 1 ? 0.55 : fr >= 2 && fr <= 4 ? 0.95 : 0.1 + Math.sin(a.t * 4) * 0.05;
      k.ctx.save(); k.ctx.translate(11.6, 15.6); k.ctx.rotate(-lid);
      part(k, C.ink, (q) => { q.P([[0, 0], [14.6, -6.2], [18.6, -2.4], [4, 2.6]], C.boxL); });
      k.ctx.restore();
      k.ctx.save(); k.ctx.translate(37.4, 15); k.ctx.rotate(lid * 0.8);
      part(k, C.ink, (q) => { q.P([[0, 0], [10.6, -5], [12.6, -1.6], [3, 2.6]], C.boxD); });
      k.ctx.restore();
      k.R(fc - 0.6, 20.6, 11, 8.2, '#f6efdd'); k.R(fc + 0.8, 22, 8.4, 1.2, '#6b5540'); k.R(fc + 0.8, 24.2, 6, 1.2, '#6b5540'); k.R(fc + 0.8, 26.4, 7.6, 1.2, '#6b5540');
      part(k, C.ink, (q) => { q.E(fc - 8, 24.4, 4, 4, C.seal); }); k.star(fc - 8, 24.4, 2.6, C.star);
      part(k, C.ink, (q) => { q.P([[12.4, 43.4], [13.4, 33], [19.4, 30.4], [26.4, 33], [27.6, 43.6]], C.hole); });
      k.E(fc - 6.2, 35.8, 2.4, 2.6, C.ear); k.E(fc - 6.2, 36, 1.3, 1.5, C.ear);
      k.E(fc - 4, 39.4, 5.8, 3.8, C.hamster);
      const ey = 38.8, e1 = fc - 6, e2 = fc - 0.6;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.hamster, C.ink, 1.9, C.eye);
      else if (iq === 3 && fr < 0) { k.R(e1 - 1.6, ey, 3.2, 1.2, C.ink); k.R(e2 - 1.6, ey, 3.2, 1.2, C.ink); }
      else { k.E(e1, ey, 1.4, 1.6, C.eye); k.E(e2, ey, 1.4, 1.6, C.eye); k.R(e1 - 0.8, ey - 1, 0.8, 0.8, '#ffffff'); k.R(e2 - 0.8, ey - 1, 0.8, 0.8, '#ffffff'); }
      k.E(fc - 3.4, 41.6, 1.2, 0.9, '#e8a0a0');
      if (em === 0) { k.L(e1 - 1.4, ey - 2.4, e1 + 0.8, ey - 3, C.ink, 1.1); k.L(e2 + 1.4, ey - 2.4, e2 - 0.8, ey - 3, C.ink, 1.1); }
      // 举「自研」大章（近手在左）
      const sx = 6.4 - lift * 1.6, sy = 31 - lift * 5.6;
      k.ctx.save(); k.ctx.translate(sx, sy); k.ctx.rotate(-0.3 + lift * 0.85);
      k.R(-1.8, -12, 3.6, 12, C.ink); k.R(-1, -11, 2, 11, C.stampH);
      k.R(-5.4, 0, 10.8, 5.6, C.ink); k.R(-4.4, 1, 8.8, 3.6, C.stampW);
      k.ctx.restore();
      if (fr === 4) { k.R(2, 12, 14, 3.6, C.ink); k.R(3, 13, 12, 1.8, C.seal); k.R(5.6, 13, 1.2, 1.8, C.star); k.R(9, 13, 1.2, 1.8, C.star); k.R(11.4, 13, 1.6, 1.8, C.star); }
      if (hf >= 0 || iq === 1) { k.E(51.6, 22, 1.6, 2.2, '#bfe9ff'); }
    });
  };

  /* 注入纸人（3/4 面）：折纸圆头带右侧折面，额头红签、身上两张便利贴，左臂纸链举着要糊出去的便利贴 */
  MOB_Q.inject = function (k, a) {
    const C = { ink: '#2a1c14', paper: '#fff7e2', paperD: '#e4d5b4', paperL: '#ffffff', note: '#ffe36b', noteL: '#fff6b8', noteD: '#d9b53a', red: '#e0483a', redD: '#a52a20', ink2: '#3a2a20', mouth: '#7a2a20', tag: '#f4f0e6' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 27.6 - 2.4 * tw;
    mobBody(k, a, () => {
      const st = fr < 0 ? 0 : [-1, -1, -2, -3, -1, 0][fr] || 0;
      part(k, C.ink, (q) => { q.P([[fc - 5 + st, 41], [fc - 2 + st, 41], [fc - 3 + st, 56.4], [fc - 6 + st, 56.4]], C.paperD); q.P([[fc + 2, 43], [fc + 5, 43], [fc + 5.4, 56], [fc + 2.4, 56]], C.paperD); });
      k.P([[fc - 12 + st, 57.6], [fc - 2 + st, 57.6], [fc - 3 + st, 55.4], [fc - 10 + st, 55.4]], C.red);
      k.P([[fc + 1, 57.4], [fc + 10, 57.4], [fc + 8.4, 55], [fc + 2.4, 55]], C.red);
      part(k, C.ink, (q) => { q.P([[fc - 9, 31], [fc + 9, 31], [fc + 12.6, 43.6], [fc + 8, 40], [fc + 4, 43.6], [fc, 40], [fc - 4, 43.6], [fc - 8, 40], [fc - 12.4, 43.6]], C.paper); });
      k.P([[fc + 1, 31.6], [fc + 8.4, 31.6], [fc + 11, 41.6], [fc + 4.4, 41.6]], C.paperD);
      k.P([[fc - 7.6, 32], [fc, 32], [fc - 4, 40], [fc - 10, 41]], C.paperL);
      k.L(fc, 32, fc - 0.4, 40.6, C.paperD, 1);
      const drawNote = (x, y, s, rot, kind) => {
        k.ctx.save(); k.ctx.translate(x, y); k.ctx.rotate(rot);
        k.R(-s / 2 - 0.8, -s / 2 - 0.8, s + 1.6, s + 1.6, C.ink); k.R(-s / 2, -s / 2, s, s, C.note); k.R(-s / 2, -s / 2, s, 1.2, C.noteL);
        k.R(-s / 2 + 1.2, -s / 2 + 2.2, s - 2.4, 0.9, C.red); k.R(-s / 2 + 1.2, -s / 2 + 4, s - 3.6, 0.9, C.ink2);
        if (kind) k.R(-s / 2 + 1.2, -s / 2 + 5.8, s - 2.2, 0.9, C.red);
        k.ctx.restore();
      };
      drawNote(fc - 4.2, 36.4, 6, -0.2 + Math.sin(a.t * 4) * 0.04, 1);
      drawNote(fc + 6.2, 35.6, 4.4, 0.24, 0);
      part(k, C.ink, (q) => { q.E(fc + 2.4, 20, 9.2, 10, C.paperD); });
      part(k, C.ink, (q) => { q.E(fc, 20, 10.2, 10.2, C.paper); });
      k.E(fc - 3.4, 16.4, 4.2, 3.8, C.paperL);
      k.P([[fc - 9.4, 22], [fc - 5.4, 28], [fc, 30], [fc + 5.4, 28], [fc + 9, 22], [fc + 5.4, 26], [fc, 28], [fc - 5.4, 26]], C.paperD);
      const ey = 20.6, e1 = fc - 4.8, e2 = fc + 4.2;
      if (em > 0) mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.paper, C.ink, 2.5, '#2a1c14');
      else if (iq === 2 && fr < 0) { k.R(e1 - 3.2, ey, 6, 1.6, C.ink); k.R(e2 - 3, ey, 6, 1.6, C.ink); }
      else { roundEye(k, e1, ey, 2.4, '#ffffff', '#2a1c14', C.ink); roundEye(k, e2, ey, 2.2, '#ffffff', '#2a1c14', C.ink); }
      k.L(e1 - 4, ey - 4.6, e1 + 3.2, ey - 2.6, C.ink, 1.7); k.L(e2 + 4, ey - 5, e2 - 2.8, ey - 3.4, C.ink, 1.7);
      k.L(fc - 4, 26.8, fc - 0.6, 27.8, C.ink, 1.4); k.L(fc - 0.6, 27.8, fc + 3.4, 26.4, C.ink, 1.4); k.R(fc + 3.2, 25.4, 1.3, 1.5, C.ink);
      k.P([[fc + 1.6, 10.4], [fc + 9.6, 8.8], [fc + 10.6, 13], [fc + 2.6, 14.6]], C.ink); k.P([[fc + 2.2, 11], [fc + 9, 9.6], [fc + 9.8, 12.6], [fc + 3.2, 13.8]], C.red);
      k.R(fc + 4, 11.6, 4.2, 1, C.tag);
      // 纸链手臂 + 便利贴（伸向左边的玩家）
      let nx = 4.6, ny = 37 + Math.sin(a.t * 5) * 1.4, nr = 0.2 + Math.sin(a.t * 3.4) * 0.12;
      if (hf >= 0) { nx = 6; ny = 31; nr = -0.3; }
      else if (fr === 0) { nx = 5.4; ny = 29; nr = -0.1; }
      else if (fr === 1) { nx = 3.4; ny = 17; nr = -0.3; }
      else if (fr === 2) { nx = 1.8; ny = 24; nr = -0.05; }
      else if (fr === 3) { nx = 0.8; ny = 28; nr = 0.14; }
      else if (fr === 4) { nx = 7; ny = 35; nr = 0.2; }
      const ax0 = fc - 9, ay0 = 33, seg = 3, zig = [];
      for (let i = 0; i <= seg; i++) { const u = i / seg; zig.push([ax0 + (nx - ax0) * u, ay0 + (ny - ay0) * u + (i % 2 ? -2 : 2) * (i === seg ? 0 : 1)]); }
      for (let i = 0; i < seg; i++) k.L(zig[i][0], zig[i][1], zig[i + 1][0], zig[i + 1][1], C.ink, 2.4);
      for (let i = 0; i < seg; i++) k.L(zig[i][0], zig[i][1], zig[i + 1][0], zig[i + 1][1], C.paper, 1.2);
      k.ctx.save(); k.ctx.translate(nx, ny); k.ctx.rotate(nr);
      k.R(-5, -4.4, 10, 8.8, C.ink); k.R(-4.2, -3.6, 8.4, 7.2, C.note);
      k.R(-3, -2, 6, 1, C.red); k.R(-3, 0.2, 5, 1, C.ink2); k.R(-3, 2.2, 6, 1, C.red);
      k.ctx.restore();
      part(k, C.ink, (q) => { q.E(nx + 4.6, ny + 1.6, 2, 2.2, C.paper); });
      if (fr === 4) { k.R(0.4, 21, 4.4, 3.6, C.note); k.R(0.8, 33, 3.6, 3, C.noteL); sparkle(k, 1, 27, '#fff6b8', C.red); }
      if (hf === 0 || hf === 1) drawNote(51.4, 16 + hf * 2, 4.4, 0.6, 0);
    });
  };

  /* 算力小贩（3/4 面）：显卡右侧露出深色 PCB 侧面、顶面斜出散热片与荷包蛋，双风扇一大一小夹着独眼，攻击时朝左吹热浪 */
  MOB_Q.gpu = function (k, a) {
    const C = { ink: '#141e22', pcb: '#2c3a42', pcbD: '#1d282e', pcbL: '#46584f', fan: '#1a262c', blade: '#5fe0e8', bladeD: '#2a9aa8', hub: '#c9d4dc', fin: '#aab6bf', finD: '#6d7c86', egg: '#fffaf0', eggD: '#e4d6be', yolk: '#ffc23d', yolkD: '#e08a1e', leg: '#3a4a52', eyeW: '#ffffff', eyeP: '#141e22', itch: '#141e22', steam: '#f2f7fa', flag: '#ffd166' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw;
    const fc = 25.6 - 2 * tw, boost = fr === 2 || fr === 3;
    const speed = hf >= 0 ? 1 : (boost ? 3.4 : 1);
    mobBody(k, a, () => {
      for (let i = 0; i < 3; i++) { const lx = 13.6 + i * 10, sw = Math.sin(a.t * 8 + i * 1.5) * 1.1 + (boost ? -1.6 : 0); k.L(lx, 48, lx + sw, 57.6, C.ink, 2.2); k.L(lx + sw, 57.6, lx + sw + 2.4, 59.4, C.ink, 1.6); }
      part(k, C.ink, (q) => { q.P([[40, 28], [49, 30.6], [49, 45.6], [40, 48.6]], C.pcbD); });
      k.R(41, 33, 6.4, 1.2, C.pcb); k.R(41, 37.6, 6.4, 1.2, C.pcb);
      part(k, C.ink, (q) => { q.P([[8, 28], [40, 28], [49, 30.6], [17, 32]], C.pcbL); });
      part(k, C.ink, (q) => { q.P([[8, 28], [40, 28], [40, 48.6], [8, 46]], C.pcb); });
      k.R(9.4, 44.4, 29.4, 1.6, C.pcbD);
      part(k, C.ink, (q) => { q.P([[4, 26], [8.4, 25.6], [8.4, 47.4], [4, 46]], C.hub); });
      k.R(5, 28.4, 1.4, 3, C.finD); k.R(5, 34, 1.4, 3, C.finD); k.R(5, 39.6, 1.4, 3, C.finD);
      for (let i = 0; i < 5; i++) { k.R(13 + i * 5.2, 23.6, 2.6, 4.6, C.ink); k.R(13.5 + i * 5.2, 24, 1.6, 3.8, C.fin); }
      k.R(11.4, 22.4, 29, 1.4, C.ink);
      part(k, C.ink, (q) => { q.E(fc + 2.4, 20.2, 8.4, 3.6, C.egg); });
      k.E(fc + 0.6, 19.2, 3, 1.9, C.eggD);
      const yolkDy = boost ? -1.2 : (iq % 2 ? 0.4 : 0);
      part(k, C.ink, (q) => { q.E(fc + 4.4, 19.4 + yolkDy, 3.2, 2.5, C.yolk); });
      k.R(fc + 3.4, 18.2 + yolkDy, 1.4, 1.2, '#fff3c4');
      if (hf < 0) { for (let i = 0; i < 3; i++) { const ph = (iq + i * 2) % 6; if (ph > 2) continue; k.E(fc - 6 + i * 7.4 + Math.sin(a.t * 3 + i) * 1.4, 13 - ph * 3, 2.4 - ph * 0.4, 2 - ph * 0.3, i === 1 ? C.steam : '#d6e2ea'); } }
      else { k.E(fc - 8, 12, 3, 2.4, C.steam); k.E(fc + 10, 11, 2.6, 2.2, C.steam); }
      const drawFan = (fx, fy, R) => {
        k.E(fx, fy, R + 1.2, R + 1.2, C.pcbD); k.E(fx, fy, R, R, C.fan);
        const base = (fr >= 0 ? fr * 0.9 : iq * 0.55) + (a.t * speed * 2.2);
        if (speed > 2) { k.E(fx, fy, R - 1.6, R - 1.6, C.bladeD); k.E(fx, fy, R - 3.8, R - 3.8, C.blade); k.E(fx, fy, 2.4, 2.4, C.hub); }
        else {
          for (let i = 0; i < 4; i++) { const an = base + i * Math.PI / 2; k.P([[fx + Math.cos(an) * 1.4, fy + Math.sin(an) * 1.4], [fx + Math.cos(an + 0.55) * (R - 1.6), fy + Math.sin(an + 0.55) * (R - 1.6)], [fx + Math.cos(an + 0.95) * (R - 2.4), fy + Math.sin(an + 0.95) * (R - 2.4)], [fx + Math.cos(an + 0.35) * 2.2, fy + Math.sin(an + 0.35) * 2.2]], C.blade); }
          k.E(fx, fy, 2.2, 2.2, C.hub); k.R(fx - 0.7, fy - 0.7, 1.3, 1.3, '#ffffff');
        }
      };
      drawFan(15.4, 38, 6.2); drawFan(33.6, 38, 7.4);
      const ex = 24.4, ey = 36.2;
      if (em > 0) mobHurtEyes(k, [[ex, ey]], em, C.pcb, C.itch, 2.6, C.eyeP);
      else if (iq === 2 && fr < 0) { k.R(ex - 3.2, ey, 6.4, 1.6, C.ink); }
      else { k.E(ex, ey, 4.2, 4.2, C.ink); k.E(ex, ey, 3.3, 3.3, C.eyeW); k.E(ex + (boost ? -1 : 0.5), ey + 0.4, 1.8, 2, C.eyeP); k.R(ex - 1.6, ey - 1.8, 1.2, 1.2, '#ffffff'); }
      k.L(ex - 5.2, ey - 5.2, ex - 1.4, ey - 6.4, C.itch, 1.6); k.L(ex + 5, ey - 5.4, ex + 1.4, ey - 6.4, C.itch, 1.6);
      k.L(50, 30, 51.4, 14, C.ink, 1.8);
      const fw = Math.sin(a.t * 6) * 1.1;
      k.P([[51.4, 14], [42.4 + fw, 16.4], [50.4, 20]], C.ink); k.P([[50.8, 15.2], [44.2 + fw, 16.7], [50, 19]], C.flag);
      k.R(46.8, 16.4, 1.6, 1.6, C.pcbD);
      if (boost) { for (let i = 0; i < 3; i++) { const yy = 30 + i * 5 + Math.sin(a.t * 22 + i) * 1.2; k.L(3.4, yy, i === 1 ? -4 : -1, yy + Math.sin(a.t * 26 + i * 1.6) * 1.4, i === 1 ? '#ffd27a' : '#ff9b4a', 1.8); } k.R(1, 33, 2.4, 2.4, '#fff3c4'); }
    });
  };

  /* 过载小鬼（3/4 面）：机架右侧面有散热槽、顶上警灯，黄眼与 503 往左压，线缆手臂朝玩家甩；攻击时跳起砸地 */
  MOB_Q.overload = function (k, a) {
    const C = { ink: '#0e141c', rack: '#2f3b4e', rackD: '#1f2838', rackL: '#465872', face: '#3a4860', ledG: '#5fe08a', ledY: '#ffd166', ledR: '#ff5a4a', ledOff: '#3a2a2e', eye: '#ffe36b', eyeD: '#c98a1e', mouth: '#0a0c12', fang: '#fff6e0', red: '#ff4a3a', redD: '#a82018', amber: '#ffb232', smoke: '#cfd8e2', cableA: '#ffd166', cableB: '#5fe0e8', cableC: '#ff6b6b', foot: '#1a222e' };
    const fr = a.atkFr, hf = a.hfr, em = eyeState(hf, a.dead), iq = a.iq, tw = a.tw, boost = fr >= 2 && fr <= 4;
    const fc = 25.6 - 2.2 * tw;
    const jump = hf >= 0 ? 0 : (fr < 0 ? 0 : [0, -3, -6, -4, 2, 1, 0][fr] || 0);
    mobBody(k, a, () => {
      if (hf < 0) { const ph = iq % 4; k.E(8.6, 20 - ph * 2.4, 2.3, 2, C.smoke); k.E(51, 21 - ((iq + 2) % 4) * 2.2, 2.2, 1.9, C.smoke); }
      else { k.E(7.6, 14, 3, 2.6, C.smoke); k.E(52, 13, 2.8, 2.4, C.smoke); }
      part(k, C.ink, (q) => { q.E(fc - 6.2, 58.4, 5.4, 2.8, C.foot); q.E(fc + 6.8, 58.8, 4.4, 2.6, C.foot); });
      withBob(k, 0, jump, () => {
        part(k, C.ink, (q) => { q.R(fc - 5.2, 13.6, 9.2, 3.2, C.rackD); });
        const on = hf >= 0 ? hf < 2 : (iq % 2 === 0) || boost;
        part(k, C.ink, (q) => { q.E(fc - 1, 10.4, 4.6, 4.2, on ? C.red : C.redD); });
        if (on) { k.E(fc - 2.4, 9.2, 1.5, 1.3, '#ffd0c4'); k.R(fc - 11, 8.6, 4.2, 1.2, C.amber); k.R(fc + 7, 8.6, 4.2, 1.2, C.amber); }
        part(k, C.ink, (q) => { q.P([[36.6, 16.4], [45.6, 19], [45.6, 53], [36.6, 56.4]], C.rackD); });
        for (let i = 0; i < 4; i++) k.R(38.6, 23 + i * 7.4, 4.8, 1.6, C.rack);
        part(k, C.ink, (q) => { q.P([[13.6, 16.4], [36.6, 16.4], [36.6, 56.4], [13.6, 55]], C.rack); });
        k.R(15, 17.4, 20.4, 1.6, C.rackL); k.R(15, 46.4, 20.4, 1.2, C.rackD); k.R(15, 31.4, 20.4, 1.2, C.rackD);
        const ey = 23.4, e1 = fc - 5.8, e2 = fc + 5.2;
        if (em > 0) { for (const e of [[e1, ey], [e2, ey]]) k.E(e[0], e[1], 4.2, 3, C.face); mobHurtEyes(k, [[e1, ey], [e2, ey]], em, C.face, C.eye, 2.6, C.eyeD); }
        else if (iq === 2 && fr < 0) { k.R(e1 - 4, ey - 1.4, 7.4, 3, C.face); k.R(e2 - 3.6, ey - 1.4, 7.4, 3, C.face); k.R(e1 - 3.6, ey - 0.6, 6.4, 1.4, C.eye); k.R(e2 - 3.2, ey - 0.6, 6.4, 1.4, C.eye); }
        else {
          k.P([[e1 - 4, ey - 3], [e1 + 3.4, ey - 0.6], [e1 + 3.4, ey + 2.8], [e1 - 4, ey + 1.4]], C.eye); k.P([[e2 + 4, ey - 3], [e2 - 3.4, ey - 0.6], [e2 - 3.4, ey + 2.8], [e2 + 4, ey + 1.4]], C.eye);
          k.R(e1 - 1.2, ey - 0.4, 1.8, 2.2, C.eyeD); k.R(e2 - 0.4, ey - 0.4, 1.8, 2.2, C.eyeD);
        }
        const mo = boost ? 1.4 : 0;
        part(k, C.ink, (q) => { q.P([[fc - 6.8, 26.6], [fc + 7.2, 26.6], [fc + 5.2, 29.2 + mo], [fc, 28.4 + mo], [fc - 4.8, 29.2 + mo]], C.mouth); });
        k.P([[fc - 5, 26.6], [fc - 2.8, 26.6], [fc - 3.8, 28.8]], C.fang); k.P([[fc + 5.8, 26.6], [fc + 3.6, 26.6], [fc + 4.6, 28.8]], C.fang);
        const digs = ['5', '0', '3'], bx = fc - 10.4;
        for (let i = 0; i < 3; i++) {
          const dx = bx + i * 6.8, lit = hf === 1 && i === 1 ? '8' : (hf === 0 && i === 2 ? '5' : digs[i]);
          k.R(dx - 1, 32.6, 7.2, 11.4, '#2a1216'); digit(k, dx, 34, lit, C.red, 1.7);
        }
        const leds = [C.ledG, C.ledG, C.ledY, C.ledG, C.ledR, C.ledG, C.ledY, C.ledG];
        for (let i = 0; i < 8; i++) { const blink = boost ? (i % 3 === 0) : ((iq + i) % 4 !== 0); k.R(16 + i * 2.4, 49.2, 1.6, 1.6, blink ? leds[i] : C.ledOff); }
        const wave = (i) => Math.sin(a.t * 6 + i * 2.1) * 3 + (boost ? -3 : 0) + (hf >= 0 ? -2 : 0);
        const cab = (x0, y0, col, i, sg) => {
          const w = wave(i), ex = x0 + sg * 8, ey2 = y0 - 6 + w, fx = ex + sg * 4, fy = ey2 - 6 + w * 0.8;
          k.L(x0, y0, ex, ey2, C.ink, 3.2); k.L(ex, ey2, fx, fy, C.ink, 3.2); k.L(x0, y0, ex, ey2, col, 1.8); k.L(ex, ey2, fx, fy, col, 1.8);
          k.E(fx, fy, 2.2, 2.2, C.ink); k.E(fx, fy, 1.2, 1.2, col);
        };
        cab(14.2, 35, C.cableA, 0, -1); cab(14.2, 42.4, C.cableC, 1, -1); cab(45.4, 36, C.cableB, 2, 1); cab(45.4, 44, C.cableA, 3, 1);
        if (fr === 4) { sparkle(k, 19, 57, '#ffe36b', '#ff5a4a'); sparkle(k, 40, 57, '#ffe36b', '#ff5a4a'); k.R(fc, 56, 3, 3, '#ffd166'); }
      });
    });
  };

  // 对外入口：view 0 = 正面原画（入场亮相用），其余 = 朝玩家的 3/4 面（主视角，待机 / 攻击 / 受击 / 转身都在这里）
  ['m404', 'm429', 'mojibake', 'token', 'context', 'truncated', 'wrapper', 'inject', 'gpu', 'overload'].forEach((id) => {
    const F = mf[id], Qd = MOB_Q[id];
    MOB_ART[id] = function (k, pose) {
      const a = mobAnim(pose, id);
      if (a.view === 0) return F(k, Object.assign({}, a, { atkFr: -1, hfr: -1, hfr6: -1, draw: -1, dead: false, ax: 0, ay: 0, ar: 0, bdx: 0, bdy: 0, brot: 0 }));
      return Qd(k, a);
    };
  });

  // 小怪帧表元数据（证据图 / 审计用）：每只怪四类动作帧数与待机帧率
  const MOB_FRAMES = {};
  Object.keys(MOB_CFG).forEach((id) => {
    const C = MOB_CFG[id];
    MOB_FRAMES[id] = { idle: C.idle, atk: C.ax.length, hurt: C.hx.length, down: C.nx.length, rate: C.rate, idleMs: Math.round(1000 / C.rate), atkBodyFrames: C.aN };
  });

  /* ============================================================
  /* ============================================================
   * 战斗英雄整帧动画（v2：assets/frames/<id>-<right|left>/<act>_<n>.webp）
   * - 画布 480×480 真透明，脚底锚点 y=442，水平中轴 x=240
   * - idle:6 / attack:8 / turn:4（侧面→正面）/ hurt:6 / ult:按原图真实帧数（9或10）
   * - 按「英雄 + 朝向」按需懒加载，零多余 404
   * ============================================================ */
  const FRAME_VER = 'v=46';
  const HERO_IDS = ['chatgpt', 'claude', 'deepseek', 'gemini', 'grok', 'kimi', 'minimax', 'qwen'];
  const HERO_SET = {}; HERO_IDS.forEach((id) => { HERO_SET[id] = 1; });
  const ULT_FRAME_COUNTS = {
    chatgpt: 9, claude: 10, deepseek: 10, gemini: 9,
    grok: 9, kimi: 9, minimax: 9, qwen: 10,
  };
  const HERO_ANIM_META = {
    chatgpt:  { atk: { dur: 0.74, hit: 0.46 }, ult: { dur: 1.45, hit: 0.55 }, hurtDur: 0.50 },
    claude:   { atk: { dur: 0.82, hit: 0.45 }, ult: { dur: 1.35, hit: 0.58 }, hurtDur: 0.58 },
    deepseek: { atk: { dur: 0.62, hit: 0.44 }, ult: { dur: 1.30, hit: 0.42 }, hurtDur: 0.47 },
    gemini:   { atk: { dur: 0.64, hit: 0.42 }, ult: { dur: 1.30, hit: 0.50 }, hurtDur: 0.50 },
    grok:     { atk: { dur: 0.88, hit: 0.48 }, ult: { dur: 1.40, hit: 0.58 }, hurtDur: 0.59 },
    kimi:     { atk: { dur: 0.86, hit: 0.46 }, ult: { dur: 1.30, hit: 0.48 }, hurtDur: 0.65 },
    minimax:  { atk: { dur: 0.68, hit: 0.45 }, ult: { dur: 1.30, hit: 0.50 }, hurtDur: 0.49 },
    qwen:     { atk: { dur: 0.84, hit: 0.46 }, ult: { dur: 1.25, hit: 0.48 }, hurtDur: 0.57 },
  };
  const HERO_POSES = ['atk', 'hurt', 'ult'];
  const TURN_KINDS = [['t', 4], ['h', 6]];
  const TURN_MS = 75;
  const _frameBank = {}; // [heroId + ':' + side][act] = Image[]

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function imgLoaded(im) { return !!(im && im.complete && im.naturalWidth > 0); }
  function frameCountsFor(heroId) {
    return { idle: 6, attack: 8, turn: 4, hurt: 6, ult: ULT_FRAME_COUNTS[heroId] || 9 };
  }
  function preloadHeroFrames(heroId, dir) {
    if (!HERO_SET[heroId]) return null;
    const side = dir < 0 ? 'left' : 'right';
    const key = heroId + ':' + side;
    if (_frameBank[key]) return _frameBank[key];
    const counts = frameCountsFor(heroId);
    const bank = _frameBank[key] = {};
    Object.keys(counts).forEach((act) => {
      const n = counts[act];
      const arr = bank[act] = [];
      for (let i = 1; i <= n; i++) {
        const im = new Image();
        im.decoding = 'async';
        im.src = 'assets/frames/' + heroId + '-' + side + '/' + act + '_' + i + '.webp?' + FRAME_VER;
        arr.push(im);
      }
    });
    return bank;
  }
  function preloadTurn(heroId, dir) {
    if (!HERO_SET[heroId]) return;
    if (dir) preloadHeroFrames(heroId, dir);
    else { preloadHeroFrames(heroId, 1); preloadHeroFrames(heroId, -1); }
  }
  function turnFrames(heroId, kind, dir) {
    const bank = preloadHeroFrames(heroId, dir || 1);
    if (!bank) return null;
    const act = kind === 'h' ? 'hurt' : 'turn';
    const arr = bank[act];
    if (!arr || !arr.length) return null;
    for (let i = 0; i < arr.length; i++) if (!imgLoaded(arr[i])) return null;
    return arr;
  }
  function heroAnimMeta(heroId, pose) {
    const cfg = HERO_ANIM_META[heroId] || HERO_ANIM_META.gemini;
    if (pose === 'atk') return { n: 8, origN: 8, dur: cfg.atk.dur, ms: Math.round(cfg.atk.dur / 8 * 1000), hit: cfg.atk.hit, loop: false, front: false };
    if (pose === 'ult') {
      const n = ULT_FRAME_COUNTS[heroId] || 9;
      return { n, origN: n, dur: cfg.ult.dur, ms: Math.round(cfg.ult.dur / n * 1000), hit: cfg.ult.hit, loop: false, front: false };
    }
    if (pose === 'hurt') return { n: 6, origN: 6, dur: cfg.hurtDur, ms: Math.round(cfg.hurtDur / 6 * 1000), hit: 0.45, loop: false, front: false };
    return { n: 6, origN: 6, dur: 1.02, ms: 170, hit: 0.45, loop: true, front: pose === 'front' };
  }
  function heroHurtDur(heroId) { return (HERO_ANIM_META[heroId] || HERO_ANIM_META.gemini).hurtDur; }
  function heroHurt(heroId, dir, p) {
    const pp = clamp01(p);
    const bank = preloadHeroFrames(heroId, dir || 1);
    const arr = bank && bank.hurt;
    if (arr && arr.length) {
      const idx = Math.min(arr.length - 1, Math.floor(pp * arr.length));
      if (imgLoaded(arr[idx])) return { img: arr[idx] };
    }
    return { rig: pp };
  }

  let _rigCv = null, _rigCtx = null;
  function drawSpriteFlash(img, ctx, flash, dx, dy, dw, dh) {
    const FW = img.naturalWidth || 480, FH = img.naturalHeight || 480;
    if (!_rigCv) { _rigCv = document.createElement('canvas'); _rigCtx = _rigCv.getContext('2d'); }
    if (_rigCv.width !== FW || _rigCv.height !== FH) { _rigCv.width = FW; _rigCv.height = FH; }
    const c2 = _rigCtx;
    c2.setTransform(1, 0, 0, 1, 0, 0);
    c2.globalCompositeOperation = 'source-over';
    c2.globalAlpha = 1;
    c2.clearRect(0, 0, FW, FH);
    c2.imageSmoothingEnabled = true;
    c2.drawImage(img, 0, 0, FW, FH);
    c2.globalCompositeOperation = 'source-atop';
    c2.fillStyle = 'rgba(255,255,255,' + flash + ')';
    c2.fillRect(0, 0, FW, FH);
    c2.globalCompositeOperation = 'source-over';
    ctx.drawImage(_rigCv, dx != null ? dx : 0, dy != null ? dy : 0, dw != null ? dw : 64, dh != null ? dh : 80);
  }

  /* 480×480 正方形帧映射到 64×80 逻辑框（脚底中心 = (32, 80)）：
   * S=96×96 等比不压扁，站高 73.0，脚底 y=442/480 精准贴地 y=80。 */
  const V2_FRAME_S = 96;
  const V2_FRAME_DX = 32 - V2_FRAME_S / 2;
  const V2_FRAME_DY = 80 - V2_FRAME_S * (442 / 480);
  function drawFrameImage(ctx, img, flash) {
    const isSquare = img.naturalWidth > 0 && Math.abs(img.naturalWidth - img.naturalHeight) <= 2;
    const dx = isSquare ? V2_FRAME_DX : 0;
    const dy = isSquare ? V2_FRAME_DY : 0;
    const dw = isSquare ? V2_FRAME_S : 64;
    const dh = isSquare ? V2_FRAME_S : 80;
    ctx.imageSmoothingEnabled = true;
    if (flash > 0.01) drawSpriteFlash(img, ctx, Math.min(0.85, flash), dx, dy, dw, dh);
    else ctx.drawImage(img, dx, dy, dw, dh);
  }

  function frameImgOf(heroId, pose, p, t, seed, dir) {
    const bank = preloadHeroFrames(heroId, dir || 1);
    if (!bank) return null;
    if (pose === 'front') {
      const turnArr = bank.turn;
      if (turnArr && turnArr.length && imgLoaded(turnArr[turnArr.length - 1])) return turnArr[turnArr.length - 1];
      const idleArr = bank.idle;
      return (idleArr && idleArr.length && imgLoaded(idleArr[0])) ? idleArr[0] : null;
    }
    const act = pose === 'atk' ? 'attack' : pose;
    const arr = bank[act];
    if (!arr || !arr.length) return null;
    let u;
    if (act === 'idle') { u = ((t / 1.02) + (seed || 0) * 0.137) % 1; if (u < 0) u += 1; }
    else u = Math.max(0, Math.min(0.9999, p));
    const idx = Math.min(arr.length - 1, Math.floor(u * arr.length));
    if (imgLoaded(arr[idx])) return arr[idx];
    for (let d = 1; d < arr.length; d++) {
      if (idx - d >= 0 && imgLoaded(arr[idx - d])) return arr[idx - d];
      if (idx + d < arr.length && imgLoaded(arr[idx + d])) return arr[idx + d];
    }
    return (bank.idle && imgLoaded(bank.idle[0])) ? bank.idle[0] : null;
  }

  function drawHeroSprite(ctx, heroId, x, y, block, opts) {
    opts = opts || {};
    const pose = opts.pose || 'idle';
    const p = clamp01(opts.p != null ? opts.p : 0);
    const t = opts.t || 0, seed = opts.seed || 0, dir = opts.dir || 1;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // 战斗画布有 2 倍分辨率，保留平滑位移，避免缓动时整像素跳格。
    ctx.translate(x - 32 * block, y - 80 * block);
    ctx.scale(block, block);
    if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
    if (opts.frame) {
      drawFrameImage(ctx, opts.frame, opts.flash || 0);
      ctx.restore();
      return;
    }
    const fimg = frameImgOf(heroId, pose, p, t, seed, dir);
    if (fimg) {
      drawFrameImage(ctx, fimg, opts.flash || 0);
      ctx.restore();
      return;
    }
    // 极短网络加载窗口的轻量剪影占位（不绘制废弃块状老角色）
    const col = (G.DATA && G.DATA.HERO_BY_ID && G.DATA.HERO_BY_ID[heroId] && G.DATA.HERO_BY_ID[heroId].color) || '#e8c47a';
    ctx.globalAlpha *= 0.45;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(32, 22, 9, 10, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(32, 52, 12, 22, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* 小怪像素光栅缓存：手绘妖怪的 kit 原语（R/E/P/L/star）先画进 64×64 的 RGBA 像素缓冲，再用 putImageData 贴成小画布；
   * 1700 多次填充变成纯数组写入（约 0.1ms），所以待机摆动、攻击动作帧、受击闪白都能保持 60fps 的连续动画。
   * 与原 canvas kit 的取整 / 扫描线 / 八向描边语义逐条一致。 */
  const _mobCache = {};
  const _colCache = new Map();
  function parseCol(c) {
    let v = _colCache.get(c);
    if (v) return v;
    let r = 255, g = 255, b = 255, a = 255;
    if (c[0] === '#') {
      if (c.length === 4) { r = parseInt(c[1] + c[1], 16); g = parseInt(c[2] + c[2], 16); b = parseInt(c[3] + c[3], 16); }
      else { r = parseInt(c.slice(1, 3), 16); g = parseInt(c.slice(3, 5), 16); b = parseInt(c.slice(5, 7), 16); if (c.length >= 9) a = parseInt(c.slice(7, 9), 16); }
    } else {
      const m = c.match(/rgba?(([^)]+))/);
      if (m) { const q = m[1].split(',').map(Number); r = q[0]; g = q[1]; b = q[2]; if (q.length > 3) a = Math.round(q[3] * 255); }
    }
    v = [r | 0, g | 0, b | 0, a | 0]; _colCache.set(c, v); return v;
  }
  function pixKit(buf) {
    const S = 64;
    // 迷你变换栈：与原 canvas kit 的 save/translate/rotate/scale/globalAlpha 对齐（矩阵 [a,b,c,d,e,f]）
    const st = [];
    let m = [1, 0, 0, 1, 0, 0], ga = 1;
    const colOf = (c) => { const p = parseCol(c); return ga >= 0.999 ? p : [p[0], p[1], p[2], Math.round(p[3] * ga)]; };
    const tx = (x, y) => { const p = m; return [p[0] * x + p[2] * y + p[4], p[1] * x + p[3] * y + p[5]]; };
    const axis = () => m[1] === 0 && m[2] === 0;
    const put = (x, y, col) => {
      if (x < 0 || y < 0 || x >= S || y >= S) return;
      const i = (y * S + x) * 4;
      if (col[3] === 255) { buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = 255; }
      else if (col[3] > 0) {
        const sa = col[3] / 255, da = buf[i + 3] / 255, oa = sa + da * (1 - sa);
        if (oa <= 0) return;
        buf[i] = (col[0] * sa + buf[i] * da * (1 - sa)) / oa;
        buf[i + 1] = (col[1] * sa + buf[i + 1] * da * (1 - sa)) / oa;
        buf[i + 2] = (col[2] * sa + buf[i + 2] * da * (1 - sa)) / oa;
        buf[i + 3] = oa * 255;
      }
    };
    const rectRaw = (x0, y0, w, h, col) => {
      if (w <= 0 || h <= 0 || col[3] <= 0) return;
      const x1 = x0 + w, y1 = y0 + h;
      const ax = Math.max(0, x0), bx = Math.min(S, x1), ay = Math.max(0, y0), by = Math.min(S, y1);
      if (col[3] === 255) {
        const r = col[0], g = col[1], b = col[2];
        for (let yy = ay; yy < by; yy++) {
          let i = (yy * S + ax) * 4;
          for (let xx = ax; xx < bx; xx++, i += 4) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255; }
        }
      } else {
        for (let yy = ay; yy < by; yy++) for (let xx = ax; xx < bx; xx++) put(xx, yy, col);
      }
    };
    const scan = (pts, col) => {
      if (col[3] <= 0 || pts.length < 3) return;
      let mn = 1e9, mx = -1e9;
      for (const p of pts) { if (p[1] < mn) mn = p[1]; if (p[1] > mx) mx = p[1]; }
      const y0 = Math.max(0, Math.floor(mn)), y1 = Math.min(S - 1, Math.ceil(mx));
      for (let y = y0; y <= y1; y++) {
        const yc = y + 0.5, xs = [];
        for (let i = 0; i < pts.length; i++) {
          const p0 = pts[i], p1 = pts[(i + 1) % pts.length];
          if ((p0[1] <= yc && p1[1] > yc) || (p1[1] <= yc && p0[1] > yc)) xs.push(p0[0] + (yc - p0[1]) / (p1[1] - p0[1]) * (p1[0] - p0[0]));
        }
        xs.sort((u, v) => u - v);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.round(xs[k]), xb = Math.round(xs[k + 1]);
          if (xb > xa) rectRaw(xa, y, xb - xa, 1, col);
        }
      }
    };
    const K = {
      ctx: null, globalAlpha: 1,
      save() { st.push([m.slice(), ga]); },
      restore() { const t = st.pop(); if (t) { m = t[0]; ga = t[1]; K.globalAlpha = ga; } },
      translate(x, y) { const p = m; p[4] += p[0] * x + p[2] * y; p[5] += p[1] * x + p[3] * y; },
      scale(sx, sy) { const p = m; p[0] *= sx; p[1] *= sx; p[2] *= sy; p[3] *= sy; },
      rotate(r) {
        const p = m, c = Math.cos(r), sn = Math.sin(r);
        const a = p[0], b = p[1], cc = p[2], d = p[3];
        p[0] = c * a - sn * b; p[1] = sn * a + c * b; p[2] = c * cc - sn * d; p[3] = sn * cc + c * d;
      },
      R(x, y, w, h, c) {
        if (!c || w <= 0 || h <= 0) return;
        const col = colOf(c); if (col[3] <= 0) return;
        if (axis()) {
          const xa = Math.round(m[0] * x + m[4]), xb = Math.round(m[0] * (x + w) + m[4]);
          const ya = Math.round(m[3] * y + m[5]), yb = Math.round(m[3] * (y + h) + m[5]);
          rectRaw(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya), col);
        } else {
          scan([tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h)], col);
        }
      },
      E(cx, cy, rx, ry, c) {
        if (!c) return;
        cx = Math.round(cx); cy = Math.round(cy);
        const iy = Math.max(1, Math.round(ry));
        for (let dy = -iy; dy <= iy; dy++) {
          const t = dy / (iy + 0.35);
          const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
          if (w > 0) K.R(cx - w, cy + dy, w * 2 + 1, 1, c);
        }
      },
      P(pts, c) {
        if (!c || !pts || pts.length < 3) return;
        const col = colOf(c); if (col[3] <= 0) return;
        scan(axis() && m[0] === 1 && m[3] === 1 && m[1] === 0 ? pts : pts.map((p) => tx(p[0], p[1])), col);
      },
      L(x0, y0, x1, y1, c, w) {
        if (!c) return;
        w = w || 1;
        let p0 = tx(x0, y0), p1 = tx(x1, y1);
        x0 = Math.round(p0[0]); y0 = Math.round(p0[1]); x1 = Math.round(p1[0]); y1 = Math.round(p1[1]);
        const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx - dy, guard = 0;
        while (guard++ < 400) {
          K.R(x0 - Math.floor((w - 1) / 2), y0 - Math.floor((w - 1) / 2), w, w, c);
          if (x0 === x1 && y0 === y1) break;
          const e2 = 2 * err;
          if (e2 > -dy) { err -= dy; x0 += sx; }
          if (e2 < dx) { err += dx; y0 += sy; }
        }
      },
      star(cx, cy, r, c, rot) {
        rot = rot || 0;
        const pts = [];
        for (let i = 0; i < 8; i++) {
          const rr = i % 2 ? r * 0.42 : r;
          const ang = rot + i * Math.PI / 4 - Math.PI / 2;
          pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]);
        }
        K.P(pts, c);
      },
    };
    // MOB_ART 里读 k.ctx.save/translate/rotate/scale/globalAlpha，这里把 k.ctx 指回 K 自己
    K.ctx = new Proxy(K, {
      get(t, k) { if (k === 'globalAlpha') return ga; return t[k]; },
      set(t, k, v) { if (k === 'globalAlpha') { ga = v; t.globalAlpha = v; return true; } t[k] = v; return true; },
    });
    return K;
  }

  function mobRaster(artId, fn, pose, flash) {
    const t = pose ? (pose.t || 0) : 0;
    const atk = pose && pose.atk != null ? pose.atk : null;
    const hurt = pose && pose.hurt != null ? Math.round(pose.hurt * 12) / 12 : null;
    const down = pose && pose.down != null ? Math.round(pose.down * 8) / 8 : null;
    flash = flash ? Math.round(flash * 10) / 10 : 0;
    let c = _mobCache[artId];
    const aq = atk == null ? -1 : Math.round(atk * 10) / 10;
    const changed = !c
      || (c.atk == null) !== (atk == null) || (c.hurt == null) !== (hurt == null) || (c.down == null) !== (down == null)
      || Math.abs(flash - c.flash) > 0.01
      || (atk == null && hurt == null && down == null ? Math.abs(t - c.t) > 0.045
        : (Math.abs((c.atkVal == null ? -1 : c.atkVal) - aq) > 0.03 || Math.abs(t - c.t) > 0.22
          || Math.abs((c.hurt == null ? -1 : c.hurt) - (hurt == null ? -1 : hurt)) > 0.04
          || Math.abs((c.down == null ? -1 : c.down) - (down == null ? -1 : down)) > 0.01));
    if (changed) {
      if (!c) {
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
        const cctx = cv.getContext('2d');
        c = _mobCache[artId] = { cv, cctx, img: cctx.createImageData(64, 64), buf: new Uint8ClampedArray(64 * 64 * 4), t: -9, atk: undefined, atkVal: -1, hurt: undefined, down: undefined, flash: -1 };
      }
      const buf = c.buf;
      buf.fill(0);
      fn(pixKit(buf), pose || null);
      if (flash > 0) {
        for (let i = 0; i < buf.length; i += 4) {
          if (buf[i + 3]) {
            buf[i] += (255 - buf[i]) * flash; buf[i + 1] += (255 - buf[i + 1]) * flash; buf[i + 2] += (255 - buf[i + 2]) * flash;
            buf[i + 3] += (255 - buf[i + 3]) * flash;
          }
        }
      }
      c.img.data.set(buf);
      c.cctx.putImageData(c.img, 0, 0);
      c.t = t; c.atk = atk; c.atkVal = aq; c.hurt = hurt; c.down = down; c.flash = flash;
    }
    return c.cv;
  }

  function drawMobSprite(ctx, artId, x, y, block, opts) {
    opts = opts || {};
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x - 32 * block), Math.round(y - 61 * block));
    ctx.scale(block, block);
    if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
    const fn = MOB_ART[artId] || MOB_ART.m404;
    ctx.drawImage(mobRaster(artId, fn, opts.pose, opts.flash), 0, 0, 64, 64);
    ctx.restore();
  }

  // 翅膀开合对称，同一色组复用 17 个像素帧，避免每只灵蝶每帧重算多边形扫描线。
  const butterflyFrames = new Map();
  function drawButterfly(ctx, x, y, block, col, light, phase, alpha) {
    const f = Math.round(16 * (1 - Math.abs(Math.sin(phase || 0))));
    const key = col + ':' + light + ':' + f;
    let frame = butterflyFrames.get(key);
    if (!frame) {
      frame = document.createElement('canvas');
      frame.width = 42; frame.height = 12;
      drawButterflyArt(kit(frame.getContext('2d')), 21, 6, 1, col || '#b78cff', light || '#f0dcff', f / 32);
      butterflyFrames.set(key, frame);
    }
    ctx.save();
    if (alpha != null) ctx.globalAlpha *= alpha;
    ctx.drawImage(frame, x - 21 * block, y - 6 * block, 42 * block, 12 * block);
    ctx.restore();
  }

  G.ART = {
    kit, part, eye, drawHeroSprite, drawMobSprite, drawButterfly, drawButterflyArt,
    MOB_ART, HERO_POSES, heroAnimMeta, heroHurt, heroHurtDur, turnFrames,
    TURN_KINDS, TURN_MS, MOB_CFG, MOB_FRAMES, preloadTurn, preloadHeroFrames, ULT_FRAME_COUNTS,
  };
})(window);
