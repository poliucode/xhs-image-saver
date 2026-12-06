# 03. 接口契约与数据模型设计

所有 API 契约均由 `@xhs-saver/shared`（[contracts.ts](../packages/shared/src/contracts.ts)）使用 Zod 统一定义并导出 TypeScript 类型，前后端共用同一份契约源码。

---

## 1. 接口规范

- **Base Path**: `/api/v1`
- **数据格式**: `application/json; charset=utf-8`（媒体代理端点返回原始二进制流）
- **统一成功与失败结构**:
  - 成功：`{ "success": true, ... }`
  - 失败：`{ "success": false, "error": { "code", "message", "retryable", "details?" } }`

---

## 2. REST API 详细定义

### 2.1 健康检查 `GET /api/v1/health`

用于移动端设置页连通性测试及容器探活。

**响应示例 (`200 OK`)**：
```json
{
  "status": "ok",
  "service": "xhs-image-saver-server",
  "version": "0.1.0",
  "timestamp": "2026-12-06T04:40:00.000Z"
}
```

---

### 2.2 解析小红书笔记 `POST /api/v1/parse`

接收用户复制的完整分享口令或纯 URL，返回无水印原图资产列表与笔记元数据。

**请求体 (`ParseRequest`)**：
```json
{
  "input": "98 橘子汽水发布了一篇小红书笔记，快来看吧！ http://xhslink.com/a/AbCdEfGhIjKl",
  "includeLivePhoto": true
}
```

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `input` | `string` | 是 | - | 小红书分享口令全文或标准 URL（最大 2048 字符） |
| `includeLivePhoto` | `boolean` | 否 | `true` | 是否解析实况图关联的视频流地址 |

**成功响应 (`200 OK`, `ParseResponse`)**：
```json
{
  "success": true,
  "parserStrategy": "http-html-initial-state",
  "cached": false,
  "data": {
    "noteId": "65a1b2c3d4e5f60718293a4b",
    "title": "极简桌面搭建灵感",
    "description": "分享一下周末整理的桌面配置",
    "author": {
      "id": "5f123456000000000100abcd",
      "nickname": "设计日记",
      "avatarUrl": "https://sns-avatar-qc.xhscdn.com/avatar/example.jpg"
    },
    "publishedAt": "2026-11-20T10:30:00.000Z",
    "sourceUrl": "https://www.xiaohongshu.com/explore/65a1b2c3d4e5f60718293a4b?xsec_token=...",
    "assets": [
      {
        "id": "1040g00830abcdef",
        "index": 0,
        "type": "image",
        "width": 1080,
        "height": 1440,
        "originalUrl": "https://ci.xiaohongshu.com/1040g00830abcdef?imageView2/2/w/0/format/jpg",
        "previewUrl": "https://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830abcdef!nd_dft_wlteh_webp_3",
        "format": "jpg",
        "fileName": "xhs_65a1b2c3d4e5f60718293a4b_1.jpg"
      },
      {
        "id": "1040g00830live02",
        "index": 1,
        "type": "live_photo",
        "width": 1080,
        "height": 1440,
        "originalUrl": "https://ci.xiaohongshu.com/1040g00830live02?imageView2/2/w/0/format/jpg",
        "previewUrl": "https://sns-webpic-qc.xhscdn.com/20260101/abc/1040g00830live02!nd_dft_wlteh_webp_3",
        "liveVideoUrl": "https://sns-video-bd.xhscdn.com/stream/110/258/example.mp4",
        "format": "jpg",
        "fileName": "xhs_65a1b2c3d4e5f60718293a4b_2.jpg"
      }
    ]
  }
}
```

**错误响应 (`4xx / 5xx`, `ApiErrorResponse`)**：
```json
{
  "success": false,
  "error": {
    "code": "INVALID_URL",
    "message": "未识别到有效的小红书链接（支持 xhslink.com 与 xiaohongshu.com）",
    "retryable": false
  }
}
```

---

### 2.3 媒体流代理 `GET /api/v1/proxy/media`

当移动端直连 CDN 遇到防盗链 `403` 时，通过本端点由服务端附带官方 `Referer` 透传流式下载。

- **Query 参数**: `url`（必须为 URL 编码后的 `.xhscdn.com` 或 `.xiaohongshu.com` 地址）
- **成功响应 (`200 OK`)**: 二进制图像/视频流，附带上游 `Content-Type` 及 `Cache-Control: public, max-age=3600`
- **失败响应 (`400 Bad Request`)**: 非白名单域名返回 `UNSUPPORTED_HOST`（防 SSRF）

---

## 3. 错误码字典与移动端提示映射

| 错误码 (`ApiErrorCode`) | HTTP 状态 | 是否可重试 | 移动端 UI 提示建议 |
| :--- | :--- | :--- | :--- |
| `INVALID_URL` | 400 | 否 | 未识别到小红书链接，请检查复制内容是否完整 |
| `UNSUPPORTED_HOST` | 400 | 否 | 暂不支持该域名链接，请使用小红书官方分享链接 |
| `NOTE_NOT_FOUND` | 404 | 否 | 该笔记不存在或分享链接已过期 |
| `NOTE_PRIVATE_OR_DELETED` | 404 | 否 | 笔记已被作者删除、设为私密，或为暂不支持的纯视频笔记 |
| `UPSTREAM_BLOCKED` | 502 | 是 | 获取页面受限，请稍后再试或检查服务端配置 |
| `PARSE_FAILED` | 422 | 是 | 页面解析失败，请稍后重试（可能触发了风控校验） |
| `RATE_LIMITED` | 429 | 是 | 操作太频繁，请等待几秒后再试 |
| `INTERNAL_ERROR` | 500 | 是 | 服务端开小差了，请稍后重试 |

---

## 4. 移动端本地数据模型设计（V1.1 SQLite 规划）

移动端计划使用 `expo-sqlite` 存储解析历史与用户偏好设置，避免重复请求服务端：

### 4.1 `parse_history`（解析历史表）
| 列名 | 类型 | 约束 | 说明 |
| :--- | :--- | :--- | :--- |
| `note_id` | `TEXT` | `PRIMARY KEY` | 小红书 24 位笔记 ID |
| `title` | `TEXT` | `NOT NULL` | 笔记标题 |
| `author_name` | `TEXT` | `NOT NULL` | 作者昵称 |
| `cover_url` | `TEXT` | `NOT NULL` | 首图预览地址 |
| `source_url` | `TEXT` | `NOT NULL` | 规范化笔记链接 |
| `asset_count` | `INTEGER` | `NOT NULL` | 图片总数 |
| `payload_json` | `TEXT` | `NOT NULL` | `NoteMetadata` 完整序列化 JSON |
| `created_at` | `INTEGER` | `NOT NULL` | 首次解析时间戳（ms） |
| `updated_at` | `INTEGER` | `NOT NULL` | 最近访问时间戳（ms） |

### 4.2 `saved_assets`（已保存记录表，用于防重复入库标识）
| 列名 | 类型 | 约束 | 说明 |
| :--- | :--- | :--- | :--- |
| `asset_id` | `TEXT` | `PRIMARY KEY` | 媒体资产 ID（关联 `MediaAsset.id`） |
| `note_id` | `TEXT` | `NOT NULL` | 所属笔记 ID |
| `local_uri` | `TEXT` | `NULL` | 系统相册或本地记录标识符 |
| `saved_at` | `INTEGER` | `NOT NULL` | 保存成功时间戳（ms） |

### 4.3 `app_settings`（KV 配置，AsyncStorage / MMKV）
- `apiBaseUrl`: 字符串（默认 `http://localhost:8787`）
- `autoReadClipboard`: 布尔值（默认 `true`）
- `preferredFormat`: `'jpg' | 'original'`（默认 `'jpg'`）
- `maxConcurrentDownloads`: 数值（默认 `3`）
