import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';

// 在项目根目录运行。使用原测试的开局、选牌、续算和统计，跳过批量执行与文件输出段。
const mc=fs.readFileSync('tests/mc_v52.mjs','utf8');
const prefix=mc.slice(mc.indexOf('const games ='),mc.indexOf('for (let i = 0; i < games; i++)'));
assert(prefix.includes('function playGame('));
const makeRunner=new Function('fs','vm','path','process',prefix+
  '\nreturn {G,E,D,stats,play(i){if(i%8===0)seed0=(SEED_BASE+i*7919)>>>0;playGame(i)}}');
export function start(n,seed,style){
  assert(n>0 && Number.isSafeInteger(n) && Number.isSafeInteger(seed));
  assert(['keep','focus','balanced'].includes(style));
  return makeRunner(fs,vm,path,{cwd:()=>process.cwd(),argv:['','',n,'',seed,style]});
}
