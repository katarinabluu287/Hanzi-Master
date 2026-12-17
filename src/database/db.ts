import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  AppSettingsRecord,
  Deck,
  HskLevel,
  ReviewLog,
  VocabularyWord,
  WordStatus,
} from '../types/vocabulary';

export interface HanziMasterDB extends DBSchema {
  vocabulary: {
    key: string;
    value: VocabularyWord;
    indexes: {
      'by-simplified': string;
      'by-status': WordStatus;
      'by-hsk': HskLevel;
      'by-nextReview': number;
    };
  };
  decks: {
    key: string;
    value: Deck;
    indexes: {
      'by-name': string;
    };
  };
  reviewLogs: {
    key: string;
    value: ReviewLog;
    indexes: {
      'by-reviewedAt': number;
      'by-wordId': string;
    };
  };
  settings: {
    key: string;
    value: AppSettingsRecord;
  };
}

const DB_NAME = 'hanzi-master-db';
const DB_VERSION = 1;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  soundEnabled: true,
  showPinyin: true,
  wordsPerSession: 15,
  gameDurationSec: 60,
};

let dbPromise: Promise<IDBPDatabase<HanziMasterDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<HanziMasterDB>> {
  if (!dbPromise) {
    dbPromise = openDB<HanziMasterDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('vocabulary')) {
          const vocabStore = db.createObjectStore('vocabulary', {
            keyPath: 'id',
          });
          vocabStore.createIndex('by-simplified', 'simplified', {
            unique: true,
          });
          vocabStore.createIndex('by-status', 'status');
          vocabStore.createIndex('by-hsk', 'hskLevel');
          vocabStore.createIndex('by-nextReview', 'nextReview');
        }

        if (!db.objectStoreNames.contains('decks')) {
          const deckStore = db.createObjectStore('decks', { keyPath: 'id' });
          deckStore.createIndex('by-name', 'name');
        }

        if (!db.objectStoreNames.contains('reviewLogs')) {
          const logStore = db.createObjectStore('reviewLogs', {
            keyPath: 'id',
          });
          logStore.createIndex('by-reviewedAt', 'reviewedAt');
          logStore.createIndex('by-wordId', 'wordId');
        }

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}