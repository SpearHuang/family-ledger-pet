#!/usr/bin/env bash
# 记账猫咪 · 安装 db.json 每日自动备份（cron）
# 用法（在服务器上执行，需 root）：
#   cd /opt/family-ledger && bash deploy/install-backup.sh
#
# 可选环境变量：
#   APP_DIR=/opt/family-ledger
#   BACKUP_DIR=/var/backups/family-ledger
#   KEEP_DAYS=7
#   CRON_HOUR=3 / CRON_MIN=17   每日执行时刻（默认 03:17，避开记账高峰与整点）
#   SKIP_ROOT_CHECK=1            仅本地联调：跳过 root 检查
#
# 幂等：重复执行只覆盖 cron 文件，不产生重复任务；装完立即跑一次备份验证。

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/family-ledger}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/family-ledger}"
KEEP_DAYS="${KEEP_DAYS:-7}"
CRON_HOUR="${CRON_HOUR:-3}"
CRON_MIN="${CRON_MIN:-17}"
SCRIPT="$APP_DIR/deploy/backup-db.sh"
CRON_FILE="${CRON_FILE:-/etc/cron.d/family-ledger-backup}"
LOG_FILE="${LOG_FILE:-/var/log/family-ledger-backup.log}"

log()  { echo "==> $*"; }
fail() { echo "!! $*" >&2; exit 1; }

if [ "${SKIP_ROOT_CHECK:-0}" != "1" ] && [ "$(id -u)" -ne 0 ]; then
    fail "请用 root 执行（sudo bash deploy/install-backup.sh）"
fi
[ -f "$SCRIPT" ] || fail "找不到 $SCRIPT，请先 git pull 或确认 APP_DIR"
command -v gzip >/dev/null 2>&1 || fail "缺少 gzip"
command -v node >/dev/null 2>&1 || fail "缺少 node"

log "1/4 准备备份目录与日志"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
touch "$LOG_FILE"
chmod 600 "$LOG_FILE"

log "2/4 写入 cron 任务 $CRON_FILE"
cat > "$CRON_FILE" <<EOF
# 记账猫咪 db.json 每日自动备份（由 deploy/install-backup.sh 生成，可重复执行覆盖）
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
KEEP_DAYS=$KEEP_DAYS
BACKUP_DIR=$BACKUP_DIR
$CRON_MIN $CRON_HOUR * * * root /usr/bin/env bash $SCRIPT backup >> $LOG_FILE 2>&1
EOF
chmod 644 "$CRON_FILE"
cat "$CRON_FILE"

log "3/4 确认 cron 守护进程"
if systemctl is-active --quiet crond 2>/dev/null || systemctl is-active --quiet cron 2>/dev/null; then
    echo "    cron 守护进程已运行"
elif systemctl enable --now crond.service >/dev/null 2>&1 || systemctl enable --now cron.service >/dev/null 2>&1; then
    echo "    已启用并启动 cron 守护进程"
else
    echo "    ！未能确认 cron 守护进程，请手动检查：systemctl status crond" >&2
fi

log "4/4 立即执行一次备份验证"
KEEP_DAYS="$KEEP_DAYS" BACKUP_DIR="$BACKUP_DIR" bash "$SCRIPT" backup 2>&1 | tee -a "$LOG_FILE"

cat <<EOF

每日自动备份已启用：
  执行时刻   每天 ${CRON_HOUR}:$(printf '%02d' "$CRON_MIN")
  备份目录   $BACKUP_DIR（权限 700，仓库外，不会进 git）
  保留天数   $KEEP_DAYS
  任务文件   $CRON_FILE
  运行日志   $LOG_FILE

常用命令：
  bash $SCRIPT list                      查看备份
  bash $SCRIPT backup                    立即再备份一次
  bash $SCRIPT restore <文件名>           从某份备份恢复（自动停/启服务）
  tail -30 $LOG_FILE                     查看最近备份日志
EOF
