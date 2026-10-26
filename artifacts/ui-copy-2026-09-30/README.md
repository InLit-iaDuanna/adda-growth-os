# ADDA UI 文案密度检查 · 2026-09-30

本次只做后台界面文案减法，不改变业务 API、权限、审批、指标计算或外部写入逻辑。

## 改动

- 删除六个工作区标题下的重复导语和侧栏导航副标题。
- 删除首页重复的 Agent 入口、装饰性执行流程和重复运行队列按钮。
- 缩短任务卡说明与旧业务页导语。
- 保留未读取不等于零、只读不发布、权限拒绝、审批和外部写入禁用状态。

## 验证

- `npm run typecheck`：通过
- `npm run build`：通过
- `npm run test:unit`：4/4 通过
- `npm run test:integration`：6/6 通过
- `npm run test:e2e`：3/3 通过
- `npm run test:ai`：30 cases，通过（离线合同测试）
- `npm run test:ui`：2/2 通过
- `npm test`：156/156 通过
- `npm run test:browser -- --dom-harness --output artifacts/ui-copy-2026-09-30/browser-checks.json`：118/118 通过

浏览器检查使用真实 HTTP 路由与隔离合成租户；DOM bridge 不等同于原生 Cookie、导航或生产渠道验收。截图位于同目录 `screenshots/`。
