// node tests/verify_v54.mjs。边界测试只读写虚拟存档。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const storage=new Map();
const env={console,localStorage:{
  getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)
}};
env.window=env;
vm.createContext(env);
for(const name of ['data','trials','engine','game']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),env,{filename:name+'.js'});
}
const {GAME:G,ENGINE:E,DATA:D}=env;
const plain=v=>JSON.parse(JSON.stringify(v));
E.randSeed=()=>412;
G.init();
function start(){
  const r=G.newRun('kimi');
  assert.ok(G.draftPick(r.opened[0]).ok);
  assert.ok(G.finishDraft());
  return r;
}
const spec=(side,id,cards,archs)=>E.makeHeroSpec(side,{heroId:id,cards,treasures:[]},archs);
function battle(cards,archs){
  return new E.Battle({round:12,seed:94,mode:'pvp',left:[spec('left','kimi',cards,archs)],right:[spec('right','deepseek',{})]});
}
{
  const f=battle({h8:3,d8:3,time_A:3}),[u,v]=f.units,ev=[];
  assert.ok(u.stats.revivePct>1);
  u.hp=0;f._handleDeath(u,v,ev);
  assert.equal(u.hp,u.maxHp);
  assert.equal(ev.find(x=>x.type==='revive').hp,u.maxHp);
  assert.equal(f.healUnit(u,10,u,'regen',[]),0);
  assert.equal(u.hp,u.maxHp);
  u.stats.overhealShieldPct=1;u.stats.healPct=0;u.stats.shieldPct=0;u.shield=0;
  u.hp=u.maxHp+491;
  assert.equal(f.healUnit(u,10,u,'regen',[]),0);
  assert.equal(u.hp,u.maxHp+491);
  assert.equal(u.shield,10);
  u.hp=0;f._handleDeath(u,v,ev);assert.ok(!u.alive);
}
console.log('PASS · 复活封顶、单次复活、无负治疗或虚增的溢出盾');

{
  const r=start(), p=r.players[1], q=r.players[2];
  const ids=Object.keys(r.pool).filter(id=>D.CARD_BY_ID[id].grade!=='UR');
  const ur=Object.keys(r.pool).find(id=>D.CARD_BY_ID[id].grade==='UR');
  const held=ids.slice(0,13), [other,locked,cap]=ids.slice(13);
  p.cards=Object.fromEntries(held.map(id=>[id,3]));
  p.cards[ur]=3;p.cards[held[0]]=5;
  q.cards={[other]:1,[cap]:1};
  for(const player of [p,q])Object.assign(player,{alive:false,eliminatedRound:14});
  for(const id of held)r.pool[id]=1;
  r.pool[held[0]]=0;r.pool[ur]=1;r.pool[other]=0;
  r.pool[cap]=D.CONFIG.poolCopies[D.CARD_BY_ID[cap].rarity];
  r.pool[locked]=0;
  r.round=14;r.phase='summary';r.shop=null;r.nextShop={items:[{id:locked,sold:false}]};
  const old=plain(r),playerSnapshot=plain(p);
  G.saveRun();const saved=storage.get('xjdl_run_v1');
  assert.ok(G.advanceRound());
  assert.equal(r.round,15);
  assert.equal(r.restock.count,11);
  assert.equal(r.rngState,old.rngState);
  assert.equal(r.pool[held[0]],1);
  assert.equal(r.pool[ur],1);
  assert.equal(r.pool[other],1);
  assert.equal(r.pool[cap],old.pool[cap]);
  assert.equal(r.pool[locked],0);
  assert.equal(r.shop.items[0].id,locked);
  assert.deepEqual(plain(p),playerSnapshot);
  assert.equal(held.filter(id=>r.pool[id]===old.pool[id]+1).length,10);
  assert.ok(held.every(id=>[0,1].includes(r.pool[id]-old.pool[id])));
  const after=plain(r);
  G.loadRun();assert.deepEqual(plain(G.run),after);assert.equal(G.advanceRound(),false);
  storage.set('xjdl_run_v1',saved);G.loadRun();G.advanceRound();
  assert.deepEqual(plain(G.run),after,'同一份结算存档重复进入夜市应给出完全相同的结果');
}
{
  const r=start(),player=r.players[0];
  assert.ok(G.lockShop(true).ok);
  player.hp=1;
  assert.ok(G.enterPairing());assert.ok(G.startPvpBattle());
  const locked=Array.from(r.nextShop.items,x=>x.id);
  const card=Object.keys(r.pool).find(id=>!locked.includes(id)&&D.CARD_BY_ID[id].unlock===1&&r.pool[id]>0);
  player.cards[card]=1;r.pool[card]--;
  const before=plain(r.pool);
  G.resolveRound(false,null);
  assert.ok(!player.alive&&r.tournamentOver&&!r.tournamentFinished);
  assert.equal(r.nextShop,null);
  for(const id of locked)assert.equal(r.pool[id],before[id]+1);
  const atExit=storage.get('xjdl_run_v1'),view=plain(r.lastRound);
  const step=G.continueTournamentStep();
  assert.equal(step.round,2);assert.equal(r.restock.count,1);
  assert.equal(r.round,1);assert.deepEqual(plain(r.lastRound),view);
  const first=plain(r);
  G.loadRun();assert.deepEqual(plain(G.run),first);
  G.continueTournamentStep();assert.equal(G.run.restock.count,0);
  const second=plain(G.run);
  storage.set('xjdl_run_v1',atExit);G.loadRun();G.continueTournamentStep();
  assert.deepEqual(plain(G.run),first);
  G.continueTournamentStep();assert.deepEqual(plain(G.run),second);
}
console.log('PASS · 缺货优先、每人最多 10 种、UR 与锁货、同时淘汰、后台试炼、反复读档');
{
  const r=start();
  for(const id in r.pool)r.pool[id]=0;
  r.round=10;assert.doesNotMatch(G.canDraw().why,/下轮|解锁/);
  r.round=16;assert.match(G.canDraw().why,/决赛牌池已空/);
  assert.equal(G.canLockShop().ok,false);
  const id=Object.keys(r.pool)[0];r.pool[id]=1;r.players[0].cards[id]=3;
  assert.match(G.canDraw().why,/满星/);
  assert.equal(E.lossDamage(16,{cards:{},treasures:[]}),10);
  assert.equal(E.lossDamage(16,{cards:{},treasures:['t28']}),9);
}
{
  // 模拟没有 lastMatches 的旧结算存档。玩家在上一轮轮空，余下五人。
  const r=start();
  r.phase='summary';r.lastRound={round:1,bye:0,pairs:[{a:1,b:2},{a:3,b:4}]};
  for(const p of r.players.slice(5))Object.assign(p,{alive:false,eliminatedRound:1});
  G.saveRun();G.loadRun();assert.ok(G.advanceRound());
  const prev=G.run.lastMatches;
  assert.equal(prev.bye,0);
  assert.ok(G.enterPairing());assert.notEqual(G.run.bye,0);
  for(const p of G.run.pairs)assert.notEqual(prev.opponents[p.a],p.b);
  const paired=plain(G.run);G.loadRun();assert.deepEqual(plain(G.run),paired);
}
console.log('PASS · 决赛提示、差异败扣、旧存档恢复上轮对手、确定性配对');

const hunt=()=>battle({j1:1,j2:1,j3:1,j4:1,b1:1,b2:1,b3:1},{mainArch:'hunt',secondArch:'basic'});
function checkHit(hpLoss,reason,{dot=false,thorns=false}={}){
  const f=hunt(),[a,b]=f.units;
  b.hp=b.maxHp=1000;b.stats.armorPct=0;a.stats.huntStrike=0;
  if(thorns){a.hp=1;b.stats.thornsPct=.1}
  if(dot)f.applyDamage(null,b,hpLoss,{category:'poison',trueDamage:true},null);
  else f._strike(a,b,0,{category:'basic',flatOverride:hpLoss,canCrit:false,canDodge:false},null);
  f._finish('right',null);
  const c=f.result.left.combo;
  assert.equal(c.reason,reason);
  assert.equal(c.at!=null,reason===null);
  assert.match(E.comboSummary(c),reason?/未发动/:/发动.*没再命中/);
}
checkHit(499,'aboveHalf');checkHit(500,null);checkHit(510,'poison',{dot:true});
checkHit(501,'selfDown',{thorns:true});checkHit(1000,'foeDown');
assert.match(E.comboSummary({main:'basic',second:'heal',progress:3,at:null}),/对手已倒下/);
assert.match(E.comboSummary({main:'econ',second:'heal',progress:-1,at:null}),/未满 10 金/);
assert.match(E.comboSummary({main:'basic',second:'heal',at:2,ticks:0,amount:0}),/未等到/);
assert.match(E.comboSummary({main:'basic',second:'heal',at:2,ticks:1,amount:0}),/满血/);
{
  const f=hunt(),ev=[];
  while(!f.finished)ev.push(...f.step(E.STEP_DT,false));
  assert.deepEqual(plain(f.result),plain(E.simulateBattle(f.setup)));
  for(const u of f.units.filter(u=>u.kind==='hero')){
    const first=ev.find(e=>e.type==='cast'&&e.unit===u.uid);
    assert.equal(f.result[u.side].firstUltAt,first?Math.round(first.at*10)/10:null);
  }
  assert.equal(Object.values(E.reconcileBreakdown({basic:100,ult:100,dot:100},100)).reduce((a,b)=>a+b),100);
}
console.log('PASS · 追猎半血、毒伤、反伤、致死、满血、合招待生效、首个大招、播放与跳过一致');
