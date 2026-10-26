# ADDA 店长助理 · 原工程集成交付

新版已经接回现有 TypeScript 工程，与高级后台共用订单、退款、商品、活动、内容、批准、来源、发布凭证和账号权限。没有用独立 V2 的数据库覆盖原数据；原有活动与业务记录保留在高级工具，新建工作任务自动建立自己的活动与来源关联。

## 直接运行

需要 Node.js 22 或以上版本。交付 ZIP 包含本次源码编译的 `dist/`，先运行不需要安装 npm 依赖：

```sh
npm run demo
```

打开 <http://127.0.0.1:3000/assistant>，点击「进入演示空间」。这是明确标记的合成演示门店，初始没有虚构营收。Web 与 worker 一起启动，Ctrl+C 一起停止。Windows 可以双击 `START-DEMO.cmd`，macOS 可以执行 `sh START-DEMO.command`。旧后台仍在 `/admin`，根路径 `/` 为兼容入口。

用于自己的空白本地门店，先停止演示，再运行：

```sh
npm run start:local
```

账号文件路径会在终端显示，默认是 `data/local-workspace.json.owner.txt`。在本机打开文件查看邮箱和随机密码，再在页面登录。它与演示库分开，菜单、订单和已批准品牌事实均为空；门店初始名称为「待填写门店」，先到「门店资料」确认实际信息。当前本地模式只监听回环地址，不是公网部署。

端口已占用时，macOS/Linux 可以用 `PORT=3002 npm run demo` 或 `PORT=3002 npm run start:local`。本地数据在退出后保留。停止两个进程后备份整个 `data/` 目录；恢复时同时恢复数据库、会话密钥和账号文件，密钥用于来源链接及模型配置解密，不能只复制 JSON 库后重新生成密钥。不要把私有 `data/` 发进源码包。

## 实际使用

「今天」写下目标，系统按目标选择文案、活动方案或经营分析，也可手选。选择语言和商品后，任务先保存，再由 worker 生成。可以离开、刷新，或从「工作任务」继续同一件事。生成失败显示原因，保留任务；不会悄悄替换为模板成功。

在任务里直接编辑标题、正文和行动引导，或填写改稿要求重新生成。英文纯文字不要求图片或孟语复核；选定孟语必须由授权人员完成人工复核，删除语言不能绕过。修改正文、目标、商品、价格或门店事实后，旧确认不可继续用于下载和公开展示。人工复核也绑定当前正文版本。

确认后可以复制正文和顾客入口、下载 Markdown 发布材料，再回填实际帖子地址。下载是人工发布材料，回填标为人工声明，不会显示成平台回执。旧系统只保存散列的旧来源 token 无法反推；本轮新任务的来源地址可以在刷新、服务重启后恢复。

「经营数据」使用原系统指标服务计算，包含原有退款规则。三列订单 CSV：`order_id,paid_at,amount`，金额用正常单位，如 `18.90`，时间带时区，如 `2026-10-18T10:30:00+08:00`。先预览，再确认；沿用相同 POS 来源才进行同源去重。与已有订单冲突时使用高级纠错，不能通过新来源重复记账。退款、会员、复杂订单映射、归因等继续通过高级工具处理。

## 连接模型

默认是明确标记的模板起点，语义理解有限。在「门店资料 → 模型连接」可配置兼容 Chat Completions JSON 的服务基础地址、模型和密钥，保存后测试连接。地址填写到 `/v1` 等服务基础路径，应用补上 `/chat/completions`。支持选择 `max_tokens` 或 `max_completion_tokens`，超时上限为 180 秒。不跟随重定向，拒绝超大、截断、工具调用及非法 JSON 输出；密钥按门店加密保存，不返回浏览器。

连接测试只检查一条固定 JSON 请求，不包含门店资料。只有真实任务生成后才能判断效果。已有 CodeBuddy 服务端配置的高级使用方式继续保留，并在新界面明确标识；用户主动选择模板才会使用模板。

兼容协议依据 [OpenAI JSON 输出说明](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat) 与 [Chat Completions 请求合同](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。JSON 有效不代表业务内容正确；本工程继续执行自己的结构、数字、来源和批准检查。

## 验证和源码

实际命令、退出状态、测试、浏览器证据与打包检查见 [本次验收记录](artifacts/G08/task-assistant-2026-10-18/README.md)。不要把原附件的 40/18 项记录算成本次原工程回归；本轮重新执行原有与新增用例。

源码开发：`npm ci`，修改后 `npm run build`，再启动。`npm test` 运行完整编译回归；`npm run test:tasks` 运行新增任务合同；`npm run test:browser:tasks` 运行新助理原生浏览器用例，浏览器环境安装方式仍是 `npm run test:browser:setup`。`PACKAGE-CONTENTS.json` 给出包内逐文件校验值。

本轮主要模块：`apps/web/src/task-routes.ts`、`apps/web/src/ui/assistant-*`、`packages/domain/src/work-tasks.ts`、`packages/domain/src/content*.ts`、`packages/adapters/src/task-agent.ts`、`packages/adapters/src/compatible-model.ts`、原仓储与 worker，以及本地启动/打包脚本。扩展的存储集合向后兼容，旧业务 ID 和金额不迁移。

## 当前边界与下一目标

这是本地可运行交付。没有上传或替换现有服务器，没有导入原附件 V2 的独立数据库，没有执行真实发布、消息发送或支出。需要实际模型服务凭据、批准的品牌任务与真人孟语复核，才能完成真实模型质量验收；本轮本机假服务测试只证明协议和失败路径。生产 PostgreSQL/事务、支持的生产认证和 OWNER 邀请、真实渠道与客户 UAT 仍沿用项目既有未完成状态。

下一目标是使用获授权的真实模型和门店资料执行任务质量验收；原工程下一业务里程碑仍为 G07 未验收项。实现、验证和恢复位置均已保存在仓库中。

## 2026-10-18 真实模型接入补充

当前本机 `/assistant` 已通过用户授权接入 SeeingLab 的 `gpt-6.1-sol`，连接、生成和同任务改稿均实测通过。凭据仅在本机数据中加密保存，源码包不含密钥；解压到新位置需自行配置模型。DNS 兼容与金额格式校验修复后，173 项应用回归和六项发布门槛通过。证据见 [真实模型接入记录](artifacts/G08/llm-connection-2026-10-18/README.md)。前文 171/22/118 为原交付检查点结果；本次未重跑全部历史浏览器场景。真实门店、真人孟语与客户 UAT 仍未验收。
