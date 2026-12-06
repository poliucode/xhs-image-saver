import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import type { MediaAsset } from '@xhs-saver/shared';
import { buildProxyDownloadUrl } from './parseApi';

const ALBUM_NAME = 'XHSImageSaver';
const MAX_CONCURRENCY = 3;

export interface SaveConfig {
  baseUrl: string;
  apiKey: string;
  saveLiveVideo: boolean;
}

export interface BatchSaveResult {
  succeededIds: string[];
  failed: Array<{ asset: MediaAsset; error: string }>;
}

export async function ensureGalleryPermission(): Promise<boolean> {
  const existing = await MediaLibrary.getPermissionsAsync(true);
  if (existing.granted) {
    return true;
  }
  const requested = await MediaLibrary.requestPermissionsAsync(true);
  return requested.granted;
}

async function saveLocalFileToAlbum(localUri: string): Promise<void> {
  try {
    const mediaAsset = await MediaLibrary.createAssetAsync(localUri);
    const album = await MediaLibrary.getAlbumAsync(ALBUM_NAME);
    if (album) {
      await MediaLibrary.addAssetsToAlbumAsync([mediaAsset], album, false);
    } else {
      await MediaLibrary.createAlbumAsync(ALBUM_NAME, mediaAsset, false);
    }
  } catch {
    await MediaLibrary.saveToLibraryAsync(localUri);
  }
}

async function downloadAndSaveFile(
  primaryUrl: string,
  fallbackUrl: string | null,
  tempFileName: string,
  fallbackHeaders?: Record<string, string>
): Promise<void> {
  const safeName = tempFileName.replace(/[^A-Za-z0-9._-]/g, '_');
  const destFile = new File(Paths.cache, `${Date.now()}_${safeName}`);

  let downloaded: File | null = null;
  try {
    if (destFile.exists) {
      destFile.delete();
    }

    try {
      downloaded = await File.downloadFileAsync(primaryUrl, destFile, { idempotent: true });
    } catch (proxyError) {
      if (!fallbackUrl) {
        throw proxyError;
      }
      if (destFile.exists) {
        destFile.delete();
      }
      downloaded = await File.downloadFileAsync(fallbackUrl, destFile, {
        idempotent: true,
        headers: fallbackHeaders,
      });
    }

    await saveLocalFileToAlbum(downloaded.uri);
  } finally {
    if (downloaded?.exists) {
      try {
        downloaded.delete();
      } catch {
        // Ignore temp file cleanup failure
      }
    } else if (destFile.exists) {
      try {
        destFile.delete();
      } catch {
        // Ignore temp file cleanup failure
      }
    }
  }
}

export async function saveSingleAssetToGallery(
  asset: MediaAsset,
  config: SaveConfig
): Promise<void> {
  const proxyUrl = buildProxyDownloadUrl(
    config.baseUrl,
    asset.originalUrl,
    asset.fileName,
    config.apiKey
  );

  await downloadAndSaveFile(proxyUrl, asset.originalUrl, asset.fileName, {
    Referer: 'https://www.xiaohongshu.com/',
  });

  if (config.saveLiveVideo && asset.liveVideoUrl) {
    const videoFileName = asset.fileName.replace(/\.[a-z0-9]+$/i, '.mp4');
    const proxyVideoUrl = buildProxyDownloadUrl(
      config.baseUrl,
      asset.liveVideoUrl,
      videoFileName,
      config.apiKey
    );
    await downloadAndSaveFile(proxyVideoUrl, asset.liveVideoUrl, videoFileName, {
      Referer: 'https://www.xiaohongshu.com/',
    });
  }
}

export async function saveAssetsBatch(
  assets: MediaAsset[],
  config: SaveConfig,
  onProgress?: (completed: number, total: number) => void
): Promise<BatchSaveResult> {
  const succeededIds: string[] = [];
  const failed: Array<{ asset: MediaAsset; error: string }> = [];
  let cursor = 0;
  let completed = 0;

  async function worker(): Promise<void> {
    while (cursor < assets.length) {
      const idx = cursor;
      cursor += 1;
      const asset = assets[idx];
      if (!asset) {
        continue;
      }

      try {
        await saveSingleAssetToGallery(asset, config);
        succeededIds.push(asset.id);
      } catch (err) {
        const message = err instanceof Error ? err.message : '保存失败';
        failed.push({ asset, error: message });
      } finally {
        completed += 1;
        onProgress?.(completed, assets.length);
      }
    }
  }

  const workerCount = Math.min(MAX_CONCURRENCY, Math.max(1, assets.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { succeededIds, failed };
}
