const store = require('../../utils/store');

Page({
    data: {
        familyName: '我的家庭',
        petEmoji: '🐱',
        petName: '团团',
        level: 1,
        coin: 0,
        streakDays: 0,
        recordCount: 0,
        menuGroups: [
            {
                key: 'growth',
                title: '成长乐园',
                items: [
                    { key: 'pet', text: '宠物小屋', icon: '🏡', path: '/pages/pet/pet' },
                    { key: 'goal', text: '储蓄目标', icon: '🐷', path: '/pages/goal/goal' },
                    { key: 'tasks', text: '任务与成就', icon: '🎯', path: '/pages/tasks/tasks', tab: true },
                ],
            },
            {
                key: 'family',
                title: '家庭共享',
                items: [
                    { key: 'familyRecord', text: '家庭账本', icon: '📒', path: '/pages/family-record/family-record' },
                    { key: 'familyManage', text: '家庭与成员', icon: '👨‍👩‍👧‍👦', path: '/pages/family/family' },
                ],
            },
            {
                key: 'ledger',
                title: '账本设置',
                items: [
                    { key: 'budget', text: '预算与目标设置', icon: '💰', path: '/pages/settings/settings' },
                    { key: 'report', text: '月度报告', icon: '📊', path: '/pages/report/report', tab: true },
                ],
            },
            {
                key: 'system',
                title: '数据与隐私',
                items: [
                    { key: 'data', text: '数据备份与管理', icon: '💾', path: '/pages/settings/settings?tab=data' },
                    { key: 'privacy', text: '隐私与使用说明', icon: '🔒', path: '/pages/privacy/privacy' },
                    { key: 'about', text: '关于我们', icon: 'ℹ️', path: '/pages/privacy/privacy?tab=about' },
                ],
            },
        ],
    },

    onShow() {
        this.loadProfile();
    },

    loadProfile() {
        const state = store.getState();
        const pet = store.getPetState(state);
        this.setData({
            familyName: state.settings.familyName || '我的家庭',
            petEmoji: pet.emoji,
            petName: pet.name,
            level: pet.level,
            coin: pet.coin,
            streakDays: pet.streakDays,
            recordCount: state.records.length,
        });
    },

    handleMenuTap(event) {
        const dataset = event.currentTarget.dataset;
        const group = this.data.menuGroups[Number(dataset.group)];
        const item = group && group.items[Number(dataset.index)];
        if (!item) {
            return;
        }
        if (!item.path) {
            wx.showToast({ title: '该功能暂未接入', icon: 'none' });
            return;
        }
        if (item.tab) {
            wx.switchTab({
                url: item.path,
                fail: () => wx.showToast({ title: '页面暂未开放', icon: 'none' }),
            });
        } else {
            wx.navigateTo({
                url: item.path,
                fail: () => wx.showToast({ title: '页面暂未开放', icon: 'none' }),
            });
        }
    },

    showDisclaimer() {
        wx.showModal({
            title: '关于数据',
            content: '本小程序所有账目、预算和养成数据保存在本机，并自动同步到云端（按微信号隔离，仅你自己可见）。换设备可自动恢复；如需额外保障，可在「数据备份与管理」中导出备份。',
            showCancel: false,
            confirmColor: '#22A06B',
        });
    },
});
