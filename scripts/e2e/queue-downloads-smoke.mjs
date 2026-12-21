import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const base=process.env.LYRIC_TEST_URL||'http://127.0.0.1:5177/';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge',args:['--autoplay-policy=no-user-gesture-required']});
const context=await browser.newContext({viewport:{width:412,height:915},isMobile:true,hasTouch:true});
await context.addInitScript(()=>{
 window.__load=path=>import(performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname===path).at(-1)?.name||path);
 window.CapacitorCustomPlatform={name:'android'};
 window.__downloads=[{taskId:'1',songInfo:{id:1,name:'Midnight — 离线音乐',ar:[{name:'HaruMusic'}],picUrl:'/icon.png'},filename:'Midnight.flac',state:'completed',total:24500000,loaded:24500000,progress:100,createdAt:3},{taskId:'2',songInfo:{id:2,name:'正在下载的音乐',ar:[{name:'Artist'}],picUrl:'/icon.png'},state:'downloading',total:20000000,loaded:8000000,progress:40,createdAt:2},{taskId:'3',songInfo:{id:3,name:'可以重试的任务',ar:[],picUrl:'/icon.png'},state:'error',error:'网络连接中断，请重试',progress:0,createdAt:1}];
 window.__downloads=JSON.parse(sessionStorage.getItem('haru-e2e-downloads')||'null')||window.__downloads;
 window.Capacitor = {
   convertFileSrc: path => location.origin + '/__offline_fixture' + path,
   nativeCallback: () => 'stub-listener',
   PluginHeaders: [
     { name: 'HaruMedia', methods: [{name:'update',rtype:'promise'},{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}] },
     { name: 'HaruDownloads', methods: ['list','remove','openFolder','enqueue','playbackFile','readMetadata','saveMetadata'].map(name => ({ name, rtype: 'promise' })) }
   ],
   nativePromise: async (plugin, method, options) => {
     if (plugin !== 'HaruDownloads') return {};
     if (method === 'list') return { tasks: window.__downloads };
     if (method === 'playbackFile') {
       (window.__fileCalls ||= []).push(options.taskId);
       return { path: '/task-' + options.taskId + '.wav' };
     }
     if (method === 'remove') {
       window.__downloads = window.__downloads.filter(task => task.taskId !== options.taskId);
       return {};
     }
     if (method === 'readMetadata') {
       const task = window.__downloads.find(task => task.taskId === options.taskId);
       if (!task) throw new Error('No fixture for task');
       const saved = JSON.parse(sessionStorage.getItem('fixture-metadata-' + task.taskId) || '{}');
       return {
         songInfo: task.songInfo,
         saved,
         embedded: task.taskId === '1' ? {
           lyrics: '[00:02.00]离线歌词第一行\n[00:10.00]离线歌词第二行',
           cover: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lD8AAAAASUVORK5CYII='
         } : undefined
       };
     }
     if (method === 'saveMetadata') {
       const coverPath = options.metadata.cover ? '/cover-' + options.taskId + '.png' : '';
       sessionStorage.setItem('fixture-metadata-' + options.taskId, JSON.stringify({
         lyric: options.metadata.lyric,
         cover: coverPath
       }));
       return { coverPath };
     }
     return {};
   }
 };
});
await context.route('http://127.0.0.1:30488/**',route=>{const url=route.request().url();const artists=Array.from({length:24},(_,i)=>({id:i+1,name:'艺人 '+(i+1),picUrl:base+'resources/icon.png',albumSize:12}));return route.fulfill({json:url.includes('__health')?{service:'harumusic'}:url.includes('/artist/list')?{code:200,artists,more:false}:{code:200,data:[],albums:[],artists:[],result:{songs:[]}}});});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
if(process.env.HARU_SMOKE_DEBUG) page.on('console',event=>console.log(event.text()));

const out='artifacts/ui-0.1.16';mkdirSync(out,{recursive:true});
const wav=new Uint8Array(44+16000*30),view=new DataView(wav.buffer);const txt=(o,t)=>[...t].forEach((c,i)=>view.setUint8(o+i,c.charCodeAt(0)));txt(0,'RIFF');view.setUint32(4,wav.length-8,true);txt(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);txt(36,'data');view.setUint32(40,wav.length-44,true);
await context.route('**/__offline_fixture/**',route=>{
 if (route.request().url().endsWith('.png')) {
   return route.fulfill({
     contentType: 'image/png',
     body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lD8AAAAASUVORK5CYII=', 'base64')
   });
 }
 const requested=route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
 const headers={'Access-Control-Allow-Origin':'*','Accept-Ranges':'bytes'};
 if(!requested) return route.fulfill({body:Buffer.from(wav),contentType:'audio/wav',headers});
 const start=Number(requested[1]),end=requested[2] ? Math.min(Number(requested[2]),wav.length-1) : wav.length-1;
 if(start>end) return route.fulfill({status:416,headers:{...headers,'Content-Range':`bytes */${wav.length}`}});
 return route.fulfill({status:206,body:Buffer.from(wav.subarray(start,end+1)),contentType:'audio/wav',headers:{...headers,'Content-Range':`bytes ${start}-${end}/${wav.length}`}});
});
await page.goto(base,{waitUntil:'domcontentloaded'});await page.locator('.intro-skip').click();await page.locator('.startup-intro').waitFor({state:'detached'});await page.getByText('我已阅读并同意',{exact:true}).click();await page.getByText('我已阅读并同意',{exact:true}).waitFor({state:'detached'});
async function seed(count=10){await page.evaluate(async count=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');const p=usePlayerStore();
 const songs=Array.from({length:count},(_,i)=>({id:i+1,source:'netease',name:'Track '+(i+1),ar:[{id:i+1,name:'Artist'+(i+1)}],picUrl:'',al:{name:'Collection'}}));
 p.playMusic=songs[0];p.setPlayList(songs);p.setPlayListDrawerVisible(true);
},count);await page.waitForSelector('.playlist-panel');await page.waitForTimeout(400);}
const order=()=>page.evaluate(async()=>{const {usePlayerStore}=await window.__load('/store/modules/player.ts');const p=usePlayerStore();return {ids:p.playList.map(s=>s.id),index:p.playListIndex,current:p.playMusic.id};});
await seed(25);const queue=page.getByRole('dialog',{name:'播放队列',exact:true});
assert.ok(await queue.isVisible());assert.equal(await queue.locator('[aria-current="true"]').count(),1);
const upcoming=queue.getByRole('button',{name:'待播',exact:true});
await upcoming.click();assert.equal(await upcoming.getAttribute('aria-pressed'),'true');
assert.equal(await queue.locator('[aria-current="true"]').count(),0);
assert.ok(await queue.getByRole('button',{name:'拖动调整 Track 2 的顺序',exact:true}).isDisabled());
await page.getByRole('searchbox',{name:'搜索播放队列'}).fill('artist14');assert.equal(await queue.locator('.queue-row').count(),1);assert.ok(await queue.getByText('Track 14',{exact:true}).isVisible());assert.equal(await order().then(o=>o.ids.length),25);
await page.screenshot({path:out+'/queue-upcoming.png',style:'#__vue-devtools-container__ {display:none !important}'});
await page.getByRole('button',{name:'定位当前',exact:true}).click();await queue.getByRole('button',{name:'Track 5 的队列操作',exact:true}).click();await page.getByText('下一首播放',{exact:true}).click();assert.equal((await order()).ids[1],5);
await page.getByRole('button',{name:'仅保留当前',exact:true}).click();assert.deepEqual((await order()).ids,[1]);
await seed(10);
const grip=queue.getByRole('button',{name:'拖动调整 Track 1 的顺序',exact:true});const source=await grip.boundingBox(),target=await queue.locator('[data-queue-key]').nth(2).boundingBox();
const x=source.x+source.width/2,y=source.y+source.height/2,ty=target.y+target.height/2;
const cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(ty-y)*i/8}]});
assert.equal(await queue.locator('.queue-dragging').count(),1);await page.screenshot({path:out+'/queue-drag.png'});
await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.deepEqual((await order()).ids.slice(0,4),[2,3,1,4]);assert.equal((await order()).index,2);
await page.waitForTimeout(150);await queue.getByRole('button',{name:'拖动调整 Track 1 的顺序',exact:true}).focus();await page.keyboard.press('ArrowDown');assert.deepEqual((await order()).ids.slice(0,4),[2,3,4,1]);
await seed(55);await page.getByRole('button',{name:'定位当前',exact:true}).click();await page.waitForTimeout(100);
const firstGrip=await queue.getByRole('button',{name:'拖动调整 Track 1 的顺序',exact:true}).boundingBox();const viewport=await queue.locator('.playlist-panel-content').boundingBox();
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:firstGrip.x+22,y:firstGrip.y+22}]});
await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:firstGrip.x+22,y:viewport.y+viewport.height-4}]});await page.waitForTimeout(600);
assert.ok(await queue.locator('.v-vl').evaluate(e=>e.scrollTop)>100,'edge dragging autoscrolls long queues');
await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});assert.equal((await order()).ids[0],1,'cancel leaves order unchanged');
await page.getByRole('button',{name:'定位当前',exact:true}).click();
await page.getByRole('button',{name:'清空队列',exact:true}).click();await page.getByText('清空播放队列？',{exact:true}).waitFor();
await page.waitForTimeout(340);await page.screenshot({path:out+'/queue-confirm.png',style:'#__vue-devtools-container__ {display:none!important}'});
assert.ok(await page.locator('.queue-confirmation .n-dialog__action button').evaluateAll(buttons=>buttons.length===2&&buttons.every(el=>el.offsetWidth>=100&&el.offsetHeight>=44)),'queue confirmation offers two large independent actions');
const confirmTop=await page.evaluate(()=>{const d=[...document.querySelectorAll('.n-dialog')].find(e=>e.textContent.includes('清空播放队列？'));const r=d.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.n-dialog')===d;});assert.equal(confirmTop,true,'confirmation must render over the queue');
await page.evaluate(async()=>{const {dismissTopOverlay}=await window.__load('/services/overlayStack.ts');dismissTopOverlay();});await page.getByText('清空播放队列？',{exact:true}).waitFor({state:'detached'});assert.ok(await queue.isVisible(),'Back closes confirmation first');
await page.screenshot({path:out+'/queue.png'});
await page.setViewportSize({width:320,height:740});await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
await page.screenshot({path:out+'/queue-small.png'});await page.keyboard.press('Escape');await queue.waitFor({state:'detached'});
await page.locator('.mobile-header').getByRole('button',{name:'下载管理'}).click();await page.waitForSelector('.download-list li');
await page.getByRole('tab',{name:'失败',exact:true}).click();assert.equal(await page.locator('.download-list li').count(),1);
await page.getByRole('searchbox',{name:'搜索下载音乐'}).fill('not found');assert.equal(await page.locator('.download-list li').count(),0);
await page.getByRole('button',{name:'清除下载搜索'}).click();
assert.equal(await page.getByRole('searchbox',{name:'搜索下载音乐'}).inputValue(),'');
await page.getByRole('tab',{name:'全部',exact:true}).click();
await page.evaluate(()=>{window.__downloads.push({taskId:'4',songInfo:{id:4,name:'Afterglow',ar:[{name:'HaruMusic'}]},filename:'Afterglow.flac',state:'completed',total:2000000,loaded:2000000,progress:100,createdAt:4});window.dispatchEvent(new Event('haru-download-added'));});await page.waitForFunction(()=>document.querySelectorAll('.download-list li').length===4);
await page.getByRole('searchbox',{name:'搜索下载音乐'}).fill('harumusic');await page.getByRole('tab',{name:'已完成',exact:true}).click();assert.equal(await page.locator('.download-list li').count(),2);
await page.getByRole('button',{name:'播放已下载',exact:true}).click();await page.waitForFunction(()=>window.__fileCalls?.includes('4'));
await page.waitForFunction(async()=>{const {audioService}=await window.__load('/services/audioService.ts');const {usePlayerStore}=await window.__load('/store/modules/player.ts');return !usePlayerStore().playMusic.playLoading&&!audioService.getCurrentSound().paused&&audioService.getCurrentSound().readyState>=2;});
assert.deepEqual((await order()).ids,['android-download:4','android-download:1']);
assert.equal(await page.evaluate(async()=>{const {usePlayerStore}=await window.__load('/store/modules/player.ts');return usePlayerStore().nextPlay();}),true);await page.waitForFunction(()=>window.__fileCalls?.includes('1'));
await page.waitForFunction(async()=>{const {audioService}=await window.__load('/services/audioService.ts');return audioService.getCurrentTrack()?.id==='android-download:1'&&!audioService.getCurrentSound().paused;});
await context.route('**/__offline_fixture/task-missing.wav',route=>route.fulfill({status:404,body:'missing'}));
const failedSkip=await page.evaluate(async()=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');
 const {audioService}=await window.__load('/services/audioService.ts');
 const p=usePlayerStore();
 const missing={id:'android-download:missing',source:'local',name:'Unavailable file',picUrl:''};
 const added=p.appendToQueue([missing,missing]);
 const result=await p.nextPlay();
 return {added,result,index:p.playListIndex,current:p.playMusic.id,sound:audioService.getCurrentTrack()?.id,paused:audioService.getCurrentSound().paused};
});
assert.deepEqual(failedSkip,{added:1,result:false,index:1,current:'android-download:1',sound:'android-download:1',paused:false});
let releaseBuffer;
const heldBuffer = new Promise(resolve => { releaseBuffer = resolve; });
await context.route('**/__offline_fixture/task-slow.wav',async route=>{
 await heldBuffer;
 await route.fulfill({body:Buffer.from(wav),contentType:'audio/wav'}).catch(()=>{});
});
await page.evaluate(async()=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');
 const p=usePlayerStore();
 p.removeFromPlayList('android-download:missing','local');
 p.appendToQueue([{id:'android-download:slow',source:'local',name:'Delayed WAV',picUrl:''}]);
 window.__pendingSkip=p.nextPlay();
});
const pending=page.locator('.mobile-mini-controls').getByRole('status');
// The mini player previews the incoming title while the current track stays active.
async function assertBuffering(title) {
  await pending.filter({hasText:'正在缓冲'}).waitFor();
  assert.equal(await page.locator('.mini-song-title').textContent(),title);
  assert.equal((await order()).current,'android-download:1');
}
await assertBuffering('Delayed WAV');
await page.screenshot({path:out+'/playback-buffering-mobile.png',style:'#__vue-devtools-container__ {display:none !important}'});
await page.locator('.mobile-mini-controls').getByRole('button',{name:'取消加载'}).click();
await pending.waitFor({state:'detached'});
assert.equal(await page.locator('.mini-song-title').textContent(),'Midnight — 离线音乐');
releaseBuffer();
assert.equal(await page.evaluate(()=>window.__pendingSkip),false);
assert.equal((await order()).current,'android-download:1');
assert.equal((await order()).index,1);
assert.ok(await page.evaluate(async()=>{
 const {audioService}=await window.__load('/services/audioService.ts');
 return !audioService.getCurrentSound().paused&&audioService.getCurrentTrack()?.id==='android-download:1';
}));
let releaseRemovedTrack;
const removedTrackGate = new Promise(resolve => { releaseRemovedTrack = resolve; });
await context.route('**/__offline_fixture/task-removed.wav',async route=>{
 await removedTrackGate;
 await route.fulfill({body:Buffer.from(wav),contentType:'audio/wav'}).catch(()=>{});
});
await page.evaluate(async()=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');
 const p=usePlayerStore();
 p.removeFromPlayList('android-download:slow','local');
 p.appendToQueue([{id:'android-download:removed',source:'local',name:'Remove while buffering',picUrl:''}]);
 window.__removedSkip=p.nextPlay();
});
await assertBuffering('Remove while buffering');
await page.locator('.mobile-mini-controls').getByRole('button',{name:'播放队列'}).click();
await queue.getByRole('button',{name:'取消加载 Remove while buffering',exact:true}).waitFor();
await page.waitForFunction(()=>{
 const panel=document.querySelector('.playlist-panel');
 return panel&&getComputedStyle(panel).opacity==='1'&&![...panel.classList].some(name=>name.includes('enter-active'));
});
await page.getByText('无法播放所选歌曲，请重试或选择其他歌曲',{exact:true}).waitFor({state:'detached'});
assert.ok(await queue.locator('.queue-actions').evaluate(e=>e.scrollWidth<=e.clientWidth));
await page.screenshot({path:out+'/queue-pending-mobile.png',style:'#__vue-devtools-container__ {display:none !important}'});
await queue.getByRole('button',{name:'Remove while buffering 的队列操作',exact:true}).click();
await page.getByText('移出队列',{exact:true}).click();
await pending.waitFor({state:'detached'});
releaseRemovedTrack();
assert.equal(await page.evaluate(()=>window.__removedSkip),false);
assert.equal((await order()).current,'android-download:1');
assert.equal((await order()).index,1);
await queue.getByRole('button',{name:'关闭播放队列'}).click();
await queue.waitFor({state:'detached'});
await page.evaluate(async()=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');
 const {audioService}=await window.__load('/services/audioService.ts');
 usePlayerStore().handlePause();
 audioService.seek(12);
});
await page.waitForFunction(()=>{
 const saved=JSON.parse(localStorage.getItem('playProgress'));
 return saved?.songId==='android-download:1'&&saved.source==='local'&&Math.abs(saved.progress-12)<0.1;
},null,{timeout:6000}).catch(async error=>{
 const state=await page.evaluate(async()=>{
  const {audioService}=await window.__load('/services/audioService.ts');
  const sound=audioService.getCurrentSound();
  return {saved:localStorage.getItem('playProgress'),song:audioService.getCurrentTrack()?.id,clock:sound.currentTime,seeking:sound.seeking,duration:sound.duration,src:sound.src};
 });
 throw Error(JSON.stringify({state,errors}),{cause:error});
});
await page.evaluate(async()=>{
 const {readPlaybackProgress}=await window.__load('/utils/playerUtils.ts');
 if(readPlaybackProgress({id:'android-download:1',source:'netease'})!==0) throw Error('Wrong source inherited progress');
});
const downloadSnapshot=await page.evaluate(()=>window.__downloads);
await page.evaluate(tasks=>sessionStorage.setItem('haru-e2e-downloads',JSON.stringify(tasks)),downloadSnapshot);
await page.reload();
await page.waitForFunction(async()=>{
 const {usePlayerStore}=await window.__load('/store/modules/player.ts');
 const {nowTime}=await window.__load('/hooks/MusicHook.ts');
 return usePlayerStore().playMusic?.id==='android-download:1'&&Math.abs(nowTime.value-12)<0.15;
});
const playButton=page.locator('.mobile-mini-controls').getByRole('button',{name:'播放',exact:true});
await playButton.click();
await page.waitForFunction(async()=>{
 const {audioService}=await window.__load('/services/audioService.ts');
 const sound=audioService.getCurrentSound();
 return audioService.getCurrentTrack()?.id==='android-download:1'&&!sound.paused&&sound.currentTime>=11.9&&sound.currentTime<18;
});
await page.waitForFunction(async () => {
  const { usePlayerStore } = await window.__load('/store/modules/player.ts');
  const { nowIndex, lrcArray } = await window.__load('/hooks/MusicHook.ts');
  return usePlayerStore().playMusic.picUrl?.endsWith('/cover-1.png') &&
    lrcArray.value[nowIndex.value]?.text === '离线歌词第二行';
});
await page.screenshot({path:out+'/downloads-offline.png'});
await page.getByRole('searchbox',{name:'搜索下载音乐'}).fill('');await page.getByRole('tab',{name:'失败',exact:true}).click();await page.getByRole('button',{name:'清理失败任务',exact:true}).click();await page.getByText('清理 1 个失败任务？',{exact:true}).waitFor();
await page.getByRole('button',{name:'清理',exact:true}).click();await page.waitForFunction(()=>window.__downloads.every(task=>task.state!=='error'));assert.equal(await page.evaluate(()=>window.__downloads.filter(task=>task.state==='completed').length),2);
await page.evaluate(async()=>{const {usePlayerStore}=await window.__load('/store/modules/player.ts');const p=usePlayerStore();p.setMusicFull(true);});await page.waitForSelector('#mobile-drawer-target');
await page.evaluate(async()=>{const {usePlayerStore}=await window.__load('/store/modules/player.ts');usePlayerStore().setPlayListDrawerVisible(true);});await queue.waitFor();await page.waitForTimeout(200);
assert.ok(await queue.evaluate(e=>e.contains(document.activeElement)),'queue focus remains inside when opened above the full player');
await page.evaluate(async()=>{const {dismissTopOverlay}=await window.__load('/services/overlayStack.ts');dismissTopOverlay();});await queue.waitFor({state:'detached'});
assert.equal(await page.evaluate(async()=>{const {usePlayerStore}=await window.__load('/store/modules/player.ts');return usePlayerStore().musicFull;}),true);
assert.deepEqual(errors,[]);console.log('Queue edits, delayed-track removal, offline switching and resume after reload passed.');
await browser.close();
