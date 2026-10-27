# ExecPlan · 服务器店长助理接入 CodeBuddy 订阅（2026-10-28）

## 目标和用户可见结果
负责人要求让服务器上的店长助理接入真实模型，并且使用自己的 WorkBuddy/CodeBuddy 订阅。完成后，在 `http://107.151.246.46:8088/assistant` 新建任务，由 CodeBuddy 生成三语草稿；草稿仍需人工确认，外部写入保持关闭。

## Progress
- [x] 确认已有接入：按门店的模型设置，加上 `AI_PROVIDER=codebuddy_cli` 时 CLI 由 worker 调用。
- [x] 服务器安装固定版本的 CLI 2.164.0（`--ignore-scripts`，锁文件留在服务器）。
- [x] 服务账号登录。终端交互和网页版都没能完成登录：前者收不到按键，后者经隧道传输太慢。最后改用服务器上的 tmux 驱动登录界面，负责人在自己的浏览器里完成授权。
- [x] 部署配置：允许 codebuddy_cli、设置 PATH、提高内存上限，并新增 `set-ai-provider.sh`。
- [x] 第一次真实任务如实失败；修复输出格式适配（只开放 StructuredOutput、读取最后一条 result、is_error 和未登录按失败处理）。按 TDD 补 3 项测试，测试先失败、修复后通过。
- [x] 本机 lint/typecheck 0，测试 180/180；部署后，服务器上的真实任务用 27 秒生成为 ready。
- [x] 修正过期的进度记录（README、TASKS、BLOCKERS、v2 计划、部署手册）。

## Surprises & Discoveries
- CLI 2.164 的 `--output-format json` 输出的是一组消息；`--json-schema` 依赖 CLI 自带的 StructuredOutput 工具，`--tools ""` 会把它一起关掉。
- 服务账号的 shell 是 nologin，在 tmux 里运行必须指定 `SHELL=/bin/bash`。
- 合成演示门店里没有商品和品牌资料，所以草稿使用占位符，并在 needs_input 中列出缺失项。

## 回滚
- 退回离线模板：`set-ai-provider.sh offline`。
- 退回上一版本：使用 `previous-release` 里记录的发布目录；部署前的数据备份保存在 `/opt/adda-demo/backups`。

## 验证与证据
见 `artifacts/G08/codebuddy-server-2026-10-28/`。

## 下一步
负责人提出的「对话为主」交互：店长助理以对话为主，Agent 在底层运行，用实时进度导图展示执行过程。
