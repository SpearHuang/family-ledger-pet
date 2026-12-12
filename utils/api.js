// 统一 HTTPS 请求层：替代 wx.cloud.init / wx.cloud.callFunction / wx.cloud.database。
// 设计原则：本地优先、任何网络失败都静默降级，绝不抛异常、绝不影响记账。
// 页面与 store.js 不直接依赖本文件，只通过 cloud-sync.js / family-cloud.js 间接使用。

const config = require('./api-config');

const TOKEN_KEY = 'family-ledger-api-token';

let ready = false;
let token = '';
let loginPromise = null;
let lastError = '';

function setLastError(message) {
    lastError = String(message || '').slice(0, 200);
}

function getLastError() {
    return lastError;
}

function init() {
    ready = !!config.API_BASE_URL;
    try { token = wx.getStorageSync(TOKEN_KEY) || ''; } catch (error) { token = ''; }
    return ready;
}

function isReady() {
    return ready;
}

function rawRequest(method, path, body, authToken) {
    return new Promise(function (resolve) {
        wx.request({
            url: config.API_BASE_URL + path,
            method: method,
            data: body || {},
            header: {
                'content-type': 'application/json',
                'Authorization': authToken ? 'Bearer ' + authToken : '',
            },
            timeout: 12000,
            success: function (res) {
                // 只要有一次请求成功，就说明域名已放行；清掉上一次失败留下的陈旧错误，
                // 避免弹窗显示「url not in domain list」这种过期状态。
                if (res.statusCode >= 200 && res.statusCode < 300) setLastError('');
                resolve({
                    ok: res.statusCode >= 200 && res.statusCode < 300,
                    status: res.statusCode,
                    data: res.data,
                });
            },
            fail: function (err) {
                const message = (err && err.errMsg) || '网络错误';
                setLastError('请求失败：' + message);
                resolve({ ok: false, status: 0, data: null, error: message });
            },
        });
    });
}

function getCode() {
    if (config.DEV_LOGIN_CODE) return Promise.resolve(config.DEV_LOGIN_CODE);
    return new Promise(function (resolve) {
        wx.login({
            success: function (res) { resolve(res.code || ''); },
            fail: function (err) {
                setLastError('微信登录失败：' + ((err && err.errMsg) || '未知错误'));
                resolve('');
            },
        });
    });
}

// code2Session 换 token；并发请求共享同一个 loginPromise，避免多次 wx.login 让 code 失效。
function ensureToken(force) {
    if (!ready) return Promise.resolve('');
    if (token && !force) return Promise.resolve(token);
    if (loginPromise) return loginPromise;

    loginPromise = getCode().then(function (code) {
        if (!code) { setLastError('微信登录未返回 code'); return ''; }
        return rawRequest('POST', '/api/auth/login', { code: code }).then(function (res) {
            if (res.ok && res.data && res.data.success && res.data.token) {
                token = res.data.token;
                setLastError('');
                try { wx.setStorageSync(TOKEN_KEY, token); } catch (error) {}
                return token;
            }
            setLastError('服务器登录失败：' + ((res.data && res.data.error) || (res.error) || ('HTTP ' + res.status)));
            return '';
        });
    }).then(function (result) {
        loginPromise = null;
        return result;
    });
    return loginPromise;
}

// 401 时清 token 重新登录并重试一次
function request(method, path, body) {
    if (!ready) return Promise.resolve({ ok: false, status: 0, data: null, error: '未配置服务器地址' });
    return ensureToken().then(function (t) {
        if (!t) return { ok: false, status: 0, data: null, error: '服务器登录失败' };
        return rawRequest(method, path, body, t);
    }).then(function (res) {
        if (res.status !== 401) return res;
        token = '';
        try { wx.removeStorageSync(TOKEN_KEY); } catch (error) {}
        return ensureToken(true).then(function (t2) {
            return t2 ? rawRequest(method, path, body, t2) : res;
        });
    });
}

// 返回 { state, updatedAt } 或 null（无远端数据 / 请求失败都当「无远端」，降级为本地）
function getState() {
    return request('GET', '/api/state').then(function (res) {
        if (!res.ok || !res.data || !res.data.success || !res.data.state) return null;
        return { state: res.data.state, updatedAt: Number(res.data.updatedAt) || 0 };
    });
}

function putState(state, updatedAt) {
    return request('PUT', '/api/state', { state: state, updatedAt: updatedAt }).then(function (res) {
        return !!(res.ok && res.data && res.data.success);
    });
}

// 与云函数 family 的返回结构完全一致：{success,data} / {success:false,error}
function family(action, extra) {
    return request('POST', '/api/family', Object.assign({ action: action }, extra || {})).then(function (res) {
        if (res.ok && res.data && typeof res.data === 'object') return res.data;
        return { success: false, error: res.error || (res.data && res.data.error) || '服务器暂时不可用' };
    });
}

module.exports = {
    init: init,
    isReady: isReady,
    request: request,
    getState: getState,
    putState: putState,
    family: family,
    getLastError: getLastError,
};
