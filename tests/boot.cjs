// Use the real WebKit message handlers with a small, offline DOM substitute.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = ['keys','model','app'].map(f=>fs.readFileSync('studio/ui/'+f+'.js','utf8')).join('\n');
for (const permitted of [true,false]) {
  const calls=[], nodes=new Map();
  const el=id=>{
    if (!nodes.has(id)) nodes.set(id,{});
    return nodes.get(id);
  };
  const window={addEventListener(){},webkit:{messageHandlers:{studio:{
    postMessage:m=>calls.push(m.cmd)
  }}}};
  const context=vm.createContext({
    window,document:{addEventListener(){},getElementById:el,documentElement:{classList:{toggle(){}}}},
    setInterval(){},matchMedia:()=>({matches:false})
  });
  vm.runInContext(js,context);
  const original=vm.runInContext('blank()',context);
  const cached=vm.runInContext("const localCopy=blank();applyPreset(localCopy,'spaces');localCopy",context);
  window.receive({type:'boot',permitted,original,cached});
  assert.equal(el('dot').className!=='err',true,el('status').textContent);
  assert.deepEqual(calls,['boot'],'launch must leave the keyboard alone');
  assert.equal(vm.runInContext('base[1][22]',context),80);
  assert.equal(vm.runInContext('original[1][22]',context),0);
  assert.equal(el('write').disabled,true);
  el('write').onclick();
  assert.deepEqual(calls,['boot']);
  el('read').onclick();
  assert.deepEqual(calls,['boot',permitted?'read':'access']);
}
console.log('Studio startup: cached preview only, manual read, no write until live capture');
