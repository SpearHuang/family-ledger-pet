// 微信开放接口：code2Session 身份换取 + access_token / 小程序码。
// 替代云开发的 cloud.getWXContext().OPENID 与 cloud.openapi.*。
const https = require('https');
const config = require('../config');

function getJSON(url) {
    return new Promise(function (resolve, reject) {
        const req = https.get(url, { timeout: 10000 }, function (res) {
            let raw = '';
            res.on('data', function (d) { raw += d; });
            res.on('end', function () {
                try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('微信接口返回非 JSON')); }
            });
        });
        req.on('timeout', function () { req.destroy(); reject(new Error('微信接口超时')); });
        req.on('error', reject);
    });
}

function postBuffer(url, body) {
    return new Promise(function (resolve, reject) {
        const payload = JSON.stringify(body || {});
        const req = https.request(url, {
            method: 'POST',
            timeout: 15000,
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
        }, function (res) {
            const chunks = [];
            res.on('data', function (d) { chunks.push(d); });
            res.on('end', function () { resolve(Buffer.concat(chunks)); });
        });
        req.on('timeout', function () { req.destroy(); reject(new Error('微信接口超时')); });
        req.on('error', reject);
        req.end(payload);
    });
}

// wx.login 的 code -> openid（同一 AppID 下与云开发 OPENID 完全一致）
async function code2Session(code) {
    if (config.DEV_MODE && String(code).indexOf('dev:') === 0) {
        const id = String(code).slice(4).trim();
        if (!id) throw new Error('开发模式 code 格式应为 dev:自定义ID');
        return { openid: 'dev_' + id, unionid: '' };
    }
    if (!config.APPID || !config.APPSECRET) {
        throw new Error('服务端未配置 WX_APPID / WX_APPSECRET');
    }
    const url = 'https://api.weixin.qq.com/sns/jscode2session'
        + '?appid=' + encodeURIComponent(config.APPID)
        + '&secret=' + encodeURIComponent(config.APPSECRET)
        + '&js_code=' + encodeURIComponent(code)
        + '&grant_type=authorization_code';
    const res = await getJSON(url);
    if (res.errcode) throw new Error('code2Session 失败：' + (res.errmsg || res.errcode));
    if (!res.openid) throw new Error('code2Session 未返回 openid');
    return { openid: res.openid, unionid: res.unionid || '' };
}

let accessToken = { value: '', expiresAt: 0 };

async function getAccessToken() {
    if (accessToken.value && Date.now() < accessToken.expiresAt) return accessToken.value;
    if (!config.APPID || !config.APPSECRET) throw new Error('服务端未配置 WX_APPID / WX_APPSECRET');
    const url = 'https://api.weixin.qq.com/cgi-bin/token'
        + '?grant_type=client_credential'
        + '&appid=' + encodeURIComponent(config.APPID)
        + '&secret=' + encodeURIComponent(config.APPSECRET);
    const res = await getJSON(url);
    if (!res.access_token) throw new Error('获取 access_token 失败：' + (res.errmsg || 'unknown'));
    accessToken = { value: res.access_token, expiresAt: Date.now() + Math.max(60, (Number(res.expires_in) || 7200) - 300) * 1000 };
    return accessToken.value;
}

async function getWxacodeUnlimit(options) {
    const token = await getAccessToken();
    const url = 'https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=' + encodeURIComponent(token);
    const buf = await postBuffer(url, options || {});
    // 成功时返回图片二进制；失败时是 JSON 错误体
    if (buf.length && buf[0] === 0x7b) {
        let err = {};
        try { err = JSON.parse(buf.toString('utf8')); } catch (e) {}
        throw new Error('生成小程序码失败：' + (err.errmsg || err.errcode || 'unknown'));
    }
    return buf;
}

module.exports = { code2Session, getAccessToken, getWxacodeUnlimit };
