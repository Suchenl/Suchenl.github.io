import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const root='dist';
let failures=0;
function check(cond,label) {
  if(!cond){console.error('FAIL:',label);failures++;}
  else console.log('PASS:',label);
}
function page(route){
  const file=join(root,route,'index.html');
  check(existsSync(file),'route /'+route+'/');
  return existsSync(file) ? readFileSync(file,'utf8') : '';
}
const paperNotes=page('paper-notes');
check(paperNotes.includes('id="pn-list"') && paperNotes.includes('id="pn-search"') &&
      paperNotes.includes('id="pn-domain"') && paperNotes.includes('id="pn-depth"'),
      'paper-notes independent portal with search, domain and depth facets');
check(paperNotes.includes('/research/papers/2024/hil-serl/') &&
      paperNotes.includes('论文解读') && !paperNotes.includes('Open-Robot-Agent'),
      'paper-notes links canonical HIL-SERL and does not expose private projects');
const hilReader=page('research/papers/2024/hil-serl');
check(hilReader.includes('data-paper-reading-modes') && hilReader.includes('data-reading-mode="overview"') &&
      hilReader.includes('data-reading-mode="evidence"') && hilReader.includes('## 核心概念速查')===false &&
      hilReader.includes('阅读前的核心概念') && hilReader.includes('主张与证据') &&
      hilReader.includes('理解检验、复现条件') && hilReader.includes('如果删掉一个模块'),
      'HIL-SERL sample has reader modes, concepts, evidence matrix and self checks');
const home=page('');
const blog=page('blog');
const questions=page('questions');
const questionDetail=page('research/research/action-sampling-frequency-bias');
const numberContinuityDetail=page('research/research/do-tokenizers-preserve-numerical-continuity');
// Guard route generation for public topic README pages.
const robotControl=page('research/topics/robot-control');
const robotControlLegacy=page('research/topics/robot-control/README');
const rlpdReview=page('research/papers/2023/rlpd');
const actorCriticQa=page('research/research/actor-critic-mutual-dependence');
check(robotControl.includes('弹簧') && robotControl.includes('Wrench') &&
      robotControl.includes('/research/figures/robot-control/spring-damper.svg'),
      'robot-control short URL serves the complete illustrated article');
check(robotControlLegacy.includes('阻抗控制'), 'robot-control old /README/ URL preserved');
check(rlpdReview.includes('怎样利用历史数据') && !rlpdReview.includes('为什么 Actor 和 Critic 互相依赖'),
      'RLPD title focuses on prior-data online learning');
check(actorCriticQa.includes('策略评价') && actorCriticQa.includes('策略改进'),
      'general Actor–Critic Q&A has its own route');
const supermimic=page('research/papers/2026/supermimic');
check(supermimic.includes('SuperMimic') && supermimic.includes('katex-display') &&
      supermimic.includes('/research/supermimic/training-loop.svg') &&
      supermimic.includes('/research/supermimic/failure-counts.svg') &&
      supermimic.includes('/research/supermimic/gradient-usefulness.svg') &&
      supermimic.includes('/research/supermimic/gradient-backprop-sketch.svg') &&
      supermimic.includes('/research/supermimic/gradient-comparison-original.svg') &&
      supermimic.includes('Gradient Usefulness') &&
      supermimic.includes('G3a') && supermimic.includes('G3b'),
  'SuperMimic paper renders math and local research figures');
for (const filename of ['training-loop.svg','visual-policy-proposal.svg','failure-counts.svg','rollout-speed.svg','gradient-usefulness.svg','gradient-backprop-sketch.svg','gradient-comparison-original.svg']) {
  check(existsSync(join(root,'research','supermimic',filename)), 'SuperMimic visual asset '+filename);
}
for (const filename of ['temporal-evidence-search.svg','reference-assessment-vs-2afc.svg']) {
  check(existsSync(join(root,'research','figures',filename)), 'Recovered research illustration '+filename);
}
const pubs=page('publications');
check((pubs.match(/class="paper-takeaway"/g)||[]).length === (pubs.match(/class="paper-entry/g)||[]).length,
  'all publications have reader-first visible takeaways');
check(pubs.includes('Group Isolation Attention') && pubs.includes('256 bits') && pubs.includes('85.24%') &&
      pubs.includes('0.968'),
  'paper summaries explain mechanism and grounded findings across research areas');
const projects=page('projects');

check(pubs.includes('More Memory, Better Videos? A Controlled Study of Visual Memory in Long-Video Generation') &&
      pubs.includes('https://arxiv.org/abs/2610.35001') && pubs.includes('https://github.com/Suchenl/VMem-Bench'),
      'VMem-Bench preprint and code published in publications');
check(pubs.includes('https://suchenl.github.io/VMem-Bench/') &&
      pubs.includes('https://huggingface.co/datasets/Suchenl/VMem-Bench') &&
      pubs.includes('16,548') && pubs.includes('2,824'),
      'VMem-Bench project, public dataset and source-grounded findings are linked');
check(projects.includes('VMem-Bench') &&
      projects.includes('https://github.com/Suchenl/VMem-Bench') &&
      projects.includes('https://arxiv.org/abs/2610.35001') &&
      projects.includes('https://huggingface.co/datasets/Suchenl/VMem-Bench'),
      'VMem-Bench research repository and paper are included under projects');
check(home.includes('VMem-Bench') && home.includes('2026.10.26'),
      'new video-memory preprint appears in homepage highlights and news');
check(pubs.includes('One Trajectory, Many Worlds: Scaling Robot Video-Action Data with Quality-Aware Generative Re-Rendering') &&
      pubs.includes('https://arxiv.org/abs/2612.43752') && pubs.includes('https://github.com/Suchenl/ManyWorlds') &&
      pubs.includes('https://suchenl.github.io/ManyWorlds/') &&
      pubs.includes('https://huggingface.co/datasets/Suchenl/ManyWorlds-81K') &&
      pubs.includes('23.9%') && pubs.includes('3.3%') && pubs.includes('80,894') && pubs.includes('35.6%') && pubs.includes('45.0%'),
      'ManyWorlds preprint, links, dataset and source-grounded findings are listed in publications');
check(home.includes('ManyWorlds') && home.includes('https://arxiv.org/abs/2612.43752') &&
      home.includes('https://suchenl.github.io/ManyWorlds/') &&
      (home.match(/class="featured-paper card"/g)||[]).length === 4,
      'ManyWorlds appears in homepage selected research');
const research=page('research');
const compare=page('research/compare');
const steps=page('research/paths/agent-post-training');
const blogHtml=readFileSync('src/pages/blog/index.astro','utf8');
check(home.includes('"@type":"ProfilePage"') && home.includes('"@type":"Person"'),'person structured data');
check(home.includes('href="/knowledge/?type=exploration#knowledge-browser"') && home.includes('home-question-card'),'homepage questions lead to the unified Knowledge filter');
// Check against curated public research questions, not arbitrary recent files.
// The redesigned homepage deliberately shows only two concise teasers.
const publicQuestions = readdirSync('../knowledge/research')
  .filter(name => name.endsWith('.md'))
  .map(name => {
    const source = readFileSync(join('..','knowledge','research',name),'utf8');
    const fm = source.match(/^---\s*\n([\s\S]*?)\n---/m)?.[1] || '';
    return {
      id: 'research/' + name.replace(/\.md$/, ''),
      order: Number(fm.match(/^featuredOrder:\s*(\d+)/m)?.[1] || 100),
      isPublic: /^publicQuestion:\s*true\s*$/m.test(fm) &&
        /^contentType:\s*exploration\s*$/m.test(fm),
    };
  })
  .filter(entry => entry.isPublic)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
const homepageQuestions = publicQuestions.slice(0, 2);
check(homepageQuestions.length === 2 &&
  homepageQuestions.every(q => home.includes('href="/research/' + q.id + '/"')) &&
  (home.match(/class="home-question-card/g) || []).length === 2,
  'homepage shows two curated public questions without duplicating full evidence tables');
check(questions.includes('/research/research/action-sampling-frequency-bias/') &&
      questions.includes('/research/research/do-tokenizers-preserve-numerical-continuity/'),
  'older and new research questions remain in the complete Questions index');
check(questionDetail.includes('RoboTwin') && questionDetail.includes('control_idx') &&
      questionDetail.includes('FurnitureBench'),
  'frequency research preserves RoboTwin rate-vs-interval correction');
check(questionDetail.includes('30 组') && questionDetail.includes('46 个') &&
      questionDetail.includes('UCSD Kitchen') && questionDetail.includes('GR00T N1'),
  'full current research compares 30 sources and 46 RDT pretraining sources');
check(!questionDetail.includes('扩展核查') && !questionDetail.includes('新增的真实') &&
      !questionDetail.includes('原先四个'),
  'reader should not expose editorial update history');
check(questionDetail.includes('目标 50 Hz') && questionDetail.includes('UCSD Kitchen') &&
      questionDetail.includes('RT-1') && questionDetail.includes('BridgeData V2'),
  'frequency research preserves original source-backed rate range');
check(numberContinuityDetail.includes('xVal') && numberContinuityDetail.includes('BitTokens') &&
      numberContinuityDetail.includes('ActionPiece') && numberContinuityDetail.includes('ProAct'),
  'numerical continuity study renders VLM and VLA source-backed comparisons');
check(questionDetail.includes('RH20T') && questionDetail.includes('Open X-Embodiment') && questionDetail.includes('尚未验证'),'research note separates audited facts and hypotheses');
check(questions.includes('action-sampling-frequency-bias') && questions.includes('question-entry'),'public Questions index');
check(questionDetail.includes('Chronos Policy') && questionDetail.includes('Offline Reinforcement Learning at Multiple Frequencies'),'question note has relevant literature');
const configSource = readFileSync('src/config.ts','utf8');
const sectionNavSource = readFileSync('src/components/SectionNav.astro','utf8');
check(configSource.includes("href: '/literature/'") && configSource.includes("href: '/knowledge/'") &&
      configSource.includes("href: '/outputs/'") &&
      !configSource.includes("href: '/questions/'") && !configSource.includes("href: '/paper-notes/'") &&
      sectionNavSource.includes("href:'/knowledge/?type=exploration#knowledge-browser'") &&
      sectionNavSource.includes("href:'/knowledge/?type=paper#knowledge-browser'"),
      'six-item primary navigation (with Literature) and Research secondary entrypoints');
const literature=page('literature');
check(literature.includes('id="lit-search"') &&
      literature.includes('id="lit-sort"') &&
      literature.includes('<option value="date" selected>') &&
      literature.includes("sort: 'date'") &&
      literature.includes('id="lit-tree"') &&
      literature.includes('data-lit-data-base') &&
      literature.includes('data-lit-version') &&
      literature.includes('data-lit-chunk-count') &&
      !literature.includes('id="lit-data-json"') &&
      !literature.includes('Open-Robot-Agent'),
      'Literature portal renders LivingSurvey-style topic tree, search, date-first sort and public-only index');
const legacyPaperKeys = ['github_repo','github_stars','hf_repo','hf_likes','hf_downloads'];
const explicitResourceTypes = new Set(['daily_paper','model','dataset','code','project']);
const litTopicsDir = join('src','data','literature','topics');
const litJsonFiles = readdirSync(litTopicsDir,{withFileTypes:true})
  .filter(entry=>entry.isDirectory())
  .flatMap(entry=>readdirSync(join(litTopicsDir,entry.name))
    .filter(name=>name.endsWith('.json'))
    .map(name=>join(litTopicsDir,entry.name,name)));
const legacyKeyHits = [];
const badResourceHits = [];
const duplicateResourceHits = [];
const litResourceCounts = { daily_paper: 0, model: 0, dataset: 0, code: 0, project: 0 };
const computeStatuses = new Set(['reported','partial','not_reported']);
const computeIssues = [];
const awardIssues = [];
const computeEntries = [];
const seenLitIds = new Set();
let litPaperCount = 0;
for (const file of litJsonFiles) {
  const papers = JSON.parse(readFileSync(file,'utf8'));
  for (const paper of papers) {
    litPaperCount++;
    if (paper.arxiv_id) seenLitIds.add(paper.arxiv_id);
    if (paper.awards != null && (!Array.isArray(paper.awards) ||
        !paper.awards.every(a => typeof a === 'string' && a.trim()))) {
      awardIssues.push(`${file}:${paper.id || paper.title}:awards`);
    }
    if (paper.compute != null) {
      computeEntries.push(paper);
      const c = paper.compute;
      const label = `${file}:${paper.id || paper.title}`;
      if (typeof c !== 'object' || Array.isArray(c)) computeIssues.push(`${label}:compute-not-object`);
      else {
        if (!computeStatuses.has(c.status)) computeIssues.push(`${label}:status=${c.status}`);
        if (c.items != null && !Array.isArray(c.items)) computeIssues.push(`${label}:items-not-array`);
        const items = Array.isArray(c.items) ? c.items : [];
        let sum = 0, hasNum = false;
        for (const it of items) {
          if (!it || typeof it !== 'object' || typeof it.stage !== 'string') {
            computeIssues.push(`${label}:bad-item`); continue;
          }
          if (it.gpu_hours != null) {
            if (typeof it.gpu_hours !== 'number' || !Number.isFinite(it.gpu_hours) || it.gpu_hours < 0) {
              computeIssues.push(`${label}:bad-gpu-hours`);
            } else { sum += it.gpu_hours; hasNum = true; }
          }
        }
        if (c.listed_total_gpu_hours != null &&
            (!hasNum || Math.abs(Number(c.listed_total_gpu_hours) - sum) > 1e-6)) {
          computeIssues.push(`${label}:total-mismatch(${c.listed_total_gpu_hours}!=${sum})`);
        }
      }
    }
    for (const key of legacyPaperKeys) {
      if (Object.prototype.hasOwnProperty.call(paper,key)) legacyKeyHits.push(`${file}:${paper.id || paper.title}:${key}`);
    }
    if (paper.resources != null && !Array.isArray(paper.resources)) {
      badResourceHits.push(`${file}:${paper.id || paper.title}:resources-not-array`);
      continue;
    }
    const seen = new Set();
    for (const resource of (paper.resources || [])) {
      const url = resource?.url;
      const type = resource?.type;
      if (!resource || typeof resource !== 'object' ||
          !explicitResourceTypes.has(type) ||
          typeof url !== 'string' || !url.startsWith('https://')) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${JSON.stringify(resource)}`);
        continue;
      }
      litResourceCounts[type]++;
      if (type === 'daily_paper' && !/^https:\/\/huggingface\.co\/papers\/\d+\.\d+$/.test(url)) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${url}`);
      }
      if ((type === 'model' || type === 'dataset' || type === 'code') &&
          (typeof resource.id !== 'string' || !resource.id)) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${type}-missing-id`);
      }
      if (type === 'model' && resource.platform === 'Hugging Face' && url !== `https://huggingface.co/${resource.id}`) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${url}`);
      }
      if (type === 'dataset' && resource.platform === 'Hugging Face' && url !== `https://huggingface.co/datasets/${resource.id}`) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${url}`);
      }
      if (type === 'code' && resource.platform === 'GitHub' && url !== `https://github.com/${resource.id}`) {
        badResourceHits.push(`${file}:${paper.id || paper.title}:${url}`);
      }
      const dedupKey = `${type}:${resource.id || url}`;
      if (seen.has(dedupKey) || seen.has(url)) duplicateResourceHits.push(`${file}:${paper.id || paper.title}:${dedupKey}`);
      seen.add(dedupKey);
      seen.add(url);
    }
  }
}
if (legacyKeyHits.length) console.error('legacy key hits:', legacyKeyHits.slice(0,5));
if (badResourceHits.length) console.error('bad resource hits:', badResourceHits.slice(0,5));
if (duplicateResourceHits.length) console.error('duplicate resource hits:', duplicateResourceHits.slice(0,5));
if (computeIssues.length) console.error('compute issues:', computeIssues.slice(0,5));
if (awardIssues.length) console.error('award issues:', awardIssues.slice(0,5));
check(litPaperCount > 0 && legacyKeyHits.length === 0,
  'literature JSON entries have no legacy github/hf fields');
check(awardIssues.length === 0 && seenLitIds.has('2610.28480') &&
      (() => {
        const superFile = readFileSync(join('src','data','literature','topics','robotics','world_action_models.json'),'utf8');
        const superPaper = JSON.parse(superFile).find(p => p.arxiv_id === '2610.28480');
        return Boolean(superPaper && Array.isArray(superPaper.awards) &&
          superPaper.awards.some(a => /Best Conference Paper/i.test(a)));
      })(),
  'SuperMimic carries verified Best Paper award metadata');
check(['2611.23226','2611.22287','2612.41443'].every(id => seenLitIds.has(id)) &&
      computeEntries.length >= 3 && computeIssues.length === 0,
  'FastFrames and DWD are indexed and compute metadata is validated/consistent');
check(badResourceHits.length === 0 && duplicateResourceHits.length === 0 &&
      litResourceCounts.daily_paper > 0 && litResourceCounts.model > 0 && litResourceCounts.code > 0,
  'literature resources use explicit typed URLs without duplicates');
const litPageSource = readFileSync('src/pages/literature/index.astro','utf8');
check(!legacyPaperKeys.some(key=>litPageSource.includes(key)) &&
      !legacyPaperKeys.some(key=>literature.includes(key)) &&
      !litPageSource.includes('Backward-compatible fallback') &&
      !litPageSource.includes("type === 'repo'") &&
      !litPageSource.includes('pdf_url') &&
      !litPageSource.includes('PDF ↗') &&
      literature.includes('id="lit-resource-menu"') &&
      literature.includes('lit-card-expand') &&
      literature.includes('lit-card-tool') &&
      literature.includes('Project Page') &&
      literature.includes('lit-resource-pill'),
  'literature page derives all links/metrics from explicit resources without legacy fallback or PDF duplicates');
check(litPageSource.includes('lit-badge-award') && litPageSource.includes('lit-badge-oral') &&
      litPageSource.includes('lit-badge-compute') && litPageSource.includes('renderComputeSection'),
  'literature renders award, oral/spotlight and compute metadata in cards and details');
const litDataDir = join(root,'literature','data');
const litSummaryFile = join(litDataDir,'summary.json');
const litDetailFiles = existsSync(litDataDir)
  ? readdirSync(litDataDir).filter(name => /^details-\d+\.json$/.test(name))
  : [];
let litSummaryOk = false;
if (existsSync(litSummaryFile)) {
  const summaryRaw = readFileSync(litSummaryFile,'utf8');
  const summary = JSON.parse(summaryRaw);
  const summaryPapers = Array.isArray(summary.papers) ? summary.papers : [];
  const detailFirst = litDetailFiles.length
    ? JSON.parse(readFileSync(join(litDataDir,'details-0.json'),'utf8'))
    : [];
  litSummaryOk = summaryPapers.length === litPaperCount &&
    summaryPapers.every(p => !Object.prototype.hasOwnProperty.call(p,'abstract') &&
      !Object.prototype.hasOwnProperty.call(p,'abstract_zh') &&
      !Object.prototype.hasOwnProperty.call(p,'cis_components') &&
      !Object.prototype.hasOwnProperty.call(p,'counts_by_year')) &&
    Array.isArray(detailFirst) && detailFirst.some(e => typeof e.abstract === 'string') &&
    Buffer.byteLength(summaryRaw) < 1200000;
}
check(litSummaryOk && litDetailFiles.length > 1,
  'literature data is split into cacheable summary and lazy detail chunks');
const knowledge=page('knowledge');
check(knowledge.includes('id="kl-search"') &&
      knowledge.includes('id="kl-type"') &&
      knowledge.includes('id="kl-articles"') &&
      knowledge.includes('kl-tree-domain') &&
      knowledge.includes('data-kl-scope="robotics"') &&
      knowledge.includes('/research/topics/robot-control/') &&
      !knowledge.includes('id="kn-svg"') &&
      !knowledge.includes('id="kn-world"') &&
      !knowledge.includes('Open-Robot-Agent'),
      'Knowledge homepage uses real public content in cards and a navigable directory, without graph UI');
check((knowledge.match(/class="kl-note"/g)||[]).length >= 30 &&
      (knowledge.match(/class="kl-tree-domain"/g)||[]).length === 4 &&
      !knowledge.includes('class="kl-domain-card"') &&
      !knowledge.includes('href="/paper-notes/"') && !knowledge.includes('href="/questions/"'),
      'Knowledge has one real directory and article-card workspace without competing index links');

check((knowledge.match(/class="kl-tree-topic"/g)||[]).length === 6 &&
      (knowledge.match(/class="kl-topic-guide"/g)||[]).length === 6 &&
      knowledge.includes('data-kl-scope="topic:depth-perception"') &&
      knowledge.includes('data-kl-scope="topic:text-retrieval"') &&
      knowledge.includes('data-kl-topic-guide="depth-perception"') &&
      knowledge.includes('data-kl-topic-guide="robot-control"') &&
      knowledge.includes('data-kl-topic-guide="text-retrieval"') &&
      knowledge.includes('topics/depth-perception/reviews/depth-acquisition-taxonomy') &&
      knowledge.includes('topics/text-retrieval/reviews/lexical-bm25'),
      'Six actual topic overview files expose grounded staged reading routes without phantom topics');
check(knowledge.includes('DAPO：长思维链强化学习如何解决训练瓶颈') &&
      knowledge.includes('DAPO: An Open-Source LLM Reinforcement Learning System at Scale') &&
      knowledge.includes('class="kl-original-title"') &&
      knowledge.includes('class="kl-brief"'),
      'Knowledge cards retain original paper names, readable Chinese headings and honest brief-note markers');
// Method tags must not override the primary research goal of a paper.
const superMimicCard=knowledge.match(/<article\b[^>]*data-kl-id="papers\/2026\/supermimic"[^>]*>/)?.[0] || '';
check(superMimicCard.includes('data-kl-domains="机器人与具身智能/策略学习与控制"') &&
      !superMimicCard.includes('世界模型与记忆'),
      'SuperMimic is categorized under humanoid robot policy learning, not memory');

const depthStepReader=page('research/topics/depth-perception/reviews/depth-acquisition-taxonomy');
check(depthStepReader.includes('rkd-topic-sequence') &&
      depthStepReader.includes('建议顺序 1/9') &&
      depthStepReader.includes('topics/depth-perception/reviews/stereo-depth'),
      'Reader exposes the authored depth-topic sequence and the next real article');

const outputs=page('outputs');
const areas=['llm-and-rl','multimodal','robotics','world-models'].map(name=>page('research/domains/'+name));
check(outputs.includes('href="/publications/"') && outputs.includes('href="/projects/"'),
      'research outputs portal links existing publications and projects');
check(areas.every(area=>area.includes('RESEARCH AREA')) && areas[2].includes('机器人'),
      'four research domain pages are built from canonical taxonomy');
check(research.includes('id="all-knowledge"') && research.includes('research-areas-grid') &&
      research.includes('/research/domains/robotics/'),
      'Research landing offers area-first discovery and retained filtered index');
check(hilReader.includes('/knowledge/?scope=robotics#knowledge-browser') &&
      hilReader.includes('id="research-return"') && robotControlLegacy.includes('阻抗控制'),
      'reader breadcrumb and return link use Knowledge; legacy article deep links remain valid');
check(!existsSync(join(root,'about','index.html')),'standalone About route removed');
check(!home.includes('href="/about/"') && !home.includes('href="/about"'),'no stale About links');
check(home.includes('href="/work/"') && !home.includes('href="/expertise/"'),'Experience entry remains; Expertise is not linked from homepage');
check(!readFileSync('src/config.ts','utf8').includes("href: '/expertise/'"),'Expertise navigation entry removed');
check(!existsSync(join(root,'expertise','index.html')),'Expertise not generated as a public route');
check(existsSync(join('src','archived','expertise','index.astro')) && existsSync(join('src','data','expertise.ts')),'Expertise page source and data are preserved');
check(!readFileSync('src/config.ts','utf8').includes("href: '/about/'"),'About navigation entry removed');
check(blog.includes('cat-filter') && blogHtml.includes('role="group"') && !blogHtml.includes('role="tablist"'),'blog filters accessible');
check(pubs.includes('"@type":"ScholarlyArticle"') && pubs.includes('pub-abstract') && !pubs.includes('paper-zoom-hint'),'publication metadata and clean summary');
check(!pubs.includes('pub-timeline') && !pubs.includes('研究成果时间线'),'no duplicate publication timeline');
check((pubs.match(/class="pub-source"/g)||[]).length===(pubs.match(/class="paper-entry/g)||[]).length,'all public summaries include traceable reference links');
check((pubs.match(/class="pub-abstract"/g) || []).length === (pubs.match(/class="paper-entry/g) || []).length,'every publication provides a summary');
check(home.includes('生成式 AI（AIGC）') && home.includes('AI + 医疗'),'original research tags restored');
check(home.includes('兴趣：多模态生成') && home.includes('仿真 · 游戏'),'original interests restored');
for (const match of pubs.matchAll(/src="(\/images\/frameworks\/[^"]+)"/g)) {
  check(existsSync(join(root, match[1].slice(1))), 'publication figure exists: ' + match[1]);
}
check(projects.includes('公开研究实现') && projects.includes('开源工具与开发项目'),'project sections');
check(!projects.includes('research-proj img') && !projects.includes('方法示意：'),'Projects implementation cards do not replicate publication figures');
check(!research.includes('id="lit-backup-export"') && research.includes('id="lit-compare-link"'),'local backups and comparison entry');
check(compare.includes('id="compare-search"') && compare.includes('id="compare-sections"') && !compare.includes('compare-table'),'responsive comparison reader');
check(research.includes('id="research-items-json"') && research.includes('shortName'),'research short name searchable source');
const r1=page('research/papers/2025/deepseek-r1');
check(r1.includes('15.6%') && r1.includes('77.9%') && r1.includes('R1-Distill'),'R1 primary evidence and distillation');
check(steps.includes('data-learning-step='),'guided learning steps');
const robots=join(root,'robots.txt');
check(existsSync(robots) && readFileSync(robots,'utf8').includes('sitemap-index.xml'),'robots.txt sitemap');
const index=join(root,'sitemap-index.xml');
check(existsSync(index),'sitemap index');
const rss=join(root,'rss.xml');check(existsSync(rss),'RSS');
const blogFiles=readFileSync('src/pages/blog/[...slug].astro','utf8');
check(blogFiles.includes("'@type':'BlogPosting'"),'article structured data authored');
const layout=readFileSync('src/layouts/Base.astro','utf8');
check(!layout.includes('fonts.googleapis.com'),'no render-blocking third-party fonts');
if(failures)process.exit(1);
console.log('Full-site static smoke checks passed.');
