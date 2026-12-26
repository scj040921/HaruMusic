import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
const { _electron } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out=resolve('artifacts/ui-0.1.16');mkdirSync(out,{recursive:true});
const profile=resolve('artifacts/desktop-ui-profile-0.1.16');mkdirSync(profile,{recursive:true});
const samples=16000*30;
const wav=Buffer.alloc(44+samples);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples,40);
const localUrl=path=>'local:///'+path.replaceAll('\\','/').split('/').map(encodeURIComponent).join('/');
const firstFile=resolve(profile,'First fixture.wav'),secondFile=resolve(profile,'Second fixture.wav');
writeFileSync(firstFile,wav);writeFileSync(secondFile,wav);
const occupied=createServer((_,res)=>{res.writeHead(503);res.end('test fixture');});
await new Promise(resolve=>occupied.listen(0,'127.0.0.1',resolve));
const occupiedPort=occupied.address().port;
const settings=JSON.parse(readFileSync('src/main/set.json','utf8'));
writeFileSync(resolve(profile,'config.json'),JSON.stringify({set:{...settings,musicApiPort:occupiedPort}}));
let app;
try {
 app=await _electron.launch({executablePath:resolve('node_modules/electron/dist/electron.exe'),args:['--user-data-dir='+profile,'out/main/index.js'],timeout:30000});
 assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile,'desktop fixture must use an isolated profile');
 const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(process.env.HARU_SMOKE_DEBUG) page.on('console',entry=>console.log(entry.text()));
 await page.waitForLoadState('domcontentloaded');
 const activePort=await page.evaluate(()=>window.electron.ipcRenderer.sendSync('get-store-value','set').musicApiPort);
 assert.notEqual(activePort,occupiedPort,'desktop startup must move past an occupied real port');
 await page.addInitScript(()=>{
  const originalPlay=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(...args){
   if(this instanceof HTMLAudioElement) window.__playedAudio=this;
   return originalPlay.apply(this,args);
  };
 });
 const ready=await fetch('http://127.0.0.1:'+activePort+'/__fixture_not_found',{signal:AbortSignal.timeout(3000)});
 assert.equal(ready.status,404,'API must already be listening when the renderer is available');
 if(process.env.HARU_EXPECTED_WINDOWS_LATEST){
 const liveUpdater=await app.evaluate(async (_electron,fixtureRoot)=>{
  const require=process.getBuiltinModule('module').createRequire(fixtureRoot+'/package.json');
  const config=require('./package.json').build.publish[0];
  const updater=new (require('electron-updater').NsisUpdater)(config);
  updater.currentVersion=new updater.currentVersion.constructor('0.1.14');
  updater.forceDevUpdateConfig=true;
  updater.autoDownload=false;
  updater.autoInstallOnAppQuit=false;
  updater.logger=null;
  const result=await updater.checkForUpdates();
  return {latest:result?.updateInfo.version,
   available:result?.isUpdateAvailable,files:result?.updateInfo.files.map(file=>file.url)};
 },resolve('.'));
 assert.equal(liveUpdater.latest,process.env.HARU_EXPECTED_WINDOWS_LATEST);
 assert.equal(liveUpdater.available,true);
 assert.ok(liveUpdater.files.some(name=>name.endsWith('-win-x64.exe')));
 }
 await page.evaluate(()=>{localStorage.setItem('haru-salt-mode','true');localStorage.setItem('haru-liquid-mode','false');localStorage.removeItem('haru-sidebar-collapsed');localStorage.setItem('music-full-config',JSON.stringify({fontSize:28,saltPlayerTheme:'dark'}));});
 await page.reload();
 const agree=page.getByText('我已阅读并同意',{exact:true});if(await agree.isVisible())await agree.click();
 await page.waitForSelector('.liquid-sidebar');
 assert.equal(await page.getByText('切换 Salt UI',{exact:true}).count(),0);
 assert.deepEqual(await page.evaluate(()=>({old:localStorage.getItem('haru-salt-mode'),liquid:localStorage.getItem('haru-liquid-mode')})),{old:null,liquid:'true'});
 await page.evaluate(()=>{
  const pinia=document.getElementById('app').__vue_app__.config.globalProperties.$pinia;
  const core=pinia._s.get('playerCore');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#185b64"/><circle cx="400" cy="270" r="180" fill="#ddbc8c"/><path d="M0 360L600 90V600H0" fill="#333b4c"/></svg>';
  const lines=['光落在窗边','风吹过空旷的站台','我看见远处的云','轻轻掠过屋顶','天色慢慢变浅'].map((text,i)=>({text,startTime:i*4,endTime:(i+1)*4}));
  core.playMusic={lyric:{lrcArray:lines,lrcTimeArray:lines.map(line=>line.startTime),hasWordByWord:false},id:'desktop-fixture',source:'local',name:'Liquid / 光的形状',ar:[{id:1,name:'HaruMusic'}],picUrl:'data:image/svg+xml,'+encodeURIComponent(svg),primaryColor:'#346a72'};
 });
 await page.waitForSelector('.music-play-bar');await page.waitForTimeout(300);
 await page.locator('.music-content-title').first().click();
 await page.waitForSelector('.liquid-now-playing');await page.waitForTimeout(600);
 assert.equal(await page.locator('[class*="salt-"]').count(),0);
 const config=await page.evaluate(()=>JSON.parse(localStorage.getItem('music-full-config')));
 assert.equal(config.fontSize,28);assert.equal(Object.keys(config).some(k=>k.startsWith('salt')),false);
 await page.locator('.lyric-particles.ready').waitFor({timeout:4000});
 assert.ok(page.workers().length>0,'packaged desktop particle renderer should run off the main thread');
 await page.screenshot({path:resolve(out,'desktop-liquid.png')});
 const expanded=page.locator('.liquid-full');
 const line=expanded.locator('.liquid-lyric-line').first();
 await line.waitFor({timeout:3500});
 await line.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-1,clientY:innerHeight-1})));
 const lyricActions=expanded.getByRole('group',{name:'歌词操作'});
 await lyricActions.waitFor({timeout:3500});
 await page.waitForTimeout(280);
 assert.ok(await lyricActions.evaluate(el=>{const r=el.getBoundingClientRect();return r.right<=innerWidth&&r.bottom<=innerHeight;}),'lyric menu stays inside the window');
 await lyricActions.screenshot({path:resolve(out,'desktop-lyric-actions.png')});
 await page.keyboard.press('Escape');
 await lyricActions.waitFor({state:'detached',timeout:2500});
 assert.ok(await line.evaluate(el=>el===document.activeElement),'closing the lyric menu restores focus to its line');
 await expanded.getByRole('button',{name:'歌词设置',exact:true}).click();
 const options=page.locator('.lyric-settings');
 await options.waitFor({timeout:5000});
 await page.waitForTimeout(380);
 await options.screenshot({path:resolve(out,'desktop-lyrics-settings.png')});
 const toggle=options.getByRole('switch').last();
 const before=await toggle.getAttribute('aria-checked');
 await toggle.click();
 assert.notEqual(await toggle.getAttribute('aria-checked'),before);
 await toggle.click();
 await options.getByRole('tab').nth(2).click();
 assert.equal(await options.getByRole('slider').count(),4);
 await page.waitForTimeout(320);
 await options.screenshot({path:resolve(out,'desktop-lyrics-type.png')});
 await expanded.getByRole('button',{name:'歌词设置',exact:true}).click();
 await options.waitFor({state:'hidden'});
 await expanded.getByRole('button',{name:'关闭窗口',exact:true}).click();
 const confirmClose=page.getByRole('dialog',{name:'关闭应用'});
 await confirmClose.waitFor({timeout:5000});
 await page.waitForTimeout(380);
 await confirmClose.screenshot({path:resolve(out,'desktop-close.png')});
 await page.keyboard.press('Escape');
 await confirmClose.waitFor({state:'detached',timeout:3000});
 assert.ok(await expanded.isVisible());

 await page.evaluate(()=>{const pinia=document.getElementById('app').__vue_app__.config.globalProperties.$pinia;const queue=pinia._s.get('playlist'),core=pinia._s.get('playerCore');queue.setPlayList([core.playMusic,...Array.from({length:14},(_,i)=>({id:i+10,source:'netease',name:'Desktop selection '+i,ar:[{name:'Collection'}],picUrl:'',al:{name:'Album'}}))]);queue.setPlayListDrawerVisible(true);});
 const queue=page.getByRole('dialog',{name:'播放队列',exact:true});await queue.waitFor();
 await page.getByRole('searchbox',{name:'搜索播放队列'}).fill('selection 7');assert.equal(await queue.locator('.queue-row').count(),1);
 assert.ok(await queue.evaluate(e=>e.contains(document.activeElement)));
 await page.waitForFunction(()=>{const e=document.querySelector('.playlist-panel');return e&&getComputedStyle(e).opacity==='1'&&![...e.classList].some(c=>c.includes('enter-active'));});
 const material=await queue.evaluate(e=>({opacity:getComputedStyle(e).opacity,background:getComputedStyle(e).backgroundColor,blur:getComputedStyle(e).backdropFilter}));
 assert.equal(material.opacity,'1');assert.equal(material.background,'rgb(255, 255, 255)');assert.equal(material.blur,'none');
 await page.screenshot({path:resolve(out,'desktop-queue.png')});
 await page.getByRole('button',{name:'关闭播放队列',exact:true}).click();await queue.waitFor({state:'detached'});assert.ok(await page.locator('.liquid-now-playing').isVisible());
 await page.evaluate(()=>{
  const globals=document.getElementById('app').__vue_app__.config.globalProperties;
  globals.$pinia._s.get('playerCore').setMusicFull(false);
  return globals.$router.push('/set');
 });
 await page.getByRole('button',{name:'收起侧边栏'}).click();
 assert.ok(await page.locator('.liquid-sidebar').getByRole('link',{name:'首页',exact:true}).isVisible());
 const materialToggle=page.getByRole('switch',{name:'降低透明度'});
 await page.locator('.music-play-bar').waitFor();
 const desktopHost=page.locator('.main-content .liquid-settings-page .n-scrollbar-container').first();
 await desktopHost.waitFor({timeout:4500});
 await desktopHost.evaluate(el=>el.scrollTop=169);
 await page.locator('.liquid-settings-nav .sticky-edge').waitFor({timeout:3000});
 assert.ok(await page.locator('.toolbar-edge').isHidden(),'only the sticky nav blurs the edge when it is present');
 await page.waitForTimeout(320);
 await page.screenshot({path:resolve(out,'desktop-header.png')});
 await desktopHost.evaluate(el=>el.scrollTop=0);
 await page.locator('.toolbar-edge.is-clear').waitFor({state:'attached',timeout:3000});
 await materialToggle.click();
 await page.waitForFunction(()=>document.documentElement.hasAttribute('data-reduce-transparency'));
 assert.ok(await page.locator('.sticky-edge span').evaluateAll(layers=>layers.length===3 && layers.every(layer=>getComputedStyle(layer).backdropFilter==='none')));
 for(const selector of ['.liquid-sidebar','.music-play-bar']) {
  const surface=await page.locator(selector).evaluate(e=>({blur:getComputedStyle(e).backdropFilter,background:getComputedStyle(e).backgroundColor,classes:e.className,canvas:getComputedStyle(e).getPropertyValue('--canvas')}));
  assert.equal(surface.blur,'none',selector);assert.ok(surface.background.startsWith('rgb('),`${selector}: ${JSON.stringify(surface)}`);
 }
 await page.screenshot({path:resolve(out,'desktop-hig-solid.png')});
 await materialToggle.click();
 await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-reduce-transparency'));
 const lyricWindowReady=app.waitForEvent('window');
 await page.evaluate(()=>window.api.openLyric());
 const lyricWindow=await lyricWindowReady;
 lyricWindow.on('pageerror',e=>errors.push(e.message));
 await lyricWindow.locator('.lyric-window').waitFor();
 await lyricWindow.waitForLoadState('load');
 await page.evaluate(()=>window.api.sendLyric(JSON.stringify({
  type:'full',nowIndex:0,nowTime:2,isPlay:true,
  lrcArray:[{text:'Verified media clock'},{text:'Next line'}],
  lrcTimeArray:[0,8],allTime:20,playMusic:{id:'clock-fixture',name:'Clock fixture'}
 })));
 const activeLine=lyricWindow.locator('.lyric-line-current .lyric-text-inner');
 const gradient=()=>activeLine.evaluate(e=>getComputedStyle(e).backgroundImage);
 await activeLine.getByText('Verified media clock').waitFor({timeout:5000});
 assert.match(await gradient(),/25%/,JSON.stringify(await activeLine.evaluate(e=>({inline:e.getAttribute('style'),computed:getComputedStyle(e).backgroundImage}))));
 await lyricWindow.waitForTimeout(550);
 assert.match(await gradient(),/25%/,'no highlight drift without an audio clock event');
 await lyricWindow.locator('.lyric-window').screenshot({
  path:resolve(out,'desktop-lyric-clock.png'),
  style:'.lyric-window {background:#1c1c1e !important}'
 });
 await page.evaluate(()=>window.api.sendLyric(JSON.stringify({type:'update',nowIndex:0,nowTime:0,isPlay:false})));
 await lyricWindow.waitForFunction(()=>{
  const line=document.querySelector('.lyric-line-current .lyric-text-inner');
  return line&&getComputedStyle(line).backgroundImage.includes(' 0%');
 });
 await page.evaluate(()=>window.electron.ipcRenderer.send('close-lyric'));
 const playbackResult=await page.evaluate(async ([first,second])=>{
  const pinia=document.getElementById('app').__vue_app__.config.globalProperties.$pinia;
  const core=pinia._s.get('playerCore'),queue=pinia._s.get('playlist');
  const tracks=[first,second].map((url,index)=>({
   id:'desktop-resume-'+index,source:'local',name:'Desktop WAV '+index,ar:[],picUrl:'',playMusicUrl:url
  }));
  queue.setPlayList(tracks);
  const started=await core.setPlayMusic(tracks[0]);
  const switched=started?await queue.nextPlay():false;
  return {started,switched,current:core.playMusic.id,error:window.__playedAudio?.error?.message};
 },[localUrl(firstFile),localUrl(secondFile)]);
 assert.deepEqual(playbackResult,{started:true,switched:true,current:'desktop-resume-1',error:undefined});
 await page.locator('.music-play-bar').getByRole('button',{name:'暂停',exact:true}).click();
 await page.locator('.music-content-title').first().click();
 const timeline=page.getByRole('slider',{name:'播放进度',exact:true});
 await timeline.waitFor();
 await timeline.scrollIntoViewIfNeeded();
 await timeline.press('Home');
 await timeline.press('ArrowRight');
 assert.equal(await page.evaluate(()=>window.__playedAudio.currentTime),5);
 await timeline.evaluate(async el=>{
  // The drawer can still be translating while the slider accepts keyboard input.
  const transitions=[];
  for(let node=el;node;node=node.parentElement)
   transitions.push(...node.getAnimations().filter(a=>a.effect.getComputedTiming().endTime<Infinity));
  await Promise.allSettled(transitions.map(a=>a.finished));
 });
 const bounds=await timeline.boundingBox();
 assert.ok(bounds.height>=44);
 const y=bounds.y+bounds.height/2;
 await page.mouse.move(bounds.x+bounds.width*0.2,y);
 await page.mouse.down();
 await page.mouse.move(bounds.x+bounds.width*0.4,y,{steps:6});
 assert.equal(await timeline.getAttribute('aria-valuenow'),'12');
 assert.equal(await page.evaluate(()=>window.__playedAudio.currentTime),5,'mouse drag only previews');
 await page.mouse.up();
 await page.waitForFunction(()=>{
  const saved=JSON.parse(localStorage.getItem('playProgress'));
  return saved?.songId==='desktop-resume-1'&&saved.source==='local'&&Math.abs(saved.progress-12)<0.15;
 },null,{timeout:6000}).catch(async error=>{
  throw Error(JSON.stringify(await page.evaluate(()=>({time:window.__playedAudio?.currentTime,
   stored:localStorage.getItem('playProgress'),slider:document.querySelector('.progress-bar')?.outerHTML}))),{cause:error});
 });
 await page.screenshot({path:resolve(out,'desktop-playback-scrub.png')});
 await page.reload();
 const resumeButton=page.locator('.music-play-bar').getByRole('button',{name:'播放',exact:true});
 await resumeButton.click();
 await page.waitForFunction(()=>{
  const audio=window.__playedAudio;
  return audio&&!audio.paused&&audio.currentTime>=11.9&&audio.currentTime<18;
 });
 if(!await timeline.isVisible()){
  await page.locator('.music-play-bar:visible .music-content-title').click();
 }
 await timeline.scrollIntoViewIfNeeded();
 const activeBounds=await timeline.boundingBox();
 const scrubY=activeBounds.y+activeBounds.height/2;
 await page.mouse.move(activeBounds.x+activeBounds.width*0.8,scrubY);
 await page.mouse.down();
 assert.ok(Number(await timeline.getAttribute('aria-valuenow'))>=23);
 assert.equal(await page.evaluate(()=>{
  const pinia=document.getElementById('app').__vue_app__.config.globalProperties.$pinia;
  return pinia._s.get('playlist').prevPlay();
 }),true);
 await page.mouse.up();
 assert.ok(await page.evaluate(()=>window.__playedAudio.currentTime<3),'a stale drag never seeks the new track');
 assert.deepEqual(errors,[]);console.log('Electron desktop lyric clock, WAV switching, scrubbing and resume after reload passed.');
} finally {await app?.close();await new Promise(resolve=>occupied.close(resolve));}
