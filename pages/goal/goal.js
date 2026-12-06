const store = require('../../utils/store');
const D = require('../../utils/date');

Page({
    data: {
        goal: {},
        amount: '',
        quickAmounts: [10, 50, 100, 500],
        progressWidth: '0%',
        maxWidth: '0%',
        nodeCount: 0,
    },

    onShow() {
        this.refresh();
    },

    refresh() {
        const goal = store.getGoalProgress(store.getState());
        const growth = store.getState().growth;
        goal.savedText = D.formatMoney(goal.saved);
        goal.targetText = D.formatMoney(goal.target);
        this.setData({
            goal: goal,
            progressWidth: goal.percent + '%',
            maxWidth: Math.min(100, Math.floor(goal.percent / 10) * 10) + '%',
            nodeCount: growth.growthNodes,
        });
    },

    onAmountInput(event) {
        this.setData({ amount: event.detail.value });
    },

    chooseQuick(event) {
        this.setData({ amount: String(event.currentTarget.dataset.amount) });
    },

    save() {
        const amount = Number(this.data.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            wx.showToast({ title: '请输入有效的存入金额', icon: 'none' });
            return;
        }
        const result = store.saveToGoal(amount);
        if (result.error) {
            wx.showToast({ title: result.error.message, icon: 'none' });
            return;
        }
        const data = result.data;
        let content = '已存入 ¥' + D.formatMoney(amount) + '，当前进度 ' + data.goal.percentText + '。';
        if (data.nodeReward) {
            content += '\n新的成长节点：+' + data.nodeReward.coin + ' 金币 / +' + data.nodeReward.exp + ' 经验';
        }
        if (data.goalReward) {
            content += '\n储蓄目标达成！+' + data.goalReward.coin + ' 金币 / +' + data.goalReward.exp + ' 经验';
        }
        if (data.achievements && data.achievements.length > 0) {
            content += '\n解锁成就：' + data.achievements.map(function (item) { return item.name; }).join('、');
        }
        wx.showModal({
            title: '存入成功 🐷',
            content: content,
            showCancel: false,
            confirmColor: '#22A06B',
        });
        this.setData({ amount: '' }, this.refresh);
    },

    editGoal() {
        wx.navigateTo({ url: '/pages/settings/settings' });
    },
});
