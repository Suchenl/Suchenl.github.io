import { createHash } from 'node:crypto';
import literatureIndex from '../data/literature/index.json';

export interface PaperResource {
  type?: string;
  platform?: string;
  id?: string;
  url?: string;
  label?: string;
  upvotes?: number;
  stars?: number;
  likes?: number;
  downloads?: number;
  rows?: number;
}

export interface ComputeItem {
  stage: string;
  gpu_hours?: number | null;
  derived?: boolean;
  detail?: string;
}

export interface PaperCompute {
  status: 'reported' | 'partial' | 'not_reported' | string;
  badge?: string;
  hardware?: string;
  items?: ComputeItem[];
  listed_total_gpu_hours?: number | null;
  listed_total_label?: string;
  notes?: string;
  source?: string;
}

export interface Paper {
  id: string;
  arxiv_id?: string;
  doi?: string | null;
  title: string;
  authors?: string[];
  affiliations?: string[];
  published?: string;
  venue?: string;
  categories?: string[];
  abstract?: string;
  abstract_zh?: string;
  tldr_zh?: string;
  why_zh?: string;
  abs_url?: string;
  resources?: PaperResource[];
  openreview_url?: string | null;
  openreview_average?: number | null;
  citation_count?: number;
  citations_per_year?: number;
  recent_citations?: number;
  influential_citations?: number;
  counts_by_year?: Record<string, number>;
  momentum?: number | null;
  importance_score?: number;
  venue_score?: number;
  cis_components?: Record<string, number>;
  tags?: string[];
  awards?: string[];
  compute?: PaperCompute;
  note_href?: string | null;
}

export interface LoadedPaper extends Paper {
  _domain: string;
  _topic: string;
  _topicZh: string;
  _topicEn: string;
  _i?: number;
}

interface DetailEntry {
  i: number;
  abstract?: string;
  abstract_zh?: string;
  counts_by_year?: Record<string, number>;
  cis_components?: Record<string, number>;
}

export const LIT_DETAIL_CHUNK_SIZE = 48;
export const LIT_DETAIL_KEYS = ['abstract', 'abstract_zh', 'counts_by_year', 'cis_components'] as const;

const topicModules = import.meta.glob('../data/literature/topics/*/*.json', { eager: true });

const allPapers: LoadedPaper[] = [];
const dedupIds = new Set<string>();
let withCodeCount = 0;
let withVenueCount = 0;

for (const dom of literatureIndex.domains) {
  for (const topic of dom.topics) {
    const key = `../data/literature/topics/${dom.id}/${topic.id}.json`;
    const mod = topicModules[key] as { default?: Paper[] } | undefined;
    const list: Paper[] = Array.isArray(mod?.default) ? mod.default : [];
    for (const p of list) {
      allPapers.push({
        ...p,
        _domain: dom.id,
        _topic: topic.id,
        _topicZh: topic.title_zh,
        _topicEn: topic.title_en,
      });
      const dk = (p.doi || p.arxiv_id || p.title || '').toLowerCase();
      if (!dedupIds.has(dk)) {
        dedupIds.add(dk);
        if ((p.resources || []).some((r) => r.type === 'code')) withCodeCount++;
        if (p.venue) withVenueCount++;
      }
    }
  }
}

// Put newest papers first so detail chunk 0 covers the default date-sorted first page.
allPapers.sort(
  (a, b) =>
    (b.published || '').localeCompare(a.published || '') ||
    (b.importance_score || 0) - (a.importance_score || 0),
);
allPapers.forEach((p, i) => {
  p._i = i;
});

const summaryPapers: LoadedPaper[] = allPapers.map((p) => {
  const copy: Partial<LoadedPaper> = { ...p };
  for (const key of LIT_DETAIL_KEYS) delete copy[key];
  return copy as LoadedPaper;
});

const detailChunks: DetailEntry[][] = [];
for (let start = 0; start < allPapers.length; start += LIT_DETAIL_CHUNK_SIZE) {
  const chunk: DetailEntry[] = [];
  for (let i = start; i < Math.min(start + LIT_DETAIL_CHUNK_SIZE, allPapers.length); i++) {
    const p = allPapers[i];
    chunk.push({
      i,
      abstract: p.abstract,
      abstract_zh: p.abstract_zh,
      counts_by_year: p.counts_by_year,
      cis_components: p.cis_components,
    });
  }
  detailChunks.push(chunk);
}

const summaryJson = JSON.stringify({
  index: literatureIndex,
  papers: summaryPapers,
});
const detailChunkJsons = detailChunks.map((chunk) => JSON.stringify(chunk));
const version = createHash('sha256')
  .update(summaryJson)
  .update(detailChunkJsons.join(''))
  .digest('hex')
  .slice(0, 12);

export const literatureStats = {
  totalTopics: literatureIndex.domains.reduce((acc, d) => acc + d.topics.length, 0),
  totalUniquePapers: dedupIds.size,
  withCodeCount,
  withVenueCount,
  chunkCount: detailChunks.length,
  chunkSize: LIT_DETAIL_CHUNK_SIZE,
  version,
};

export { literatureIndex, summaryJson, detailChunkJsons };
