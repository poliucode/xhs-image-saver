# 04. 移动端双端（iOS & Android）专项设计

## 1. 工程架构与 Expo Managed + CNG 策略

移动端采用 **Expo SDK 58 + React Native + TypeScript**，并通过 **CNG (Continuous Native Generation / `expo prebuild`)** 管理原生工程权限与插件配置，无需手工长期维护冗长的 `ios/` 与 `android/` 模板代码。

### 核心依赖规划（分阶段接入）
| 阶段 | 库名 | 用途 |
| :--- | :--- | :--- |
| **MVP 骨架（已初始化）** | `react-native`, `expo`, `@xhs-saver/shared` | 基础界面、API 请求客户端与强类型契约联动 |
| **MVP 存图核心** | `expo-file-system`, `expo-media-library`, `expo-image`, `expo-clipboard` | 原图下载、相册权限申请与入库、高性能图片缓存展示、剪贴板读取 |
| **V1.1 原生能力增强** | `expo-share-intent`, `expo-sqlite`, 自定义 Swift LivePhoto 模块 | 系统分享菜单直达、本地历史持久化、iOS 标准实况照片合成 |

> **Monorepo Metro 配置要点**：由于 `@xhs-saver/shared` 位于工作区 `packages/shared`，`apps/mobile/metro.config.js` 显式配置了 `watchFolders` 监听 Monorepo 根目录，并在根目录 `.npmrc` 启用 `node-linker=hoisted`，确保 iOS/Android 打包时正确解析工作区包。

---

## 2. iOS 端专项设计

### 2.1 相册权限与隐私说明
在 `apps/mobile/app.json` 已预配置 `ios.infoPlist` 权限文案：
- `NSPhotoLibraryAddUsageDescription`：仅申请“添加照片到相册”最小权限（Write-Only），支持保存图片至自定义相簿 `XHSImageSaver`。
- `NSPhotoLibraryUsageDescription`：兼容创建相簿及检测 iOS 14+ **Limited Photos（部分照片访问）** 状态；当用户拒绝权限时，引导跳转 `Linking.openSettings()` 开启授权。

### 2.2 图片格式与画质兼容
- 小红书 CDN 默认常下发 `webp` 格式，而早期 iOS 系统相册直接写入部分特殊编码 `webp` 易触发 `PHPhotosErrorDomain` 错误。
- **应对方案**：解析服务优先构造带 `format/jpg` 的 `ci.xiaohongshu.com` 无水印地址；若个别资源仍返回 `webp`，移动端在写入相册前通过 `expo-image-manipulator` 无损/高质量转码为 JPEG 再入库，确保 100% 写入成功率。

### 2.3 实况图（Live Photo）保存方案
iOS 实况图在系统相册中由**一张配对静态图（JPEG/HEIC）+ 一段短 `.mov` 视频**共同组成，且二者必须在 EXIF/QuickTime Metadata 中写入相同的 `Content Identifier (UUID)`：
- **MVP 阶段**：识别出 `type: "live_photo"` 后，提供“保存高清静图”与“同时保存静图 + 动态视频”双选项。
- **V1.1 阶段**：通过 Expo Modules API 编写轻量原生 Swift 模块，使用 `AVAssetWriter` / ImageIO 注入统一 `assetIdentifier` 后调用 `PHAssetCreationRequest.forAsset().addResource(with: .photo / .pairedVideo)` 合成为标准系统实况照片。

### 2.4 iOS 系统分享扩展（Share Extension）
- 接入 `expo-share-intent` 并配置 **App Groups**（如 `group.com.saln137.xhsimagesaver`），使系统分享面板出现本 App 图标。
- 当用户在小红书点击“分享 -> 更多 -> 小红书无水印存图”时，Share Extension 将分享文本写入共享容器并触发 Deep Link（`xhssaver://`）拉起主 App 自动解析。

### 2.5 无 Mac 环境下的 Windows 开发与构建路径
在当前 Windows 开发环境下，可通过 **Expo EAS Build** 云端构建 iOS 应用：
1. 本地运行 `pnpm dev:mobile` 启动 Metro，使用真机 **Expo Go** 或 **Development Build** 扫码热更新调试。
2. 需要生成 iOS 测试包或提交 TestFlight 时，在 `apps/mobile` 目录执行 `eas build --platform ios --profile preview`（配置文件 `apps/mobile/eas.json` 已就绪），由 Expo 云端 macOS 构建机完成 Xcode 编译与签名。

---

## 3. Android 端专项设计

### 3.1 Scoped Storage 与 Android 10–15 权限矩阵
Android 各系统版本对相册写入权限要求差异显著，下载器必须按 `Platform.Version` 分级处理：

| Android 版本 | API Level | 写入公共相册所需权限 | 处理策略 |
| :--- | :--- | :--- | :--- |
| Android 9 及以下 | API ≤ 28 | `WRITE_EXTERNAL_STORAGE` | 运行时动态申请存储写入权限 |
| Android 10 – 12 | API 29 – 32 | **无需存储权限**（Scoped Storage `MediaStore`） | 直接通过 `MediaLibrary.createAssetAsync()` 写入 `Pictures/XHSImageSaver` |
| Android 13 – 15 | API ≥ 33 | 仅读取相册时需 `READ_MEDIA_IMAGES` | 若仅保存图片并创建/归档相簿，按 `expo-media-library` `writeOnly: true` 申请最小权限，避免触发全量媒体权限审核弹窗 |

### 3.2 相册归档与 MediaScanner 刷新
- 所有保存的图片统一归档至 `Pictures/XHSImageSaver` 相簿，方便用户在系统图库“相簿”标签页集中查看，避免散落在根目录。
- 保存完成后自动触发 MediaStore 索引刷新，确保微信/小红书发图选择器立即可见。

### 3.3 Android 系统分享（Intent Filter）
- 配置 `android.intentFilters` 监听 `android.intent.action.SEND`（`mimeType: text/plain`）。
- 用户在小红书点击“分享”后选择本应用，Android 直接通过 `Intent.EXTRA_TEXT` 传入整段分享文案并跳转首页自动解析。

---

## 4. 下载队列与体验细节设计

1. **有界并发队列**：批量保存 9～18 张图时限制最大并发数为 **3**，避免弱网下同时发起过多连接导致超时或内存峰值过高。
2. **CDN 直连优先 + 代理自动兜底**：
   - 下载器首先直接请求 `asset.originalUrl`（节省服务端带宽）；
   - 若遇到 `403 Forbidden`（防盗链拦截），自动无感切换至 `${apiBaseUrl}/api/v1/proxy/media?url=${encodeURIComponent(asset.originalUrl)}`。
3. **临时文件生命周期管理**：每张图片下载至 `FileSystem.cacheDirectory` 后立即写入系统相册，写入成功后立刻 `deleteAsync` 删除临时缓存，防止长期使用导致 App 占用数 GB 存储空间。
4. **防重复保存提示**：本地记录已保存过的 `asset.id`，页面上展示“已保存”角标，避免用户误操作重复入库。

---

## 5. 研发里程碑与测试矩阵

| 里程碑 | 目标交付 | 核心验证项 |
| :--- | :--- | :--- |
| **M0（已完成）** | Monorepo 脚手架、Shared 契约、Hono 服务端骨架、Expo 启动工程、GitHub 建仓与详细设计文档 | `pnpm build:shared`、`pnpm typecheck`、`pnpm test` 全部通过 |
| **M1（MVP）** | 联调真实小红书短链解析 + 接入 `expo-media-library` / `expo-file-system` / `expo-clipboard` 完成双端存图 | iOS 真机（16/17/18）与 Android 真机（11/13/14/15）批量保存 9 图成功，无水印原图清晰 |
| **M2（V1.1）** | 系统分享直达（Share Extension / Intent）、SQLite 历史记录、iOS 原生实况图合成 | 分享菜单 1 步唤醒解析；iOS 相册实况图可长按播放 |
| **M3（发布准备）** | EAS Production 打包、服务端 Docker 生产部署、限流与监控告警完善 | EAS iOS/Android 构建通过，CI 全绿 |
