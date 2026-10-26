# UI_REFACTOR_2026_09_28 — 后台工作台信息架构重构

## 目标

把后台从平铺业务页面重组为按任务工作的角色化工作台；保留现有 API、权限、审批、指标真实性和外部渠道阻断语义。顾客端 ADDA MATE 不在本轮范围内。

## 实施范围

- 新主导航：首页、增长、客户、数据、现场、品牌；“待审批”改为页头任务入口；旧 hash 页面保留兼容映射。
- OWNER/GROWTH_MANAGER、LOCAL_REVIEWER、CASHIER 使用不同默认工作区。
- 业务页增加任务摘要、单一主 CTA 和分步对话框；队列按状态、下一步、责任人/截止时间、操作展示；原有表单 ID 与服务端接口继续保留。
- Agent 编排从主导航移到首页“分析建议”，完整运行检查器仍受 `report:read` 控制。
- 保留暖纸色/深绿/陶土色主题，降低装饰与信息密度，验证桌面和 390/360px 视口。

## 验证

执行 `npm run typecheck`、`npm run build`、`npm run test:unit`、`npm run test:integration`、`npm run test:e2e`、`npm run test:ai`、`npm run test:ui`、`npm test`、`npm run test:browser -- --dom-harness` 和原生 `npm run test:browser`；证据保存到 `artifacts/ui-refactor-2026-09-28/`。集成和端到端测试使用本地隔离 HTTP 服务；两种 Playwright 模式都覆盖真实业务 API 与合成租户。

## 限制

本轮不迁移生产数据库、不接入真实模型或渠道。若原生浏览器导航仍受环境策略限制，证据必须明确标为 DOM/HTTP 桥测试。

## 审查修复（2026-09-29）

### 目标和用户可见结果

- 无权进入 `/staff` 的审核员看到明确的访问拒绝页，收银表单和入口不显示。
- 活动、内容、触达、反馈、POS 导入从队列打开真正的分步对话框；既有表单 ID、服务端 API、错误状态和审批边界继续生效。
- 品牌拥有独立工作区 hub，旧品牌表单位于 `brand-detail` 内部视图。
- 队列使用服务端活动/工单/触达截止字段；动作刷新后仍停留在当前工作区。
- Playwright 依赖可由仓库脚本安装，原生和桥接浏览器证据可重复生成。

### 仓库现状与依赖

实现仍是现有 TypeScript + Node HTTP + file-dev 仓储；本轮没有改业务 API、权限模型、顾客端或生产数据层。浏览器依赖为 `requirements-browser.txt` 中的 Python Playwright 1.60.0 和 requests 2.32.5，Chromium 由 Playwright 管理。

### Progress

- [x] 角色 fallback、表单权限和访问拒绝状态
- [x] 真实任务对话框、提交反馈、Escape 和焦点恢复
- [x] 品牌 hub、队列截止字段、刷新后路由保持
- [x] 浏览器依赖、原生/DOM 桥回归和证据归档
- [x] 文档、TASKS、阻塞项和决策记录更新

### 设计与文件路径

- `apps/web/src/ui/admin-app.ts`：路由兼容、权限 fallback、任务对话框、队列映射。
- `apps/web/src/ui/admin-page.ts`、`apps/web/src/ui/pages/workspaces.ts`、`apps/web/src/ui/pages/brand.ts`：工作区壳层和品牌详情页。
- `apps/web/src/ui/styles.ts`、`apps/web/src/ui/ab-styles.ts`：任务卡、对话框、访问拒绝和响应式样式。
- `tests/browser_unified.py`、`tests/ui-refactor.test.ts`、`requirements-browser.txt`：浏览器与架构测试。
- `artifacts/ui-refactor-2026-09-28/`：实际验证结果和截图。

### 实施步骤

1. 修复 `/staff` fallback 与 cashier 表单权限判定，并增加 `access-denied` 视图。
2. 把原表单节点临时迁入任务 dialog，提交成功由 `adda:action-success` 推进步骤，关闭时恢复节点和监听器。
3. 增加品牌 hub、队列字段映射和刷新路由保持。
4. 固定 Python Playwright 依赖，原生浏览器缺少系统 Chromium 时自动使用 Playwright 浏览器。
5. 重跑全部门槛，写入 JSON/TAP/截图证据。

### 验证命令及预期

```bash
npm run typecheck
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:ai
npm run test:ui
npm test
npm run test:browser -- --dom-harness --output artifacts/ui-refactor-2026-09-28/browser-checks-dom.json
npm run test:browser -- --output artifacts/ui-refactor-2026-09-28/browser-checks-native.json
```

预期：所有命令退出 0；Node 测试无 skipped；两份浏览器 JSON 各 118 项通过，原生模式的导航和存储标记为已验证。

### 实际验证证据

- `browser-checks-dom.json`：118/118，通过；真实 HTTP 桥，不代表原生 Cookie。
- `browser-checks-native.json`：118/118，通过；`native_navigation_verified=true`、`native_storage_verified=true`。
- `validation.json`、`commands.txt`、`repair-2026-09-29.md`：命令和限制的可重启记录。
- `npm test`：153/153，通过；`test:unit` 4/4、`test:integration` 6/6、`test:e2e` 3/3、`test:ai` 30 cases、`test:ui` 2/2。

### Surprises & Discoveries

- 原生浏览器并非必须依赖 `/usr/bin/chromium`；Playwright 管理的 Chromium 可在同一脚本中完成原生导航。
- 操作 `refresh()` 曾把当前旧 hash 路由重置到默认首页，导致详情动作后的按钮不可见；现在仅在会话首次建立或 logout 后选择默认页。
- 审核页是任务收件箱，审核动作需先从收件箱进入内容详情；测试已按新信息架构调整。

### Decision Log

- 保留 Python harness 而不新增第二套 JS 测试框架，因为现有脚本已覆盖业务链路、HTTP 桥和截图；用锁定 requirements 与 setup script 解决可复现安装。
- 对话框复用原表单节点，避免复制表单和重复实现 API/权限校验；关闭时恢复 DOM 并清理临时监听器。
- 生产 PostgreSQL、真实模型、外部渠道和客户 UAT 继续标为阻塞，不因本地浏览器通过而改变交付等级。

### 回滚与幂等

所有 UI 变更可按文件回滚；服务端 API 和仓储数据结构未迁移。任务 dialog 只移动现有 DOM 节点，关闭后按原顺序恢复；Playwright 测试使用隔离 fixture，退出时终止服务，不写生产数据。

### Outcomes & Next Checkpoint

审查的四项 UI 阻断已修复并通过 118 项原生/桥接浏览器检查。下一检查点是把本轮 UI 证据交给产品/客户 UAT，并继续处理项目既有生产数据层、真实渠道和受控初始化阻塞；当前仍不得标记 `PRODUCTION_READY`。

### 2026-09-30 文案密度检查点

- [x] 移除六个工作区导语、导航副标题、重复操作提示和首页装饰性流程文案。
- [x] 保留未读取不等于零、审批/权限、只读不发布、外部写入禁用等业务边界。
- [x] 保留原表单 DOM ID、API、权限和旧 hash 兼容。
- [x] 证据写入 `artifacts/ui-copy-2026-09-30/`；DOM 浏览器检查 118/118，通过。

本检查点只改界面文案和无用样式，不改变业务状态或外部写入逻辑。下一步仍是产品/UAT 复核，生产数据库、真实模型评测和真实渠道阻塞保持不变。
