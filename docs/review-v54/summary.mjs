// 在根目录执行 node docs/review-v54/summary.mjs。加 --rerun 复跑当前规则，保留历史数据。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {start} from './runner.mjs';
const sets=[[20261227,'keep'],[19393931,'balanced'],[78234711,'focus']];
const caps=[0,7,10,68], n=160;
const file=name=>new URL(name,import.meta.url);
if(process.argv.includes('--rerun')){
  // v54 已经在正式对局里退牌，不能再叠加早期实验或覆盖 v53 的对照组。
  if(start(1,sets[0][0],sets[0][1]).D.CONFIG.returnLimit){
    execFileSync(process.execPath,[fileURLToPath(file('../../tests/sim_v54.mjs')),String(n)],{stdio:'inherit'});
    console.log('下列数据为修复前的 v53 对照组');
  }else{
    for(const [seed,style] of sets){
      for(const [name,...args] of [['audit'],['checks'],['hunt'],...caps.map(cap=>['market',cap])]){
        execFileSync(process.execPath,[fileURLToPath(file(name+'.mjs')),n,seed,style,...args].map(String),{stdio:'inherit'});
      }
    }
  }
}
function add(total,values){
  for(const [k,v] of Object.entries(values)){
    if(['example','examples','seed','cap','style'].includes(k))continue;
    if(typeof v==='number')total[k]=(total[k]||0)+v;
    else if(v&&typeof v==='object')add(total[k]??={},v);
  }
  return total;
}
function sum(prefix='',suffix=''){
  return sets.map(([seed,style])=>JSON.parse(fs.readFileSync(file(prefix+style+'-'+seed+'-'+n+suffix+'.json'),'utf8'))).reduce(add,{});
}
const base=sum(), split=sum('split-'), hunt=sum('hunt-');
const rounds=Object.values(base.rounds),all=rounds.reduce(add,{}), trial=Object.values(base.trials).reduce(add,{});
assert.equal(hunt.sides,base.main.hunt.ready);
assert.equal(hunt.activated,base.main.hunt.trigger);
const missing=Object.values(hunt.missReasons).reduce(add,{});
assert.equal(missing.loss,split.hunt.miss_lose);
assert.equal(missing.win,split.hunt.miss_win);
assert.equal(Object.values(base.heroes).reduce((n,h)=>n+h.top4,0),base.n*4);
console.log('比赛',base.n,'擂台',all.fights,'试炼',trial.fights,'玩家试炼',trial.p);
console.table({all,early:rounds.slice(0,4).reduce(add,{}),late:rounds.slice(12).reduce(add,{})});
console.table(base.heroes);
console.log('经济',base.economy,'配对',base.schedule);
console.table(caps.map(cap=>{
  const p=sum('pool-','-'+cap),r=p.rounds[16];
  assert.equal(p.n,base.n);
  if(cap===0)assert.equal(p.fights,all.fights);
  return {cap,finals:r.tournaments,empty:r.empty,none:r.noTypes+'/'+r.seats,under3:r.under3Types+'/'+r.seats,
    blocked:r.pNoDrawOrBuy+'/'+r.p,anyMax:p.anyMaxed,playerMax:p.playerMaxed,short:p.short+'/'+p.late};
}));
console.table(Object.entries(base.trials).map(([round,t])=>({round,all:t.fights,cleared:t.clear,seats:t.p,
  playerClear:t.pClear,focusClear:t.focus4?.clear,better:t.focus4?.up,worse:t.focus4?.down})));
console.table(base.main);
console.table(hunt.missReasons);
console.log('追猎',split.hunt,'提前至 65%',split.hunt65,'其他伤害来源',hunt.otherSources);
