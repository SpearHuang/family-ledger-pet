const store = require('../../utils/store');
const D = require('../../utils/date');
const charts = require('../../utils/charts');

Page({
    data: {
        month: '',
        monthText: '',
        expenseText: '0.00',
        incomeText: '0.00',
        balanceText: '0.00',
        budgetText: '0.00',
        remainingText: '0.00',
        budgetRateText: '0%',
        topText: '暂无数据',
        suggestion: '',
        goalText: '0%',
        goalSavedText: '0.00',
        goalTargetText: '0.00',
        categoryList: [],
        overBudget: false,
        chartReady: false,
        trendCaption: '',
    },

    onLoad() {
        this.setData({ month: D.monthKey(new Date()) }, this.load);
    },

    onShow() {
        store.markTaskDone('monthly_review');
        if (this.data.month) {
            this.load();
        }
    },

    load() {
        const report = store.getMonthReport(this.data.month);
        if (report.error) {
            wx.showToast({ title: '报告生成失败', icon: 'none' });
            return;
        }
        const data = report.data;
        const goal = data.goalProgress;
        this.setData({
            monthText: this.data.month.replace('-', '年') + '月',
            expenseText: D.formatMoney(data.expense),
            incomeText: D.formatMoney(data.income),
            balanceText: D.formatMoney(data.balance),
            budgetText: D.formatMoney(data.budget.total),
            remainingText: D.formatMoney(Math.abs(data.remaining)),
            budgetRateText: data.budgetRateText,
            topText: data.topCategory
                ? data.topCategory.icon + ' ' + data.topCategory.name + ' · ' + D.formatMoney(data.topCategory.amount) + ' 元（' + data.topCategory.percent + '%）'
                : '暂无数据',
            suggestion: data.suggestion,
            goalText: goal.percentText,
            goalSavedText: D.formatMoney(goal.saved),
            goalTargetText: D.formatMoney(goal.target),
            categoryList: data.byCategory.slice(0, 5).map(function (item) {
                return {
                    name: item.name,
                    icon: item.icon,
                    color: item.color,
                    percent: item.percent,
                    amountText: item.amountText,
                };
            }),
            overBudget: data.remaining < 0,
            trendCaption: this.data.month === D.monthKey(new Date())
                ? '按日统计当月支出，未记账的日子记为 0，只显示到今天'
                : '按日统计当月支出，未记账的日子记为 0',
        }, function () {
            this.drawCharts(data);
        });
    },

    drawCharts(data) {
        const self = this;
        charts.getCanvas(this, '#pieCanvas').then(function (info) {
            charts.drawPie(info, data.byCategory);
            self.setData({ chartReady: true });
        }).catch(function () {});

        charts.getCanvas(this, '#lineCanvas').then(function (info) {
            charts.drawLine(info, data.daily);
        }).catch(function () {});

        charts.getCanvas(this, '#barCanvas').then(function (info) {
            charts.drawBar(info, data.income, data.expense);
        }).catch(function () {});
    },

    prevMonth() {
        this.setData({ month: D.shiftMonth(this.data.month, -1) }, this.load);
    },

    nextMonth() {
        this.setData({ month: D.shiftMonth(this.data.month, 1) }, this.load);
    },

    goGoal() {
        wx.navigateTo({ url: '/pages/goal/goal' });
    },
});
