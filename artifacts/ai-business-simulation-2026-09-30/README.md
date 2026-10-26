# ADDA 真实 AI 业务模拟（2026-09-30）

本目录记录一次在本机合成 demo 租户上的真实业务演练。服务端通过 CodeBuddy Web ACP 调用 `deepseek-v4.1-flash`，`effort=max`；没有使用 deterministic provider，也没有启用外部发送或发布。

## 执行命令

```bash
ADDA_DEMO_URL=http://127.0.0.1:3001 npm run simulate:live-business
```

## 已验证链路

1. `/api/healthz` 确认 `demo=true`、`provider=codebuddy-web_acp`、`external_call=true`。
2. 真实 `content_writer` 生成三语内容包；服务端校验非空标题、正文、字幕、CTA、授权来源和 `bn=needs_local_review`。
3. 审核员完成孟语复核，负责人提交并批准内容。
4. `/api/content/export` 返回 `manual_ready` 且 `published=false`，没有外部渠道写入。
5. 真实 `agent_planner` 读取指标接口；订单未导入时返回 `needs_input` 和 `orders_not_imported`，没有伪造零值或创建动作。

完整 HTTP 状态、耗时、合成 revision/approval/intent ID、模型会话和指标证据见 [report.json](./report.json)。

## 结论边界

这证明本地 demo 的服务端、真实模型、领域合同和人工审批链可以贯通。它不证明生产数据库、真实顾客数据、孟语人员验收或 WhatsApp/POS 实时连接已就绪；这些仍保持阻塞状态。
