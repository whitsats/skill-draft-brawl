// 例：node docs/review-v54/market.mjs 160 20261227 keep 10
// 上限 0 为原版。正值表示每位淘汰者最多回流多少种非 UR 技能，每种只还一份。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {start} from './runner.mjs';
const n=+process.argv[2],seed=+process.argv[3],style=process.argv[4],cap=+process.argv[5];
assert(Number.isInteger(cap)&&cap>=0);
const {G,E,D,stats,play}=start(n,seed,style);
const r={n,seed,style,cap,returned:0,rounds:{},short:0,late:0,timeout:0,playerTop4:0,playerWon:0};
const inc=(o,k,v=1)=>o[k]=(o[k]||0)+v;
const at=i=>r.rounds[i]??={};
const {advanceRound,continueTournamentStep,enterPairing}=G;
const sim=E.simulateBattle;
E.simulateBattle=setup=>{
  const a=sim(setup);
  if(setup.mode==='pvp'&&setup.round>=13){
    r.late++;r.short+=+(a.duration<5);r.timeout+=+a.timedOut;
  }
  return a;
};
function before(round){
  const g=G.run;
  if(cap){
    for(const p of g.players)if(p.eliminatedRound===round-1){
      const rnd=E.makeRng(g.seed ^ (round*1024+p.id));
      const types=Object.keys(p.cards).filter(id=>D.CARD_BY_ID[id].grade!=='UR')
        .map(id=>({id,stock:g.pool[id],tie:rnd()})).sort((a,b)=>a.stock-b.stock||a.tie-b.tie);
      for(const {id} of types.slice(0,cap)){
        assert(g.pool[id]<D.CONFIG.poolCopies[D.CARD_BY_ID[id].rarity]);
        g.pool[id]++;r.returned++;
      }
    }
  }
  if(round<10)return;
  const o=at(round),ids=Object.keys(g.pool).filter(id=>g.pool[id]>0),stock=ids.reduce((a,id)=>a+g.pool[id],0);
  inc(o,'tournaments');inc(o,'empty',+!ids.length);inc(o,'lessThan3',+(ids.length<3));inc(o,'stock',stock);
  for(const p of g.players.filter(x=>x.alive)){
    const use=ids.filter(id=>(p.cards[id]||0)<D.MAX_STAR);
    inc(o,'seats');inc(o,'noTypes',+!use.length);inc(o,'under3Types',+(use.length<3));inc(o,'types',use.length);
  }
}
G.advanceRound=()=>{
  before(G.run.round+1);
  const ok=advanceRound(),g=G.run;
  if(g.round>=13){
    const p=g.players[0],o=at(g.round),can=G.canDraw(), buy=g.shop.items.some((_,i)=>G.canBuyShopItem(i).ok);
    const enough=p.gold>=G.drawCostNow(p);
    const blocked=!can.ok&&enough;
    inc(o,'p');inc(o,'pNoDraw',+blocked);inc(o,'pNoDrawOrBuy',+(blocked&&!buy));
    inc(o,'pGoldBefore',p.gold);inc(o,'pNoItems',+!g.shop.items.length);
    if(g.round===16&&blocked&&!buy&&!r.example)r.example={seed:g.seed,hero:p.heroId,gold:p.gold,
      items:g.shop.items.length,pool:G.poolSummary().left,reason:can.why};
  }
  return ok;
};
G.continueTournamentStep=()=>{
  before((G.run.simRound||G.run.playerExitRound||G.run.round)+1);
  return continueTournamentStep();
};
G.enterPairing=()=>{
  const g=G.run;
  if(g.round>=13){
    const o=at(g.round);
    inc(o,'pDraws',g.drawsUsed);inc(o,'pGoldAfter',g.players[0].gold);
  }
  return enterPairing();
};
for(let i=0;i<n;i++){
  play(i);
  r.playerTop4+=+(G.run.players[0].rank<=4);r.playerWon+=+(G.run.championId===0);
}
Object.assign(r,{anyMaxed:stats.endMaxedAny,playerMaxed:stats.endPlayerMaxed,fights:stats.pvpBattles,
  exitRoundSum:stats.playerExitRounds.reduce((a,b)=>a+b,0),pve:stats.rewardTiers});
if(!cap){
  const base=JSON.parse(fs.readFileSync(new URL('./'+style+'-'+seed+'-'+n+'.json',import.meta.url)));
  assert.equal(base.schedule.r16,at(16).tournaments);
  assert.equal(base.economy.playerWins,r.playerWon);
  assert.equal(Object.values(base.rounds).reduce((s,o)=>s+o.fights,0),r.fights);
  for(const i of [13,14,15,16]){
    assert.equal(base.rounds[i].pShops,at(i).p);
    assert.equal(base.rounds[i].draws,at(i).pDraws);
  }
}
fs.writeFileSync(new URL('./pool-'+style+'-'+seed+'-'+n+'-'+cap+'.json',import.meta.url),JSON.stringify(r,null,2)+'\n');
console.log(style,cap,r.anyMaxed,r.playerMaxed,r.rounds[16]);
