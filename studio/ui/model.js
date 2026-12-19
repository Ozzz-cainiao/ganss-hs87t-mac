'use strict';
const lengthMap=[128,640,64,64,576,576,3136];
const keysBySlot=new Map(keys);
const nums=(n,s=0)=>Array.from({length:n},(_,i)=>i+s);
const equal=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
const copy=x=>JSON.parse(JSON.stringify(x));
const clamp=(n,min,max)=>Math.max(min,Math.min(max,Math.round(Number(n)||0)));
const raw=(b,k)=>b.slice(k*4,k*4+4);
const pretty=x=>x.map(n=>n.toString(16).padStart(2,'0')).join(' ').toUpperCase();
const lengthsOK=b=>Array.isArray(b)&&b.length===7&&b.every((v,i)=>Array.isArray(v)&&v.length===lengthMap[i]&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=255))&&equal(b[0].slice(4,10),[172,5,86,2,34,1]);
const names={40:'Enter',41:'Esc',42:'Backspace',43:'Tab',44:'Space',45:'-',46:'=',47:'[',48:']',49:'\\',51:';',52:"'",53:'`',54:',',55:'.',56:'/',57:'Caps',70:'PrtSc',71:'ScrLk',72:'Pause',73:'Ins',74:'Home',75:'PgUp',76:'Del',77:'End',78:'PgDn',79:'→',80:'←',81:'↓',82:'↑',101:'Menu',175:'Fn',224:'左 Ctrl',225:'左 Shift',226:'左 Option',227:'左 Command',228:'右 Ctrl',229:'右 Shift',230:'右 Option',231:'右 Command'};
for(let i=0;i<26;i++) names[4+i]=String.fromCharCode(65+i);
'1234567890'.split('').forEach((v,i)=>names[30+i]=v);
for(let i=1;i<=24;i++)names[i<=12?57+i:91+i]='F'+i;
['NumLock','/','*','−','+','Enter','1','2','3','4','5','6','7','8','9','0','.'].forEach((n,i)=>names[83+i]='小键盘 '+n);
const mods=['⌃','⇧','⌥','⌘','右⌃','右⇧','右⌥','右⌘'];
const modLabel=m=>mods.filter((_,i)=>m&(1<<i)).join('');
const keyName=u=>names[u]||'HID '+u;
const cap=(u,win=false)=>({224:'Ctrl',225:'Shift',226:win?'Alt':'⌥',227:win?'Win':'⌘',228:'Ctrl',229:'Shift',230:win?'Alt':'⌥',231:win?'Win':'⌘',101:'Menu'})[u]||keyName(u);
const media={111:'亮度增加',112:'亮度降低',181:'下一首',182:'上一首',183:'停止',184:'推出',205:'播放 / 暂停',226:'静音',233:'音量增加',234:'音量降低'};
const mouse={1:'左键',2:'右键',4:'中键',8:'后退键',16:'前进键'};
const system={1:'电源',2:'睡眠',4:'唤醒'};
const shortcuts={'向左切换桌面':[1,80],'向右切换桌面':[1,79],'调度中心':[1,82],'应用窗口':[1,81],'聚焦搜索':[8,44],'区域截图':[10,33],'全屏截图':[10,32],'截图选项':[10,34],'锁定屏幕':[9,20],'切换应用':[8,43],'切换输入法':[1,44],'撤销':[8,29],'拷贝':[8,6],'粘贴':[8,25],'保存':[8,22],'显示桌面 · Win':[8,7],'任务视图 · Win':[8,43],'截图 · Win':[10,22],'上一桌面 · Win':[9,80],'下一桌面 · Win':[9,79]};
const effects=['关闭背光','静态恒亮','单点亮','单熄灭','繁星点点','漫天飞雪','百花争艳','动态呼吸','光谱循环','彩泉涌动','多彩纵横','随波逐流','峰回路转','一触即发','一石二鸟','涟漪扩散','川流不息','重峦叠嶂','斜风细雨','来回穿梭'];
const ledHex=rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
const toRGB=s=>s.slice(1).match(/../g).map(x=>parseInt(x,16));
const hexWord=(a,i)=>a[i]+256*a[i+1]+65536*a[i+2]+16777216*a[i+3];
const putWord=(a,i,n)=>{for(let j=0;j<4;j++)a[i+j]=(n>>>(j*8))&255;};
const emptyLib=()=>[...Array(3134).fill(0),170,85];
const originalEntry=[0,0,0,0];
function keyEntry(u,mask=0){
  if(u>=224&&u<=231)return [2,mask|(1<<(u-224)),0,0];
  return [2,mask,u,0];
}
function describe(p,macroNames={}){
  const [type,a,b,c]=p;
  if(!type&&!wordPresent(p))return '默认';
  if(type===1)return a===3?(b===1?'滚轮向上':'滚轮向下'):'鼠标'+(mouse[b]||b);
  if(type===2)return modLabel(a)+(b?cap(b):'');
  if(type===3)return media[a+256*b]||'媒体 '+(a+256*b);
  if(type===4)return system[a]||'系统键';
  if(type===5&&a===3)return '禁用';
  if(type===6)return macroNames[a]||'宏 '+(a+1);
  if(type===7)return [a,b,c].filter(Boolean).map(u=>cap(u)).join(' › ');
  return '原始 '+pretty(p);
}
function wordPresent(p){return p.some(Boolean);}
function editSlot(bank,layer,k,entry){
  if(!keysBySlot.has(k)||k===96||![1,5].includes(layer))throw Error('Fn 本身由键盘固件处理。');
  const arr=bank[layer];
  arr.splice(k*4,4,...entry);
  const mark=arr.slice(0,572).some(Boolean);
  arr.splice(572,4,0,0,mark?170:0,mark?85:0);
}
function swapKeys(bank,layer,a,b){
  if(a===b||[a,b].includes(96))throw Error('请另选一颗普通按键。');
  const record=k=>wordPresent(raw(bank[layer],k))?raw(bank[layer],k):keyEntry(keysBySlot.get(k));
  const aa=record(a),bb=record(b);
  editSlot(bank,layer,a,bb);editSlot(bank,layer,b,aa);
}
function applyPreset(bank,id){
  const rules={spaces:[[5,1,80],[6,1,79]],dev:[[55,0,41],[1,0,57]],game:[[92,-1],[97,-1]],mac:[[92,4,0],[93,8,0],[95,128,0]],screen:[[112,10,33],[113,10,34],[115,9,20]]}[id];
  if(!rules)throw Error('模板未找到');
  rules.forEach(([k,m,u])=>editSlot(bank,1,k,m<0?[5,3,0,0]:keyEntry(u,m)));
}
function parseMacros(data){
  const lib={};let cursor=400;
  for(let i=0;i<100;i++){
    const off=hexWord(data,i*4);if(!off)continue;
    if(off!==cursor||off+8>3134||hexWord(data,off+4)!==0)throw Error('宏库含未知结构，已保护原始数据。');
    const words=hexWord(data,off);
    if(!words||words%2||off+8+4*words>3134)throw Error('该宏不是 HS87T 动作与延时对。');
    cursor+=8;const ev=[];
    for(let j=0;j<words;j+=2,cursor+=8){
      if(data[cursor]||data[cursor+1]||data[cursor+7]!==80)throw Error('存在暂不支持的宏事件。');
      ev.push([data[cursor+3],data[cursor+2],hexWord(data,cursor+4)-0x50000000]);
    }
    lib[i]=ev;
  }
  if(!equal(encodeMacros(lib),data))throw Error('宏库含未知数据，本次保留原始区段。');
  return lib;
}
function encodeMacros(lib){
  const a=emptyLib();let cur=400;
  for(const [slot,events] of Object.entries(lib)){
    const index=Number(slot);
    if(!Number.isInteger(index)||index<0||index>=100||!Array.isArray(events)||!events.length)throw Error('请选择可用的宏槽，至少添加一个动作。');
    if(cur+8+events.length*8>3134)throw Error('宏库已超过 3,136 字节，请减少步骤。');
    putWord(a,index*4,cur);putWord(a,cur,events.length*2);cur+=8;
    const held=new Set();
    for(const ev of events){
      if(!Array.isArray(ev)||ev.length!==3||!ev.every(Number.isInteger))throw Error('事件格式错误。');
      const [type,code,ms]=ev;
      if(ms<0||ms>60000)throw Error('延时需在 0 到 60000 毫秒之间。');
      const key=[176,48].includes(type),btn=[144,16].includes(type);
      if(!((key&&((code>=4&&code<=115)||(code>=224&&code<=231)))||(btn&&mouse[code])||(type===32&&[1,255].includes(code))))throw Error('此事件暂不支持。');
      if(type!==32){
        const id=(key?'k':'m')+code,down=type>=128;
        if(held.has(id)===down)throw Error('按下与松开需要成对，检查第 '+(index+1)+' 个宏。');
        if(down)held.add(id);else held.delete(id);
      }
      a[cur+2]=code;a[cur+3]=type;putWord(a,cur+4,0x50000000+ms);cur+=8;
    }
    if(held.size)throw Error('还有未松开的按键，请补齐松开动作。');
  }
  return a;
}
function chord(u,m,delay){
  const codes=nums(8).filter(i=>m&(1<<i)).map(i=>224+i);
  if(u&&!codes.includes(u))codes.push(u);
  return [...codes.map(k=>[176,k,delay]),...codes.reverse().map(k=>[48,k,delay])];
}
function diff(a,b){
  const list=[];
  for(const layer of [1,5,4]){
    for(const [k,u] of keys){
      const x=raw(a[layer],k),y=raw(b[layer],k);
      if(!equal(x,y))list.push({layer,k,label:(layer===4?'灯光 ':layer===5?'Fn + ':'')+keyName(u),old:x,next:y});
    }
  }
  for(const [i,label] of [[6,'宏库'],[2,'灯效参数'],[3,'Fn 模式']])if(!equal(a[i],b[i]))list.push({layer:i,label});
  return list;
}
const codeTable={Escape:41,Enter:40,Backspace:42,Tab:43,Space:44,Minus:45,Equal:46,BracketLeft:47,BracketRight:48,Backslash:49,Semicolon:51,Quote:52,Backquote:53,Comma:54,Period:55,Slash:56,CapsLock:57,PrintScreen:70,ScrollLock:71,Pause:72,Insert:73,Home:74,PageUp:75,Delete:76,End:77,PageDown:78,ArrowRight:79,ArrowLeft:80,ArrowDown:81,ArrowUp:82,ContextMenu:101,ControlLeft:224,ShiftLeft:225,AltLeft:226,MetaLeft:227,ControlRight:228,ShiftRight:229,AltRight:230,MetaRight:231};
for(const [k,v] of Object.entries(names)){
  if(/^[A-Z]$/.test(v))codeTable['Key'+v]=+k;
  if(/^[0-9]$/.test(v))codeTable['Digit'+v]=+k;
  if(/^F\d+$/.test(v))codeTable[v]=+k;
}
