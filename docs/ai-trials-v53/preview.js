// 从 v52 固定种子下各取一局打到第 12 轮的模拟手牌，方便切阵容时保持战前条件一致。
// 每条为战斗种子、持金、主修、技能与宝物。实际伤害由同一 Battle 计算。
(() => {
  'use strict';
  const examples = {
    gemini:[
      [3893562720,9,"dodge",{"d1":2,"k2":1,"s2":1,"d2":1},[]],
      [1615676493,11,"dodge",{"d1":3,"s2":2,"d2":3,"s1":3,"b3":2,"d3":2,"d4":1,"s3":2,"u5":1,"u3":1},["t08","t07"]],
      [587906194,12,"dodge",{"d1":3,"s2":3,"d2":3,"s1":3,"b3":3,"d3":3,"d4":3,"s3":3,"u5":2,"u3":2,"b5":1,"u8":1,"d5":3,"u4":1,"b1":1,"d7":1,"s4":1},["t08","t07","t01"]],
      [2124817128,13,"dodge",{"d1":3,"s2":3,"d2":3,"s1":3,"b3":3,"d3":3,"d4":3,"s3":3,"u5":2,"u3":2,"b5":2,"d5":3,"u4":3,"b1":1,"d7":3,"s4":3,"r7":2,"r2":2,"h3":1,"d6":2,"b7":1,"u7":1,"d8":1,"n1":1},["t08","t07","t01","t22"]]
    ],
    claude:[
      [3741444378,9,"counter",{"k2":3,"u1":1,"k1":2},[]],
      [670738007,9,"counter",{"k2":3,"u1":3,"k1":3,"n2":2,"n3":1,"b1":1,"b2":2,"b4":2,"u4":1,"e3":1,"u2":1,"k4":1,"k5":2},["t06"]],
      [628869425,11,"counter",{"k2":3,"u1":3,"k1":3,"n2":3,"b1":2,"b2":2,"b4":3,"u4":2,"e3":1,"u2":2,"k4":3,"k5":3,"f4":1,"k7":2,"k3":3},["t06","t12","t25"]],
      [3355336314,10,"counter",{"k2":4,"u1":3,"k1":3,"n2":3,"b1":3,"b2":2,"b4":3,"u4":2,"e3":2,"u2":3,"k4":3,"k5":3,"f4":2,"k7":3,"k3":3,"u8":2,"b6":1,"k6":3,"f7":1,"k8":3},["t06","t12","t25","t21","t17"]]
    ],
    chatgpt:[
      [4103381698,9,"freeze",{"s1":1,"f2":3,"f1":2},[]],
      [2135997617,10,"freeze",{"s1":3,"f2":3,"f1":3,"s2":1,"k3":2,"k4":1,"s3":2,"k2":1,"f3":1,"k1":1,"f4":2},["t19"]],
      [1883259596,12,"freeze",{"s1":3,"f2":3,"f1":3,"s2":1,"k3":3,"k4":2,"s3":2,"k2":2,"f3":2,"k1":2,"f4":3,"s4":2,"c4":1,"f5":3,"r5":1,"c7":1,"s5":1,"f7":1,"k7":1,"c2":1},["t19","t08","t27"]],
      [3771523505,18,"freeze",{"s1":3,"f2":3,"f1":3,"s2":3,"k3":3,"k4":2,"s3":2,"k2":3,"f3":2,"k1":3,"f4":3,"s4":3,"c4":2,"f5":3,"c7":1,"s5":2,"f7":2,"k7":3,"c2":1,"n1":1,"f8":1,"k6":1,"s8":2,"c8":1,"s7":1,"c5":1,"d8":1},["t19","t08","t27","t26"]]
    ],
    qwen:[
      [276819810,8,"ult",{"n1":1,"u1":2,"n2":1,"u2":2},[]],
      [2361641718,22,"ult",{"n1":1,"u1":3,"n2":3,"u2":3,"c1":1,"p2":1,"u3":1,"c2":2,"c3":1,"u4":1},["t11"]],
      [1637540340,26,"ult",{"n1":1,"u1":3,"n2":3,"u2":3,"c1":1,"p2":3,"u3":2,"c2":2,"c3":1,"u4":2,"p7":1,"r4":1,"e5":1,"c7":1,"p1":1,"r5":1,"e1":3,"u5":1,"e3":1,"e2":1,"e4":1},["t11","t26"]],
      [1626108823,46,"econ",{"n1":1,"u1":3,"n2":3,"u2":3,"c1":1,"p2":3,"u3":3,"c2":2,"c3":1,"u4":3,"p7":2,"r4":2,"e5":2,"c7":1,"p1":1,"r5":1,"e1":3,"u5":2,"e3":1,"e2":1,"e4":1,"h7":1,"h5":2,"r3":2,"e6":1,"u8":2,"e7":1,"b6":1,"h8":1},["t11","t26","t14"]]
    ],
    grok:[
      [1540569771,9,"dodge",{"d2":2,"d1":2,"e1":1},[]],
      [3269748222,21,"dodge",{"d2":2,"d1":3,"e1":3,"r1":1,"r2":1,"e2":3,"d3":1,"d5":2,"s5":1},["t23"]],
      [3288009483,29,"dodge",{"d2":3,"d1":3,"e1":3,"r2":1,"e2":3,"d3":3,"d5":3,"s5":2,"h2":1,"d4":1,"s4":3,"f2":2,"d7":1,"s2":1,"d6":1,"r5":1,"e5":1,"e3":1},["t23","t22"]],
      [2646720340,31,"dodge",{"d2":4,"d1":3,"e1":3,"e2":3,"d3":3,"d5":3,"s5":2,"h2":1,"d4":1,"s4":3,"f2":2,"d7":3,"s2":2,"d6":1,"r5":1,"e5":2,"e3":1,"s7":1,"f4":2,"e4":1,"r7":1,"f1":1,"r1":3,"f3":1,"h5":1,"s6":1,"h1":1,"h4":1,"d8":1},["t23","t22","t08","t29"]]
    ],
    minimax:[
      [2249771997,10,"dodge",{"d2":1,"d1":3,"p1":1},[]],
      [955017541,10,"dodge",{"d2":3,"d1":3,"p1":3,"k1":2,"k2":2,"f1":1,"d3":1,"s2":2,"d4":1,"s1":2,"s3":1},["t05","t18"]],
      [1782155881,10,"dodge",{"d2":3,"d1":3,"p1":3,"k1":2,"k2":2,"d3":2,"s2":3,"d4":2,"s1":2,"s3":2,"d7":3,"s5":1,"s4":1,"k5":1,"d5":2,"k6":1,"p2":1},["t05","t18","t26"]],
      [343299709,11,"dodge",{"d2":3,"d1":3,"p1":3,"k1":2,"k2":2,"d3":3,"s2":3,"d4":3,"s1":3,"s3":2,"d7":3,"s5":3,"s4":2,"d5":3,"k6":2,"p2":1,"f1":3,"d6":2,"p7":2,"p4":1,"k8":1,"f4":1},["t05","t18","t26","t20"]]
    ],
    deepseek:[
      [958004048,8,"burn",{"e1":2,"r2":3,"r1":2},[]],
      [1416680806,22,"burn",{"e1":3,"r2":3,"r1":3,"k2":3,"d1":3,"e3":2},["t17"]],
      [1461692504,35,"burn",{"e1":3,"r2":3,"r1":3,"k2":3,"d1":3,"e3":3,"d2":2,"r7":3,"e2":2,"r5":3,"d3":2,"e7":1,"e4":2,"r4":1},["t17","t23"]],
      [3517106336,72,"econ",{"e1":3,"r2":3,"r1":3,"k2":3,"d1":3,"e3":3,"d2":3,"r7":3,"e2":3,"r5":3,"d3":2,"e7":1,"e4":3,"r4":3,"f1":1,"f2":1,"d7":2,"r3":3,"k6":1,"s7":1,"e8":2,"e6":1},["t17","t23","t22","t07"]]
    ],
    kimi:[
      [3277030503,9,"heal",{"p2":2,"p1":2,"h2":1},[]],
      [1757896882,11,"heal",{"p2":3,"p1":3,"h2":2,"b1":1,"h1":3,"p3":2,"h3":3,"b3":1,"b4":1,"k5":1,"b5":1},["t19"]],
      [4039115466,20,"basic",{"p2":3,"p1":3,"h2":3,"b1":1,"h1":3,"p3":2,"h3":3,"b3":1,"b4":1,"b5":3,"m4":1,"h7":2,"k4":1,"p5":2,"m7":1,"b2":2,"b7":1,"m6":1},["t19","t15"]],
      [2057093380,9,"basic",{"p2":3,"p1":3,"h2":4,"b1":1,"h1":4,"p3":3,"h3":4,"b3":1,"b4":3,"b5":3,"m4":3,"h7":4,"p5":3,"m7":2,"b2":3,"b7":2,"m6":1,"m5":1,"h5":3,"h8":1,"h6":1,"b6":2,"h4":3},["t19","t15","t01","t30"]]
    ]
  };
  const $ = id => document.getElementById(id);
  const ctx = $('arena').getContext('2d');
  const {DATA:D, ENGINE:E, ART:A, TRIAL_ART:art, TRIALS:T} = window;
  D.CONFIG.legacy=true; // 这组固定手牌使用 v52 词条，以便和历史对照组复核。
  const list = art.entries;
  const short = ['404','429','幻觉','Token','上下文','截断','套壳','注入','算力','过载','截稿机','复读机','计费机'];
  const bossId = {6:'cutter',9:'echo',12:'meter'};
  const positions = {
    3: [[254,300],[324,308],[394,296]],
    5: [[286,314],[360,314],[248,220],[322,220],[394,220]],
    6: [[252,314],[322,314],[392,314],[252,220],[322,220],[392,220]],
  };
  let fight, hero='deepseek', round=3, pack=true, legacy=false, selected='m429', playing=false;
  let guest='', example=false, savedHero=hero, savedGuest='';
  let speed=1, last=0, carry=0, effects=[], action, news='', until=0;
  const tabs = [...document.querySelectorAll('nav button')];
  const pressed = (el,yes) => el.setAttribute('aria-pressed', String(yes));

  // 稳定的夜市天际线，装饰不用战斗随机序列。
  function background(){
    const cv=document.createElement('canvas');
    cv.width=430;cv.height=340;
    const c=cv.getContext('2d'),r=E.makeRng(3722);
    const sky=c.createLinearGradient(0,0,0,219);
    sky.addColorStop(0,'#15162a');sky.addColorStop(.48,'#36314e');sky.addColorStop(1,'#c37465');
    c.fillStyle=sky;c.fillRect(0,0,430,222);
    c.fillStyle='#ffd2aa';
    for(let i=0;i<72;i++)c.fillRect(~~(r()*430),~~(r()*164),i%3?1:2,1);
    c.fillStyle='#ffbd79';
    for(let y=-39;y<=39;y+=2){
      const w=2*Math.round(Math.sqrt(39**2-y**2)/2);
      if(y<10||y%8!==5)c.fillRect(317-w,107+y,w*2,2);
    }
    for(let j=0;j<2;j++) for(let x=-10;x<430;){
      const w=15+~~(r()*24),top=208-(j===0?26:12)-~~(r()*37);
      c.fillStyle=j?'#232034':'#54394a';c.fillRect(x,top,w,216-top);
      if(r()>.6)c.fillRect(x+10,top-10,2,11);
      c.fillStyle=j?'#df8d56':'#a96c54';
      for(let y=top+4;y<211;y+=8)for(let xx=x+4;xx<x+w-2;xx+=7)if(r()<.25)c.fillRect(xx,y,2,3);
      x+=w+2;
    }
    const floor=c.createLinearGradient(0,205,0,340);
    floor.addColorStop(0,'#39293b');floor.addColorStop(1,'#141527');
    c.fillStyle=floor;c.fillRect(0,211,430,129);
    c.strokeStyle='#ffbb9b20';c.lineWidth=1;c.beginPath();
    for(let x=-570;x<1050;x+=90){c.moveTo(215+(x-215)*.18,211);c.lineTo(x,340)}
    for(const y of [215,223,236,256,285,325]){c.moveTo(0,y);c.lineTo(430,y)}
    c.stroke();return cv;
  }
  const back=background();
  function select(id){
    selected=id;
    const [,,,,,name,ability,quote,detail,tip]=list[id];
    art.mount($('portrait'),id,340);
    $('name').textContent=name;$('type').textContent=ability;$('taunt').textContent='“'+quote+'”';
    $('desc').textContent=detail;$('tip').textContent=tip;
    $('tag').textContent=Object.values(bossId).includes(id)?'首领':'小怪';
    for (const b of $('roster').children) pressed(b,b.dataset.mob===id);
  }
  function refreshButtons(){
    for (const b of tabs)pressed(b,Number(b.dataset.round)===round);
    pressed($('pack'),pack);pressed($('bosses'),!pack);
    $('bosses').hidden=round===3;
    pressed($('swap'),legacy);pressed($('fresh'),!legacy);
    $('swap').hidden=$('fresh').hidden=!pack;
    $('guest').hidden=pack||!T.guests[round];
    $('play').textContent=fight.b.finished?'再战一次':playing?'暂停':fight.b.time?'继续试战':'试打一场';
    $('skip').disabled=fight.b.finished;
    $('speed').textContent=speed+'×';
  }
  function start(){
    playing=false;carry=0;last=0;action=null;effects=[];news='';until=0;
    const [seed,gold,mainArch,cards,treasures]=example?window.TRIAL_CASES[round].data:examples[hero][round/3-1];
    $('miss').hidden=pack;
    if(!pack)$('miss').textContent=example?'返回原阵容':'载入未清场战例 · '+D.HERO_BY_ID[window.TRIAL_CASES[round].hero].name;
    $('hero').disabled=example;
    const h=E.makeHeroSpec('left',{heroId:hero,cards,treasures},{gold,mainArch,player:true});
    fight=T.create(E,{left:[h],seed,round,guest},pack);
    resetLog();resetPayout();
    const ready=A.preloadHeroFrames(hero,1).idle[0];
    if(!ready.complete)ready.addEventListener('load',draw,{once:true});
    if (!fight.foes.some(u=>u.mobId===selected)) select(fight.foes[0].mobId);
    else select(selected);
    refreshButtons();draw();
  }
  function change(r,regular,id){
    if(example){hero=savedHero;$('hero').value=hero;example=false}
    round=r;pack=regular||r===3;legacy=false;selected=id;guest='';
    if(!pack&&T.guests[round]){
      const menu=$('guest');
      menu.replaceChildren(new Option(round===6?'随从 · Token 燃烧怪':'随从 · 仅 429',''));
      for(const k of T.guests[round]){
        menu.add(new Option((round===6?'随从 · ':'429 ＋ ')+list[k][5],k));
      }
    }
    start();
  }
  function coords(u){
    if(u.kind==='hero')return [pack?150:98,300,0];
    if(u.kind==='summon'){
      if(u.summonType==='mirror')return [44,254,0];
      const index=(u.slot||1)-1;
      return [[43,298],[24,244],[53,197],[30,326]][index]||[40,205];
    }
    const i=fight.foes.indexOf(u);
    if(!pack) {
      if(!i) return round===9?[326,289,155]:[326,291,147];
      return fight.foes.length===2?[217,310,63]:i===1?[210,204,57]:[219,310,60];
    }
    return [...positions[fight.foes.length][i],61];
  }
  function label(s,x,y,color='#ffefd2',size=10){
    ctx.save();ctx.font='bold '+size+'px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
    ctx.strokeStyle='#151226';ctx.lineWidth=3;ctx.lineJoin='round';ctx.strokeText(s,x,y);ctx.fillStyle=color;
    ctx.fillText(s,x,y);ctx.restore();
  }
  function bar(x,y,width,ratio,color,height=5){
    const left=Math.round(x-width/2);
    ctx.fillStyle='#171529';ctx.fillRect(left-1,y-1,width+2,height+2);
    ctx.fillStyle='#554657';ctx.fillRect(left,y,width,height);
    ctx.fillStyle=color;ctx.fillRect(left,y,Math.round(Math.max(0,Math.min(1,ratio))*width),height);
  }
  function unit(u,t){
    if(!u.alive)return;
    const [x,y,w]=coords(u),isHero=u.kind==='hero',mob=u.kind==='mob',big=u===fight.boss;
    const hover=mob&&(u.mobId==='truncated'||u.mobId==='context'||u.mobId==='mojibake'||u.mobId==='echo');
    const fy=y-(hover?5:0);
    ctx.save();
    ctx.fillStyle='#0f0d20a8';ctx.beginPath();ctx.ellipse(x,y-2,big?52:mob?23:isHero?36:13,5,0,0,Math.PI*2);ctx.fill();
    if(mob&&u.mobId===selected||isHero){
      ctx.strokeStyle=isHero?'#fbc872b3':'#ffe093';ctx.lineWidth=1.2;ctx.stroke();
    }
    if(mob) {
      cue(u,x,y,w,t);
      if(legacy) A.drawMobSprite(ctx,u.art,x,y,1.1,{pose:{t,phase:0,ent:9},dir:-1});
      else {
        const sprite=art.sprite(u.mobId,big?300:124), item=list[u.mobId];
        const vh=w*Math.min(1,item[4]/item[3]);
        ctx.drawImage(sprite,x-w/2,fy-(w+vh)/2,w,w);
      }
      const by=y-w-(big?10:6);
      if(big){
        if(round===12){
          for(let i=0;i<2;i++){
            const spent=i<fight.stats.started, charging=fight.due&&i===fight.stats.started-1;
            const gx=x-23+46*i;
            bar(gx,by-40,39,charging?(fight.due-t)/3:spent?0:1,charging?'#7ef4ff':'#ffbc64',4);
            label(i===0?'70%':'35%',gx,by-25,charging?'#9dfaff':spent?'#bbb9d2':'#ffce86',10);
          }
        }else{
          const hits=fight.stats.turned?3:4;
          const prompt=round===9?'复读 '+u.hitsTaken%hits+' / '+hits:fight.stats.started?'裁切结束':
            t<12?'裁切 '+(12-t).toFixed(1)+' s':'冻结延迟';
          label(prompt,x,by-26,'#9ff4ff',11);
        }
      }
      const name=list[u.mobId][5].replaceAll(' ','');
      label(name,x,by-5,big?'#ffdb93':'#fff0da',big?13:9.5);
      bar(x,by,big?135:57,u.hp/u.maxHp,'#f08072',big?7:5);
      if(u.shield>0)bar(x,by+9,big?135:57,u.shield/(u.maxHp*.1),'#91dafe',4);
      if(u.frozenUntil>t)label('冻结',x,by+19,'#a8ecff');
    }else if(u.summonType==='butterfly'){
      A.drawButterfly(ctx,x,y,1.7,'#cfafff','#fff3ff',t*7,.95);
    }else{
      const act=isHero&&action&&t-action.at<action.dur?action:null;
      A.drawHeroSprite(ctx,u.heroId||hero,x,y,isHero?1.75:1.35,
        {pose:act?act.pose:'idle',t,p:act?(t-act.at)/act.dur:0,dir:1,alpha:isHero?1:.65});
      if(isHero){
        label(D.HERO_BY_ID[hero].name+' · '+D.ARCHS[u.mainArch].name,x,y-169,'#ffe4a4',12);
        bar(x,y-162,92,u.hp/u.maxHp,'#72d9b7',6);
        bar(x,y-153,92,u.energy/100,'#ffcc60',4);
        if(u.shield>0)bar(x,y-147,92,u.shield/u.maxHp,'#96cfff',3);
      }
    }
    ctx.restore();
  }
  function notice(str,duration=1.1){news=str;until=fight.b.time+duration}
  // 只消费引擎事件。新旧图切换、倍速和跳过都不能影响战斗种子或结算。
  let ledger, flares;
  const lowMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function examplePayout(){
    const hp=Number($('trialRatio').value);
    const p=T.score(round,[{maxHp:100,hp,alive:hp>0}]);
    $('exampleGrant').textContent='敌方剩 '+hp+'%　'+p.base+' 金 · '+p.fixed+' 张技能'+(p.clear?' · 选宝'+(p.chance?' + 额外箱':''):'');
  }
  $('trialRatio').oninput=examplePayout;
  let lastBand=-1;
  const lifeFill=document.querySelector('#enemyTrack i');
  function resetPayout(){
    const {tiers,chance}=T.rewards[round];
    const captions=['起步','≤70%','≤35%','≤10%','清场'];
    $('tiers').replaceChildren();
    tiers.forEach(([gold,cards],i)=>{
      const cell=document.createElement('div'),line=document.createElement('b');
      line.textContent=gold+'金'+(cards?'+'+cards+'张':'');
      cell.append(captions[i],line);
      $('tiers').append(cell);
    });
    $('loot').hidden=false;
    $('boxRule').textContent='怪物全部倒下可选 1 件宝物。'+(chance?'额外箱有 '+Math.round(chance*100)+'% 概率得 1 张技能，否则得 2 金。':'本关没有额外箱。');
    lastBand=-1;
    examplePayout();
  }
  function showPayout(){
    const p=fight.award(),end=fight.b.finished;
    const key=p.stage+(end?10:0);
    // 向上显示，尚存 1 点血时不能写成全歼。分档始终按实际血量计算。
    const pct=p.ratio>0&&p.ratio<.001?'<0.1%':(Math.ceil(p.ratio*1000-1e-10)/10)+'%';
    const txt='整组剩余 '+pct+' · '+Math.ceil(p.hp)+' / '+p.maxHp;
    if($('vitals').textContent!==txt){
      $('vitals').textContent=txt;
      lifeFill.style.width=(100*p.ratio)+'%';
    }
    if(lastBand===key)return;
    lastBand=key;
    $('lootTitle').textContent=end?'掉落预览':'当前掉落';
    Array.from($('tiers').children).forEach((c,i)=>{
      c.classList.toggle('past',i<p.stage);
      c.setAttribute('aria-current',i===p.stage?'step':'false');
    });
    const bonus=p.extra?'（含试炼加成 '+p.extra+' 金）':'';
    const fixed=p.guaranteed+' 金'+bonus+' · '+p.fixed+' 张技能';
    const box=p.chance?' · 额外箱 '+Math.round(p.chance*100)+'% 得 1 张技能，否则得 2 金':'';
    $('grant').textContent=p.clear?fixed+' · 选 1 件宝物'+box:
      end?fixed+' · 未清场保底':(p.stage===3?'清场可选宝物':'怪物血量降至 '+Math.round(100*T.thresholds[p.stage+1])+'% 可提高奖励');
  }
  function resetLog(){
    ledger=new Map(fight.foes.map(u=>[u.uid,{name:list[u.mobId][5],damage:0,move:0,hits:0}]));
    flares=[];
    $('report').hidden=true;
    $('recap').replaceChildren();
  }
  function remember(ev,fast){
    if(ev.type!=='damage'||ev.amount<=0)return;
    const row=ledger.get(ev.source);
    if(!row)return;
    row.damage+=ev.amount;
    const mob=fight.b.unit(ev.source), tag=ev.category;
    const word={thorns:'反伤',counter:'回击',burst:'自爆',burn:'灼烧',extra:'连击',boss:round===6?'裁切':'结算'}[tag];
    if(!word)return;
    row.move+=ev.amount;row.hits++;row.word=word;
    if(fast||lowMotion.matches||legacy||!mob)return;
    const prev=flares.find(m=>m.uid===mob.uid&&m.word===word&&ev.at-m.at<.22);
    if(!prev)flares.push({uid:ev.source,at:ev.at,word,tag,pos:coords(mob)});
  }
  function report(){
    const o=fight.outcome(),{hero:player,boss}=fight;
    const remain=fight.foes.filter(u=>u.alive);
    const note=o.win?'通关':!player.alive?'英雄倒下':o.timeout?'时间耗尽':'未通关';
    const info=[];
    if(!pack&&remain.length>0){
      info.push(remain.map(u=>list[u.mobId][5]+' 本体剩 '+(Math.ceil(1000*u.hp/u.maxHp)/10)+'%').join('、'));
    }
    if(boss&&round===6)info.push(o.started?'追加 '+o.blades+' 刀，闪避 '+o.dodges+' 刀':'本场未触发裁切');
    if(boss&&round===9)info.push((o.turned?'已进入半血阶段':'未进入半血阶段')+'，共回击 '+o.mirrors+' 次');
    if(boss&&round===12)info.push('计费 '+o.started+' 次，破盾 '+o.breaks+' 次，冲击 '+o.shots+' 次，闪避 '+o.dodges+' 次');
    if(!info.length)info.push('击倒 '+o.kills+' / '+fight.foes.length+' 名敌人');
    $('verdict').textContent=note+' · '+info.join('。');
    const entries=Array.from(ledger.values()).sort((a,b)=>b.damage-a.damage);
    const peak=Math.max(1,entries[0].damage);
    $('recap').replaceChildren();
    for(const row of entries){
      const line=document.createElement('div');
      const n=document.createElement('span'),v=document.createElement('b'),fill=document.createElement('i');
      n.textContent=row.name;
      v.textContent=(row.hits?row.word+' '+Math.round(row.move)+'  /  ':'')+Math.round(row.damage);
      line.style.setProperty('--total',(row.damage*100/peak)+'%');
      line.style.setProperty('--part',(row.move*100/peak)+'%');
      line.append(n,v,fill);$('recap').append(line);
    }
    $('report').hidden=false;
  }
  // 触发瞬间从角色所在位置绘制像素特效。攻击预备环读取同一单位的实际出手时间。
  function cue(u,x,y,w,t){
    if(lowMotion.matches||legacy||!t||u.frozenUntil>t)return;
    const left=u.nextAttackAt-t;
    if(left>.25||left<0)return;
    ctx.save();
    ctx.globalAlpha=.75;
    ctx.strokeStyle=u.mobId==='m429'?'#ff8572':'#ffcf73';
    ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(x,y-2,w*.39,5,0,-Math.PI/2,Math.PI*(1.5-8*left));
    ctx.stroke();
    ctx.restore();
  }
  function emitSignals(t){
    flares=flares.filter(m=>t-m.at<.53);
    if(legacy||lowMotion.matches)return;
    for(const mark of flares){
      const [x,feet,w]=mark.pos,p=(t-mark.at)/.53,y=feet-w*.48;
      const tone={thorns:'#ff857a',burst:'#75eed1',counter:'#d1b1ff',burn:'#ffaf5c',extra:'#cfc1ff',boss:'#ffd56b'}[mark.tag];
      ctx.save();ctx.globalAlpha=Math.min(1,(1-p)*2);
      ctx.fillStyle=tone;
      if(mark.tag==='burst'){
        for(let j=0;j<10;j++){
          const r=9+p*38,angle=j*Math.PI/5;
          const px=Math.round(x+r*Math.cos(angle)),py=Math.round(y+r*Math.sin(angle)+18*p*p);
          ctx.fillRect(px-5,py-4,10,6);ctx.fillRect(px-3,py+2,3,2);
        }
      }else if(mark.tag==='counter'||mark.tag==='boss'){
        for(let k=0;k<3;k++){
          ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle=tone;
          ctx.arc(x-w*.23,y,9+Math.round(p*22)+k*5,2.45,3.82);ctx.stroke();
        }
      }else if(mark.tag==='thorns'){
        for(let k=0;k<3;k++)for(let j=-3;j<=3;j++){
          ctx.fillRect(Math.round(x-w*.34-20*p-k*7+Math.abs(j)*2),Math.round(y+j*2),3,2);
        }
      }else{
        for(let k=-1;k<2;k++)ctx.fillRect(Math.round(x-w*.34-p*24+k*6),Math.round(y+k*5-16*p),4,5);
      }
      label(mark.word,Math.max(29,x-w*.36),y-12-18*p,tone,11);
      ctx.restore();
    }
  }
  function update(fast=false){
    const {b,stats,hero:player}=fight;
    const {blades,mirrors,turned,breaks,shots,started}=stats;
    const events=fight.step(true)||[];
    for (const ev of events){
      remember(ev,fast);
      if(fast)continue;
      if(ev.type==='cast'&&ev.unit===player.uid){
        action={at:b.time,pose:'ult',dur:A.heroAnimMeta(hero,'ult').dur};
        notice('大招 · '+ev.ultName);
      }
      if(ev.type==='strike'&&ev.source===player.uid&&ev.category==='basic'){
        action={at:b.time,pose:'atk',dur:A.heroAnimMeta(hero,'atk').dur};
      }
      if(ev.type==='damage'&&ev.amount>0){
        const target=b.units.find(u=>u.uid===ev.target);
        const source=b.units.find(u=>u.uid===ev.source);
        if(!target)continue;
        const prev=effects.find(x=>x.uid===target.uid&&b.time-x.start<.12);
        if(prev){prev.val+=ev.amount;continue}
        effects.push({uid:target.uid,start:b.time,target:coords(target),source:source&&coords(source),
          val:ev.amount,color:target.side==='left'?'#ff9c91':'#fff5ba'});
      }
    }
    if(fast)return;
    if(stats.blades>blades)notice('输出被截断 · 追加 '+stats.blades+' 刀',1.6);
    else if(round===6&&stats.started>started)notice('随从全部击倒 · 截稿机未能追加裁切',1.6);
    if(stats.turned>turned)notice('复读加速 · 每 3 次命中触发回击',1.6);
    else if(stats.mirrors>mirrors&&b.time>=until)notice('回声机 · 第 '+stats.mirrors+' 次回击',.8);
    if(stats.breaks>breaks)notice('计量管击破 · 本次结算已取消',1.6);
    if(stats.shots>shots)notice('计费主机 · 结算冲击',1.6);
  }
  function draw(){
    const {b,boss,hero:player,stats}=fight,t=b.time;
    ctx.setTransform(2,0,0,2,0,0);ctx.imageSmoothingEnabled=false;
    ctx.drawImage(back,0,0);
    ctx.imageSmoothingEnabled=true;
    const units=b.units.filter(u=>u.alive).sort((a,b)=>coords(a)[1]-coords(b)[1]);
    for (const u of units)unit(u,t);
    effects=effects.filter(f=>t-f.start<.38);
    for(const f of effects){
      const [x,y,w]=f.target,py=y-(w?w*.58:66),age=(t-f.start)/.38;
      if(f.source&&age<.37){
        const [sx,sy,sw]=f.source;
        ctx.strokeStyle=f.color+'80';ctx.lineWidth=1.5;ctx.beginPath();
        ctx.moveTo(sx,sy-(sw?sw*.5:65));ctx.lineTo(x,py);ctx.stroke();
      }
      ctx.globalAlpha=1-age*.84;
      label('−'+Math.round(f.val),x,py-27*age,f.color,12);
      ctx.globalAlpha=1;
    }
    emitSignals(t);
    showPayout();
    $('clock').textContent=t.toFixed(1)+' s';
    let status='主修'+D.ARCHS[player.mainArch].name+' · '+Object.keys(player.loadout.cards).length+' 种技能 · 点选敌人查看机制';
    if(t>0)status='生命 '+Math.ceil(player.hp)+' / '+player.maxHp+'　已击倒 '+fight.foes.filter(u=>!u.alive).length+' / '+fight.foes.length;
    if(boss?.alive&&t>0&&round===6&&t<12) status='还剩 '+(12-t).toFixed(1)+' 秒裁切 · 存活随从 '+fight.foes.slice(1).filter(u=>u.alive).length+' 名';
    if(boss?.alive&&t>0&&round===9)status='复读计数 '+boss.hitsTaken% (stats.turned?3:4)+' / '+(stats.turned?3:4)+' · 已反击 '+stats.mirrors+' 次';
    if(until>t)status=news;
    if(fight.due&&boss.alive)status='第 '+stats.started+' 次计费 · 盾 '+Math.ceil(boss.shield)+' · '+(t>=fight.due?'冻结延迟':(fight.due-t).toFixed(1)+' 秒后结算');
    if(b.finished){
      if($('report').hidden)report();
      const o=fight.outcome();
      status=(o.win?'通关':'未通关')+' · '+(o.timeout?'超时 · ':'')+o.t.toFixed(1)+' 秒 · '+
        (pack?'击倒 '+o.kills+' / '+fight.foes.length:round===6?'额外裁切 '+o.blades+' 次':round===9?'回击 '+o.mirrors+' 次':'破盾 '+o.breaks+' 次，冲击 '+o.shots+' 次');
    }
    if($('status').textContent!==status)$('status').textContent=status;
  }
  function tick(now){
    if(!playing)return;
    carry+=Math.min(.1,(now-(last||now))/1000)*speed;last=now;
    while(!fight.b.finished && carry>=E.STEP_DT){
      update();carry-=E.STEP_DT;
    }
    draw();
    if(fight.b.finished){playing=false;refreshButtons()}
    else handle=requestAnimationFrame(tick);
  }
  let handle=0;
  for(const h of D.HEROES)$('hero').add(new Option(h.name,h.id));
  $('hero').value=hero;
  $('hero').onchange=()=>{hero=$('hero').value;start()};
  $('guest').onchange=()=>{
    if(example){hero=savedHero;$('hero').value=hero;example=false}
    guest=$('guest').value;selected=guest||bossId[round];start();
  };
  $('miss').onclick=()=>{
    if(example){hero=savedHero;guest=savedGuest;example=false}
    else{savedHero=hero;savedGuest=guest;guest='';example=true;hero=window.TRIAL_CASES[round].hero}
    $('hero').value=hero;
    $('guest').value=guest;selected=bossId[round];
    start();
    if(example)$('skip').click();
  };
  tabs.forEach(btn=>btn.onclick=()=>{
    const r=+btn.dataset.round;
    change(r,r===3,r===3?'m429':bossId[r]);
  });
  $('pack').onclick=()=>{if(!pack)change(round,true,round===6?'context':'m429')};
  $('bosses').onclick=()=>{if(round!==3&&pack)change(round,false,bossId[round])};
  function switchArt(useOld){legacy=useOld;refreshButtons();draw()}
  $('swap').onclick=()=>switchArt(true);
  $('fresh').onclick=()=>switchArt(false);
  $('play').onclick=()=>{
    if(fight.b.finished)start();
    cancelAnimationFrame(handle);last=0;playing=!playing;refreshButtons();
    if(playing)handle=requestAnimationFrame(tick);
  };
  $('speed').onclick=()=>{speed=speed===4?1:speed*2;refreshButtons()};
  $('reset').onclick=start;
  $('skip').onclick=()=>{
    playing=false;
    while(!fight.b.finished)update(true);
    effects=[];flares=[];action=null;draw();refreshButtons();
  };
  $('arena').onclick=ev=>{
    const box=ev.currentTarget.getBoundingClientRect();
    const x=(ev.clientX-box.left)*430/box.width,y=(ev.clientY-box.top)*340/box.height;
    for(const u of fight.foes.slice().reverse()){
      const [a,b,w]=coords(u);
      if(u.alive&&Math.abs(x-a)<w/2&&y>b-w-25&&y<=b+3){select(u.mobId);draw();break}
    }
  };
  Object.keys(list).forEach((id,i)=>{
    const btn=document.createElement('button');btn.dataset.mob=id;btn.title=list[id][5];btn.setAttribute('aria-label',list[id][5]);
    art.mount(btn,id,110);
    const caption=document.createElement('span');caption.textContent=short[i];btn.append(caption);
    btn.onclick=()=>{
      if(fight.foes.some(u=>u.mobId===id)){select(id);draw();return}
      const bossRound=Object.keys(bossId).find(key=>bossId[key]===id);
      change(bossRound?+bossRound:list[id][0],!bossRound,id);
    };
    $('roster').append(btn);
    art.load(id).addEventListener('load',()=>{if(fight)draw()},{once:true});
  });
  start();
})();
