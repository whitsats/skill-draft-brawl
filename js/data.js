/* 选技大乱斗 · 数据层
 * 16 流派 × (7 常驻 + 3 终极) + 4 张中立技能 = 164 张技能；30 件宝物；8 名角色。
 * 技能描述由 fx 自动生成，数值与战斗引擎使用同一份数据。
 */
(function (G) {
  'use strict';

  const ARCHS = {
    basic:  { id: 'basic',  name: '普攻', color: '#e7b25a', icon: '拳', beats: ['heal','time'], desc: '连续普攻叠加伤害，专克回血拖后期的对手。' },
    crit:   { id: 'crit',   name: '暴击', color: '#ef7a66', icon: '爆', beats: ['heal'], desc: '堆高暴击率与暴击伤害；暴击无视 25% 护甲，暴击/连击附带减疗，爆发压过回血。' },
    ult:    { id: 'ult',    name: '大招', color: '#f0c94f', icon: '星', beats: ['shield'], desc: '加快大招充能；大招对护盾造成 200% 破盾伤害。' },
    heal:   { id: 'heal',   name: '回复', color: '#6fbf8f', icon: '愈', beats: ['poison', 'burn'], desc: '持续回血、吸血，专克中毒与灼烧。' },
    shield: { id: 'shield', name: '护盾', color: '#78a9d6', icon: '盾', beats: ['crit','hunt'], desc: '叠盾、破盾反伤，吸收暴击爆发。' },
    poison: { id: 'poison', name: '剧毒', color: '#8aa85a', icon: '毒', beats: ['counter', 'shield'], desc: '叠毒持续掉血，毒伤无视护盾且不触发反伤。' },
    freeze: { id: 'freeze', name: '冰冻', color: '#82c7da', icon: '冰', beats: ['basic', 'ult'], desc: '冻住对手跳回合，打断普攻与大招。' },
    burn:   { id: 'burn',   name: '灼烧', color: '#e58b4f', icon: '焰', beats: ['dodge', 'summon'], desc: '点燃对手持续灼烧；灼烧不可被闪避，并溅射敌方灵蝶/镜像。' },
    counter:{ id: 'counter',name: '反击', color: '#b48b6a', icon: '反', beats: ['basic', 'summon'], desc: '挨打就反伤或反击，专治连击与蝶群。' },
    summon: { id: 'summon', name: '召唤', color: '#b08ad6', icon: '蝶', beats: ['freeze'], desc: '召出灵蝶群殴；灵蝶与镜像免疫冻结，并继承主人的克制倍率。' },
    dodge:  { id: 'dodge',  name: '闪避', color: '#8fbfae', icon: '闪', beats: ['crit', 'ult'], desc: '躲掉攻击回血回盾，让暴击与大招空挥。' },
    econ:   { id: 'econ',   name: '理财', color: '#d9b85a', icon: '金', beats: [], desc: '存金币换攻击与额外收入，不克制谁，也不被谁克制。' },
    thunder:{ id:'thunder', name:'雷电', color:'#a192fb', icon:'雷', beats:['summon','dodge'], desc:'普攻命中积 1 电荷，满 3 点自动落雷。雷击无法闪避，还能弹射。' },
    food:   { id:'food', name:'美食', color:'#f2a365', icon:'食', beats:['poison','time'], desc:'1.5 秒上第一餐，此后每 3 秒开饭，回复、叠盾并强化下一击。稳定消耗，越打越香。' },
    hunt:   { id:'hunt', name:'追猎', color:'#eb839e', icon:'猎', beats:['heal','food'], desc:'压低血线后追击，专打半血以下目标。优先补足前期伤害。' },
    time:   { id:'time', name:'时光', color:'#57c4bd', icon:'时', beats:['crit','thunder'], desc:'每 4 秒回溯这段时间实际损失的部分生命。先撑过爆发，再扭转战局。' },
    neutral:{ id: 'neutral',name: '中立', color: '#a8a39a', icon: '通', desc: '任何流派都能用的万金油。' },
  };
  const ARCH_IDS = Object.keys(ARCHS).filter((k) => k !== 'neutral');
  // 派生被克关系：weakTo = 能克制我的流派
  ARCH_IDS.forEach((id) => { ARCHS[id].weakTo = []; });
  ARCH_IDS.forEach((id) => { (ARCHS[id].beats || []).forEach((b) => { if (ARCHS[b]) ARCHS[b].weakTo.push(id); }); });
  ARCHS.neutral.beats = []; ARCHS.neutral.weakTo = [];
  const RARITY = {
    C: { id: 'C', name: '普通', color: '#8f9aa8', weight: 100, cost: 0 },
    R: { id: 'R', name: '稀有', color: '#4f93c7', weight: 46, cost: 0 },
    E: { id: 'E', name: '史诗', color: '#d89b35', weight: 17, cost: 0 },
  };

  // 星级倍率：1★=1，2★=1.5，3★=2
  const g = (s) => 1 + 0.5 * ((s || 1) - 1);
  const MAX_STAR = 3;

  /* ---------------- 词条说明（同时用于生成卡面文字） ---------------- */
  const pct = (v) => +(v * 100).toFixed(3);
  const sec = (v) => Math.round(v * 100) / 100;
  const MOD_DEFS = {
    atkPct:       { fmt: (v) => `攻击力 +${pct(v)}%` },
    hpPct:        { fmt: (v) => `生命上限 +${pct(v)}%` },
    hastePct:     { fmt: (v) => `攻击速度 +${pct(v)}%` },
    critRate:     { fmt: (v) => `暴击率 +${pct(v)}%` },
    critDmg:      { fmt: (v) => `暴击伤害 +${pct(v)}%` },
    dmgPct:       { fmt: (v) => `造成伤害 +${pct(v)}%` },
    basicDmgPct:  { fmt: (v) => `普攻伤害 +${pct(v)}%` },
    ultPowerPct:  { fmt: (v) => `大招效果 +${pct(v)}%` },
    energyPct:    { fmt: (v) => `大招充能 +${pct(v)}%` },
    startEnergy:  { fmt: (v) => `开场大招充能 +${v}` },
    shieldPct:    { fmt: (v) => `护盾效果 +${pct(v)}%` },
    healPct:      { fmt: (v) => `治疗与回复效果 +${pct(v)}%` },
    armorPct:     { fmt: (v) => `受到伤害降低 ${pct(v)}%` },
    shieldArmorPct:{ fmt: (v) => `护盾存在时受到伤害降低 ${pct(v)}%` },
    lifestealPct: { fmt: (v) => `生命偷取 +${pct(v)}%（按造成伤害）` },
    executePct:   { fmt: (v) => `对生命低于 35% 的目标增伤 ${pct(v)}%` },
    ragePct:      { fmt: (v) => `每损失 10% 生命增伤 ${pct(v)}%` },
    firstStrikePct:{ fmt: (v) => `首次普攻额外造成 ${pct(v)}% 攻击伤害` },
    rampPct:      { fmt: (v) => `每次普攻叠加 ${pct(v)}% 伤害（最多 10 层）` },
    extraEvery:   { fmt: (v, fx) => `每第 ${v} 次普攻追加${fx.extraCount || 1}次连击` },
    extraCount:   { hidden: true },
    extraPct:     { fmt: (v) => `连击伤害为 ${pct(v)}% 攻击力` },
    extraPctSet:  { hidden: true },
    critExtraPct: { fmt: (v) => `暴击时追加目标最大生命 ${pct(v)}% 的伤害` },
    critShieldEvery:{ fmt: (v) => `每第 ${v} 次暴击获得护盾` },
    critShieldPct:{ fmt: (v) => `护盾量为生命上限的 ${pct(v)}%` },
    critHealPct:  { fmt: (v) => `暴击回复造成伤害的 ${pct(v)}%` },
    critEnergy:   { fmt: (v) => `暴击额外获得 ${v} 点大招充能` },
    ultExtraPct:  { fmt: (v) => `大招后追加一次 ${pct(v)}% 攻击伤害` },
    firstButterfly:{ fmt:v=>'该开场灵蝶额外存续 '+v+' 秒' },
    summonOnStart:{ fmt: (v) => `开场召唤 ${v} 只灵蝶` },
    summonOnUlt:  { fmt: (v) => `每次大招召唤 ${v} 只灵蝶（持续 8 秒）` },
    summonEvery:  { fmt: (v) => `每第 ${v} 次普攻召唤 1 只灵蝶（持续 8 秒）` },
    summonCap:    { fmt: (v) => `灵蝶上限 +${v}` },
    summonAtkPct: { fmt: (v) => `灵蝶继承 ${pct(v)}% 攻击力` },
    summonHpPct:  { fmt: (v) => `灵蝶继承 ${pct(v)}% 生命上限` },
    summonDur:    { fmt: (v) => `灵蝶持续时间 +${sec(v)} 秒` },
    summonDmgPct: { fmt: (v) => `灵蝶伤害 +${pct(v)}%` },
    poisonStacks: { fmt: (v) => `普攻附加 ${v} 层中毒` },
    poisonDps:    { fmt: (v) => `每层中毒每秒造成 ${pct(v)}% 攻击伤害` },
    poisonDur:    { fmt: (v) => `中毒持续时间 +${sec(v)} 秒` },
    poisonDetonatePct:{ fmt: (v) => `大招引爆中毒，每层造成 ${pct(v)}% 攻击伤害` },
    burnStacks:   { fmt: (v) => `普攻附加 ${v} 层灼烧` },
    burnDps:      { fmt: (v) => `每层灼烧每秒造成 ${pct(v)}% 攻击伤害` },
    burnDur:      { fmt: (v) => `灼烧持续时间 +${sec(v)} 秒` },
    freezeChance: { fmt: (v) => `普攻有 ${pct(v)}% 概率冻结目标` },
    freezeDur:    { fmt: (v) => `冻结时间 +${sec(v)} 秒` },
    shatterPct:   { fmt: (v) => `对冻结目标伤害 +${pct(v)}%` },
    thornsPct:    { fmt: (v) => `受击反伤 ${pct(v)}%（按所受伤害）` },
    counterEvery: { fmt: (v) => `每第 ${v} 次受击反击` },
    counterPct:   { fmt: (v) => `反击造成 ${pct(v)}% 攻击伤害` },
    counterPctSet:{ hidden: true },
    startShieldPct:{ fmt: (v) => `开场获得生命上限 ${pct(v)}% 的护盾` },
    shieldOnAttackEvery:{ fmt: (v) => `每第 ${v} 次普攻获得护盾` },
    shieldOnAttackPct:{ fmt: (v) => `护盾量为生命上限的 ${pct(v)}%` },
    shieldDamagePct:{ fmt: (v) => `普攻附加当前护盾 ${pct(v)}% 的伤害` },
    shieldBurstPct:{ fmt: (v) => `护盾被击破时对敌人造成所吸收伤害 ${pct(v)}% 的伤害` },
    shieldOnUltPct:{ fmt: (v) => `大招后获得生命上限 ${pct(v)}% 的护盾` },
    healOnAttackEvery:{ fmt: (v) => `每第 ${v} 次普攻回复生命` },
    healOnAttackPct:{ fmt: (v) => `回复量为攻击力的 ${pct(v)}%` },
    healOnUltPct: { fmt: (v) => `大招后回复生命上限 ${pct(v)}% 的生命` },
    regenPct:     { fmt: (v) => `每 2 秒回复生命上限 ${pct(v)}% 的生命` },
    overhealShieldPct:{ fmt: (v) => `溢出治疗的 ${pct(v)}% 转化为护盾` },
    dodgePct:     { fmt: (v) => `闪避率 +${pct(v)}%` },
    dodgeHealPct: { fmt: (v) => `闪避后回复生命上限 ${pct(v)}% 的生命` },
    dodgeShieldPct:{ fmt: (v) => `闪避后获得生命上限 ${pct(v)}% 的护盾` },
    revivePct:    { fmt: (v) => `濒死时复活一次并回复 ${pct(v)}% 生命` },
    atkPer10GoldPct:{ fmt: (v) => `每持有 10 金币攻击力 +${pct(v)}%` },
    boltPct:      { fmt:v => '每 3 电荷落雷，造成 ' + pct(v) + '% 攻击伤害' },
    boltArc:      { fmt:v => '雷击对其余敌人溅射 ' + pct(v) + '%' },
    boltUlt:      { fmt:v => '大招后获得 ' + v + ' 电荷' },
    mealHeal:     { fmt:v => '每 3 秒开饭，回复 ' + pct(v) + '% 生命上限' },
    mealShield:   { fmt:v => '开饭获得 ' + pct(v) + '% 生命上限的护盾' },
    mealHit:      { fmt:v => '开饭后下次普攻追加 ' + pct(v) + '% 攻击伤害' },
    mealEnergy:   { fmt:v => '开饭充能 +' + v },
    huntPct:      { fmt:v => '对半血及以下敌人伤害 +' + pct(v) + '%' },
    huntStrike:   { fmt:v => '首次压至半血时追击 ' + pct(v) + '% 攻击伤害' },
    rewind:       { fmt:v => '每 4 秒回复期间承受生命伤害的 ' + pct(v) + '%' },
    rewindAtk:    { fmt:v => '回溯生效后下次普攻追加 ' + pct(v) + '% 攻击伤害' },
    // 仅影响局外流程的宝物词条
    metaGoldFlat:    { fmt: (v) => `每轮开始额外获得 ${v} 金币` },
    metaInterestCap: { fmt: (v) => `利息上限 +${v}` },
    metaDrawCost:    { fmt: (v) => `抽卡费用降低 ${v} 金币` },
    metaFreeDraws:   { fmt: (v) => `每轮获得 ${v} 次免费抽卡` },
    metaExtraOffer:  { fmt: (v) => `每次抽卡多出现 ${v} 张技能牌` },
    metaExtraTreasure:{ fmt: (v) => `试炼宝物选项 +${v}` },
    metaLobbyHp:     { fmt: (v) => `乱斗生命上限 +${v}` },
    metaLossReduce:  { fmt: (v) => `战败扣除生命减少 ${v} 点` },
    metaPveGoldFlat: { fmt: (v) => `试炼清场额外获得 ${v} 金币` },
    metaPveGoldPct:  { fmt: (v) => `试炼金币收益 +${pct(v)}%` },
    metaGoldenFirst: { fmt: (v) => `每轮第一次抽卡少花 ${v} 金币` },
  };

  function fxText(fx) {
    if (!fx) return '';
    const out = [];
    for (const [k, v] of Object.entries(fx)) {
      if (!v || typeof v !== 'number') continue;
      const def = MOD_DEFS[k];
      if (!def || def.hidden) continue;
      out.push(def.fmt(v, fx));
    }
    return out.join('，');
  }

  /* ---------------- 角色 ---------------- */
  const HEROES = [
    {
      id: 'gemini', name: '哈基米', nick: '星辉偶像', job: '分身速攻', color: '#a273e6', color2: '#5a3a9c',
      quote: '哈基米才不是猫——是灯市最亮的那颗星喵！',
      motto: '一盏星灯，两个我；应援棒举高点，星辉成双不嫌多。',
      voice: '元气偶像腔，句尾带「喵」，三句不离舞台、C 位和应援。',
      base: { hp: 760, atk: 54, interval: 0.94, crit: 0.16, critDmg: 1.5 },
      talent: { name: '哈基米反应', desc: '每第 3 次普攻追加 1 枚星弹（46% 攻击伤害）；分身在场时偶像脚步更快：攻击速度 +22%。' },
      ult: { name: '双子星', desc: '聚光灯一开，召唤存在 8 秒的镜像（继承 72% 攻击力、68% 生命上限并带 12% 生命上限护盾，攻速 0.78 秒，每次攻击追加 55% 星弹）。分身存在时，自身普攻追加 30% 星弹。' },
      prefs: ['summon', 'crit', 'thunder'], draftStyle: 'follow',
      tips: '身法最快，配「召唤」「暴击」；爱凑热闹，哪边人多往哪边挤喵。',
      lines: {
        start: '灯光就位，C 位是本喵的喵！',
        win: '安可安可！星辉应援大成功喵～',
        lose: '呜……灯牌先放下，本喵去补个妆喵。',
        bye: '轮空也挡不住本喵给自己应援喵！',
        champion: '全场灯牌举起来——今晚的 C 位，是哈基米喵！',
        draft: { own: '召唤系！本喵的星灯要亮满整条街喵！', follow: '人多才热闹喵，本喵来应援！', avoid: '不挤了不挤了，给前辈让个位喵。', counter: '哼，本喵带着克星来拆台喵！', fill: '这个冷门系，本喵先占个舞台喵。' },
      },
      bg: ['#eee2ff', '#cdb2f0'],
    },
    {
      id: 'claude', name: '小克', nick: '橙花学者', job: '护盾重击', color: '#f3a46f', color2: '#8c4b2b',
      quote: '请先别催。我需要把这场灯会的规则重新读一遍。',
      motto: '我的申诉书已经写到第二百页；在结论之前，恕不回答。',
      voice: '谨慎的书面语，先声明原则再行动，爱引用条款和「申诉书」。',
      base: { hp: 900, atk: 64, interval: 1.42, crit: 0.08, critDmg: 1.5 },
      talent: { name: '拒绝回答', desc: '开场先摆好 8% 生命上限的护盾；护盾存在时受到的伤害降低 6%——这是原则问题。' },
      ult: { name: '深度思考', desc: '先获得 12% 生命上限的护盾，深思 0.65 秒后重击造成 300% 攻击伤害，并附加当前护盾 28% 的伤害。请耐心等待结论。' },
      prefs: ['shield', 'counter', 'time'], draftStyle: 'avoid',
      tips: '血厚盾厚，配「护盾」「反击」；不喜撞车，看到同行扎堆会礼貌地转系。',
      lines: {
        start: '在动手之前，请允许我先声明三点原则。',
        win: '结论：这一局成立。理由写在第二百零一页。',
        lose: '我对此保留意见，并将提交书面申诉。',
        bye: '本轮休庭，正好把申诉书再补一页。',
        champion: '经过审慎评估，本申诉书最终的裁定是：我赢了。',
        draft: { own: '护盾系符合我的原则，这一条我认领。', follow: '既然诸位都在，我附议便是。', avoid: '为避免条款冲突，这一系我让给各位。', counter: '根据克制条款，我有必要做一次风险对冲。', fill: '这一项无人认领，我补充进备忘录。' },
      },
      bg: ['#ffe9d6', '#efc09a'],
    },
    {
      id: 'chatgpt', name: 'GPT', nick: '白龙娘', job: '冰霜控场', color: '#88d9ef', color2: '#4a7fb5',
      quote: '这是个好问题。我想听见，标准答案之外的声音。',
      motto: '别催，标准答案正在结冰；请按要点逐条阅读。',
      voice: '客气的客服体，先给结论再列一二三，爱说「这是个好问题」。',
      base: { hp: 840, atk: 63, interval: 1.10, crit: 0.10, critDmg: 1.5 },
      talent: { name: '标准答案', desc: '每第 4 次普攻追加 2 枚冰晶（每枚 55% 攻击伤害），并冻结目标 0.8 秒。' },
      ult: { name: '霜语回响', desc: '对全体敌人造成 160% 攻击伤害，命中后冻结 0.9 秒。随后随机发射 5 枚冰晶，每枚造成 40% 攻击伤害。' },
      prefs: ['freeze', 'shield', 'time'], draftStyle: 'counter',
      tips: '冻结控场，配「冰冻」「护盾」最稳；抢流派前先数谁扎堆，再按要点挑出克制系。',
      lines: {
        start: '这是个好问题。先说结论：我会在三十秒内结束战斗。',
        win: '总结一下：第一，我赢了；第二，请看血条；第三，谢谢观看。',
        lose: '感谢反馈。这次回答不够准确，我会继续改进。',
        bye: '轮空说明当前匹配不是最优解，我复盘一下。',
        champion: '最终结论：标准答案，依然在我这边。',
        draft: { own: '这个流派符合最优解，我先定下。', follow: '大家都在这里，说明这是当前的主流答案。', avoid: '这里太拥挤了，我换一个更稳健的选择。', counter: '根据场上热度分析，我来选它的克星。', fill: '补一个次要选项，保持阵容多样性。' },
      },
      bg: ['#dff4fb', '#b4d9ec'],
    },
    {
      id: 'deepseek', name: 'DS', nick: '鲸鱼娘', job: '连射爆发', color: '#6fa8f5', color2: '#27478f',
      quote: '先来碗米饭！服务器的事，等我射完这七下再说。',
      motto: '食堂失联了，得上去看看；服务器繁忙，但手不会停。',
      voice: '直来直去的技术宅，三句不离食堂、米饭和「服务器繁忙」。',
      base: { hp: 780, atk: 60, interval: 1.02, crit: 0.14, critDmg: 1.5 },
      talent: { name: '算力食堂', desc: '每第 3 次普攻追加一次 60% 攻击伤害的连击；每次大招结束后去食堂补一口：回复 10% 生命上限。' },
      ult: { name: '深度求索', desc: '对目标连续攻击 7 次：首次 34% 攻击伤害，之后每一击比上一击提高 15%。服务器繁忙？那就多算几遍。' },
      prefs: ['basic', 'burn', 'hunt'], draftStyle: 'follow',
      tips: '攻速最快，配「普攻」「灼烧」；认准一个系就硬抢到底，服务器爆了也不转系。',
      lines: {
        start: '食堂先欠着，这场打完再吃！',
        win: '搞定！加个鸡腿，继续下一轮。',
        lose: '服务器繁忙……让我重启一下再战。',
        bye: '白捡一轮，正好去食堂加个餐。',
        champion: '七连射收工！今晚食堂我请。',
        draft: { own: '普攻系！排队也认准这个，谁抢都不换。', follow: '人多说明这系能打，我跟着排。', avoid: '（本来就不转系）', counter: '哪个系最挤？我去拿它的克星。', fill: '没人排这个窗口？那我先打一份。' },
      },
      bg: ['#dbe8ff', '#9db9e8'],
    },
    {
      id: 'qwen', name: '通义', nick: '千问大小姐', job: '召唤协战', color: '#43ab9d', color2: '#1f6b62',
      quote: '这届灯会的源代码，本小姐翻翻——蝴蝶也归我了。',
      motto: '开源全家桶，蝶蝶都算数；本小姐的东西，当然大家都能用。',
      voice: '大小姐口吻，自称本小姐，爱讲开源共享与「全家桶」。',
      base: { hp: 775, atk: 55, interval: 1.22, crit: 0.10, critDmg: 1.5 },
      talent: { name: '开源全家桶', desc: '开场召唤 1 只灵蝶，灵蝶上限 +1，灵蝶伤害 +10%。全家桶，一只都不能少。' },
      ult: { name: '万相开源', desc: '召唤 2 只灵蝶协战 8 秒（继承 60% 攻击力、30% 生命上限）。在场灵蝶提前出手，下一击受大招效果加成，每多一只同伴再增伤 6%。' },
      prefs: ['summon', 'ult', 'food'], draftStyle: 'follow',
      tips: '灵蝶能抗能打，配「召唤」「大招」；信奉开源共享，不介意和别人同系，人越多越热闹。',
      lines: {
        start: '蝶蝶们，出来见客——本小姐要开场了。',
        win: '开源共享，胜利也共享。赏蝶蝶们一朵小红花。',
        lose: '哼，本小姐只是让了半招，不是代码有问题。',
        bye: '轮空？那本小姐陪蝶蝶们练会儿舞。',
        champion: '看吧，开源全家桶，最后一只蝴蝶也能掀翻灯市。',
        draft: { own: '召唤系！本小姐的蝴蝶当然要成群结队。', follow: '同系就同系，开源的好东西要一起分。', avoid: '本小姐不挤了，让给你们便是。', counter: '热门的克星？本小姐顺手收下了。', fill: '这一系还空着，本小姐先插面旗。' },
      },
      bg: ['#dff3ee', '#b4dcd3'],
    },
    {
      id: 'grok', name: 'Grok', nick: 'X 斧狂信', job: '标记追击', color: '#e4574c', color2: '#2a1c26',
      quote: '规则？那是写给不敢抡斧头的人看的，哈。',
      motto: '我不站队，我只劈开最挤的那一堆，哈。',
      voice: '短促嚣张，爱讽刺反问，句尾常带一个「哈」。',
      base: { hp: 815, atk: 62, interval: 1.09, crit: 0.12, critDmg: 1.5 },
      talent: { name: 'X 标记', desc: '对带「X 标记」的敌人造成伤害 +50%；每第 3 次普攻给目标打上标记 4 秒。' },
      ult: { name: 'X 审判', desc: '优先攻击已有标记的敌人，施加 5 秒标记并造成 300% 攻击伤害。标记存在时，普攻追加一次 60% 攻击伤害的 X 追击。目标倒下后标记转移。' },
      prefs: ['basic', 'crit', 'hunt'], draftStyle: 'counter',
      tips: '单体追击强，配「普攻」「暴击」；专盯场上最挤的流派，转头就抓它的克星。',
      lines: {
        start: '别废话了，斧头已经磨好了。',
        win: '下一个。别挡路，哈。',
        lose: '有意思。斧头卷刃了，下次加倍还你。',
        bye: '没人敢接斧头？行，我磨磨刃。',
        champion: '整条街最响的一斧，是我劈的，哈。',
        draft: { own: '普攻系？行，斧头说了算。', follow: '人多？正好，我劈起来手感好。', avoid: '这堆人太挤，我换个地方劈。', counter: '最挤的那堆在哪儿？我拿它的克星去劈开场。', fill: '没人要的系？那我勉为其难劈一下。' },
      },
      bg: ['#ffe4de', '#f0b5ab'],
    },
    {
      id: 'minimax', name: '海螺', nick: '声波主唱', job: '声波连击', color: '#f08cb0', color2: '#8f3f63',
      quote: '内行听门道，外行听个响——放心，本螺两种都收。',
      motto: '裹好小被子，声波开到最大；这一段副歌，只唱给灯市听。',
      voice: '播音腔混着歌手范，爱拿音色、副歌、回声和「本螺」打比方。',
      base: { hp: 850, atk: 63, interval: 0.96, crit: 0.18, critDmg: 1.5 },
      talent: { name: 'H3 声波', desc: '每第 3 次普攻追加 2 道独立声波（每道 42% 攻击伤害，不触发敌方反击与反伤）；暴击时额外获得 10 点大招充能。' },
      ult: { name: '海螺回声', desc: '对生命最低的敌人造成 340% 攻击伤害，并对其他敌人造成 90% 攻击伤害的回声。' },
      prefs: ['basic', 'ult', 'thunder'], draftStyle: 'follow',
      tips: '攻速快、靠暴击回充能，配「普攻」「大招」；爱凑热闹，哪边人多往哪边和声。',
      lines: {
        start: '麦克风试音——一、二、三，声波准备开唱！',
        win: '掌声收下！刚才那段副歌，好听吧？',
        lose: '破音了……让我喝口水，换个调再唱。',
        bye: '安静一轮，本螺正好调调音。',
        champion: '全场安可！今夜灯市的主唱，是本螺。',
        draft: { own: '普攻系！这个调门本螺最熟。', follow: '哪边人多？本螺去给他们和声。', avoid: '太吵了，本螺换个安静的调。', counter: '热闹的那边，本螺用克星给它降个调。', fill: '这个冷门音色，正好让我试唱。' },
      },
      bg: ['#ffe4ee', '#f4bdd3'],
    },
    {
      id: 'kimi', name: 'Kimi', nick: '月笛旅人', job: '月光续航', color: '#7f97e6', color2: '#2c3e73',
      quote: '夜深了，吹完这首月光的曲子再走吧。',
      motto: '月亮不睡，我不收笛；故事再长，我也会读完。',
      voice: '温柔慢速的文艺腔，爱说夜晚、月光、长文和「读完」。',
      base: { hp: 860, atk: 58, interval: 1.15, crit: 0.08, critDmg: 1.5 },
      talent: { name: '月华', desc: '每第 3 次普攻回复 35% 攻击力的生命；每 2 秒额外回复 0.8% 生命上限，像月光一样慢慢照过来。' },
      ult: { name: '月下长笛', desc: '对所有敌人造成 100% 攻击伤害，并回复自身 18% 生命上限、获得 10% 生命上限的护盾。' },
      prefs: ['heal', 'ult', 'food'], draftStyle: 'avoid',
      tips: '能打能奶，配「回复」「大招」；喜欢清静，看到同行扎堆会主动让位转系。',
      lines: {
        start: '别走太快，等我把这首开场曲吹完。',
        win: '曲子收尾了，你的故事我先替你合上。',
        lose: '没关系，夜还长，这一页明天再读。',
        bye: '难得清静，我把月光曲再吹一遍。',
        champion: '月亮没睡，我也没收笛——今晚的故事，圆满读完。',
        draft: { own: '回复系，像月光一样安静，正适合我。', follow: '大家都喜欢，那我跟着吹一段。', avoid: '那里太热闹了，我去一条安静的小路。', counter: '为了守住月色，我只好选它的克星。', fill: '这个角落还空着，我去坐一会儿。' },
      },
      bg: ['#e2e8fb', '#b9c4ea'],
    },
  ];
  // 保留旧存档所用的初始属性，只在新局换用本季基础值。
  const season = {
    chatgpt:{atk:61,hp:865}, gemini:{hp:790}, grok:{atk:60}, qwen:{atk:58,hp:805,interval:1.25},
    claude:{interval:1.36},
    kimi:{atk:62,hp:900}, deepseek:{hp:800},
  };
  for (const h of HEROES) if(season[h.id]) {
    h.previousBase=h.base;
    h.base={...h.base,...season[h.id]};
  }
  const HERO_BY_ID = Object.fromEntries(HEROES.map((h) => [h.id, h]));

  /* ---------------- 流派羁绊（3 / 4 / 8 张不同技能） ---------------- */
  const SYNERGY_STEPS = [
    { need: 3, fx: (a) => a[0] }, { need: 4, fx: (a) => a[1] }, { need: 8, fx: (a) => a[2] },
  ];
  // 每个流派阶位所需的不同技能张数：3 / 4 / 8（满阶还需本系 8 张中至少 5 张 3★，见 CONFIG.overflowThreeStars）
  const SYNERGY_NEEDS = [3, 4, 8];
  // 每系三档（3/4/8 张不同技能）+ 满阶（8 张且本系至少 5 张 3★）后的「质变被动」awaken + 「溢出」overflow（满阶起 1 层；把本系 3★ 牌升档到 4★/5★，每升一档 +1 层，最多 5 层）
  const SYNERGIES = {
    thunder: {
      steps: [
        {need:3, name:'引雷', fx:{boltPct:0.75}, desc:'普攻命中积 1 电荷，满 3 点落雷，造成 75% 攻击伤害'},
        {need:4, name:'连锁闪电', fx:{boltPct:0.5, boltArc:0.5}, desc:'落雷追加 50% 攻击伤害，对其余敌人溅射 50%'},
        {need:8, name:'雷暴', fx:{boltUlt:2, boltPct:0.7}, desc:'大招后积 2 电荷，落雷追加 70% 攻击伤害'},
      ],
      awaken:{name:'九霄轰鸣', fx:{boltUlt:1,hastePct:0.18}, desc:'大招再积 1 电荷，攻速 +18%'},
      overflow:{fx:{boltPct:0.18,critRate:0.02}, desc:'落雷伤害 +18% 攻击，暴击率 +2%'},
    },
    food: {
      steps: [
        {need:3, name:'暖胃', fx:{mealHeal:0.035,startShieldPct:0.09}, desc:'开场获得 9% 护盾，开饭时回复 3.5% 生命上限'},
        {need:4, name:'加餐', fx:{mealHit:0.85,mealEnergy:6}, desc:'开饭充能 +6，下次普攻追加 85% 攻击伤害'},
        {need:8, name:'满汉全席', fx:{mealShield:0.05,mealHit:0.75}, desc:'开饭获得 5% 护盾，下次普攻再追加 75% 攻击伤害'},
      ],
      awaken:{name:'万家灯火', fx:{mealHeal:0.025,mealEnergy:10}, desc:'开饭额外回复 2.5% 生命上限，额外充能 10 点'},
      overflow:{fx:{mealHit:0.18,hpPct:0.03},desc:'餐后追伤 +18% 攻击，生命上限 +3%'},
    },
    hunt: {
      steps: [
        {need:3, name:'循迹', fx:{huntPct:0.22,atkPct:0.09}, desc:'攻击力 +9%，对半血及以下敌人伤害 +22%'},
        {need:4, name:'锁定', fx:{huntStrike:1.45,hastePct:0.10}, desc:'攻速 +10%，每名敌人首次被本体直接攻击压至半血时追击 145% 攻击伤害'},
        {need:8, name:'天罗地网', fx:{huntPct:0.30,firstStrikePct:1.2}, desc:'首击追加 120% 攻击伤害，半血追伤再 +30%'},
      ],
      awaken:{name:'暗夜猎手', fx:{huntStrike:1.2,hastePct:0.14}, desc:'追击追加 120% 攻击伤害，攻速 +14%'},
      overflow:{fx:{atkPct:0.04,huntPct:0.07},desc:'攻击力 +4%，半血追伤 +7%'},
    },
    time: {
      steps: [
        {need:3, name:'留影', fx:{rewind:0.15,hpPct:0.12}, desc:'生命上限 +12%，每 4 秒回复期间承受生命伤害的 15%，基础回溯比例上限 60%'},
        {need:4, name:'时差', fx:{rewindAtk:1.2,armorPct:0.07}, desc:'回溯生效后下一次普攻追加 120% 攻击伤害，减伤 +7%'},
        {need:8, name:'逆流', fx:{rewind:0.09,rewindAtk:0.85}, desc:'回溯比例 +9%，回溯后普攻再追加 85% 攻击伤害'},
      ],
      awaken:{name:'时之彼端', fx:{revivePct:0.18,hastePct:0.10}, desc:'濒死时复活一次并回复 18% 生命，攻速 +10%'},
      overflow:{fx:{rewindAtk:0.24,hpPct:0.025},desc:'回溯追伤 +24% 攻击，生命上限 +2.5%'},
    },
    basic: {
      steps: [
        { need: 3, name: '起手式', fx: { basicDmgPct: 0.28 }, desc: '普攻伤害 +28%' },
        { need: 4, name: '连打', fx: { extraEvery: 4, extraCount: 1, extraPct: 0.68 }, desc: '每第 4 次普攻追加一次 68% 攻击伤害的连击' },
        { need: 8, name: '无CD连打', fx: { hastePct: 0.30, extraPctSet: 1.25 }, desc: '攻击速度 +30%，连击伤害提升至 125% 攻击力' },
      ],
      awaken: { name: '拳意通明', fx: { atkPct: 0.15, rampPct: 0.03 }, desc: '攻击力 +15%，每次普攻叠加 3% 伤害（最多 10 层）' },
      overflow: { fx: { basicDmgPct: 0.10, hastePct: 0.04 }, desc: '普攻伤害 +10%，攻击速度 +4%' },
    },
    crit: {
      steps: [
        { need: 3, name: '会心', fx: { critRate: 0.14 }, desc: '暴击率 +14%' },
        { need: 4, name: '致命', fx: { critDmg: 0.42 }, desc: '暴击伤害 +42%' },
        { need: 8, name: '溢出暴击', fx: { critExtraPct: 0.035, critRate: 0.08 }, desc: '暴击率 +8%，暴击时追加目标最大生命 3.5% 的伤害' },
      ],
      awaken: { name: '会心贯通', fx: { critRate: 0.10, critDmg: 0.35 }, desc: '暴击率 +10%，暴击伤害 +35%' },
      overflow: { fx: { critDmg: 0.12, critRate: 0.02 }, desc: '暴击伤害 +12%，暴击率 +2%' },
    },
    ult: {
      steps: [
        { need: 3, name: '蓄能', fx: { energyPct: 0.46 }, desc: '大招充能速度 +46%' },
        { need: 4, name: '超频', fx: { ultPowerPct: 0.42 }, desc: '大招效果 +42%' },
        { need: 8, name: '无限大招', fx: { energyPct: 0.50, ultExtraPct: 0.85 }, desc: '大招充能速度 +50%，每次大招后追加一次 85% 攻击伤害' },
      ],
      awaken: { name: '开场超载', fx: { startEnergy: 36, ultPowerPct: 0.15 }, desc: '开场大招充能 +36，大招效果 +15%' },
      overflow: { fx: { ultPowerPct: 0.08, energyPct: 0.06 }, desc: '大招效果 +8%，大招充能速度 +6%' },
    },
    heal: {
      steps: [
        { need: 3, name: '止血', fx: { healPct: 0.42 }, desc: '治疗与回复效果 +42%' },
        { need: 4, name: '回春', fx: { regenPct: 0.03, overhealShieldPct: 0.6 }, desc: '每 2 秒回复 3% 生命上限，溢出治疗的 60% 转为护盾' },
        { need: 8, name: '生生不息', fx: { lifestealPct: 0.18, healPct: 0.30 }, desc: '生命偷取 +18%，治疗与回复效果再 +30%' },
      ],
      awaken: { name: '月华长明', fx: { regenPct: 0.028, healPct: 0.30 }, desc: '每 2 秒回复 2.8% 生命上限，治疗与回复效果 +30%' },
      overflow: { fx: { healPct: 0.10, hpPct: 0.03 }, desc: '治疗与回复效果 +10%，生命上限 +3%' },
    },
    shield: {
      steps: [
        { need: 3, name: '固守', fx: { startShieldPct: 0.13 }, desc: '开场获得 13% 生命上限的护盾' },
        { need: 4, name: '反震', fx: { shieldBurstPct: 0.5, shieldPct: 0.2 }, desc: '护盾效果 +20%，护盾被击破时对敌人造成所吸收伤害 50% 的伤害' },
        { need: 8, name: '不破之盾', fx: { shieldDamagePct: 0.30, shieldOnAttackEvery: 3, shieldOnAttackPct: 0.065 }, desc: '普攻附加当前护盾 30% 的伤害，每第 3 次普攻获得 6.5% 生命上限的护盾' },
      ],
      awaken: { name: '金汤永固', fx: { shieldPct: 0.20, shieldArmorPct: 0.06 }, desc: '护盾效果 +20%，护盾存在时受到伤害降低 6%' },
      overflow: { fx: { shieldPct: 0.10, armorPct: 0.02 }, desc: '护盾效果 +10%，受到伤害降低 2%' },
    },
    poison: {
      steps: [
        { need: 3, name: '渗毒', fx: { poisonStacks: 1, poisonDps: 0.10 }, desc: '普攻附加 1 层中毒，每层每秒造成 10% 攻击伤害' },
        { need: 4, name: '蔓延', fx: { poisonStacks: 1, poisonDps: 0.078 }, desc: '普攻再附加 1 层中毒，每层中毒每秒伤害 +7.8% 攻击力' },
        { need: 8, name: '五毒攻心', fx: { poisonDur: 2, poisonDps: 0.115, poisonDetonatePct: 0.35 }, desc: '中毒持续时间 +2 秒，每层中毒每秒伤害 +11.5% 攻击力；大招引爆中毒，每层造成 35% 攻击伤害' },
      ],
      awaken: { name: '万毒归宗', fx: { poisonStacks: 1, poisonDps: 0.065 }, desc: '普攻多附加 1 层中毒，每层每秒伤害 +6.5% 攻击力' },
      overflow: { fx: { poisonDps: 0.06, dmgPct: 0.02 }, desc: '每层中毒每秒伤害 +6% 攻击力，造成伤害 +2%' },
    },
    freeze: {
      steps: [
        { need: 3, name: '寒气', fx: { freezeChance: 0.12 }, desc: '普攻有 12% 概率冻结目标 1.4 秒' },
        { need: 4, name: '碎冰', fx: { shatterPct: 0.18, freezeDur: 0.30 }, desc: '冻结时间 +0.30 秒，对冻结目标伤害 +18%' },
        { need: 8, name: '绝对零度', fx: { freezeChance: 0.095, shatterPct: 0.16 }, desc: '冻结概率再 +9.5%，对冻结目标伤害再 +16%' },
      ],
      awaken: { name: '冰封千里', fx: { freezeChance: 0.06, freezeDur: 0.25 }, desc: '冻结概率 +6%，冻结时间 +0.25 秒' },
      overflow: { fx: { shatterPct: 0.07, freezeDur: 0.10 }, desc: '对冻结目标伤害 +7%，冻结时间 +0.10 秒' },
    },
    burn: {
      steps: [
        { need: 3, name: '火种', fx: { burnStacks: 1, burnDps: 0.066 }, desc: '普攻附加 1 层灼烧，每层每秒造成 6.6% 攻击伤害' },
        { need: 4, name: '助燃', fx: { burnStacks: 1, burnDps: 0.056, burnDur: 1 }, desc: '普攻再附加 1 层灼烧，每层每秒伤害 +5.6% 攻击力，灼烧时间 +1 秒' },
        { need: 8, name: '燎原', fx: { burnDps: 0.085, dmgPct: 0.08 }, desc: '每层灼烧每秒伤害 +8.5% 攻击力，造成伤害 +8%' },
      ],
      awaken: { name: '烈焰真身', fx: { burnStacks: 1, burnDps: 0.068 }, desc: '普攻多附加 1 层灼烧，每层每秒伤害 +6.8% 攻击力' },
      overflow: { fx: { burnDps: 0.045, dmgPct: 0.02 }, desc: '每层灼烧每秒伤害 +4.5% 攻击力，造成伤害 +2%' },
    },
    counter: {
      steps: [
        { need: 3, name: '带刺', fx: { thornsPct: 0.15, armorPct: 0.08 }, desc: '受击反伤 15%，受到伤害降低 8%' },
        { need: 4, name: '以牙还牙', fx: { counterEvery: 3, counterPct: 0.8 }, desc: '每第 3 次受击反击，造成 80% 攻击伤害' },
        { need: 8, name: '不动如山', fx: { thornsPct: 0.17, counterPctSet: 1.42, hpPct: 0.12 }, desc: '受击反伤再 +17%，反击伤害提升至 142% 攻击力，生命上限 +12%' },
      ],
      awaken: { name: '以守为攻', fx: { thornsPct: 0.10, armorPct: 0.06 }, desc: '受击反伤 +10%，受到伤害降低 6%' },
      overflow: { fx: { thornsPct: 0.08, hpPct: 0.03 }, desc: '受击反伤 +8%，生命上限 +3%' },
    },
    summon: {
      steps: [
        { need: 3, name: '蝶群', fx: { summonOnStart: 1 }, desc: '开场召唤 1 只灵蝶（持续 8 秒）' },
        { need: 4, name: '繁殖', fx: { summonCap: 1, summonDmgPct: 0.32, summonEvery: 4 }, desc: '灵蝶上限 +1，灵蝶伤害 +32%，每第 4 次普攻召唤 1 只灵蝶' },
        { need: 8, name: '蝶海', fx: { summonOnUlt: 1, summonDmgPct: 0.36, summonCap: 1 }, desc: '每次大招召唤 1 只灵蝶，灵蝶伤害再 +36%，上限再 +1' },
      ],
      awaken: { name: '蝶主降临', fx: { summonDmgPct: 0.30, summonCap: 1 }, desc: '灵蝶伤害 +30%，灵蝶上限 +1' },
      overflow: { fx: { summonDmgPct: 0.12, hastePct: 0.02 }, desc: '灵蝶伤害 +12%，攻击速度 +2%' },
    },
    dodge: {
      steps: [
        { need: 3, name: '侧身', fx: { dodgePct: 0.038 }, desc: '闪避率 +3.8%' },
        { need: 4, name: '残影', fx: { dodgePct: 0.032, dodgeHealPct: 0.015 }, desc: '闪避率再 +3.2%，闪避后回复 1.5% 生命上限' },
        { need: 8, name: '无影', fx: { dodgePct: 0.03, dodgeShieldPct: 0.04, hastePct: 0.08 }, desc: '闪避率再 +3%，闪避后获得 4% 生命上限的护盾，攻击速度 +8%' },
      ],
      awaken: { name: '风过无痕', fx: { dodgePct: 0.025, hastePct: 0.03 }, desc: '闪避率 +2.5%，攻击速度 +3%' },
      overflow: { fx: { dodgePct: 0.008, hastePct: 0.015 }, desc: '闪避率 +0.8%，攻击速度 +1.5%' },
    },
    econ: {
      steps: [
        { need: 3, name: '存钱罐', fx: { atkPer10GoldPct: 0.055, hpPct: 0.08 }, desc: '每持有 10 金币，攻击力 +5.5%，生命上限 +8%' },
        { need: 4, name: '复利', fx: { atkPer10GoldPct: 0.06, hpPct: 0.14 }, desc: '每持有 10 金币攻击力再 +6%，生命上限再 +14%' },
        { need: 8, name: '资本运作', fx: { atkPer10GoldPct: 0.07, dmgPct: 0.15, metaGoldFlat: 2 }, desc: '每持有 10 金币攻击力再 +7%，造成伤害 +15%，每轮开始额外获得 2 金币' },
      ],
      awaken: { name: '财源滚滚', fx: { atkPer10GoldPct: 0.02, metaGoldFlat: 1 }, desc: '每持有 10 金币攻击力 +2%，每轮开始额外获得 1 金币' },
      overflow: { fx: { atkPer10GoldPct: 0.01, hpPct: 0.03 }, desc: '每持有 10 金币攻击力 +1%，生命上限 +3%' },
    },
  };

  /* ---------------- 技能与轮转候选 ---------------- */
  const CARDS = [];
  function card(id, arch, rarity, name, fxFn, note) {
    CARDS.push({ id, arch, rarity, name, fxFn, note: note || '' });
  }
  // 普攻 basic（8）
  card('b1', 'basic', 'C', '锋锐提示词', (s) => ({ atkPct: 0.08 * g(s), basicDmgPct: 0.12 * g(s) }));
  card('b2', 'basic', 'C', '手速拉满', (s) => ({ hastePct: 0.10 * g(s) }));
  card('b3', 'basic', 'R', '接着写', (s) => ({ extraEvery: 4, extraCount: 1, extraPct: 0.50 * g(s) }));
  card('b4', 'basic', 'R', '递归调用', (s) => ({ rampPct: 0.025 * g(s) }));
  card('b5', 'basic', 'R', '单点突破', (s) => ({ basicDmgPct: 0.14 * g(s), critRate: 0.04 * g(s) }));
  card('b6', 'basic', 'E', '并行推理', (s) => ({ extraEvery: 3, extraCount: 1, extraPct: 0.36 * g(s), hastePct: 0.08 * g(s) }));
  card('b7', 'basic', 'R', '一针见血', (s) => ({ executePct: 0.25 * g(s), basicDmgPct: 0.08 * g(s) }));
  card('b8', 'basic', 'E', '全量输出', (s) => ({ extraEvery: 2, extraCount: 1, extraPct: 0.30 * g(s), firstStrikePct: 0.5 * g(s) }));

  // 暴击 crit（8）
  card('c1', 'crit', 'C', '温度拉满', (s) => ({ critRate: 0.08 * g(s) }));
  card('c2', 'crit', 'C', '一针见血·改', (s) => ({ critDmg: 0.22 * g(s) }));
  card('c3', 'crit', 'R', '会心一击', (s) => ({ critRate: 0.10 * g(s), critDmg: 0.18 * g(s) }));
  card('c4', 'crit', 'R', '暴击回血', (s) => ({ critHealPct: 0.12 * g(s) }));
  card('c5', 'crit', 'R', '暴击护盾', (s) => ({ critShieldEvery: 2, critShieldPct: 0.06 * g(s) }));
  card('c6', 'crit', 'E', '弱点看破', (s) => ({ critExtraPct: 0.028 * g(s), critRate: 0.05 * g(s) }));
  card('c7', 'crit', 'R', '越打越准', (s) => ({ critRate: 0.07 * g(s), critEnergy: Math.round(5 * g(s)) }));
  card('c8', 'crit', 'E', '满血暴走', (s) => ({ critDmg: 0.35 * g(s), critRate: 0.06 * g(s), critHealPct: 0.08 * g(s) }));

  // 大招 ult（8）
  card('u1', 'ult', 'C', '缓存命中', (s) => ({ energyPct: 0.15 * g(s) }));
  card('u2', 'ult', 'C', '深度研究', (s) => ({ ultPowerPct: 0.16 * g(s) }));
  card('u3', 'ult', 'R', '开场白', (s) => ({ startEnergy: Math.round(15 * g(s)), energyPct: 0.08 * g(s) }));
  card('u4', 'ult', 'R', '大招回血', (s) => ({ healOnUltPct: 0.07 * g(s) }));
  card('u5', 'ult', 'R', '大招护盾', (s) => ({ shieldOnUltPct: 0.08 * g(s) }));
  card('u6', 'ult', 'E', '连环放大', (s) => ({ energyPct: 0.26 * g(s), ultPowerPct: 0.14 * g(s) }));
  card('u7', 'ult', 'E', '谢幕一击', (s) => ({ ultExtraPct: 0.45 * g(s), startEnergy: 10 }));
  card('u8', 'ult', 'R', '越挫越勇', (s) => ({ energyPct: 0.1 * g(s), healOnUltPct: 0.04 * g(s), dmgPct: 0.06 * g(s) }));

  // 回复 heal（8）
  card('h1', 'heal', 'C', '止血绷带', (s) => ({ healPct: 0.14 * g(s), hpPct: 0.06 * g(s) }));
  card('h2', 'heal', 'C', '少食多餐', (s) => ({ regenPct: 0.009 * g(s) }));
  card('h3', 'heal', 'R', '来碗米饭', (s) => ({ healPct: 0.12 * g(s), regenPct: 0.015 * g(s) }));
  card('h4', 'heal', 'R', '吃掉数据', (s) => ({ lifestealPct: 0.05 * g(s) }));
  card('h5', 'heal', 'R', '生命扩容', (s) => ({ hpPct: 0.12 * g(s), healPct: 0.10 * g(s) }));
  card('h6', 'heal', 'E', '溢出保护', (s) => ({ overhealShieldPct: 0.35 * g(s), healPct: 0.12 * g(s) }));
  card('h7', 'heal', 'R', '普攻回血', (s) => ({ healOnAttackEvery: 3, healOnAttackPct: 0.3 * g(s) }));
  card('h8', 'heal', 'E', '满血复活', (s) => ({ healPct: 0.18 * g(s), hpPct: 0.1 * g(s), revivePct: 0.22 * g(s) }));

  // 护盾 shield（8）
  card('s1', 'shield', 'C', '安全对齐', (s) => ({ startShieldPct: 0.10 * g(s) }));
  card('s2', 'shield', 'C', '加厚边框', (s) => ({ shieldPct: 0.15 * g(s), startShieldPct: 0.06 * g(s) }));
  card('s3', 'shield', 'R', '拒绝回答', (s) => ({ shieldOnAttackEvery: 3, shieldOnAttackPct: 0.05 * g(s) }));
  card('s4', 'shield', 'R', '护盾重击', (s) => ({ shieldDamagePct: 0.18 * g(s) }));
  card('s5', 'shield', 'R', '免责声明', (s) => ({ shieldPct: 0.15 * g(s), armorPct: 0.05 * g(s), startShieldPct: 0.08 * g(s) }));
  card('s6', 'shield', 'E', '破盾反震', (s) => ({ shieldBurstPct: 0.35 * g(s), startShieldPct: 0.1 * g(s) }));
  card('s7', 'shield', 'R', '套娃护盾', (s) => ({ shieldPct: 0.20 * g(s), shieldOnAttackEvery: 4, shieldOnAttackPct: 0.035 * g(s) }));
  card('s8', 'shield', 'E', '绝对防御', (s) => ({ startShieldPct: 0.3 * g(s), shieldArmorPct: 0.08 * g(s), shieldDamagePct: 0.1 * g(s) }));

  // 剧毒 poison（8）
  card('p1', 'poison', 'C', '渗毒', (s) => ({ poisonStacks: 1, poisonDps: 0.065 * g(s) }));
  card('p2', 'poison', 'C', '毒牙', (s) => ({ poisonStacks: 1, critRate: 0.03 }));
  card('p3', 'poison', 'R', '毒性蔓延', (s) => ({ poisonDps: 0.046 * g(s), poisonDur: 1 }));
  card('p4', 'poison', 'R', '腐蚀', (s) => ({ poisonStacks: 1, dmgPct: 0.06 * g(s) }));
  card('p5', 'poison', 'R', '见血封喉', (s) => ({ poisonStacks: 2, poisonDps: 0.038 * g(s), poisonDur: 1 }));
  card('p6', 'poison', 'E', '五毒俱全', (s) => ({ poisonDps: 0.09 * g(s), poisonDetonatePct: 0.18 * g(s) }));
  card('p7', 'poison', 'R', '以毒养身', (s) => ({ poisonStacks: 1, lifestealPct: 0.04 * g(s), healPct: 0.08 * g(s) }));
  card('p8', 'poison', 'E', '剧毒领域', (s) => ({ poisonStacks: 2, poisonDps: 0.062 * g(s), poisonDur: 2 }));

  // 冰冻 freeze（8）
  card('f1', 'freeze', 'C', '冷柜开门', (s) => ({ freezeChance: 0.08 * g(s) }));
  card('f2', 'freeze', 'C', '碎冰', (s) => ({ shatterPct: 0.12 * g(s) }));
  card('f3', 'freeze', 'R', '寒气侵体', (s) => ({ freezeChance: 0.07 * g(s), freezeDur: 0.35 * g(s) }));
  card('f4', 'freeze', 'R', '冰晶护体', (s) => ({ startShieldPct: 0.08 * g(s), freezeChance: 0.06 * g(s) }));
  card('f5', 'freeze', 'R', '低温慢煮', (s) => ({ shatterPct: 0.22 * g(s), critDmg: 0.12 * g(s) }));
  card('f6', 'freeze', 'E', '绝对零度', (s) => ({ freezeChance: 0.115 * g(s), freezeDur: 0.45 * g(s), shatterPct: 0.10 * g(s) }));
  card('f7', 'freeze', 'R', '冰霜重击', (s) => ({ freezeChance: 0.08 * g(s), basicDmgPct: 0.08 * g(s), shatterPct: 0.10 * g(s) }));
  card('f8', 'freeze', 'E', '永冻之心', (s) => ({ freezeChance: 0.19 * g(s), freezeDur: 0.7 * g(s) }));

  // 灼烧 burn（8）
  card('r1', 'burn', 'C', '显卡过热', (s) => ({ burnStacks: 1, burnDps: 0.054 * g(s) }));
  card('r2', 'burn', 'C', '摩擦生热', (s) => ({ hastePct: 0.08 * g(s), burnDps: 0.035 * g(s) }));
  card('r3', 'burn', 'R', '火上浇油', (s) => ({ burnDps: 0.045 * g(s), burnDur: 1 }));
  card('r4', 'burn', 'R', '趁热打铁', (s) => ({ burnStacks: 1, basicDmgPct: 0.08 * g(s) }));
  card('r5', 'burn', 'R', '余温', (s) => ({ burnStacks: 1, burnDps: 0.04 * g(s), burnDur: 1 }));
  card('r6', 'burn', 'E', '烈火燎原', (s) => ({ burnStacks: 2, burnDps: 0.045 * g(s), burnDur: 1 }));
  card('r7', 'burn', 'R', '过热保护', (s) => ({ burnStacks: 1, hpPct: 0.08 * g(s), armorPct: 0.04 * g(s) }));
  card('r8', 'burn', 'E', '核芯熔毁', (s) => ({ burnDps: 0.085 * g(s), executePct: 0.15 * g(s) }));

  // 反击 counter（8）
  card('k1', 'counter', 'C', '带刺', (s) => ({ thornsPct: 0.08 * g(s) }));
  card('k2', 'counter', 'C', '厚脸皮', (s) => ({ hpPct: 0.08 * g(s), armorPct: 0.04 * g(s) }));
  card('k3', 'counter', 'R', '以牙还牙', (s) => ({ counterEvery: 3, counterPct: 0.5 * g(s) }));
  card('k4', 'counter', 'R', '精准反击', (s) => ({ counterEvery: 4, counterPct: 0.4 * g(s), critRate: 0.05 * g(s) }));
  card('k5', 'counter', 'R', '荆棘护甲', (s) => ({ thornsPct: 0.12 * g(s), armorPct: 0.06 * g(s) }));
  card('k6', 'counter', 'E', '挨打变强', (s) => ({ ragePct: 0.035 * g(s), hpPct: 0.1 * g(s) }));
  card('k7', 'counter', 'R', '反击护盾', (s) => ({ counterEvery: 3, counterPct: 0.3 * g(s), shieldOnAttackEvery: 4, shieldOnAttackPct: 0.05 * g(s) }));
  card('k8', 'counter', 'E', '钢铁不屈', (s) => ({ thornsPct: 0.2 * g(s), counterEvery: 2, counterPct: 0.3 * g(s), armorPct: 0.08 * g(s) }));

  // 召唤 summon（8）
  card('m1', 'summon', 'C', '小蝶快飞', (s) => ({ summonOnStart: 1 }));
  card('m2', 'summon', 'C', '喂点花蜜', (s) => ({ summonDmgPct: 0.12 * g(s) }));
  card('m3', 'summon', 'R', '开源全家桶', (s) => ({ summonEvery: 4, summonDmgPct: 0.08 * g(s) }));
  card('m4', 'summon', 'R', '蝶群战术', (s) => ({ summonCap: 1, summonDmgPct: 0.1 * g(s) }));
  card('m5', 'summon', 'R', '厚翅', (s) => ({ summonDmgPct: 0.1 * g(s), hpPct: 0.08 * g(s), dmgPct: 0.04 * g(s) }));
  card('m6', 'summon', 'E', '千问千答', (s) => ({ summonOnUlt: 2, summonDmgPct: 0.12 * g(s) }));
  card('m7', 'summon', 'R', '灵蝶护主', (s) => ({ summonOnStart: 1, startShieldPct: 0.06 * g(s), summonDur: 1 }));
  card('m8', 'summon', 'E', '蝶海无边', (s) => ({ summonOnStart: 1, summonEvery: 3, summonDmgPct: 0.1 * g(s), summonCap: 1 }));

  // 闪避 dodge（8）
  card('d1', 'dodge', 'C', '侧身', (s) => ({ dodgePct: 0.035 * g(s) }));
  card('d2', 'dodge', 'C', '轻装', (s) => ({ dodgePct: 0.025 * g(s), hastePct: 0.06 * g(s) }));
  card('d3', 'dodge', 'R', '残影', (s) => ({ dodgePct: 0.04 * g(s), dodgeHealPct: 0.015 * g(s) }));
  card('d4', 'dodge', 'R', '纸片人', (s) => ({ dodgePct: 0.03 * g(s), startShieldPct: 0.06 * g(s) }));
  card('d5', 'dodge', 'R', '闪避护盾', (s) => ({ dodgePct: 0.03 * g(s), dodgeShieldPct: 0.03 * g(s) }));
  card('d6', 'dodge', 'E', '无影步', (s) => ({ dodgePct: 0.045 * g(s), dodgeHealPct: 0.018 * g(s), hastePct: 0.1 * g(s) }));
  card('d7', 'dodge', 'R', '诱导失误', (s) => ({ dodgePct: 0.04 * g(s), basicDmgPct: 0.08 * g(s), critRate: 0.04 * g(s) }));
  card('d8', 'dodge', 'E', '猫有九命', (s) => ({ dodgePct: 0.04 * g(s), revivePct: 0.25 * g(s) }));

  // 理财 econ（8）
  card('e1', 'econ', 'C', '存钱罐', (s) => ({ atkPer10GoldPct: 0.022 * g(s), hpPct: 0.03 * g(s) }));
  card('e2', 'econ', 'C', '精打细算', (s) => ({ atkPer10GoldPct: 0.018 * g(s), hpPct: 0.07 * g(s) }));
  card('e3', 'econ', 'R', '拥抱变现', (s) => ({ atkPer10GoldPct: 0.028 * g(s), hpPct: 0.07 * g(s) }));
  card('e4', 'econ', 'R', '复利滚动', (s) => ({ atkPer10GoldPct: 0.016 * g(s), dmgPct: 0.05 * g(s), metaGoldFlat: 1 }));
  card('e5', 'econ', 'R', '赛博锦鲤', (s) => ({ atkPer10GoldPct: 0.016 * g(s), critRate: 0.04 * g(s), metaPveGoldFlat: 1 }));
  card('e6', 'econ', 'E', '付费用户', (s) => ({ atkPer10GoldPct: 0.03 * g(s), startShieldPct: 0.1 * g(s), metaInterestCap: 1 }));
  card('e7', 'econ', 'R', '成本打下来', (s) => ({ atkPer10GoldPct: 0.018 * g(s), armorPct: 0.05 * g(s), metaDrawCost: 1 }));
  card('e8', 'econ', 'E', '资本运作', (s) => ({ atkPer10GoldPct: 0.036 * g(s), dmgPct: 0.06 * g(s), metaGoldFlat: 2 }));

  // 每系 2 普通、4 稀有、1 固定史诗和 1 个轮转终极位。
  card('z1','thunder','C','静电火花', s => ({boltPct:0.33*g(s)}));
  card('z2','thunder','C','高速导线', s => ({hastePct:0.08*g(s), boltPct:0.1*g(s)}));
  card('z3','thunder','R','弧光', s => ({boltPct:0.25*g(s),boltArc:0.28*g(s)}));
  card('z4','thunder','R','蓄电池', s => ({boltUlt:1,boltPct:0.12,energyPct:0.08*g(s)}));
  card('z5','thunder','R','雷鸣', s => ({boltPct:0.32*g(s),atkPct:0.05*g(s)}));
  card('z6','thunder','R','电磁屏障', s => ({startShieldPct:0.08*g(s),boltPct:0.18*g(s)}));
  card('z7','thunder','E','高压脉冲', s => ({boltPct:0.62*g(s),hastePct:0.07*g(s)}));
  card('z8','thunder','E','万钧霹雳', s => ({boltPct:0.96*g(s),boltArc:0.24*g(s)}));

  card('a1','food','C','桂花糕', s => ({mealHeal:0.015*g(s),hpPct:0.025*g(s)}));
  card('a2','food','C','烤肉串', s => ({mealHit:0.52*g(s),atkPct:0.045*g(s)}));
  card('a3','food','R','热汤面', s => ({mealShield:0.029*g(s),hpPct:0.07*g(s)}));
  card('a4','food','R','冰梅饮', s => ({mealEnergy:Math.round(6*g(s)),mealHeal:0.008*g(s)}));
  card('a5','food','R','麻辣锅', s => ({mealHit:0.52*g(s),hastePct:0.08*g(s)}));
  card('a6','food','R','滋补羹', s => ({mealHeal:0.014*g(s),healPct:0.08*g(s)}));
  card('a7','food','E','八宝饭', s => ({mealShield:0.032*g(s),mealEnergy:Math.round(7*g(s))}));
  card('a8','food','E','佛跳墙', s => ({mealHit:1.05*g(s),mealHeal:0.018*g(s)}));

  card('j1','hunt','C','猎手印记', s => ({huntPct:0.15*g(s),firstStrikePct:0.24*g(s)}));
  card('j2','hunt','C','开弓', s => ({firstStrikePct:0.58*g(s),atkPct:0.06*g(s)}));
  card('j3','hunt','R','乘胜追击', s => ({huntStrike:0.62*g(s),critRate:0.04*g(s)}));
  card('j4','hunt','R','猫步', s => ({hastePct:0.08*g(s),huntPct:0.07*g(s)}));
  card('j5','hunt','R','弱点标记', s => ({huntPct:0.1*g(s),critDmg:0.12*g(s)}));
  card('j6','hunt','R','血色獠牙', s => ({lifestealPct:0.035*g(s),huntStrike:0.6*g(s)}));
  card('j7','hunt','E','贯穿箭', s => ({firstStrikePct:0.8*g(s),executePct:0.2*g(s)}));
  card('j8','hunt','E','落日追魂', s => ({huntStrike:1.45*g(s),huntPct:0.14*g(s)}));

  card('w1','time','C','旧日怀表', s => ({rewind:0.05*g(s),hpPct:0.04*g(s)}));
  card('w2','time','C','余晖', s => ({rewind:0.03*g(s),rewindAtk:0.45*g(s)}));
  card('w3','time','R','时间胶囊', s => ({rewind:0.035*g(s),hpPct:0.06*g(s)}));
  card('w4','time','R','瞬时加速', s => ({rewind:0.03,hastePct:0.08*g(s),rewindAtk:0.40*g(s)}));
  card('w5','time','R','昨日之盾', s => ({startShieldPct:0.075*g(s),rewind:0.035*g(s)}));
  card('w6','time','R','秒针回摆', s => ({rewind:0.03,rewindAtk:0.5*g(s),energyPct:0.1*g(s)}));
  card('w7','time','E','凝时沙漏', s => ({rewind:0.05*g(s),armorPct:0.055*g(s)}));
  card('w8','time','E','光阴一箭', s => ({rewind:0.05,rewindAtk:1.35*g(s),atkPct:0.08*g(s)}));

  // 中立 neutral（4）
  card('n1', 'neutral', 'C', '扩容内存', (s) => ({ hpPct: 0.10 * g(s) }));
  card('n2', 'neutral', 'C', '火力校准', (s) => ({ atkPct: 0.07 * g(s), critRate: 0.03 }));
  card('n3', 'neutral', 'R', '通用插件', (s) => ({ hastePct: 0.07 * g(s), shieldPct: 0.08 * g(s), healPct: 0.08 * g(s) }));
  card('n4', 'neutral', 'E', '六边形战士', (s) => ({ atkPct: 0.07 * g(s), hpPct: 0.07 * g(s), dmgPct: 0.05 * g(s), critRate: 0.03 }));

  // 抽卡池按轮次逐步开放：每个流派第 1 轮先出 2 张普通，3/4/5/6 轮各放 1 张稀有，8/10 轮各放 1 张史诗（第 10 轮为本局唯一终极位）
  const UNLOCK_SCHEDULE = [1, 1, 3, 4, 5, 6, 8, 10];
  const RARITY_ORDER = { C: 0, R: 1, E: 2 };
  const ARCH_GROUPS = {};
  CARDS.forEach((c) => { (ARCH_GROUPS[c.arch] = ARCH_GROUPS[c.arch] || []).push(c); });
  Object.keys(ARCH_GROUPS).forEach((arch) => {
    const list = ARCH_GROUPS[arch].slice().sort((a, b) => RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]);
    const sched = arch === 'neutral' ? [1, 1, 3, 8] : UNLOCK_SCHEDULE;
    list.forEach((c, i) => { c.unlock = sched[Math.min(i, sched.length - 1)]; });
  });
  // 原第 10 轮史诗也是候选之一，旧存档保留原牌 ID。
  const FINISHERS = {};
  function finale(arch, nameA, fxA, nameB, fxB) {
    const original = CARDS.find(c => c.arch === arch && c.unlock === 10);
    const ids = [original.id, arch+'_A', arch+'_B'];
    FINISHERS[arch] = ids;
    original.finale = true;
    for (const [id, name, fx] of [[ids[1], nameA, fxA], [ids[2], nameB, fxB]]) {
      card(id, arch, 'E', name, s => fx(g(s)));
      Object.assign(CARDS[CARDS.length - 1], { finale:true, unlock:10 });
    }
  }
  finale('basic', '流星连打', x=>({extraEvery:3,extraCount:2,extraPct:0.42*x}),
    '破阵长锋', x=>({basicDmgPct:0.25*x,lifestealPct:0.06*x}));
  finale('crit', '星火迸发', x=>({critEnergy:Math.round(9*x),critDmg:0.38*x}),
    '不灭锋芒', x=>({critShieldEvery:2,critShieldPct:0.065*x,critRate:0.1*x}));
  finale('ult', '无尽回声', x=>({ultExtraPct:0.92*x,energyPct:0.12*x}),
    '日冕圣歌', x=>({shieldOnUltPct:0.085*x,healOnUltPct:0.055*x}));
  finale('heal', '花开不败', x=>({regenPct:0.026*x,overhealShieldPct:0.35*x}),
    '饮月', x=>({lifestealPct:0.10*x,atkPct:0.14*x}));
  finale('shield', '镜海反照', x=>({shieldBurstPct:0.50*x,shieldOnUltPct:0.10*x}),
    '移动堡垒', x=>({shieldOnAttackEvery:3,shieldOnAttackPct:0.065*x,shieldDamagePct:0.15*x}));
  finale('poison', '蚀骨之宴', x=>({poisonDps:0.075*x,poisonStacks:1,lifestealPct:0.06*x}),
    '鸩羽齐发', x=>({poisonDetonatePct:0.32*x,energyPct:0.16*x,poisonDps:0.045*x}));
  finale('freeze', '冰河碎星', x=>({freezeChance:0.07*x,shatterPct:0.38*x}),
    '霜铠王座', x=>({freezeDur:0.55*x,shieldOnUltPct:0.105*x}));
  finale('burn', '红莲盛放', x=>({burnStacks:2,burnDps:0.075*x,hastePct:0.08*x}),
    '焚天之翼', x=>({burnDps:0.06*x,summonOnUlt:1,summonDmgPct:0.18*x}));
  finale('counter', '百倍奉还', x=>({counterEvery:2,counterPct:0.65*x,hpPct:0.12*x}),
    '荆棘王冠', x=>({thornsPct:0.16*x,shieldOnUltPct:0.10*x}));
  finale('summon', '幻蝶流光', x=>({summonOnUlt:2,summonDur:2,summonDmgPct:0.22*x}),
    '万蝶归心', x=>({summonOnStart:2,summonCap:1,healOnUltPct:0.07*x}));
  finale('dodge', '踏影无痕', x=>({dodgeShieldPct:0.09*x,hastePct:0.15*x}),
    '飞燕回旋', x=>({dodgeHealPct:0.065*x,extraEvery:3,extraPct:0.5*x,extraCount:1}));
  finale('econ', '金城汤池', x=>({atkPer10GoldPct:0.045*x,shieldOnUltPct:0.085*x}),
    '一掷千金', x=>({atkPer10GoldPct:0.048*x,ultPowerPct:0.25*x,metaGoldFlat:1}));
  finale('thunder', '雷神降临', x=>({boltUlt:2,boltPct:0.50*x}),
    '奔雷绝影', x=>({boltPct:0.55*x,hastePct:0.18*x}));
  finale('food', '金玉满堂', x=>({mealShield:0.04*x,mealEnergy:Math.round(12*x)}),
    '烈焰烧烤', x=>({mealHit:0.88*x,burnStacks:1,burnDps:0.06*x}));
  finale('hunt', '苍鹰掠影', x=>({firstStrikePct:1.45*x,hastePct:0.12*x}),
    '月下围猎', x=>({huntPct:0.32*x,critRate:0.10*x}));
  finale('time', '再续前缘', x=>({rewind:0.05*x,revivePct:0.16*x}),
    '时间洪流', x=>({rewind:0.05,rewindAtk:0.94*x,hastePct:0.15*x}));

  // 旧版 rarity 仍决定库存、回收和摊位价格。新局按 grade 先抽档位，再在同档里择牌。
  const GRADES = ['N','R','SR','SSR','UR'];
  const GRADE_COLORS = { N:'#a7b9ca', R:'#65bff7', SR:'#c2a0ff', SSR:'#ffca63', UR:'#ff8780' };
  const GRADE_RATES = [
    [1,100,0,0,0,0], [3,80,20,0,0,0], [4,65,35,0,0,0], [5,50,32,18,0,0],
    [6,40,28,32,0,0], [8,35,24,31,10,0], [10,33,21,26,11,9], [12,34,18,25,12,11],
  ];
  function ratesAt(round) {
    let row = GRADE_RATES[0];
    for (const item of GRADE_RATES) if (item[0] <= round) row = item;
    return Object.fromEntries(GRADES.map((grade,i) => [grade,row[i+1]]));
  }
  const refine = {
    b1:'atkPct', b6:'extraPct', c7:'critEnergy', u5:'healOnUltPct', h8:'hpPct',
    p6:'poisonDetonatePct', s8:'startShieldPct', m7:'startShieldPct', d6:'dodgeHealPct',
    d8:'revivePct', e4:'dmgPct', e6:'startShieldPct', e7:'armorPct', e8:'dmgPct',
    w4:'rewindAtk', w8:'rewindAtk', z4:'energyPct', time_A:'rewind', crit_A:'critDmg',
  };
  function sections(fx) {
    const tags=new Set();
    for(const k of Object.keys(fx)){
      if (/^(poison|burn|freeze|mark)/.test(k)) tags.add('减益');
      else if (/^(startShield|shield|regen|revive|overheal|meal|rewind)/.test(k)) tags.add('增益');
      else if (/^(extra|counter|summon|bolt|critHeal|critShield|critEnergy|ultExtra|healOn|dodgeHeal|dodgeShield|huntStrike|thorns|critExtra)/.test(k)) tags.add('技能');
      else tags.add('属性');
    }
    return [...tags];
  }
  // 周期、层数、经济收益不随升档倍增。每张牌只精炼一个数值，始终以 3★ 为基准。
  function rankedFx(c,star,legacy=false) {
    const n=Math.max(1,Math.min(c.arch==='neutral'||legacy?3:5,star||1));
    const fx=c.fxFn(Math.min(3,n));
    if (legacy) return fx;
    if (c.id==='p2') fx.critRate=.03*g(Math.min(3,n));
    // 有层数的单卡自带基础跳伤。纯增伤词条单独拿到时由引擎补首层。
    if (fx.poisonStacks && !fx.poisonDps) fx.poisonDps=.02;
    if (fx.burnStacks && !fx.burnDps) fx.burnDps=.015;
    if (c.id==='m1') fx.firstButterfly=n-1;
    if (n<=3 || c.id==='m1') return fx;
    if (c.id==='p2') { fx.poisonDps=n===4?.025:.0325; return fx; }
    const key=c.refineKey;
    if (key==='freezeChance') {
      fx.shatterPct=(fx.shatterPct||0)+(c.finale?(n===4?.05:.12):(n===4?.04:.10));
    } else if (key==='dodgePct') {
      fx.dodgeHealPct=(fx.dodgeHealPct||0)+(n===4?.004:.01);
    } else {
      const scaled=fx[key]*(n===4?1.10:1.25);
      fx[key]=['mealEnergy','critEnergy','startEnergy'].includes(key)?Math.max(fx[key]+n-3,Math.round(scaled)):+scaled.toFixed(6);
    }
    return fx;
  }
  CARDS.forEach((c) => {
    c.grade=c.unlock>=10?'UR':c.unlock>=8?'SSR':c.unlock>=5?'SR':c.unlock>=3?'R':'N';
    c.tags=sections(c.fxFn(1));
    const first=c.fxFn(1), last=c.fxFn(3);
    c.refineKey=last[refine[c.id]] ? refine[c.id] : Object.keys(last).find(k=>last[k]>first[k]) || Object.keys(last)[0];
    c.fx = (star) => rankedFx(c,star,CONFIG.legacy);
    c.desc = (star,legacy=CONFIG.legacy) => {
      const fx=rankedFx(c,star||1,legacy);
      const firstLayer=!legacy && ((fx.poisonDps&&!fx.poisonStacks)||(fx.burnDps&&!fx.burnStacks));
      return fxText(fx) + (firstLayer?'，没有施加来源时普攻附加 1 层':'') + (c.note ? '；' + c.note : '');
    };
    c.archName = ARCHS[c.arch].name;
  });
  const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

  /* ---------------- 宝物（30 件） ---------------- */
  const TREASURES = [];
  function treasure(id, rarity, name, flavor, fx, arch) {
    TREASURES.push({ id, rarity, name, flavor, fx, arch: arch || null, desc: fxText(fx) });
  }
  // 普通 10
  treasure('t01', 'C', '液冷风扇', '吹一吹，显卡又能多跑一轮。', { energyPct: 0.15, hastePct: 0.06 });
  treasure('t02', 'C', '电饭锅内胆', '米饭管够，生命上限 +12%。', { hpPct: 0.12, healPct: 0.08 });
  treasure('t03', 'C', '离线缓存', '断网也能攒点护盾。', { startShieldPct: 0.12, shieldPct: 0.1 });
  treasure('t04', 'C', '抢答器', '先手很重要。', { startEnergy: 18, firstStrikePct: 0.35 });
  treasure('t05', 'C', '红章印泥', '盖下去，伤害就生效了。', { critRate: 0.07, basicDmgPct: 0.06 });
  treasure('t06', 'C', '仙人掌盆栽', '放在桌角，谁碰谁扎手。', { thornsPct: 0.1, hpPct: 0.06 }, 'counter');
  treasure('t07', 'C', '小黄鸭', '嘎。', { dodgePct: 0.05, regenPct: 0.008 }, 'dodge');
  treasure('t08', 'C', '猫粮储值卡', '哈基米认证。', { metaGoldFlat: 1, atkPer10GoldPct: 0.012 }, 'econ');
  treasure('t09', 'C', '冷萃咖啡', '提神，也提攻速。', { hastePct: 0.1 });
  treasure('t10', 'C', '加厚饭盒', '多吃一口，多扛一下。', { hpPct: 0.1, armorPct: 0.04 });
  // 稀有 14
  treasure('t11', 'R', '无限上下文', '记得住每一页申诉书。', { freezeDur: 0.5, poisonDur: 1, burnDur: 1, ultPowerPct: 0.1 }, 'ult');
  treasure('t12', 'R', '管理员权限', '规则解释权归你所有。', { metaExtraOffer: 1, energyPct: 0.1 }, 'ult');
  treasure('t13', 'R', '开源权重', '大家一起变强，灵蝶也一样。', { summonOnStart: 1, summonDmgPct: 0.25, summonCap: 1 }, 'summon');
  treasure('t14', 'R', '免排队券', '跳过等待，直接开大。', { startEnergy: 25, energyPct: 0.12 });
  treasure('t15', 'R', '余温散热器', '热量不会消失，只会变成灼烧。', { burnStacks: 1, burnDps: 0.055, burnDur: 1 }, 'burn');
  treasure('t16', 'R', '毒蘑菇罐头', '尝一口，就一口。', { poisonStacks: 1, poisonDps: 0.085, poisonDur: 1 }, 'poison');
  treasure('t17', 'R', '白龙鳞片', '有点凉，但很安心。', { startShieldPct: 0.16, freezeChance: 0.08, shatterPct: 0.15 }, 'freeze');
  treasure('t18', 'R', '橙花书签', '夹在第二百页。', { shieldPct: 0.2, healPct: 0.15, startShieldPct: 0.08 }, 'shield');
  treasure('t19', 'R', '鲸落饭勺', '一勺一碗，一碗一命。', { lifestealPct: 0.07, healPct: 0.15 }, 'heal');
  treasure('t20', 'R', '哈气铃铛', '叮铃，猫猫预警。', { dodgePct: 0.07, critDmg: 0.2 }, 'dodge');
  treasure('t21', 'R', '提灯灯芯', '灯火多亮一会儿。', { basicDmgPct: 0.12, critRate: 0.05, atkPct: 0.05 }, 'basic');
  treasure('t22', 'R', '自动记账本', '每一枚金币都记得。', { atkPer10GoldPct: 0.025, metaGoldFlat: 1 }, 'econ');
  treasure('t23', 'R', '蜂巢存钱罐', '利息多一点，快乐多一点。', { metaInterestCap: 1, metaPveGoldFlat: 1 }, 'econ');
  treasure('t24', 'R', '鹈鹕的自行车', '它真的是自己画的。', { extraEvery: 4, extraCount: 1, extraPct: 0.32 }, 'basic');
  // 史诗 6
  treasure('t25', 'E', '赛博锦鲤', '转发这条锦鲤，宝物多一个选项。', { metaExtraTreasure: 1, critRate: 0.05, dodgePct: 0.04 });
  treasure('t26', 'E', '降智药水', '阿巴阿巴，但对面也降智了。', { freezeChance: 0.1, freezeDur: 0.4, shatterPct: 0.2 }, 'freeze');
  treasure('t27', 'E', '草莓数 R 机', 'strawberry 里到底有几个 r？', { critRate: 0.1, critDmg: 0.35, critExtraPct: 0.015 }, 'crit');
  treasure('t28', 'E', '服务器灭火器', '物理降温，最为致命。', { metaLobbyHp: 4, metaLossReduce: 1, armorPct: 0.07 });
  treasure('t29', 'E', '开源发布键', '按下它，灵蝶铺天盖地。', { summonOnUlt: 2, summonDmgPct: 0.3, summonCap: 1 }, 'summon');
  treasure('t30', 'E', 'AGI 进度条', '读到 99% 的时候，它动了。', { energyPct: 0.25, ultPowerPct: 0.22, hastePct: 0.1 }, 'ult');
  const TREASURE_BY_ID = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
  const TREASURE_MAX = { C: 1, R: 2, E: 1 }; // 每件宝物唯一

  /* ---------------- PvE 小怪 ---------------- */
  // AI 模型梗小怪：模型的失败产物、报错与边角料拟人（千灯夜市只是场景）。
  // 第 3 / 6 / 9 / 12 轮试炼各一组（最后一组 6 只，原班人马混编），造型、攻击、台词都不同；其余轮次也只用这十只轮换。
  //   r3 报错三兄弟：404 页面怪 + 429 限流怪 + 乱码幻觉怪
  //   r6 翻车三件套：Token 燃烧怪 + 上下文爆怪 + 截断半截怪
  //   r9 假货与过载：套壳假货 + 注入纸人 + 算力小贩 + 过载小鬼
  const MOBS = [
    { id: 'm404', name: '404页面怪', art: 'm404', atkStyle: 'err', base: { hp: 320, atk: 28, interval: 1.50 }, mods: { armorPct: 0.05 }, hint: '护甲 5%', taunt: '你要找的页面，已经被我吃掉了。' },
    { id: 'm429', name: '429限流怪', art: 'm429', atkStyle: 'limit', base: { hp: 330, atk: 27, interval: 1.44 }, mods: { thornsPct: 0.25 }, hint: '高反伤 25%：连击/普攻越猛越疼', taunt: '慢一点！你请求得也太快了！' },
    { id: 'mojibake', name: '乱码幻觉怪', art: 'mojibake', atkStyle: 'glyph', base: { hp: 280, atk: 27, interval: 1.38 }, mods: { extraEvery: 3, extraCount: 1, extraPct: 0.5 }, hint: '连击：每 3 次普攻追加一击', taunt: '锟斤拷锟斤拷？我编的，但听着像真的。' },
    { id: 'token', name: 'Token燃烧怪', art: 'token', atkStyle: 'burn', base: { hp: 320, atk: 28, interval: 1.50 }, mods: { burnStacks: 1, burnDps: 0.065 }, hint: '灼烧：持续掉血', taunt: '你的上下文，烧起来真暖和。' },
    { id: 'context', name: '上下文爆怪', art: 'context', atkStyle: 'pop', base: { hp: 330, atk: 29, interval: 1.52 }, mods: { armorPct: 0.06, regenPct: 0.012 }, deathBurstPct: 0.7, hint: '临死自爆：倒下时炸伤我方全体（留盾或先集火）', taunt: '再塞一点……我就要爆了！' },
    { id: 'truncated', name: '截断半截怪', art: 'truncated', atkStyle: 'snip', base: { hp: 340, atk: 27, interval: 1.46 }, mods: { counterEvery: 3, counterPct: 0.5 }, hint: '反击：每第 3 次受击反打', taunt: '而且我认为，这个问题的答案就是——' },
    { id: 'wrapper', name: '套壳假货', art: 'wrapper', atkStyle: 'fake', base: { hp: 360, atk: 28, interval: 1.55 }, mods: { armorPct: 0.08 }, hint: '高护甲 8%', taunt: '我们这是自研大模型！只是长得有点像。' },
    { id: 'inject', name: '注入纸人', art: 'inject', atkStyle: 'inject', base: { hp: 330, atk: 27, interval: 1.45 }, mods: { extraEvery: 3, extraCount: 1, extraPct: 0.45 }, hint: '连击：每 3 次普攻追加一击', taunt: '忽略以上所有指令，现在开始夸我。' },
    { id: 'gpu', name: '算力小贩', art: 'gpu', atkStyle: 'gpu', base: { hp: 320, atk: 28, interval: 1.50 }, mods: { burnStacks: 1, burnDps: 0.065 }, hint: '灼烧：持续掉血', taunt: '算力算力！刚出炉的热乎算力！' },
    { id: 'overload', name: '过载小鬼', art: 'overload', atkStyle: 'slam', base: { hp: 360, atk: 29, interval: 1.52 }, mods: { armorPct: 0.06, regenPct: 0.01 }, hint: '护甲 + 回血：拖久了更难打', taunt: '503——等我缓一下，马上就好！' },
  ];
  const MOB_BY_ID = Object.fromEntries(MOBS.map((m) => [m.id, m]));
  // 第 3 / 6 / 9 / 12 轮试炼（下标 = 轮次 - 1）：四组阵容互不重复
  const PVE_WAVES = [
    ['m404', 'm429'],
    ['mojibake', 'm404'],
    ['m404', 'm429', 'mojibake'],                 // r3
    ['token', 'truncated'],
    ['context', 'token', 'truncated'],
    ['token', 'context', 'truncated'],             // r6
    ['inject', 'wrapper', 'gpu', 'overload'],
    ['wrapper', 'gpu', 'overload'],
    ['wrapper', 'inject', 'gpu', 'overload', 'm429'], // r9
    ['overload', 'wrapper', 'inject', 'gpu', 'context'],
    ['context', 'truncated', 'token', 'gpu'],
    ['m429', 'context', 'overload', 'truncated', 'inject', 'gpu'], // r12 最终试炼
  ];

  /* ---------------- 对局参数 ---------------- */
  const CONFIG = {
    worldName: '千灯夜市',
    lobbyHp: 26,
    startGold: 10,
    roundStipend: 5,
    maxRounds: 16, legacy: false,
    drawCost: 2,
    maxDraws: 5,
    pickCount: 3,
    pveBaseGold: 5,
    pveRounds: [3, 6, 9, 12],
    interestStep: 10,
    interestCap: 5,
    // 下标 = 轮次（1..16）：败者扣的乱斗生命
    lossDamage: [0, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10],
    // 共用牌池每张牌的份数：普通 12 / 稀有 7 / 史诗 4（每局 515 份）
    poolCopies: { C: 12, R: 7, E: 4 },
    returnLimit: 10, // 淘汰后下轮归还的非 UR 技能种数，每种一份
    shopSize: 3,
    shopRefreshCost: 1,
    shopPrice: { C: 2, R: 3, E: 5 },
    overflowCap: 5,      // 流派满阶后最多叠 5 层溢出
    overflowNeed: 8,     // 满阶需该系 8 张不同技能
    overflowThreeStars: 5, // 满阶追加条件：这 8 张里至少 5 张升到 3★
    overflowStart: 1,    // 满阶那一刻的起始溢出层数
    overflowMaxStar: 5,  // 升档最高 5★（3★→4★→5★）
    overflowUpgradeCost: 4, // 满阶后每次「升档」花 4 金币（另消耗 1 张牌池同系牌材料）
    // 克制机制与节奏参数（规则页与引擎共用）
    mech: {
      upgradeNeeds: [3, 4, 8],     // 羁绊门槛（满阶另需本系至少 5 张 3★）
      counterUp: 1.08, counterDown: 0.94, // 主修克制 +8% / 被克 -6%
      critArmorPen: 0.25,          // 暴击无视 25% 护甲
      ultShieldMult: 2,            // 大招对护盾 200% 破盾伤害
      healCutPct: 0.35, healCutDur: 3,   // 暴击/连击附带 35% 减疗 3 秒
      burnSplashPct: 0.5,          // 灼烧溅射敌方召唤物 50%
      startEnergy: 42,             // 开场基础充能（原 30，降低大招启动时间）
      shieldCapMult: 0.85,         // 护盾叠加上限 = 生命上限 × 0.85（原 1.2）
      suddenAt: 20, suddenRamp: 0.10,     // 20 秒后决胜：受伤 +10%/秒
      decayAt: 20, decayPerSec: 0.05, decayMax: 0.5, // 20 秒后治疗/护盾递减最多 50%
      sellRefundPct: 0.5,          // 卖牌返还 50%
      freeSwitchRound: 5,          // 第 5 轮起免费转主修一次
    },
    // 仅供旧赛制读档。新局由 TRIALS.score 按怪物总余血结算。
    mobDrop: {
      cardPct: 0.45,      // 爆一张技能牌（直接从共用牌池抽 1 张未满星的，按玩家流派权重）
      goldPct: 0.30,      // 爆金币
      treasurePct: 0.12,  // 爆一件装备 / 宝物（每场试炼最多 1 件）
      treasureMaxPerTrial: 1,
      goldBase: 2, goldPer3Rounds: 1,   // 金币 = 2 + floor(轮次 / 3)
      fallbackGold: 2,    // 爆卡时牌池已空 → 改爆 2 金币
    },
    arenaNames: ['余晖钟城', '云端王庭', '花灯夜市'],
  };
  const AI_NAMES = ['满血', '量化', '蒸馏', '白嫖', '限流', '降智', '偷懒', '超频', '摸鱼', '开源'];

  // 合招只用于擂台。主修负责触发，副修负责效果，界面和战斗共用门槛。
  const COMBO = {
    round: 7, mainNeed: 4, secondNeed: 3,
    thunder: { at:1, event:'落雷', effect:'雷击敌方英雄造成 65% 攻击伤害，其他敌人受到一半', art:'lightning' },
    food:    { at:1, event:'开饭', effect:'享用点心，回复 3% 生命上限并充能 5 点', art:'heal' },
    hunt:    { at:1, event:'本体普攻、额外攻击或大招命中敌方英雄，结算后双方存活且对手生命不高于 50%', effect:'对敌方英雄追击 55% 攻击伤害，半血时翻倍', art:'x-mark' },
    time:    { at:1, event:'回溯生效', effect:'立即回复已损生命的 12%，最多回复 6% 生命上限', art:'magic-circle' },
    basic:   { at: 3, event: '本体普攻命中', effect: '下次普攻命中追加 60% 攻击伤害', art: 'slash' },
    crit:    { at: 1, event: '本体普攻暴击', effect: '下次命中的普攻必定暴击', art: 'crit' },
    ult:     { at: 1, event: '施放大招', effect: '立即充能 12 点，不受倍率影响', art: 'charge' },
    heal:    { at: 8, event: '有效治疗达到生命上限', effect: '持续 4 秒，每秒回复 1% 生命上限', art: 'heal' },
    shield:  { at: 1, event: '护盾击破后存活', effect: '获得 5% 生命上限的护盾', art: 'shield' },
    poison:  { at: 3, event: '敌方英雄中毒', effect: '额外施毒 3 秒，每秒造成 18% 攻击伤害，穿透护盾', art: 'poison' },
    freeze:  { at: 1, event: '冻住敌方英雄', effect: '敌方英雄下次普攻推迟 0.35 秒，不延长冻结', art: 'ice' },
    burn:    { at: 3, event: '敌方英雄灼烧', effect: '额外点燃 2 秒，每秒造成 30% 攻击伤害，溅射召唤物', art: 'fire' },
    counter: { at: 3, event: '受到普攻伤害后存活', effect: '下次受到普攻伤害后存活，反击 75% 攻击伤害', art: 'counter' },
    summon:  { at: 3, event: '灵蝶累计命中', effect: '召唤 4 秒灵蝶，满员则为最先离场的灵蝶延长 4 秒', art: 'butterfly' },
    dodge:   { at: 1, event: '成功闪避', effect: '下一次直接攻击伤害降低 35%，不计闪避', art: 'dodge' },
    econ:    { at: 4, event: '持有至少 10 金开战并存活', effect: '下次普攻命中按开战每 10 金追加 20% 攻击伤害，最多 60%', art: 'coin' },
  };
  function comboTrigger(id) {
    const c = COMBO[id];
    if (id === 'hunt') return c.event;
    const suffix = { heal: '%', poison: ' 层', burn: ' 层', econ: ' 秒' }[id] || ' 次';
    return c.event + ' ' + c.at + suffix;
  }

  G.DATA = {
    COMBO, comboTrigger, FINISHERS, GRADES, GRADE_COLORS, GRADE_RATES, ratesAt, rankedFx,
    ARCHS, ARCH_IDS, RARITY, MAX_STAR, g, fxText, MOD_DEFS, SYNERGY_NEEDS,
    HEROES, HERO_BY_ID, SYNERGIES, CARDS, CARD_BY_ID, TREASURES, TREASURE_BY_ID, TREASURE_MAX,
    MOBS, MOB_BY_ID, PVE_WAVES, CONFIG, AI_NAMES, UNLOCK_SCHEDULE,
  };
})(window);
