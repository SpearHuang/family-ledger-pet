const store = require('../../utils/store');
const D = require('../../utils/date');

const WEEK_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

Page({
    data: {
        ready: false,
        greeting: '你好',
        dateText: '',
        monthText: '',
        budgetTotalText: '0.00',
        spentText: '0.00',
        remainingText: '0.00',
        rateText: '0%',
        budgetWidth: '0%',
        overBudget: false,
        pet: {},
        expWidth: '0%',
        fullnessWidth: '0%',
        goalWidth: '0%',
        goalPercentText: '0%',
        todayExpenseText: '0.00',
        recent: [],
        unclaimedCount: 0,
        moodClass: 'normal',
    },

    onLoad() {
        const now = new Date();
        const hour = now.getHours();
        let greeting = '晚上好';
        if (hour < 11) {
            greeting = '早上好';
        } else if (hour < 14) {
            greeting = '中午好';
        } else if (hour < 18) {
            greeting = '下午好';
        }
        this.setData({
            greeting: greeting,
            dateText: (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEK_NAMES[now.getDay()],
        });
    },

    onShow() {
        // 等启动同步完成后再判断是否新手，否则真机首次打开会因本地为空误进引导页。
        const app = getApp();
        const gate = app && app.globalData && app.globalData.syncReady;
        if (gate && !app.globalData.syncSettled) {
            gate.then(() => {
                const pages = getCurrentPages();
                if (pages.length && pages[pages.length - 1] === this) {
                    this.enterHome();
                }
            });
            return;
        }
        this.enterHome();
    },

    enterHome() {
        if (!store.getState().onboarded) {
            wx.redirectTo({ url: '/pages/guide/guide' });
            return;
        }
        const granted = store.settleTasks();
        if (granted.length > 0) {
            wx.showToast({ title: '任务奖励已到账', icon: 'none' });
        }
        this.refresh();
    },

    refresh() {
        const home = store.getHomeState();
        const summary = home.summary;
        const pet = home.pet;
        this.setData({
            ready: true,
            monthText: home.month.replace('-', '年') + '月',
            budgetTotalText: D.formatMoney(summary.budget.total),
            spentText: D.formatMoney(summary.expense),
            remainingText: D.formatMoney(Math.abs(summary.remaining)),
            rateText: summary.rate.toFixed(0) + '%',
            budgetWidth: Math.min(100, Math.max(0, summary.rate)) + '%',
            overBudget: summary.remaining < 0,
            pet: pet,
            expWidth: pet.expPercent + '%',
            fullnessWidth: pet.fullness + '%',
            goalWidth: home.goal.percent + '%',
            goalPercentText: home.goal.percentText,
            todayExpenseText: home.todayExpenseText,
            recent: home.lastRecords,
            unclaimedCount: home.unclaimedCount,
            moodClass: pet.mood,
        });
    },

    goAdd(event) {
        const type = event.currentTarget.dataset.type || 'expense';
        wx.navigateTo({ url: '/pages/add-record/add-record?type=' + type });
    },

    goPet() {
        wx.navigateTo({ url: '/pages/pet/pet' });
    },

    goGoal() {
        wx.navigateTo({ url: '/pages/goal/goal' });
    },

    goTasks() {
        wx.switchTab({ url: '/pages/tasks/tasks' });
    },

    viewToday() {
        store.markTaskDone('daily_view');
        // 账本页是 tabBar 页，只能用 switchTab；switchTab 不支持 query，
        // 因此用全局标记传递「今日模式」，由账本页 onShow 消费。
        getApp().globalData.ledgerTodayMode = true;
        wx.switchTab({ url: '/pages/ledger/ledger' });
    },

    goLedger() {
        wx.switchTab({ url: '/pages/ledger/ledger' });
    },

    goFamilyRecord() {
        wx.navigateTo({ url: '/pages/family-record/family-record' });
    },
});
