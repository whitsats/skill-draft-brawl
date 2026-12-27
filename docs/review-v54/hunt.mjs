// node docs/review-v54/hunt.mjs 160 20261227 keep
// 在独立的内存副本里追加攻击结算观测点，并同原引擎逐场对账。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {start} from './runner.mjs';
const n=+process.argv[2],seed=+process.argv[3],style=process.argv[4];
const {E,D,play}=start(n,seed,style);
const original=fs.readFileSync('js/engine.js','utf8');
const line="if (attacker.kind==='hero' && attacker.alive && attacker.hp>0 && target.alive && target.hp>0";
assert.equal(original.split(line).length,2);
const sandbox={DATA:D};
vm.runInNewContext(original.replace(line,`
  if (ev) ev.push({type:'strikeEnd',source:attacker.uid,target:target.uid,at:t,
    sourceUp:attacker.alive&&attacker.hp>0,targetUp:target.alive&&target.hp>0,
    hpAfter:target.hp,category:cat,amount:res.dealt});
  `+line),sandbox);

const out={battles:0,sides:0,activated:0,missed:0,missReasons:{},otherSources:{},examples:{}};
const sim=E.simulateBattle;
function inspect(setup,actual){
  const b=new sandbox.ENGINE.Battle(setup),events=[];
  const heroes=b.units.filter(x=>x.kind==='hero');
  while(!b.finished)events.push(...b.step(E.STEP_DT,false));
  assert.equal(JSON.stringify(b.result),JSON.stringify(actual),'播放与静默结算不一致');
  out.battles++;
  for(const me of heroes){
    const c=actual[me.side].combo;
    if(c?.main!=='hunt')continue;
    out.sides++;
    const foe=heroes.find(h=>h!==me);
    const direct=e=>e.source===me.uid&&['basic','extra','ult'].includes(e.category);
    const half=e=>e.hpAfter>0&&e.hpAfter/foe.maxHp<=0.5;
    const vs=events.filter(e=>e.target===foe.uid&&e.amount>0);
    const hits=vs.filter(e=>e.type==='strikeEnd'&&direct(e));
    const damage=vs.filter(e=>e.type==='damage');
    const allowed=hits.find(e=>e.sourceUp&&e.targetUp&&half(e));
    const signals=events.filter(e=>e.type==='combo'&&e.source===me.uid);
    assert.equal(signals.length,allowed?1:0,JSON.stringify({seed:setup.seed,side:me.side,allowed,signals}));
    assert.equal(signals[0]?.at,allowed?.at);
    assert.equal(c.at,allowed?Math.round(allowed.at*10)/10:null);
    if(allowed){out.activated++;continue}
    out.missed++;
    const other=damage.find(half);
    const cause=hits.some(e=>half(e)&&!e.sourceUp)?'attackerDown':
      damage.some(e=>direct(e)&&half(e))?'changedBeforeCheck':
      damage.some(e=>direct(e)&&e.hpAfter<=0)?'directToZero':
      other?'otherHalf':damage.some(e=>e.hpAfter<=0)?'otherToZero':'neverHalfAfterDamage';
    const row=out.missReasons[cause]??={win:0,loss:0};
    row[actual.winner===me.side?'win':'loss']++;
    if(cause==='otherHalf'){
      const src=b.units.find(x=>x.uid===other.source);
      const k=src?.kind==='summon'?'summon':other.category;
      out.otherSources[k]=(out.otherSources[k]||0)+1;
    }
    out.examples[cause]??={round:setup.round,battleSeed:setup.seed,hero:me.heroId,enemy:foe.heroId,
      lowestHpPercentAfterDamage:Math.round(1000*Math.min(1,...damage.map(e=>e.hpAfter/foe.maxHp)))/10};
  }
}
E.simulateBattle=setup=>{
  const r=sim(setup);
  if(setup.mode==='pvp'&&[r.left,r.right].some(s=>s.combo?.main==='hunt'))inspect(setup,r);
  return r;
};
for(let i=0;i<n;i++)play(i);
const base=JSON.parse(fs.readFileSync(new URL('./'+style+'-'+seed+'-'+n+'.json',import.meta.url)));
assert.equal(out.sides,base.main.hunt.ready);
assert.equal(out.activated,base.main.hunt.trigger);
fs.writeFileSync(new URL('./hunt-'+style+'-'+seed+'-'+n+'.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
console.log(style,out);
