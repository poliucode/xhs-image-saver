import {
  type ApiErrorResponse,
  type ParseResponse,
  ApiErrorResponseSchema,
  ParseResponseSchema,
} from '@xhs-saver/shared';
import { DEFAULT_API_BASE_URL, DEFAULT_API_KEY } from '../config/api';

export class ParseApiError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = 'ParseApiError';
    this.code = code;
    this.retryable = retryable;
  }
}

export async function parseXhsNote(
  input: string,
  baseUrl: string = DEFAULT_API_BASE_URL,
  apiKey: string = DEFAULT_API_KEY
): Promise<ParseResponse> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/v1/parse`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey.trim()) {
    headers['X-API-Key'] = apiKey.trim();
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      input,
      includeLivePhoto: true,
    }),
  });

  const json: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsedErr = ApiErrorResponseSchema.safeParse(json);
    if (parsedErr.success) {
      const err: ApiErrorResponse['error'] = parsedErr.data.error;
      throw new ParseApiError(err.code, err.message, err.retryable);
    }
    throw new ParseApiError('HTTP_ERROR', `请求失败 (${response.status})`, true);
  }

  const parsedOk = ParseResponseSchema.safeParse(json);
  if (!parsedOk.success) {
    throw new ParseApiError('INVALID_RESPONSE', '服务端响应格式异常', true);
  }

  return parsedOk.data;
}
