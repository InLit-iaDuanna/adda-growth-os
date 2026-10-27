# ExecPlan · 对话式店长助理与实时 Agent 过程导图（2026-10-28）

## 目标和用户可见结果
负责人要求：
- 整个交互以对话为主，不再分散到多个页面或窗口；
- Agent 作为底层引擎，用一张相对复杂的「架构/进程思维导图」实时显示它在做什么；
- 界面不出现 CodeBuddy 等底层名称，统一称「Agent」；
- 保持 v2 风格；
- 把没有跑通的流程跑通。

完成后打开 `/assistant`，看到的是一个对话流：
- 每天第一条是今日简报；
- 写文案、做方案、做分析直接在对话里说，改稿也是在对话里继续说；
- 导入订单、待确认、门店资料、校园活动、会员、顾客声音等工具，以卡片形式在对话内打开；
- 每条 Agent 回复都带一张过程导图，节点来自 worker 实际写入的步骤记录，生成过程中实时更新。

## 仓库现状
- 任务在 worker 中执行（`packages/adapters/src/task-agent.ts`）：权限复核、读取已批准的品牌事实和商品价格、按需计算指标、模板骨架、模型起草、结构/数字/优惠校验、事实一致性检查、保存版本、旧确认失效。这些步骤真实存在，只是没有逐步记录下来。
- 日报（`POST /api/reports/daily`）是同步的确定性流程：查询指标 → 规则分析 → 生成最多 3 项待办 → 保存带数据指纹的版本。
- v2 店长端各模块（owner-*、content-review）把内容渲染到 `#view`，由 hash 路由切换页面。

## 设计
1. `packages/domain/src/agent-trace.ts`：定义步骤键（按阶段分为 输入/守护/门店事实/Agent/校验/保存/你）、状态（wait/running/done/need/skip/fail/you）和纯函数更新方法。worker 在关键节点写入 `task.trace`：
   - 领取任务；
   - 读完事实、开始起草；
   - 完成或失败。

   失败时，按错误码定位到具体出错的那一步。
2. 日报生成时同步写入步骤记录，保存在对应的对话消息里。
3. `packages/domain/src/chat.ts`：定义对话线程和消息的类型，以及规则式意图识别（简报 / 工具 / 改稿 / 新任务）。快捷按钮直接带明确意图，不依赖文本猜测。
4. `apps/web/src/chat-routes.ts`：
   - 接口：`GET/POST /api/assistant/threads`、`GET /api/assistant/threads/:id`、`POST /api/assistant/messages`（带幂等键）；
   - 复用任务的创建和排队逻辑，以及日报生成；
   - 改稿时，把上一轮的过程和版本快照存进旧消息。
5. 前端：
   - 新的对话外壳 `chat-page.ts`、`chat-app.ts`、`agent-map.ts`、`chat-styles.ts`、`i18n/chat.ts`；
   - 原有模块作为对话内的工具卡复用；
   - 过程导图用 CSS 分栏树（阶段主干 + 子节点）实现，三种语言都能自动换行；手机上切换为竖排。
6. 界面统一称 Agent；模型设置里的选项改为「Agent（已登录订阅）」等说法。

## 进度
- [x] 步骤记录（领域层 + worker + 排队）
- [x] 对话接口 + 意图识别 + 测试
- [x] 对话前端 + 过程导图 + 三语
- [x] 审计发现的未跑通流程（9 项已修，剩余项见证据 README）
- [x] 测试、浏览器验收、部署、服务器真实验收

## 实际验证证据
- 本机：lint、typecheck 均为 0；安全扫描 clean；`npm test` 191/191；浏览器 18/18，页面错误 0，CSP 违规 0。
- 服务器：发布目录 20261027-181927，逐一核对 360 个文件。真实 Agent 第一稿和改稿各用时 21 秒，各有 18 步记录；简报有 8 步记录。
- 证据：`artifacts/conversation-ui-2026-10-28/`。

## Surprises & Discoveries
- 改稿排队时，旧版本的确认就已经被标记为失效，所以提交时只统计「仍为已批准」的确认会得到 0。现改为统计旧版本上所有已失效的确认。这个问题是浏览器验收发现的。
- Agent 用 `{{name}}` 作占位符，不是 `[name]`，界面两种都要高亮。
- 收银员拥有 `campaign:read`，所以对话接口改为要求 `report:read`。

## 验证
- `npm run lint`、`npm run typecheck`、`rm -rf dist && npm test` 全部退出 0；
- 浏览器验收覆盖对话、过程导图的实时更新、工具卡和三语；
- 在服务器上用真实的 Agent 跑一次「新任务 → 改稿」。

## 回滚
回退本轮提交，并在服务器上切回 `previous-release`。新增的 `chatThreads` / `chatMessages` / `trace` 都是可选字段，旧版本读到时会忽略。
