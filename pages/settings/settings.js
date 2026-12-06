const store = require('../../utils/store');
const CONFIG = require('../../utils/config');
const D = require('../../utils/date');

Page({
    data: {
        activeTab: 'budget',
        tabs: [
            { id: 'budget', name: '预算设置' },
            { id: 'data', name: '数据管理' },
        ],
        familyName: '',
        totalBudget: '',
        categoryBudgets: [],
        goalName: '',
        targetAmount: '',
        savedAmount: '',
        deadlineMonth: '',
        deadlineDate: '',
        recordCount: 0,
        backupTip: '导出文件包含全部账目、预算与养成进度，请妥善保管。',
    },

    onLoad(options) {
        const source = options || {};
        this.setData({ activeTab: source.tab === 'data' ? 'data' : 'budget' }, this.load);
    },

    load() {
        const state = store.getState();
        const month = D.monthKey(new Date());
        const budget = store.getBudget(state, month);
        const categories = CONFIG.EXPENSE_CATEGORIES.map(function (item) {
            return {
                id: item.id,
                name: item.name,
                icon: item.icon,
                value: budget.categories[item.id] ? String(budget.categories[item.id]) : '',
            };
        });
        this.setData({
            familyName: state.settings.familyName || '我的家庭',
            totalBudget: budget.total ? String(budget.total) : '',
            categoryBudgets: categories,
            goalName: state.goal.name || '',
            targetAmount: state.goal.targetAmount ? String(state.goal.targetAmount) : '',
            savedAmount: state.goal.savedAmount ? String(state.goal.savedAmount) : '',
            deadlineMonth: state.goal.deadlineMonth || '',
            deadlineDate: state.goal.deadlineMonth ? state.goal.deadlineMonth + '-01' : '',
            recordCount: state.records.length,
        });
    },

    switchTab(event) {
        this.setData({ activeTab: event.currentTarget.dataset.tab });
    },

    onFamilyNameInput(event) {
        this.setData({ familyName: event.detail.value });
    },

    onTotalInput(event) {
        this.setData({ totalBudget: event.detail.value });
    },

    onCategoryInput(event) {
        const index = Number(event.currentTarget.dataset.index);
        const key = 'categoryBudgets[' + index + '].value';
        this.setData({ [key]: event.detail.value });
    },

    onGoalInput(event) {
        this.setData({ goalName: event.detail.value });
    },

    onTargetInput(event) {
        this.setData({ targetAmount: event.detail.value });
    },

    onSavedInput(event) {
        this.setData({ savedAmount: event.detail.value });
    },

    onDeadlineChange(event) {
        this.setData({ deadlineMonth: String(event.detail.value).slice(0, 7) });
    },

    saveBudget() {
        const total = Number(this.data.totalBudget);
        if (!Number.isFinite(total) || total < 0) {
            wx.showToast({ title: '预算金额不合法', icon: 'none' });
            return;
        }
        const categories = {};
        this.data.categoryBudgets.forEach(function (item) {
            const value = Number(item.value);
            if (Number.isFinite(value) && value > 0) {
                categories[item.id] = value;
            }
        });
        const result = store.setBudget(D.monthKey(new Date()), total, categories);
        if (result.error) {
            wx.showToast({ title: result.error.message, icon: 'none' });
            return;
        }
        store.setFamilyName(this.data.familyName);
        wx.showToast({ title: '预算已保存', icon: 'success' });
    },

    saveGoal() {
        const target = Number(this.data.targetAmount);
        if (!Number.isFinite(target) || target <= 0) {
            wx.showToast({ title: '目标金额需大于 0', icon: 'none' });
            return;
        }
        const result = store.setGoal({
            name: this.data.goalName,
            targetAmount: target,
            savedAmount: Number(this.data.savedAmount) || 0,
            deadlineMonth: this.data.deadlineMonth,
        });
        if (result.error) {
            wx.showToast({ title: result.error.message, icon: 'none' });
            return;
        }
        wx.showToast({ title: '储蓄目标已保存', icon: 'success' });
    },

    exportBackup() {
        const result = store.exportBackup();
        const fileName = '家庭记账备份-' + D.dateKey(new Date()) + '.json';
        const filePath = wx.env.USER_DATA_PATH + '/family-ledger-backup.json';
        try {
            wx.getFileSystemManager().writeFileSync(filePath, result.data, 'utf8');
            wx.shareFileMessage({
                filePath: filePath,
                fileName: fileName,
                success: () => this.setData({ backupTip: '备份文件已发送，可保存到微信收藏或电脑。' }),
                fail: () => this.copyFallback(result.data),
            });
        } catch (error) {
            this.copyFallback(result.data);
        }
    },

    copyFallback(text) {
        wx.setClipboardData({
            data: text,
            success: () => this.setData({ backupTip: '当前环境不支持文件分享，备份 JSON 已复制到剪贴板，请粘贴保存到备忘录。' }),
            fail: () => this.setData({ backupTip: '导出失败，请检查系统权限。' }),
        });
    },

    importBackup() {
        const self = this;
        wx.chooseMessageFile({
            count: 1,
            type: 'file',
            extension: ['json'],
            success(result) {
                const file = result.tempFiles && result.tempFiles[0];
                if (!file) {
                    return;
                }
                try {
                    const text = wx.getFileSystemManager().readFileSync(file.path, 'utf8');
                    const response = store.importBackup(text);
                    if (response.error) {
                        wx.showToast({ title: response.error.message, icon: 'none' });
                        return;
                    }
                    wx.showModal({
                        title: '恢复成功',
                        content: '已恢复 ' + response.data.count + ' 条账目及全部养成进度。',
                        showCancel: false,
                        confirmColor: '#22A06B',
                    });
                    self.load();
                } catch (error) {
                    wx.showToast({ title: '文件读取失败', icon: 'none' });
                }
            },
            fail() {},
        });
    },

    clearData() {
        wx.showModal({
            title: '清空全部数据？',
            content: '账目、预算、储蓄目标和宠物养成进度都会被删除，本地和云端将同步清空，且无法恢复。建议先导出备份。',
            confirmText: '确认清空',
            confirmColor: '#d4380d',
            success: (result) => {
                if (!result.confirm) {
                    return;
                }
                const response = store.resetAll();
                if (response.error) {
                    wx.showToast({ title: response.error.message, icon: 'none' });
                    return;
                }
                wx.reLaunch({ url: '/pages/guide/guide' });
            },
        });
    },

    goPrivacy() {
        wx.navigateTo({ url: '/pages/privacy/privacy' });
    },
});
