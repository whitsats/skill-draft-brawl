// 在项目根目录运行 node docs/review-v57/market.mjs [每组局数] [输出路径]。
// 沿用正式规则与 v54 模拟器。只在封装的接口边界读取快照，不改变抽取或战斗随机序列。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {start} from '../review-v54/runner.mjs';

const n=Number(process.argv[2]||160), out=process.argv[3];
const rows={}, human={}, draws={}, seats={}, matches={}, verify={}, supply={}, examples=[];
const stats={games:0,fights:0,short:0}, seeds=[[20261227,'keep'],[19393931,'balanced'],[78234711,'focus']];
const inc=(obj,k,d=1)=>obj[k]=(obj[k]||0)+d;
const row=(obj,k)=>obj[k]??={};
const high=g=>g==='SSR'||g==='UR';
const clipped=s=>Math.min(3,s||0);
for(const [seed,style] of seeds){
  const {G,E,D,play}=start(n,seed,style);
  const card=id=>D.CARD_BY_ID[id];
  const {newRun,attemptDraw,enterPairing,resolveRound,continueTournamentStep}=G;
  let prev, all, shopRound;
  G.newRun=id=>{
    const r=newRun(id);
    prev=r.players.map(()=>({}));shopRound=0;
    all=Object.keys(r.pool);
    assert.equal(all.length,68);
    assert.equal(Object.values(r.pool).reduce((s,v)=>s+v),515);
    for(const arch of r.opened){
      const set=G.activeCards(arch);
      assert.equal(set.length,8);
      assert.deepEqual(Array.from(set,c=>c.grade),['N','N','R','R','SR','SR','SSR','UR']);
      inc(verify,arch+':'+G.finaleOf(arch).id);
    }
    return r;
  };
  // 玩家刚进入夜市，试炼已结算，未买卖或翻牌。把自己摊位预留和外部缺货区分开。
  function seeShop(){
    const r=G.run;
    if(r.phase!=='shop'||shopRound===r.round)return;
    shopRound=r.round;
    if(r.round<8)return;
    const p=r.players[0],h=row(human,r.round),odds=G.drawOdds(p);
    const stock=id=>r.shop.items.some(it=>it.id===id&&!it.sold);
    inc(h,'visits');
    if(p.hp<=E.lossDamage(r.round,p))inc(h,'risk');
    if(p.gold>=6)inc(h,'canSpend6');
    const s=G.activeCards(p.mainArch).find(c=>c.grade==='SSR');
    for(const c of [s,G.finaleOf(p.mainArch)]){
      if(c.unlock>r.round)continue;
      const g=c.grade;
      inc(h,g+'Odds',odds[g]);
      if(!odds[g])inc(h,g+'Zero');
      if(!odds[g]&&!r.shop.items.some(it=>!it.sold&&card(it.id).grade===g&&!(p.cards[it.id]>=3)))inc(h,g+'NoAccess');
      if(!p.cards[c.id]){
        inc(h,g+'Missing');
        if(stock(c.id))inc(h,g+'OnStall');
        if(!G.poolLeft(c.id)){
          if(stock(c.id))inc(h,g+'ReservedLast');
          else inc(h,g+'MissingOut');
        }
      }
    }
    if(r.round>=10&&!p.wished&&E.archCounts(p)[p.mainArch]>=3&&!p.cards[G.finaleOf(p.mainArch).id]){
      inc(h,'wouldWish');
      const id=G.finaleOf(p.mainArch).id;
      if(G.wishCheck(p.mainArch).ok)inc(h,'wishReady');
      else if(!G.poolLeft(id))inc(h,stock(id)?'wishOnStall':'wishEmpty');
      else inc(h,'wishGold');
    }
  }
  for(const method of ['finishDraft','advanceRound','finishPve','pickTreasure']){
    const fn=G[method];G[method]=(...args)=>{const x=fn(...args);seeShop();return x};
  }
  G.attemptDraw=()=>{
    const r=G.run,p=r.players[0],z=row(draws,r.round);
    const odds=G.drawOdds(),v=attemptDraw();
    if(!v.ok)return v;
    inc(z,'rolls');inc(z,'slots',v.offer.length);
    assert.equal(new Set(v.offer).size,v.offer.length);
    const cards=v.offer.map(card);
    assert.ok(cards.every(c=>c.unlock<=r.round&&all.includes(c.id)&&!(p.cards[c.id]>=3)));
    const any=cards.filter(c=>high(c.grade));
    if(any.length)inc(z,'anyHigh');
    if(any.some(c=>c.arch===p.mainArch))inc(z,'mainHigh');
    if(any.some(c=>c.arch===p.mainArch&&!p.cards[c.id]))inc(z,'newMainHigh');
    for(const g of ['SSR','UR']){
      inc(z,g+'Expected',odds[g]/100);
      if(cards[0].grade===g)inc(z,g+'First');
      if(cards.some(c=>c.grade===g))inc(z,g+'Any');
      if(!odds[g]&&r.round>=10)inc(z,g+'Zero');
    }
    return v;
  };
  G.enterPairing=()=>{
    const r=G.run,before={...r.pool},p=r.players[0];
    const locked=r.shop.locked;
    for(const x of r.shop.items)if(!locked&&!x.sold)before[x.id]++;
    const v=enterPairing();
    if(r.round>=8){
      const h=row(human,r.round);
      if(p.wished)inc(h,'wished');
      if(locked)inc(h,'locked');
      for(const g of ['SSR','UR']){
        const ids=all.filter(id=>card(id).grade===g&&card(id).unlock<=r.round);
        if(!ids.length)continue;
        const z=row(supply,r.round+g);
        inc(z,'n');inc(z,'beforeAI',ids.reduce((sum,id)=>sum+before[id],0));
        inc(z,'afterAI',ids.reduce((sum,id)=>sum+r.pool[id],0));
        if(!ids.some(id=>before[id]))inc(z,'noneBeforeAI');
        if(!ids.some(id=>r.pool[id]))inc(z,'noneAfterAI');
      }
    }
    return v;
  };
  const spec=(p,side,cards)=>E.makeHeroSpec(side,{...G.loadoutOf(p),cards},{gold:p.gold,mainArch:p.mainArch,secondArch:p.secondArch,player:p.isPlayer});
  function readRound(round,pairs,bye){
    const r=G.run, ps=r.players, z=row(rows,round);
    assert.equal(r.restock.round,round);
    inc(z,'tables');inc(z,'returned',r.restock.count);
    const stock={...r.pool};
    for(const it of r.nextShop?.items||[])if(!it.sold)stock[it.id]++;
    // 拍完夜市、扣血之前的席次由对阵和轮空还原。预留仍算在桌内，可避免把玩家锁货误当成已被永久取走。
    const ids=pairs.flatMap(q=>[q.a,q.b]);if(bye!=null)ids.push(bye);
    for(const g of ['SSR','UR']){
      const list=all.filter(id=>card(id).grade===g&&card(id).unlock<=round);
      if(!list.length)continue;
      const left=list.reduce((s,id)=>s+r.pool[id],0);
      inc(z,g+'Left',left);
      inc(z,g+'OutTypes',list.filter(id=>!stock[id]).length);
      if(!left)inc(z,g+'Dry');
      if(!list.some(id=>stock[id]))inc(z,g+'Gone');
      for(const id of list){
        const held=ids.reduce((s,i)=>s+clipped(ps[i].cards[id]),0);
        assert.ok(held+stock[id]<=4);
      }
    }
    for(const i of ids){
      const p=ps[i],main=p.mainArch, u=G.finaleOf(main),s=G.activeCards(main).find(c=>c.grade==='SSR');
      const them=G.activeCards(main),miss=them.filter(c=>!p.cards[c.id]);
      const t=row(seats,i);
      const counters=[z,t];
      if(round>=10)for(const x of counters){
        inc(x,'alive');
        if(p.wished)inc(x,'wished');
        if(p.cards[u.id])inc(x,'mainUR');
        if(p.cards[s.id])inc(x,'mainSSR');
        if(p.cards[u.id]&&p.cards[s.id])inc(x,'both');
        if(!p.cards[u.id]&&!stock[u.id])inc(x,'stuckUR');
        if(!p.cards[s.id]&&!stock[s.id])inc(x,'stuckSSR');
        if(miss.some(c=>!stock[c.id]))inc(x,'stuckAny');
        if(miss.length===1){
          inc(x,'seven');const c=miss[0];
          inc(x,'lack'+c.grade);
          if(!stock[c.id])inc(x,'stuck7'+c.grade);
        }
        if(E.overflowFor(p,main).maxed)inc(x,'max');
        if(round===10){
          inc(x,'at10');
          if(p.cards[u.id])inc(x,'ur10');
          if(p.cards[s.id])inc(x,'ssr10');
          if(p.wished)inc(x,'wish10');
        }
      }
    }
    stats.fights+=pairs.length;
    for(const q of pairs){
      if(round<10)continue;
      const short=q.result.duration<5, late=round>=13;
      if(short&&late)stats.short++;
      const groups=[row(matches,late?'late':'mid')];
      if(late)groups.push(row(matches,short?'short':'other'));
      const winner=ps[q.winner],loser=ps[q.a===q.winner?q.b:q.a],left=q.result.leftId,right=q.result.rightId;
      const ref=(who,cards)=>{
        const fight={round,seed:q.seed,mode:'pvp',left:[spec(ps[left],'left',left===who.id?cards:ps[left].cards)],right:[spec(ps[right],'right',right===who.id?cards:ps[right].cards)]};
        const sim=E.simulateBattle(fight);
        return sim.playerWon?left:right;
      };
      for(const h of groups)inc(h,'matches');
      for(const p of [winner,loser]){
        const key=p===winner?'win':'loss',a=p.mainArch;
        const both=G.activeCards(a).filter(c=>high(c.grade)&&p.cards[c.id]).length===2;
        const newHigh=all.filter(id=>high(card(id).grade)&&clipped(p.cards[id])>clipped(prev[p.id][id]));
        for(const h of groups){
          if(both)inc(h,key+'Both');
          if(E.overflowFor(p,a).maxed)inc(h,key+'Max');
          if(newHigh.length)inc(h,key+'NewHigh');
          if(!p.cards[G.finaleOf(a).id])inc(h,key+'NoMainUR');
        }
        if(!newHigh.length||p!==winner)continue;
        // 固定对手、金币、流派、宝物和对阵种子，只撤掉胜者本轮新增的高阶牌及其后续升档。
        const without={...p.cards};
        for(const id of newHigh){if(prev[p.id][id])without[id]=prev[p.id][id];else delete without[id]}
        assert.equal(ref(p,p.cards),q.winner);
        if(ref(p,without)===q.winner)continue;
        const gs=new Set(newHigh.map(id=>card(id).grade));
        for(const h of groups){
          inc(h,'flipped');inc(h,gs.size===2?'mixed':gs.values().next().value+'Only');
          if(newHigh.some(id=>card(id).arch===a))inc(h,'flippedMain');
          if(p.hp<loser.hp+E.lossDamage(round,loser))inc(h,'flippedBehind');
        }
        if(late&&examples.length<4)examples.push({seed:r.seed,round,pair:q.seed,who:p.heroId,opponent:loser.heroId,high:newHigh.map(id=>[card(id).name,p.cards[id]]),hp:p.hp,duration:q.result.duration});
      }
    }
    prev=ps.map(p=>({...p.cards}));
  }
  G.resolveRound=(...args)=>{
    const v=resolveRound(...args);readRound(G.run.round,G.run.pairs,G.run.bye);return v;
  };
  G.continueTournamentStep=()=>{
    const v=continueTournamentStep();if(v?.pairs.length)readRound(v.round,v.pairs,v.bye);return v;
  };
  for(let i=0;i<n;i++){play(i);stats.games++}
  console.log(style,stats.games,stats.fights);
}
const report={stats,rows,human,draws,supply,seats,matches,examples,verify};
if(out)fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({stats,matches}));
