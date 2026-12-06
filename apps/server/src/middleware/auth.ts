import type { MiddlewareHandler } from 'hono';
import type { ApiErrorResponse } from '@xhs-saver/shared';

/**
 * Validate optional API_KEY from X-API-Key header, Authorization Bearer token, or ?key= query.
 */
export function apiKeyAuth(expectedKey: string): MiddlewareHandler {
  const normalizedKey = expectedKey.trim();

  return async (c, next) => {
    if (!normalizedKey) {
      await next();
      return;
    }

    const headerKey = c.req.header('x-api-key')?.trim();
    const authHeader = c.req.header('authorization')?.trim();
    const bearerKey = authHeader?.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
    const queryKey = c.req.query('key')?.trim();

    const provided = headerKey || bearerKey || queryKey || '';
    if (provided !== normalizedKey) {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'API Key 缺失或无效',
          retryable: false,
        },
      };
      return c.json(payload, 401);
    }

    await next();
  };
}
