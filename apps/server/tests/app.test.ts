import { describe, expect, it } from 'vitest';
import { ParseResponseSchema } from '@xhs-saver/shared';
import { createApp } from '../src/app.js';
import type { ParserStrategy } from '../src/services/parser.js';

const mockParser: ParserStrategy = {
  name: 'mock-parser',
  async parse(url) {
    return {
      noteId: '65a1b2c3d4e5f60718293a4b',
      title: '极简桌面分享',
      description: '今日份桌面好物',
      author: {
        id: 'author-1',
        nickname: '设计日记',
      },
      sourceUrl: url,
      assets: [
        {
          id: 'asset-1',
          index: 0,
          type: 'image',
          width: 1080,
          height: 1440,
          originalUrl: 'https://ci.xiaohongshu.com/1040g00830abcdef?imageView2/2/w/0/format/jpg',
          previewUrl: 'https://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830abcdef!nd_dft_wlteh_webp_3',
          format: 'jpg',
          fileName: 'xhs_65a1b2c3d4e5f60718293a4b_1.jpg',
        },
      ],
    };
  },
};

describe('Server API routes', () => {
  const app = createApp({ parser: mockParser });

  it('GET /api/v1/health returns ok', async () => {
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('xhs-image-saver-server');
  });

  it('POST /api/v1/parse rejects invalid input with 400 INVALID_URL', async () => {
    const res = await app.request('/api/v1/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: 'https://example.com/not-xhs' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INVALID_URL');
  });

  it('POST /api/v1/parse returns validated ParseResponse for valid XHS share text', async () => {
    const res = await app.request('/api/v1/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: '快来看这篇笔记 http://xhslink.com/a/AbCdEfGhIjKl 复制打开小红书',
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    const parsed = ParseResponseSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(body.data.assets).toHaveLength(1);
  });

  it('GET /api/v1/proxy/media blocks non-XHS SSRF hosts', async () => {
    const res = await app.request('/api/v1/proxy/media?url=http://127.0.0.1:8787/api/v1/health');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNSUPPORTED_HOST');
  });
});
