# 2026-10-14 直连服务器演示部署证据

部署地址：http://107.151.246.46:8088/admin。当前源码与编译产物已上传并运行；仅 DEMO / file-dev / 离线 AI，外部写入关闭，G10 未完成。

- `local-validation.json`：本地每条实际命令及退出状态，完整测试 156/156，原生浏览器 118/118。
- `browser-checks-native.json`、`screenshots/`：原生本地应用检查，以及真实服务器的浏览器截图。
- `release-manifest.json`、`archive.json`：290 个文件校验值、发布包 hash、排除范围与服务器路径。
- `install-result.json`：远端包和逐文件 hash 校验、部署脚本执行退出 0。
- `server-test-compiled.json`：Linux Node 22.23.3 运行全部 156 项编译测试，无失败/跳过。
- `public-smoke.json`：en0 直连公网健康、随机密码登录、权限/CSRF 拒绝与合成活动持久化，10 项通过。
- `services-restart.json`、`restart-persistence.json`：开机启动、非 root 运行、0600 凭据/数据和重启后会话、活动、worker 心跳。
- `backup-restore.json`：JSON 备份校验，恢复到新路径，数据完全一致，运行文件未覆盖。
- `server-browser.json`：真实公网 origin 的运营、审核、收银和 390px 手机界面；此前两次浏览器检查失败与修正如实记录。
- `.log` 原始输出留在本机（沿用仓库忽略规则），JSON 退出状态与截图可归档。没有 root、模型或平台密钥。

操作、回滚、账号保存位置与边界见 `docs/SERVER_DEPLOYMENT.md`。下一目标：G07 当前顾客声音闭环未验收项；生产缺口见 docs/BLOCKERS.md。
