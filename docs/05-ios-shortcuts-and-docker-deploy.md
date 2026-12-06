# 05. iOS 快捷指令接入与双节点 Docker 部署指南

## 1. iOS 快捷指令（Apple Shortcuts）极简与在线教程

服务端已内置**验证码保护的在线图文教程页**（`GET /guide`）：
- **自用备用口令**：在 `.env` 配置 `GUIDE_ACCESS_CODES`（支持多个逗号分隔）。
- **生成限时一次性 6 位验证码**（携带 `X-API-Key` 调用）：
  ```bash
  curl -X POST "https://xhs.example.com/api/v1/guide/codes" \
    -H "X-API-Key: <你的API_KEY>"
  ```
- 未输入验证码前页面源码不含任何接口地址与 `API_KEY`，并且强制返回 `Cache-Control: no-store` 与 `X-Robots-Tag: noindex`，连续输错 5 次锁定 15 分钟。

为满足 iPhone 在**不打开浏览器、不等待 App 审核**的情况下直接在小红书“分享菜单”一键保存无水印原图，本系统提供两种无缝配合的快捷指令模式：

```mermaid
flowchart TD
    A[小红书 App 点击分享 -> 更多 -> 快捷指令] --> B{选择模式}
    B -->|方案 A: 纯快捷指令免装 App| C[调用 GET/POST /api/v1/shortcut/parse]
    C --> D[服务端返回扁平 imageUrls 代理地址数组]
    D --> E[快捷指令重复每一项 -> 获取 URL 内容 -> 保存至相簿]

    B -->|方案 B: 联动 Expo App| F[快捷指令 URL 编码分享文本]
    F --> G[打开 xhssaver://parse?input=...]
    G --> H[App 自动回填并展示九宫格供勾选保存]
```

---

### 1.1 方案 A（推荐，零 App 安装）：纯快捷指令一键保存全部原图

> **为什么需要默认 `mode=proxy`？**  
> 小红书 CDN 图片带有防盗链校验，Apple 快捷指令的 `获取 URL 内容` 默认不附带 `Referer: https://www.xiaohongshu.com/`，直接下载极易返回 `403`。服务端 `/api/v1/shortcut/parse` 默认返回已签名 `key` 的代理地址 `/api/v1/proxy/media?...`，确保快捷指令 100% 稳定下载。

#### 快捷指令配置步骤（iPhone「快捷指令」App）

1. **新建快捷指令**：命名例如 `小红书无水印存图`。
2. **开启共享表单入口**：
   - 点击底部 `i` 信息图标 -> 打开 **“在共享表单中显示”**；
   - 接收类型仅保留：**文本**、**URL**（若无输入时选择“从剪贴板获取”）。
3. **按顺序添加以下动作**：
   1. **文本 / 设定变量（兜底读取剪贴板）**：
      - `如果`【快捷指令的输入】`没有任何值`：
        - 添加 **获取剪贴板**
        - 设定变量 `rawInput` 为【剪贴板】
      - `否则`：
        - 设定变量 `rawInput` 为【快捷指令的输入】
      - `结束如果`
   2. **获取 URL 内容**（调用解析接口）：
      - URL：`https://xhs.example.com/api/v1/shortcut/parse`（若未配域名，可填 `http://<SERVER_IP>:8787/api/v1/shortcut/parse`）
      - 展开 **显示更多**：
        - 方法：`POST`
        - 标头：添加 `X-API-Key` = `<你的 API_KEY>`
        - 请求体：`JSON`
        - 字段 1（文本）：`input` = 变量 `rawInput`
        - 字段 2（文本）：`mode` = `proxy`
   3. **获取词典值**：从【URL 的内容】获取 `success`（类型为布尔/文本）。
   4. **条件判断**：`如果`【词典值】是 `true`（或 `1`）：
      - **获取词典值**：从【URL 的内容】获取 `imageUrls`
      - **重复每一项**（针对【imageUrls】）：
        - **获取 URL 内容**：URL =【重复项目】（方法 `GET`，无需额外 Header，链接已自动携带 `?key=` 与 `filename=`）
        - **保存到相簿**：将【URL 的内容】保存到相簿（可选自定义相簿如 `小红书无水印`）
      - **结束重复**
      - **获取词典值**：从【URL 的内容】获取 `summary`
      - **显示通知**：内容 =【summary】（例如：`已解析「xxx」共 6 张无水印原图`）
   5. `否则`：
      - **获取词典值**：从【URL 的内容】获取 `error.message`
      - **显示提醒**：标题 `解析失败`，正文 =【词典值】
   6. `结束如果`

---

### 1.2 方案 B：快捷指令唤起 Expo App（适合九宫格挑图保存）

如果你只需要从多图笔记中挑选几张保存，可以在快捷指令中添加以下 2 个动作：
1. **URL 编码**：对【快捷指令的输入】（或剪贴板文本）进行编码；
2. **打开 URL**：`xhssaver://parse?input=` + 【URL 编码后的文本】。

App 被拉起后会自动识别链接并立即触发解析展示预览网格。

---

## 2. 双节点 Docker Compose 部署架构（国内主节点 + 海外备节点）

本项目在仓库根目录提供生产级 [docker-compose.yml](../docker-compose.yml)，支持三种网络与 HTTPS 暴露方式，并原生预留共享网络 `edge-net` 以挂载未来其他工具服务。

### 2.1 双节点分工建议
| 节点角色 | 推荐地域 | 镜像拉取/构建方式 | 优势 |
| :--- | :--- | :--- | :--- |
| **主解析节点** | 中国大陆（如阿里云上海） | 使用 `--cn` 镜像源，本地 `docker compose up -d --build` | 访问小红书与 CDN 延迟最低、触发海外 IP 风控概率最低 |
| **海外备节点** | 海外 VPS（如 Google Cloud） | 拉取 GitHub Actions 构建的 GHCR 镜像 `ghcr.io/poliucode/xhs-image-saver-server:latest` | 小内存（1 GB RAM）免本地编译；域名无中国大陆 ICP 备案限制 |

### 2.2 一键初始化 Ubuntu 24.04 Docker 环境

```bash
# 中国大陆服务器（自动配置 2G Swap、阿里云 Docker APT 源与国内镜像加速）
sudo bash deploy/init-ubuntu-docker.sh --cn

# 海外服务器（自动配置 2G Swap 与官方 Docker 源）
sudo bash deploy/init-ubuntu-docker.sh
```

### 2.3 三种 HTTPS / 访问模式

准备环境变量：
```bash
cp deploy/.env.docker.example .env
# 编辑 .env，务必设置强随机 API_KEY
```

#### 模式 1：Cloudflare Tunnel（`--profile tunnel` — 国内节点免备案 HTTPS 首选）
适合**中国大陆服务器绑定海外域名**，或使用**在其他云厂商备案但尚未在当前云做“接入备案”的域名**：
- 无需在云服务器安全组开放 80/443 端口；
- 在 Cloudflare Zero Trust -> Tunnels 创建一条隧道获取 Token，填入 `.env` 的 `CLOUDFLARE_TUNNEL_TOKEN`；
- Public Hostname 指向 `http://xhs-image-saver-server:8787`；
- 启动：
  ```bash
  docker compose --profile tunnel up -d
  ```

#### 模式 2：Caddy 自动签发 Let's Encrypt HTTPS（`--profile https`）
适合**海外服务器（无备案限制）**，或**已完成当前云厂商备案/接入备案的国内服务器**：
- 确保域名 A 记录已解析至服务器公网 IP，安全组放行 TCP `80`、`443`；
- 在 `.env` 设置 `SITE_DOMAIN=xhs.example.com`；
- 启动：
  ```bash
  docker compose --profile https up -d
  ```

#### 模式 3：IP + 8787 端口直连（快速联调）
- 安全组放行 TCP `8787`，在 `.env` 配置强 `API_KEY` 防止接口被未授权调用；
- 启动：
  ```bash
  docker compose up -d --build
  ```

---

## 3. 多服务扩展预留（留口子设计）

后续在同一台服务器部署其他个人工具或新解析服务时，**无需推翻现有架构或新开多条隧道/多个 Caddy**：

### 3.1 网关层容器扩展（Docker `edge-net`）
`docker-compose.yml` 已创建统一桥接网络 `edge-net`：
1. 新项目的 `docker-compose.yml` 只需声明引用外部网络：
   ```yaml
   networks:
     edge-net:
       external: true
   ```
2. **若使用 Cloudflare Tunnel (`edge-cloudflared`)**：直接在 Cloudflare 同一条隧道控制台新增一条 Public Hostname（例如 `other.example.com -> http://<新容器名>:<端口>`）即可。
3. **若使用 Caddy (`edge-caddy`)**：参考 [deploy/sites/_example-service.caddy.disabled](../deploy/sites/_example-service.caddy.disabled)，在 `deploy/sites/` 新增一个 `<service>.caddy` 文件并执行 `docker exec edge-caddy caddy reload --config /etc/caddy/Caddyfile`。

### 3.2 应用层代码模块扩展（`ServiceModule`）
后端 [registry.ts](../apps/server/src/services/registry.ts) 已预留 `ServiceModule` 注册接口：
- 新功能模块只需导出 `{ name, basePath, description, router }` 并在 `createApp({ extraModules: [...] })` 中挂载，即可自动注册到 `/api/v1/<basePath>`，并在 `/api/v1/health` 的 `modules` 数组中统一展示运行状态。
