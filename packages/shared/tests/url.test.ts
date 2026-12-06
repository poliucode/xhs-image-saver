import { describe, expect, it } from 'vitest';
import {
  extractNoteIdFromUrl,
  extractXhsUrl,
  isAllowedMediaUrl,
  isAllowedXhsUrl,
} from '../src/url.js';

describe('extractXhsUrl', () => {
  it('extracts short link from messy Chinese share text', () => {
    const shareText =
      '98 橘子汽水发布了一篇小红书笔记，快来看吧！😆 http://xhslink.com/a/AbCdEfGhIjKl，复制本条信息，打开【小红书】App查看精彩内容！';
    expect(extractXhsUrl(shareText)).toBe('http://xhslink.com/a/AbCdEfGhIjKl');
  });

  it('extracts full explore URL with query params and strips trailing brackets', () => {
    const shareText =
      '看看这篇（https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b?xsec_token=abc_123&xsec_source=pc_feed）。';
    expect(extractXhsUrl(shareText)).toBe(
      'https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b?xsec_token=abc_123&xsec_source=pc_feed'
    );
  });

  it('ignores non-Xiaohongshu URLs and returns null when none match', () => {
    expect(extractXhsUrl('看看 https://evil.com/xhslink.com/abc')).toBeNull();
    expect(extractXhsUrl('没有链接的普通文本')).toBeNull();
  });
});

describe('isAllowedXhsUrl & isAllowedMediaUrl', () => {
  it('validates allowed XHS hosts and blocks SSRF attempts', () => {
    expect(isAllowedXhsUrl('https://www.xiaohongshu.com/explore/123')).toBe(true);
    expect(isAllowedXhsUrl('http://xhslink.com/o/xyz')).toBe(true);
    expect(isAllowedXhsUrl('http://127.0.0.1:8787/explore/123')).toBe(false);
    expect(isAllowedXhsUrl('ftp://xhslink.com/a/123')).toBe(false);
    expect(isAllowedXhsUrl('https://xhslink.com.evil.org/a/123')).toBe(false);
  });

  it('validates allowed XHS CDN media domains only', () => {
    expect(
      isAllowedMediaUrl('https://sns-webpic-qc.xhscdn.com/20260101/abc/def!nd_dft_wlteh_webp_3')
    ).toBe(true);
    expect(isAllowedMediaUrl('https://ci.xiaohongshu.com/spectrum/123')).toBe(true);
    expect(isAllowedMediaUrl('https://xhscdn.com/invalid')).toBe(false);
    expect(isAllowedMediaUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedMediaUrl('https://user:pass@sns-webpic-qc.xhscdn.com/a.jpg')).toBe(false);
  });
});

describe('extractNoteIdFromUrl', () => {
  it('extracts 24-hex noteId from explore, discovery, and profile URLs', () => {
    expect(
      extractNoteIdFromUrl('https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b?xsec_token=1')
    ).toBe('65a1b2c3d4e5f60718293a4b');
    expect(
      extractNoteIdFromUrl('https://www.xiaohongshu.com/discovery/item/65A1B2C3D4E5F60718293A4B')
    ).toBe('65a1b2c3d4e5f60718293a4b');
    expect(
      extractNoteIdFromUrl(
        'https://www.xiaohongshu.com/user/profile/111111111111111111111111/65a1b2c3d4e5f60718293a4b'
      )
    ).toBe('65a1b2c3d4e5f60718293a4b');
    expect(extractNoteIdFromUrl('https://www.xiaohongshu.com/explore/not-a-valid-id')).toBeNull();
  });
});
