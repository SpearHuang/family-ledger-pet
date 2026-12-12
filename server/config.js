// 服务端配置：零依赖读取 .env，不引入 dotenv。
// 所有敏感信息（AppSecret）只存在于服务端，绝不下发到小程序。
const fs = require('fs');
const path = require('path');

function loadDotEnv() {
    const file = path.join(__dirname, '.env');
    if (!fs.existsSync(file)) return;
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach(function (line) {
        const s = line.trim();
        if (!s || s.charAt(0) === '#') return;
        const i = s.indexOf('=');
        if (i < 0) return;
        const key = s.slice(0, i).trim();
        let val = s.slice(i + 1).trim();
        if (val.length >= 2 && ((val[0] === '"' && val[val.length - 1] === '"')
            || (val[0] === "'" && val[val.length - 1] === "'"))) {
            val = val.slice(1, -1);
        }
        if (key && !process.env[key]) process.env[key] = val;
    });
}

loadDotEnv();

// 本地联调专用：没有 AppSecret 时用 dev:xxx 作为 code 换取固定 openid。
// 生产环境强制关闭（NODE_ENV=production 时即使设了也无效）。
const DEV_MODE = process.env.WX_DEV_MODE === '1' && process.env.NODE_ENV !== 'production';

module.exports = {
    APPID: process.env.WX_APPID || '',
    APPSECRET: process.env.WX_APPSECRET || '',
    PORT: Number(process.env.PORT || 3000),
    HOST: process.env.HOST || '0.0.0.0',
    DATA_DIR: process.env.DATA_DIR || path.join(__dirname, 'data'),
    TOKEN_TTL: Number(process.env.TOKEN_TTL || 7 * 24 * 60 * 60 * 1000),
    MAX_BODY: Number(process.env.MAX_BODY || 2 * 1024 * 1024),
    // 后台管理系统密钥；留空则整个 /admin 入口禁用（防止裸奔泄露用户账目）
    ADMIN_TOKEN: process.env.ADMIN_TOKEN || '',
    DEV_MODE: DEV_MODE,
};
