const familyCloud = require('../../utils/family-cloud');
const CONFIG = require('../../utils/config');
const D = require('../../utils/date');

function findCategory(id, type) {
    const list = type === 'income' ? CONFIG.INCOME_CATEGORIES : CONFIG.EXPENSE_CATEGORIES;
    for (let i = 0; i < list.length; i += 1) {
        if (list[i].id === id) return list[i];
    }
    return { id: id, name: '其他', icon: '•' };
}

Page({
    data: {
        loading: true,
        family: null,
        records: [],
        groups: [],
        filterMember: 'all',
        expenseText: '0.00',
        incomeText: '0.00',
        balanceText: '0.00',
        showForm: false,
        formType: 'expense',
        formAmount: '',
        formNote: '',
        formCategory: 'food',
        formMemberName: '我',
        categories: CONFIG.EXPENSE_CATEGORIES,
    },

    onShow() {
        this.loadFamily();
    },

    loadFamily() {
        familyCloud.getMyFamily().then((res) => {
            if (!res.success) {
                this.setData({ loading: false, family: null });
                wx.showToast({ title: res.error || '读取失败', icon: 'none' });
                return;
            }
            this.setData({ family: res.data.family || null }, () => {
                this.loadRecords();
            });
        });
    },

    loadRecords() {
        this.setData({ loading: true });
        familyCloud.getRecords(this.data.filterMember).then((res) => {
            this.setData({ loading: false });
            if (!res.success) {
                wx.showToast({ title: res.error || '账目读取失败', icon: 'none' });
                return;
            }
            const raw = (res.data.records || []).map(function (item) {
                const category = findCategory(item.categoryId, item.type);
                return {
                    id: item._id,
                    type: item.type,
                    isIncome: item.type === 'income',
                    amount: item.amount,
                    amountText: D.formatMoney(item.amount),
                    name: category.name,
                    icon: category.icon,
                    noteText: item.note || '无备注',
                    timeText: D.friendlyDate(item.date || ''),
                    day: D.dateKey(item.date || ''),
                    memberName: item.memberName || '家人',
                    memberId: item.memberId,
                    canDelete: item.canDelete === true,
                    rawId: item._id,
                };
            });
            this.buildView(raw, res.data.family);
        });
    },

    buildView(records, family) {
        let expense = 0;
        let income = 0;
        const dayMap = {};
        records.forEach(function (item) {
            if (item.isIncome) income += item.amount; else expense += item.amount;
            if (!dayMap[item.day]) dayMap[item.day] = [];
            dayMap[item.day].push(item);
        });
        const groups = Object.keys(dayMap).sort().reverse().map(function (day) {
            const items = dayMap[day];
            let dayExpense = 0;
            items.forEach(function (it) { if (!it.isIncome) dayExpense += it.amount; });
            return {
                day: day,
                label: D.friendlyDate(day + ' 00:00'),
                items: items,
                expenseText: D.formatMoney(dayExpense),
            };
        });
        this.setData({
            records: records,
            groups: groups,
            family: family || this.data.family,
            expenseText: D.formatMoney(expense),
            incomeText: D.formatMoney(income),
            balanceText: D.formatMoney(income - expense),
        });
    },

    onFilterMember(e) {
        this.setData({ filterMember: e.currentTarget.dataset.id }, () => this.loadRecords());
    },

    goFamily() {
        wx.navigateTo({ url: '/pages/family/family' });
    },

    openCreate() {
        this.setData({
            showForm: true,
            formType: 'expense',
            formAmount: '',
            formNote: '',
            formCategory: 'food',
            categories: CONFIG.EXPENSE_CATEGORIES,
            formMemberName: (this.data.family && this.data.family.myName) || '我',
        });
    },

    closeForm() { this.setData({ showForm: false }); },
    noop() {},

    switchFormType(e) {
        const type = e.currentTarget.dataset.type;
        this.setData({
            formType: type,
            categories: type === 'income' ? CONFIG.INCOME_CATEGORIES : CONFIG.EXPENSE_CATEGORIES,
            formCategory: type === 'income' ? 'salary' : 'food',
        });
    },

    onAmountInput(e) { this.setData({ formAmount: e.detail.value }); },
    onNoteInput(e) { this.setData({ formNote: e.detail.value }); },
    chooseCategory(e) { this.setData({ formCategory: e.currentTarget.dataset.id }); },

    submitRecord() {
        const amount = Number(this.data.formAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            wx.showToast({ title: '请输入大于 0 的金额', icon: 'none' });
            return;
        }
        if (String(this.data.formAmount).split('.')[1] && String(this.data.formAmount).split('.')[1].length > 2) {
            wx.showToast({ title: '金额最多两位小数', icon: 'none' });
            return;
        }
        wx.showLoading({ title: '保存中' });
        familyCloud.addRecord({
            type: this.data.formType,
            amount: amount,
            categoryId: this.data.formCategory,
            channel: 'other',
            date: D.dateTimeKey(new Date()),
            note: this.data.formNote,
        }).then((res) => {
            wx.hideLoading();
            if (!res.success) {
                wx.showToast({ title: res.error || '保存失败', icon: 'none' });
                return;
            }
            this.setData({ showForm: false });
            wx.showToast({ title: '已记入家庭账本', icon: 'success' });
            this.loadRecords();
        });
    },

    handleDelete(e) {
        const id = e.currentTarget.dataset.id;
        wx.showModal({
            title: '删除这笔账？',
            content: '删除后家庭账本将同步移除，无法恢复。',
            confirmText: '删除',
            confirmColor: '#d4380d',
            success: (res) => {
                if (!res.confirm) return;
                wx.showLoading({ title: '删除中' });
                familyCloud.deleteRecord(id).then((r) => {
                    wx.hideLoading();
                    if (!r.success) {
                        wx.showToast({ title: r.error || '删除失败', icon: 'none' });
                        return;
                    }
                    wx.showToast({ title: '已删除', icon: 'success' });
                    this.loadRecords();
                });
            },
        });
    },
});
