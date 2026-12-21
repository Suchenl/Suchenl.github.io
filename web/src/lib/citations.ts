import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CitationPaper {
  id?: string;
  title: string;
  citations: number;
  delta?: number;
  url?: string;
}

export interface CitationTrendPoint {
  at: string;
  citations: number;
}

export interface CitationSnapshot {
  schema?: string;
  schemaVersion?: number;
  generatedAt?: string;
  generator?: {
    name?: string;
    version?: string;
  };
  source?: {
    provider?: string;
    authorId?: string;
    profileUrl?: string;
    fetchedAt?: string;
  };
  metrics: {
    citations: number;
    hIndex?: number;
    i10Index?: number;
    paperCount?: number;
  };
  period?: {
    mode?: string;
    startedAt?: string;
    citationDelta?: number;
  };
  papers?: CitationPaper[];
  trend?: CitationTrendPoint[];
}

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const CITATIONS_JSON_PATH = path.resolve(THIS_DIR, '../../public/data/citations.json');

export function loadCitationSnapshot(): CitationSnapshot | null {
  try {
    if (!fs.existsSync(CITATIONS_JSON_PATH)) return null;
    const raw = fs.readFileSync(CITATIONS_JSON_PATH, 'utf-8').trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CitationSnapshot>;
    const total = parsed?.metrics?.citations;
    if (typeof total !== 'number' || !Number.isFinite(total) || total < 0) {
      return null;
    }
    return parsed as CitationSnapshot;
  } catch {
    return null;
  }
}

export function normalizePaperTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .trim();
}

export function matchPaperCitation(
  titleEn: string,
  snapshot: CitationSnapshot | null
): CitationPaper | null {
  if (!snapshot?.papers?.length || !titleEn) return null;
  const target = normalizePaperTitle(titleEn);
  if (!target) return null;

  let fallbackMatch: CitationPaper | null = null;
  for (const paper of snapshot.papers) {
    if (!paper?.title || typeof paper.citations !== 'number' || !Number.isFinite(paper.citations)) {
      continue;
    }
    const candidate = normalizePaperTitle(paper.title);
    if (!candidate) continue;
    if (candidate === target) return paper;
    if (
      !fallbackMatch &&
      target.length >= 20 &&
      candidate.length >= 20 &&
      (candidate.includes(target) || target.includes(candidate))
    ) {
      fallbackMatch = paper;
    }
  }
  return fallbackMatch;
}

export function formatSnapshotDate(snapshot: CitationSnapshot): string | null {
  const iso = snapshot.source?.fetchedAt || snapshot.generatedAt;
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function providerLabel(provider?: string): { zh: string; en: string } {
  switch ((provider || '').toLowerCase()) {
    case 'combined':
    case 'citebeat':
      return { zh: 'GS ∪ S2 综合', en: 'GS ∪ S2 Combined' };
    case 's2':
    case 'semanticscholar':
    case 'semantic_scholar':
      return { zh: 'Semantic Scholar', en: 'Semantic Scholar' };
    case 'scholar':
    case 'googlescholar':
    case 'google_scholar':
    default:
      return { zh: 'Google Scholar', en: 'Google Scholar' };
  }
}

export function buildSparklinePath(
  trend: CitationTrendPoint[] | undefined,
  width = 112,
  height = 28
): string | null {
  if (!trend || trend.length < 2) return null;
  const valid = trend
    .filter((pt) => typeof pt?.citations === 'number' && Number.isFinite(pt.citations))
    .slice(-24);
  if (valid.length < 2) return null;

  const values = valid.map((p) => p.citations);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const padX = 2;
  const padY = 3;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  return valid
    .map((pt, idx) => {
      const x = padX + (idx / (valid.length - 1)) * innerW;
      const y = padY + (1 - (pt.citations - min) / span) * innerH;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}
