import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { ApiErrorResponse } from '@xhs-saver/shared';
import type { ServerEnv } from '../config/env.js';
import type { GuideAuthService } from '../services/guideAuth.js';
import { renderGuideContentHtml, renderGuideGateHtml } from '../views/guideTemplates.js';

const GUIDE_COOKIE_NAME = 'xhs_guide_session';

const IssueCodeRequestSchema = z
  .object({
    ttlSeconds: z.number().int().min(60).max(86400).optional(),
    maxUses: z.number().int().min(1).max(20).optional(),
    note: z.string().max(100).optional(),
  })
  .optional();

function applyNoCacheHeaders(c: Context): void {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  c.header('Pragma', 'no-cache');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('X-Frame-Options', 'DENY');
}

function getClientIp(c: Context): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  const forwardedFor = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = c.req.header('x-real-ip')?.trim();
  return cfIp || forwardedFor || realIp || 'local';
}

function wantsJson(c: Context): boolean {
  const accept = c.req.header('accept') || '';
  const contentType = c.req.header('content-type') || '';
  return accept.includes('application/json') || contentType.includes('application/json');
}

export function registerGuideRoutes(
  app: Hono,
  deps: {
    env: ServerEnv;
    guideAuth: GuideAuthService;
    resolveBaseUrl: (c: Context) => string;
    rateLimitMiddleware: MiddlewareHandler;
    authMiddleware: MiddlewareHandler;
  }
): void {
  const { env, guideAuth, resolveBaseUrl, rateLimitMiddleware, authMiddleware } = deps;

  app.get('/', (c) => {
    applyNoCacheHeaders(c);
    return c.redirect('/guide', 302);
  });

  app.get('/guide', (c) => {
    applyNoCacheHeaders(c);
    const token = getCookie(c, GUIDE_COOKIE_NAME);
    if (!guideAuth.verifySessionToken(token)) {
      return c.html(renderGuideGateHtml({}), 200);
    }

    const publicBaseUrl = resolveBaseUrl(c);
    const trimmedKey = env.API_KEY.trim();
    const shortcutGetUrl = trimmedKey
      ? `${publicBaseUrl}/api/v1/shortcut/parse?key=${encodeURIComponent(trimmedKey)}&input=`
      : `${publicBaseUrl}/api/v1/shortcut/parse?input=`;

    return c.html(
      renderGuideContentHtml({
        shortcutGetUrl,
        publicBaseUrl,
        sessionTtlMinutes: Math.round(env.GUIDE_SESSION_TTL_SECONDS / 60),
      }),
      200
    );
  });

  app.post('/guide/verify', async (c) => {
    applyNoCacheHeaders(c);

    let code = '';
    const contentType = c.req.header('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await c.req.json().catch(() => null)) as { code?: unknown } | null;
      code = typeof body?.code === 'string' ? body.code : '';
    } else {
      const body = (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
      const raw = body['code'];
      code = typeof raw === 'string' ? raw : '';
    }

    const result = guideAuth.verifyCode(code, getClientIp(c));
    if (!result.ok) {
      if (result.reason === 'LOCKED') {
        const msg = `验证失败次数过多，请在 ${Math.ceil(result.retryAfterSeconds / 60)} 分钟后再试`;
        if (wantsJson(c)) {
          const payload: ApiErrorResponse = {
            success: false,
            error: { code: 'RATE_LIMITED', message: msg, retryable: true },
          };
          return c.json(payload, 429);
        }
        return c.html(renderGuideGateHtml({ errorMessage: msg, locked: true }), 429);
      }

      const msg = `验证码错误或已失效，还可尝试 ${result.remainingAttempts} 次`;
      if (wantsJson(c)) {
        const payload: ApiErrorResponse = {
          success: false,
          error: { code: 'UNAUTHORIZED', message: msg, retryable: false },
        };
        return c.json(payload, 401);
      }
      return c.html(renderGuideGateHtml({ errorMessage: msg }), 401);
    }

    const baseUrl = resolveBaseUrl(c);
    const isHttps = baseUrl.startsWith('https://');
    const sessionToken = guideAuth.createSessionToken();

    setCookie(c, GUIDE_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/guide',
      maxAge: env.GUIDE_SESSION_TTL_SECONDS,
      secure: isHttps,
    });

    if (wantsJson(c)) {
      return c.json({ success: true, redirect: '/guide' }, 200);
    }
    return c.redirect('/guide', 303);
  });

  app.post('/guide/logout', (c) => {
    applyNoCacheHeaders(c);
    deleteCookie(c, GUIDE_COOKIE_NAME, { path: '/guide' });
    return c.redirect('/guide', 303);
  });

  app.use('/api/v1/guide/*', rateLimitMiddleware, authMiddleware);

  app.post('/api/v1/guide/codes', async (c) => {
    const rawBody = await c.req.json().catch(() => undefined);
    const parsed = IssueCodeRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_URL',
          message: '发码参数不合法（ttlSeconds: 60-86400, maxUses: 1-20）',
          retryable: false,
        },
      };
      return c.json(payload, 400);
    }

    const issued = guideAuth.issueOneTimeCode(parsed.data ?? {});
    const baseUrl = resolveBaseUrl(c);

    return c.json(
      {
        success: true,
        ...issued,
        guideUrl: `${baseUrl}/guide`,
      },
      201
    );
  });
}
