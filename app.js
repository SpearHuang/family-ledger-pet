try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

App({
    globalData: {
        appName: '钱包小伙伴',
        loginCode: '',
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
    },
});
