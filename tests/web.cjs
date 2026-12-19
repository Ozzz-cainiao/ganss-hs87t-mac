// Synthetic HS87T transport. No device enumeration or OS permissions.
const assert = require('node:assert/strict');
const hid = require('../web/hid.js');
const cmds = [5,16,18,22,34,38,20];
const lengths = [128,640,64,64,576,576,3136];
const names = ['05-identity','10-keymap','12-params-12','16-params-16','22-extra-22','26-extra-26','14-macros'];
function device(fault='') {
  let current,queue=[],sum=0,pass=0;
  const bytes=lengths.map(n=>Array(n).fill(0));
  bytes[0].splice(4,6,172,5,86,2,34,1);
  bytes[1][20]=2;
  const d={
    bytes, sent:0, received:0, opened:true, vendorId:1452, productId:598, productName:'HS 87T RGB',
    collections:[{usagePage:1,usage:6,featureReports:[{reportId:0,items:[{reportSize:8,reportCount:64}]}]}],
    async sendFeatureReport(id,p) {
      assert.equal(id,0);
      assert.equal(queue.length,0);
      d.sent++;
      const cmd=p[1];
      current=cmd;
      const i=cmds.indexOf(cmd);
      const expected=new Uint8Array(64);
      expected.set([4,cmd]);
      if(i>=0) {
        assert.equal(i,Math.floor(pass/2));
        expected[8]=lengths[i]/64-1;
        let region=bytes[i].slice();
        if(fault==='mismatch'&&pass===3)region[0]++;
        if(fault==='identity'&&pass===0)region[4]=0;
        sum=region.reduce((a,b)=>a+b,0);
        while(region.length) queue.push(region.splice(0,64));
        if(fault==='echo')queue[0]=Array.from(expected);
        pass++;
      } else {
        assert.ok(cmd===2||cmd===24,'read command allowlist');
        const ack=new Uint8Array(64);
        ack.set([4,cmd,0,fault==='ack'?0:1]);
        if(cmd===2)new DataView(ack.buffer).setUint32(4,sum+(fault==='sum'?1:0),true);
        queue.push(ack);
      }
      assert.deepEqual(p,expected);
    },
    async receiveFeatureReport(id) {
      d.received++;
      assert.equal(id,0);
      if(fault==='unplug'&&current===16) throw Error('unplug');
      const buffer=new Uint8Array(68);
      buffer.set(queue.shift(),2);
      return new DataView(buffer.buffer,2,fault==='short'?63:64);
    }
  };
  return d;
}
(async()=>{
  const good=device(),wait=async ms=>assert.equal(ms,20);
  const data=await hid.read(good,()=>{},wait);
  assert.deepEqual(data,good.bytes);
  assert.equal(good.sent,29); assert.equal(good.received,177);
  for (const [error,match] of Object.entries({ack:/应答/,echo:/读取指令/,short:/长度/,identity:/V1.22/,mismatch:/不一致/,sum:/校验和/,unplug:/unplug/})) {
    const bad=device(error);
    await assert.rejects(hid.read(bad,()=>{},wait),match);
    assert.ok(bad.sent<29);
  }
  for (const d of [{productName:'HS 87T RGB LI'}, {vendorId:7847}, {productId:104}, {collections:[]}, {opened:false}]) {
    const bad=Object.assign(device(),d);
    await assert.rejects(hid.read(bad));
    assert.equal(bad.sent,0);
  }
  assert.throws(()=>hid.select([])); assert.throws(()=>hid.select([good,device()]));
  const makeFile=(name,bytes)=>({name,webkitRelativePath:'before/'+name,size:bytes.length,
    arrayBuffer:async()=>new Uint8Array(bytes).buffer});
  const files=data.map((a,i)=>makeFile(names[i]+'.bin',a));
  const manifest={format:1,complete:true,usb:{product:'GANSS HS 87T RGB',vid:'05ac',pid:'0256',bcdDevice:'0122'},
    regions:files.map((f,i)=>({file:f.name,bytes:f.size,identicalReads:2,deviceSumVerified:true,sum32:data[i].reduce((n,b)=>n+b,0)}))};
  files.push({...makeFile('manifest.json',[]),text:async()=>JSON.stringify(manifest)});
  assert.deepEqual(await hid.loadFolder(files),data);
  manifest.regions[4].sum32++;
  await assert.rejects(hid.loadFolder(files),/核对失败/);
  console.log('WebHID read, identity, malformed reports, disconnection and offline capture checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
