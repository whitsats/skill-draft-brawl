// 在项目根目录运行 node docs/review-v57/budget.mjs [每组局数] [输出路径]。
// 同一夜市快照，自己最多花 6 金，双方不再继续买牌。对手从同轮存活者中独立抽取。
// 这不是整局改版。在独立引擎上复用真实抽取接口，不修改原始对局或后续随机数。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {start} from '../review-v54/runner.mjs';
const n=Number(process.argv[2]||160), out=process.argv[3];
const S=start(1,11,'keep'), {G,E,D}=S;
G.newRun('kimi');
const R=G.run, data={}, cases=[];
const options=['draw','wish','premium','split','pair','stall'];
const high=c=>['SSR','UR'].includes(c.grade);
const inc=(m,k)=>m[k]=(m[k]||0)+1;
const card=id=>D.CARD_BY_ID[id];
const step=(p,side)=>E.makeHeroSpec(side,G.loadoutOf(p),{gold:p.gold,player:p.isPlayer,mainArch:p.mainArch,secondArch:p.secondArch});
function score(p,c){
  const n=E.archCounts(p)[c.arch]||0,star=p.cards[c.id]||0;
  const lead=c.arch===p.mainArch, other=c.arch===p.secondArch;
  let value=({N:1,R:2,SR:2,SSR:3.5,UR:3.5})[c.grade]+(lead?3:other?1.8:0);
  if(!star&&[2,3,7].includes(n)&&c.arch!=='neutral')value+=n===7?8:2.5;
  if(star)value+=1+star*.45;
  if(!star&&high(c)&&(lead||other))value+=1;
  return value;
}
function best(p,list){
  return list.map(id=>({id,value:score(p,card(id))})).sort((a,b)=>b.value-a.value)[0]?.id;
}
function tryIt(state,mode){
  Object.assign(R,structuredClone(state));
  const p=R.players[0],startGold=p.gold;
  const ids=[];
  const opts={prefArchs:p.archPrefs,rivalCrowd:G.rivalCrowdFor(p)};
  function normal(){
    for(let i=0;i<5;i++){
      const chk=G.canDraw();
      if(!chk.ok||startGold-p.gold+chk.cost>6)break;
      const r=G.attemptDraw(), id=best(p,r.offer);
      assert.ok(G.pickOffer(id).ok);ids.push(id);
    }
  }
  if(mode==='draw')normal();
  if(mode==='wish'){
    const arch=p.archPrefs.find(a=>G.wishCheck(a).ok);
    if(arch){const v=G.wish(arch);assert.ok(v.ok);ids.push(v.card.id)}
  }
  if(mode==='premium'||mode==='split'||mode==='pair'){
    // 测试 6 金或 4 金。只保留现有 SSR/UR，按原品级相对权重及同档加权翻 3 选 1。
    const pool={...R.pool};
    for(const id in R.pool)if(!high(card(id)))R.pool[id]=0;
    const offer=G.generateOffers(p,3,opts);
    R.pool=pool;
    // 高阶三选二必须能翻出 3 个不同牌名，余量不足时不开放。
    if(mode==='pair'?offer.length===3:offer.length>0){
      for(let i=0;i<(mode==='pair'?2:1);i++){
        const id=best(p,offer.filter(t=>!ids.includes(t)));
        assert.ok(R.pool[id]>0&&high(card(id))&&!(p.cards[id]>=3));
        R.pool[id]--;p.cards[id]=(p.cards[id]||0)+1;ids.push(id);
      }
      p.gold-=mode==='split'?4:6;
      if(mode==='split')normal();
    }
  }
  if(mode==='stall'){
    // 不刷新，直接买已在摊上的最高分高阶牌，余钱再翻牌。
    const items=R.shop.items;
    const id=best(p,items.filter((it,i)=>high(card(it.id))&&G.canBuyShopItem(i).ok).map(it=>it.id));
    if(id){assert.ok(G.buyShopItem(items.findIndex(it=>it.id===id)).ok);ids.push(id);normal()}
  }
  assert.ok(startGold-p.gold<=6);
  return {ids,p,spent:startGold-p.gold};
}
function question(s){
  const p=s.players[0], opponents=s.players.filter(x=>x.alive&&!x.isPlayer);
  if(!opponents.length||p.gold<6)return;
  const rnd=E.makeRng((s.seed^Math.imul(s.round,714931))>>>0);
  const enemy=opponents[Math.floor(rnd()*opponents.length)];
  const seed=Math.floor(rnd()*4294967296)>>>0;
  const right=step(enemy,'right');
  const wins=x=>E.simulateBattle({round:s.round,seed,mode:'pvp',left:[step(x,'left')],right:[right]}).playerWon;
  const base=wins(p);
  const groups=['all',s.round<=12?'10-12':'13-16','r'+s.round];
  if(p.hp<=E.lossDamage(s.round,p))groups.push('risk');
  const results={};
  for(const mode of options){
    const a=tryIt(s,mode);
    if(!a.ids.length)continue;
    if(mode==='pair')assert.ok(a.spent===6&&new Set(a.ids).size===2);
    a.won=wins(a.p);
    a.newMain=a.ids.some(id=>card(id).arch===p.mainArch&&high(card(id))&&!p.cards[id]);
    a.main=a.ids.some(id=>card(id).arch===p.mainArch&&high(card(id)));
    results[mode]=a;
  }
  assert.equal(!!results.premium,!!results.split);
  for(const group of groups){
    const g=data[group]??={};
    inc(g,'n');if(!base)inc(g,'loss');
    if(!results.premium&&!results.stall)inc(g,'noHigh');
    if(results.premium&&!results.stall)inc(g,'onlyPool');
    if(!results.premium&&results.stall)inc(g,'onlyStall');
    for(const mode of options){
      const z=g[mode]??={},a=results[mode],d=results.draw;
      if(!a)continue;
      inc(z,'open');
      if(a.newMain)inc(z,'newMain');
      if(a.main)inc(z,'main');
      if(a.ids.some(id=>high(card(id))))inc(z,'anyHigh');
      if(a.won)inc(z,'wins');
      if(!base){inc(z,'loss');if(a.won)inc(z,'saved')}
      if(base&&!a.won)inc(z,'lost');
      if(!d)continue;
      inc(z,'paired');
      if(d.won)inc(z,'drawWins');
      if(!base&&d.won)inc(z,'drawSaved');
      if(a.won&&!d.won)inc(z,'better');
      if(!a.won&&d.won)inc(z,'worse');
      if(d.newMain)inc(z,'drawNewMain');
      if(d.main)inc(z,'drawMain');
      if(a.spent===6&&d.spent===6){
        inc(z,'equal');
        if(a.newMain)inc(z,'equalNewMain');
        if(d.newMain)inc(z,'equalDrawNewMain');
        if(a.won&&!d.won)inc(z,'equalBetter');
        if(!a.won&&d.won)inc(z,'equalWorse');
        if(!base)inc(z,'equalLoss');
        if(!base&&d.won)inc(z,'equalDrawSaved');
        if(!base&&a.won)inc(z,'equalSaved');
      }
    }
  }
  if(!base&&results.pair?.won&&results.draw?.spent===6&&!results.draw.won&&!cases.some(c=>c.twoHigh&&c.round===s.round)){
    cases.push({seed:s.seed,round:s.round,duel:seed,hp:p.hp,main:p.mainArch,hero:p.heroId,opp:enemy.heroId,
      twoHigh:results.pair.ids,normal:results.draw.ids});
  }
  if(!base&&results.premium?.won&&results.draw&&!results.draw.won&&cases.length<5){
    cases.push({seed:s.seed,round:s.round,duel:seed,hp:p.hp,main:p.mainArch,hero:p.heroId,opp:enemy.heroId,
      premium:results.premium.ids,normal:results.draw.ids});
  }
}
for(const [seed,style] of [[20261227,'keep'],[19393931,'balanced'],[78234711,'focus']]){
  const src=start(n,seed,style);
  let seen;
  const game=src.G;
  const make=game.newRun;
  game.newRun=id=>{seen=0;return make(id)};
  for(const k of ['advanceRound','finishPve','pickTreasure']){
    const fn=game[k];
    game[k]=(...args)=>{
      const result=fn(...args), r=game.run;
      if(r.phase==='shop'&&r.round>=10&&r.round!==seen){
        seen=r.round;
        // 避免在每个分支反复复制与本题无关的往期战报。
        const {players,round,opened,pool,shop,seed,ultimates,rngState,phase}=r;
        question({round,seed,opened,pool,shop,players,ultimates,rngState,phase,
          drawsUsed:0,freeDrawsUsed:0,drawOffer:null,stats:null});
      }
      return result;
    };
  }
  for(let i=0;i<n;i++)src.play(i);
  console.log(style,data.all?.n);
}
if(out)fs.writeFileSync(out,JSON.stringify({n,data,cases},null,2)+'\n');
console.log(JSON.stringify(data.all));
