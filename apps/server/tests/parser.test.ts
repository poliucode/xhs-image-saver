import { describe, expect, it } from 'vitest';
import { buildWatermarkFreeImageUrl, extractInitialStateJson } from '../src/services/parser.js';

describe('extractInitialStateJson', () => {
  it('parses window.__INITIAL_STATE__ containing JS undefined values', () => {
    const sampleHtml = `
      <!doctype html>
      <html>
        <body>
          <script>
            window.__INITIAL_STATE__={"note":{"currentNoteId":"65a1b2c3d4e5f60718293a4b","extra":undefined,"noteDetailMap":{"65a1b2c3d4e5f60718293a4b":{"note":{"noteId":"65a1b2c3d4e5f60718293a4b","title":"测试笔记","imageList":[{"traceId":"1040g00830test","width":1080,"height":1440}]}}}}}
          </script>
        </body>
      </html>
    `;

    const state = extractInitialStateJson(sampleHtml);
    expect(state).not.toBeNull();
    const note = state?.note?.noteDetailMap?.['65a1b2c3d4e5f60718293a4b']?.note;
    expect(note?.title).toBe('测试笔记');
    expect(note?.imageList?.[0]?.traceId).toBe('1040g00830test');
  });

  it('returns null when state marker is missing', () => {
    expect(extractInitialStateJson('<html><body>empty</body></html>')).toBeNull();
  });
});

describe('buildWatermarkFreeImageUrl', () => {
  it('prefers ci.xiaohongshu.com watermark-free URL when traceId exists', () => {
    const result = buildWatermarkFreeImageUrl({
      traceId: '1040g00830abcdef',
      urlDefault: 'http://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830abcdef!nd_dft_wlteh_webp_3',
    });

    expect(result).toEqual({
      originalUrl: 'https://ci.xiaohongshu.com/1040g00830abcdef?imageView2/2/w/0/format/jpg',
      previewUrl: 'https://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830abcdef!nd_dft_wlteh_webp_3',
    });
  });

  it('strips watermark suffix from urlDefault when traceId is absent', () => {
    const result = buildWatermarkFreeImageUrl({
      urlDefault: 'http://sns-webpic-qc.xhscdn.com/20260101/abc/image!nd_dft_wlteh_webp_3',
    });

    expect(result).toEqual({
      originalUrl: 'https://sns-webpic-qc.xhscdn.com/20260101/abc/image',
      previewUrl: 'https://sns-webpic-qc.xhscdn.com/20260101/abc/image!nd_dft_wlteh_webp_3',
    });
  });
});
