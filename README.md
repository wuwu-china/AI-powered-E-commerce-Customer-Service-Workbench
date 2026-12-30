# 格外 · 快时尚服饰与箱包 AI 客服工作台 V4

> **AI 首轮全接待 + 按动作风险分级授权的 AI 客服工作台。**  
> 所有顾客来信先由 AI 安抚、识别与答复：售前低风险和只读物流/进度查询由 DeepSeek 基于业务事实直接回复；退货退款、价保、投诉、验收异常等需要拍板或担责的场景由 AI 先首响、给出已核实信息，再自动转交主管或售后组。确定性规则引擎负责库存、工单、审批、履约与结案，所有 AI 回复都有知识依据、接管判断和发送前预检。

### [在线演示 Live Demo](https://gewai-ai-customer-service.vercel.app) · [GitHub 仓库](https://github.com/wuwu-china/AI-powered-E-commerce-Customer-Service-Workbench)

> 在线演示部署在 Vercel，**不配置大模型 API Key**，默认展示冻结基线、本地规则回退与完整业务闭环，不会产生模型调用费用。

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-black)](https://gewai-ai-customer-service.vercel.app)
![tests](https://img.shields.io/badge/tests-43%20passed-brightgreen)
![DeepSeek](https://img.shields.io/badge/LLM-DeepSeek-4D6BFE)
![demo](https://img.shields.io/badge/demo-zero--token%20baseline-2F6B4F)
![deploy](https://img.shields.io/badge/deploy-Docker%20single%20container-2496ED)
![frontend](https://img.shields.io/badge/frontend-single--file%20HTML-orange)

<p align="center">
  <img src="docs/v4/screenshots/01-workbench-ai-first.jpg" alt="格外 AI 客服工作台：AI 首轮接待气泡、知识依据与人工建议卡" width="920">
</p>

<p align="center"><sub>工作台：AI 首响原文、规则模板知识编号、转交原因与人工后续建议卡全部可见</sub></p>

---

## 这个项目是什么

**「格外」是一个面向快时尚服饰/箱包场景的 AI 客服工作台演示项目**，不是简单的聊天机器人。

它把在线客服拆成三层协作：

1. **AI 首轮接待**：每条顾客新消息先由 AI 接手，能闭环的直接回复，需要人工拍板的先安抚并自动建交接；
2. **确定性规则引擎**：管理商品库存、锁库、售后工单、SLA、主管审批、自动履约和客户结案，AI 只能复述规则工具核算出的事实；
3. **角色化工作台与看板**：客服王敏处理待办，主管李静审批资金类工单与发布知识，AI 产品经理陈露做知识质检与语义复测；看板展示 AI 首轮漏斗、可追溯率与运营指标。

项目可直接双击单文件离线演示，也可以通过同源代理连接真实 DeepSeek，并已准备好单容器云端部署方案。

---

## 功能的核心特色优势

| 核心特色 | 具体实现 | 为什么重要 |
| --- | --- | --- |
| **AI 首轮全接待** | 22 条进行中会话全部先经 AI 接待，首轮覆盖率 22/22；17 条人工会话也保留可见的 AI 首响气泡与转交留痕 | 顾客不会“没人理”，AI 也不是只有建议卡；每一条对话都能看到 AI 实际回复了什么 |
| **按动作风险分级授权** | 售前 4 类 + 只读物流查询/进度催问由 AI 独立闭环；退货退款/价保转主管，投诉优先升主管，换货/改色/补发/寄修/请求人工转售后组 | 不是按“售前/售后”一刀切，而是按“是否涉及资金、责任、例外、情绪”分级；AI 敢干活但不越权 |
| **AI 先首响，再自动交接** | 需拍板场景由 AI 发送确定性首响模板（可退余额、价差、工单节点、物流轨迹）+ 自动建立 `transfer` + 看板生成“待接手”提醒 | 把“安抚、复述、收集信息”交给 AI，把“拍板、担责”留给人，减少客服重复沟通 |
| **规则工具事实注入 + 发送前预检** | 提示词注入库存、尺码/容量核算、可退余额、价差、订单轨迹、工单状态；模型回复校验金额一致性、绝对化保证和履约承诺，失败自动重试一次，仍不通过则阻断并转人工 | 大模型只能基于已核实事实表达，避免编造金额、库存、到账时间；失败也有兜底 |
| **确定性业务自动办理** | 非资金工单自动审核、锁库、取件、验收、出库、签收并通知；退货退款/价保保留主管一次审批；客户确认解决自动结案并计入评价 | AI 负责沟通，规则负责执行；演示闭环稳定且可逐步人工演练异常 |
| **可解释、可审计的 AI 回复** | 所有 AI 消息都有来源（`基线样例` / `规则模板` / `DeepSeek`）与知识编号；建议卡展示意图、缺项/已核实、依据、下一步、接管判断；会话流可见 AI 原文 + 系统留痕 | 对标 Gorgias / Intercom Fin 的可审计体验：主管能看懂“AI 怎么答、为什么转、转给谁” |
| **零 token 冻结演示基线** | 4 条售前 + 1 条简秋物流固定样例固化在种子数据中，进入工作台、重置演示、切换开关均零模型调用；只有新来信或手动点击“DeepSeek 生成建议”才实时调用 | 演示稳定、可重复、成本低；现场输入新问题仍可验证真实 DeepSeek 能力 |
| **AI 首轮漏斗与角色待办** | 看板展示首轮覆盖 100%（22/22）、AI 独立 5（基线 5 / 实时动态）、转人工 17（人工接待 16 + 待人工确认 1）、预检拦截/重试、可追溯 5/5；左侧工作台角标统计全部需人工会话 | 指标口径从“只看售前自理率”升级为全量首轮漏斗；客服、主管、AI PM 各自有“我的待办”视角 |
| **知识质检与发布闭环** | 质检样本 → DeepSeek 语义复测 → 规则校验（否定条款/禁用保证）→ 主管审批发布 → 关联会话追加最新政策并强制核对新版后才能发送 | 知识有版本、有治理、有生效链路，不是写死在前端的静态文案 |
| **工程交付与云端部署就绪** | 单文件 HTML（约 6.8 MB）内联全部资源；零依赖 Node 代理；生产模式同源校验、限流、请求体上限、模型白名单；Dockerfile + `.dockerignore` + `DEPLOY.md`；43 项回归测试 | 既能离线演示，也方便以最小成本部署到云服务器，API Key 不进入源码和镜像 |

---

## 主演示流程

### 1. 工作台：AI 首响原文与转交判断可追溯

打开「林小满」会话，可以看到 AI 首轮接待的真实对客回复气泡（`AI 首轮接待 · 规则模板 · KB-101`），下方系统记录识别意图、转交对象与原因，再往下是人工客服的 AI 回复建议卡。

<p align="center">
  <img src="docs/v4/screenshots/01-workbench-ai-first.jpg" alt="林小满会话：AI 首响气泡与建议卡" width="860">
</p>

### 2. 简秋：新物流来信，AI 只读查询独立闭环

在「简秋」会话点「模拟来信」，输入：

```text
物流两天没动了，快递那边到底怎么说？
```

DeepSeek 解析来信并结合订单轨迹与 `SH-312` 工单事实实时自动回复，状态保持「AI 接待」不转人工，来源切换为 `AI 自动回复 · DeepSeek deepseek-flash · KB-118`。

<p align="center">
  <img src="docs/v4/screenshots/02-live-logistics-auto-reply.jpg" alt="简秋：DeepSeek 实时物流自动回复" width="860">
</p>

### 3. 林小满：退货退款，AI 先首响并自动转交主管

在「林小满」会话点「模拟来信」，输入：

```text
我要退货退款，吊牌都还在，能退吗？
```

AI 立即发送首响模板：核对订单、告知本件可退余额 `¥229.00`、说明需主管审核，并自动转交「主管李静」。会话变为「待接手」并进入等待接手状态，不会自动发送退款承诺。

<p align="center">
  <img src="docs/v4/screenshots/03-ai-first-refund-handoff.jpg" alt="林小满：退款首响与自动转交主管" width="860">
</p>

### 4. 服务看板：AI 首轮漏斗与实时统计

基线状态下：AI 首轮覆盖 100%（22/22）、AI 独立接待 5（基线样例 5 · 实时生成 0）、转人工处理 17（人工接待 16 · 待人工确认 1）。完成简秋实时回复后变为「基线样例 4 · 实时生成 1 · 实时平均 … ms」。

| 基线状态 | 简秋实时回复后 |
| --- | --- |
| <img src="docs/v4/screenshots/04-board-ai-funnel.jpg" alt="基线状态 AI 首轮漏斗" width="430"> | <img src="docs/v4/screenshots/05-board-live-updated.jpg" alt="实时回复后 AI 首轮漏斗" width="430"> |

更多完整案例（价保审批、多件分摊退款、验收异常、知识质检发布、角色切换等）见 [docs/v4/README.md](docs/v4/README.md)。

---

## 架构概览

```mermaid
flowchart LR
  U["顾客 / 客服 / 主管 / AI PM"] --> FE["格外工作台 V4<br/>单文件 HTML + JS 模块"]
  FE -->|"同源 /api/chat"| P["deepseek-proxy.cjs<br/>密钥隔离 · 限流 · 白名单 · 超时"]
  P --> DS["DeepSeek API"]
  FE --> R["规则引擎<br/>库存 · 工单 · SLA · 审批 · 自动履约"]
  FE --> K["知识库与 AI 质检<br/>版本 · 语义复测 · 发布"]
  FE --> L[("浏览器 localStorage<br/>会话 / 工单 / 知识 / 统计")]
```

- **前端**：`docs/v4/` 模块化源码，`node build.cjs` 内联为单文件 `docs/格外快时尚客服-v4.html`。
- **AI 层**：DeepSeek 用于来信解析、回复生成、实时自动回复与知识语义复测；模型回复必须经过事实核对与发送前预检。
- **业务层**：确定性的规则引擎管理库存、工单流转、责任组、时限、审批、自动履约与结案；AI 不直接执行资金或库存事务。
- **数据层**：演示状态全部保存在浏览器 `localStorage`，服务端无业务数据、无数据库依赖。

---

## 快速开始

### 在线体验

直接打开 Vercel 演示地址：[https://gewai-ai-customer-service.vercel.app](https://gewai-ai-customer-service.vercel.app)

### 方式一：离线单文件演示

直接双击打开：

```text
docs/格外快时尚客服-v4.html
```

无需安装依赖，不需要启动代理；未连接 DeepSeek 时自动使用本地规则与冻结基线。

### 方式二：本地连接真实 DeepSeek

```bash
cd docs/v4
node deepseek-proxy.cjs
# 打开 http://localhost:4174/
```

API Key 读取顺序：

1. 环境变量 `DEEPSEEK_API_KEY`
2. 用户目录 `~/.gewai-deepseek.key`
3. `docs/v4/.deepseek.local`（已在 `.gitignore` 中忽略，**不要提交到仓库**）

> 云端或公开仓库请使用新申请/轮换后的 Key；不要将任何 Key 写入源码、HTML 或 Git 历史。

### 构建与回归测试

```bash
npm run build      # 重新生成 docs/格外快时尚客服-v4.html 与 dist/index.html
npm test           # 运行 43 项回归测试
```

当前自动化测试 **43 项全部通过**，覆盖数据一致性、全模块渲染、换货锁库与释放、验收、退款、价保、规则自动办理、AI 基线冻结、DeepSeek 事实注入与预检、实时自动回复、AI 首轮分流、全部会话展示一致性审计、部署产物与生产代理冒烟等。

### 方式三：Vercel 部署（无 Key 也可展示）

仓库内置 `vercel.json`、`scripts/vercel-build.cjs` 与 `api/health.js`、`api/chat.js`：

```bash
npm run build
npx vercel --prod
```

- 不配置环境变量时，页面展示冻结基线、规则模板与完整的本地业务闭环，`/api/health` 返回 `configured:false`，不会产生任何模型调用费用；
- 如需启用云端真实 DeepSeek，只需在 Vercel 项目的 Environment Variables 中配置 `DEEPSEEK_API_KEY`（可选 `DEEPSEEK_MODEL`、`RATE_LIMIT_PER_MIN`），Key 不进入 GitHub 仓库；
- 生产函数自带同源校验、每 IP 限流、请求体上限、模型白名单与 30 秒超时保护。

---

## 核心口径与真实/模拟边界

| 项目 | 当前值 / 说明 |
| --- | --- |
| 进行中会话 | 22 条（5 条 AI 独立 + 17 条人工处理；另有 2 条已关闭） |
| AI 首轮覆盖 | 100%（22 / 22） |
| AI 独立接待（基线） | 5 条：4 条售前冻结样例 + 简秋物流只读样例 |
| 转人工处理（基线） | 17 条：人工接待 16 + 待人工确认 1 |
| 可追溯率（基线） | 5 / 5（模型 / 基线样例 + 知识编号） |
| 冻结基线调用成本 | 进入工作台、重置演示、切换开关：0 次模型调用 |
| 真实 DeepSeek 调用时机 | 顾客新来信 / 手动点击「DeepSeek 生成建议 / 重新生成」/ 知识语义复测 |
| 真实 AI | DeepSeek 来信解析、回复生成、实时自动回复、知识语义复测 |
| 本地模拟 | 支付、仓储、物流节点、消息渠道、用户权限；全部为本地演示数据，不涉及真实客户 |
| 自动化测试 | 43 / 43 通过 |
| 单文件产物 | 约 6.8 MB，资源与图片全部内联 |

**风险边界**：退款、价保等资金动作不会由 AI 自动执行；AI 首响模板不承诺退款到账、发货或补货时间；知识版本过期、低置信度、模型异常、预检拦截或无法识别时都会转人工或回退本地规则。

---

## 云端部署

完整步骤见 [docs/v4/DEPLOY.md](docs/v4/DEPLOY.md)。支持两种部署方式：

- **Vercel**：已部署在线演示 [https://gewai-ai-customer-service.vercel.app](https://gewai-ai-customer-service.vercel.app)；使用仓库根目录 `vercel.json` 自动构建 `dist/index.html`，`api/health.js` 与 `api/chat.js` 提供同源健康检查和 DeepSeek 代理；不配置 Key 时自动展示冻结基线与规则兜底，配置 Vercel 环境变量 `DEEPSEEK_API_KEY` 后即可启用真实模型；
- **Docker 单容器**：同时提供静态页与同源 DeepSeek 代理（`/`、`/api/chat`、`/api/health`）；
- 仅需上传 `Dockerfile`、`.dockerignore`、`deepseek-proxy.cjs`、单文件 HTML 四个文件；
- 生产模式 `NODE_ENV=production`：仅同源访问、每 IP 限流、64 KB 请求体上限、模型白名单、固定超时；
- API Key 只从服务器环境变量 `DEEPSEEK_API_KEY` 读取，不进入镜像或网页；
- 已验证健康检查、跨站 POST 拒绝、无密钥 503、限流与静态页响应。

```bash
# 服务器 /opt/portfolio 示例（以实际槽位为准）
docker compose up -d --build gewai-cs
curl -fsS http://127.0.0.1:8106/api/health
```

预期返回 `ok:true`、`configured:true`、`model:"deepseek-chat"`；浏览器打开后顶栏显示「DeepSeek 在线」，默认 5 条基线样例不触发模型调用。

---

## 仓库结构

```text
.
├── README.md                          # GitHub 首页介绍与演示流程
├── vercel.json / package.json         # Vercel 构建与部署配置
├── api/health.js / api/chat.js        # Vercel 同源健康检查与 DeepSeek 代理（Key 仅读环境变量）
├── scripts/vercel-build.cjs           # 生成 Vercel 静态产物 dist/index.html
├── docs/
│   ├── 格外快时尚客服-v4.html          # 构建后的单文件演示产物（约 6.8 MB）
│   ├── v4/                            # 当前主项目源码、文档与部署文件
│   │   ├── README.md                  # 详细功能说明、完整演示路径与口径
│   │   ├── DEPLOY.md                  # 云端部署交接单
│   │   ├── Dockerfile / .dockerignore
│   │   ├── deepseek-proxy.cjs         # 零依赖同源 DeepSeek 代理
│   │   ├── screenshots/               # README 主演示流程截图
│   │   ├── data.js / engine.js        # 种子数据、状态机与规则引擎
│   │   ├── llm.js                     # DeepSeek 接入、事实注入、预检与知识复测
│   │   ├── desk.js / stock.js / tickets.js / quality.js / board.js / app.js
│   │   ├── app.css / icons.js / index.html / build.cjs
│   │   └── regression.test.cjs        # 43 项 Node 回归测试
│   ├── v2/、v3/、audit/                # 历史迭代版本与审计留档
│   ├── index.html、拾味客服-v2.html、拾味时尚客服-v3.html  # 历史品牌演示留档
├── .claude/launch.json                # 本地 Browser 预览配置（可选）
└── .gitignore                         # 忽略本地密钥、依赖与系统文件
```

> 主项目为 `docs/v4/`；`docs/v2/`、`docs/v3/`、`docs/audit/` 及 `docs/` 下的旧版 HTML（拾味 V2/V3）为历史版本与审计记录，保留用于展示产品迭代过程。

---

## 进一步阅读

- [详细功能说明与完整演示路径](docs/v4/README.md)
- [云端部署交接单](docs/v4/DEPLOY.md)
- [单文件演示产物](docs/格外快时尚客服-v4.html)
- 图标使用 Lucide，许可随项目提供：[docs/v4/lucide-LICENSE.txt](docs/v4/lucide-LICENSE.txt)
