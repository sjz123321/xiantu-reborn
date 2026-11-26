# 仙途·重铸版（XianTu Reborn）

> 确定性修仙引擎 + 剧情导演 + 纯正文流式 AI 叙事的开源修仙文字 RPG。  
> 同时支持本地 Ollama 小模型（如 7B/8B/14B）与云端通用大模型（DeepSeek / OpenAI / Claude / Gemini），并提供极速无 AI 离线模式。

## 核心架构特色

与传统“让大模型同时写正文、掷骰子、拼 JSON 存档指令”的脆弱架构不同，本作将**规则结算与小说叙事彻底解耦**：

- **确定性游戏引擎**（`web/src/engine/`）：判定骰点、境界修为、突破结算、战斗伤防与异常状态、坊市价格、多轮实时拍卖、炼丹炼器、宗门任务、NPC 好感与回合快照全部由 TypeScript 引擎先精确计算并即时落盘——**零状态丢失、零格式崩溃、零卡死在引气入体**。
- **剧情导演（Director）**：追踪卷目主线目标与场景停留回合数，动态抛出多分支修仙奇遇事件，彻底消除原地踏步与上下文复读。
- **纯正文流式 AI 叙事**（`web/src/services/llmService.ts`）：仅将 ~800 tokens 的精简角色卡、短期事实摘要与引擎已算好的本回合结果交给模型，要求输出纯中文修仙小说正文——**无 JSON/XML 格式负担，本机 8B 模型 3–5 秒极速流式生成**。
- **零依赖轻量服务端**（`server/app.py`）：仅用 Python 3.9+ 标准库实现静态资源托管、SQLite 多存档存储与服务端 SSE 代理（无跨域烦恼，支持手机与局域网直连）。

## 主要玩法系统

- **自由创角与六司灵根**：出身背景、先天灵根、道韵天赋、先天/后天六司加点。
- **每回合可视化判定卡片**：完整展示判定类型、档位（完美/大成功/成功/失败/大失败）、判定值、难度、基础值、幸运、环境与状态修正。
- **多样化修行与多分支奇遇**：支持吐纳修炼、炼体淬骨、观想悟道、闭关 7 日以及 12 组多分支修仙奇遇抉择。
- **交互式世界地图**：覆盖青冥洲、金戈洲、天南海域、极北冰境、魔域边陲与太古禁地共 16 个互联地点，支持一键御风赶路。
- **宗门系统**：6 档职阶晋升（外门杂役 → 太上长老）、任务堂悬赏与藏经阁/宝库贡献兑换。
- **坊市 & 实时多轮拍卖行**：魅力/声望议价、黑水鬼市奇珍、4 件压轴拍品与 NPC 实时举牌竞价落槌。
- **炼丹房 & 炼器阁**：22 套丹方与锻造图谱（凡品 → 天品），支持丹炉/熟练度/地火加成、双丹升品与炸炉反噬。
- **回合制斗法**：8 大流派功法特效（灼烧、震晕、破甲、吸血、护盾）、4 种战术符箓、敌方意图预告与防一击致死保命机制。
- **NPC 深度互动与回退**：10 位独立 NPC，支持论道打探、储物袋赠礼、高好感稀世回礼、切磋斗法，以及最近 12 回合快照一键回退。

## 快速开始

### 1. 本地开发运行

**前端（Vue 3 + TypeScript + Vite，需 Node.js 18+）：**

```bash
cd web
npm install
npm run test:engine   # 运行引擎单元测试
npm run build         # 构建生产产物到 web/dist
```

**服务端（Python 3.9+，零第三方依赖）：**

```bash
python server/app.py
```

默认监听 `http://0.0.0.0:8080/`，打开浏览器访问即可游玩。

### 2. 环境变量配置

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `XIANTU_REBORN_HOST` | `0.0.0.0` | 服务端监听地址 |
| `XIANTU_REBORN_PORT` | `8080` | 服务端监听端口 |
| `XIANTU_REBORN_STATIC` | `../web/dist` | 前端构建产物目录 |
| `XIANTU_REBORN_DB` | `/var/lib/xiantu-reborn/saves.sqlite3` | SQLite 存档与配置数据库路径 |
| `XIANTU_DEFAULT_OLLAMA_URL` | `http://127.0.0.1:11434` | 默认 Ollama 接口地址 |

### 3. 模型配置

打开页面右上角 **「API 设置」**，可一键切换：
- **本地 Ollama**：填本机或局域网地址（如 `http://127.0.0.1:11434`）及模型名（如 `qwen3:8b`）
- **DeepSeek / OpenAI / Claude / Gemini / 自定义 OpenAI 兼容接口**：支持可选 `presence_penalty` / `frequency_penalty` 防复读参数
- **极速无 AI 模式**：纯引擎纪实文本，离线 0 延迟游玩

### 4. 一键 SSH 部署脚本（可选）

使用 `deploy.py` 部署到远程 Linux 主机（需安装 `paramiko`）时，通过环境变量传入目标信息：

```bash
export XIANTU_DEPLOY_HOST=192.168.1.100
export XIANTU_DEPLOY_USER=root
export XIANTU_DEPLOY_PASSWORD=your_password
python deploy.py
```

### 5. GitHub Pages 纯静态部署（`remote` 分支 · 本地存档版）

本仓库 `remote` 分支已完整适配 **GitHub Pages (`*.github.io`)** 纯静态部署，无需任何后端服务器：

- **自动本地存档**：在纯静态环境下自动将存档保存在玩家浏览器本地的 **IndexedDB**（不可用时自动降级 `localStorage`），支持随时**导出 / 导入 JSON 存档文件**以备份或跨设备迁移；如果改用 Python 服务端部署，则会自动切回服务端 SQLite，两套环境无缝兼容。
- **开箱即玩 + 浏览器直连 AI**：首次打开默认启用「极速无 AI 模式」，零配置即可畅玩全部引擎玩法；玩家也可在右上角「API 设置」中填写自己的 API Key（仅保存在当前浏览器本地，不上传任何服务器），直接流式调用 DeepSeek / OpenAI / Gemini / Claude / 本机 Ollama（需配置 `OLLAMA_ORIGINS=*`）。
- **自动发布到 GitHub Pages**：
  1. 将 `remote` 分支推送到你的 GitHub 仓库：`git push -u origin remote`
  2. 在 GitHub 仓库打开 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**
  3. 工作流 [deploy-pages.yml](.github/workflows/deploy-pages.yml) 会自动构建 `web/dist` 并发布至 `https://<你的用户名>.github.io/<仓库名>/`

## 目录结构

```text
xiantu-reborn/
├── server/
│   └── app.py              # 零依赖 Python HTTP/SSE/SQLite 服务端
├── web/
│   ├── src/
│   │   ├── data/           # 境界、物品、丹方图谱、世界地图、奇遇、宗门任务数据
│   │   ├── engine/         # 判定、战斗、坊市拍卖、炼丹炼器、宗门、奇遇、导演引擎
│   │   ├── services/       # 纯正文流式 LLM 叙事器与存档 API 客户端
│   │   ├── stores/         # Pinia 全局状态管理
│   │   ├── components/     # 创角、剧情、地图、宗门、斗法、坊市拍卖、丹器、人物面板
│   │   └── styles/         # 暗色「夜山松烟」与亮色「宣纸淡墨」主题令牌
│   └── package.json
├── deploy.py               # 远程 systemd 一键部署脚本
└── README.md
```

## License

MIT
