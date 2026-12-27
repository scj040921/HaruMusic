import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const base=process.env.LYRIC_TEST_URL||'http://127.0.0.1:5177/';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const context=await browser.newContext({viewport:{width:412,height:915},isMobile:true,hasTouch:true});
const reportInteractions=process.env.PROFILE_INTERACTIONS ? await (await import('./profile-scene.mjs')).monitorInteractions(context) : null;
await context.addInitScript(()=>{
 window.CapacitorCustomPlatform={name:'android'};
 window.__downloads=[{taskId:'1',songInfo:{id:1,name:'Midnight — 离线音乐',ar:[{name:'HaruMusic'}],picUrl:'/icon.png'},filename:'Midnight.flac',state:'completed',total:24500000,loaded:24500000,progress:100,createdAt:3},{taskId:'2',songInfo:{id:2,name:'正在下载的音乐',ar:[{name:'Artist'}],picUrl:'/icon.png'},state:'downloading',total:20000000,loaded:8000000,progress:40,createdAt:2},{taskId:'3',songInfo:{id:3,name:'可以重试的任务',ar:[],picUrl:'/icon.png'},state:'error',error:'网络连接中断，请重试',progress:0,createdAt:1}];
 window.Capacitor={nativeCallback:()=> 'stub-listener',PluginHeaders:[{name:'HaruMedia',methods:[{name:'update',rtype:'promise'},{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]},{name:'HaruDownloads',methods:['list','remove','openFolder','enqueue','playbackFile'].map(name=>({name,rtype:'promise'}))}],nativePromise:async(plugin,method,options)=>{if(plugin==='HaruDownloads'){if(method==='list')return {tasks:window.__downloads};if(method==='remove'){window.__downloads=window.__downloads.filter(t=>t.taskId!==options.taskId);return {};}return {};}return {};}};
 window.Capacitor.PluginHeaders.push({name:'HaruBack',methods:[{name:'setEnabled',rtype:'promise'}]});
 const call=window.Capacitor.nativePromise;
 window.Capacitor.nativePromise=async(name,method,args)=>{
  if(name==='HaruBack'){window.__backEnabled=args.enabled;return {};}
  return call(name,method,args);
 };
});
let paginationAttempts = 0;
await context.route('http://127.0.0.1:30488/**', async route => {
 const path = new URL(route.request().url()).pathname;
 const artists = Array.from({ length: 24 }, (_, i) => ({
  id: i + 1, name: '艺人 ' + (i + 1), picUrl: base + 'icon.png', albumSize: 12
 }));
 if (path === '/__health') return route.fulfill({json:{service:'harumusic'}});
 if (path === '/artist/list') {
  const offset = new URL(route.request().url()).searchParams.get('offset');
  if (offset === '0') return route.fulfill({json:{code:200,artists,more:true}});
  assert.equal(offset, '24', 'retry must use the same server offset after a short page');
  await new Promise(resolve => setTimeout(resolve, 350));
  if (++paginationAttempts <= 2) return route.fulfill({status:500,json:{code:500}});
  return route.fulfill({json:{code:200,artists:artists.map(a=>({...a,id:a.id+24})),more:false}});
 }
 if (path === '/artist/detail') return route.fulfill({json:{code:200,data:{artist:artists[0]}}});
 if (path === '/artist/songs') return route.fulfill({json:{code:200,songs:[]}});
 if (path === '/artist/album') return route.fulfill({json:{code:200,hotAlbums:[]}});
 if (path === '/album') return route.fulfill({json:{code:200,album:{id:25,name:'封面样张',picUrl:base+'icon.png',artists:[artists[0]],artist:artists[0]},songs:[]}});
 if (path === '/top/album') return route.fulfill({json:{code:200,albums:[
  {id:25,name:'封面样张',picUrl:base+'icon.png',artists:[artists[0]]}
 ]}});
 return route.fulfill({json:{code:200,data:[],albums:[],artists:[],result:{songs:[]}}});
});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
const corner = (selector, pseudo = null) => page.locator(selector).first().evaluate((el, pseudo) => {
 const style = getComputedStyle(el, pseudo);
 return {
  radius: style.borderTopLeftRadius,
  shape: style.getPropertyValue('corner-shape'),
  advanced: CSS.supports('corner-shape', 'squircle')
 };
}, pseudo);
async function assertCorner(selector, expectedShape, radius) {
 await page.waitForFunction(
  ({ selector, radius, expectedShape }) => {
   const element = document.querySelector(selector);
   if (!element) return false;
   const style = getComputedStyle(element);
   const shapeMatches = !CSS.supports('corner-shape', 'squircle') ||
    new RegExp(expectedShape).test(style.getPropertyValue('corner-shape'));
   return shapeMatches && (!radius || style.borderTopLeftRadius === radius);
  },
  { selector, radius, expectedShape: expectedShape.source }, { timeout: 2500 }
 ).catch(async (cause) => {
  throw new Error(`${selector}: ${JSON.stringify(await corner(selector))}`, { cause });
 });
 const result = await corner(selector);
 if (radius) assert.equal(result.radius, radius, selector);
 if (result.advanced) assert.match(result.shape, expectedShape, selector);
 else assert.ok(parseFloat(result.radius) > 0, selector + ' retains a round-corner fallback');
}
const squircle = /^(squircle|superellipse\(2\))$/;
const capsule = /^superellipse\(1\.5\)$/;
const circle = /^(round|superellipse\(1\))$/;
const cornerShots = 'artifacts/android-motion';
async function back(phase,progress=0,edge=0) {
 await page.evaluate(data=>window.dispatchEvent(Object.assign(new Event('haru-back'),data)),{phase,progress,edge});
}
async function previewBack(selector,edge=0) {
 await page.waitForFunction(()=>window.__backEnabled===true,undefined,{timeout:3000});
 await back('start',0,edge);
 await back('progress',.65,edge);
 await page.waitForFunction(s=>Number(getComputedStyle(document.querySelector(s)).scale)<.99, selector, {timeout:2000});
}
mkdirSync(cornerShots, { recursive: true });
const screenshot = (name) => page.screenshot({
 path: `${cornerShots}/${name}.png`,
 animations: 'disabled',
 style: '#__vue-devtools-container__ { display: none !important; }'
});
await page.goto(base,{waitUntil:'domcontentloaded'});
await page.locator('.startup-intro').waitFor({timeout:20000});
const intro=page.locator('.startup-intro');
await intro.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.pause()));
await intro.locator('img').evaluate(img=>img.decode());
for (const ms of [240,680,1080]) {
 await intro.evaluate((el,ms)=>el.getAnimations({subtree:true}).forEach(a=>{a.currentTime=ms;}),ms);
 await page.screenshot({path:`${cornerShots}/intro-${ms}.png`,style:'#__vue-devtools-container__{display:none!important}'});
 if(ms===680) assert.ok(await intro.locator('.intro-wave').evaluate(el=>Number(getComputedStyle(el).opacity)>.8));
}
assert.equal(await page.evaluate(()=>document.getElementById('app').inert),true);
mkdirSync('artifacts/ui-0.1.14',{recursive:true});await page.screenshot({path:'artifacts/ui-0.1.14/startup.png'});
await page.locator('.intro-skip').click();await page.locator('.startup-intro').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>document.getElementById('app').inert),false);
await page.getByText('我已阅读并同意',{exact:true}).waitFor();
await assertCorner('.disclaimer-sheet', squircle, (await corner('.disclaimer-sheet')).advanced ? '40px' : '32px');
await screenshot('disclaimer');
await page.getByText('我已阅读并同意',{exact:true}).click();await page.getByText('我已阅读并同意',{exact:true}).waitFor({state:'detached'});
await page.locator('.home-list-card > .aspect-square').waitFor();
await assertCorner('.home-list-card > .aspect-square', squircle);
assert.equal((await corner('.home-list-card .cover-art')).radius, '0px');
await page.locator('.home-list-card img').first().evaluate(img=>img.decode());
async function checkHeaderButtons() {
  const metrics = await page.locator('.mobile-header .header-right').evaluate(group => {
    const style = getComputedStyle(group);
    const buttons = [...group.querySelectorAll('button')].map(button => button.getBoundingClientRect());
    return {
      background: style.backgroundColor, image: style.backgroundImage,
      shadow: style.boxShadow, blur: style.backdropFilter,
      rim: getComputedStyle(group,'::before').content,
      sizes: buttons.map(({width,height}) => [width,height]),
      gaps: buttons.slice(1).map((button,i) => button.left-buttons[i].right),
      right: buttons.at(-1).right
    };
  });
  assert.equal(metrics.background,'rgba(0, 0, 0, 0)');
  for (const key of ['image','shadow','blur','rim']) assert.equal(metrics[key],'none',key);
  assert.ok(metrics.sizes.every(([w,h])=>w>=44 && h>=44));
  assert.ok(metrics.gaps.every(gap=>gap>=8));
  assert.ok(metrics.right<=page.viewportSize().width-15);
}
await checkHeaderButtons();
await screenshot('home');
await assertCorner('.local-entry',capsule,'999px');
await page.waitForFunction(()=>window.__backEnabled===false,undefined,{timeout:2500});
await page.locator('.home-list-card').first().click();
await page.locator('.haru-art-flight').waitFor({timeout:2000});
await page.locator('.music-list-page').waitFor();
await page.waitForTimeout(550);
await previewBack('.mobile-content',1);
await page.screenshot({path:cornerShots+'/album-back.png',style:'#__vue-devtools-container__ {display:none!important}'});
await back('cancel');
await page.waitForTimeout(320);
assert.ok(await page.locator('.music-list-page').isVisible());
assert.equal(await page.locator('.android-back-destination').count(),0);
await previewBack('.mobile-content');
await back('commit');
await page.locator('.home-list-card').first().waitFor();
await page.waitForFunction(()=>window.__backEnabled===false);
for (const mode of ['back', 'finish']) {
 await page.evaluate(()=>sessionStorage.removeItem('haru-intro-seen'));
 await page.reload({waitUntil:'domcontentloaded'});
 await intro.waitFor();
 if (mode==='back') {
  assert.ok(await page.evaluate(async()=>{
   const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/services/overlayStack.ts').name;
   return (await import(url)).dismissTopOverlay();
  }));
 }
 await intro.waitFor({state:'detached',timeout:4000});
 assert.ok(await page.evaluate(()=>!document.getElementById('app').inert && sessionStorage.getItem('haru-intro-seen')==='1'));
}
await page.locator('.mobile-header').getByRole('button',{name:'下载管理'}).click();await page.waitForSelector('.download-list li').catch(async e=>{console.log('DEBUG',await page.evaluate(()=>({text:document.body.innerText,platform:window.Capacitor?.getPlatform(),headers:window.Capacitor?.PluginHeaders,records:window.__downloads})),errors);await page.screenshot({path:'artifacts/android-download-ui-debug.png'});throw e;});
assert.equal(await page.locator('.download-list li').count(),3);await page.waitForTimeout(500);
await assertCorner('.download-list img', squircle);
await assertCorner('.download-search', capsule, '999px');
await assertCorner('.download-actions .icon-only', circle, '50%');
mkdirSync('artifacts/ui-0.1.14',{recursive:true});await page.screenshot({path:'artifacts/ui-0.1.14/downloads-light.png'});
const sizes=await page.locator('.android-downloads button').evaluateAll(elements=>elements.filter(e=>e.getBoundingClientRect().width>0).map(e=>e.getBoundingClientRect().height));assert.ok(sizes.every(h=>h>=44));
const downloadTabs = page.getByRole('tablist', {name:'下载状态'});
await downloadTabs.getByRole('tab',{name:'全部'}).press('ArrowRight');
assert.equal(await downloadTabs.getByRole('tab',{selected:true}).innerText(),'下载中');
await downloadTabs.getByRole('tab',{name:'已完成'}).click();
assert.equal(await page.locator('.download-list li').count(),1);
await page.waitForFunction(() => {
  const indicator = document.querySelector('.download-tabs .m-tab-row__indicator');
  const selected = document.querySelector('.download-tabs [aria-selected=true]');
  return Math.abs(indicator.getBoundingClientRect().left-selected.getBoundingClientRect().left)<1;
}, undefined, {timeout:2000});
await page.getByRole('button',{name:'删除下载文件'}).click();
await page.locator('.n-dialog').waitFor();
await assertCorner('.n-dialog', squircle, (await corner('.n-dialog')).advanced ? '40px' : '32px');
await assertCorner('.n-dialog .n-button', capsule, '999px');
assert.match(await page.locator('.n-dialog').evaluate(e=>getComputedStyle(e).backdropFilter),/blur/);
assert.ok(await page.locator('.n-dialog .n-button').evaluateAll((buttons) =>
 buttons.every((button) => button.offsetHeight >= 44 && button.offsetWidth >= 100)
));
await screenshot('download-dialog');
const dropButton=page.locator('.n-dialog .n-button').first();
const dropBox=await dropButton.boundingBox();
await page.mouse.move(dropBox.x+12,dropBox.y+20);await page.mouse.down();
await page.mouse.move(dropBox.x+dropBox.width-12,dropBox.y+20,{steps:6});await page.waitForTimeout(130);
assert.ok(await dropButton.evaluate(e=>e.hasAttribute('data-droplet') && getComputedStyle(e).scale!=='none' && parseFloat(getComputedStyle(e).translate)>0));
await page.mouse.move(2,2);await page.mouse.up();
await page.waitForFunction(()=>!document.querySelector('[data-droplet]'),undefined,{timeout:1500});
await previewBack('.n-dialog'); await back('cancel'); await page.waitForTimeout(320);
await page.getByText('保留',{exact:true}).click();await page.getByText('删除下载文件？',{exact:true}).waitFor({state:'detached'});assert.equal(await page.locator('.download-list li').count(),1);
await page.setViewportSize({width:320,height:740});await page.evaluate(async()=>{const url=performance.getEntriesByType('resource').map(e=>e.name).find(n=>new URL(n).pathname==='/store/modules/settings.ts');const {useSettingsStore}=await import(url||'/store/modules/settings.ts');useSettingsStore().theme='dark';document.documentElement.classList.add('dark');});await page.waitForTimeout(300);await page.screenshot({path:'artifacts/ui-0.1.14/downloads-small-dark.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
await checkHeaderButtons();
await page.emulateMedia({reducedMotion:'reduce'});await page.evaluate(()=>sessionStorage.removeItem('haru-intro-seen'));await page.reload();await page.waitForSelector('.android-downloads');assert.equal(await page.locator('.startup-intro').count(),0);assert.equal(await page.evaluate(()=>document.getElementById('app').inert),false);
await page.setViewportSize({width:412,height:915});
await page.evaluate(()=>document.documentElement.style.setProperty('--safe-area-inset-top','24px'));
for(const path of ['/artists','/mobile-search','/set','/history','/downloads']) {
 await page.goto(base+'#'+path);
 await page.evaluate(()=>document.documentElement.style.setProperty('--safe-area-inset-top','24px'));
 if(path==='/set') await page.locator('.liquid-settings-page .mobile-edge-scroll').waitFor();
 await page.waitForTimeout(450);
 const geometry=await page.evaluate(()=>{const h=document.querySelector('.mobile-header').getBoundingClientRect();const c=document.querySelector('.mobile-content').getBoundingClientRect();return {headerBottom:h.bottom,contentTop:c.top,contentBottom:c.bottom};});
 assert.equal(geometry.contentTop,0,path+' viewport must extend beneath the floating header');
 const bars = await page.evaluate(() => ({
  native: getComputedStyle(document.querySelector('.mobile-edge-scroll'), '::-webkit-scrollbar').width,
  visibleRails: [...document.querySelectorAll('.n-scrollbar-rail--vertical')].filter(el =>
   getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length
  ).length
 }));
 assert.equal(bars.native,'0px',path+' should hide the native side scrollbar');
 assert.equal(bars.visibleRails,0,path+' should hide vertical UI rails');
 const bodyTop=await page.locator('.mobile-edge-body').first().evaluate(e=>parseFloat(getComputedStyle(e).paddingTop));
 assert.ok(bodyTop>=96,path+' must inset initial content inside the scroll host');
 assert.ok(geometry.contentBottom<=916,path+' scroll viewport must stay inside the window');
 if(path==='/artists' || path==='/set') {
  const header=page.locator('.mobile-header');
  const host=page.locator('.mobile-edge-scroll');
  await header.getByRole('button',{name:'返回'}).focus();
  const extent=await host.evaluate(e=>e.scrollHeight-e.clientHeight);
  assert.ok(extent>=48,`${path} must have a vertical scroll extent, received ${extent}`);
  await host.evaluate(e=>e.scrollTop=24);
  await page.waitForFunction(()=>document.querySelector('.mobile-edge-scroll').scrollTop>=24);
  assert.equal(await header.getAttribute('inert'),null,'scrolling must not hide a focused control');
  await page.evaluate(()=>document.activeElement.blur());
  await host.evaluate(e=>e.scrollTop=48);
  await page.waitForFunction(()=>document.querySelector('.mobile-header').inert);
  await host.evaluate(e=>e.scrollTop-=20);
  await page.waitForFunction(()=>!document.querySelector('.mobile-header').inert);
  assert.ok(await host.evaluate(e=>e.scrollTop>0),'upward scroll reveals the header before reaching the top');
  const edge=page.locator('.mobile-top-edge');
  await page.locator('.mobile-top-edge:not(.is-clear,.is-compact)').waitFor();
  const strengths=await edge.locator('span').evaluateAll(layers=>layers.map(layer=>{
    const style=getComputedStyle(layer);
    return {filter:style.backdropFilter,mask:style.maskImage,pointer:style.pointerEvents};
  }));
  assert.ok(strengths.every(layer=>layer.mask.includes('gradient') && layer.pointer==='none'));
  assert.deepEqual(strengths.map(layer=>parseFloat(layer.filter.slice(5))),[2,7,16]);
  if(path==='/artists'){
    await host.evaluate(e=>e.scrollTop=150);
    await page.locator('.mobile-top-edge.is-compact').waitFor();
    await screenshot('header-compact');
    await host.evaluate(e=>e.scrollTop=125);
    await page.locator('.mobile-top-edge:not(.is-compact)').waitFor();
    await screenshot('header-progressive');
  }
  await host.evaluate(e=>e.scrollTop=0);
  await page.locator('.mobile-top-edge.is-clear').waitFor({state:'attached'});
 }
 if(path==='/artists') {
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.artist-card').first().click();
  await page.locator('img.haru-art-flight').waitFor({timeout:2000});
  await page.locator('.artist-avatar-wrapper .avatar-container').waitFor({timeout:2200});
  await page.waitForTimeout(500);await back('commit');
  await page.locator('.artist-card').first().waitFor({timeout:3000});
  await page.getByRole('button',{name:'加载更多',exact:true}).click();
  const artistScroll = page.locator('.mobile-edge-scroll');
  const scrollBefore = await artistScroll.evaluate(el=>el.scrollTop);
  await page.getByRole('button',{name:'加载失败，点击重试'}).waitFor();
  assert.equal(await page.locator('.artist-card').count(),24);
  assert.ok(scrollBefore > 0);
  assert.ok(await artistScroll.evaluate(el=>el.scrollTop)>0);
  await page.getByRole('button',{name:'加载失败，点击重试'}).click();
  await page.locator('.artist-card').nth(47).waitFor({state:'attached'});
  assert.ok(await artistScroll.evaluate(el=>el.scrollTop)>0);
  await screenshot('artists-paginated');
  await page.emulateMedia({reducedMotion:'reduce'});
 }
 if(path==='/mobile-search') {
  const search = page.locator('.mobile-search-page');
  const field = search.getByRole('searchbox');
  assert.equal(await search.locator('.header-back').count(),0);
  assert.ok(await search.locator('.search-button').isDisabled());
  await field.fill('Haru');
  await search.locator('.clear-icon').click();
  assert.equal(await field.inputValue(),'');
  assert.ok(await field.evaluate(el=>el===document.activeElement));
  await search.getByRole('tab',{name:'单曲'}).press('End');
  assert.equal(await search.getByRole('tab',{selected:true}).innerText(),'电台');
  await search.getByRole('tab',{name:'电台'}).press('Home');
  assert.ok(await search.locator('.m-tab-row__indicator').isHidden());
 }
 if(path==='/set') {
  const settings = page.getByRole('tablist',{name:'设置'});
  await settings.getByRole('tab',{name:'播放设置'}).click();
  await page.locator('.settings-content .n-select:visible').first().click();
  await page.locator('.n-base-select-menu').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.n-base-select-menu').waitFor({state:'hidden'});
  await page.setViewportSize({width:320,height:740});
  await page.getByText('配置音源',{exact:true}).click();
  const sourceDialog=page.locator('.responsive-panel');
  await sourceDialog.waitFor();
  const sourceInput=sourceDialog.locator('.source-import input');
  assert.ok(await sourceInput.evaluate(el=>el.offsetWidth>=240 && el.offsetHeight>=44),'source URL gets its own full-width row on compact screens');
  await screenshot('sources-compact');
  await page.keyboard.press('Escape');
  await sourceDialog.waitFor({state:'detached'});
  await settings.getByRole('tab',{name:'基础设置'}).click();
  assert.equal(await page.locator('.mobile-header').getByRole('button',{name:'设置',exact:true}).count(),0);
  const setting=page.getByRole('switch',{name:'降低透明度'});
  await setting.click();
  await page.waitForFunction(()=>document.documentElement.hasAttribute('data-reduce-transparency'));
  assert.ok(await page.locator('.mobile-top-edge span').evaluateAll(layers=>layers.length===3 && layers.every(layer=>getComputedStyle(layer).backdropFilter==='none')));
  await page.waitForFunction(()=>[...document.querySelectorAll('.mobile-header .header-btn')].every(el=>getComputedStyle(el).backdropFilter==='none'),{},{timeout:3500}).catch(async error=>{
   console.error(await page.locator('.header-right .header-btn').first().evaluate(e=>({html:document.documentElement.hasAttribute('data-reduce-transparency'),parent:e.parentElement.className,blur:getComputedStyle(e).backdropFilter,url:location.href})));throw error;
  });
  await page.screenshot({path:'artifacts/ui-0.1.14/settings-hig-narrow.png',style:'#__vue-devtools-container__ {display:none !important}'});
  await checkHeaderButtons();
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.hasAttribute('data-reduce-transparency'));
  await setting.click();
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-reduce-transparency'));
  await page.setViewportSize({width:412,height:915});
 }
}
await page.emulateMedia({reducedMotion:'no-preference'});await page.goto(base+'#/');await page.waitForSelector('.liquid-tab-slider');
await page.evaluate(async()=>{
 window.__loadTestModule=path=>import(performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname===path).at(-1)?.name||path);
 const {usePlayerCoreStore}=await window.__loadTestModule('/store/modules/playerCore.ts');
 usePlayerCoreStore().playMusic={id:'visual-fixture',source:'local',name:'Glass / 浮光',ar:[{name:'HaruMusic'}],picUrl:'/icon.png'};
});
// The window paints behind system bars. Controls stay inside asymmetric insets.
await page.setViewportSize({width: 640, height: 360});
await page.goto(base + '#/');
await page.locator('.mobile-bottom-menu').waitFor();
await page.locator('.mobile-header .header-btn').first().waitFor();
await page.locator('.mobile-mini-controls').waitFor();
await page.locator('.local-entry').first().waitFor({ state: 'visible' });
for (const [left, right] of [[116, 22], [22, 116]]) {
  await page.evaluate(([left, right]) => {
    const style = document.documentElement.style;
    for (const [edge, value] of Object.entries({left, right, top: 0, bottom: 24})) {
      style.setProperty('--safe-area-inset-' + edge, value + 'px');
    }
  }, [left, right]);
  await page.waitForFunction(([left, right]) => {
    const {left: start, right: end, bottom} = document.querySelector('.mobile-bottom-menu').getBoundingClientRect();
    const viewport = document.querySelector('.mobile-content').getBoundingClientRect();
    return viewport.left === 0 && viewport.right === innerWidth &&
      start >= left + 15 && end <= innerWidth - right - 15 && bottom <= innerHeight - 24;
  }, [left, right], { timeout: 2000 });
  const boxes = await page.evaluate(() => {
    const box = element => {
      const {left, right, bottom} = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {left, right, bottom, insets: [style.getPropertyValue('--safe-area-inset-left'),style.getPropertyValue('--safe-area-inset-bottom')],
        pos: [style.left, style.width, style.bottom]};
    };
    return {
      controls: [...document.querySelectorAll('.mobile-header .header-btn')].map(box),
      nav: box(document.querySelector('.mobile-bottom-menu')),
      player: box(document.querySelector('.mobile-mini-controls')),
      entry: box(document.querySelector('.local-entry')),
      sectionBottom: document.querySelector('.album-section h2').getBoundingClientRect().bottom,
      playerTop: document.querySelector('.mobile-mini-controls').getBoundingClientRect().top,
      viewport: document.querySelector('.mobile-content').getBoundingClientRect().toJSON()
    };
  });
  assert.ok(boxes.sectionBottom + 8 <= boxes.playerTop, 'first album heading should clear the mini player');
  assert.equal(boxes.viewport.left, 0);
  assert.equal(boxes.viewport.right, 640);
  assert.ok(boxes.entry.left >= left && boxes.entry.right <= 640 - right);
  for (const box of [...boxes.controls, boxes.nav, boxes.player]) {
    assert.ok(box.left >= left + 15 && box.right <= 640 - right - 15, JSON.stringify(box));
    assert.ok(box.bottom <= 360 - 24, JSON.stringify(box));
  }
  assert.ok(Math.abs((boxes.nav.left + boxes.nav.right) / 2 - (640 + left - right) / 2) < 2);
  await screenshot('immersive-landscape-' + left);
}
await page.evaluate(() => {
  for (const edge of ['top','right','bottom','left']) {
    document.documentElement.style.removeProperty('--safe-area-inset-' + edge);
  }
});
await page.setViewportSize({width:412,height:915});
await page.evaluate(()=>{
 // Deliberately colorful content lets the screenshot show transmitted colors below both pills.
 const content=document.querySelector('.n-scrollbar-content');
 const canvas=document.createElement('div');canvas.className='glass-test-content';
 canvas.style.cssText='height:1800px;background:linear-gradient(180deg,#abc8da,#e9c8be 45%,#78b9b3 70%,#b9bdce);border-radius:24px;margin:0 16px';
 content.replaceChildren(canvas);
});
await page.waitForSelector('.mobile-mini-controls');await page.waitForTimeout(300);
await page.evaluate(async()=>{
 const h=await window.__loadTestModule('/hooks/MusicHook.ts');
 h.allTime.value=200; h.nowTime.value=80;
});
const progress=page.locator('.mini-progress span');
await progress.waitFor();
assert.ok(await progress.evaluate(e=>Math.abs(new DOMMatrix(getComputedStyle(e).transform).a-.4)<.001));
await assertCorner('.mobile-mini-controls', capsule, '999px');
await assertCorner('.mobile-bottom-menu', capsule, '999px');
await assertCorner('.liquid-tab-slider', capsule);
await assertCorner('.mini-song-cover', squircle);
for (const selector of ['.mobile-mini-controls', '.mobile-bottom-menu', '.liquid-tab-slider']) {
 assert.deepEqual(await corner(selector, '::before'), await corner(selector), selector + ' optical edge follows the surface');
}
const glass=await page.evaluate(()=>{
 const header=document.querySelector('.mobile-header'),content=document.querySelector('.mobile-content');
 return {headerBackground:getComputedStyle(header).backgroundColor,headerImage:getComputedStyle(header).backgroundImage,
 content:content.getBoundingClientRect().toJSON(),after:getComputedStyle(content,'::after').content,
 bars:['.mobile-mini-controls','.mobile-bottom-menu'].map(selector=>{
   const el=document.querySelector(selector),style=getComputedStyle(el);
   const alpha=color=>Number(color.match(/, ([\d.]+)\)$/)?.[1]);
   const edge=alpha(style.backgroundColor);
   const core=alpha(style.backgroundImage.match(/(rgba\([^)]+\)) 26%/)?.[1] || '');
   return {edge,center:edge+(1-edge)*core,filter:style.backdropFilter,
     id:el.querySelector('filter')?.id,scale:Number(el.querySelector('feDisplacementMap')?.getAttribute('scale'))};
 }),
 inner:getComputedStyle(document.querySelector('.app-menu.android-hig-tabs')).backgroundColor};
});
assert.equal(glass.headerBackground,'rgba(0, 0, 0, 0)');assert.equal(glass.headerImage,'none');
assert.ok(['none','normal'].includes(glass.after));assert.equal(glass.inner,'rgba(0, 0, 0, 0)');
for (const bar of glass.bars) {
 assert.ok(bar.center >= .6 && bar.center < .85, 'protect label contrast: ' + JSON.stringify(bar));
 assert.ok(bar.edge < .4 && bar.edge < bar.center, 'keep edges clear');
 assert.ok(bar.scale >= 28 && bar.filter.includes('#'+bar.id), 'apply each bar’s own lens: '+JSON.stringify(bar));
}
assert.notEqual(glass.bars[0].id,glass.bars[1].id);
assert.equal(glass.content.top,0);assert.equal(glass.content.bottom,915);
await page.locator('.mobile-edge-scroll').evaluate(e=>e.scrollTop=420);await page.waitForTimeout(450);
await page.locator('.mobile-edge-scroll').evaluate(e=>e.scrollTop=355);await page.waitForTimeout(420);
assert.ok(await page.locator('.mobile-header').evaluate(el=>{
 const id=el.querySelector('filter')?.id;
 return !!id && [...el.querySelectorAll('.header-btn')].every(b=>getComputedStyle(b).backdropFilter.includes('#'+id));
}),'header buttons share a single circular map when content scrolls behind them');
await page.screenshot({path:'artifacts/ui-0.1.14/floating-glass.png'});
await screenshot('floating-controls');
const cdp=await context.newCDPSession(page);
const mini=page.locator('.mobile-mini-controls');
const box=await mini.boundingBox();
const touch={x:box.x+110,y:box.y+24};
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touch,x:touch.x+64}]});
await page.waitForSelector('.mobile-mini-controls.is-swiping',{timeout:2500});
await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
await page.waitForSelector('.mobile-mini-controls.is-swiping',{state:'detached'});
assert.equal(await page.locator('#mobile-drawer-target').isVisible(),false);
assert.equal(await page.getByRole('dialog',{name:'正在播放'}).count(),0);
await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
await page.waitForFunction(()=>document.documentElement.hasAttribute('data-reduce-transparency'));
for(const selector of ['.mobile-mini-controls','.mobile-bottom-menu','.liquid-tab-slider']) {
 const material=await page.locator(selector).evaluate(e=>({blur:getComputedStyle(e).backdropFilter,background:getComputedStyle(e).backgroundColor}));
 assert.equal(material.blur,'none',selector);assert.ok(material.background.startsWith('rgb('),selector+' must be opaque');
}
await page.screenshot({path:'artifacts/ui-0.1.14/floating-solid.png',style:'#__vue-devtools-container__ {display:none !important}'});
await cdp.send('Emulation.setEmulatedMedia',{features:[]});
await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-reduce-transparency'));
const links=page.locator('.android-hig-tabs .app-menu-item-link');
const rects=await links.evaluateAll(es=>es.map(e=>({href:e.getAttribute('href'),r:e.getBoundingClientRect().toJSON()})));
assert.ok(rects.length>=4);
const x0=rects[0].r.x+rects[0].r.width/2,y=rects[0].r.y+rects[0].r.height/2;
const x2=rects[2].r.x+rects[2].r.width/2;
const slider=page.locator('.liquid-tab-slider');
await page.evaluate(()=>{window.__tabLayoutReads=0;const original=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){if(this.classList.contains('app-menu-item-link'))window.__tabLayoutReads++;return original.call(this);};});
await page.mouse.move(x0,y);await page.mouse.down();await page.evaluate(()=>window.__tabLayoutReads=0);await page.mouse.move(x2,y,{steps:12});
assert.equal(await page.evaluate(()=>window.__tabLayoutReads),0,'drag moves must not remeasure tab layout');
assert.ok(await slider.evaluate(e=>e.classList.contains('is-dragging')));
const deform=await slider.evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).a);
assert.ok(deform>1.01,'lens stretches while dragged');
await page.screenshot({path:'artifacts/ui-0.1.14/slider-drag.png'});
await page.mouse.up();await page.waitForTimeout(950);
assert.ok(page.url().endsWith(rects[2].href),'release navigates to target tab');
const settle=await slider.evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).a);
assert.ok(Math.abs(settle-1)<0.002,'lens springs back to its original shape');
// Interrupt a returning spring, then drag right to left.
await links.nth(0).click();await page.waitForTimeout(40);
await page.mouse.move(x2,y);await page.mouse.down();await page.mouse.move(x0,y,{steps:8});await page.mouse.up();await page.waitForTimeout(950);
assert.ok(page.url().endsWith(rects[0].href),'a new gesture can interrupt and reverse the spring');
// Android WebView uses touch pointers: verify the real touch dispatch path too.
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x0,y}]});
for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x0+(x2-x0)*i/8,y}]});
assert.ok(await slider.evaluate(e=>e.classList.contains('is-dragging')),'touch must drag the lens');
await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(950);
assert.ok(page.url().endsWith(rects[2].href));
await links.nth(0).click();await page.waitForTimeout(500);
// Pointer cancellation returns to the current tab without navigation.
const beforeCancel=page.url();
await page.dispatchEvent('.android-hig-tabs .app-menu-list','pointerdown',{pointerId:91,isPrimary:true,button:0,clientX:x0,clientY:y});
await page.dispatchEvent('.android-hig-tabs .app-menu-list','pointercancel',{pointerId:91,isPrimary:true});
assert.equal(page.url(),beforeCancel);
await page.emulateMedia({reducedMotion:'reduce'});await links.nth(1).click();await page.waitForTimeout(150);
assert.ok(Math.abs(await slider.evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).a)-1)<0.002);
await page.setViewportSize({width:320,height:740});await page.waitForTimeout(250);
assert.ok(await links.evaluateAll(es=>es.every(e=>e.getBoundingClientRect().width>=44&&e.getBoundingClientRect().height>=44)),'narrow-screen tab targets stay at least 44px');
assert.ok(await slider.evaluate(e=>{const a=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1;}));
await page.goto(base + '#/');
await page.emulateMedia({reducedMotion:'no-preference'});
await page.setViewportSize({ width: 412, height: 915 });
await page.evaluate(()=>{
 const body=document.querySelector('.mobile-edge-body');
 window.baselineInset=getComputedStyle(body).paddingTop;
 window.stableMini=document.querySelector('.mini-song-cover');
});
await page.getByRole('button', { name: '打开正在播放' }).click();
await page.locator('.haru-art-flight').waitFor({timeout:2000});
assert.ok(await page.evaluate(()=>document.querySelector('.cover-container.haru-art-flight') &&
  !document.querySelector('img.haru-art-flight') && window.stableMini.isConnected &&
  window.baselineInset===getComputedStyle(document.querySelector('.mobile-edge-body')).paddingTop));
await page.waitForTimeout(100);
await page.screenshot({path:cornerShots+'/player-open.png',style:'#__vue-devtools-container__ {display:none!important}'});
await page.locator('.haru-art-flight').waitFor({state:'detached',timeout:2000});
const artwork = page.locator('#mobile-drawer-target .ios-layout-container .cover-container');
await artwork.waitFor();
assert.equal((await corner('.mobile-now-playing-drawer')).radius, '0px');
await artwork.evaluate((el) => { if (!el.classList.contains('full-style')) throw new Error('Expected full artwork by default'); });
assert.equal((await corner('#mobile-drawer-target .full-style')).radius, '0px');
await page.locator('.cover-top-edge').waitFor();
await screenshot('full-cover-top');
await artwork.click();
await assertCorner('#mobile-drawer-target .record-style', circle);
await page.waitForTimeout(480);
await screenshot('record');
assert.notEqual(await artwork.evaluate(el=>getComputedStyle(el).transitionProperty),'all');
assert.ok(await artwork.evaluate((el) => {
 const { width, height } = el.getBoundingClientRect();
 const radius = getComputedStyle(el).borderTopLeftRadius;
 return Math.abs(width - height) < 1 && (radius === '50%' || parseFloat(radius) >= width / 2);
}), 'record uses a circular outline');
await artwork.click();
await assertCorner('#mobile-drawer-target .square-style', squircle);
await page.waitForTimeout(480);
await screenshot('player-artwork');
await page.getByRole('button', { name: '播放设置', exact: true }).click();
await page.locator('.mobile-settings-panel').waitFor();
await assertCorner('.mobile-settings-panel', squircle);
await page.waitForTimeout(450);
await screenshot('player-sheet');
await assertCorner('.playback-speeds button',capsule,'999px');
await previewBack('.mobile-settings-panel');
await back('cancel');
await page.waitForTimeout(320);
const speeds=page.locator('.playback-speeds button');
const rows=()=>speeds.evaluateAll(es=>new Set(es.map(e=>e.offsetTop)).size);
assert.equal(await rows(),1);
await speeds.last().click();
assert.equal(await speeds.last().getAttribute('aria-pressed'),'true');
await page.setViewportSize({width:320,height:740});
assert.equal(await rows(),2);
assert.ok(await speeds.evaluateAll(es=>es.every(e=>e.offsetWidth>=44 && e.offsetHeight>=44)));
await screenshot('settings-compact');
const optionsPanel=page.locator('.mobile-settings-panel');
const custom=optionsPanel.getByRole('textbox',{name:'自定义分钟'});
await custom.fill('999');
assert.equal(await custom.inputValue(),'300');
await custom.fill('30');
await optionsPanel.getByRole('button',{name:'减少分钟'}).click();
assert.equal(await custom.inputValue(),'29');
await optionsPanel.getByRole('button',{name:'增加分钟'}).click();
assert.equal(await custom.inputValue(),'30');
const detachedTargets=await optionsPanel.locator('.custom-timer').evaluate(el=>{
 const rects=[...el.children].map(node=>node.getBoundingClientRect());
 return getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)' &&
   rects.every((r,i)=>r.width>=44 && r.height>=44 && (!i||r.left-rects[i-1].right>=6));
});
assert.ok(detachedTargets,'minute controls have independent surfaces and hit areas');
await custom.press('Enter');
const cancelTimer=optionsPanel.getByRole('button',{name:'取消定时'});
await cancelTimer.waitFor();
await page.waitForTimeout(350);
await screenshot('settings-timer');
await cancelTimer.click();
await optionsPanel.getByRole('tab',{name:'按歌曲数关闭'}).click();
await optionsPanel.getByRole('button',{name:'3首歌',exact:true}).click();
await cancelTimer.waitFor();
await optionsPanel.getByRole('button',{name:'关闭播放设置'}).click();
await optionsPanel.waitFor({state:'detached'});
const badge=page.locator('.timer-shortcut');
await badge.waitFor();
const badgeBox=await badge.boundingBox();
const settingsBox=await page.getByRole('button',{name:'播放设置',exact:true}).boundingBox();
assert.ok(badgeBox.x+badgeBox.width+6<=settingsBox.x,'the timer stays separate from playback settings');
await screenshot('player-timer');
await badge.click();
await cancelTimer.click();
await optionsPanel.getByRole('tab',{name:'按时间关闭'}).click();
await page.waitForTimeout(450);
const grip=await page.locator('.settings-grip').boundingBox();
for (const dy of [48,104]) {
 await page.mouse.move(160,grip.y+16);await page.mouse.down();
 await page.mouse.move(160,grip.y+16+dy,{steps:6});
 assert.ok(await page.locator('.mobile-settings-panel.is-pulling').evaluate((e)=>new DOMMatrix(getComputedStyle(e).transform).f>30));
 await page.mouse.up();
 if (dy===48) {
  await page.waitForTimeout(440);
  assert.ok(Math.abs((await page.locator('.settings-grip').boundingBox()).y-grip.y)<1);
 }
}
await page.locator('.mobile-settings-panel').waitFor({state:'detached',timeout:3000});
await page.setViewportSize({width:412,height:915});
await page.locator('.lyrics-expand').click();
await page.locator('.fullscreen-lyrics').waitFor();
await page.waitForTimeout(400);
await previewBack('.fullscreen-lyrics');
await page.getByRole('button',{name:'播放设置',exact:true}).click();
await back('commit');
await page.locator('.mobile-settings-panel').waitFor();
await back('commit');
await page.locator('.mobile-settings-panel').waitFor({state:'detached',timeout:3000});
assert.ok(await page.locator('.fullscreen-lyrics').isVisible());
await back('commit');
await artwork.waitFor({timeout:2500});
await page.waitForTimeout(450);
await previewBack('.mobile-now-playing-drawer',1);
await page.screenshot({path:cornerShots+'/player-back.png',style:'#__vue-devtools-container__ {display:none!important}'});
await back('cancel');await page.waitForTimeout(300);
assert.ok(await artwork.isVisible());
await previewBack('.mobile-now-playing-drawer');
await back('commit');
await page.locator('.haru-art-flight').waitFor({timeout:2000});
await page.locator('.mobile-mini-controls').waitFor();
await page.waitForTimeout(500);
assert.equal(await page.locator('.haru-art-flight, .player-return').count(),0);
await page.waitForFunction(()=>window.__backEnabled===false);
// Reverse the animation during its first half; a stale frame must not hide the mini artwork.
await page.locator('.mini-song-info').click();
await page.locator('.haru-art-flight').waitFor({timeout:2000});
await back('commit');
await page.locator('.mini-song-info').waitFor();
await page.waitForTimeout(500);
assert.equal(await page.locator('.haru-art-flight, .player-return').count(),0);
assert.equal(await page.locator('.mini-song-cover').evaluate(el=>getComputedStyle(el).opacity),'1');
await page.emulateMedia({reducedMotion:'reduce'});
await page.locator('.mini-song-info').click();
await artwork.waitFor();
await back('start');await back('progress',.8);
assert.equal(await page.locator('.haru-art-flight, .player-return').count(),0);
assert.equal(await page.locator('.mobile-now-playing-drawer').evaluate(el=>getComputedStyle(el).scale),'none');
await back('commit');
await page.locator('.mobile-mini-controls').waitFor();
console.log('Android back passed: route preview, cancel, stale commit, lyrics and sheet order, reverse cover, reduced motion and system handoff.');
assert.deepEqual(errors,[]);console.log('Android UI passed: edge-to-edge scroll on 5 routes, transparent floating surfaces, interruptible spring, mouse and touch swipes, cancellation, resize, reduced motion, downloads and touch targets.');
await reportInteractions?.();
await browser.close();
