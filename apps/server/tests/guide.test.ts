import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadServerEnv } from '../src/config/env.js';

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    return '';
  }
  return setCookieHeader.split(';')[0] ?? '';
}

describe('Verification-code-gated /guide routes', () => {
  const testApiKey = 'super-secret-api-key-123';
  const testPublicUrl = 'https://xhs.example.com';

  it('redirects GET / to /guide and gates unauthenticated GET /guide without leaking API_KEY', async () => {
    const app = createApp({
      env: loadServerEnv({
        API_KEY: testApiKey,
        PUBLIC_BASE_URL: testPublicUrl,
        GUIDE_ACCESS_CODES: '888666',
      }),
    });

    const rootRes = await app.request('/');
    expect(rootRes.status).toBe(302);
    expect(rootRes.headers.get('location')).toBe('/guide');

    const gateRes = await app.request('/guide');
    expect(gateRes.status).toBe(200);
    expect(gateRes.headers.get('cache-control')).toContain('no-store');
    expect(gateRes.headers.get('x-robots-tag')).toContain('noindex');

    const gateHtml = await gateRes.text();
    expect(gateHtml).toContain('输入验证码查看教程');
    expect(gateHtml).not.toContain(testApiKey);
    expect(gateHtml).not.toContain('/api/v1/shortcut/parse');
  });

  it('issues 6-digit one-time code with X-API-Key, unlocks /guide once, and rejects reuse', async () => {
    const app = createApp({
      env: loadServerEnv({
        API_KEY: testApiKey,
        PUBLIC_BASE_URL: testPublicUrl,
        GUIDE_ACCESS_CODES: '888666',
      }),
    });

    const unauthIssue = await app.request('/api/v1/guide/codes', { method: 'POST' });
    expect(unauthIssue.status).toBe(401);

    const issueRes = await app.request('/api/v1/guide/codes', {
      method: 'POST',
      headers: { 'X-API-Key': testApiKey },
    });
    expect(issueRes.status).toBe(201);
    const issued = await issueRes.json();
    expect(issued.success).toBe(true);
    expect(issued.code).toMatch(/^\d{6}$/);
    expect(issued.guideUrl).toBe(`${testPublicUrl}/guide`);

    const verifyRes = await app.request('/guide/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `code=${issued.code}`,
    });
    expect(verifyRes.status).toBe(303);
    const cookie = extractSessionCookie(verifyRes.headers.get('set-cookie'));
    expect(cookie).toContain('xhs_guide_session=');
    expect(verifyRes.headers.get('set-cookie')).toContain('HttpOnly');

    const unlockedRes = await app.request('/guide', {
      headers: { Cookie: cookie },
    });
    expect(unlockedRes.status).toBe(200);
    expect(unlockedRes.headers.get('cache-control')).toContain('no-store');
    const guideHtml = await unlockedRes.text();
    expect(guideHtml).toContain(
      `${testPublicUrl}/api/v1/shortcut/parse?key=${testApiKey}&amp;input=`
    );

    // One-time code cannot be reused
    const reuseRes = await app.request('/guide/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `code=${issued.code}`,
    });
    expect(reuseRes.status).toBe(401);
  });

  it('supports static backup GUIDE_ACCESS_CODES and clears session on logout', async () => {
    const app = createApp({
      env: loadServerEnv({
        API_KEY: testApiKey,
        PUBLIC_BASE_URL: testPublicUrl,
        GUIDE_ACCESS_CODES: '654321, 112233',
      }),
    });

    const verifyRes = await app.request('/guide/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'code=112233',
    });
    expect(verifyRes.status).toBe(303);
    const cookie = extractSessionCookie(verifyRes.headers.get('set-cookie'));
    expect(cookie).toContain('xhs_guide_session=');

    const logoutRes = await app.request('/guide/logout', { method: 'POST' });
    expect(logoutRes.status).toBe(303);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('locks out IP with 429 after 5 consecutive wrong codes', async () => {
    const app = createApp({
      env: loadServerEnv({
        API_KEY: testApiKey,
        GUIDE_ACCESS_CODES: '999888',
      }),
    });

    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'CF-Connecting-IP': '198.51.100.42',
    };

    for (let i = 0; i < 4; i += 1) {
      const res = await app.request('/guide/verify', {
        method: 'POST',
        headers,
        body: 'code=000000',
      });
      expect(res.status).toBe(401);
    }

    const fifthRes = await app.request('/guide/verify', {
      method: 'POST',
      headers,
      body: 'code=000000',
    });
    expect(fifthRes.status).toBe(429);

    // Even valid code is blocked while locked
    const lockedRes = await app.request('/guide/verify', {
      method: 'POST',
      headers,
      body: 'code=999888',
    });
    expect(lockedRes.status).toBe(429);
  });
});
