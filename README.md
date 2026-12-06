# xhs-image-saver

跨平台移动端（**iOS & Android**）小红书图片无水印保存工具，采用 **React Native (Expo + TypeScript) + Node/Hono 解析服务** 前后端分离 Monorepo 架构。

> **免责声明**：本项目仅供个人学习、技术研究及对自己有权访问内容的个人备份使用。请勿用于批量采集、商业分发或侵犯原作者版权的行为。

---

## 核心特性

- **双端统一体验**：基于 Expo + React Native + TypeScript 构建，同时支持 iOS 与 Android，Windows 环境下可通过 EAS Build 云构建 iOS 安装包。
- **智能链接提取**：直接粘贴小红书整段分享口令，自动清洗无关文案与标点并提取 `xhslink.com` / `xiaohongshu.com` 有效链接。
- **前后端分离可热更新**：链接解析、短链追踪、无水印 URL 构造与防盗链流式代理均由服务端承担，上游规则变更时无需重新发版审核 App。
- **iOS 快捷指令原生适配**：内置 `/api/v1/shortcut/parse` 扁平接口与 `xhssaver://parse?input=...` Deep Link，支持“纯快捷指令一键存图（免装 App）”与“快捷指令唤起 App 选图”双模式。
- **生产级 Docker Compose 与多服务扩展**：支持一键 Docker 化管理，内置 Cloudflare Tunnel、Caddy 自动 HTTPS、共享网络 `edge-net` 与后端模块注册口子，方便后续无缝挂载更多工具服务。
- **安全与契约一致**：前后端共享 `@xhs-saver/shared` Zod 数据契约与严格域名白名单（防 SSRF）。
- **实况图预留支持**：结构化区分普通高清图与 Live Photo（静图 + 视频流），并给出 iOS 原生实况合成路线图。

---

## 仓库结构

```text
xhs-image-saver/
├── apps/
│   ├── mobile/                 # Expo React Native 移动端 (iOS & Android)
│   └── server/                 # Node.js 24 + Hono 解析与媒体代理后端
├── packages/
│   └── shared/                 # @xhs-saver/shared 共享 Zod 契约与 URL 工具
├── docs/                       # 详细分析与设计文档
│   ├── 01-requirements-and-product-design.md
│   ├── 02-architecture-and-tech-design.md
│   ├── 03-api-and-data-model.md
│   └── 04-mobile-ios-android-design.md
├── .github/workflows/ci.yml    # GitHub Actions 自动化检查
└── pnpm-workspace.yaml
```

---

## 设计文档导航

1. [01. 需求分析与产品设计](docs/01-requirements-and-product-design.md) — 核心痛点、场景拆解、MVP-V2.0 需求矩阵、交互流程图
2. [02. 系统架构与详细技术设计](docs/02-architecture-and-tech-design.md) — 前后端分离架构、小红书全链路解析原理、无水印 URL 规则、SSRF 防护
3. [03. 接口契约与数据模型设计](docs/03-api-and-data-model.md) — REST API 规范、错误码字典、客户端 SQLite 数据表设计
4. [04. 移动端双端（iOS & Android）专项设计](docs/04-mobile-ios-android-design.md) — iOS 相册/实况图/EAS 云构建、Android Scoped Storage 适配、并发下载队列
5. [05. iOS 快捷指令接入与双节点 Docker 部署指南](docs/05-ios-shortcuts-and-docker-deploy.md) — Apple 快捷指令完整配置、Cloudflare Tunnel / Caddy HTTPS 与多服务扩展指南

---

## 快速开始

### 环境要求
- Node.js >= 22（推荐 v24）
- pnpm >= 10（推荐 v12）

### 1. 安装依赖与构建共享包
```bash
pnpm install
pnpm build:shared
```

### 2. 启动解析服务端
```bash
cp apps/server/.env.example apps/server/.env
pnpm dev:server
```
服务默认监听 `http://0.0.0.0:8787`，健康检查地址：`GET http://localhost:8787/api/v1/health`。

### 3. 启动移动端（Expo）
```bash
pnpm dev:mobile
```
真机调试时，可在 `apps/mobile/.env` 中配置局域网内可访问的服务端地址：
```bash
EXPO_PUBLIC_API_BASE_URL=http://<你的电脑局域网IP>:8787
```

### 4. 运行类型检查与测试
```bash
pnpm typecheck
pnpm test
```

### 5. Docker Compose 生产部署
```bash
cp deploy/.env.docker.example .env
# 按需修改 API_KEY 与域名/Tunnel 配置
docker compose up -d --build

# 启用 Cloudflare Tunnel（推荐国内主机免备案 HTTPS）
docker compose --profile tunnel up -d

# 或启用 Caddy 自动 HTTPS（推荐海外主机或已备案域名）
docker compose --profile https up -d
```
完整多节点部署与 iOS 快捷指令搭建步骤请参考 [05. iOS 快捷指令接入与双节点 Docker 部署指南](docs/05-ios-shortcuts-and-docker-deploy.md)。

---

## License

[MIT](LICENSE) © 2026 Saln137
