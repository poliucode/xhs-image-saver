import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  type ApiErrorResponse,
  type NoteMetadata,
  type ParseResponse,
  ParseRequestSchema,
  ShortcutParseRequestSchema,
  type ShortcutParseResponse,
  extractNoteIdFromUrl,
  extractXhsUrl,
  isAllowedMediaUrl,
} from '@xhs-saver/shared';
import { type ServerEnv, loadServerEnv } from './config/env.js';
import { apiKeyAuth } from './middleware/auth.js';
import { ipRateLimit } from './middleware/rateLimit.js';
import { registerGuideRoutes } from './routes/guide.js';
import { NoteCache } from './services/cache.js';
import { GuideAuthService } from './services/guideAuth.js';
import { HttpHtmlParserStrategy, ParserError, type ParserStrategy } from './services/parser.js';
import { type ServiceModule, mountServiceModules } from './services/registry.js';

export interface AppDependencies {
  env?: ServerEnv;
  parser?: ParserStrategy;
  cache?: NoteCache;
  guideAuth?: GuideAuthService;
  extraModules?: ServiceModule[];
  fetchImpl?: typeof fetch;
}

function sanitizeFilename(rawName?: string): string | null {
  if (!rawName) {
    return null;
  }
  const safe = rawName.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
  return safe || null;
}

function resolvePublicBaseUrl(c: Context, configuredBaseUrl: string): string {
  const explicit = configuredBaseUrl.trim().replace(/\/+$/, '');
  if (explicit) {
    return explicit;
  }

  const forwardedProto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = forwardedHost || c.req.header('host')?.trim();

  if (hostHeader) {
    const reqUrlProto = (() => {
      try {
        return new URL(c.req.url).protocol.replace(/:$/, '');
      } catch {
        return 'http';
      }
    })();
    const proto = forwardedProto || reqUrlProto || 'http';
    return `${proto}://${hostHeader}`;
  }

  try {
    const reqUrl = new URL(c.req.url);
    return `${reqUrl.protocol}//${reqUrl.host}`;
  } catch {
    return 'http://127.0.0.1:8787';
  }
}

export function createApp(deps: AppDependencies = {}) {
  const env = deps.env ?? loadServerEnv();
  const parser =
    deps.parser ??
    new HttpHtmlParserStrategy({
      timeoutMs: env.REQUEST_TIMEOUT_MS,
      cookie: env.XHS_COOKIE,
      fetchImpl: deps.fetchImpl,
    });
  const cache = deps.cache ?? new NoteCache(env.CACHE_TTL_SECONDS);
  const guideAuth =
    deps.guideAuth ??
    new GuideAuthService({
      apiKey: env.API_KEY,
      accessCodes: env.GUIDE_ACCESS_CODES,
      sessionSecret: env.GUIDE_SESSION_SECRET,
      sessionTtlSeconds: env.GUIDE_SESSION_TTL_SECONDS,
      defaultCodeTtlSeconds: env.GUIDE_CODE_TTL_SECONDS,
    });
  const extraModules = deps.extraModules ?? [];
  const fetchFn = deps.fetchImpl ?? fetch;

  const app = new Hono();
  const mountedModules = mountServiceModules(app, extraModules);
  if (env.GUIDE_ENABLED) {
    mountedModules.push('guide');
  }

  app.use(
    '*',
    cors({
      origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    })
  );

  app.onError((err, c) => {
    if (err instanceof ParserError) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          retryable: err.retryable,
          details: err.details,
        },
      };
      return c.json(payload, err.statusCode as 400 | 404 | 422 | 429 | 500 | 502);
    }

    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: '服务器内部错误',
        retryable: true,
      },
    };
    return c.json(payload, 500);
  });

  app.get('/api/v1/health', (c) => {
    return c.json({
      status: 'ok',
      service: 'xhs-image-saver-server',
      version: '0.1.0',
      modules: mountedModules,
      timestamp: new Date().toISOString(),
    });
  });

  const rateLimitMiddleware = ipRateLimit(env.RATE_LIMIT_PER_MIN);
  const authMiddleware = apiKeyAuth(env.API_KEY);

  app.use('/api/v1/parse', rateLimitMiddleware, authMiddleware);
  app.use('/api/v1/shortcut/*', rateLimitMiddleware, authMiddleware);
  app.use('/api/v1/proxy/*', rateLimitMiddleware, authMiddleware);

  if (env.GUIDE_ENABLED) {
    registerGuideRoutes(app, {
      env,
      guideAuth,
      resolveBaseUrl: (c) => resolvePublicBaseUrl(c, env.PUBLIC_BASE_URL),
      rateLimitMiddleware,
      authMiddleware,
    });
  }

  async function resolveAndParseNote(
    rawInput: string,
    includeLivePhoto: boolean
  ): Promise<{ note: NoteMetadata; cached: boolean }> {
    const extractedUrl = extractXhsUrl(rawInput);
    if (!extractedUrl) {
      throw new ParserError(
        'INVALID_URL',
        '未识别到有效的小红书链接（支持 xhslink.com 与 xiaohongshu.com）',
        { statusCode: 400, retryable: false }
      );
    }

    const noteIdHint = extractNoteIdFromUrl(extractedUrl);
    const cacheKey = `${noteIdHint || extractedUrl}:${includeLivePhoto ? 'live' : 'still'}`;
    const cachedNote = cache.get(cacheKey);
    if (cachedNote) {
      return { note: cachedNote, cached: true };
    }

    const note = await parser.parse(extractedUrl, { includeLivePhoto });
    cache.set(cacheKey, note);
    if (note.noteId && note.noteId !== 'unknown') {
      cache.set(`${note.noteId}:${includeLivePhoto ? 'live' : 'still'}`, note);
    }

    return { note, cached: false };
  }

  function buildShortcutPayload(
    c: Context,
    note: NoteMetadata,
    mode: 'proxy' | 'direct',
    cached: boolean
  ): ShortcutParseResponse {
    const publicBaseUrl = resolvePublicBaseUrl(c, env.PUBLIC_BASE_URL);
    const apiKeySuffix = env.API_KEY.trim()
      ? `&key=${encodeURIComponent(env.API_KEY.trim())}`
      : '';

    const toProxyUrl = (targetUrl: string, fileName: string) =>
      `${publicBaseUrl}/api/v1/proxy/media?url=${encodeURIComponent(targetUrl)}&filename=${encodeURIComponent(fileName)}${apiKeySuffix}`;

    const directImageUrls = note.assets.map((asset) => asset.originalUrl);
    const proxyImageUrls = note.assets.map((asset) => toProxyUrl(asset.originalUrl, asset.fileName));
    const liveVideoUrls = note.assets
      .filter((asset): asset is typeof asset & { liveVideoUrl: string } => Boolean(asset.liveVideoUrl))
      .map((asset) =>
        mode === 'proxy'
          ? toProxyUrl(asset.liveVideoUrl, asset.fileName.replace(/\.jpg$/i, '.mp4'))
          : asset.liveVideoUrl
      );

    return {
      success: true,
      noteId: note.noteId,
      title: note.title,
      author: note.author.nickname,
      count: note.assets.length,
      imageUrls: mode === 'proxy' ? proxyImageUrls : directImageUrls,
      directImageUrls,
      liveVideoUrls,
      hasLivePhoto: liveVideoUrls.length > 0,
      summary: `已解析「${note.title}」共 ${note.assets.length} 张无水印原图`,
      cached,
    };
  }

  app.post('/api/v1/parse', async (c) => {
    const rawBody = await c.req.json().catch(() => null);
    const parsedBody = ParseRequestSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_URL',
          message: '请求参数格式不正确，请提供小红书链接或分享文案',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const { note, cached } = await resolveAndParseNote(
      parsedBody.data.input,
      parsedBody.data.includeLivePhoto
    );

    const response: ParseResponse = {
      success: true,
      data: note,
      parserStrategy: parser.name,
      cached,
    };

    return c.json(response, 200);
  });

  app.post('/api/v1/shortcut/parse', async (c) => {
    const rawBody = await c.req.json().catch(() => null);
    const parsedBody = ShortcutParseRequestSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_URL',
          message: '请求参数格式不正确，请提供小红书链接或分享文案',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const { note, cached } = await resolveAndParseNote(
      parsedBody.data.input,
      parsedBody.data.includeLivePhoto
    );

    return c.json(buildShortcutPayload(c, note, parsedBody.data.mode, cached), 200);
  });

  app.get('/api/v1/shortcut/parse', async (c) => {
    const input = c.req.query('input') ?? '';
    const modeParam = c.req.query('mode');
    const includeLivePhotoParam = c.req.query('includeLivePhoto');

    const parsedQuery = ShortcutParseRequestSchema.safeParse({
      input,
      mode: modeParam === 'direct' || modeParam === 'proxy' ? modeParam : undefined,
      includeLivePhoto:
        includeLivePhotoParam === undefined ? undefined : includeLivePhotoParam !== 'false',
    });

    if (!parsedQuery.success) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_URL',
          message: '请通过 input 参数提供有效的小红书链接或分享文案',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const { note, cached } = await resolveAndParseNote(
      parsedQuery.data.input,
      parsedQuery.data.includeLivePhoto
    );

    return c.json(buildShortcutPayload(c, note, parsedQuery.data.mode, cached), 200);
  });

  app.get('/api/v1/proxy/media', async (c) => {
    const targetUrl = c.req.query('url') ?? '';
    if (!isAllowedMediaUrl(targetUrl)) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'UNSUPPORTED_HOST',
          message: '仅允许代理小红书官方 CDN 媒体资源',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.REQUEST_TIMEOUT_MS);

    try {
      const upstream = await fetchFn(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Referer: 'https://www.xiaohongshu.com/',
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        },
        signal: controller.signal,
      });

      if (!upstream.ok || !upstream.body) {
        const payload: ApiErrorResponse = {
          success: false,
          error: {
            code: 'UPSTREAM_BLOCKED',
            message: `媒体资源拉取失败 (${upstream.status})`,
            retryable: true,
          },
        };
        return c.json(payload, 502);
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const safeName = sanitizeFilename(c.req.query('filename'));
      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
      };
      if (safeName) {
        headers['Content-Disposition'] = `inline; filename="${safeName}"`;
      }

      return new Response(upstream.body, {
        status: 200,
        headers,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  return app;
}
