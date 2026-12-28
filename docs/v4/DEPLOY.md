# 格外 · 快时尚服饰智能客服工作台 V4 部署交接单

面向「门户页权限交接」的香港服务器部署栈：`/opt/portfolio` 统一 Docker Compose + Caddy 反代 + `pN.mitchell-wu.cloud` 子域名。本项目按现有 p1–p5 的模式接入为一个新服务（下文以 `p6` 为例，端口 `8106`，如与线上约定不同，改端口与子域名即可）。

## 架构与成本

- 单个 Node 22 Alpine 容器同时提供静态页和 DeepSeek 代理：`/` → 单文件 HTML（约 7 MB，已内联全部资源与图片），`/api/chat` → 转发 DeepSeek，`/api/health` → 健康检查。
- 无第三方 npm 依赖，无需数据库、无需构建缓存；空闲内存约 40–60 MB，512 MB 上限足够。每个访客的演示数据存在各自浏览器 localStorage，服务端无状态、无用户数据。
- DeepSeek API Key 只通过服务端环境变量 `DEEPSEEK_API_KEY` 注入，不进入源码、镜像或网页；未配置或调用失败时页面自动回退本地规则。
- 生产模式（`NODE_ENV=production`）自带保护：仅允许同源请求（跨站调用返回 403）、每 IP 每分钟 30 次限流（`RATE_LIMIT_PER_MIN`）、64 KB 请求体上限、模型与参数白名单、固定 30 秒上游超时。

## 目录内容

| 文件 | 用途 |
| --- | --- |
| `Dockerfile` | 构建仅含代理与单文件 HTML 的小镜像（`node:22-alpine`，非 root 运行，带 HEALTHCHECK） |
| `.dockerignore` | 白名单模式，只发送 `deepseek-proxy.cjs` 和 `格外快时尚客服-v4.html`，`.deepseek.local` 等本地密钥文件不会进入构建上下文 |
| `deepseek-proxy.cjs` | 静态服务 + DeepSeek 代理（零依赖） |
| `格外快时尚客服-v4.html` | 由 `node build.cjs` 生成的单文件产物 |
| `DEPLOY.md` | 本交接单 |

## 服务器接入步骤

1. 本地更新单文件并跑回归：在 `docs/v4` 运行 `node build.cjs`、`node regression.test.cjs`。
2. 上传到服务器 `/opt/portfolio/p6`，只上传 `Dockerfile`、`.dockerignore`、`deepseek-proxy.cjs`、`格外快时尚客服-v4.html`（不要上传 `.deepseek.local`、`~/.gewai-deepseek.key` 或本地缓存）。
3. 在 `/opt/portfolio/.env` 写服务端密钥（建议新申请一把 Key 并轮换旧 Key；旧 Key 曾在聊天中出现过）：

   ```dotenv
   DEEPSEEK_API_KEY=sk-你的服务端密钥
   ```

4. 在 `/opt/portfolio/docker-compose.yml` 追加服务（与 p1–p5 同级）：

   ```yaml
     gewai-cs:
       build: ./p6
       container_name: portfolio-p6-1
       restart: unless-stopped
       ports:
         - "127.0.0.1:8106:4174"
       environment:
         NODE_ENV: production
         DEEPSEEK_API_KEY: ${DEEPSEEK_API_KEY:?请在 /opt/portfolio/.env 中设置 DEEPSEEK_API_KEY}
         DEEPSEEK_ENDPOINT: ${DEEPSEEK_ENDPOINT:-https://api.deepseek.com/chat/completions}
         RATE_LIMIT_PER_MIN: "30"
         MAX_TOKENS: "1200"
       mem_limit: 512m
       healthcheck:
         test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:4174/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
         interval: 30s
         timeout: 3s
         retries: 3
         start_period: 5s
   ```

5. 在 Caddy 配置增加子域名（沿用 p1–p5 的写法）：

   ```caddyfile
   p6.mitchell-wu.cloud {
       encode zstd gzip
       reverse_proxy 127.0.0.1:8106
   }
   ```

6. 在 Cloudflare 添加 A 记录：`p6` → `43.132.147.23`，Proxy 选灰色云朵 **DNS only**，TTL Auto；重载 Caddy 后由 Let's Encrypt 自动签发证书。

7. 构建并启动：

   ```bash
   cd /opt/portfolio
   docker compose up -d --build gewai-cs
   docker compose ps gewai-cs
   ```

## 上线后验证

```bash
curl -fsS http://127.0.0.1:8106/api/health
curl -fsS -o /dev/null -w "%{http_code} %{size_download}\n" http://127.0.0.1:8106/
curl -sS -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8106/api/chat -H "Origin: https://evil.example" -H "Content-Type: application/json" -d '{}'
```

预期：健康检查返回 `{"ok":true,"configured":true,"model":"deepseek-chat"}`；首页 200 且大小约 7 MB；跨站 POST 返回 403。随后用浏览器打开 `https://p6.mitchell-wu.cloud/`，顶栏应显示「DeepSeek 在线」；进入工作台默认显示 5 条冻结基线样例（含 4 条售前与 1 条只读物流，零模型调用），在林小满会话点击「DeepSeek 生成建议」应出现「DeepSeek 已生成」，或在简秋会话通过「模拟来信」发送新的物流问题，AI 应实时自动回复并显示来源 `AI 自动回复 · DeepSeek … · KB-118`。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | — | 设为 `production` 开启跨站拒绝、限流与仅环境变量读 Key；Dockerfile 已内置 |
| `DEEPSEEK_API_KEY` | — | 生产环境唯一读取的 Key 来源 |
| `DEEPSEEK_ENDPOINT` | `https://api.deepseek.com/chat/completions` | 上游地址，可替换为代理网关 |
| `DEEPSEEK_MODEL` / `DEEPSEEK_MODELS` | `deepseek-chat` / `deepseek-chat,deepseek-reasoner` | 默认模型与可选白名单 |
| `RATE_LIMIT_PER_MIN` | 生产 30 / 本地 600 | 每 IP 每分钟 `/api/chat` 上限，设为 0 关闭 |
| `MAX_TOKENS` | `1200` | 单次补全上限 |
| `MAX_BODY_BYTES` | 生产 65536 / 本地 262144 | `/api/chat` 请求体上限 |
| `ALLOW_ORIGINS` | 空 | 额外允许的跨站来源，逗号分隔（一般不需要） |
| `HOST` / `PORT` | `0.0.0.0` / `4174` | 容器内监听地址与端口 |

## 后续更新

本地 `node build.cjs` 重新生成单文件并跑测试，把新的 `格外快时尚客服-v4.html` 覆盖到 `/opt/portfolio/p6`，再在服务器执行 `docker compose up -d --build gewai-cs`。无需改动 Caddy 与 DNS。

## 本地验收（部署前）

```bash
cd docs/v4
node build.cjs
node regression.test.cjs
node deepseek-proxy.cjs
```

浏览器打开 `http://localhost:4174/`（或双击 `docs/格外快时尚客服-v4.html`，默认连接本机 4174 代理）。未启动代理或 Key 未配置时会显示「DeepSeek 未连接」，业务演示自动使用本地规则，不中断。
