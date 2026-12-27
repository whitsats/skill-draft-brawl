// node docs/review-v57/checks.mjs [输出路径]。只在内存里构造边界局面。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {start} from '../review-v54/runner.mjs';
const {G,E,D}=start(1,77,'keep');
const out={}, stat={}, total=12000;
for(const a of D.ARCH_IDS)stat[a]={times:0,picks:[0,0,0],repeat:0,both:0};
let last={};
for(let seed=1;seed<=total;seed++){
  E.randSeed=()=>seed;
  const r=G.newRun('kimi');
  assert.equal(new Set(r.opened).size,8);
  assert.equal(Object.keys(r.pool).length,68);
  for(const a of r.opened){
    const id=r.ultimates[a],s=stat[a];
    const ids=D.FINISHERS[a];
    assert.equal(ids.filter(id=>r.pool[id]>0).length,1);
    assert.ok(ids.includes(id));assert.equal(r.pool[id],4);
    s.times++;s.picks[ids.indexOf(id)]++;
    if(last[a]){s.both++;if(id===last[a])s.repeat++}
  }
  last=r.ultimates;
}
out.rotation={total,stat};
const r=G.run,a=r.opened[0],p=r.players[0];
G.draftPick(a);G.finishDraft();
const list=G.activeCards(a),ur=G.finaleOf(a),ssr=list.find(c=>c.grade==='SSR');
const grades=D.GRADES;
const all=Object.keys(r.pool),copies=Object.fromEntries(all.map(id=>[id,D.CONFIG.poolCopies[D.CARD_BY_ID[id].rarity]]));
r.shop={items:[],refreshes:0};r.round=12;r.pool={...copies};
const sample=id=>D.CARD_BY_ID[id].grade;
out.copies=Object.fromEntries(grades.map(g=>[g,all.filter(id=>sample(id)===g).reduce((n,id)=>n+copies[id],0)]));
out.chance=Object.fromEntries([8,10,12].map(round=>{
  r.round=round;
  const odds=G.drawOdds(p);
  for(const g of grades)assert.equal(odds[g],D.ratesAt(round)[g]);
  return [round,{odds,anyThree:1-(1-(odds.SSR+odds.UR)/100)**3}];
}));
// 只改份数，不改是否可抽。完整翻牌结果应逐次一致。
const state=E.makeRng(557);
const take=()=>G.generateOffers(p,3,{prefArchs:p.archPrefs,rivalCrowd:G.rivalCrowdFor(p)});
for(let i=0;i<3000;i++){
  const seed=state()*4294967296>>>0;
  r.rngState=seed;r.pool={...copies};const first=take();
  r.rngState=seed;r.pool={...copies,[ssr.id]:1,[ur.id]:1};
  assert.deepEqual(take(),first);
}
out.copiesCheck=3000;
// 全部 SSR、UR 耗尽后概率会重新分配。自身满星也会排除同名牌。
r.pool={...copies};
for(const id of all)if(sample(id)==='SSR'||sample(id)==='UR')r.pool[id]=0;
out.emptyOdds=G.drawOdds();
assert.equal(out.emptyOdds.SSR,0);assert.equal(out.emptyOdds.UR,0);
r.pool[ur.id]=1;p.cards[ur.id]=3;
assert.equal(G.drawOdds().UR,0);delete p.cards[ur.id];
// 模拟主修 UR 最后一份在自己的摊位，许愿显示无库存，但实际可直接购买。
p.cards=Object.fromEntries(list.slice(0,3).map(c=>[c.id,1]));p.gold=10;
r.pool[ur.id]=0;r.shop.items=[{id:ur.id,sold:false}];
out.reserved={wish:G.wishCheck(a),buy:G.canBuyShopItem(0)};
assert.equal(out.reserved.wish.ok,false);assert.equal(out.reserved.buy.price,4);
assert.equal(G.buyShopItem(0).ok,true);assert.equal(p.gold,6);
assert.equal(G.sellCard(ur.id).ok,true);assert.equal(G.poolLeft(ur.id),1);
assert.equal(G.wish(a).ok,true);assert.equal(G.poolLeft(ur.id),0);
assert.equal(G.sellCard(ur.id).ok,true);assert.equal(G.poolLeft(ur.id),1);
assert.equal(G.wishCheck(a).ok,false);
// 升档选材是否会吃掉同系最后一份 UR。
r.pool={...copies};p.gold=10;
for(const c of list){p.cards[c.id]=3;r.pool[c.id]=0}
r.pool[ur.id]=1;
const target=list[0].id;
if(G.LAMP){
  // v58 起保护最后一份高阶牌。保留 v57 原始结果用于前后对照。
  assert.equal(G.promoteCard(target).ok,false);
  assert.equal(G.poolLeft(ur.id),1);
  out.protectedMaterial=ur.id;
}else{
  assert.ok(G.canPromoteCard(target).ok);
  out.material=G.canPromoteCard(target).material.id;
  assert.equal(out.material,ur.id);assert.ok(G.promoteCard(target).ok);
  assert.equal(G.poolLeft(ur.id),0);
}
// 第 9 轮只锁住一件余货，第 10 轮不会自动补齐其他格。
r.round=9;r.phase='summary';r.tournamentOver=false;r.pool={...copies};p.cards={};
r.pool[list[3].id]--;
r.nextShop={items:[{id:list[3].id,sold:false}]};
assert.ok(G.advanceRound());assert.equal(r.round,10);assert.equal(r.shop.items.length,1);
assert.equal(r.shop.items[0].id,list[3].id);
out.keptSlots=r.shop.items.length;
// 第 12 轮淘汰一人，有 11 种常规牌和一种 UR。锁货避免新摊位干扰盘点。
const dead=r.players[1],extra=all.filter(id=>['N','R','SR'].includes(sample(id))&&id!==list[3].id).slice(0,10);
r.round=12;r.phase='summary';r.nextShop={items:r.shop.items};
dead.alive=false;dead.eliminatedRound=12;dead.cards={[ur.id]:3,[ssr.id]:3};
r.pool[ur.id]=r.pool[ssr.id]=0;
for (const id of extra){dead.cards[id]=1;r.pool[id]--}
const before={...r.pool};
assert.ok(G.advanceRound());assert.equal(r.round,13);
const returned=all.filter(id=>r.pool[id]!==before[id]);
assert.equal(returned.length,10);assert.ok(returned.every(id=>r.pool[id]===before[id]+1));
assert.equal(r.pool[ur.id],0);assert.equal(r.pool[ssr.id],1);
out.elimination={total:r.restock.count,SSR:r.pool[ssr.id],UR:r.pool[ur.id]};
assert.equal(r.restock.count,10);
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
console.log('PASS · 轮转、去重、份数、缺档、预留、许愿、卖牌、升档选材、跨轮锁货、淘汰回流');
console.log(JSON.stringify(out));
