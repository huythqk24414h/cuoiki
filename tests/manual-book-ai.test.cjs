const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const calculator = require('../web/calculator-core.js');

test('manual analysis shows execution evidence, validates the model and exports until the deadline', async () => {
  const nodes = new Map(), events = new Map();
  const element = () => ({children:[],addEventListener(_,handler){this.handle=handler;},
    append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}});
  const document = {createElement:element,querySelector:()=>({content:'a7b2c0003333'}),getElementById(id) {
    if (!nodes.has(id)) nodes.set(id,element());
    return nodes.get(id);
  }};
  const q = document.getElementById;
  q('sweep-quantity').value='1200';
  q('sweep-side').value='buy';
  const window = {addEventListener:(event,handler)=>events.set(event,handler),LiquidityCalculator:calculator};
  let prompted, copied, destroyed=0, response='{"first":"capacity","second":"spread","check":"scale_order"}';
  const LanguageModel = {
    availability:async()=> 'available',
    create:async()=>({prompt:async(text,{responseConstraint})=>{
      prompted=text;
      assert.ok(responseConstraint.properties.first.enum.includes('capacity'));
      return response;
    },destroy(){destroyed++;}}),
  };
  let now=Date.parse('2026-12-12T23:59:59+07:00');
  class Clock extends Date { static now(){return now;} }
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/manual-ai.js'),'utf8'),
    {document,window,LanguageModel,AbortController,Date:Clock,navigator:{clipboard:{writeText:async text=>{copied=text;}}}});
  await new Promise(resolve=>setImmediate(resolve));
  const button=q('manual-ai-run'), output=q('manual-ai-output');
  assert.equal(button.disabled,true);
  const levels=prices=>prices.map((price,i)=>({price:String(price),quantity:String([200,300,500][i])}));
  const payload={symbol:'FPT SECRET MARKER',event_time:'2026-11-29T10:00:00+07:00',
    bids:levels([47000,46950,46900]),asks:levels([47050,47100,47150])};
  const result={bid_depth_vnd:'46935000',ask_depth_vnd:'47115000',imbalance:'-0.001914',
    spread_vnd_per_share:'50',spread_bps:'10.632642211590'};
  events.get('manual-result-change')({detail:{payload,result}});
  assert.equal(q('manual-analysis-rows').children.length,6);
  assert.match(q('manual-analysis-lead').textContent,/Còn thiếu 200 cp/);
  assert.match(q('manual-analysis-source').textContent,/FPT SECRET MARKER.*a7b2c0003333/);
  assert.equal(button.disabled,false);
  await button.handle();
  assert.equal(destroyed,1);
  assert.equal(output.hidden,false);
  assert.equal(output.children[0].children.length,2);
  assert.match(output.children[1].textContent,/Đối chiếu tiếp/);
  assert.doesNotMatch(prompted,/SECRET MARKER/);
  await q('manual-codex-copy').handle();
  assert.match(copied,/"requested": 1200/);
  assert.doesNotMatch(copied,/SECRET MARKER/);
  const second = {...payload,symbol:'TEST-B',asks:[{price:'47050',quantity:'1250'}]};
  events.get('manual-result-change')({detail:{payload:second,result}});
  assert.match(q('manual-analysis-source').textContent,/TEST-B/);
  assert.match(q('manual-analysis-lead').textContent,/Khớp đủ tại giá tốt nhất/);
  assert.equal(output.hidden,true);
  events.get('manual-result-change')({detail:{payload,result}});
  now+=1000;
  await q('manual-codex-copy').handle();
  assert.equal(q('manual-codex-copy').hidden,true);
  q('sweep-quantity').value='300';
  q('sweep-quantity').handle();
  assert.match(q('manual-analysis-lead').textContent,/tăng chi phí 3,5442 bps/);
  response='{"first":"capacity","second":"capacity","check":"scale_order"}';
  await button.handle();
  assert.equal(output.hidden,true);
  assert.equal(destroyed,2);
});
