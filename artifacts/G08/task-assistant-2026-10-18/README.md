# 店长助理集成验收 · 2026-10-18

本轮在原工程完成持久任务、四入口界面、按语言的纯文字内容、改稿/人工复核/确认、可读下载和发布回填，以及门店普通表单、兼容模型接口、原 POS 导入与指标接通。全部业务验证使用本机隔离合成数据。未更新服务器，未执行真实模型、真实渠道、客户 UAT 或生产数据库验收。

## 实际结果

| 命令 | 退出状态 | 实际结果 |
|---|---:|---|
| `npm test`（修改前基线） | 0 | 156 通过，0 失败、跳过 |
| `npm run validate:release` | 0 | 类型、构建、完整应用回归、安全扫描、AI 合同和规格 fixture 检查均通过，源码集合和哈希在运行期间稳定 |
| 上述门槛中的 `npm run test` | 0 | 171 通过，0 失败、跳过、取消；含新增任务合同 15 项 |
| 上述门槛中的 `npm run test:ai` | 0 | 30 个离线合成合同案例；不是 live 模型质量验收 |
| `npm run lint` | 0 | TypeScript 无错误 |
| `npm run test:unit` | 0 | 单元组通过 |
| `npm run test:integration` | 0 | 集成组通过 |
| `npm run test:e2e` | 0 | HTTP E2E 组通过 |
| `npm run test:ui` | 0 | 原 UI 合同通过 |
| `npm run test:browser:tasks` | 0 | 新助理原生 Chromium 22 项通过；`pageErrors: []` |
| `npm run test:browser -- --output artifacts/G08/task-assistant-2026-10-18/legacy-browser.json` | 0 | 原后台原生 Chromium 118 项通过 |
| `npm run capabilities` | 0 | 从当前有效门槛记录生成能力说明 |

实际工具链为 Node 22.22.0；完整源码哈希、依赖锁、精确命令、时间及逐项退出状态见 [release-validation.json](release-validation.json) 和 [原始门槛记录](../../audit-b01-b05/validation.json)。原始门槛日志保存在 `artifacts/audit-b01-b05/`，并随包交付。单独分组测试包含在完整 171 项中，不能重复相加成覆盖率。

## 新增验证的业务断点

任务创建和生成幂等；A/B 活动、商品和来源隔离；刷新及真实服务重启恢复；英文无图片/孟语依赖；选定孟语不能删掉逃避复核；编辑使旧确认/公开页失效；价格和门店资料变化阻断旧稿；未保存编辑的离开取消保留正文；实际文件下载和人工发布证据分开；跨范围、CSRF、撤权；两个 worker 不双重领取；调用期间改价丢弃过时结果；超时/重定向/截断/错误 JSON 不回退模板；密钥不在 API 或数据库明文中；金额整数转换、原导入去重、预览口径变更和已有订单冲突阻断；经营分析摘要来自指标服务且不能被编辑篡改。

空白 local 初始化和重启测试证明账号随机、原账号不重置、无菜单/订单/已批准品牌事实。默认演示入口另外提供显式合成示例资料，空白 local 不调用该示例脚本。

## 浏览器证据

[新助理报告](task-browser.json)、[原后台报告](legacy-browser.json)。截图位于 [screenshots](screenshots/)：首页、任务成果、375/390px 手机布局。原后台报告明确 `browser_cookie_security_verified=false`，没有把回环 HTTP 导航扩展称为生产 Secure Cookie 验收。

## 打包验证

源码包的 CRC/逐文件 SHA-256、无 `node_modules` 的演示与空店启动、Web/worker、任务生成和导出、重启持久化，以及解压源码的 `npm ci --ignore-scripts` / typecheck / build 结果记录在 [package-smoke.json](package-smoke.json)。归档校验值见同目录 `package.json`（在归档外生成，避免自引用）。必须以这些脚本实际结果为准。

`npm run package:assistant` 与 `npm run verify:assistant-package` 实际退出 0；后者 8 项检查通过。最终包包含这份通过记录，重打后再次执行 ZIP 自身的同一验证。交付包只携带本轮与当前完整门槛证据，历史检查点仍可在原仓库查看。

## 当前边界

22/118 个浏览器场景和 171 项应用测试均不代表真实模型语义质量、真人孟语质量、真实顾客数据迁移、真实渠道发送或生产就绪。独立 V2 的 40/18 项历史结果没有并入本轮计数。原系统旧来源 token 的散列不被反推；旧数据保留，新任务使用新的可恢复入口。当前本地模式不承担多实例生产部署。下一目标见 [交付说明](../../../DELIVERY.zh-CN.md)。
