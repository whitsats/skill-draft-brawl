// node tests/verify_v59.mjs · 只读项目脚本，存档保存在内存里。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const memo = new Map();
const env={console,localStorage:{
  getItem:k=>memo.get(k)??null,setItem:(k,v)=>memo.set(k,v),removeItem:k=>memo.delete(k),
}};
env.window=env;
vm.createContext(env);
for(const name of ['data','trials','engine','game']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),env,{filename:name+'.js'});
}
const {GAME:G, ENGINE:E, DATA:D}=env;
const state=()=>JSON.stringify(G.run);
const copy=x=>JSON.parse(JSON.stringify(x));
const chain={chain:true};
G.init();
function open(seed=59,id='chatgpt'){
  E.randSeed=()=>seed;
  const r=G.newRun(id);
  assert.ok(G.draftPick(r.opened[0]).ok && G.finishDraft());
  return r;
}
function draw(){
  assert.ok(G.attemptDraw().ok);
  return G.run.drawOffer[0];
}

{
  const r=open(), p=r.players[0], before=state();
  assert.equal(G.drawBudget().loss,1);
  assert.equal(state(),before);
  const id=draw();
  assert.ok(G.pickOffer(id).ok && !r.drawOffer);
  assert.equal(p.gold,8);
  const second=draw(),saved=state();
  G.loadRun();
  assert.equal(state(),saved);
  assert.ok(G.pickOffer(second,chain).next);
  assert.equal(G.run.drawsUsed,3);
  assert.equal(G.run.players[0].gold,4);
  assert.ok(G.pickOffer(G.run.drawOffer[0],chain).next);
  assert.match(G.drawBudget().stop,/最后/);
  assert.ok(G.pickOffer(G.run.drawOffer[0],chain).ok);
  assert.ok(!G.run.drawOffer && G.run.drawsUsed===4);
  assert.equal(G.run.players[0].gold,2);
  assert.ok(G.pickOffer(draw(),chain).ok);
  assert.equal(G.run.players[0].gold,0);
  assert.ok(!G.canDraw().ok && !G.run.drawOffer);
}
{
  // 选完接着抽与手动再点一次，应得到相同牌面、余款、库存和随机序列。
  function sequence(auto){
    const r=open();
    const id=draw();
    const pick=G.pickOffer(id,{chain:auto});
    if(!auto)draw();else assert.ok(pick.next);
    const snap=copy(r);
    delete snap.startedAt;
    assert.equal(state(),JSON.stringify(G.loadRun()));
    return snap;
  }
  assert.deepEqual(sequence(true),sequence(false));
}
for (const [gold,round,stop] of [[13,1,/利息/],[8,10,/星灯/],[3,2,/不足/],[62,16,/攻击/]]){
  const r=open(),p=r.players[0];
  r.round=round;p.gold=gold;
  if(round===16)p.cards.e1=1;
  const id=draw();
  assert.match(G.drawBudget().stop,stop);
  assert.ok(G.pickOffer(id,chain).ok);
  assert.ok(!r.drawOffer && p.gold===gold-2);
}
{
  const r=open(),p=r.players[0];
  r.round=10;p.gold=27;
  for(const id in r.pool)r.pool[id]=0;
  const limited=G.activeCards(r.opened[0]).slice(0,3);
  for(const c of limited)r.pool[c.id]=1;
  const pick=G.pickOffer(draw(),chain);
  assert.match(pick.stopped,/候选不足/);
  assert.equal(p.gold,25);
  assert.equal(G.drawBudget().available,2);
}
{
  const r=open(),p=r.players[0];
  r.round=10;p.gold=28;
  // 收下能降低抽价的卡时必须停下，按新价格手动重新发起。
  r.drawOffer=['e7'];r.drawCostPaid=2;r.drawsUsed=1;
  const pick=G.pickOffer('e7',chain);
  assert.match(pick.stopped,/抽价变化/);
  assert.ok(!r.drawOffer && p.gold===28 && G.canDraw().cost===1);
}
{
  const r=open(),p=r.players[0];
  p.treasures=['t12'];
  assert.equal(G.drawBudget().available,4);
  const card=draw();
  assert.equal(r.drawOffer.length,4);
  delete r.drawCostPaid; // v58 的待选牌没有上一次扣款记录
  G.saveRun();G.loadRun();
  assert.ok(G.pickOffer(card,chain).ok);
  assert.equal(G.run.drawOffer,null);
  assert.equal(G.run.players[0].gold,8);
}
console.log('PASS · 连抽扣费、库存、续局、随机序列、最后一抽、星灯、价格和利息保护');

for (const round of [3,6,9,12]){
  const r=open(108,'qwen');
  const allow=[9,12].includes(round);
  r.round=round-1;
  assert.ok(!G.setBossFocus(true));
  r.phase='summary';
  assert.equal(G.setBossFocus(true),allow);
  if (allow) {
    assert.ok(G.setBossFocus(false) && !r.focusRound);
    assert.ok(G.setBossFocus(true));
    G.loadRun();
  }
  assert.ok(G.advanceRound());
  const setup=G.getPveBattle();
  assert.equal(setup.focusBoss,allow);
  assert.ok(!G.setBossFocus(false));
  const actual=E.simulateBattle(setup);
  assert.equal(actual.trial.focusSeconds,allow?4:undefined);
  if (allow){
    const b=new E.Battle(setup);
    const {boss,hero,foes}=b.trial, guards=foes.slice(1);
    const butterfly=b.units.find(u=>u.kind==='summon');
    for(const unit of [hero,butterfly]){
      b.time=3.999;
      assert.equal(b.chooseTarget(unit),boss);
      b.time=4;
      assert.ok(guards.includes(b.chooseTarget(unit)));
    }
    b.time=1;boss.alive=false;
    assert.ok(guards.includes(b.chooseTarget(hero)));
    const snapshot=state();
    G.finishPve(E.simulateBattle({...setup,focusBoss:false}));
    assert.equal(state(),snapshot);
    G.loadRun();
    assert.deepEqual(copy(G.getPveBattle()),copy(setup));
    const live=new E.Battle(G.getPveBattle());
    while(!live.finished)live.step(E.STEP_DT);
    assert.deepEqual(copy(live.result),copy(actual));
  }
  G.finishPve(actual);
  assert.ok(!G.run.focusRound);
  assert.ok(G.run.players.slice(1).every(p=>!p.lastTrial.score.focusSeconds));
  const settled=state();
  G.finishPve(actual);
  assert.equal(state(),settled);
}
console.log('PASS · 试炼指令、英雄与灵蝶目标、4 秒边界、首领提前倒下、读档、AI 隔离与防重复结算');

for (const eliminated of [false,true]) {
  const r=open(118);
  r.round=9;
  const p=r.players[0];
  for(const id of r.opened.slice(0,2)){
    for(const c of G.activeCards(id).slice(0,4))p.cards[c.id]=2;
  }
  p.cards.n1=1;p.cards.n2=3;p.cards[G.activeCards(r.opened[0])[3].id]=4;
  p.gold=32;p.treasures=['t04'];
  assert.ok(G.enterPairing() && G.startPvpBattle());
  const setup=copy(G.getPvpBattle()), result=E.simulateBattle(setup);
  if(eliminated)p.hp=1;
  G.resolveRound(eliminated?false:result.playerWon,result);
  if(eliminated)G.finishTournament();
  G.loadRun();
  const snapshot=state(), {choices,setup:frozen}=G.rehearsalOptions();
  assert.deepEqual(copy(frozen),setup);
  assert.deepEqual(copy(E.simulateBattle(frozen)),copy(result));
  assert.equal(G.rehearsalSetup('toString','n1'),null);
  assert.equal(G.rehearsalSetup('n1','n2'),null);
  assert.ok(Object.keys(choices).length>0);
  for(const [out,ids] of Object.entries(choices)) {
    assert.ok(p.cards[out]<=3 && ids.length<=3 && new Set(ids).size===ids.length);
    for(const id of ids) {
      const c=D.CARD_BY_ID[id];
      assert.ok(c.grade===D.CARD_BY_ID[out].grade && c.unlock<=9 && !p.cards[id]);
      const test=G.rehearsalSetup(out,id);
      assert.ok(!test.left[0].loadout.cards[out]);
      assert.equal(test.left[0].loadout.cards[id],p.cards[out]);
      assert.deepEqual(copy(test.right),setup.right);
      assert.equal(test.seed,setup.seed);
      const res=E.simulateBattle(test);
      assert.deepEqual(copy(res),copy(E.simulateBattle(G.rehearsalSetup(out,id))));
    }
  }
  assert.equal(state(),snapshot);
  if(!eliminated){
    assert.ok(G.advanceRound());
    assert.equal(G.rehearsalOptions(),null);
  }
}
console.log('PASS · 开战快照、续算后对手不变、同品级等星换牌、同种子重演、战绩和存档隔离');

function duel(id,other='kimi') {
  const hero=(side,heroId)=>E.makeHeroSpec(side,{heroId,cards:{},treasures:[]});
  const b=new E.Battle({mode:'pvp',seed:59,round:1,left:[hero('left',id)],right:[hero('right',other)]});
  return {b,me:b.units.find(u=>u.heroId===id),foe:b.units.find(u=>u.heroId===other)};
}
{
  const {b,me,foe}=duel('chatgpt');
  assert.equal(E.talentMods(me.heroId).extraPct,.55);
  foe.stats.dodgePct=1;
  b.castUlt(me);
  assert.equal(foe.frozenUntil,0);
  foe.stats.dodgePct=0;
  b.castUlt(me);
  assert.equal(foe.frozenUntil,.9);
}
{
  const {b,me}=duel('claude');
  assert.equal(me.stats.interval,1.36);
  b.castUlt(me);
  assert.equal(me.pendingStrike.mult,3);
  assert.equal(me.pendingStrike.shieldBonus,.28);
}
{
  const {b,me,foe}=duel('grok','qwen');
  const butterfly=b.units.find(x=>x.kind==='summon');
  b.applyMark(foe,4,me);
  b.castUlt(me);
  assert.equal(foe.markUntil,5);
  assert.equal(butterfly.hp,butterfly.maxHp);
  b.time=5;
  b.castUlt(me);
  assert.ok(butterfly.hp<butterfly.maxHp);
}
{
  const {b,me,foe}=duel('qwen');
  assert.equal(me.stats.interval,1.25);
  assert.equal(me.stats.summonDmgPct,.1);
  me.stats.ultPowerPct=.25;
  b.castUlt(me);
  const butterflies=b.units.filter(x=>x.kind==='summon');
  assert.equal(butterflies.length,3);
  assert.ok(butterflies.every(x=>Math.abs(x.volley-1.25*1.12)<1e-9));
  foe.stats.dodgePct=1;
  b.basicAttack(butterflies[0]);
  assert.equal(butterflies[0].volley,0);
  assert.equal(foe.hp,foe.maxHp);
  foe.stats.dodgePct=0;
  b.basicAttack(butterflies[1]);
  assert.equal(butterflies[1].volley,0);
  assert.ok(foe.hp<foe.maxHp);
}
console.log('PASS · 霜语闪避、护盾转伤、X 标记与灵蝶一次性强化');
{
  const {b,me,foe}=duel('qwen');
  const summon=b.units.find(x=>x.kind==='summon');
  me.hp=me.maxHp*.5;
  me.shield=me.maxHp*.25;
  summon.hp=summon.maxHp*.5;
  b.timedOut=true;
  b._finish(b._judgeByHp());
  assert.equal(b.result.left.heroHp,Math.round(me.hp));
  assert.ok(me.hp/me.maxHp<foe.hp/foe.maxHp && b.result.playerWon);
  assert.deepEqual(copy(b.result.timeoutScores),[1.125,1]);
}
console.log('PASS · 超时胜负与战报均计入在场召唤物和一半护盾');
