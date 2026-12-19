// HS87T AA V1.22 only. Fixed device requests, never a keyboard input listener.
// See Protocol.c and GM108-LICENSE.txt. No firmware or raw report console.
'use strict';
const HS87THID = (() => {
  const regions = [
    [5, 2, '设备信息', 'identity'], [16, 10, '主层键位', 'keymap'],
    [18, 1, '灯光参数', 'params-12'], [22, 1, 'Fn 设置', 'params-16'],
    [34, 9, '逐键灯光', 'extra-22'], [38, 9, 'Fn 层', 'extra-26'],
    [20, 49, '宏库', 'macros']
  ];
  const filter = {vendorId:0x05ac, productId:0x0256, usagePage:1, usage:6};
  const same = (a,b) => a.length===b.length && a.every((x,i)=>x===b[i]);
  const sum = a => a.reduce((n,v)=>n+v,0);
  const identity = bytes => same(bytes.slice(4,10), [0xac,5,0x56,2,0x22,1]);
  function select(devices) {
    if (!devices.length) throw Error('未选择设备。请用数据线连接，切到中间有线档和 Mac 模式，再选 HS 87T RGB。');
    const products = devices.filter(d=>d.vendorId===filter.vendorId && d.productId===filter.productId &&
      d.productName?.trim()==='HS 87T RGB');
    if (!products.length) throw Error('型号不符。仅支持 HS 87T RGB 干电池版，未发送任何请求。');
    const matches = products.filter(d=>d.collections.some(c=>c.usagePage===1 && c.usage===6 &&
      c.featureReports.some(r=>r.reportId===0 && r.items.length===1 &&
        r.items[0].reportSize===8 && r.items[0].reportCount===64)));
    if (!matches.length) throw Error('浏览器未开放此键盘的 64 字节配置接口。未发送任何请求，可从备份编辑。');
    if (matches.length!==1) throw Error('检测到多个配置接口，请只连接一把 HS87T。');
    return matches[0];
  }
  async function choose() {
    if (!globalThis.isSecureContext || !navigator.hid) throw Error('请用桌面版 Chrome 或 Edge 打开本地文件或 localhost。当前仍可离线编辑。');
    return select(await navigator.hid.requestDevice({filters:[{...filter}]}));
  }
  async function bounded(promise, stage) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error(stage+'超时，已停止本轮操作。')),5000);
      })]);
    } finally { clearTimeout(timer); }
  }
  const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
  async function read(device, progress=()=>{}, wait=sleep) {
    select([device]);
    if (!device.opened) throw Error('请先连接键盘。');
    async function send(cmd,last=0) {
      const packet = new Uint8Array(64);
      packet[0]=4; packet[1]=cmd; packet[8]=last;
      await bounded(device.sendFeatureReport(0,packet),'发送读取请求');
      await wait(20);
      return packet;
    }
    async function receive() {
      const view = await bounded(device.receiveFeatureReport(0),'等待配置');
      if (view.byteLength!==64) throw Error('报告长度异常，预期 64 字节，实际 '+view.byteLength+'。');
      const bytes = new Uint8Array(view.buffer,view.byteOffset,64).slice();
      await wait(20);
      return bytes;
    }
    async function confirm(cmd) {
      await send(cmd);
      const reply=await receive();
      if (reply[0]!==4 || reply[1]!==cmd || reply[3]!==1) throw Error('键盘应答不匹配，已停止。');
      return new DataView(reply.buffer).getUint32(4,true);
    }
    progress('正在核对设备应答…');
    await confirm(0x18);
    const bank=[];
    for (const [cmd,n,label] of regions) {
      let first;
      for (let round=1;round<=2;round++) {
        progress('读取 '+label+' · '+(bank.length+1)+'/7 · 第 '+round+' 次');
        const header=await send(cmd,n-1);
        const data=[];
        for (let i=0;i<n;i++) {
          const block=await receive();
          if (i===0 && same(block,header)) throw Error('设备返回了读取指令，已停止。');
          data.push(...block);
        }
        if (await confirm(2)!==sum(data)) throw Error(label+'的设备校验和不符。');
        if (cmd===5 && !identity(data)) throw Error('该设备并非已适配的 HS87T 干电池版 V1.22。');
        if (first && !same(first,data)) throw Error(label+'两次读取不一致。');
        first=data;
      }
      bank.push(first);
    }
    return bank;
  }
  async function loadFolder(files) {
    const roots=files.filter(f=>f.name==='manifest.json');
    if (roots.length!==1 || roots[0].size>65536) throw Error('请选择仅含一份 manifest.json 的 before、after 或 Reader 备份目录。');
    const manifest=JSON.parse(await roots[0].text());
    const prefix=roots[0].webkitRelativePath.slice(0,-roots[0].name.length);
    const {usb,regions:rows}=manifest;
    if (!manifest.complete || manifest.format!==1 || rows?.length!==regions.length ||
        usb?.vid!=='05ac' || usb?.pid!=='0256' || usb?.bcdDevice!=='0122' || usb?.product!=='GANSS HS 87T RGB')
      throw Error('备份不完整，或设备版本不匹配。');
    const bank=[];
    for(const [i,[cmd,n,label,stem]] of regions.entries()) {
      const name=cmd.toString(16).padStart(2,'0')+'-'+stem+'.bin';
      const row=rows[i], file=files.find(f=>f.webkitRelativePath===prefix+name);
      if (!file || file.size!==n*64 || row.file!==name || row.bytes!==file.size ||
          row.identicalReads!==2 || row.deviceSumVerified!==true) throw Error(label+'备份不完整。');
      const data=Array.from(new Uint8Array(await file.arrayBuffer()));
      if (sum(data)!==row.sum32 || (i===0 && !identity(data))) throw Error(label+'核对失败。');
      bank.push(data);
    }
    return bank;
  }
  return Object.freeze({choose,select,read,loadFolder,bounded});
})();
if (typeof module!=='undefined') module.exports=HS87THID;
