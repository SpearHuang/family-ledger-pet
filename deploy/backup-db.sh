#!/usr/bin/env bash
# 记账猫咪 · db.json 备份 / 查看 / 恢复
#
# 用法（在服务器上执行）：
#   bash deploy/backup-db.sh                     # 立即备份一次（cron 每天调用）
#   bash deploy/backup-db.sh list               # 列出已有备份
#   bash deploy/backup-db.sh restore <文件名>   # 从备份恢复（自动停/启服务）
#
# 可用环境变量覆盖默认值：
#   APP_DIR=/opt/family-ledger                 # 仓库目录
#   SRC=/opt/family-ledger/server/data/db.json # 数据文件
#   BACKUP_DIR=/var/backups/family-ledger      # 备份目录（仓库外）
#   KEEP_DAYS=7                               # 备份保留天数
#   SERVICE_NAME=family-ledger-api             # restore 时要停/启的服务
#   SKIP_SERVICE=1                            # 仅本地联调：不碰 systemd
#
# 设计要点：
#   - 只备份仓库外的目录，账本数据绝不进 git；
#   - 源文件必须先通过 JSON 校验，失败时立即退出且不轮转任何旧备份；
#   - 备份产物 gzip 后原子 mv 落盘，落盘前再次解压校验；
#   - 恢复必须先停服务：运行中进程内存里缓存着 db，不停会被覆盖回去。

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/family-ledger}"
SRC="${SRC:-$APP_DIR/server/data/db.json}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/family-ledger}"
KEEP_DAYS="${KEEP_DAYS:-7}"
SERVICE_NAME="${SERVICE_NAME:-family-ledger-api}"
SKIP_SERVICE="${SKIP_SERVICE:-0}"

log()  { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
fail() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] !! $*" >&2; exit 1; }

# 退出时清理临时文件（用全局变量，避免 local 变量在函数返回后失效）
CLEAN_FILES=""
trap 'rm -f $CLEAN_FILES' EXIT

usage() {
    sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
}

# 校验文件是否为合法 JSON（不输出内容）
check_json() {
    node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));' "$1"
}

# 打印数据摘要，便于在 cron 日志中直接核对
inspect() {
    node -e '
        const fs = require("fs");
        const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        const users = Object.keys(d.users || {});
        let records = 0;
        users.forEach(function (k) { records += ((d.users[k].state || {}).records || []).length; });
        console.log("users=" + users.length + " records=" + records +
            " families=" + (d.families || []).length +
            " familyRecords=" + (d.familyRecords || []).length);
    ' "$1"
}

count_backups() {
    find "$BACKUP_DIR" -maxdepth 1 -type f -name 'db-*.json.gz' 2>/dev/null | wc -l
}

rotate() {
    local n=0 f
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        rm -f "$f"
        n=$((n + 1))
    done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'db-*.json.gz' -mtime "+$KEEP_DAYS" -print 2>/dev/null)
    if [ "$n" -gt 0 ]; then
        log "轮转：已清理 $n 份超过 ${KEEP_DAYS} 天的旧备份"
    fi
    log "当前共 $(count_backups) 份备份，占用 $(du -sh "$BACKUP_DIR" | cut -f1)"
}

cmd_backup() {
    [ -f "$SRC" ] || fail "找不到数据文件：$SRC"
    if ! check_json "$SRC"; then
        fail "源数据不是合法 JSON，本次备份取消（不会删除任何旧备份）"
    fi

    mkdir -p "$BACKUP_DIR"
    chmod 700 "$BACKUP_DIR" 2>/dev/null || true

    local stamp dest tmp raw
    stamp=$(date +%Y%m%d-%H%M%S)
    dest="$BACKUP_DIR/db-$stamp.json.gz"
    tmp="$dest.tmp.$$"
    raw="$tmp.raw"
    CLEAN_FILES="$tmp $raw"

    # rename 是原子替换，cp 读到的必定是完整的一次快照
    cp "$SRC" "$raw"
    gzip -n -c "$raw" > "$tmp"
    if ! gzip -dc "$tmp" | node -e 'let s="";process.stdin.on("data",function(d){s+=d;}).on("end",function(){JSON.parse(s);});'; then
        fail "备份产物校验失败，已丢弃临时文件，旧备份不受影响"
    fi
    mv "$tmp" "$dest"
    rm -f "$raw"
    chmod 600 "$dest"
    CLEAN_FILES=""

    log "备份完成：$dest（$(wc -c < "$dest") 字节）| $(inspect "$SRC")"
    rotate
}

cmd_list() {
    if [ ! -d "$BACKUP_DIR" ]; then
        echo "备份目录尚不存在：$BACKUP_DIR"
        return 0
    fi
    echo "备份目录：$BACKUP_DIR（保留 ${KEEP_DAYS} 天）"
    local files
    files=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'db-*.json.gz' -printf '%f %s %TY-%Tm-%Td %TH:%TM\n' 2>/dev/null | sort -r)
    if [ -z "$files" ]; then
        echo "  （暂无备份）"
        return 0
    fi
    printf '%-32s %10s  %s\n' "文件" "字节" "时间"
    echo "$files" | while read -r name size d t; do
        printf '%-32s %10s  %s %s\n' "$name" "$size" "$d" "$t"
    done
    echo "共 $(count_backups) 份，占用 $(du -sh "$BACKUP_DIR" | cut -f1)"
}

cmd_restore() {
    local target="${1:-}"
    [ -n "$target" ] || fail "用法：bash deploy/backup-db.sh restore <备份文件名或绝对路径>（先用 list 查看）"

    local file="$target"
    [ -f "$file" ] || file="$BACKUP_DIR/$target"
    [ -f "$file" ] || fail "找不到备份文件：$target"

    # 临时文件放在 700 权限的备份目录内，不落到世界可写的 /tmp
    local tmp
    tmp="$BACKUP_DIR/.restore.tmp.$$"
    CLEAN_FILES="$tmp"
    gzip -dc "$file" > "$tmp" || fail "备份解压失败：$file"
    if ! check_json "$tmp"; then
        fail "备份内容不是合法 JSON，已中止恢复，原数据未改动"
    fi

    mkdir -p "$(dirname "$SRC")"
    if [ -f "$SRC" ]; then
        cp "$SRC" "$SRC.before-restore.$(date +%Y%m%d-%H%M%S)"
        log "已先把当前数据另存为 $SRC.before-restore.*"
    fi

    local stopped=0
    if [ "$SKIP_SERVICE" != "1" ] && systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
        systemctl stop "$SERVICE_NAME"
        stopped=1
        log "已停止 $SERVICE_NAME（避免内存缓存把恢复结果覆盖回去）"
    fi

    cp "$tmp" "$SRC"
    chmod 600 "$SRC" 2>/dev/null || true

    if [ "$stopped" = "1" ]; then
        systemctl start "$SERVICE_NAME"
        systemctl is-active "$SERVICE_NAME"
    fi
    rm -f "$tmp"
    CLEAN_FILES=""
    log "恢复完成：$file -> $SRC | $(inspect "$SRC")"
}

case "${1:-backup}" in
    backup)  cmd_backup ;;
    list)    cmd_list ;;
    restore) shift; cmd_restore "${1:-}" ;;
    -h|--help|help) usage ;;
    *) fail "未知命令 ${1:-}（可用：backup / list / restore / help）" ;;
esac
