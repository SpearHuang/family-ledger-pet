Page({
    data: {
        activeTab: 'privacy',
        tabs: [
            { id: 'privacy', name: '隐私说明' },
            { id: 'terms', name: '用户协议' },
            { id: 'about', name: '关于' },
        ],
    },

    onLoad(options) {
        const source = options || {};
        if (source.tab === 'about' || source.tab === 'terms') {
            this.setData({ activeTab: source.tab });
        }
    },

    switchTab(event) {
        this.setData({ activeTab: event.currentTarget.dataset.tab });
    },

    feedback() {
        wx.showModal({
            title: '意见反馈',
            content: '这是 V1 本地版本，暂无服务器收集反馈。你可以把建议记在账本备注里，或联系小程序提供方。感谢你的理解与支持。',
            showCancel: false,
            confirmColor: '#22A06B',
        });
    },
});
