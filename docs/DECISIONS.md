# 决策记录

D001：单一 TypeScript 业务代码库与独立 worker；不从多框架、多微服务开始。
D002：品牌事实、活动、会员、订单和审批为产品资产；七个技能共用这些事实。
D003：V1 第一方数据和人工闭环不依赖社交平台审批；live connector 单独验收。
D004：首个真渠道默认 WhatsApp Business Platform；未具备条件时保持 external_blocked。
D005：不推断完整跨平台归因；未识别部分单列 unknown。
D006：上线前须由甲方提供本地语言复核人；bn 自动翻译不能自行通过发布审核。
D007（G00）：在当前无 Docker/PostgreSQL 的执行环境中先交付可替换的 `file-dev` repository，保持 tenant/store/role 和 API 契约；不把它标记为生产数据库，后续接入 Prisma/PostgreSQL 需重新跑迁移与恢复验收。
D008（G00）：会话 cookie 使用服务端 session + HMAC 签名和 CSRF token；生产必须显式提供至少 32 位 `SESSION_SECRET`，DEMO seed 仅在 `APP_MODE=demo` 或 `test` 下允许。
D009（G01）：Brand Brain 的事实、价格和素材均追加版本并保存 checksum/来源；检索默认 approved-only，价格版本变化会将引用标记 stale，不能沿用旧批准。
D010（G02）：POS 上传先 staging/preview 再 commit；订单和退款以外部 ID 幂等，金额变更形成 correction 历史，指标只使用当前有效版本并保留 complete_through 水位。
D011（G03）：公共来源、会员访问和券均使用高熵不透明 token 的 HMAC hash；扫码/触点不计销售，券只有匹配权威 POS 订单后才产生 verified_coupon 归因。
D012（G04）：内容包采用 deterministic fake provider 作为离线合同测试，bn 默认 needs_local_review；approval 绑定 content hash 与引用，人工导出状态不等同于 published。
D013（G05）：校园合作和推荐只产生可审计台账；报名不等于签到，奖励必须等首次权威订单和退款观察期后人工批准，不自动付款。
D014（G06）：CRM 只使用代码规则计算分群；受众以持久化快照和稳定 seed 分配 treatment/holdout。发送与人工导出都在服务端重新检查联系方式验证、营销同意/退订、频控、当地发送时段、模板批准和预算；无真实连接器时只生成 test outbox 或 `external_blocked`，不伪造送达。
D015（G07）：所有反馈（普通和紧急）都进入有负责人/SLA 的 SupportCase；严重风险只触发人工升级与证据任务，系统不诊断、不承诺赔偿。回复版本 hash、审批和人工执行任务分离。
D016（G08）：控制台只允许白名单指标查询，快照包含 tenant/store、来源记录、截止水位、分母和数据质量；天气/校园数据缺失时显式 needs_input，日报追加版本而不是覆盖历史。
D017（G09）：WhatsApp adapter 默认 manual/unconfigured；live 需要服务端凭证、模板能力、同意、批准 intent、租户 kill switch 和真实回执。超时进入 unknown_delivery，禁止盲目重试；本地 fake transport 不能证明 live acceptance。
D018（G10）：file-dev 只用于当前离线切片；生产 PostgreSQL/Prisma、staging、真实孟语/渠道/UAT 仍是阻塞项。备份恢复必须写入新路径并校验 checksum，性能结果按实测保存，不修改目标自证。
D019（审查修复）：平台级停发开关只能由 `PLATFORM_OPERATOR` 修改；租户 OWNER 的 `integration:manage` 不再隐含平台控制权。
D020（审查修复）：活动 PATCH 按字段鉴权，混合包含未授权字段的请求整体拒绝；`LOCAL_REVIEWER` 不拥有业务审批权限。
D021（审查修复）：内容导出在创建 publication intent 前重新验证内容哈希、活动 revision、价格 version、品牌 revision、素材清单、有效期和发布检查；旧的未绑定审批必须重新审批。
D022（审查修复）：G06 预览、G09 intent 和离线 dispatch 共用 `dispatch-policy`；未验证联系方式、退订/抑制和 holdout 不得进入 pending intent。
D023（审查修复）：指标使用内部会员 ID 和统一 freshness 质量；租约恢复按过期时间及 owner/token fencing；生产 Cookie 显式带 `Secure`。
D024（代码精简）：统一触达参数和营销同意筛选，保留各入口的预算与幂等顺序。删除未调用的指标查询实现，启用 TypeScript 未使用代码检查；不引入新依赖。

D025（N01/N02/N08，替代 D021 的先查后写）：生成时持久化事实绑定；提交沿用该绑定；批准时选定 currentApprovalId 并替代旧审批。导出在 mutate 锁内重新读取、校验、保存 approvalId/payloadHash/内容包快照，响应使用该快照。缺生成事实的旧内容要求重新生成。
D026（N03）：日报及任务必须授权全部门店与证据引用；范围缺失或包含未授权引用则隐藏，不返回裁剪标签后的原总额。tenant-wide job 元数据仅供拥有全部门店权限的报表用户读取。
D027（N04/N05）：HTTP 指标、控制台问数和日报共用 calculateMetrics。逐请求门店核对配置及已知订单来源；缺失与确认零成交分开，混合币种/时区拒绝汇总。
D028（N06/N07）：messageAttempts 与 deliveryIntents 通过统一账本视图计费和频控；pending/accepted/unknown 占用额度，已消费成本冻结。业务去重按活动、会员、渠道；请求键仅控制重放。新显式键可重评未发跳过，历史不覆盖，成功/已预留/未知结果不盲重发。未决或供应商失败的额度待人工核实，不自动退回。修改审批使未发 pending 失效，已可能发送的记录保留。
D029（交付说明）：当前能力只在 docs/capabilities.json 维护范围，由脚本结合实际验证记录生成展示。生产数据层、业务 worker、模型、初始化和客户界面属于内部研发缺口，不能统称等待客户密钥。

D030（B01/B03）：订单业务键用租户、门店、来源、外部编号的 JSON 元组表示。复购、退款、导入和核销复用该身份。新归因在写锁内解析并绑定来源和内部版本记录；修订沿用业务身份。旧歧义记录不归因，已取消或统计期外的同号订单也不得被忽略后猜测来源。
D031（B02）：归因模型升级 primary_source_v2，第一方触点只取支付前七天内最后一次，含上下边界；核验券属于订单证据，不套触点窗口，但核验时间必须不晚于报告 as_of。输出记录窗口和版本。固定七天尚不支持配置。Golden 数据只做格式适配，计算调用同一业务引擎，不再保留第二套算法。
D032（B04/B05）：统一校验显式时区、实际日历日期和有效区间。未传字段采用约定默认值；显式 null 只允许在可选边界；非法输入不被默认值掩盖。保存与审批/执行分别检查，历史脏数据也拒绝。活动可以提前准备导出，但价格和素材必须在当前有效期内。
D033（审查 A01）：验证前后比较完整源文件集合与哈希、锁文件、Node/npm/安装包版本；能力生成复核命令集合和日志哈希。新增文件或验证过程中修改文件都令记录失效。此机制用于证据新鲜度，不构成防篡改签名或干净安装证明。

D034（2026-09-23 可用性复审）：后台采用可操作的响应式九模块工作台，顾客页完成英文/孟加拉语注册、验证、优惠和领券流程；后台中文/英文可切换。界面动作以服务端状态为准，人工导出与操作员留证不得被描述为已外发。
D035（数据与审批复审）：CSV 表头和来源范围先验证再暂存，空文件只有有效表头与明确完整水位才可能确认零成交；已批准活动资料变更重回审批；未排期校园活动不能开放；晚导入的先前订单会阻断推荐奖励。
D036（触达状态复审）：没有 treatment 成员或可确认送达的证据时不能依空集合逻辑标记 `completed`；既有误报在启动迁移时改为 `blocked` 或 `approved` 并记审计事件。无连接器仍明确 `external_blocked`。
D037（CodeBuddy 测试边界）：本机 CodeBuddy CLI 只在单独的合成事实冒烟脚本中调用 `deepseek-v4.1-flash`，请求预留台账保守限制 10000 次；不把模型接入业务运行时，也不将这次短文案测试称为真人孟语评审或真实内容质量验收。
D038（2026-09-23 视觉改版）：后台和顾客页使用暖纸色、深绿与陶土色建立品牌感和层级，移动端导航改为九项网格以保持入口可见；装饰图形仅用于界面层次，不代表甲方已确认的品牌规范，业务状态与事实边界不变。

D039（2026-09-24 前端结构重构）：将后台/顾客页 CSS 与共享 HTML 文档壳从 `apps/web/src/ui.ts` 拆到 `apps/web/src/ui/`；浏览器端行为继续以内联函数运行，保持离线 DEMO、DOM ID、接口和安全边界不变。

D040（2026-09-24 甲方素材）：SUIWU 随物作为母品牌，ADDA 作为子品牌；甲方提供的 JPG 进入本地品牌资源清单，授权范围确认前状态保持 `needs_confirmation`，仅用于界面演示与参考。

D041（2026-09-25 CodeBuddy CLI provider）：真实模型调用采用显式 `AI_PROVIDER=codebuddy_cli` 开关，默认仍为 `deterministic_offline`。CodeBuddy 每次以独立会话、单回合、无工具、超时和输出上限运行；内容写作与增长 Agent 使用不同角色提示词。服务端只把当前租户/门店的冻结批准事实和指标交给模型，并锁定来源、身份、预算、权限和孟语复核状态；JSON 或领域合同失败返回 `external_blocked`/`ai_output_invalid`，不回退成确定性假成功。真实冒烟只使用合成 demo 数据，证据保存在 `artifacts/G04/` 和 `artifacts/G08/`。持久化后台 control-run worker 当时仍保持离线确定性执行，异步 provider bridge 由 D044 完成。

D042（2026-09-26 完整合成测试数据）：新增可重复的 `scripts/seed-complete-test-data.mjs` 与 `npm run data:seed`。生成器从干净 demo seed 构建完整 JSON 仓储，另写 members/orders/refunds CSV 与 manifest；所有记录使用合成租户、固定 demo 账号和明确的 bearer token，外部连接器 kill switch 保持开启。fixture 可以用于本地 UI、HTTP、POS、顾客和 Agent 流程检查，但不能作为客户数据、真实渠道验收或生产初始化。

D043（2026-09-27 导航简化）：工作台侧栏保留全部已授权入口，按工作台、经营、内容、现场、系统分组；隐藏重复的编号和箭头装饰，桌面端取消侧栏内部滚动，移动端继续使用现有菜单按钮和两列入口。此次调整只改变导航呈现，不改变页面路由、权限或业务状态。

D044（2026-09-27 AI 审查修复）：CodeBuddy 结果依次经过进程/JSON、角色 JSON Schema、冻结证据与业务规则校验；`ok` 只表示前述合同通过，不代表人工审核通过。真实 provider 的持久化 control-run 由 worker 在文件锁外调用、在锁内 claim/commit，并在回写时重新检查截止时间、租户/门店权限、取消状态、版本和输出引用；超时、崩溃和撤销只能进入失败或可恢复状态。指标叙述必须由结构化指标引用渲染，模型不能用合法引用包装未经证实的数字。合成 fixture 的素材摘要使用图片字节、来源触点先于事件，收银正向券与 POS 会员一致，客服回复必须先批准再转人工任务。


## D2026-09-25 — Uploaded-source unified implementation

Owner supplied the complete archive. Preserve the implemented TypeScript / native HTTP / JSON file-dev architecture and working domain routes instead of replacing them with a standalone prototype or claiming a Next.js/PostgreSQL migration. UI is split into shared controller, pages, public renderer and a single token library; `/admin`, `/review`, `/staff` are role-appropriate views of the same application.

ADDA is the endorsed sub-brand; SUIWU 随物 is the parent. Preserve original image bytes and both parent slogans, never infer health claims or approve marketing asset rights from UI use.

Read-only control jobs run through persisted evidence snapshots and atomic checkpoints in the existing worker. No async network call or external side effect happens under the file lock. Recheck current membership before each worker checkpoint. Frozen results cannot change metric snapshots or fabricate source references; retry only declared transient failure and never successful upstream nodes. This does not implement a live LLM or delivery worker.

Keep legacy content revision IDs as working-document handles for API compatibility, while storing approved history append-only and rejecting stale editor hashes. One member can claim each offer once; idempotent replay derives and returns the same server-secret bearer, without storing its raw value. Dedupe its business conversion touch event; page views remain separate.

Run all original and new TypeScript tests after tsc compilation and preserve the MJS evidence tests. The archive may include that exact compiled dist for offline startup. Existing lock dependency declarations remain; preinstalled TypeScript 5.8.3 was used because npm ci failed DNS. Browser policy was not disabled: DOM tests use an explicit real-HTTP bridge and are not labeled native E2E. Production readiness remains false.

D045（2026-09-29 后台信息架构重构）：后台主导航固定为首页、增长、客户、数据、现场、品牌；待审批改为页头任务入口，`home`、`growth`、`customers`、`data`、`store`、`brand`、`review` 与旧 hash 兼容。OWNER/GROWTH_MANAGER 默认进入今日工作台，LOCAL_REVIEWER 进入审核收件箱，`/staff` 与 CASHIER 进入现场核验。活动、内容、反馈、触达和 POS 导入入口先打开分步对话框，再进入原业务表单；旧业务页面、DOM ID、API、权限、审批和外部渠道阻断逻辑继续作为唯一事实来源。Agent 只从有 `report:read` 的首页分析建议进入完整只读检查器；顾客端不在本轮范围内。

D046（2026-09-29 浏览器验收）：继续使用现有 Python Playwright harness，新增锁定的 `requirements-browser.txt` 和 `test:browser:setup`，系统 Chromium 不存在时使用 Playwright 管理的 Chromium。DOM 桥结果和原生导航结果分别归档；前者只能证明真实 HTTP/UI 链路，后者才记录 Cookie、存储、导航和移动视口证据。两种模式均只使用隔离合成租户，不把本地通过解释为真实渠道或生产验收。

D047（2026-09-29 CodeBuddy 演示底座）：本地 demo 启动脚本默认继续使用离线 provider；只有显式 `AI_PROVIDER=codebuddy_cli` 才调用本机 CodeBuddy，模型默认 `deepseek-v4.1-flash`。`CODEBUDDY_EFFORT` 可选 `minimal`、`low`、`medium`、`high`、`xhigh`、`max`，当前演示默认 `max`；工具保持禁用、外部渠道写入保持关闭，模型失败仍返回阻断状态。

D048（2026-09-29 CodeBuddy Web ACP 修复）：非交互 CLI 在 `max` 模式可能长时间没有输出，因此 provider 增加服务端 `web_acp` 传输。每次请求通过本机 CodeBuddy Web `/api/v1/acp` 建立独立连接和 session，设置 `plan` 权限、空 MCP 列表、指定模型与思考级别，通过 SSE 收集 `agent_message_chunk` 后仍执行原有 JSON/角色 schema/领域校验；请求完成后释放连接。`CODEBUDDY_TRANSPORT=cli` 保留原路径，默认离线 provider 和真实渠道写入开关不变。Web token 只从服务端环境读取，健康摘要仅显示 endpoint、transport 和 model，不返回 token。

D049（2026-09-30 真实 AI 业务模拟）：模型只能补充草稿字段，缺失输入和指标证据由服务端从冻结业务状态计算。`bn` 人工复核通过 `variant.review_status` 表达，不把模型自行写入的 `bn_local_review` 当成未解决资料；内容正文、字幕和 CTA 为空时拒绝 live 输出。增长分析在指标缺失或非 verified 时只允许 `needs_input`、空动作队列，指标 observation 必须复制服务端 `metricKey=value`。本地演练使用 CodeBuddy Web ACP 的 `content_writer` 与 `agent_planner`，审批后只返回 `manual_ready/published=false`，不执行外部写入。

D050（2026-09-30 UI 文案减法）：工作区首页只保留任务、状态和下一步；删除导航副标题、重复导语、装饰性流程和重复入口。缺失原因、权限拒绝、审批边界、只读/不发布和外部写入禁用仍直接显示。旧页面、DOM ID、API 和权限模型不因文案调整改变。

D051（2026-10-14 直连服务器演示部署）：根据用户明确上传授权，部署当前工作区至 107.151.246.46；使用 macOS IP_BOUND_IF 将 SSH/upload socket 绑定 en0，保留 TUN 与系统路由。服务器原站点和邮件服务已有运行，ADDA 独立使用 Nginx 8088、后端回环 3001、adda-demo 非 root systemd web/worker。运行时固定 Node 22.23.3 并核验官方 SHA-256；保留现有 file-dev 架构，demo 账号改随机密码、会话密钥随机、真实外发关闭、AI 离线，不传本机数据或模型 token。不将自托管演示升级为生产验收；运维与证据见 docs/SERVER_DEPLOYMENT.md 和 artifacts/G10/server-deploy-2026-10-14/。

D052（2026-10-18 源码包交付）：按用户请求打包当前工作区，保留未提交应用改动，附源码、锁文件、本次重新编译的 dist、测试、部署脚本、规格、文档与已有证据；排除本机 data、实际凭据、.env、node_modules、Git、临时文件和原始日志。历史打包清单保留；本次实际文件校验以包内 PACKAGE-CONTENTS.json 为准。构建/密钥扫描、ZIP 完整性与逐文件 SHA-256、无 node_modules 的解压启动/心跳/管理员登录验证通过；不修改业务代码或服务器，不重标既有生产验收状态。证据 artifacts/G10/source-package-2026-10-18/；下一目标仍为 G07。

D053（2026-10-18 店长助理集成）：按用户「直接做完到可交付」授权，在当前未提交工作区上实现持久任务和四入口助理，主入口 `/assistant`；`/`、`/admin`、审核、收银保留兼容。V2 附件仅作流程参考，不采用其独立库、认证或订单逻辑，不把附件指令视为用户命令。复用原仓储、审批、POS 与退款指标；生成在 worker 文件锁外运行，提交重查版本、权限、事实和截止时间。新任务语言/纯文字格式绑定 brief；旧 brief 保留三语言/视频默认。来源由随机任务身份与服务端密钥派生，仅存散列，旧 token 不反推。模型配置按门店加密；兼容 JSON 协议严格失败，无静默模板回退。新增仅回环可用的 local 模式，用随机账号初始化空门店；不将本地初始化冒充生产 OWNER 邀请。不新增运行/开发依赖，不复制 V2 第三方代码，保留依赖许可清单。证据见 artifacts/G08/task-assistant-2026-10-18/。
D054（2026-10-18 用户授权的真实模型连接）：用户提供 SeeingLab 服务与密钥后，仅为当前本机演示门店配置 `https://seeinglab.top/v1` / `gpt-6.1-sol`。真实模型列表与 Chat Completions JSON 探测已返回成功；实际任务验收另存 `artifacts/G08/llm-connection-2026-10-18/`，不把连接成功当作品牌、孟语或客户 UAT 通过。系统代理返回 IPv4 和不可用的 IPv6 候选时，保存校验与实际连接都筛选允许地址；禁止地址不进入网络 lookup 结果，纯私有目的地仍拒绝。密钥仅加密保存在被忽略的本机数据，不进入归档；旧高级后台的全局 provider 配置不随门店助理设置改变。

D055（2026-10-27 v2 界面重建与三语）：负责人确认 v4 视觉稿（深墨绿、柠檬黄、白底，现代简约），要求整体替换旧界面、清理冗余并支持中文、英文、孟加拉语三语且界面统一。前端在 `apps/web/src/v2/` 独立重建，删除旧 `apps/web/src/ui/`、`packages/ui` 和只测试旧界面的测试；后端接口与业务规则不变。`/assistant`、`/staff`、`/review` 和顾客 H5 共用同一套主题、同一个三语切换器和同一份三语词典（每个词条强制三语齐全，合并时拒绝重复，作为不执行的 JSON 嵌入页面）；`/`、`/admin` 302 跳转到 `/assistant`。店长端默认中文，顾客端默认英文，用户选择保存在本机。数字统一用阿拉伯数字，三种语言下的金额和计数显示一致。页面使用按响应生成的 nonce 和严格 CSP，禁止内联 style 属性和 eval。旧的「Agent 编排运行」界面不再保留：其作用已由每日报告（最多 3 项待办）和工作任务覆盖，`/api/control/runs` 保留并由接口测试覆盖。验收与证据见 `artifacts/v2-ui-2026-10-27/`。

D056（2026-10-28 服务器助理改用负责人 CodeBuddy 订阅）：负责人要求在服务器上用自己的 WorkBuddy/CodeBuddy 订阅驱动店长助理，并表示也可以直接接入 CodeBuddy。为此做了以下决定：
- 不部署第三方的「订阅转 API」项目：它没有经过审查，可能违反订阅条款，而且需要再开一个对外的服务。改用已经集成的官方 CodeBuddy CLI。
- 服务器安装固定版本 `@tencent-ai/codebuddy-code@2.164.0`：
  - 安装时 `--ignore-scripts`，服务器上留有锁文件，安装目录对服务只读；
  - 由服务账号 `adda-demo` 登录，负责人在自己的浏览器中完成授权，凭据只保存在该账号的目录里。
- 每次调用都是非交互 `--print`，只开放 CLI 自带的 `StructuredOutput`，文件、命令行、联网工具全部关闭。服务端再做角色 schema 校验和数字/优惠校验。失败时如实标记为失败，不静默回退到模板。
- `deploy/set-ai-provider.sh` 可在离线模板和 CodeBuddy 之间切换。`bootstrap-demo.cjs` 只接受这两种配置，外部写入始终关闭。
- 这次接入不代表模型成本、稳定性、真实门店任务质量或孟语人工复核已经通过验收。
- 证据见 `artifacts/G08/codebuddy-server-2026-10-28/`。

D057（2026-10-28 对话式店长助理与真实过程导图）：负责人要求交互以对话为主、Agent 在底层运行，并用架构/进程思维导图实时显示进度；界面只称 Agent；没跑通的要跑通。具体决定如下：
- `/assistant` 改为对话线程。新增 `chatThreads` 和 `chatMessages`，都是可选字段，旧数据不受影响。
- 简报、新任务、改稿都由消息驱动；原有工作区模块作为对话内的工具卡复用，不再保留左侧页面导航。
- 意图识别使用可解释的规则（作为导图里的「理解意图」一步展示）；快捷按钮直接带明确意图。
- 过程导图只读取服务端写入的步骤：
  - worker 在领取任务、读完事实、完成或失败时写入 `task.trace`，失败按错误码定位到具体出错的那一步；
  - 日报接口同步记录自己的步骤；
  - 改稿时把上一轮的过程和版本快照冻结到旧消息里。
- 前端不模拟进度，只有计时器在本地走动。
- 同时修复了审计发现的问题：
  - CLI 未登录识别；
  - 模型输出约定与 schema 的字段冲突；
  - 孟加拉数字和优惠用词的校验；
  - 日报待办取错；
  - 多份品牌文档事实合并并列出各自出处；
  - 「确认」按钮的显示条件；
  - Agent 订阅的连接测试；
  - worker 心跳提示；
  - 托管环境禁止本机回环模型地址（SSRF）。
- 证据见 `artifacts/conversation-ui-2026-10-28/`。

D058（2026-10-28 Agent 驱动的对话与工作台）：负责人要求对话由 Agent 驱动——不是每句话都触发任务，触发与否按语义判断；Agent 要像熟悉店里情况的员工；过程图像流水线，每个问题不同、可收可放；保留看板等页面；订单由收银端 H5 直接结账产生，不再导入 CSV；去掉内容库、校园活动和演示横条；新增门店管理；Agent 一律用 DeepSeek V4.1 flash 的 max 模式并开 1M 上下文。具体决定如下：
- 自由输入的消息生成一个 Agent 回合（`kind:'turn'`），由 worker 处理，依次为：读取门店全貌（`buildStoreContext`）→ `store_agent` 思考（输出 reply + action + used）→ 把回复中的数字与服务器计算的字段核对 → 执行动作（回答、简报、打开页面、起草或改稿）。打开页面、出简报属于快捷指令，不经过 Agent。没有配置模型时由规则引擎决定，过程记录中如实标为「规则引擎（离线）」；规则引擎的兜底是对话，不是任务。
- 过程记录不再预填骨架：每一步开始时才追加，不需要的步骤不写入。回合和它触发的任务合并成一条流水线显示，完成后默认收起，用户的展开或收起选择会被保留。
- 「经营对比」（近 7 天 / 上 7 天、近 3 天 / 前 3 天、今天 / 昨天同时段）由服务器先算好交给 Agent，让它引用而不是自行计算。回复中凡是不在可信字段（服务器计算或店主批准的数据）里的数字都会被标出；顾客反馈、商品名、员工目标、模型旧输出里的数字不算可信来源。
- 订单写入统一走 `ingestPosOrder`。门店收银台（`register`）、外部收银机推送（`push_api`，Bearer 令牌只存哈希、按订单数限流、可吊销）和模拟器（`simulator`，仅 demo/test 租户可用、每单标记 synthetic）共用同一套校验、去重和修订规则；修订时旧版本被标记为失效。价格由服务器按批准价计算，客户端不能指定。在线连接 2 分钟内有心跳时，视为数据完整到当前时刻。前端已移除 CSV 导入入口，后端接口保留但不再暴露在界面上。
- 门店管理沿用固定角色权限，不做逐项权限开关：负责人可以添加员工、修改角色（不能授予负责人或平台角色）、重置密码、停用或启用账号；不能修改负责人账号，不能修改自己，也不能修改同时属于其他商户的账号；每项变更都会结束对方的会话，并写入审计日志（不含密码）。登录按「邮箱 + 地址」限流。
- worker 拆成多条互不阻塞的通道：回合、任务、模拟器、心跳/维护。CLI 提示词改由 stdin 传入（门店全貌可能超过单个命令行参数 128 KiB 的上限）。服务器配置为 `CODEBUDDY_EFFORT=max`、`CODEBUDDY_AUTOCOMPACT=1m`、超时 300 秒；对话类角色只允许 CLI 方式，且只开放 StructuredOutput 工具。
- 证据见 `artifacts/agent-workspace-2026-10-28/`。
