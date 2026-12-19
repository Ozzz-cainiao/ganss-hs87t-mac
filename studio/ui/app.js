'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const web=window.HS87TWeb;
const post=(cmd,value)=>web?web.send(cmd,value):window.webkit.messageHandlers.studio.postMessage({cmd,value:value??null});
const btn=(a,t,cl='',attrs='')=>`<button data-a="${a}" class="${cl}" ${attrs}>${esc(t)}</button>`;
const sel=(id,dict,active)=>`<select id="${id}">${Object.entries(dict).map(([v,n])=>`<option value="${esc(v)}" ${String(active)===v?'selected':''}>${esc(n)}</option>`).join('')}</select>`;
const field=(s,v)=>`<label class="field">${esc(s)}${v}</label>`;
const val=id=>$(id)?.value;
const num=id=>Number(val(id));
const input=(id,v,other='')=>`<input id="${id}" value="${esc(v)}" ${other}>`;
const ck=(id,n,v)=>`<label><input type="checkbox" id="${id}" ${v?'checked':''}>${esc(n)}</label>`;
const dict=(arr)=>Object.fromEntries(arr.map((k,i)=>[i,k]));
const targets=Object.fromEntries(Object.entries(names).filter(([u])=>+u!==175));
const tabs=['键位映射','宏库','灯光','按键测试','配置与备份'];
const templates={spaces:'桌面切换 · F4 / F5',mac:'交换 Win 与 Alt',dev:'开发 · Caps 与 Esc',game:'游戏 · 禁用 Win 和菜单',screen:'Mac 截图与锁屏'};
let original,base,draft,live=false,permitted=false,page=0,layer=1,selected=5,swap=null;
let win=false,dark=matchMedia('(prefers-color-scheme: dark)').matches,busy=false;
let profiles=[],macroNames={},history=[],editKind='shortcut',mod=0,choice=80;
let slot=0,events=[],evRow=-1,rec=false,mouseRec=false,lastEvent=0,macroEdit=false,macroName='',delay=40;
let testing=false,pressed=new Set(),seen=new Set(),testLog=[],testTime=0;
let paint='#1bc998',paintMode=false,painted=new Set(),preview=false;
let lastSession='',modePreview=0;
function blank(){
  const b=lengthMap.map(n=>Array(n).fill(0));
  b[0].splice(4,6,172,5,86,2,34,1);b[1].splice(638,2,170,85);b[6]=emptyLib();return b;
}
function status(text,state=''){ $('status').textContent=text;$('dot').className=state;}
function toast(text){status(text,'ok');}
function fail(text){status(text,'err');}
function state(){return {version:1,dark,win,profiles,macroNames};}
function persist(){post('save',state());}
function modal(title,html){
  $('modalBody').innerHTML=`<h2>${esc(title)}</h2>${html}`;$('modal').showModal();
}
$('closeDialog').onclick=()=>$('modal').close();
function remember(){
  history.push({b:copy(draft),n:copy(macroNames)});if(history.length>35)history.shift();
}
function edit(f,text='已更新草稿，尚未写入键盘。'){
  const b=copy(draft);f(b);
  if(!lengthsOK(b))throw Error('数据格式错误');
  remember();draft=b;render();toast(text);
}
function summary(){
  const n=diff(base,draft).length, changed=JSON.stringify(base)!==JSON.stringify(draft);
  $('undo').disabled=!history.length||rec;
  $('compare').textContent='查看差异'+(n?' · '+n:'');
  if(web){web.summary();return;}
  $('write').disabled=!changed||!live||rec||macroEdit;
  $('write').textContent=changed?'写入键盘'+(n?' · '+n:''):'写入键盘';
  $('read').disabled=rec;
  $('read').textContent=!permitted?'允许访问':live?'重新读取':'读取键盘';
  $('connect').innerHTML=live?'':`<strong>本地预览</strong>${permitted?'当前显示本机副本。要改键，请先读取键盘。':'读写配置需在「系统设置 → 隐私与安全 → 输入监控」中允许 HS87T Studio。'}${btn(permitted?'read':'access',permitted?'从键盘读取':'打开授权入口','outline')}`;
}
function showDiff(a,b,title='当前草稿与键盘的差异'){
  const changes=diff(a,b);
  modal(title,changes.map(d=>{
    const format=p=>d.layer===4?(p[0]?ledHex(p.slice(1)):'未设置'):describe(p,macroNames);
    return `<div class="line"><strong>${esc(d.label)}</strong>${d.k?`<span>${esc(format(d.old))}　→　${esc(format(d.next))}</span>`:'<span>已修改</span>'}</div>`;
  }).join('')||'<p>两份配置没有可见的按键或参数差异。</p>');
}
function requestRead(){
  if(!permitted){post('access');return;}
  if((macroEdit||!equalBank(base,draft))&&!confirm('读取会用实机数据替换当前未保存的草稿，继续吗？'))return;
  post('read');
}
const equalBank=(a,b)=>a.every((v,i)=>equal(v,b[i]));
$('read').onclick=requestRead;
$('write').onclick=()=>{if(web){command('export');return;}if(live&&!rec&&!macroEdit)post('apply',draft);};
$('compare').onclick=()=>showDiff(base,draft);
$('undo').onclick=()=>{
  if(!history.length||rec||!mayLeave())return;
  const prev=history.pop();draft=prev.b;macroNames=prev.n;openMacro(slot);render();toast('已撤销上一步草稿变更。');
};
$('theme').onclick=()=>{dark=!dark;document.documentElement.classList.toggle('dark',dark);persist();};
function title(t,desc,actions=''){
  return `<div class="title"><div><h1>${esc(t)}</h1><p>${esc(desc)}</p></div><div class="actions">${actions}</div></div>`;
}
function keyboard(kind){
  let j=0;
  const gap=n=>`<div style="flex:${n}"></div>`;
  function one(width=1){
    const [k,u]=keys[j++],entry=raw(draft[layer],k),active=kind==='keys'&&wordPresent(entry);
    const text=cap(u,win),caption=active?describe(entry,macroNames):'';
    const chosen=kind==='keys'?k===selected:kind==='led'&&painted.has(k);
    const cls=['key',active?'custom':'',active&&entry[0]===6?'macro':'',chosen?'picked':'',text.length>4?'long':'',
          kind==='led'?'painted':'',kind==='test'&&seen.has(u)?'seen':'',kind==='test'&&pressed.has(u)?'down':''].join(' ');
    return `<div class="unit" style="flex:${width}"><button data-a="key:${k}" id="k${k}" aria-label="${esc(keyName(u))}" class="${cls}" title="${esc(keyName(u)+(active?' → '+caption:''))}" ${kind==='keys'&&k===96?'disabled':''}><span>${esc(text)}</span>${active?'<em>'+esc(caption)+'</em>':''}</button></div>`;
  }
  const many=n=>nums(n).map(()=>one()).join('');
  const row=s=>'<div class="keyrow">'+s+'</div>';
  const g=gap(.48);
  const out=row(one()+gap(1)+many(4)+gap(.5)+many(4)+gap(.5)+many(4)+g+many(3))+
    row(many(13)+one(2)+g+many(3))+row(one(1.5)+many(12)+one(1.5)+g+many(3))+
    row(one(1.75)+many(11)+one(2.25)+g+gap(3))+row(one(2.25)+many(10)+one(2.75)+g+gap(1)+one()+gap(1))+
    row(one(1.25)+one(1.25)+one(1.25)+one(6.25)+one(1.25)+one(1.25)+one(1.25)+one(1.25)+g+many(3));
  return `<div class="keyboard ${kind==='led'?'light':''}">${out}</div>`;
}
const kinds={normal:'恢复默认',shortcut:'常用快捷键',key:'按键 / 组合键',macro:'绑定宏',mouse:'鼠标',media:'多媒体',sequence:'多键序列',system:'系统电源键',disable:'禁用按键'};
const modButtons=()=>`<div class="mod">${mods.map((n,i)=>btn('mod:'+i,n,mod&(1<<i)?'on':'','title="'+esc(keyName(224+i))+'"')).join('')}</div>`;
function keyForm(){
  const p=raw(draft[layer],selected);
  const extra={
    normal:()=>'<p>使用键盘固件内置功能。</p>',
    shortcut:()=>field('快捷键',sel('shortcut',dict(Object.keys(shortcuts)),selected===6?1:0)),
    key:()=>field('目标键',sel('target',{0:'仅修饰键',...targets},choice))+field('修饰键，可多选',modButtons()),
    macro:()=>{
      const lib=parseMacros(draft[6]),d=Object.fromEntries(Object.keys(lib).map(k=>[k,macroNames[k]||'宏 '+(+k+1)]));
      return Object.keys(d).length?field('宏槽位',sel('binding',d,p[0]===6?p[1]:slot))+field('播放方式',sel('loopMode',['单次','指定次数','再按停止'],p[0]===6?p[2]:0))+field('循环次数',input('repeat',p[3]||2,'type="number" min="1" max="255"')):btn('page:1','先去创建宏','outline');
    },
    mouse:()=>field('鼠标动作',sel('pointer',{...mouse,21:'滚轮向上',22:'滚轮向下'},1)),
    media:()=>field('多媒体键',sel('media',media,205)),
    sequence:()=>[0,1,2].map(n=>field('第 '+(n+1)+' 键',sel('seq'+n,n===2?{0:'无',...targets}:targets,[4,5,0][n]))).join(''),
    system:()=>field('电源控制',sel('sys',system,2))+'<small class="warn">由操作系统决定是否执行。</small>',
    disable:()=>'<p>按下后不发送按键。</p>'
  };
  return field('功能类型',sel('kind',kinds,editKind))+extra[editKind]();
}
function keyPage(){
  const u=keysBySlot.get(selected),current=describe(raw(draft[layer],selected),macroNames);
  const changed=keys.filter(([k])=>wordPresent(raw(draft[layer],k)));
  return title('键位映射',swap?'点选另一颗键，互换两颗键的当前功能。':web?'点击键帽调整功能，编辑后可以导出配置文件。':'选中键帽编辑功能，草稿会在确认写入后生效。',
    ck('win','Win 键帽',win)+`<div class="tabs">${btn('layer:1','主层',layer===1?'on':'')}${btn('layer:5','Fn 层',layer===5?'on':'')}</div>`+
    sel('preset',templates,'spaces')+btn('preset','套用模板','outline'))+keyboard('keys')+
    `<div class="g12"><div class="card stack"><div class="split"><div class="row"><kbd>${esc(keyName(u))}</kbd><span>→</span><strong>${esc(current)}</strong></div><div class="row">${btn('swap',swap?'取消互换':'互换按键','mini')}${btn('resetKey','恢复默认','mini')}</div></div>
    <div class="row wrap" id="keyForm">${keyForm()}</div><div class="split"><small>${layer===5?'Fn + 实体键，保留固件专用的 Fn 键。':'按键编号 '+selected+'　·　'+pretty(raw(draft[layer],selected))}</small>${btn('bind','应用到草稿','primary')}</div></div>
    <aside class="card"><div class="split"><h2>本层改键</h2><span class="badge">${changed.length}</span></div><div class="list">${changed.map(([k,u])=>`<div class="line">${btn('key:'+k,cap(u,win),'mini')}<span>${esc(describe(raw(draft[layer],k),macroNames))}</span>${btn('clear:'+k,'×','plain mini')}</div>`).join('')||'<p>尚未改键。使用「桌面切换」模板可配置 F4 和 F5。</p>'}</div></aside></div>`;
}
function actionEntry(){
  switch(editKind){
    case 'normal':return originalEntry;
    case 'disable':return [5,3,0,0];
    case 'shortcut':{const [m,u]=Object.values(shortcuts)[num('shortcut')];return keyEntry(u,m);}
    case 'key':if(!num('target')&&!mod)throw Error('请至少选择一颗键。');return keyEntry(num('target'),mod);
    case 'media':return [3,num('media'),0,0];
    case 'system':return [4,num('sys'),0,0];
    case 'sequence':return [7,num('seq0'),num('seq1'),num('seq2')];
    case 'mouse':{const v=num('pointer');return v>20?[1,3,v===21?1:255,0]:[1,1,v,0];}
    case 'macro':if(!$('binding'))throw Error('请先在宏库中创建并保存宏。');
      return [6,num('binding'),num('loopMode'),num('loopMode')===1?clamp(num('repeat'),1,255):0];
  }
}
function selectKey(k){
  if(k===96)return;
  if(swap){const first=swap;swap=null;edit(b=>swapKeys(b,layer,first,k));return;}
  selected=k;
  const p=raw(draft[layer],k);
  editKind=([5,6].includes(k)&&layer===1)?'shortcut':'key';
  if(p[0]===6)editKind='macro';
  mod=p[0]===2?p[1]:0;choice=p[0]===2?p[2]:keysBySlot.get(k);
  render();
}
function mayLeave(){if(rec)return false;return !macroEdit||confirm('放弃尚未存入草稿的宏编辑？');}
function openMacro(i){
  slot=+i;events=[];evRow=-1;macroEdit=false;mod=0;
  try{events=copy(parseMacros(draft[6])[slot]||[]);}catch{}
  macroName=macroNames[slot]||'宏 '+(slot+1);
}
function eventName([t,c]){
  if(t===32)return c===1?'滚轮上翻':'滚轮下翻';
  return [144,16].includes(t)?'鼠标'+mouse[c]:keyName(c);
}
function eventRows(){
  return events.map((e,i)=>`<div class="evt ${evRow===i?'on':''}" data-a="ev:${i}" draggable="true" data-index="${i}"><small>${i+1}</small><b>${esc(eventName(e))}</b><span>${e[0]===32?'滚动':e[0]>=128?'按下':'松开'}</span><label>${input('ms'+i,e[2],'type="number" min="0" max="60000"')} ms</label><div class="row">${btn('up:'+i,'↑','mini')}${btn('down:'+i,'↓','mini')}${btn('del:'+i,'×','mini')}</div></div>`).join('')||'<div class="empty">用「插入组合键」添加动作，或在本窗口内录制。<br>每一步都可以独立调整延时。</div>';
}
function macroPage(){
  let lib;
  try{lib=parseMacros(draft[6]);}catch(e){return title('宏库','当前原始数据已保留。')+`<div class="card">${esc(e.message)}</div>`;}
  const used=400+Object.values(lib).reduce((a,r)=>a+8+r.length*8,0);
  const items=Array.from(new Set([...Object.keys(lib).map(Number),slot])).sort((a,b)=>a-b);
  return title('宏库','板载 100 个槽位共享 3,136 字节。录制只接收本窗口内的动作。',
   btn('importMacro','导入宏')+btn('exportMacro','导出宏')+btn('newMacro','＋ 新建宏','outline'))+
   `<div class="side"><aside class="card"><div class="split"><h2>宏列表</h2><span class="badge">${Object.keys(lib).length} / 100</span></div>
   <div class="scroller">${items.map(i=>`<button class="slot ${i===slot?'on':''}" data-a="macro:${i}"><span>${esc(macroNames[i]||'宏 '+(i+1))}</span><small>${lib[i]?.length??0} 步</small></button>`).join('')}</div>
   <p class="sep">已用 ${used} / 3134 B<br>还可容纳约 ${Math.floor((3134-used)/8)} 个动作</p>
   <div class="row wrap">${btn('cloneMacro','复制','mini')}${btn('deleteMacro','删除','mini danger')}</div></aside>
   <div class="card stack"><div class="row">${input('mname',macroName,'maxlength="48" class="grow" placeholder="宏名称"')}${ck('mouseRec','录入鼠标',mouseRec)}${btn('record',rec?'停止录制':'开始录制',rec?'danger':'outline')}${btn('saveMacro','存入草稿','primary')}</div>
   ${rec?'<div class="record" id="recordField" tabindex="0">正在录制 · 只在此区域输入或点击，按 Esc 停止。请勿输入密码。</div>':
    `<div class="row wrap">${sel('chordKey',targets,6)}${modButtons()}${btn('chord','插入组合键')}${sel('mouseStep',{...mouse,21:'滚轮向上',22:'滚轮向下'},1)}${btn('addMouse','插入鼠标')}</div>`}
   <div class="split"><h3 id="count">动作列表　${events.length} 步</h3><small>选中一行后插入，拖动可排序</small></div>
   <div class="events" id="events">${eventRows()}</div>
   <div class="row wrap">默认间隔 ${input('delay',delay,'type="number" min="0" max="60000" style="width:78px"')} ms
   ${btn('uniform','统一延时','mini')}${btn('half','0.5×','mini')}${btn('double','2×','mini')}${btn('tail','清尾延时','mini')}${btn('clearEvents','清空','mini danger')}</div>
   <small>保存到草稿后，在键位映射中选择「绑定宏」。可设置单次、重复次数或再按停止。</small></div></div>`;
}
function freeSlot(){
  const lib=parseMacros(draft[6]);const i=nums(100).find(i=>!lib[i]&&i!==slot);
  if(i===undefined)throw Error('没有空闲宏槽。');return i;
}
function markMacro(){
  macroEdit=true;summary();status('宏还未存入草稿。');
}
function refreshEvents(){
  markMacro();
  const el=$('events'),y=el.scrollTop;el.innerHTML=eventRows();el.scrollTop=y;
  $('count').textContent='动作列表　'+events.length+' 步';
  if(evRow>=0)el.children[evRow]?.scrollIntoView({block:'nearest'});
}
function insertEvents(e){
  const at=evRow<0?events.length:evRow+1;
  events.splice(at,0,...e);evRow=at+e.length-1;refreshEvents();
}
function moveEvent(a,b){if(b<0||b>=events.length||a<0||a===b)return;events.splice(b,0,events.splice(a,1)[0]);evRow=b;refreshEvents();}
function recordEvent(t,u){
  if(events.length>=340){stopRecord();fail('录制已停止，已接近宏库容量。');return;}
  const time=performance.now();
  if(lastEvent&&events.length)events.at(-1)[2]=clamp(time-lastEvent,0,60000);
  lastEvent=time;events.push([t,u,delay]);evRow=events.length-1;refreshEvents();
}
function stopRecord(){
  if(!rec)return;
  rec=false;lastEvent=0;render();toast('录制已停止，请检查动作列表并存入草稿。');
}
function saveMacro(){
  const lib=parseMacros(draft[6]);lib[slot]=events;
  const encoded=encodeMacros(lib);
  remember();draft[6]=encoded;macroNames[slot]=macroName.trim()||'宏 '+(slot+1);macroEdit=false;
  persist();render();toast('宏已加入当前草稿，可在键位页绑定。');
}
function deleteMacro(){
  for(const l of [1,5])for(const [k] of keys){
    const p=raw(draft[l],k);if(p[0]===6&&p[1]===slot)throw Error('请先移除该宏的键位绑定。');
  }
  if(!confirm('从草稿移除这个宏？'))return;
  const lib=parseMacros(draft[6]);delete lib[slot];remember();draft[6]=encodeMacros(lib);delete macroNames[slot];openMacro(slot);render();
}
function lightsPage(){
  const p=draft[2],leds=keys.filter(([k])=>draft[4][k*4]===k).length;
  return title('灯光','灯光写入属实验功能，屏幕预览仅作示意。确认前不会改变键盘。',
    `<div class="tabs">${btn('mode:0','预设灯效',!paintMode?'on':'')}${btn('mode:1','逐键配色',paintMode?'on':'')}</div>`+btn('preview',preview?'停止预览':'动态预览','outline'))+
   keyboard('led')+`<div class="card stack">${paintMode?
   `<div class="split"><h2>逐键配色</h2><small>已设置 ${leds} 键 · 已选 ${painted.size} 键</small></div><div class="row wrap">${input('paint',paint,'type="color"')}${btn('paintAll','全选')}${btn('paintNone','取消选择')}${btn('paintKeys','填充选中键','primary')}${btn('paintClear','清除选中键')}${btn('paintMode','使用逐键灯光','outline')}</div><small>点击键帽可多选。逐键颜色表和当前灯效模式分别保存。</small>`:
   `<div class="row wrap">${field('灯效模式',sel('effect',{...dict(effects),128:'逐键灯光'},p[0]))}${field('颜色',input('color',ledHex(p.slice(1,4)),'type="color"'))}
    ${field('亮度　'+clamp(p[9]-1,0,15),input('brightness',clamp(p[9]-1,0,15),'type="range" min="0" max="15"'))}
    ${field('速度　'+clamp(p[10]-1,0,15),input('speed',clamp(p[10]-1,0,15),'type="range" min="0" max="15"'))}${ck('rainbow','多彩',!!p[8])}</div><div class="split"><small>部分模式会忽略颜色或速度。方向和保留字段维持原值。</small>${btn('saveLight','应用到草稿','primary')}</div>`}</div>`;
}
function renderLight(t=0){
  if(page!==2||!$('k1'))return;
  const p=draft[2],mode=paintMode?128:num('effect'),v=paintMode?1:(num('brightness')+1)/16;
  const speed=paintMode?1:(1+num('speed'))/10;
  keys.forEach(([k],i)=>{
    const el=$('k'+k);const rgb=raw(draft[4],k),phase=t*speed+i*.17;
    let c=mode===128?(rgb[0]===k?ledHex(rgb.slice(1)):'#29313b'):val('color');
    if(mode===0)c='#29313b';
    if(mode!==0&&mode!==128&&($('rainbow')?.checked||[6,8].includes(mode)))c=`hsl(${(i*9+t*48*speed)%360} 68% 42%)`;
    el.style.background=c;
    const wave=preview&&mode>1&&mode<128?.72+.28*Math.cos(mode===7?t*speed:phase):1;
    el.style.filter='brightness('+((.45+v*.55)*wave)+')';
  });
}
setInterval(()=>{if(preview&&page===2)renderLight((performance.now()-modePreview)/1000);},80);
function testPage(){
  return title('按键测试','只在当前窗口获取键盘事件，切换页面即停止。被 macOS 拦截的快捷键可能不显示。',
   btn('clearTest','清空记录')+btn('test',testing?'停止测试':'开始测试','outline'))+
    keyboard('test')+`<div class="card"><div class="split"><h2>${testing?'等待输入':'测试已暂停'}</h2><span class="badge" id="seen">${seen.size} 个键码</span></div>
    <div id="history">${testLog.join('')||'<p>开启后可以检查普通键、修饰键和 F13–F19。按 Esc 结束测试。</p>'}</div></div>`;
}
function testKey(e,u,down){
  const t=performance.now();
  if(down){pressed.add(u);seen.add(u);}else pressed.delete(u);
  for(const [k,v] of keys)if(v===u){$('k'+k)?.classList.toggle('seen',!down);$('k'+k)?.classList.toggle('down',down);}
  let mask=(e.ctrlKey?1:0)|(e.shiftKey?2:0)|(e.altKey?4:0)|(e.metaKey?8:0);
  testLog.unshift(`<div class="line"><strong>${esc(modLabel(mask)+keyName(u))}</strong><small>${down?'按下':'松开'}　 HID 0x${u.toString(16)}　 ${testTime?Math.round(t-testTime)+' ms':'首个事件'}</small></div>`);
  testLog=testLog.slice(0,40);testTime=t;
  $('history').innerHTML=testLog.join('');$('seen').textContent=seen.size+' 个键码';
}
function profilePage(){
  return title('配置与备份',web?'本地配置档保存在当前浏览器中。请另行导出重要配置。':'配置档和宏名称保存在这台 Mac 上。写入前会自动双读并保存整份板载数据。',btn('import','导入 JSON')+btn('export','导出草稿','outline'))+
  `<div class="equal"><div class="stack"><div class="card stack"><h2>本地配置档</h2><div class="row">${input('profileName','','placeholder="配置名称" maxlength="48" class="grow"')}${btn('saveProfile','另存当前草稿','primary')}</div>
    <div class="scroller">${profiles.map((p,i)=>`<div class="line"><strong class="wraptext">${esc(p.name)}</strong><div class="row">${btn('load:'+i,'载入','mini')}${btn('compare:'+i,'对比','mini')}${btn('rename:'+i,'改名','mini')}${btn('remove:'+i,'删除','mini danger')}</div></div>`).join('')||'<p class="empty">保存一份配置，方便在工作与游戏之间切换。</p>'}</div></div>
    <div class="card stack"><h2>Fn 层行为</h2><div class="row">${field('按键方式',sel('fnMode',{0:'按住 Fn 进入第二层',1:'轻按 Fn 切换第二层'},draft[3][5]))}${btn('fnMode','应用到草稿')}</div><small>此项为实验功能。默认模式需按住 Fn，固件专用快捷键优先。</small></div></div>
    `+(web?web.deviceInfo():`<div class="stack"><div class="card stack"><div class="split"><h2>设备检查</h2><span class="badge">${live?'配置读取通过':'本地预览'}</span></div>
    <p>HS 87T RGB　·　两节五号电池　·　USB Mac 模式<br>05AC / 0256　·　V1.22　·　SONiX SN32F24xB 系列</p>
    <p>${live?'已核对 7 个区段，共 5,184 字节。<br>记录 '+esc(lastSession):'点「读取键盘」检查设备配置。'+(lastSession?'<br>本机快照 '+esc(lastSession):'')}</p>
    <small>要验证输入，请到「按键测试」试按字母。若操作结束后无法打字，请退出应用，拔下 USB 线，等 5 秒再接回。</small>
    <div class="row wrap">${btn('read','只读检查')}${btn('show','本机备份目录')}${btn('backup','载入历史备份')}</div></div>
    <div class="card stack"><h2>恢复原始配置</h2>
    <p>从首次实机备份恢复到草稿。核对差异并写入后生效。宏正在被使用时，先解除绑定并写入，再恢复宏库。</p>
    <div class="row wrap">${btn('showOriginal','查看原件')}${btn('restoreMap','仅恢复键位')}${btn('restoreAll','恢复全部到草稿','danger')}</div>
    <small>原件为这把键盘首次保存的设置。重置不会刷固件，也不改变 macOS 快捷键。</small></div></div></div>`);
}
function render(){
  document.documentElement.classList.toggle('dark',dark);
  $('nav').innerHTML=tabs.map((t,i)=>btn('page:'+i,t,page===i?'on':'')).join('');
  $('main').innerHTML='<section>'+[keyPage,macroPage,lightsPage,testPage,profilePage][page]()+'</section>';
  summary();renderLight();
}
function loadDraft(data,labels){
  if(!lengthsOK(data))throw Error('配置型号或版本不一致。');
  if(web&&!live&&!original&&!equal(data[0],base[0])){
    window.receive({type:'offline',bytes:data,labels,label:'已打开浏览器配置档'});return;
  }
  if(!equal(data[0],base[0]))throw Error('配置型号或版本不一致。');
  if(!mayLeave())return;
  remember();draft=copy(data);if(labels)macroNames=cleanNames(labels);
  openMacro(0);render();toast('已载入草稿，尚未写入键盘。');
}
function cleanNames(obj){
  return Object.fromEntries(Object.entries(obj||{}).filter(([k,v])=>/^([0-9]|[1-9][0-9])$/.test(k)&&typeof v==='string').map(([k,v])=>[k,v.slice(0,48)]));
}
function fileOK(p){return p&&typeof p.name==='string'&&p.name.length<=48&&lengthsOK(p.bytes);}
function restore(all){
  if(!original)throw Error('未找到此前封存的设备备份。');
  const next=copy(draft);
  for(const i of all?[1,2,3,4,5,6]:[1,5])next[i]=copy(original[i]);
  loadDraft(next,all?{}:macroNames);
}
function command(a,v){
  if(busy)return;
  if(rec&&a!=='record')return;
  switch(a){
    case 'page':
      if(page===v||!mayLeave())return;
      if(page===1)openMacro(slot);
      page=v;swap=null;testing=false;pressed.clear();preview=false;render();$('main').scrollTop=0;break;
    case 'read':requestRead();break;
    case 'help':case 'access':case 'show':case 'showOriginal':case 'backup':case 'import':case 'importMacro':post(a==='importMacro'?'import':a);break;
    case 'key':
      if(page===0)selectKey(v);
      if(page===2){if(!paintMode){paintMode=true;render();}painted.has(v)?painted.delete(v):painted.add(v);render();}
      break;
    case 'layer':layer=v;swap=null;selectKey(selected);break;
    case 'mod':mod^=1<<v;document.querySelectorAll('.mod button')[v]?.classList.toggle('on');break;
    case 'preset':layer=1;selected=5;editKind='shortcut';edit(b=>applyPreset(b,val('preset')));break;
    case 'swap':swap=swap?null:selected;render();break;
    case 'clear':case 'resetKey':edit(b=>editSlot(b,layer,a==='clear'?v:selected,originalEntry));break;
    case 'bind':{const e=actionEntry();edit(b=>editSlot(b,layer,selected,e));break;}
    case 'macro':if(mayLeave()){openMacro(v);render();}break;
    case 'newMacro':if(mayLeave()){const i=Object.keys(parseMacros(draft[6])).length?freeSlot():0;openMacro(i);render();$('mname').select();}break;
    case 'cloneMacro':{const i=freeSlot();slot=i;macroName=macroName.slice(0,42)+' 副本';markMacro();render();break;}
    case 'deleteMacro':deleteMacro();break;
    case 'record':
      if(rec)stopRecord();else{rec=true;lastEvent=0;render();$('recordField').focus();}
      break;
    case 'ev':evRow=v;document.querySelectorAll('.evt').forEach((el,i)=>el.classList.toggle('on',i===v));break;
    case 'chord':insertEvents(chord(num('chordKey'),mod,delay));break;
    case 'addMouse':{const m=num('mouseStep');insertEvents(m>20?[[32,m===21?1:255,delay]]:[[144,m,delay],[16,m,delay]]);break;}
    case 'up':case 'down':moveEvent(v,v+(a==='up'?-1:1));break;
    case 'del':events.splice(v,1);evRow=Math.min(evRow,events.length-1);refreshEvents();break;
    case 'clearEvents':events=[];evRow=-1;refreshEvents();break;
    case 'uniform':case 'half':case 'double':case 'tail':
      events.forEach((s,i)=>s[2]=a==='uniform'?delay:a==='tail'?(i===events.length-1?0:s[2]):clamp(s[2]*(a==='half'?.5:2),0,60000));
      refreshEvents();break;
    case 'saveMacro':saveMacro();break;
    case 'exportMacro':encodeMacros({0:events});post('export',{format:'HS87T-macro-1',name:macroName,events});break;
    case 'mode':paintMode=!!v;render();break;
    case 'preview':preview=!preview;modePreview=performance.now();document.querySelector('[data-a="preview"]').textContent=preview?'停止预览':'动态预览';renderLight();break;
    case 'paintAll':painted=new Set(keys.map(k=>k[0]));render();break;
    case 'paintNone':painted.clear();render();break;
    case 'paintMode':edit(b=>{b[2][0]=128;});break;
    case 'paintKeys':case 'paintClear':
      if(!painted.size)throw Error('请先选中要配色的键。');
      edit(b=>{for(const k of painted)b[4].splice(k*4,4,...(a==='paintClear'?[0,0,0,0]:[k,...toRGB(paint)]));b[4].splice(572,4,0,0,170,85);});break;
    case 'saveLight':edit(b=>{const p=b[2];p[0]=num('effect');p.splice(1,3,...toRGB(val('color')));p[8]=+$('rainbow').checked;p[9]=num('brightness')+1;p[10]=num('speed')+1;});break;
    case 'test':testing=!testing;pressed.clear();render();break;
    case 'clearTest':pressed.clear();seen.clear();testLog=[];testTime=0;render();break;
    case 'saveProfile':case 'rename':{
      const name=val('profileName').trim();
      if(!name)throw Error('请在名称栏输入配置名称。');
      if(profiles.some((p,i)=>p.name===name&&i!==v))throw Error('已有同名配置。');
      if(a==='rename')profiles[v].name=name;
      else {if(profiles.length>=100)throw Error('本地配置已达 100 份。');profiles.push({name,bytes:copy(draft),labels:copy(macroNames)});}
      persist();render();break;
    }
    case 'remove':if(confirm('从本机删除此配置档？')){profiles.splice(v,1);persist();render();}break;
    case 'load':loadDraft(profiles[v].bytes,profiles[v].labels||{});break;
    case 'compare':showDiff(draft,profiles[v].bytes,'草稿与「'+profiles[v].name+'」');break;
    case 'restoreMap':case 'restoreAll':restore(a==='restoreAll');break;
    case 'fnMode':edit(b=>{b[3][5]=num('fnMode');});break;
    case 'export':post('export',{format:'HS87T-V122-1',name:val('profileName')||'HS87T',bytes:draft,labels:macroNames});break;
  }
}
function attempt(fn){try{fn();}catch(e){fail(e.message||'操作失败');}}
document.addEventListener('click',e=>{
  if(e.target.closest('input,select'))return;
  const el=e.target.closest('[data-a]');if(!el)return;
  const [a,v]=el.dataset.a.split(':');attempt(()=>command(a,v===undefined?undefined:Number(v)));
});
document.addEventListener('change',e=>attempt(()=>{
  const id=e.target.id;
  if(id==='kind'){editKind=val('kind');$('keyForm').innerHTML=keyForm();}
  if(id==='win'){win=$('win').checked;persist();render();}
  if(id==='target')choice=num('target');
  if(id==='mouseRec')mouseRec=$('mouseRec').checked;
  if(id==='delay'){delay=clamp(num(id),0,60000);e.target.value=delay;}
  if(/^ms\d+$/.test(id)){events[+id.slice(2)][2]=clamp(num(id),0,60000);e.target.value=events[+id.slice(2)][2];markMacro();}
  if(id==='paint')paint=val(id);
}));
document.addEventListener('input',e=>{
  const id=e.target.id;
  if(id==='mname'){macroName=val(id);markMacro();}
  if(['brightness','speed'].includes(id))e.target.parentElement.firstChild.textContent=(id==='speed'?'速度':'亮度')+'　'+e.target.value;
  if(page===2)renderLight();
});
let dragged=-1;
document.addEventListener('dragstart',e=>{if(rec)return;const item=e.target.closest('.evt');if(item){dragged=+item.dataset.index;e.dataTransfer.setData('text/plain',String(dragged));}});
document.addEventListener('dragover',e=>{if(dragged>=0)e.preventDefault();});
document.addEventListener('drop',e=>{e.preventDefault();const item=e.target.closest('.evt');if(!rec&&dragged>=0&&item)moveEvent(dragged,+item.dataset.index);dragged=-1;});
document.addEventListener('dragend',()=>dragged=-1);
for(const kind of ['keydown','keyup'])document.addEventListener(kind,e=>{
  if(busy||(!rec&&!testing)||$('modal').open)return;
  if(rec&&document.activeElement?.id!=='recordField')return;
  if(e.repeat){e.preventDefault();return;}
  const u=codeTable[e.code];if(!u)return;e.preventDefault();
  const down=kind==='keydown';
  if(testing)testKey(e,u,down);
  if(u===41){if(rec)stopRecord();if(testing){testing=false;pressed.clear();render();}return;}
  if(rec)recordEvent(down?176:48,u);
});
for(const type of ['mousedown','mouseup','wheel','contextmenu'])document.addEventListener(type,e=>{
  if(!rec||e.target.id!=='recordField'||!mouseRec)return;
  e.preventDefault();if(type==='contextmenu')return;
  if(type==='wheel'){if(e.deltaY)recordEvent(32,e.deltaY<0?1:255);return;}
  const b=[1,4,2,8,16][e.button];if(b)recordEvent(type==='mousedown'?144:16,b);
},{passive:false});
window.addEventListener('blur',()=>{if(rec)stopRecord();if(testing){pressed.clear();testing=false;render();}});
window.receive=msg=>attempt(()=>{
  if(msg.type==='progress'){busy=true;$('busy').textContent=msg.message;$('cover').hidden=false;return;}
  if(msg.type==='saved'){toast('配置已在本机保存。');return;}
  busy=false;$('cover').hidden=true;
  switch(msg.type){
    case 'boot':{
      live=false;original=lengthsOK(msg.original)?msg.original:null;
      const cached=lengthsOK(msg.cached);lastSession=cached?msg.session:'';
      base=cached?copy(msg.cached):original?copy(original):blank();draft=copy(base);
      permitted=msg.permitted;
      const st=msg.state||{};win=!!st.win;dark=typeof st.dark==='boolean'?st.dark:dark;
      if(Array.isArray(st.profiles))profiles=st.profiles.filter(fileOK).slice(0,100);
      macroNames=cleanNames(st.macroNames);openMacro(0);render();
      status(cached?'显示上次核对的配置，启动时未访问键盘。':'当前为本地预览，尚未读取键盘。');break;
    }
    case 'offline':{
      if(!web||!lengthsOK(msg.bytes))throw Error('文件格式或版本不匹配。');
      live=false;original=msg.previewOnly?null:copy(msg.bytes);base=copy(msg.bytes);draft=copy(base);lastSession=msg.label;
      history=[];swap=null;macroNames=cleanNames(msg.labels);openMacro(0);web.enter();render();toast(msg.label);break;
    }
    case 'capture':{
      if(!lengthsOK(msg.bytes))throw Error('读取数据无效。');
      if(lengthsOK(msg.original))original=copy(msg.original);
      if(web)web.enter();
      base=msg.bytes;draft=copy(base);lastSession=msg.session;live=permitted=true;history=[];swap=null;openMacro(0);render();toast(msg.message);break;
    }
    case 'error':if(msg.hardware){live=false;summary();}fail(msg.message);break;
    case 'notice':toast(msg.message);break;
    case 'backup':loadDraft(msg.bytes,{});break;
    case 'import':{
      const x=msg.value;
      if(x?.format==='HS87T-macro-1'){
        encodeMacros({0:x.events});if(!mayLeave())return;
        const i=Object.keys(parseMacros(draft[6])).length?freeSlot():0;
        page=1;openMacro(i);macroName=String(x.name||'导入的宏').slice(0,48);events=copy(x.events);macroEdit=true;render();toast('已导入空闲槽位，请核对后存入草稿。');
      }else if(x?.format==='HS87T-V122-1'&&fileOK(x))loadDraft(x.bytes,x.labels||{});
      else if(x?.format==='HS87T-preview-1')throw Error('该文件是空白布局生成的网页预览，不能直接覆盖键盘。请先在网页版导入实际备份。');
      else throw Error('不支持此文件，请使用 Studio 导出的 HS87T JSON。');
    }
  }
});
post('boot');
