import type { NoteMetadata } from '@xhs-saver/shared';

interface CacheEntry {
  value: NoteMetadata;
  expiresAt: number;
}

export class NoteCache {
  private readonly store = new Map<string, CacheEntry>();

  constructor(
    private readonly ttlSeconds: number,
    private readonly maxEntries: number = 200
  ) {}

  get(key: string): NoteMetadata | null {
    if (this.ttlSeconds <= 0) {
      return null;
    }

    const entry = this.store.get(key);
    if (!entry) {
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }

    // Refresh insertion order for LRU eviction.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: NoteMetadata): void {
    if (this.ttlSeconds <= 0) {
      return;
    }

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlSeconds * 1000,
    });
  }

  clear(): void {
    this.store.clear();
  }
}
