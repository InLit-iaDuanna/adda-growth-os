# 2026-09-25 当前检查点

本次完整源码和验证范围见 [UNIFIED_HANDOFF.md](UNIFIED_HANDOFF.md)。共享多端 UI、实际 HTTP 链路、后台只读编排与当前安全回归已实施，不再把这部分标为仅方案。

新增环境限制：npm registry DNS 失败，未验证锁版本干净安装；实际使用预装真实编译工具。浏览器原生导航被环境策略阻断，仅执行 DOM + 真实 HTTP 桥模式的交互检查；不冒充 Cookie/同源/存储/原生导航验收。

# 2026-09-29 后台信息架构重构检查点

本轮工作区导航、角色默认入口、任务队列、分步对话框和 Agent 次级入口已写入现有前端。`npm run typecheck`、`npm run build`、`npm run test:unit`、`npm run test:integration`、`npm run test:e2e`、`npm run test:ai`、`npm run test:ui`、完整 `npm test` 和两套 Playwright 浏览器检查均通过；准确命令、退出状态和证据见 [UI 重构证据](../artifacts/ui-refactor-2026-09-28/)。

Playwright 已固定在 `requirements-browser.txt`，通过 `npm run test:browser:setup` 安装。`browser-checks-native.json` 记录原生 Chromium 118/118 通过，包含真实导航、会话存储、角色默认页、审核员 `/staff` 拒绝、任务对话框提交/错误/ Escape/焦点恢复和 390/360px 无横向溢出；`browser-checks-dom.json` 记录同一链路的真实 HTTP 桥模式。

原复审记录保留在 [review-2026-09-29.md](../artifacts/ui-refactor-2026-09-28/review-2026-09-29.md)；其中的四项发现已由 [repair-2026-09-29.md](../artifacts/ui-refactor-2026-09-28/repair-2026-09-29.md) 修复并复测，不再作为当前 UI 合并阻断。

# 2026-09-30 UI 文案密度检查点

工作区导语、导航副标题、重复 CTA 说明和 Agent 装饰性流程文字已移除；缺失、权限、审批和外部写入边界仍保留。`npm run test:ui`、`npm test` 和 DOM 浏览器检查均通过，证据见 [UI 文案证据](../artifacts/ui-copy-2026-09-30/)。本次没有新增阻塞；生产数据库、真实模型/成本评测、真实渠道和客户 UAT 的既有阻塞继续有效。

以下原项目内部生产缺口仍有效，与本轮完成范围明确分开。

# 尚未完成的交付能力

当前交付限于离线原型。最新测试数量、源码哈希和证据统一见 [能力记录](CAPABILITIES.md)，不在多份文档手工维护。

## 内部研发

- PostgreSQL 适配器、生产事务和迁移尚未实现。Docker 可用也不能替代这些开发工作。
- worker 已支持 maintenance 与持久化只读 control run，后者已验证并发、取消和进程中断恢复。真正业务发送、最终发送前重验、外部成功但本地无回执时的恢复与对账尚未接通。
- CodeBuddy 已通过显式开关接入内容写作、同步 Agent 路由和持久化后台 control-run worker；provider 可用服务端 Web ACP/SSE（默认演示传输）或非交互 CLI，claim/commit 在文件锁外调用并带 Schema、冻结证据、截止时间、权限与取消重查。Web ACP 本机合成冒烟已通过，但仍缺模型成本结算、真实任务评测、人工语言验收和真实凭据联调。默认未显式开启时仍使用离线确定性 provider；本地 ACP 通过不代表生产模型或渠道验收。
- 2026-09-30 已在本地合成 demo 用 `deepseek-v4.1-flash`/`max` 完成真实业务模拟：内容生成、孟语复核、审批、`manual_ready/published=false` 导出，以及缺失订单输入时的增长分析 `needs_input`。证据见 [真实 AI 业务模拟](../artifacts/ai-business-simulation-2026-09-30/)。该结果仍不解除生产数据库、模型成本/可靠性、真人孟语验收、真实 POS/渠道凭据和客户 UAT 阻塞。
- 缺受控的生产 OWNER 创建/邀请入口。演示界面已覆盖主要本地操作，但生产环境仍不能独立完成约定业务流程。
- 触达失败或未知结果会保守保留额度；尚无人工对账及释放预算的界面。不能用新请求键强行重发。

## 外部资料和联调

在内部能力完成后，仍需客户批准的品牌/菜单/素材、POS 样本及来源完整性约定、同意文案、本地语言复核人、WhatsApp 账户和获批模板、明确许可的测试接收人、部署环境及 UAT。

这些外部条件不解释或替代上面的内部研发缺口。没有真实发送或客户验收证据时，不标记 LIVE_CHANNEL_ACCEPTED 或 PRODUCTION_READY。

## 本轮验证范围

B01–B05 和验收记录 A01 使用合成数据、HTTP/仓储及临时工程测试；用户只提供审查 Markdown，未附原始脚本，因此这里保存的是新增等价反例。修复前和修复后记录见 `artifacts/audit-b01-b05/`，前两轮证据保留。

该 B01–B05 验证命令使用已有 node_modules，未验证干净依赖安装；命令本身没有运行浏览器点击流程、生产数据库、真实模型或真实渠道。既有备份/性能记录仅说明当时的合成 JSON 恢复与单进程计算结果。

## 2026-09-23 本地界面复审

独立的 [项目复审报告](../reports/PROJECT_REVIEW_2026-09-23.md)记录了 Computer Use 对九个后台模块、顾客流程和手机视口的操作；本轮 CodeBuddy CLI 业务运行时和四角色合成证据分别见 [G04](../artifacts/G04/codebuddy-runtime.json)、[G04 角色报告](../artifacts/G04/codebuddy-roles.json) 与 [G08](../artifacts/G08/codebuddy-agent-runtime.json)。这些记录不构成真人孟语验收、真实渠道发送、生产数据库或客户 UAT 的证据。最新自动化门槛见 [验证记录](../artifacts/audit-b01-b05/validation.json)。

## 2026-10-14 服务器演示部署检查点

服务器和独立 DEMO Web/worker 已可访问，当前阶段不再缺演示服务器。上传与验证通过 en0 直连绕过 TUN；本地 clean npm ci、全部156项测试、原生浏览器118项及服务器全部156项编译回归通过。公网默认演示密码已禁用，使用随机演示密码。重启持久化和 JSON 备份恢复到新路径通过。准确记录见 [部署证据](../artifacts/G10/server-deploy-2026-10-14/README.md)。

这不解除生产数据库/事务、支持的生产认证与受控 OWNER 初始化、真实发送与对账 worker、真实 AI/成本评测、品牌/POS/渠道授权、本地语言与 UAT 的现有阻塞。当前入口只有 HTTP；正式客户资料使用仍需 HTTPS 配置和生产能力验收。没有服务器模型或渠道凭证，保持明确离线/manual/unconfigured 状态。G10 继续 in_progress；下一目标 G07 顾客声音闭环当前未验收项。

## 2026-10-18 店长助理集成

原工程仍在，因此缺原源码不再是本轮阻塞。新助理与旧后台共用仓储，新增任务不覆盖旧实体；实现、验证和交付见 [本轮说明](../DELIVERY.zh-CN.md)。本机假模型服务只检查协议和失败路径；实际模型凭据、批准品牌任务、真人孟语复核及客户 UAT 继续 external_blocked。生产数据库/事务、生产认证/受控邀请、业务发送与对账的既有缺口保持有效。本轮不更新服务器。
## 2026-10-18 用户授权的 SeeingLab 接入

用户已提供当前本机助理所需的服务凭据，模型列表和真实 JSON 连接探测已通过；凭据缺失不再阻塞当前门店的助理接入。配置只作用于本机 `/assistant`，公网部署和旧高级 Agent 的全局 provider 不变。真实门店任务质量、真人孟语复核、成本/可靠性评测及客户 UAT 仍未验收；一次连接或合成草稿不能解除这些项。实际结果见 `artifacts/G08/llm-connection-2026-10-18/`。

## 2026-10-27 v2 三语界面

孟加拉语界面文字（导航、按钮、提示、错误信息、顾客 H5 新增的说明）由操作员翻译，尚未经过懂孟加拉语的本地审核员签认，按 external_blocked 处理：可以用于演示，不能作为正式上线文案。顾客 H5 中原有的孟语文案沿用旧版本，没有改写。签认前不得宣称孟语界面已验收。日报正文目前由服务端确定性规则生成，只有中文，不随界面语言切换，属于待实现项而不是外部阻塞。本轮没有部署到演示服务器。
