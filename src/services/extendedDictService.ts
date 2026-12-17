import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { pinyin as toPinyin } from 'pinyin-pro';

export interface ExtendedDictEntry {
  id: number;
  /** Phồn thể */
  t: string;
  /** Giản thể */
  s: string;
  /** Pinyin có dấu thanh */
  p: string;
  /** Pinyin chuẩn hóa để tìm kiếm (không dấu, không khoảng trắng, ü/u:/v -> u) */
  pk: string;
  /** Nghĩa tiếng Việt nối bằng '; ' */
  m: string;
}

export interface ExtendedDictMeta {
  key: 'cvdict';
  totalEntries: number;
  importedAt: number;
  source: string;
}

export interface CachedTranslation {
  key: string;
  text: string;
  provider: string;
  grammarNote?: string;
  updatedAt: number;
}

export interface DictImportProgress {
  stage: 'downloading' | 'parsing' | 'saving';
  loaded: number;
  total: number;
}

export interface SegmentedToken {
  text: string;
  isHan: boolean;
  pinyin: string;
  entry?: ExtendedDictEntry;
  altCount: number;
}

interface ExtDictDB extends DBSchema {
  entries: {
    key: number;
    value: ExtendedDictEntry;
    indexes: {
      by_simplified: string;
      by_traditional: string;
      by_pinyin: string;
    };
  };
  meta: {
    key: string;
    value: ExtendedDictMeta;
  };
  translationCache: {
    key: string;
    value: CachedTranslation;
  };
}

interface MeaningSearchRow {
  entry: ExtendedDictEntry;
  mLower: string;
  mNorm: string;
}

interface MeaningSearchCache {
  importedAt: number;
  totalEntries: number;
  rows: MeaningSearchRow[];
}

const DB_NAME = 'hanzi-master-ext-dict';
const DB_VERSION = 1;
const CEDICT_LINE_RE = /^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/\s*$/;
const HAN_CHAR_RE = /\p{Script=Han}/u;
const NON_ASCII_RE = /[^\x00-\x7f]/;
const PINYIN_TONE_RE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/;
const PINYIN_ALLOWED_RE = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü\s'-]+$/i;
const NUMBERED_PINYIN_RE = /^[a-züv]+[1-5](?:\s+[a-züv]+[1-5])*$/i;

const TONE_MARKS: Record<string, readonly [string, string, string, string]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

let dbPromise: Promise<IDBPDatabase<ExtDictDB>> | null = null;
let meaningCache: MeaningSearchCache | null = null;
let meaningCachePromise: Promise<MeaningSearchRow[]> | null = null;

function invalidateMeaningCache(): void {
  meaningCache = null;
  meaningCachePromise = null;
}

function getExtDB(): Promise<IDBPDatabase<ExtDictDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ExtDictDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('entries')) {
          const store = db.createObjectStore('entries', { keyPath: 'id' });
          store.createIndex('by_simplified', 's', { unique: false });
          store.createIndex('by_traditional', 't', { unique: false });
          store.createIndex('by_pinyin', 'pk', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('translationCache')) {
          db.createObjectStore('translationCache', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function normalizePinyinKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/u:/g, 'u')
    .replace(/[ǖǘǚǜü]/g, 'u')
    .replace(/v/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]+/g, '');
}

/** Chuẩn hóa tiếng Việt để tra không dấu (đ -> d, bỏ dấu thanh/mũ, gọn khoảng trắng) */
export function normalizeViText(input: string): string {
  const lower = input.toLowerCase();
  if (!NON_ASCII_RE.test(lower)) {
    return lower.replace(/\s+/g, ' ').trim();
  }
  return lower
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function markSingleSyllable(raw: string): string {
  const normalized = raw.replace(/u:/g, 'ü').replace(/U:/g, 'Ü');
  const match = /^([a-zA-ZüÜ]+)([1-5])$/.exec(normalized);
  if (!match) {
    return normalized;
  }

  const base = match[1] ?? '';
  const tone = Number(match[2] ?? '5');
  if (tone === 5) {
    return base;
  }

  const lower = base.toLowerCase();
  let markIdx = -1;

  if (lower.includes('a')) {
    markIdx = lower.indexOf('a');
  } else if (lower.includes('e')) {
    markIdx = lower.indexOf('e');
  } else if (lower.includes('ou')) {
    markIdx = lower.indexOf('o');
  } else {
    for (let i = lower.length - 1; i >= 0; i -= 1) {
      const ch = lower[i];
      if (ch && ch in TONE_MARKS) {
        markIdx = i;
        break;
      }
    }
  }

  if (markIdx === -1) {
    return base;
  }

  const originalChar = base[markIdx];
  const lowerChar = lower[markIdx];
  if (!originalChar || !lowerChar) {
    return base;
  }

  const markList = TONE_MARKS[lowerChar];
  if (!markList) {
    return base;
  }

  const replacement = markList[tone - 1];
  if (!replacement) {
    return base;
  }

  const finalChar =
    originalChar === originalChar.toUpperCase()
      ? replacement.toUpperCase()
      : replacement;

  return base.slice(0, markIdx) + finalChar + base.slice(markIdx + 1);
}

export function numberedPinyinToMarks(rawPinyin: string): string {
  return rawPinyin
    .trim()
    .split(/\s+/)
    .map(markSingleSyllable)
    .join(' ');
}

export function containsHanChar(text: string): boolean {
  return HAN_CHAR_RE.test(text);
}

export async function getExtendedDictMeta(): Promise<ExtendedDictMeta | null> {
  const db = await getExtDB();
  const meta = await db.get('meta', 'cvdict');
  return meta ?? null;
}

export async function clearExtendedDict(): Promise<void> {
  const db = await getExtDB();
  const tx = db.transaction(['entries', 'meta'], 'readwrite');
  await tx.objectStore('entries').clear();
  await tx.objectStore('meta').clear();
  await tx.done;
  invalidateMeaningCache();
}

export async function importCvdictIntoIndexedDb(
  onProgress?: (progress: DictImportProgress) => void,
): Promise<ExtendedDictMeta> {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const url = `${base}data/cvdict.txt`;

  onProgress?.({ stage: 'downloading', loaded: 0, total: 0 });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      `Không tìm thấy file public/data/cvdict.txt (HTTP ${res.status}). Hãy tải CVDICT.u8 từ GitHub ph0ngp/CVDICT và đổi tên thành public/data/cvdict.txt.`,
    );
  }

  const rawText = await res.text();
  const trimmedStart = rawText.trimStart().toLowerCase();
  if (trimmedStart.startsWith('<!doctype') || trimmedStart.startsWith('<html')) {
    throw new Error(
      'Chưa có file public/data/cvdict.txt (máy chủ trả về trang HTML mặc định). Hãy đặt đúng file cvdict.txt vào thư mục public/data/.',
    );
  }

  const lines = rawText.split(/\r?\n/);
  const entries: ExtendedDictEntry[] = [];
  onProgress?.({ stage: 'parsing', loaded: 0, total: lines.length });

  let id = 1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]?.trim();
    if (!line || line.startsWith('#')) continue;

    const match = CEDICT_LINE_RE.exec(line);
    if (!match) continue;

    const traditional = match[1] ?? '';
    const simplified = match[2] ?? '';
    const rawPinyin = match[3] ?? '';
    const rawMeanings = match[4] ?? '';

    const meaning = rawMeanings
      .split('/')
      .map((item) => item.trim())
      .filter(Boolean)
      .join('; ');

    entries.push({
      id,
      t: traditional,
      s: simplified,
      p: numberedPinyinToMarks(rawPinyin),
      pk: normalizePinyinKey(rawPinyin),
      m: meaning,
    });
    id += 1;

    if (i > 0 && i % 20000 === 0) {
      onProgress?.({ stage: 'parsing', loaded: i, total: lines.length });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (entries.length === 0) {
    throw new Error('File cvdict.txt không đúng định dạng CC-CEDICT/CVDICT.');
  }

  const db = await getExtDB();
  await db.clear('entries');

  const CHUNK_SIZE = 4000;
  for (let start = 0; start < entries.length; start += CHUNK_SIZE) {
    const tx = db.transaction('entries', 'readwrite');
    const end = Math.min(start + CHUNK_SIZE, entries.length);
    for (let i = start; i < end; i += 1) {
      const item = entries[i];
      if (item) {
        void tx.store.put(item);
      }
    }
    await tx.done;
    onProgress?.({ stage: 'saving', loaded: end, total: entries.length });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const meta: ExtendedDictMeta = {
    key: 'cvdict',
    totalEntries: entries.length,
    importedAt: Date.now(),
    source: 'ph0ngp/CVDICT (CC BY-SA 4.0)',
  };
  await db.put('meta', meta);
  invalidateMeaningCache();
  return meta;
}

async function getMeaningSearchRows(
  db: IDBPDatabase<ExtDictDB>,
): Promise<MeaningSearchRow[]> {
  const meta = await db.get('meta', 'cvdict');
  if (!meta || meta.totalEntries === 0) {
    invalidateMeaningCache();
    return [];
  }

  if (
    meaningCache &&
    meaningCache.importedAt === meta.importedAt &&
    meaningCache.totalEntries === meta.totalEntries
  ) {
    return meaningCache.rows;
  }

  if (!meaningCachePromise) {
    const snapshotImportedAt = meta.importedAt;
    const snapshotTotal = meta.totalEntries;
    meaningCachePromise = db
      .getAll('entries')
      .then((allEntries) => {
        const rows: MeaningSearchRow[] = [];
        for (let i = 0; i < allEntries.length; i += 1) {
          const entry = allEntries[i];
          if (!entry) continue;
          const mLower = entry.m.toLowerCase();
          const mNorm = NON_ASCII_RE.test(mLower)
            ? mLower
                .replace(/đ/g, 'd')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/\s+/g, ' ')
                .trim()
            : mLower.replace(/\s+/g, ' ').trim();
          rows.push({ entry, mLower, mNorm });
        }
        meaningCache = {
          importedAt: snapshotImportedAt,
          totalEntries: snapshotTotal,
          rows,
        };
        meaningCachePromise = null;
        return rows;
      })
      .catch((err) => {
        meaningCachePromise = null;
        throw err;
      });
  }

  return meaningCachePromise;
}

function upsertScored(
  bucket: Map<number, { entry: ExtendedDictEntry; score: number }>,
  entry: ExtendedDictEntry,
  score: number,
): void {
  if (score <= 0) return;
  const prev = bucket.get(entry.id);
  if (!prev || score > prev.score) {
    bucket.set(entry.id, { entry, score });
  }
}

function scoreMeaningMatch(
  mText: string,
  qText: string,
  wordRe: RegExp,
  sLen: number,
): number {
  if (!mText.includes(qText)) return 0;

  const rawGlosses = mText.split(';');
  let best = 0;
  const lengthPenalty = Math.min(mText.length, 200) * 0.25;
  const hanBonus =
    sLen === 1 ? 60 : sLen === 2 ? 30 : Math.max(0, 18 - sLen * 5);

  for (let i = 0; i < rawGlosses.length; i += 1) {
    const gloss = (rawGlosses[i] ?? '').trim();
    if (!gloss || !gloss.includes(qText)) continue;

    const posBonus = i === 0 ? 120 : i === 1 ? 60 : 0;
    let score = 0;

    if (gloss === qText) {
      // Khớp trọn vẹn 1 nghĩa (VD: "yêu")
      score = 1000 + posBonus + hanBonus - lengthPenalty;
    } else {
      const noParens = gloss
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const commaParts = noParens
        .split(/[,，]/)
        .map((p) => p.trim())
        .filter(Boolean);

      if (noParens === qText || commaParts.includes(qText)) {
        // Khớp trọn vẹn 1 ý sau khi tách dấu phẩy / bỏ chú thích trong ngoặc
        score = 930 + posBonus + hanBonus - lengthPenalty;
      } else if (
        wordRe.test(gloss) &&
        (gloss.startsWith(qText) || noParens.startsWith(qText))
      ) {
        // Nghĩa bắt đầu bằng từ khóa (VD: "yêu thích", "yêu cầu")
        score =
          700 +
          Math.min(posBonus, 80) +
          hanBonus -
          Math.min(gloss.length, 100) * 0.8 -
          sLen * 5;
      } else if (wordRe.test(gloss)) {
        // Từ khóa nằm trọn trong nghĩa (ưu tiên nghĩa ngắn hơn câu giải thích dài)
        score =
          500 +
          Math.min(posBonus, 40) +
          hanBonus -
          Math.min(gloss.length, 140) * 0.9 -
          sLen * 5;
      } else {
        // Khớp chuỗi con
        score = 150 - lengthPenalty - sLen * 4;
      }
    }

    if (score > best) best = score;
  }

  return best;
}

export async function searchExtendedDictionary(
  query: string,
  limit = 40,
): Promise<ExtendedDictEntry[]> {
  const q = query.trim();
  if (!q) return [];

  const db = await getExtDB();
  const scored = new Map<number, { entry: ExtendedDictEntry; score: number }>();

  // 1. Tra trực tiếp chữ Hán (Giản thể / Phồn thể)
  if (containsHanChar(q)) {
    const range = IDBKeyRange.bound(q, `${q}\uffff`);
    const [exactSimp, exactTrad] = await Promise.all([
      db.getAllFromIndex('entries', 'by_simplified', q),
      db.getAllFromIndex('entries', 'by_traditional', q),
    ]);
    for (const item of exactSimp) upsertScored(scored, item, 2000);
    for (const item of exactTrad) upsertScored(scored, item, 1950);

    if (scored.size < limit) {
      const [prefixSimp, prefixTrad] = await Promise.all([
        db.getAllFromIndex('entries', 'by_simplified', range, limit * 4),
        db.getAllFromIndex('entries', 'by_traditional', range, limit * 4),
      ]);
      for (const item of [...prefixSimp, ...prefixTrad]) {
        upsertScored(scored, item, 1200 - item.s.length * 10);
      }
    }

    return Array.from(scored.values())
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.entry.s.length - b.entry.s.length ||
          a.entry.id - b.entry.id,
      )
      .slice(0, limit)
      .map((item) => item.entry);
  }

  const qLower = q.toLowerCase().replace(/\s+/g, ' ').trim();
  const qNorm = normalizeViText(qLower);
  const hasNonAscii = NON_ASCII_RE.test(qLower);
  const isNumberedPinyin = NUMBERED_PINYIN_RE.test(qLower);
  const hasPinyinTone = PINYIN_TONE_RE.test(qLower);
  const hasViDiacritics = hasNonAscii && !PINYIN_ALLOWED_RE.test(qLower);
  const pinyinKey = normalizePinyinKey(qLower);

  // 2. Tra theo Pinyin (có ưu tiên đúng thanh điệu và chữ đơn)
  if (!hasViDiacritics && pinyinKey.length >= 1) {
    const toneTarget = isNumberedPinyin
      ? numberedPinyinToMarks(qLower)
          .toLowerCase()
          .replace(/u:/g, 'ü')
          .replace(/\s+/g, '')
      : hasPinyinTone
        ? qLower.replace(/u:/g, 'ü').replace(/v/g, 'ü').replace(/\s+/g, '')
        : '';

    const exactPinyin = await db.getAllFromIndex(
      'entries',
      'by_pinyin',
      pinyinKey,
      500,
    );

    for (const item of exactPinyin) {
      const hanBonus =
        item.s.length === 1
          ? 120
          : item.s.length === 2
            ? 60
            : Math.max(0, 30 - item.s.length * 6);
      const itemToneKey = item.p.toLowerCase().replace(/\s+/g, '');
      const baseScore =
        toneTarget && itemToneKey === toneTarget
          ? 1300
          : toneTarget
            ? 850
            : 1000;
      upsertScored(scored, item, baseScore + hanBonus);
    }

    if (scored.size < limit && pinyinKey.length >= 2) {
      const range = IDBKeyRange.bound(pinyinKey, `${pinyinKey}\uffff`);
      const prefixPinyin = await db.getAllFromIndex(
        'entries',
        'by_pinyin',
        range,
        300,
      );
      for (const item of prefixPinyin) {
        const hanBonus =
          item.s.length === 1
            ? 80
            : item.s.length === 2
              ? 40
              : Math.max(0, 20 - item.s.length * 5);
        upsertScored(scored, item, 620 + hanBonus - item.pk.length * 2);
      }
    }
  }

  // 3. Tra nghĩa tiếng Việt trên toàn bộ kho & xếp hạng (hỗ trợ cả không dấu)
  const shouldSearchMeaning =
    !isNumberedPinyin && (qLower.length >= 2 || hasViDiacritics);

  if (shouldSearchMeaning) {
    const rows = await getMeaningSearchRows(db);
    // Giữ nguyên dấu nếu người dùng gõ có dấu (VD: "yêu", "cá"); bỏ dấu nếu gõ không dấu (VD: "yeu", "di hoc")
    const useAccentExact = hasViDiacritics || hasPinyinTone;
    const target = useAccentExact ? qLower : qNorm;

    if (target.length > 0) {
      const wordRe = new RegExp(
        `(?<![\\p{L}\\p{N}])${escapeRegExp(target)}(?![\\p{L}\\p{N}])`,
        'u',
      );
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (!row) continue;
        const haystack = useAccentExact ? row.mLower : row.mNorm;
        const score = scoreMeaningMatch(
          haystack,
          target,
          wordRe,
          row.entry.s.length,
        );
        if (score > 0) {
          upsertScored(scored, row.entry, score);
        }
      }
    }
  }

  return Array.from(scored.values())
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.s.length - b.entry.s.length ||
        a.entry.m.length - b.entry.m.length ||
        a.entry.id - b.entry.id,
    )
    .slice(0, limit)
    .map((item) => item.entry);
}

function getFallbackPinyin(text: string): string {
  try {
    return toPinyin(text);
  } catch {
    return '';
  }
}

/**
 * Tách câu tiếng Trung thành từng cụm từ bằng thuật toán Maximum Matching
 * chạy trực tiếp trên IndexedDB (hỗ trợ cả Giản thể và Phồn thể).
 */
export async function segmentChineseSentence(
  sentence: string,
): Promise<SegmentedToken[]> {
  const tokens: SegmentedToken[] = [];
  if (!sentence.trim()) return tokens;

  const meta = await getExtendedDictMeta();
  const hasDict = Boolean(meta && meta.totalEntries > 0);
  const db = hasDict ? await getExtDB() : null;

  let i = 0;
  const maxWordLen = 6;

  while (i < sentence.length) {
    const ch = sentence[i] ?? '';
    if (!HAN_CHAR_RE.test(ch)) {
      let j = i + 1;
      while (j < sentence.length && !HAN_CHAR_RE.test(sentence[j] ?? '')) {
        j += 1;
      }
      tokens.push({
        text: sentence.slice(i, j),
        isHan: false,
        pinyin: '',
        altCount: 0,
      });
      i = j;
      continue;
    }

    let matched = false;
    if (db) {
      const tryMax = Math.min(maxWordLen, sentence.length - i);
      for (let len = tryMax; len >= 1; len -= 1) {
        const chunk = sentence.slice(i, i + len);
        let hits = await db.getAllFromIndex('entries', 'by_simplified', chunk);
        if (hits.length === 0) {
          hits = await db.getAllFromIndex('entries', 'by_traditional', chunk);
        }
        if (hits.length > 0) {
          const first = hits[0]!;
          tokens.push({
            text: chunk,
            isHan: true,
            pinyin: first.p,
            entry: first,
            altCount: Math.max(0, hits.length - 1),
          });
          i += len;
          matched = true;
          break;
        }
      }
    }

    if (!matched) {
      tokens.push({
        text: ch,
        isHan: true,
        pinyin: getFallbackPinyin(ch),
        altCount: 0,
      });
      i += 1;
    }
  }

  return tokens;
}

export async function getCachedTranslation(
  key: string,
): Promise<CachedTranslation | null> {
  const db = await getExtDB();
  const hit = await db.get('translationCache', key);
  return hit ?? null;
}

export async function saveCachedTranslation(
  record: CachedTranslation,
): Promise<void> {
  const db = await getExtDB();
  await db.put('translationCache', record);
}