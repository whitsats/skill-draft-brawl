/* 夜市手册。只读查看不生成候选，不推进对局。改修和许愿需第二次确认。 */
(function(G){
  'use strict';
  const D=G.DATA, E=G.ENGINE, game=G.GAME, T=G.TRIALS, art=G.TRIAL_ART, C=D.CONFIG;
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const name=id=>D.ARCHS[id]?.name||'未选';
  const tabs={rules:'玩法',skills:'技能树',build:'合招',trials:'试炼'};
  const dialog=document.createElement('dialog');
  dialog.className='manual53';
  dialog.setAttribute('aria-label','千灯夜市手册');
  document.body.append(dialog);
  let run,me,tab,arch,full,compare,kind,selected,notify,back,preview,chosen,visitStall;
  const pct=n=>+(n||0).toFixed(1)+'%';
  function badge(id){
    const a=D.ARCHS[id];return '<i class="seal53" style="--t:'+a.color+'">'+esc(a.icon)+'</i>';
  }
  function choices(items,id,attr,label){
    return items.map(v=>'<option value="'+v+'"'+(id===v?' selected':'')+'>'+esc(label(v))+'</option>').join('');
  }
  function control(title,items,id,attr,label){
    return '<label>'+title+'<select data-field="'+attr+'">'+choices(items,id,attr,label)+'</select></label>';
  }
  function odds(){
    const rates=me?game.drawOdds(me):D.ratesAt(10);
    return '<div class="rates53">'+D.GRADES.map(g=>'<span style="--t:'+D.GRADE_COLORS[g]+'">'+g+'<b>'+pct(rates[g])+'</b></span>').join('')+'</div>';
  }
  function rules(){
    const r=run?.round||1, life=C.seasonLoss.slice(1);
    return '<div class="cover53"><span>千灯夜市 · 八人淘汰赛</span><h3>选好两系，打出合招</h3><p>初始 26 点生命，最多 16 轮。每轮逛夜市、打擂台，第 3、6、9、12 轮先打试炼。输掉擂台才扣乱斗生命。</p></div>'+
      (!me?'<a class="cta53" href="practice.html">新手演练 · 自选三课 →</a>':'')+
      '<h4>每局会变什么</h4><p>16 系抽出 8 系。每系 7 个常驻技能、1 个终极位。每局从该系 3 个 UR 中选定 1 个，全场共用这个终极位的 4 份库存。角色自带大招独立充能。</p>'+
      '<h4>我的第一局</h4><ul><li>同名升星，异名凑羁绊。先凑主修 3 种，再补到 4 种。摊位主修便宜 1 金。跨系的护盾、攻速和回复也能救场，别急着卖。</li>'+
      '<li>选好主修后，开市前可以自由试配副修。第 5 轮起可免费改主修一次，原主修转为副修。第 7 轮起可免费改副修一次。主修 4 种、副修 3 种，每场擂台最多发动一次合招。</li>'+
      '<li>第 10 轮开放 UR。每人每局一盏星灯，花 6 金选择一种祈愿。定向许愿可拿主修或副修未学过的 UR，需先学会该系 3 种技能，牌池仍有余量。</li>'+
      '<li>第 10–12 轮还可选命运祈愿。随机翻开 3 种 SSR 或 UR，选 2 种，可跨系。沿用同档偏好，排除已达 3★ 的技能，可抽不足 3 种时关闭。确认后扣款亮牌，未选牌回池。两种祈愿都不占普通抽卡次数。</li>'+
      '<li>8 种且至少 5 种到 3★，激活满阶和一层溢出。4 金和一份同系库存可升 4★ 或 5★，每系最多额外 4 层。升档强化本卡词条，并增加六成单层溢出。掉出满阶会暂停升档效果。</li></ul>'+
      '<h4>共享库存与抽取</h4><p>每轮最多翻 5 次，基础费用 2 金。每轮开始补贴 5 金，首轮只有开局 10 金。每存 10 金生 1 金利息，基础上限 5 金。锁货可保留未买摊货。卖牌按原价和星级返还一半，最多按 3★ 退钱退牌。升档材料不退。</p>'+
      '<p>亮灯数是本轮剩余抽数。选牌时可打开「选完接着抽」，每次收牌后按显示的价格再翻一组。抽价变化、利息或理财攻击下降、将花掉预留的 6 金星灯费、候选不足或只剩最后一抽时会停下。返回夜市或重新载入后关闭。</p>'+
      '<p>锁货会保留余货，下一轮不自动补空位。你先逛夜市，随后 AI 按座次采购。首位 AI 每局随机选定，之后每轮顺延到下一个存活席位。</p>'+
      '<p>选手淘汰后，下一轮开始时最多归还 '+C.returnLimit+' 种非 UR 技能，每种 1 份。先退一种缺货 SSR，其余按库存从少到多退回。淘汰者锁货另行释放。升档会保留每种 SSR 和 UR 的最后 1 份。</p>'+
      '<div class="table53"><b>品级</b><b>首开</b><b>库存</b><b>原价</b>'+D.GRADES.map((g,i)=>'<b style="color:'+D.GRADE_COLORS[g]+'">'+g+'</b><span>第 '+[1,3,5,8,10][i]+' 轮</span><span>'+[12,7,7,4,4][i]+' 份</span><span>'+[2,3,3,5,5][i]+' 金</span>').join('')+'</div>'+
      '<h4>'+(me?'当前可抽首张概率':'第 10 轮首张基础概率')+'</h4>'+odds()+
      '<p>先按品级抽，再按主副修、持有和克制加权。同组去重，库存不足或全部满星的品级会把概率按比例让给其他档。已展示的候选和锁货预占份数。</p>'+
      '<details><summary>逐轮基础概率与败扣生命</summary><div class="curve53"><b>轮</b>'+D.GRADES.map(g=>'<b>'+g+'</b>').join('')+'<b>败扣</b>'+
      life.map((x,i)=>[i+1,...Object.values(D.ratesAt(i+1)),x].map(v=>'<span class="'+(r===i+1?'here':'')+'">'+v+'</span>').join('')).join('')+'</div><p>品级列单位为 %。败扣为基础值，不含宝物修正。</p></details>'+
      '<h4>战斗里怎么反制</h4><p>主修克制时伤害 +8%，被克制时 −6%。暴击穿透 25% 护甲，暴击或连击减疗 35%，持续 3 秒。中毒和灼烧穿盾，大招破盾翻倍。普通冻结每次最多续冻一次，延长不超过 0.65 秒，解冻后 0.65 秒内免疫普通冻结。20 秒后进入决胜，首领战限时清场，奖励只看怪物剩余生命。</p><p>擂台打满 45 秒时，每个存活单位按（余血＋一半护盾）÷ 生命上限 × 100 计分。召唤物也参与，全队总分高者胜，同分抽签。</p><p>反伤超过 30% 的部分按四成计算，护盾转伤超过 20% 的部分按五成计算。护盾最多叠到生命上限的 85%，闪避率上限 27%，暴击率上限 85%。</p>'+
      '<h4>对阵与轮空</h4><p>优先让轮空次数最少的选手轮空，同次数时尽量避免连续轮空。至少有四人参战时，避开上一轮对手。轮空不扣生命，也不增加胜场。</p>'+
      '<p>试炼和擂台都可以暂停、切换倍速或跳过。技能计时和战报用时按战斗内的时间计算，播放速度不影响结算。出局后可等其余选手完赛查看排名。</p>'+
      '<h4>换牌试演</h4><p>擂台结算后可回看原局，或把一张 1–3★ 技能换成本局已开放、自己还没学过的同品级技能。每张最多有三种换法，保留星级，重新计算羁绊和合招。双方用开战时的金币、宝物和相同的随机种子，换牌可能改变后续触发顺序。试演不受剩余库存限制，不影响正式比赛。进入下一轮后清除本场记录。</p>';
  }
  function skills(){
    const ids=full?[...D.ARCH_IDS,'neutral']:[...run.opened,'neutral'];
    if(!ids.includes(arch))arch=ids[0];
    const a=D.ARCHS[arch], sg=D.SYNERGIES[arch], cards=(full?D.CARDS.filter(c=>c.arch===arch).sort((a,b)=>a.unlock-b.unlock):game.activeCards(arch));
    const available=cards.filter(c=>kind==='全部'||c.tags.includes(kind));
    const fav=me&&game.finaleOf(arch);
    return '<div class="ctrl53">'+control('流派',ids,arch,'arch',id=>name(id)+(me?.mainArch===id?' · 主修':me?.secondArch===id?' · 副修':''))+
      control('类别',['全部','属性','技能','增益','减益'],kind,'kind',x=>x)+'</div>'+
      (me?'<button class="link53" data-op="scope">'+(full?'只看本局轮转池':'查看全部 16 系与终极候选')+' →</button>':'')+
      '<h3>'+badge(arch)+esc(a.name)+' · '+available.length+' 种</h3><p>'+esc(a.desc)+'</p>'+
      (sg?'<p>克制 '+(a.beats.map(name).join('、')||'无')+'　被克 '+(a.weakTo.map(name).join('、')||'无')+'</p>'+
        '<details><summary>羁绊 · 3 / 4 / 8 种</summary>'+sg.steps.map(x=>'<p><b>'+x.need+' 种 · '+esc(x.name)+'</b>　'+esc(x.desc)+'</p>').join('')+'<p><b>满阶 · '+esc(sg.awaken.name)+'</b> '+esc(sg.awaken.desc)+'</p><p><b>溢出首层</b> '+esc(sg.overflow.desc)+'。第 2–5 层每层按首层的 60% 计算。</p></details>':'')+
      (fav?'<p class="urgent53">本局终极　'+esc(fav.name)+' · 第 10 轮起</p>':'')+
      (available.length?'':'<p>这一系没有该类别，试试其他筛选。</p>')+
      available.map(c=>{
        const inPool=me&&game.activeCards(c.arch).includes(c);
        const stall=me && game.onStall(c.id);
        const state=!me?'':!inPool?'本局未入池':(c.unlock>run.round?'尚未开放':'池中 '+game.poolLeft(c.id)+' 份'+(stall?' · 摊位另有 1 份，'+stall.price+' 金':''))+(me.cards[c.id]?' · 持有 '+me.cards[c.id]+'★':'');
        return '<details class="skill53" style="--t:'+D.GRADE_COLORS[c.grade]+'"><summary><em>'+c.grade+'</em> '+esc(c.name)+' <small>第 '+c.unlock+' 轮</small></summary>'+
          '<p>'+c.tags.join(' · ')+'　'+state+'</p>'+
          Array.from({length:sg?5:3},(_,i)=>'<div class="line53"><b>'+(i+1)+'★</b><span>'+esc(c.desc(i+1,false))+'</span></div>').join('')+'</details>';
      }).join('');
  }
  function lampChoices(){
    const fate=game.fateCheck();
    let h='<section class="lamp58"><h4>星灯祈愿 <small>每局一次 · 持有 '+me.gold+' 金</small></h4>';
    if(me.wished) {
      const ids=me.fateCards || (me.wished==='fate'?[]:[me.wished]);
      return h+'<p>'+(game.fatePending()?'命运祈愿已开启，返回夜市选两张技能。':
        '已用'+(me.wished==='fate'?'命运祈愿':'定向许愿')+'获得 '+ids.map(id=>esc(D.CARD_BY_ID[id]?.name)).join('、'))+'</p></section>';
    }
    h+='<p>'+(run.round<=game.LAMP.fateEnd?'两种祈愿共用一次机会。第 12 轮结束后只可定向许愿。':'命运祈愿已结束，星灯仍可用于定向许愿。')+'</p>';
    if(run.round<=game.LAMP.fateEnd){
      h+='<div class="wish53 fate-box58"><div><b>命运祈愿</b><small>第 10–12 轮</small></div>'+
        '<p>随机翻开 3 种 SSR 或 UR，任选 2 种。可跨系，不占普通抽数。</p>'+
        (fate.available!=null?'<span>当前可抽 '+fate.available+' 种 · 付费后亮牌</span>':'')+
        '<button class="cta53" data-op="confirm" data-type="fate" '+(fate.ok?'':'disabled')+'>'+(fate.ok?'三选二 · 6 金':esc(fate.why))+'</button></div>';
    }
    h+='<h4>定向许愿 <small>第 10 轮起</small></h4><p>先学会本系 3 种技能，再许愿未学会的 UR。</p>';
    for(const id of [me.mainArch,me.secondArch].filter(Boolean)){
      const c=game.finaleOf(id), chk=game.wishCheck(id), stall=game.onStall(c.id);
      h+='<div class="wish53"><b>'+(id===me.mainArch?'主修':'副修')+' · '+name(id)+' · '+esc(c.name)+'</b><p>'+esc(c.desc(1))+'</p>';
      if(stall && !me.cards[c.id] && !run.drawOffer){
        h+='<button class="stall58" data-op="stall" data-id="'+c.id+'">摊位有货 · '+stall.price+' 金，保留星灯 →</button>';
      }
      if(!stall || game.poolLeft(c.id) || me.cards[c.id] || run.drawOffer)
        h+='<button class="cta53" data-op="confirm" data-type="wish" data-id="'+id+'" '+(chk.ok?'':'disabled')+'>'+(chk.ok?'许愿 · 6 金　剩 '+game.poolLeft(c.id)+' 份':esc(chk.why))+'</button>';
      h+='</div>';
    }
    return h+'</section>';
  }
  function build(){
    const shop=me&&run.phase==='shop'&&!C.legacy;
    const ids=me?run.opened:D.ARCH_IDS;
    const main=me?.mainArch||arch;
    const rest=ids.filter(id=>id!==main);
    if(!rest.includes(compare))compare=me?.secondArch||rest[0];
    const counts=me?E.archCounts(me):{};
    const pair=me?game.comboOf(me,main,compare):null;
    const sub=control('副修预览',rest,compare,'compare',id=>name(id)+(me?' · '+(counts[id]||0)+' 种':'')+(me?.secondArch===id?' ✓':''));
    const primary=me?.mainArch?'<b>'+badge(main)+'主修 '+name(main)+'</b>':control('主修',ids,main,'arch',name);
    const sw=shop&&game.canSwitchSecondArch();
    const status=pair?(pair.ready?'合招就绪':run.round<7?'第 7 轮解锁':'还差 '+Math.max(0,4-pair.m)+' 主修、'+Math.max(0,3-pair.s)+' 副修'):'搭配预览';
    let h='<div class="ctrl53">'+primary+sub+'</div><div class="cover53"><span>'+status+'</span><h3>'+name(main)+' × '+name(compare)+'</h3>'+
      '<p>主修'+(pair?' '+pair.m+'/4':'')+'　'+esc(D.comboTrigger(main))+'</p><p>副修'+(pair?' '+pair.s+'/3':'')+'　'+esc(D.COMBO[compare].effect)+'</p></div>'+
      '<p>主修定时机，副修给效果。第 7 轮起主修 4 种、副修 3 种时，每场擂台最多一次。试炼不触发。</p>';
    if(run?.phase==='draftDone' && me.secondArch!==compare)
      h+='<button class="cta53" data-op="startSecond" data-id="'+compare+'">选 '+name(compare)+' 作初始副修</button>';
    if(!me){
      const examples=[
        ['basic','burn','普攻第三次命中点燃对手，也能烧到灵蝶。适合应对召唤。'],
        ['thunder','hunt','首次落雷追加追击。先堆攻速加快落雷，再靠半血增伤收尾。'],
        ['food','ult','开场 1.5 秒开饭，合招再给 12 点能量。注意充能上限，少拿重复的开场充能。'],
        ['time','shield','先用生命上限撑过 4 秒，首次有效回溯再加盾。连续遭到暴击时留意减疗。'],
        ['poison','freeze','施加 3 层毒后推迟敌人下次普攻。对手反伤很高时，靠毒伤继续压血。']
      ];
      h+='<h4>试一组搭配</h4>'+examples.map(([m,s,tip])=>'<button class="recipe53" data-op="recipe" data-id="'+m+'" data-type="'+s+'"><b>'+name(m)+' × '+name(s)+' ›</b>'+tip+'</button>').join('');
    }
    if(shop){
      const suggested=game.preferredSecond(me);
      if(suggested && compare!==suggested)h+='<button data-op="suggest" class="link53">可满足门槛 · 试配 '+name(suggested)+' →</button>';
      h+='<button class="cta53" data-op="confirm" data-type="second" data-id="'+compare+'" '+(!sw.ok||compare===me.secondArch?'disabled':'')+'>'+(!sw.ok?sw.why:compare===me.secondArch?'当前副修 · 可在上方试配其他系':'免费改副修为 '+name(compare))+'</button>';
      h+=lampChoices();
    }
    return h;
  }
  function receipt(r) {
    const rec=run?.trialLog?.[r] || (run?.lastPve?.round===r ? run.lastPve : null);
    if(!rec?.score)return '';
    const {score:s,drops}=rec;
    const lines=s.enemies.map(m=>'<div class="line53"><span>'+esc(art.entries[m.id][5])+'</span><b>'+Math.ceil(m.hp)+' / '+m.maxHp+'</b></div>');
    const next=T.thresholds[s.stage+1];
    const hint=next==null?'全场已清空':('距离'+(next===0?'清场':(next*100)+'% 档')+'还差 '+Math.ceil(s.hp-s.maxHp*next)+' 点伤害');
    const items=drops.cards.map(c=>c.grade+' '+esc(c.name)+' '+c.star+'★');
    if(rec.treasure)items.push('宝物 · '+esc(D.TREASURE_BY_ID[rec.treasure].name));
    return '<div class="wish53 receipt53"><b>第 '+r+' 轮 · 怪物余血 '+esc(game.hpLabel(s))+'</b>'+
      (T.focusSeconds[r]?'<p>本场指令 · '+(s.focusSeconds?'前 '+s.focusSeconds+' 秒集火首领':'优先残血')+'</p>':'')+
      '<p>'+hint+'。剩余血量显示到整数，分档按实际数值计算。</p>'+lines.join('')+
      '<p>实得 '+(rec.gold+drops.gold)+' 金'+(s.extra?'（含试炼加成 '+s.extra+' 金）':'')+
      (drops.chest?' · 额外箱 '+(drops.chest==='gold'?'2 金':'1 张'):'')+(drops.fallback?' · '+drops.fallback+' 张缺货折现':'')+'</p>'+
      (items.length?'<p>'+items.join('、')+'</p>':'')+'</div>';
  }
  function trials(){
    const r=Number(chosen), ids=Object.keys(art.entries);
    const lineup=me&&r<=run.round+1?game.trialWave(r):null;
    const t=T.rewards[r], who=art.entries[selected];
    return '<div class="stages53">'+[3,6,9,12].map((v,i)=>'<button data-op="stage" data-id="'+v+'" class="'+(r===v?'hot':'')+'">第 '+v+' 轮<small>'+['报错','截断','复读','计费'][i]+'</small></button>').join('')+'</div>'+
      '<p>'+(lineup?'本局阵容 · '+lineup.map(u=>esc(u.name)).join('、'):['404、429 和乱码幻觉怪','上下文固定，Token 或截断随机登场','429 固定，另有一名随机随从','429 和上下文守卫计费主机'][r/3-1]+' · 前一轮揭晓阵容')+'</p>'+
      (T.focusSeconds[r]?'<p class="urgent53">第 '+(r-1)+' 轮结算时可选指令。默认优先攻击剩余生命最低的敌人。选择集火后，前 '+T.focusSeconds[r]+' 秒本体和召唤物主动选敌时优先攻击首领，随机、锁定和群攻技能保持原规则。'+
        (r===9?'可暂时避开 429 的反伤，但首领半血后反击加快。':'可抢先压低首领血量，但会提前触发计费护盾。')+'</p>':'')+
      receipt(r)+'<div class="spec53"><span data-portrait="'+selected+'"></span><div><small>'+esc(who[6])+'</small><h3>'+esc(who[5])+'</h3><p>“'+esc(who[7])+'”</p></div></div><p>'+esc(who[8])+'</p><p class="urgent53">'+esc(who[9])+'</p>'+
      '<div class="roster53">'+ids.map(id=>'<button class="'+(id===selected?'hot':'')+'" title="'+esc(art.entries[id][5])+'" data-op="mob" data-id="'+id+'"><span data-sprite="'+id+'"></span>'+esc(({m404:'404',m429:'429',mojibake:'幻觉',token:'Token',context:'上下文',truncated:'截断',wrapper:'套壳',inject:'注入',gpu:'算力',overload:'过载',cutter:'截稿机',echo:'回声机',meter:'计费机'})[id])+'</button>').join('')+'</div>'+
      '<h4>第 '+r+' 轮 · 怪物余血奖励</h4><p>把所有怪物的剩余生命相加，除以它们开场的总生命。首领和随从一起算，护盾和我方血量不参与。只按结算时的档位领一次。</p>'+
      '<div class="rates53">'+t.tiers.map(([gold,cards],i)=>'<span style="--t:#ffce82">'+T.labels[i]+'<b>'+gold+'金</b>'+cards+' 张</span>').join('')+'</div>'+
      '<p>清场可选一件宝物。'+(t.chance?'额外箱 '+Math.round(t.chance*100)+'% 得一张牌，否则得 2 金。':'')+'同归于尽仍领清场奖。无合格技能时每张折 2 金。</p>'+
      '<label>试算怪物余血 <output id="lootCalc53"></output><input type="range" min="0" max="100" value="10" id="hp53"></label>';
  }
  function sample(){
    const hp=dialog.querySelector('#hp53');
    if(!hp)return;
    const p=T.score(+chosen,[{hp:+hp.value,maxHp:100,alive:+hp.value>0}]);
    dialog.querySelector('#lootCalc53').textContent=hp.value+'%　'+p.base+' 金 + '+p.fixed+' 张'+(p.clear?' · 选宝':'');
  }
  function draw(){
    if(tab==='build'&&(!arch||arch==='neutral'||(me&&!run.opened.includes(arch))))arch=me?.mainArch||run?.opened[0]||'basic';
    dialog.innerHTML='<div class="manualHead53"><h2>夜市手册</h2><button data-op="close" aria-label="关闭手册">关闭 ×</button></div>'+
      '<div class="stages53">'+Object.entries(tabs).map(([id,text])=>'<button data-op="tab" data-id="'+id+'" class="'+(tab===id?'hot':'')+'">'+text+'</button>').join('')+'</div>'+
      '<div class="manualBody53">'+({skills,build,trials,rules}[tab])()+
      (back?'<button class="back53" data-op="home">'+(game.storageBroken?'返回选角 · 进度仅在本页保留':'保存进度，返回选角')+'</button>':'')+'</div>';
    if(tab==='trials'){
      dialog.querySelectorAll('[data-sprite]').forEach(el=>art.mount(el,el.dataset.sprite,98));
      art.mount(dialog.querySelector('[data-portrait]'),selected,280);
      sample();
    }
  }
  function setRound(v){
    chosen=v;
    selected=({3:'m429',6:'cutter',9:'echo',12:'meter'})[v];
  }
  function confirmChange(type,id) {
    const wish=type==='wish', fate=type==='fate', sub=type==='second';
    const title=fate?'开启命运祈愿':wish?'定向许愿':sub?'确认改副修':'确认转主修';
    const card=game.finaleOf(id);
    const msg=fate?'花 6 金翻开 3 种随机 SSR 或 UR，选 2 种收下。亮牌后不能退款，本局无法再定向许愿。':
      wish?'花 6 金学会「'+card.name+'」1★，消耗共用牌池一份，用掉本局唯一的星灯。':
      sub?'副修由'+name(me.secondArch)+'改为'+name(id)+'。本局仅有一次免费改副修机会。':
        '主修改为'+name(id)+'，原主修'+name(me.mainArch)+'改为副修。当前技能保留，主修折扣与合招随之变化。本局仅限一次。';
    preview={type,id};
    const confirm=document.createElement('div');
    confirm.className='confirm53';
    confirm.innerHTML='<div><h3>'+title+'</h3><p>'+esc(msg)+'</p>'+
      '<button class="cta53" data-op="apply">确认</button><button class="back53" data-op="cancel">取消</button></div>';
    for(const child of dialog.children)child.inert=true;
    dialog.append(confirm);
    confirm.querySelector('[data-op=cancel]').focus();
  }
  function cancelChange(){
    preview=null;
    dialog.querySelector('.confirm53')?.remove();
    for(const child of dialog.children)child.inert=false;
    dialog.querySelector('[data-op=close]')?.focus({preventScroll:true});
  }
  dialog.onchange=e=>{
    const key=e.target.dataset.field, v=e.target.value;
    if(!key||preview)return;
    if(key==='arch')arch=v;
    if(key==='compare')compare=v;
    if(key==='kind')kind=v;
    draw();
    dialog.querySelector('[data-field="'+key+'"]')?.focus({preventScroll:true});
  };
  dialog.oninput=e=>{if(e.target.id==='hp53')sample();};
  dialog.addEventListener('cancel',e=>{
    if(preview){e.preventDefault();cancelChange();}
  });
  dialog.onclick=e=>{
    const el=e.target.closest('button');
    if(!el)return;
    const {op,id,type}=el.dataset;
    if(preview&&op!=='cancel'&&op!=='apply')return;
    if (op !== 'apply' && op !== 'startSecond') G.SFX.play('click');
    if(op==='close'){dialog.close();return;}
    if(op==='home'){dialog.close();back?.();return;}
    if(op==='stall'){dialog.close();visitStall?.(id);return;}
    if(op==='tab')tab=id;
    if(op==='scope')full=!full;
    if(op==='stage')setRound(+id);
    if(op==='mob') {
      selected=id;
      if(!me||chosen>run.round+1||!game.trialWave(chosen).some(u=>u.mobId===id))
        chosen=({cutter:6,echo:9,meter:12})[id]||art.entries[id][0];
    }
    if(op==='recipe'){arch=id;compare=type;}
    if(op==='startSecond'&&game.pickStartingSecond(id)){
      dialog.close();notify?.('初始副修 · '+name(id),true);return;
    }
    if(op==='suggest')compare=game.preferredSecond(me);
    if(op==='confirm'){confirmChange(type,id);return;}
    if(op==='cancel'){cancelChange();return;}
    if(op==='apply'&&preview){
      const {id:pick,type:mode}=preview;preview=null;
      const res=mode==='fate'?game.beginFate():mode==='wish'?game.wish(pick):mode==='second'?game.switchSecondArch(pick):game.switchMainArch(pick);
      dialog.close();
      if(mode==='fate'){notify?.(res.ok?'':res.why,res.ok,mode);return;}
      notify?.(res.ok?(mode==='wish'?'已学会「'+res.card.name+'」':(mode==='second'?'副修':'主修')+'已改为'+name(pick)):res.why,res.ok);
      return;
    }
    draw();
  };
  dialog.onclose=()=>{if(G.BATTLE_VIEW?.active)G.BATTLE_VIEW.setPaused(false);};
  function open(opts){
    run=opts.run||null;me=run?.players[0]||null;tab=opts.tab||'rules';
    notify=opts.notify;back=opts.back;visitStall=opts.visitStall;preview=null;
    full=!me;kind='全部';arch=opts.arch||me?.mainArch||run?.opened[0]||'basic';compare=me?.secondArch||'burn';
    setRound(opts.round||C.pveRounds.find(v=>v>=(run?.round||1))||12);
    if(G.BATTLE_VIEW?.active)G.BATTLE_VIEW.setPaused(true);
    draw();
    dialog.showModal();
    if(opts.lamp)dialog.querySelector('.lamp58')?.scrollIntoView({block:'start'});
    if(opts.confirm)confirmChange(opts.confirm,opts.arch);
  }
  G.GUIDE={open};
})(window);
