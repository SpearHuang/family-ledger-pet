const store = require('../../utils/store');
const CONFIG = require('../../utils/config');
const D = require('../../utils/date');

Page({
    data: {
        month: '',
        monthText: '',
        todayMode: false,
        expenseText: '0.00',
        incomeText: '0.00',
        balanceText: '0.00',
        groups: [],
        viewState: 'loading',
        typeFilter: 'all',
        typeOptions: ['全部类型', '仅支出', '仅收入'],
        categoryOptions: ['全部分类'],
        categoryIds: [''],
        categoryIndex: 0,
        channelOptions: ['全部渠道'],
        channelIds: [''],
        channelIndex: 0,
        searchNote: '',
    },

    onLoad(options) {
        const source = options || {};
        const month = D.monthKey(new Date());
        const categories = CONFIG.EXPENSE_CATEGORIES.concat(CONFIG.INCOME_CATEGORIES);
        const channels = CONFIG.CHANNELS.map(function (item) { return item.name; });
        this.setData({
            month: month,
            todayMode: source.today === '1',
            categoryOptions: ['全部分类'].concat(categories.map(function (item) { return item.icon + ' ' + item.name; })),
            categoryIds: [''].concat(categories.map(function (item) { return item.id; })),
            channelOptions: ['全部渠道'].concat(channels),
            channelIds: [''].concat(CONFIG.CHANNELS.map(function (item) { return item.id; })),
        }, this.load);
    },

    onShow() {
        const app = getApp();
        if (app.globalData.ledgerTodayMode) {
            app.globalData.ledgerTodayMode = false;
            this.setData({ todayMode: true }, this.load);
            return;
        }
        if (this.data.month) {
            this.load();
        }
    },

    load() {
        this.setData({ viewState: 'loading' });
        try {
            const state = store.getState();
            const summary = store.computeMonth(state, this.data.month);
            let records = store.getRecordList({
                month: this.data.month,
                type: this.data.typeFilter === 'all' ? '' : this.data.typeFilter,
                categoryId: this.data.categoryIds[this.data.categoryIndex],
                channel: this.data.channelIds[this.data.channelIndex],
            });
            if (this.data.todayMode) {
                const today = D.dateKey(new Date());
                records = records.filter(function (record) { return D.dateKey(record.date) === today; });
            }
            if (this.data.searchNote) {
                const keyword = this.data.searchNote;
                records = records.filter(function (record) {
                    return (record.note || '').indexOf(keyword) !== -1;
                });
            }

            const groups = [];
            const groupMap = {};
            records.forEach(function (record) {
                const day = D.dateKey(record.date);
                if (!groupMap[day]) {
                    groupMap[day] = { day: day, label: formatDayLabel(day), items: [], expense: 0 };
                    groups.push(groupMap[day]);
                }
                const category = findCategory(record.categoryId, record.type);
                groupMap[day].items.push({
                    id: record.id,
                    icon: category ? category.icon : '•',
                    name: category ? category.name : '其他',
                    note: record.note,
                    noteText: record.note || (record.channel ? channelName(record.channel) : ''),
                    timeText: D.timeKey(record.date),
                    amountText: D.formatMoney(record.amount),
                    isIncome: record.type === 'income',
                });
                if (record.type === 'expense') {
                    groupMap[day].expense = Math.round((groupMap[day].expense + record.amount) * 100) / 100;
                }
            });
            groups.forEach(function (group) {
                group.expenseText = D.formatMoney(group.expense);
            });

            this.setData({
                expenseText: D.formatMoney(summary.expense),
                incomeText: D.formatMoney(summary.income),
                balanceText: D.formatMoney(summary.balance),
                monthText: this.data.month.replace('-', '年') + '月',
                groups: groups,
                viewState: groups.length === 0 ? 'empty' : 'ready',
            });
        } catch (error) {
            this.setData({ viewState: 'error' });
        }
    },

    retry() {
        this.load();
    },

    prevMonth() {
        this.setData({ month: D.shiftMonth(this.data.month, -1), todayMode: false }, this.load);
    },

    nextMonth() {
        this.setData({ month: D.shiftMonth(this.data.month, 1), todayMode: false }, this.load);
    },

    switchType(event) {
        this.setData({ typeFilter: event.currentTarget.dataset.type }, this.load);
    },

    onCategoryChange(event) {
        this.setData({ categoryIndex: Number(event.detail.value) }, this.load);
    },

    onChannelChange(event) {
        this.setData({ channelIndex: Number(event.detail.value) }, this.load);
    },

    onNoteInput(event) {
        this.setData({ searchNote: event.detail.value }, this.load);
    },

    clearToday() {
        this.setData({ todayMode: false, searchNote: '' }, this.load);
    },

    openCreate() {
        wx.navigateTo({ url: '/pages/add-record/add-record?type=' + (this.data.typeFilter === 'income' ? 'income' : 'expense') });
    },

    openEdit(event) {
        wx.navigateTo({ url: '/pages/add-record/add-record?id=' + event.currentTarget.dataset.id });
    },

    handleDelete(event) {
        const id = event.currentTarget.dataset.id;
        wx.showModal({
            title: '删除这笔记录？',
            content: '删除后预算统计和已发放的金币、经验会同步回滚，且无法恢复。',
            confirmColor: '#d4380d',
            success: (result) => {
                if (!result.confirm) {
                    return;
                }
                const response = store.deleteRecord(id);
                if (response.error) {
                    wx.showToast({ title: response.error.message, icon: 'none' });
                    return;
                }
                wx.showToast({ title: '已删除', icon: 'success' });
                this.load();
            },
        });
    },
});

function findCategory(id, type) {
    const list = type === 'income' ? CONFIG.INCOME_CATEGORIES : CONFIG.EXPENSE_CATEGORIES;
    for (let i = 0; i < list.length; i += 1) {
        if (list[i].id === id) {
            return list[i];
        }
    }
    return null;
}

function channelName(id) {
    for (let i = 0; i < CONFIG.CHANNELS.length; i += 1) {
        if (CONFIG.CHANNELS[i].id === id) {
            return CONFIG.CHANNELS[i].name;
        }
    }
    return '其他';
}

function formatDayLabel(day) {
    const today = D.dateKey(new Date());
    const yesterday = D.dateKey(new Date(Date.now() - 86400000));
    const base = Number(day.slice(5, 7)) + '月' + Number(day.slice(8, 10)) + '日';
    if (day === today) {
        return base + ' · 今天';
    }
    if (day === yesterday) {
        return base + ' · 昨天';
    }
    return base;
}
