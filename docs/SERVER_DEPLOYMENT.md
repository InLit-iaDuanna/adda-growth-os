# ADDA 服务器演示部署

## 2026-10-28 · Agent 驱动的对话与工作台

- **版本**：
  - 发布目录 `/opt/adda-demo/releases/20261027-210320`，服务器上逐一核对了 287 个文件的 SHA-256；
  - 上一版本是 `20261027-205257`（同日首发，之后补了经营对比和文案修正），再往前是 `20261027-181927`；
  - 每次安装前，安装器都会把数据库备份到 `/opt/adda-demo/backups/pre-deploy-*.json`。
- **Agent 配置**：`deploy/set-ai-provider.sh codebuddy` 现在会写入以下配置：
  - `CODEBUDDY_EFFORT=max`
  - `CODEBUDDY_AUTOCOMPACT=1m`
  - `CODEBUDDY_TIMEOUT_MS=300000`
  - `CODEBUDDY_MAX_OUTPUT_BYTES=10000000`
- **worker**：分成回合、任务、模拟器、心跳四条通道，模型调用期间心跳照常发送。
- **演示门店菜单**：负责人通过界面加入了 3 个标注为 Synthetic 的演示商品（180 / 160 / 220 BDT），供收银台和模拟营业使用。品牌资料仍然缺失。
- **真实验收**：证据见 [artifacts/agent-workspace-2026-10-28](../artifacts/agent-workspace-2026-10-28/README.md)。
  - 「嗨」只回复，不建任务；
  - 问生意的回答引用了 67 个数字，全部来自门店数据；
  - 写文案、改稿各用时约 35 秒；
  - 模拟营业由 Agent 设计客流，并补齐了 7 天数据；
  - 收银台结账一单。
- **回滚**：执行 `ln -sfn "$(cat /opt/adda-demo/previous-release)" /opt/adda-demo/current && systemctl restart adda-demo-web adda-demo-worker`。新增字段都是可选的，旧版本会忽略它们。

## 2026-10-28 · 对话式店长助理

- **版本**：
  - 发布目录 `/opt/adda-demo/releases/20261027-181927`；
  - tarball 的 sha256 为 `fd833940b58387fe…`，服务器上逐一核对了 360 个文件；
  - 部署后补丁：`dist/apps/web/src/v2/chat-messages.js`，增加 `{{name}}` 占位符高亮，已核对 sha256。
  - 部署后补丁 2（2026-10-28）：公网 `http://` 地址不是浏览器的「安全环境」，没有 `crypto.randomUUID` 和剪贴板接口，导致发消息、复制文案失败。已为 `client-kit`、`owner-tasks`、`i18n/common` 加兼容实现；同时修正「导入订单」工具卡直接定位到导入表单。补丁前的文件备份在 `/var/backups/adda-demo-patch-before-*.tgz`。补丁后服务器与本机 144 个源文件和编译产物哈希一致。
- **使用指南**：[docs/guide/README.md](guide/README.md)；可直接发给店长的单文件版本是 `docs/guide/店长助理使用指南.html`（用 `python3 scripts/build-guide.py` 重新生成）。
- **备份与回滚**：
  - 上一版本记录在 `previous-release`（`20261027-171507`）；
  - 部署前的数据备份为 `pre-deploy-20261027T181956Z.json`。
- **模型**：AI 提供方仍为 CodeBuddy，使用负责人的订阅，未作改动。
- **真实验收**：证据见 [artifacts/conversation-ui-2026-10-28](../artifacts/conversation-ui-2026-10-28/README.md)。
  - 连接测试返回 200；
  - 第一稿和改稿各用时 21 秒；
  - 简报完成。
- **本机模型地址**：托管服务器不允许把兼容模型地址填成本机回环地址。本地安装如需使用本机模型，请设置 `ADDA_ALLOW_LOOPBACK_MODEL=true`，或使用 local 模式。


## 2026-10-28 · 店长助理接入 CodeBuddy 订阅

- **版本**：发布目录 `/opt/adda-demo/releases/20261027-171507`（服务器时间为 UTC）。上一版本记录在 `/opt/adda-demo/previous-release`，部署前备份为 `pre-deploy-20261027T171532Z.json`。
- **CLI**：`/opt/adda-demo/codebuddy`，固定版本 `@tencent-ai/codebuddy-code@2.164.0`（`npm --ignore-scripts`，锁文件在同一目录）。服务以 `adda-demo` 身份调用它，只开放 `StructuredOutput` 工具。
- **切换模型**：

  ```sh
  bash /opt/adda-demo/current/deploy/set-ai-provider.sh codebuddy deepseek-v4.1-flash   # 用 CodeBuddy
  bash /opt/adda-demo/current/deploy/set-ai-provider.sh offline                         # 退回离线模板
  ```

- **重新登录 CodeBuddy**（登录过期，任务显示 `codebuddy_provider_failed` 时）。服务账号的 shell 是 nologin，必须显式指定 `SHELL=/bin/bash`：

  ```sh
  T="sudo -u adda-demo -H env PATH=/opt/adda-demo/node/bin:/usr/bin:/bin HOME=/var/lib/adda-demo SHELL=/bin/bash tmux -L cblogin"
  $T new-session -d -s login -c /var/lib/adda-demo/codebuddy-login /opt/adda-demo/codebuddy/node_modules/.bin/codebuddy
  $T send-keys -t login Enter     # 信任这个空目录
  $T send-keys -t login Enter     # 选择 Log in via Chinese Site
  $T capture-pane -p -J -t login  # 复制登录链接，在浏览器中打开并授权
  $T kill-server                  # 授权完成后关闭
  ```

- **证据**：[artifacts/G08/codebuddy-server-2026-10-28](../artifacts/G08/codebuddy-server-2026-10-28/README.md)。


## 2026-10-27 · v2 界面与 adda.suiwu.ai

- **版本**：发布目录 `/opt/adda-demo/releases/20261027-001449`，源码提交 `e44ca90`。上一版本记录在 `/opt/adda-demo/previous-release`，部署前数据备份为 `/opt/adda-demo/backups/pre-deploy-20261027T001710Z.json`。服务器上逐文件核对了 340 个文件的 SHA-256，证据见 [artifacts/G10/server-deploy-2026-10-27](../artifacts/G10/server-deploy-2026-10-27/deployment.json)。
- **入口**：`http://107.151.246.46:8088/assistant`（收银 `/staff`、复核 `/review`）。域名入口 `adda.suiwu.ai` 的 Nginx 配置已就绪，在 `/etc/nginx/conf.d/adda-domain.conf`。
- **DNS**：`suiwu.ai` 托管在 Cloudflare。需要添加 A 记录 `adda` → `107.151.246.46`；首次签发证书时请设为「仅 DNS」。
- **证书**：DNS 生效后，在服务器执行：

  ```sh
  certbot certonly --webroot -w /var/www/adda-acme -d adda.suiwu.ai
  bash /opt/adda-demo/current/deploy/install-demo.sh "$(readlink -f /opt/adda-demo/current)"
  ```

  安装脚本检测到证书后，会自动换成 HTTPS 配置（HTTP 跳转到 HTTPS）。续期由服务器上已有的 certbot 定时任务负责。
- **账号**：四个演示账号各有独立的随机密码，保存在 `/etc/adda-demo-access.json`（权限 0600，所有者 root）。重新轮换的命令：

  ```sh
  cd /opt/adda-demo/current && /opt/adda-demo/node/bin/node deploy/rotate-demo-passwords.cjs && systemctl restart adda-demo-web adda-demo-worker
  ```

  该命令会吊销全部会话。`ADDA_HIDE_DEMO_LOGIN=true` 隐藏一键演示登录。
- **事故记录**：首次轮换密码时，脚本以 root 身份重写了数据文件，服务因读不到文件中断了约 3 分钟。已用 `chown` 恢复所有者，脚本也已修复。数据经与备份核对无损失，只有会话被有意清空。
- **回滚**：

  ```sh
  ln -sfn "$(cat /opt/adda-demo/previous-release)" /opt/adda-demo/current
  systemctl restart adda-demo-web adda-demo-worker
  ```

---

## 2026-10-14 首次部署（历史记录）

## 当时的入口和边界

运营：<http://107.151.246.46:8088/admin>（已于 2026-10-27 改为跳转到 `/assistant`）；审核：<http://107.151.246.46:8088/review>；收银：<http://107.151.246.46:8088/staff>。

这是隔离 DEMO 环境：Node HTTP、JSON file-dev 仓储、合成租户、离线确定性 AI。真实外发关闭，WhatsApp 未配置，POS 使用人工 CSV。不要将此次可访问部署解释为 PostgreSQL、真实模型/渠道或 PRODUCTION_READY 验收。当前只提供 HTTP；录入真实客户资料前仍需 HTTPS 和生产能力验收。

账号为 `owner@demo.adda.local`、`reviewer@demo.adda.local`、`cashier@demo.adda.local`，另有 manager 演示角色。服务器部署已将已知的本地演示密码替换为随机密码；密码仅在受限服务器 `/etc/adda-demo-access.json` 中保存并交给负责人，仓库不记录密码。root SSH 密码也未写入源码、发布包或证据。

## 部署组成

- 发布目录：`/opt/adda-demo/releases/20261014-114619`，当前软链接 `/opt/adda-demo/current`。
- 发布包：`/opt/adda-demo/uploads/20261014-114619.tar.gz`，SHA-256 `acb84e5b5decc6c87a5dd7e31e64b48341d2c69a42df7d529eba678eb4dca700`。
- 独立系统用户：`adda-demo`；服务：`adda-demo-web.service`、`adda-demo-worker.service`，已配置开机启动。
- Web 监听 `127.0.0.1:3001`；独立 Nginx 监听 `8088`。原 `80/443` 网站、邮件服务与容器配置未修改。
- 数据：`/var/lib/adda-demo/demo-db.json`，用户 adda-demo、权限 0600。
- 环境：`/etc/adda-demo.env`，root、权限 0600，随机会话密钥、`APP_MODE=demo`、`AI_PROVIDER=deterministic_offline`、`LIVE_EXTERNAL_WRITES=false`。
- Node 固定为 22.23.3 Linux x64，下载 SHA-256 `df450af89261115ef9f9e3830c3eeb2cc9213b63c720b1af623cb5dcbe2e02de`；从 [Node 官方目录](https://nodejs.org/dist/v22.23.3/) 获取并验证，不执行远程安装脚本。运行时完整目录保留原 LICENSE。
- 代码：`deploy/install-demo.sh`、`deploy/bootstrap-demo.cjs`、两份 systemd unit 与独立 Nginx 配置。部署不使用原 Docker 文件的滚动标签。

## 本机绕过 TUN

默认系统路由仍为 `utun10`，没有停用梯子或修改全局路由。SSH 上传通过 `scripts/ssh-direct-macos.py` 的 TCP 套接字绑定 `en0`；绑定失败直接退出，不回退到代理。`IP_BOUND_IF=25` 的定义来自 [Apple 系统头文件](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/netinet/in.h)。服务器的 SSH_CONNECTION 与公网请求记录确认同一直连出口。

在本仓库目录执行（SSH 密码交互输入，不写入命令）：

```sh
ssh -F /dev/null \
  -o 'ProxyCommand=python3 scripts/ssh-direct-macos.py en0 %h %p' \
  root@107.151.246.46
```

普通 HTTP 验证同时绕过系统 HTTP 代理和 TUN：

```sh
curl --interface en0 --noproxy '*' --fail \
  http://107.151.246.46:8088/api/healthz
```

此次上传来自当前工作区，包含此前未提交改动。发布包排除本机数据、凭据、`.env`、node_modules、Git 元数据和历史 artifacts。服务器逐文件验证了 290 个文件的 SHA-256。

## 运维、备份与回滚

以下命令在服务器执行：

```sh
systemctl status adda-demo-web adda-demo-worker --no-pager
journalctl -u adda-demo-web -u adda-demo-worker --no-pager -n 30
systemctl restart adda-demo-web adda-demo-worker
```

已执行 JSON 备份 `/opt/adda-demo/backups/validated-20261014.json` 及其校验文件，并恢复到全新独立路径 `/opt/adda-demo/backups/restored-check-20261014.json`；两者数据完全一致，运行中的数据未覆盖。该验证属于演示 file-dev 恢复，不能作为生产 PostgreSQL 恢复验收。

追加备份时使用全新文件名：

```sh
cd /opt/adda-demo/current
APP_MODE=demo /opt/adda-demo/node/bin/node dist/scripts/backup.js \
  /var/lib/adda-demo/demo-db.json /opt/adda-demo/backups/NEW-SNAPSHOT.json
/opt/adda-demo/node/bin/node dist/scripts/restore.js \
  /opt/adda-demo/backups/NEW-SNAPSHOT.json /opt/adda-demo/backups/NEW-RESTORE.json
```

恢复脚本会覆盖给定目的路径，且保留会话；演练必须指定全新路径。切换真实运行数据前需要停止服务、核对文件和会话策略，当前没有完成生产会话恢复验收。

后续部署使用全新 release 目录，运行仓储始终放在共享 `/var/lib/adda-demo`。此前 release 存在时安装器记录 `/opt/adda-demo/previous-release`；回滚可以重新指向经过验证的旧目录并重启两项服务。当前是此应用的首次部署，没有旧 release 可回滚。关闭本应用可以停止两项服务并移除 `/etc/nginx/conf.d/adda-demo.conf` 后执行 `nginx -t` 和 reload，无需改动原网站配置。

## 实际验证与下一目标

本地锁文件干净安装成功，lint/typecheck/build/unit/integration/e2e/AI 合同、安全扫描与完整 156 项测试通过；原生浏览器 118/118 通过。服务器 Node 22.23.3 的完整编译测试为 156/156、无跳过。直连公网冒烟验证登录、默认密码拒绝、收银导出拒绝、未授权门店 404、缺 CSRF 阻断和演示活动写入；重启后原会话、活动与 worker 心跳正常。另记录真实服务器浏览器的运营/审核/收银及手机视口检查。

准确命令、退出状态、发布清单和截图见 `artifacts/G10/server-deploy-2026-10-14/`。G10 保持 in_progress，下一目标是 G07 顾客声音闭环未验收项；正式上线另需生产数据库与认证/OWNER 初始化、HTTPS、真实 AI/渠道、本地语言和客户 UAT。
