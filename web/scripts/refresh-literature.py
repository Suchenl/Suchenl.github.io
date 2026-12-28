#!/usr/bin/env python3
"""Refresh literature metrics, citations, venues and presentation tags.

Data sources (all public APIs, failures never erase existing values):
  - GitHub GraphQL: code resource stars (needs GITHUB_TOKEN)
  - Hugging Face: daily-paper upvotes, model/dataset downloads and likes
  - OpenAlex: citation counts/by-year, venue for empty/placeholder entries,
    formal DOI upgrade for arXiv DOIs when the title matches
  - arXiv API: comment/journal_ref fallback venue, Oral/Spotlight/Highlight tags

Writes the existing literature topic JSON files in place, preserving schema and
key order, and bumps index.json updated_at only when a topic file changed.

Usage:
  python3 web/scripts/refresh-literature.py --dry-run --verbose
  GITHUB_TOKEN=... python3 web/scripts/refresh-literature.py
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import difflib
import json
import math
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIT_DIR = ROOT / "src" / "data" / "literature"
TOPICS_DIR = LIT_DIR / "topics"
INDEX_PATH = LIT_DIR / "index.json"

USER_AGENT = (
    "Suchenl-literature-refresh/1.0 "
    "(+https://suchenl.github.io; mailto:yz.chen@mail.ustc.edu.cn)"
)
REQUEST_TIMEOUT = 25
HF_WORKERS = 4
# HF public API allows 500 requests / 300s per IP; stay below it.
HF_MIN_INTERVAL = 0.65
HF_MAX_RETRIES = 6
OPENALEX_BATCH = 20
OPENALEX_WORKERS = 3
ARXIV_BATCH = 50
ARXIV_DELAY = 3.0
GITHUB_BATCH = 40

PINNED_IMPORTANCE_IDS = {
    "2612.39768",
    "2612.10446",
    "2611.17336",
    "2610.21182",
    "2612.29510",
}

CITATION_COEF = 0.8336322046
VELOCITY_COEF = 0.9115193647
GITHUB_STAR_COEF = 0.8648781343
HF_COEF = 0.5837875

IMPORTANCE_WEIGHTS = {
    "citation": 0.15,
    "github_star": 0.15,
    "huggingface_downloads": 0.10,
    "openreview": 0.10,
    "venue": 0.10,
    "novelty": 0.15,
    "velocity": 0.25,
}

PRESENTATION_TAG_ORDER = ("Oral", "Spotlight", "Highlight")
PRESENTATION_TAG_SCORES = {"Oral": 9.0, "Spotlight": 8.0, "Highlight": 8.0}

TOP_VENUES = {
    "ICLR",
    "ICML",
    "CVPR",
    "ECCV",
    "ICCV",
    "NeurIPS",
    "AAAI",
    "ACL",
    "EMNLP",
    "NAACL",
    "SIGGRAPH",
    "SIGGRAPH Asia",
    "ACM MM",
    "WWW",
    "TPAMI",
    "TIP",
    "JMLR",
}
MID_VENUES = {
    "WACV",
    "ICME",
    "ICCV Workshops",
    "ICRA",
    "IROS",
    "CoRL",
    "RSS",
    "AISTATS",
    "UAI",
    "ICASSP",
    "TNNLS",
}

ARXIV_ID_RE = re.compile(r"^\d{4}\.\d{4,5}$")
PLACEHOLDER_VENUE_RE = re.compile(r"^Technical Report \d{4}$", re.I)
ARXIV_DOI_PREFIX = "10.48550/arxiv."
# Preprint servers and institutional/data repositories are not published DOIs.
NON_FORMAL_DOI_PREFIXES = (
    ARXIV_DOI_PREFIX,
    "10.1184/",  # CMU KiltHub
    "10.5281/",  # Zenodo
    "10.6084/",  # Figshare
    "10.17605/",  # OSF
    "10.31219/",
    "10.31224/",
    "10.31235/",
    "10.7910/",  # Harvard Dataverse
    "10.21203/",  # Research Square
    "10.2139/",  # SSRN
    "10.1101/",  # bioRxiv / medRxiv
    "10.26434/",  # ChemRxiv
    "10.21227/",  # IEEE DataPort
)


def log(msg: str) -> None:
    print(msg, flush=True)


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def local_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))


def local_today() -> dt.date:
    return local_now().date()


def normalize_doi(value: str | None) -> str:
    if not value:
        return ""
    s = str(value).strip()
    s = re.sub(r"^https?://(?:dx\.)?doi\.org/", "", s, flags=re.I)
    s = re.sub(r"^doi:\s*", "", s, flags=re.I)
    return s.strip()


def normalize_title(value: str | None) -> str:
    if not value:
        return ""
    s = re.sub(r"<[^>]+>", " ", str(value))
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def fetch_json(url: str, *, headers: dict[str, str] | None = None,
               retries: int = 3, timeout: int = REQUEST_TIMEOUT,
               skip_codes: tuple[int, ...] = (401, 403, 404, 410)):
    """Fetch JSON with retries. Return None for permanent/skipped failures."""
    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
            return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code in skip_codes:
                return None
            if exc.code == 429 or exc.code >= 500:
                if attempt + 1 < retries:
                    time.sleep(min(2 ** attempt * 1.5, 8.0))
                    continue
            return None
        except Exception as exc:  # noqa: BLE001 - network failure keeps old data
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(min(2 ** attempt * 1.5, 8.0))
                continue
            return None
    if last_err:
        return None
    return None


class RateLimiter:
    """Process-wide minimum interval between requests to a rate-limited API."""

    def __init__(self, min_interval: float) -> None:
        self.min_interval = min_interval
        self._lock = threading.Lock()
        self._next_at = 0.0

    def wait(self) -> None:
        while True:
            with self._lock:
                now = time.monotonic()
                if now >= self._next_at:
                    self._next_at = now + self.min_interval
                    return
                delay = self._next_at - now
            time.sleep(delay)


def hf_retry_delay(exc: urllib.error.HTTPError, attempt: int) -> float:
    headers = exc.headers

    def header(name: str) -> str | None:
        if headers is None:
            return None
        value = headers.get(name)
        if value is not None:
            return value
        # EmailMessage headers are case-insensitive, but keep fallback for tests.
        for key, val in headers.items():
            if key.lower() == name.lower():
                return val
        return None

    retry_after = header("Retry-After")
    if retry_after:
        try:
            return max(1.0, min(float(retry_after), 305.0))
        except ValueError:
            pass
    reset = header("X-RateLimit-Reset")
    if reset:
        try:
            return max(1.0, min(float(reset) - time.time() + 1.0, 305.0))
        except ValueError:
            pass
    ratelimit = header("ratelimit")
    if ratelimit:
        m = re.search(r"\bt=(\d+(?:\.\d+)?)", ratelimit)
        if m:
            return max(1.0, min(float(m.group(1)) + 1.0, 305.0))
    return min(5.0 * (attempt + 1), 30.0)


def fetch_hf_json(url: str, limiter: RateLimiter,
                  headers: dict[str, str] | None = None,
                  retries: int = HF_MAX_RETRIES) -> tuple[dict | None, int]:
    """Fetch one HF API JSON document; returns (data, status)."""
    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    status = 0
    for attempt in range(retries):
        limiter.wait()
        try:
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
                status = resp.status
                raw = resp.read()
            data = json.loads(raw.decode("utf-8"))
            return data, status
        except urllib.error.HTTPError as exc:
            status = exc.code
            if exc.code in (401, 403):
                if "Authorization" in hdrs:
                    # Invalid optional HF token: fall back to anonymous quota.
                    hdrs.pop("Authorization", None)
                    continue
                return None, status
            if exc.code in (404, 410):
                return None, status
            if exc.code == 429 or exc.code >= 500:
                if attempt + 1 < retries:
                    time.sleep(hf_retry_delay(exc, attempt))
                    continue
            return None, status
        except Exception:  # noqa: BLE001 - transient network failure keeps old data
            status = 0
            if attempt + 1 < retries:
                time.sleep(min(2 ** attempt * 1.5, 8.0))
                continue
            return None, status
    return None, status


def is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def from_log_metric(value: int, coef: float) -> float:
    if value <= 0:
        return 0.0
    return min(10.0, round(coef * math.log(value + 1), 2))


def citation_component(count: int) -> float:
    return from_log_metric(count, CITATION_COEF)


def velocity_component(recent: int) -> float:
    return from_log_metric(recent, VELOCITY_COEF)


def github_star_component(stars: int) -> float:
    return from_log_metric(stars, GITHUB_STAR_COEF)


def huggingface_component(resources: list[dict]) -> float:
    downloads = 0
    upvotes = 0
    for res in resources:
        if not isinstance(res, dict):
            continue
        rtype = res.get("type")
        if rtype in ("model", "dataset"):
            value = res.get("downloads")
            if is_number(value):
                downloads += int(value)
        elif rtype == "daily_paper":
            value = res.get("upvotes")
            if is_number(value):
                upvotes += int(value)
    return from_log_metric(max(downloads, upvotes), HF_COEF)


def recompute_importance(paper: dict) -> float:
    comps = paper.get("cis_components") or {}
    total = 0.0
    for key, weight in IMPORTANCE_WEIGHTS.items():
        value = comps.get(key, 0.0)
        total += float(value or 0.0) * weight
    return round(total, 2)


def venue_base_score(base: str | None) -> float:
    if not base:
        return 3.0
    if base in TOP_VENUES:
        return 7.0
    if base in MID_VENUES:
        return 5.0
    return 3.0


def presentation_tag_score(tags: list[str]) -> float:
    score = 0.0
    for tag in tags:
        score = max(score, PRESENTATION_TAG_SCORES.get(tag, 0.0))
    return score


def is_placeholder_venue(venue: str | None) -> bool:
    if not venue:
        return True
    value = str(venue).strip()
    return value == "" or bool(PLACEHOLDER_VENUE_RE.match(value))


def venue_year_valid(year) -> bool:
    return is_int(year) and 1900 <= year <= 2100


def normalize_openalex_venue(source_name: str | None) -> str | None:
    if not source_name:
        return None
    raw = " ".join(str(source_name).split())
    low = raw.lower()
    if not low:
        return None

    # Specific workshop source accepted before generic workshop exclusion.
    if (re.search(r"computer vision workshops", low)
            or re.search(r"\biccvw\b", low)
            or re.search(r"\biccv\s+workshops?\b", low)):
        return "ICCV Workshops"

    skip_tokens = (
        "arxiv", "hal", "eprints", "repository", "zenodo", "cite seer",
        "citeseer", "ssrn", "research square", "preprint", "lecture notes",
        "lncs", "openreview", "pubmed", "biorxiv", "medrxiv", "thesis",
        "dissertation", "technical report", "workshop",
    )
    if any(token in low for token in skip_tokens):
        return None

    patterns = (
        (r"\biclr\b|learning representations", "ICLR"),
        (r"\bicml\b|international conference on machine learning", "ICML"),
        (r"computer vision and pattern recognition|\bcvpr\b", "CVPR"),
        (r"european conference on computer vision|\beccv\b", "ECCV"),
        (r"international conference on computer vision|\biccv\b", "ICCV"),
        (r"neural information processing|advances in neural|\bneurips\b|\bnips\b", "NeurIPS"),
        (r"\baaai\b|advancement of artificial intelligence", "AAAI"),
        (r"\bemnlp\b|empirical methods in natural language processing", "EMNLP"),
        (r"\bnaacl\b|north american chapter of the association for computational linguistics", "NAACL"),
        (r"\bacl\b|annual meeting of the association for computational linguistics", "ACL"),
        (r"siggraph\s+asia", "SIGGRAPH Asia"),
        (r"\bsiggraph\b", "SIGGRAPH"),
        (r"acm\s+multimedia|acm international conference on multimedia|\bacm\s+mm\b", "ACM MM"),
        (r"multimedia and expo|\bicme\b", "ICME"),
        (r"winter conference on applications of computer vision|\bwacv\b", "WACV"),
        (r"international conference on robotics and automation|\bicra\b", "ICRA"),
        (r"intelligent robots and systems|\biros\b", "IROS"),
        (r"conference on robot learning|\bcorl\b", "CoRL"),
        (r"robotics:\s*science and systems|\brss\b", "RSS"),
        (r"transactions on pattern analysis and machine intelligence|\btpami\b", "TPAMI"),
        (r"transactions on image processing|\btip\b", "TIP"),
        (r"acm transactions on graphics|\bacm tog\b", "ACM TOG"),
        (r"transactions on robotics|ieee\s+t-ro|\bt-ro\b", "IEEE T-RO"),
        (r"proceedings of the ieee", "Proceedings of the IEEE"),
    )
    for pattern, canonical in patterns:
        if re.search(pattern, low):
            return canonical
    if low == "nature":
        return "Nature"
    return None


def parse_arxiv_venue(text: str | None) -> tuple[str, str, int] | None:
    """Conservatively parse an accepted venue + year from arXiv comments."""
    if not text:
        return None
    clean = " ".join(str(text).split())
    low = clean.lower()
    if not low:
        return None
    reject_re = re.compile(
        r"under review|submitted|in submission|conditionally accepted|"
        r"workshop|findings|extended version|preprint|in preparation|"
        r"to be submitted|rejected|withdrawn|technical report",
        re.I,
    )
    if reject_re.search(low):
        return None

    aliases: list[tuple[str, str]] = [
        (r"siggraph\s+asia", "SIGGRAPH Asia"),
        (r"acm\s+multimedia|acm international conference on multimedia|\bacm\s+mm\b", "ACM MM"),
        (r"ieee\s+t-?ro|t-?ro\b|transactions on robotics", "IEEE T-RO"),
        (r"proceedings of the ieee", "Proceedings of the IEEE"),
        (r"transactions on pattern analysis and machine intelligence|\btpami\b", "TPAMI"),
        (r"transactions on image processing|\btip\b", "TIP"),
        (r"acm transactions on graphics|\bacm tog\b", "ACM TOG"),
        (r"(?<![a-z])neurips(?![a-z])|(?<![a-z])nips(?![a-z])", "NeurIPS"),
        (r"(?<![a-z])iclr(?![a-z])", "ICLR"),
        (r"(?<![a-z])icml(?![a-z])", "ICML"),
        (r"(?<![a-z])cvpr(?![a-z])", "CVPR"),
        (r"(?<![a-z])eccv(?![a-z])", "ECCV"),
        (r"(?<![a-z])iccv(?![a-z])", "ICCV"),
        (r"(?<![a-z])aaai(?![a-z])", "AAAI"),
        (r"(?<![a-z])emnlp(?![a-z])", "EMNLP"),
        (r"(?<![a-z])naacl(?![a-z])", "NAACL"),
        (r"(?<![a-z])acl(?![a-z])", "ACL"),
        (r"(?<![a-z])siggraph(?![a-z])", "SIGGRAPH"),
        (r"(?<![a-z])icme(?![a-z])", "ICME"),
        (r"(?<![a-z])wacv(?![a-z])", "WACV"),
        (r"(?<![a-z])icra(?![a-z])", "ICRA"),
        (r"(?<![a-z])iros(?![a-z])", "IROS"),
        (r"(?<![a-z])corl(?![a-z])", "CoRL"),
        (r"(?<![a-z])rss(?![a-z])", "RSS"),
        (r"(?<![a-z])nature(?![a-z])", "Nature"),
    ]
    matches = []
    for pattern, canonical in aliases:
        m = re.search(pattern, low, re.I)
        if m:
            matches.append((m.start(), m.end(), canonical))
    if not matches:
        return None
    matches.sort(key=lambda item: (item[0], -(item[1] - item[0])))
    start, end, canonical = matches[0]
    after = clean[end:end + 40]
    year_match = re.match(
        r"[\s'’\-:()/]*((?:19|20)\d{2}|['’]?\d{2})(?!\d)",
        after,
    )
    if not year_match:
        return None
    token = year_match.group(1).lstrip("'’")
    if len(token) == 2:
        year = 2000 + int(token)
    else:
        year = int(token)
    if not venue_year_valid(year):
        return None
    return canonical, f"{canonical} {year}", year


def add_presentation_tag(paper: dict, tag: str) -> bool:
    tags = paper.get("tags")
    if not isinstance(tags, list):
        tags = []
        paper["tags"] = tags
    if tag in tags:
        return False
    special = [t for t in tags if t in PRESENTATION_TAG_ORDER]
    others = [t for t in tags if t not in PRESENTATION_TAG_ORDER]
    special.append(tag)
    special.sort(key=PRESENTATION_TAG_ORDER.index)
    paper["tags"] = special + others
    return True


def set_venue_if_empty(paper: dict, composed: str, base: str | None,
                       changes: list[str], score_dirty_ids: set[int]) -> bool:
    current = paper.get("venue") or ""
    if not is_placeholder_venue(current):
        return False
    if current == composed:
        return False
    paper["venue"] = composed
    changes.append(f"venue {current or '(empty)'} -> {composed}")
    target = max(
        float(paper.get("venue_score") or 0.0) or 1.0,
        venue_base_score(base),
        presentation_tag_score(paper.get("tags") or []),
    )
    update_venue_score(paper, target, changes, score_dirty_ids)
    return True


def update_venue_score(paper: dict, target: float, changes: list[str],
                       score_dirty_ids: set[int]) -> bool:
    current = paper.get("venue_score")
    comps = paper.get("cis_components")
    comp_current = comps.get("venue") if isinstance(comps, dict) else None
    if current == target and comp_current == target:
        return False
    if current != target:
        paper["venue_score"] = target
        changes.append(f"venue_score {current} -> {target}")
    if isinstance(comps, dict) and comp_current != target:
        comps["venue"] = target
    score_dirty_ids.add(id(paper))
    return True


def refresh_tags_after_venue(paper: dict, tags: list[str], changes: list[str],
                             score_dirty_ids: set[int]) -> bool:
    if not tags:
        return False
    venue = paper.get("venue") or ""
    if is_placeholder_venue(venue):
        return False
    added = []
    for tag in tags:
        if add_presentation_tag(paper, tag):
            added.append(tag)
    if not added:
        return False
    changes.append(f"tags +{','.join(added)}")
    target = max(
        float(paper.get("venue_score") or 0.0) or 1.0,
        venue_base_score(venue_base_from_string(venue)),
        presentation_tag_score(paper.get("tags") or []),
    )
    update_venue_score(paper, target, changes, score_dirty_ids)
    return True


def venue_base_from_string(venue: str) -> str:
    value = venue.strip()
    m = re.match(r"^(.*?)\s+((?:19|20)\d{2})$", value)
    if m:
        return m.group(1).strip()
    return value


def ensure_resources_key(paper: dict) -> list[dict]:
    if "resources" in paper and isinstance(paper["resources"], list):
        return paper["resources"]
    new_paper = {}
    resources: list[dict] = []
    inserted = False
    for key, value in paper.items():
        if key == "compute" and not inserted:
            new_paper["resources"] = resources
            inserted = True
        if key == "resources":
            continue
        new_paper[key] = value
    if not inserted:
        new_paper["resources"] = resources
    paper.clear()
    paper.update(new_paper)
    return resources


def set_resource_field(res: dict, key: str, value, before: tuple[str, ...] = ()) -> bool:
    if key in res:
        if res[key] == value:
            return False
        res[key] = value
        return True
    new_res = {}
    inserted = False
    for k, v in res.items():
        if not inserted and k in before:
            new_res[key] = value
            inserted = True
        new_res[k] = v
    if not inserted:
        new_res[key] = value
    res.clear()
    res.update(new_res)
    return True


def batch_chunks(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i:i + size]


def openalex_arxiv_id(work: dict) -> str:
    ids = work.get("ids") or {}
    arxiv_url = ids.get("arxiv") if isinstance(ids, dict) else None
    m = re.search(r"arxiv\.org/abs/([^/?#]+)", str(arxiv_url or ""))
    return m.group(1) if m else ""


def openalex_work_matches_paper(paper: dict, work: dict) -> bool:
    """Guard against wrong/legacy DOIs resolving to a different OpenAlex work."""
    aid = str(paper.get("arxiv_id") or "")
    work_aid = openalex_arxiv_id(work)
    if aid and work_aid and aid != work_aid:
        return False
    published = str(paper.get("published") or "")[:4]
    work_year = work.get("publication_year")
    if (published.isdigit() and is_int(work_year)
            and work_year < int(published) - 1):
        return False
    title = normalize_title(paper.get("title"))
    work_title = normalize_title(work.get("title"))
    if not title or not work_title:
        return False
    if title == work_title:
        return True
    if aid and work_aid == aid:
        return True
    return difflib.SequenceMatcher(None, title, work_title).ratio() >= 0.9


def fetch_openalex_results(entries: list[tuple[Path, dict]], verbose: bool) -> dict[str, dict]:
    """Query OpenAlex by DOI in batches; returns key maps to work records."""
    doi_to_entries: dict[str, list[tuple[Path, dict]]] = {}
    arxiv_to_entries: dict[str, list[tuple[Path, dict]]] = {}
    all_dois: list[str] = []
    for file_path, paper in entries:
        doi = normalize_doi(paper.get("doi"))
        if doi:
            if doi not in doi_to_entries:
                doi_to_entries[doi] = []
                all_dois.append(doi)
            doi_to_entries[doi].append((file_path, paper))
        aid = paper.get("arxiv_id")
        if aid and ARXIV_ID_RE.match(str(aid)):
            arxiv_to_entries.setdefault(str(aid), []).append((file_path, paper))

    api_key = os.environ.get("OPENALEX_API_KEY", "").strip()
    errors = 0

    def query_batch(batch_dois: list[str]) -> list[dict]:
        nonlocal errors
        filt = "doi:" + "|".join(f"https://doi.org/{d}" for d in batch_dois)
        params = {
            "filter": filt,
            "per-page": "50",
            "select": "id,doi,title,publication_year,cited_by_count,counts_by_year,primary_location,ids",
            "mailto": "yz.chen@mail.ustc.edu.cn",
        }
        if api_key:
            params["api_key"] = api_key
        url = "https://api.openalex.org/works?" + urllib.parse.urlencode(params)
        data = fetch_json(url, retries=3, timeout=40)
        if not isinstance(data, dict):
            errors += 1
            log(f"[openalex] batch failed ({len(batch_dois)} DOIs), keeping existing data")
            return []
        results = data.get("results")
        if not isinstance(results, list):
            errors += 1
            log("[openalex] batch response missing results, keeping existing data")
            return []
        return results

    results_by_key: dict[str, list[dict]] = {}
    batches = list(batch_chunks(all_dois, OPENALEX_BATCH))
    with concurrent.futures.ThreadPoolExecutor(max_workers=OPENALEX_WORKERS) as pool:
        futures = {pool.submit(query_batch, batch): batch for batch in batches}
        for fut in concurrent.futures.as_completed(futures):
            batch = futures[fut]
            try:
                results = fut.result()
            except Exception as exc:  # noqa: BLE001
                errors += 1
                log(f"[openalex] batch exception: {exc}")
                continue
            for work in results:
                keys = []
                res_doi = normalize_doi(work.get("doi"))
                if res_doi:
                    keys.append("doi:" + res_doi.lower())
                ids = work.get("ids") or {}
                ids_doi = normalize_doi(ids.get("doi"))
                if ids_doi:
                    keys.append("doi:" + ids_doi.lower())
                arxiv_url = ids.get("arxiv") or ""
                m = re.search(r"arxiv\.org/abs/([^/?#]+)", str(arxiv_url))
                if m:
                    keys.append("arxiv:" + m.group(1))
                title_key = normalize_title(work.get("title"))
                if title_key:
                    keys.append("title:" + title_key)
                for key in set(keys):
                    results_by_key.setdefault(key, []).append(work)

    # Associate papers (only those in our query universe) with a work record.
    work_by_paper: dict[int, dict] = {}
    for doi, paper_entries in doi_to_entries.items():
        for _, paper in paper_entries:
            aid = str(paper.get("arxiv_id") or "")
            candidates: list[dict] = []
            seen: set[int] = set()
            for key in ("doi:" + doi.lower(), "arxiv:" + aid if aid else ""):
                if not key:
                    continue
                for work in results_by_key.get(key) or []:
                    if id(work) not in seen:
                        seen.add(id(work))
                        candidates.append(work)
            for work in candidates:
                if openalex_work_matches_paper(paper, work):
                    work_by_paper[id(paper)] = work
                    break

    # Also associate papers without DOI/query overlap via arXiv ID (rare).
    for aid, paper_entries in arxiv_to_entries.items():
        candidates = results_by_key.get("arxiv:" + aid) or []
        if not candidates:
            continue
        for _, paper in paper_entries:
            if id(paper) in work_by_paper:
                continue
            for work in candidates:
                if openalex_work_matches_paper(paper, work):
                    work_by_paper[id(paper)] = work
                    break

    # Convert key -> work records to return; caller re-associates by paper id.
    return work_by_paper


def refresh_openalex(entries: list[tuple[Path, dict]], changes_by_id: dict[str, list[str]],
                     dirty_components: dict[int, set[str]],
                     score_dirty_ids: set[int], dry_run: bool) -> int:
    if dry_run:
        log("[openalex] querying ...")
    work_by_paper = fetch_openalex_results(entries, verbose=False)
    matched = 0
    for file_path, paper in entries:
        work = work_by_paper.get(id(paper))
        if not work:
            continue
        matched += 1
        changes = changes_by_id.setdefault(paper["id"], [])
        today = local_today()
        current_year = today.year

        # --- citations ---
        new_count = work.get("cited_by_count")
        if is_int(new_count) and new_count >= 0:
            old_count = paper.get("citation_count")
            if old_count != new_count:
                paper["citation_count"] = new_count
                changes.append(f"citation_count {old_count} -> {new_count}")
                dirty_components.setdefault(id(paper), set()).add("citation")
                # Keep citations_per_year in sync when citation count changes.
                try:
                    pub = dt.date.fromisoformat(str(paper.get("published") or "")[:10])
                    if new_count > 0:
                        age_years = max((today - pub).days / 365.25, 0.5)
                        new_cpy = round(new_count / age_years, 1)
                    else:
                        new_cpy = 0.0
                except ValueError:
                    new_cpy = None
                if new_cpy is not None and paper.get("citations_per_year") != new_cpy:
                    old_cpy = paper.get("citations_per_year")
                    paper["citations_per_year"] = new_cpy
                    changes.append(f"citations_per_year {old_cpy} -> {new_cpy}")

        raw_counts = work.get("counts_by_year")
        if isinstance(raw_counts, list):
            new_counts: dict[str, int] = {}
            for item in raw_counts:
                if not isinstance(item, dict):
                    continue
                year = item.get("year")
                count = item.get("cited_by_count")
                if is_int(year) and is_int(count) and count > 0:
                    new_counts[str(year)] = count
            new_counts = {k: new_counts[k] for k in sorted(new_counts, key=int)}
            if new_counts:
                old_counts = paper.get("counts_by_year")
                if old_counts != new_counts:
                    paper["counts_by_year"] = new_counts
                    changes.append("counts_by_year updated")
                recent = new_counts.get(str(current_year), 0) + new_counts.get(str(current_year - 1), 0)
                if paper.get("recent_citations") != recent:
                    old_recent = paper.get("recent_citations")
                    paper["recent_citations"] = recent
                    changes.append(f"recent_citations {old_recent} -> {recent}")
                    dirty_components.setdefault(id(paper), set()).add("velocity")

        # --- DOI upgrade from arXiv DOI to formal version ---
        current_doi = normalize_doi(paper.get("doi"))
        work_doi = normalize_doi(work.get("doi"))
        if (current_doi.lower().startswith(ARXIV_DOI_PREFIX)
                and work_doi
                and not work_doi.lower().startswith(NON_FORMAL_DOI_PREFIXES)
                and openalex_work_matches_paper(paper, work)):
            if current_doi.lower() != work_doi.lower():
                paper["doi"] = work_doi
                changes.append(f"doi {current_doi} -> {work_doi}")

        # --- venue for empty / placeholder entries ---
        venue_now = paper.get("venue") or ""
        if is_placeholder_venue(venue_now):
            primary = work.get("primary_location") or {}
            source = primary.get("source") if isinstance(primary, dict) else None
            source_name = source.get("display_name") if isinstance(source, dict) else None
            base = normalize_openalex_venue(source_name)
            year = work.get("publication_year")
            if base and venue_year_valid(year):
                composed = f"{base} {year}"
                set_venue_if_empty(paper, composed, base, changes, score_dirty_ids)

    if not dry_run:
        log(f"[openalex] matched {matched}/{len(entries)} papers")
    return matched


def fetch_arxiv_comments(entries: list[tuple[Path, dict]]) -> dict[str, tuple[str, str]]:
    ids = sorted({
        str(paper.get("arxiv_id"))
        for _, paper in entries
        if paper.get("arxiv_id") and ARXIV_ID_RE.match(str(paper.get("arxiv_id")))
    })
    comments: dict[str, tuple[str, str]] = {}
    ns = {
        "a": "http://www.w3.org/2005/Atom",
        "arxiv": "http://arxiv.org/schemas/atom",
    }
    for batch in batch_chunks(ids, ARXIV_BATCH):
        params = {"id_list": ",".join(batch), "max_results": str(len(batch))}
        url = "https://export.arxiv.org/api/query?" + urllib.parse.urlencode(params)
        xml_text = None
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=45) as resp:
                    xml_text = resp.read().decode("utf-8")
                break
            except Exception as exc:  # noqa: BLE001
                if attempt + 1 < 3:
                    time.sleep(3 + attempt * 3)
                else:
                    log(f"[arxiv] batch failed ({len(batch)} ids): {exc}")
        if xml_text:
            try:
                root = ET.fromstring(xml_text)
                for entry in root.findall("a:entry", ns):
                    raw_id = entry.findtext("a:id", "", ns)
                    m = re.search(r"(\d{4}\.\d{4,5})", raw_id)
                    if not m:
                        continue
                    aid = m.group(1)
                    comment = " ".join((entry.findtext("arxiv:comment", "", ns) or "").split())
                    journal = " ".join((entry.findtext("arxiv:journal_ref", "", ns) or "").split())
                    comments[aid] = (comment, journal)
            except ET.ParseError as exc:
                log(f"[arxiv] XML parse failed for batch: {exc}")
        time.sleep(ARXIV_DELAY)
    return comments


def refresh_arxiv(entries: list[tuple[Path, dict]], changes_by_id: dict[str, list[str]],
                  score_dirty_ids: set[int], verbose: bool) -> int:
    comments = fetch_arxiv_comments(entries)
    if not comments:
        return 0
    processed = 0
    for _, paper in entries:
        aid = str(paper.get("arxiv_id") or "")
        if aid not in comments:
            continue
        processed += 1
        comment, journal = comments[aid]
        combined = " | ".join(part for part in (comment, journal) if part)
        changes = changes_by_id.setdefault(paper["id"], [])
        start_idx = len(changes)

        # Venue fallback only for still empty/placeholder entries.
        if is_placeholder_venue(paper.get("venue") or ""):
            parsed = parse_arxiv_venue(comment) or parse_arxiv_venue(journal)
            if parsed:
                base, composed, _year = parsed
                set_venue_if_empty(paper, composed, base, changes, score_dirty_ids)

        # Presentation tags, only for entries that have a real venue.
        found_tags: list[str] = []
        if re.search(r"\boral\b", combined, re.I):
            found_tags.append("Oral")
        if re.search(r"\bspotlight\b", combined, re.I):
            found_tags.append("Spotlight")
        if re.search(r"\bhighlight\b", combined, re.I):
            found_tags.append("Highlight")
        if found_tags:
            refresh_tags_after_venue(paper, found_tags, changes, score_dirty_ids)

        if verbose and len(changes) > start_idx:
            log(f"[arxiv] {paper['id']}: {'; '.join(changes[start_idx:])}")
    return processed


def refresh_huggingface(entries: list[tuple[Path, dict]], changes_by_id: dict[str, list[str]],
                        dirty_components: dict[int, set[str]], verbose: bool) -> dict[str, int]:
    stats = {
        "papers": 0, "paper_missing": 0, "paper_errors": 0,
        "models": 0, "model_missing": 0, "model_errors": 0,
        "datasets": 0, "dataset_missing": 0, "dataset_errors": 0,
    }
    limiter = RateLimiter(HF_MIN_INTERVAL)
    token = (os.environ.get("HF_TOKEN")
             or os.environ.get("HUGGING_FACE_HUB_TOKEN") or "").strip()
    auth_headers = {"Authorization": f"Bearer {token}"} if token else None

    # --- daily_paper upvotes / creation ---
    paper_entries = [
        (path, paper) for path, paper in entries
        if paper.get("arxiv_id") and ARXIV_ID_RE.match(str(paper.get("arxiv_id")))
    ]

    def fetch_paper(item):
        path, paper = item
        aid = str(paper["arxiv_id"])
        url = "https://huggingface.co/api/papers/" + urllib.parse.quote(aid, safe="")
        data, status = fetch_hf_json(url, limiter, headers=auth_headers)
        return path, paper, data, status

    with concurrent.futures.ThreadPoolExecutor(max_workers=HF_WORKERS) as pool:
        results = list(pool.map(fetch_paper, paper_entries))

    for path, paper, data, status in results:
        if not isinstance(data, dict):
            if status in (404, 410):
                stats["paper_missing"] += 1
            else:
                stats["paper_errors"] += 1
            continue
        stats["papers"] += 1
        changes = changes_by_id.setdefault(paper["id"], [])
        upvotes = data.get("upvotes")
        if not is_int(upvotes) or upvotes < 0:
            continue
        resources = paper.get("resources")
        if not isinstance(resources, list):
            resources = []
        daily = next(
            (r for r in resources if isinstance(r, dict) and r.get("type") == "daily_paper"),
            None,
        )
        if daily is not None:
            old = daily.get("upvotes")
            if old != upvotes:
                daily["upvotes"] = upvotes
                changes.append(f"daily_paper.upvotes {old} -> {upvotes}")
                dirty_components.setdefault(id(paper), set()).add("huggingface_downloads")
        else:
            submitted = data.get("submittedOnDailyAt")
            if submitted or upvotes > 0:
                if not isinstance(paper.get("resources"), list):
                    resources = ensure_resources_key(paper)
                new_res = {
                    "type": "daily_paper",
                    "platform": "Hugging Face",
                    "url": f"https://huggingface.co/papers/{paper['arxiv_id']}",
                    "upvotes": upvotes,
                }
                resources.insert(0, new_res)
                changes.append(f"daily_paper added (upvotes {upvotes})")
                dirty_components.setdefault(id(paper), set()).add("huggingface_downloads")

    # --- model / dataset downloads and likes ---
    resource_jobs: dict[tuple[str, str], list[tuple[Path, dict, dict]]] = {}
    for path, paper in entries:
        for res in paper.get("resources") or []:
            if not isinstance(res, dict):
                continue
            rtype = res.get("type")
            if rtype not in ("model", "dataset"):
                continue
            if res.get("platform") != "Hugging Face":
                continue
            rid = res.get("id")
            if not isinstance(rid, str) or not rid:
                continue
            resource_jobs.setdefault((rtype, rid), []).append((path, paper, res))

    jobs = list(resource_jobs.items())

    def fetch_resource(job):
        (rtype, rid), targets = job
        kind = "models" if rtype == "model" else "datasets"
        url = f"https://huggingface.co/api/{kind}/" + urllib.parse.quote(rid, safe="/")
        data, status = fetch_hf_json(url, limiter, headers=auth_headers)
        return rtype, targets, data, status

    with concurrent.futures.ThreadPoolExecutor(max_workers=HF_WORKERS) as pool:
        resource_results = list(pool.map(fetch_resource, jobs))

    for rtype, targets, data, status in resource_results:
        if not isinstance(data, dict):
            # HF returns 401 for missing/private models and datasets.
            if status in (401, 403, 404, 410):
                key = "model_missing" if rtype == "model" else "dataset_missing"
            else:
                key = "model_errors" if rtype == "model" else "dataset_errors"
            stats[key] += 1
            continue
        stats["models" if rtype == "model" else "datasets"] += len(targets)
        downloads = data.get("downloads")
        likes = data.get("likes")
        for _path, paper, res in targets:
            changes = changes_by_id.setdefault(paper["id"], [])
            if is_int(downloads) and downloads >= 0:
                old_dl = res.get("downloads")
                if old_dl != downloads:
                    set_resource_field(res, "downloads", downloads)
                    changes.append(f"{rtype} {res.get('id')} downloads {old_dl} -> {downloads}")
                    dirty_components.setdefault(id(paper), set()).add("huggingface_downloads")
            if is_int(likes) and likes >= 0:
                old_likes = res.get("likes")
                if "likes" not in res:
                    set_resource_field(res, "likes", likes, before=("downloads",))
                    changes.append(f"{rtype} {res.get('id')} likes +{likes}")
                elif old_likes != likes:
                    set_resource_field(res, "likes", likes)
                    changes.append(f"{rtype} {res.get('id')} likes {old_likes} -> {likes}")

    if stats["paper_errors"] or stats["model_errors"] or stats["dataset_errors"]:
        log(f"[hf] some requests failed; kept existing values for them: {stats}")
    return stats


def refresh_github(entries: list[tuple[Path, dict]], changes_by_id: dict[str, list[str]],
                   dirty_components: dict[int, set[str]], verbose: bool) -> int:
    token = (os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    if not token:
        log("[github] GITHUB_TOKEN not set, skipping stars refresh")
        return 0

    repos: dict[tuple[str, str], list[tuple[Path, dict, dict]]] = {}
    for path, paper in entries:
        for res in paper.get("resources") or []:
            if not isinstance(res, dict) or res.get("type") != "code":
                continue
            if (res.get("platform") or "").lower() != "github":
                continue
            rid = res.get("id")
            if not isinstance(rid, str) or rid.count("/") != 1:
                continue
            owner, name = rid.split("/", 1)
            if not owner or not name:
                continue
            repos.setdefault((owner, name), []).append((path, paper, res))

    repo_items = list(repos.items())
    updated = 0
    for batch in batch_chunks(repo_items, GITHUB_BATCH):
        fields = []
        for idx, ((owner, name), _targets) in enumerate(batch):
            o = json.dumps(owner)
            n = json.dumps(name)
            fields.append(f"r{idx}: repository(owner: {o}, name: {n}) {{ stargazerCount }}")
        query = "query { " + " ".join(fields) + " }"
        body = json.dumps({"query": query}).encode("utf-8")
        data = None
        for attempt in range(3):
            try:
                req = urllib.request.Request(
                    "https://api.github.com/graphql",
                    data=body,
                    headers={
                        "Authorization": f"bearer {token}",
                        "Content-Type": "application/json",
                        "User-Agent": USER_AGENT,
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=40) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                break
            except urllib.error.HTTPError as exc:
                if exc.code == 401:
                    log("[github] token rejected, skipping stars refresh")
                    return updated
                if attempt < 2 and (exc.code == 429 or exc.code >= 500):
                    time.sleep(3 * (attempt + 1))
                    continue
                log(f"[github] batch HTTP {exc.code}, keeping existing stars")
                data = None
                break
            except Exception as exc:  # noqa: BLE001
                if attempt < 2:
                    time.sleep(3 * (attempt + 1))
                    continue
                log(f"[github] batch failed: {exc}, keeping existing stars")
                data = None
                break
        if not isinstance(data, dict):
            continue
        payload = data.get("data") if isinstance(data.get("data"), dict) else {}
        for idx, ((owner, name), targets) in enumerate(batch):
            repo_data = payload.get(f"r{idx}")
            if not isinstance(repo_data, dict):
                continue
            stars = repo_data.get("stargazerCount")
            if not is_int(stars) or stars < 0:
                continue
            for _path, paper, res in targets:
                changes = changes_by_id.setdefault(paper["id"], [])
                old_stars = res.get("stars")
                if old_stars != stars:
                    set_resource_field(res, "stars", stars)
                    if "stars" not in res:
                        res["stars"] = stars
                    changes.append(f"code {owner}/{name} stars {old_stars} -> {stars}")
                    dirty_components.setdefault(id(paper), set()).add("github_star")
                    updated += 1
    return updated


def apply_component_and_importance_updates(entries: list[tuple[Path, dict]],
                                           dirty_components: dict[int, set[str]],
                                           changes_by_id: dict[str, list[str]]) -> None:
    for _path, paper in entries:
        dirty = dirty_components.get(id(paper))
        if not dirty:
            # Venue/tag updates may already have touched cis_components.venue.
            continue
        comps = paper.get("cis_components")
        if not isinstance(comps, dict):
            continue
        changes = changes_by_id.setdefault(paper["id"], [])
        any_component_changed = False
        for name in sorted(dirty):
            if name == "citation":
                new_val = citation_component(int(paper.get("citation_count") or 0))
            elif name == "velocity":
                new_val = velocity_component(int(paper.get("recent_citations") or 0))
            elif name == "github_star":
                stars = [
                    int(r.get("stars") or 0)
                    for r in paper.get("resources") or []
                    if isinstance(r, dict) and r.get("type") == "code"
                ]
                new_val = github_star_component(max(stars) if stars else 0)
            elif name == "huggingface_downloads":
                resources = paper.get("resources") or []
                if not isinstance(resources, list):
                    resources = []
                new_val = huggingface_component(resources)
            else:
                continue
            old_val = comps.get(name)
            if old_val != new_val:
                comps[name] = new_val
                changes.append(f"component {name} {old_val} -> {new_val}")
                any_component_changed = True

        if any_component_changed and paper["id"] not in PINNED_IMPORTANCE_IDS:
            new_importance = recompute_importance(paper)
            old_importance = paper.get("importance_score")
            if old_importance != new_importance:
                paper["importance_score"] = new_importance
                changes.append(f"importance_score {old_importance} -> {new_importance}")

    # Venue score changes can happen even without metric dirty components.
    # apply_component_and_importance_updates is called after venue updates too;
    # detect venue component changes by comparing to importance in a second pass.
    # (Handled directly in finalize_importance_updates below.)


def finalize_importance_updates(entries: list[tuple[Path, dict]],
                                changes_by_id: dict[str, list[str]],
                                score_dirty_ids: set[int]) -> None:
    """Recompute importance when venue_score/venue component changed."""
    for _path, paper in entries:
        if id(paper) not in score_dirty_ids:
            continue
        pid = paper["id"]
        if pid in PINNED_IMPORTANCE_IDS:
            continue
        changes = changes_by_id.setdefault(pid, [])
        old_importance = paper.get("importance_score")
        new_importance = recompute_importance(paper)
        if old_importance != new_importance:
            paper["importance_score"] = new_importance
            changes.append(f"importance_score {old_importance} -> {new_importance}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true",
                        help="fetch and report changes without writing files")
    parser.add_argument("--verbose", action="store_true",
                        help="print detailed per-change diagnostics")
    args = parser.parse_args()

    topic_files = sorted(TOPICS_DIR.glob("*/*.json"))
    if not topic_files:
        log(f"No topic files found under {TOPICS_DIR}")
        return 1

    original_texts: dict[Path, str] = {}
    topic_data: dict[Path, list] = {}
    entries: list[tuple[Path, dict]] = []
    for path in topic_files:
        raw = path.read_text(encoding="utf-8")
        original_texts[path] = raw
        data = json.loads(raw)
        if not isinstance(data, list):
            log(f"Unexpected non-list JSON: {path}")
            return 1
        topic_data[path] = data
        for paper in data:
            if isinstance(paper, dict):
                entries.append((path, paper))

    changes_by_id: dict[str, list[str]] = {}
    dirty_components: dict[int, set[str]] = {}
    score_dirty_ids: set[int] = set()

    log(f"Loaded {len(entries)} papers from {len(topic_files)} topic files")

    # 1. OpenAlex citations, DOI and venue.
    t0 = time.time()
    matched = refresh_openalex(entries, changes_by_id, dirty_components, score_dirty_ids, args.dry_run)
    log(f"[openalex] done in {time.time() - t0:.1f}s, matched {matched}")

    # 2. arXiv comments fallback venue and presentation tags.
    t0 = time.time()
    processed = refresh_arxiv(entries, changes_by_id, score_dirty_ids, args.verbose)
    log(f"[arxiv] done in {time.time() - t0:.1f}s, processed {processed}")

    # 3. Hugging Face metrics.
    t0 = time.time()
    hf_stats = refresh_huggingface(entries, changes_by_id, dirty_components, args.verbose)
    log(f"[hf] done in {time.time() - t0:.1f}s, {hf_stats}")

    # 4. GitHub stars.
    t0 = time.time()
    gh_updated = refresh_github(entries, changes_by_id, dirty_components, args.verbose)
    log(f"[github] done in {time.time() - t0:.1f}s, updated stars {gh_updated}")

    # 5. Component scores and importance.
    apply_component_and_importance_updates(entries, dirty_components, changes_by_id)
    finalize_importance_updates(entries, changes_by_id, score_dirty_ids)

    # 6. Serialize and write changed files.
    changed_files: list[Path] = []
    for path in topic_files:
        new_text = json.dumps(topic_data[path], ensure_ascii=False, indent=2) + "\n"
        if new_text != original_texts[path]:
            changed_files.append(path)
            if not args.dry_run:
                path.write_text(new_text, encoding="utf-8")

    idx_text = INDEX_PATH.read_text(encoding="utf-8")
    idx_data = json.loads(idx_text)
    index_changed = False
    if changed_files:
        new_date = local_today().isoformat()
        if idx_data.get("updated_at") != new_date:
            idx_data["updated_at"] = new_date
            new_idx_text = json.dumps(idx_data, ensure_ascii=False, indent=2) + "\n"
            if new_idx_text != idx_text:
                index_changed = True
                if not args.dry_run:
                    INDEX_PATH.write_text(new_idx_text, encoding="utf-8")

    # Summary / verbose output.
    changed_papers = sorted(pid for pid, items in changes_by_id.items() if items)
    log(f"Changed papers: {len(changed_papers)}; changed topic files: {len(changed_files)}"
        f"{' (dry-run, nothing written)' if args.dry_run else ''}")
    if index_changed:
        log(f"index.json updated_at -> {local_today().isoformat()}")

    if args.verbose:
        for pid in changed_papers:
            log(f"  {pid}: {'; '.join(changes_by_id[pid])}")
    else:
        highlight_prefixes = ("venue ", "tags +", "doi ", "component ", "importance_score ")
        for pid in changed_papers:
            highlights = [c for c in changes_by_id[pid] if c.startswith(highlight_prefixes)]
            if highlights:
                log(f"  {pid}: {'; '.join(highlights)}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
