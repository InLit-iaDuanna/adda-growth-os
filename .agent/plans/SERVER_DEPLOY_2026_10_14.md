# G10 独立切片 — 服务器演示部署（2026-10-14）

## 目标和用户可见结果
按用户授权，将当前未提交工作区上传到截图所示服务器 107.151.246.46 并启动可访问的 ADDA 演示。上传、SSH 和验收请求绑定物理 Wi-Fi 接口，绕过本机 TUN；不保存截图中的服务器密码。

## 仓库现状与依赖
已读 AGENTS.md、GOAL.md、TASKS.json、G10 及引用规格。现有实现是 Node HTTP / TypeScript / JSON 仓储，并非目标 PostgreSQL 架构。保留既有未提交改动；部署级别只为 DEMO_READY。当前机器无 node_modules/dist，需要锁文件安装与构建。

## Progress
- [x] 检查仓库、部署边界和 TUN 路由。
- [x] 使用 IP_BOUND_IF 验证 en0 直连 SSH banner。
- [x] 只读检查服务器、完成本地安装/构建/回归。
- [x] 上传不含密钥/本地数据的发布包，校验 290 个文件哈希。
- [x] 隔离账号、持久化目录与 systemd 启动 web/worker，验证公网入口。
- [x] 更新证据、部署手册、TASKS 与阻塞记录。

## 设计与文件路径
直连工具 scripts/ssh-direct-macos.py；部署脚本和配置位于 deploy/；证据 artifacts/G10/server-deploy-2026-10-14/。使用独立 release 目录和共享 demo 数据；AI 为 deterministic_offline、真实外发关闭。随机服务会话密钥只保存在服务器受限环境文件。

## 实施步骤
先检查已有服务与端口，避免覆盖。锁版本安装和构建后上传发布包；安装受支持的固定版本 Node（如服务器缺失），配置服务自动启动和反向代理。用隔离合成账号验证登录、角色页面、worker 与持久化；不传本机 CodeBuddy token 或业务数据。

## 验证命令及预期
npm ci --ignore-scripts --no-audit --no-fund；npm run lint/typecheck/build/test:unit/test:integration/test:e2e/test:ai；完整 npm test；服务器 sha256sum、systemctl、HTTP 健康/角色登录及重启后持久化。每项实际命令和退出状态保存至 evidence，失败原样记录。

## 实际验证证据
准确命令与退出状态见 artifacts/G10/server-deploy-2026-10-14/。本地 clean npm ci 与所有列出的门禁退出 0，完整测试 156/156，原生浏览器 118/118；服务器 Node 22.23.3 编译测试 156/156。公网冒烟 10 项通过，重启后会话和活动持久化，worker 心跳正常，备份恢复到独立路径数据相等。默认路由仍 utun10，但上传套接字绑定 en0，服务器连接信息确认直连出口。

## Surprises & Discoveries
sudo -n 不可用。采用 macOS socket 的 IP_BOUND_IF，不修改全局路由或停止梯子；绑定失败直接退出。项目现有 Docker 文件采用滚动标签，此切片使用固定运行时和 systemd，不宣称生产容器验收。服务器已有 suiwu.ai 与邮件服务，因此 ADDA 独立使用 8088。一次 SSH 密码认证瞬时失败，下一次单次尝试成功；未更换 root 密码。浏览器最初使用 localhost Host 出现 ERR_EMPTY_RESPONSE，改用公网 origin 加本地 en0 TCP relay；第二次验证脚本误用已不存在的 page-home 定位，实际 DOM 已登录并展示今日工作台，随后按真实 DOM 验证。

## Decision Log
用户直接授权上传至服务器；现有内部生产缺口使部署限定为隔离演示。没有域名或真实 AI/渠道凭证时记录 external_blocked 并维持显式离线状态。

## 回滚与幂等
每次 release 使用新目录；保留旧 release 和共享数据。启用前检查端口/已有配置；不破坏既有服务。不向仓库写密码、不归档本机 data/、.env 或 node_modules。

## Outcomes & Next Checkpoint
可访问 http://107.151.246.46:8088/admin；发布目录 /opt/adda-demo/releases/20261014-114619，两项 adda-demo systemd 服务已启动/开机启用。随机演示密码仅保存在受限服务器文件并交给负责人。全部运维方式见 docs/SERVER_DEPLOYMENT.md。此次部署切片完成，G10 仍 in_progress。下一目标 G07：顾客声音闭环未验收项；生产数据库、认证与 OWNER 引导、HTTPS、真实 AI/渠道和 UAT 保持未验收。
