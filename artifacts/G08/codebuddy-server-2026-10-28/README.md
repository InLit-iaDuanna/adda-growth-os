# 服务器店长助理接入 CodeBuddy 真实模型（2026-10-28）

**结论**：演示服务器上的店长助理已改用负责人自己的 CodeBuddy 订阅生成草稿。我们在服务器上创建了一个真实任务并生成成功，结果仍停在草稿状态，没有批准，也没有发布。这次验收用的是合成演示门店的数据，不代表真实门店的任务质量验收。

## 做法
- 在 `/opt/adda-demo/codebuddy` 安装官方 CLI `@tencent-ai/codebuddy-code@2.164.0`：
  - 固定版本，`--ignore-scripts`，服务器上留有锁文件；
  - 没有使用第三方的「订阅转 API」项目（见 D056）。
- 登录：
  - 在服务器上以服务账号 `adda-demo` 运行 CLI，选「国内站」，负责人在自己的浏览器中完成授权；
  - 凭据只保存在 `/var/lib/adda-demo/.codebuddy`（0700）。
- 切换：
  - `deploy/set-ai-provider.sh codebuddy deepseek-v4.1-flash`，只改环境文件中 AI 相关的几行；
  - `LIVE_EXTERNAL_WRITES=false` 不变。
- 调用方式：
  - 每次调用都是非交互 `--print`；
  - 只开放 CLI 自带的 `StructuredOutput`（按 schema 输出），文件、命令行、联网工具全部关闭；
  - 服务端再按角色 schema 和数字/优惠规则校验一次。

## 第一次失败与修复
第一次真实任务失败，状态如实显示为 `codebuddy_provider_failed`，没有回退到模板。原因是 CLI 2.164 的 JSON 输出格式与适配器不一致：
- CLI 输出的是一组消息，结构化结果在最后一条 `result` 的 `structured_output` 里；
- `--json-schema` 需要 CLI 自带的 `StructuredOutput` 工具，而适配器传的是 `--tools ""`，把它也关掉了。

适配器改为：
- 只开放 `StructuredOutput`；
- 从最后一条 `result` 读取结果；
- `is_error` 和「未登录」按失败报告，并给出明确原因；
- worker 失败时记录错误码。

另补了 3 项测试。

## 验证
- 本机：lint 0、typecheck 0、`npm test` 180/180。
- 服务器：同一门店的任务 27 秒生成完毕，`provider=codebuddy:deepseek-v4.1-flash`：
  - 中、英、孟三语齐全，孟语为 `needs_local_review`；
  - 品牌名和商品用占位符代替，`needs_input` 列出缺失的资料。
- 详见 [validation.json](validation.json)。

## 已知限制
- 演示门店没有已批准的商品和品牌资料，所以草稿是通用邀约。
- 孟语正文混入了一个英文词 "share"，需要本地复核。
- 每日日报正文仍由服务端规则生成，没有调用模型。
- 模型的成本、稳定性和真实门店任务质量都还没有评测。
