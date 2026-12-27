// node tests/verify_v58.mjs。仅访问内存存档。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const storage = new Map();
const world = {console,localStorage:{
  getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)
}};
world.window=world;
vm.createContext(world);
for(const name of ['data','trials','engine','game']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),world,{filename:name+'.js'});
}
const {GAME:G,ENGINE:E,DATA:D}=world;
const card=id=>D.CARD_BY_ID[id], high=id=>['SSR','UR'].includes(card(id).grade);
const plain=x=>JSON.parse(JSON.stringify(x));
const state=()=>JSON.stringify(G.run);
G.init();
function start(round=10,seed=58){
  E.randSeed=()=>seed;
  const r=G.newRun('kimi');
  assert.ok(G.draftPick(r.opened[0]).ok && G.finishDraft());
  r.round=round;
  r.shop={items:[],refreshes:0};
  for(const id in r.pool)r.pool[id]=D.CONFIG.poolCopies[card(id).rarity];
  const p=r.players[0],main=G.activeCards(p.mainArch).map(c=>c.id),all=Object.keys(r.pool);
  p.gold=20;
  return {r,p,main,all};
}
function unchanged(action) {
  const before=state();
  assert.ok(!action().ok);
  assert.equal(state(),before);
}
for(const round of [9,10,11,12,13,16]){
  const {r,p,main}=start(round);
  p.cards=Object.fromEntries(main.slice(0,3).map(id=>[id,1]));
  assert.equal(G.fateCheck().ok,round>=10&&round<=12);
  assert.equal(G.wishCheck(p.mainArch).ok,round>=10);
  if(round===9||round>12)unchanged(G.beginFate);
  if(round>12)assert.ok(G.wish(p.mainArch).ok);
  if(round===10){
    p.gold=5;unchanged(G.beginFate);p.gold=6;
    assert.ok(G.wish(p.mainArch).ok);
    assert.ok(G.sellCard(main[7]).ok);
    p.gold=20;unchanged(G.beginFate);
  }
  if(round===12){
    r.phase='treasure';unchanged(G.beginFate);
    r.phase='shop';assert.ok(G.attemptDraw().ok);unchanged(G.beginFate);
    assert.ok(G.pickOffer(r.drawOffer[0]).ok);
  }
}
{
  const {r,p,all}=start(11);
  const [a,b,c]=all.filter(high);
  for(const id of all.filter(high))r.pool[id]=0;
  r.pool[a]=r.pool[b]=4;
  assert.equal(G.fateCheck().available,2);unchanged(G.beginFate);
  r.pool[c]=1;p.cards[c]=3;unchanged(G.beginFate);
  delete p.cards[c];
  assert.equal(G.fateCheck().available,3);
  assert.equal(G.beginFate().offer.length,3);
}
console.log('PASS · 轮次、余额、重复许愿、普通翻牌互斥、同名余量与 3★ 排除');
{
  const {r,p,main,all}=start(12);
  p.cards=Object.fromEntries(main.slice(0,6).map((id,i)=>[id,i<5?3:1]));
  // 即使带管理员权限、普通抽数用完，星灯仍独立翻三种。
  p.treasures=['t12'];r.drawsUsed=D.CONFIG.maxDraws;
  const take=main.slice(-2), spare=all.find(id=>high(id)&&!take.includes(id));
  for(const id of all.filter(high))r.pool[id]=[...take,spare].includes(id)?1:0;
  const before=state();
  for(let i=0;i<5;i++)assert.ok(G.fateCheck().ok);
  assert.equal(state(),before);
  const res=G.beginFate();assert.ok(res.ok);
  assert.deepEqual(new Set(res.offer),new Set([...take,spare]));
  assert.equal(p.gold,14);assert.equal(r.drawsUsed,5);
  assert.ok(res.offer.every(id=>!G.poolLeft(id)));
  assert.ok(!G.enterPairing());
  for(const act of [G.beginFate,G.attemptDraw,G.refreshShop,()=>G.wish(p.mainArch),
    ()=>G.pickOffer(spare),()=>G.buyShopItem(0),()=>G.switchMainArch(r.opened[2]),
    ()=>G.sellCard(main[0]),()=>G.lockShop(true),()=>G.toggleFate(main[0]),G.claimFate])unchanged(act);
  assert.ok(G.toggleFate(take[0]).ok);unchanged(G.claimFate);
  const partial=state();
  G.loadRun();assert.equal(state(),partial);assert.ok(G.fatePending());
  assert.ok(G.toggleFate(spare).ok);unchanged(()=>G.toggleFate(take[1]));
  assert.ok(G.toggleFate(spare).ok&&G.toggleFate(take[1]).ok);
  const picked=state();
  G.loadRun();assert.equal(state(),picked);
  const claim=G.claimFate();
  assert.ok(claim.ok&&claim.picks[1].maxedUp);
  assert.ok(!G.fatePending() && !G.run.drawOffer);
  assert.ok(take.every(id=>G.run.players[0].cards[id]===1&&!G.poolLeft(id)));
  assert.equal(G.poolLeft(spare),1);
  assert.equal(G.run.players[0].gold,14);
  assert.equal(G.run.stats.cardsPicked,2);
  assert.deepEqual(plain(G.run.players[0].fateCards),plain(take));
  const finished=state();
  G.loadRun();assert.equal(state(),finished);
  unchanged(G.claimFate);unchanged(G.beginFate);
  assert.ok(G.sellCard(take[1]).ok);unchanged(()=>G.wish(p.mainArch));
}
console.log('PASS · 三选二预占、双勾选、取消、续档、防重复、激活满阶和退回未选技能');
{
  const {r,p,main}=start();
  const id=main[7];
  p.cards=Object.fromEntries(main.slice(0,3).map(id=>[id,1]));
  r.shop.items=[{id,sold:false}];r.pool[id]=0;
  assert.match(G.wishCheck(p.mainArch).why,/摊位有货.+4 金/);
  assert.ok(G.buyShopItem(0).ok);
  assert.ok(!G.onStall(id)&&!p.wished&&p.gold===16);
  assert.ok(G.beginFate().ok);
}
{
  const {r,p,main}=start(13);
  const [ssr,ur]=main.slice(-2);
  for(const id of main){r.pool[id]=0;p.cards[id]=3}
  r.pool[ssr]=r.pool[ur]=1;
  assert.match(G.canPromoteCard(ur).why,/保护/);unchanged(()=>G.promoteCard(ur));
  r.pool[main[0]]=1;
  assert.equal(G.promoteCard(ur).material.id,main[0]);
  assert.equal(r.pool[ssr],1);assert.equal(r.pool[ur],1);
  r.pool[ssr]=2;
  assert.equal(G.promoteCard(main[1]).material.id,ssr);
  assert.equal(r.pool[ssr],1);assert.equal(r.pool[ur],1);
}
console.log('PASS · 自己摊位可买且保留星灯、最后一份 SSR/UR 禁用选材、同名优先不绕过保护');
for(let seed=1;seed<=24;seed++){
  const {r,all}=start(12,seed);
  const held=all.filter(id=>!high(id)).slice(0,16);
  const [s,t]=all.filter(id=>card(id).grade==='SSR');
  const u=all.find(id=>card(id).grade==='UR');
  for(const [i,id] of [[1,s],[2,t]]){
    const p=r.players[i];p.alive=false;p.eliminatedRound=12;
    for(const key of [...held,id,u]){p.cards[key]=1;r.pool[key]=0}
  }
  r.phase='summary';r.nextShop={items:[{id:all.at(-1),sold:false}]};
  assert.ok(G.advanceRound());
  assert.equal(r.restock.count,20);
  assert.deepEqual([...r.restock.highIds],[s,t]);
  assert.ok(!r.pool[u] && r.pool[s]===1 && r.pool[t]===1);
  const saved=state();G.loadRun();assert.equal(state(),saved);
}
{
  const {r}=start(10);
  r.version=8;G.saveRun();G.loadRun();
  unchanged(G.beginFate);
}
console.log('PASS · 24 个种子双人淘汰、优先退缺货 SSR、不增上限、不退 UR、旧档关闭祈愿');
