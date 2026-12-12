/**
 * 记账猫咪 · 自建后端（Node.js 零依赖）
 *
 * 替代微信云开发：
 *   wx.cloud.database()      -> GET/PUT /api/state
 *   wx.cloud.callFunction()  -> POST   /api/family
 *   cloud.getWXContext()     -> wx.login code2Session 换取 openid + Bearer token
 *
 * 启动：node server.js        （配置见 .env.example / README.md）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const store = require('./lib/store');
const wx = require('./lib/wx');
const family = require('./lib/family');
const admin = require('./lib/admin');

const ADMIN_HTML = path.join(__dirname, 'admin.html');
const adminSessions = new Set();

function safeEqual(a, b) {
    const x = Buffer.from(String(a || ''));
    const y = Buffer.from(String(b || ''));
    if (x.length !== y.length) return false;
    return crypto.timingSafeEqual(x, y);
}

function adminSession(req) {
    const match = /(?:^|;\s*)fl_admin=([^;]+)/.exec(req.headers.cookie || '');
    const sid = match ? match[1] : '';
    return sid && adminSessions.has(sid) ? sid : '';
}

// 后台管理：必须挂在 getOpenid 之前，否则会被小程序端的 Bearer 鉴权拦成 401。
// 未配置 ADMIN_TOKEN 时整个入口禁用，避免用户账目明细裸奔。
function handleAdmin(req, res, pathname, method, body, url) {
    if (!config.ADMIN_TOKEN) {
        return send(res, 503, { success: false, error: '后台未启用：服务端未配置 ADMIN_TOKEN' });
    }

    if ((pathname === '/admin' || pathname === '/admin/') && method === 'GET') {
        try {
            return send(res, 200, fs.readFileSync(ADMIN_HTML), { 'Content-Type': 'text/html; charset=utf-8' });
        } catch (error) {
            return send(res, 500, { success: false, error: '管理页面读取失败' });
        }
    }

    if (pathname.indexOf('/admin/api/') !== 0) return false;
    const cookieOpt = '; HttpOnly; Secure; SameSite=Strict; Max-Age=43200';

    if (pathname === '/admin/api/login' && method === 'POST') {
        if (!safeEqual(body.token, config.ADMIN_TOKEN)) {
            return send(res, 401, { success: false, error: '密钥错误' });
        }
        const sid = crypto.randomBytes(24).toString('hex');
        adminSessions.add(sid);
        return send(res, 200, { success: true }, { 'Set-Cookie': 'fl_admin=' + sid + cookieOpt });
    }

    const sid = adminSession(req);
    if (!sid) return send(res, 401, { success: false, error: '请先登录' });

    if (pathname === '/admin/api/logout' && method === 'POST') {
        adminSessions.delete(sid);
        return send(res, 200, { success: true }, { 'Set-Cookie': 'fl_admin=; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    }
    if (method !== 'GET') return send(res, 405, { success: false, error: '方法不允许' });

    if (pathname === '/admin/api/overview') return send(res, 200, { success: true, data: admin.overview() });
    if (pathname === '/admin/api/users') return send(res, 200, { success: true, data: admin.users() });
    if (pathname === '/admin/api/stats') return send(res, 200, { success: true, data: admin.stats() });
    if (pathname === '/admin/api/families') return send(res, 200, { success: true, data: admin.families() });
    if (pathname === '/admin/api/user') {
        const detail = admin.userDetail(String(url.searchParams.get('id') || ''));
        return detail ? send(res, 200, { success: true, data: detail })
            : send(res, 404, { success: false, error: '用户不存在' });
    }
    if (pathname === '/admin/api/export.csv') {
        const name = 'jizhangmaomi-' + new Date().toISOString().slice(0, 10) + '.csv';
        return send(res, 200, Buffer.from(admin.csv(), 'utf8'), {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="' + name + '"',
        });
    }
    return send(res, 404, { success: false, error: '接口不存在' });
}

function send(res, status, data, headers) {
    const body = data === undefined ? '' : (Buffer.isBuffer(data) ? data : JSON.stringify(data));
    const h = Object.assign({
        'Content-Type': Buffer.isBuffer(body) ? 'image/png' : 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Cache-Control': 'no-store',
    }, headers || {});
    res.writeHead(status, h);
    res.end(body);
}

function readBody(req) {
    return new Promise(function (resolve, reject) {
        let raw = '';
        req.on('data', function (chunk) {
            raw += chunk;
            if (raw.length > config.MAX_BODY) {
                reject(new Error('请求体过大'));
                req.destroy();
            }
        });
        req.on('end', function () {
            if (!raw) return resolve({});
            try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('请求体不是合法 JSON')); }
        });
        req.on('error', reject);
    });
}

function getOpenid(req) {
    const auth = req.headers.authorization || '';
    const token = auth.indexOf('Bearer ') === 0 ? auth.slice(7).trim() : '';
    if (!token) return null;
    const db = store.get();
    const session = db.tokens[token];
    if (!session || !session.openid) return null;
    if (session.expiresAt && Date.now() > session.expiresAt) {
        store.mutate(function () { delete db.tokens[token]; }).catch(function () {});
        return null;
    }
    return session.openid;
}

async function handleLogin(body) {
    const code = String(body.code || '').trim();
    if (!code) return { status: 400, data: { success: false, error: '缺少 code' } };
    let openid;
    try {
        const session = await wx.code2Session(code);
        openid = session.openid;
    } catch (error) {
        return { status: 502, data: { success: false, error: error.message } };
    }
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + config.TOKEN_TTL;
    await store.mutate(function (db) {
        db.tokens[token] = { openid: openid, expiresAt: expiresAt };
        // 顺手清理过期 token
        Object.keys(db.tokens).forEach(function (t) {
            if (db.tokens[t].expiresAt && Date.now() > db.tokens[t].expiresAt) delete db.tokens[t];
        });
    });
    return { status: 200, data: { success: true, token: token, expiresIn: Math.floor(config.TOKEN_TTL / 1000) } };
}

const server = http.createServer(async function (req, res) {
    if (req.method === 'OPTIONS') return send(res, 204, '');

    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch (e) { return send(res, 400, { success: false, error: 'bad url' }); }
    const pathname = url.pathname;
    const method = req.method;

    if (pathname === '/api/health' && method === 'GET') {
        return send(res, 200, {
            success: true,
            service: 'family-ledger-api',
            time: Date.now(),
            appidConfigured: !!config.APPID && !!config.APPSECRET,
            devMode: config.DEV_MODE,
        });
    }

    if (pathname === '/api/qrcode/trial.png' && method === 'GET') {
        const file = path.join(config.DATA_DIR, 'qrcode', 'trial.png');
        if (!fs.existsSync(file)) return send(res, 404, { success: false, error: '二维码尚未生成' });
        return send(res, 200, fs.readFileSync(file));
    }

    let body = {};
    if (method === 'POST' || method === 'PUT') {
        try { body = await readBody(req); } catch (error) {
            return send(res, 400, { success: false, error: error.message });
        }
    }

    if (pathname === '/admin' || pathname === '/admin/' || pathname.indexOf('/admin/api/') === 0) {
        return handleAdmin(req, res, pathname, method, body, url);
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
        const result = await handleLogin(body);
        return send(res, result.status, result.data);
    }

    const openid = getOpenid(req);
    if (!openid) return send(res, 401, { success: false, error: '登录状态无效，请重新进入小程序' });

    try {
        if (pathname === '/api/state' && method === 'GET') {
            const db = store.get();
            const user = db.users[openid] || null;
            return send(res, 200, {
                success: true,
                state: user ? user.state : null,
                updatedAt: user ? Number(user.updatedAt) || 0 : 0,
            });
        }

        if (pathname === '/api/state' && method === 'PUT') {
            if (!body.state || typeof body.state !== 'object') {
                return send(res, 400, { success: false, error: '缺少 state' });
            }
            const updatedAt = Number(body.updatedAt) || Date.now();
            await store.mutate(function (db) {
                db.users[openid] = { state: body.state, updatedAt: updatedAt, serverUpdatedAt: Date.now() };
            });
            return send(res, 200, { success: true, updatedAt: updatedAt });
        }

        if (pathname === '/api/family' && method === 'POST') {
            const action = String(body.action || '');
            const result = await family.handle(action, body, openid);
            return send(res, 200, result);
        }

        return send(res, 404, { success: false, error: '接口不存在：' + pathname });
    } catch (error) {
        console.error('[error]', method, pathname, error && error.message);
        return send(res, 500, { success: false, error: (error && error.message) || '服务器内部错误' });
    }
});

server.listen(config.PORT, config.HOST, function () {
    const db = store.get();
    console.log('记账猫咪自建 API 已启动: http://' + config.HOST + ':' + config.PORT);
    console.log('数据文件: ' + store.DB_FILE);
    console.log('现有数据: ' + Object.keys(db.users).length + ' 用户 / ' + db.families.length + ' 家庭 / ' + db.familyRecords.length + ' 家庭账目');
    console.log('管理后台: ' + (config.ADMIN_TOKEN ? '已启用 (/admin)' : '未启用（未配置 ADMIN_TOKEN）'));
    if (!config.APPID || !config.APPSECRET) {
        console.log('[警告] 未配置 WX_APPID / WX_APPSECRET，code2Session 不可用（可开 WX_DEV_MODE=1 做本地联调）');
    }
    if (config.DEV_MODE) console.log('[警告] WX_DEV_MODE 已开启，仅限本地联调，生产环境务必关闭');
});
