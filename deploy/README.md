# 服务器一键部署说明

后端代码在 `server/`，零 npm 依赖，Node.js >= 18 即可运行。仓库已推送到 GitHub，服务器上直接 clone 就能拿到代码，不需要从本机传文件。

## 服务器现状（已探明）

| 项 | 值 |
|---|---|
| 公网 IP | `47.108.215.105` |
| Web 服务 | nginx/1.20.1 |
| 已备案域名 | `www.spearhuang.cn`（现有公司官网） |
| HTTPS 证书 | Let's Encrypt，CN=`www.spearhuang.cn`，有效至 2027-02-22 |
| 方案 | 复用现有域名与证书，在 www 的 server 块加 `location /api/` 反代到本机 3000 端口 |

这样**不用申请新子域、不用新证书、不用重新备案**。小程序 `API_BASE_URL` 填 `https://www.spearhuang.cn` 即可（客户端会拼 `/api/...`）。

## 一键部署（在服务器上执行，需 root）

```bash
git clone https://github.com/SpearHuang/family-ledger-pet.git /opt/family-ledger
cd /opt/family-ledger
WX_APPSECRET=你的AppSecret bash deploy/install.sh
```

脚本自动完成 6 步：Node 版本检查 → 生成 `.env`（权限 600、强制 `NODE_ENV=production`、关闭联调后门）→ 注册并启动 systemd 服务 `family-ledger-api` → 健康检查 → 生成 Nginx 反代片段并**备份 + `nginx -t` 校验后**插入 www 的 server 块（失败自动回滚）→ reload + 域名验证。

可选参数：

```bash
APP_DIR=/opt/family-ledger      # 仓库目录
PORT=3000                      # 后端监听端口（仅 127.0.0.1）
API_DOMAIN=www.spearhuang.cn   # 挂装 include 的域名
SKIP_NGINX=1                   # 只起后端，Nginx 自己配
```

幂等：重复执行不会重复插入 include；已有 `.env` 时不覆盖。

## 部署后还要做的 3 件事

1. **mp 后台**：微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名，添加 `https://www.spearhuang.cn`。必须已备案、有效证书、TLS 1.2+，不能用 IP。
2. **小程序端**：`utils/api-config.js` 改 `const API_BASE_URL = 'https://www.spearhuang.cn';`（留空 = 纯本地模式，不会请求服务器）。改完重新编译、真机预览验证。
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
curl -sk https://www.spearhuang.cn/api/health
```

- 数据文件：`/opt/family-ledger/server/data/db.json`（JSON 持久化，建议定时备份）
- Nginx 片段：`/etc/nginx/snippets/family-ledger-api.conf`
- 原配置备份：`*.bak.family-ledger`
- `.env` 含 AppSecret，已加入 `.gitignore`，切勿外泄

## 如果让 AI 代为部署

需要提供：**SSH 登录方式**（用户名 + 密码/密钥，或确认 22 端口可从外部连）与 **微信 AppSecret**。当前环境只有 HTTP 代理出网，直连 SSH 22 端口超时，也没有任何登录凭据，因此无法远程登录服务器执行部署。
