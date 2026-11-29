const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const calculator = require('../web/calculator-core.js');

test('optional browser model can prioritize a verified topic without supplying figures', async () => {
  const nodes = new Map(), events = new Map();
  const document = {querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {addEventListener(_,handler){ this.click=handler; }});
    return nodes.get(selector);
  }};
  const window = {addEventListener:(event,handler)=>events.set(event,handler), LiquidityCalculator:calculator};
  let prompted, destroyed = 0, response = '{"topic":"spread"}';
  const LanguageModel = {
    availability:async()=> 'available',
    create:async()=>({prompt:async(text,{responseConstraint})=>{
      prompted = text;
      assert.ok(responseConstraint.properties.topic.enum.includes('spread'));
      return response;
    },destroy(){destroyed++;}}),
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/manual-ai.js'),'utf8'),
    {document,window,LanguageModel,AbortController});
  await new Promise(resolve=>setImmediate(resolve));
  const button = document.querySelector('#manual-ai-run');
  const output = document.querySelector('#manual-ai-output');
  assert.equal(button.disabled,true);
  const result = {symbol:'FPT SECRET MARKER',bid_depth_vnd:'200',ask_depth_vnd:'101',
    spread_bps:'99.502487',imbalance:'0.328903',levels:{bid:1,ask:1}};
  events.get('manual-result-change')({detail:result});
  assert.equal(button.disabled,false);
  await button.click();
  assert.equal(destroyed,1);
  assert.equal(output.hidden,false);
  assert.match(output.textContent,/99,5025 bps/);
  assert.doesNotMatch(prompted,/SECRET MARKER/);
  events.get('manual-result-change')({detail:result});
  response = '{"topic":"buy now"}';
  await button.click();
  assert.equal(output.hidden,true);
  assert.equal(destroyed,2);
});
