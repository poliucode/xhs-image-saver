import {
  type ApiErrorResponse,
  type ParseResponse,
  ApiErrorResponseSchema,
  ParseResponseSchema,
} from '@xhs-saver/shared';
import { DEFAULT_API_BASE_URL } from '../config/api';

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
  baseUrl: string = DEFAULT_API_BASE_URL
): Promise<ParseResponse> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/v1/parse`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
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
