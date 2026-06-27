# OpenCode Proxy

> An OpenAI-compatible API proxy for [OpenCode Zen](https://opencode.ai) models. Point any OpenAI client at it and get streaming, tool calls, and reasoning — **no `opencode` binary required**.

**English** · [中文](#中文)

![License](https://img.shields.io/badge/license-MIT-blue.svg) ![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)

---

## What is this?

A single-file Express proxy that translates **OpenAI-compatible** API calls into `opencode.ai/zen/v1` upstream calls. It maps model names, preserves streaming / tool calls / reasoning content, and strips multimodal parts for text-only models.

Like protocol-translation proxies such as [kiro.rs](https://github.com/hank9999/kiro.rs), it simply maps and forwards requests — no subprocess, no CLI binary, just plain HTTP.

```
┌──────────────┐      ┌──────────────────┐      ┌─────────────────────┐
│ OpenAI client│ ───▶ │  opencode-proxy  │ ───▶ │ opencode.ai/zen/v1  │
│  (any SDK)   │      │  model mapping,  │      │     (upstream)      │
│              │ ◀─── │  streaming, tools│ ◀─── │                     │
└──────────────┘      └──────────────────┘      └─────────────────────┘
```

## Features

- ✅ OpenAI-compatible `POST /v1/chat/completions` and `GET /v1/models`
- ✅ **Streaming** (SSE) pass-through
- ✅ **Tool / function calling**
- ✅ **Reasoning content** preserved across multi-turn tool calls
- ✅ Automatic **image stripping** for text-only models (vision models pass images through)
- ✅ Bearer-token auth + configurable request timeout
- ✅ 50 MB body limit (handles large auto-compressed payloads)
- ✅ Single file, one dependency (`express`), Node 18+
- ✅ Docker & Docker Compose ready

## Quick start

```bash
# 1. Install
npm install

# 2. Configure (optional — sensible defaults work out of the box)
cp .env.example .env
#    edit .env to set your keys

# 3. Run
npm start            # node server.js
npm run dev          # node --watch server.js (auto-restart on edits)
```

The server prints its listen address, upstream URL, and auth status on startup. Test it:

```bash
curl http://localhost:3000/v1/health -H "Authorization: Bearer sk-opencode-proxy"
# {"status":"ok"}
```

## Configuration

All configuration is via environment variables (read from `.env` if present, or the process environment).

| Variable | Default | Description |
|---|---|---|
| `API_KEY` | `sk-opencode-proxy` | Client auth key. Clients send `Authorization: Bearer <this>`. |
| `ZEN_API_KEY` | _(empty)_ | Upstream OpenCode Zen key. Empty ⇒ anonymous (IP rate-limited). |
| `UPSTREAM_URL` | `https://opencode.ai/zen/v1` | Upstream API base URL. |
| `PROXY_PORT` | `3000` | Port the proxy listens on. |
| `REQUEST_TIMEOUT` | `120000` | Upstream request timeout (ms). |

## Supported models

Both **prefixed** (`opencode/…`) and **unprefixed** (`deepseek-v4-flash-free`) names are accepted — some clients strip the provider prefix.

| Client model name | Context window | Vision |
|---|---:|:---:|
| `opencode/deepseek-v4-flash-free` | 1,000,000 | ✗ |
| `opencode/big-pickle` | 200,000 | ✗ |
| `opencode/mimo-v2.5-free` | 200,000 | ✗ |
| `opencode/nemotron-3-super-free` | 204,800 | ✗ |
| `opencode/qwen3.6-plus-free` | 131,072 | ✓ |
| `opencode/minimax-m3-free` | 200,000 | ✓ |
| `glm-5.1` | 202,752 | ✗ |

> To add, remove, or rename models, edit `MODEL_MAP`, `MODEL_CONTEXT`, and `VISION_MODELS` in [`server.js`](server.js).

## Client usage

**OpenAI Python SDK**

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:3000/v1",
    api_key="sk-opencode-proxy",
)
resp = client.chat.completions.create(
    model="opencode/deepseek-v4-flash-free",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(resp.choices[0].message.content)
```

**curl**

```bash
curl http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer sk-opencode-proxy" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "opencode/deepseek-v4-flash-free",
    "messages": [{"role": "user", "content": "Hello!"}],
    "stream": true
  }'
```

**Any OpenAI-compatible CLI / tool**

```bash
export OPENAI_API_KEY=sk-opencode-proxy
export OPENAI_BASE_URL=http://localhost:3000/v1
```

## Docker

```bash
cp .env.example .env          # set API_KEY / ZEN_API_KEY
docker compose up -d          # builds and runs on port 3000
```

Or build and run manually:

```bash
docker build -t opencode-proxy .
docker run -d --name opencode-proxy -p 3000:3000 --env-file .env opencode-proxy
```

## Production (pm2)

```bash
npm ci --omit=dev
pm2 start server.js --name opencode-proxy
pm2 save
```

Put it behind a reverse proxy (nginx/Caddy) for TLS if exposing it publicly.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/v1/models` | List available models |
| `POST` | `/v1/chat/completions` | Chat completions (streaming + tool calls) |
| `GET` | `/v1/health` | Health check |
| `GET` | `/` | Service info |

## Notes & gotchas

- **`reasoning_content` must be passed back** in multi-turn tool calls. If a client strips it, the upstream rejects the request with `"The reasoning_content in the thinking mode must be passed back"`. This proxy forwards it untouched.
- **Reasoning tokens count toward `max_tokens`.** Set `max_tokens` high enough when reasoning is expected, or responses may truncate.
- The upstream may return a slightly different internal model name (e.g. `deepseek-v4-flash` instead of `deepseek-v4-flash-free`) — this is the upstream's name, not a proxy bug.
- The **50 MB body limit** is intentional. Express's default (100 KB) silently 413s on large payloads.

## License

[MIT](LICENSE)

---

<a name="中文"></a>

# OpenCode Proxy（中文）

> 一个为 [OpenCode Zen](https://opencode.ai) 模型提供 **OpenAI 兼容 API** 的反向代理。让任意 OpenAI 客户端直接接入，支持流式、工具调用、推理内容 —— **无需 `opencode` 二进制**。

[English](#opencode-proxy) · **中文**

---

## 这是什么？

一个单文件 Express 代理，把 **OpenAI 兼容** 的 API 请求翻译成对 `opencode.ai/zen/v1` 上游的调用。它负责映射模型名、保留流式 / 工具调用 / 推理内容，并为纯文本模型剥离多模态内容。

和 [kiro.rs](https://github.com/hank9999/kiro.rs) 这类协议翻译代理一样 —— 只做映射和转发，没有子进程、不依赖 CLI 二进制，纯 HTTP。

```
┌──────────────┐      ┌──────────────────┐      ┌─────────────────────┐
│ OpenAI 客户端│ ───▶ │  opencode-proxy  │ ───▶ │ opencode.ai/zen/v1  │
│  (任意 SDK)  │      │  模型映射、流式、 │      │       (上游)        │
│              │ ◀─── │   工具调用       │ ◀─── │                     │
└──────────────┘      └──────────────────┘      └─────────────────────┘
```

## 特性

- ✅ OpenAI 兼容的 `POST /v1/chat/completions` 和 `GET /v1/models`
- ✅ **流式响应**（SSE）透传
- ✅ **工具 / 函数调用**
- ✅ 多轮工具调用中保留 **推理内容**（`reasoning_content`）
- ✅ 纯文本模型自动 **剥离图片**（视觉模型则原样透传）
- ✅ Bearer Token 鉴权 + 可配置超时
- ✅ 50 MB 请求体上限（应对大体积自动压缩负载）
- ✅ 单文件、仅一个依赖（`express`）、Node 18+
- ✅ 开箱支持 Docker / Docker Compose

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 配置（可选 —— 默认值开箱即用）
cp .env.example .env
#    按需编辑 .env 填写你的 key

# 3. 启动
npm start            # node server.js
npm run dev          # node --watch server.js（改动自动重启）
```

启动时会打印监听地址、上游地址和鉴权状态。测试：

```bash
curl http://localhost:3000/v1/health -H "Authorization: Bearer sk-opencode-proxy"
# {"status":"ok"}
```

## 配置项

全部通过环境变量配置（优先读取同目录下的 `.env`，否则读取进程环境变量）。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `API_KEY` | `sk-opencode-proxy` | 客户端鉴权 key，客户端需在 `Authorization: Bearer <key>` 中携带。 |
| `ZEN_API_KEY` | _(空)_ | 上游 OpenCode Zen 的 key。留空则匿名访问（按 IP 限流）。 |
| `UPSTREAM_URL` | `https://opencode.ai/zen/v1` | 上游 API 地址。 |
| `PROXY_PORT` | `3000` | 代理监听端口。 |
| `REQUEST_TIMEOUT` | `120000` | 上游请求超时（毫秒）。 |

## 支持的模型

**带前缀**（`opencode/…`）和**不带前缀**（`deepseek-v4-flash-free`）的名字都能识别 —— 部分客户端会自动去掉 provider 前缀。

| 客户端模型名 | 上下文窗口 | 视觉 |
|---|---:|:---:|
| `opencode/deepseek-v4-flash-free` | 1,000,000 | ✗ |
| `opencode/big-pickle` | 200,000 | ✗ |
| `opencode/mimo-v2.5-free` | 200,000 | ✗ |
| `opencode/nemotron-3-super-free` | 204,800 | ✗ |
| `opencode/qwen3.6-plus-free` | 131,072 | ✓ |
| `opencode/minimax-m3-free` | 200,000 | ✓ |
| `glm-5.1` | 202,752 | ✗ |

> 要增删或重命名模型，编辑 [`server.js`](server.js) 中的 `MODEL_MAP`、`MODEL_CONTEXT` 和 `VISION_MODELS`。

## 客户端用法

**OpenAI Python SDK**

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:3000/v1",
    api_key="sk-opencode-proxy",
)
resp = client.chat.completions.create(
    model="opencode/deepseek-v4-flash-free",
    messages=[{"role": "user", "content": "你好！"}],
)
print(resp.choices[0].message.content)
```

**curl**

```bash
curl http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer sk-opencode-proxy" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "opencode/deepseek-v4-flash-free",
    "messages": [{"role": "user", "content": "你好！"}],
    "stream": true
  }'
```

**任意 OpenAI 兼容的 CLI / 工具**

```bash
export OPENAI_API_KEY=sk-opencode-proxy
export OPENAI_BASE_URL=http://localhost:3000/v1
```

## Docker 部署

```bash
cp .env.example .env          # 填写 API_KEY / ZEN_API_KEY
docker compose up -d          # 构建并运行在 3000 端口
```

或手动构建运行：

```bash
docker build -t opencode-proxy .
docker run -d --name opencode-proxy -p 3000:3000 --env-file .env opencode-proxy
```

## 生产部署（pm2）

```bash
npm ci --omit=dev
pm2 start server.js --name opencode-proxy
pm2 save
```

若对公网暴露，建议前面再加一层反向代理（nginx/Caddy）做 TLS。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/v1/models` | 列出可用模型 |
| `POST` | `/v1/chat/completions` | 对话补全（流式 + 工具调用） |
| `GET` | `/v1/health` | 健康检查 |
| `GET` | `/` | 服务信息 |

## 注意事项

- **多轮工具调用必须回传 `reasoning_content`**。客户端若把它剥掉，上游会报错 `"The reasoning_content in the thinking mode must be passed back"`。本代理原样转发该字段。
- **推理 token 计入 `max_tokens`**。预期有推理时请把 `max_tokens` 设得足够大，否则回复可能被截断。
- 上游可能返回略有差异的内部模型名（如 `deepseek-v4-flash` 而非 `deepseek-v4-flash-free`）—— 这是上游的命名，不是代理的 bug。
- **50 MB 的请求体上限是有意为之**。Express 默认上限（100 KB）会在大负载时静默返回 413。

## 许可证

[MIT](LICENSE)
