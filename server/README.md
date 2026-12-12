# 记账猫咪 · 自建后端部署指南

把小程序从微信云开发迁移到自有服务器。Node.js 零依赖，JSON 文件持久化。

> **一键部署**：服务器上执行 `git clone https://github.com/SpearHuang/family-ledger-pet.git /opt/family-ledger && cd /opt/family-ledger && WX_APPSECRET=xxx bash deploy/install.sh`，详见 [`deploy/README.md`](../deploy/README.md)。下方为手工分步说明。

## 一、云开发 → 自建服务对照

| 原云开发 | 自建服务 |
|---|---|
| `cloud.getWXContext().OPENID` | `wx.login` code → `code2Session` → openid → Bearer token |
| `wx.cloud.database()` 集合 `user_states` | `GET/PUT /api/state`，按 openid 隔离 |
| `wx.cloud.callFunction({name:'family'})` | `POST /api/family`，action 路由，返回结构完全一致 |
| `cloud.openapi.wxacode.getUnlimited` | `https://api.weixin.qq.com/wxa/getwxacodeunlimit` |
| `cloud.uploadFile` 云存储 | 落盘 `data/qrcode/`，由 `/api/qrcode/trial.png` 提供 |

**关键前提**：同一 AppID 下，云开发的 `OPENID` 与 `code2Session` 的 `openid` 是同一个值，所以云端数据可以直接平移，老用户无需重新登录、账本不丢。

## 二、目录结构

```
server/
├── server.js          # HTTP 入口、路由、鉴权
├── config.js          # 读取 .env
├── migrate.js         # 云数据导入
├── lib/
│   ├── store.js       # JSON 持久化（串行写 + 原子替换）
│   ├── wx.js          # code2Session / access_token / 小程序码
│   ├── family.js      # 家庭共享全部 action（从云函数迁移）
│   └── admin.js       # 后台统计聚合（只读）
├── admin.html         # 后台管理页面（原生 HTML/JS，零依赖）
├── data/db.json       # 运行时数据（自动生成，已忽略）
├── migration/         # 放云开发导出的 JSON（已忽略）
└── .env               # 密钥（自己创建，已忽略）
```

## 三、本地启动

```bash
cd server
cp .env.example .env     # 填 WX_APPSECRET
node server.js
curl http://localhost:3000/api/health
```

没有 AppSecret 时可用联调模式（**生产环境严禁开启**）：

```bash
WX_DEV_MODE=1 node server.js
```

此时 `code` 用 `dev:任意ID` 即可换到固定 openid `dev_任意ID`，方便在开发者工具里跑通全链路。

开发者工具里需要勾选「不校验合法域名、web-view、TLS 版本以及 HTTPS 证书」，或用 `project.config.json` 的 `setting.urlCheck: false`，才能请求 `http://localhost:3000`。

## 四、部署到服务器

### 1. 环境与常驻

```bash
node -v                  # 需要 >= 18
cd /opt/family-ledger/server
cp .env.example .env     # 填 AppSecret，注释掉 WX_DEV_MODE，设 NODE_ENV=production
npm i -g pm2
pm2 start server.js --name family-ledger-api
pm2 save && pm2 startup
```

`.env` 建议 `HOST=127.0.0.1`（只让本机 Nginx 访问）、`PORT=3000`。

### 2. HTTPS / Nginx 反代（推荐）

> 实际部署请用 [`deploy/install.sh`](../deploy/install.sh)，它会自动生成片段、备份配置、`nginx -t` 校验后再挂装。下面是原理说明。

**重要**：`www.spearhuang.cn` 的 `/api/` 已被官网机器人 `jiali-ark-website-bot` 占用，且证书 SAN 只有 `spearhuang.cn` / `www.spearhuang.cn`（没有 api 子域），所以复用现有域名 + 独立路径前缀：

```nginx
# 加进 www.spearhuang.cn 现有 server { } 块内
include snippets/family-ledger-api.conf;

# /etc/nginx/snippets/family-ledger-api.conf
location /ledger-api/ {
    proxy_pass         http://127.0.0.1:3000/;   # 尾部斜杠剥掉 /ledger-api/
    proxy_set_header   Host $host;
    proxy_set_header   X-Real-IP $remote_addr;
    proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_http_version 1.1;
    client_max_body_size 2m;                     # 账本 state 可能较大
}
```

`/ledger-api/api/health` 经反代后到后端仍是 `/api/health`，**服务端路由零改动**，官网 `/api/health` 也保持原样。若用全新域名 `api.yourdomain.com`（自有证书、已备案），则可直接用 `location /api/ { proxy_pass http://127.0.0.1:3000; }`。

### 3. 小程序后台配置 request 合法域名

微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → **request 合法域名** 添加：

```
https://www.spearhuang.cn
```

只填域名，路径前缀不用填。要求：已 ICP 备案、有效 HTTPS 证书（TLS 1.2+）、不能用 IP、不能是 localhost。配置后重新编译/发布小程序才生效。

### 4. 小程序端填地址

编辑 `utils/api-config.js`（仓库中已按实际域名填好）：

```js
const API_BASE_URL = 'https://www.spearhuang.cn/ledger-api';
```

**必须带 `/ledger-api`**，只填域名会撞上官网机器人的 `/api/`。留空则自动降级为纯本地记账（不请求任何服务器）。

## 五、迁移云开发存量数据

1. 微信开发者工具 → 云开发 → 数据库，分别导出 3 个集合为 JSON：
   `user_states`、`families`、`family_records`
2. 放到 `server/migration/` 下，文件名与集合名一致（`user_states.json` 等），支持 JSON 数组或每行一个 JSON
3. 执行：

```bash
node migrate.js --dry-run     # 先看条数
node migrate.js               # 真正导入（幂等，可重复跑）
```

**顺序建议**：先导入 → 本地起服务核对 `data/db.json` → 再在小程序端切换 `API_BASE_URL` → 灰度观察 → 最后在云开发控制台停用环境。保留云函数目录作为回滚参考，不要急着删。

## 六、API 契约

所有响应均为 JSON，除健康检查外都要求 `Authorization: Bearer <token>`。

| 端点 | 方法 | 入参 | 返回 |
|---|---|---|---|
| `/api/health` | GET | — | `{success, appidConfigured, devMode}` |
| `/api/auth/login` | POST | `{code}` | `{success, token, expiresIn}` |
| `/api/state` | GET | — | `{success, state, updatedAt}` |
| `/api/state` | PUT | `{state, updatedAt}` | `{success, updatedAt}` |
| `/api/family` | POST | `{action, ...}` | 与云函数一致：`{success, data}` / `{success:false, error}` |

`/api/family` 支持的 action（与云函数完全相同）：
`createFamily`、`joinFamily`、`getMyFamily`、`leaveFamily`、`updateMyName`、`addRecord`、`deleteRecord`、`getRecords`、`getTrialQrcode`。

## 七、后台管理系统

`db.json` 里已有全部数据，后台直接遍历内存对象做聚合，零依赖、无需数据库。

**启用方式**：在 `server/.env` 里加一项（留空则整个 `/admin` 入口禁用）：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # 生成密钥
echo 'ADMIN_TOKEN=生成的密钥' >> /opt/family-ledger/server/.env
systemctl restart family-ledger-api
```

访问 `https://www.spearhuang.cn/ledger-api/admin`，输入密钥登录。Nginx 无需改动：`proxy_pass` 会剥掉 `/ledger-api/`，页面落到后端 `/admin`。

鉴权设计：密钥只在服务端，用 `timingSafeEqual` 比较；登录成功后下发 `HttpOnly; Secure; SameSite=Strict` 的会话 Cookie（12 小时），后续接口只认服务端内存里的 session，密钥不落到浏览器存储。未登录访问任何统计接口一律 401，未配置密钥时整个入口 503。

| 端点 | 返回 |
|---|---|
| `GET /admin` | 管理页面（静态 HTML，不含数据） |
| `POST /admin/api/login` | 校验密钥、下发会话 Cookie |
| `POST /admin/api/logout` | 注销会话 |
| `GET /admin/api/overview` | 用户数、活跃数、账目数、收支总额、数据文件大小 |
| `GET /admin/api/users` | 用户列表（openid 脱敏、账目数、等级金币、最近记账） |
| `GET /admin/api/user?id=<openid>` | 单用户账目明细与成长信息 |
| `GET /admin/api/stats` | 近 30 天趋势、按月汇总、分类/渠道占比、金额分布 |
| `GET /admin/api/families` | 家庭列表、成员数、家庭账目汇总 |
| `GET /admin/api/export.csv` | 导出全部账目 CSV |

页面包含总览、用户、账目统计、家庭共享四个模块，点击用户行可展开明细。所有渲染做了 HTML 转义，账目备注不会造成 XSS。

**性能边界**：聚合是同步遍历内存对象，当前规模（几万条内）毫秒级；数据涨到几十 MB 后应改为定时预聚合或迁移到 MySQL。

## 八、上线检查清单

- [ ] `WX_APPSECRET` 只在服务器 `.env`，未进 git、未写进小程序代码
- [ ] `WX_DEV_MODE` 已关闭，`NODE_ENV=production`
- [ ] 域名已备案、证书有效、TLS 1.2+
- [ ] mp 后台 request 合法域名已配置
- [ ] `utils/api-config.js` 填的是 https 域名
- [ ] 云数据已导入并核对 `data/db.json`
- [ ] `data/db.json` 每日自动备份已启用（`bash deploy/install-backup.sh`；备份目录 `/var/backups/family-ledger`、保留 7 天，见 [`deploy/README.md`](../deploy/README.md)）
- [ ] 后台 `ADMIN_TOKEN` 只在服务器 `.env`，未进 git；后台入口已登录验证
- [ ] 开发者工具「不校验合法域名」已关掉，真机预览验证过

## 九、回滚与降级

- **服务挂了**：小程序端 `utils/api.js` 请求失败不抛异常，`cloud-sync` 静默降级为纯本地记账，家庭共享会给出明确错误提示，不会出现白屏或崩溃。
- **要回退云开发**：把 `utils/api-config.js` 的 `API_BASE_URL` 置空即为纯本地；彻底回退云函数需还原 `utils/cloud-sync.js` / `utils/family-cloud.js` 与 `project.config.json` 的 `cloudfunctionRoot`（git 历史里有）。

## 十、合规提醒

- 自建服务器承载了用户生成内容（家庭名称、成员昵称、账目备注），建议接入微信 `msgSecCheck` 做内容安全检测。
- 之前的审核拒绝原因是「个人主体 + 社交-笔记类目」（UGC 记录与分享），**换服务器不会消除该问题**，家庭共享与全局转发仍在，类目整改需单独处理。
- 按《个人信息保护法》，建议在隐私说明里写明数据存储位置由云开发变更为自有服务器。
