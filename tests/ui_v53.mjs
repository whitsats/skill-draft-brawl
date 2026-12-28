// node tests/ui_v53.mjs。只访问本地入口，用独立浏览器目录测试存档和点击流程。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

const folder=fileURLToPath(new URL('../',import.meta.url));
const chrome=[process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(f=>f && fs.existsSync(f));
assert.ok(chrome,'请用 CHROME_PATH 指定 Chrome、Chromium 或 Edge 可执行文件');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'lantern-v53-'));
const proc=spawn(chrome,[
  '--headless=new','--disable-background-networking','--disable-extensions','--disable-sync',
  '--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'
],{windowsHide:true,stdio:'ignore'});
const stopped=new Promise(resolve=>proc.once('exit',resolve));
let ws, cdp;
async function until(fn, msg){
  for(let i=0;i<150;i++){
    if(await fn())return;
    await delay(65);
  }
  throw Error(msg);
}
try {
  const active=path.join(profile,'DevToolsActivePort');
  await until(()=>fs.existsSync(active),'浏览器未就绪');
  const port=fs.readFileSync(active,'utf8').split(/\r?\n/)[0];
  const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad});
  let seq=0;
  const errors=[], tasks=new Map();
  ws.onmessage=e=>{
    const r=JSON.parse(e.data);
    if(tasks.has(r.id)){
      tasks.get(r.id)(r); tasks.delete(r.id);
    }
    if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description);
    if(r.method==='Log.entryAdded'&&r.params.entry.level==='error')errors.push(r.params.entry);
  };
  cdp=(method,params={})=>new Promise((ok,bad)=>{
    const id=++seq;
    tasks.set(id,r=>r.error?bad(r.error):ok(r.result));
    ws.send(JSON.stringify({method,params,id}));
  });
  const js=async expression=>{
    const res=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);
    return res.result.value;
  };
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable');
  const vp=(width,height)=>cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<720});
  const go=async page=>{
    const url=pathToFileURL(path.join(folder,page)).href;
    await cdp('Page.navigate',{url});
    await delay(160);
    await until(()=>js('location.href==='+JSON.stringify(url)+' && document.readyState==="complete"'),page);
  };
  const click=selector=>js('(()=>{const x=document.querySelector('+JSON.stringify(selector)+');if(!x||x.disabled||!x.getClientRects().length)throw Error("Unavailable: "+'+JSON.stringify(selector)+');x.click()})()');
  const tap=async selector=>{
    const point=await js(`(()=>{
      const b=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:b.left+b.width/2,y:b.top+b.height/2};
    })()`);
    for(const type of ['mousePressed','mouseReleased']){
      await cdp('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    }
  };
  const act=id=>click('[data-action="'+id+'"]');
  const op=id=>click('[data-op="'+id+'"]');
  const change=(selector,index)=>js('(()=>{const x=document.querySelector('+JSON.stringify(selector)+');x.selectedIndex='+index+';x.dispatchEvent(new Event("change",{bubbles:true}))})()');
  const screen=()=>js('document.querySelector("#screen").dataset.phase');
  const waitFor=async value=>until(async()=>await screen()===value,'未到达 '+value);
  const layout=async id=>{
    await delay(225);
    const overflow=await js('Array.from(document.querySelectorAll("#screen,.screen-pad,.shop-body,.manualBody53,.home53,.draft-grid,.draft-result,.tab-body")).filter(e=>e.clientWidth&&e.scrollWidth-e.clientWidth>2).map(e=>[e.className,e.scrollWidth-e.clientWidth])');
    assert.deepEqual(overflow,[],id+': '+JSON.stringify(overflow));
    assert.ok(await js('document.documentElement.scrollWidth<=innerWidth && !document.body.innerText.includes("undefined")'),id);
    assert.ok(await js('Math.abs(document.querySelector(".tb-audio").offsetTop-document.querySelector(".tb-rules-btn").offsetTop)<5'),id+' 声音按钮换行');
    assert.ok(await js('Array.from(document.querySelectorAll(".final-actions,.next-btn-wrap,.shop-cta")).every(el=>!el.getClientRects().length||el.getBoundingClientRect().bottom<=innerHeight+1)'),id+' 底部操作超出视口');
    if(process.env.UI_SHOTS){
      const shot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      fs.mkdirSync(process.env.UI_SHOTS,{recursive:true});
      fs.writeFileSync(path.resolve(process.env.UI_SHOTS,id+'.png'),Buffer.from(shot.data,'base64'));
    }
  };
  const reload=async()=>{
    await cdp('Page.reload');
    await delay(270);
    await waitFor('menu');
    await act('continue-run');
  };

  await vp(320,568);
  await go('index.html');
  assert.ok(await js('document.querySelector("#opening").open'));
  await layout('opening320');
  if(await js('document.querySelector("#opening video").paused'))await tap('#opening-play');
  const playingFilm=()=>js('!document.querySelector("#opening video").paused && document.querySelector("#opening video").currentTime>.1');
  await until(playingFilm,'开场未播放');
  assert.deepEqual(await js('((v)=>[v.videoWidth,v.videoHeight,v.duration,v.muted])(document.querySelector("#opening video"))'),[1280,720,88,false]);
  await tap('#opening-play');
  assert.ok(await js('document.querySelector("#opening video").paused'));
  await tap('#opening-skip');
  const filmClosed=()=>js('!document.querySelector("#opening").open && !document.querySelector("#opening video").hasAttribute("src")');
  assert.ok(await filmClosed());
  await waitFor('menu');
  await go('index.html');
  assert.ok(await filmClosed(),'已跳过开场，刷新应直接选角且不下载视频');
  await layout('home320');
  // 用真实点击解除自动播放限制，验证 file:// 下的 MP3 和 Web Audio 采样都能播放。
  await js(`(()=>{
    window.musicPlayers=new Set();
    window.sampleCount=0;
    const play=HTMLMediaElement.prototype.play, start=AudioBufferSourceNode.prototype.start;
    HTMLMediaElement.prototype.play=function(){if(this instanceof HTMLAudioElement)musicPlayers.add(this);return play.call(this)};
    AudioBufferSourceNode.prototype.start=function(...args){sampleCount++;return start.apply(this,args)};
  })()`);
  await tap('[data-action="sound-settings"]');
  await until(()=>js('[...musicPlayers].some(p=>!p.paused && p.currentTime>.15 && p.volume>0)'),'首次点击没有音乐');
  await layout('sound320');
  assert.equal(await js('document.querySelector("#music-track").options.length'),9);
  assert.deepEqual(await js('[SFX.volume("musicVolume"),SFX.volume("sfxVolume")]'),[47,98]);
  // 在本地文件模式直接读取两首的实际音量，检查重叠段没有突然变轻或变响。
  await until(()=>js('[...musicPlayers][0].volume===.47'),'选角曲未完成淡入');
  await change('#music-track',2);
  await until(()=>js('[...musicPlayers].filter(p=>p.volume>.05).length===2'),'未听到换曲过渡');
  assert.ok(await js('Math.abs(Math.hypot(...[...musicPlayers].map(p=>p.volume))-.47)<.001'));
  for(let i=1;i<=8;i++)await change('#music-track',i);
  await until(()=>js('musicPlayers.size===8 && [...musicPlayers].every(p=>p.loop && p.duration>40 && !p.error)'),'曲目未正确加载');
  await until(()=>js('[...musicPlayers].filter(p=>!p.paused).length===1'),'快速切歌后仍有叠播');
  assert.ok(await js('[...musicPlayers].some(p=>!p.paused && new URL(p.src).pathname.endsWith("/afterglow.mp3"))'));
  await js('SFX.play("draw")');
  assert.ok(await js('sampleCount>0'),'未播放抽卡拟音');
  const levels=(music,fx)=>js(`(()=>{
    for(const [id,v] of [['music',${music}],['sfx',${fx}]]){
      const range=document.querySelector('#'+id+'-volume');
      range.value=v;
      for(const type of ['input','change'])range.dispatchEvent(new Event(type,{bubbles:true}));
    }
    const saved=JSON.parse(localStorage.xjdl_meta_v1);
    return [saved.musicVolume,saved.sfxVolume,saved.musicTrack];
  })()`);
  assert.deepEqual(await levels(0,65),[0,65,'afterglow']);
  assert.ok(await js('!SFX.muted() && [...musicPlayers].every(p=>p.paused)'));
  assert.deepEqual(await levels(35,0),[35,0,'afterglow']);
  const count=await js('sampleCount');
  await js('SFX.play("draw")');
  assert.equal(await js('sampleCount'),count);
  await levels(38,80);
  await click('#sound-mute');
  assert.ok(await js('[...musicPlayers].every(p=>p.paused) && JSON.parse(localStorage.xjdl_meta_v1).muted'));
  await click('#sound-mute');
  await change('#music-track',0);
  await click('#sound-settings .primary');
  console.log('PASS · 首次解锁、八首配乐、切歌、拟音和静音');
  await until(()=>js('[...musicPlayers].some(p=>!p.paused && p.volume>0)'),'未恢复选角配乐');
  await tap('[data-action="play-opening"]');
  await until(playingFilm,'重播开场失败');
  assert.ok(await js('[...musicPlayers].every(p=>p.paused)'),'开场与背景音乐叠播');
  await tap('#opening-sound');
  assert.ok(await js('SFX.muted() && document.querySelector("#opening video").muted'));
  await tap('#opening-sound');
  await js('document.querySelector("#opening video").currentTime=87.65');
  await until(filmClosed,'片尾未自动回到选角');
  await until(()=>js('[...musicPlayers].filter(p=>!p.paused && p.volume>0).length===1'),'片尾未恢复选角配乐');
  console.log('PASS · 开场播放、暂停、跳过、跳过后刷新、重播、声音互斥与片尾回到选角');
  await act('open-rules');
  for(const id of ['skills','build','trials']){
    await click('[data-op=tab][data-id="'+id+'"]');
    await layout('guide-'+id);
  }
  await op('close');
  await js('ENGINE.randSeed=()=>20261225;true');
  await act('start-run');
  await layout('draft320');
  await act('draft-pick');
  await waitFor('draftDone');
  await change('#start-second',4);
  const second=await js('GAME.run.players[0].secondArch');
  assert.equal(second,await js('document.getElementById("start-second").value'));
  await layout('second320');
  await act('finish-draft');
  assert.equal(await js('SFX.scene'),'market');
  await act('draw');
  const pending=await js('JSON.stringify(GAME.run)');
  await act('open-rules');
  await op('home');
  await waitFor('menu');
  await click('[href="practice.html"]');
  await until(()=>js('!!document.querySelector("#picks button")'),'演练');
  for(const [lesson,answers] of [[0,[0,1]],[1,[2]],[2,[1]]]){
    await js('document.querySelectorAll(".tab")['+lesson+'].click()');
    for(const a of answers){await click('[data-pick="'+a+'"]');await click('#action')}
  }
  assert.ok(await js('states.every(s=>s.done)'));
  await go('index.html');assert.ok(await filmClosed());await act('continue-run');
  assert.equal(await js('JSON.stringify(GAME.run)'),pending);
  await layout('offer320');
  await act('pick-offer');await delay(280);
  for(const id of ['stock','flow','cards']){
    await click('[data-action=shop-tab][data-tab='+id+']');
    await layout('shop-'+id);
  }
  await act('open-card');await act('close-modal');
  await vp(390,844);
  await act('enter-pairing');await act('start-pvp');
  assert.equal(await js('SFX.scene'),'arena');
  await act('sound-settings');
  assert.ok(await js('BATTLE_VIEW.active.paused'));
  await click('#sound-settings .primary');
  await until(()=>js('!BATTLE_VIEW.active.paused'),'关闭声音设置后未恢复战斗');
  await act('battle-pause');
  const pausedAt=await js('BATTLE_VIEW.active.vt');
  await act('open-rules');await op('close');
  await act('sound-settings');await click('#sound-settings .primary');
  await click('[data-speed="2"]');await delay(150);
  assert.equal(await js('BATTLE_VIEW.active.vt'),pausedAt);
  assert.equal(await js('document.querySelector(".pause-btn").ariaLabel'),'继续战斗');
  await act('battle-pause');
  await until(()=>js('BATTLE_VIEW.active.vt>'+pausedAt),'手动暂停后未恢复');
  await click('[data-speed="1"]');
  await act('battle-skip');await waitFor('summary');
  await act('advance-round');await waitFor('shop');
  await layout('round2');
  console.log('PASS · 选角、攻略、副修、演练、跨页续局、候选、夜市和擂台');

  for(const round of [3,6,9,12]){
    await vp(round<9?360:390,round<9?640:844);
    await js('(()=>{const r=GAME.run;r.round='+(round-1)+';r.phase="summary";r.players[0].cards={b1:3,s1:3,b2:2,s2:2};return GAME.advanceRound()})()');
    await reload();await waitFor('pve');
    assert.equal(await js('SFX.scene'),'trials');
    await click('.ladder53');
    await until(()=>js('BATTLE_VIEW.active.paused'),'手册未暂停');
    const duration=await js('BATTLE_VIEW.active.battle.time');
    await delay(100);
    assert.equal(await js('BATTLE_VIEW.active.battle.time'),duration);
    await op('close');
    await until(()=>js('!BATTLE_VIEW.active.paused && BATTLE_VIEW.active.battle.time>0'),'战斗未恢复');
    await act('toggle-sound');
    await layout('trial'+round);
    assert.equal(await js('document.querySelectorAll(".ladder53 .hit").length'),1);
    const result=await js('ENGINE.simulateBattle(GAME.getPveBattle()).trial');
    await click('[data-speed="4"]');await act('battle-skip');
    await waitFor(result.clear?'treasure':'shop');
    assert.deepEqual(await js('GAME.run.lastPve.score'),result);
    await layout('drops'+round);
    await click('.reward53');
    assert.equal(await js('document.querySelectorAll(".receipt53 .line53").length'),3);
    await layout('receipt'+round);
    await op('close');
    if(result.clear){await act('pick-treasure');await waitFor('shop')}
    await layout('after'+round);
  }
  console.log('PASS · 四轮试炼暂停、恢复、静音、跳过、余血档位、详情与到账');
  // 固定中盘状态，确保每个有消耗的操作都测试确认与取消，不依赖某局的发牌。
  await vp(1280,900);
  await js('(()=>{const r=GAME.run,p=r.players[0];p.gold=45;p.cards={};for(const a of r.opened){for(const c of GAME.activeCards(a).slice(0,4))p.cards[c.id]=1}GAME.saveRun()})()');
  await reload();await waitFor('shop');
  await click('[data-action=shop-tab][data-tab=flow]');
  const prev=await js('GAME.run.players[0].mainArch');
  await act('switch-main');await op('cancel');await op('close');
  assert.equal(await js('GAME.run.players[0].mainArch'),prev);
  await act('switch-main');await op('apply');
  assert.ok(await js('GAME.run.players[0].mainSwitched'));
  await click('.shopTools53 [data-tab=build]');
  await change('[data-field=compare]',2);
  await click('[data-type=second]');await op('apply');
  assert.ok(await js('GAME.run.players[0].secondSwitched'));
  await click('.shopTools53 [data-tab=build]');
  await click('[data-type=wish]:enabled');await op('cancel');
  assert.ok(!await js('GAME.run.players[0].wished'));
  await click('[data-type=wish]:enabled');await op('apply');
  assert.equal(await js('GAME.run.players[0].gold'),39);
  await layout('desktop');
  await vp(360,640);
  await act('enter-pairing');await act('start-pvp');
  await act('battle-skip');await waitFor('summary');
  assert.ok(await js('!!document.querySelector(".combo53")'));
  await layout('combo-result');
  assert.ok(await js(`(()=>{
    const pair=GAME.playerPair(), ids=[0,GAME.opponentOf(pair).id];
    const rows=[...document.querySelectorAll('.side54')];
    return rows.length===2 && rows.every((el,i)=>{
      const stats=GAME.battleStatsFor(pair,ids[i]), text=el.querySelector('.side-head54').innerText;
      const pct=[...el.querySelectorAll('.dmg-lg b')].reduce((n,b)=>n+(parseInt(b.innerText)||0),0);
      return text.includes('伤害 '+stats.damage) && text.includes('治疗 '+stats.healing)
        && text.includes(stats.firstUltAt==null?'未开大':stats.firstUltAt.toFixed(1)+'s')
        && pct===(stats.damage?100:0);
    });
  })()`));
  await click('.combo53');await op('close');
  console.log('PASS · 转主修、改副修、许愿二次确认、战报合招');
  await js('(()=>{GAME.run.round=15;GAME.saveRun()})()');
  await act('advance-round');
  await vp(320,568);
  await click('[data-action=shop-tab][data-tab=stock]');
  assert.ok(await js('document.querySelector("[data-action=lock-shop]")===null'));
  const savedPool=await js('JSON.stringify(GAME.run.pool)');
  await js('for(const id of Object.keys(GAME.run.pool))GAME.run.pool[id]=0;true');
  await click('[data-action=shop-tab][data-tab=draw]');
  assert.equal(await js('document.querySelector("[data-action=draw]:disabled").textContent'),'决赛牌池已空');
  await layout('empty-final');
  await click('.stock-link54');
  assert.ok(await js('!!document.querySelector(".stock-panel")'));
  await js('GAME.run.pool='+savedPool+';true');
  await act('enter-pairing');
  await click('[data-action=pair-tab][data-tab=rank]');
  await js('GAME.run.players[0].treasures=["t28"];GAME.opponentOf(GAME.playerPair()).treasures=[];true');
  await click('[data-action=pair-tab][data-tab=vs]');
  assert.deepEqual(await js('Array.from(document.querySelectorAll(".vs-damage"),x=>x.textContent)'),['落败 −9 生命','落败 −10 生命']);
  await layout('loss-preview');
  await act('start-pvp');
  assert.equal(await js('SFX.scene'),'finale');
  await act('battle-skip');await waitFor('summary');
  await layout('summary320');
  console.log('PASS · 双方伤害、首个大招、合招入口、决赛空池、摊位跳转与差异败扣');
  await vp(360,640);
  await act('go-result');
  await waitFor('result');
  assert.equal(await js('SFX.scene'),'afterglow');
  assert.equal(await js('GAME.run.tournamentEndRound'),16);
  await layout('end');
  for (const r of [3,6,9,12]) {
    const target='.trialRow53[data-round="'+r+'"]';
    const info=await js('GAME.run.trialLog['+r+']');
    const caption=await js('document.querySelector('+JSON.stringify(target)+').innerText');
    assert.ok(caption.includes((info.gold+info.drops.gold)+' 金 · '+info.drops.cards.length+' 张技能'));
    await click(target);
    assert.ok(await js('document.querySelector(".receipt53").innerText.startsWith("第 '+r+' 轮 · 怪物余血")'));
    await op('close');
  }
  await act('change-hero');await waitFor('menu');
  assert.ok(await js('!GAME.run'));
  assert.deepEqual(errors,[]);
  console.log('PASS · 第 16 轮结算、奖励复盘、换选手，浏览器未报告错误');

  // 固定开局种子后只通过按钮推进，无改轮、补血、送牌或强制胜利。
  await vp(500,800);
  await go('index.html');
  await js('ENGINE.randSeed=()=>3;true');
  await act('start-run');
  await act('draft-pick');await waitFor('draftDone');
  await act('finish-draft');
  const rounds=[],trials=[];
  let picks=0,restocks=0;
  for(let i=1;i<=16;i++){
    assert.equal(await js('GAME.run.round'),i);
    rounds.push(i);
    if(await screen()==='pve'){
      trials.push(i);
      await act('battle-skip');
      await until(async()=>['treasure','shop'].includes(await screen()),'试炼未结束');
      if(await screen()==='treasure')await act('pick-treasure');
    }
    await waitFor('shop');
    if(i===4)assert.equal(await js('SFX.scene'),'river');
    if(await js('GAME.run.restock.count>0')){
      assert.ok(await js('document.querySelector(".pool-line").innerText.includes("本轮回流 "+GAME.run.restock.count+" 份")'));
      if(!restocks++)await layout('restock');
    }
    while(await js('GAME.canDraw().ok')){
      await act('draw');
      await act('pick-offer');
      await until(()=>js('GAME.run.drawOffer===null'),'翻牌未完成');
      picks++;
    }
    if(i>=6 && i<=8){
      await vp(360,640);
      await click('[data-action=shop-tab][data-tab=flow]');
      await layout('flow'+i);
      if(i===7){
        const sub=await js('GAME.run.players[0].secondArch');
        await click('[data-action=open-flow][data-arch="'+sub+'"]');
        assert.ok(await js('document.querySelector(".peers53").innerText.split("副修")[1].includes("你")'));
        await act('close-modal');await delay(180);
      }
      // v52 在这个视口下流派列表会挡住进场按钮。通过坐标和实际触摸确认命中。
      const before=await js('JSON.stringify(GAME.run.players[0])');
      const hit=await js(`(()=>{
        const btn=document.querySelector('[data-action="enter-pairing"]');
        const {left:l,top:t,right:r,bottom:b}=btn.getBoundingClientRect();
        const x=(l+r)/2,y=(t+b)/2;
        const probes=[[x,y],[l+7,t+7],[l+7,b-7],[r-7,t+7],[r-7,b-7]];
        if(${i}===7)probes.push([180,609]);
        const blocked=[];
        for(const offset of [0,1e4]){
          document.querySelector('.shop-body').scrollTop=offset;
          probes.forEach(([px,py])=>{
            const top=document.elementFromPoint(px,py);
            if(!btn.contains(top))blocked.push([px,py,top?.className]);
          });
        }
        return {blocked,x,y};
      })()`);
      assert.deepEqual(hit.blocked,[]);
      await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
      await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:hit.x,y:hit.y}]});
      await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await waitFor('pairing');
      assert.equal(await js('JSON.stringify(GAME.run.players[0])'),before);
      if(i===8)await vp(500,800);
    }else await act('enter-pairing');
    if(await js('GAME.run.bye===0'))await act('resolve-bye');
    else {
      await act('start-pvp');
      if(i===3)assert.equal(await js('SFX.scene'),'duel');
      await act('battle-skip');
    }
    await waitFor('summary');
    if(i===13){
      // 这局败给原阵容，换一张卡可以翻盘。两场回放都不能影响正式存档。
      const official=await js('JSON.stringify(GAME.run)');
      await vp(390,844);
      assert.match(await js('document.querySelector(".timeout-rule").textContent'),/45 秒超时/);
      await layout('timeout');
      await click('[data-action=summary-tab][data-tab=spar]');
      const index=await js('Array.from(document.querySelector("#swap-out").options).findIndex(o=>o.value==="z1")');
      assert.ok(index>=0);
      await change('#swap-out',index);
      await click('[data-action=spar-pick][data-id=a2]');
      assert.match(await js('document.querySelector(".spar-head").textContent'),/翻盘成功/);
      assert.match(await js('document.querySelector(".spar-compare").textContent'),/超时分.*我的合招/);
      await layout('spar');
      await vp(320,568);await layout('spar320');
      for (const kind of ['swap','original']){
        await click('[data-action=watch-spar][data-kind='+kind+']');
        await act('battle-pause');
        assert.equal(await js('BATTLE_VIEW.active.paused'),true);
        await click('[data-action=battle-speed][data-speed="4"]');
        await act('battle-skip');
        assert.ok(await js('!!document.querySelector(".spar-tab.active") && !BATTLE_VIEW.active'));
        assert.equal(await js('JSON.stringify(GAME.run)===localStorage.getItem("xjdl_run_v1")'),true);
        assert.equal(await js('JSON.stringify(GAME.run)'),official);
      }
      await vp(500,800);
    }
    if(i<16)await act('advance-round');
    else await act('go-result');
  }
  await waitFor('result');
  assert.ok(restocks>0);
  assert.deepEqual(trials,[3,6,9,12]);
  assert.deepEqual(await js('[GAME.run.tournamentEndRound,GAME.run.championId,Object.keys(GAME.run.trialLog).length]'),[16,0,4]);
  await layout('full16');
  await vp(320,568);await layout('end320');
  await click('[data-action=result-tab][data-tab=build]');await layout('end-build');
  await click('[data-action=result-tab][data-tab=rank]');await layout('end-rank');
  assert.deepEqual(errors,[]);
  console.log('PASS · 新开局连续 '+rounds.length+' 轮，'+picks+' 次选牌，4 份试炼记录，决赛结算');

  // 仅在上述对局结束后替换浏览器内的展示数据。保持最后一场赛果不变，单独核对最终名次。
  const heroes=await js('DATA.HEROES.map(h=>h.id)');
  const poses=['first','second','third','fourth','loss'];
  const titles=['冠军','亚军','季军','殿军','未进前四'];
  const checkArt=async(selector,id,pose)=>{
    const [src,w,h]=await js('(async()=>{const x=document.querySelector("'+selector+'");await x.decode();return [x.getAttribute("src"),x.naturalWidth,x.naturalHeight]})()');
    assert.equal(src,'assets/key-art/'+id+'-'+pose+'.webp');
    assert.ok(w>=600&&h>=720,src);
  };
  for(const id of heroes){
    const quotes=new Set();
    if(id==='chatgpt')await vp(390,844);else await vp(320,568);
    for(let rank=1;rank<=8;rank++){
      const i=Math.min(rank-1,4);
      await click('[data-action=result-tab][data-tab=rank]');
      await js('Object.assign(GAME.run.players[0],{heroId:"'+id+'",rank:'+rank+'});GAME.run.championId='+(rank===1?0:1));
      await click('[data-action=result-tab][data-tab=overview]');
      await checkArt('.final-art img',id,poses[i]);
      assert.deepEqual(await js('[document.querySelector(".final-title").textContent,document.querySelector(".final-rank").firstChild.data,document.querySelector(".final-rank-label").textContent.split(" · ")[1]]'),[titles[i],String(rank),rank<=4?'胜利':'惜败']);
      assert.ok(await js('document.querySelector(".final-quote").getBoundingClientRect().bottom <= document.querySelector(".final-hero").getBoundingClientRect().bottom'));
      quotes.add(await js('document.querySelector(".final-quote").textContent'));
      if(id==='chatgpt'&&rank<=5)await layout('art-'+poses[i]);
    }
    assert.equal(quotes.size,5,id+' 的四种胜利与失利台词应互不相同');
  }
  await act('change-hero');await waitFor('menu');
  await vp(390,844);
  for(const id of heroes){
    if(await js('document.querySelector(".pick53[aria-pressed=true]").dataset.hero')!==id)
      await click('[data-action=select-hero][data-hero='+id+']');
    await checkArt('.spot53 img',id,'ready');
    assert.deepEqual(await js('Array.from(document.querySelectorAll(".pick53 img"),x=>x.getAttribute("src").split("?")[0])'),heroes.map(h=>'assets/avatars/'+h+'.webp'));
    if(process.env.UI_SHOTS){await delay(200);await layout('ready-'+id)}
  }
  await vp(1280,900);await layout('home-desktop');
  assert.deepEqual(errors,[]);
  console.log('PASS · 八人选角、原像素头像、64 种名次与台词、48 张立绘解码');
  // 只修改隔离浏览器的内存存档，构造 7/8、摊位占最后一份、回流重名的组合。
  await vp(390,844);
  await js(`(()=>{
    ENGINE.randSeed=()=>20261225;
    const r=GAME.newRun('chatgpt'),p=r.players[0];
    GAME.draftPick(r.opened[0]);GAME.finishDraft();
    r.round=10;r.notice=null;p.gold=16;
    const all=GAME.activeCards(p.mainArch),ur=GAME.finaleOf(p.mainArch);
    for(const c of all.slice(0,7))p.cards[c.id]=1;
    for(const c of all.slice(0,4))p.cards[c.id]=3;
    for(const c of GAME.activeCards(p.secondArch).slice(0,3))p.cards[c.id]=1;
    const ids=Object.keys(r.pool);
    r.shop.items=[ur.id,...ids.filter(id=>DATA.CARD_BY_ID[id].grade==='R'&&!p.cards[id]).slice(0,2)].map(id=>({id,sold:false}));
    for(const id of ids)r.pool[id]=DATA.CONFIG.poolCopies[DATA.CARD_BY_ID[id].rarity]-(p.cards[id]||0)-Number(r.shop.items.some(i=>i.id===id));
    r.pool[ur.id]=0;
    const ssr=ids.filter(id=>DATA.CARD_BY_ID[id].grade==='SSR');
    r.restock={round:10,count:10,highIds:[ssr[0],ssr[0],ssr[1]]};
    GAME.saveRun();
  })()`);
  await reload();await waitFor('shop');
  assert.match(await js('document.querySelector(".missing58").innerText'),/7\/8.+UR[\s\S]+摊位 4 金/);
  assert.match(await js('document.querySelector(".restock58").innerText'),/SSR.+×2/);
  await layout('lamp-market');
  await click('.lamp-entry58');
  await layout('lamp-options');
  await op('stall');
  assert.ok(await js('!!document.querySelector(".stock-item.found58 .stock-buy")'));
  await layout('lamp-stall');
  await click('[data-action=shop-tab][data-tab=draw]');
  const beforeLamp=await js('JSON.stringify(GAME.run)');
  await click('.lamp-entry58');
  await click('[data-type=fate]');
  await op('cancel');await op('close');
  assert.equal(await js('JSON.stringify(GAME.run)'),beforeLamp);
  await click('.lamp-entry58');await click('[data-type=fate]');await op('apply');
  await delay(950);
  assert.ok(await js('GAME.fatePending() && GAME.run.players[0].gold===10 && document.querySelectorAll(".fate58 .offer-card").length===3'));
  await layout('lamp-choice');
  const choose=i=>click('.fate58 .offer-card:nth-child('+i+')');
  await choose(1);
  const midway=await js('JSON.stringify(GAME.run)');
  await reload();await waitFor('shop');
  assert.equal(await js('JSON.stringify(GAME.run)'),midway);
  assert.ok(await js('document.querySelector("[data-action=claim-fate]").disabled && document.querySelectorAll(".fate58 [aria-pressed=true]").length===1'));
  await choose(2);await choose(1);await choose(3);
  await layout('lamp-picked');
  await vp(320,568);await layout('lamp-small');
  await vp(1280,900);await layout('lamp-desktop');
  await act('claim-fate');
  assert.ok(await js('!GAME.run.drawOffer && GAME.run.players[0].fateCards.length===2 && GAME.run.players[0].gold===10'));
  assert.ok(await js('!document.querySelector(".lamp-entry58") && !!document.querySelector("[data-action=draw]")'));
  await act('draw'); await act('pick-offer');await delay(300);
  assert.equal(await js('GAME.run.drawsUsed'),1);
  await vp(360,640);
  await js(`(()=>{
    const r=GAME.run,p=r.players[0],main=GAME.activeCards(p.mainArch);
    r.shop.items=[];r.round=12;r.drawsUsed=0;r.restock=null;
    p.gold=6;delete p.wished;delete p.fateCards;p.cards={};
    for(const [i,c] of main.slice(0,6).entries())p.cards[c.id]=i<5?3:1;
    for(const id in r.pool)r.pool[id]=0;
    r.pool[main[6].id]=1;r.pool[main[7].id]=1;GAME.saveRun();
  })()`);
  await reload();await waitFor('shop');
  assert.match(await js('document.querySelector(".lamp-entry58").textContent'),/三选二暂不可用/);
  await click('.lamp-entry58');
  assert.ok(await js('document.querySelector("[data-type=fate]").disabled'));
  await op('close');
  await js('GAME.run.pool.n4=1;GAME.saveRun()');
  await reload();await waitFor('shop');
  await click('.lamp-entry58');await click('[data-type=fate]');await op('apply');
  await delay(900);
  const mainIds=await js('GAME.activeCards(GAME.run.players[0].mainArch).slice(6).map(c=>c.id)');
  for(const id of mainIds)await click('[data-action=toggle-fate][data-id="'+id+'"]');
  assert.match(await js('document.querySelector(".fate-preview58").innerText'),/满阶/);
  assert.doesNotMatch(await js('document.querySelector(".fate58").innerText'),/主修第 7 种/);
  await layout('lamp-awaken');
  await act('claim-fate');
  assert.ok(await js('ENGINE.overflowFor(GAME.run.players[0],GAME.run.players[0].mainArch).maxed && GAME.run.pool.n4===1'));
  assert.deepEqual(errors,[]);
  console.log('PASS · 7/8 缺牌、摊位跳转、星灯取消、三选二、勾选续档和普通抽取');
  // 另开局，检查连抽开关、刷新续牌与两轮开场指令。
  await vp(390,844);
  await js('GAME.clearRun();GAME.meta.lastHero="chatgpt";GAME.saveMeta()');
  await go('index.html');
  await js('ENGINE.randSeed=()=>20261225;true');
  await act('start-run');await act('draft-pick');await waitFor('draftDone');
  await act('finish-draft');await waitFor('shop');
  await layout('market');
  assert.match(await js('document.querySelector(".draw-spend").textContent'),/利息 \+1 → \+0/);
  await act('draw');await act('chain-draw');await delay(700);
  await layout('offer');
  await act('pick-offer');await delay(900);
  assert.ok(await js('GAME.run.drawsUsed===2 && GAME.run.players[0].gold===6 && !!document.querySelector(".chain-receipt")'));
  const chained=await js('JSON.stringify(GAME.run)');
  await vp(320,568);await layout('chained320');
  await reload();await waitFor('shop');
  assert.equal(await js('JSON.stringify(GAME.run)'),chained);
  assert.equal(await js('document.querySelector(".chain-draw").ariaChecked'),'false');
  await act('chain-draw');
  for(let j=0;j<2;j++){await act('pick-offer');await delay(400)}
  assert.match(await js('document.querySelector(".chain-draw.stopped").textContent'),/最后一抽/);
  await act('pick-offer');await delay(400);
  assert.ok(await js('GAME.run.drawsUsed===4 && !GAME.run.drawOffer && GAME.run.players[0].gold===2'));
  for(const round of [9,12]){
    await vp(390,844);
    await js('GAME.run.round='+(round-1)+';GAME.saveRun();true');
    await act('enter-pairing');await act('start-pvp');await act('battle-skip');await waitFor('summary');
    await click('[data-action=order][data-focus="1"]');await layout('order'+round);
    await vp(320,568);await layout('order-small'+round);
    await reload();await waitFor('summary');
    assert.equal(await js('GAME.run.focusRound'),round);
    await act('advance-round');await waitFor('pve');
    await act('battle-pause');
    assert.match(await js('document.querySelector("#focus-timer").textContent'),/集火/);
    // 开场转身、大招慢镜和战斗计时不同步，按引擎时间检查指令到期。
    await js('BATTLE_VIEW.advance(2.5)');
    await layout('focus'+round);
    const time=await js(`(()=>{
      const view=BATTLE_VIEW,b=view.active.battle;
      for(let step=0;step<30 && !b.finished && b.time<4;step++)view.advance(.5);
      return {t:b.time,finished:b.finished};
    })()`);
    assert.ok(time.t>=4 || time.finished);
    assert.equal(await js('document.querySelector("#focus-timer").textContent'),'首领战');
    await act('battle-skip');
    assert.equal(await js('GAME.run.lastPve.score.focusSeconds'),4);
    await click('.reward53');await layout('receipt-focus'+round);await op('close');
    if(await screen()==='treasure')await act('pick-treasure');
    await waitFor('shop');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS · 连抽保护、刷新续牌、试演翻盘、回看原局、两轮首领指令与奖励记录');
}finally{
  try{if(cdp)await cdp('Browser.close')}catch{}
  ws?.close();
  if(proc.exitCode===null)proc.kill();
  await stopped;
  const full=path.resolve(profile);
  if(path.dirname(full)===path.resolve(os.tmpdir()) && path.basename(full).startsWith('lantern-v53-')){
    fs.rmSync(full,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}
