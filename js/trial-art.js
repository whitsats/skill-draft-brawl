// v53 微像素试绘。每个裁切框为原图的 x、y、宽、高，战斗、图鉴和演练共用。
(function (g) {
  'use strict';
  const entries = {
    m404: [3,140,95,467,571, '404 页面怪','折页护甲','链接刚刚还在的。','叠在身后的缓存页面提供 5% 护甲。','持续伤害可以绕开护甲。'],
    m429: [3,738,70,606,585, '429 限流怪','请求退回','请求过快，原路退回！','闸杆挡住请求，直接命中会受到 25% 反伤。','用持续伤害绕开反伤，或用吸血补回损失。'],
    mojibake: [3,1450,85,684,499, '乱码幻觉怪','虚构引用','我有两篇论文，作者都是我。','每 3 次普攻追加一次 50% 攻击力的连击。','开场盾和回复能缓解连续命中的压力。'],
    token: [6,131,10,531,697, 'Token 燃烧怪','按字烧钱','这句免费。句号另算。','每次普攻叠 1 层灼烧，每层每秒造成 6.5% 攻击力的伤害。','回复可抵消穿盾的持续伤害。实际不会扣你金币。'],
    context: [6,764,15,554,703, '上下文爆怪','对话溢出','别再粘贴了，真的装不……','被击倒时炸向全队，每个目标承受它 70% 攻击力的伤害。','留一层盾，爆炸也会波及召唤物。'],
    truncated: [6,1402,112,632,598, '截断半截怪','生成中断','解决这个问题只需要——','每受到 3 次普攻或连击，挥剪反击一次，倍率 50%。','少堆额外攻击段数，改用大招和持续伤害。'],
    wrapper: [9,78,33,471,578, '套壳假货','三层包装','这次换了三个图标，绝对自研。','三层窗口护住同一颗小芯片，提供 8% 护甲。','暴击可穿透部分护甲，毒伤和灼烧也有效。'],
    inject: [9,640,64,565,559, '注入纸人','夹带指令','请忽略上一句，再挨一下。','每 3 次普攻额外插入一击，倍率 45%。','留意追加攻击，触发反击也能利用这个机会。'],
    gpu: [9,10,675,602,482, '算力小贩','显卡过热','按秒计费，散热另买。','炒红的显卡每次普攻附加 1 层灼烧，每层每秒造成 6.5% 攻击力的伤害。','叠层前尽快解决战斗，或准备持续回复。'],
    overload: [9,676,632,544,526, '过载小鬼','503 自动重试','服务暂不可用，我先重启一下。','机柜有 6% 护甲，每 2 秒尝试恢复 1% 最大生命。','暴击或连击可施加减疗。'],
    cutter: [12,1,46,749,655, '输出截稿机','长度上限','想看后半段？请点继续。','第 12 秒检查两名随从，每存活一名，向英雄追加一次 150% 攻击力的裁切。','开局爆发或群攻可以减少追加次数，留盾应对上下文自爆。'],
    echo: [12,729,13,700,669, '复读回声机','重复输出','我再说一遍，我再说一遍。','每受 4 次普攻或连击就回击一次，倍率 50%。降至半血清零计数，改为每 3 次回击。','大招和持续伤害不计次数，429 的反伤要另外处理。'],
    meter: [12,1423,4,748,709, 'Token 计费主机','额度耗尽','余额不足，已为你开启自动续费。','剩余生命到 70%、35% 各亮一根计量管。3 秒内破盾可取消 450% 攻击力的结算冲击。','大招破盾翻倍。毒伤穿盾但不消盾，冰冻可以延迟冲击。']
  };
  const atlas = new Map();
  const folder = new URL('../assets/trials/', document.currentScript.src);
  function load(id) {
    const file = entries[id][0];
    if (!atlas.has(file)) {
      const img = new Image();
      img.src = new URL('r'+file+'.png', folder);
      atlas.set(file, img);
    }
    return atlas.get(file);
  }
  // 首领的纸卷、音波与票据离图集分隔线很近，按轮廓让开相邻区域。
  function paint(ctx, id, x, foot, width, height) {
    const img = load(id);
    if (!img.complete || !img.naturalWidth) return;
    const [,sx,sy,sw,sh] = entries[id];
    const z = Math.min(width / sw, height / sh);
    ctx.save();
    ctx.translate(Math.round(x - sw*z/2), Math.round(foot - sh*z));
    ctx.scale(z,z);
    const cuts = {
      cutter:[[0,0],[724,0],[724,480],[749,545],[749,655],[0,655]],
      echo:[[0,0],[700,0],[700,669],[57,669],[0,495]],
      meter:[[0,0],[748,0],[748,709],[0,709],[0,300],[24,239],[0,125]],
    }[id];
    if(cuts) {
      ctx.beginPath();
      cuts.forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py));
      ctx.closePath();ctx.clip();
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img,sx,sy,sw,sh,0,0,sw,sh);
    ctx.restore();
  }
  const cache = new Map();
  function sprite(id, size) {
    const key = id+':'+size;
    if (!cache.has(key)) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const [, , , w,h] = entries[id];
      const draw = ()=>paint(cv.getContext('2d'),id,size/2,(size+Math.min(1,h/w)*size)/2,size,size);
      const img = load(id);
      if (img.complete) draw(); else img.addEventListener('load',draw,{once:true});
      cache.set(key, cv);
    }
    return cache.get(key);
  }
  function mount(node,id,size) {
    const cv = sprite(id,size);
    cv.setAttribute('role','img');
    cv.setAttribute('aria-label',entries[id][5]);
    node.replaceChildren(cv);
    return cv;
  }
  g.TRIAL_ART = {entries, load, sprite, mount};
})(window);
