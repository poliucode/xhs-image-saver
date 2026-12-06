import type { MiddlewareHandler } from 'hono';
import type { ApiErrorResponse } from '@xhs-saver/shared';

interface WindowCounter {
  count: number;
  resetAt: number;
}

export function ipRateLimit(maxPerMin: number): MiddlewareHandler {
  const counters = new Map<string, WindowCounter>();

  return async (c, next) => {
    const now = Date.now();
    const cfIp = c.req.header('cf-connecting-ip')?.trim();
    const forwardedFor = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    const realIp = c.req.header('x-real-ip')?.trim();
    const clientIp = cfIp || forwardedFor || realIp || 'local';

    const existing = counters.get(clientIp);
    if (!existing || now > existing.resetAt) {
      counters.set(clientIp, { count: 1, resetAt: now + 60_000 });
      await next();
      return;
    }

    if (existing.count >= maxPerMin) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: '请求过于频繁，请稍后再试',
          retryable: true,
        },
      };
      return c.json(payload, 429);
    }

    existing.count += 1;
    await next();
  };
}
