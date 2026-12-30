import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const origin='http://127.0.0.1:4321';
const server=spawn('./node_modules/.bin/astro',['preview','--host','127.0.0.1','--port','4321'],{stdio:'pipe'});
server.stderr.on('data',v=>process.stderr.write(String(v)));
const pause=n=>new Promise(resolve=>setTimeout(resolve,n));
let browser; let passed=0;
const check=async(label,fn)=>{await fn();passed++;console.log('PASS '+label);};
const navigate=async(page,route)=>{const r=await page.goto(origin+route,{waitUntil:'domcontentloaded'});assert(r?.ok(),'Failed to load '+route);};
const noOverflow=async(page)=>{const info=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,offenders:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+2).slice(0,6).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,70),right:Math.round(e.getBoundingClientRect().right)}))}));assert(info.width<=info.viewport+2,'Horizontal overflow '+JSON.stringify(info));};
try {
 let available=false;
 for(let attempt=0;attempt<90;attempt++){try{available=(await fetch(origin+'/')).ok;}catch{} if(available)break;await pause(350);}
 assert(available,'Astro preview did not start');
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 mkdirSync('visual-qa',{recursive:true});
 for(const width of [320,390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true,colorScheme:width===390?'dark':'light',reducedMotion:width===390?'reduce':'no-preference'});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await check('Home '+width,async()=>{await navigate(page,'/');await noOverflow(page);
   if(width<=390){assert.equal(await page.locator('#primary-navigation').isVisible(),false,'Mobile nav should start collapsed');assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'),'false');}assert(await page.getByText('精选研究产出').count()>0);
   assert((await page.locator('.chips .tag-chip').count())===5,'Original research tags must remain');
   assert((await page.locator('.hero-interests').textContent()).includes('多模态生成'),'Original interests must remain');
   const selected=page.locator('.featured-paper').filter({has:page.locator('a[href="https://arxiv.org/abs/2612.43752"]')});
   assert.equal(await selected.count(),1,'ManyWorlds appears in selected research');
   assert.equal(await selected.locator('a[href="https://suchenl.github.io/ManyWorlds/"]').count(),1,'ManyWorlds project link in selected research');});
  await check('Experience navigation and unpublished Expertise '+width,async()=>{
   const nav=page.locator('#primary-navigation');
   const experience=nav.locator('a[href="/work/"]');
   assert.equal(await nav.locator('a[href="/about/"]').count(),0,'About should not remain a navigation item');
   assert.equal(await experience.count(),1,'Experience should be a main navigation item');
   assert.equal(await nav.locator('a[href="/expertise/"]').count(),0,'Expertise should not remain in main navigation');
   await navigate(page,'/');
   assert.equal(await page.locator('a[href="/expertise/"]').count(),0,'Homepage must not link to hidden Expertise');
   assert.equal(await page.locator('.home-profile-path > a[href="/work/"]').count(),1,'Homepage retains Experience link');
   await navigate(page,'/work/');
   assert.equal(await experience.getAttribute('aria-current'),'page');
   await noOverflow(page);
   if(width===1440){
    const response=await page.goto(origin+'/expertise/',{waitUntil:'domcontentloaded'});
    assert.equal(response?.status(),404,'Expertise must not be a published page');
   }
  });
  await check('Knowledge cards and directory tree '+width,async()=>{
   await navigate(page,'/knowledge/');await noOverflow(page);
   assert.equal(await page.locator('#kn-svg').count(),0,'Abstract knowledge graph is removed');
   assert.equal(await page.locator('.kl-domain-card').count(),0,'No duplicate field cards competing with the directory');
   assert.equal(await page.locator('.kl-tree-domain').count(),4,'Four published content areas appear in expandable tree');
   assert((await page.locator('.kl-note').count())>30,'Notes come from canonical public Markdown');
   assert.equal(await page.locator('.kl-note:not([hidden])').count(),12,'First page uses readable cards rather than dumping all notes');
   assert((await page.locator('a[href="/research/topics/robot-control/"]').count())>=1,'Original robot control route stays linked');
   if(width===1440)await page.screenshot({path:'visual-qa/knowledge-library-desktop.png',fullPage:true});
   if(width===390)await page.screenshot({path:'visual-qa/knowledge-library-mobile.png',fullPage:true});
   await page.locator('#kl-more').click();
   assert((await page.locator('.kl-note:not([hidden])').count())>12,'Show more reveals additional published notes');
   await page.locator('#kl-search').fill('机器人控制');
   assert((await page.locator('.kl-note:not([hidden])').count())>=1,'Search finds existing note titles');
   await page.locator('#kl-search').fill('');
   await page.locator('.kl-tree-domain').filter({has:page.locator('[data-kl-scope="robotics"]')}).locator('summary').click();
   await page.locator('.kl-tree [data-kl-scope="robotics"]').click();
   assert(page.url().includes('scope=robotics'),'Directory state is reflected in the URL');
   const field=page.locator('.kl-note:not([hidden])');
   assert((await field.count())>=1,'Domain navigation filters real notes');
   const fields=await field.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-kl-domains')));
   assert(fields.every(d=>d?.includes('机器人与具身智能')),'Domain filter does not show unrelated notes');
   await page.locator('.kl-tree [data-kl-scope="robotics/深度感知与几何估计"]').click();
   assert(page.url().includes('scope=robotics%2F'),'Nested field state remains bookmarkable');
   const depth=page.locator('.kl-note:not([hidden])');
   assert((await depth.count())>=1,'Second-level topic filter displays existing notes');
   const depthDomains=await depth.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-kl-domains')));
   assert(depthDomains.every(d=>d?.includes('机器人与具身智能/深度感知与几何估计')),'Second-level filter is precise');
   assert.equal(await page.locator('#kl-topic-quickstart').isVisible(),true,
     'A subarea with an actual topic shows an in-place reading entry');
   assert.equal(await page.locator('.kl-topic-entry:visible').count(),1,
     'Only the real depth-perception topic appears in its subarea');
   await page.locator('.kl-topic-entry:visible [data-kl-open-topic]').click();
   assert.equal(await page.locator('.kl-topic-guide:not([hidden])').count(),1,
     'Choosing the topic replaces the preview with authored reading steps');
   assert(page.url().includes('scope=topic%3Adepth-perception'),'Topic navigation is URL-restorable');
   await page.goBack({waitUntil:'domcontentloaded'});
   assert.equal(await page.locator('#kl-topic-quickstart').isVisible(),true,
     'Browser Back restores the subarea quickstart without changing page family');
   await page.locator('#kl-search').fill('unlikely-to-match-knowledge-123456');
   assert.equal(await page.locator('#kl-empty').isVisible(),true,'Empty search has useful explanation');
   await page.locator('#kl-clear').click();
   assert.equal(await page.locator('#kl-empty').isVisible(),false,'Clear filters restores notes');
   await page.locator('#kl-type').selectOption('paper');
   assert((await page.locator('.kl-note:not([hidden])').count())>=1,'Paper type filter shows actual paper notes');
   assert(page.url().includes('type=paper'),'Content type is a filter, not another portal');
   await page.locator('.kl-note:not([hidden]) h4 a').first().click();
   assert(page.url().includes('source=knowledge') && page.url().includes('type=paper'),
     'Opening a paper preserves Knowledge browsing context');
   const returnLink=page.locator('#research-return');
   assert((await returnLink.getAttribute('href'))?.includes('/knowledge/?type=paper#knowledge-browser'),
     'Reader returns to the filtered Knowledge index, not a separate Research directory');
   assert((await page.locator('.rkd-breadcrumb').innerText()).includes('知识库'),
     'Reader breadcrumbs consistently begin at Knowledge');
   const topReturn=page.locator('#research-return-top');
   assert.equal(await topReturn.getAttribute('href'),await returnLink.getAttribute('href'),
     'Top and bottom return actions preserve the same Knowledge context');
   await topReturn.click();
   assert.equal(await page.locator('#kl-type').inputValue(),'paper','Returning to Knowledge restores paper filter');
   await page.locator('#kl-type').selectOption('all');
   await navigate(page,'/knowledge/?type=exploration#knowledge-browser');
   assert.equal(await page.locator('#kl-type').inputValue(),'exploration','Filtered Knowledge URL opens the correct content type');
   assert((await page.locator('.kl-note:not([hidden])').count())>=1,'Exploration filter is populated');
   await navigate(page,'/knowledge/?scope=topic%3Adepth-perception#knowledge-browser');
   assert.equal(await page.locator('.kl-topic-guide:not([hidden])').count(),1,'One authored topic guide is visible');
   assert.equal(await page.locator('.kl-tree-topic').count(),6,'Third-level tree includes all six published topic overviews');
   const route=page.locator('.kl-topic-guide:not([hidden])');
   assert.equal(await route.locator('.kl-topic-step').count(),9,'Nine real depth-learning steps are present');
   assert((await route.locator('.kl-topic-step a').first().getAttribute('href'))?.includes('depth-acquisition-taxonomy'),
     'Topic starts with the authored acquisition overview');
   assert.equal(await page.locator('#kl-articles').isVisible(),false,
     'Guided notes appear only once: do not repeat the same ten notes as full article cards');
   assert.equal(await page.locator('.kl-topic-guide:not([hidden]) .kl-topic-start').count(),1,
     'The topic overview remains directly readable');
   assert.equal(await route.locator('.kl-topic-step a').nth(1).getAttribute('href'),
     '/research/topics/depth-perception/reviews/stereo-depth/',
     'Learning route uses the authored second step, not generic card sorting');
   await page.locator('#kl-search').fill('双目');
   assert(await page.locator('#kl-articles').isVisible(),'Topic text search reveals real matching article cards');
   assert((await page.locator('.kl-note:not([hidden])').count())>=1,'Search includes canonical notes in the topic');
   await page.locator('#kl-search').fill('');
   assert.equal(await page.locator('#kl-articles').isVisible(),false,'Clearing search returns to compact route');
   if(width===1440)await page.screenshot({path:'visual-qa/knowledge-topic-depth-desktop.png',fullPage:true});
   if(width===390)await page.screenshot({path:'visual-qa/knowledge-topic-depth-mobile.png',fullPage:true});
   await route.locator('.kl-topic-step a').first().click();
   assert((await page.locator('.rkd-topic-sequence').innerText()).includes('1/9'),
     'Article shows current position in the topic sequence');
   assert((await page.locator('#research-return-top').getAttribute('href'))?.includes('scope=topic%3Adepth-perception'),
     'The article can return to its exact topic scope');
   await page.locator('.rkd-sequence-actions a').last().click();
   assert((await page.locator('.rkd-topic-sequence').innerText()).includes('2/9'),
     'Next article advances along the curated topic route');
   await page.locator('#research-return-top').click();
   assert.equal(await page.locator('.kl-topic-guide:not([hidden])').count(),1,
     'Returning from the second route article restores the topic guide');
   await noOverflow(page);
  });
  await check('Open research Questions '+width,async()=>{
   await navigate(page,'/');
   assert.equal(await page.locator('#primary-navigation a[href="/knowledge/"]').count(),1,'Knowledge is a primary navigation entry');
   assert.equal(await page.locator('#primary-navigation a[href="/questions/"]').count(),0,'Questions has moved to Research secondary navigation');
   assert.equal(await page.locator('.home-question-card').count(),2,'Homepage should show two curated public question teasers');
   assert.equal(await page.locator('.question-evidence-chip').count(),0,'Full evidence belongs in the Research article rather than the homepage');
   await navigate(page,'/questions/'); await noOverflow(page);
   assert.equal(await page.locator('#primary-navigation a[href="/knowledge/"]').getAttribute('aria-current'),'page');
   assert.equal(await page.locator('.section-nav a[href="/knowledge/?type=exploration#knowledge-browser"]').getAttribute('aria-current'),'page');
   assert((await page.locator('.question-entry').count())>=1,'Published questions and interests should be listed');
   const target=page.locator('.question-entry h2 a[href*="action-sampling-frequency-bias"]');
   assert.equal(await target.count(),1,'Canonical robot-frequency note should remain visible in Questions index');
   const href=await target.getAttribute('href');
   await navigate(page,href); await noOverflow(page);
   assert((await page.locator('.rkd-prose').innerText()).includes('Chronos Policy'),'Full research note is readable');
  });
  await check('Robot control topic / short route '+width,async()=>{
   await navigate(page,'/research/topics/robot-control/');
   const articleText=await page.locator('.rkd-prose').innerText();
   assert(articleText.includes('阻抗控制') && articleText.includes('Wrench'),'Control article did not render');
   assert.equal(await page.locator('img[src*="spring-damper.svg"]').count(),1,'Spring-damper diagram missing');
   await noOverflow(page);
  });
  await check('Projects '+width,async()=>{
   await navigate(page,'/projects/');await noOverflow(page);
   assert(await page.getByText('公开研究实现').count()>0);
   const research=page.locator('.research-proj').filter({hasText:'VMem-Bench'});
   assert.equal(await research.count(),1,'VMem-Bench should appear once as a public research implementation');
   assert.equal(await research.locator('a[href="https://github.com/Suchenl/VMem-Bench"]').count(),1,'Project code link');
   assert.equal(await research.locator('a[href="https://arxiv.org/abs/2610.35001"]').count(),1,'Project paper link');
   assert.equal(await research.locator('a[href="https://huggingface.co/datasets/Suchenl/VMem-Bench"]').count(),1,'Project data link');
  });
  await check('Publications '+width,async()=>{
   await navigate(page,'/publications/');await noOverflow(page);
   assert.equal(await page.locator('.pub-timeline').count(),0,'Redundant timeline must stay removed');
   const newPaper=page.locator('.paper-entry').filter({hasText:'More Memory, Better Videos?'});
   assert.equal(await newPaper.count(),1,'VMem-Bench preprint should be listed once');
   assert.equal(await newPaper.locator('h3 a[href="https://arxiv.org/abs/2610.35001"]').count(),1,'arXiv paper title link should be present');
   assert.equal(await newPaper.locator('.paper-links a.repo-link[href="https://github.com/Suchenl/VMem-Bench"]').count(),1,'GitHub code link should be present');
   const manyWorlds=page.locator('.paper-entry').filter({hasText:'One Trajectory, Many Worlds'});
   assert.equal(await manyWorlds.count(),1,'ManyWorlds preprint should be listed once');
   assert.equal(await manyWorlds.locator('h3 a[href="https://arxiv.org/abs/2612.43752"]').count(),1,'ManyWorlds arXiv title link should be present');
   assert.equal(await manyWorlds.locator('.paper-links a.repo-link[href="https://github.com/Suchenl/ManyWorlds"]').count(),1,'ManyWorlds GitHub code link should be present');
   assert.equal(await manyWorlds.locator('.paper-links a[href="https://suchenl.github.io/ManyWorlds/"]').count(),1,'ManyWorlds project page link should be present');
   assert.equal(await manyWorlds.locator('.paper-links a[href="https://huggingface.co/datasets/Suchenl/ManyWorlds-81K"]').count(),1,'ManyWorlds dataset link should be present');
   assert.equal(await page.locator('.paper-entry').count(),await page.locator('.pub-abstract').count(),'Every paper gets the same summary control');
   assert.equal(await page.locator('.paper-takeaway').count(),await page.locator('.paper-entry').count(),'All papers show a concise takeaway');
   assert((await page.locator('.paper-takeaway').first().innerText()).length>25,'Takeaway must provide substance at first glance');
   assert((await page.locator('.paper-no-image').count())>=2,'Papers without figures must retain a card');
   const imageHealth=await page.locator('.paper-image img').evaluateAll(async images=>{
     const outcomes=await Promise.all(images.map(img=>img.decode().then(()=>img.naturalWidth>0).catch(()=>false)));
     return {loaded:outcomes.filter(Boolean).length,total:outcomes.length};
   });
   assert(imageHealth.total>=4 && imageHealth.loaded===imageHealth.total,'Broken publication thumbnail '+JSON.stringify(imageHealth));
   assert.equal(await page.locator('.pub-source').count(),await page.locator('.paper-entry').count(),'Every paper must disclose an auditable summary source');
   const disclosure=page.locator('.pub-abstract').first();await disclosure.locator('summary').click();assert.equal(await disclosure.locator('.pub-brief-row').count(),4);
   const noImageDisclosure=page.locator('.paper-no-image .pub-abstract').first();await noImageDisclosure.locator('summary').click();assert.equal(await noImageDisclosure.locator('.pub-brief-row').count(),4);
  });
  await check('Blog filters '+width,async()=>{
   await navigate(page,'/blog/');await noOverflow(page);
   assert.equal(await page.locator('.cat-filter').getAttribute('role'),'group');
   const button=page.locator('.cat-chip:not([disabled]):not([data-cat="all"])').first();
   if(await button.count()){await button.click();assert.equal(await button.getAttribute('aria-pressed'),'true');}
   const articleLink=await page.locator('.post-link').first().getAttribute('href');assert(articleLink);
   await navigate(page,articleLink);await noOverflow(page);assert(await page.locator('.post-body').count()===1,'Blog and Research should use shared reading styles');
   if(await page.locator('[data-reading-toc]').count()){
    const aside=page.locator('[data-reading-toc]');const btn=aside.locator('.reading-toc-toggle');
    if(width===1440){
     const rail=await aside.boundingBox();
     const before=await page.locator('.post-body').boundingBox();
     assert(rail.x<=48,'Blog chapter rail must be near viewport left: '+rail.x);
     assert(rail.x<before.x,'Blog left TOC must precede article');
     await aside.locator('.reading-toc-close').click();
     assert.equal(await btn.getAttribute('aria-expanded'),'false');
     const after=await page.locator('.post-body').boundingBox();
     assert(Math.abs(before.x-after.x)<=2,'Collapsing Blog TOC should not shift the article');
     await btn.click();assert.equal(await btn.getAttribute('aria-expanded'),'true');
    }
    else{assert(await btn.isVisible(),'Mobile left TOC toggle must be visible');await btn.click();assert(await aside.locator('.reading-toc-panel').isVisible());await aside.locator('.reading-toc-close').click();}
   }
  });
  await check('Research comparison '+width,async()=>{
   await navigate(page,'/research/');await noOverflow(page);
   if(width<700){await page.locator('#lit-mobile-folder-toggle').click();await page.locator('#lit-mobile-folder-toggle').click();}
   await page.locator('[data-type="paper"]').click();
   assert(await page.locator('.lit-compare-pick').count()>=2);
   await page.locator('.lit-compare-pick').nth(0).click();
   await page.locator('.lit-compare-pick').nth(1).click();
   assert.equal(await page.locator('#lit-compare-link').getAttribute('aria-disabled'),'false');
   const href=await page.locator('#lit-compare-link').getAttribute('href');assert(href);
   await navigate(page,href);
   assert.equal(await page.locator('.compare-selected').count(),2,'Selected papers');
   assert.equal(await page.locator('.compare-dimension').count(),5,'Five readable dimensions');
   assert.equal(await page.locator('.compare-evidence-card').count(),10,'Two cards per dimension');
   await noOverflow(page);
   await navigate(page,'/research/compare/?papers=papers/2025/deepseek-r1,papers/2026/relift');
   assert.equal(await page.locator('.compare-selected').count(),2);
   assert.equal(await page.locator('#compare-results[hidden]').count(),1,'No results panel when search is empty');
   assert(await page.locator('.compare-suggest').count()>=5,'Quick-pick acronyms visible without typing');
   assert(await page.locator('.compare-suggestions').isVisible(),'Quick-picks must be visible initially');
   await page.screenshot({path:'visual-qa/compare-'+width+'.png',fullPage:true});
   await page.locator('#compare-search').fill('brIdGe');
   assert((await page.locator('.compare-option-abbr').allTextContents()).some(x=>x.toLowerCase()==='bridge'),'Acronym search case insensitive');
   await page.locator('.compare-option').first().click();
   assert.equal(await page.locator('.compare-selected').count(),3);
   await noOverflow(page);
   if(width===1440)await page.screenshot({path:'visual-qa/compare-3papers-desktop.png',fullPage:true});
  });
  await check('Research area-first navigation '+width,async()=>{
    await navigate(page,'/research/');await noOverflow(page);
    assert.equal(await page.locator('.research-area-card').count(),4,'Four canonical research areas');
    await navigate(page,'/research/domains/robotics/');await noOverflow(page);
    assert((await page.locator('.ra-topics a[href="/research/topics/robot-control/"]').count())>=1,'Robotics area should link to existing control topic');
    await navigate(page,'/outputs/');await noOverflow(page);
    assert.equal(await page.locator('.section-nav a[href="/outputs/"]').getAttribute('aria-current'),'page');
    assert((await page.locator('a[href="/publications/"]').count())>=1,'Outputs link to publications');
  });
  await check('Research domains and typed Q&A '+width,async()=>{
   await navigate(page,'/research/');await noOverflow(page);
   assert.equal(await page.locator('[data-type="qa"]').count(),1,'Technical Q&A must have an explicit filter');
   if(width<700)await page.locator('#lit-mobile-folder-toggle').click();
   await page.locator('[data-path="domain:大模型与强化学习"]').click();
   assert((await page.locator('#lit-crumb').innerText()).includes('大模型与强化学习'));
   await page.locator('[data-type="qa"]').click();
   assert((await page.locator('.row-title').allTextContents()).some(t=>t.includes('OPD')),'OPD appears in domain Q&A');
   assert((await page.locator('.row-title').allTextContents()).some(t=>t.includes('Agent')),'Agent protocol Q&A shares domain view');
   const href=await page.locator('.row-title a').first().getAttribute('href');
   assert(href?.includes('type=qa'),'Reader links must preserve content-type selection');
   await navigate(page,href);
   assert((await page.locator('#research-return').getAttribute('href')).includes('type=qa'),'Return navigation restores type filter');
   await noOverflow(page);
  });
  await check('Acronym search and R1 article '+width,async()=>{
   await navigate(page,'/research/');
   await page.locator('#lit-search').fill('r1-zero');
   assert((await page.locator('.row-title').allTextContents()).some(t=>t.includes('DeepSeek-R1')),'Alias R1-Zero must search R1');
   await page.locator('#lit-search').fill('BRIDGE');
   assert((await page.locator('.lit-short-name').allTextContents()).some(t=>t==='BRIDGE'),'Canonical acronym searchable');
   await navigate(page,'/research/papers/2025/deepseek-r1/');
   assert.equal(await page.locator('.rkd-short-name').innerText(),'DeepSeek-R1');
   assert((await page.getByText('804,745',{exact:false}).count())>0,'R1 data composition');
   assert((await page.locator('.katex-display').count())>=2,'R1 mathematical display');
   await noOverflow(page);
  });
  await check('Long-form Research reader '+width,async()=>{
   await navigate(page,'/research/topics/llm-agent-training/reviews/sft-rl-co-training/');
   await noOverflow(page);assert(await page.locator('.katex-display').count()>=4);
   assert.equal(await page.locator('.rkd-prose').count(),1);
   const toc=page.locator('[data-reading-toc]');assert.equal(await toc.count(),1,'Research has shared left TOC');
   if(width===1440){
    const rail=await toc.boundingBox();
    assert(rail.x<=48,'Research chapter rail must be near viewport left: '+rail.x);
    assert(rail.x<(await page.locator('.rkd-prose').boundingBox()).x,'Research TOC should be left');
    const first=page.locator('.reading-toc-link').first();await first.click();await page.waitForTimeout(300);assert.equal(await first.getAttribute('aria-current'),'location','Active section should update');
    const current=page.locator('.reading-toc-location');assert((await current.textContent()).includes('阅读位置'),'Outline gives section progress');
    // Scroll the DOCUMENT, rather than clicking a TOC item. The outline itself
    // should follow the active section, without jumping the main reading page.
    const items=toc.locator('.reading-toc-link');
    const targetIndex=Math.min(10,(await items.count())-2);
    if(targetIndex>2){
      const anchor=await items.nth(targetIndex).getAttribute('href');
      await page.evaluate(id=>{document.getElementById(id)?.scrollIntoView({block:'start',behavior:'instant'});},anchor.slice(1));
      await page.waitForTimeout(250);
      assert.equal(await items.nth(targetIndex).getAttribute('aria-current'),'location','Current outline should follow document scrolling');
      const geometry=await page.evaluate(()=>{
       const nav=document.querySelector('.reading-toc-links'),a=document.querySelector('.reading-toc-link.is-current'),panel=document.querySelector('.reading-toc');
       const nr=nav.getBoundingClientRect(),ar=a.getBoundingClientRect(),pr=panel.getBoundingClientRect();
       return {visible:ar.top>=nr.top-2 && ar.bottom<=nr.bottom+2,sticky:pr.top>=70&&pr.top<130};
      });
      assert(geometry.visible,'Active outline item should be visible after scrolling '+JSON.stringify(geometry));
      assert(geometry.sticky,'Outline should follow reading viewport '+JSON.stringify(geometry));
    }
    await toc.locator('.reading-toc-close').click();assert.equal(await toc.locator('.reading-toc-toggle').getAttribute('aria-expanded'),'false');}
   else{await toc.locator('.reading-toc-toggle').click();assert(await toc.locator('.reading-toc-panel').isVisible());await page.keyboard.press('Escape');assert(!(await toc.locator('.reading-toc-panel').isVisible()));}
   if(width===390)assert(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),'Reduced motion profile must be active');
   assert.equal(await page.locator('#rkd-personal-note').count(),0);
  });
  await check('Pretraining topic and privacy '+width,async()=>{
   await navigate(page,'/research/topics/pretraining/reviews/pretraining-engineering-roadmap/');await noOverflow(page);
   assert(await page.getByText('预训练工程完整路线',{exact:false}).count()>0);
   await navigate(page,'/research/topics/agent-reasoning/reviews/cot-tool-use-and-thinking-scheduling/');
   const txt=await page.locator('.rkd-prose').innerText();
   for(const secret of ['local-workbench','model_bridge.py','model_bridge.log'])assert(!txt.includes(secret),'Public topic exposes private workbench details: '+secret);
  });
  await check('Paper Notes portal '+width,async()=>{
    await navigate(page,'/paper-notes/');await noOverflow(page);
    assert.equal(await page.locator('#primary-navigation a[href="/knowledge/"]').getAttribute('aria-current'),'page');
     assert.equal(await page.locator('.section-nav a[href="/knowledge/?type=paper#knowledge-browser"]').getAttribute('aria-current'),'page');
    const cards=page.locator('.pn-item');
    assert((await cards.count())>=15,'The independent portal should reuse the canonical paper collection');
    await page.locator('#pn-search').fill('HIL-SERL');
    assert(await page.locator('.pn-item:not([hidden])').count()>=1,'Paper search should return HIL-SERL');
    await page.locator('#pn-depth').selectOption('note');
    assert.equal(await page.locator('.pn-item:not([hidden])').count(),0,'Depth filter should exclude deep paper');
    await page.locator('#pn-reset').click();
    assert.equal(await page.locator('.pn-item:not([hidden])').count(),await cards.count());
    await noOverflow(page);
  });
  await check('Paper Notes reading modes and answers '+width,async()=>{
    await navigate(page,'/research/papers/2024/hil-serl/?source=paper-notes');await noOverflow(page);
    const modes=page.locator('[data-paper-reading-modes]');
    assert(await modes.count()===1,'Paper reading modes must appear on paper detail');
    assert.equal(await page.locator('#research-return').getAttribute('href'),'/paper-notes/');
    await modes.locator('[data-reading-mode="overview"]').click();
    assert(await page.locator('#pn-mode-overview').isVisible());
    assert((await page.locator('#pn-mode-overview a').count())>0,'Overview must link to real headings');
    await modes.locator('[data-reading-mode="evidence"]').click();
    assert(await page.locator('#pn-mode-evidence').isVisible());
    assert((await page.locator('#pn-mode-evidence a').count())>0,'Evidence lens must link to paper content');
    await modes.locator('[data-reading-mode="full"]').click();
    assert.equal(await page.locator('[data-reading-mode="full"]').getAttribute('aria-pressed'),'true');
    assert(!(await page.locator('#pn-mode-evidence').isVisible()));
    const selftest=page.locator('.rkd-prose details').filter({has:page.locator('summary:text("问题 1")')}).first();
    assert(await page.locator('.rkd-prose details').count()>=3,'Deep sample must contain 3 self checks');
    assert((await page.locator('.rkd-prose').innerText()).includes('阅读前的核心概念'));
    await noOverflow(page);
  });
  await check('Learning route '+width,async()=>{
   await navigate(page,'/research/paths/agent-post-training/');await noOverflow(page);
   assert.equal(await page.locator('[data-learning-step]').count(),7);
   await page.locator('[data-learning-step]').first().check();
   assert((await page.locator('#path-count').textContent()).includes('1 / 7'));
  });
  if(width===390){
   await check('Mobile menu',async()=>{await navigate(page,'/');await page.locator('#mobile-menu-toggle').click();assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'),'false');});
   await check('No personal notebook UI',async()=>{await navigate(page,'/research/');assert.equal(await page.locator('.lit-backup').count(),0);});
  }
  assert.deepEqual(errors,[],'Runtime errors in '+width+'px');
  await context.close();
 }
 console.log('Browser smoke PASS '+passed+' scenarios');
}catch(e){console.error(e);process.exitCode=1;}
finally{if(browser)await browser.close();server.kill('SIGTERM');}
