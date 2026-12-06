import { describe, expect, it } from 'vitest';
import {
  ApiErrorCodeSchema,
  ShortcutParseRequestSchema,
  ShortcutParseResponseSchema,
} from '../src/contracts.js';

describe('Shortcut & Auth contracts', () => {
  it('includes UNAUTHORIZED error code', () => {
    expect(ApiErrorCodeSchema.safeParse('UNAUTHORIZED').success).toBe(true);
  });

  it('parses ShortcutParseRequest with defaults', () => {
    const parsed = ShortcutParseRequestSchema.parse({
      input: 'http://xhslink.com/a/test123',
    });
    expect(parsed.mode).toBe('proxy');
    expect(parsed.includeLivePhoto).toBe(true);
  });

  it('validates ShortcutParseResponse flat arrays', () => {
    const sample = {
      success: true as const,
      noteId: '65a1b2c3d4e5f60718293a4b',
      title: '测试标题',
      author: '作者昵称',
      count: 1,
      imageUrls: ['https://xhs.example.com/api/v1/proxy/media?url=https%3A%2F%2Fci.xiaohongshu.com%2Fabc'],
      directImageUrls: ['https://ci.xiaohongshu.com/abc?imageView2/2/w/0/format/jpg'],
      liveVideoUrls: [],
      hasLivePhoto: false,
      summary: '已解析「测试标题」共 1 张无水印原图',
      cached: false,
    };
    expect(ShortcutParseResponseSchema.safeParse(sample).success).toBe(true);
  });
});
