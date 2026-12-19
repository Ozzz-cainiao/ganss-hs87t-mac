'use strict';
// Browser-only adapter. The JS editor and file formats are shared with Studio.
window.HS87TWeb = (() => {
  const key='HS87T.Studio.local.v1';
  let active=false;
  const receive=data=>window.receive(data);
  const progress=message=>receive({type:'progress',message});
  const download=(data,name='HS87T')=>{
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    a.download=name+'.json'; a.href=url; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  function explain(error,stage) {
    const reason=error.name==='NotAllowedError'||error.name==='SecurityError'||error.name==='NotSupportedError'||
      error.name==='NetworkError' ? error.name+' · '+error.message : error.message;
    const denied=stage==='打开配置接口' && error.name==='NotAllowedError';
    const tip=denied?'浏览器已找到键盘，但系统拒绝打开配置接口。在这款键盘上，macOS 可能仍要求浏览器获得输入监控权限。可以不改权限，直接从 Studio 的 JSON 或备份目录开始。':stage==='选择设备'?'请确认键盘在有线 Mac 模式，使用支持数据的 USB 线。在桌面 Chrome 或 Edge 中选择 HS 87T RGB。':
      '请先退出正在访问键盘的其他工具。若 macOS 拒绝访问，不必为浏览器放宽系统权限。也可导入 Studio 备份离线编辑。';
    receive({type:'error',message:stage+'未完成 · '+reason});
    const options='<div class="row wrap">'+btn('import','导入 JSON','outline')+btn('backup','打开备份','outline')+'</div>';
    modal(stage+'未完成','<p>'+esc(reason)+'</p>'+(stage==='文件操作'?'':'<p>'+tip+'</p>')+
      '<p>已保留当前草稿，未改动键盘。</p>'+options);
  }
  async function readBoard() {
    if(active)return;
    active=true;
    let device,opening,owned=false,stage='选择设备';
    try {
      device=await HS87THID.choose();
      if(device.opened) throw Error('当前设备正在使用中。');
      stage='打开配置接口';
      progress('已选择 HS 87T RGB，正在打开配置接口…');
      opening=device.open();
      await HS87THID.bounded(opening,stage);
      owned=true;
      stage='读取配置';
      const bytes=await HS87THID.read(device,progress);
      if(!lengthsOK(bytes)) throw Error('设备区段长度或版本不匹配。');
      stage='关闭配置接口';
      await HS87THID.bounded(device.close(),stage);
      owned=false;
      receive({type:'capture',bytes,session:new Date().toLocaleTimeString(),original:bytes,
        message:'已读取 7 个区段，共 5,184 字节。两次读取一致，接口已释放。'});
    } catch(error) { explain(error,stage); }
    finally {
      if(opening && !owned && stage==='打开配置接口') {
        // A timed-out WebHID open cannot be cancelled. Release it if it completes late.
        opening.then(()=>device.close()).catch(()=>{}).finally(()=>{active=false;});
        return;
      }
      if(owned && device.opened) await HS87THID.bounded(device.close(),'关闭接口').catch(()=>fail('请关闭页面以释放接口。'));
      active=false;
    }
  }
  function selectFile(folder) {
    if ($('modal').open) $('modal').close();
    const input=document.createElement('input');
    input.type='file';
    if(folder) input.webkitdirectory=true;
    else input.accept='.json,application/json';
    input.onchange=async()=>{
      if(!input.files.length)return;
      try {
        if(folder) {
          const bytes=await HS87THID.loadFolder([...input.files]);
          if(!lengthsOK(bytes)) throw Error('请选择同型号的完整备份。');
          receive({type:'offline',bytes,label:'已核对备份 · 7 个区段'});
        } else {
          const file=input.files[0];
          if(file.size>2*1024*1024) throw Error('文件不能超过 2 MB。');
          const value=JSON.parse(await file.text());
          if (['HS87T-V122-1','HS87T-preview-1'].includes(value?.format) && fileOK(value) && !live) {
            receive({type:'offline',bytes:value.bytes,labels:value.labels,previewOnly:value.format==='HS87T-preview-1',label:value.format==='HS87T-preview-1'?'离线预览草稿':'已加载本地配置'});
          } else if(value?.format==='HS87T-macro-1'||(live&&value?.format==='HS87T-V122-1'&&fileOK(value))) {
            receive({type:'import',value});
            if($('dot').className==='err')throw Error($('status').textContent);
            enter();
          } else throw Error('请选择 Studio 导出的有效 JSON 配置或宏。');
        }
      } catch(e) {explain(e,'文件操作');}
    };
    input.click();
  }
  function send(cmd,value) {
    try {
      if(cmd==='boot'){
        let state;
        try { state=JSON.parse(localStorage.getItem(key)||'{}'); } catch {}
        receive({type:'boot',permitted:true,state});
      } else if(cmd==='read'||cmd==='access') {
        readBoard();
      } else if(cmd==='export') {
        if(value.format==='HS87T-V122-1'&&!original) {
          download({...value,format:'HS87T-preview-1'},'HS87T-Preview');
          toast('已导出网页预览草稿。导入真实备份后再编辑，才能交给原生 Studio。');
          return;
        }
        download(value,value.format==='HS87T-macro-1'?'HS87T-Macro':'HS87T-Profile');
        toast('已请求导出 JSON。文件可能包含宏，请妥善保管。');
      } else if(cmd==='save') {
        localStorage.setItem(key,JSON.stringify(value));
        receive({type:'saved'});
      } else if(cmd==='backup'||cmd==='import') {
        if((macroEdit||!equalBank(base,draft))&&!confirm('加载文件可能替换未保存的草稿。继续吗？'))return;
        selectFile(cmd==='backup');
      } else if(cmd==='showOriginal'&&original) {
        download({format:'HS87T-V122-1',name:'HS87T',bytes:original},'HS87T-Backup');
      } else if(cmd==='help') {
        modal('连接 HS87T','<p>支持两节五号电池版 HS87T RGB，固件 V1.22。使用 USB 数据线，拨到中间有线档，长按键盘原来的 Fn + S 切到 Mac 模式。</p>'+
          '<p>点击「连接键盘」，在 Chrome 或 Edge 的设备列表选择 HS 87T RGB。浏览器可能需要系统许可。2.4G 接收器和蓝牙不能读写配置。</p>'+
          '<p>网页只在你主动连接时读取配置，完成后即释放接口。也可以直接打开 Studio 的 JSON 或含 manifest.json 的备份文件夹。</p>'+
          '<p>编辑数据留在本机。使用「导出草稿」下载配置，再在原生 Studio 中读取同一把键盘、导入并核对差异。离线空白布局只是预览。</p>');
      }
    } catch(e){explain(e,'文件操作');}
  }
  function summary(){
    const supported=!!navigator.hid&&window.isSecureContext;
    $('read').textContent=live?'重新读取':'连接键盘';
    $('read').disabled=rec||!supported;
    $('write').disabled=rec||macroEdit;
    $('write').textContent='导出草稿';
    $('connect').innerHTML='<strong class="'+(live?'valid':'')+'">'+
      (live?'已读取快照':lastSession?'本地配置':'离线编辑')+'</strong><span class="detail">'+
      (live?'HS 87T RGB · V1.22 · 7 个区段已核对 · '+esc(lastSession):
        !supported?'此浏览器仅支持离线编辑。连接键盘请使用桌面 Chrome 或 Edge。':
        lastSession?esc(lastSession)+' · 未访问设备':'USB 有线 · Mac 模式 · 干电池版 V1.22')+
      '</span>'+btn('import','导入 JSON','outline')+btn('backup','打开备份','outline')+btn('help','连接帮助','plain');
  }
  function deviceInfo() {
    return '<div class="stack"><div class="card stack"><h2>当前配置</h2><p>'+
      (live?'已通过 WebHID 双读校验。读取后已释放接口。':lastSession?'文件已加载。未连接键盘。':'当前是空白预览，连接键盘或打开原始备份后再开始编辑。')+
      '</p><div class="row wrap">'+btn('read',live?'重新读取':'连接键盘','outline')+
      btn('backup','打开备份文件夹')+btn('help','连接帮助')+'</div></div>'+
      '<div class="card stack"><h2>快照与恢复</h2><p>在浏览器本地编辑，导出的 JSON 可在同一把键盘的 Studio 中核对。原始快照与改动分开保存。</p>'+
      (original?'<div class="row wrap">'+btn('showOriginal','导出原始快照')+btn('restoreMap','还原键位')+btn('restoreAll','还原草稿','danger')+'</div>':
      '<small>连接或导入完整备份后，可在这里还原草稿。</small>')+'</div></div></div>';
  }
  function enter(){ document.body.classList.remove('welcome'); }
  document.getElementById('pair').onclick=()=>send('read');
  document.getElementById('skip').onclick=()=>{enter();status('当前为离线预览。导入完整备份后，可为同一把键盘制作 Studio 配置。');};
  if(!navigator.hid||!window.isSecureContext) {
    document.getElementById('tip').textContent='当前浏览器可离线编辑。连接设备请用桌面版 Chrome 或 Edge。';
    document.getElementById('pair').disabled=true;
  }
  document.getElementById('keyart').innerHTML=[0,1].map((_,side)=>
    '<div class="keysheet">'+Array.from({length:42},(_,i)=>
    '<div>'+((side?['F4','F5','F6','F7','F8','F9','F10','4','5','6','7','8','9','0','R','T','Y','U','I','O','P','F','G','H','J','K','L',';','V','B','N','M']:['esc','F1','F2','F3','F4','F5','F6','~','1','2','3','4','5','6','tab','Q','W','E','R','T','Y','⇪','A','S','D','F','G','H','⇧','Z','X','C','V','B','N'])[i]||'')+'</div>').join('')+'</div>').join('');
  return {send,summary,deviceInfo,enter};
})();
