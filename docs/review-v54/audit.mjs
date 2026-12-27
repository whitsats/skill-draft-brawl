// 在仓库根目录运行 node docs/review-v54/audit.mjs 120 20261227 keep
// 复用仓库的开局、选牌策略、赛制与续算。附加试战只读战前配置，不写回对局。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {start} from './runner.mjs';

const n=Number(process.argv[2]||120), seed=Number(process.argv[3]||20261227), style=process.argv[4]||'keep';
const {G,E,D,stats,play}=start(n,seed,style);
const report={n,seed,style,rounds:{},heroes:{},trials:{},main:{},second:{},schedule:{},economy:{},example:{}};
function inc(o,k,v=1){o[k]=(o[k]||0)+v}
function row(o,k){return o[k]??={}}
const {schedule:s,economy:e}=report;
const sim=E.simulateBattle;
let seen,prev,lastBye,seatByes,prevOpp;

function extraTrial(setup,option){
  const b=new E.Battle(setup), choose=b.chooseTarget.bind(b);
  const boss=b.trial.boss;
  // 只改变英雄和召唤物通过 chooseTarget 选择的目标。固定目标、全体及随机技能沿用原行为。
  if(option>0)b.chooseTarget=(u,ev)=>{
    if(u.side==='left'&&b.time<=option&&boss.alive){
      if(u.lastTargetUid!==boss.uid){u.rampStacks=0;u.lastTargetUid=boss.uid}
      return boss;
    }
    return choose(u,ev);
  };
  const windows={};
  while(!b.finished){
    b.step(E.STEP_DT,true);
    if(b.round===6 && option===0 && !b.finished && boss.alive){
      for(const t of [6,8,10,12])if(windows[t]==null && b.time+1e-8>=t && boss.frozenUntil<=b.time)
        windows[t]=b.trial.foes.slice(1).some(x=>x.alive);
    }
  }
  return {r:b.result,windows};
}
function trial(setup,res){
  const r=setup.round, t=res.trial, o=row(report.trials,r), f=t.stats;
  inc(o,'fights');inc(o,'clear',+t.clear);inc(o,'duration10',Math.round(10*res.duration));
  inc(o,'heroDead',+!res.left.survived);
  for(const k of ['started','blades','mirrors','turned','shots','breaks','delays']){
    inc(o,k+'Battles',+(f[k]>0));inc(o,k+'Count',f[k]);
  }
  if(!setup.left[0].player)return;
  inc(o,'p');inc(o,'pClear',+t.clear);inc(o,'pStage'+t.stage);
  inc(o,'pDuration10',Math.round(10*res.duration));
  if(r===3)return;
  if(r===6){
    const {r:copy,windows}=extraTrial(setup,0);
    assert.deepEqual(copy,res);
    for(const k of [6,8,10,12])inc(o,'pGuards'+k,+!!windows[k]);
  }
  for(const sec of [4,45]){
    const alt=extraTrial(setup,sec).r.trial, a=row(o,'focus'+sec);
    inc(a,'clear',+alt.clear);
    inc(a,alt.stage>t.stage?'up':alt.stage<t.stage?'down':'same');
    inc(a,'toClear',+(!t.clear&&alt.clear));inc(a,'lostClear',+(t.clear&&!alt.clear));
    const tag=r+'-'+sec+'-'+(alt.stage>t.stage?'up':'down');
    if(alt.stage!==t.stage && !report.example[tag])report.example[tag]={
      gameSeed:G.run.seed,hero:setup.left[0].heroId,base:t.stage,alt:alt.stage,
      hp:[t,alt].map(x=>Math.ceil(x.ratio*1000)/10),enemies:setup.right.map(m=>m.mobId)
    };
  }
}
function pvp(setup,res){
  const o=row(report.rounds,setup.round);
  inc(o,'fights');inc(o,'duration10',Math.round(10*res.duration));inc(o,'under5',+(res.duration<5));
  inc(o,'over20',+res.sudden);inc(o,'timeouts',+res.timedOut);
  if(setup.left[0].player)inc(o,'pFights');
  const gp=setup.left[0].heroId==='chatgpt'?'left':setup.right[0].heroId==='chatgpt'?'right':'';
  if(gp){inc(o,'gpt');inc(o,'gptWins',+(res.winner===gp))}
  const ready=['left','right'].filter(side=>res[side].combo);
  if(!ready.length)return;
  inc(o,'withCombo');
  const without=sim({...setup,left:[{...setup.left[0],secondArch:null}],right:[{...setup.right[0],secondArch:null}]});
  inc(o,'changed',+(without.winner!==res.winner));
  for(const side of ready){
    const c=res[side].combo, p=setup[side][0], triggered=c.at!=null;
    // 只统计战报数值。灵蝶能挡刀、充能可能赶不上下一次施法，不能由数值判定真实收益。
    const positive=triggered&&!c.pending&&(c.second==='shield'?c.absorbed>0:c.amount>0||c.energy>0);
    for(const a of [o,row(report.main,c.main),row(report.second,c.second)]){
      inc(a,'ready');inc(a,'trigger',+triggered);inc(a,'pending',+c.pending);
      inc(a,'positive',+positive);inc(a,'pReady',+p.player);inc(a,'pTrigger',+(p.player&&triggered));
    }
    if(c.second==='econ'&&p.gold<10)inc(report.second.econ,'poor');
  }
}
E.simulateBattle=(setup)=>{
  const res=sim(setup);
  if(setup.mode==='pve')trial(setup,res);else pvp(setup,res);
  return res;
};

function schedule(round,pairs,bye){
  const active=pairs.length*2+Number(bye!=null);
  if(bye!=null){
    inc(s,'byes');inc(s,'backToBackByes',+(bye===lastBye));
    const ids=pairs.flatMap(p=>[p.a,p.b]).concat(bye);
    inc(s,'notLeastByes',+(seatByes[bye]>Math.min(...ids.map(i=>seatByes[i]))));
    seatByes[bye]++;
  }
  lastBye=bye;
  const now=new Map();
  for(const {a,b} of pairs){
    const repeated=prev.get(a)===b;
    if(active>=4){
      inc(s,'pairs4plus'); inc(s,'immediate4plus',+repeated);
      if(repeated)seen.repeat=true;
      if(a===0||b===0){
        inc(s,'playerPairs4plus');inc(s,'playerImmediate4plus',+repeated);
        if(repeated)seen.pRepeat=true;
      }
    }
    if(a===0||b===0){
      const opp=a||b;
      if(active>=4 && repeated && prevOpp===opp)seen.triple=true;
      prevOpp=prev.get(0);
    }
    now.set(a,b);now.set(b,a);
  }
  prev=now;
  if(round===16){
    inc(s,'r16');inc(s,'r16Bye',+(bye!=null));inc(s,'r16Active'+active);
    const r=G.run, champ=r.ranking[0], pair=pairs.find(p=>p.a===champ||p.b===champ);
    const how=champ===bye?'Bye':pair.winner===champ?'Win':'Loss';
    inc(s,'champ'+how);
    inc(s,'moreThanOne',+(r.players.filter(p=>p.alive).length>1));
    const [x,y]=r.ranking.map(i=>r.players[i]);
    inc(s,'hpTie',+(x.hp===y.hp));inc(s,'seatTie',+(x.hp===y.hp&&x.maxHp===y.maxHp));
    if(how!=='Win'&&!report.example['champ'+how])report.example['champ'+how]={
      gameSeed:r.seed,hero:r.heroId,champ,bye,match:pairs.map(p=>[p.a,p.b,p.winner]),
      top:r.ranking.slice(0,3).map(i=>[i,r.players[i].heroId,r.players[i].hp,r.players[i].maxHp])
    };
  }
}
const enter=G.enterPairing, resolve=G.resolveRound, more=G.continueTournamentStep;
G.enterPairing=()=>{
  const r=G.run,p=r.players[0],o=row(report.rounds,r.round), counts=E.archCounts(p);
  inc(o,'pShops');inc(o,'draws',r.drawsUsed);inc(o,'pGold',p.gold);
  inc(o,'types',Object.keys(p.cards).length);inc(o,'synergies',Object.values(counts).filter(x=>x>=3).length);
  inc(o,'pReadyShop',+G.comboOf(p).ready);
  inc(o,'pChoices',+(counts[p.mainArch]>=4&&r.opened.filter(a=>a!==p.mainArch&&counts[a]>=3).length>=2));
  inc(e,'draws',r.drawsUsed);inc(e,'shops');inc(e,'fullDraws',+(r.drawsUsed===5));
  return enter();
};
G.resolveRound=(...args)=>{
  const v=resolve(...args),r=G.run;
  schedule(r.round,r.pairs,r.bye);
  return v;
};
G.continueTournamentStep=()=>{
  const v=more();
  if(v)schedule(v.round,v.pairs,v.bye);
  return v;
};
for(let i=0;i<n;i++){
  seen={};prev=new Map();lastBye=null;prevOpp=null;seatByes=Array(8).fill(0);
  play(i);
  const r=G.run,p=r.players[0];
  assert.deepEqual(seatByes,Array.from(r.players,x=>x.byes));
  inc(s,'repeatGames',+!!seen.repeat);inc(s,'pRepeatGames',+!!seen.pRepeat);inc(s,'pTriple',+!!seen.triple);
  inc(s,'multiByeGames',+(Math.max(...seatByes)>1));
  inc(e,'playerWins',+(p.rank===1));inc(e,'playerTop4',+(p.rank<=4));inc(e,'playerR10',+(r.playerExitRound>=10));
  inc(e,'playerWishes',+!!p.wished);inc(e,'playerSecond',+!!p.secondSwitched);
  inc(e,'playerMain',+!!p.mainSwitched);inc(e,'playerGold',p.gold);inc(e,'pBuys',r.stats.shopBuys);
  for(const h of r.players){
    const o=row(report.heroes,h.heroId);
    inc(o,'champ',+(r.championId===h.id));inc(o,'top4',+r.ranking.slice(0,4).includes(h.id));
    inc(o,'r16',+((h.eliminatedRound||16)>=16));
    inc(o,'p',+h.isPlayer);
    inc(o,'pChamp',+(h.isPlayer&&r.championId===h.id));
    if(!h.isPlayer){
      inc(e,'aiR10',+((h.eliminatedRound||16)>=10));inc(e,'aiWishes',+!!h.wished);
    }
  }
}
assert.equal(Object.values(report.rounds).reduce((a,o)=>a+o.fights,0),stats.pvpBattles);
assert.equal(Object.values(report.rounds).reduce((a,o)=>a+(o.ready||0),0),stats.pairReady);
assert.equal(Object.values(report.trials).reduce((a,t)=>a+t.p,0),Object.values(stats.pve).reduce((a,t)=>a+t.n,0));
const file=new URL('./'+style+'-'+seed+'-'+n+'.json',import.meta.url);
fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
console.log(file.pathname,stats.pvpBattles,'PvP',stats.pairReady,'combo seats',s,e);
