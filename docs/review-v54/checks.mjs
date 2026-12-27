// node docs/review-v54/checks.mjs [160 20261227 keep]
// 无参数只跑边界复现。加参数时重放一批，按当场胜负看哪些合招在终局前没兑现。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {start} from './runner.mjs';
const n=+process.argv[2]||0,seed=+process.argv[3]||20261227,style=process.argv[4]||'keep';
const {E,G,D,play}=start(n||1,seed,style);
function battle(heroId,cards){
  const left=E.makeHeroSpec('left',{heroId,cards,treasures:[]});
  const right=E.makeHeroSpec('right',{heroId:'deepseek',cards:{},treasures:[]});
  return new E.Battle({mode:'pvp',round:12,seed:94,left:[left],right:[right]});
}
if(!n){
  let choice=1;
  E.randSeed=()=>choice;
  for(;choice<10000;choice++){
    const g=G.newRun('kimi');
    if(g.ultimates.heal==='h8'&&g.ultimates.dodge==='d8'&&g.ultimates.time==='time_A')break;
  }
  assert(choice<10000);
  const b=battle('kimi',{h8:3,d8:3,time_A:3}), u=b.units[0];
  u.hp=0;b._handleDeath(u,b.units[1],[]);
  const hp=u.hp,heal=b.healUnit(u,10,u,'regen',[]);
  console.log('三系终极共存的开局种子',choice,'复活上限 / 实际生命 / 治疗10后 / 有效治疗',u.maxHp,hp,u.hp,heal);
  const q=battle('qwen',{m1:1,m2:1,m3:1,m7:1});
  q.castUlt(q.units[0],[]);
  console.log('通义灵蝶位置',q._ownerButterflies(q.units[0]).map(x=>x.slot));
  console.log('第16轮无宝物败扣、携带服务器灭火器败扣',E.lossDamage(16,{cards:{},treasures:[]}),E.lossDamage(16,{cards:{},treasures:['t28']}));
  // 固定生命与伤害，隔离「追猎主修 × 普攻副修」和四件追猎自带的追击。
  function threshold(cat,damage,{thorns=0,shield=0}={}){
    const left=E.makeHeroSpec('left',{heroId:'grok',cards:{j1:1,j2:1,j3:1,j4:1,b1:1,b2:1,b3:1},treasures:[]},
      {mainArch:'hunt',secondArch:'basic'});
    const right=E.makeHeroSpec('right',{heroId:'deepseek',cards:{},treasures:[]});
    const f=new E.Battle({mode:'pvp',round:7,seed:123,left:[left],right:[right]});
    const [a,d]=f.units,ev=[];
    a.stats.huntStrike=0;d.hp=d.maxHp=1000;d.stats.armorPct=0;d.shield=shield;
    if(thorns){a.hp=1;d.stats.thornsPct=thorns}
    const hit=(category,n)=>f._strike(a,d,0,{category,flatOverride:n,canCrit:false,canDodge:false},ev);
    const times=()=>ev.filter(e=>e.type==='combo'&&e.source===a.uid).length;
    if(cat==='poison')f.applyDamage(null,d,damage,{category:cat,trueDamage:true},ev);
    else hit(cat,damage);
    const initial=times();
    if(a.alive&&d.alive)hit('basic',10);
    return [initial,times()];
  }
  for(const cat of ['basic','extra','ult']){
    assert.deepEqual(threshold(cat,499),[0,1]);
    assert.deepEqual(threshold(cat,500),[1,1]);
    assert.deepEqual(threshold(cat,501),[1,1]);
    assert.deepEqual(threshold(cat,1000),[0,0]);
  }
  assert.deepEqual(threshold('poison',520),[0,1]);
  assert.deepEqual(threshold('basic',500,{thorns:.05}),[0,0]);
  assert.deepEqual(threshold('basic',500,{shield:10}),[0,1]);
  console.log('PASS · 追猎合招 15 组临界用例，含持续伤害、反伤、护盾与一次性触发');
}else{
  // 只在另一个内存引擎提前追猎主修的合招，保留单卡追击、副修效果的半血条件。
  const engine=fs.readFileSync('js/engine.js','utf8');
  const gate="target.hp<=target.maxHp*.5 && res.dealt>0";
  const hit="if (st.huntStrike && target.alive && !target.hunted)";
  assert.equal(engine.split(gate).length,2);
  assert.equal(engine.split(hit).length,2);
  const alt={DATA:D};
  vm.runInNewContext(engine.replace(gate,"target.hp<=target.maxHp*.65 && res.dealt>0")
    .replace(hit,"if (target.hp<=target.maxHp*.5 && st.huntStrike && target.alive && !target.hunted)"),alt);
  const sim=E.simulateBattle,out={hunt:{win:0,lose:0},all:{},any:{},extra:{},hunt65:{}};
  const add=(o,k)=>o[k]=(o[k]||0)+1;
  const status=c=>c.at==null?'miss':c.pending?'pending':(c.second==='shield'?c.absorbed>0:c.amount>0||c.energy>0)?'used':'zero';
  E.simulateBattle=setup=>{
    const r=sim(setup);
    if(setup.mode!=='pvp')return r;
    const changed=[r.left,r.right].some(s=>s.combo?.main==='hunt')&&alt.ENGINE.simulateBattle(setup);
    if(changed)add(out.hunt65,'fights');
    for(const side of ['left','right']){
      const c=r[side].combo;
      if(!c)continue;
      const result=r.winner===side?'win':'lose';
      const stage=status(c);
      add(out.all,stage+'_'+result);
      if(c.main==='hunt'){
        add(out.hunt,result);add(out.hunt,stage+'_'+result);
        add(out.hunt65,status(changed[side].combo));
        add(out.hunt65,result+'To'+(changed.winner===side?'Win':'Loss'));
      }
      if(c.at==null&&c.progress>=D.COMBO[c.main].at)add(out.any,c.main);
      if(c.main==='shield'&&c.at==null)add(out.extra,'shield_miss_'+result);
      if(c.main==='basic'&&c.at==null)add(out.extra,'basic_miss_'+result);
    }
    return r;
  };
  for(let i=0;i<n;i++)play(i);
  const base=JSON.parse(fs.readFileSync(new URL('./'+style+'-'+seed+'-'+n+'.json',import.meta.url)));
  assert.equal(out.hunt.win+out.hunt.lose,base.main.hunt.ready);
  fs.writeFileSync(new URL('./split-'+style+'-'+seed+'-'+n+'.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
  console.log(out);
}
