# 02. 系统架构与详细技术设计

## 1. 技术选型与架构权衡

### 1.1 为什么采用 Monorepo + 前后端分离？
| 维度 | 纯端侧解析方案 | **前后端分离方案（本项目采用）** |
| :--- | :--- | :--- |
| **解析规则更新** | 小红书页面结构或风控微调时需重新打包发版，iOS App Store 审核周期长 | 只需更新并重启服务端解析策略，iOS/Android App 零发版即时恢复 |
| **防盗链与网络** | 移动端直接请求 CDN 易因缺失 `Referer` 或 UA 差异被拦截 | 服务端统一代理与请求头伪装，稳定可控 |
| **安全与秘钥** | 若使用 Cookie 或兜底渲染，放端侧有泄露风险 | Cookie、限流策略及可插拔 Headless 兜底完全留在受控服务端 |
| **类型一致性** | 前后端各自维护 JSON 结构易漂移 | 通过 `@xhs-saver/shared` 共享 Zod Schema 与 URL 工具，编译期强制一致 |

### 1.2 核心技术栈
- **Monorepo 管理**：`pnpm` workspaces（配置 `node-linker=hoisted` 确保 Expo Metro 兼容）。
- **移动端 (`apps/mobile`)**：React Native + Expo SDK 58 + TypeScript，支持 Windows 环境下使用 **EAS Build** 云构建 iOS IPA 与 Android APK。
- **解析服务端 (`apps/server`)**：Node.js 24 + TypeScript + **Hono**（轻量高性能 Web 框架，兼容 Node / Docker / Serverless Edge）。
- **共享契约包 (`packages/shared`)**：Zod 4 运行时校验 + TypeScript 类型导出 + SSRF 防护与链接清洗纯函数。

---

## 2. 系统总体架构与时序设计

### 2.1 系统架构图

```mermaid
flowchart LR
    subgraph Mobile["移动端 App (iOS / Android - Expo RN)"]
        UI[首页/大图预览/设置]
        Share[剪贴板 / 系统分享接入]
        DL[并发下载队列与相册写入器]
        UI --> DL
        Share --> UI
    end

    subgraph Shared["@xhs-saver/shared"]
        Contracts[Zod API 契约 & 错误码]
        UrlGuard[口令清洗 & SSRF 域名白名单]
    end

    subgraph Server["解析服务端 (Node 24 + Hono)"]
        API[REST API /api/v1/*]
        RateLimit[限流与请求超时控制]
        Cache[(LRU 元数据缓存)]
        Engine[Strategy 解析引擎]
        Proxy[流式媒体代理 /proxy/media]
        API --> RateLimit --> Cache --> Engine
        API --> Proxy
    end

    subgraph Upstream["小红书上游"]
        Short[xhslink.com 短链]
        Web[xiaohongshu.com 页面]
        CDN[xhscdn.com / ci.xiaohongshu.com]
    end

    UI -->|POST /api/v1/parse| API
    DL -->|GET 原图直连或走代理| Proxy
    Engine --> Short --> Web
    Proxy -->|带 Referer 流式拉取| CDN
    Mobile -.共享类型与校验.-> Shared
    Server -.共享契约与防SSRF.-> Shared
```

### 2.2 笔记解析与保存时序图

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant App as 移动端 App
    participant Srv as Hono 解析服务
    participant XHS as 小红书页面/短链
    participant CDN as 小红书图片 CDN

    U->>App: 粘贴分享文案或系统分享唤起
    App->>App: extractXhsUrl() 初筛校验
    App->>Srv: POST /api/v1/parse { input, includeLivePhoto }
    Srv->>Srv: 检查缓存 (noteId + TTL)
    alt 缓存未命中
        Srv->>XHS: GET xhslink.com (redirect: manual)
        XHS-->>Srv: 302 Location (含 noteId 与 xsec_token)
        Srv->>Srv: 校验目标域名属于 xiaohongshu.com
        Srv->>XHS: GET 笔记页 HTML (模拟移动端 UA)
        XHS-->>Srv: HTML (含 window.__INITIAL_STATE__)
        Srv->>Srv: 提取并清洗 JSON -> 构造无水印原图 URL
        Srv->>Srv: 写入 LRU 缓存
    end
    Srv-->>App: 200 ParseResponse (assets[])
    U->>App: 勾选目标图片并点击保存
    App->>App: 校验系统相册写入权限
    loop 最多 3 并发下载
        App->>CDN: 优先直连下载原图; 若 403 则回落走 Srv /api/v1/proxy/media
        CDN-->>App: 图片二进制流
        App->>App: 写入本地临时目录 -> Save to Album
    end
    App-->>U: 保存完成并提示数量
```

---

## 3. Monorepo 模块边界

```text
xhs-image-saver/
├── apps/
│   ├── mobile/          # Expo React Native App (iOS & Android)
│   └── server/          # Hono 解析 API & 流式媒体代理服务
├── packages/
│   └── shared/          # @xhs-saver/shared: Zod 契约、错误码、URL 提取与 SSRF 白名单
├── docs/                # 需求、架构、API 与移动端专项设计文档
├── .github/workflows/   # CI 自动化检查 (build, typecheck, test)
└── package.json         # Workspace 根脚本
```

---

## 4. 小红书链接解析全链路设计

### 4.1 分享文案清洗与短链提取
用户从小红书 App 复制的文本通常混杂 Emoji、昵称和提示语，例如：
`98 橘子汽水发布了一篇小红书笔记，快来看吧！😆 http://xhslink.com/a/AbCdEfGhIjKl，复制本条信息，打开【小红书】App查看精彩内容！`

`packages/shared/src/url.ts` 中的 `extractXhsUrl` 执行以下规则：
1. 使用正则匹配所有 `http(s)://` URL 候选串；
2. 剥离末尾常见中文/英文标点与括号（如 `，。！？）】」`）；
3. 通过 `new URL(candidate)` 解析后严格比对 `hostname` 是否在白名单集合 `ALLOWED_XHS_HOSTS`（`xhslink.com`、`www.xiaohongshu.com`、`xiaohongshu.com`、`m.xiaohongshu.com`）中，杜绝 `https://evil.com/xhslink.com` 类绕过。

### 4.2 短链追踪与 `xsec_token` 保留
- 短链请求必须设置 `redirect: 'manual'`，逐跳检查 `Location` 响应头并再次调用 `isAllowedXhsUrl()` 验证重定向目标，防止开放重定向攻击。
- 重定向后的长链接通常包含 `noteId` 以及关键的风控访问令牌 `xsec_token`、`xsec_source`（例如 `/explore/<24位hex>?xsec_token=...`）。**解析引擎必须完整保留查询参数**，不可擅自截断 query string，否则上游极易返回风控拦截页或 404。

### 4.3 多策略解析引擎（Strategy Pattern）
服务端定义统一的 `ParserStrategy` 接口，支持按优先级链式调度或配置切换：
1. **L1 策略：`HttpHtmlParserStrategy`（已内置骨架）**
   - 携带移动端 Safari/WebView 请求头（及可选环境变量 `XHS_COOKIE`）请求目标笔记页；
   - 定位 HTML 中的 `window.__INITIAL_STATE__={...}`，采用括号深度扫描器精准截取对象字面量（避免正则贪婪匹配截断报错）；
   - 将 JS 非标准 JSON 字面量 `undefined`（如 `:"value", "extra":undefined`）安全替换为 `null` 后执行 `JSON.parse`；
   - 从 `note.noteDetailMap[noteId].note` 提取标题、描述、作者及 `imageList`。
2. **L2 策略：Cookie 池 / 签名增强请求（后续扩展）**
   - 当匿名请求返回验证码页或空 `noteDetailMap` 时，注入配置的有效 Web Cookie 重试一次。
3. **L3 策略：可插拔 Headless Browser 兜底（后续扩展）**
   - 若未来前端强签名（如 `x-s` / `x-t` 动态校验）导致纯 HTTP 策略失效，可独立部署 Playwright Worker 容器实现 `ParserStrategy` 接口并挂载至策略链末尾。

### 4.4 无水印原图与实况图提取原理
小红书 `imageList` 中单张图片包含 `traceId`、`urlDefault`、`infoList`、`livePhoto` 与 `stream` 字段：
1. **带水印 URL 特征**：`urlDefault` 或 `sns-webpic-*.xhscdn.com/...!nd_dft_wlteh_webp_3` 中 `!` 后的处理指令往往包含平台水印或压缩参数。
2. **无水印原图构造规则**：
   - **优先方案（`traceId` 存在）**：构造 `https://ci.xiaohongshu.com/${traceId}?imageView2/2/w/0/format/jpg`（原图原始尺寸导出，无水印且直接输出高兼容性 JPEG，解决 iOS 相册与部分旧版 Android 对 WebP 支持差异问题）；同时保留预览图 `previewUrl` 用于App网格快速加载。
   - **兜底方案（无 `traceId`）**：剥离 `sns-webpic` URL 末尾 `!.*` 水印与压缩处理后缀，请求原始未加工对象。
3. **实况图（Live Photo）识别**：
   - 当 `img.livePhoto === true` 时，同步读取 `img.stream.h264[0].masterUrl`（兼容优先）或 `img.stream.h265[0].masterUrl`，封装为 `type: "live_photo"` 并附带 `liveVideoUrl`。

---

## 5. 安全性与稳定性设计

### 5.1 严格 SSRF 防护
媒体代理接口 `/api/v1/proxy/media?url=...` 若不做限制，可能被攻击者探测内网端口或云厂商元数据服务（如 `169.254.169.254`）。服务端通过三重防护阻断 SSRF：
1. 仅允许 `http:` / `https:` 协议，禁止携带 `username:password`（防止 `@` 混淆解析）；
2. `isAllowedMediaUrl()` 强制要求目标域名严格以 `.xhscdn.com` 或 `.xiaohongshu.com` 结尾；
3. 拉取上游媒体时设置 `redirect: 'manual'`，禁止跟随上游重定向到第三方域名。

### 5.2 流式媒体代理与缓存限流
- **流式转发**：`/api/v1/proxy/media` 直接将 `upstream.body`（ReadableStream）透传返回给客户端，不将整张大图缓存在 Node 堆内存中，避免高并发下 OOM。
- **元数据缓存**：按 `noteId` 缓存已解析结果（默认 10 分钟 TTL），显著降低同一热门笔记重复解析对上游造成的风控压力。
- **超时与限流**：所有上游请求均绑定 `AbortController`（默认 12 秒超时），后续可挂载滑动窗口 IP 限流中间件（默认 30 req/min）。

---

## 6. 部署方案

1. **本地开发**：`pnpm dev:server` 启动本地 Hono 服务（默认 `0.0.0.0:8787`），手机与电脑处于同一局域网即可通过内网 IP 调试。
2. **容器化部署**：`apps/server/Dockerfile` 提供多阶段 `node:24-alpine` 构建，可直接部署至 Render、Fly.io、Railway、Cloud Run 或自建 VPS（配合 Nginx / Caddy / Cloudflare Tunnel 提供 HTTPS）。
3. **CI/CD**：`.github/workflows/ci.yml` 在每次 Push 和 PR 时自动执行共享包编译、全仓 TypeScript 类型检查与 Vitest 单元测试。
