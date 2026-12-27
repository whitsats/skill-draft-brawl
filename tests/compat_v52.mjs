// 从 Git 中的原版 v52 创建真实待选存档，对比新旧两套代码的逐轮结果。
// 在仓库根目录运行 node tests/compat_v52.mjs。测试全程使用内存存档。
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const data={};
function rig(old){
  const env={console,localStorage:{getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v,removeItem:k=>delete data[k]}};
  env.window=env;
  vm.createContext(env);
  for(const f of (old?['data','engine','game']:['data','trials','engine','game'])){
    const src=old?execFileSync('git',['show','17087937dd0dfd80d4d0559d3329aff8a13f12d6:js/'+f+'.js'],{encoding:'utf8'}):fs.readFileSync('js/'+f+'.js','utf8');
    vm.runInContext(src,env,{filename:f+'.js'});
  }
  return env;
}
const old=rig(true),cur=rig(false),G0=old.GAME,G=cur.GAME;
function play(g,e){
  const r=g.run;
  if(r.phase==='pve')g.finishPve(e.simulateBattle(g.getPveBattle()));
  if(r.phase==='treasure')g.pickTreasure(r.treasureOffer[0]);
  while(g.canDraw().ok){const o=g.attemptDraw();assert.ok(o.ok);assert.ok(g.pickOffer(o.offer[0]).ok)}
  assert.ok(g.enterPairing());
  if(g.playerPair()){
    assert.ok(g.startPvpBattle());
    const result=e.simulateBattle(g.getPvpBattle());
    g.resolveRound(result.playerWon,result);
  }else g.resolveRound(null,null);
  assert.equal(r.phase,'summary');
  if(!r.tournamentOver)assert.ok(g.advanceRound());
}
for(const seed of [20261225,1234,911,5]){
  G0.init();old.ENGINE.randSeed=()=>seed;
  const was=G0.newRun('kimi');
  assert.ok(G0.draftPick(was.opened[0]).ok);
  assert.ok(G0.finishDraft());
  const pick=G0.attemptDraw();assert.ok(pick.ok);
  const snap=JSON.parse(data.xjdl_run_v1);
  G.init();
  assert.equal(cur.DATA.CONFIG.maxRounds,14);
  assert.ok(cur.DATA.CONFIG.legacy);
  assert.deepEqual(JSON.parse(JSON.stringify(G.run)),{...snap,players:snap.players.map(p=>({...p,secondSwitched:false}))});
  for(const g of [G,G0])assert.ok(g.pickOffer(pick.offer[0]).ok);
  function snapshot(r) {
    return JSON.parse(JSON.stringify({
      rng:r.rngState, round:r.round, phase:r.phase, offer:r.drawOffer, pool:r.pool, shop:r.shop,
      players:r.players.map(p=>[p.heroId,p.mainArch,p.secondArch,p.gold,p.hp,p.cards,p.treasures,p.wins]),
      ranking:r.ranking, champion:r.championId, finished:r.tournamentFinished,
    }));
  }
  let checked=0;
  assert.deepEqual(snapshot(G.run),snapshot(was));
  while(!was.tournamentOver){
    assert.ok(++checked<=14);
    play(G,cur.ENGINE);
    play(G0,old.ENGINE);
    assert.deepEqual(snapshot(G.run),snapshot(was),'seed '+seed+' round '+checked);
  }
  G.finishTournament();
  G0.finishTournament();
  assert.ok(G.run.tournamentFinished && G.run.tournamentEndRound<=14);
  assert.deepEqual(snapshot(G.run),snapshot(was));
  G.newRun('kimi');
  assert.equal(cur.DATA.CONFIG.maxRounds,16);
  assert.ok(!cur.DATA.CONFIG.legacy);
  assert.equal(G.run.version,9);
  console.log('PASS · v52 存档 '+seed+'，玩家参赛 '+checked+' 轮，最终排名与原版一致，新开局恢复 16 轮制');
}
