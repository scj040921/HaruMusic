// Run against a fresh Vite dev server; PLAYWRIGHT_MODULE may point to a local Playwright module.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import { mkdirSync } from 'node:fs';
const browser = await chromium.launch({headless:true, channel:'msedge', args:['--autoplay-policy=no-user-gesture-required','--mute-audio']});
const android = process.env.TEST_COVER_GESTURES === '1';
const localRaster = process.env.TEST_LOCAL_RASTER === '1';
const page = await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true,
 ...(android?{userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Mobile Safari/537.36'}:{})});
if (localRaster) await page.addInitScript(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen', {value:undefined});
});
if (android) {
 await page.addInitScript(()=>{
   window.CapacitorCustomPlatform={name:'android'};
   sessionStorage.setItem('haru-intro-seen','1');
   window.Capacitor={nativeCallback:()=> 'stub',nativePromise:async()=>({}),PluginHeaders:[
     {name:'HaruMedia',methods:[{name:'update',rtype:'promise'},{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}
   ]};
 });
 await page.route('http://127.0.0.1:30488/**', route=>route.fulfill({json:{service:'harumusic',code:200,albums:[],artists:[],result:{songs:[]}}}));
}
await page.addInitScript(()=>{
 window.__loadTestModule=path=>import(performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname===path).at(-1)?.name||path);
});
const errors=[];page.on('pageerror', e=>errors.push(e.message));
await page.goto(process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5175/',{waitUntil:'domcontentloaded'});
await page.waitForSelector('#app > *');
await page.getByText('我已阅读并同意',{exact:true}).click();
await page.getByText('我已阅读并同意',{exact:true}).waitFor({state:'detached'});
await page.evaluate(async()=>{
 const {usePlayerStore}=await window.__loadTestModule('/store/modules/player.ts');
 const {usePlayerCoreStore}=await window.__loadTestModule('/store/modules/playerCore.ts');
 const hook=await window.__loadTestModule('/hooks/MusicHook.ts');
 const core=usePlayerCoreStore(); const player=usePlayerStore();
 const cover='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#36685d"/><circle cx="180" cy="220" r="170" fill="#b9b989"/><path d="M0 500 500 220 500 500" fill="#202e40"/></svg>');
 const lines=Array.from({length:15},(_,i)=>({text:i===3?'This is a longer lyric line that should wrap completely without clipping':'第 '+(i+1)+' 行 · 随音乐慢慢流动',trText:'这是完整显示的翻译歌词',startTime:i*3000,duration:3000}));
 core.playMusic={id:'fixture',source:'local',name:'沉浸歌词测试',picUrl:cover,ar:[{id:1,name:'HaruMusic'}],lyric:{lrcArray:lines,lrcTimeArray:lines.map((_,i)=>i*3),hasWordByWord:false}};
 player.setMusicFull(true);
 await new Promise(r=>setTimeout(r,300));
 hook.lrcArray.value=lines;hook.lrcTimeArray.value=lines.map((_,i)=>i*3);hook.nowIndex.value=3;hook.nowTime.value=9.5;
});
await page.waitForSelector('#mobile-drawer-target .lyrics-wrapper');
await page.waitForTimeout(800);
await page.evaluate(async()=>{const h=await window.__loadTestModule('/hooks/MusicHook.ts');const {audioService}=await window.__loadTestModule('/services/audioService.ts');const bytes=new Uint8Array(44+16000*30);const v=new DataView(bytes.buffer);const txt=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));txt(0,'RIFF');v.setUint32(4,bytes.length-8,true);txt(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);txt(36,'data');v.setUint32(40,bytes.length-44,true);const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));const {usePlayerCoreStore}=await window.__loadTestModule('/store/modules/playerCore.ts');await audioService.play(url,usePlayerCoreStore().playMusic,false,9.5);h.nowIndex.value=2;await new Promise(r=>setTimeout(r,100));h.nowIndex.value=3;});
await page.waitForTimeout(1000);
console.log('clock',await page.evaluate(async()=>{const h=await window.__loadTestModule('/hooks/MusicHook.ts');const a=(await window.__loadTestModule('/services/audioService.ts')).audioService;return {time:a.getCurrentSound()?.currentTime,index:h.nowIndex.value,times:h.lrcTimeArray.value};}));
mkdirSync('artifacts/ui-0.1.14',{recursive:true});
console.log(await page.evaluate(()=>({ids:[...document.querySelectorAll('[id=lyric-line-3]')].map(e=>({parent:e.parentElement.className,rect:e.getBoundingClientRect().toJSON()})),scroll:document.querySelector('.lyrics-wrapper').scrollTop,behavior:getComputedStyle(document.querySelector('.lyrics-wrapper')).scrollBehavior})));
await page.screenshot({path:'artifacts/ui-0.1.14/normal.png'});
console.log(await page.locator('.lyrics-wrapper .now-text').evaluate(e=>({text:e.innerText,opacity:getComputedStyle(e).opacity,transform:getComputedStyle(e).transform,rect:e.getBoundingClientRect().toJSON(),parent:e.parentElement.getBoundingClientRect().toJSON()})));
assert.equal(await page.locator('.unified-controls').evaluate(e=>getComputedStyle(e).backgroundImage),'none','controller background must not introduce a gradient band');
const titleStyle=await page.locator('.ios-layout-container .song-info .song-title').evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('.song-info').getBoundingClientRect(),s=getComputedStyle(e);return {center:Math.abs(r.left+r.width/2-p.left-p.width/2),weight:Number(s.fontWeight),size:parseFloat(s.fontSize),align:s.textAlign};});
console.log('title',titleStyle);
assert.ok(titleStyle.center<2 && titleStyle.weight>=700 && titleStyle.size>=28 && titleStyle.align==='center','Player title must be centered, bold and prominent');
const focus = await page.locator('.lyrics-wrapper .now-text').evaluate(e=>{const a=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return {delta:Math.abs(a.top+a.height/2-b.top-b.height/2),text:e.innerText};});
assert.ok(focus.delta < 8, 'normal lyric must remain centered');
assert.ok(focus.text.includes('without clipping'));
if (android) {
  const light = page.locator('.artwork-atmosphere-light');
  assert.ok(await light.evaluate(c=>{
    const ctx=c.getContext('2d');
    const sample=(x,y)=>ctx.getImageData(x,y,1,1).data.slice(0,3).join();
    return c.width===128 && c.height===128 && sample(32,42)!==sample(0,127);
  }), 'the cached atmosphere must contain cover tones');
  const readLight = () => light.evaluate(el => el.style.transform);
  const startLight = await readLight();
  await page.evaluate(async () => {
    const { audioService } = await window.__loadTestModule('/services/audioService.ts');
    const hook = await window.__loadTestModule('/hooks/MusicHook.ts');
    audioService.seek(9.4);
    hook.nowTime.value = audioService.getCurrentSound().currentTime;
  });
  await page.waitForFunction(start => {
    const light = document.querySelector('.artwork-atmosphere-light');
    return light?.style.transform && light.style.transform !== start;
  }, startLight);
  // Exercise the actual audio clock and both lyric hosts. A seek inside one
  // line should reuse the spans, while a mode change must rebind them.
  await page.evaluate(async () => {
    const h = await window.__loadTestModule('/hooks/MusicHook.ts');
    const { audioService } = await window.__loadTestModule('/services/audioService.ts');
    window.originalLines = h.lrcArray.value;
    h.lrcArray.value = h.lrcArray.value.map((line, i) => i !== 3 ? line : {
      ...line, hasWordByWord: true, words: [
        { text:'来', startTime:9000, duration:1000 },
        { text:'回', startTime:9750, duration:1000 }
      ]
    });
    window.seekWord = time => {
      audioService.seek(time);
      h.nowTime.value = audioService.getCurrentSound().currentTime;
    };
  });
  const wordFill = async (selector,time,expected) => {
    await page.evaluate(time => window.seekWord(time), time);
    await page.waitForFunction(({selector,expected}) => {
      const nodes = document.querySelectorAll(selector + ' .now-text .lyric-word');
      return nodes.length === 2 && expected.every((value,i) =>
        Math.abs(parseFloat(nodes[i].style.getPropertyValue('--word-progress'))-value)<1);
    }, {selector, expected}, {timeout:2500});
  };
  await wordFill('.lyrics-wrapper', 9.875, [87.5,12.5]);
  await wordFill('.lyrics-wrapper', 9.25, [25,0]);
  await page.locator('.lyrics-expand').click();
  await wordFill('.lyrics-scroller', 10.5, [100,75]);
  await page.getByRole('button',{name:'退出纯歌词'}).click();
  await wordFill('.lyrics-wrapper', 9.5, [50,0]);
  await page.evaluate(async () => {
    const h = await window.__loadTestModule('/hooks/MusicHook.ts');
    h.lrcArray.value = window.originalLines;
  });
  await page.waitForTimeout(450);
  mkdirSync('artifacts/android-motion',{recursive:true});
  await page.addStyleTag({content:'#__vue-devtools-container__ {display:none!important}'});
  const cover = page.locator('#mobile-drawer-target .cover-container');
  const client = await page.context().newCDPSession(page);
  const touch=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
  await page.evaluate(async()=>{
    const {usePlayerStore}=await window.__loadTestModule('/store/modules/player.ts');
    const {usePlaylistStore}=await window.__loadTestModule('/store/modules/playlist.ts');
    const player=usePlayerStore(),queue=usePlaylistStore();
    const audio=(await window.__loadTestModule('/services/audioService.ts')).audioService;
    const track={...player.playMusic,playMusicUrl:audio.getCurrentSound().src};
    const blob=await (await fetch(track.playMusicUrl)).blob();
    queue.playList=[{...track,id:2,name:'潮汐'},track,
      {...track,id:3,name:'山海之间',playMusicUrl:URL.createObjectURL(blob)}];
    queue.playListIndex=1;
    window.steps=[];
    player.$onAction(({name})=>{
      if(name==='nextPlay')window.steps.push(1);
      if(name==='prevPlay')window.steps.push(-1);
    });
    window.testAudio=audio;
  });
  for (const x of [2,410]) {
    await touch('touchStart',x,185);
    await touch('touchMove',205,185);
    assert.equal(await page.locator('.swipe-cue').count(),0,'back must not trigger a skip preview');
    assert.equal(await cover.evaluate(e=>e.style.translate),'');
    await touch('touchEnd');
  }
  assert.deepEqual(await page.evaluate(()=>window.steps),[]);
  await touch('touchStart',205,185);
  await touch('touchMove',80,185);
  await page.waitForSelector('.swipe-cue.armed',{timeout:2000});
  assert.match(await page.locator('.swipe-cue').textContent(),/下一首山海之间/);
  await page.waitForTimeout(330);
  await page.screenshot({path:'artifacts/android-motion/skip-preview.png'});
  await touch('touchCancel');
  await page.waitForTimeout(450);
  assert.deepEqual(await page.evaluate(()=>window.steps),[]);
  assert.equal(await cover.evaluate(e=>e.style.translate),'');
  for (const x of [70,330]) {
    await touch('touchStart',205,185);
    await touch('touchMove',x,187);
    await touch('touchEnd');
    await page.waitForFunction(id=>window.testAudio.getCurrentTrack()?.id===id &&
      !window.testAudio.getCurrentSound().paused && window.testAudio.getCurrentSound().currentTime>0,
      x===70?3:'fixture',{timeout:4000});
    await page.waitForTimeout(430);
  }
  assert.deepEqual(await page.evaluate(()=>window.steps),[1,-1]);
  assert.ok(await cover.evaluate(e=>e.classList.contains('full-style')));
  await page.evaluate(async()=>{
    const {usePlayerCoreStore}=await window.__loadTestModule('/store/modules/playerCore.ts');
    usePlayerCoreStore().handlePause();
    window.testAudio.seek(9.5);
  });
  await page.waitForTimeout(300);
  await cover.tap();
  await page.waitForSelector('.record-style .cover-image',{timeout:2000});
  await page.waitForTimeout(450);
  const angle=()=>page.locator('.record-style .cover-image').evaluate(e=>parseFloat(getComputedStyle(e).rotate));
  assert.ok(Math.abs(await angle()-171)<1,'rotation is based on paused audio position');
  await page.getByRole('slider',{name:'播放进度'}).press('ArrowLeft');
  await page.waitForTimeout(300);
  assert.ok(Math.abs(await angle()-81)<1,'seeking while paused rotates the record');
  await page.getByRole('slider',{name:'播放进度'}).press('ArrowRight');
  await cover.tap();await page.waitForTimeout(450);
  assert.equal(await page.locator('.deck-layers img').count(),2);
  await cover.tap();await page.waitForTimeout(450);
  await page.emulateMedia({reducedMotion:'reduce'});
  await touch('touchStart',205,185);await touch('touchMove',65,185);
  assert.equal(await cover.evaluate(e=>e.style.translate),'');
  await touch('touchCancel');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await touch('touchStart',205,185);await touch('touchMove',208,355);
  await page.waitForTimeout(100);
  await page.screenshot({path:'artifacts/android-motion/pull-player.png'});
  await touch('touchEnd');
  await cover.waitFor({state:'hidden',timeout:2200});
  await page.waitForTimeout(520);
  await page.locator('.mini-song-info').click({timeout:2400});
  await cover.waitFor({state:'visible',timeout:2000});
  await page.waitForTimeout(550);
  assert.deepEqual(await page.evaluate(()=>window.steps),[1,-1]);
}
await page.locator('.lyrics-expand').click();await page.waitForTimeout(600);
assert.ok(await page.getByRole('button',{name:'退出纯歌词'}).evaluate(e=>getComputedStyle(e.querySelector('i')).opacity==='1'),'pure lyrics keeps the exit icon visible');
assert.ok(await page.locator('.fullscreen-lyrics').evaluate(e=>e.querySelector('.fullscreen-header').getBoundingClientRect().bottom<=e.querySelector('.lyrics-scroller').getBoundingClientRect().top),'lyrics cannot scroll across the title');
assert.match(await page.locator('.unified-controls [role="slider"]').getAttribute('aria-valuetext'),/\d+:\d+ \/ \d+:\d+/);
await page.screenshot({path:'artifacts/ui-0.1.14/pure.png',style:'#__vue-devtools-container__ {display:none !important}'});
const scroller=page.locator('.lyrics-scroller');
if (android) assert.equal(await scroller.evaluate(e=>getComputedStyle(e,'::-webkit-scrollbar').width),'0px');
const particles=page.locator('.lyric-particles');
const particleFrame=()=>particles.evaluate(c=>c.toDataURL());
if(process.env.PROFILE_CPU) {
 await (await import('./profile-scene.mjs')).profileScene(page,'lyrics');
 await page.waitForTimeout(750);
}
await page.waitForSelector('.lyric-particles.ready');
if (!localRaster) {
 assert.ok(page.workers().some(w=>w.url().includes('particle.worker')), 'particle worker must be running');
 for(const layer of ['.lyric-particles', '.cover-lights']) {
   assert.ok(await page.locator(layer).evaluate(c=>{
     try { c.getContext('2d'); return false; } catch(e) { return e.name==='InvalidStateError'; }
   }), layer+' should be owned by the worker');
 }
}
const glowFrame=()=>page.locator('.cover-lights').evaluate(c=>c.toDataURL());
const glow=await glowFrame();
assert.ok(glow.length>5000,'cover light layer should be painted');
const still=await particleFrame();
assert.ok(still.length>15000);
await page.waitForTimeout(80);
assert.equal(await particleFrame(),still,'paused particles drifted');
assert.equal(await glowFrame(),glow,'paused light drifted');
for(const time of [12.2,15.2,18.2]) {
 await page.evaluate(async(time)=>{const h=await window.__loadTestModule('/hooks/MusicHook.ts');const {audioService}=await window.__loadTestModule('/services/audioService.ts');audioService.seek(time);h.nowTime.value=audioService.getCurrentSound().currentTime;h.nowIndex.value=Math.floor(h.nowTime.value/3);},time);
 await page.waitForTimeout(70);
}
await page.waitForTimeout(950);
const fastFocus=await scroller.evaluate(e=>{const line=e.querySelector('.now-text'),r=line.getBoundingClientRect(),p=e.getBoundingClientRect();return {delta:Math.abs(r.top+r.height/2-p.top-p.height/2),text:line.textContent};});
if(android) assert.notEqual(await glowFrame(),glow,'cover lighting should follow seeking');
if(android) assert.notEqual(await particleFrame(),still,'particles should follow seeking');
await page.emulateMedia({reducedMotion:'reduce'});
assert.equal(await particles.isVisible(),false);
await page.emulateMedia({reducedMotion:'no-preference'});
assert.ok(fastFocus.delta<10,'rapid clock-driven line changes settle at the center');
assert.ok(fastFocus.text.includes('第 7 行'));

const before=await scroller.evaluate(e=>e.scrollTop);
const cdp=await page.context().newCDPSession(page);
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:210,y:620}]});
await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:210,y:390}]});
await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await page.waitForTimeout(250);
assert.ok(Math.abs(await scroller.evaluate(e=>e.scrollTop)-before)>40, 'lyrics must respond to touch dragging');
const timeline=page.getByRole('slider',{name:'播放进度',exact:true});
const bounds=await timeline.boundingBox();
assert.ok(bounds.height>=44);
const touchAt=fraction=>[{x:Math.round(bounds.x+bounds.width*fraction),y:Math.round(bounds.y+bounds.height/2)}];
const audioTime=()=>page.evaluate(async()=> (await window.__loadTestModule('/services/audioService.ts')).audioService.getCurrentSound().currentTime);
const beforeCancel=await audioTime();
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touchAt(0.25)});
await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touchAt(0.72)});
assert.ok(Number(await timeline.getAttribute('aria-valuenow'))>=21);
assert.ok(await timeline.evaluate(el=>{
 const rect = selector=>el.querySelector(selector).getBoundingClientRect();
 const thumb=rect('.progress-thumb'), fill=rect('.progress-fill'), track=rect('.progress-track');
 return Math.abs(thumb.x+thumb.width/2-fill.right)<1 && Math.abs(fill.width/track.width-0.72)<0.01;
}), 'scrub cursor must stay registered to the fill');
if (android) {
  assert.match(await page.locator('.scrub-line').innerText(),/第 8 行/);
  await page.waitForTimeout(300);
  await page.screenshot({path:'artifacts/android-motion/lyric-preview.png'});
}
assert.equal(await audioTime(),beforeCancel,'drag only previews');
await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
assert.equal(await audioTime(),beforeCancel,'cancel keeps the actual position');
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touchAt(0.45)});
await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touchAt(0.75)});
await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
assert.ok(Math.abs(await audioTime()-22.5)<0.25);
await timeline.press('ArrowLeft');
assert.ok(Math.abs(await audioTime()-17.5)<0.25);
await timeline.press('Home');
assert.equal(await audioTime(),0);
assert.deepEqual(errors,[]);
await page.getByRole('button',{name:'播放设置',exact:true}).click();
const dialog=page.getByRole('dialog',{name:'播放设置'});await dialog.waitFor();
assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)),'opening the sheet moves focus inside');
await page.keyboard.press('Shift+Tab');assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)),'backward Tab stays inside');
await page.keyboard.press('Tab');assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)),'forward Tab wraps');
await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
assert.equal(await page.getByRole('button',{name:'播放设置',exact:true}).evaluate(e=>e===document.activeElement),true,'closing restores trigger focus');
await page.getByRole('button',{name:'播放设置',exact:true}).click();await dialog.waitFor();
const dismissed=await page.evaluate(async()=>{const {dismissTopOverlay}=await window.__loadTestModule('/services/overlayStack.ts');return dismissTopOverlay();});assert.equal(dismissed,true);await dialog.waitFor({state:'detached'});
assert.ok(await page.locator('#mobile-drawer-target').isVisible(),'native Back closes settings before the player');
await page.getByRole('button',{name:'播放设置',exact:true}).click();await dialog.waitFor();
await page.setViewportSize({width:320,height:740});await page.waitForTimeout(450);
const sheet=await dialog.evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {left:r.left,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,radius:parseFloat(s.borderTopLeftRadius)};});
assert.ok(sheet.left>=12&&sheet.right<=sheet.width-12&&sheet.bottom<=sheet.height-12&&sheet.radius>=24,'sheet floats within the narrow screen');
await page.screenshot({path:'artifacts/ui-0.1.14/settings-small.png'});
await page.getByText('播放诊断',{exact:true}).click();
assert.ok(await page.getByRole('textbox',{name:'播放诊断内容'}).isVisible());
await page.getByRole('button',{name:'复制诊断',exact:true}).click();
await page.getByRole('button',{name:/已复制|已选中/}).waitFor({state:'visible'});
if (android) {
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'退出纯歌词'}).click();
 await page.setViewportSize({width:916,height:412});
 const controls=page.locator('.split-player .landscape-main-controls');
 await controls.waitFor({timeout:3000});
 await page.waitForTimeout(600);
 assert.equal(await page.locator('.deck-layers img').count(),2);
 const rail=page.locator('.landscape-progress-container');
 assert.ok((await rail.boundingBox()).x>458);
 assert.ok((await controls.boundingBox()).x>458);
 assert.equal(await controls.locator('button').count(),5);
 const checkControls=async(name)=>{
   const metrics=await controls.locator('button').evaluateAll(items=>items.map(el=>{
     const {x,width,height}=el.getBoundingClientRect();
     return {x,width,height,background:getComputedStyle(el).backgroundColor};
   }));
   await page.screenshot({path:'artifacts/android-motion/'+name+'.png',style:'#__vue-devtools-container__ {display:none!important}'});
   assert.ok(metrics.every((r,i)=>r.width>=44 && r.height>=44 && (!i || r.x>=metrics[i-1].x+metrics[i-1].width+6)),name+' has separate touch targets');
   assert.notEqual(metrics[2].background,metrics[1].background,'play/pause stays distinct in landscape');
 };
 await checkControls('player-landscape');
 await controls.locator('.next').tap();
 await page.waitForSelector('.split-player.controls-hidden',{timeout:5500});
 await page.waitForTimeout(450);
 assert.equal(await controls.evaluate(el=>getComputedStyle(el).opacity),'0');
 const now=await audioTime();await page.touchscreen.tap(660,200);await page.waitForTimeout(500);
 assert.equal(await controls.evaluate(el=>getComputedStyle(el).opacity),'1');
 assert.ok(Math.abs((await audioTime())-now)<1.5,'waking controls should not seek');
 await page.setViewportSize({width:640,height:320});await page.waitForTimeout(500);
 await checkControls('player-landscape-small');
 const lyrics=await page.locator('.landscape-lyrics-scroller').boundingBox();
 const spectrum=await page.evaluate(async()=>{
   const audio=window.testAudio;
   const {usePlayerCoreStore}=await window.__loadTestModule('/store/modules/playerCore.ts');
   const {createMusicSpectrum}=await window.__loadTestModule('/services/musicSpectrum.ts');
   const probe=createMusicSpectrum();
   const bytes=await (await fetch(audio.getCurrentSound().src)).arrayBuffer();
   const samples=new Int16Array(bytes,44);
   for(let i=0;i<samples.length;i++){
     const t=i/8000;
     samples[i]=t<.6?0:14000*Math.sin(2*Math.PI*t*(t<1.5?95:2400));
   }
   const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
   const sound=await audio.play(url,usePlayerCoreStore().playMusic,true,0);
   const data={quiet:0,bass:0,attack:0,treble:0};
   const start=performance.now();
   while(sound.currentTime<2.5 && performance.now()-start<5000){
     const energy=probe.sample();
     if(sound.currentTime<.5)data.quiet=Math.max(data.quiet,energy.bass);
     if(sound.currentTime<1.5){
       data.bass=Math.max(data.bass,energy.bass);
       data.attack=Math.max(data.attack,energy.attack);
     }else data.treble=Math.max(data.treble,energy.treble);
     await new Promise(r=>setTimeout(r,35));
   }
   probe.release();
   sound.pause();
   URL.revokeObjectURL(url);
   return data;
 });
 console.log('spectrum',spectrum);
 assert.ok(spectrum.quiet<.05 && spectrum.bass>.18 && spectrum.attack>.2 && spectrum.treble>.06);
 assert.ok(lyrics.height<=320 && lyrics.y+lyrics.height-66<(await rail.boundingBox()).y+8);
 assert.deepEqual(errors,[]);
}
console.log('Mobile lyric focus, wrapping, pure mode, touch scrolling and diagnostics UI passed.');
await browser.close();


