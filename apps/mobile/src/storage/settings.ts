import { File, Paths } from 'expo-file-system';
import type { NoteMetadata } from '@xhs-saver/shared';
import { DEFAULT_API_BASE_URL, DEFAULT_API_KEY } from '../config/api';

const SETTINGS_FILE = 'xhs_saver_settings_v1.json';
const HISTORY_FILE = 'xhs_saver_history_v1.json';
const SAVED_ASSETS_FILE = 'xhs_saver_saved_assets_v1.json';
const MAX_HISTORY_ITEMS = 15;
const MAX_SAVED_IDS = 300;

export interface AppSettings {
  apiBaseUrl: string;
  apiKey: string;
  autoDetectClipboard: boolean;
  saveLiveVideo: boolean;
}

export interface HistoryEntry {
  noteId: string;
  savedAt: number;
  note: NoteMetadata;
}

async function readJsonFile<T>(fileName: string, fallback: T): Promise<T> {
  try {
    const file = new File(Paths.document, fileName);
    if (!file.exists) {
      return fallback;
    }
    const content = await file.text();
    if (!content.trim()) {
      return fallback;
    }
    return JSON.parse(content) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonFile(fileName: string, data: unknown): Promise<void> {
  const file = new File(Paths.document, fileName);
  if (!file.exists) {
    file.create({ overwrite: true });
  }
  await file.write(JSON.stringify(data));
}

async function deleteJsonFile(fileName: string): Promise<void> {
  try {
    const file = new File(Paths.document, fileName);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup error
  }
}

export function getDefaultSettings(): AppSettings {
  return {
    apiBaseUrl: DEFAULT_API_BASE_URL,
    apiKey: DEFAULT_API_KEY,
    autoDetectClipboard: true,
    saveLiveVideo: true,
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const defaults = getDefaultSettings();
  const parsed = await readJsonFile<Partial<AppSettings>>(SETTINGS_FILE, {});
  return {
    apiBaseUrl: parsed.apiBaseUrl?.trim() || defaults.apiBaseUrl,
    apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : defaults.apiKey,
    autoDetectClipboard:
      typeof parsed.autoDetectClipboard === 'boolean'
        ? parsed.autoDetectClipboard
        : defaults.autoDetectClipboard,
    saveLiveVideo:
      typeof parsed.saveLiveVideo === 'boolean' ? parsed.saveLiveVideo : defaults.saveLiveVideo,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await writeJsonFile(SETTINGS_FILE, settings);
}

export async function loadHistory(): Promise<HistoryEntry[]> {
  const parsed = await readJsonFile<HistoryEntry[]>(HISTORY_FILE, []);
  return Array.isArray(parsed) ? parsed : [];
}

export async function addHistoryEntry(note: NoteMetadata): Promise<HistoryEntry[]> {
  const current = await loadHistory();
  const filtered = current.filter((item) => item.noteId !== note.noteId);
  const next: HistoryEntry[] = [
    { noteId: note.noteId, savedAt: Date.now(), note },
    ...filtered,
  ].slice(0, MAX_HISTORY_ITEMS);
  await writeJsonFile(HISTORY_FILE, next);
  return next;
}

export async function clearHistory(): Promise<void> {
  await deleteJsonFile(HISTORY_FILE);
}

export async function loadSavedAssetIds(): Promise<string[]> {
  const parsed = await readJsonFile<string[]>(SAVED_ASSETS_FILE, []);
  return Array.isArray(parsed) ? parsed : [];
}

export async function markAssetsSaved(assetIds: string[]): Promise<string[]> {
  if (assetIds.length === 0) {
    return loadSavedAssetIds();
  }
  const existing = await loadSavedAssetIds();
  const merged = Array.from(new Set([...assetIds, ...existing])).slice(0, MAX_SAVED_IDS);
  await writeJsonFile(SAVED_ASSETS_FILE, merged);
  return merged;
}
