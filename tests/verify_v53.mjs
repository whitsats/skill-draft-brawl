// node tests/verify_v53.mjs，使用独立内存存档和可重复的开局种子。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const memory=new Map();
const env={console,localStorage:{
  getItem(k){return memory.get(k)??null},
  setItem(k,v){memory.set(k,v)},
  removeItem(k){memory.delete(k)}
}};
env.window=env;
vm.createContext(env);
for(const f of ['data','trials','engine','game']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+f+'.js',import.meta.url),'utf8'),env,{filename:f+'.js'});
}
const {DATA:D, GAME:G, ENGINE:E, TRIALS:T}=env;
const plain=x=>JSON.parse(JSON.stringify(x));
const sum=a=>a.reduce((s,x)=>s+x,0);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const inv=()=>sum(Object.values(G.run.pool));
const pool=id=>D.CARDS.filter(c=>c.arch===id).sort((a,b)=>a.unlock-b.unlock);
const held=(id,n,stars=1)=>Object.fromEntries(pool(id).slice(0,n).map(c=>[c.id,stars]));
const spec=(side,cards={},info={},id='deepseek')=>E.makeHeroSpec(side,{heroId:id,cards,treasures:[]},info);
let num=1;
E.randSeed=()=>Math.imul(++num,2654435761)>>>0;
G.init();
function start(hero='kimi'){
  const r=G.newRun(hero);
  assert.ok(G.draftPick(r.opened[0]).ok);
  assert.ok(!G.pickStartingSecond(r.opened[0]));
  assert.ok(G.pickStartingSecond(r.opened[1]));
  assert.equal(r.players[0].secondArch,r.opened[1]);
  assert.ok(!r.players[0].secondSwitched);
  assert.ok(G.finishDraft());
  assert.ok(!G.pickStartingSecond(r.opened[2]));
  return r;
}

assert.equal(D.CONFIG.maxRounds,16);
assert.equal(D.ARCH_IDS.length,16);
assert.equal(D.CARDS.length,164);
assert.equal(new Set(D.CARDS.map(c=>c.id)).size,164);
for(const c of D.CARDS){
  const n=c.arch==='neutral'?3:5;
  assert.ok(c.tags.length&&c.tags.every(t=>['属性','增益','减益','技能'].includes(t)),c.id);
  const fx=[],desc=[];
  for(let i=1;i<=n;i++){
    const stats=c.fx(i);
    assert.ok(Object.values(stats).every(Number.isFinite),c.id);
    fx.push(JSON.stringify(stats));desc.push(c.desc(i));
    assert.ok(!/NaN|undefined/.test(c.desc(i)),c.id);
  }
  assert.equal(new Set(fx).size,n,c.id+' 每一星都应有实际成长');
  assert.equal(new Set(desc).size,n,c.id+' 每一星都有明确预告');
  assert.deepEqual(c.fx(n+1),c.fx(n));
}
const all=new Set(), extras=new Set();
for(let i=0;i<96;i++){
  const r=G.newRun('grok');
  assert.equal(new Set(r.opened).size,8);
  assert.equal(Object.keys(r.pool).length,68);
  assert.equal(inv(),515);
  assert.deepEqual(r.trials,T.plan(E,r.seed));
  extras.add((r.trials[6].guest||'token')+'/'+r.trials[9].guest);
  for(const a of D.ARCH_IDS){
    const active=G.activeCards(a);
    if(!r.opened.includes(a)){assert.equal(active.length,0);continue}
    assert.equal(pool(a).length,10);
    assert.equal(D.FINISHERS[a].length,3);
    assert.deepEqual(plain(active.map(c=>c.unlock)),[1,1,3,4,5,6,8,10]);
    assert.deepEqual(plain(active.map(c=>c.grade)),['N','N','R','R','SR','SR','SSR','UR']);
    assert.equal(G.finaleOf(a).id,r.ultimates[a]);
    all.add(G.finaleOf(a).id);
    for(const id of D.FINISHERS[a])assert.equal(G.poolLeft(id),id===r.ultimates[a]?4:0);
  }
}
assert.equal(all.size,48);assert.equal(extras.size,8);
console.log('PASS · 164 种技能、48 个终极、96 次开局、8 种随从组合');

{
  let r=start();
  const pl=r.players[0];
  for(let round=1;round<=16;round++){
    r.round=round;
    assert.equal(sum(Object.values(D.ratesAt(round))),100);
    assert.deepEqual(G.drawOdds(),D.ratesAt(round));
    assert.ok(G.cardPool().every(c=>c.unlock<=round&&G.activeCards(c.arch).includes(c)));
  }
  const counts=Object.fromEntries(D.GRADES.map(g=>[g,0]));
  const inventory=plain(r.pool);
  for(let i=0;i<3500;i++){
    const hand=G.generateOffers(pl,4,{prefArchs:pl.archPrefs});
    assert.equal(new Set(hand).size,4);
    counts[D.CARD_BY_ID[hand[0]].grade]++;
    r.pool=plain(inventory);
  }
  for(const g of D.GRADES)assert.ok(Math.abs(counts[g]/35-D.ratesAt(16)[g])<3,g);
  for(const id of Object.keys(r.pool))if(D.CARD_BY_ID[id].grade!=='SR')r.pool[id]=0;
  assert.equal(G.drawOdds().SR,100);
  const before=inv();
  assert.ok(G.attemptDraw().ok);
  assert.equal(inv(),before-3);
  const first=r.drawOffer[0];
  assert.ok(!G.enterPairing()&&!G.switchMainArch(pl.secondArch).ok&&!G.switchSecondArch(r.opened[3]).ok);
  assert.ok(!G.canBuyShopItem(0).ok&&!G.canRefreshShop().ok&&!G.wish(pl.mainArch).ok);
  const saved=plain(r);
  r=G.loadRun();
  assert.deepEqual(plain(r),saved);
  assert.ok(G.pickOffer(first).ok);
  assert.ok(!G.pickOffer(first).ok);
  assert.equal(inv(),before-1);
  const taken=G.sellCard(first);
  assert.ok(taken.ok); assert.equal(inv(),before);
  console.log('PASS · 16 轮概率、3500 组翻牌、库存重分、候选读档与回收');
}

{
  const r=start(),pl=r.players[0], [a,b,c,d]=r.opened;
  pl.gold=36;
  r.round=4;
  assert.ok(!G.switchMainArch(c).ok);
  r.round=5;
  assert.ok(G.switchMainArch(c).ok&&!G.switchMainArch(a).ok);
  assert.equal(pl.secondArch,a);
  assert.ok(!G.switchSecondArch(d).ok);
  r.round=7;
  assert.ok(G.switchSecondArch(d).ok&&!G.switchSecondArch(b).ok);
  pl.cards={...held(c,4),...held(d,3)};
  assert.ok(G.comboOf(pl).ready);
  assert.ok(G.previewSellCard(pool(d)[0].id).loseCombo);
  assert.ok(!G.wish(c).ok);
  r.round=10;
  assert.ok(!G.wish(a).ok);
  const ur=G.finaleOf(c).id;
  const oldCount=r.pool[ur];
  r.pool[ur]=0;
  assert.ok(!G.wish(c).ok);
  r.pool[ur]=oldCount;
  assert.ok(G.wish(c).ok);
  assert.equal(pl.gold,30);assert.equal(pl.cards[ur],1);assert.equal(r.pool[ur],oldCount-1);
  assert.ok(!G.wish(d).ok);
  pl.cards=Object.fromEntries(G.activeCards(c).map(x=>[x.id,3]));
  const base=inv(), ids=Object.keys(pl.cards);
  for(const id of ids.slice(0,2)){
    assert.equal(G.promoteCard(id).toStar,4);
    assert.equal(G.promoteCard(id).toStar,5);
    assert.ok(!G.promoteCard(id).ok);
  }
  assert.equal(pl.gold,14);assert.equal(inv(),base-4);
  assert.equal(E.overflowFor(pl,c).ov,5);
  assert.ok(!G.promoteCard(ids[2]).ok);
  assert.ok(G.previewSellCard(ids[3]).loseMaxed);
  G.sellCard(ids[3]);
  assert.equal(E.overflowFor(pl,c).ov,0);
  const paused=E.computeStats(pl);
  pl.cards[ids[0]]=pl.cards[ids[1]]=3;
  assert.deepEqual(plain(E.computeStats(pl)),plain(paused));
  console.log('PASS · 开市前副修、转系、卖牌预警、星灯限购、满阶升档和失效');
}

let pairs=0;
for(const main of D.ARCH_IDS) for(const sub of D.ARCH_IDS) {
  if(main===sub)continue;
  const cards={...held(main,4),...held(sub,3)};
  const setup={seed:937,mode:'pvp',round:7,left:[spec('left',cards,{mainArch:main,secondArch:sub,gold:30})],right:[spec('right')]};
  const b=new E.Battle(setup);
  const u=b.units[0];
  assert.equal(u.combo.main,main);
  assert.equal(u.combo.second,sub);
  assert.ok(!E.comboFor({cards},main,sub,6).ready);
  const ev=[];
  u.hp*=.8;
  for(let i=0;i<10;i++) b._signal(u,main,ev,D.COMBO[main].at);
  assert.equal(ev.filter(x=>x.type==='combo').length,1);
  const result=E.simulateBattle(setup);
  assert.ok(Number.isFinite(result.left.damage));
  assert.ok(E.comboSummary(result.left.combo));
  assert.deepEqual(plain(result),plain(E.simulateBattle(plain(setup))));
  pairs++;
}
assert.equal(pairs,240);
for(const [a,event] of [['food','food'],['time','time'],['hunt','hunt'],['thunder','thunder']]){
  const b=new E.Battle({seed:19,mode:'pvp',round:8,
    left:[spec('left', {...held(a,4,2),...held('basic',3)},{mainArch:a,secondArch:'basic'})],right:[spec('right')]});
  const events=[];
  while(!b.finished)events.push(...b.step(E.STEP_DT,false));
  assert.ok(events.some(e=>e.type==='status'&&e.status===event),a);
  assert.equal(events.filter(e=>e.type==='combo').length,1,a);
}
for(const id of ['p2','p3','r2','r4','w4','w6','w8','time_B','z4']){
  const s=E.computeStats(spec('left',{[id]:1}).loadout);
  assert.ok((s.poisonDps&&s.poisonStacks)||(s.burnDps&&s.burnStacks)||s.rewind||s.boltPct,id);
}
console.log('PASS · 240 种有方向的合招、四个新系实战、单卡启动');

// 实战保存回放、奖励边界、阵亡时领取、所有席位每轮只领一次。
for(const r of D.CONFIG.pveRounds){
  const expected=[[4,6,8,10,14],[7,9,10,12,13],[10,12,15,18,20],[12,14,16,21,25]][r/3-1];
  for(const [hp,idx] of [[1000,0],[701,0],[700,1],[351,1],[350.000001,1],[350,2],[101,2],[100,3],[.01,3],[1e-13,3],[0,4]]){
    const a=T.score(r,[{hp,maxHp:1000,alive:hp>0}]);
    const other=[{kind:'mob',hp:hp*.9,maxHp:900,shield:9999},{kind:'mob',hp:hp*.1,maxHp:100},
      {kind:'hero',side:'left',hp:1,maxHp:2000},{kind:'summon',hp:500,maxHp:500}];
    const b=T.score(r,other);
    assert.equal(a.stage,idx);
    assert.equal(b.stage,idx);
    assert.equal(a.guaranteed,expected[idx]);
    assert.equal(b.guaranteed,a.guaranteed);
    assert.equal(a.clear,idx===4);
    if(hp>0)assert.notEqual(G.hpLabel(b),'0%');
    assert.equal(a.fixed,T.rewards[r].tiers[idx][1]);
  }
  for(const hero of D.HEROES){
    const game=start(hero.id);
    game.phase='summary';game.round=r-1;
    assert.ok(G.advanceRound());
    const setup=G.getPveBattle();
    const restored=plain(G.loadRun());
    assert.deepEqual(plain(setup),plain(G.getPveBattle()));
    const res=E.simulateBattle(setup), b=new E.Battle(setup);
    while(!b.finished)b.step(E.STEP_DT,b.time>2.75);
    assert.deepEqual(plain(b.result),plain(res));
    const calc=T.score(r,res.trial.enemies);
    assert.equal(calc.stage,res.trial.stage);
    near(calc.ratio,res.trial.ratio);
    assert.equal(res.left.combo,null);
    G.finishPve({...res,trial:{...res.trial,seed:res.trial.seed+1}});
    assert.equal(G.run.phase,'pve');
    G.finishPve(res);
    const settled=plain(G.run);
    const player=settled.players[0],rec=settled.trialLog[r];
    assert.equal(settled.phase,res.trial.clear?'treasure':'shop');
    assert.equal(player.gold,restored.players[0].gold+res.trial.guaranteed+rec.drops.gold);
    assert.ok(settled.players.every(p=>p.lastTrial?.round===r));
    assert.equal(rec.drops.cards.length+rec.drops.fallback,rec.score.fixed+Number(rec.drops.chest==='card'));
    G.finishPve(res);
    assert.deepEqual(plain(G.run),settled);
    assert.deepEqual(plain(G.loadRun()),settled);
    if(G.run.treasureOffer){
      const choice=G.run.treasureOffer[0];
      assert.ok(G.pickTreasure(choice).ok);
      assert.equal(G.run.trialLog[r].treasure,choice);
    }
  }
}
for(const hp of [0,100,101,350,700,860]){
  const r=start('kimi');
  r.phase='summary';r.round=8;G.advanceRound();
  const b=new E.Battle(G.getPveBattle());
  const {hero,foes}=b.trial;
  hero.hp=0;hero.alive=false;
  for(const u of foes){u.hp=(u.maxHp/1000)*hp;u.alive=hp!==0}
  b._finish('right',null);
  const extra=r.trials[9].box;
  assert.equal(b.result.playerWon,false);
  for(const id of Object.keys(r.pool))r.pool[id]=0;
  const initial=r.players[0].gold;
  G.finishPve(b.result);
  const rec=r.lastPve;
  assert.equal(rec.score.stage,hp===0?4:hp<=100?3:hp<=350?2:hp<=700?1:0);
  assert.equal(rec.drops.fallback,rec.score.fixed+Number(hp===0&&extra==='card'));
  assert.equal(r.players[0].gold,initial+rec.score.guaranteed+2*(rec.score.fixed+Number(hp===0)));
  assert.equal(r.phase,hp===0?'treasure':'shop');
}
console.log('PASS · 全部奖励边界、32 场实战对照、同归于尽、缺货折现、存档防重复领奖');

{
  const run=G.newRun('kimi');
  run.version=8;
  run.opened=D.ARCH_IDS.slice(0,8);
  delete run.ultimates;delete run.trials;
  run.pool=Object.fromEntries(run.opened.flatMap(id=>pool(id).slice(0,8)).map(c=>[c.id,D.CONFIG.poolCopies[c.rarity]]));
  run.phase='shop';run.round=10;run.players[0].mainArch='basic';run.players[0].secondArch='crit';
  G.saveRun();G.loadRun();
  assert.equal(D.CONFIG.maxRounds,14);
  assert.equal(G.finaleOf('basic').id,D.FINISHERS.basic[0]);
  assert.ok(!G.canSwitchSecondArch().ok&&!G.wish('basic').ok);
  assert.equal(G.comboOf(G.run.players[0]),null);
  assert.deepEqual(D.CARD_BY_ID.b1.fx(5),D.CARD_BY_ID.b1.fx(3));
  G.newRun('claude');
  assert.equal(D.CONFIG.maxRounds,16);
  assert.notDeepEqual(D.CARD_BY_ID.b1.fx(5),D.CARD_BY_ID.b1.fx(3));
}
console.log('PASS · v8 存档原轮限、固定终极，重开使用新赛制');

for (const reason of ['empty','maxed']) {
  const r=start();
  r.shop.items=[];
  if(reason==='empty')for(const k of Object.keys(r.pool))r.pool[k]=0;
  const owned=Object.fromEntries(G.cardPool().map(c=>[c.id,3]));
  for(const p of r.players){p.cards={...owned};p.gold=50}
  assert.ok(!G.attemptDraw().ok);
  assert.ok(G.enterPairing());
  for(const p of r.players) {
    assert.equal(p.gold,50);
    assert.deepEqual(plain(p.cards),owned);
    assert.equal(p.freeDrawsUsed||0,0);
  }
}
console.log('PASS · 空池、全满星时八个席位都不扣金币和免费次数');

for(const block of ['access','read','write']){
  const fresh={console};
  const denied=()=>{throw new Error('SecurityError')};
  const storage={getItem:block==='read'?denied:()=>null,setItem:block==='write'?denied:()=>{},removeItem(){}};
  Object.defineProperty(fresh,'localStorage',{get:block==='access'?denied:()=>storage});
  fresh.window=fresh;vm.createContext(fresh);
  for(const f of ['data','trials','engine','game'])
    vm.runInContext(fs.readFileSync(new URL('../js/'+f+'.js',import.meta.url),'utf8'),fresh);
  const g=fresh.GAME;
  g.init();const r=g.newRun('kimi');
  assert.ok(g.storageBroken);
  assert.ok(g.draftPick(r.opened[0]).ok&&g.finishDraft());
  assert.ok(g.attemptDraw().ok && g.pickOffer(r.drawOffer[0]).ok);
  assert.equal(r.phase,'shop');
}
console.log('PASS · 本机存储访问、读取、写入异常时仍可开局和选牌');
