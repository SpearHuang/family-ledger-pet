#!/usr/bin/env bash
# 记账猫咪自建后端 · 服务器一键部署脚本
# 用法（在服务器上，需 root）：
#   git clone https://github.com/SpearHuang/family-ledger-pet.git /opt/family-ledger
#   cd /opt/family-ledger && WX_APPSECRET=你的AppSecret bash deploy/install.sh
#
# 可选环境变量：
#   APP_DIR=/opt/family-ledger   仓库目录
#   PORT=3000                    后端监听端口（仅本机）
#   API_DOMAIN=www.spearhuang.cn 用于 Nginx include 的域名
#   API_PREFIX=ledger-api        独立路径前缀（官网 /api/ 已被机器人占用，不可覆盖）
#   SKIP_NGINX=1                 不改动 Nginx，只起后端服务

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/family-ledger}"
SERVER_DIR="$APP_DIR/server"
PORT="${PORT:-3000}"
API_DOMAIN="${API_DOMAIN:-www.spearhuang.cn}"
API_PREFIX="${API_PREFIX:-ledger-api}"
SERVICE_NAME="family-ledger-api"
SNIPPET="/etc/nginx/snippets/family-ledger-api.conf"

log() { echo "==> $*"; }
fail() { echo "!! $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "请用 root 执行（或 sudo bash deploy/install.sh）"

log "1/6 检查运行环境"
command -v node >/dev/null 2>&1 || fail "未安装 Node.js，需要 >= 18"
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJOR" -ge 18 ] || fail "Node.js 版本过低：$(node -v)，需要 >= 18"
[ -f "$SERVER_DIR/server.js" ] || fail "找不到 $SERVER_DIR/server.js，请先 git clone 到 $APP_DIR"
echo "    node $(node -v) | 代码目录 $SERVER_DIR"

log "2/6 生成服务端 .env"
mkdir -p "$SERVER_DIR/data" "$SERVER_DIR/migration"
ENV_FILE="$SERVER_DIR/.env"
if [ -n "${WX_APPSECRET:-}" ]; then
    # 重跑本脚本覆盖 .env 时保留已配置的后台管理密钥
    EXISTING_ADMIN_TOKEN=$(grep '^ADMIN_TOKEN=' "$ENV_FILE" 2>/dev/null | head -1 | cut -d= -f2-)
    cat > "$ENV_FILE" <<EOF
WX_APPID=${WX_APPID:-wx35b9c4c5213772b6}
WX_APPSECRET=$WX_APPSECRET
PORT=$PORT
HOST=127.0.0.1
NODE_ENV=production
EOF
    [ -n "$EXISTING_ADMIN_TOKEN" ] && echo "ADMIN_TOKEN=$EXISTING_ADMIN_TOKEN" >> "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    echo "    已写入 $ENV_FILE（权限 600，已加入 .gitignore）"
else
    [ -f "$ENV_FILE" ] || fail "未设置 WX_APPSECRET 且 $ENV_FILE 不存在。用法：WX_APPSECRET=xxx bash deploy/install.sh"
    echo "    沿用已有 $ENV_FILE"
fi
# 生产环境强制关闭联调后门
sed -i 's/^WX_DEV_MODE=/# WX_DEV_MODE=/' "$ENV_FILE" 2>/dev/null || true
grep -q '^NODE_ENV=production' "$ENV_FILE" || echo 'NODE_ENV=production' >> "$ENV_FILE"

log "3/6 注册 systemd 常驻服务 ($SERVICE_NAME)"
cat > "/etc/systemd/system/$SERVICE_NAME.service" <<EOF
[Unit]
Description=JiZhangMaoMi self-hosted API
After=network.target

[Service]
Type=simple
WorkingDirectory=$SERVER_DIR
Environment=NODE_ENV=production
ExecStart=$(command -v node) $SERVER_DIR/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null 2>&1
systemctl restart "$SERVICE_NAME"
sleep 1
systemctl is-active --quiet "$SERVICE_NAME" || {
    echo "--- 服务日志 ---" >&2
    journalctl -u "$SERVICE_NAME" -n 30 --no-pager >&2 || true
    fail "服务未启动成功"
}
echo "    systemctl status $SERVICE_NAME 已 active"

log "4/6 后端健康检查"
node -e "
const http=require('http');
http.get('http://127.0.0.1:$PORT/api/health', function(r){
  let s=''; r.on('data',d=>s+=d); r.on('end',function(){
    console.log('    GET /api/health -> '+r.statusCode+' '+s.slice(0,200));
    if(r.statusCode!==200) process.exit(1);
  });
}).on('error',function(e){ console.error(e.message); process.exit(1); });
" || fail "健康检查失败"

if [ "${SKIP_NGINX:-}" = "1" ]; then
    log "5/6 跳过 Nginx（SKIP_NGINX=1）"
else
    log "5/6 配置 Nginx /api/ 反代"
    command -v nginx >/dev/null 2>&1 || fail "未找到 nginx；可加 SKIP_NGINX=1 只起后端，之后手动配置反代"
    mkdir -p /etc/nginx/snippets
    cat > "$SNIPPET" <<EOF
# 记账猫咪自建后端反代（由 deploy/install.sh 生成）
# 重要：www.spearhuang.cn 的 /api/ 已被官网机器人 jiali-ark-website-bot 占用，
# 不可覆盖。改用独立前缀 /$API_PREFIX/，proxy_pass 尾部斜杠会剥掉该前缀，
# 转发到后端的仍是 /api/...，因此服务端路由无需任何改动。
location /$API_PREFIX/ {
    proxy_pass http://127.0.0.1:$PORT/;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_http_version 1.1;
    client_max_body_size 2m;
}
EOF
    # 幂等：只在尚未 include 时插入，并先备份 + nginx -t 校验，失败自动回滚
    if ! grep -Rqs "family-ledger-api.conf" /etc/nginx/nginx.conf /etc/nginx/conf.d /etc/nginx/sites-enabled 2>/dev/null; then
        TARGET=$(grep -Rls "server_name[[:space:]]\+$API_DOMAIN" /etc/nginx/conf.d /etc/nginx/sites-enabled /etc/nginx/nginx.conf 2>/dev/null | head -1)
        if [ -z "$TARGET" ]; then
            echo "    ！未找到 server_name $API_DOMAIN 的配置，片段已生成但未挂载" >&2
            echo "      请在对应 server { } 块内加入： include snippets/family-ledger-api.conf;" >&2
        else
            cp "$TARGET" "$TARGET.bak.family-ledger"
            sed -i "/server_name[[:space:]]\+$API_DOMAIN/a\\    include snippets/family-ledger-api.conf;" "$TARGET"
            if nginx -t >/dev/null 2>&1; then
                echo "    已在 $TARGET 中插入 include（备份 $TARGET.bak.family-ledger）"
            else
                mv "$TARGET.bak.family-ledger" "$TARGET"
                nginx -t >&2 || true
                fail "nginx 配置校验失败，已回滚；请手动挂装片段"
            fi
        fi
    else
        echo "    已存在 include，跳过插入"
    fi
    nginx -t >/dev/null 2>&1 || fail "nginx -t 校验失败，请检查配置"
    systemctl reload nginx 2>/dev/null || nginx -s reload
    echo "    nginx 已 reload"
fi

log "6/6 通过域名验证"
RESULT=$(curl -sk --max-time 8 -o /tmp/fl-health.json -w "%{http_code}" "https://$API_DOMAIN/$API_PREFIX/api/health" 2>/dev/null || echo "000")
if [ "$RESULT" = "200" ]; then
    echo "    https://$API_DOMAIN/$API_PREFIX/api/health -> 200 $(cat /tmp/fl-health.json)"
else
    echo "    ！域名校验返回 $RESULT（可能是 DNS/证书/防火墙，或 Nginx 片段未挂载）"
fi

log "附加：安装 db.json 每日自动备份"
if [ -f "$APP_DIR/deploy/install-backup.sh" ]; then
    bash "$APP_DIR/deploy/install-backup.sh" || echo "    ！备份任务安装失败，可稍后单独执行 bash deploy/install-backup.sh" >&2
else
    echo "    跳过（deploy/install-backup.sh 不存在）"
fi

cat <<EOF

部署完成。接下来 3 步：
  1) 微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名，添加：
       https://$API_DOMAIN
     （合法域名只填域名，路径前缀不用填）
  2) 小程序 utils/api-config.js 改成：
       const API_BASE_URL = 'https://$API_DOMAIN/$API_PREFIX';
     注意必须带 /$API_PREFIX 前缀，直接填域名会撞上官网机器人的 /api/。
  3) 云开发控制台导出 3 个集合到 $SERVER_DIR/migration/ 后执行：
       cd $SERVER_DIR && node migrate.js --dry-run && node migrate.js

常用运维：
  systemctl status|restart|stop $SERVICE_NAME
  journalctl -u $SERVICE_NAME -f
  数据文件：$SERVER_DIR/data/db.json
  每日备份：bash deploy/backup-db.sh list | 日志 /var/log/family-ledger-backup.log
  手动恢复：bash deploy/backup-db.sh restore <备份文件名>
EOF
