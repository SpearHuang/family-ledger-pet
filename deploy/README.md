# 服务器一键部署说明

后端代码在 `server/`，零 npm 依赖，Node.js >= 18 即可运行。仓库已推送到 GitHub，服务器上直接 clone 就能拿到代码，不需要从本机传文件。

## 服务器现状（已探明）

| 项 | 值 |
|---|---|
| 公网 IP | `47.108.215.105` |
| Web 服务 | nginx/1.20.1 |
| 已备案域名 | `www.spearhuang.cn`（现有公司官网） |
| HTTPS 证书 | Let's Encrypt，SAN 仅 `spearhuang.cn` / `www.spearhuang.cn`，有效至 2027-02-22 |
| **路径冲突** | `www.spearhuang.cn` 的 `/api/` **已被官网机器人 `jiali-ark-website-bot` 占用**（`/api/health` 返回 `{"ok":true,"service":"jiali-ark-website-bot"}`），不可覆盖 |
| 方案 | 复用现有域名与证书，在 www 的 server 块加 `location /ledger-api/` → `proxy_pass http://127.0.0.1:3000/`（尾部斜杠剥掉前缀，后端仍收到 `/api/...`） |

这样**不用申请新子域、不用新证书、不用重新备案**，也不影响官网现有机器人服务。小程序 `API_BASE_URL` 必须填 `https://www.spearhuang.cn/ledger-api`（客户端会再拼 `/api/...`，最终 `/ledger-api/api/...`）；mp 后台 request 合法域名仍只填 `https://www.spearhuang.cn`。

## 一键部署（在服务器上执行，需 root）

```bash
git clone https://github.com/SpearHuang/family-ledger-pet.git /opt/family-ledger
cd /opt/family-ledger
WX_APPSECRET=你的AppSecret bash deploy/install.sh
```

脚本自动完成 6 步：Node 版本检查 → 生成 `.env`（权限 600、强制 `NODE_ENV=production`、关闭联调后门）→ 注册并启动 systemd 服务 `family-ledger-api` → 健康检查 → 生成 Nginx 反代片段并**备份 + `nginx -t` 校验后**插入 www 的 server 块（失败自动回滚）→ reload + 域名验证。末尾还会幂等地安装 `db.json` 每日自动备份（见下方章节）。

可选参数：

```bash
APP_DIR=/opt/family-ledger      # 仓库目录
PORT=3000                      # 后端监听端口（仅 127.0.0.1）
API_DOMAIN=www.spearhuang.cn   # 挂装 include 的域名
API_PREFIX=ledger-api          # 独立路径前缀，避免撞官网 /api/
SKIP_NGINX=1                   # 只起后端，Nginx 自己配
```

幂等：重复执行不会重复插入 include；已有 `.env` 时不覆盖。

### 已部署过一次后的更新 / 修复

仓库更新后（例如修复 Nginx 路径冲突），在服务器上执行：

```bash
cd /opt/family-ledger && git pull
WX_APPSECRET=你的AppSecret bash deploy/install.sh
```

脚本会重写 `/etc/nginx/snippets/family-ledger-api.conf`（覆盖旧片段），重新 `nginx -t` + reload，旧片段的 `location /api/` 冲突自动消失。重跑时已在 `.env` 中的 `ADMIN_TOKEN` 会被保留，不会导致后台密钥丢失。

### 启用后台管理系统

后端自带一个只读数据后台（用户、账目统计、家庭共享、CSV 导出），直接聚合 `db.json`，不需要 MySQL。启用只需 `.env` 里加一个密钥：

```bash
cd /opt/family-ledger && git pull
KEY=$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))')
grep -q '^ADMIN_TOKEN=' server/.env || echo "ADMIN_TOKEN=$KEY" >> server/.env
systemctl restart family-ledger-api
curl -s -o /dev/null -w "admin=%{http_code}\n" http://127.0.0.1:3000/admin
```

访问 `https://www.spearhuang.cn/ledger-api/admin` 输入密钥登录。密钥**不要写进仓库或本文档**，只保存在服务器 `.env`（权限 600）与本地密码管理器。未配置密钥时入口返回 503，不会暴露任何数据。接口清单见 [`server/README.md`](../server/README.md) 第七节。

## 每日自动备份（db.json）

账本权威数据只有 `server/data/db.json` 一份文件，务必每日备份。在服务器上执行一次即可启用（需 root）：

```bash
cd /opt/family-ledger && git pull
bash deploy/install-backup.sh
```

脚本会创建备份目录、写入 `/etc/cron.d/family-ledger-backup`、确认 cron 守护进程运行，并**立即跑一次备份**验证。重复执行幂等，不会产生重复定时任务。

| 项 | 值 |
|---|---|
| 执行时刻 | 每天 03:17（避开整点与记账高峰，可用 `CRON_HOUR` / `CRON_MIN` 调整） |
| 备份目录 | `/var/backups/family-ledger`（权限 700，**仓库外**，不会进 git） |
| 文件命名 | `db-YYYYMMDD-HHMMSS.json.gz`，权限 600 |
| 保留策略 | 7 天（`KEEP_DAYS`，按文件修改时间轮转） |
| 任务文件 | `/etc/cron.d/family-ledger-backup` |
| 运行日志 | `/var/log/family-ledger-backup.log` |

脚本 `deploy/backup-db.sh` 三个用法：

```bash
bash deploy/backup-db.sh list                 # 查看已有备份与占用
bash deploy/backup-db.sh backup               # 立即再备份一次
bash deploy/backup-db.sh restore db-20261212-214128.json.gz   # 从某份备份恢复
```

安全设计：备份前先校验源文件是合法 JSON，失败立即退出且**不删除任何旧备份**；gzip 产物落盘前会再解压校验一次，用 `mv` 原子替换；服务端写盘本身是 `rename` 原子替换，所以 `cp` 读到的必定是完整快照。

**恢复必须走脚本，不要自己 `cp`**：运行中的服务在内存里缓存了 `db`，直接覆盖文件会被进程下一次写操作覆盖回去。脚本会自动先停 `family-ledger-api`、把当前数据另存为 `db.json.before-restore.*`、再覆盖并重启服务。恢复前可在后台 `用户/账目统计` 页面核对恢复后的数据。

`deploy/install.sh` 已在末尾幂等集成备份安装，因此全新部署也会自动带上每日备份。

## 首次接入前置条件

### 1. 把部署公钥加到服务器（否则 SSH 登录会被拒）

当前部署用本机密钥 `~/.ssh/id_ed25519`，公钥为：

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOuogFmZ5FkFDZDxzYo6tFQeyUz5a35BxnQ/wWIKzoJ+ workbuddy-server
```

指纹：`SHA256:CGs3mIWthr69GItP1KDP/quWyUW0OeMW1Hq52ysXqsw`

在服务器上（阿里云 ECS 可用「远程连接 VNC」或「云助手/发送命令」，无需 SSH）执行一次，**用你希望 AI 登录的那个用户**（通常是 root）：

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
echo 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOuogFmZ5FkFDZDxzYo6tFQeyUz5a35BxnQ/wWIKzoJ+ workbuddy-server' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

或走阿里云控制台：ECS → 实例 → 密钥对 → 绑定密钥对（需重启实例生效）。

> 安全组还需放行 TCP 22（当前已放行）。授权完成后告诉我登录用户名，我会先测连通再部署。

### 2. 获取微信 AppSecret

AppSecret 是 AppID `wx35b9c4c5213772b6` 配套的**开发者密码**，服务端用它调用微信 `code2Session`，把 `wx.login` 返回的 code 换成 openid 以识别用户。它不是小程序前端能用的东西，**只能放服务器 `.env`**。

获取路径：微信公众平台 `mp.weixin.qq.com` → **开发管理 → 开发设置 → 开发者密码(AppSecret)** → 管理员微信扫码 → 「生成 / 重置」→ **立刻复制保存**（只显示一次，关闭后需重置才能再看）。

注意：
- 必须确认是**小程序** `wx35b9c4c5213772b6` 的 AppSecret，不要拿公众号/开放平台的。
- 「重置」会使旧值立即失效，如果公司其他系统（含云开发、第三方平台）在用同一个，先确认影响。
- 拿到后可直接给我（我写进 `.env`，权限 600 且不进 git），也可自己在服务器上执行 `WX_APPSECRET=xxx bash deploy/install.sh`。

## 部署后还要做的 3 件事

1. **mp 后台**：微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名，添加 `https://www.spearhuang.cn`。必须已备案、有效证书、TLS 1.2+，不能用 IP。
2. **小程序端**：`utils/api-config.js` 已填 `const API_BASE_URL = 'https://www.spearhuang.cn/ledger-api';`（留空 = 纯本地模式）。**必须带 `/ledger-api`**，直接填域名会撞上官网机器人。改完重新编译、真机预览验证。
3. **迁移存量数据**：云开发控制台导出 `user_states`、`families`、`family_records` 三个集合到 `server/migration/`，然后
   ```bash
   cd /opt/family-ledger/server
   node migrate.js --dry-run && node migrate.js
   ```
   同一 AppID 下 openid 不变，老用户账本无缝平移。

## 运维速查

```bash
systemctl status family-ledger-api
systemctl restart family-ledger-api
journalctl -u family-ledger-api -f
curl -sk https://www.spearhuang.cn/ledger-api/api/health   # 自建后端
curl -sk https://www.spearhuang.cn/api/health               # 官网机器人，应保持原样
```

- 数据文件：`/opt/family-ledger/server/data/db.json`（JSON 持久化）
- 每日备份：`bash deploy/backup-db.sh list` / `tail -30 /var/log/family-ledger-backup.log`（安装见上方「每日自动备份」章节）
- Nginx 片段：`/etc/nginx/snippets/family-ledger-api.conf`
- 原配置备份：`*.bak.family-ledger`
- `.env` 含 AppSecret，已加入 `.gitignore`，切勿外泄

## 如果让 AI 代为部署

需要提供：**SSH 登录方式**（用户名 + 密码/密钥，或确认 22 端口可从外部连）与 **微信 AppSecret**。当前环境只有 HTTP 代理出网，直连 SSH 22 端口超时，也没有任何登录凭据，因此无法远程登录服务器执行部署。
