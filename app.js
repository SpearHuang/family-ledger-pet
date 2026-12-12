try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

const cloudSync = require('./utils/cloud-sync');

// ---------- 全局转发能力 ----------
// 小程序没有全局分享钩子：只有定义了 onShareAppMessage 的页面，右上角「转发」才可点。
// 这里在页面注册前包装 Page，让所有页面（含以后新增的）自动支持转发与分享到朋友圈。
const SHARE_TITLE = '记账猫咪 · 把每一笔小日子记清楚';
const SHARE_PATH = '/pages/index/index';

function getShareTitle() {
    try {
        const state = wx.getStorageSync('family-ledger-state-v1');
        const days = state && state.growth && Number(state.growth.streakDays);
        if (Number.isFinite(days) && days > 0) {
            return '我已经连续记账 ' + Math.floor(days) + ' 天啦，来一起养猫记账吧～';
        }
    } catch (error) {}
    return SHARE_TITLE;
}

function getShareAppMessage() {
    return { title: getShareTitle(), path: SHARE_PATH };
}

function getShareTimeline() {
    return { title: getShareTitle(), query: '' };
}

(function installGlobalShare() {
    const originPage = Page;
    Page = function (options) {
        if (!options.onShareAppMessage) {
            options.onShareAppMessage = function () {
                return getShareAppMessage();
            };
        }
        if (!options.onShareTimeline) {
            options.onShareTimeline = function () {
                return getShareTimeline();
            };
        }
        return originPage(options);
    };
})();

function enableShareMenu() {
    try {
        wx.showShareMenu({
            withShareTicket: false,
            menus: ['shareAppMessage', 'shareTimeline'],
            fail: function () {
                // 低版本基础库不认识 menus 参数时降级
                try { wx.showShareMenu({ withShareTicket: false }); } catch (error) {}
            },
        });
    } catch (error) {
        try { wx.showShareMenu({ withShareTicket: false }); } catch (e) {}
    }
}

App({
    globalData: {
        appName: '记账猫咪',
        loginCode: '',
        ledgerTodayMode: false,
        // 启动同步门闩：页面必须等它完成后再决定是否进入新手引导。
        // 真机首次打开时本地 storage 是空的，若不同步等待会被误判成新用户。
        syncReady: null,
        syncSettled: false,
        syncResult: null,
        syncError: '',
    },

    onLaunch() {
        enableShareMenu();

        // 只做静默登录，不获取头像昵称；账本同步由 cloud-sync 走自建 HTTPS 服务。
        try {
            wx.login({
                success: (res) => {
                    this.globalData.loginCode = res.code || '';
                },
                fail: () => {},
            });
        } catch (error) {
            // 模拟器或体验环境下 login 不可用时，不影响本地记账功能。
        }

        // 云端同步（自建服务）：未配置地址或初始化失败时静默降级为纯本地。
        const ready = cloudSync.init();
        if (!ready) {
            this.globalData.syncSettled = true;
            this.globalData.syncReady = Promise.resolve({ applied: false, ready: false });
            return;
        }
        this.globalData.syncReady = cloudSync.pullAndApply().then((result) => {
            this.globalData.syncSettled = true;
            this.globalData.syncResult = result || { applied: false };
            this.globalData.syncError = cloudSync.getLastError();
            if (result && result.applied) {
                try {
                    const pages = getCurrentPages();
                    // 云端数据覆盖了本地，通知已打开的页面重新读取。
                    pages.forEach((page) => {
                        if (page && typeof page.refresh === 'function') {
                            page.refresh();
                        }
                    });
                    const current = pages[pages.length - 1];
                    const state = wx.getStorageSync('family-ledger-state-v1');
                    // 云端恢复了已有账本，若首页抢先把用户送进了新手引导，直接拉回首页。
                    if (current && current.route === 'pages/guide/guide' && state && state.onboarded) {
                        wx.switchTab({ url: '/pages/index/index' });
                    }
                } catch (error) {}
            }
            return result;
        });
    },
});
