try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

const cloudSync = require('./utils/cloud-sync');

App({
    globalData: {
        appName: '记账猫咪',
        loginCode: '',
        ledgerTodayMode: false,
    },

    onLaunch() {
        // V1 只做静默登录，不获取头像昵称，不上传任何账单数据。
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

        // 云同步：初始化失败（未开通环境）时静默降级为纯本地。
        const ready = cloudSync.init();
        if (ready) {
            cloudSync.pullAndApply().then((result) => {
                if (result && result.applied) {
                    // 云端数据覆盖了本地，通知已打开的页面重新读取。
                    try {
                        const pages = getCurrentPages();
                        pages.forEach((page) => {
                            if (page && typeof page.refresh === 'function') {
                                page.refresh();
                            }
                        });
                    } catch (error) {}
                }
            });
        }
    },
});
