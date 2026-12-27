// node tests/verify_v56.mjs。模拟浏览器帧时间，真实运行战斗、演出队列与回调。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let now=0, frame, setup, result, finishes, sounds;
const noop=()=>{};
const ctx=new Proxy({createLinearGradient:()=>({addColorStop:noop}),measureText:()=>({width:20})},
  {get:(obj,key)=>obj[key]??noop});
const canvas={getContext:()=>ctx};
const env={
  console,performance:{now:()=>now},requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:noop,
  document:{createElement:()=>canvas,getElementById:id=>id==='battle-canvas'?canvas:null},
  Image:class {complete=true;naturalWidth=480;naturalHeight=480;},
  GAME:{getPvpBattle:()=>setup,getPveBattle:()=>setup,hpLabel:()=>''},
  SFX:{play(key){sounds.push([key,now])}},
};
env.window=env;
vm.createContext(env);
for(const name of ['data','trials','engine','pixel-art','battle-view']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),env,{filename:name+'.js'});
}
const {ENGINE:E,BATTLE_VIEW:V,TRIALS:T}=env;
const hero=(side,id,cards={},treasures=[])=>E.makeHeroSpec(side,{heroId:id,cards,treasures},{player:side==='left'});
const duel={seed:728,round:8,mode:'pvp',left:[hero('left','deepseek')],right:[hero('right','chatgpt')]};
function start(fight=duel,speed=1,draw=false){
  now=0;result=null;finishes=0;sounds=[];setup=fight;
  V.start({mode:setup.mode,onFinish:r=>{result=r;finishes++}});
  V.setSpeed(speed);
  V.active._noDraw=!draw;
  return V.active;
}
function step(ms=1000/60){
  assert.ok(now<110000,'演出超时');
  frame(now+=ms);
}
function verify(){
  assert.equal(finishes,1);
  assert.deepEqual(result,E.simulateBattle(setup));
  assert.equal(sounds.filter(([s])=>s==='win'||s==='lose').length,1);
  assert.equal(V.active,null);
}

{
  const a=start(duel,1,true), [left,right]=a.battle.units;
  const l=a.vis[left.uid], r=a.vis[right.uid];
  let windup=false,firstHit,castAt;
  const hits=[];
  while(V.active){
    const prevAtk=l.atk,hp=r.hp;
    step();
    if(prevAtk>0)assert.ok(l.atk<=prevAtk,'普攻未结束就重播了首帧');
    if(!firstHit&&right.hp<right.maxHp&&r.hp===right.maxHp)windup=true;
    if(!firstHit&&r.hp<hp){
      firstHit=now;
      assert.ok(r.trailHp>r.hp);
      assert.ok(sounds.some(([s,t])=>s==='hit'&&t===now));
    }
    if(l.ult&&!castAt)castAt=l.ultHitAt;
    if(castAt&&a.vt<castAt+.6&&r.hp<hp)hits.push(a.vt);
    if(!a.settling)assert.ok(!sounds.some(([s])=>s==='win'||s==='lose'));
    else assert.equal(a.dq.length,0);
  }
  verify();
  assert.ok(windup&&firstHit);
  assert.equal(hits.length,7);
  for(const [i,t] of hits.entries())assert.ok(Math.abs(t-(castAt+i*.085))<.018);
  assert.ok(now>25000&&now<28000);
  console.log('PASS · 普攻不重播、命中才扣血、DS 七连击分段、胜负晚于末击，1× 回放 '+(now/1000).toFixed(2)+' 秒');
}

for(const hz of [30,60,120]){
  const durations=[];
  for(const speed of [1,2,4]){
    const a=start(duel,speed);
    while(V.active)step(1000/hz);
    verify();
    durations.push(now/1000);
    assert.ok(a.vis.r2.hp===a.battle.units[1].hp);
  }
  const [normal,fast,faster]=durations.map(t=>t-1.64); // 扣除入场和转身
  assert.ok(Math.abs(normal-fast*2)<.3&&Math.abs(normal-faster*4)<.3);
  console.log('PASS · '+hz+' Hz，1× / 2× / 4× 含开场与结算',durations.map(t=>+t.toFixed(2)));
}
{
  const a=start();
  while(!a.dq.length)step();
  V.setPaused(true,true);
  const before=[a.elapsed,a.vt,a.battle.time,a.dq.length];
  V.setPaused(true);V.setPaused(false);V.setSpeed(4);step(3000);
  assert.deepEqual([a.elapsed,a.vt,a.battle.time,a.dq.length],before);
  V.setPaused(false,true);
  while(!a.done)step(43);
  assert.ok(!a.settling);
  V.skip();V.skip();verify();
  start();V.setPaused(true,true);V.skip();verify();
  const b=start(duel,2);
  while(!b.settling)step();
  V.skip();verify();
  console.log('PASS · 暂停、弹窗、改速、开场/末击/转身跳过，单次回调');
}
{
  const swarm={m1:3,m2:3,m3:3,m4:3,m5:3,m6:3,m7:3,m8:3,s1:3,s6:3,s7:3,s8:3};
  const army=side=>hero(side,'qwen',swarm,['t13','t29']);
  const a=start({...duel,left:[army('left')],right:[army('right')]},2);
  let peak=0;
  while(V.active){
    step();
    if(!V.active)break;
    const n=a.battle.units.filter(u=>u.alive&&u.summonType==='butterfly').length;
    if(n>peak){peak=n;assert.deepEqual(Array.from(V.layoutReport().spriteOverlaps),[])}
  }
  assert.ok(peak>=20);verify();
  console.log('PASS · 同屏 '+peak+' 只灵蝶，站位分离，伤害与离线模拟一致');
}
for(const round of [3,6,9,12]){
  const left=[hero('left','gemini',{b1:3,b2:2,b3:2,b6:2,s1:3,h8:3,d8:3})];
  const a=start({seed:3,round,mode:'pve',trial:true,left,right:T.lineup(E,round)},1);
  while(V.active){
    V.setSpeed([1,2,4][Math.floor(now/700)%3]);step(32);
  }
  verify();
  assert.equal(a.dq.length,0);
}
console.log('PASS · 四轮试炼不停切速，最终余血、奖励、战报一致');
