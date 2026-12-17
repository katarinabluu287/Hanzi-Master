import { formatHskLabel, getHskStageByLevel } from '../constants/hsk3';
import type {
  AutoFillResult,
  NormalizedDictionaryEntry,
} from '../types/dictionary';
import {
  convertToTraditional,
  generatePinyin,
  getPinyinOptions,
  hasChineseChars,
  normalizePinyinSearch,
} from './chineseTextService';
import {
  getExtendedDictMeta,
  searchExtendedDictionary,
} from './extendedDictService';

export interface LoadedDictionary {
  datasetName: string;
  entries: NormalizedDictionaryEntry[];
}

let cachedTotalEntries: number | null = null;

/**
 * Giữ lại chữ ký hàm để tương thích với WordFormModal và các màn hình khác;
 * không còn nạp file JSON mẫu 42 từ mà chỉ kiểm tra trạng thái kho CVDICT offline.
 */
export async function loadDictionary(
  forceReload = false,
): Promise<LoadedDictionary> {
  if (forceReload || cachedTotalEntries === null) {
    try {
      const meta = await getExtendedDictMeta();
      cachedTotalEntries = meta?.totalEntries ?? 0;
    } catch {
      cachedTotalEntries = 0;
    }
  }

  return {
    datasetName:
      cachedTotalEntries > 0
        ? `CVDICT Offline (${cachedTotalEntries.toLocaleString('vi-VN')} từ)`
        : 'CVDICT Offline',
    entries: [],
  };
}

export function formatDictionaryHskLabel(
  entry: Pick<NormalizedDictionaryEntry, 'hskLevel' | 'isAdvancedShared'>,
): string {
  if (entry.isAdvancedShared && entry.hskLevel >= 7 && entry.hskLevel <= 9) {
    return 'HSK 7–9';
  }
  return formatHskLabel(entry.hskLevel);
}

export async function lookupWordInDictionary(
  query: string,
): Promise<NormalizedDictionaryEntry | null> {
  const trimmed = query.trim();
  if (!trimmed || !hasChineseChars(trimmed)) return null;

  try {
    const hits = await searchExtendedDictionary(trimmed, 20);
    const exact =
      hits.find((item) => item.s === trimmed || item.t === trimmed) ?? null;
    if (!exact) return null;

    const pinyin =
      exact.p || (hasChineseChars(exact.s) ? generatePinyin(exact.s) : '');
    const traditional =
      exact.t ||
      (hasChineseChars(exact.s)
        ? await convertToTraditional(exact.s)
        : exact.s);

    return {
      id: `cvdict-${exact.id}`,
      simplified: exact.s,
      traditional,
      pinyin,
      meaning: exact.m,
      wordType: 'Khác',
      hskLevel: 0,
      topic: 'Chung',
      examples: [],
      isAdvancedShared: false,
    };
  } catch {
    return null;
  }
}

export function filterDictionaryEntries(
  entries: NormalizedDictionaryEntry[],
  searchTerm: string,
  hskFilter: string,
): NormalizedDictionaryEntry[] {
  const rawQuery = searchTerm.trim().toLowerCase();
  const pinyinQuery = normalizePinyinSearch(searchTerm);

  return entries.filter((entry) => {
    if (hskFilter !== 'all') {
      if (hskFilter.startsWith('stage:')) {
        const stageId = hskFilter.replace('stage:', '');
        if (getHskStageByLevel(entry.hskLevel) !== stageId) {
          return false;
        }
      } else if (entry.hskLevel !== Number(hskFilter)) {
        return false;
      }
    }

    if (!rawQuery) return true;

    const entryPinyinNorm = normalizePinyinSearch(
      entry.pinyin || generatePinyin(entry.simplified),
    );

    return (
      entry.simplified.toLowerCase().includes(rawQuery) ||
      entry.traditional.toLowerCase().includes(rawQuery) ||
      entry.pinyin.toLowerCase().includes(rawQuery) ||
      (pinyinQuery.length > 0 && entryPinyinNorm.includes(pinyinQuery)) ||
      entry.meaning.toLowerCase().includes(rawQuery) ||
      entry.topic.toLowerCase().includes(rawQuery)
    );
  });
}

/**
 * Tự động điền thông tin từ chữ Hán:
 * 1. Tra kho CVDICT offline trong IndexedDB
 * 2. Bù Pinyin (pinyin-pro) + chữ Phồn thể (opencc-js) hoàn toàn offline
 * 3. Đặt HSK mặc định là 0 (Ngoài HSK) vì CVDICT không gắn cấp HSK
 */
export async function autoFillFromChinese(
  input: string,
): Promise<AutoFillResult> {
  const simplified = input.trim();
  const pinyinOptions = getPinyinOptions(simplified);

  const matched = await lookupWordInDictionary(simplified);

  const autoPinyin = hasChineseChars(simplified)
    ? generatePinyin(simplified)
    : '';
  const autoTraditional = hasChineseChars(simplified)
    ? await convertToTraditional(simplified)
    : simplified;

  if (matched) {
    return {
      simplified: matched.simplified,
      traditional: matched.traditional || autoTraditional || matched.simplified,
      pinyin: matched.pinyin || autoPinyin,
      pinyinOptions,
      foundInDictionary: true,
      hskLevel: matched.hskLevel,
      isAdvancedShared: matched.isAdvancedShared,
      meaning: matched.meaning,
      wordType: matched.wordType,
      topic: matched.topic,
      examples: matched.examples,
      sourceLabel: 'Tìm thấy trong CVDICT offline',
    };
  }

  return {
    simplified,
    traditional: autoTraditional || simplified,
    pinyin: autoPinyin,
    pinyinOptions,
    foundInDictionary: false,
    hskLevel: 0,
    isAdvancedShared: false,
    sourceLabel:
      'Chưa có trong CVDICT — đã tự sinh Pinyin & Phồn thể offline.',
  };
}

export function getGoogleTranslateUrl(text: string): string {
  const encoded = encodeURIComponent(text.trim());
  return `https://translate.google.com/?sl=zh-CN&tl=vi&text=${encoded}&op=translate`;
}