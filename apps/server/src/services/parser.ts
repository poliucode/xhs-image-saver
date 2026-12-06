import {
  type ApiErrorCode,
  type MediaAsset,
  type NoteMetadata,
  extractNoteIdFromUrl,
  isAllowedXhsUrl,
} from '@xhs-saver/shared';

export class ParserError extends Error {
  readonly code: ApiErrorCode;
  readonly statusCode: number;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    message: string,
    options: { statusCode?: number; retryable?: boolean; details?: Record<string, unknown> } = {}
  ) {
    super(message);
    this.name = 'ParserError';
    this.code = code;
    this.statusCode = options.statusCode ?? 422;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}

export interface ParseOptions {
  includeLivePhoto?: boolean;
}

export interface ParserStrategy {
  readonly name: string;
  parse(url: string, options?: ParseOptions): Promise<NoteMetadata>;
}

export interface RawXhsImageInfo {
  fileId?: string;
  traceId?: string;
  urlDefault?: string;
  urlPre?: string;
  width?: number;
  height?: number;
  livePhoto?: boolean;
  infoList?: Array<{
    imageScene?: string;
    url?: string;
  }>;
  stream?: {
    h264?: Array<{ masterUrl?: string }>;
    h265?: Array<{ masterUrl?: string }>;
  };
}

interface RawInitialState {
  note?: {
    noteDetailMap?: Record<
      string,
      {
        note?: {
          noteId?: string;
          title?: string;
          desc?: string;
          time?: number;
          user?: {
            userId?: string;
            nickname?: string;
            avatar?: string;
          };
          imageList?: RawXhsImageInfo[];
        };
      }
    >;
  };
}

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

/**
 * Safely extract and parse `window.__INITIAL_STATE__` from Xiaohongshu note HTML.
 * Xiaohongshu embeds JS `undefined` literals in the serialized state object, which must be
 * converted to JSON `null` before parsing.
 */
export function extractInitialStateJson<T = RawInitialState>(html: string): T | null {
  const marker = 'window.__INITIAL_STATE__=';
  const startIndex = html.indexOf(marker);
  if (startIndex === -1) {
    return null;
  }

  const jsonStart = html.indexOf('{', startIndex + marker.length);
  if (jsonStart === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let jsonEnd = -1;

  for (let i = jsonStart; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        jsonEnd = i + 1;
        break;
      }
    }
  }

  if (jsonEnd === -1) {
    return null;
  }

  const rawJsObject = html.slice(jsonStart, jsonEnd);
  const sanitizedJson = rawJsObject.replace(/:\s*undefined\b/g, ': null');
  return JSON.parse(sanitizedJson) as T;
}

/**
 * Normalize Xiaohongshu image CDN URLs to prefer watermark-free high-resolution variants.
 */
export function buildWatermarkFreeImageUrl(info: RawXhsImageInfo): {
  originalUrl: string;
  previewUrl: string;
} | null {
  const dftSceneUrl = info.infoList?.find((item) => item.imageScene === 'WB_DFT')?.url;
  const candidate = dftSceneUrl || info.urlDefault || info.urlPre || '';
  const normalizedCandidate = candidate.replace(/^http:\/\//i, 'https://');

  if (info.traceId) {
    const cleanTraceId = info.traceId.replace(/^\/+/, '');
    const originalUrl = `https://ci.xiaohongshu.com/${cleanTraceId}?imageView2/2/w/0/format/jpg`;
    return {
      originalUrl,
      previewUrl: normalizedCandidate || originalUrl,
    };
  }

  if (!normalizedCandidate) {
    return null;
  }

  // Strip trailing watermark/imageView processing suffixes when present on sns-webpic URLs.
  const stripped = normalizedCandidate.replace(/!.*$/, '');
  return {
    originalUrl: stripped,
    previewUrl: normalizedCandidate,
  };
}

export class HttpHtmlParserStrategy implements ParserStrategy {
  readonly name = 'http-html-initial-state';

  constructor(
    private readonly config: {
      timeoutMs: number;
      cookie?: string;
      fetchImpl?: typeof fetch;
    }
  ) {}

  private get fetchFn(): typeof fetch {
    return this.config.fetchImpl ?? fetch;
  }

  async resolveShortUrl(url: string): Promise<string> {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() !== 'xhslink.com') {
      return url;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        redirect: 'manual',
        headers: DEFAULT_HEADERS,
        signal: controller.signal,
      });

      const location = response.headers.get('location');
      if (!location) {
        return response.url && isAllowedXhsUrl(response.url) ? response.url : url;
      }

      const resolved = new URL(location, url).toString();
      if (!isAllowedXhsUrl(resolved)) {
        throw new ParserError('UNSUPPORTED_HOST', '短链跳转目标不属于受支持的小红书域名', {
          statusCode: 400,
        });
      }
      return resolved;
    } catch (error) {
      if (error instanceof ParserError) {
        throw error;
      }
      throw new ParserError('UPSTREAM_BLOCKED', '短链解析请求超时或被拒绝', {
        statusCode: 502,
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async parse(rawUrl: string, options: ParseOptions = {}): Promise<NoteMetadata> {
    const resolvedUrl = await this.resolveShortUrl(rawUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    let html = '';
    try {
      const headers: Record<string, string> = { ...DEFAULT_HEADERS };
      if (this.config.cookie) {
        headers.Cookie = this.config.cookie;
      }
      const response = await this.fetchFn(resolvedUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (response.status === 404) {
        throw new ParserError('NOTE_NOT_FOUND', '笔记不存在或已失效', { statusCode: 404 });
      }
      if (!response.ok) {
        throw new ParserError('UPSTREAM_BLOCKED', `上游返回异常状态码: ${response.status}`, {
          statusCode: 502,
          retryable: true,
        });
      }

      html = await response.text();
    } catch (error) {
      if (error instanceof ParserError) {
        throw error;
      }
      throw new ParserError('UPSTREAM_BLOCKED', '获取笔记页面失败，请稍后重试', {
        statusCode: 502,
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
    }

    const state = extractInitialStateJson(html);
    if (!state?.note?.noteDetailMap) {
      throw new ParserError(
        'PARSE_FAILED',
        '未能从页面提取笔记数据，可能触发风控或页面需要携带 xsec_token / Cookie',
        { statusCode: 422, retryable: true }
      );
    }

    const expectedId = extractNoteIdFromUrl(resolvedUrl);
    const detailEntry =
      (expectedId ? state.note.noteDetailMap[expectedId] : undefined) ??
      Object.values(state.note.noteDetailMap).find((entry) => Boolean(entry?.note?.imageList?.length));

    const note = detailEntry?.note;
    if (!note || !note.imageList?.length) {
      throw new ParserError('NOTE_PRIVATE_OR_DELETED', '未找到笔记图片，笔记可能为私密或纯视频笔记', {
        statusCode: 404,
      });
    }

    const noteId = note.noteId || expectedId || 'unknown';
    const includeLivePhoto = options.includeLivePhoto ?? true;

    const assets: MediaAsset[] = [];
    note.imageList.forEach((img, index) => {
      const urls = buildWatermarkFreeImageUrl(img);
      if (!urls) {
        return;
      }

      const liveVideoUrl = includeLivePhoto
        ? img.stream?.h264?.[0]?.masterUrl || img.stream?.h265?.[0]?.masterUrl
        : undefined;

      const isLive = Boolean(img.livePhoto && liveVideoUrl);
      assets.push({
        id: img.fileId || `${noteId}-${index + 1}`,
        index,
        type: isLive ? 'live_photo' : 'image',
        width: img.width && img.width > 0 ? img.width : 1080,
        height: img.height && img.height > 0 ? img.height : 1440,
        originalUrl: urls.originalUrl,
        previewUrl: urls.previewUrl,
        liveVideoUrl: isLive ? liveVideoUrl?.replace(/^http:\/\//i, 'https://') : undefined,
        format: 'jpg',
        fileName: `xhs_${noteId}_${index + 1}.jpg`,
      });
    });

    if (assets.length === 0) {
      throw new ParserError('PARSE_FAILED', '解析到的图片列表为空', { statusCode: 422 });
    }

    return {
      noteId,
      title: note.title || '无标题笔记',
      description: note.desc || '',
      author: {
        id: note.user?.userId,
        nickname: note.user?.nickname || '小红书用户',
        avatarUrl: note.user?.avatar?.replace(/^http:\/\//i, 'https://'),
      },
      publishedAt: note.time ? new Date(note.time).toISOString() : undefined,
      sourceUrl: resolvedUrl,
      assets,
    };
  }
}
