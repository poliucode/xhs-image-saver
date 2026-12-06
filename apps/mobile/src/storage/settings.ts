import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NoteMetadata } from '@xhs-saver/shared';
import { DEFAULT_API_BASE_URL, DEFAULT_API_KEY } from '../config/api';

const SETTINGS_KEY = 'xhs_saver_settings_v1';
const HISTORY_KEY = 'xhs_saver_history_v1';
const SAVED_ASSETS_KEY = 'xhs_saver_saved_assets_v1';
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
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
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
  } catch {
    return defaults;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadHistory(): Promise<HistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as HistoryEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addHistoryEntry(note: NoteMetadata): Promise<HistoryEntry[]> {
  const current = await loadHistory();
  const filtered = current.filter((item) => item.noteId !== note.noteId);
  const next: HistoryEntry[] = [
    { noteId: note.noteId, savedAt: Date.now(), note },
    ...filtered,
  ].slice(0, MAX_HISTORY_ITEMS);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function clearHistory(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_KEY);
}

export async function loadSavedAssetIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_ASSETS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function markAssetsSaved(assetIds: string[]): Promise<string[]> {
  if (assetIds.length === 0) {
    return loadSavedAssetIds();
  }
  const existing = await loadSavedAssetIds();
  const merged = Array.from(new Set([...assetIds, ...existing])).slice(0, MAX_SAVED_IDS);
  await AsyncStorage.setItem(SAVED_ASSETS_KEY, JSON.stringify(merged));
  return merged;
}
