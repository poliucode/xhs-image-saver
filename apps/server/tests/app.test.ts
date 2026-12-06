import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { ParseResponseSchema, ShortcutParseResponseSchema } from '@xhs-saver/shared';
import { createApp } from '../src/app.js';
import { loadServerEnv } from '../src/config/env.js';
import type { ParserStrategy } from '../src/services/parser.js';
import type { ServiceModule } from '../src/services/registry.js';

function createMockParser(): ParserStrategy {
  return {
    name: 'mock-parser',
    parse: vi.fn(async (url: string) => ({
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
          type: 'live_photo' as const,
          width: 1080,
          height: 1440,
          originalUrl: 'https://ci.xiaohongshu.com/1040g00830abcdef?imageView2/2/w/0/format/jpg',
          previewUrl:
            'https://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830abcdef!nd_dft_wlteh_webp_3',
          liveVideoUrl: 'https://sns-video-bd.xhscdn.com/stream/110/258/example.mp4',
          format: 'jpg',
          fileName: 'xhs_65a1b2c3d4e5f60718293a4b_1.jpg',
        },
      ],
    })),
  };
}

describe('Server API routes', () => {
  it('GET /api/v1/health returns ok without auth', async () => {
    const app = createApp({
      env: loadServerEnv({ API_KEY: 'secret-key' }),
      parser: createMockParser(),
    });
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('xhs-image-saver-server');
  });

  it('POST /api/v1/parse rejects invalid input with 400 INVALID_URL', async () => {
    const app = createApp({ parser: createMockParser() });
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

  it('POST /api/v1/parse returns validated ParseResponse and hits cache on repeat request', async () => {
    const parser = createMockParser();
    const app = createApp({ parser });

    const reqInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: '快来看这篇笔记 http://xhslink.com/a/AbCdEfGhIjKl 复制打开小红书',
      }),
    };

    const res1 = await app.request('/api/v1/parse', reqInit);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(ParseResponseSchema.safeParse(body1).success).toBe(true);
    expect(body1.cached).toBe(false);

    const res2 = await app.request('/api/v1/parse', reqInit);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.cached).toBe(true);
    expect(parser.parse).toHaveBeenCalledTimes(1);
  });

  it('POST & GET /api/v1/shortcut/parse return flat proxy & direct URLs for Apple Shortcuts', async () => {
    const app = createApp({
      env: loadServerEnv({ PUBLIC_BASE_URL: 'https://xhs.example.com' }),
      parser: createMockParser(),
    });

    const postRes = await app.request('/api/v1/shortcut/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: 'http://xhslink.com/a/AbCdEfGhIjKl',
        mode: 'proxy',
      }),
    });

    expect(postRes.status).toBe(200);
    const postBody = await postRes.json();
    expect(ShortcutParseResponseSchema.safeParse(postBody).success).toBe(true);
    expect(postBody.count).toBe(1);
    expect(postBody.hasLivePhoto).toBe(true);
    expect(postBody.imageUrls[0]).toContain('https://xhs.example.com/api/v1/proxy/media?url=');
    expect(postBody.liveVideoUrls[0]).toContain('https://xhs.example.com/api/v1/proxy/media?url=');

    const getRes = await app.request(
      '/api/v1/shortcut/parse?input=http%3A%2F%2Fxhslink.com%2Fa%2FAbCdEfGhIjKl&mode=direct'
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.imageUrls[0]).toBe(
      'https://ci.xiaohongshu.com/1040g00830abcdef?imageView2/2/w/0/format/jpg'
    );
  });

  it('enforces API_KEY when configured and embeds ?key= in shortcut proxy URLs', async () => {
    const app = createApp({
      env: loadServerEnv({
        API_KEY: 'my-test-secret',
        PUBLIC_BASE_URL: 'https://xhs.example.com',
      }),
      parser: createMockParser(),
    });

    const unauthRes = await app.request('/api/v1/shortcut/parse?input=http://xhslink.com/a/test');
    expect(unauthRes.status).toBe(401);
    const unauthBody = await unauthRes.json();
    expect(unauthBody.error.code).toBe('UNAUTHORIZED');

    const headerAuthRes = await app.request(
      '/api/v1/shortcut/parse?input=http://xhslink.com/a/test',
      { headers: { 'X-API-Key': 'my-test-secret' } }
    );
    expect(headerAuthRes.status).toBe(200);
    const authBody = await headerAuthRes.json();
    expect(authBody.imageUrls[0]).toContain('&key=my-test-secret');

    const queryAuthProxyRes = await app.request(
      '/api/v1/proxy/media?url=http://127.0.0.1:8787/test&key=my-test-secret'
    );
    // Auth passes and hits SSRF check -> 400 UNSUPPORTED_HOST
    expect(queryAuthProxyRes.status).toBe(400);
  });

  it('enforces per-IP rate limiting', async () => {
    const app = createApp({
      env: loadServerEnv({ RATE_LIMIT_PER_MIN: '2' }),
      parser: createMockParser(),
    });

    const headers = { 'X-Forwarded-For': '203.0.113.10' };
    expect((await app.request('/api/v1/shortcut/parse?input=bad', { headers })).status).toBe(400);
    expect((await app.request('/api/v1/shortcut/parse?input=bad', { headers })).status).toBe(400);

    const third = await app.request('/api/v1/shortcut/parse?input=bad', { headers });
    expect(third.status).toBe(429);
    const thirdBody = await third.json();
    expect(thirdBody.error.code).toBe('RATE_LIMITED');
  });

  it('GET /api/v1/proxy/media blocks non-XHS SSRF hosts', async () => {
    const app = createApp({ parser: createMockParser() });
    const res = await app.request('/api/v1/proxy/media?url=http://127.0.0.1:8787/api/v1/health');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNSUPPORTED_HOST');
  });

  it('mounts extra ServiceModules under /api/v1 and lists them in /api/v1/health', async () => {
    const customRouter = new Hono();
    customRouter.get('/ping', (c) => c.json({ pong: true }));

    const extraMod: ServiceModule = {
      name: 'demo-tool',
      basePath: '/demo',
      description: 'Extensible demo service slot',
      router: customRouter,
    };

    const app = createApp({ parser: createMockParser(), extraModules: [extraMod] });

    const healthRes = await app.request('/api/v1/health');
    const health = await healthRes.json();
    expect(health.modules).toEqual(['xhs-image-saver', 'demo-tool', 'guide']);

    const pingRes = await app.request('/api/v1/demo/ping');
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ pong: true });
  });
});
