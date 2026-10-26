# SeeingLab 真实模型接入记录

2026-10-18 用户在当前对话提供服务地址与密钥，授权接入当前本机助理。`https://seeinglab.top/v1` / `gpt-6.1-sol` 已保存至当前演示门店；API 密钥加密保存在被忽略的本机数据，未进入此证据目录或源码包。

实际完成：真实模型列表 200、JSON 协议探测 200、界面连接测试成功；真实生成考试周英文草稿，再在同一任务改稿为 `Study Break, Tea Time` / `Bring a friend.`，正文按要求缩短且不含价格。首次生成、改稿的版本与哈希分别见 `first-generation.json`、`revision-generation.json`；实际画面见 `live-revision.png`。保持待确认，没有批准或发布。

修复模块：`packages/adapters/src/compatible-model.ts` 对 DNS 候选进行筛选，实际连接只能使用允许地址；`packages/adapters/src/task-agent.ts` 对相同金额的小数格式作字符串规范化，并去掉将内部 minor units 当成零售价的允许项，提示词增加服务端格式化价格。对应反例在 `tests/task-assistant.test.ts`。

实际命令和结果：

- `npm run test:tasks`：17/17，exit 0；此前一次编译类型错误为 exit 2，修复后重跑。
- `npm run typecheck`、`npm run security:scan`：exit 0。
- `npm run validate:release`：exit 0，source_stable=true；173/173，0 skipped/failed/cancelled，六项门槛均 exit 0。逐项状态和源码哈希见 `release-validation.json`。
- 真实模型操作与离线回归分开记录；`validation.json` 保存实际结果和初次失败，不把模拟模型测试算作真实连接。

当前入口为 `http://127.0.0.1:3002/assistant`。设置在重启后保留。真实门店任务质量、真人孟语复核和客户 UAT 仍待验收；旧高级 Agent 全局 provider、公网服务及营销发送未改变。下一目标是使用获批门店资料完成真实业务任务与人工语言验收。

归档验证：`npm run package:assistant`、`npm run verify:assistant-package` 均 exit 0，ZIP CRC/全部文件哈希、无依赖 demo/local 启动和重启、干净 npm ci/typecheck/build 共 8 项通过。归档中 API 密钥模式与 data 条目均为 0。
