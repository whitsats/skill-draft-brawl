// node tests/sim_v54.mjs [每组局数，默认 160]。只跑正式规则，三组种子与首次审阅相同。
import assert from 'node:assert/strict';
import {start} from '../docs/review-v54/runner.mjs';
const n=Number(process.argv[2]||160);
const results=[];
for(const [seed,style] of [[20261227,'keep'],[19393931,'balanced'],[78234711,'focus']]){
  const {G,D,play,stats}=start(n,seed,style);
  const {advanceRound,resolveRound,continueTournamentStep}=G;
  const r={games:n,finals:0,blocked:0,byes:0,repeatedByes:0,notFewest:0,
    meetings:0,rematches:0,playerRematchGames:0,late:0,short:0,returned:0,
    shortNoUlt:0,shortWinnerOnly:0,shortLoserOnly:0,shortBothUlt:0,lateSudden:0,lateTimeout:0};
  let prev,lastBye,byes,met;
  function verify(round,pairs,bye){
    const ids=pairs.flatMap(p=>[p.a,p.b]);
    if(bye!=null){
      ids.push(bye);
      r.byes++;
      if(bye===lastBye)r.repeatedByes++;
      if(byes[bye]>Math.min(...ids.map(i=>byes[i])))r.notFewest++;
      byes[bye]++;
    }
    assert.equal(new Set(ids).size,ids.length);
    lastBye=bye;
    const next=new Map();
    for(const {a,b,winner,result} of pairs){
      if(ids.length>=4){
        r.meetings++;
        if(prev.get(a)===b){r.rematches++;if(a===0||b===0)met=true}
      }
      if(round>=13){
        r.late++;
        if(result.sudden)r.lateSudden++;
        if(result.timedOut)r.lateTimeout++;
        if(result.duration<5){
          r.short++;
          const side=result.byPlayer;
          assert.ok(winner===a||winner===b);
          const winCast=side[winner].firstUltAt!=null;
          const loseCast=side[winner===a?b:a].firstUltAt!=null;
          if(winCast&&loseCast)r.shortBothUlt++;
          else if(winCast)r.shortWinnerOnly++;
          else if(loseCast)r.shortLoserOnly++;
          else r.shortNoUlt++;
        }
      }
      next.set(a,b);next.set(b,a);
    }
    prev=next;
    const g=G.run;
    assert.equal(g.restock.round,round);
    assert.ok(g.restock.count<=g.players.filter(p=>!p.alive&&p.eliminatedRound===round-1).length*D.CONFIG.returnLimit);
    r.returned+=g.restock.count;
    for(const id in g.pool)assert.ok(g.pool[id]>=0&&g.pool[id]<=D.CONFIG.poolCopies[D.CARD_BY_ID[id].rarity]);
  }
  G.advanceRound=()=>{
    const ok=advanceRound(),g=G.run;
    if(g.round===16){
      r.finals++;
      const p=g.players[0];
      if(!G.canDraw().ok&&p.gold>=G.drawCostNow(p)&&!g.shop.items.some((_,i)=>G.canBuyShopItem(i).ok))r.blocked++;
    }
    return ok;
  };
  G.resolveRound=(...args)=>{
    const v=resolveRound(...args);
    verify(G.run.round,G.run.pairs,G.run.bye);
    return v;
  };
  G.continueTournamentStep=()=>{
    const v=continueTournamentStep();
    if(v)verify(v.round,v.pairs,v.bye);
    return v;
  };
  for(let i=0;i<n;i++){
    prev=new Map();lastBye=null;met=false;byes=Array(8).fill(0);
    play(i);
    r.playerRematchGames+=+met;
    assert.deepEqual(byes,Array.from(G.run.players,p=>p.byes));
  }
  assert.equal(r.rematches,0);
  assert.equal(r.notFewest,0);
  assert.equal(r.repeatedByes,0);
  Object.assign(r,{pvp:stats.pvpBattles,anyMax:stats.endMaxedAny,playerMax:stats.endPlayerMaxed});
  results.push(r);
  console.log(style,JSON.stringify(r));
}
const total=Object.fromEntries(Object.keys(results[0]).map(k=>[k,results.reduce((n,r)=>n+r[k],0)]));
console.log('合计',JSON.stringify(total));
