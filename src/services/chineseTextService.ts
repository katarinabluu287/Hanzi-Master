import { pinyin } from 'pinyin-pro';

const HANZI_REGEX = /[\u4e00-\u9fff]/;

let converterPromise: Promise<(text: string) => string> | null = null;

export function hasChineseChars(text: string): boolean {
  return HANZI_REGEX.test(text);
}

/**
 * Sinh Pinyin có dấu thanh điệu hoàn toàn offline bằng pinyin-pro.
 */
export function generatePinyin(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || !hasChineseChars(trimmed)) {
    return '';
  }

  try {
    return pinyin(trimmed, {
      toneType: 'symbol',
      nonZh: 'consecutive',
    }).trim();
  } catch {
    return '';
  }
}

/**
 * Gợi ý các cách đọc khác nhau nếu nhập đúng 1 chữ Hán đa âm (VD: 行, 长, 得).
 */
export function getPinyinOptions(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed || !hasChineseChars(trimmed)) {
    return [];
  }

  const chars = Array.from(trimmed);
  if (chars.length !== 1) {
    const standard = generatePinyin(trimmed);
    return standard ? [standard] : [];
  }

  try {
    const rawMultiple = pinyin(trimmed, {
      toneType: 'symbol',
      multiple: true,
    });
    const list = rawMultiple
      .split(/\s+/)
      .map((item) => item.trim())
      .filter(Boolean);
    return Array.from(new Set(list));
  } catch {
    const standard = generatePinyin(trimmed);
    return standard ? [standard] : [];
  }
}

/**
 * Tải lười opencc-js (tránh làm nặng lúc mới mở Dashboard) và cache converter.
 */
async function getOpenCcConverter(): Promise<(text: string) => string> {
  if (!converterPromise) {
    converterPromise = import('opencc-js')
      .then((mod) => {
        const converterFn = mod.Converter ?? mod.default?.Converter;
        if (typeof converterFn !== 'function') {
          return (text: string) => text;
        }
        const converter = converterFn({ from: 'cn', to: 't' });
        return (text: string) => converter(text);
      })
      .catch(() => (text: string) => text);
  }
  return converterPromise;
}

/**
 * Chuyển chữ Hán giản thể sang phồn thể hoàn toàn offline bằng opencc-js.
 */
export async function convertToTraditional(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || !hasChineseChars(trimmed)) {
    return trimmed;
  }

  const converter = await getOpenCcConverter();
  return converter(trimmed);
}

/**
 * Chuẩn hóa chuỗi Pinyin để hỗ trợ tìm kiếm không dấu (VD: "xuexi" khớp "xuéxí", "lvyou" khớp "lǚyóu").
 */
export function normalizePinyinSearch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/g, 'u')
    .replace(/v/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}