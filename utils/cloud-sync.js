// 云同步层：本地优先 + 云端备份 / 跨设备同步。
// 设计目标：页面继续使用 store.js 的同步接口，零改动；写入本地后异步推云端，启动时拉云端覆盖本地。
// 降级策略：云未开通、集合不存在或网络失败时静默降级为纯本地，不影响记账。

const STORAGE_KEY = 'family-ledger-state-v1';
const META_KEY = 'family-ledger-sync-meta';
const COLLECTION = 'user_states';
// 云开发环境 ID。使用明确 ID 而非 DYNAMIC_CURRENT_ENV：
// 后者在部分开发者工具/运行时中无法解析为具体环境，会导致所有云操作静默失败。
const ENV = 'cloud1-d1g7xjit441fde22a';

let ready = false;
let db = null;
let timer = null;

function init() {
    try {
        if (!wx.cloud) return false;
        wx.cloud.init({ env: ENV, traceUser: true });
        db = wx.cloud.database();
        ready = true;
        return true;
    } catch (error) {
        ready = false;
        db = null;
        return false;
    }
}

function isReady() {
    return ready && !!db;
}

function readLocal() {
    try {
        return wx.getStorageSync(STORAGE_KEY) || null;
    } catch (error) {
        return null;
    }
}

function writeLocal(state) {
    try {
        wx.setStorageSync(STORAGE_KEY, state);
    } catch (error) {}
}

function readMeta() {
    try {
        return wx.getStorageSync(META_KEY) || { updatedAt: 0 };
    } catch (error) {
        return { updatedAt: 0 };
    }
}

function writeMeta(meta) {
    try {
        wx.setStorageSync(META_KEY, meta);
    } catch (error) {}
}

function stripServerFields(doc) {
    if (!doc) return null;
    const copy = Object.assign({}, doc);
    delete copy._id;
    delete copy._openid;
    delete copy._updatedAt;
    return copy;
}

function fetchRemote() {
    if (!isReady()) return Promise.resolve(null);
    // 集合权限设为「仅创建者可读写」后，get 只会返回当前用户自己的记录。
    return db.collection(COLLECTION).limit(1).get()
        .then((res) => (res && res.data && res.data.length) ? res.data[0] : null)
        .catch(() => null);
}

function pushNow(state) {
    if (!isReady() || !state) return Promise.resolve(false);
    const payload = Object.assign({}, stripServerFields(state), { _updatedAt: Date.now() });
    return db.collection(COLLECTION).limit(1).get()
        .then((res) => {
            const doc = (res && res.data && res.data.length) ? res.data[0] : null;
            if (doc) {
                return db.collection(COLLECTION).doc(doc._id).update({ data: payload }).then(() => true);
            }
            return db.collection(COLLECTION).add({ data: payload }).then(() => true);
        })
        .then((ok) => {
            if (ok) writeMeta({ updatedAt: payload._updatedAt });
            return ok;
        })
        .catch(() => false);
}

// 写入本地后调用，做 800ms 防抖，避免连续记账产生多次写请求。
function schedulePush(state) {
    if (!isReady()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
        timer = null;
        pushNow(state);
    }, 800);
}

// 启动时调用：云端更新则覆盖本地（跨设备），本地更新则补推，云端为空则首次迁移上云。
function pullAndApply() {
    if (!isReady()) return Promise.resolve({ applied: false, ready: false });
    return fetchRemote().then((remote) => {
        const local = readLocal();
        const localUpdatedAt = Number((readMeta() || {}).updatedAt) || 0;
        const remoteUpdatedAt = remote ? Number(remote._updatedAt) || 0 : 0;

        if (!remote) {
            if (local && local.onboarded) {
                return pushNow(local).then(() => ({ applied: false, migrated: true }));
            }
            return { applied: false };
        }

        const remoteState = stripServerFields(remote);
        if ((!local || !local.onboarded) || remoteUpdatedAt > localUpdatedAt) {
            writeLocal(remoteState);
            writeMeta({ updatedAt: remoteUpdatedAt });
            return { applied: true };
        }
        return pushNow(local).then(() => ({ applied: false }));
    }).catch(() => ({ applied: false }));
}

module.exports = {
    init,
    isReady,
    schedulePush,
    pullAndApply,
    pushNow,
};
