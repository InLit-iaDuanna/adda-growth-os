# CodeBuddy Web ACP 修复证据

日期：2026-09-29（Asia/Shanghai）

## 实际结果

- `npm run typecheck`：退出 0。
- `npm run build`：退出 0。
- `node --test --import tsx tests/codebuddy-provider.test.ts`：6/6 通过，包含 mock SSE parser、隔离 `plan` session、模型/思考级别设置、连接释放和响应体超时。
- `npm run test:unit`：4/4 通过。
- `npm run test:integration`：6/6 通过（沙箱内首次运行因回环监听 EPERM 被取消，沙箱外复跑退出 0）。
- `npm run test:e2e`：3/3 通过（沙箱外运行以允许隔离 HTTP 服务监听回环端口）。
- `npm run test:ai`：30 个离线合同用例通过；这不是实时模型评测。
- `npm run test:ui`：2/2 通过。
- `npm test`：156/156 通过。
- `npm run test:browser -- --dom-harness`：118/118 通过，结果同步在 `../ui-refactor-2026-09-28/browser-checks-dom.json`；该模式是真实 HTTP + DOM 桥，不代替原生 Cookie/导航验收。

## 本机 Web ACP 冒烟

调用配置：`AI_PROVIDER=codebuddy_cli`、`CODEBUDDY_TRANSPORT=web_acp`、`CODEBUDDY_WEB_URL=http://127.0.0.1:64178`、`CODEBUDDY_MODEL=deepseek-v4.1-flash`、`CODEBUDDY_EFFORT=max`、合成 `data_generator` 输入。

- CodeBuddy Web health：HTTP 200，`status=ok`。
- ADDA `/api/healthz`：HTTP 200，报告 `provider=codebuddy-web_acp`、`transport=web_acp`、`model=deepseek-v4.1-flash`、`external_call=true`；WhatsApp 仍 `unconfigured`，外部写入仍关闭。
- ACP 结果：隔离 `plan` session 返回结构化 `{rows: [], notes: [...]}`，`transport_ok=true`、`parse_ok=true`、`schema_ok=true`。
- 实际耗时：78,419 ms；未触发 120,000 ms 超时。
- 请求结束后执行 ACP `DELETE` 释放连接；没有复用用户的 CodeBuddy Web 个人会话，也没有执行外部写入。

## 边界

沙箱内直接访问 `127.0.0.1:64178` 会得到 `fetch failed`，这是执行环境网络隔离；在获得回环访问的命令环境中复跑成功。该成功只证明本机交互式传输和合成 schema 合同，不证明生产模型成本、真人孟语质量、生产数据库、真实渠道或客户 UAT。

## 2026-09-30 真实业务模拟

在同一 Web ACP 传输上执行了可重复脚本：

```bash
ADDA_DEMO_URL=http://127.0.0.1:3001 npm run simulate:live-business
```

脚本真实调用 `content_writer` 和 `agent_planner`，完成内容生成、孟语人工复核、审批、手工导出和增长分析。结果为 `passed`；内容导出仍为 `manual_ready`/`published=false`，指标因 demo 没有订单导入而返回 `needs_input`，没有伪造零值或创建动作。逐步状态、模型会话和延迟见 [业务模拟报告](../ai-business-simulation-2026-09-30/report.json)。
