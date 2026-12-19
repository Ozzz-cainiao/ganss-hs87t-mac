// Run the actual browser adapter and editor together, without a physical keyboard.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sources = ['studio/ui/keys','studio/ui/model','web/hid','web/browser','studio/ui/app'];
const nodes = new Map();
const el = id => {
  if (!nodes.has(id)) nodes.set(id, {
    showModal(){this.open=true;}, close(){this.open=false;}
  });
  return nodes.get(id);
};
let chooser, downloaded, welcome=true, requested=0, selected=[];
const document = {
  addEventListener(){},getElementById:el,documentElement:{classList:{toggle(){}}},
  body:{classList:{remove(){welcome=false;}}},
  createElement(tag){
    if(tag==='input')return chooser={click(){}};
    if(tag==='a')return {click(){}};
    throw Error(tag);
  }
};
const window = {addEventListener(){}, isSecureContext:true};
const context = vm.createContext({
  document, window, Blob, isSecureContext:true, confirm:()=>true, matchMedia:()=>({matches:false}),
  navigator:{hid:{requestDevice:async()=>{requested++;return selected;}}},
  URL:{createObjectURL(blob){downloaded=blob;return 'blob:local';}},
  setInterval(){},setTimeout(fn,ms){if(ms<60000)return setTimeout(fn,ms);},clearTimeout
});
const run = code=>vm.runInContext(code,context);
const tick = ()=>new Promise(resolve=>setImmediate(resolve));
for(const f of sources)run(fs.readFileSync(f+'.js','utf8'));
const send = window.HS87TWeb.send;
async function load(value){
  send('import');
  chooser.files=[{size:128,text:async()=>JSON.stringify(value)}];
  await chooser.onchange();
}
(async()=>{
  assert.equal(requested,0);
  assert.equal(welcome,true);
  el('write').onclick();
  assert.equal(JSON.parse(await downloaded.text()).format,'HS87T-preview-1');
  await load({format:'wrong'});
  assert.match(el('modalBody').innerHTML,/有效 JSON/);
  assert.equal(welcome,true);
  const bank=run("const bank=blank();applyPreset(bank,'spaces');applyPreset(bank,'mac');bank");
  await load({format:'HS87T-V122-1',name:'Example',bytes:bank});
  assert.equal(welcome,false);
  assert.equal(el('status').textContent,'已加载本地配置');
  assert.equal(run('keys.length'),87);
  assert.equal(run('keys.filter(([k])=>wordPresent(raw(draft[1],k))).length'),5);
  run("edit(b=>applyPreset(b,'dev'))");
  const draft=run('JSON.stringify(draft)');
  assert.notEqual(draft,JSON.stringify(bank));
  el('read').onclick();await tick();
  assert.match(el('modalBody').innerHTML,/未选择设备/);
  el('modal').close();
  let closes=0;
  const device={vendorId:1452,productId:598,productName:'HS 87T RGB',
    collections:[{usagePage:1,usage:6,featureReports:[{reportId:0,items:[{reportSize:8,reportCount:64}]}]}],
    opened:false,async open(){throw Object.assign(Error('denied'),{name:'NotAllowedError'});},
    async close(){this.opened=false;closes++;}};
  selected=[device];
  el('read').onclick();await tick();
  assert.match(el('modalBody').innerHTML,/输入监控/);
  el('modal').close();
  device.opened=true;
  el('read').onclick();await tick();
  assert.equal(closes,0,'must not close an existing connection');
  el('modal').close();
  device.opened=false;
  device.open=async()=>{device.opened=true;};
  device.sendFeatureReport=async()=>{throw Error('disconnected');};
  el('read').onclick();await tick();
  assert.equal(closes,1,'release our handle on read failure');
  assert.equal(run('JSON.stringify(draft)'),draft);
  el('write').onclick();
  const result=JSON.parse(await downloaded.text());
  assert.equal(result.format,'HS87T-V122-1');
  assert.equal(JSON.stringify(result.bytes),draft);
  assert.equal(requested,4);
  console.log('Browser editor: offline import, export, cancellation, access denial, disconnect and draft retention passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
