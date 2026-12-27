// 在项目根目录运行 node tests/sim_v58.mjs [每组局数] [输出路径]。
// 模拟玩家每八局轮换一次星灯偏好。AI 自行决策，所有人使用正式库存和战斗接口。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {start} from '../docs/review-v54/runner.mjs';
const n = Number(process.argv[2] || 160);
const styles = [[20261227,'keep'],[19393931,'balanced'],[78234711,'focus']];
const totals = {games:0, battles:0, finals:0, blocked:0, noSpend:0, returns:0, highReturns:0,
  firstAtEight:Array(8).fill(0), firstAtTen:Array(8).fill(0),
  playerFate:0, playerWish:0, aiFate:0, aiWish:0, aiFirst:Array(8).fill(0), rounds:{}};
for (const [seed,style] of styles) {
  const {G,D,play} = start(n,seed,style);
  const {wish,resolveRound,continueTournamentStep,advanceRound} = G;
  let preferPair, lastBuyer;
  const card = id=>D.CARD_BY_ID[id];
  const high = id=>['SSR','UR'].includes(card(id).grade);
  G.wish = arch=>{
    if (!preferPair || !G.fateCheck().ok) return wish(arch);
    const r=G.run, p=r.players[0], gold=p.gold, pool={...r.pool};
    const res=G.beginFate();
    assert.ok(res.ok);
    const score=id=> (card(id).arch===p.mainArch?4:card(id).arch===p.secondArch?2:0)+(p.cards[id]||0);
    const ids=[...res.offer].sort((a,b)=>score(b)-score(a));
    for(const id of ids.slice(0,2))assert.ok(G.toggleFate(id).ok);
    const recv=G.claimFate();
    assert.ok(recv.ok && p.gold===gold-6 && recv.picks.length===2);
    for(const [i,id] of ids.entries())assert.equal(r.pool[id],pool[id]-Number(i<2));
    return recv;
  };
  G.advanceRound=()=>{
    const ok=advanceRound(),r=G.run;
    if(ok && r.round===16) {
      totals.finals++;
      const p=r.players[0];
      if(p.gold>=G.drawCostNow(p) && !G.canDraw().ok && !r.shop.items.some((_,i)=>G.canBuyShopItem(i).ok)){
        totals.blocked++;
        if(!Object.keys(p.cards).some(id=>G.canPromoteCard(id).ok) && !p.archPrefs.some(a=>G.wishCheck(a).ok))
          totals.noSpend++;
      }
    }
    return ok;
  };
  function checkRound(round,pairs,bye) {
    const r=G.run, alive=pairs.flatMap(q=>[q.a,q.b]);
    if(bye!=null)alive.push(bye);
    const buyers=alive.filter(id=>id!==0).sort((a,b)=>a-b);
    if(buyers.length) {
      const expected=buyers.find(id=>id>lastBuyer)??buyers[0];
      if(lastBuyer)assert.equal(r.firstBuyer,expected);
      else assert.ok(buyers.includes(r.firstBuyer));
      lastBuyer=r.firstBuyer;
      totals.aiFirst[lastBuyer]++;
      if(round===8)totals.firstAtEight[lastBuyer]++;
      if(round===10)totals.firstAtTen[lastBuyer]++;
    }
    totals.battles+=pairs.length;
    assert.equal(r.restock.round,round);
    totals.returns+=r.restock.count;
    assert.ok(r.restock.highIds.every(id=>card(id).grade==='SSR'));
    totals.highReturns+=r.restock.highIds.length;
    const stock={...r.pool};
    for(const it of r.nextShop?.items||[])if(!it.sold)stock[it.id]++;
    for (const id in stock) {
      const cap=D.CONFIG.poolCopies[card(id).rarity];
      const held=alive.reduce((count,i)=>count+Math.min(3,r.players[i].cards[id]||0),0);
      assert.ok(r.pool[id]>=0 && stock[id]+held<=cap,round+' '+id+' 库存错误');
    }
    if(round<10)return;
    const row=totals.rounds[round]??={tables:0,allSSRExhausted:0,allURExhausted:0,seats:0,mainUR:0,mainSSR:0,seven:0,missingSSR:0};
    row.tables++;
    for(const g of ['SSR','UR'])if(!Object.keys(stock).some(id=>stock[id]&&card(id).grade===g))row['all'+g+'Exhausted']++;
    for(const i of alive){
      const p=r.players[i],missing=G.activeCards(p.mainArch).filter(c=>!p.cards[c.id]);
      row.seats++;
      if(!missing.some(c=>c.grade==='SSR'))row.mainSSR++;
      if(!missing.some(c=>c.grade==='UR'))row.mainUR++;
      if(missing.length===1){
        row.seven++;
        if(missing[0].grade==='SSR')row.missingSSR++;
      }
    }
  }
  G.resolveRound=(...args)=>{
    const result=resolveRound(...args);
    checkRound(G.run.round,G.run.pairs,G.run.bye);
    return result;
  };
  G.continueTournamentStep=()=>{
    const step=continueTournamentStep();
    if(step?.pairs.length)checkRound(step.round,step.pairs,step.bye);
    return step;
  };
  for(let i=0;i<n;i++){
    preferPair=Math.floor(i/8)%2===0;
    lastBuyer=0;
    play(i);
    const r=G.run;
    assert.ok(r.tournamentFinished && new Set(r.ranking).size===8);
    assert.ok(!r.drawOffer && !r.fateSelection);
    for(const p of r.players){
      if(!p.wished)continue;
      const fate=p.wished==='fate';
      totals[(p.isPlayer?'player':'ai')+(fate?'Fate':'Wish')]++;
      if(fate){
        assert.equal(p.fateCards.length,2);
        assert.ok(new Set(p.fateCards).size===2 && p.fateCards.every(id=>high(id)&&id in r.pool));
      } else assert.ok(!p.fateCards && card(p.wished).grade==='UR');
    }
    totals.games++;
  }
  console.log(style,totals.games);
}
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(totals,null,2)+'\n');
console.log(JSON.stringify(totals));
