// 自建服务接入配置（从微信云开发迁移后的唯一开关）
//
// API_BASE_URL：备案域名 + HTTPS，例如 'https://api.yourdomain.com'
//   必须与微信公众平台「开发管理 - 开发设置 - 服务器域名 - request 合法域名」一致。
//   留空 = 纯本地模式：不请求任何服务器，记账功能照常可用（云同步与家庭共享停用）。
//   注意：www.spearhuang.cn 的 /api/ 已被官网机器人占用，必须带 /ledger-api 前缀，
//   Nginx 会剥掉该前缀再转发到后端 /api/...。
//
// DEV_LOGIN_CODE：仅本地联调使用（服务端开 WX_DEV_MODE=1 时填，如 'dev:simulator'）。
//   生产环境必须留空，否则会绕过真实微信登录。
const API_BASE_URL = 'https://www.spearhuang.cn/ledger-api';
const DEV_LOGIN_CODE = '';

module.exports = {
    API_BASE_URL: API_BASE_URL,
    DEV_LOGIN_CODE: DEV_LOGIN_CODE,
};
