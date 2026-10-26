# CODEBUDDY_WEB_ACP_2026_09_29 — 交互式模型传输修复

## 目标和用户可见结果

ADDA 在显式 `AI_PROVIDER=codebuddy_cli` 时可以通过本机 CodeBuddy Web 的 ACP/SSE 接口创建隔离会话、流式接收模型输出并在服务端完成原有 JSON/领域合同校验。非交互 CLI 继续可选，离线 provider 和外部写入阻断保持不变。

## 仓库现状与依赖

现有 provider 通过 `codebuddy --print --output-format json` 等待进程结束；在 `max` 模式下可能长时间无输出。CodeBuddy Web 已在本机 64178 提供 `/api/v1/acp`，Node 20 的内置 `fetch` 足够完成 HTTP/SSE 传输，不新增 npm 依赖。

## Progress

- [x] 增加 `web_acp` 配置、服务端 URL/CWD/token 和 demo 默认传输。
- [x] 实现 ACP connect、initialize、隔离 session、plan 模式、模型/思考级别设置、prompt、SSE 解析和连接释放。
- [x] 保留 CLI 路径和角色 JSON/领域 schema 校验。
- [x] 完成构建、单元测试与本机 Web ACP 合成冒烟。
- [x] 在本机合成 demo 通过真实 `content_writer` 和 `agent_planner` 完成业务模拟，并把审批/手工导出和缺失指标状态写入证据。
- [x] 修复 live 内容的权威 `needs_input`、非空文案校验和缺失指标时动作队列约束。
- [ ] 真实模型成本、真人语言验收、生产数据库、POS/渠道凭据和客户 UAT 仍待外部条件。

## 设计与文件路径

- `packages/adapters/src/config.ts`：传输和 Web endpoint 配置。
- `packages/adapters/src/codebuddy.ts`：ACP/SSE 客户端、连接生命周期、输出解析和既有角色合同。
- `scripts/demo.mjs`、`.env.example`、`README.md`：演示启动方式和回退说明。
- `tests/codebuddy-provider.test.ts`：SSE parser 与 Web transport mock 测试。
- `artifacts/codebuddy-web-acp-2026-09-29/`：健康、握手和命令证据。
- `scripts/simulate-live-business.mjs`：demo-only 的真实 AI 业务链脚本。
- `artifacts/ai-business-simulation-2026-09-30/`：内容生成、复核、审批、手工导出和增长分析的逐步报告。

## 实施步骤

1. 保持 `AI_PROVIDER` 语义不变，只增加 transport 选择；默认配置继续 CLI，演示显式选 Web ACP。
2. 连接建立后使用 `mcpServers: []`、`plan` 模式和隔离 cwd；每次请求结束 DELETE ACP connection。
3. 将 `agent_message_chunk` 拼接为原有 JSON 解析输入，任何 HTTP/RPC/超时/输出过大/JSON/schema 失败继续进入阻断错误。
4. 以 mock fetch 覆盖协议解析，再用本机 CodeBuddy Web 做一次不含外部写入的合成请求。
5. 用真实 demo HTTP 路径执行内容与增长业务，验证模型输出仍由服务端合同裁决。

## 验证命令及预期

```bash
npm run typecheck
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:ai
npm run test:ui
ADDA_DEMO_URL=http://127.0.0.1:3001 npm run simulate:live-business
npm test
npm run test:browser -- --dom-harness
```

## 实际验证证据

实际记录写入 `artifacts/codebuddy-web-acp-2026-09-29/`。mock provider 6/6、完整 `npm test` 156/156、DOM harness 118/118；本机 `deepseek-v4.1-flash` + `max` 合成 ACP 调用返回 schema-valid 结果。记录没有把这些结果写成生产模型或渠道验收。

## Surprises & Discoveries

- CodeBuddy Web 的实现接受 `session/new` 的 `cwd` 字段；OpenAPI 文字同时保留旧的 `workingDirectory` 示例，因此客户端使用已验证的 `cwd`。
- 连接建立、JSON-RPC 响应和 notifications 共用 SSE body，不能只读取最后一个 JSON。
- 首次真实内容生成将 `bn_local_review` 错误放进 `needs_input`，而增长分析把指标改写成自然语言；两者都由服务端收紧为权威输入/结构化 observation 后复测通过。
- `max` 模型的内容请求约 99 秒，分析约 15 秒；演示服务必须使用 `CODEBUDDY_TIMEOUT_MS=300000`，否则旧的 120 秒上限会把真实内容调用误报为 timeout。

## Decision Log

- 使用服务端 ACP 而不是把 WebSocket、token 或 CodeBuddy 页面嵌入 ADDA；这样 ADDA 仍能在模型输出后执行租户权限、来源和 schema 校验。
- ACP 会话固定为 `plan`，没有 MCP server；模型可以分析但不能修改项目或执行命令。
- 模型不得自行提升业务状态：正文/字幕/CTA 为空时拒绝，人工复核是独立状态，缺失指标时不得生成动作。

## 回滚与幂等

设置 `CODEBUDDY_TRANSPORT=cli` 即可回到原进程路径；删除 Web 配置不会影响离线 provider。每次请求创建新 connection/session，连接在 finally 释放，不复用个人 Web 会话。

## Outcomes & Next Checkpoint

演示现在使用 CodeBuddy Web 的交互式服务作为模型底座；真实业务模拟报告在 `artifacts/ai-business-simulation-2026-09-30/report.json`，脚本最终返回 `passed`。生产模型、真人语言质量、成本结算、POS/渠道凭据和真实 UAT 仍然是阻塞项。
