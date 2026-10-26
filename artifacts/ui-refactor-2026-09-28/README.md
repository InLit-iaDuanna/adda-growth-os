# ADDA 后台信息架构重构验证

日期：2026-09-29

本目录记录本轮后台工作区重构的本地验证。数据和 HTTP 测试使用仓库已有的合成/隔离 fixture；没有调用真实模型、真实渠道或生产数据库。

## 已通过

- TypeScript 类型检查和构建。
- 单元、集成、端到端、离线 AI 合同和新增 UI 架构测试。
- `npm test` 的 153 个编译后测试全部通过。
- 本地 headless Chrome SSR 冒烟成功找到首页、增长/客户/数据/现场/审核工作区、品牌入口、页头待审批入口、次级编排页和分析建议标记。
- 最新 SSR HTML 冒烟还确认了活动、内容、反馈、触达和 POS 导入的任务入口标记。

## 浏览器证据

- [browser-checks-dom.json](browser-checks-dom.json)：DOM + 真实 HTTP 桥模式，118 项通过。它覆盖任务对话框提交、错误状态、Escape 焦点恢复、三类角色入口、业务链路和 390/360px 溢出；它不把桥接请求当作原生 Cookie/导航验收。
- [browser-checks-native.json](browser-checks-native.json)：原生 Playwright Chromium，118 项通过，`native_navigation_verified` 和 `native_storage_verified` 为 `true`。同一套检查使用隔离合成租户，未写入真实渠道。
- Playwright 依赖固定在仓库根目录的 `requirements-browser.txt`；`npm run test:browser:setup` 会安装 Python 包并下载 Chromium。没有 `/usr/bin/chromium` 时，脚本自动使用 Playwright 管理的浏览器。

## 相关源码

- `apps/web/src/ui/admin-page.ts`
- `apps/web/src/ui/admin-app.ts`
- `apps/web/src/ui/pages/workspaces.ts`
- `apps/web/src/ui/styles.ts`
- `apps/web/src/ui/ab-workspace.ts`
- `tests/ui-refactor.test.ts`
- `tests/browser_unified.py`
- `requirements-browser.txt`
