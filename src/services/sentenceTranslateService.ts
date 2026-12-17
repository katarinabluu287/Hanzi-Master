import {
  getCachedTranslation,
  saveCachedTranslation,
} from './extendedDictService';

export type TranslateDirection = 'zh-vi' | 'vi-zh';

export interface TranslateConfig {
  /** Email tùy chọn giúp tăng quota miễn phí của MyMemory (5k -> 50k ký tự/ngày) */
  myMemoryEmail: string;
}

export interface TranslationResult {
  translatedText: string;
  provider: string;
  fromCache: boolean;
}

interface BrowserTranslatorInstance {
  translate: (text: string) => Promise<string>;
}

interface BrowserTranslatorCtor {
  availability: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<string>;
  create: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<BrowserTranslatorInstance>;
}

const CONFIG_STORAGE_KEY = 'hanzi-master-translate-config';
const MAX_MYMEMORY_BYTES = 420;
const encoder = new TextEncoder();

export function getTranslateConfig(): TranslateConfig {
  if (typeof window === 'undefined') {
    return { myMemoryEmail: '' };
  }
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      return { myMemoryEmail: '' };
    }
    const parsed = JSON.parse(raw) as Partial<TranslateConfig>;
    return {
      myMemoryEmail:
        typeof parsed.myMemoryEmail === 'string' ? parsed.myMemoryEmail : '',
    };
  } catch {
    return { myMemoryEmail: '' };
  }
}

export function saveTranslateConfig(config: TranslateConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CONFIG_STORAGE_KEY,
      JSON.stringify({ myMemoryEmail: config.myMemoryEmail }),
    );
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function getBrowserTranslatorCtor(): BrowserTranslatorCtor | null {
  if (typeof self === 'undefined') return null;
  const candidate = (self as unknown as { Translator?: BrowserTranslatorCtor })
    .Translator;
  if (
    candidate &&
    typeof candidate.availability === 'function' &&
    typeof candidate.create === 'function'
  ) {
    return candidate;
  }
  return null;
}

function getByteLength(text: string): number {
  return encoder.encode(text).length;
}

/** Tách đoạn văn thành các mẩu nhỏ <= 420 bytes UTF-8 (tránh giới hạn của MyMemory) */
function splitTextByBytes(text: string, maxBytes: number): string[] {
  const sentences = text
    .split(/(?<=[。！？.!?\n;；])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  for (const part of sentences) {
    if (getByteLength(part) > maxBytes) {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      // Cắt theo từng ký tự nếu 1 câu quá dài
      let piece = '';
      for (const ch of part) {
        if (getByteLength(piece + ch) > maxBytes) {
          if (piece) chunks.push(piece);
          piece = ch;
        } else {
          piece += ch;
        }
      }
      if (piece) chunks.push(piece);
      continue;
    }

    const combined = buffer ? `${buffer} ${part}` : part;
    if (getByteLength(combined) <= maxBytes) {
      buffer = combined;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = part;
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

async function tryChromeTranslator(
  text: string,
  direction: TranslateDirection,
): Promise<string | null> {
  const ctor = getBrowserTranslatorCtor();
  if (!ctor) return null;

  const sourceLanguage = direction === 'zh-vi' ? 'zh' : 'vi';
  const targetLanguage = direction === 'zh-vi' ? 'vi' : 'zh';

  try {
    const status = await ctor.availability({ sourceLanguage, targetLanguage });
    if (status === 'unavailable') return null;

    const translator = await ctor.create({ sourceLanguage, targetLanguage });
    const output = await translator.translate(text);
    return output.trim() || null;
  } catch {
    return null;
  }
}

async function translateWithMyMemory(
  text: string,
  direction: TranslateDirection,
  email: string,
): Promise<string> {
  const langpair = direction === 'zh-vi' ? 'zh-CN|vi' : 'vi|zh-CN';
  const chunks = splitTextByBytes(text, MAX_MYMEMORY_BYTES);
  const translatedParts: string[] = [];

  for (const chunk of chunks) {
    const params = new URLSearchParams({ q: chunk, langpair });
    if (email.trim()) {
      params.set('de', email.trim());
    }

    const res = await fetch(
      `https://api.mymemory.translated.net/get?${params.toString()}`,
    );
    if (!res.ok) {
      throw new Error(`MyMemory trả lỗi HTTP ${res.status}.`);
    }

    const data = (await res.json()) as {
      responseStatus?: number;
      responseDetails?: string;
      responseData?: { translatedText?: string };
    };

    if (data.responseStatus && data.responseStatus !== 200) {
      throw new Error(
        data.responseDetails || 'Đã chạm hạn mức MyMemory hôm nay.',
      );
    }

    const piece = data.responseData?.translatedText?.trim() ?? '';
    if (!piece) {
      throw new Error('MyMemory không trả về nội dung dịch.');
    }
    translatedParts.push(piece);
  }

  return translatedParts.join(' ');
}

export async function translateSentence(
  inputText: string,
  direction: TranslateDirection,
  options?: { bypassCache?: boolean },
): Promise<TranslationResult> {
  const cleanText = inputText.trim();
  if (!cleanText) {
    throw new Error('Vui lòng nhập câu cần dịch.');
  }

  const config = getTranslateConfig();
  const cacheKey = `std:${direction}:${cleanText}`;

  if (!options?.bypassCache) {
    const cached = await getCachedTranslation(cacheKey);
    if (cached) {
      return {
        translatedText: cached.text,
        provider: cached.provider,
        fromCache: true,
      };
    }
  }

  // Tầng 1: Trình duyệt hỗ trợ model dịch cục bộ (0 quota)
  const localOutput = await tryChromeTranslator(cleanText, direction);
  if (localOutput) {
    await saveCachedTranslation({
      key: cacheKey,
      text: localOutput,
      provider: 'Chrome Translator (Offline)',
      updatedAt: Date.now(),
    });
    return {
      translatedText: localOutput,
      provider: 'Chrome Translator (Offline)',
      fromCache: false,
    };
  }

  // Tầng 2: MyMemory REST API (không cần key)
  const remoteOutput = await translateWithMyMemory(
    cleanText,
    direction,
    config.myMemoryEmail,
  );
  await saveCachedTranslation({
    key: cacheKey,
    text: remoteOutput,
    provider: 'MyMemory API',
    updatedAt: Date.now(),
  });
  return {
    translatedText: remoteOutput,
    provider: 'MyMemory API',
    fromCache: false,
  };
}