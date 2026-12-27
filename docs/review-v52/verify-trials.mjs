// 项目根目录运行 node docs/review-v52/verify-trials.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileFunction} from 'node:vm';
const win = {};
for (const src of ['../../js/data.js','../../js/engine.js','../../js/trials.js','cases.js']) {
  compileFunction(readFileSync(new URL(src, import.meta.url),'utf8'),['window'])(win);
}
const {TRIALS:T,ENGINE:E,TRIAL_CASES:cases} = win;
const mob=(hp,maxHp=100,shield=0)=>({hp,maxHp,alive:hp>0,shield});
win.DATA.CONFIG.legacy=true; // 历史手牌按原版 1–3 星效果验证
for (const round of [3,6,9,12]) {
  let gold=0, cards=0;
  for (const [hp,stage] of [[100,0],[70.01,0],[70,1],[35.01,1],[35,2],[10.01,2],[10,3],[.01,3],[0,4]]) {
    const p=T.score(round,[mob(hp)]);
    assert.equal(p.stage,stage);
    assert.equal(p.clear,hp===0);
    assert.ok(p.guaranteed>=gold && p.fixed>=cards);
    gold=p.guaranteed;cards=p.fixed;
    assert.ok(!p.chance || p.clear);
    assert.deepEqual(T.score(round,[mob(hp,100,70)]),p);
  }
  // Boss 低血、满血随从、阵亡随从。分母必须保留全部敌人。
  const group=[mob(700,8000),mob(100,1000),mob(0,1000)];
  const r=T.score(round,group);
  assert.equal(r.ratio,.08);
  assert.equal(r.stage,3);
  assert.deepEqual(r,T.score(round,group.slice().reverse()));
  assert.equal(T.score(round,[mob(0,8000),mob(1000,1000),mob(1000,1000)]).stage,2);
  group[0].hp=3600;
  assert.equal(T.score(round,group).stage,1,'回血后必须按实际结算血量分档');
}
for (const round of [6,9,12]) {
  const {hero, data:[seed,gold,mainArch,cards,treasures],stage}=cases[round];
  const left=[E.makeHeroSpec('left',{heroId:hero,cards,treasures},{gold,mainArch,player:true})];
  const sample={round,seed,left};
  const fight=T.create(E,sample);
  const initial=fight.award();
  const ownHp=fight.hero.hp;
  fight.hero.hp=1;
  assert.deepEqual(fight.award(),initial);
  fight.hero.hp=ownHp;
  while (!fight.b.finished) fight.step(true);
  const result=fight.outcome();
  assert.deepEqual(result,T.test(E,sample),'播放和跳过必须结算相同');
  assert.equal(result.stage,stage);
  assert.equal(result.win,false);
  const payout=fight.award();
  for (const hp of [0,1,ownHp/2,ownHp]) {
    fight.hero.hp=hp;fight.hero.alive=hp>0;
    assert.deepEqual(fight.award(),payout,'英雄血量影响了掉落');
  }
  assert.ok(payout.hp>0);
  if(round!==6)assert.ok(fight.foes.find(u=>u.mobId==='m429'));
  // 怪物全灭时同归于尽也拿清场奖励，战绩仍为失败。
  for (const u of fight.foes) {u.hp=0;u.alive=false}
  const cleared=fight.award();
  fight.hero.hp=0;fight.hero.alive=false;
  assert.equal(fight.outcome().win,false);
  assert.deepEqual(fight.award(),cleared);
  assert.equal(cleared.stage,4);
  console.log('R'+round, 'HP',payout.hp+'/'+payout.maxHp, 'stage',stage,'gold',payout.guaranteed,'cards',payout.fixed);
}
console.log('PASS: 4 rounds, 5 reward tiers, 3 battle samples');
