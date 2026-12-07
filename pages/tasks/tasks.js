const store = require('../../utils/store');

Page({
    data: {
        activePeriod: 'daily',
        periods: [
            { id: 'daily', name: '每日任务' },
            { id: 'weekly', name: '每周任务' },
            { id: 'monthly', name: '月度任务' },
        ],
        tasks: [],
        achievements: [],
        coin: 0,
        level: 1,
        streakDays: 0,
        unclaimed: 0,
        unlockedCount: 0,
    },

    onShow() {
        const granted = store.settleTasks();
        if (granted.length > 0) {
            wx.showToast({ title: '任务奖励已到账', icon: 'none' });
        }
        this.refresh();
    },

    refresh() {
        const state = store.getState();
        const tasks = store.getTasks();
        const achievements = store.getAchievements();
        const active = this.data.activePeriod;
        this.setData({
            tasks: tasks.filter(function (task) { return task.period === active; }).map(function (task) {
                return {
                    id: task.id,
                    name: task.name,
                    desc: task.desc,
                    icon: task.icon,
                    rewardText: '+' + task.reward.coin + '金币 / +' + task.reward.exp + '经验',
                    progressText: task.progressText,
                    statusText: task.claimed ? '已领取' : (task.done ? '可领取' : '进行中'),
                    statusClass: task.claimed ? 'done' : (task.done ? 'ready' : 'pending'),
                    showGo: !task.claimed && !task.done,
                };
            }),
            achievements: achievements,
            coin: state.growth.coin,
            level: state.growth.level,
            streakDays: state.growth.streakDays,
            unclaimed: tasks.filter(function (task) { return task.done && !task.claimed; }).length,
            unlockedCount: achievements.filter(function (item) { return item.unlocked; }).length,
        });
    },

    switchPeriod(event) {
        this.setData({ activePeriod: event.currentTarget.dataset.period }, this.refresh);
    },

    claimAll() {
        const granted = store.settleTasks();
        if (granted.length === 0) {
            wx.showToast({ title: '暂无可领取的奖励', icon: 'none' });
            return;
        }
        wx.showToast({ title: '已领取 ' + granted.length + ' 份奖励', icon: 'success' });
        this.refresh();
    },

    goDoTask(event) {
        const id = event.currentTarget.dataset.id;
        if (id === 'daily_view') {
            // 直接标记完成并进入账本「今日明细」（tabBar 页用 switchTab + 全局标记）。
            store.markTaskDone('daily_view');
            getApp().globalData.ledgerTodayMode = true;
            wx.switchTab({ url: '/pages/ledger/ledger' });
        } else if (id === 'daily_record') {
            wx.navigateTo({ url: '/pages/add-record/add-record?type=expense' });
        } else if (id === 'daily_save') {
            wx.navigateTo({ url: '/pages/goal/goal' });
        } else if (id === 'monthly_review') {
            wx.switchTab({ url: '/pages/report/report' });
        } else {
            wx.showToast({ title: '达成条件后自动完成', icon: 'none' });
        }
    },

    goAdd() {
        wx.navigateTo({ url: '/pages/add-record/add-record?type=expense' });
    },
});
