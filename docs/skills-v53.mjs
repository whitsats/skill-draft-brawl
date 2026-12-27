// 在仓库根目录运行 node docs/skills-v53.mjs，更新当前技能成长说明。
import {readFileSync, writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const ctx={window:{}};
runInNewContext(readFileSync(new URL('../js/data.js',import.meta.url),'utf8'),ctx);
const D=ctx.window.DATA;
const ids=[...D.ARCH_IDS,'neutral'];
const lines=[
  '# v53 技能成长明细',
  '',
  '[改动总账与逐轮概率](./改动总账-v53.md)　｜　[游戏内图鉴](../index.html)　｜　[独立演练](../practice.html)',
  '',
  '共 '+D.CARDS.length+' 种技能。首开为最早抽取轮次。每局开 8 系，每系的 3 张 UR 只启用 1 张。普通获取同名牌升到 3★，流派满阶后可消耗 4 金和 1 份同系库存升档。中立不参与羁绊和升档。',
  '',
  '**1★ 列出完整效果，后续星级只列变动词条的当前总值。** 未列出的效果沿用前一星。数值为技能面板值，未叠加英雄、羁绊、宝物和战斗中的属性上限。',
  '',
  ids.map(id=>'['+D.ARCHS[id].name+'](#'+D.ARCHS[id].name+')').join(' · '),
];
const cell=x=>String(x).replaceAll('|','｜').replaceAll('\n',' ');
function addRow(row){lines.push('| '+row.map(cell).join(' | ')+' |')}
for(const id of ids){
  const a=D.ARCHS[id],sg=D.SYNERGIES[id];
  lines.push('','## '+a.name,'',a.desc,'');
  if(sg){
    lines.push('- 主修在「'+D.comboTrigger(id)+'」时发动合招。作为副修时，'+D.COMBO[id].effect+'。');
    for(const s of sg.steps)lines.push('- '+s.need+' 种「'+s.name+'」　'+s.desc);
    lines.push('- 满阶「'+sg.awaken.name+'」　'+sg.awaken.desc);
    lines.push('- 溢出首层　'+sg.overflow.desc+'。其余每层按首层的 60% 结算。','');
  }
  const stars=sg?5:3;
  const header=['技能与分类','品级','首开',...Array.from({length:stars},(_,i)=>i+1+'★')];
  addRow(header);addRow(header.map(()=>'---'));
  for(const c of D.CARDS.filter(c=>c.arch===id).sort((a,b)=>a.unlock-b.unlock)){
    const row=['**'+c.name+'**<br>'+c.tags.join(' · '),c.grade,c.unlock,c.desc(1)];
    for(let star=2;star<=stars;star++){
      const prev=c.fx(star-1),fx=c.fx(star);
      const changes=Object.entries(fx).filter(([key,value])=>prev[key]!==value);
      const desc=D.fxText(Object.fromEntries(changes));
      assert.ok(desc,c.name+' '+star+'★ 没有可显示的成长');
      row.push(desc);
    }
    addRow(row);
  }
}
lines.push('','由 [生成脚本](./skills-v53.mjs) 读取 [技能定义](../js/data.js) 生成。修改技能后在仓库根目录运行 `node docs/skills-v53.mjs` 更新。','');
const target=new URL('./技能成长明细-v53.md',import.meta.url);
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8').replaceAll('\r\n','\n'),lines.join('\n'));
else writeFileSync(target,lines.join('\n'));
console.log('v53 · '+D.CARDS.length+' 种技能，'+D.ARCH_IDS.length+' 系与中立');
