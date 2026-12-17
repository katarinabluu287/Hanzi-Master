import type { ExampleSentence, HskLevel } from './vocabulary';

export interface RawDictionaryEntry {
  id?: string;
  simplified: string;
  traditional?: string;
  pinyin?: string;
  meaning: string;
  wordType?: string;
  hskLevel?: HskLevel | number | string;
  topic?: string;
  examples?: ExampleSentence[];
  isAdvancedShared?: boolean;
}

export interface NormalizedDictionaryEntry {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  meaning: string;
  wordType: string;
  hskLevel: HskLevel;
  topic: string;
  examples: ExampleSentence[];
  isAdvancedShared: boolean;
}

export interface AutoFillResult {
  simplified: string;
  traditional: string;
  pinyin: string;
  pinyinOptions: string[];
  foundInDictionary: boolean;
  hskLevel: HskLevel;
  isAdvancedShared: boolean;
  meaning?: string;
  wordType?: string;
  topic?: string;
  examples?: ExampleSentence[];
  sourceLabel: string;
}