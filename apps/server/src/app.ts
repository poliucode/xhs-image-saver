import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  type ApiErrorResponse,
  type ParseResponse,
  ParseRequestSchema,
  extractXhsUrl,
  isAllowedMediaUrl,
} from '@xhs-saver/shared';
import { type ServerEnv, loadServerEnv } from './config/env.js';
import { HttpHtmlParserStrategy, ParserError, type ParserStrategy } from './services/parser.js';

export interface AppDependencies {
  env?: ServerEnv;
  parser?: ParserStrategy;
  fetchImpl?: typeof fetch;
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
  const fetchFn = deps.fetchImpl ?? fetch;

  const app = new Hono();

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
      timestamp: new Date().toISOString(),
    });
  });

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

    const extractedUrl = extractXhsUrl(parsedBody.data.input);
    if (!extractedUrl) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_URL',
          message: '未识别到有效的小红书链接（支持 xhslink.com 与 xiaohongshu.com）',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const note = await parser.parse(extractedUrl, {
      includeLivePhoto: parsedBody.data.includeLivePhoto,
    });

    const response: ParseResponse = {
      success: true,
      data: note,
      parserStrategy: parser.name,
      cached: false,
    };

    return c.json(response, 200);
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
      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    } finally {
      clearTimeout(timer);
    }
  });

  return app;
}
