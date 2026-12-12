// 云端同步层：本地优先 + 服务端备份 / 跨设备同步。
// 已从微信云开发迁移到自建 HTTPS 服务（utils/api.js），对外接口保持不变，
// 因此 store.js 与所有页面零改动。
// 降级策略：未配置服务器、登录失败或网络异常时静默降级为纯本地，不影响记账。

const api = require('./api');

const STORAGE_KEY = 'family-ledger-state-v1';
const META_KEY = 'family-ledger-sync-meta';

let timer = null;

function init() {
    return api.init();
}

function isReady() {
    return api.isReady();
}

// 启动同步失败原因（用于真机上给出明确提示，避免静默降级让人误以为数据丢了）
function getLastError() {
    return api.getLastError();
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

// 服务端字段不写进本地 state，避免污染账本结构
function stripServerFields(doc) {
    if (!doc) return null;
    const copy = Object.assign({}, doc);
    delete copy._id;
    delete copy._openid;
    delete copy._updatedAt;
    delete copy.updatedAt;
    return copy;
}

// 服务端按 openid 隔离，只会返回当前用户自己的 state
function fetchRemote() {
    if (!isReady()) return Promise.resolve(null);
    return api.getState().then(function (remote) {
        if (!remote || !remote.state) return null;
        return Object.assign({}, remote.state, { _updatedAt: remote.updatedAt });
    }).catch(function () { return null; });
}

function pushNow(state) {
    if (!isReady() || !state) return Promise.resolve(false);
    const clean = stripServerFields(state);
    const updatedAt = Date.now();
    return api.putState(clean, updatedAt).then(function (ok) {
        if (ok) writeMeta({ updatedAt: updatedAt });
        return ok;
    }).catch(function () { return false; });
}

// 写入本地后调用，做 800ms 防抖，避免连续记账产生多次写请求。
function schedulePush(state) {
    if (!isReady()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
        timer = null;
        pushNow(state);
    }, 800);
}

// 启动时调用：服务端更新则覆盖本地（跨设备），本地更新则补推，服务端为空则首次上云。
function pullAndApply() {
    if (!isReady()) return Promise.resolve({ applied: false, ready: false });
    return fetchRemote().then(function (remote) {
        const local = readLocal();
        const localUpdatedAt = Number((readMeta() || {}).updatedAt) || 0;
        const remoteUpdatedAt = remote ? Number(remote._updatedAt) || 0 : 0;

        if (!remote) {
            if (local && local.onboarded) {
                return pushNow(local).then(function () { return { applied: false, migrated: true }; });
            }
            return { applied: false };
        }

        const remoteState = stripServerFields(remote);
        if ((!local || !local.onboarded) || remoteUpdatedAt > localUpdatedAt) {
            writeLocal(remoteState);
            writeMeta({ updatedAt: remoteUpdatedAt });
            return { applied: true };
        }
        return pushNow(local).then(function () { return { applied: false }; });
    }).catch(function () { return { applied: false }; });
}

module.exports = {
    init: init,
    isReady: isReady,
    getLastError: getLastError,
    schedulePush: schedulePush,
    pullAndApply: pullAndApply,
    pushNow: pushNow,
};
